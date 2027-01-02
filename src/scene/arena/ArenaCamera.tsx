import { useEffect, useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { CAMERA_FOV, CAMERA_MIN_Y } from '@/game/arena/arenaConfig.ts';
import type { MatchSimulationState } from '@/game/arena/fighterSimulation.ts';
import { solveFightingCamera } from '@/game/arena/fightingCamera.ts';

export interface ArenaCameraProps {
  readonly simRef: React.MutableRefObject<MatchSimulationState>;
  readonly isSoftwareGl: boolean;
}

const _targetPos = new THREE.Vector3();
const _targetLook = new THREE.Vector3();

/**
 * Smoothly damped side-oriented fighting-game camera keeping both fighters in
 * frame across desktop landscape, mobile landscape, and mobile portrait ratios
 * while preventing floor clipping.
 */
export function ArenaCamera({ simRef, isSoftwareGl }: ArenaCameraProps) {
  const { camera, size, invalidate } = useThree();
  const currentLookRef = useRef(new THREE.Vector3(0, 1.38, 0));
  const initializedRef = useRef(false);

  useEffect(() => {
    const aspect = Math.max(0.42, size.width / Math.max(1, size.height));
    const sol = solveFightingCamera(simRef.current.p1, simRef.current.p2, aspect, CAMERA_FOV);
    camera.position.set(...sol.position);
    currentLookRef.current.set(...sol.lookAt);
    camera.lookAt(currentLookRef.current);
    initializedRef.current = true;
    invalidate();
  }, [size.width, size.height, camera, simRef, invalidate]);

  useFrame((_state, rawDelta) => {
    const dt = Math.min(0.05, Math.max(0, rawDelta));
    const aspect = Math.max(0.42, size.width / Math.max(1, size.height));
    const sol = solveFightingCamera(simRef.current.p1, simRef.current.p2, aspect, CAMERA_FOV);

    _targetPos.set(...sol.position);
    _targetLook.set(...sol.lookAt);

    if (!initializedRef.current || isSoftwareGl) {
      camera.position.copy(_targetPos);
      currentLookRef.current.copy(_targetLook);
      initializedRef.current = true;
    } else {
      const lambda = 7.5;
      camera.position.set(
        THREE.MathUtils.damp(camera.position.x, _targetPos.x, lambda, dt),
        Math.max(
          CAMERA_MIN_Y,
          THREE.MathUtils.damp(camera.position.y, _targetPos.y, lambda, dt),
        ),
        THREE.MathUtils.damp(camera.position.z, _targetPos.z, lambda, dt),
      );
      currentLookRef.current.set(
        THREE.MathUtils.damp(currentLookRef.current.x, _targetLook.x, lambda, dt),
        THREE.MathUtils.damp(currentLookRef.current.y, _targetLook.y, lambda, dt),
        THREE.MathUtils.damp(currentLookRef.current.z, _targetLook.z, lambda, dt),
      );
    }

    camera.lookAt(currentLookRef.current);
  });

  return null;
}
