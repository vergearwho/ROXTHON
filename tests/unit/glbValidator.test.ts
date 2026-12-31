import { describe, expect, it } from 'vitest';
import {
  GLB_CHUNK_BIN,
  GLB_CHUNK_JSON,
  GLB_MAGIC_ASCII,
  GLB_VERSION_2,
  inspectGlbBuffer,
} from '@/engine/assets/glbValidator.ts';

function encodeGlb(jsonPayload: object, binBytes?: Uint8Array): Uint8Array {
  const encoder = new TextEncoder();
  const rawJson = encoder.encode(JSON.stringify(jsonPayload));
  const jsonPad = (4 - (rawJson.byteLength % 4)) % 4;
  const jsonChunkLen = rawJson.byteLength + jsonPad;

  const binPad = binBytes ? (4 - (binBytes.byteLength % 4)) % 4 : 0;
  const binChunkLen = binBytes ? binBytes.byteLength + binPad : 0;
  const totalLength =
    12 + 8 + jsonChunkLen + (binBytes ? 8 + binChunkLen : 0);

  const out = new Uint8Array(totalLength);
  const view = new DataView(out.buffer);
  view.setUint32(0, GLB_MAGIC_ASCII, true);
  view.setUint32(4, GLB_VERSION_2, true);
  view.setUint32(8, totalLength, true);

  view.setUint32(12, jsonChunkLen, true);
  view.setUint32(16, GLB_CHUNK_JSON, true);
  out.set(rawJson, 20);
  out.fill(0x20, 20 + rawJson.byteLength, 20 + jsonChunkLen);

  if (binBytes) {
    const binOffset = 20 + jsonChunkLen;
    view.setUint32(binOffset, binChunkLen, true);
    view.setUint32(binOffset + 4, GLB_CHUNK_BIN, true);
    out.set(binBytes, binOffset + 8);
  }

  return out;
}

describe('inspectGlbBuffer', () => {
  it('parses a valid GLB v2 buffer and extracts skin joints and animation names', () => {
    const glb = encodeGlb(
      {
        asset: { version: '2.0' },
        meshes: [{}],
        materials: [{}],
        nodes: [{ name: 'Root' }, { name: 'Hips' }],
        skins: [{ joints: [0, 1] }],
        animations: [{ name: 'idle_clip' }],
      },
      new Uint8Array(16),
    );

    const result = inspectGlbBuffer(glb);
    expect(result.valid).toBe(true);
    expect(result.errors).toEqual([]);
    expect(result.hasBinaryChunk).toBe(true);
    expect(result.meshCount).toBe(1);
    expect(result.skinCount).toBe(1);
    expect(result.jointNodeNames).toEqual(['Root', 'Hips']);
    expect(result.animationNames).toEqual(['idle_clip']);
  });

  it('rejects invalid magic headers and warns on external URIs', () => {
    const bad = new Uint8Array(24);
    expect(inspectGlbBuffer(bad).valid).toBe(false);

    const externalRefGlb = encodeGlb({
      asset: { version: '2.0' },
      buffers: [{ uri: 'external.bin' }],
      images: [{ uri: 'diffuse.png' }],
    });
    const res = inspectGlbBuffer(externalRefGlb);
    expect(res.valid).toBe(true);
    expect(res.externalBufferUris).toEqual(['external.bin']);
    expect(res.externalImageUris).toEqual(['diffuse.png']);
    expect(res.warnings).toHaveLength(2);
  });
});
