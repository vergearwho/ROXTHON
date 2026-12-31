export type DeviceClass = 'desktop' | 'mobile' | 'tablet';

export interface PlatformProfile {
  readonly deviceClass: DeviceClass;
  readonly isTouchCapable: boolean;
  readonly isIOS: boolean;
  readonly isAndroid: boolean;
  readonly isSoftwareGl: boolean;
  readonly devicePixelRatio: number;
  readonly webgl2Supported: boolean;
}

const SOFTWARE_GL_PATTERN =
  /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i;

export function detectSoftwareGl(): boolean {
  if (typeof document === 'undefined') {
    return false;
  }
  const canvas = document.createElement('canvas');
  const gl = canvas.getContext('webgl2');
  if (!gl) {
    return true;
  }
  try {
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const renderer = String(gl.getParameter(param));
    return SOFTWARE_GL_PATTERN.test(renderer);
  } finally {
    gl.getExtension('WEBGL_lose_context')?.loseContext();
  }
}

export function detectWebGL2Support(): boolean {
  if (typeof document === 'undefined') {
    return false;
  }
  const canvas = document.createElement('canvas');
  const gl = canvas.getContext('webgl2');
  if (!gl) {
    return false;
  }
  gl.getExtension('WEBGL_lose_context')?.loseContext();
  return true;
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

  const webgl2Supported = detectWebGL2Support();
  const isSoftwareGl = webgl2Supported ? detectSoftwareGl() : true;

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
