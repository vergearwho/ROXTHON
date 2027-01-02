import { useEffect, useMemo, useState } from 'react';
import * as THREE from 'three';
import bundledSunsetPanorama from '@/assets/images/temple_sunset_panorama_1798844972090.jpg';

export interface PanoramaBackgroundProps {
  /**
   * Optional custom 2:1 equirectangular panorama path (e.g. dropped into
   * public/assets/stages/backgrounds/japanese-temple-sunset-2to1.jpg).
   * Falls back cleanly to the bundled sunset mountain vista, and if image
   * decoding fails, to a procedural sunset horizon shader.
   */
  readonly equirectangularUrl?: string | undefined;
  readonly anisotropy: number;
  readonly onModeChange?: ((mode: 'image' | 'procedural_fallback') => void) | undefined;
}

const VERTEX_SHADER = /* glsl */ `
  varying vec3 vDir;
  void main() {
    vDir = normalize(position);
    vec4 wp = modelMatrix * vec4(position, 1.0);
    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`;

const FRAGMENT_SHADER = /* glsl */ `
  uniform sampler2D uPanorama;
  uniform float uHasTexture;
  uniform vec3 uZenithColor;
  uniform vec3 uMidColor;
  uniform vec3 uHorizonColor;
  uniform vec3 uNadirColor;
  uniform vec3 uSunColor;
  uniform vec3 uSunDir;
  varying vec3 vDir;

  const float PI = 3.14159265359;

  void main() {
    vec3 dir = normalize(vDir);

    // Base procedural sunset sky & twilight mountain fallback
    float h = clamp(dir.y, -1.0, 1.0);
    vec3 procSky = mix(uHorizonColor, uMidColor, smoothstep(0.0, 0.28, max(h, 0.0)));
    procSky = mix(procSky, uZenithColor, smoothstep(0.22, 0.85, max(h, 0.0)));
    procSky = mix(procSky, uNadirColor, smoothstep(0.0, -0.35, h));
    float sunAmt = max(dot(dir, uSunDir), 0.0);
    procSky += uSunColor * pow(sunAmt, 12.0) * 0.36;
    procSky += vec3(1.0, 0.92, 0.78) * pow(sunAmt, 200.0) * 0.75;

    if (uHasTexture < 0.5) {
      gl_FragColor = vec4(procSky, 1.0);
    } else {
      // Map the full forward temple vista continuously without a dead-center mirror seam;
      // blend smoothly only around the far rear (+-180 deg) outside the fighting camera view.
      float azimuth = atan(dir.x, -dir.z); // 0 directly behind the temple courtyard (-Z)
      float uLinear = clamp(0.5 + azimuth / (PI * 1.15), 0.0, 1.0);
      float uMirror = 1.0 - abs(azimuth / PI);
      float rearBlend = smoothstep(PI * 0.52, PI * 0.92, abs(azimuth));
      float u = mix(uLinear, uMirror, rearBlend);

      // Remap elevation so horizon (y=0) sits strictly on the vista horizon (v=0.45).
      float elev = asin(clamp(dir.y, -1.0, 1.0));
      float v = clamp(0.46 + (elev / (PI * 0.44)), 0.0, 1.0);

      vec3 texCol = texture2D(uPanorama, vec2(u, v)).rgb;

      // Softly blend extreme zenith and nadir into matching twilight hues so zero pole pinch shows.
      float zenithBlend = smoothstep(0.32, 0.78, dir.y);
      float nadirBlend = smoothstep(-0.14, -0.52, dir.y);
      vec3 finalCol = mix(texCol, uZenithColor, zenithBlend * 0.82);
      finalCol = mix(finalCol, uNadirColor, nadirBlend * 0.95);

      gl_FragColor = vec4(finalCol, 1.0);
    }

    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

/**
 * 360-degree equirectangular panoramic sunset environment sphere sitting behind
 * the 2.5D parallax scenery and real 3D temple courtyard.
 */
export function PanoramaBackground({
  equirectangularUrl,
  anisotropy,
  onModeChange,
}: PanoramaBackgroundProps) {
  const [loadedTex, setLoadedTex] = useState<THREE.Texture | null>(null);
  const sourceUrl = equirectangularUrl ?? bundledSunsetPanorama;

  useEffect(() => {
    let cancelled = false;
    const loader = new THREE.TextureLoader();

    loader.load(
      sourceUrl,
      (texture) => {
        if (cancelled) {
          texture.dispose();
          return;
        }
        texture.colorSpace = THREE.SRGBColorSpace;
        texture.wrapS = THREE.MirroredRepeatWrapping;
        texture.wrapT = THREE.ClampToEdgeWrapping;
        texture.minFilter = THREE.LinearMipmapLinearFilter;
        texture.magFilter = THREE.LinearFilter;
        texture.anisotropy = anisotropy;
        texture.needsUpdate = true;
        setLoadedTex((prev) => {
          prev?.dispose();
          return texture;
        });
        onModeChange?.('image');
      },
      undefined,
      () => {
        if (!cancelled) {
          setLoadedTex(null);
          onModeChange?.('procedural_fallback');
        }
      },
    );

    return () => {
      cancelled = true;
    };
  }, [sourceUrl, anisotropy, onModeChange]);

  useEffect(() => {
    return () => {
      loadedTex?.dispose();
    };
  }, [loadedTex]);

  const shaderMat = useMemo(
    () =>
      new THREE.ShaderMaterial({
        side: THREE.BackSide,
        depthWrite: false,
        uniforms: {
          uPanorama: { value: loadedTex },
          uHasTexture: { value: loadedTex ? 1 : 0 },
          uZenithColor: { value: new THREE.Color('#181f38') },
          uMidColor: { value: new THREE.Color('#47354d') },
          uHorizonColor: { value: new THREE.Color('#d2824d') },
          uNadirColor: { value: new THREE.Color('#1b1d2b') },
          uSunColor: { value: new THREE.Color('#ffdca4') },
          uSunDir: { value: new THREE.Vector3(-0.32, 0.14, -0.94).normalize() },
        },
        vertexShader: VERTEX_SHADER,
        fragmentShader: FRAGMENT_SHADER,
      }),
    [loadedTex],
  );

  useEffect(() => {
    return () => {
      shaderMat.dispose();
    };
  }, [shaderMat]);

  return (
    <mesh
      name="panorama_environment_sphere"
      material={shaderMat}
      renderOrder={-10}
      frustumCulled={false}
    >
      <sphereGeometry args={[92, 48, 28]} />
    </mesh>
  );
}
