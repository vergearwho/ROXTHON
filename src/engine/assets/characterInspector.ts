import * as THREE from 'three';

export interface CharacterAnimationInfo {
  readonly name: string;
  readonly durationSeconds: number;
  readonly trackCount: number;
}

export interface CharacterSkeletonInfo {
  readonly skinCount: number;
  readonly boneCount: number;
  readonly rootBoneNames: readonly string[];
  readonly boneNames: readonly string[];
}

export interface CharacterMeshInfo {
  readonly meshCount: number;
  readonly skinnedMeshCount: number;
  readonly triangleCount: number;
  readonly materialNames: readonly string[];
}

export interface CharacterBoundsInfo {
  readonly min: readonly [number, number, number];
  readonly max: readonly [number, number, number];
  readonly size: readonly [number, number, number];
}

export interface CharacterInspectionReport {
  readonly fileName: string;
  readonly url: string | null;
  readonly byteLength: number | null;
  readonly loadStatus: 'loaded' | 'failed';
  readonly error: string | null;
  readonly meshes: CharacterMeshInfo;
  readonly skeleton: CharacterSkeletonInfo;
  readonly animations: {
    readonly clipCount: number;
    readonly clips: readonly CharacterAnimationInfo[];
    readonly expectedAnimationCount: number | null;
    readonly matchesExpectedCount: boolean | null;
  };
  readonly boundingBox: CharacterBoundsInfo | null;
}

export interface InspectCharacterOptions {
  readonly expectedAnimationCount?: number | null;
}

function emptyReport(
  fileName: string,
  url: string | null,
  byteLength: number | null,
  expectedAnimationCount: number | null,
  error: string,
): CharacterInspectionReport {
  return {
    fileName,
    url,
    byteLength,
    loadStatus: 'failed',
    error,
    meshes: {
      meshCount: 0,
      skinnedMeshCount: 0,
      triangleCount: 0,
      materialNames: [],
    },
    skeleton: {
      skinCount: 0,
      boneCount: 0,
      rootBoneNames: [],
      boneNames: [],
    },
    animations: {
      clipCount: 0,
      clips: [],
      expectedAnimationCount,
      matchesExpectedCount:
        expectedAnimationCount === null ? null : false,
    },
    boundingBox: null,
  };
}

function getGeometryTriangleCount(geometry: THREE.BufferGeometry): number {
  if (geometry.index) {
    return Math.floor(geometry.index.count / 3);
  }
  const position = geometry.getAttribute('position');
  return position ? Math.floor(position.count / 3) : 0;
}

function disposeMaterial(material: THREE.Material): void {
  for (const value of Object.values(material)) {
    if (value instanceof THREE.Texture) {
      value.dispose();
    }
  }
  material.dispose();
}

/**
 * Releases geometries, materials, and textures owned by a loaded Three.js object tree.
 */
export function disposeObject3DResources(root: THREE.Object3D): void {
  const seenGeometries = new Set<THREE.BufferGeometry>();
  const seenMaterials = new Set<THREE.Material>();

  root.traverse((obj) => {
    if (obj instanceof THREE.Mesh) {
      if (obj.geometry && !seenGeometries.has(obj.geometry)) {
        seenGeometries.add(obj.geometry);
        obj.geometry.dispose();
      }
      const materials = Array.isArray(obj.material)
        ? obj.material
        : [obj.material];
      for (const mat of materials) {
        if (mat && !seenMaterials.has(mat)) {
          seenMaterials.add(mat);
          disposeMaterial(mat);
        }
      }
    }
  });
}

/**
 * Extracts actual mesh, material, skeleton, bounding-box, and animation clip
 * metadata from a loaded Three.js GLTF scene without modifying the asset or
 * inventing missing bone/animation names.
 */
