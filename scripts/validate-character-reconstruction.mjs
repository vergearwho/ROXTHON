#!/usr/bin/env node
/**
 * ROXTHON — Automated Character Reconstruction Validator (Node.js)
 *
 * Compares a derived character GLB (and optional LOD1 / LOD2 GLBs) against the
 * untouched original GLB without fabricating pass results or modifying files.
 *
 * Checks performed:
 *   1. Original GLB integrity (SHA-256 matches locked baseline).
 *   2. Structural GLB v2 validity via `inspectGlbBuffer()`.
 *   3. Core 52 Mixamo joint preservation (+ reports added cape/facial bones).
 *   4. All 168 animation clip names preserved (+ zero invalid animation targets).
 *   5. Interleaved-stride-aware JOINTS_0/WEIGHTS_0 skinning audit:
 *      - LeftHandRing3 & RightHandRing3 non-zero / dominant vertex counts.
 *      - LeftHandRing2 & RightHandRing2 dominant vertex counts.
 *      - Cross-finger weight bleed (w > 0.08) vs original baseline.
 *      - Cape separation: LeftShoulder/LeftArm/LeftForeArm contamination & cape_* bones.
 *   6. Canonical 7 PBR material slot presence.
 *   7. TANGENT vertex attribute presence & morph target count.
 *   8. Embedded texture dimensions (JPEG/PNG SOF/IHDR header parse) & estimated
 *      uncompressed RGBA GPU memory including mipmaps (w * h * 4 * 4/3).
 *   9. Triangle counts & optional LOD hierarchy (LOD0 > LOD1 > LOD2).
 *  10. Optional real Chromium Three.js GLTFLoader parse check (reuses
 *      `scripts/lib/browserGlbValidator.mjs`).
 *
 * Usage:
 *   node scripts/validate-character-reconstruction.mjs \
 *     --original public/assets/characters/bastian-keller-animated.glb \
 *     --derived public/assets/derived/characters/bastian-keller/bastian-keller-lod0.glb \
 *     [--lod1 ...] [--lod2 ...] [--require-strict] [--skip-browser] [--json out.json]
 */

import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { inspectGlbBuffer } from '../src/engine/assets/glbValidator.ts';
import { validateGlbsWithBrowser } from './lib/browserGlbValidator.mjs';

const EXPECTED_ORIGINAL_SHA256 =
  '11b1e6104307eb49db1713ec48af0d964cb609f52cd2eaadf48b667f26e34b86';

const CANONICAL_MATERIALS = [
  'mat_bastian_skin',
  'mat_bastian_hair',
  'mat_bastian_navy_clothing',
  'mat_bastian_red_cape',
  'mat_bastian_gold_metal',
  'mat_bastian_leather_boots',
  'mat_bastian_white_trousers',
];

const FINGER_CHAINS = {
  Left: {
    Thumb: ['LeftHandThumb1', 'LeftHandThumb2', 'LeftHandThumb3'],
    Index: ['LeftHandIndex1', 'LeftHandIndex2', 'LeftHandIndex3'],
    Middle: ['LeftHandMiddle1', 'LeftHandMiddle2', 'LeftHandMiddle3'],
    Ring: ['LeftHandRing1', 'LeftHandRing2', 'LeftHandRing3'],
    Pinky: ['LeftHandPinky1', 'LeftHandPinky2', 'LeftHandPinky3'],
  },
  Right: {
    Thumb: ['RightHandThumb1', 'RightHandThumb2', 'RightHandThumb3'],
    Index: ['RightHandIndex1', 'RightHandIndex2', 'RightHandIndex3'],
    Middle: ['RightHandMiddle1', 'RightHandMiddle2', 'RightHandMiddle3'],
    Ring: ['RightHandRing1', 'RightHandRing2', 'RightHandRing3'],
    Pinky: ['RightHandPinky1', 'RightHandPinky2', 'RightHandPinky3'],
  },
};

const CAPE_BONE_PREFIX = 'cape_';
const BLEED_THRESHOLD = 0.08;
const DEFAULT_LOD0_TRI_BUDGET = 60_000;
const DEFAULT_LOD1_TRI_BUDGET = 35_000;
const DEFAULT_LOD2_TRI_BUDGET = 20_000;
const DEFAULT_TEX_GPU_MIP_MB_BUDGET = 48;

