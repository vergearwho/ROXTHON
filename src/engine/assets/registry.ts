import {
  ASSET_CATEGORIES,
  ASSET_SCHEMA_VERSION,
  type AnyAssetEntry,
  type AssetCategory,
  type BudgetPolicy,
  type CharacterAssetEntry,
  type ManifestByCategory,
  type RegistryIndex,
  type SkeletonProfile,
  type SkeletonProfilesFile,
  type StatusCounts,
} from './manifestSchemas.ts';
import { DEFAULT_BUDGET_POLICY } from './qualityBudgets.ts';

export interface DuplicateCheckResult {
  readonly allowed: boolean;
  readonly reason?: 'duplicate_id' | 'duplicate_sha256' | 'duplicate_dedupe_key';
  readonly existingAssetId?: string;
}

export interface ValidationIssue {
  readonly gate:
    | 'schema'
    | 'integrity'
    | 'duplicate'
    | 'glb'
    | 'skeleton'
    | 'animation'
    | 'reference'
    | 'license'
    | 'budget';
  readonly severity: 'error' | 'warning';
  readonly assetId?: string;
  readonly message: string;
}

function createEmptyStatusCounts(): StatusCounts {
  return {
    planned: 0,
    approved: 0,
    acquiring: 0,
    downloaded: 0,
    validated: 0,
    rejected: 0,
    deprecated: 0,
  };
}

export function buildRegistryIndex(
  manifests: ManifestByCategory,
  generatedAt: string | null,
  budgetPolicy: BudgetPolicy = DEFAULT_BUDGET_POLICY,
): { readonly index: RegistryIndex; readonly issues: readonly ValidationIssue[] } {
  const issues: ValidationIssue[] = [];
  const idIndex: RegistryIndex['idIndex'] = {};
  const checksumIndex: RegistryIndex['checksumIndex'] = {};
  const dedupeKeyIndex: RegistryIndex['dedupeKeyIndex'] = {};
  const byCategoryBytes: RegistryIndex['sizeSummary']['byCategoryBytes'] = {
    characters: 0,
    animations: 0,
    stages: 0,
    textures: 0,
    audio: 0,
    effects: 0,
    ui: 0,
  };
  let totalBytes = 0;

  const manifestMeta = {} as RegistryIndex['manifests'];

  for (const category of ASSET_CATEGORIES) {
    const manifest = manifests[category];
    const statusCounts = createEmptyStatusCounts();
    const entries = manifest.entries as readonly AnyAssetEntry[];

    for (const entry of entries) {
      statusCounts[entry.status] += 1;

      if (Object.hasOwn(idIndex, entry.id)) {
        issues.push({
          gate: 'duplicate',
          severity: 'error',
          assetId: entry.id,
          message: `Duplicate asset id "${entry.id}" detected in ${category}.`,
        });
      } else {
        idIndex[entry.id] = {
          category: entry.category,
          path: entry.path,
          status: entry.status,
        };
      }

      if (Object.hasOwn(dedupeKeyIndex, entry.dedupeKey)) {
        issues.push({
          gate: 'duplicate',
          severity: 'error',
          assetId: entry.id,
          message: `Duplicate dedupeKey "${entry.dedupeKey}" conflicts with existing asset "${dedupeKeyIndex[entry.dedupeKey]}".`,
        });
      } else {
        dedupeKeyIndex[entry.dedupeKey] = entry.id;
      }

      if (entry.sha256 !== null) {
        const normalizedHash = entry.sha256.toLowerCase();
        const existingId = checksumIndex[normalizedHash];
        if (existingId !== undefined) {
          issues.push({
            gate: 'duplicate',
            severity: 'error',
            assetId: entry.id,
            message: `Duplicate sha256 "${normalizedHash}" conflicts with existing asset "${existingId}".`,
          });
        } else {
          checksumIndex[normalizedHash] = entry.id;
        }
      }

      if (entry.fileSizeBytes !== null) {
        byCategoryBytes[category] += entry.fileSizeBytes;
        totalBytes += entry.fileSizeBytes;
      }
    }

    manifestMeta[category] = {
      path: `/assets/manifests/${category}.manifest.json`,
      entryCount: entries.length,
      statusCounts,
    };
  }

  const assignedSlots = manifests.characters.rosterSlots.filter(
    (slot) => slot.status === 'assigned',
  ).length;
  const totalSlots = manifests.characters.rosterSlots.length;

  return {
    index: {
      schemaVersion: ASSET_SCHEMA_VERSION,
      generatedAt,
      manifests: manifestMeta,
      rosterSummary: {
        totalSlots,
        assignedSlots,
        unassignedSlots: totalSlots - assignedSlots,
      },
      idIndex,
      checksumIndex,
      dedupeKeyIndex,
      sizeSummary: {
        totalBytes,
        byCategoryBytes,
      },
      budgetPolicy,
    },
    issues,
  };
}

