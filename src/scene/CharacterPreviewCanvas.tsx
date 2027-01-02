import { useEffect, useRef } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { loadCharacterByUrl } from '@/engine/assets/characterLoader.ts';
import type { RendererProfile } from '@/engine/rendering/rendererConfig.ts';
import {
  computeCharacterFraming,
  listPreviewIdleClips,
  PREVIEW_CHARACTER_ID,
  PREVIEW_CHARACTER_URL,
  selectIdleAnimationClip,
} from '@/scene/characterPreviewConfig.ts';

export type CharacterPreviewStatus = 'loading' | 'ready' | 'error';

export interface CharacterPreviewTelemetry {
  readonly status: CharacterPreviewStatus;
  readonly error: string | null;
  readonly activeClip: string | null;
  readonly availableIdleClips: readonly string[];
  readonly totalClips: number;
  readonly boneCount: number;
  readonly meshCount: number;
  readonly textureCount: number;
  readonly modelHeight: number | null;
  readonly animationTime: number;
}

interface CharacterPreviewCanvasProps {
  readonly rendererProfile: RendererProfile;
  readonly isSoftwareGl: boolean;
  readonly selectedClip: string | null;
  readonly isPlaying: boolean;
  readonly resetSignal: number;
  readonly onTelemetry: (telemetry: CharacterPreviewTelemetry) => void;
}

const STAGE_BG_HEX = 0x131822;
const CAMERA_FOV = 36;
const MAX_DELTA_SECONDS = 0.05;

// Pre-allocated math helpers to keep the render loop GC-free.
const _hipsWorldPos = new THREE.Vector3();
const _hipsDelta = new THREE.Vector3();
const _frameCenter = new THREE.Vector3();