const COMPONENT_SIZES = {
  5120: 1, // BYTE
  5121: 1, // UNSIGNED_BYTE
  5122: 2, // SHORT
  5123: 2, // UNSIGNED_SHORT
  5125: 4, // UNSIGNED_INT
  5126: 4, // FLOAT
};

const TYPE_COUNTS = {
  SCALAR: 1,
  VEC2: 2,
  VEC3: 3,
  VEC4: 4,
  MAT2: 4,
  MAT3: 9,
  MAT4: 16,
};

function parseArgs(argv) {
  const args = {
    original: path.resolve(
      process.cwd(),
      'public/assets/characters/bastian-keller-animated.glb',
    ),
    derived: null,
    lod1: null,
    lod2: null,
    expectedOriginalSha256: EXPECTED_ORIGINAL_SHA256,
    bleedThreshold: BLEED_THRESHOLD,
    requireStrict: false,
    skipBrowser: false,
    jsonOut: null,
  };

  for (let i = 0; i < argv.length; i += 1) {
    const flag = argv[i];
    if (flag === '--original') args.original = path.resolve(argv[++i]);
    else if (flag === '--derived') args.derived = path.resolve(argv[++i]);
    else if (flag === '--lod1') args.lod1 = path.resolve(argv[++i]);
    else if (flag === '--lod2') args.lod2 = path.resolve(argv[++i]);
    else if (flag === '--expected-original-sha256')
      args.expectedOriginalSha256 = String(argv[++i]);
    else if (flag === '--bleed-threshold')
      args.bleedThreshold = Number(argv[++i]);
    else if (flag === '--require-strict') args.requireStrict = true;
    else if (flag === '--skip-browser') args.skipBrowser = true;
    else if (flag === '--json') args.jsonOut = path.resolve(argv[++i]);
    else if (flag === '--help' || flag === '-h') {
      console.log(
        'Usage: node scripts/validate-character-reconstruction.mjs --original <glb> --derived <glb> [--lod1 <glb>] [--lod2 <glb>] [--require-strict] [--skip-browser] [--json <file>]',
      );
      process.exit(0);
    } else {
      throw new Error(`Unknown argument: ${flag}`);
    }
  }

  if (!args.derived) {
    throw new Error('Missing required --derived <path-to-glb> argument.');
  }
  return args;
}

function sha256Hex(buffer) {
  return crypto.createHash('sha256').update(buffer).digest('hex');
}

function parseGlbChunks(buffer) {
  const bytes = new Uint8Array(
    buffer.buffer,
    buffer.byteOffset,
    buffer.byteLength,
  );
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (bytes.byteLength < 20) {
    throw new Error(`GLB too short (${bytes.byteLength} bytes).`);
  }
  const jsonLen = view.getUint32(12, true);
  const jsonEnd = 20 + jsonLen;
  const gltf = JSON.parse(
    new TextDecoder('utf-8', { fatal: true }).decode(bytes.subarray(20, jsonEnd)),
  );
  let binBytes = null;
  if (jsonEnd + 8 <= bytes.byteLength) {
    const binLen = view.getUint32(jsonEnd, true);
    const binType = view.getUint32(jsonEnd + 4, true);
    if (binType === 0x004e4942 && jsonEnd + 8 + binLen <= bytes.byteLength) {
      binBytes = bytes.subarray(jsonEnd + 8, jsonEnd + 8 + binLen);
    }
  }
  return { gltf, binBytes };
}

function readAccessorComponent(view, offset, componentType, normalized) {
  let raw;
  switch (componentType) {
    case 5120:
      raw = view.getInt8(offset);
      return normalized ? Math.max(-1, raw / 127) : raw;
    case 5121:
      raw = view.getUint8(offset);
      return normalized ? raw / 255 : raw;
    case 5122:
      raw = view.getInt16(offset, true);
      return normalized ? Math.max(-1, raw / 32767) : raw;
    case 5123:
      raw = view.getUint16(offset, true);
      return normalized ? raw / 65535 : raw;
    case 5125:
      raw = view.getUint32(offset, true);
      return raw;
    case 5126:
      return view.getFloat32(offset, true);
    default:
      throw new Error(`Unsupported accessor componentType: ${componentType}`);
  }
}

