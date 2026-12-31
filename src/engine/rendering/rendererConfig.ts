import type {
  QualityTierSetting,
  ResolvedQualityTier,
} from '@/app/config.ts';
import type { PlatformProfile } from '@/app/platform.ts';

export interface RendererProfile {
  readonly tier: ResolvedQualityTier;
  readonly antialias: boolean;
  readonly maxPixelRatio: number;
  readonly shadowsEnabled: boolean;
  readonly shadowMapSize: number;
  readonly powerPreference: 'high-performance' | 'default';
}

export function resolveQualityTier(
  setting: QualityTierSetting,
  profile: Pick<PlatformProfile, 'deviceClass' | 'isSoftwareGl'>,
): ResolvedQualityTier {
  if (setting !== 'auto') {
    return setting;
  }
  if (profile.isSoftwareGl) {
    return 'low';
  }
  if (profile.deviceClass === 'mobile') {
    return 'medium';
  }
  return 'high';
}

export function buildRendererProfile(
  setting: QualityTierSetting,
  profile: Pick<
    PlatformProfile,
    'deviceClass' | 'isSoftwareGl' | 'devicePixelRatio'
  >,
): RendererProfile {
  const tier = resolveQualityTier(setting, profile);

  if (profile.isSoftwareGl) {
    return {
      tier,
      antialias: false,
      maxPixelRatio: 1,
      shadowsEnabled: false,
      shadowMapSize: 512,
      powerPreference: 'default',
    };
  }

  switch (tier) {
    case 'low':
      return {
        tier,
        antialias: false,
        maxPixelRatio: Math.min(profile.devicePixelRatio, 1),
        shadowsEnabled: false,
        shadowMapSize: 512,
        powerPreference: 'default',
      };
    case 'medium':
      return {
        tier,
        antialias: true,
        maxPixelRatio: Math.min(profile.devicePixelRatio, 1.5),
        shadowsEnabled: true,
        shadowMapSize: 1024,
        powerPreference: 'high-performance',
      };
    case 'high':
      return {
        tier,
        antialias: true,
        maxPixelRatio: Math.min(profile.devicePixelRatio, 2),
        shadowsEnabled: true,
        shadowMapSize: 2048,
        powerPreference: 'high-performance',
      };
  }
}
