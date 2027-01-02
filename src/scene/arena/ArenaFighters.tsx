import { useEffect, useMemo, useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { clone as cloneSkeleton } from 'three/examples/jsm/utils/SkeletonUtils.js';
import {
  loadCharacterById,
  type LoadedCharacterModel,
} from '@/engine/assets/characterLoader.ts';
import type { ManifestByCategory } from '@/engine/assets/manifestSchemas.ts';
import { createFixedTimestepRunner } from '@/engine/physics/fixedTimestep.ts';
import type { RendererProfile } from '@/engine/rendering/rendererConfig.ts';
import {
  FIGHTER_LANE_Z,
  PLATFORM_TOP_Y,
  ROUND_INTRO_SECONDS,
} from '@/game/arena/arenaConfig.ts';
import {
  createArenaPhysicsWorld,
  type ArenaPhysicsWorld,
} from '@/game/arena/arenaRapierWorld.ts';
import {
  getClipForAnimState,
  getPlaybackRateForAnimState,
  resolveCombatClipSet,
  type CombatClipSet,
  type FighterAnimState,
} from '@/game/arena/combatClips.ts';
import {
  readFighterInputsFromKeys,
  stepMatchSimulation,
  type MatchSimulationState,
} from '@/game/arena/fighterSimulation.ts';
import { useCombatStore } from '@/store/useCombatStore.ts';

export interface MutableFighterInput {
  left?: boolean;
  right?: boolean;
  up?: boolean;
  down?: boolean;
}

export interface TouchInputOverrides {
  p1: MutableFighterInput;
  p2: MutableFighterInput;
}

export interface ArenaFightersProps {
  readonly containerRef: React.RefObject<HTMLDivElement | null>;
  readonly manifest: ManifestByCategory['characters'] | null;
  readonly p1Id: string | null;
  readonly p2Id: string | null;
  readonly rendererProfile: RendererProfile;
  readonly isSoftwareGl: boolean;
  readonly simRef: React.MutableRefObject<MatchSimulationState>;
  readonly touchInputsRef: React.MutableRefObject<TouchInputOverrides>;
  readonly onResetFighters: () => void;
}

interface FighterRuntimeRig {
  readonly root: THREE.Group;
  readonly modelGroup: THREE.Group;
  readonly mixer: THREE.AnimationMixer;
  readonly clipsByName: Map<string, THREE.AnimationClip>;
  readonly clipSet: CombatClipSet;
  readonly baseOffsetY: number;
  readonly baseOffsetZ: number;
  readonly baseOffsetX: number;
  readonly contactShadow: THREE.Mesh;
  currentAnimState: FighterAnimState | null;
  currentAction: THREE.AnimationAction | null;
  currentYaw: number;
}

function createContactShadowTexture(): THREE.CanvasTexture {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const half = size * 0.5;
    const grad = ctx.createRadialGradient(half, half, 0, half, half, half);
    grad.addColorStop(0, 'rgba(6, 7, 12, 0.72)');
    grad.addColorStop(0.55, 'rgba(6, 7, 12, 0.3)');
    grad.addColorStop(1, 'rgba(6, 7, 12, 0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function buildFighterRig(
  modelScene: THREE.Group,
  animations: readonly THREE.AnimationClip[],
  shadowMap: THREE.CanvasTexture,
  castShadow: boolean,
  initialX: number,
  initialFacing: 1 | -1,
  name: string,
): FighterRuntimeRig {
  modelScene.traverse((obj) => {
    if (obj instanceof THREE.Mesh) {
      obj.castShadow = castShadow;
      obj.receiveShadow = castShadow;
      obj.frustumCulled = false;
    }
  });

  const clipsByName = new Map<string, THREE.AnimationClip>();
  for (const clip of animations) {
    if (!clipsByName.has(clip.name)) {
      clipsByName.set(clip.name, clip);
    }
  }
  const clipSet = resolveCombatClipSet(Array.from(clipsByName.keys()));

  const mixer = new THREE.AnimationMixer(modelScene);
  let currentAction: THREE.AnimationAction | null = null;
  let currentAnimState: FighterAnimState | null = null;

  const idleName = getClipForAnimState(clipSet, 'idle');
  if (idleName) {
    const idleClip = clipsByName.get(idleName);
    if (idleClip) {
      const action = mixer.clipAction(idleClip);
      action.setLoop(THREE.LoopRepeat, Infinity);
      action.play();
      currentAction = action;
      currentAnimState = 'idle';
      mixer.update(0);
    }
  }

  modelScene.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(modelScene);
  const centerX = !box.isEmpty() ? (box.min.x + box.max.x) * 0.5 : 0;
  const centerZ = !box.isEmpty() ? (box.min.z + box.max.z) * 0.5 : 0;
  const offsetY = !box.isEmpty() ? PLATFORM_TOP_Y - box.min.y : 0;

  // Keep model centered cleanly over its root pivot so facing rotations stay in place.
  modelScene.position.set(-centerX, offsetY, -centerZ);

  const root = new THREE.Group();
  root.name = name;
  const initialYaw = initialFacing === 1 ? Math.PI * 0.5 : -Math.PI * 0.5;
  root.position.set(initialX, PLATFORM_TOP_Y, FIGHTER_LANE_Z);
  root.rotation.y = initialYaw;
  root.add(modelScene);

  // Soft dynamic contact shadow grounding the fighter on the temple flagstones.
  const shadowGeo = new THREE.PlaneGeometry(1.45, 1.45);
  const shadowMat = new THREE.MeshBasicMaterial({
    map: shadowMap,
    transparent: true,
    depthWrite: false,
    opacity: 0.72,
  });
  const contactShadow = new THREE.Mesh(shadowGeo, shadowMat);
  contactShadow.rotation.x = -Math.PI * 0.5;
  contactShadow.position.set(initialX, PLATFORM_TOP_Y + 0.008, FIGHTER_LANE_Z);
  contactShadow.name = `${name}_contact_shadow`;

  return {
    root,
    modelGroup: modelScene,
    mixer,
    clipsByName,
    clipSet,
    baseOffsetX: -centerX,
    baseOffsetY: offsetY,
    baseOffsetZ: -centerZ,
    contactShadow,
    currentAnimState,
    currentAction,
    currentYaw: initialYaw,
  };
}

function transitionFighterAnim(
  rig: FighterRuntimeRig,
  nextState: FighterAnimState,
): void {
  const rate = getPlaybackRateForAnimState(nextState);

  if (rig.currentAnimState === nextState) {
    if (rig.currentAction) {
      rig.currentAction.timeScale = rate;
    }
    return;
  }

  const nextClipName = getClipForAnimState(rig.clipSet, nextState);
  const nextClip = nextClipName ? rig.clipsByName.get(nextClipName) : undefined;
  if (!nextClip) {
    rig.currentAnimState = nextState;
    return;
  }

  const prevAction = rig.currentAction;
  const nextAction = rig.mixer.clipAction(nextClip);
  nextAction.setLoop(THREE.LoopRepeat, Infinity);
  nextAction.timeScale = rate;

  if (nextAction === prevAction) {
    if (nextState === 'crouch') {
      nextAction.time = nextClip.duration * 0.35;
    }
    nextAction.play();
  } else {
    nextAction.reset();
    if (nextState === 'crouch') {
      nextAction.time = nextClip.duration * 0.35;
    }
    nextAction.play();
    if (prevAction) {
      prevAction.crossFadeTo(nextAction, nextState === 'jump' ? 0.12 : 0.18, false);
    }
  }

  rig.currentAction = nextAction;
  rig.currentAnimState = nextState;
}

function disposeRig(rig: FighterRuntimeRig): void {
  rig.mixer.stopAllAction();
  rig.mixer.uncacheRoot(rig.modelGroup);
  rig.contactShadow.geometry.dispose();
  if (rig.contactShadow.material instanceof THREE.Material) {
    rig.contactShadow.material.dispose();
  }
}

export function ArenaFighters({
  containerRef,
  manifest,
  p1Id,
  p2Id,
  rendererProfile,
  isSoftwareGl,
  simRef,
  touchInputsRef,
  onResetFighters,
}: ArenaFightersProps) {
  const { gl, scene, invalidate } = useThree();
  const resetRoundSignal = useCombatStore((s) => s.resetRoundSignal);

  const p1RigRef = useRef<FighterRuntimeRig | null>(null);
  const p2RigRef = useRef<FighterRuntimeRig | null>(null);
  const rapierRef = useRef<ArenaPhysicsWorld | null>(null);
  const pressedKeysRef = useRef<Set<string>>(new Set());
  const introStartMsRef = useRef<number>(0);
  const timerLastMsRef = useRef<number>(0);
  const lastReportRef = useRef(0);
  const fixedRunner = useMemo(() => createFixedTimestepRunner(), []);
  const shadowTex = useMemo(() => createContactShadowTexture(), []);

  useEffect(() => {
    return () => {
      shadowTex.dispose();
    };
  }, [shadowTex]);

  // Listen to dedicated P1 (WASD) & P2 (Arrows) controls only while arena is mounted.
  useEffect(() => {
    const relevantCodes = new Set([
      'KeyA',
      'KeyD',
      'KeyW',
      'KeyS',
      'ArrowLeft',
      'ArrowRight',
      'ArrowUp',
      'ArrowDown',
    ]);

    const pressedKeys = pressedKeysRef.current;

    const onKeyDown = (event: KeyboardEvent) => {
      if (relevantCodes.has(event.code)) {
        event.preventDefault();
        pressedKeys.add(event.code);
      }
    };
    const onKeyUp = (event: KeyboardEvent) => {
      if (relevantCodes.has(event.code)) {
        pressedKeys.delete(event.code);
      }
    };
    const onBlur = () => {
      pressedKeys.clear();
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', onBlur);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', onBlur);
      pressedKeys.clear();
    };
  }, []);

  // Reset positions and intro timer when the user clicks Reset Round.
  useEffect(() => {
    if (resetRoundSignal === 0) return;
    onResetFighters();
    introStartMsRef.current = performance.now();
    timerLastMsRef.current = performance.now();
    fixedRunner.reset();

    if (p1RigRef.current) {
      p1RigRef.current.root.position.set(simRef.current.p1.x, PLATFORM_TOP_Y, FIGHTER_LANE_Z);
      p1RigRef.current.currentYaw = Math.PI * 0.5;
      p1RigRef.current.root.rotation.y = Math.PI * 0.5;
      transitionFighterAnim(p1RigRef.current, 'idle');
    }
    if (p2RigRef.current) {
      p2RigRef.current.root.position.set(simRef.current.p2.x, PLATFORM_TOP_Y, FIGHTER_LANE_Z);
      p2RigRef.current.currentYaw = -Math.PI * 0.5;
      p2RigRef.current.root.rotation.y = -Math.PI * 0.5;
      transitionFighterAnim(p2RigRef.current, 'idle');
    }
    invalidate();
  }, [resetRoundSignal, onResetFighters, simRef, fixedRunner, invalidate]);

  // Initialize Rapier 3D courtyard physics world alongside the fighters.
  useEffect(() => {
    let cancelled = false;
    const container = containerRef.current;

    createArenaPhysicsWorld().then((world) => {
      if (cancelled) {
        world?.dispose();
        return;
      }
      rapierRef.current = world;
      if (container) {
        container.dataset.rapierReady = world ? 'true' : 'false';
      }
    });

    return () => {
      cancelled = true;
      if (rapierRef.current) {
        rapierRef.current.dispose();
        rapierRef.current = null;
      }
    };
  }, [containerRef]);

  // Load both confirmed fighters via existing characterLoader (cloning for mirror matches).
  useEffect(() => {
    if (!manifest || !p1Id || !p2Id) return;

    let cancelled = false;
    const controller = new AbortController();
    const container = containerRef.current;
    const isMirror = p1Id === p2Id;
    const loadedAssets: LoadedCharacterModel[] = [];

    useCombatStore.getState().setFightersReady(false, false);
    useCombatStore.getState().setArenaError(null);
    useCombatStore.getState().setRoundPhase('loading', 'Loading Fighters');

    if (container) {
      container.dataset.arenaReady = 'false';
      container.dataset.p1Ready = 'false';
      container.dataset.p2Ready = 'false';
      container.dataset.mirrorMatch = String(isMirror);
      container.dataset.p1Id = p1Id;
      container.dataset.p2Id = p2Id;
    }

    const cleanup = () => {
      if (p1RigRef.current) {
        scene.remove(p1RigRef.current.root);
        scene.remove(p1RigRef.current.contactShadow);
        disposeRig(p1RigRef.current);
        p1RigRef.current = null;
      }
      if (p2RigRef.current) {
        scene.remove(p2RigRef.current.root);
        scene.remove(p2RigRef.current.contactShadow);
        disposeRig(p2RigRef.current);
        p2RigRef.current = null;
      }
      for (const asset of loadedAssets) {
        asset.dispose();
      }
      loadedAssets.length = 0;
    };

    const loadPair = async () => {
      if (isMirror) {
        const shared = await loadCharacterById(manifest, p1Id, {
          signal: controller.signal,
        });
        if (cancelled) {
          shared.dispose();
          return;
        }
        loadedAssets.push(shared);

        const p1Rig = buildFighterRig(
          shared.scene,
          shared.animations,
          shadowTex,
          rendererProfile.shadowsEnabled,
          simRef.current.p1.x,
          1,
          'fighter_p1',
        );
        const clonedScene = cloneSkeleton(shared.scene) as THREE.Group;
        const p2Rig = buildFighterRig(
          clonedScene,
          shared.animations,
          shadowTex,
          rendererProfile.shadowsEnabled,
          simRef.current.p2.x,
          -1,
          'fighter_p2',
        );
        return { p1Rig, p2Rig };
      }

      const [p1Asset, p2Asset] = await Promise.all([
        loadCharacterById(manifest, p1Id, { signal: controller.signal }),
        loadCharacterById(manifest, p2Id, { signal: controller.signal }),
      ]);
      if (cancelled) {
        p1Asset.dispose();
        p2Asset.dispose();
        return;
      }
      loadedAssets.push(p1Asset, p2Asset);

      const p1Rig = buildFighterRig(
        p1Asset.scene,
        p1Asset.animations,
        shadowTex,
        rendererProfile.shadowsEnabled,
        simRef.current.p1.x,
        1,
        'fighter_p1',
      );
      const p2Rig = buildFighterRig(
        p2Asset.scene,
        p2Asset.animations,
        shadowTex,
        rendererProfile.shadowsEnabled,
        simRef.current.p2.x,
        -1,
        'fighter_p2',
      );
      return { p1Rig, p2Rig };
    };

    loadPair()
      .then((pair) => {
        if (!pair || cancelled) return;
        p1RigRef.current = pair.p1Rig;
        p2RigRef.current = pair.p2Rig;
        scene.add(pair.p1Rig.root, pair.p1Rig.contactShadow);
        scene.add(pair.p2Rig.root, pair.p2Rig.contactShadow);

        introStartMsRef.current = performance.now();
        timerLastMsRef.current = performance.now();
        fixedRunner.reset();

        useCombatStore.getState().setFightersReady(true, true);
        useCombatStore.getState().setRoundPhase('intro', 'Ready');

        if (container) {
          container.dataset.arenaReady = 'true';
          container.dataset.p1Ready = 'true';
          container.dataset.p2Ready = 'true';
          container.dataset.p1Clip = pair.p1Rig.clipSet.idle ?? '';
          container.dataset.p2Clip = pair.p2Rig.clipSet.idle ?? '';
        }
        invalidate();
      })
      .catch((error: unknown) => {
        if (cancelled || controller.signal.aborted) return;
        if (error instanceof DOMException && error.name === 'AbortError') return;
        const message =
          error instanceof Error
            ? error.message
            : 'Unable to spawn confirmed fighters in the arena.';
        useCombatStore.getState().setArenaError(message);
        if (container) {
          container.dataset.arenaReady = 'false';
          container.dataset.arenaError = message;
        }
      });

    return () => {
      cancelled = true;
      controller.abort();
      cleanup();
    };
  }, [
    manifest,
    p1Id,
    p2Id,
    rendererProfile.shadowsEnabled,
    scene,
    shadowTex,
    simRef,
    fixedRunner,
    invalidate,
    containerRef,
  ]);

  // Software-WebGL fence pacing so headless Chromium renders live movement cleanly.
  useEffect(() => {
    if (!isSoftwareGl) return;
    let disposed = false;
    let timeoutId = 0;

    const scheduleNext = () => {
      if (disposed) return;
      const ctx = gl.getContext() as WebGL2RenderingContext;
      const sync =
        typeof ctx.fenceSync === 'function'
          ? ctx.fenceSync(ctx.SYNC_GPU_COMMANDS_COMPLETE, 0)
          : null;
      if (typeof ctx.flush === 'function') {
        ctx.flush();
      }
      if (!sync) {
        timeoutId = window.setTimeout(() => {
          if (!disposed) {
            invalidate();
            scheduleNext();
          }
        }, 85);
        return;
      }

      const poll = () => {
        if (disposed) {
          ctx.deleteSync(sync);
          return;
        }
        const status = ctx.getSyncParameter(sync, ctx.SYNC_STATUS);
        if (status === ctx.UNSIGNALED) {
          timeoutId = window.setTimeout(poll, 8);
        } else {
          ctx.deleteSync(sync);
          timeoutId = window.setTimeout(() => {
            if (!disposed) {
              invalidate();
              scheduleNext();
            }
          }, 85);
        }
      };
      timeoutId = window.setTimeout(poll, 8);
    };

    invalidate();
    scheduleNext();

    return () => {
      disposed = true;
      window.clearTimeout(timeoutId);
    };
  }, [isSoftwareGl, gl, invalidate]);

  useFrame((_state, rawDelta) => {
    const dt = Math.min(0.1, Math.max(0, rawDelta));
    const store = useCombatStore.getState();

    const p1Rig = p1RigRef.current;
    const p2Rig = p2RigRef.current;
    if (!p1Rig || !p2Rig) return;

    const nowMs = performance.now();

    // Advance short intro transition -> active fighting phase using wall-clock elapsed time.
    if (store.roundPhase === 'intro') {
      if (introStartMsRef.current === 0) {
        introStartMsRef.current = nowMs;
      }
      const elapsedSec = (nowMs - introStartMsRef.current) / 1000;
      if (elapsedSec >= ROUND_INTRO_SECONDS * 0.58 && store.introMessage !== 'Fight!') {
        store.setRoundPhase('intro', 'Fight!');
      }
      if (elapsedSec >= ROUND_INTRO_SECONDS) {
        timerLastMsRef.current = nowMs;
        store.setRoundPhase('fighting', '');
      }
    } else if (store.roundPhase === 'fighting') {
      if (timerLastMsRef.current === 0) {
        timerLastMsRef.current = nowMs;
      }
      const deltaTimerSec = (nowMs - timerLastMsRef.current) / 1000;
      if (deltaTimerSec >= 1.0) {
        const whole = Math.floor(deltaTimerSec);
        timerLastMsRef.current += whole * 1000;
        store.tickTimer(whole);
      }
    }

    const movementEnabled = store.roundPhase === 'fighting';
    const inputs = readFighterInputsFromKeys(
      pressedKeysRef.current,
      touchInputsRef.current.p1,
      touchInputsRef.current.p2,
    );

    fixedRunner.advance(dt * 1000, (fixedDt) => {
      stepMatchSimulation(
        simRef.current,
        inputs.p1,
        inputs.p2,
        fixedDt,
        movementEnabled,
      );
    });

    // Keep Rapier 3D world synchronized with fighter positions & floor/boundary colliders.
    if (rapierRef.current) {
      rapierRef.current.syncFromSimulation(simRef.current, dt);
    }

    // Apply simulation transforms, facing yaw damping, contact shadows, and animation mixers.
    const applyRig = (
      rig: FighterRuntimeRig,
      body: MatchSimulationState['p1'],
    ) => {
      rig.root.position.set(body.x, body.y, FIGHTER_LANE_Z);
      const targetYaw = body.facing === 1 ? Math.PI * 0.5 : -Math.PI * 0.5;
      rig.currentYaw = THREE.MathUtils.damp(rig.currentYaw, targetYaw, 18, dt);
      rig.root.rotation.y = rig.currentYaw;

      // Ground contact shadow stays flush on stone deck and softens when airborne.
      const heightRatio = Math.max(0.35, 1 - Math.max(0, body.y - PLATFORM_TOP_Y) * 0.25);
      rig.contactShadow.position.set(body.x, PLATFORM_TOP_Y + 0.008, FIGHTER_LANE_Z);
      rig.contactShadow.scale.set(heightRatio, heightRatio, 1);
      if (rig.contactShadow.material instanceof THREE.MeshBasicMaterial) {
        rig.contactShadow.material.opacity = 0.72 * heightRatio;
      }

      transitionFighterAnim(rig, body.animState);
      rig.mixer.update(dt);
    };

    applyRig(p1Rig, simRef.current.p1);
    applyRig(p2Rig, simRef.current.p2);

    // Sync lightweight discrete flags to Zustand only when values change.
    store.updateFighterMotion('p1', {
      grounded: simRef.current.p1.grounded,
      crouching: simRef.current.p1.crouching,
      facing: simRef.current.p1.facing,
      animState: simRef.current.p1.animState,
    });
    store.updateFighterMotion('p2', {
      grounded: simRef.current.p2.grounded,
      crouching: simRef.current.p2.crouching,
      facing: simRef.current.p2.facing,
      animState: simRef.current.p2.animState,
    });

    const container = containerRef.current;
    const now = performance.now();
    if (container && now - lastReportRef.current > 100) {
      lastReportRef.current = now;
      container.dataset.p1X = simRef.current.p1.x.toFixed(3);
      container.dataset.p1Y = simRef.current.p1.y.toFixed(3);
      container.dataset.p1Facing = String(simRef.current.p1.facing);
      container.dataset.p1Anim = simRef.current.p1.animState;
      container.dataset.p2X = simRef.current.p2.x.toFixed(3);
      container.dataset.p2Y = simRef.current.p2.y.toFixed(3);
      container.dataset.p2Facing = String(simRef.current.p2.facing);
      container.dataset.p2Anim = simRef.current.p2.animState;
      container.dataset.roundPhase = store.roundPhase;
      container.dataset.roundTimer = String(store.timerSeconds);
    }
  });

  return null;
}