function readAccessorArray(gltf, binBytes, accessorIndex) {
  if (!binBytes) {
    throw new Error('GLB has no binary chunk to read accessor data.');
  }
  const acc = gltf.accessors?.[accessorIndex];
  if (!acc || typeof acc.bufferView !== 'number') {
    throw new Error(`Invalid accessor index: ${accessorIndex}`);
  }
  const bv = gltf.bufferViews?.[acc.bufferView];
  if (!bv) {
    throw new Error(`Missing bufferView ${acc.bufferView} for accessor ${accessorIndex}`);
  }

  const count = acc.count;
  const numComps = TYPE_COUNTS[acc.type];
  const compSize = COMPONENT_SIZES[acc.componentType];
  if (!numComps || !compSize) {
    throw new Error(`Unsupported accessor format: ${acc.type} / ${acc.componentType}`);
  }
  const packedStride = numComps * compSize;
  const stride =
    typeof bv.byteStride === 'number' && bv.byteStride > 0
      ? bv.byteStride
      : packedStride;
  const baseOffset = (bv.byteOffset ?? 0) + (acc.byteOffset ?? 0);
  const view = new DataView(
    binBytes.buffer,
    binBytes.byteOffset,
    binBytes.byteLength,
  );
  const normalized = acc.normalized === true;

  const out = new Array(count * numComps);
  for (let i = 0; i < count; i += 1) {
    const elemOffset = baseOffset + i * stride;
    for (let c = 0; c < numComps; c += 1) {
      out[i * numComps + c] = readAccessorComponent(
        view,
        elemOffset + c * compSize,
        acc.componentType,
        normalized,
      );
    }
  }
  return { count, numComps, data: out };
}

function parseImageDimensions(bytes) {
  if (!bytes || bytes.byteLength < 24) return null;
  // PNG signature + IHDR
  if (
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47
  ) {
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    return {
      format: 'png',
      width: view.getUint32(16, false),
      height: view.getUint32(20, false),
    };
  }
  // JPEG SOF0/SOF1/SOF2
  if (bytes[0] === 0xff && bytes[1] === 0xd8) {
    let i = 2;
    while (i + 9 < bytes.byteLength) {
      if (bytes[i] !== 0xff) {
        i += 1;
        continue;
      }
      const marker = bytes[i + 1];
      if (marker === 0xd8 || marker === 0xd9) {
        i += 2;
        continue;
      }
      if (i + 4 > bytes.byteLength) break;
      const segLen = (bytes[i + 2] << 8) | bytes[i + 3];
      if (marker >= 0xc0 && marker <= 0xc3) {
        const height = (bytes[i + 5] << 8) | bytes[i + 6];
        const width = (bytes[i + 7] << 8) | bytes[i + 8];
        return { format: 'jpeg', width, height };
      }
      if (segLen < 2) break;
      i += 2 + segLen;
    }
  }
  // WebP VP8 / VP8L / VP8X minimal header
  if (
    bytes[0] === 0x52 &&
    bytes[1] === 0x49 &&
    bytes[2] === 0x46 &&
    bytes[3] === 0x46 &&
    bytes[8] === 0x57 &&
    bytes[9] === 0x45 &&
    bytes[10] === 0x42 &&
    bytes[11] === 0x50
  ) {
    return { format: 'webp', width: null, height: null };
  }
  return { format: 'unknown', width: null, height: null };
}

function normalizeBoneName(name) {
  return String(name ?? '').replace(/^mixamorig:/, '').replace(/^mixamorig/, '');
}

