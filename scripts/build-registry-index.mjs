import fs from 'node:fs';
import path from 'node:path';
import { z } from 'zod';
import {
  ASSET_CATEGORIES,
  MANIFEST_SCHEMAS,
  RegistryIndexSchema,
  SkeletonProfilesFileSchema,
} from '../src/engine/assets/manifestSchemas.ts';
import { DEFAULT_BUDGET_POLICY } from '../src/engine/assets/qualityBudgets.ts';
import { buildRegistryIndex } from '../src/engine/assets/registry.ts';

const manifestsDir = path.resolve(process.cwd(), 'public/assets/manifests');
const schemaDir = path.join(manifestsDir, 'schema');
const indexPath = path.join(manifestsDir, 'registry.index.json');

const args = new Set(process.argv.slice(2));
const checkOnly = args.has('--check');
const emitSchemas = args.has('--schemas');

function readJson(filePath) {
  return JSON.parse(fs.readFileSync(filePath, 'utf8'));
}

function loadValidatedManifests() {
  const manifests = {};
  for (const category of ASSET_CATEGORIES) {
    const manifestPath = path.join(manifestsDir, `${category}.manifest.json`);
    const raw = readJson(manifestPath);
    manifests[category] = MANIFEST_SCHEMAS[category].parse(raw);
  }
  return manifests;
}

function stableJson(value) {
  return JSON.stringify(value, null, 2) + '\n';
}

function generateJsonSchemas() {
  fs.mkdirSync(schemaDir, { recursive: true });

  const pairs = [
    ...ASSET_CATEGORIES.map((category) => ({
      name: `${category}.schema.json`,
      schema: MANIFEST_SCHEMAS[category],
      title: `ROXTHON ${category[0].toUpperCase()}${category.slice(1)} Manifest (v2)`,
    })),
    {
      name: 'skeleton-profiles.schema.json',
      schema: SkeletonProfilesFileSchema,
      title: 'ROXTHON Skeleton Profiles (v2)',
    },
    {
      name: 'registry.index.schema.json',
      schema: RegistryIndexSchema,
      title: 'ROXTHON Central Asset Registry Index (v2)',
    },
  ];

  for (const item of pairs) {
    const jsonSchema = z.toJSONSchema(item.schema, {
      target: 'draft-2020-12',
      unrepresentable: 'any',
    });
    const output = {
      $schema: 'https://json-schema.org/draft/2020-12/schema',
      $id: `https://roxthon.local/schemas/v2/${item.name}`,
      title: item.title,
      ...jsonSchema,
    };
    fs.writeFileSync(path.join(schemaDir, item.name), stableJson(output));
  }

  console.log(`Generated ${pairs.length} Draft 2020-12 JSON schemas in public/assets/manifests/schema/`);
}

function main() {
  if (emitSchemas) {
    generateJsonSchemas();
  }

  const manifests = loadValidatedManifests();
  const { index, issues } = buildRegistryIndex(
    manifests,
    null,
    DEFAULT_BUDGET_POLICY,
  );

  const errorIssues = issues.filter((issue) => issue.severity === 'error');
  if (errorIssues.length > 0) {
    for (const issue of errorIssues) {
      console.error(`[${issue.gate}] ${issue.message}`);
    }
    process.exit(1);
  }

  const validatedIndex = RegistryIndexSchema.parse(index);

  if (checkOnly) {
    if (!fs.existsSync(indexPath)) {
      console.error('registry.index.json is missing. Run "npm run assets:index".');
      process.exit(1);
    }
    const existing = RegistryIndexSchema.parse(readJson(indexPath));
    const normalizedExisting = { ...existing, generatedAt: null };
    if (stableJson(normalizedExisting) !== stableJson(validatedIndex)) {
      console.error(
        'registry.index.json is out of sync with manifests. Run "npm run assets:index".',
      );
      process.exit(1);
    }
    console.log('registry.index.json is in sync.');
    return;
  }

  const indexToWrite = {
    ...validatedIndex,
    generatedAt: new Date().toISOString(),
  };
  fs.writeFileSync(indexPath, stableJson(indexToWrite));
  console.log(
    `Updated registry.index.json (${Object.keys(indexToWrite.idIndex).length} assets indexed, ${indexToWrite.rosterSummary.assignedSlots}/${indexToWrite.rosterSummary.totalSlots} character slots assigned).`,
  );
}

main();
