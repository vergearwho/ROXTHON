import { describe, expect, it } from 'vitest';
import {
  CHARACTER_ROSTER_SLOT_COUNT,
  type CharacterAssetEntry,
  type ManifestByCategory,
  type SkeletonProfilesFile,
  type TextureAssetEntry,
} from '@/engine/assets/manifestSchemas.ts';
import {
  buildRegistryIndex,
  canRegisterAsset,
  registerAssetInManifest,
  validateAttributionRecord,
  validateCrossReferences,
  validateSkeletonCompatibility,
} from '@/engine/assets/registry.ts';

const SAMPLE_HASH_A = 'a'.repeat(64);
const SAMPLE_HASH_B = 'b'.repeat(64);

function createEmptyManifests(): ManifestByCategory {
  return {
    characters: {
      schemaVersion: 2,
      category: 'characters',
      rosterSlots: Array.from({ length: CHARACTER_ROSTER_SLOT_COUNT }, (_, idx) => ({
        slot: idx + 1,
        status: 'unassigned' as const,
        characterId: null,
        displayName: null,
      })),
      entries: [],
    },
    animations: { schemaVersion: 2, category: 'animations', entries: [] },
    stages: { schemaVersion: 2, category: 'stages', entries: [] },
    textures: { schemaVersion: 2, category: 'textures', entries: [] },
    audio: { schemaVersion: 2, category: 'audio', entries: [] },
    effects: { schemaVersion: 2, category: 'effects', entries: [] },
    ui: { schemaVersion: 2, category: 'ui', entries: [] },
  };
}

function makeTexture(overrides: Partial<TextureAssetEntry> = {}): TextureAssetEntry {
  return {
    id: 'tex_test_01',
    name: 'Test Texture',
    category: 'textures',
    path: '/assets/textures/shared/test.png',
    format: 'png',
    version: '1.0.0',
    tags: [],
    sha256: SAMPLE_HASH_A,
    fileSizeBytes: 1024,
    dedupeKey: 'local:tex_test_01:1.0.0',
    status: 'downloaded',
    source: {
      kind: 'local',
      provider: null,
      originRef: null,
      externalId: null,
      acquiredAt: '2026-12-31T00:00:00.000Z',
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
    resolution: { width: 512, height: 512 },
    hasAlpha: false,
    tiling: false,
    ...overrides,
  };
}

function makeCharacter(overrides: Partial<CharacterAssetEntry> = {}): CharacterAssetEntry {
  return {
    id: 'chr_slot_01',
    name: 'Slot 1 Reference',
    category: 'characters',
    path: '/assets/characters/chr_slot_01/model/base.glb',
    format: 'glb',
    version: '1.0.0',
    tags: [],
    sha256: null,
    fileSizeBytes: null,
    dedupeKey: 'local:chr_slot_01:1.0.0',
    status: 'planned',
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
        glbLoad: 'pending',
        skeletonCompatibility: 'pending',
        animationAvailability: 'pending',
        textureReferences: 'pending',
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
    rosterSlot: 1,
    model: {
      primaryAssetPath: '/assets/characters/chr_slot_01/model/base.glb',
      format: 'glb',
      originalPreserved: true,
      compression: 'none',
      triangleCount: null,
      meshCount: null,
      lods: [],
    },
    skeleton: {
      profileId: 'test_profile',
      rootBone: 'Root',
      boneCount: 2,
      missingRequiredBones: [],
      bindPose: 't-pose',
      hasSkinWeights: true,
    },
    materials: [
      {
        name: 'BaseMat',
        shaderType: 'toon',
        textureRefs: ['tex_missing'],
      },
    ],
    variants: [],
    animationSetRef: ['anm_missing'],
    ...overrides,
  };
}

describe('asset registry helpers', () => {
  it('prevents duplicate id, dedupeKey, and sha256 registrations', () => {
    const manifests = createEmptyManifests();
    const first = makeTexture();
    manifests.textures.entries.push(first);

    const { index, issues } = buildRegistryIndex(manifests, null);
    expect(issues).toEqual([]);
    expect(index.sizeSummary.totalBytes).toBe(1024);

    expect(
      canRegisterAsset(index, {
        id: 'tex_test_01',
        dedupeKey: 'other:key',
        sha256: SAMPLE_HASH_B,
      }),
    ).toEqual({
      allowed: false,
      reason: 'duplicate_id',
      existingAssetId: 'tex_test_01',
    });

    expect(
      canRegisterAsset(index, {
        id: 'tex_other',
        dedupeKey: 'local:tex_test_01:1.0.0',
        sha256: SAMPLE_HASH_B,
      }),
    ).toEqual({
      allowed: false,
      reason: 'duplicate_dedupe_key',
      existingAssetId: 'tex_test_01',
    });

    expect(
      canRegisterAsset(index, {
        id: 'tex_other',
        dedupeKey: 'other:key',
        sha256: SAMPLE_HASH_A.toUpperCase(),
      }),
    ).toEqual({
      allowed: false,
      reason: 'duplicate_sha256',
      existingAssetId: 'tex_test_01',
    });

    const dupResult = registerAssetInManifest(
      manifests.textures,
      index,
      makeTexture({ id: 'tex_dup', dedupeKey: 'other:dup' }),
    );
    expect(dupResult.ok).toBe(false);
    expect(dupResult.manifest.entries).toHaveLength(1);
  });

  it('validates skeleton compatibility against required bones', () => {
    const profile = {
      profileId: 'test_profile',
      label: 'Test Profile',
      rootBone: 'Root',
      requiredBones: ['Hips', 'Spine', 'Head'],
      optionalBones: [],
      bindPose: 't-pose' as const,
      sourceNote: 'unit test',
    };
    const char = makeCharacter();

    const missingIssues = validateSkeletonCompatibility(
      char.id,
      char.skeleton,
      profile,
      ['Hips', 'Spine'],
    );
    expect(missingIssues).toHaveLength(2);
    expect(missingIssues[0]?.message).toContain('Root');
    expect(missingIssues[1]?.message).toContain('Head');

    const okIssues = validateSkeletonCompatibility(
      char.id,
      char.skeleton,
      profile,
      ['Root', 'Hips', 'Spine', 'Head'],
    );
    expect(okIssues).toEqual([]);
  });

  it('detects broken cross-references and missing attribution on validated entries', () => {
    const manifests = createEmptyManifests();
    manifests.characters.entries.push(makeCharacter());

    const profiles: SkeletonProfilesFile = {
      schemaVersion: 2,
      profiles: [],
    };
    const refIssues = validateCrossReferences(manifests, profiles);
    expect(refIssues.some((i) => i.message.includes('tex_missing'))).toBe(true);
    expect(refIssues.some((i) => i.message.includes('anm_missing'))).toBe(true);
    expect(refIssues.some((i) => i.message.includes('test_profile'))).toBe(true);
    expect(refIssues.some((i) => i.message.includes('roster slot 1'))).toBe(
      true,
    );

    const licenseIssues = validateAttributionRecord(
      makeTexture({
        status: 'validated',
        attribution: {
          licenseId: null,
          author: null,
          copyrightNotice: null,
          commercialUseAllowed: null,
          modificationsAllowed: null,
          attributionRequired: true,
          attributionText: null,
          licenseDocumentPath: null,
        },
      }),
    );
    expect(licenseIssues.filter((i) => i.severity === 'error')).toHaveLength(3);
  });
});
