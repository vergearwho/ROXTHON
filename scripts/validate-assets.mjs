import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { inspectGlbBuffer } from '../src/engine/assets/glbValidator.ts';
import {
  ASSET_CATEGORIES,
  MANIFEST_SCHEMAS,
  RegistryIndexSchema,
  SkeletonProfilesFileSchema,
} from '../src/engine/assets/manifestSchemas.ts';
import {
  buildRegistryIndex,
  validateAttributionRecord,
  validateCrossReferences,
  validateSkeletonCompatibility,
} from '../src/engine/assets/registry.ts';
import { validateGlbsWithBrowser } from './lib/browserGlbValidator.mjs';

const publicDir = path.resolve(process.cwd(), 'public');
const threeDir = path.resolve(process.cwd(), 'node_modules', 'three');
const assetsRoot = path.join(publicDir, 'assets');
const manifestsDir = path.join(assetsRoot, 'manifests');
const skeletonProfilesPath = path.join(manifestsDir, 'skeleton-profiles.json');
const registryIndexPath = path.join(manifestsDir, 'registry.index.json');

function readJson(filePath) {
  return JSON.parse(fs.readFileSync(filePath, 'utf8'));
}

function computeSha256(buffer) {
  return crypto.createHash('sha256').update(buffer).digest('hex');
}

function resolvePublicAssetPath(assetUrlPath) {
  const relative = assetUrlPath.replace(/^\/+/, '');
  return path.join(publicDir, relative);
}

function collectAssetFilesOnDisk(dir, out = []) {
  if (!fs.existsSync(dir)) return out;
  for (const dirent of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, dirent.name);
    if (dirent.isDirectory()) {
      if (full === manifestsDir) continue;
      collectAssetFilesOnDisk(full, out);
    } else if (dirent.name !== '.gitkeep') {
      const rel = '/' + path.relative(publicDir, full).replace(/\\/g, '/');
      out.push(rel);
    }
  }
  return out;
}

