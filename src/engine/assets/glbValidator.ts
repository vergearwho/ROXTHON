export const GLB_MAGIC_ASCII = 0x46546c67; // "glTF"
export const GLB_VERSION_2 = 2;
export const GLB_CHUNK_JSON = 0x4e4f534a; // "JSON"
export const GLB_CHUNK_BIN = 0x004e4942; // "BIN\0"

export interface GlbInspectionResult {
  readonly valid: boolean;
  readonly errors: readonly string[];
  readonly warnings: readonly string[];
  readonly version: number | null;
  readonly declaredByteLength: number | null;
  readonly actualByteLength: number;
  readonly hasBinaryChunk: boolean;
  readonly extensionsUsed: readonly string[];
  readonly extensionsRequired: readonly string[];
  readonly meshCount: number;
  readonly materialCount: number;
  readonly textureCount: number;
  readonly skinCount: number;
  readonly animationNames: readonly string[];
  readonly nodeNames: readonly string[];
  readonly jointNodeNames: readonly string[];
  readonly externalBufferUris: readonly string[];
  readonly externalImageUris: readonly string[];
}

interface GltfJsonShape {
  asset?: { version?: unknown };
  extensionsUsed?: unknown;
  extensionsRequired?: unknown;
  meshes?: unknown;
  materials?: unknown;
  textures?: unknown;
  skins?: Array<{ joints?: unknown }>;
  animations?: Array<{ name?: unknown }>;
  nodes?: Array<{ name?: unknown }>;
  buffers?: Array<{ uri?: unknown }>;
  images?: Array<{ uri?: unknown }>;
}

function asStringArray(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value.filter((item): item is string => typeof item === 'string');
}

function isExternalUri(uri: unknown): uri is string {
  return typeof uri === 'string' && uri.length > 0 && !uri.startsWith('data:');
}

/**
 * Pure binary GLB v2 structural inspector (zero Node.js dependencies).
 * Checks header magic, version, declared length, chunk framing, JSON payload,
 * unresolved external URIs, skins/joints, and animation clip metadata.
 */
