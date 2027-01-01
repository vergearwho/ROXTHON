import type { GlbInspectionResult } from './glbValidator.ts';
import type { CharacterAssetEntry } from './manifestSchemas.ts';

/**
 * Derives a deterministic asset ID strictly from the original GLB filename
 * without inventing fictional character names.
 */
export function deriveCharacterIdFromFilename(fileName: string): string {
  const base = fileName.replace(/\.glb$/i, '');
  const slug = base
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '');
  if (slug.length === 0) {
    throw new Error(
      `Cannot derive a valid character ID from filename "${fileName}".`,
    );
  }
  return `chr_${slug}`;
}

export interface BuildCharacterEntryInput {
  readonly id: string;
  readonly rosterSlot: number;
  readonly fileName: string;
  readonly sha256: string;
  readonly fileSizeBytes: number;
  readonly acquiredAt: string;
  readonly glbInspection: GlbInspectionResult;
  readonly expectedAnimationCount?: number | null;
}

/**
 * Builds a schemaVersion 2 CharacterAssetEntry from real extracted file bytes
 * and actual GLB inspection output. Marks status strictly as "downloaded" (never
 * "validated") until licensing, skeleton profile, and runtime loading checks pass.
 */
export function buildCharacterEntryFromGlb(
  input: BuildCharacterEntryInput,
): CharacterAssetEntry {
  const assetPath = `/assets/characters/${input.fileName}`;
  const { glbInspection } = input;
  const expectedAnims = input.expectedAnimationCount ?? null;
  const animCount = glbInspection.animationNames.length;
  const animNote =
    expectedAnims === null
      ? `Embedded animation clips detected: ${animCount}.`
      : animCount === expectedAnims
        ? `Embedded animation clips detected: ${animCount} (matches expected ${expectedAnims}).`
        : `Embedded animation clip count mismatch: found ${animCount}, expected ${expectedAnims}.`;

  const compression = glbInspection.extensionsRequired.includes(
    'KHR_draco_mesh_compression',
  )
    ? 'draco'
    : glbInspection.extensionsRequired.includes('EXT_meshopt_compression')
      ? 'meshopt'
      : 'none';

  const notes: string[] = [
    `Original filename preserved: ${input.fileName}`,
    animNote,
    ...glbInspection.warnings,
    ...glbInspection.errors.map((err) => `GLB error: ${err}`),
  ];

  return {
    id: input.id,
    name: input.fileName.replace(/\.glb$/i, ''),
    category: 'characters',
    path: assetPath,
    format: 'glb',
    version: '1.0.0',
    tags: ['opengame', 'original'],
    sha256: input.sha256.toLowerCase(),
    fileSizeBytes: input.fileSizeBytes,
    dedupeKey: `opengame:${input.fileName}:1.0.0`,
    status: 'downloaded',
    source: {
      kind: 'external',
      provider: 'OpenGame',
      originRef: null,
      externalId: input.fileName,
      acquiredAt: input.acquiredAt,
    },
    verification: {
      verifiedAt: null,
      verifiedBy: null,
      checks: {
        fileIntegrity: 'pass',
        glbLoad: glbInspection.valid ? 'pending' : 'fail',
        skeletonCompatibility: 'pending',
        animationAvailability:
          expectedAnims === null
            ? 'pending'
            : animCount === expectedAnims
              ? 'pass'
              : 'fail',
        textureReferences:
          glbInspection.externalImageUris.length === 0 ? 'pass' : 'pending',
        sizeBudget: 'pending',
        licenseRecord: 'pending',
      },
      notes,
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
    rosterSlot: input.rosterSlot,
    model: {
      primaryAssetPath: assetPath,
      format: 'glb',
      originalPreserved: true,
      compression,
      triangleCount: null,
      meshCount: glbInspection.meshCount,
      lods: [],
    },
    skeleton: {
      profileId: null,
      rootBone: glbInspection.jointNodeNames[0] ?? null,
      boneCount: glbInspection.jointNodeNames.length,
      missingRequiredBones: [],
      bindPose: 'unknown',
      hasSkinWeights: glbInspection.skinCount > 0,
    },
    materials: [],
    variants: [],
    animationSetRef: [],
  };
}