function analyzeCharacterGlb(filePath, bleedThreshold) {
  const buffer = fs.readFileSync(filePath);
  const sha256 = sha256Hex(buffer);
  const structural = inspectGlbBuffer(buffer);
  const { gltf, binBytes } = parseGlbChunks(buffer);

  const nodes = gltf.nodes ?? [];
  const skins = gltf.skins ?? [];
  const meshes = gltf.meshes ?? [];
  const materials = (gltf.materials ?? []).map((m, idx) => m?.name || `material_${idx}`);
  const animations = gltf.animations ?? [];

  // Count invalid animation node targets
  let invalidAnimationTargets = 0;
  for (const anim of animations) {
    for (const ch of anim.channels ?? []) {
      const targetNode = ch?.target?.node;
      if (typeof targetNode !== 'number' || !nodes[targetNode]) {
        invalidAnimationTargets += 1;
      }
    }
  }

  // Geometry, tangents, morph targets, and interleaved skinning audit
  let vertexCount = 0;
  let triangleCount = 0;
  let primitiveCount = 0;
  let primitivesWithTangent = 0;
  let morphTargetCount = 0;

  const weightedCounts = new Map();
  const dominantCounts = new Map();
  const bleedCounts = new Map();
  let weightZeroVerts = 0;
  let weightBadSumVerts = 0;

  const skin = skins[0];
  const skinJointNames = (skin?.joints ?? []).map((nodeIdx) =>
    nodes[nodeIdx]?.name ? String(nodes[nodeIdx].name) : `node_${nodeIdx}`,
  );
  const skinJointNormalized = skinJointNames.map(normalizeBoneName);

  for (const mesh of meshes) {
    for (const prim of mesh.primitives ?? []) {
      primitiveCount += 1;
      const attrs = prim.attributes ?? {};
      if (typeof attrs.TANGENT === 'number') {
        primitivesWithTangent += 1;
      }
      if (Array.isArray(prim.targets)) {
        morphTargetCount = Math.max(morphTargetCount, prim.targets.length);
      }

      if (typeof attrs.POSITION === 'number') {
        const posAcc = gltf.accessors?.[attrs.POSITION];
        vertexCount += posAcc?.count ?? 0;
        if (typeof prim.indices === 'number') {
          const idxAcc = gltf.accessors?.[prim.indices];
          triangleCount += Math.floor((idxAcc?.count ?? 0) / 3);
        } else {
          triangleCount += Math.floor((posAcc?.count ?? 0) / 3);
        }
      }

      if (
        typeof attrs.JOINTS_0 === 'number' &&
        typeof attrs.WEIGHTS_0 === 'number' &&
        skinJointNames.length > 0 &&
        binBytes
      ) {
        const joints = readAccessorArray(gltf, binBytes, attrs.JOINTS_0);
        const weights = readAccessorArray(gltf, binBytes, attrs.WEIGHTS_0);
        const count = Math.min(joints.count, weights.count);

        for (let v = 0; v < count; v += 1) {
          let sum = 0;
          let domIdx = -1;
          let domW = 0;
          const byBone = new Map();

          for (let k = 0; k < 4; k += 1) {
            const jIdx = Math.round(joints.data[v * 4 + k]);
            const w = weights.data[v * 4 + k];
            if (w <= 0) continue;
            sum += w;
            const normName = skinJointNormalized[jIdx];
            if (normName) {
              weightedCounts.set(normName, (weightedCounts.get(normName) ?? 0) + 1);
              byBone.set(normName, (byBone.get(normName) ?? 0) + w);
            }
            if (w > domW) {
              domW = w;
              domIdx = jIdx;
            }
          }

          if (sum === 0) weightZeroVerts += 1;
          else if (Math.abs(sum - 1) > 0.02) weightBadSumVerts += 1;

          if (domIdx >= 0) {
            const domName = skinJointNormalized[domIdx];
            if (domName) {
              dominantCounts.set(domName, (dominantCounts.get(domName) ?? 0) + 1);
            }
          }

          // Cross-finger bleed check per hand side
          for (const [side, fingers] of Object.entries(FINGER_CHAINS)) {
            const active = [];
            for (const [fingerName, boneList] of Object.entries(fingers)) {
              let maxW = 0;
              for (const b of boneList) {
                const bw = byBone.get(b) ?? 0;
                if (bw > maxW) maxW = bw;
              }
              if (maxW > bleedThreshold) {
                active.push(`${side}Hand${fingerName}`);
              }
            }
            if (active.length >= 2) {
              const key = active.sort().join(' + ');
              bleedCounts.set(key, (bleedCounts.get(key) ?? 0) + 1);
            }
          }
        }
      }
    }
  }

  // Embedded texture dimensions & RGBA GPU memory estimate
  const images = [];
  let totalRawTexBytes = 0;
  for (let i = 0; i < (gltf.images ?? []).length; i += 1) {
    const img = gltf.images[i];
    let dims = null;
    let encodedBytes = 0;
    if (typeof img.bufferView === 'number' && binBytes) {
      const bv = gltf.bufferViews?.[img.bufferView];
      if (bv) {
        const start = bv.byteOffset ?? 0;
        const len = bv.byteLength ?? 0;
        const slice = binBytes.subarray(start, start + len);
        encodedBytes = len;
        dims = parseImageDimensions(slice);
      }
    }
    const rawRgba =
      dims && dims.width && dims.height ? dims.width * dims.height * 4 : 0;
    totalRawTexBytes += rawRgba;
    images.push({
      name: img.name ?? `image_${i}`,
      mimeType: img.mimeType ?? null,
      encodedBytes,
      width: dims?.width ?? null,
      height: dims?.height ?? null,
      format: dims?.format ?? 'external',
      rawRgbaMB: Number((rawRgba / (1024 * 1024)).toFixed(2)),
    });
  }

  const rawGpuMB = totalRawTexBytes / (1024 * 1024);
  const mipGpuMB = (totalRawTexBytes * 4) / 3 / (1024 * 1024);

  const bleedObj = Object.fromEntries(
    [...bleedCounts.entries()].sort((a, b) => b[1] - a[1]),
  );
  const totalBleedVerts = [...bleedCounts.values()].reduce((acc, n) => acc + n, 0);
  const capeBones = skinJointNames.filter((n) =>
    n.toLowerCase().startsWith(CAPE_BONE_PREFIX),
  );

  return {
    filePath,
    sizeBytes: buffer.byteLength,
    sha256,
    structural,
    vertexCount,
    triangleCount,
    primitiveCount,
    primitivesWithTangent,
    morphTargetCount,
    materialNames: materials,
    jointNames: skinJointNames,
    jointNamesNormalized: skinJointNormalized,
    capeBones,
    animationNames: animations.map((a, idx) => a?.name || `animation_${idx}`),
    invalidAnimationTargets,
    weightAudit: {
      zeroWeightVertices: weightZeroVerts,
      badSumVertices: weightBadSumVerts,
      leftRing2Weighted: weightedCounts.get('LeftHandRing2') ?? 0,
      rightRing2Weighted: weightedCounts.get('RightHandRing2') ?? 0,
      leftRing2Dominant: dominantCounts.get('LeftHandRing2') ?? 0,
      rightRing2Dominant: dominantCounts.get('RightHandRing2') ?? 0,
      leftRing3Weighted: weightedCounts.get('LeftHandRing3') ?? 0,
      rightRing3Weighted: weightedCounts.get('RightHandRing3') ?? 0,
      leftRing3Dominant: dominantCounts.get('LeftHandRing3') ?? 0,
      rightRing3Dominant: dominantCounts.get('RightHandRing3') ?? 0,
      leftArmWeighted: {
        LeftShoulder: weightedCounts.get('LeftShoulder') ?? 0,
        LeftArm: weightedCounts.get('LeftArm') ?? 0,
        LeftForeArm: weightedCounts.get('LeftForeArm') ?? 0,
      },
      rightArmWeighted: {
        RightShoulder: weightedCounts.get('RightShoulder') ?? 0,
        RightArm: weightedCounts.get('RightArm') ?? 0,
        RightForeArm: weightedCounts.get('RightForeArm') ?? 0,
      },
      crossFingerBleedPairs: bleedObj,
      totalCrossFingerBleedEvents: totalBleedVerts,
    },
    textures: {
      images,
      rawRgbaMB: Number(rawGpuMB.toFixed(2)),
      withMipmapsMB: Number(mipGpuMB.toFixed(2)),
    },
  };
}

