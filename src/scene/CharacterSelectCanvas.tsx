import { useEffect, useMemo, useRef, useState } from 'react';
import { OrbitControls } from '@react-three/drei';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import type { OrbitControls as OrbitControlsImpl } from 'three-stdlib';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import {
  loadCharacterById,
  type LoadedCharacterModel,
} from '@/engine/assets/characterLoader.ts';
import type { ManifestByCategory } from '@/engine/assets/manifestSchemas.ts';
import type { RendererProfile } from '@/engine/rendering/rendererConfig.ts';
import {
  listPreviewIdleClips,
  selectIdleAnimationClip,
} from '@/scene/characterPreviewConfig.ts';
import type { LoadProgressState, PreviewMetadata } from '@/store/useSelectionStore.ts';

const STAGE_BG_HEX = '#0d1118';
const PEDESTAL_TOP_Y = 0.12;
const CAMERA_FOV = 34;
const MAX_DELTA_SECONDS = 0.05;

// Pre-allocated scratch math helpers so useFrame stays allocation-free.
const _targetCamPos = new THREE.Vector3();
const _targetLookAt = new THREE.Vector3();

export interface CharacterSelectCanvasProps {
  readonly manifest: ManifestByCategory['characters'] | null;
  readonly activeCharacterId: string | null;
  readonly activeCharacterName: string;
  readonly slotAccentHex: string;
  readonly rendererProfile: RendererProfile;
  readonly isSoftwareGl: boolean;
  readonly selectedClip: string | null;
  readonly isPlaying: boolean;
  readonly retrySignal: number;
  readonly resetCameraSignal: number;
  readonly onPreviewUpdate: (meta: Partial<PreviewMetadata>) => void;
  readonly onLoadProgress: (progress: LoadProgressState | null) => void;
  readonly onCharacterFailed: (characterId: string, message: string) => void;
  readonly onCharacterLoaded: (characterId: string) => void;
  readonly onSelectClip: (clipName: string | null) => void;
}

interface FramingResult {
  readonly offset: readonly [number, number, number];
  readonly height: number;
  readonly target: readonly [number, number, number];
  readonly cameraPosition: readonly [number, number, number];
}

function computeSelectFraming(
  box: THREE.Box3,
  fovDegrees: number,
  aspect: number,
): FramingResult {
  const rawWidth = Math.max(0.1, box.max.x - box.min.x);
  const rawHeight = Math.max(0.5, box.max.y - box.min.y);
  const rawDepth = Math.max(0.1, box.max.z - box.min.z);

  const centerX = (box.min.x + box.max.x) * 0.5;
  const centerZ = (box.min.z + box.max.z) * 0.5;

  const offset: readonly [number, number, number] = [
    -centerX,
    PEDESTAL_TOP_Y - box.min.y,
    -centerZ,
  ];

  const safeFov = Math.max(22, Math.min(80, fovDegrees));
  const halfVerticalRad = (safeFov * Math.PI) / 360;
  const safeAspect = Math.max(0.42, aspect);
  const isPortrait = safeAspect < 0.85;

  // Leave breathing room above the head (top bar) and below the pedestal (roster dock).
  const paddedHeight = rawHeight * (isPortrait ? 3.15 : 1.72);
  const distForHeight = (paddedHeight * 0.5) / Math.tan(halfVerticalRad);
  const tanHalfHoriz = Math.tan(halfVerticalRad) * safeAspect;
  const paddedWidth = Math.max(rawWidth, rawDepth) * (isPortrait ? 2.4 : 1.75);
  const distForWidth = (paddedWidth * 0.5) / Math.max(0.18, tanHalfHoriz);
  const distance = Math.max(2.9, Math.max(distForHeight, distForWidth));

  // Shift look target downward slightly so the fighter sits cleanly above the bottom roster.
  const targetY = PEDESTAL_TOP_Y + rawHeight * (isPortrait ? 0.06 : 0.39);
  const azimuthRad = (12 * Math.PI) / 180;
  const camX = Math.sin(azimuthRad) * distance;
  const camY = PEDESTAL_TOP_Y + rawHeight * (isPortrait ? 0.38 : 0.54);
  const camZ = Math.cos(azimuthRad) * distance;

  return {
    offset,
    height: rawHeight,
    target: [0, targetY, 0],
    cameraPosition: [camX, camY, camZ],
  };
}

