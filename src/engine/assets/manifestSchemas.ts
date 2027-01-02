import { z } from 'zod';

export const ASSET_SCHEMA_VERSION = 2 as const;
// Active playable roster size (restore to 10 when Vahan Melkonyan's original GLB is re-added).
export const CHARACTER_ROSTER_SLOT_COUNT = 9 as const;

export const ASSET_CATEGORIES = [
  'characters',
  'animations',
  'stages',
  'textures',
  'audio',
  'effects',
  'ui',
] as const;

export const AssetCategorySchema = z.enum(ASSET_CATEGORIES);
export type AssetCategory = z.infer<typeof AssetCategorySchema>;

export const ASSET_STATUSES = [
  'planned',
  'approved',
  'acquiring',
  'downloaded',
  'validated',
  'rejected',
  'deprecated',
] as const;

export const AssetStatusSchema = z.enum(ASSET_STATUSES);
export type AssetStatus = z.infer<typeof AssetStatusSchema>;

export const CHECK_RESULTS = ['pending', 'pass', 'fail', 'n/a'] as const;
export const CheckResultSchema = z.enum(CHECK_RESULTS);
export type CheckResult = z.infer<typeof CheckResultSchema>;

export const ANIMATION_GROUPS = [
  'locomotion',
  'offense_punch',
  'offense_kick',
  'defense_mobility',
  'hit_reactions',
  'knockdown_recovery',
  'outcome',
] as const;
export const AnimationGroupSchema = z.enum(ANIMATION_GROUPS);
export type AnimationGroup = z.infer<typeof AnimationGroupSchema>;

export const Sha256Schema = z.string().regex(/^[a-fA-F0-9]{64}$/);
export const AssetPathSchema = z
  .string()
  .min(1)
  .refine(
    (value) => value.startsWith('/assets/') && !value.includes('..'),
    'Asset path must start with "/assets/" and must not contain ".."',
  );

export const AssetSourceSchema = z
  .object({
    kind: z.enum(['local', 'external', 'commissioned']),
    provider: z.string().min(1).nullable(),
    originRef: z.string().min(1).nullable(),
    externalId: z.string().min(1).nullable(),
    acquiredAt: z.string().min(1).nullable(),
  })
  .strict();
export type AssetSource = z.infer<typeof AssetSourceSchema>;

export const VerificationChecksSchema = z
  .object({
    fileIntegrity: CheckResultSchema,
    glbLoad: CheckResultSchema,
    skeletonCompatibility: CheckResultSchema,
    animationAvailability: CheckResultSchema,
    textureReferences: CheckResultSchema,
    sizeBudget: CheckResultSchema,
    licenseRecord: CheckResultSchema,
  })
  .strict();
export type VerificationChecks = z.infer<typeof VerificationChecksSchema>;

export const AssetVerificationSchema = z
  .object({
    verifiedAt: z.string().min(1).nullable(),
    verifiedBy: z.string().min(1).nullable(),
    checks: VerificationChecksSchema,
    notes: z.array(z.string()),
  })
  .strict();
export type AssetVerification = z.infer<typeof AssetVerificationSchema>;

export const AssetAttributionSchema = z
  .object({
    licenseId: z.string().min(1).nullable(),
    author: z.string().min(1).nullable(),
    copyrightNotice: z.string().min(1).nullable(),
    commercialUseAllowed: z.boolean().nullable(),
    modificationsAllowed: z.boolean().nullable(),
    attributionRequired: z.boolean().nullable(),
    attributionText: z.string().min(1).nullable(),
    licenseDocumentPath: z.string().min(1).nullable(),
  })
  .strict();
export type AssetAttribution = z.infer<typeof AssetAttributionSchema>;

function isOnDiskStatus(status: AssetStatus): boolean {
  return status === 'downloaded' || status === 'validated';
}

function createBaseEntryShape<C extends AssetCategory>(category: C) {
  return {
    id: z.string().min(1),
    name: z.string().min(1),
    category: z.literal(category),
    path: AssetPathSchema,
    format: z.string().min(1),
    version: z.string().min(1),
    tags: z.array(z.string()),
    sha256: Sha256Schema.nullable(),
    fileSizeBytes: z.number().int().min(0).nullable(),
    dedupeKey: z.string().min(1),
    status: AssetStatusSchema,
    source: AssetSourceSchema,
    verification: AssetVerificationSchema,
    attribution: AssetAttributionSchema,
  };
}

