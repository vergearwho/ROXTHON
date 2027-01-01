import type * as THREE from 'three';
import { disposeObject3DResources } from './characterInspector.ts';
import type { ManifestByCategory } from './manifestSchemas.ts';

export interface LoadedCharacterModel {
  readonly id: string;
  readonly path: string;
  readonly scene: THREE.Group;
  readonly animations: readonly THREE.AnimationClip[];
  readonly dispose: () => void;
}

/**
 * Loads an individual unmodified GLB character model via Three.js GLTFLoader.
 * Caller owns the returned scene and must call dispose() when unloading.
 */
export async function loadCharacterByUrl(
  id: string,
  url: string,
): Promise<LoadedCharacterModel> {
  const { GLTFLoader } = await import(
    'three/examples/jsm/loaders/GLTFLoader.js'
  );
  const loader = new GLTFLoader();

  const gltf = await new Promise<{
    scene: THREE.Group;
    animations: THREE.AnimationClip[];
  }>((resolve, reject) => {
    loader.load(
      url,
      (loaded) => resolve(loaded),
      undefined,
      (error) =>
        reject(error instanceof Error ? error : new Error(String(error))),
    );
  });

  return {
    id,
    path: url,
    scene: gltf.scene,
    animations: gltf.animations,
    dispose: () => {
      disposeObject3DResources(gltf.scene);
    },
  };
}

/**
 * Resolves and loads an individual registered character model by ID from
 * characters.manifest.json. Fails explicitly if the ID is missing or not yet
 * marked downloaded/validated.
 */
export async function loadCharacterById(
  manifest: ManifestByCategory['characters'],
  characterId: string,
): Promise<LoadedCharacterModel> {
  const entry = manifest.entries.find((item) => item.id === characterId);
  if (!entry) {
    throw new Error(
      `Character "${characterId}" is not registered in characters.manifest.json.`,
    );
  }
  if (entry.status !== 'downloaded' && entry.status !== 'validated') {
    throw new Error(
      `Character "${characterId}" is not ready to load (current status: "${entry.status}").`,
    );
  }
  return loadCharacterByUrl(entry.id, entry.model.primaryAssetPath);
}
