import { useEffect, useRef, useState } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import stoneAlbedoUrl from '@/assets/images/temple_stone_albedo_1798844973146.jpg';
import {
  ARENA_HALF_WIDTH,
  PLATFORM_HALF_DEPTH,
  PLATFORM_HALF_WIDTH,
  PLATFORM_TOP_Y,
} from '@/game/arena/arenaConfig.ts';
import type { TempleMaterialSuite } from './templeMaterials.ts';

export interface ArenaPlatformProps {
  readonly suite: TempleMaterialSuite;
  readonly receiveShadow: boolean;
  readonly anisotropy: number;
}

interface LoadedStoneTextures {
  readonly colorMap: THREE.Texture;
  readonly bumpMap: THREE.CanvasTexture;
}

function buildLuminanceBumpMap(
  image: HTMLImageElement | HTMLCanvasElement | ImageBitmap,
  anisotropy: number,
): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');

  if (ctx) {
    ctx.drawImage(image as CanvasImageSource, 0, 0, size, size);
    const imgData = ctx.getImageData(0, 0, size, size);
    const data = imgData.data;
    for (let i = 0; i < data.length; i += 4) {
      const r = data[i] ?? 0;
      const g = data[i + 1] ?? 0;
      const b = data[i + 2] ?? 0;
      const lum = Math.min(255, Math.max(0, Math.round(r * 0.299 + g * 0.587 + b * 0.114)));
      const stretched = Math.min(255, Math.max(0, Math.round((lum - 85) * 1.45 + 128)));
      data[i] = stretched;
      data[i + 1] = stretched;
      data[i + 2] = stretched;
    }
    ctx.putImageData(imgData, 0, 0);
  }

  const bump = new THREE.CanvasTexture(canvas);
  bump.wrapS = THREE.RepeatWrapping;
  bump.wrapT = THREE.RepeatWrapping;
  bump.repeat.set(6, 4.2);
  bump.anisotropy = anisotropy;
  bump.needsUpdate = true;
  return bump;
}

export function StoneLantern({
  position,
  receiveShadow,
  glowMap,
  groundPoolMap,
}: {
  position: readonly [number, number, number];
  receiveShadow: boolean;
  glowMap: THREE.CanvasTexture;
  groundPoolMap: THREE.CanvasTexture;
}) {
  return (
    <group position={[position[0], position[1], position[2]]} name="temple_toro_lantern">
      {/* Soft warm lantern pool spilling onto the stone deck */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.01, 0]}>
        <planeGeometry args={[4.4, 4.4]} />
        <meshBasicMaterial
          map={groundPoolMap}
          transparent
          opacity={0.78}
          blending={THREE.AdditiveBlending}
          depthWrite={false}
        />
      </mesh>

      <mesh position={[0, 0.12, 0]} castShadow={receiveShadow} receiveShadow={receiveShadow}>
        <boxGeometry args={[0.8, 0.24, 0.8]} />
        <meshStandardMaterial color="#4e535c" roughness={0.86} metalness={0.06} />
      </mesh>
      <mesh position={[0, 0.3, 0]} castShadow={receiveShadow} receiveShadow={receiveShadow}>
        <cylinderGeometry args={[0.26, 0.34, 0.16, 6]} />
        <meshStandardMaterial color="#585e68" roughness={0.84} metalness={0.05} />
      </mesh>
      <mesh position={[0, 0.88, 0]} castShadow={receiveShadow} receiveShadow={receiveShadow}>
        <cylinderGeometry args={[0.16, 0.19, 1.0, 8]} />
        <meshStandardMaterial color="#545963" roughness={0.85} metalness={0.05} />
      </mesh>
      <mesh position={[0, 1.44, 0]} castShadow={receiveShadow} receiveShadow={receiveShadow}>
        <cylinderGeometry args={[0.38, 0.24, 0.14, 6]} />
        <meshStandardMaterial color="#4c515b" roughness={0.84} metalness={0.06} />
      </mesh>
      <mesh position={[0, 1.72, 0]}>
        <cylinderGeometry args={[0.2, 0.2, 0.42, 6]} />
        <meshStandardMaterial
          color="#ffe2ad"
          emissive="#ff9f43"
          emissiveIntensity={1.85}
          roughness={0.48}
        />
      </mesh>
      {/* Controlled additive glow halo around lantern firebox */}
      <mesh position={[0, 1.72, 0.28]} renderOrder={4}>
        <planeGeometry args={[1.95, 1.95]} />
        <meshBasicMaterial
          map={glowMap}
          transparent
          opacity={0.56}
          blending={THREE.AdditiveBlending}
          depthWrite={false}
        />
      </mesh>
      {[0, 1, 2, 3, 4, 5].map((i) => {
        const a = (i * Math.PI) / 3;
        return (
          <mesh key={i} position={[Math.cos(a) * 0.23, 1.72, Math.sin(a) * 0.23]}>
            <boxGeometry args={[0.055, 0.46, 0.055]} />
            <meshStandardMaterial color="#3c4049" roughness={0.88} />
          </mesh>
        );
      })}
      <mesh position={[0, 2.04, 0]} castShadow={receiveShadow}>
        <coneGeometry args={[0.6, 0.28, 6]} />
        <meshStandardMaterial color="#3e424b" roughness={0.8} metalness={0.08} />
      </mesh>
      <mesh position={[0, 2.23, 0]}>
        <sphereGeometry args={[0.09, 10, 8]} />
        <meshStandardMaterial color="#515660" roughness={0.78} />
      </mesh>
    </group>
  );
}

