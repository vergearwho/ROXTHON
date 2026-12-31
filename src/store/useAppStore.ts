import { create } from 'zustand';
import type { QualityTierSetting } from '@/app/config.ts';

export type AppPhase = 'foundation';

export interface AppState {
  readonly phase: AppPhase;
  readonly qualityTier: QualityTierSetting;
  readonly muted: boolean;
  readonly setQualityTier: (tier: QualityTierSetting) => void;
  readonly setMuted: (muted: boolean) => void;
}

export const useAppStore = create<AppState>((set) => ({
  phase: 'foundation',
  qualityTier: 'auto',
  muted: false,
  setQualityTier: (qualityTier) => set({ qualityTier }),
  setMuted: (muted) => set({ muted }),
}));