function createContactShadowTexture(): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const half = size * 0.5;
    const grad = ctx.createRadialGradient(half, half, 0, half, half, half);
    grad.addColorStop(0, 'rgba(3, 5, 10, 0.78)');
    grad.addColorStop(0.55, 'rgba(3, 5, 10, 0.32)');
    grad.addColorStop(1, 'rgba(3, 5, 10, 0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createArenaGridTexture(): THREE.CanvasTexture {
  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const half = size * 0.5;
    ctx.clearRect(0, 0, size, size);
    ctx.strokeStyle = 'rgba(190, 206, 228, 0.12)';
    ctx.lineWidth = 2;
    for (const r of [half * 0.42, half * 0.68, half * 0.92]) {
      ctx.beginPath();
      ctx.arc(half, half, r, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.strokeStyle = 'rgba(190, 206, 228, 0.06)';
    ctx.lineWidth = 1.5;
    for (let i = 0; i < 8; i += 1) {
      const a = (i * Math.PI) / 4;
      ctx.beginPath();
      ctx.moveTo(half + Math.cos(a) * half * 0.42, half + Math.sin(a) * half * 0.42);
      ctx.lineTo(half + Math.cos(a) * half * 0.94, half + Math.sin(a) * half * 0.94);
      ctx.stroke();
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function countCharacterMetrics(root: THREE.Object3D): {
  meshCount: number;
  boneCount: number;
  textureCount: number;
} {
  let meshCount = 0;
  const bones = new Set<THREE.Bone>();
  const textures = new Set<THREE.Texture>();

  root.traverse((obj) => {
    if (obj instanceof THREE.Mesh) {
      meshCount += 1;
      const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
      for (const mat of mats) {
        if (!mat) continue;
        for (const value of Object.values(mat)) {
          if (value instanceof THREE.Texture) {
            textures.add(value);
          }
        }
      }
    }
    if (obj instanceof THREE.SkinnedMesh && obj.skeleton) {
      for (const bone of obj.skeleton.bones) {
        bones.add(bone);
      }
    }
    if (obj instanceof THREE.Bone) {
      bones.add(obj);
    }
  });

  return {
    meshCount,
    boneCount: bones.size,
    textureCount: textures.size,
  };
}

function StudioEnvironment() {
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

  return null;
}

interface ArenaPedestalProps {
  readonly accentHex: string;
  readonly receiveShadow: boolean;
}

function ArenaPedestal({ accentHex, receiveShadow }: ArenaPedestalProps) {
  const shadowTex = useMemo(() => createContactShadowTexture(), []);
  const gridTex = useMemo(() => createArenaGridTexture(), []);

  useEffect(() => {
    return () => {
      shadowTex.dispose();
      gridTex.dispose();
    };
  }, [shadowTex, gridTex]);

  return (
    <group name="roxthon_arena_pedestal">
      {/* Horizon-faded matte obsidian arena floor */}
      <mesh
        rotation={[-Math.PI / 2, 0, 0]}
        position={[0, 0, 0]}
        receiveShadow={receiveShadow}
      >
        <circleGeometry args={[18, 64]} />
        <meshStandardMaterial color="#121721" roughness={0.95} metalness={0.05} />
      </mesh>

      {/* Subtle radial arena markings decal */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.004, 0]}>
        <planeGeometry args={[6.4, 6.4]} />
        <meshBasicMaterial
          map={gridTex}
          transparent
          depthWrite={false}
          polygonOffset
          polygonOffsetFactor={-1}
          polygonOffsetUnits={-1}
        />
      </mesh>

      {/* Multi-part sculpted tournament pedestal (base plinth + collar + top deck + rim trim) */}
      <mesh position={[0, 0.03, 0]} receiveShadow={receiveShadow}>
        <cylinderGeometry args={[1.34, 1.48, 0.06, 48]} />
        <meshStandardMaterial color="#181f2c" roughness={0.78} metalness={0.22} />
      </mesh>

      <mesh position={[0, 0.075, 0]} receiveShadow={receiveShadow}>
        <cylinderGeometry args={[1.18, 1.24, 0.03, 48]} />
        <meshStandardMaterial color="#252f40" roughness={0.38} metalness={0.72} />
      </mesh>

      {/* Top fighter stage deck at exactly PEDESTAL_TOP_Y = 0.12 */}
      <mesh position={[0, 0.105, 0]} receiveShadow={receiveShadow}>
        <cylinderGeometry args={[1.12, 1.16, 0.03, 48]} />
        <meshStandardMaterial color="#141a24" roughness={0.86} metalness={0.14} />
      </mesh>

      {/* Player-colored perimeter trim ring */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.121, 0]}>
        <ringGeometry args={[1.055, 1.095, 64]} />
        <meshStandardMaterial
          color={accentHex}
          emissive={accentHex}
          emissiveIntensity={1.15}
          roughness={0.3}
          metalness={0.4}
        />
      </mesh>

      {/* Soft contact shadow beneath the standing fighter */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.124, 0]}>
        <planeGeometry args={[1.55, 1.55]} />
        <meshBasicMaterial map={shadowTex} transparent depthWrite={false} />
      </mesh>

      {/* Distant architectural silhouette columns framing the dark arena horizon */}
      {[-5.2, -2.8, 2.8, 5.2].map((x, idx) => (
        <mesh
          key={x}
          position={[x, 2.4, -5.8 - (idx === 1 || idx === 2 ? 0.6 : 0)]}
        >
          <boxGeometry args={[0.55, 4.8, 0.55]} />
          <meshStandardMaterial color="#141b27" roughness={0.82} metalness={0.18} />
        </mesh>
      ))}
    </group>
  );
}

interface ActiveFighterProps {
  readonly containerRef: React.RefObject<HTMLDivElement | null>;
  readonly manifest: ManifestByCategory['characters'] | null;
  readonly activeCharacterId: string | null;
  readonly rendererProfile: RendererProfile;
  readonly isSoftwareGl: boolean;
  readonly selectedClip: string | null;
  readonly isPlaying: boolean;
  readonly retrySignal: number;
  readonly resetCameraSignal: number;
  readonly onPreviewUpdate: (meta: Partial<PreviewMetadata>) => void;
  readonly onLoadProgress: (progress: LoadProgressState | null) => void;
  readonly onCharacterFailed: (characterId: string, message: string) => void;
  readonly onCharacterLoaded: (characterId: string) => void;
  readonly onSelectClip: (clipName: string | null) => void;
}

function ActiveFighter({
  containerRef,
  manifest,
  activeCharacterId,
  rendererProfile,
  isSoftwareGl,
  selectedClip,
  isPlaying,
  retrySignal,
  resetCameraSignal,
  onPreviewUpdate,
  onLoadProgress,
  onCharacterFailed,
  onCharacterLoaded,
  onSelectClip,
}: ActiveFighterProps) {
  const { gl, scene, camera, size, invalidate } = useThree();
  const controlsRef = useRef<OrbitControlsImpl | null>(null);
  const loadedRef = useRef<LoadedCharacterModel | null>(null);
  const mixerRef = useRef<THREE.AnimationMixer | null>(null);
  const clipsMapRef = useRef<Map<string, THREE.AnimationClip>>(new Map());
  const currentActionRef = useRef<THREE.AnimationAction | null>(null);
  const transitionActiveRef = useRef(false);
  const isPlayingRef = useRef(isPlaying);
  const activeClipRef = useRef<string | null>(selectedClip);
  const lastReportRef = useRef(0);
  const framingRef = useRef<FramingResult>({
    offset: [0, PEDESTAL_TOP_Y, 0],
    height: 1.8,
    target: [0, PEDESTAL_TOP_Y + 0.72, 0],
    cameraPosition: [0.85, PEDESTAL_TOP_Y + 0.98, 4.0],
  });

  const callbacksRef = useRef({
    onPreviewUpdate,
    onLoadProgress,
    onCharacterFailed,
    onCharacterLoaded,
    onSelectClip,
  });
  useEffect(() => {
    callbacksRef.current = {
      onPreviewUpdate,
      onLoadProgress,
      onCharacterFailed,
      onCharacterLoaded,
      onSelectClip,
    };
  }, [
    onPreviewUpdate,
    onLoadProgress,
    onCharacterFailed,
    onCharacterLoaded,
    onSelectClip,
  ]);

  // Keep refs synced without recreating WebGL context or reloading the model.
  useEffect(() => {
    isPlayingRef.current = isPlaying;
    const action = currentActionRef.current;
    if (action) {
      action.paused = !isPlaying;
    }
    if (containerRef.current) {
      containerRef.current.dataset.isPlaying = isPlaying ? 'true' : 'false';
    }
    invalidate();
  }, [isPlaying, containerRef, invalidate]);

  useEffect(() => {
    activeClipRef.current = selectedClip;
    const mixer = mixerRef.current;
    if (!mixer || !selectedClip) return;
    const nextClip = clipsMapRef.current.get(selectedClip);
    if (!nextClip) return;

    const prevAction = currentActionRef.current;
    const nextAction = mixer.clipAction(nextClip);
    nextAction.setLoop(THREE.LoopRepeat, Infinity);
    nextAction.reset();
    nextAction.paused = !isPlayingRef.current;
    nextAction.play();

    if (prevAction && prevAction !== nextAction) {
      prevAction.crossFadeTo(nextAction, 0.28, false);
    }
    currentActionRef.current = nextAction;
    if (containerRef.current) {
      containerRef.current.dataset.activeClip = selectedClip;
    }
    invalidate();
  }, [selectedClip, containerRef, invalidate]);

  // Trigger smooth camera reset (or immediate jump on software WebGL).
  useEffect(() => {
    if (resetCameraSignal === 0) return;
    const framing = framingRef.current;
    _targetCamPos.set(...framing.cameraPosition);
    _targetLookAt.set(...framing.target);

    if (isSoftwareGl) {
      transitionActiveRef.current = false;
      camera.position.copy(_targetCamPos);
      if (controlsRef.current) {
        controlsRef.current.target.copy(_targetLookAt);
        controlsRef.current.update();
      }
      invalidate();
      return;
    }
    transitionActiveRef.current = true;
    invalidate();
  }, [resetCameraSignal, isSoftwareGl, camera, invalidate]);

  // Load strictly ONE active character model at a time and dispose previous immediately.
  useEffect(() => {
    const container = containerRef.current;
    if (!manifest || !activeCharacterId) return;

    let cancelled = false;
    const controller = new AbortController();

    const disposeCurrent = () => {
      if (mixerRef.current) {
        mixerRef.current.stopAllAction();
        if (loadedRef.current) {
          mixerRef.current.uncacheRoot(loadedRef.current.scene);
        }
        mixerRef.current = null;
      }
      currentActionRef.current = null;
      clipsMapRef.current.clear();

      if (loadedRef.current) {
        scene.remove(loadedRef.current.scene);
        loadedRef.current.dispose();
        loadedRef.current = null;
      }
    };

    disposeCurrent();

    if (container) {
      container.dataset.previewStatus = 'loading';
      container.dataset.characterId = activeCharacterId;
      container.dataset.activeClip = '';
      container.dataset.boneCount = '';
      container.dataset.meshCount = '';
      container.dataset.textureCount = '';
      container.dataset.totalClips = '';
      container.dataset.modelHeight = '';
      container.dataset.animationTime = '0.000';
    }
    callbacksRef.current.onPreviewUpdate({
      characterId: activeCharacterId,
      status: 'loading',
      error: null,
      activeClip: null,
      availableIdleClips: [],
      totalClips: 0,
      boneCount: 0,
      meshCount: 0,
      textureCount: 0,
      modelHeight: null,
    });
    callbacksRef.current.onLoadProgress({
      characterId: activeCharacterId,
      loadedBytes: 0,
      totalBytes: null,
    });
    invalidate();

    let lastProgressUpdate = 0;

    loadCharacterById(manifest, activeCharacterId, {
      signal: controller.signal,
      onProgress: (loadedBytes, totalBytes) => {
        if (cancelled) return;
        const now = performance.now();
        if (now - lastProgressUpdate > 90 || (totalBytes && loadedBytes >= totalBytes)) {
          lastProgressUpdate = now;
          callbacksRef.current.onLoadProgress({
            characterId: activeCharacterId,
            loadedBytes,
            totalBytes,
          });
        }
      },
    })
      .then((loaded) => {
        if (cancelled) {
          loaded.dispose();
          return;
        }

        loadedRef.current = loaded;
        loaded.scene.traverse((obj) => {
          if (obj instanceof THREE.Mesh) {
            obj.castShadow = rendererProfile.shadowsEnabled;
            obj.receiveShadow = rendererProfile.shadowsEnabled;
            obj.frustumCulled = false;
          }
        });

        // Build AnimationMixer and inspect actual embedded clips (never invent names).
        const mixer = new THREE.AnimationMixer(loaded.scene);
        mixerRef.current = mixer;

        const clipMap = new Map<string, THREE.AnimationClip>();
        for (const clip of loaded.animations) {
          if (!clipMap.has(clip.name)) {
            clipMap.set(clip.name, clip);
          }
        }
        clipsMapRef.current = clipMap;

        const idleClips = listPreviewIdleClips(loaded.animations);
        const chosenClip =
          (activeClipRef.current && clipMap.has(activeClipRef.current)
            ? activeClipRef.current
            : selectIdleAnimationClip(loaded.animations)) ?? null;

        if (chosenClip) {
          const clip = clipMap.get(chosenClip);
          if (clip) {
            const action = mixer.clipAction(clip);
            action.setLoop(THREE.LoopRepeat, Infinity);
            action.play();
            action.paused = !isPlayingRef.current;
            currentActionRef.current = action;
            activeClipRef.current = chosenClip;
            mixer.update(0);
          }
        } else {
          activeClipRef.current = null;
        }

        loaded.scene.updateMatrixWorld(true);
        const box = new THREE.Box3().setFromObject(loaded.scene);
        let modelHeight: number | null = null;
        if (!box.isEmpty()) {
          const aspect = Math.max(0.42, size.width / Math.max(1, size.height));
          const framing = computeSelectFraming(box, CAMERA_FOV, aspect);
          framingRef.current = framing;
          loaded.scene.position.set(...framing.offset);
          loaded.scene.updateMatrixWorld(true);

          _targetCamPos.set(...framing.cameraPosition);
          _targetLookAt.set(...framing.target);
          camera.position.copy(_targetCamPos);
          if (controlsRef.current) {
            controlsRef.current.target.copy(_targetLookAt);
            controlsRef.current.update();
          }
          transitionActiveRef.current = false;
          modelHeight = framing.height;
        }

        scene.add(loaded.scene);
        if (!isSoftwareGl) {
          gl.compile(scene, camera);
        }

        const metrics = countCharacterMetrics(loaded.scene);
        if (container) {
          container.dataset.previewStatus = 'ready';
          container.dataset.characterId = activeCharacterId;
          container.dataset.activeClip = chosenClip ?? '';
          container.dataset.boneCount = String(metrics.boneCount);
          container.dataset.meshCount = String(metrics.meshCount);
          container.dataset.textureCount = String(metrics.textureCount);
          container.dataset.totalClips = String(loaded.animations.length);
          container.dataset.modelHeight =
            modelHeight !== null ? modelHeight.toFixed(3) : '';
          container.dataset.animationTime = '0.000';
          container.dataset.isPlaying = isPlayingRef.current ? 'true' : 'false';
        }

        callbacksRef.current.onLoadProgress(null);
        callbacksRef.current.onCharacterLoaded(activeCharacterId);
        callbacksRef.current.onSelectClip(chosenClip);
        callbacksRef.current.onPreviewUpdate({
          characterId: activeCharacterId,
          status: 'ready',
          error: null,
          activeClip: chosenClip,
          availableIdleClips: idleClips,
          totalClips: loaded.animations.length,
          boneCount: metrics.boneCount,
          meshCount: metrics.meshCount,
          textureCount: metrics.textureCount,
          modelHeight,
        });
        invalidate();
      })
      .catch((error: unknown) => {
        if (cancelled || controller.signal.aborted) return;
        if (error instanceof DOMException && error.name === 'AbortError') return;
        const message =
          error instanceof Error
            ? error.message
            : 'Unable to load character GLB model.';

        if (container) {
          container.dataset.previewStatus = 'error';
          container.dataset.characterId = activeCharacterId;
          container.dataset.activeClip = '';
          container.dataset.boneCount = '';
          container.dataset.meshCount = '';
          container.dataset.textureCount = '';
          container.dataset.totalClips = '';
          container.dataset.modelHeight = '';
          container.dataset.animationTime = '0.000';
        }
        callbacksRef.current.onLoadProgress(null);
        callbacksRef.current.onCharacterFailed(activeCharacterId, message);
        callbacksRef.current.onPreviewUpdate({
          characterId: activeCharacterId,
          status: 'error',
          error: message,
          activeClip: null,
          availableIdleClips: [],
          totalClips: 0,
          boneCount: 0,
          meshCount: 0,
          textureCount: 0,
          modelHeight: null,
        });
        invalidate();
      });

    return () => {
      cancelled = true;
      controller.abort();
      disposeCurrent();
    };
    // Size intentionally omitted so resizing viewport never reloads a 22MB GLB.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    manifest,
    activeCharacterId,
    retrySignal,
    rendererProfile.shadowsEnabled,
    isSoftwareGl,
    gl,
    scene,
    camera,
    invalidate,
    containerRef,
  ]);

  // Re-frame camera when viewport aspect changes (e.g., portrait/landscape resize) without reloading the GLB.
  useEffect(() => {
    const loaded = loadedRef.current;
    if (!loaded) return;
    loaded.scene.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(loaded.scene);
    if (box.isEmpty()) return;
    const aspect = Math.max(0.42, size.width / Math.max(1, size.height));
    const framing = computeSelectFraming(box, CAMERA_FOV, aspect);
    framingRef.current = framing;
    _targetCamPos.set(...framing.cameraPosition);
    _targetLookAt.set(...framing.target);
    camera.position.copy(_targetCamPos);
    if (controlsRef.current) {
      controlsRef.current.target.copy(_targetLookAt);
      controlsRef.current.update();
    }
    transitionActiveRef.current = false;
    invalidate();
  }, [size.width, size.height, camera, invalidate]);

  // Software-WebGL fence pacing so headless SwiftShader renders animations cleanly without stalling.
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
        }, 90);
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
          }, 90);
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

  useFrame((state, rawDelta) => {
    const delta = Math.min(MAX_DELTA_SECONDS, Math.max(0, rawDelta));
    const mixer = mixerRef.current;

    if (mixer && isPlayingRef.current) {
      mixer.update(delta);
    }

    if (transitionActiveRef.current && controlsRef.current) {
      const cam = state.camera;
      cam.position.set(
        THREE.MathUtils.damp(cam.position.x, _targetCamPos.x, 7, delta),
        THREE.MathUtils.damp(cam.position.y, _targetCamPos.y, 7, delta),
        THREE.MathUtils.damp(cam.position.z, _targetCamPos.z, 7, delta),
      );
      controlsRef.current.target.set(
        THREE.MathUtils.damp(controlsRef.current.target.x, _targetLookAt.x, 7, delta),
        THREE.MathUtils.damp(controlsRef.current.target.y, _targetLookAt.y, 7, delta),
        THREE.MathUtils.damp(controlsRef.current.target.z, _targetLookAt.z, 7, delta),
      );
      if (
        cam.position.distanceTo(_targetCamPos) < 0.01 &&
        controlsRef.current.target.distanceTo(_targetLookAt) < 0.01
      ) {
        cam.position.copy(_targetCamPos);
        controlsRef.current.target.copy(_targetLookAt);
        transitionActiveRef.current = false;
      }
      controlsRef.current.update();
    }

    const container = containerRef.current;
    if (container) {
      const now = performance.now();
      const activeAction = currentActionRef.current;
      if (activeAction && now - lastReportRef.current > 180) {
        lastReportRef.current = now;
        container.dataset.animationTime = activeAction.time.toFixed(3);
        container.dataset.drawCalls = String(gl.info.render.calls);
        container.dataset.triangles = String(gl.info.render.triangles);
      }
    }
  });

  return (
    <OrbitControls
      ref={controlsRef}
      makeDefault
      enableDamping={!isSoftwareGl}
      dampingFactor={0.06}
      enablePan={false}
      minDistance={1.1}
      maxDistance={7.5}
      minPolarAngle={0.22}
      maxPolarAngle={Math.PI * 0.49}
      onStart={() => {
        transitionActiveRef.current = false;
      }}
    />
  );
}

