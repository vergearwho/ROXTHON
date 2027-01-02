import { useEffect } from 'react';
import { useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';

export interface ArenaLightingProps {
  readonly shadowsEnabled: boolean;
  readonly shadowMapSize: number;
}

const HORIZON_FOG_HEX = '#46303d';

/**
 * Physically based sunset temple lighting rig with RoomEnvironment PMREM IBL,
 * adaptive shadow-map sizing for MOBILE/HIGH profiles, cool dusk opposite fill
 * to preserve readable fighter silhouettes, and warm amber rim backlight.
 */
export function ArenaLighting({ shadowsEnabled, shadowMapSize }: ArenaLightingProps) {
  const gl = useThree((s) => s.gl);
  const get = useThree((s) => s.get);

  useEffect(() => {
    const { scene: activeScene } = get();
    const pmremGenerator = new THREE.PMREMGenerator(gl);
    const roomEnv = new RoomEnvironment();
    const envTarget = pmremGenerator.fromScene(roomEnv, 0.04);
    activeScene.environment = envTarget.texture;
    roomEnv.dispose();
    pmremGenerator.dispose();

    return () => {
      if (activeScene.environment === envTarget.texture) {
        activeScene.environment = null;
      }
      envTarget.dispose();
    };
  }, [gl, get]);

  return (
    <>
      <color attach="background" args={[HORIZON_FOG_HEX]} />
      <fog attach="fog" args={[HORIZON_FOG_HEX, 20, 68]} />

      <hemisphereLight args={['#a48ec2', '#35221a', 0.62]} />
      {/* Warm golden-hour sunset key */}
      <directionalLight
        position={[-7.8, 10.6, 7.6]}
        intensity={2.45}
        color="#ffc98c"
        castShadow={shadowsEnabled}
        shadow-mapSize={[shadowMapSize, shadowMapSize]}
        shadow-camera-near={1}
        shadow-camera-far={34}
        shadow-camera-left={-9.5}
        shadow-camera-right={9.5}
        shadow-camera-top={6.5}
        shadow-camera-bottom={-3.5}
        shadow-bias={-0.0005}
        shadow-normalBias={0.025}
      />
      {/* Cool dusk fill preserving silhouette and facial clarity on shadow side */}
      <directionalLight position={[8.2, 5.4, 5.5]} intensity={0.56} color="#7c91c9" />
      {/* Warm amber temple rim backlight tracing shoulders and eaves */}
      <directionalLight position={[-2.2, 5.4, -9.8]} intensity={1.35} color="#ff8e42" />
    </>
  );
}