function addCheck(checks, id, label, status, detail) {
  checks.push({ id, label, status, detail });
}

function formatStatus(status) {
  switch (status) {
    case 'pass':
      return 'PASS';
    case 'fail':
      return 'FAIL';
    case 'warn':
      return 'WARN';
    default:
      return 'PENDING';
  }
}

async function runBrowserCheckIfPossible(filePath) {
  const publicDir = path.resolve(process.cwd(), 'public');
  const threeDir = path.resolve(process.cwd(), 'node_modules', 'three');
  const rel = path.relative(publicDir, filePath).replace(/\\/g, '/');
  if (rel.startsWith('..') || !rel.startsWith('assets/')) {
    return {
      status: 'pending',
      detail: `Skipped browser GLTFLoader check (file is outside public/assets/: ${filePath}).`,
    };
  }
  try {
    const res = await validateGlbsWithBrowser(
      [{ assetId: path.basename(filePath), urlPath: `/${rel}` }],
      { publicDir, threeDir },
    );
    const entry = res.results.get(path.basename(filePath));
    if (entry?.ok) {
      return {
        status: 'pass',
        detail: `Chromium GLTFLoader OK (bones=${entry.boneCount}, animations=${entry.animationCount}, decodedTextures=${entry.decodedTextureCount}/${entry.textureCount}).`,
      };
    }
    return {
      status: 'fail',
      detail: `Chromium GLTFLoader failed: ${entry?.error ?? 'unknown error'}`,
    };
  } catch (err) {
    return {
      status: 'pending',
      detail: `Browser GLTFLoader unavailable: ${err instanceof Error ? err.message : String(err)}`,
    };
  }
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  if (!fs.existsSync(args.original)) {
    throw new Error(`Original GLB not found: ${args.original}`);
  }
  if (!fs.existsSync(args.derived)) {
    throw new Error(`Derived GLB not found: ${args.derived}`);
  }

  const original = analyzeCharacterGlb(args.original, args.bleedThreshold);
  const derived = analyzeCharacterGlb(args.derived, args.bleedThreshold);
  const lod1 = args.lod1 ? analyzeCharacterGlb(args.lod1, args.bleedThreshold) : null;
  const lod2 = args.lod2 ? analyzeCharacterGlb(args.lod2, args.bleedThreshold) : null;

  const checks = [];

  // 1. Original SHA-256 untouched
  const origIntact =
    original.sha256.toLowerCase() === args.expectedOriginalSha256.toLowerCase();
  addCheck(
    checks,
    'original_sha256',
    'Original GLB SHA-256 integrity',
    origIntact ? 'pass' : 'fail',
    origIntact
      ? `Matched baseline (${original.sha256.slice(0, 12)}..., ${original.sizeBytes} bytes).`
      : `MISMATCH! Expected ${args.expectedOriginalSha256}, got ${original.sha256}.`,
  );

  // 2. Structural GLB v2 validity
  addCheck(
    checks,
    'derived_glb_structure',
    'Derived GLB v2 binary structure',
    derived.structural.valid ? 'pass' : 'fail',
    derived.structural.valid
      ? `Valid GLB v2 (${derived.sizeBytes} bytes, meshes=${derived.structural.meshCount}, materials=${derived.structural.materialCount}).`
      : `Errors: ${derived.structural.errors.join('; ')}`,
  );

  // 3. Core 52 Mixamo joints preserved
  const derivedJointNormSet = new Set(derived.jointNamesNormalized);
  const missingCoreJoints = original.jointNames.filter(
    (name) => !derivedJointNormSet.has(normalizeBoneName(name)),
  );
  const addedBones = derived.jointNames.filter(
    (name) =>
      !new Set(original.jointNamesNormalized).has(normalizeBoneName(name)),
  );
  addCheck(
    checks,
    'core_skeleton',
    `Core ${original.jointNames.length} Mixamo joints preserved`,
    missingCoreJoints.length === 0 ? 'pass' : 'fail',
    missingCoreJoints.length === 0
      ? `All ${original.jointNames.length} core joints preserved. Added bones: ${addedBones.length} (${addedBones.slice(0, 12).join(', ') || 'none'}).`
      : `Missing core joints (${missingCoreJoints.length}): ${missingCoreJoints.join(', ')}`,
  );

  // 4. All 168 animation clips preserved + 0 invalid targets
  const derivedAnimSet = new Set(derived.animationNames);
  const missingAnims = original.animationNames.filter(
    (name) => !derivedAnimSet.has(name),
  );
  const animPass =
    missingAnims.length === 0 && derived.invalidAnimationTargets === 0;
  addCheck(
    checks,
    'animations',
    `All ${original.animationNames.length} animation clips preserved`,
    animPass ? 'pass' : 'fail',
    animPass
      ? `${derived.animationNames.length}/${original.animationNames.length} clips matched, 0 invalid targets.`
      : `Missing=${missingAnims.length} (${missingAnims.slice(0, 5).join(', ')}), invalidTargets=${derived.invalidAnimationTargets}.`,
  );

  // 5. Hand anatomy skin-weight gates (Ring2/Ring3 + cross-finger bleed)
  const w = derived.weightAudit;
  const ring3Ok = w.leftRing3Weighted > 0 && w.rightRing3Weighted > 0;
  addCheck(
    checks,
    'hand_ring3_weights',
    'Ring3 finger bone skin weights (L/R > 0)',
    ring3Ok ? 'pass' : 'fail',
    `LeftHandRing3=${w.leftRing3Weighted} (dom=${w.leftRing3Dominant}), RightHandRing3=${w.rightRing3Weighted} (dom=${w.rightRing3Dominant}).`,
  );

  const ring2DomOk = w.leftRing2Dominant > 0 && w.rightRing2Dominant > 0;
  addCheck(
    checks,
    'hand_ring2_dominant',
    'Ring2 dominant skin weights (L/R > 0)',
    ring2DomOk ? 'pass' : 'fail',
    `LeftHandRing2=${w.leftRing2Weighted} (dom=${w.leftRing2Dominant}), RightHandRing2=${w.rightRing2Weighted} (dom=${w.rightRing2Dominant}).`,
  );

  const bleedPairs = Object.entries(w.crossFingerBleedPairs);
  addCheck(
    checks,
    'hand_cross_finger_bleed',
    `Cross-finger weight bleed (w > ${args.bleedThreshold})`,
    w.totalCrossFingerBleedEvents === 0 ? 'pass' : 'fail',
    w.totalCrossFingerBleedEvents === 0
      ? 'Zero cross-finger bleed vertices detected.'
      : `${w.totalCrossFingerBleedEvents} bleed events (orig=${original.weightAudit.totalCrossFingerBleedEvents}): ${bleedPairs
          .slice(0, 4)
          .map(([k, v]) => `${k}=${v}`)
          .join(', ')}.`,
  );

  // 6. Cape separation
  const hasCapeBones = derived.capeBones.length > 0;
  const leftArmDiff =
    w.leftArmWeighted.LeftArm - w.rightArmWeighted.RightArm;
  addCheck(
    checks,
    'cape_separation',
    'Independent cape bone rig',
    hasCapeBones ? 'pass' : 'fail',
    hasCapeBones
      ? `Found ${derived.capeBones.length} cape bones (${derived.capeBones.join(', ')}). Left/Right arm vert delta=${leftArmDiff}.`
      : `No cape_* bones found. LeftArm=${w.leftArmWeighted.LeftArm} vs RightArm=${w.rightArmWeighted.RightArm} (delta=${leftArmDiff}).`,
  );

  // 7. 7 independent PBR materials
  const matSetLower = new Set(derived.materialNames.map((m) => m.toLowerCase()));
  const missingMats = CANONICAL_MATERIALS.filter(
    (name) => !matSetLower.has(name.toLowerCase()),
  );
  addCheck(
    checks,
    'pbr_materials',
    '7 canonical PBR material slots',
    missingMats.length === 0 ? 'pass' : 'fail',
    missingMats.length === 0
      ? `All 7 canonical materials present (${derived.materialNames.join(', ')}).`
      : `Found ${derived.materialNames.length} material(s) [${derived.materialNames.join(', ')}]. Missing (${missingMats.length}): ${missingMats.join(', ')}.`,
  );

  // 8. TANGENT attributes & morph targets
  const tangentsOk =
    derived.primitiveCount > 0 &&
    derived.primitivesWithTangent === derived.primitiveCount;
  addCheck(
    checks,
    'tangent_attribute',
    'Vertex TANGENT attributes exported',
    tangentsOk ? 'pass' : 'fail',
    `${derived.primitivesWithTangent}/${derived.primitiveCount} primitives include TANGENT.`,
  );
  addCheck(
    checks,
    'morph_targets',
    'Facial morph targets (optional readiness)',
    derived.morphTargetCount > 0 ? 'pass' : 'warn',
    derived.morphTargetCount > 0
      ? `${derived.morphTargetCount} morph target(s) present.`
      : 'No morph targets present (expected until facial sculpting/shape-key pass runs).',
  );

  // 9. Texture GPU memory budget & triangle budgets
  const texOk = derived.textures.withMipmapsMB <= DEFAULT_TEX_GPU_MIP_MB_BUDGET;
  addCheck(
    checks,
    'texture_memory_budget',
    `GPU texture memory with mipmaps (<= ${DEFAULT_TEX_GPU_MIP_MB_BUDGET} MB)`,
    texOk ? 'pass' : 'fail',
    `${derived.textures.withMipmapsMB} MB with mipmaps (${derived.textures.rawRgbaMB} MB raw RGBA, ${derived.textures.images.length} embedded images).`,
  );

  const lod0TrisOk = derived.triangleCount <= DEFAULT_LOD0_TRI_BUDGET;
  addCheck(
    checks,
    'lod0_triangle_budget',
    `LOD0 triangle budget (<= ${DEFAULT_LOD0_TRI_BUDGET.toLocaleString()} tris)`,
    lod0TrisOk ? 'pass' : 'fail',
    `${derived.triangleCount.toLocaleString()} tris (${derived.vertexCount.toLocaleString()} verts).`,
  );

  if (lod1 || lod2) {
    const lodOrderOk =
      (!lod1 || derived.triangleCount > lod1.triangleCount) &&
      (!lod2 ||
        (lod1
          ? lod1.triangleCount > lod2.triangleCount
          : derived.triangleCount > lod2.triangleCount));
    const budgetsOk =
      (!lod1 || lod1.triangleCount <= DEFAULT_LOD1_TRI_BUDGET) &&
      (!lod2 || lod2.triangleCount <= DEFAULT_LOD2_TRI_BUDGET);
    addCheck(
      checks,
      'lod_hierarchy',
      'LOD hierarchy & budgets (LOD0 > LOD1 > LOD2)',
      lodOrderOk && budgetsOk ? 'pass' : 'fail',
      `LOD0=${derived.triangleCount.toLocaleString()}, LOD1=${lod1 ? lod1.triangleCount.toLocaleString() : 'n/a'}, LOD2=${lod2 ? lod2.triangleCount.toLocaleString() : 'n/a'}.`,
    );
  } else {
    addCheck(
      checks,
      'lod_hierarchy',
      'LOD hierarchy (LOD1/LOD2 optional flags)',
      'pending',
      'Pass --lod1 and --lod2 to verify multi-LOD reduction hierarchy.',
    );
  }

  // 10. Optional browser GLTFLoader parse check
  if (args.skipBrowser) {
    addCheck(
      checks,
      'browser_gltf_loader',
      'Browser Three.js GLTFLoader parse',
      'pending',
      'Skipped via --skip-browser.',
    );
  } else {
    const bRes = await runBrowserCheckIfPossible(args.derived);
    addCheck(checks, 'browser_gltf_loader', 'Browser Three.js GLTFLoader parse', bRes.status, bRes.detail);
  }

  const counts = { pass: 0, fail: 0, warn: 0, pending: 0 };
  for (const c of checks) counts[c.status] += 1;

  console.log('ROXTHON — Character Reconstruction Validation Report');
  console.log(`  Original: ${args.original}`);
  console.log(`  Derived:  ${args.derived}`);
  console.log('');
  for (const c of checks) {
    console.log(`  [${formatStatus(c.status).padEnd(7)}] ${c.label}`);
    console.log(`            ${c.detail}`);
  }
  console.log('');
  console.log(
    `Summary: ${counts.pass} pass, ${counts.fail} fail, ${counts.warn} warn, ${counts.pending} pending`,
  );

  const reportObj = {
    generatedAt: new Date().toISOString(),
    originalPath: args.original,
    derivedPath: args.derived,
    lod1Path: args.lod1,
    lod2Path: args.lod2,
    sameFileDryRun: path.resolve(args.original) === path.resolve(args.derived),
    summary: counts,
    checks,
  };

  if (args.jsonOut) {
    fs.mkdirSync(path.dirname(args.jsonOut), { recursive: true });
    fs.writeFileSync(args.jsonOut, JSON.stringify(reportObj, null, 2) + '\n', 'utf8');
    console.log(`JSON report written to: ${args.jsonOut}`);
  }

  if (args.requireStrict && counts.fail > 0) {
    process.exitCode = 1;
  }
}

main().catch((err) => {
  console.error('Validator fatal error:', err instanceof Error ? err.message : String(err));
  process.exit(1);
});