async function main() {
  const issues = [];
  const manifests = {};

  // Gate 1: Schema v2 validation for all 7 manifests + skeleton-profiles + registry.index
  for (const category of ASSET_CATEGORIES) {
    const filePath = path.join(manifestsDir, `${category}.manifest.json`);
    if (!fs.existsSync(filePath)) {
      issues.push({
        gate: 'schema',
        severity: 'error',
        message: `Missing manifest file: public/assets/manifests/${category}.manifest.json`,
      });
      continue;
    }
    try {
      manifests[category] = MANIFEST_SCHEMAS[category].parse(readJson(filePath));
    } catch (error) {
      issues.push({
        gate: 'schema',
        severity: 'error',
        message: `Schema validation failed for ${category}.manifest.json: ${error instanceof Error ? error.message : String(error)}`,
      });
    }
  }

  let skeletonProfiles = { schemaVersion: 2, profiles: [] };
  if (!fs.existsSync(skeletonProfilesPath)) {
    issues.push({
      gate: 'schema',
      severity: 'error',
      message: 'Missing skeleton-profiles.json in public/assets/manifests/.',
    });
  } else {
    try {
      skeletonProfiles = SkeletonProfilesFileSchema.parse(
        readJson(skeletonProfilesPath),
      );
    } catch (error) {
      issues.push({
        gate: 'schema',
        severity: 'error',
        message: `Schema validation failed for skeleton-profiles.json: ${error instanceof Error ? error.message : String(error)}`,
      });
    }
  }

  if (!fs.existsSync(registryIndexPath)) {
    issues.push({
      gate: 'schema',
      severity: 'error',
      message:
        'Missing registry.index.json. Run "npm run assets:index" to generate it.',
    });
  } else {
    try {
      RegistryIndexSchema.parse(readJson(registryIndexPath));
    } catch (error) {
      issues.push({
        gate: 'schema',
        severity: 'error',
        message: `Schema validation failed for registry.index.json: ${error instanceof Error ? error.message : String(error)}`,
      });
    }
  }

  // Stop early if any manifest failed schema parsing.
  if (Object.keys(manifests).length !== ASSET_CATEGORIES.length) {
    reportAndExit(issues, null, skeletonProfiles, null);
    return;
  }

  // Gate 2: Duplicate detection & registry index freshness
  const { index, issues: indexIssues } = buildRegistryIndex(manifests, null);
  issues.push(...indexIssues);

  if (fs.existsSync(registryIndexPath)) {
    const onDiskIndex = RegistryIndexSchema.parse(readJson(registryIndexPath));
    const expectedNormalized = JSON.stringify({ ...index, generatedAt: null });
    const actualNormalized = JSON.stringify({
      ...onDiskIndex,
      generatedAt: null,
    });
    if (expectedNormalized !== actualNormalized) {
      issues.push({
        gate: 'schema',
        severity: 'error',
        message:
          'registry.index.json is out of sync with category manifests. Run "npm run assets:index".',
      });
    }
  }

  // Gate 3: Cross-reference validation (textures, backgrounds, props, animations, skeleton profiles, roster slots)
  issues.push(...validateCrossReferences(manifests, skeletonProfiles));

  const profileById = new Map(
    skeletonProfiles.profiles.map((p) => [p.profileId, p]),
  );

  // Gate 4, 5, 6, 7: Per-entry integrity (SHA-256 + byte size), GLB structural + queued browser Three.js load, skeleton compatibility, attribution
  const referencedPaths = new Set();
  const glbTargetsForBrowser = [];
  for (const category of ASSET_CATEGORIES) {
    for (const entry of manifests[category].entries) {
      referencedPaths.add(entry.path);
      issues.push(...validateAttributionRecord(entry));

      const isExpectedOnDisk =
        entry.status === 'downloaded' || entry.status === 'validated';
      if (!isExpectedOnDisk) {
        continue;
      }

      const fullPath = resolvePublicAssetPath(entry.path);
      if (!fs.existsSync(fullPath)) {
        issues.push({
          gate: 'integrity',
          severity: 'error',
          assetId: entry.id,
          message: `Asset marked "${entry.status}" is missing on disk at ${entry.path}.`,
        });
        continue;
      }

      const buffer = fs.readFileSync(fullPath);
      const actualSha = computeSha256(buffer);
      const actualSize = buffer.byteLength;

      if (entry.sha256 === null || actualSha !== entry.sha256.toLowerCase()) {
        issues.push({
          gate: 'integrity',
          severity: 'error',
          assetId: entry.id,
          message: `SHA-256 mismatch for ${entry.path}: expected ${entry.sha256}, computed ${actualSha}.`,
        });
      }
      if (entry.fileSizeBytes === null || actualSize !== entry.fileSizeBytes) {
        issues.push({
          gate: 'integrity',
          severity: 'error',
          assetId: entry.id,
          message: `File size mismatch for ${entry.path}: expected ${entry.fileSizeBytes} bytes, found ${actualSize} bytes.`,
        });
      }

      if (entry.format.toLowerCase() === 'glb') {
        const glb = inspectGlbBuffer(buffer);
        for (const err of glb.errors) {
          issues.push({
            gate: 'glb',
            severity: 'error',
            assetId: entry.id,
            message: err,
          });
        }
        for (const warn of glb.warnings) {
          issues.push({
            gate: 'glb',
            severity: 'warning',
            assetId: entry.id,
            message: warn,
          });
        }

        if (glb.valid) {
          glbTargetsForBrowser.push({
            assetId: entry.id,
            urlPath: entry.path,
          });

          if (category === 'characters') {
            const profile =
              entry.skeleton.profileId !== null
                ? profileById.get(entry.skeleton.profileId)
                : undefined;
            issues.push(
              ...validateSkeletonCompatibility(
                entry.id,
                entry.skeleton,
                profile,
                glb.jointNodeNames,
              ),
            );
          }
        }
      }
    }
  }

  let browserValidationSummary = null;
  if (glbTargetsForBrowser.length > 0) {
    try {
      const browserRun = await validateGlbsWithBrowser(glbTargetsForBrowser, {
        publicDir,
        threeDir,
      });
      let passedCount = 0;
      let failedCount = 0;
      for (const target of glbTargetsForBrowser) {
        const result = browserRun.results.get(target.assetId);
        if (!result || !result.ok) {
          failedCount += 1;
          const detail = result?.error || 'Unknown browser GLTFLoader failure.';
          issues.push({
            gate: 'glb',
            severity: 'error',
            assetId: target.assetId,
            message: `Browser Three.js GLTFLoader failed to parse ${target.urlPath}: ${detail}`,
          });
        } else {
          passedCount += 1;
        }
      }
      browserValidationSummary = {
        total: glbTargetsForBrowser.length,
        passed: passedCount,
        failed: failedCount,
        browserSource: browserRun.browserSource,
      };
    } catch (error) {
      issues.push({
        gate: 'glb',
        severity: 'error',
        message: `Browser GLTFLoader validation environment failed: ${error instanceof Error ? error.message : String(error)}`,
      });
      browserValidationSummary = {
        total: glbTargetsForBrowser.length,
        passed: 0,
        failed: glbTargetsForBrowser.length,
        browserSource: 'unavailable',
      };
    }
  }

  // Flag orphan files sitting in public/assets outside manifests/
  const filesOnDisk = collectAssetFilesOnDisk(assetsRoot);
  for (const relPath of filesOnDisk) {
    if (!referencedPaths.has(relPath)) {
      issues.push({
        gate: 'reference',
        severity: 'warning',
        message: `Unregistered asset file on disk (not referenced by any manifest): ${relPath}`,
      });
    }
  }

  reportAndExit(issues, index, skeletonProfiles, browserValidationSummary);
}

