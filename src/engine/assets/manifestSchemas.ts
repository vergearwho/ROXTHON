import { z } from 'zod';

export const AssetCategorySchema = z.enum([
  'characters',
  'animations',
  'stages',
  'textures',
  'audio',
  'effects',
  'ui',
]);
export type AssetCategory = z.infer<typeof AssetCategorySchema>;

const BaseEntryFields = {
  id: z.string().min(1),
  name: z.string().min(1),
  path: z.string().min(1),
  format: z.string().min(1),
  version: z.string().min(1).optional(),
  tags: z.array(z.string()).optional(),
  license: z.string().optional(),
  sha256: z
    .string()
    .regex(/^[a-fA-F0-9]{64}$/)
    .optional(),
};

function createManifestSchema<
  C extends AssetCategory,
  E extends z.ZodRawShape,
>(category: C, extraEntryFields: E) {
  return z
    .object({
      schemaVersion: z.literal(1),
      category: z.literal(category),
      entries: z.array(
        z.object({
          ...BaseEntryFields,
          ...extraEntryFields,
        }).strict(),
      ),
    })
    .strict();
}

export const CharactersManifestSchema = createManifestSchema('characters', {
  rigType: z.enum(['humanoid', 'custom']).optional(),
  lodCount: z.number().int().min(1).optional(),
});

export const AnimationsManifestSchema = createManifestSchema('animations', {
  fps: z.number().positive().optional(),
  durationFrames: z.number().int().min(1).optional(),
  loop: z.boolean().optional(),
});

export const StagesManifestSchema = createManifestSchema('stages', {
  bounds: z
    .object({
      width: z.number().positive(),
      depth: z.number().positive(),
      height: z.number().positive(),
    })
    .strict()
    .optional(),
});

export const TexturesManifestSchema = createManifestSchema('textures', {
  colorSpace: z.enum(['srgb', 'linear']).optional(),
  compression: z.enum(['none', 'ktx2', 'webp', 'png']).optional(),
  maxResolution: z.number().int().min(1).optional(),
});

export const AudioManifestSchema = createManifestSchema('audio', {
  bus: z.enum(['master', 'bgm', 'sfx', 'ui', 'voice']).optional(),
  loop: z.boolean().optional(),
  formats: z
    .array(z.enum(['webm', 'ogg', 'mp3', 'm4a', 'wav']))
    .min(1)
    .optional(),
});

export const EffectsManifestSchema = createManifestSchema('effects', {
  renderer: z.enum(['particles', 'shader', 'mesh', 'post']).optional(),
  maxParticles: z.number().int().min(0).optional(),
});

export const UiManifestSchema = createManifestSchema('ui', {
  kind: z.enum(['icon', 'sprite', 'font', 'atlas', 'layout']).optional(),
});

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

export function parseAssetManifest<K extends AssetCategory>(
  category: K,
  input: unknown,
): ManifestByCategory[K] {
  return MANIFEST_SCHEMAS[category].parse(input) as ManifestByCategory[K];
}
