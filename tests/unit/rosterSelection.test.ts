import { beforeEach, describe, expect, it } from 'vitest';
import {
  classifyAssetErrorKind,
  isManifestEntryLoadable,
} from '@/engine/assets/characterLoader.ts';
import type { ManifestByCategory } from '@/engine/assets/manifestSchemas.ts';
import {
  buildRosterFromManifest,
  moveRosterIndex,
} from '@/game/roster.ts';
import {
  canConfirmActiveSelection,
  isFighterAssetReady,
  isMatchupReady,
  useSelectionStore,
} from '@/store/useSelectionStore.ts';

function makeFixtureManifest(): ManifestByCategory['characters'] {
  const specs = [
    ['chr_bastian_keller_animated', 'bastian-keller-animated.glb'],
    ['chr_dorje_sherpa_animated', 'dorje-sherpa-animated.glb'],
    ['chr_dragos_ionescu_animated', 'dragos-ionescu-animated.glb'],
    ['chr_kinetic_mecha_duelist_haruto_animated', 'kinetic-mecha-duelist-haruto-animated.glb'],
    ['chr_kwok_wing_leung_animated', 'kwok-wing-leung-animated.glb'],
    ['chr_oddvar_grimkelsson_animated', 'oddvar-grimkelsson-animated.glb'],
    ['chr_photini_makrides_animated', 'photini-makrides-animated.glb'],
    ['chr_soraia_bento_animated', 'soraia-bento-animated.glb'],
    ['chr_soraya_bahrami_animated', 'soraya-bahrami-animated.glb'],
  ] as const;

  return {
    schemaVersion: 2,
    category: 'characters',
    rosterSlots: specs.map(([id, file], idx) => ({
      slot: idx + 1,
      status: 'assigned' as const,
      characterId: id,
      displayName: file.replace(/\.glb$/, ''),
    })),
    entries: specs.map(([id, file], idx) => ({
      id,
      name: file.replace(/\.glb$/, ''),
      category: 'characters' as const,
      path: `/assets/characters/${file}`,
      format: 'glb',
      version: '1.0.0',
      tags: ['opengame'],
      sha256: 'a'.repeat(64),
      fileSizeBytes: 22_000_000,
      dedupeKey: `opengame:${file}:1.0.0`,
      status: 'downloaded' as const,
      source: {
        kind: 'external' as const,
        provider: 'OpenGame',
        originRef: null,
        externalId: file,
        acquiredAt: '2027-01-01T00:00:00.000Z',
      },
      verification: {
        verifiedAt: null,
        verifiedBy: null,
        checks: {
          fileIntegrity: 'pass' as const,
          glbLoad: 'pass' as const,
          skeletonCompatibility: 'pass' as const,
          animationAvailability: 'pass' as const,
          textureReferences: 'pass' as const,
          sizeBudget: 'pending' as const,
          licenseRecord: 'pending' as const,
        },
        notes: [],
      },
      attribution: {
        licenseId: null,
        author: null,
        copyrightNotice: null,
        commercialUseAllowed: null,
        modificationsAllowed: null,
        attributionRequired: null,
        attributionText: null,
        licenseDocumentPath: null,
      },
      rosterSlot: idx + 1,
      model: {
        primaryAssetPath: `/assets/characters/${file}`,
        format: 'glb' as const,
        originalPreserved: true,
        compression: 'none' as const,
        triangleCount: 180_000,
        meshCount: 1,
        lods: [],
      },
      skeleton: {
        profileId: 'opengame_mixamo_52',
        rootBone: 'mixamorig:Hips',
        boneCount: 52,
        missingRequiredBones: [],
        bindPose: 'unknown' as const,
        hasSkinWeights: true,
      },
      materials: [],
      variants: [],
      animationSetRef: [],
    })),
  };
}

