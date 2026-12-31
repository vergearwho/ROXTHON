export const APP_NAME = 'ROXTHON';
export const APP_TAGLINE =
  'Fighting on Another LeveL With The Imagination of Freak';

export const QUALITY_TIERS = ['auto', 'low', 'medium', 'high'] as const;
export type QualityTierSetting = (typeof QUALITY_TIERS)[number];
export type ResolvedQualityTier = Exclude<QualityTierSetting, 'auto'>;

export interface AppConfig {
  readonly name: string;
  readonly tagline: string;
  readonly env: string;
  readonly defaultQualityTier: QualityTierSetting;
}

const QUALITY_TIER_SET: ReadonlySet<string> = new Set(QUALITY_TIERS);

export function isQualityTierSetting(
  value: unknown,
): value is QualityTierSetting {
  return typeof value === 'string' && QUALITY_TIER_SET.has(value);
}

function parseNonEmptyString(value: unknown, fallback: string): string {
  return typeof value === 'string' && value.trim().length > 0
    ? value
    : fallback;
}

/**
 * Loads non-secret startup configuration using lightweight runtime guards so
 * Zod is not eagerly bundled into the initial entry chunk. Zod remains used
 * in asset manifest and lazy data validation modules.
 */
export function loadAppConfig(
  rawEnv: Readonly<Record<string, unknown>> = import.meta.env,
): AppConfig {
  const env = parseNonEmptyString(rawEnv['VITE_APP_ENV'], 'development');
  const rawTier = rawEnv['VITE_DEFAULT_QUALITY_TIER'];
  const defaultQualityTier = isQualityTierSetting(rawTier) ? rawTier : 'auto';

  return {
    name: APP_NAME,
    tagline: APP_TAGLINE,
    env,
    defaultQualityTier,
  };
}
