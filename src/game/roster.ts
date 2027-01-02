import { isManifestEntryLoadable } from '@/engine/assets/characterLoader.ts';
import type { ManifestByCategory } from '@/engine/assets/manifestSchemas.ts';

export { isManifestEntryLoadable };

export const CHARACTERS_MANIFEST_URL =
  '/assets/manifests/characters.manifest.json';

export interface CanonicalFighterMeta {
  readonly displayName: string;
  readonly shortName: string;
  readonly monogram: string;
  readonly accentHex: string;
}

/**
 * Canonical Phase 03 display names mapped directly to the registered manifest IDs.
 * Does not modify any GLB filename or asset manifest record.
 */
export const CANONICAL_FIGHTER_META: Record<string, CanonicalFighterMeta> = {
  chr_bastian_keller_animated: {
    displayName: 'Bastian Keller',
    shortName: 'Bastian',
    monogram: 'BK',
    accentHex: '#c89b47',
  },
  chr_dorje_sherpa_animated: {
    displayName: 'Dorje Sherpa',
    shortName: 'Dorje',
    monogram: 'DS',
    accentHex: '#5fa3c7',
  },
  chr_dragos_ionescu_animated: {
    displayName: 'Dragos Ionescu',
    shortName: 'Dragos',
    monogram: 'DI',
    accentHex: '#c05c4d',
  },
  chr_kinetic_mecha_duelist_haruto_animated: {
    displayName: 'Haruto',
    shortName: 'Haruto',
    monogram: 'HR',
    accentHex: '#4ea8de',
  },
  chr_kwok_wing_leung_animated: {
    displayName: 'Kwok-Wing Leung',
    shortName: 'Kwok-Wing',
    monogram: 'KL',
    accentHex: '#d49a45',
  },
  chr_oddvar_grimkelsson_animated: {
    displayName: 'Oddvar Grimkelsson',
    shortName: 'Oddvar',
    monogram: 'OG',
    accentHex: '#7e9bb8',
  },
  chr_photini_makrides_animated: {
    displayName: 'Photini Makrides',
    shortName: 'Photini',
    monogram: 'PM',
    accentHex: '#b886c9',
  },
  chr_soraia_bento_animated: {
    displayName: 'Soraia Bento',
    shortName: 'Soraia',
    monogram: 'SB',
    accentHex: '#5ab59a',
  },
  chr_soraya_bahrami_animated: {
    displayName: 'Soraya Bahrami',
    shortName: 'Soraya',
    monogram: 'SR',
    accentHex: '#cf748c',
  },
};

export interface RosterFighter {
  readonly id: string;
  readonly slot: number;
  readonly displayName: string;
  readonly shortName: string;
  readonly monogram: string;
  readonly accentHex: string;
  readonly fileName: string;
  readonly assetPath: string;
  readonly fileSizeBytes: number | null;
  readonly boneCount: number | null;
  readonly triangleCount: number | null;
  readonly status: string;
}

export type RosterDirection = 'left' | 'right' | 'up' | 'down';

function fallbackDisplayName(rawName: string): string {
  return rawName
    .replace(/-animated$/i, '')
    .split(/[-_]+/)
    .filter((part) => part.length > 0)
    .map((part) => (part[0] ? part[0].toUpperCase() + part.slice(1) : part))
    .join(' ');
}

function deriveMonogram(displayName: string): string {
  const words = displayName.split(/[\s-]+/).filter(Boolean);
  const first = words[0];
  const last = words[words.length - 1];
  if (first && last && words.length >= 2) {
    return `${first.charAt(0)}${last.charAt(0)}`.toUpperCase();
  }
  return displayName.slice(0, 2).toUpperCase();
}

/**
 * Projects the live characters.manifest.json entries into the ordered 9-slot
 * character-select roster without modifying any original asset metadata.
 */
export function buildRosterFromManifest(
  manifest: ManifestByCategory['characters'],
): RosterFighter[] {
  return [...manifest.entries]
    .sort((a, b) => a.rosterSlot - b.rosterSlot)
    .map((entry) => {
      const meta = CANONICAL_FIGHTER_META[entry.id];
      const displayName = meta?.displayName ?? fallbackDisplayName(entry.name);
      const shortName =
        meta?.shortName ?? displayName.split(' ')[0] ?? displayName;
      const fileName =
        entry.model.primaryAssetPath.split('/').pop() ?? entry.name;

      return {
        id: entry.id,
        slot: entry.rosterSlot,
        displayName,
        shortName,
        monogram: meta?.monogram ?? deriveMonogram(displayName),
        accentHex: meta?.accentHex ?? '#94a3b8',
        fileName,
        assetPath: entry.model.primaryAssetPath,
        fileSizeBytes: entry.fileSizeBytes,
        boneCount: entry.skeleton.boneCount,
        triangleCount: entry.model.triangleCount,
        status: entry.status,
      };
    });
}

/**
 * Loads characters.manifest.json via lightweight startup checks so Zod stays
 * lazy and out of the initial client bundle.
 */
export async function fetchCharactersManifest(
  signal?: AbortSignal,
): Promise<ManifestByCategory['characters']> {
  const init: RequestInit = signal ? { cache: 'no-store', signal } : { cache: 'no-store' };
  const response = await fetch(CHARACTERS_MANIFEST_URL, init);
  if (!response.ok) {
    throw new Error(
      `Failed to load character registry (HTTP ${response.status} ${response.statusText || 'Error'}).`,
    );
  }
  const data = (await response.json()) as Partial<
    ManifestByCategory['characters']
  >;
  if (
    data.category !== 'characters' ||
    !Array.isArray(data.entries) ||
    !Array.isArray(data.rosterSlots)
  ) {
    throw new Error('Character registry manifest has an unexpected structure.');
  }
  return data as ManifestByCategory['characters'];
}

/**
 * Computes the next roster index with wrapping for keyboard grid/row navigation.
 */
export function moveRosterIndex(
  currentIndex: number,
  direction: RosterDirection,
  count: number,
  columns: number,
): number {
  if (count <= 0) return -1;
  const safeCurrent =
    currentIndex >= 0 && currentIndex < count ? currentIndex : 0;
  const safeCols = Math.max(1, Math.min(count, columns));

  if (direction === 'left') {
    return (safeCurrent - 1 + count) % count;
  }
  if (direction === 'right') {
    return (safeCurrent + 1) % count;
  }
  if (direction === 'up') {
    const prev = safeCurrent - safeCols;
    return prev >= 0 ? prev : (safeCurrent + count - safeCols + count) % count;
  }
  const next = safeCurrent + safeCols;
  return next < count ? next : safeCurrent % safeCols;
}

export function formatBytesAsMegabytes(bytes: number | null): string {
  if (bytes === null || !Number.isFinite(bytes) || bytes < 0) return '—';
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function formatSlotNumber(slot: number): string {
  return String(slot).padStart(2, '0');
}
