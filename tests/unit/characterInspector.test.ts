import * as THREE from 'three';
import { describe, expect, it, vi } from 'vitest';
import {
  disposeObject3DResources,
  inspectLoadedGltf,
} from '@/engine/assets/characterInspector.ts';
import { loadCharacterById } from '@/engine/assets/characterLoader.ts';
import {
  buildCharacterEntryFromGlb,
  deriveCharacterIdFromFilename,
} from '@/engine/assets/characterManifestUtils.ts';
import {
  CHARACTER_ROSTER_SLOT_COUNT,
  CharacterEntrySchema,
} from '@/engine/assets/manifestSchemas.ts';

describe('character inspection & manifest preparation', () => {
  it('derives deterministic IDs from real GLB filenames without inventing names', () => {
    expect(deriveCharacterIdFromFilename('Fighter_01 Final.glb')).toBe(
      'chr_fighter_01_final',
    );
    expect(deriveCharacterIdFromFilename('Hero-V2.GLB')).toBe('chr_hero_v2');
    expect(() => deriveCharacterIdFromFilename('.glb')).toThrow();
  });

  it('extracts actual meshes, bones, root bone, bounding box, and animation clips', () => {
    const group = new THREE.Group();
    const rootBone = new THREE.Bone();
    rootBone.name = 'Root';
    const spineBone = new THREE.Bone();
    spineBone.name = 'Spine';
    rootBone.add(spineBone);
    group.add(rootBone);

    const geometry = new THREE.BoxGeometry(1, 2, 1);
    const vertexCount = geometry.getAttribute('position').count;
    const skinIndices = new Uint16Array(vertexCount * 4);
    const skinWeights = new Float32Array(vertexCount * 4);
    for (let i = 0; i < vertexCount; i += 1) {
      skinWeights[i * 4] = 1;
    }
    geometry.setAttribute(
      'skinIndex',
      new THREE.Uint16BufferAttribute(skinIndices, 4),
    );
    geometry.setAttribute(
      'skinWeight',
      new THREE.Float32BufferAttribute(skinWeights, 4),
    );
    const material = new THREE.MeshStandardMaterial({ name: 'ArmorMat' });
    const mesh = new THREE.SkinnedMesh(geometry, material);
    const skeleton = new THREE.Skeleton([rootBone, spineBone]);
    mesh.bind(skeleton);
    group.add(mesh);

    const clip = new THREE.AnimationClip('Sample_Idle', 1.5, [
      new THREE.VectorKeyframeTrack('Root.position', [0, 1.5], [0, 0, 0, 0, 0, 0]),
    ]);

    const report = inspectLoadedGltf(
      group,
      [clip],
      {
        fileName: 'sample.glb',
        url: '/assets/characters/sample.glb',
        byteLength: 4096,
      },
      { expectedAnimationCount: 168 },
    );

    expect(report.loadStatus).toBe('loaded');
    expect(report.meshes.meshCount).toBe(1);
    expect(report.meshes.skinnedMeshCount).toBe(1);
    expect(report.meshes.triangleCount).toBe(12);
    expect(report.meshes.materialNames).toEqual(['ArmorMat']);
    expect(report.skeleton.skinCount).toBe(1);
    expect(report.skeleton.boneCount).toBe(2);
    expect(report.skeleton.rootBoneNames).toEqual(['Root']);
    expect(report.skeleton.boneNames).toEqual(['Root', 'Spine']);
    expect(report.animations.clipCount).toBe(1);
    expect(report.animations.clips[0]).toEqual({
      name: 'Sample_Idle',
      durationSeconds: 1.5,
      trackCount: 1,
    });
    expect(report.animations.matchesExpectedCount).toBe(false);
    expect(report.boundingBox).not.toBeNull();

    const geoSpy = vi.spyOn(geometry, 'dispose');
    const matSpy = vi.spyOn(material, 'dispose');
    disposeObject3DResources(group);
    expect(geoSpy).toHaveBeenCalledTimes(1);
    expect(matSpy).toHaveBeenCalledTimes(1);
  });

  it('builds valid schemaVersion 2 character entries without falsely marking validated', () => {
    const entry = buildCharacterEntryFromGlb({
      id: deriveCharacterIdFromFilename('OpenGame_Model_01.glb'),
      rosterSlot: 1,
      fileName: 'OpenGame_Model_01.glb',
      sha256: 'c'.repeat(64),
      fileSizeBytes: 123456,
      acquiredAt: '2026-12-31T00:00:00.000Z',
      expectedAnimationCount: 168,
      glbInspection: {
        valid: true,
        errors: [],
        warnings: [],
        version: 2,
        declaredByteLength: 123456,
        actualByteLength: 123456,
        hasBinaryChunk: true,
        extensionsUsed: [],
        extensionsRequired: [],
        meshCount: 3,
        materialCount: 2,
        textureCount: 2,
        skinCount: 1,
        animationNames: Array.from({ length: 168 }, (_, i) => `clip_${i}`),
        nodeNames: ['Hips', 'Spine'],
        jointNodeNames: ['Hips', 'Spine'],
        externalBufferUris: [],
        externalImageUris: [],
      },
    });

    const parsed = CharacterEntrySchema.parse(entry);
    expect(parsed.status).toBe('downloaded');
    expect(parsed.model.originalPreserved).toBe(true);
    expect(parsed.path).toBe('/assets/characters/OpenGame_Model_01.glb');
    expect(parsed.verification.checks.animationAvailability).toBe('pass');
    expect(parsed.verification.checks.licenseRecord).toBe('pending');
  });

  it('reports missing or unready characters explicitly in loadCharacterById', async () => {
    await expect(
      loadCharacterById(
        {
          schemaVersion: 2,
          category: 'characters',
          rosterSlots: Array.from({ length: CHARACTER_ROSTER_SLOT_COUNT }, (_, idx) => ({
            slot: idx + 1,
            status: 'unassigned' as const,
            characterId: null,
            displayName: null,
          })),
          entries: [],
        },
        'chr_nonexistent',
      ),
    ).rejects.toThrow('not registered');
  });
});
