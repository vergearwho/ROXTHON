import { describe, expect, it } from 'vitest';
import {
  computeCharacterFraming,
  listPreviewIdleClips,
  selectIdleAnimationClip,
} from '@/scene/characterPreviewConfig.ts';

describe('characterPreviewConfig', () => {
  it('prefers breathing_idle and preserves embedded clip names', () => {
    const clips = [
      { name: 'fight_idle' },
      { name: 'standing_idle' },
      { name: 'breathing_idle' },
      { name: 'standard_walk' },
    ];
    expect(selectIdleAnimationClip(clips)).toBe('breathing_idle');
    expect(listPreviewIdleClips(clips)).toEqual([
      'breathing_idle',
      'standing_idle',
      'fight_idle',
    ]);
  });

  it('falls back to non-negative idle clips and returns null when absent', () => {
    expect(
      selectIdleAnimationClip([
        { name: 'defeat_idle' },
        { name: 'falling_idle' },
        { name: 'custom_guard_idle' },
      ]),
    ).toBe('custom_guard_idle');

    expect(
      selectIdleAnimationClip([{ name: 'standard_walk' }, { name: 'jump' }]),
    ).toBeNull();
  });

  it('grounds feet at y=0 and widens distance for portrait mobile viewports', () => {
    const bounds = {
      minX: -0.63,
      minY: 0.002,
      minZ: -0.23,
      maxX: 0.63,
      maxY: 1.807,
      maxZ: 0.235,
    };

    const landscape = computeCharacterFraming(bounds, 36, 16 / 9);
    const portrait = computeCharacterFraming(bounds, 36, 390 / 844);

    expect(landscape.offset[1]).toBeCloseTo(-0.002, 5);
    expect(landscape.offset[0]).toBeCloseTo(0, 5);
    expect(landscape.target[1]).toBeGreaterThan(0.7);
    expect(landscape.target[1]).toBeLessThan(1.0);
    expect(portrait.cameraDistance).toBeGreaterThan(landscape.cameraDistance);
  });
});