function refineBaseAssetEntry(
  entry: {
    status: AssetStatus;
    sha256: string | null;
    fileSizeBytes: number | null;
    verification: AssetVerification;
    attribution: AssetAttribution;
  },
  ctx: z.RefinementCtx,
): void {
  if (isOnDiskStatus(entry.status)) {
    if (entry.sha256 === null) {
      ctx.addIssue({
        code: 'custom',
        path: ['sha256'],
        message: 'sha256 is required when status is downloaded or validated',
      });
    }
    if (entry.fileSizeBytes === null) {
      ctx.addIssue({
        code: 'custom',
        path: ['fileSizeBytes'],
        message:
          'fileSizeBytes is required when status is downloaded or validated',
      });
    }
  }

  if (entry.status === 'validated') {
    if (entry.verification.verifiedAt === null) {
      ctx.addIssue({
        code: 'custom',
        path: ['verification', 'verifiedAt'],
        message: 'verifiedAt is required when status is validated',
      });
    }
    if (entry.attribution.licenseId === null) {
      ctx.addIssue({
        code: 'custom',
        path: ['attribution', 'licenseId'],
        message: 'attribution.licenseId is required when status is validated',
      });
    }
    if (entry.attribution.author === null) {
      ctx.addIssue({
        code: 'custom',
        path: ['attribution', 'author'],
        message: 'attribution.author is required when status is validated',
      });
    }
    if (
      entry.attribution.attributionRequired === true &&
      entry.attribution.attributionText === null
    ) {
      ctx.addIssue({
        code: 'custom',
        path: ['attribution', 'attributionText'],
        message:
          'attribution.attributionText is required when attributionRequired is true',
      });
    }
  }
}

export const CharacterRosterSlotSchema = z
  .object({
    slot: z.number().int().min(1).max(CHARACTER_ROSTER_SLOT_COUNT),
    status: z.enum(['unassigned', 'assigned']),
    characterId: z.string().min(1).nullable(),
    displayName: z.string().min(1).nullable(),
  })
  .strict()
  .superRefine((slot, ctx) => {
    if (slot.status === 'unassigned') {
      if (slot.characterId !== null || slot.displayName !== null) {
        ctx.addIssue({
          code: 'custom',
          message:
            'Unassigned roster slots must keep characterId and displayName as null',
        });
      }
    } else if (slot.characterId === null || slot.displayName === null) {
      ctx.addIssue({
        code: 'custom',
        message:
          'Assigned roster slots must define both characterId and displayName',
      });
    }
  });
export type CharacterRosterSlot = z.infer<typeof CharacterRosterSlotSchema>;

export const CharacterEntrySchema = z
  .object({
    ...createBaseEntryShape('characters'),
    rosterSlot: z.number().int().min(1).max(CHARACTER_ROSTER_SLOT_COUNT),
    model: z
      .object({
        primaryAssetPath: AssetPathSchema,
        format: z.literal('glb'),
        originalPreserved: z.boolean(),
        compression: z.enum(['none', 'draco', 'meshopt']),
        triangleCount: z.number().int().min(0).nullable(),
        meshCount: z.number().int().min(0).nullable(),
        lods: z.array(
          z
            .object({
              level: z.number().int().min(1),
              path: AssetPathSchema,
              triangleCount: z.number().int().min(0).nullable(),
            })
            .strict(),
        ),
      })
      .strict(),
    skeleton: z
      .object({
        profileId: z.string().min(1).nullable(),
        rootBone: z.string().min(1).nullable(),
        boneCount: z.number().int().min(0).nullable(),
        missingRequiredBones: z.array(z.string()),
        bindPose: z.enum(['t-pose', 'a-pose', 'other', 'unknown']),
        hasSkinWeights: z.boolean().nullable(),
      })
      .strict(),
    materials: z.array(
      z
        .object({
          name: z.string().min(1),
          shaderType: z.enum(['toon', 'pbr', 'custom']),
          textureRefs: z.array(z.string().min(1)),
        })
        .strict(),
    ),
    variants: z.array(
      z
        .object({
          variantId: z.string().min(1),
          label: z.string().min(1),
          kind: z.enum(['color', 'outfit', 'both']),
          textureOverrides: z.record(z.string(), z.string().min(1)),
          materialOverrides: z.record(z.string(), z.unknown()),
          alternateGlbPath: AssetPathSchema.nullable(),
        })
        .strict(),
    ),
    animationSetRef: z.array(z.string().min(1)),
  })
  .strict()
  .superRefine(refineBaseAssetEntry);
