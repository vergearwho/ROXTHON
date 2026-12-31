import { describe, expect, it, vi } from 'vitest';
import { createRapierRuntime } from '@/engine/physics/rapierRuntime.ts';

describe('createRapierRuntime', () => {
  it('deduplicates concurrent initialization and caches resolved module', async () => {
    const fakeModule = { version: () => '0.21.0' };
    const loadModule = vi.fn(async () => fakeModule);
    const initModule = vi.fn(async () => {});
    const runtime = createRapierRuntime(loadModule, initModule);

    expect(runtime.isReady()).toBe(false);
    expect(runtime.getModule()).toBeNull();

    const [a, b] = await Promise.all([runtime.init(), runtime.init()]);
    expect(a).toBe(fakeModule);
    expect(b).toBe(fakeModule);
    expect(loadModule).toHaveBeenCalledTimes(1);
    expect(initModule).toHaveBeenCalledTimes(1);
    expect(runtime.isReady()).toBe(true);
    expect(runtime.getModule()).toBe(fakeModule);

    const c = await runtime.init();
    expect(c).toBe(fakeModule);
    expect(loadModule).toHaveBeenCalledTimes(1);
  });

  it('clears rejected promise so a subsequent init call can retry and succeed', async () => {
    const fakeModule = { version: () => '0.21.0' };
    let attempts = 0;

    const runtime = createRapierRuntime(
      async () => {
        attempts += 1;
        if (attempts === 1) {
          throw new Error('transient wasm fetch error');
        }
        return fakeModule;
      },
      async () => {},
    );

    await expect(runtime.init()).rejects.toThrow('transient wasm fetch error');
    expect(runtime.isReady()).toBe(false);
    expect(runtime.getModule()).toBeNull();

    const recovered = await runtime.init();
    expect(recovered).toBe(fakeModule);
    expect(runtime.isReady()).toBe(true);
    expect(attempts).toBe(2);
  });

  it('ignores stale in-flight resolution after reset()', async () => {
    let resolveFirst!: (val: { id: number }) => void;
    let callCount = 0;

    const runtime = createRapierRuntime<{ id: number }>(
      () => {
        callCount += 1;
        if (callCount === 1) {
          return new Promise((resolve) => {
            resolveFirst = resolve;
          });
        }
        return Promise.resolve({ id: 2 });
      },
      async () => {},
    );

    const firstPromise = runtime.init();
    runtime.reset();
    resolveFirst({ id: 1 });
    await firstPromise;

    expect(runtime.isReady()).toBe(false);
    expect(runtime.getModule()).toBeNull();

    const fresh = await runtime.init();
    expect(fresh).toEqual({ id: 2 });
    expect(runtime.getModule()).toEqual({ id: 2 });
  });
});
