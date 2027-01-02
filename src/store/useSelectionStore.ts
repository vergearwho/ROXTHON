import { create } from 'zustand';
import type { ManifestByCategory } from '@/engine/assets/manifestSchemas.ts';
import {
  buildRosterFromManifest,
  isManifestEntryLoadable,
  moveRosterIndex,
  type RosterDirection,
  type RosterFighter,
} from '@/game/roster.ts';

export type PlayerSlot = 'p1' | 'p2';
export type ManifestLoadStatus = 'idle' | 'loading' | 'ready' | 'error';
export type ModelPreviewStatus = 'idle' | 'loading' | 'ready' | 'error';

export interface LoadProgressState {
  readonly characterId: string;
  readonly loadedBytes: number;
  readonly totalBytes: number | null;
}

export interface PreviewMetadata {
  readonly characterId: string | null;
  readonly status: ModelPreviewStatus;
  readonly error: string | null;
  readonly activeClip: string | null;
  readonly availableIdleClips: readonly string[];
  readonly totalClips: number;
  readonly boneCount: number;
  readonly meshCount: number;
  readonly textureCount: number;
  readonly modelHeight: number | null;
}

export interface SelectionState {
  readonly manifest: ManifestByCategory['characters'] | null;
  readonly roster: readonly RosterFighter[];
  readonly manifestStatus: ManifestLoadStatus;
  readonly manifestError: string | null;

  readonly activeSlot: PlayerSlot;
  readonly p1Id: string | null;
  readonly p2Id: string | null;
  readonly p1Confirmed: boolean;
  readonly p2Confirmed: boolean;

  readonly loadedById: Record<string, true>;
  readonly failedById: Record<string, string>;
  readonly loadProgress: LoadProgressState | null;
  readonly preview: PreviewMetadata;
  readonly selectedClip: string | null;
  readonly isPlaying: boolean;
  readonly retrySignal: number;
  readonly resetCameraSignal: number;

  readonly setManifestLoading: () => void;
  readonly setManifestReady: (
    manifest: ManifestByCategory['characters'],
  ) => void;
  readonly setManifestError: (message: string) => void;
  readonly setActiveSlot: (slot: PlayerSlot) => void;
  readonly selectCharacter: (characterId: string) => void;
  readonly moveSelection: (direction: RosterDirection, columns: number) => void;
  readonly confirmActivePlayer: () => void;
  readonly unconfirmPlayer: (slot: PlayerSlot) => void;
  readonly swapPlayers: () => void;
  readonly resetMatchup: () => void;
  readonly setPreviewState: (next: Partial<PreviewMetadata>) => void;
  readonly setLoadProgress: (progress: LoadProgressState | null) => void;
  readonly markCharacterLoaded: (characterId: string) => void;
  readonly markCharacterFailed: (characterId: string, message: string) => void;
  readonly clearCharacterFailed: (characterId: string) => void;
  readonly setSelectedClip: (clipName: string | null) => void;
  readonly togglePlaying: () => void;
  readonly triggerRetryActive: () => void;
  readonly triggerResetCamera: () => void;
}

export const INITIAL_PREVIEW_METADATA: PreviewMetadata = {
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
};

export function getActiveCharacterId(state: {
  activeSlot: PlayerSlot;
  p1Id: string | null;
  p2Id: string | null;
}): string | null {
  return state.activeSlot === 'p1' ? state.p1Id : state.p2Id;
}

export function isFighterAssetReady(
  state: {
    roster: readonly RosterFighter[];
    loadedById: Record<string, true>;
    failedById: Record<string, string>;
  },
  characterId: string | null,
): boolean {
  if (!characterId) return false;
  if (Object.hasOwn(state.failedById, characterId)) return false;
  if (!Object.hasOwn(state.loadedById, characterId)) return false;
  const entry = state.roster.find((f) => f.id === characterId);
  return Boolean(entry && isManifestEntryLoadable(entry.status));
}

export function canConfirmActiveSelection(state: {
  activeSlot: PlayerSlot;
  p1Id: string | null;
  p2Id: string | null;
  roster: readonly RosterFighter[];
  loadedById: Record<string, true>;
  failedById: Record<string, string>;
  preview: Pick<PreviewMetadata, 'characterId' | 'status'>;
}): boolean {
  const activeId = getActiveCharacterId(state);
  if (!isFighterAssetReady(state, activeId)) return false;
  return state.preview.status === 'ready' && state.preview.characterId === activeId;
}

