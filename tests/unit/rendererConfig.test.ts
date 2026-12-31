import { describe, expect, it } from 'vitest';
import {
  buildRendererProfile,
  resolveQualityTier,
} from '@/engine/rendering/rendererConfig.ts';

describe('rendererConfig', () => {
  it('selects safe low profile on software WebGL', () => {
    const profile = buildRendererProfile('auto', {
      deviceClass: 'desktop',
      isSoftwareGl: true,
      devicePixelRatio: 2,
    });

    expect(profile.tier).toBe('low');
    expect(profile.antialias).toBe(false);
    expect(profile.maxPixelRatio).toBe(1);
    expect(profile.shadowsEnabled).toBe(false);
  });

  it('clamps DPR to 1.5 for mobile auto tier and 2 for desktop auto tier', () => {
    const mobile = buildRendererProfile('auto', {
      deviceClass: 'mobile',
      isSoftwareGl: false,
      devicePixelRatio: 3,
    });
    const desktop = buildRendererProfile('auto', {
      deviceClass: 'desktop',
      isSoftwareGl: false,
      devicePixelRatio: 3,
    });

    expect(mobile.tier).toBe('medium');
    expect(mobile.maxPixelRatio).toBe(1.5);
    expect(desktop.tier).toBe('high');
    expect(desktop.maxPixelRatio).toBe(2);
  });

  it('respects explicit quality tier override', () => {
    expect(
      resolveQualityTier('low', {
        deviceClass: 'desktop',
        isSoftwareGl: false,
      }),
    ).toBe('low');
  });
});