function FireBrazier({
  position,
  glowMap,
  groundPoolMap,
  phaseOffset,
}: {
  position: readonly [number, number, number];
  glowMap: THREE.CanvasTexture;
  groundPoolMap: THREE.CanvasTexture;
  phaseOffset: number;
}) {
  const haloRef = useRef<THREE.Mesh | null>(null);
  const flameRef = useRef<THREE.Mesh | null>(null);

  useFrame((state) => {
    const t = state.clock.elapsedTime + phaseOffset;
    const flicker = 1 + Math.sin(t * 7.2) * 0.08 + Math.cos(t * 11.4) * 0.05;
    if (haloRef.current) {
      haloRef.current.scale.set(flicker, flicker, 1);
    }
    if (flameRef.current) {
      flameRef.current.scale.set(1, 0.92 + Math.sin(t * 9.5) * 0.14, 1);
    }
  });

  return (
    <group position={[position[0], position[1], position[2]]} name="kagaribi_fire_brazier">
      {/* Subtle warm brazier light pool spilling across corner flagstones */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.012, 0]}>
        <planeGeometry args={[3.2, 3.2]} />
        <meshBasicMaterial
          map={groundPoolMap}
          transparent
          opacity={0.58}
          blending={THREE.AdditiveBlending}
          depthWrite={false}
        />
      </mesh>

      {/* Wrought-iron base ring and 3 tripod legs */}
      <mesh position={[0, 0.06, 0]}>
        <cylinderGeometry args={[0.36, 0.42, 0.12, 8]} />
        <meshStandardMaterial color="#21242b" roughness={0.62} metalness={0.55} />
      </mesh>
      {[0, 1, 2].map((i) => {
        const a = (i * Math.PI * 2) / 3;
        return (
          <mesh
            key={i}
            position={[Math.cos(a) * 0.24, 0.46, Math.sin(a) * 0.24]}
            rotation={[Math.sin(a) * 0.14, 0, -Math.cos(a) * 0.14]}
          >
            <cylinderGeometry args={[0.035, 0.045, 0.88, 6]} />
            <meshStandardMaterial color="#1e2128" roughness={0.55} metalness={0.6} />
          </mesh>
        );
      })}
      {/* Flared iron basket bowl */}
      <mesh position={[0, 0.9, 0]}>
        <cylinderGeometry args={[0.42, 0.2, 0.26, 8]} />
        <meshStandardMaterial color="#1e2026" roughness={0.52} metalness={0.62} />
      </mesh>
      {/* Glowing ember core + subtle animated flame cone */}
      <mesh ref={flameRef} position={[0, 1.12, 0]}>
        <coneGeometry args={[0.22, 0.4, 7]} />
        <meshStandardMaterial
          color="#ff9933"
          emissive="#ff4a00"
          emissiveIntensity={1.25}
          roughness={0.45}
        />
      </mesh>
      <mesh ref={haloRef} position={[0, 1.16, 0.16]} renderOrder={4}>
        <planeGeometry args={[1.55, 1.55]} />
        <meshBasicMaterial
          map={glowMap}
          transparent
          opacity={0.46}
          blending={THREE.AdditiveBlending}
          depthWrite={false}
        />
      </mesh>
    </group>
  );
}

