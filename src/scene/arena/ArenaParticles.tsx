import { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';

export interface ArenaParticlesProps {
  readonly count: number;
  readonly texture: THREE.CanvasTexture;
}

/**
 * Lightweight wind-driven cherry blossom petal particle system scaled by the
 * active MOBILE / HIGH quality profile.
 */
export function ArenaParticles({ count, texture }: ArenaParticlesProps) {
  const pointsRef = useRef<THREE.Points | null>(null);

  const { geometry, speeds, phases } = useMemo(() => {
    const geom = new THREE.BufferGeometry();
    const positions = new Float32Array(count * 3);
    const spd = new Float32Array(count);
    const phs = new Float32Array(count);

    for (let i = 0; i < count; i += 1) {
      positions[i * 3] = (((i * 73) % 1000) / 1000) * 24 - 12;
      positions[i * 3 + 1] = (((i * 197) % 1000) / 1000) * 7.8 + 0.5;
      positions[i * 3 + 2] = (((i * 313) % 1000) / 1000) * 14 - 8;
      spd[i] = 0.28 + (((i * 41) % 100) / 100) * 0.38;
      phs[i] = (((i * 89) % 100) / 100) * Math.PI * 2;
    }

    geom.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    return { geometry: geom, speeds: spd, phases: phs };
  }, [count]);

  useEffect(() => {
    return () => {
      geometry.dispose();
    };
  }, [geometry]);

  useFrame((state, rawDelta) => {
    const pts = pointsRef.current;
    if (!pts) return;
    const dt = Math.min(0.08, Math.max(0, rawDelta));
    const attr = geometry.getAttribute('position') as THREE.BufferAttribute;
    const arr = attr.array as Float32Array;
    const t = state.clock.elapsedTime;

    for (let i = 0; i < count; i += 1) {
      const idx = i * 3;
      const fall = speeds[i] ?? 0.35;
      const ph = phases[i] ?? 0;
      arr[idx] = (arr[idx] ?? 0) + (0.42 + Math.sin(t * 0.72 + ph) * 0.28) * dt;
      arr[idx + 1] = (arr[idx + 1] ?? 0) - fall * dt;
      arr[idx + 2] = (arr[idx + 2] ?? 0) + Math.cos(t * 0.55 + ph) * 0.14 * dt;

      if ((arr[idx + 1] ?? 0) < 0.15) {
        arr[idx + 1] = 7.8;
        arr[idx] = -12 + ((i * 53 + Math.floor(t * 10)) % 240) / 10;
      }
      if ((arr[idx] ?? 0) > 12) {
        arr[idx] = -12;
      }
    }
    attr.needsUpdate = true;
  });

  return (
    <points ref={pointsRef} geometry={geometry} name="arena_sakura_particles">
      <pointsMaterial
        map={texture}
        size={0.2}
        transparent
        opacity={0.82}
        depthWrite={false}
        sizeAttenuation
      />
    </points>
  );
}