export type CharacterAssetEntry = z.infer<typeof CharacterEntrySchema>;

export const CharactersManifestSchema = z
  .object({
    schemaVersion: z.literal(ASSET_SCHEMA_VERSION),
    category: z.literal('characters'),
    rosterSlots: z
      .array(CharacterRosterSlotSchema)
      .length(CHARACTER_ROSTER_SLOT_COUNT),
    entries: z.array(CharacterEntrySchema),
  })
  .strict()
  .superRefine((manifest, ctx) => {
    const seen = new Set<number>();
    for (const slot of manifest.rosterSlots) {
      if (seen.has(slot.slot)) {
        ctx.addIssue({
          code: 'custom',
          path: ['rosterSlots'],
          message: `Duplicate roster slot number: ${slot.slot}`,
        });
      }
      seen.add(slot.slot);
    }
  });

export const AnimationEntrySchema = z
  .object({
    ...createBaseEntryShape('animations'),
    animationGroup: AnimationGroupSchema,
    clipRole: z.string().min(1),
    skeletonProfileId: z.string().min(1).nullable(),
    retargetable: z.boolean(),
    rootMotion: z.enum(['in_place', 'root_motion']),
    clipName: z.string().min(1).nullable(),
    fps: z.number().positive().nullable(),
    durationFrames: z.number().int().min(1).nullable(),
    durationSeconds: z.number().positive().nullable(),
    loop: z.boolean(),
    appliesToCharacterIds: z.array(z.string().min(1)),
  })
  .strict()
  .superRefine(refineBaseAssetEntry);
export type AnimationAssetEntry = z.infer<typeof AnimationEntrySchema>;

export const AnimationsManifestSchema = z
  .object({
    schemaVersion: z.literal(ASSET_SCHEMA_VERSION),
    category: z.literal('animations'),
    entries: z.array(AnimationEntrySchema),
  })
  .strict();

export const StageEntrySchema = z
  .object({
    ...createBaseEntryShape('stages'),
    environmentKind: z.enum(['stage', 'background', 'prop']),
    bounds: z
      .object({
        width: z.number().positive(),
        depth: z.number().positive(),
        height: z.number().positive(),
      })
      .strict()
      .nullable(),
    backgroundRefs: z.array(z.string().min(1)),
    propRefs: z.array(
      z
        .object({
          assetId: z.string().min(1),
          instanced: z.boolean(),
        })
        .strict(),
    ),
    textureRefs: z.array(z.string().min(1)),
    lightingPresetId: z.string().min(1).nullable(),
    environmentMapTextureRef: z.string().min(1).nullable(),
    mobileBudgetTier: z.enum(['low', 'medium', 'high']).nullable(),
  })
  .strict()
  .superRefine((entry, ctx) => {
    refineBaseAssetEntry(entry, ctx);
    if (entry.environmentKind === 'stage' && entry.bounds === null) {
      ctx.addIssue({
        code: 'custom',
        path: ['bounds'],
        message: 'bounds are required for entries with environmentKind="stage"',
      });
    }
  });
export type StageAssetEntry = z.infer<typeof StageEntrySchema>;

export const StagesManifestSchema = z
  .object({
    schemaVersion: z.literal(ASSET_SCHEMA_VERSION),
    category: z.literal('stages'),
    entries: z.array(StageEntrySchema),
  })
  .strict();

export const TextureEntrySchema = z
  .object({
    ...createBaseEntryShape('textures'),
    colorSpace: z.enum(['srgb', 'linear']),
    usage: z.enum([
      'albedo',
      'normal',
      'roughness',
      'metalness',
      'ao',
      'emissive',
      'toon_ramp',
      'vfx',
      'ui',
      'env',
    ]),
    compression: z.enum(['none', 'ktx2', 'webp', 'png']),
    resolution: z
      .object({
        width: z.number().int().min(1),
        height: z.number().int().min(1),
      })
      .strict()
      .nullable(),
    hasAlpha: z.boolean(),
    tiling: z.boolean(),
  })
  .strict()
  .superRefine(refineBaseAssetEntry);
export type TextureAssetEntry = z.infer<typeof TextureEntrySchema>;