export function canRegisterAsset(
  index: RegistryIndex,
  candidate: Pick<AnyAssetEntry, 'id' | 'dedupeKey' | 'sha256'>,
): DuplicateCheckResult {
  if (Object.hasOwn(index.idIndex, candidate.id)) {
    return {
      allowed: false,
      reason: 'duplicate_id',
      existingAssetId: candidate.id,
    };
  }
  const existingByKey = index.dedupeKeyIndex[candidate.dedupeKey];
  if (existingByKey !== undefined) {
    return {
      allowed: false,
      reason: 'duplicate_dedupe_key',
      existingAssetId: existingByKey,
    };
  }
  if (candidate.sha256 !== null) {
    const existingByHash = index.checksumIndex[candidate.sha256.toLowerCase()];
    if (existingByHash !== undefined) {
      return {
        allowed: false,
        reason: 'duplicate_sha256',
        existingAssetId: existingByHash,
      };
    }
  }
  return { allowed: true };
}

export function registerAssetInManifest<K extends AssetCategory>(
  manifest: ManifestByCategory[K],
  index: RegistryIndex,
  entry: ManifestByCategory[K]['entries'][number],
): {
  readonly ok: boolean;
  readonly manifest: ManifestByCategory[K];
  readonly check: DuplicateCheckResult;
} {
  const check = canRegisterAsset(index, entry);
  if (!check.allowed) {
    return { ok: false, manifest, check };
  }
  return {
    ok: true,
    check,
    manifest: {
      ...manifest,
      entries: [...manifest.entries, entry],
    } as ManifestByCategory[K],
  };
}

export function validateSkeletonCompatibility(
  characterId: string,
  characterSkeleton: CharacterAssetEntry['skeleton'],
  profile: SkeletonProfile | undefined,
  actualBoneNames: readonly string[],
): readonly ValidationIssue[] {
  const issues: ValidationIssue[] = [];

  if (characterSkeleton.profileId === null) {
    issues.push({
      gate: 'skeleton',
      severity: 'error',
      assetId: characterId,
      message: 'Character has no skeleton.profileId assigned.',
    });
    return issues;
  }

  if (!profile) {
    issues.push({
      gate: 'skeleton',
      severity: 'error',
      assetId: characterId,
      message: `Referenced skeleton profile "${characterSkeleton.profileId}" does not exist in skeleton-profiles.json.`,
    });
    return issues;
  }

  const boneSet = new Set(actualBoneNames);
  if (!boneSet.has(profile.rootBone)) {
    issues.push({
      gate: 'skeleton',
      severity: 'error',
      assetId: characterId,
      message: `Missing required root bone "${profile.rootBone}" for skeleton profile "${profile.profileId}".`,
    });
  }

  const missing = profile.requiredBones.filter((bone) => !boneSet.has(bone));
  if (missing.length > 0) {
    issues.push({
      gate: 'skeleton',
      severity: 'error',
      assetId: characterId,
      message: `Missing required bones for "${profile.profileId}": ${missing.join(', ')}.`,
    });
  }

  return issues;
}

export function validateAttributionRecord(
  entry: Pick<AnyAssetEntry, 'id' | 'status' | 'attribution'>,
): readonly ValidationIssue[] {
  const issues: ValidationIssue[] = [];
  if (entry.status !== 'validated') {
    return issues;
  }
  const attr = entry.attribution;
  if (!attr.licenseId) {
    issues.push({
      gate: 'license',
      severity: 'error',
      assetId: entry.id,
      message: 'Validated asset is missing attribution.licenseId.',
    });
  }
  if (!attr.author) {
    issues.push({
      gate: 'license',
      severity: 'error',
      assetId: entry.id,
      message: 'Validated asset is missing attribution.author.',
    });
  }
  if (attr.commercialUseAllowed === null) {
    issues.push({
      gate: 'license',
      severity: 'warning',
      assetId: entry.id,
      message: 'Validated asset has not recorded attribution.commercialUseAllowed.',
    });
  }
  if (attr.attributionRequired === true && !attr.attributionText) {
    issues.push({
      gate: 'license',
      severity: 'error',
      assetId: entry.id,
      message: 'attribution.attributionText is required when attributionRequired is true.',
    });
  }
  return issues;
}

