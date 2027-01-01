import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { inspectGlbBuffer } from '../src/engine/assets/glbValidator.ts';
import {
  CHARACTER_ROSTER_SLOT_COUNT,
  MANIFEST_SCHEMAS,
} from '../src/engine/assets/manifestSchemas.ts';

const charactersDir = path.resolve(process.cwd(), 'public/assets/characters');
const manifestPath = path.resolve(
  process.cwd(),
  'public/assets/manifests/characters.manifest.json',
);

function parseExpectedAnimations(argv) {
  for (const arg of argv) {
    if (arg.startsWith('--expect-animations=')) {
      const value = Number(arg.slice('--expect-animations='.length));
      if (!Number.isInteger(value) || value < 0) {
        throw new Error(`Invalid --expect-animations value: ${arg}`);
      }
      return value;
    }
  }
  return 168;
}

function main() {
  const expectedAnimations = parseExpectedAnimations(process.argv.slice(2));
  const manifest = MANIFEST_SCHEMAS.characters.parse(
    JSON.parse(fs.readFileSync(manifestPath, 'utf8')),
  );

  const glbFilesOnDisk = fs.existsSync(charactersDir)
    ? fs
        .readdirSync(charactersDir, { withFileTypes: true })
        .filter((d) => d.isFile() && d.name.toLowerCase().endsWith('.glb'))
        .map((d) => d.name)
        .sort()
    : [];

  console.log('=== ROXTHON CHARACTER ASSET INSPECTION ===');
  console.log(`Directory: public/assets/characters/`);
  console.log(
    `GLB files on disk: ${glbFilesOnDisk.length} / ${CHARACTER_ROSTER_SLOT_COUNT}`,
  );
  console.log(
    `Manifest entries: ${manifest.entries.length} (assigned slots: ${manifest.rosterSlots.filter((s) => s.status === 'assigned').length}/${CHARACTER_ROSTER_SLOT_COUNT})`,
  );
  console.log(`Expected embedded animations per model: ${expectedAnimations}`);

  if (glbFilesOnDisk.length === 0 && manifest.entries.length === 0) {
    console.log(
      'Status: AWAITING ZIP ARCHIVE — no character GLB models present yet.',
    );
    return;
  }

  let failures = 0;
  const manifestPaths = new Set(manifest.entries.map((e) => path.basename(e.path)));

  for (const fileName of glbFilesOnDisk) {
    const fullPath = path.join(charactersDir, fileName);
    const buffer = fs.readFileSync(fullPath);
    const sha256 = crypto.createHash('sha256').update(buffer).digest('hex');
    const result = inspectGlbBuffer(buffer);
    const registered = manifestPaths.has(fileName);
    const animMatch = result.animationNames.length === expectedAnimations;

    if (!result.valid || !registered || !animMatch) {
      failures += 1;
    }

    console.log(
      `- ${fileName} | ${buffer.byteLength} bytes | sha256:${sha256.slice(0, 12)}... | registered:${registered ? 'yes' : 'NO'} | glb:${result.valid ? 'OK' : 'FAIL'} | meshes:${result.meshCount} | materials:${result.materialCount} | textures:${result.textureCount} | skins:${result.skinCount} | joints:${result.jointNodeNames.length} | animations:${result.animationNames.length}/${expectedAnimations}`,
    );

    if (result.errors.length > 0) {
      for (const err of result.errors) {
        console.error(`    [ERROR] ${err}`);
      }
    }
    if (result.warnings.length > 0) {
      for (const warn of result.warnings) {
        console.warn(`    [WARN] ${warn}`);
      }
    }
    if (!animMatch) {
      console.warn(
        `    [WARN] Embedded animation count mismatch: found ${result.animationNames.length}, expected ${expectedAnimations}.`,
      );
    }
  }

  for (const entry of manifest.entries) {
    const fileName = path.basename(entry.path);
    if (!glbFilesOnDisk.includes(fileName)) {
      failures += 1;
      console.error(
        `[ERROR] Registered character "${entry.id}" is missing on disk at ${entry.path}`,
      );
    }
  }

  const missingSlots = CHARACTER_ROSTER_SLOT_COUNT - glbFilesOnDisk.length;
  if (missingSlots > 0) {
    console.warn(`[WARN] Missing ${missingSlots} character GLB model(s) from expected 10.`);
  }

  console.log(`Inspection issues detected: ${failures}`);
  if (failures > 0) {
    process.exit(1);
  }
}

main();