/**
 * Playable 3D stone fighting platform with top flush at PLATFORM_TOP_Y = 0,
 * paired strictly with the Rapier floor/wall collision planes.
 * Includes dressed stone curbing, weathered flagstones with specular sunset sheen,
 * glowing tōrō lantern light pools, and outer kagaribi fire braziers.
 */
export function ArenaPlatform({
  suite,
  receiveShadow,
  anisotropy,
}: ArenaPlatformProps) {
  const [stoneTex, setStoneTex] = useState<LoadedStoneTextures | null>(null);

  useEffect(() => {
    let cancelled = false;
    const loader = new THREE.TextureLoader();

    loader.load(
      stoneAlbedoUrl,
      (loaded) => {
        if (cancelled) {
          loaded.dispose();
          return;
        }
        loaded.colorSpace = THREE.SRGBColorSpace;
        loaded.wrapS = THREE.RepeatWrapping;
        loaded.wrapT = THREE.RepeatWrapping;
        loaded.repeat.set(6, 4.2);
        loaded.anisotropy = anisotropy;
        loaded.needsUpdate = true;

        const img = loaded.image as HTMLImageElement | HTMLCanvasElement | ImageBitmap;
        const bumpMap = buildLuminanceBumpMap(img, anisotropy);

        setStoneTex((prev) => {
          prev?.colorMap.dispose();
          prev?.bumpMap.dispose();
          return { colorMap: loaded, bumpMap };
        });
      },
      undefined,
      () => {
        if (!cancelled) {
          setStoneTex(null);
        }
      },
    );

    return () => {
      cancelled = true;
    };
  }, [anisotropy]);

  useEffect(() => {
    return () => {
      stoneTex?.colorMap.dispose();
      stoneTex?.bumpMap.dispose();
    };
  }, [stoneTex]);

  const activeColorMap = stoneTex?.colorMap ?? suite.fallbackStoneColorMap;
  const activeBumpMap = stoneTex?.bumpMap ?? suite.fallbackStoneBumpMap;

  return (
    <group name="fighting_platform">
      {/* Lower stepped granite foundation extending past portrait mobile viewport edges */}
      <mesh position={[0, PLATFORM_TOP_Y - 0.44, 4.5]} receiveShadow={receiveShadow}>
        <boxGeometry
          args={[PLATFORM_HALF_WIDTH * 2 + 8.0, 0.28, PLATFORM_HALF_DEPTH * 2 + 18.0]}
        />
        <meshStandardMaterial color="#252831" roughness={0.92} metalness={0.04} />
      </mesh>

      {/* Main weathered flagstone deck — top surface sits exactly at Y = 0 */}
      <mesh position={[0, PLATFORM_TOP_Y - 0.16, 2.2]} receiveShadow={receiveShadow}>
        <boxGeometry
          args={[PLATFORM_HALF_WIDTH * 2 + 2.8, 0.32, PLATFORM_HALF_DEPTH * 2 + 7.2]}
        />
        <meshStandardMaterial
          map={activeColorMap}
          bumpMap={activeBumpMap}
          bumpScale={0.06}
          color="#cbc4bc"
          roughness={0.78}
          metalness={0.12}
        />
      </mesh>

      {/* Subtle inlaid duel-lane markings and boundary stripes */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, PLATFORM_TOP_Y + 0.004, 0]}>
        <planeGeometry args={[ARENA_HALF_WIDTH * 2 + 1.4, 5.4]} />
        <meshBasicMaterial
          map={suite.duelMarkingsMap}
          transparent
          depthWrite={false}
          polygonOffset
          polygonOffsetFactor={-1}
          polygonOffsetUnits={-1}
        />
      </mesh>

      {/* Dressed stone rear perimeter curb with recessed iron border trim */}
      <mesh
        position={[0, PLATFORM_TOP_Y + 0.09, -PLATFORM_HALF_DEPTH + 0.18]}
        receiveShadow={receiveShadow}
      >
        <boxGeometry args={[PLATFORM_HALF_WIDTH * 2 + 2.8, 0.18, 0.38]} />
        <meshStandardMaterial color="#343842" roughness={0.86} />
      </mesh>
      <mesh position={[0, PLATFORM_TOP_Y + 0.19, -PLATFORM_HALF_DEPTH + 0.18]}>
        <boxGeometry args={[PLATFORM_HALF_WIDTH * 2 + 2.86, 0.035, 0.42]} />
        <meshStandardMaterial color="#252830" roughness={0.62} metalness={0.35} />
      </mesh>

      {/* Rear low vermilion guardrail posts (open center for temple steps sightline) */}
      {[-7.2, -5.0, -2.9, 2.9, 5.0, 7.2].map((x) => (
        <group key={x} position={[x, PLATFORM_TOP_Y, -PLATFORM_HALF_DEPTH + 0.2]}>
          <mesh position={[0, 0.45, 0]} castShadow={receiveShadow}>
            <boxGeometry args={[0.16, 0.9, 0.16]} />
            <meshStandardMaterial
              map={suite.lacquerRedMap}
              color="#9a261d"
              roughness={0.48}
            />
          </mesh>
          <mesh position={[0, 0.92, 0]}>
            <boxGeometry args={[0.22, 0.06, 0.22]} />
            <meshStandardMaterial color="#cca049" roughness={0.32} metalness={0.82} />
          </mesh>
        </group>
      ))}
      {[-5.05, 5.05].map((x) => (
        <mesh key={x} position={[x, PLATFORM_TOP_Y + 0.72, -PLATFORM_HALF_DEPTH + 0.2]}>
          <boxGeometry args={[4.45, 0.09, 0.1]} />
          <meshStandardMaterial
            map={suite.lacquerRedMap}
            color="#8a221a"
            roughness={0.5}
          />
        </mesh>
      ))}

      {/* Playable boundary marker lanterns (tōrō) aligned with ±ARENA_HALF_WIDTH */}
      <StoneLantern
        position={[-ARENA_HALF_WIDTH - 0.55, PLATFORM_TOP_Y, -2.85]}
        receiveShadow={receiveShadow}
        glowMap={suite.lanternGlowMap}
        groundPoolMap={suite.groundPoolGlowMap}
      />
      <StoneLantern
        position={[ARENA_HALF_WIDTH + 0.55, PLATFORM_TOP_Y, -2.85]}
        receiveShadow={receiveShadow}
        glowMap={suite.lanternGlowMap}
        groundPoolMap={suite.groundPoolGlowMap}
      />

      {/* Outer wrought-iron kagaribi fire braziers strictly outside combat corridor */}
      <FireBrazier
        position={[-ARENA_HALF_WIDTH - 1.55, PLATFORM_TOP_Y, -1.65]}
        glowMap={suite.lanternGlowMap}
        groundPoolMap={suite.groundPoolGlowMap}
        phaseOffset={0}
      />
      <FireBrazier
        position={[ARENA_HALF_WIDTH + 1.55, PLATFORM_TOP_Y, -1.65]}
        glowMap={suite.lanternGlowMap}
        groundPoolMap={suite.groundPoolGlowMap}
        phaseOffset={2.1}
      />

      {/* Hard stage wall boundary curb blocks */}
      {[-1, 1].map((side) => (
        <group key={side} position={[side * (ARENA_HALF_WIDTH + 0.26), PLATFORM_TOP_Y, 0]}>
          <mesh
            position={[0, 0.24, 0]}
            castShadow={receiveShadow}
            receiveShadow={receiveShadow}
          >
            <boxGeometry args={[0.38, 0.48, 4.9]} />
            <meshStandardMaterial color="#30353e" roughness={0.86} />
          </mesh>
          <mesh position={[0, 0.52, 0]}>
            <boxGeometry args={[0.42, 0.08, 4.96]} />
            <meshStandardMaterial
              map={suite.lacquerRedMap}
              color="#9a261d"
              roughness={0.48}
            />
          </mesh>
        </group>
      ))}
    </group>
  );
}