export function isMatchupReady(state: {
  p1Id: string | null;
  p2Id: string | null;
  p1Confirmed: boolean;
  p2Confirmed: boolean;
  roster: readonly RosterFighter[];
  loadedById: Record<string, true>;
  failedById: Record<string, string>;
}): boolean {
  if (!state.p1Confirmed || !state.p2Confirmed) return false;
  return (
    isFighterAssetReady(state, state.p1Id) &&
    isFighterAssetReady(state, state.p2Id)
  );
}

export const useSelectionStore = create<SelectionState>((set, get) => ({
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
  preview: INITIAL_PREVIEW_METADATA,
  selectedClip: null,
  isPlaying: true,
  retrySignal: 0,
  resetCameraSignal: 0,

  setManifestLoading: () =>
    set({
      manifestStatus: 'loading',
      manifestError: null,
    }),

  setManifestReady: (manifest) => {
    const roster = buildRosterFromManifest(manifest);
    const firstId = roster[0]?.id ?? null;
    const secondId = roster[1]?.id ?? firstId;
    set((state) => ({
      manifest,
      roster,
      manifestStatus: 'ready',
      manifestError: null,
      p1Id: state.p1Id ?? firstId,
      p2Id: state.p2Id ?? secondId,
    }));
  },

  setManifestError: (message) =>
    set({
      manifestStatus: 'error',
      manifestError: message,
    }),

  setActiveSlot: (slot) =>
    set((state) => {
      if (state.activeSlot === slot) return state;
      const nextId = slot === 'p1' ? state.p1Id : state.p2Id;
      const prevId = state.activeSlot === 'p1' ? state.p1Id : state.p2Id;
      const sameModel = nextId !== null && nextId === prevId;
      return {
        activeSlot: slot,
        preview: sameModel
          ? state.preview
          : {
              ...INITIAL_PREVIEW_METADATA,
              characterId: nextId,
              status: nextId ? 'loading' : 'idle',
            },
        selectedClip: sameModel ? state.selectedClip : null,
        loadProgress: sameModel ? state.loadProgress : null,
      };
    }),

  selectCharacter: (characterId) =>
    set((state) => {
      const exists = state.roster.some((fighter) => fighter.id === characterId);
      if (!exists) return state;

      const currentId = getActiveCharacterId(state);
      const isP1 = state.activeSlot === 'p1';
      const unchanged = currentId === characterId;

      return {
        p1Id: isP1 ? characterId : state.p1Id,
        p2Id: isP1 ? state.p2Id : characterId,
        p1Confirmed: isP1 ? false : state.p1Confirmed,
        p2Confirmed: isP1 ? state.p2Confirmed : false,
        preview: unchanged
          ? state.preview
          : {
              ...INITIAL_PREVIEW_METADATA,
              characterId,
              status: 'loading',
            },
        selectedClip: unchanged ? state.selectedClip : null,
        loadProgress: unchanged ? state.loadProgress : null,
      };
    }),

  moveSelection: (direction, columns) => {
    const state = get();
    if (state.roster.length === 0) return;
    const currentId = getActiveCharacterId(state);
    const currentIndex = state.roster.findIndex((f) => f.id === currentId);
    const nextIndex = moveRosterIndex(
      currentIndex,
      direction,
      state.roster.length,
      columns,
    );
    const nextFighter = state.roster[nextIndex];
    if (nextFighter) {
      state.selectCharacter(nextFighter.id);
    }
  },

  confirmActivePlayer: () =>
    set((state) => {
      if (!canConfirmActiveSelection(state)) return state;
      if (state.activeSlot === 'p1') {
        const nextIsP2 = !state.p2Confirmed;
        const switchModel = nextIsP2 && state.p2Id !== state.p1Id;
        return {
          p1Confirmed: true,
          activeSlot: nextIsP2 ? 'p2' : 'p1',
          preview: switchModel
            ? {
                ...INITIAL_PREVIEW_METADATA,
                characterId: state.p2Id,
                status: state.p2Id ? 'loading' : 'idle',
              }
            : state.preview,
          selectedClip: switchModel ? null : state.selectedClip,
          loadProgress: switchModel ? null : state.loadProgress,
        };
      }
      return {
        p2Confirmed: true,
      };
    }),

  unconfirmPlayer: (slot) =>
    set((state) => {
      const nextId = slot === 'p1' ? state.p1Id : state.p2Id;
      const prevId = getActiveCharacterId(state);
      const switchModel = nextId !== prevId;
      return {
        activeSlot: slot,
        p1Confirmed: slot === 'p1' ? false : state.p1Confirmed,
        p2Confirmed: slot === 'p2' ? false : state.p2Confirmed,
        preview: switchModel
          ? {
              ...INITIAL_PREVIEW_METADATA,
              characterId: nextId,
              status: nextId ? 'loading' : 'idle',
            }
          : state.preview,
        selectedClip: switchModel ? null : state.selectedClip,
        loadProgress: switchModel ? null : state.loadProgress,
      };
    }),

  swapPlayers: () =>
    set((state) => ({
      p1Id: state.p2Id,
      p2Id: state.p1Id,
      p1Confirmed:
        state.p2Confirmed && isFighterAssetReady(state, state.p2Id),
      p2Confirmed:
        state.p1Confirmed && isFighterAssetReady(state, state.p1Id),
    })),

  resetMatchup: () =>
    set((state) => {
      const sameModel = state.p1Id === getActiveCharacterId(state);
      return {
        activeSlot: 'p1',
        p1Confirmed: false,
        p2Confirmed: false,
        preview: sameModel
          ? state.preview
          : {
              ...INITIAL_PREVIEW_METADATA,
              characterId: state.p1Id,
              status: state.p1Id ? 'loading' : 'idle',
            },
        selectedClip: sameModel ? state.selectedClip : null,
      };
    }),

  setPreviewState: (next) =>
    set((state) => ({
      preview: { ...state.preview, ...next },
    })),

  setLoadProgress: (loadProgress) => set({ loadProgress }),

  markCharacterLoaded: (characterId) =>
    set((state) => {
      const nextFailed = { ...state.failedById };
      delete nextFailed[characterId];
      return {
        failedById: nextFailed,
        loadedById: {
          ...state.loadedById,
          [characterId]: true,
        },
      };
    }),

  markCharacterFailed: (characterId, message) =>
    set((state) => {
      const nextLoaded = { ...state.loadedById };
      delete nextLoaded[characterId];
      return {
        loadedById: nextLoaded,
        failedById: {
          ...state.failedById,
          [characterId]: message,
        },
        p1Confirmed: state.p1Id === characterId ? false : state.p1Confirmed,
        p2Confirmed: state.p2Id === characterId ? false : state.p2Confirmed,
      };
    }),

  clearCharacterFailed: (characterId) =>
    set((state) => {
      if (!Object.hasOwn(state.failedById, characterId)) return state;
      const next = { ...state.failedById };
      delete next[characterId];
      return { failedById: next };
    }),

  setSelectedClip: (selectedClip) => set({ selectedClip }),

  togglePlaying: () => set((state) => ({ isPlaying: !state.isPlaying })),

  triggerRetryActive: () =>
    set((state) => {
      const activeId = getActiveCharacterId(state);
      const nextFailed = { ...state.failedById };
      const nextLoaded = { ...state.loadedById };
      if (activeId) {
        delete nextFailed[activeId];
        delete nextLoaded[activeId];
      }
      return {
        failedById: nextFailed,
        loadedById: nextLoaded,
        p1Confirmed:
          activeId && state.p1Id === activeId ? false : state.p1Confirmed,
        p2Confirmed:
          activeId && state.p2Id === activeId ? false : state.p2Confirmed,
        preview: {
          ...INITIAL_PREVIEW_METADATA,
          characterId: activeId,
          status: activeId ? 'loading' : 'idle',
        },
        loadProgress: null,
        retrySignal: state.retrySignal + 1,
      };
    }),

  triggerResetCamera: () =>
    set((state) => ({ resetCameraSignal: state.resetCameraSignal + 1 })),
}));
