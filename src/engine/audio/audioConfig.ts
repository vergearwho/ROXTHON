import { Howler } from 'howler';

export type AudioBus = 'master' | 'bgm' | 'sfx' | 'ui' | 'voice';

export interface AudioBusVolumes {
  readonly master: number;
  readonly bgm: number;
  readonly sfx: number;
  readonly ui: number;
  readonly voice: number;
}

export const DEFAULT_AUDIO_VOLUMES: AudioBusVolumes = {
  master: 1,
  bgm: 0.7,
  sfx: 0.85,
  ui: 0.8,
  voice: 0.9,
};

function clampVolume(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.max(0, Math.min(1, value));
}

export function setMasterVolume(volume: number): void {
  Howler.volume(clampVolume(volume));
}

export function setGlobalMute(muted: boolean): void {
  Howler.mute(muted);
}

/**
 * Unlocks Web Audio on the first user gesture for iOS Safari and mobile Chrome.
 */
export async function unlockAudioContext(): Promise<boolean> {
  const ctx = Howler.ctx;
  if (!ctx) {
    return false;
  }
  if (ctx.state === 'suspended') {
    await ctx.resume();
  }
  return ctx.state === 'running';
}