export function inspectGlbBuffer(
  input: ArrayBuffer | Uint8Array,
): GlbInspectionResult {
  const bytes =
    input instanceof Uint8Array
      ? input
      : new Uint8Array(input, 0, input.byteLength);
  const actualByteLength = bytes.byteLength;
  const errors: string[] = [];
  const warnings: string[] = [];

  const emptyBase = {
    valid: false,
    version: null,
    declaredByteLength: null,
    actualByteLength,
    hasBinaryChunk: false,
    extensionsUsed: [] as string[],
    extensionsRequired: [] as string[],
    meshCount: 0,
    materialCount: 0,
    textureCount: 0,
    skinCount: 0,
    animationNames: [] as string[],
    nodeNames: [] as string[],
    jointNodeNames: [] as string[],
    externalBufferUris: [] as string[],
    externalImageUris: [] as string[],
  };

  if (actualByteLength < 20) {
    errors.push(
      `GLB buffer too short (${actualByteLength} bytes); minimum valid GLB v2 size is 20 bytes.`,
    );
    return { ...emptyBase, errors, warnings };
  }

  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const magic = view.getUint32(0, true);
  const version = view.getUint32(4, true);
  const declaredByteLength = view.getUint32(8, true);

  if (magic !== GLB_MAGIC_ASCII) {
    errors.push(
      `Invalid GLB magic header: expected 0x${GLB_MAGIC_ASCII.toString(16)}, got 0x${magic.toString(16)}.`,
    );
  }
  if (version !== GLB_VERSION_2) {
    errors.push(`Unsupported GLB version: ${version} (expected 2).`);
  }
  if (declaredByteLength !== actualByteLength) {
    errors.push(
      `GLB byte length mismatch: header declares ${declaredByteLength} bytes, buffer has ${actualByteLength} bytes.`,
    );
  }

  const jsonChunkLength = view.getUint32(12, true);
  const jsonChunkType = view.getUint32(16, true);
  if (jsonChunkType !== GLB_CHUNK_JSON) {
    errors.push(
      `First GLB chunk must be JSON (0x${GLB_CHUNK_JSON.toString(16)}), got 0x${jsonChunkType.toString(16)}.`,
    );
    return { ...emptyBase, version, declaredByteLength, errors, warnings };
  }

  const jsonEnd = 20 + jsonChunkLength;
  if (jsonEnd > actualByteLength) {
    errors.push(
      `GLB JSON chunk overflows buffer (ends at ${jsonEnd}, buffer length ${actualByteLength}).`,
    );
    return { ...emptyBase, version, declaredByteLength, errors, warnings };
  }

  let hasBinaryChunk = false;
  if (jsonEnd < actualByteLength) {
    if (jsonEnd + 8 > actualByteLength) {
      errors.push('Truncated secondary GLB chunk header.');
    } else {
      const binChunkLength = view.getUint32(jsonEnd, true);
      const binChunkType = view.getUint32(jsonEnd + 4, true);
      if (binChunkType === GLB_CHUNK_BIN) {
        hasBinaryChunk = true;
      } else {
        warnings.push(
          `Unexpected secondary GLB chunk type: 0x${binChunkType.toString(16)}.`,
        );
      }
      if (jsonEnd + 8 + binChunkLength > actualByteLength) {
        errors.push('Secondary GLB chunk length exceeds buffer size.');
      }
    }
  }

  let gltf: GltfJsonShape;
  try {
    const decoder = new TextDecoder('utf-8', { fatal: true });
    const rawJson = decoder.decode(bytes.subarray(20, jsonEnd));
    gltf = JSON.parse(rawJson) as GltfJsonShape;
  } catch (error) {
    errors.push(
      `Failed to parse GLB JSON chunk: ${error instanceof Error ? error.message : String(error)}`,
    );
    return {
      ...emptyBase,
      version,
      declaredByteLength,
      hasBinaryChunk,
      errors,
      warnings,
    };
  }

  if (gltf.asset?.version !== '2.0') {
    errors.push(
      `Invalid glTF asset.version: expected "2.0", got ${String(gltf.asset?.version)}.`,
    );
  }

  const extensionsUsed = asStringArray(gltf.extensionsUsed);
  const extensionsRequired = asStringArray(gltf.extensionsRequired);
  const meshCount = Array.isArray(gltf.meshes) ? gltf.meshes.length : 0;
  const materialCount = Array.isArray(gltf.materials)
    ? gltf.materials.length
    : 0;
  const textureCount = Array.isArray(gltf.textures) ? gltf.textures.length : 0;
  const skinCount = Array.isArray(gltf.skins) ? gltf.skins.length : 0;

  const nodes = Array.isArray(gltf.nodes) ? gltf.nodes : [];
  const nodeNames = nodes.map((node, index) =>
    typeof node.name === 'string' && node.name.length > 0
      ? node.name
      : `node_${index}`,
  );

  const jointIndices = new Set<number>();
  if (Array.isArray(gltf.skins)) {
    for (const skin of gltf.skins) {
      if (Array.isArray(skin.joints)) {
        for (const jointIndex of skin.joints) {
          if (typeof jointIndex === 'number') {
            jointIndices.add(jointIndex);
          }
        }
      }
    }
  }
  const jointNodeNames = [...jointIndices]
    .map((index) => nodeNames[index])
    .filter((name): name is string => typeof name === 'string');

  const animationNames = Array.isArray(gltf.animations)
    ? gltf.animations.map((anim, index) =>
        typeof anim.name === 'string' && anim.name.length > 0
          ? anim.name
          : `animation_${index}`,
      )
    : [];

  const externalBufferUris = Array.isArray(gltf.buffers)
    ? gltf.buffers.map((b) => b.uri).filter(isExternalUri)
    : [];
  const externalImageUris = Array.isArray(gltf.images)
    ? gltf.images.map((img) => img.uri).filter(isExternalUri)
    : [];

  if (externalBufferUris.length > 0) {
    warnings.push(
      `GLB references external buffer URIs: ${externalBufferUris.join(', ')}`,
    );
  }
  if (externalImageUris.length > 0) {
    warnings.push(
      `GLB references external image URIs: ${externalImageUris.join(', ')}`,
    );
  }

  return {
    valid: errors.length === 0,
    errors,
    warnings,
    version,
    declaredByteLength,
    actualByteLength,
    hasBinaryChunk,
    extensionsUsed,
    extensionsRequired,
    meshCount,
    materialCount,
    textureCount,
    skinCount,
    animationNames,
    nodeNames,
    jointNodeNames,
    externalBufferUris,
    externalImageUris,
  };
}

/**
 * Verifies a GLB binary loads cleanly through Three.js GLTFLoader.parse().
 * Deferred via dynamic import so Three.js is never eagerly pulled into startup chunks.
 * Note: Three.js GLTFLoader requires browser globals (self, URL.createObjectURL,
 * Image/createImageBitmap) to decode embedded textures; CLI validation scripts
 * should run this check via headless Chromium (scripts/lib/browserGlbValidator.mjs).
 */
export async function parseGlbWithThreeLoader(
  buffer: ArrayBuffer,
): Promise<{
  readonly sceneChildCount: number;
  readonly animationCount: number;
  readonly animationNames: readonly string[];
}> {
  const { GLTFLoader } = await import(
    'three/examples/jsm/loaders/GLTFLoader.js'
  );
  const loader = new GLTFLoader();

  return new Promise((resolve, reject) => {
    loader.parse(
      buffer,
      '',
      (gltf) => {
        resolve({
          sceneChildCount: gltf.scene.children.length,
          animationCount: gltf.animations.length,
          animationNames: gltf.animations.map((clip) => clip.name),
        });
      },
      (error) => {
        reject(error instanceof Error ? error : new Error(String(error)));
      },
    );
  });
}