export function validateCrossReferences(
  manifests: ManifestByCategory,
  skeletonProfiles: SkeletonProfilesFile,
): readonly ValidationIssue[] {
  const issues: ValidationIssue[] = [];
  const profileIds = new Set(
    skeletonProfiles.profiles.map((profile) => profile.profileId),
  );
  const textureIds = new Set(manifests.textures.entries.map((e) => e.id));
  const animationIds = new Set(manifests.animations.entries.map((e) => e.id));
  const stageIds = new Set(manifests.stages.entries.map((e) => e.id));
  const effectIds = new Set(manifests.effects.entries.map((e) => e.id));
  const characterIds = new Set(manifests.characters.entries.map((e) => e.id));

  // Verify roster slot assignment integrity.
  for (const slot of manifests.characters.rosterSlots) {
    if (slot.status === 'assigned' && slot.characterId !== null) {
      if (!characterIds.has(slot.characterId)) {
        issues.push({
          gate: 'reference',
          severity: 'error',
          assetId: slot.characterId,
          message: `Assigned roster slot ${slot.slot} references missing character entry "${slot.characterId}".`,
        });
      }
    }
  }

  for (const char of manifests.characters.entries) {
    const slot = manifests.characters.rosterSlots.find(
      (s) => s.slot === char.rosterSlot,
    );
    if (!slot || slot.status !== 'assigned' || slot.characterId !== char.id) {
      issues.push({
        gate: 'reference',
        severity: 'error',
        assetId: char.id,
        message: `Character "${char.id}" references roster slot ${char.rosterSlot}, which is not assigned to this character.`,
      });
    }
    if (
      char.skeleton.profileId !== null &&
      !profileIds.has(char.skeleton.profileId)
    ) {
      issues.push({
        gate: 'skeleton',
        severity: 'error',
        assetId: char.id,
        message: `Character references unknown skeleton profile "${char.skeleton.profileId}".`,
      });
    }
    for (const mat of char.materials) {
      for (const texId of mat.textureRefs) {
        if (!textureIds.has(texId)) {
          issues.push({
            gate: 'reference',
            severity: 'error',
            assetId: char.id,
            message: `Material "${mat.name}" references missing texture "${texId}".`,
          });
        }
      }
    }
    for (const variant of char.variants) {
      for (const texId of Object.values(variant.textureOverrides)) {
        if (!textureIds.has(texId)) {
          issues.push({
            gate: 'reference',
            severity: 'error',
            assetId: char.id,
            message: `Variant "${variant.variantId}" references missing texture "${texId}".`,
          });
        }
      }
    }
    for (const animId of char.animationSetRef) {
      if (!animationIds.has(animId)) {
        issues.push({
          gate: 'animation',
          severity: 'error',
          assetId: char.id,
          message: `Character references missing animation "${animId}".`,
        });
      }
    }
  }

  for (const anim of manifests.animations.entries) {
    if (
      anim.skeletonProfileId !== null &&
      !profileIds.has(anim.skeletonProfileId)
    ) {
      issues.push({
        gate: 'skeleton',
        severity: 'error',
        assetId: anim.id,
        message: `Animation references unknown skeleton profile "${anim.skeletonProfileId}".`,
      });
    }
    for (const charId of anim.appliesToCharacterIds) {
      if (!characterIds.has(charId)) {
        issues.push({
          gate: 'reference',
          severity: 'error',
          assetId: anim.id,
          message: `Animation references missing character "${charId}".`,
        });
      }
    }
  }

  for (const stage of manifests.stages.entries) {
    for (const bgId of stage.backgroundRefs) {
      if (!stageIds.has(bgId)) {
        issues.push({
          gate: 'reference',
          severity: 'error',
          assetId: stage.id,
          message: `Stage references missing background "${bgId}".`,
        });
      }
    }
    for (const prop of stage.propRefs) {
      if (!stageIds.has(prop.assetId)) {
        issues.push({
          gate: 'reference',
          severity: 'error',
          assetId: stage.id,
          message: `Stage references missing prop "${prop.assetId}".`,
        });
      }
    }
    for (const texId of stage.textureRefs) {
      if (!textureIds.has(texId)) {
        issues.push({
          gate: 'reference',
          severity: 'error',
          assetId: stage.id,
          message: `Stage references missing texture "${texId}".`,
        });
      }
    }
    if (
      stage.environmentMapTextureRef !== null &&
      !textureIds.has(stage.environmentMapTextureRef)
    ) {
      issues.push({
        gate: 'reference',
        severity: 'error',
        assetId: stage.id,
        message: `Stage references missing environmentMapTextureRef "${stage.environmentMapTextureRef}".`,
      });
    }
  }

  for (const effect of manifests.effects.entries) {
    for (const texId of effect.textureRefs) {
      if (!textureIds.has(texId)) {
        issues.push({
          gate: 'reference',
          severity: 'error',
          assetId: effect.id,
          message: `Effect references missing texture "${texId}".`,
        });
      }
    }
    if (
      effect.mobileFallbackAssetId !== null &&
      !effectIds.has(effect.mobileFallbackAssetId)
    ) {
      issues.push({
        gate: 'reference',
        severity: 'error',
        assetId: effect.id,
        message: `Effect references missing mobileFallbackAssetId "${effect.mobileFallbackAssetId}".`,
      });
    }
  }

  return issues;
}
