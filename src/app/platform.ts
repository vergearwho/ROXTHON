export type DeviceClass = 'desktop' | 'mobile' | 'tablet';

export interface WebGL2Capabilities {
  readonly webgl2Supported: boolean;
  readonly isSoftwareGl: boolean;
}

export interface PlatformProfile extends WebGL2Capabilities {
  readonly deviceClass: DeviceClass;
  readonly isTouchCapable: boolean;
  readonly isIOS: boolean;
  readonly isAndroid: boolean;
  readonly devicePixelRatio: number;
}

const SOFTWARE_GL_PATTERN =
  /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i;

export function isSoftwareGlRenderer(renderer: string): boolean {
  return SOFTWARE_GL_PATTERN.test(renderer);
}

/**
 * Performs a single temporary WebGL2 probe to determine both WebGL2 support
 * and whether rendering is backed by a software rasterizer.
 */
export function probeWebGL2Capabilities(): WebGL2Capabilities {
  if (typeof document === 'undefined') {
    return {
      webgl2Supported: false,
      isSoftwareGl: false,
    };
  }

  let gl: WebGL2RenderingContext | null = null;
  try {
    const canvas = document.createElement('canvas');
    gl = canvas.getContext('webgl2');
    if (!gl) {
      return {
        webgl2Supported: false,
        isSoftwareGl: true,
      };
    }

    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const renderer = String(gl.getParameter(param) ?? '');

    return {
      webgl2Supported: true,
      isSoftwareGl: isSoftwareGlRenderer(renderer),
    };
  } catch {
    return {
      webgl2Supported: false,
      isSoftwareGl: true,
    };
  } finally {
    gl?.getExtension('WEBGL_lose_context')?.loseContext();
  }
}

export function detectSoftwareGl(): boolean {
  const { webgl2Supported, isSoftwareGl } = probeWebGL2Capabilities();
  if (typeof document === 'undefined') {
    return false;
  }
  return webgl2Supported ? isSoftwareGl : true;
}

export function detectWebGL2Support(): boolean {
  return probeWebGL2Capabilities().webgl2Supported;
}

export function detectPlatformProfile(): PlatformProfile {
  if (typeof navigator === 'undefined' || typeof window === 'undefined') {
    return {
      deviceClass: 'desktop',
      isTouchCapable: false,
      isIOS: false,
      isAndroid: false,
      isSoftwareGl: false,
      devicePixelRatio: 1,
      webgl2Supported: false,
    };
  }

  const ua = navigator.userAgent;
  const isIOS =
    /iPad|iPhone|iPod/.test(ua) ||
    (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const isAndroid = /Android/i.test(ua);
  const isTouchCapable =
    navigator.maxTouchPoints > 0 || 'ontouchstart' in window;
  const minDim = Math.min(window.innerWidth, window.innerHeight);

  let deviceClass: DeviceClass = 'desktop';
  if (isIOS || isAndroid || (isTouchCapable && minDim < 1024)) {
    deviceClass = minDim >= 700 ? 'tablet' : 'mobile';
  }

  const { webgl2Supported, isSoftwareGl } = probeWebGL2Capabilities();

  return {
    deviceClass,
    isTouchCapable,
    isIOS,
    isAndroid,
    isSoftwareGl,
    devicePixelRatio: window.devicePixelRatio || 1,
    webgl2Supported,
  };
}
