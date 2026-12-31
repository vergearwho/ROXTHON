import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  detectPlatformProfile,
  isSoftwareGlRenderer,
  probeWebGL2Capabilities,
} from '@/app/platform.ts';

function stubBrowser(
  rendererValue: string | null,
  options: { throwOnGetParameter?: boolean; userAgent?: string } = {},
) {
  let canvasCount = 0;
  let contextCount = 0;
  let loseContextCount = 0;

  const mockContext =
    rendererValue === null
      ? null
      : {
          RENDERER: 0x1f01,
          getExtension: (name: string) => {
            if (name === 'WEBGL_debug_renderer_info') {
              return { UNMASKED_RENDERER_WEBGL: 0x9246 };
            }
            if (name === 'WEBGL_lose_context') {
              return {
                loseContext: () => {
                  loseContextCount += 1;
                },
              };
            }
            return null;
          },
          getParameter: () => {
            if (options.throwOnGetParameter) {
              throw new Error('driver query failed');
            }
            return rendererValue;
          },
        };

  vi.stubGlobal('document', {
    createElement: (tag: string) => {
      if (tag === 'canvas') {
        canvasCount += 1;
      }
      return {
        getContext: (type: string) => {
          if (type === 'webgl2') {
            contextCount += 1;
            return mockContext;
          }
          return null;
        },
      };
    },
  });

  vi.stubGlobal('window', {
    innerWidth: 1440,
    innerHeight: 900,
    devicePixelRatio: 2,
  });

  vi.stubGlobal('navigator', {
    userAgent: options.userAgent ?? 'Mozilla/5.0 (X11; Linux x86_64)',
    platform: 'Linux x86_64',
    maxTouchPoints: 0,
  });

  return {
    counts: () => ({ canvasCount, contextCount, loseContextCount }),
  };
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('platform WebGL2 probe', () => {
  it('classifies software vs hardware renderer strings accurately', () => {
    expect(isSoftwareGlRenderer('ANGLE (Google, Vulkan SwiftShader)')).toBe(
      true,
    );
    expect(isSoftwareGlRenderer('llvmpipe (LLVM 15.0.7, 256 bits)')).toBe(true);
    expect(isSoftwareGlRenderer('Apple GPU')).toBe(false);
    expect(isSoftwareGlRenderer('NVIDIA GeForce RTX 4070')).toBe(false);
  });

  it('uses a single temporary WebGL2 context in detectPlatformProfile', () => {
    const spy = stubBrowser('ANGLE (Google, Vulkan SwiftShader)');
    const profile = detectPlatformProfile();

    expect(profile.webgl2Supported).toBe(true);
    expect(profile.isSoftwareGl).toBe(true);
    expect(spy.counts()).toEqual({
      canvasCount: 1,
      contextCount: 1,
      loseContextCount: 1,
    });
  });

  it('detects hardware WebGL2 with one context and releases it', () => {
    const spy = stubBrowser('Apple GPU');
    const caps = probeWebGL2Capabilities();

    expect(caps).toEqual({ webgl2Supported: true, isSoftwareGl: false });
    expect(spy.counts()).toEqual({
      canvasCount: 1,
      contextCount: 1,
      loseContextCount: 1,
    });
  });

  it('handles unavailable WebGL2 cleanly with a single probe', () => {
    const spy = stubBrowser(null);
    const caps = probeWebGL2Capabilities();

    expect(caps).toEqual({ webgl2Supported: false, isSoftwareGl: true });
    expect(spy.counts()).toEqual({
      canvasCount: 1,
      contextCount: 1,
      loseContextCount: 0,
    });
  });

  it('releases the temporary WebGL2 context even if parameter query throws', () => {
    const spy = stubBrowser('Apple GPU', { throwOnGetParameter: true });
    const caps = probeWebGL2Capabilities();

    expect(caps).toEqual({ webgl2Supported: false, isSoftwareGl: true });
    expect(spy.counts()).toEqual({
      canvasCount: 1,
      contextCount: 1,
      loseContextCount: 1,
    });
  });
});
