import { useCallback, useMemo, useRef, useState } from 'react';
import { Canvas } from '@react-three/fiber';
import * as THREE from 'three';
import type { PlatformProfile } from '@/app/platform.ts';
import type { ManifestByCategory } from '@/engine/assets/manifestSchemas.ts';
import type { RendererProfile } from '@/engine/rendering/rendererConfig.ts';
import { CAMERA_FOV } from '@/game/arena/arenaConfig.ts';
import { resolveArenaQualityConfig } from '@/game/arena/arenaQuality.ts';
import {
  createInitialMatchSimulation,
  type MatchSimulationState,
} from '@/game/arena/fighterSimulation.ts';
import { useCombatStore } from '@/store/useCombatStore.ts';
import { ArenaCamera } from './ArenaCamera.tsx';
import {
  ArenaFighters,
  type TouchInputOverrides,
} from './ArenaFighters.tsx';
import {
  JAPANESE_ARENA_GROUP_COUNT,
  JapaneseArena,
} from './JapaneseArena.tsx';

export interface CombatArenaCanvasProps {
  readonly manifest: ManifestByCategory['characters'] | null;
  readonly p1Id: string | null;
  readonly p2Id: string | null;
  readonly rendererProfile: RendererProfile;
  readonly platform: PlatformProfile;
  readonly equirectangularUrl?: string | undefined;
  readonly touchInputsRef: React.MutableRefObject<TouchInputOverrides>;
}

export function CombatArenaCanvas({
  manifest,
  p1Id,
  p2Id,
  rendererProfile,
  platform,
  equirectangularUrl,
  touchInputsRef,
}: CombatArenaCanvasProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const simRef = useRef<MatchSimulationState>(createInitialMatchSimulation());
  const [contextLost, setContextLost] = useState(false);
  const [panoramaMode, setPanoramaMode] = useState<'loading' | 'image' | 'procedural_fallback'>('loading');

  const qualityOverride = useCombatStore((s) => s.qualityOverride);

  const arenaQuality = useMemo(
    () => resolveArenaQualityConfig(qualityOverride, rendererProfile.tier, platform),
    [qualityOverride, rendererProfile.tier, platform],
  );

  const fighterRendererProfile = useMemo<RendererProfile>(
    () => ({
      ...rendererProfile,
      shadowsEnabled: arenaQuality.shadowsEnabled,
      shadowMapSize: arenaQuality.shadowMapSize,
      maxPixelRatio: arenaQuality.maxPixelRatio,
    }),
    [rendererProfile, arenaQuality],
  );

  const handleResetFighters = useCallback(() => {
    const fresh = createInitialMatchSimulation();
    simRef.current.p1 = fresh.p1;
    simRef.current.p2 = fresh.p2;
  }, []);

  const handlePanoramaModeChange = useCallback(
    (mode: 'image' | 'procedural_fallback') => {
      setPanoramaMode(mode);
    },
    [],
  );

  return (
    <div
      ref={containerRef}
      className="roxthon-canvas-mount"
      data-testid="combat-arena-canvas"
      data-quality-profile={arenaQuality.mode}
      data-panorama-mode={panoramaMode}
      data-3d-group-count={String(JAPANESE_ARENA_GROUP_COUNT)}
      data-particle-count={String(arenaQuality.particleCount)}
      data-bamboo-count={String(arenaQuality.bambooCount)}
      data-shadow-map-size={String(arenaQuality.shadowMapSize)}
      aria-label="Kurogane Temple Courtyard 3D fighting arena"
    >
      <Canvas
        frameloop={platform.isSoftwareGl ? 'demand' : 'always'}
        dpr={platform.isSoftwareGl ? 1 : [1, arenaQuality.maxPixelRatio]}
        shadows={arenaQuality.shadowsEnabled}
        gl={{
          antialias: arenaQuality.antialias,
          powerPreference: rendererProfile.powerPreference,
          alpha: false,
        }}
        camera={{
          fov: CAMERA_FOV,
          near: 0.1,
          far: 140,
          position: [0, 2.25, 8.6],
        }}
        onCreated={({ gl }) => {
          gl.outputColorSpace = THREE.SRGBColorSpace;
          gl.toneMapping = THREE.ACESFilmicToneMapping;
          gl.toneMappingExposure = 0.96;
          gl.domElement.style.touchAction = 'none';

          const handleLost = (event: Event) => {
            event.preventDefault();
            setContextLost(true);
          };
          const handleRestored = () => {
            setContextLost(false);
          };
          gl.domElement.addEventListener('webglcontextlost', handleLost, false);
          gl.domElement.addEventListener(
            'webglcontextrestored',
            handleRestored,
            false,
          );
        }}
      >
        <JapaneseArena
          qualityConfig={arenaQuality}
          equirectangularUrl={equirectangularUrl}
          onPanoramaModeChange={handlePanoramaModeChange}
        />

        <ArenaFighters
          containerRef={containerRef}
          manifest={manifest}
          p1Id={p1Id}
          p2Id={p2Id}
          rendererProfile={fighterRendererProfile}
          isSoftwareGl={platform.isSoftwareGl}
          simRef={simRef}
          touchInputsRef={touchInputsRef}
          onResetFighters={handleResetFighters}
        />

        <ArenaCamera simRef={simRef} isSoftwareGl={platform.isSoftwareGl} />
      </Canvas>

      {contextLost && (
        <div className="roxthon-context-lost" role="alert">
          <p>Graphics context was interrupted. Waiting for recovery…</p>
        </div>
      )}
    </div>
  );
}