export const TexturesManifestSchema = z
  .object({
    schemaVersion: z.literal(ASSET_SCHEMA_VERSION),
    category: z.literal('textures'),
    entries: z.array(TextureEntrySchema),
  })
  .strict();

export const AudioEntrySchema = z
  .object({
    ...createBaseEntryShape('audio'),
    audioKind: z.enum([
      'ui',
      'music',
      'ambience',
      'sfx_impact',
      'sfx_special',
      'voice',
    ]),
    bus: z.enum(['master', 'bgm', 'sfx', 'ui', 'voice']),
    formats: z.array(z.enum(['webm', 'ogg', 'mp3', 'm4a', 'wav'])).min(1),
    durationSeconds: z.number().positive().nullable(),
    sampleRateHz: z.number().int().positive().nullable(),
    channels: z.number().int().min(1).max(8).nullable(),
    loop: z.boolean(),
    preloadPolicy: z.enum(['eager', 'lazy', 'stream']),
  })
  .strict()
  .superRefine(refineBaseAssetEntry);
export type AudioAssetEntry = z.infer<typeof AudioEntrySchema>;

export const AudioManifestSchema = z
  .object({
    schemaVersion: z.literal(ASSET_SCHEMA_VERSION),
    category: z.literal('audio'),
    entries: z.array(AudioEntrySchema),
  })
  .strict();

export const EffectEntrySchema = z
  .object({
    ...createBaseEntryShape('effects'),
    effectKind: z.enum(['combat_particle', 'special_attack', 'impact']),
    renderer: z.enum(['particles', 'shader', 'mesh', 'post']),
    textureRefs: z.array(z.string().min(1)),
    maxParticles: z.number().int().min(0).nullable(),
    mobileFallbackAssetId: z.string().min(1).nullable(),
    drawCallBudget: z.number().int().min(0).nullable(),
  })
  .strict()
  .superRefine(refineBaseAssetEntry);
export type EffectAssetEntry = z.infer<typeof EffectEntrySchema>;

export const EffectsManifestSchema = z
  .object({
    schemaVersion: z.literal(ASSET_SCHEMA_VERSION),
    category: z.literal('effects'),
    entries: z.array(EffectEntrySchema),
  })
  .strict();

export const UiEntrySchema = z
  .object({
    ...createBaseEntryShape('ui'),
    kind: z.enum(['icon', 'portrait', 'sprite', 'font', 'atlas', 'layout']),
  })
  .strict()
  .superRefine(refineBaseAssetEntry);
export type UiAssetEntry = z.infer<typeof UiEntrySchema>;

export const UiManifestSchema = z
  .object({
    schemaVersion: z.literal(ASSET_SCHEMA_VERSION),
    category: z.literal('ui'),
    entries: z.array(UiEntrySchema),
  })
  .strict();

export const MANIFEST_SCHEMAS = {
  characters: CharactersManifestSchema,
  animations: AnimationsManifestSchema,
  stages: StagesManifestSchema,
  textures: TexturesManifestSchema,
  audio: AudioManifestSchema,
  effects: EffectsManifestSchema,
  ui: UiManifestSchema,
} as const;

export type ManifestByCategory = {
  [K in AssetCategory]: z.infer<(typeof MANIFEST_SCHEMAS)[K]>;
};

export type AnyAssetEntry =
  | CharacterAssetEntry
  | AnimationAssetEntry
  | StageAssetEntry
  | TextureAssetEntry
  | AudioAssetEntry
  | EffectAssetEntry
  | UiAssetEntry;

export const SkeletonProfileSchema = z
  .object({
    profileId: z.string().min(1),
    label: z.string().min(1),
    rootBone: z.string().min(1),
    requiredBones: z.array(z.string().min(1)),
    optionalBones: z.array(z.string().min(1)),
    bindPose: z.enum(['t-pose', 'a-pose', 'other']),
    sourceNote: z.string().min(1),
  })
  .strict();
export type SkeletonProfile = z.infer<typeof SkeletonProfileSchema>;

export const SkeletonProfilesFileSchema = z
  .object({
    schemaVersion: z.literal(ASSET_SCHEMA_VERSION),
    profiles: z.array(SkeletonProfileSchema),
  })
  .strict()
  .superRefine((file, ctx) => {
    const seen = new Set<string>();
    for (const profile of file.profiles) {
      if (seen.has(profile.profileId)) {
        ctx.addIssue({
          code: 'custom',
          path: ['profiles'],
          message: `Duplicate skeleton profileId: ${profile.profileId}`,
        });
      }
      seen.add(profile.profileId);
    }
  });
