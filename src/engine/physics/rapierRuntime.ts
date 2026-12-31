import type RAPIER from '@dimforge/rapier3d-compat';

export type RapierModule = typeof RAPIER;

let initPromise: Promise<RapierModule> | null = null;
let loadedModule: RapierModule | null = null;

/**
 * Lazily initializes @dimforge/rapier3d-compat outside of React rendering.
 * Physics worlds, bodies, and simulation stepping are intentionally kept
 * separate from UI components and from combat hitbox/hurtbox logic.
 */
export async function initRapier(): Promise<RapierModule> {
  if (loadedModule) {
    return loadedModule;
  }
  if (!initPromise) {
    initPromise = import('@dimforge/rapier3d-compat').then(async (mod) => {
      await mod.init();
      loadedModule = mod;
      return mod;
    });
  }
  return initPromise;
}

export function getRapier(): RapierModule | null {
  return loadedModule;
}

export function isRapierReady(): boolean {
  return loadedModule !== null;
}