describe('Phase 03 roster projection & selection state', () => {
  beforeEach(() => {
    useSelectionStore.setState({
      manifest: null,
      roster: [],
      manifestStatus: 'idle',
      manifestError: null,
      activeSlot: 'p1',
      p1Id: null,
      p2Id: null,
      p1Confirmed: false,
      p2Confirmed: false,
      loadedById: {},
      failedById: {},
      loadProgress: null,
      preview: {
        characterId: null,
        status: 'idle',
        error: null,
        activeClip: null,
        availableIdleClips: [],
        totalClips: 0,
        boneCount: 0,
        meshCount: 0,
        textureCount: 0,
        modelHeight: null,
      },
      selectedClip: null,
      isPlaying: true,
      retrySignal: 0,
      resetCameraSignal: 0,
    });
  });

  it('maps all 9 canonical fighter names and original GLB paths from manifest', () => {
    const roster = buildRosterFromManifest(makeFixtureManifest());
    expect(roster).toHaveLength(9);
    expect(roster.map((f) => f.displayName)).toEqual([
      'Bastian Keller',
      'Dorje Sherpa',
      'Dragos Ionescu',
      'Haruto',
      'Kwok-Wing Leung',
      'Oddvar Grimkelsson',
      'Photini Makrides',
      'Soraia Bento',
      'Soraya Bahrami',
    ]);
    expect(roster[3]?.fileName).toBe('kinetic-mecha-duelist-haruto-animated.glb');
    expect(roster[8]?.assetPath).toBe('/assets/characters/soraya-bahrami-animated.glb');
  });

  it('wraps keyboard navigation cleanly on both 9-column desktop and 3-column mobile grids', () => {
    expect(moveRosterIndex(0, 'left', 9, 9)).toBe(8);
    expect(moveRosterIndex(8, 'right', 9, 9)).toBe(0);
    expect(moveRosterIndex(1, 'down', 9, 3)).toBe(4);
    expect(moveRosterIndex(4, 'up', 9, 3)).toBe(1);
    expect(moveRosterIndex(2, 'up', 9, 3)).toBe(8);
    expect(moveRosterIndex(6, 'down', 9, 3)).toBe(0);
  });

  it('handles P1 confirm -> P2 focus -> P2 confirm and blocks confirming failed models', () => {
    const store = useSelectionStore.getState();
    store.setManifestReady(makeFixtureManifest());

    expect(useSelectionStore.getState().p1Id).toBe('chr_bastian_keller_animated');
    expect(useSelectionStore.getState().p2Id).toBe('chr_dorje_sherpa_animated');

    // Cannot confirm while preview is still loading
    expect(canConfirmActiveSelection(useSelectionStore.getState())).toBe(false);

    // Ready + loaded allows P1 confirm and shifts focus to P2
    useSelectionStore.getState().markCharacterLoaded('chr_bastian_keller_animated');
    useSelectionStore.getState().setPreviewState({
      characterId: 'chr_bastian_keller_animated',
      status: 'ready',
    });
    useSelectionStore.getState().confirmActivePlayer();

    let state = useSelectionStore.getState();
    expect(state.p1Confirmed).toBe(true);
    expect(state.activeSlot).toBe('p2');
    expect(state.p2Confirmed).toBe(false);
    expect(isMatchupReady(state)).toBe(false);

    // Marking a selected fighter failed blocks P2 confirmation
    state.selectCharacter('chr_soraya_bahrami_animated');
    state.markCharacterFailed('chr_soraya_bahrami_animated', 'HTTP 404');
    state.setPreviewState({
      characterId: 'chr_soraya_bahrami_animated',
      status: 'error',
      error: 'HTTP 404',
    });
    expect(canConfirmActiveSelection(useSelectionStore.getState())).toBe(false);
    useSelectionStore.getState().confirmActivePlayer();
    expect(useSelectionStore.getState().p2Confirmed).toBe(false);
    expect(isMatchupReady(useSelectionStore.getState())).toBe(false);

    // Selecting a valid fighter and marking ready completes matchup
    useSelectionStore.getState().selectCharacter('chr_oddvar_grimkelsson_animated');
    useSelectionStore.getState().markCharacterLoaded('chr_oddvar_grimkelsson_animated');
    useSelectionStore.getState().setPreviewState({
      characterId: 'chr_oddvar_grimkelsson_animated',
      status: 'ready',
      error: null,
    });
    useSelectionStore.getState().confirmActivePlayer();

    state = useSelectionStore.getState();
    expect(state.p1Confirmed).toBe(true);
    expect(state.p2Confirmed).toBe(true);
    expect(isMatchupReady(state)).toBe(true);
  });

  it('rejects stale preview readiness, revokes confirmation on failure, and gates Both Ready on both assets loading', () => {
    const manifest = makeFixtureManifest();
    const lastEntry = manifest.entries[8];
    if (lastEntry) {
      lastEntry.status = 'planned';
    }
    useSelectionStore.getState().setManifestReady(manifest);

    // Stale preview from another character must NOT allow confirmation
    useSelectionStore.getState().markCharacterLoaded('chr_bastian_keller_animated');
    useSelectionStore.getState().setPreviewState({
      characterId: 'chr_dorje_sherpa_animated',
      status: 'ready',
    });
    expect(canConfirmActiveSelection(useSelectionStore.getState())).toBe(false);

    // Correct preview allows P1 confirm
    useSelectionStore.getState().setPreviewState({
      characterId: 'chr_bastian_keller_animated',
      status: 'ready',
    });
    useSelectionStore.getState().confirmActivePlayer();
    expect(useSelectionStore.getState().p1Confirmed).toBe(true);

    // Non-loadable manifest entry (planned) cannot be confirmed even if marked loaded
    useSelectionStore.getState().selectCharacter('chr_soraya_bahrami_animated');
    useSelectionStore.getState().markCharacterLoaded('chr_soraya_bahrami_animated');
    useSelectionStore.getState().setPreviewState({
      characterId: 'chr_soraya_bahrami_animated',
      status: 'ready',
    });
    expect(canConfirmActiveSelection(useSelectionStore.getState())).toBe(false);
    expect(isFighterAssetReady(useSelectionStore.getState(), 'chr_soraya_bahrami_animated')).toBe(false);

    // Force-mutating p2Confirmed true for an unready fighter still keeps isMatchupReady false
    useSelectionStore.setState({ p2Confirmed: true });
    expect(isMatchupReady(useSelectionStore.getState())).toBe(false);

    // Failing an already-confirmed P1 fighter revokes confirmation and loadedById immediately
    useSelectionStore.getState().markCharacterFailed('chr_bastian_keller_animated', 'Missing GLB');
    const afterFail = useSelectionStore.getState();
    expect(afterFail.p1Confirmed).toBe(false);
    expect(isFighterAssetReady(afterFail, 'chr_bastian_keller_animated')).toBe(false);
    expect(isMatchupReady(afterFail)).toBe(false);
  });

  it('supports mirror matches and swapping/resetting sides', () => {
    const store = useSelectionStore.getState();
    store.setManifestReady(makeFixtureManifest());
    store.markCharacterLoaded('chr_bastian_keller_animated');
    store.setPreviewState({
      characterId: 'chr_bastian_keller_animated',
      status: 'ready',
    });
    store.confirmActivePlayer();

    // P2 picks same character as P1 (mirror match)
    useSelectionStore.getState().selectCharacter('chr_bastian_keller_animated');
    useSelectionStore.getState().setPreviewState({
      characterId: 'chr_bastian_keller_animated',
      status: 'ready',
    });
    useSelectionStore.getState().confirmActivePlayer();

    expect(useSelectionStore.getState().p1Id).toBe('chr_bastian_keller_animated');
    expect(useSelectionStore.getState().p2Id).toBe('chr_bastian_keller_animated');
    expect(isMatchupReady(useSelectionStore.getState())).toBe(true);

    useSelectionStore.getState().swapPlayers();
    expect(isMatchupReady(useSelectionStore.getState())).toBe(true);

    useSelectionStore.getState().resetMatchup();
    expect(useSelectionStore.getState().p1Confirmed).toBe(false);
    expect(useSelectionStore.getState().p2Confirmed).toBe(false);
    expect(useSelectionStore.getState().activeSlot).toBe('p1');
    expect(isMatchupReady(useSelectionStore.getState())).toBe(false);
  });

  it('classifies missing files separately from transient load errors via shared helpers', () => {
    expect(isManifestEntryLoadable('downloaded')).toBe(true);
    expect(isManifestEntryLoadable('validated')).toBe(true);
    expect(isManifestEntryLoadable('planned')).toBe(false);

    expect(
      classifyAssetErrorKind(
        'Model file not found at "/assets/characters/missing-fighter.glb".',
      ),
    ).toBe('missing');
    expect(classifyAssetErrorKind('Failed to load "x.glb" (HTTP 404 Not Found).')).toBe(
      'missing',
    );
    expect(classifyAssetErrorKind('Asset is not ready in the manifest (status: planned).')).toBe(
      'missing',
    );
    expect(classifyAssetErrorKind('Failed to fetch')).toBe('load_error');
    expect(classifyAssetErrorKind('NetworkError when attempting to fetch resource.')).toBe(
      'load_error',
    );
  });
});