export type SkeletonProfilesFile = z.infer<typeof SkeletonProfilesFileSchema>;

export const BudgetProfileThresholdsSchema = z
  .object({
    maxCharacterGlbBytes: z.number().int().positive().nullable(),
    maxCharacterTriangles: z.number().int().positive().nullable(),
    maxTextureResolution: z.number().int().positive().nullable(),
    maxStageBytes: z.number().int().positive().nullable(),
    maxAudioPreloadBytes: z.number().int().positive().nullable(),
  })
  .strict();
export type BudgetProfileThresholds = z.infer<
  typeof BudgetProfileThresholdsSchema
>;

export const BudgetPolicySchema = z
  .object({
    enforced: z.boolean(),
    note: z.string().min(1),
    profiles: z
      .object({
        desktop: BudgetProfileThresholdsSchema,
        mobile: BudgetProfileThresholdsSchema,
      })
      .strict(),
  })
  .strict();
export type BudgetPolicy = z.infer<typeof BudgetPolicySchema>;

export const StatusCountsSchema = z
  .object({
    planned: z.number().int().min(0),
    approved: z.number().int().min(0),
    acquiring: z.number().int().min(0),
    downloaded: z.number().int().min(0),
    validated: z.number().int().min(0),
    rejected: z.number().int().min(0),
    deprecated: z.number().int().min(0),
  })
  .strict();
export type StatusCounts = z.infer<typeof StatusCountsSchema>;

export const RegistryIndexSchema = z
  .object({
    schemaVersion: z.literal(ASSET_SCHEMA_VERSION),
    generatedAt: z.string().min(1).nullable(),
    manifests: z
      .object({
        characters: z
          .object({
            path: z.string().min(1),
            entryCount: z.number().int().min(0),
            statusCounts: StatusCountsSchema,
          })
          .strict(),
        animations: z
          .object({
            path: z.string().min(1),
            entryCount: z.number().int().min(0),
            statusCounts: StatusCountsSchema,
          })
          .strict(),
        stages: z
          .object({
            path: z.string().min(1),
            entryCount: z.number().int().min(0),
            statusCounts: StatusCountsSchema,
          })
          .strict(),
        textures: z
          .object({
            path: z.string().min(1),
            entryCount: z.number().int().min(0),
            statusCounts: StatusCountsSchema,
          })
          .strict(),
        audio: z
          .object({
            path: z.string().min(1),
            entryCount: z.number().int().min(0),
            statusCounts: StatusCountsSchema,
          })
          .strict(),
        effects: z
          .object({
            path: z.string().min(1),
            entryCount: z.number().int().min(0),
            statusCounts: StatusCountsSchema,
          })
          .strict(),
        ui: z
          .object({
            path: z.string().min(1),
            entryCount: z.number().int().min(0),
            statusCounts: StatusCountsSchema,
          })
          .strict(),
      })
      .strict(),
    rosterSummary: z
      .object({
        totalSlots: z.number().int().min(0),
        assignedSlots: z.number().int().min(0),
        unassignedSlots: z.number().int().min(0),
      })
      .strict(),
    idIndex: z.record(
      z.string(),
      z
        .object({
          category: AssetCategorySchema,
          path: AssetPathSchema,
          status: AssetStatusSchema,
        })
        .strict(),
    ),
    checksumIndex: z.record(z.string(), z.string().min(1)),
    dedupeKeyIndex: z.record(z.string(), z.string().min(1)),
    sizeSummary: z
      .object({
        totalBytes: z.number().int().min(0),
        byCategoryBytes: z
          .object({
            characters: z.number().int().min(0),
            animations: z.number().int().min(0),
            stages: z.number().int().min(0),
            textures: z.number().int().min(0),
            audio: z.number().int().min(0),
            effects: z.number().int().min(0),
            ui: z.number().int().min(0),
          })
          .strict(),
      })
      .strict(),
    budgetPolicy: BudgetPolicySchema,
  })
  .strict();
export type RegistryIndex = z.infer<typeof RegistryIndexSchema>;

export function parseAssetManifest<K extends AssetCategory>(
  category: K,
  input: unknown,
): ManifestByCategory[K] {
  return MANIFEST_SCHEMAS[category].parse(input) as ManifestByCategory[K];
}
