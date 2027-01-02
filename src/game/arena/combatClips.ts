export type FighterAnimState =
  | 'idle'
  | 'walk_forward'
  | 'walk_backward'
  | 'jump'
  | 'crouch'
  | 'crouch_walk';

export interface CombatClipSet {
  readonly idle: string | null;
  readonly walkForward: string | null;
  readonly walkBackward: string | null;
  readonly jump: string | null;
  readonly crouch: string | null;
}

// Verified clip names actually present in all 9 canonical ROXTHON GLB files.
const COMBAT_IDLE_PRIORITY: readonly string[] = [
  'fight_idle',
  'boxing_stance',
  'breathing_idle',
  'standing_idle',
  'neutral_idle',
];

const WALK_FORWARD_PRIORITY: readonly string[] = [
  'standard_walk',
  'slow_run',
  'standard_run',
  'sneak_walk',
];

const WALK_BACKWARD_PRIORITY: readonly string[] = [
  'walk_backward',
  'run_backward',
  'standard_walk',
];

const JUMP_PRIORITY: readonly string[] = [
  'falling_idle',
  'jump',
  'running_jump',
];

const CROUCH_PRIORITY: readonly string[] = [
  'sneak_walk',
  'blocking',
  'fight_idle',
];

function findFirstMatch(
  availableNames: Set<string>,
  priority: readonly string[],
  fallback: string | null,
): string | null {
  for (const name of priority) {
    if (availableNames.has(name)) {
      return name;
    }
  }
  return fallback;
}

/**
 * Resolves the real embedded animation clips available on a loaded GLB model
 * without ever inventing missing clip names.
 */
export function resolveCombatClipSet(
  clipNames: readonly string[],
): CombatClipSet {
  const available = new Set(clipNames);
  const firstClip = clipNames[0] ?? null;
  const idle = findFirstMatch(available, COMBAT_IDLE_PRIORITY, firstClip);
  const walkForward = findFirstMatch(available, WALK_FORWARD_PRIORITY, idle);
  const walkBackward = findFirstMatch(
    available,
    WALK_BACKWARD_PRIORITY,
    walkForward,
  );
  const jump = findFirstMatch(available, JUMP_PRIORITY, idle);
  const crouch = findFirstMatch(available, CROUCH_PRIORITY, idle);

  return {
    idle,
    walkForward,
    walkBackward,
    jump,
    crouch,
  };
}

export function getClipForAnimState(
  clipSet: CombatClipSet,
  state: FighterAnimState,
): string | null {
  switch (state) {
    case 'walk_forward':
      return clipSet.walkForward ?? clipSet.idle;
    case 'walk_backward':
      return clipSet.walkBackward ?? clipSet.walkForward ?? clipSet.idle;
    case 'jump':
      return clipSet.jump ?? clipSet.idle;
    case 'crouch':
    case 'crouch_walk':
      return clipSet.crouch ?? clipSet.idle;
    case 'idle':
    default:
      return clipSet.idle;
  }
}

/**
 * Playback timeScale keeps stationary crouch locked on a low crouched stance
 * from sneak_walk while crouched movement cycles slowly.
 */
export function getPlaybackRateForAnimState(state: FighterAnimState): number {
  switch (state) {
    case 'crouch':
      return 0.08;
    case 'crouch_walk':
      return 0.85;
    case 'walk_forward':
      return 1.18;
    case 'walk_backward':
      return 1.1;
    case 'jump':
      return 1.0;
    case 'idle':
    default:
      return 1.0;
  }
}
