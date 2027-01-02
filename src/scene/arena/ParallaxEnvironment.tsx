import { useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import type { TempleMaterialSuite } from './templeMaterials.ts';

export interface ParallaxEnvironmentProps {
  readonly suite: TempleMaterialSuite;
  readonly cloudLayerCount: number;
  readonly enabled: boolean;
}

/**
 * Multi-depth 2.5D parallax scenery positioned behind the fighters
 * with drifting sunset cloud bands, golden sun-glow haze, low valley mist
 * ribbons separating the 3D temple from the distant peaks, and outer sakura framing.
 */
export function ParallaxEnvironment({
  suite,
  cloudLayerCount,
  enabled,
}: ParallaxEnvironmentProps) {
  const farMountainRef = useRef<THREE.Mesh | null>(null);
  const midForestRef = useRef<THREE.Mesh | null>(null);
  const pagodaRef = useRef<THREE.Mesh | null>(null);
  const cloud1Ref = useRef<THREE.Mesh | null>(null);
  const cloud2Ref = useRef<THREE.Mesh | null>(null);
  const cloud3Ref = useRef<THREE.Mesh | null>(null);
  const mist1Ref = useRef<THREE.Mesh | null>(null);
  const mist2Ref = useRef<THREE.Mesh | null>(null);
  const fgLeftRef = useRef<THREE.Mesh | null>(null);
  const fgRightRef = useRef<THREE.Mesh | null>(null);

  useFrame((state) => {
    const camX = state.camera.position.x;
    const t = state.clock.elapsedTime;
    const parallax = enabled ? 1 : 0;

    if (farMountainRef.current) {
      farMountainRef.current.position.x = camX * 0.22 * parallax;
    }
    if (midForestRef.current) {
      midForestRef.current.position.x = camX * 0.14 * parallax;
    }
    if (pagodaRef.current) {
      pagodaRef.current.position.x = -12.8 + camX * 0.08 * parallax;
    }
    if (fgLeftRef.current) {
      fgLeftRef.current.position.x = -10.8 - camX * 0.05 * parallax;
      fgLeftRef.current.rotation.z = Math.sin(t * 0.7) * 0.015;
    }
    if (fgRightRef.current) {
      fgRightRef.current.position.x = 10.8 - camX * 0.05 * parallax;
      fgRightRef.current.rotation.z = Math.cos(t * 0.65) * 0.015;
    }

    // Slow atmospheric sunset cloud & valley mist drift
    if (cloud1Ref.current) {
      cloud1Ref.current.position.x = ((t * 0.35 + 10) % 58) - 29 + camX * 0.25 * parallax;
    }
    if (cloud2Ref.current) {
      cloud2Ref.current.position.x = ((t * 0.22 + 34) % 62) - 31 + camX * 0.2 * parallax;
    }
    if (cloud3Ref.current) {
      cloud3Ref.current.position.x = ((t * 0.16 + 48) % 64) - 32 + camX * 0.18 * parallax;
    }
    if (mist1Ref.current) {
      mist1Ref.current.position.x = ((t * 0.28 + 18) % 44) - 22 + camX * 0.1 * parallax;
    }
    if (mist2Ref.current) {
      mist2Ref.current.position.x = ((t * 0.18 + 36) % 48) - 24 + camX * 0.08 * parallax;
    }
  });

  return (
    <group name="parallax_environment_layers">
      {/* Subtle golden sunset sun-glow halo behind the western mountain pass */}
      <mesh position={[-5.2, 10.8, -36.0]} renderOrder={-5} name="sunset_sun_halo">
        <planeGeometry args={[28, 28]} />
        <meshBasicMaterial
          map={suite.lanternGlowMap}
          transparent
          opacity={0.45}
          blending={THREE.AdditiveBlending}
          depthWrite={false}
          fog={false}
        />
      </mesh>

      {/* Layer 1: Distant mountains with warm sunset horizon mist */}
      <mesh
        ref={farMountainRef}
        position={[0, 7.6, -34.0]}
        renderOrder={-4}
        name="parallax_layer_distant_mountains"
      >
        <planeGeometry args={[72, 22]} />
        <meshBasicMaterial
          map={suite.farMountainMap}
          transparent
          depthWrite={false}
          fog
        />
      </mesh>

      {/* Moving translucent sunset cloud bands */}
      <mesh
        ref={cloud1Ref}
        position={[-10, 14.5, -31.5]}
        renderOrder={-3}
        name="parallax_cloud_1"
      >
        <planeGeometry args={[20, 6.2]} />
        <meshBasicMaterial
          map={suite.cloudBandMap}
          transparent
          opacity={0.78}
          depthWrite={false}
          fog={false}
        />
      </mesh>
      {cloudLayerCount >= 2 && (
        <mesh
          ref={cloud2Ref}
          position={[12, 11.8, -29.0]}
          renderOrder={-3}
          name="parallax_cloud_2"
        >
          <planeGeometry args={[17, 5.2]} />
          <meshBasicMaterial
            map={suite.cloudBandMap}
            transparent
            opacity={0.62}
            depthWrite={false}
            fog={false}
          />
        </mesh>
      )}
      {cloudLayerCount >= 3 && (
        <mesh
          ref={cloud3Ref}
          position={[-4, 16.8, -33.0]}
          renderOrder={-3}
          name="parallax_cloud_3"
        >
          <planeGeometry args={[22, 6.6]} />
          <meshBasicMaterial
            map={suite.cloudBandMap}
            transparent
            opacity={0.48}
            depthWrite={false}
            fog={false}
          />
        </mesh>
      )}

      {/* Layer 2: Middle-distance forested mountain ridge & subtle waterfall mist */}
      <mesh
        ref={midForestRef}
        position={[0, 4.4, -24.5]}
        renderOrder={-2}
        name="parallax_layer_mid_forest"
      >
        <planeGeometry args={[56, 16]} />
        <meshBasicMaterial
          map={suite.midForestMap}
          transparent
          depthWrite={false}
          fog
        />
      </mesh>

      {/* Drifting low valley mist ribbons separating the 3D hondo hall from background ridges */}
      <mesh
        ref={mist1Ref}
        position={[-6, 3.2, -22.2]}
        renderOrder={-1}
        name="parallax_valley_mist_1"
      >
        <planeGeometry args={[32, 6.2]} />
        <meshBasicMaterial
          map={suite.mistRibbonMap}
          transparent
          opacity={0.55}
          depthWrite={false}
          fog={false}
        />
      </mesh>
      <mesh
        ref={mist2Ref}
        position={[9, 2.1, -20.0]}
        renderOrder={-1}
        name="parallax_valley_mist_2"
      >
        <planeGeometry args={[26, 4.8]} />
        <meshBasicMaterial
          map={suite.mistRibbonMap}
          transparent
          opacity={0.4}
          depthWrite={false}
          fog={false}
        />
      </mesh>

      {/* Layer 3: Distant 5-tier temple pagoda framing the left mountain horizon */}
      <mesh
        ref={pagodaRef}
        position={[-12.8, 7.6, -20.5]}
        renderOrder={-1}
        name="parallax_layer_distant_pagoda"
      >
        <planeGeometry args={[6.8, 10.6]} />
        <meshBasicMaterial
          map={suite.distantPagodaMap}
          transparent
          depthWrite={false}
          fog
        />
      </mesh>

      {/* Layer 4: Outer foreground sakura branch framing (far outside fighter lane) */}
      <mesh
        ref={fgLeftRef}
        position={[-10.8, 5.3, 2.2]}
        name="parallax_foreground_sakura_left"
      >
        <planeGeometry args={[6.4, 4.8]} />
        <meshBasicMaterial
          map={suite.sakuraBranchMap}
          transparent
          depthWrite={false}
          opacity={0.92}
        />
      </mesh>
      <mesh
        ref={fgRightRef}
        position={[10.8, 5.4, 2.2]}
        scale={[-1, 1, 1]}
        name="parallax_foreground_sakura_right"
      >
        <planeGeometry args={[6.4, 4.8]} />
        <meshBasicMaterial
          map={suite.sakuraBranchMap}
          transparent
          depthWrite={false}
          opacity={0.92}
        />
      </mesh>
    </group>
  );
}
