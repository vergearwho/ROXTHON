import { describe, expect, it } from 'vitest';
import {
  APP_NAME,
  APP_TAGLINE,
  isQualityTierSetting,
  loadAppConfig,
} from '@/app/config.ts';

describe('loadAppConfig', () => {
  it('returns safe defaults when env vars are absent or blank', () => {
    expect(loadAppConfig({})).toEqual({
      name: APP_NAME,
      tagline: APP_TAGLINE,
      env: 'development',
      defaultQualityTier: 'auto',
    });

    expect(
      loadAppConfig({
        VITE_APP_ENV: '   ',
        VITE_DEFAULT_QUALITY_TIER: 'ultra-invalid',
      }),
    ).toEqual({
      name: APP_NAME,
      tagline: APP_TAGLINE,
      env: 'development',
      defaultQualityTier: 'auto',
    });
  });

  it('accepts valid env values without Zod startup overhead', () => {
    expect(isQualityTierSetting('high')).toBe(true);
    expect(isQualityTierSetting('unknown')).toBe(false);

    expect(
      loadAppConfig({
        VITE_APP_ENV: 'production',
        VITE_DEFAULT_QUALITY_TIER: 'medium',
      }),
    ).toEqual({
      name: APP_NAME,
      tagline: APP_TAGLINE,
      env: 'production',
      defaultQualityTier: 'medium',
    });
  });
});
