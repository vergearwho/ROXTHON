import type { BudgetPolicy } from './manifestSchemas.ts';

/**
 * Configurable desktop and mobile quality/budget profile placeholders.
 * Deliberately NOT enforced (all limits null) until actual ROXTHON character
 * models, target devices, and graphics requirements have been reviewed.
 */
export const DEFAULT_BUDGET_POLICY: BudgetPolicy = {
  enforced: false,
  note: 'Advisory placeholder only. Do not enforce hard asset limits until approved character models and target mobile/desktop hardware benchmarks are reviewed.',
  profiles: {
    desktop: {
      maxCharacterGlbBytes: null,
      maxCharacterTriangles: null,
      maxTextureResolution: null,
      maxStageBytes: null,
      maxAudioPreloadBytes: null,
    },
    mobile: {
      maxCharacterGlbBytes: null,
      maxCharacterTriangles: null,
      maxTextureResolution: null,
      maxStageBytes: null,
      maxAudioPreloadBytes: null,
    },
  },
};
