import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  AssetCategorySchema,
  MANIFEST_SCHEMAS,
  parseAssetManifest,
  type AssetCategory,
} from '@/engine/assets/manifestSchemas.ts';

const manifestDir = path.resolve(process.cwd(), 'public/assets/manifests');
const schemaDir = path.resolve(manifestDir, 'schema');

describe('asset manifests and schemas', () => {
  const categories: AssetCategory[] = [...AssetCategorySchema.options];

  it.each(categories)(
    'validates the empty %s manifest and corresponding JSON schema file',
    (category) => {
      const manifestPath = path.join(manifestDir, `${category}.manifest.json`);
      const schemaPath = path.join(schemaDir, `${category}.schema.json`);

      expect(fs.existsSync(manifestPath)).toBe(true);
      expect(fs.existsSync(schemaPath)).toBe(true);

      const rawManifest: unknown = JSON.parse(
        fs.readFileSync(manifestPath, 'utf8'),
      );
      const parsed = parseAssetManifest(category, rawManifest);

      expect(parsed.schemaVersion).toBe(1);
      expect(parsed.category).toBe(category);
      expect(parsed.entries).toEqual([]);

      const rawSchema = JSON.parse(fs.readFileSync(schemaPath, 'utf8')) as {
        $schema?: string;
        properties?: { category?: { const?: string } };
      };
      expect(rawSchema.$schema).toBe(
        'https://json-schema.org/draft/2020-12/schema',
      );
      expect(rawSchema.properties?.category?.const).toBe(category);
    },
  );

  it('rejects manifests with mismatched category or unknown keys', () => {
    expect(() =>
      MANIFEST_SCHEMAS.characters.parse({
        schemaVersion: 1,
        category: 'stages',
        entries: [],
      }),
    ).toThrow();

    expect(() =>
      MANIFEST_SCHEMAS.audio.parse({
        schemaVersion: 1,
        category: 'audio',
        entries: [],
        unexpected: true,
      }),
    ).toThrow();
  });
});
