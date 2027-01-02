import type { ResolvedQualityTier } from '@/app/config.ts';
import type { PlatformProfile } from '@/app/platform.ts';

export type ArenaQualityMode = 'MOBILE' | 'HIGH';
export type ArenaQualityOverride = 'AUTO' | ArenaQualityMode;

export interface ArenaQualityConfig {
  readonly mode: ArenaQualityMode;
  readonly shadowsEnabled: boolean;
  readonly shadowMapSize: number;
  readonly maxPixelRatio: number;
  readonly antialias: boolean;
  readonly particleCount: number;
  readonly cloudLayerCount: number;
  readonly bambooCount: number;
  readonly textureAnisotropy: number;
  readonly parallaxEnabled: boolean;
  readonly panoramaTextureMaxWidth: number;
}

/**
 * Resolves the two canonical arena profiles requested for Android browser dev:
 * - MOBILE: lighter shadows, reduced particles, lower DPR & texture cost, stable pacing.
 * - HIGH: full soft shadows, richer foliage/petals, sharper PBR texture filtering.
 */
export function resolveArenaQualityConfig(
  override: ArenaQualityOverride,
  resolvedTier: ResolvedQualityTier,
  platform: Pick<PlatformProfile, 'deviceClass' | 'isSoftwareGl'>,
): ArenaQualityConfig {
  const mode: ArenaQualityMode =
    override === 'AUTO'
      ? platform.isSoftwareGl ||
        platform.deviceClass === 'mobile' ||
        resolvedTier === 'low' ||
        resolvedTier === 'medium'
        ? 'MOBILE'
        : 'HIGH'
      : override;

  if (mode === 'MOBILE') {
    return {
      mode: 'MOBILE',
      shadowsEnabled: !platform.isSoftwareGl && platform.deviceClass !== 'mobile' ? true : !platform.isSoftwareGl,
      shadowMapSize: 1024,
      maxPixelRatio: platform.isSoftwareGl ? 1 : 1.35,
      antialias: false,
      particleCount: 44,
      cloudLayerCount: 2,
      bambooCount: 28,
      textureAnisotropy: 2,
      parallaxEnabled: true,
      panoramaTextureMaxWidth: 1024,
    };
  }

  return {
    mode: 'HIGH',
    shadowsEnabled: !platform.isSoftwareGl,
    shadowMapSize: 2048,
    maxPixelRatio: platform.isSoftwareGl ? 1 : 2,
    antialias: !platform.isSoftwareGl,
    particleCount: 112,
    cloudLayerCount: 3,
    bambooCount: 48,
    textureAnisotropy: 4,
    parallaxEnabled: true,
    panoramaTextureMaxWidth: 2048,
  };
}