export function inspectLoadedGltf(
  root: THREE.Object3D,
  animations: readonly THREE.AnimationClip[],
  meta: {
    readonly fileName: string;
    readonly url: string | null;
    readonly byteLength: number | null;
  },
  options: InspectCharacterOptions = {},
): CharacterInspectionReport {
  const expectedAnimationCount = options.expectedAnimationCount ?? null;

  let meshCount = 0;
  let skinnedMeshCount = 0;
  let triangleCount = 0;
  const materialNames = new Set<string>();
  const skeletons = new Set<THREE.Skeleton>();
  const bones = new Set<THREE.Bone>();
  const rootBones = new Set<string>();

  root.updateMatrixWorld(true);

  root.traverse((obj) => {
    if (obj instanceof THREE.Mesh) {
      meshCount += 1;
      triangleCount += getGeometryTriangleCount(obj.geometry);
      const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
      for (const mat of mats) {
        if (mat) {
          materialNames.add(mat.name || '(unnamed)');
        }
      }
    }
    if (obj instanceof THREE.SkinnedMesh) {
      skinnedMeshCount += 1;
      if (obj.skeleton) {
        skeletons.add(obj.skeleton);
        for (const bone of obj.skeleton.bones) {
          bones.add(bone);
        }
      }
    }
    if (obj instanceof THREE.Bone) {
      bones.add(obj);
    }
  });

  for (const bone of bones) {
    if (!(bone.parent instanceof THREE.Bone)) {
      rootBones.add(bone.name || '(unnamed_root)');
    }
  }

  let boundingBox: CharacterBoundsInfo | null = null;
  try {
    const box = new THREE.Box3().setFromObject(root);
    if (!box.isEmpty()) {
      boundingBox = {
        min: [box.min.x, box.min.y, box.min.z],
        max: [box.max.x, box.max.y, box.max.z],
        size: [
          box.max.x - box.min.x,
          box.max.y - box.min.y,
          box.max.z - box.min.z,
        ],
      };
    }
  } catch {
    boundingBox = null;
  }

  const clips: CharacterAnimationInfo[] = animations.map((clip, index) => ({
    name: clip.name || `(unnamed_clip_${index})`,
    durationSeconds: clip.duration,
    trackCount: clip.tracks.length,
  }));

  return {
    fileName: meta.fileName,
    url: meta.url,
    byteLength: meta.byteLength,
    loadStatus: 'loaded',
    error: null,
    meshes: {
      meshCount,
      skinnedMeshCount,
      triangleCount,
      materialNames: [...materialNames],
    },
    skeleton: {
      skinCount: skeletons.size,
      boneCount: bones.size,
      rootBoneNames: [...rootBones],
      boneNames: [...bones].map((b, i) => b.name || `(unnamed_bone_${i})`),
    },
    animations: {
      clipCount: clips.length,
      clips,
      expectedAnimationCount,
      matchesExpectedCount:
        expectedAnimationCount === null
          ? null
          : clips.length === expectedAnimationCount,
    },
    boundingBox,
  };
}

/**
 * Inspects an ArrayBuffer containing a GLB file using Three.js GLTFLoader.parse()
 * (lazily imported so Three.js stays out of the startup bundle) and disposes
 * temporary GPU resources immediately after reading metadata.
 */
export async function inspectCharacterGlbBuffer(
  buffer: ArrayBuffer,
  meta: { readonly fileName: string; readonly url: string | null },
  options: InspectCharacterOptions = {},
): Promise<CharacterInspectionReport> {
  const expectedAnimationCount = options.expectedAnimationCount ?? null;
  try {
    const { GLTFLoader } = await import(
      'three/examples/jsm/loaders/GLTFLoader.js'
    );
    const loader = new GLTFLoader();

    const gltf = await new Promise<{
      scene: THREE.Group;
      animations: THREE.AnimationClip[];
    }>((resolve, reject) => {
      loader.parse(
        buffer,
        '',
        (loaded) => resolve(loaded),
        (err) =>
          reject(err instanceof Error ? err : new Error(String(err))),
      );
    });

    try {
      return inspectLoadedGltf(
        gltf.scene,
        gltf.animations,
        {
          fileName: meta.fileName,
          url: meta.url,
          byteLength: buffer.byteLength,
        },
        options,
      );
    } finally {
      disposeObject3DResources(gltf.scene);
    }
  } catch (error) {
    return emptyReport(
      meta.fileName,
      meta.url,
      buffer.byteLength,
      expectedAnimationCount,
      error instanceof Error ? error.message : String(error),
    );
  }
}

/**
 * Fetches and inspects a character GLB model from a served URL (e.g. /assets/characters/...).
 */
export async function inspectCharacterGlbUrl(
  url: string,
  fileName: string,
  options: InspectCharacterOptions = {},
): Promise<CharacterInspectionReport> {
  const expectedAnimationCount = options.expectedAnimationCount ?? null;
  try {
    const response = await fetch(url);
    if (!response.ok) {
      return emptyReport(
        fileName,
        url,
        null,
        expectedAnimationCount,
        `HTTP ${response.status} ${response.statusText} while fetching ${url}`,
      );
    }
    const buffer = await response.arrayBuffer();
    return await inspectCharacterGlbBuffer(
      buffer,
      { fileName, url },
      options,
    );
  } catch (error) {
    return emptyReport(
      fileName,
      url,
      null,
      expectedAnimationCount,
      error instanceof Error ? error.message : String(error),
    );
  }
}
