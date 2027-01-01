import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  ASSET_SCHEMA_VERSION,
  AssetCategorySchema,
  MANIFEST_SCHEMAS,
  RegistryIndexSchema,
  SkeletonProfilesFileSchema,
  parseAssetManifest,
  type AssetCategory,
} from '@/engine/assets/manifestSchemas.ts';

const manifestDir = path.resolve(process.cwd(), 'public/assets/manifests');
const schemaDir = path.resolve(manifestDir, 'schema');

describe('asset manifests and schemas (v2)', () => {
  const categories: AssetCategory[] = [...AssetCategorySchema.options];

  it.each(categories)(
    'validates the %s manifest (schemaVersion 2) and JSON schema file',
    (category) => {
      const manifestPath = path.join(manifestDir, `${category}.manifest.json`);
      const schemaPath = path.join(schemaDir, `${category}.schema.json`);

      expect(fs.existsSync(manifestPath)).toBe(true);
      expect(fs.existsSync(schemaPath)).toBe(true);

      const rawManifest: unknown = JSON.parse(
        fs.readFileSync(manifestPath, 'utf8'),
      );
      const parsed = parseAssetManifest(category, rawManifest);

      expect(parsed.schemaVersion).toBe(ASSET_SCHEMA_VERSION);
      expect(parsed.category).toBe(category);
      if (category === 'characters') {
        expect(parsed.entries).toHaveLength(10);
      } else {
        expect(parsed.entries).toEqual([]);
      }

      const rawSchema = JSON.parse(fs.readFileSync(schemaPath, 'utf8')) as {
        $schema?: string;
        properties?: {
          schemaVersion?: { const?: number };
          category?: { const?: string };
        };
      };
      expect(rawSchema.$schema).toBe(
        'https://json-schema.org/draft/2020-12/schema',
      );
      expect(rawSchema.properties?.schemaVersion?.const).toBe(2);
      expect(rawSchema.properties?.category?.const).toBe(category);
    },
  );

  it('registers all 10 character roster slots with original GLBs preserved', () => {
    const raw: unknown = JSON.parse(
      fs.readFileSync(path.join(manifestDir, 'characters.manifest.json'), 'utf8'),
    );
    const parsed = parseAssetManifest('characters', raw);

    expect(parsed.rosterSlots).toHaveLength(10);
    for (const [index, slot] of parsed.rosterSlots.entries()) {
      expect(slot.slot).toBe(index + 1);
      expect(slot.status).toBe('assigned');
      expect(slot.characterId).toBeTruthy();
      expect(slot.displayName).toBeTruthy();
    }
    for (const entry of parsed.entries) {
      expect(entry.model.originalPreserved).toBe(true);
      expect(entry.status).toBe('downloaded');
      expect(entry.sha256).toMatch(/^[a-f0-9]{64}$/);
      expect(entry.skeleton.profileId).toBe('opengame_mixamo_52');
    }
  });

  it('validates skeleton-profiles.json and registry.index.json', () => {
    const skeletons = SkeletonProfilesFileSchema.parse(
      JSON.parse(
        fs.readFileSync(path.join(manifestDir, 'skeleton-profiles.json'), 'utf8'),
      ),
    );
    expect(skeletons.schemaVersion).toBe(2);
    expect(skeletons.profiles).toHaveLength(1);
    expect(skeletons.profiles[0]?.profileId).toBe('opengame_mixamo_52');
    expect(skeletons.profiles[0]?.requiredBones).toHaveLength(52);

    const index = RegistryIndexSchema.parse(
      JSON.parse(
        fs.readFileSync(path.join(manifestDir, 'registry.index.json'), 'utf8'),
      ),
    );
    expect(index.schemaVersion).toBe(2);
    expect(index.rosterSummary).toEqual({
      totalSlots: 10,
      assignedSlots: 10,
      unassignedSlots: 0,
    });
    expect(index.budgetPolicy.enforced).toBe(false);
    expect(index.sizeSummary.totalBytes).toBe(225463968);
    expect(Object.keys(index.idIndex)).toHaveLength(10);
  });

  it('rejects mismatched categories, unknown keys, and unverified validated entries', () => {
    expect(() =>
      MANIFEST_SCHEMAS.characters.parse({
        schemaVersion: 2,
        category: 'stages',
        rosterSlots: [],
        entries: [],
      }),
    ).toThrow();

    expect(() =>
      MANIFEST_SCHEMAS.audio.parse({
        schemaVersion: 2,
        category: 'audio',
        entries: [],
        unexpected: true,
      }),
    ).toThrow();

    expect(() =>
      MANIFEST_SCHEMAS.textures.parse({
        schemaVersion: 2,
        category: 'textures',
        entries: [
          {
            id: 'tex_missing_hash',
            name: 'Invalid Downloaded Texture',
            category: 'textures',
            path: '/assets/textures/shared/sample.png',
            format: 'png',
            version: '1.0.0',
            tags: [],
            sha256: null,
            fileSizeBytes: null,
            dedupeKey: 'local:sample:1',
            status: 'downloaded',
            source: {
              kind: 'local',
              provider: null,
              originRef: null,
              externalId: null,
              acquiredAt: null,
            },
            verification: {
              verifiedAt: null,
              verifiedBy: null,
              checks: {
                fileIntegrity: 'pending',
                glbLoad: 'n/a',
                skeletonCompatibility: 'n/a',
                animationAvailability: 'n/a',
                textureReferences: 'n/a',
                sizeBudget: 'pending',
                licenseRecord: 'pending',
              },
              notes: [],
            },
            attribution: {
              licenseId: null,
              author: null,
              copyrightNotice: null,
              commercialUseAllowed: null,
              modificationsAllowed: null,
              attributionRequired: null,
              attributionText: null,
              licenseDocumentPath: null,
            },
            colorSpace: 'srgb',
            usage: 'albedo',
            compression: 'png',
            resolution: null,
            hasAlpha: false,
            tiling: false,
          },
        ],
      }),
    ).toThrow(/sha256 is required/);
  });
});
