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

export interface LoadCharacterOptions {
  readonly onProgress?: (loadedBytes: number, totalBytes: number | null) => void;
  readonly signal?: AbortSignal;
}

export type AssetErrorKind = 'missing' | 'load_error';

/**
 * Single source of truth determining whether a manifest entry's status allows
 * attempting to fetch and parse its GLB asset.
 */
export function isManifestEntryLoadable(status: string): boolean {
  return status === 'downloaded' || status === 'validated';
}

/**
 * Distinguishes genuinely missing assets (HTTP 404, SPA HTML fallback, or
 * non-loadable manifest status) from transient network/parse failures so valid
 * GLB files are never mislabeled as "Missing".
 */
export function classifyAssetErrorKind(message: string): AssetErrorKind {
  const lower = message.toLowerCase();
  if (
    lower.includes('model file not found') ||
    lower.includes('http 404') ||
    lower.includes('not ready in the manifest') ||
    lower.includes('not ready to load') ||
    lower.includes('not registered in')
  ) {
    return 'missing';
  }
  return 'load_error';
}

/**
 * Loads an individual unmodified GLB character model via Three.js GLTFLoader.
 * Caller owns the returned scene and must call dispose() when unloading.
 */
export async function loadCharacterByUrl(
  id: string,
  url: string,
  options: LoadCharacterOptions = {},
): Promise<LoadedCharacterModel> {
  if (options.signal?.aborted) {
    throw new DOMException('Character load aborted.', 'AbortError');
  }

  const { GLTFLoader } = await import(
    'three/examples/jsm/loaders/GLTFLoader.js'
  );
  if (options.signal?.aborted) {
    throw new DOMException('Character load aborted.', 'AbortError');
  }

  const response = await fetch(url, options.signal ? { signal: options.signal } : undefined);
  if (!response.ok) {
    throw new Error(
      `Failed to load "${url}" (HTTP ${response.status} ${response.statusText || 'Not Found'}).`,
    );
  }

  const contentType = (response.headers.get('content-type') ?? '').toLowerCase();
  if (contentType.includes('text/html')) {
    throw new Error(
      `Model file not found at "${url}". Verify the GLB exists in public/assets/characters/.`,
    );
  }

  const contentLengthHeader = response.headers.get('content-length');
  const totalBytes =
    contentLengthHeader !== null && Number.isFinite(Number(contentLengthHeader))
      ? Number(contentLengthHeader)
      : null;

  let arrayBuffer: ArrayBuffer;
  if (response.body && options.onProgress) {
    const reader = response.body.getReader();
    const chunks: Uint8Array[] = [];
    let received = 0;

    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      if (options.signal?.aborted) {
        await reader.cancel().catch(() => {});
        throw new DOMException('Character load aborted.', 'AbortError');
      }
      if (value) {
        chunks.push(value);
        received += value.byteLength;
        options.onProgress(received, totalBytes);
      }
    }

    const merged = new Uint8Array(received);
    let offset = 0;
    for (const chunk of chunks) {
      merged.set(chunk, offset);
      offset += chunk.byteLength;
    }
    arrayBuffer = merged.buffer;
  } else {
    arrayBuffer = await response.arrayBuffer();
    if (options.onProgress) {
      options.onProgress(arrayBuffer.byteLength, totalBytes ?? arrayBuffer.byteLength);
    }
  }

  if (options.signal?.aborted) {
    throw new DOMException('Character load aborted.', 'AbortError');
  }

  // Verify binary GLB magic header ("glTF" = 0x46546c67) so SPA fallback HTML or corrupt responses fail cleanly.
  if (arrayBuffer.byteLength < 20) {
    throw new Error(`Model file at "${url}" is missing or truncated (${arrayBuffer.byteLength} bytes).`);
  }
  const magic = new DataView(arrayBuffer, 0, 4).getUint32(0, true);
  if (url.toLowerCase().endsWith('.glb') && magic !== 0x46546c67) {
    throw new Error(
      `Model file not found or invalid GLB binary at "${url}". Verify the original file is present.`,
    );
  }

  const loader = new GLTFLoader();
  const gltf = await new Promise<{
    scene: THREE.Group;
    animations: THREE.AnimationClip[];
  }>((resolve, reject) => {
    loader.parse(
      arrayBuffer,
      '',
      (loaded) => resolve(loaded),
      (error) =>
        reject(error instanceof Error ? error : new Error(String(error))),
    );
  });

  if (options.signal?.aborted) {
    disposeObject3DResources(gltf.scene);
    throw new DOMException('Character load aborted.', 'AbortError');
  }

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
  options: LoadCharacterOptions = {},
): Promise<LoadedCharacterModel> {
  const entry = manifest.entries.find((item) => item.id === characterId);
  if (!entry) {
    throw new Error(
      `Character "${characterId}" is not registered in characters.manifest.json.`,
    );
  }
  if (!isManifestEntryLoadable(entry.status)) {
    throw new Error(
      `Character "${characterId}" is not ready to load (current status: "${entry.status}").`,
    );
  }
  return loadCharacterByUrl(entry.id, entry.model.primaryAssetPath, options);
}
