import type RAPIER from '@dimforge/rapier3d-compat';

export type RapierModule = typeof RAPIER;

export interface RapierRuntime<T> {
  readonly init: () => Promise<T>;
  readonly getModule: () => T | null;
  readonly isReady: () => boolean;
  readonly reset: () => void;
}

/**
 * Creates a lazy, retry-safe async runtime initializer with generation-guarded
 * resets so stale in-flight promises cannot corrupt state after reset().
 * Physics worlds, bodies, and stepping stay outside React rendering and outside
 * combat hitbox/hurtbox calculations.
 */
export function createRapierRuntime<T>(
  loadModule: () => Promise<T>,
  initializeModule: (mod: T) => Promise<void>,
): RapierRuntime<T> {
  let initPromise: Promise<T> | null = null;
  let loadedModule: T | null = null;
  let generation = 0;

  return {
    init: async () => {
      if (loadedModule !== null) {
        return loadedModule;
      }
      if (!initPromise) {
        const currentGeneration = generation;
        initPromise = loadModule()
          .then(async (mod) => {
            await initializeModule(mod);
            if (currentGeneration === generation) {
              loadedModule = mod;
            }
            return mod;
          })
          .catch((error: unknown) => {
            if (currentGeneration === generation) {
              initPromise = null;
            }
            throw error;
          });
      }
      return initPromise;
    },
    getModule: () => loadedModule,
    isReady: () => loadedModule !== null,
    reset: () => {
      generation += 1;
      initPromise = null;
      loadedModule = null;
    },
  };
}

const defaultRuntime = createRapierRuntime<RapierModule>(
  () => import('@dimforge/rapier3d-compat'),
  async (mod) => {
    await mod.init();
  },
);

export function initRapier(): Promise<RapierModule> {
  return defaultRuntime.init();
}

export function getRapier(): RapierModule | null {
  return defaultRuntime.getModule();
}

export function isRapierReady(): boolean {
  return defaultRuntime.isReady();
}

export function resetRapierRuntime(): void {
  defaultRuntime.reset();
}