function reportAndExit(issues, index, skeletonProfiles, browserValidationSummary) {
  const errors = issues.filter((i) => i.severity === 'error');
  const warnings = issues.filter((i) => i.severity === 'warning');

  console.log('=== ROXTHON ASSET VALIDATION REPORT ===');
  if (index) {
    const totalEntries = Object.keys(index.idIndex).length;
    let downloadedCount = 0;
    let validatedCount = 0;
    for (const category of ASSET_CATEGORIES) {
      downloadedCount += index.manifests[category].statusCounts.downloaded;
      validatedCount += index.manifests[category].statusCounts.validated;
    }
    console.log(
      `Indexed entries: ${totalEntries} (${downloadedCount} downloaded, ${validatedCount} validated)`,
    );
    console.log(
      `Character roster: ${index.rosterSummary.assignedSlots}/${index.rosterSummary.totalSlots} assigned, ${index.rosterSummary.unassignedSlots} unassigned`,
    );
    console.log(
      `Skeleton profiles: ${skeletonProfiles.profiles.length}`,
    );
    console.log(
      `Budget enforcement: ${index.budgetPolicy.enforced ? 'ENABLED' : 'ADVISORY ONLY (not enforced)'}`,
    );
    console.log(
      `Total tracked bytes: ${index.sizeSummary.totalBytes}`,
    );
  }
  if (browserValidationSummary) {
    console.log(
      `Browser GLTFLoader: ${browserValidationSummary.passed}/${browserValidationSummary.total} passed, ${browserValidationSummary.failed} failed (${browserValidationSummary.browserSource})`,
    );
  }

  for (const warn of warnings) {
    console.warn(`[WARN][${warn.gate}]${warn.assetId ? ` (${warn.assetId})` : ''} ${warn.message}`);
  }
  for (const err of errors) {
    console.error(`[ERROR][${err.gate}]${err.assetId ? ` (${err.assetId})` : ''} ${err.message}`);
  }

  console.log(`Errors: ${errors.length}, Warnings: ${warnings.length}`);
  if (errors.length > 0) {
    process.exit(1);
  }
}

await main();