export function CharacterSelectCanvas(props: CharacterSelectCanvasProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [contextLost, setContextLost] = useState(false);

  return (
    <div
      ref={containerRef}
      className="roxthon-canvas-mount"
      data-testid="character-select-canvas"
      aria-label={`3D stage previewing ${props.activeCharacterName}`}
    >
      <Canvas
        frameloop={props.isSoftwareGl ? 'demand' : 'always'}
        dpr={props.isSoftwareGl ? 1 : [1, props.rendererProfile.maxPixelRatio]}
        shadows={props.rendererProfile.shadowsEnabled}
        gl={{
          antialias: props.rendererProfile.antialias,
          powerPreference: props.rendererProfile.powerPreference,
          alpha: false,
        }}
        camera={{
          fov: CAMERA_FOV,
          near: 0.1,
          far: 50,
          position: [0.85, 1.1, 4.1],
        }}
        onCreated={({ gl }) => {
          gl.outputColorSpace = THREE.SRGBColorSpace;
          gl.toneMapping = THREE.ACESFilmicToneMapping;
          gl.toneMappingExposure = 1.02;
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
        <color attach="background" args={[STAGE_BG_HEX]} />
        <fog attach="fog" args={[STAGE_BG_HEX, 5.2, 13.5]} />

        <StudioEnvironment />

        {/* Balanced cinematic 3-point PBR studio rig + subtle player-colored rim */}
        <hemisphereLight args={['#c9dcf7', '#1a202c', 0.68]} />
        <directionalLight
          position={[2.9, 4.6, 3.2]}
          intensity={1.9}
          color="#fff1dd"
          castShadow={props.rendererProfile.shadowsEnabled}
          shadow-mapSize={[
            props.rendererProfile.shadowMapSize,
            props.rendererProfile.shadowMapSize,
          ]}
          shadow-camera-near={0.5}
          shadow-camera-far={14}
          shadow-camera-left={-2.4}
          shadow-camera-right={2.4}
          shadow-camera-top={3.0}
          shadow-camera-bottom={-0.8}
          shadow-bias={-0.0005}
          shadow-normalBias={0.02}
        />
        <directionalLight position={[-3.2, 2.2, 2.2]} intensity={0.55} color="#a4c2eb" />
        <directionalLight
          position={[-1.4, 2.9, -3.5]}
          intensity={1.15}
          color={props.slotAccentHex}
        />

        <ArenaPedestal
          accentHex={props.slotAccentHex}
          receiveShadow={props.rendererProfile.shadowsEnabled}
        />

        <ActiveFighter
          containerRef={containerRef}
          manifest={props.manifest}
          activeCharacterId={props.activeCharacterId}
          rendererProfile={props.rendererProfile}
          isSoftwareGl={props.isSoftwareGl}
          selectedClip={props.selectedClip}
          isPlaying={props.isPlaying}
          retrySignal={props.retrySignal}
          resetCameraSignal={props.resetCameraSignal}
          onPreviewUpdate={props.onPreviewUpdate}
          onLoadProgress={props.onLoadProgress}
          onCharacterFailed={props.onCharacterFailed}
          onCharacterLoaded={props.onCharacterLoaded}
          onSelectClip={props.onSelectClip}
        />
      </Canvas>

      {contextLost && (
        <div className="roxthon-context-lost" role="alert">
          <p>Graphics context was interrupted. Waiting for recovery…</p>
        </div>
      )}
    </div>
  );
}
