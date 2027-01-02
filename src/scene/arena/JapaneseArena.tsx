import { useEffect, useMemo } from 'react';
import type { ArenaQualityConfig } from '@/game/arena/arenaQuality.ts';
import { ArenaLighting } from './ArenaLighting.tsx';
import { ArenaParticles } from './ArenaParticles.tsx';
import { ArenaPlatform } from './ArenaPlatform.tsx';
import { PanoramaBackground } from './PanoramaBackground.tsx';
import { ParallaxEnvironment } from './ParallaxEnvironment.tsx';
import { TempleArchitecture } from './TempleArchitecture.tsx';
import { createTempleMaterialSuite } from './templeMaterials.ts';

export interface JapaneseArenaProps {
  readonly qualityConfig: ArenaQualityConfig;
  readonly equirectangularUrl?: string | undefined;
  readonly onPanoramaModeChange?: ((mode: 'image' | 'procedural_fallback') => void) | undefined;
}

/**
 * Exact count of primary named 3D environment groups mounted by JapaneseArena:
 * 1. panorama_environment_sphere
 * 2. parallax_environment_layers (far mountains, clouds, mid forest, pagoda, outer sakura branches)
 * 3. fighting_platform (foundation, flagstone deck, markings, curb, guardrails, walls, 2 tōrō lanterns)
 * 4. temple_architecture (gravel ground, hondo main hall, side Torii gate, kairo wall, rocks, bamboo & trees)
 * 5. arena_sakura_particles
 */
export const JAPANESE_ARENA_GROUP_COUNT = 5;

/**
 * Modular Hybrid 3D Japanese Temple Courtyard Arena combining:
 * - 360-degree equirectangular sunset panorama sphere (with procedural fallback)
 * - Layered 2.5D parallax mountain/forest/pagoda/cloud scenery
 * - Real 3D stone fighting platform and temple architecture
 * - Quality-scaled sakura petals & PBR lighting
 */
export function JapaneseArena({
  qualityConfig,
  equirectangularUrl,
  onPanoramaModeChange,
}: JapaneseArenaProps) {
  const suite = useMemo(() => createTempleMaterialSuite(), []);

  useEffect(() => {
    return () => {
      suite.dispose();
    };
  }, [suite]);

  return (
    <group name="kurogane_hybrid_japanese_arena">
      <ArenaLighting
        shadowsEnabled={qualityConfig.shadowsEnabled}
        shadowMapSize={qualityConfig.shadowMapSize}
      />

      <PanoramaBackground
        equirectangularUrl={equirectangularUrl}
        anisotropy={qualityConfig.textureAnisotropy}
        onModeChange={onPanoramaModeChange}
      />

      <ParallaxEnvironment
        suite={suite}
        cloudLayerCount={qualityConfig.cloudLayerCount}
        enabled={qualityConfig.parallaxEnabled}
      />

      <ArenaPlatform
        suite={suite}
        receiveShadow={qualityConfig.shadowsEnabled}
        anisotropy={qualityConfig.textureAnisotropy}
      />

      <TempleArchitecture
        suite={suite}
        receiveShadow={qualityConfig.shadowsEnabled}
        bambooCount={qualityConfig.bambooCount}
      />

      <ArenaParticles
        count={qualityConfig.particleCount}
        texture={suite.petalMap}
      />
    </group>
  );
}