function createContactShadowTexture(): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const half = size * 0.5;
    const grad = ctx.createRadialGradient(half, half, 0, half, half, half);
    grad.addColorStop(0, 'rgba(4, 6, 10, 0.72)');
    grad.addColorStop(0.5, 'rgba(4, 6, 10, 0.34)');
    grad.addColorStop(1, 'rgba(4, 6, 10, 0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createStageRingTexture(): THREE.CanvasTexture {
  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const half = size * 0.5;
    ctx.clearRect(0, 0, size, size);
    ctx.strokeStyle = 'rgba(180, 198, 224, 0.14)';
    ctx.lineWidth = 2;
    for (const r of [half * 0.28, half * 0.56, half * 0.88]) {
      ctx.beginPath();
      ctx.arc(half, half, r, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.strokeStyle = 'rgba(180, 198, 224, 0.08)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(half * 0.1, half);
    ctx.lineTo(size - half * 0.1, half);
    ctx.moveTo(half, half * 0.1);
    ctx.lineTo(half, size - half * 0.1);
    ctx.stroke();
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

export function CharacterPreviewCanvas({
  rendererProfile,
  isSoftwareGl,
  selectedClip,
  isPlaying,
  resetSignal,
  onTelemetry,
}: CharacterPreviewCanvasProps) {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const onTelemetryRef = useRef(onTelemetry);
  const isPlayingRef = useRef(isPlaying);
  const activeClipRef = useRef<string | null>(selectedClip);
  const mixerRef = useRef<THREE.AnimationMixer | null>(null);
  const clipsByNameRef = useRef<Map<string, THREE.AnimationClip>>(new Map());
  const currentActionRef = useRef<THREE.AnimationAction | null>(null);
  const applyResetRef = useRef<(() => void) | null>(null);
  const statusRef = useRef<CharacterPreviewStatus>('loading');

  useEffect(() => {
    onTelemetryRef.current = onTelemetry;
  }, [onTelemetry]);

  useEffect(() => {
    isPlayingRef.current = isPlaying;
    const action = currentActionRef.current;
    if (action) {
      action.paused = !isPlaying;
    }
  }, [isPlaying]);

  useEffect(() => {
    activeClipRef.current = selectedClip;
    const mixer = mixerRef.current;
    if (!mixer || !selectedClip) return;
    const nextClip = clipsByNameRef.current.get(selectedClip);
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
    if (mountRef.current) {
      mountRef.current.dataset.activeClip = selectedClip;
    }
  }, [selectedClip]);

  useEffect(() => {
    if (resetSignal > 0) {
      applyResetRef.current?.();
    }
  }, [resetSignal]);

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    let disposed = false;
    let frameId = 0;
    let timeoutId = 0;
    let loadedCharacter: Awaited<ReturnType<typeof loadCharacterByUrl>> | null =
      null;
    let modelRoot: THREE.Object3D | null = null;
    let currentFraming = computeCharacterFraming(
      { minX: -0.63, minY: 0, minZ: -0.23, maxX: 0.63, maxY: 1.81, maxZ: 0.24 },
      CAMERA_FOV,
      Math.max(1, container.clientWidth) / Math.max(1, container.clientHeight),
    );
    let transitionActive = false;

    const targetCamPos = new THREE.Vector3(...currentFraming.cameraPosition);
    const targetLookAt = new THREE.Vector3(...currentFraming.target);

    const renderer = new THREE.WebGLRenderer({
      antialias: rendererProfile.antialias,
      powerPreference: rendererProfile.powerPreference,
      alpha: false,
    });
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 0.96;
    renderer.setPixelRatio(
      isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, rendererProfile.maxPixelRatio),
    );
    renderer.shadowMap.enabled = rendererProfile.shadowsEnabled;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.domElement.style.display = 'block';
    renderer.domElement.style.width = '100%';
    renderer.domElement.style.height = '100%';
    renderer.domElement.style.touchAction = 'none';
    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(STAGE_BG_HEX);
    scene.fog = new THREE.Fog(STAGE_BG_HEX, 4.8, 12.5);

    const pmremGenerator = new THREE.PMREMGenerator(renderer);
    const roomEnv = new RoomEnvironment();
    const envTarget = pmremGenerator.fromScene(roomEnv, 0.04);
    scene.environment = envTarget.texture;
    roomEnv.dispose();
    pmremGenerator.dispose();

    const width = Math.max(1, container.clientWidth);
    const height = Math.max(1, container.clientHeight);
    renderer.setSize(width, height, false);

    const camera = new THREE.PerspectiveCamera(
      CAMERA_FOV,
      width / height,
      0.1,
      50,
    );
    camera.position.set(...currentFraming.cameraPosition);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.target.set(...currentFraming.target);
    controls.enableDamping = !isSoftwareGl;
    controls.dampingFactor = 0.06;
    controls.enablePan = true;
    controls.screenSpacePanning = true;
    controls.minDistance = 0.28;
    controls.maxDistance = 12;
    controls.maxPolarAngle = Math.PI * 0.492;
    controls.minPolarAngle = 0.08;
    controls.update();

    let hipsBone: THREE.Object3D | null = null;
    const prevHipsPos = new THREE.Vector3();
    let hasPrevHips = false;

    const handleControlStart = () => {
      transitionActive = false;
    };
    controls.addEventListener('start', handleControlStart);

    // Balanced studio 3-point PBR lighting (warm key, cool hemisphere fill, cool rim).
    const hemiLight = new THREE.HemisphereLight(0xc2d8f5, 0x262c38, 0.65);
    scene.add(hemiLight);

    const keyLight = new THREE.DirectionalLight(0xfff1dc, 1.85);
    keyLight.position.set(2.8, 4.4, 3.2);
    keyLight.castShadow = rendererProfile.shadowsEnabled;
    keyLight.shadow.mapSize.width = rendererProfile.shadowMapSize;
    keyLight.shadow.mapSize.height = rendererProfile.shadowMapSize;
    keyLight.shadow.camera.near = 0.5;
    keyLight.shadow.camera.far = 14;
    keyLight.shadow.camera.left = -2.2;
    keyLight.shadow.camera.right = 2.2;
    keyLight.shadow.camera.top = 2.8;
    keyLight.shadow.camera.bottom = -0.8;
    keyLight.shadow.bias = -0.0005;
    keyLight.shadow.normalBias = 0.02;
    scene.add(keyLight);

    const fillLight = new THREE.DirectionalLight(0xa6c4ec, 0.52);
    fillLight.position.set(-3.0, 2.2, 2.4);
    scene.add(fillLight);

    const rimLight = new THREE.DirectionalLight(0x8dbdff, 0.95);
    rimLight.position.set(-1.4, 2.8, -3.4);
    scene.add(rimLight);

    // Seamless matte studio floor fading into horizon fog.
    const floorGeom = new THREE.CircleGeometry(16, 64);
    const floorMat = new THREE.MeshStandardMaterial({
      color: 0x181f2a,
      roughness: 0.94,
      metalness: 0.04,
    });
    const floorMesh = new THREE.Mesh(floorGeom, floorMat);
    floorMesh.rotation.x = -Math.PI / 2;
    floorMesh.receiveShadow = true;
    scene.add(floorMesh);

    const ringGeom = new THREE.PlaneGeometry(4.4, 4.4);
    const ringTexture = createStageRingTexture();
    const ringMat = new THREE.MeshBasicMaterial({
      map: ringTexture,
      transparent: true,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    });
    const ringMesh = new THREE.Mesh(ringGeom, ringMat);
    ringMesh.rotation.x = -Math.PI / 2;
    ringMesh.position.y = 0.003;
    scene.add(ringMesh);

    const shadowGeom = new THREE.PlaneGeometry(1.55, 1.55);
    const shadowTexture = createContactShadowTexture();
    const shadowMat = new THREE.MeshBasicMaterial({
      map: shadowTexture,
      transparent: true,
      depthWrite: false,
    });
    const shadowMesh = new THREE.Mesh(shadowGeom, shadowMat);
    shadowMesh.rotation.x = -Math.PI / 2;
    shadowMesh.position.y = 0.005;
    scene.add(shadowMesh);

    const applyFramingImmediate = () => {
      const w = Math.max(1, container.clientWidth);
      const h = Math.max(1, container.clientHeight);
      if (modelRoot) {
        const box = new THREE.Box3().setFromObject(modelRoot);
        if (!box.isEmpty()) {
          currentFraming = computeCharacterFraming(
            {
              minX: box.min.x,
              minY: box.min.y,
              minZ: box.min.z,
              maxX: box.max.x,
              maxY: box.max.y,
              maxZ: box.max.z,
            },
            CAMERA_FOV,
            w / h,
          );
          targetCamPos.set(...currentFraming.cameraPosition);
          targetLookAt.set(...currentFraming.target);
        }
      }
      camera.position.copy(targetCamPos);
      controls.target.copy(targetLookAt);
      controls.update();
    };

    applyResetRef.current = () => {
      if (isSoftwareGl) {
        transitionActive = false;
        applyFramingImmediate();
        return;
      }
      transitionActive = true;
    };

    const resizeObserver = new ResizeObserver(() => {
      if (disposed) return;
      const w = Math.max(1, container.clientWidth);
      const h = Math.max(1, container.clientHeight);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h, false);
    });
    resizeObserver.observe(container);

    container.dataset.previewStatus = 'loading';
    container.dataset.characterId = PREVIEW_CHARACTER_ID;
    statusRef.current = 'loading';
    onTelemetryRef.current({
      status: 'loading',
      error: null,
      activeClip: null,
      availableIdleClips: [],
      totalClips: 0,
      boneCount: 0,
      meshCount: 0,
      textureCount: 0,
      modelHeight: null,
      animationTime: 0,
    });

    // Load strictly Bastian Keller — never preload the other nine characters.
    loadCharacterByUrl(PREVIEW_CHARACTER_ID, PREVIEW_CHARACTER_URL)
      .then((loaded) => {
        if (disposed) {
          loaded.dispose();
          return;
        }
        loadedCharacter = loaded;
        modelRoot = loaded.scene;

        // Preserve original materials, textures, geometry, and skeleton.
        // Only enable shadows on meshes where supported by quality tier.
        loaded.scene.traverse((obj) => {
          if (obj instanceof THREE.Mesh) {
            obj.castShadow = rendererProfile.shadowsEnabled;
            obj.receiveShadow = rendererProfile.shadowsEnabled;
            obj.frustumCulled = false;
          }
        });

        const mixer = new THREE.AnimationMixer(loaded.scene);
        mixerRef.current = mixer;

        const clipMap = new Map<string, THREE.AnimationClip>();
        for (const clip of loaded.animations) {
          if (!clipMap.has(clip.name)) {
            clipMap.set(clip.name, clip);
          }
        }
        clipsByNameRef.current = clipMap;

        const idleClips = listPreviewIdleClips(loaded.animations);
        const chosenClipName =
          (activeClipRef.current && clipMap.has(activeClipRef.current)
            ? activeClipRef.current
            : selectIdleAnimationClip(loaded.animations)) ?? null;

        if (chosenClipName) {
          const clip = clipMap.get(chosenClipName);
          if (clip) {
            const action = mixer.clipAction(clip);
            action.setLoop(THREE.LoopRepeat, Infinity);
            action.play();
            action.paused = !isPlayingRef.current;
            currentActionRef.current = action;
            activeClipRef.current = chosenClipName;
            // Evaluate frame 0 before measuring grounded bounds.
            mixer.update(0);
          }
        }

        loaded.scene.updateMatrixWorld(true);
        hipsBone =
          loaded.scene.getObjectByName('mixamorigHips') ??
          loaded.scene.getObjectByName('mixamorig:Hips') ??
          null;
        if (hipsBone) {
          hipsBone.getWorldPosition(prevHipsPos);
          hasPrevHips = true;
        }
        const box = new THREE.Box3().setFromObject(loaded.scene);
        const w = Math.max(1, container.clientWidth);
        const h = Math.max(1, container.clientHeight);
        let modelHeight: number | null = null;

        if (!box.isEmpty()) {
          currentFraming = computeCharacterFraming(
            {
              minX: box.min.x,
              minY: box.min.y,
              minZ: box.min.z,
              maxX: box.max.x,
              maxY: box.max.y,
              maxZ: box.max.z,
            },
            CAMERA_FOV,
            w / h,
          );
          loaded.scene.position.set(...currentFraming.offset);
          loaded.scene.updateMatrixWorld(true);
          if (hipsBone) {
            hipsBone.getWorldPosition(prevHipsPos);
            hasPrevHips = true;
          }
          targetCamPos.set(...currentFraming.cameraPosition);
          targetLookAt.set(...currentFraming.target);
          camera.position.copy(targetCamPos);
          controls.target.copy(targetLookAt);
          controls.update();
          modelHeight = currentFraming.height;
        }

        scene.add(loaded.scene);
        if (!isSoftwareGl) {
          renderer.compile(scene, camera);
        }

        const metrics = countCharacterMetrics(loaded.scene);
        statusRef.current = 'ready';
        container.dataset.previewStatus = 'ready';
        container.dataset.activeClip = chosenClipName ?? '';
        container.dataset.boneCount = String(metrics.boneCount);
        container.dataset.meshCount = String(metrics.meshCount);
        container.dataset.textureCount = String(metrics.textureCount);
        container.dataset.totalClips = String(loaded.animations.length);
        container.dataset.modelHeight =
          modelHeight !== null ? modelHeight.toFixed(3) : '';
        container.dataset.animationTime = '0.000';

        onTelemetryRef.current({
          status: 'ready',
          error: null,
          activeClip: chosenClipName,
          availableIdleClips: idleClips,
          totalClips: loaded.animations.length,
          boneCount: metrics.boneCount,
          meshCount: metrics.meshCount,
          textureCount: metrics.textureCount,
          modelHeight,
          animationTime: 0,
        });
      })
      .catch((error: unknown) => {
        if (disposed) return;
        const message =
          error instanceof Error
            ? error.message
            : 'Unable to load Bastian Keller character model.';
        statusRef.current = 'error';
        container.dataset.previewStatus = 'error';
        onTelemetryRef.current({
          status: 'error',
          error: message,
          activeClip: null,
          availableIdleClips: [],
          totalClips: 0,
          boneCount: 0,
          meshCount: 0,
          textureCount: 0,
          modelHeight: null,
          animationTime: 0,
        });
      });

    // Software-WebGL fence pacing per threejs skill so headless SwiftShader stays responsive.
    const afterDraw = (cb: () => void) => {
      const gl = renderer.getContext() as WebGL2RenderingContext;
      const sync =
        typeof gl.fenceSync === 'function'
          ? gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0)
          : null;
      if (typeof gl.flush === 'function') {
        gl.flush();
      }
      if (!sync) {
        timeoutId = window.setTimeout(cb, 80);
        return;
      }
      const poll = () => {
        if (disposed) {
          gl.deleteSync(sync);
          return;
        }
        const state = gl.getSyncParameter(sync, gl.SYNC_STATUS);
        if (state === gl.UNSIGNALED) {
          timeoutId = window.setTimeout(poll, 5);
        } else {
          gl.deleteSync(sync);
          timeoutId = window.setTimeout(cb, 80);
        }
      };
      timeoutId = window.setTimeout(poll, 5);
    };

    let lastFrameTime = performance.now();
    let lastTimeReport = 0;

    const tick = () => {
      if (disposed) return;

      const now = performance.now();
      const rawDelta = Math.max(0, (now - lastFrameTime) * 0.001);
      lastFrameTime = now;
      const delta = Math.min(MAX_DELTA_SECONDS, rawDelta);
      const mixer = mixerRef.current;
      if (mixer && isPlayingRef.current) {
        mixer.update(delta);
        const activeAction = currentActionRef.current;
        if (activeAction) {
          container.dataset.animationTime = activeAction.time.toFixed(3);
          if (now - lastTimeReport > 250) {
            lastTimeReport = now;
            container.dataset.isPlaying = 'true';
          }
        }
      } else {
        container.dataset.isPlaying = 'false';
      }

      // Track live hips displacement so wide attacks / root-motion clips stay framed.
      if (hipsBone && modelRoot) {
        modelRoot.updateMatrixWorld(true);
        hipsBone.getWorldPosition(_hipsWorldPos);
        if (hasPrevHips) {
          _hipsDelta.subVectors(_hipsWorldPos, prevHipsPos);
          // Follow horizontal root motion smoothly without altering the original GLB skeleton.
          const horizontalShift = Math.hypot(_hipsDelta.x, _hipsDelta.z);
          if (horizontalShift > 0.0005 && horizontalShift < 2.5) {
            controls.target.x += _hipsDelta.x;
            controls.target.z += _hipsDelta.z;
            camera.position.x += _hipsDelta.x;
            camera.position.z += _hipsDelta.z;
            targetLookAt.x += _hipsDelta.x;
            targetLookAt.z += _hipsDelta.z;
            targetCamPos.x += _hipsDelta.x;
            targetCamPos.z += _hipsDelta.z;
            _frameCenter.set(_hipsWorldPos.x, 0.005, _hipsWorldPos.z);
            shadowMesh.position.copy(_frameCenter);
          }
        }
        prevHipsPos.copy(_hipsWorldPos);
        hasPrevHips = true;
      }

      if (transitionActive) {
        camera.position.x = THREE.MathUtils.damp(
          camera.position.x,
          targetCamPos.x,
          6,
          delta,
        );
        camera.position.y = THREE.MathUtils.damp(
          camera.position.y,
          targetCamPos.y,
          6,
          delta,
        );
        camera.position.z = THREE.MathUtils.damp(
          camera.position.z,
          targetCamPos.z,
          6,
          delta,
        );
        controls.target.x = THREE.MathUtils.damp(
          controls.target.x,
          targetLookAt.x,
          6,
          delta,
        );
        controls.target.y = THREE.MathUtils.damp(
          controls.target.y,
          targetLookAt.y,
          6,
          delta,
        );
        controls.target.z = THREE.MathUtils.damp(
          controls.target.z,
          targetLookAt.z,
          6,
          delta,
        );
        if (
          camera.position.distanceTo(targetCamPos) < 0.01 &&
          controls.target.distanceTo(targetLookAt) < 0.01
        ) {
          camera.position.copy(targetCamPos);
          controls.target.copy(targetLookAt);
          transitionActive = false;
        }
      }

      controls.update();
      const renderStart = performance.now();
      renderer.render(scene, camera);
      const renderMs = performance.now() - renderStart;

      container.dataset.drawCalls = String(renderer.info.render.calls);
      container.dataset.triangles = String(renderer.info.render.triangles);
      container.dataset.gpuTextures = String(renderer.info.memory.textures);
      container.dataset.gpuGeometries = String(renderer.info.memory.geometries);
      container.dataset.frameMs = renderMs.toFixed(1);
      container.dataset.rawFrameMs = (rawDelta * 1000).toFixed(1);

      if (isSoftwareGl) {
        afterDraw(tick);
      } else {
        frameId = window.requestAnimationFrame(tick);
      }
    };

    if (isSoftwareGl) {
      renderer.render(scene, camera);
      afterDraw(tick);
    } else {
      frameId = window.requestAnimationFrame(tick);
    }

    return () => {
      disposed = true;
      window.cancelAnimationFrame(frameId);
      window.clearTimeout(timeoutId);
      resizeObserver.disconnect();
      controls.removeEventListener('start', handleControlStart);
      controls.dispose();
      applyResetRef.current = null;

      if (mixerRef.current) {
        mixerRef.current.stopAllAction();
        if (modelRoot) {
          mixerRef.current.uncacheRoot(modelRoot);
        }
        mixerRef.current = null;
      }
      currentActionRef.current = null;
      clipsByNameRef.current.clear();

      if (loadedCharacter) {
        scene.remove(loadedCharacter.scene);
        loadedCharacter.dispose();
        loadedCharacter = null;
      }
      modelRoot = null;

      floorGeom.dispose();
      floorMat.dispose();
      ringGeom.dispose();
      ringMat.dispose();
      ringTexture.dispose();
      shadowGeom.dispose();
      shadowMat.dispose();
      shadowTexture.dispose();
      envTarget.dispose();

      renderer.dispose();
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
    };
  }, [isSoftwareGl, rendererProfile]);

  return (
    <div
      ref={mountRef}
      className="roxthon-canvas-mount"
      aria-label="3D preview of Bastian Keller"
    />
  );
}
