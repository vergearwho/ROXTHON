import { create } from 'zustand';
import type { QualityTierSetting } from '@/app/config.ts';

export type AppPhase = 'foundation' | 'character_select' | 'arena';

export interface AppState {
  readonly phase: AppPhase;
  readonly qualityTier: QualityTierSetting;
  readonly muted: boolean;
  readonly setPhase: (phase: AppPhase) => void;
  readonly setQualityTier: (tier: QualityTierSetting) => void;
  readonly setMuted: (muted: boolean) => void;
}

export const useAppStore = create<AppState>((set) => ({
  phase: 'character_select',
  qualityTier: 'auto',
  muted: false,
  setPhase: (phase) => set({ phase }),
  setQualityTier: (qualityTier) => set({ qualityTier }),
  setMuted: (muted) => set({ muted }),
}));
