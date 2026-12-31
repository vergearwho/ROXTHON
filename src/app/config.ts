import { z } from 'zod';

export const APP_NAME = 'ROXTHON';
export const APP_TAGLINE =
  'Fighting on Another LeveL With The Imagination of Freak';

export const QualityTierSchema = z.enum(['auto', 'low', 'medium', 'high']);
export type QualityTierSetting = z.infer<typeof QualityTierSchema>;
export type ResolvedQualityTier = Exclude<QualityTierSetting, 'auto'>;

export const AppEnvSchema = z.object({
  VITE_APP_ENV: z.string().min(1).default('development'),
  VITE_DEFAULT_QUALITY_TIER: QualityTierSchema.default('auto'),
});

export interface AppConfig {
  readonly name: string;
  readonly tagline: string;
  readonly env: string;
  readonly defaultQualityTier: QualityTierSetting;
}

export function loadAppConfig(
  rawEnv: Readonly<Record<string, unknown>> = import.meta.env,
): AppConfig {
  const parsed = AppEnvSchema.safeParse(rawEnv);
  if (!parsed.success) {
    return {
      name: APP_NAME,
      tagline: APP_TAGLINE,
      env: 'development',
      defaultQualityTier: 'auto',
    };
  }
  return {
    name: APP_NAME,
    tagline: APP_TAGLINE,
    env: parsed.data.VITE_APP_ENV,
    defaultQualityTier: parsed.data.VITE_DEFAULT_QUALITY_TIER,
  };
}
