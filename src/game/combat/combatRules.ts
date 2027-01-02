import {
  canTransitionFighterState,
  deriveMovementState,
} from './fighterStateMachine.ts';
import type {
  CombatSimulationConfig,
  FighterActionState,
  FighterCombatAttributes,
  FighterCombatState,
  FighterFacing,
  InvulnerabilityKind,
} from './types.ts';

/**
 * Clamps a numeric health value into [0, maxHealth].
 * Non-finite inputs safely resolve to 0 to prevent NaN corruption.
 */
export function clampHealth(value: number, maxHealth: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.max(0, Math.min(maxHealth, value));
}

/**
 * Clamps a numeric meter value into [0, maxMeter].
 * Non-finite inputs safely resolve to 0 to prevent NaN corruption.
 */
export function clampMeter(value: number, maxMeter: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.max(0, Math.min(maxMeter, value));
}

/**
 * Converts a frame count input into a non-negative integer safely.
 */
export function toNonNegativeFrames(value: number | undefined): number {
  if (value === undefined || !Number.isFinite(value) || value <= 0) {
    return 0;
  }
  return Math.floor(value);
}

/**
 * Computes deterministic damage scaling for the next hit given the attacker's
 * current combo count. Rounded to 4 decimal places to avoid float drift.
 */
export function calculateDamageScaling(
  comboCounter: number,
  config: CombatSimulationConfig,
): number {
  const safeCount =
    Number.isFinite(comboCounter) && comboCounter > 0
      ? Math.floor(comboCounter)
      : 0;
  const steps = Math.max(0, safeCount - (config.comboScalingStartHit - 1));
  const raw = 1 - steps * config.comboScalingStep;
  const clamped = Math.max(config.minDamageScaling, Math.min(1, raw));
  return Math.round(clamped * 10000) / 10000;
}

/**
 * Applies damage scaling deterministically. Positive base damage always deals
 * at least 1 damage unless zero/negative damage was passed.
 */
export function calculateScaledDamage(
  baseDamage: number,
  scalingFactor: number,
): number {
  if (!Number.isFinite(baseDamage) || baseDamage <= 0) {
    return 0;
  }
  const safeScaling = Number.isFinite(scalingFactor)
    ? Math.max(0, Math.min(1, scalingFactor))
    : 1;
  return Math.max(1, Math.round(baseDamage * safeScaling));
}

/**
 * Creates a clean, invariant-valid fighter combat attribute record.
 */
export function createInitialFighterAttributes(
  facing: FighterFacing,
  config: CombatSimulationConfig,
): FighterCombatAttributes {
  return {
    health: config.maxHealth,
    maxHealth: config.maxHealth,
    meter: 0,
    maxMeter: config.maxMeter,
    facing,
    grounded: true,
    movementState: 'idle',
    state: 'Idle',
    currentAction: null,
    hitstunFrames: 0,
    blockstunFrames: 0,
    invulnerable: false,
    invulnerabilityKind: 'none',
    invulnerabilityFrames: 0,
    comboCounter: 0,
    damageScaling: 1,
    stateElapsedFrames: 0,
  };
}

/**
 * Updates fighter meter strictly inside [0, maxMeter].
 */
export function applyMeterDelta(
  fighter: FighterCombatAttributes,
  delta: number,
): FighterCombatAttributes {
  if (!Number.isFinite(delta) || delta === 0) {
    return fighter;
  }
  const nextMeter = clampMeter(fighter.meter + delta, fighter.maxMeter);
  if (nextMeter === fighter.meter) {
    return fighter;
  }
  return {
    ...fighter,
    meter: nextMeter,
  };
}

/**
 * Updates fighter invulnerability status with guaranteed consistency between
 * `invulnerable`, `invulnerabilityKind`, and `invulnerabilityFrames`.
 */
export function setFighterInvulnerability(
  fighter: FighterCombatAttributes,
  kind: InvulnerabilityKind,
  frames: number,
): FighterCombatAttributes {
  const safeFrames = toNonNegativeFrames(frames);
  if (kind === 'none' || safeFrames === 0) {
    if (
      !fighter.invulnerable &&
      fighter.invulnerabilityKind === 'none' &&
      fighter.invulnerabilityFrames === 0
    ) {
      return fighter;
    }
    return {
      ...fighter,
      invulnerable: false,
      invulnerabilityKind: 'none',
      invulnerabilityFrames: 0,
    };
  }
  return {
    ...fighter,
    invulnerable: true,
    invulnerabilityKind: kind,
    invulnerabilityFrames: safeFrames,
  };
}

/**
 * Resets a fighter's active combo counter and restores unscaled damage multiplier.
 */
export function resetFighterCombo(
  fighter: FighterCombatAttributes,
): FighterCombatAttributes {
  if (fighter.comboCounter === 0 && fighter.damageScaling === 1) {
    return fighter;
  }
  return {
    ...fighter,
    comboCounter: 0,
    damageScaling: 1,
  };
}

/**
 * Increments a fighter's combo counter (capped at maxComboCounter) and updates
 * the scaling factor that will govern the next hit in the sequence.
 */
export function incrementFighterCombo(
  fighter: FighterCombatAttributes,
  config: CombatSimulationConfig,
): FighterCombatAttributes {
  const nextCombo = Math.min(config.maxComboCounter, fighter.comboCounter + 1);
  const nextScaling = calculateDamageScaling(nextCombo, config);
  return {
    ...fighter,
    comboCounter: nextCombo,
    damageScaling: nextScaling,
  };
}

/**
 * Applies a validated state transition onto a fighter record while keeping
 * movementState, action timers, stun timers, and invulnerability consistent.
 */
export function transitionFighter(
  fighter: FighterCombatAttributes,
  to: FighterCombatState,
  config: CombatSimulationConfig,
  options: {
    durationFrames?: number | undefined;
    actionKind?: string | undefined;
    invulnerabilityKind?: InvulnerabilityKind | undefined;
  } = {},
): {
  readonly fighter: FighterCombatAttributes;
  readonly changed: boolean;
  readonly rejectedReason: string | null;
} {
  const check = canTransitionFighterState(fighter.state, to, {
    grounded: fighter.grounded,
    health: fighter.health,
  });
  if (!check.allowed) {
    return {
      fighter,
      changed: false,
      rejectedReason: check.reason,
    };
  }

  let nextAction: FighterActionState | null = null;
  let nextHitstun: number;
  let nextBlockstun: number;
  let nextGrounded = fighter.grounded;
  let invulnKind: InvulnerabilityKind = fighter.invulnerabilityKind;
  let invulnFrames = fighter.invulnerabilityFrames;

  const duration = toNonNegativeFrames(options.durationFrames);

  if (to === 'Jumping') {
    nextGrounded = false;
  }

  if (to === 'Attacking') {
    const totalFrames = Math.max(1, duration || 1);
    nextAction = {
      kind: options.actionKind ?? 'generic_action',
      elapsedFrames: 0,
      totalFrames,
    };
    nextHitstun = 0;
    nextBlockstun = 0;
  } else if (to === 'Hitstun') {
    nextHitstun = Math.max(1, duration || 1);
    nextBlockstun = 0;
  } else if (to === 'Blocking') {
    nextBlockstun = duration;
    nextHitstun = 0;
  } else if (to === 'Knockdown') {
    const totalFrames = Math.max(1, duration || config.defaultKnockdownFrames);
    nextAction = {
      kind: 'knockdown',
      elapsedFrames: 0,
      totalFrames,
    };
    nextHitstun = 0;
    nextBlockstun = 0;
    nextGrounded = true;
    invulnKind = options.invulnerabilityKind ?? 'strike';
    invulnFrames = totalFrames;
  } else if (to === 'GettingUp') {
    const totalFrames = Math.max(1, duration || config.defaultGetUpFrames);
    nextAction = {
      kind: 'getting_up',
      elapsedFrames: 0,
      totalFrames,
    };
    nextHitstun = 0;
    nextBlockstun = 0;
    nextGrounded = true;
    invulnKind = options.invulnerabilityKind ?? 'full';
    invulnFrames = totalFrames;
  } else if (to === 'Defeated') {
    nextHitstun = 0;
    nextBlockstun = 0;
    invulnKind = 'none';
    invulnFrames = 0;
  } else {
    nextHitstun = 0;
    nextBlockstun = 0;
  }

  const nextStateElapsed =
    fighter.state === to && to === 'Hitstun' ? fighter.stateElapsedFrames : 0;

  let next: FighterCombatAttributes = {
    ...fighter,
    state: to,
    grounded: nextGrounded,
    movementState: deriveMovementState(to, nextGrounded),
    currentAction: nextAction,
    hitstunFrames: nextHitstun,
    blockstunFrames: nextBlockstun,
    stateElapsedFrames: nextStateElapsed,
  };

  if (
    to === 'Knockdown' ||
    to === 'GettingUp' ||
    to === 'Defeated' ||
    options.invulnerabilityKind !== undefined
  ) {
    next = setFighterInvulnerability(next, invulnKind, invulnFrames);
  }

  return {
    fighter: next,
    changed: fighter.state !== to,
    rejectedReason: null,
  };
}

/**
 * Transitions a fighter immediately to Defeated with health pinned to 0.
 */
export function markFighterDefeated(
  fighter: FighterCombatAttributes,
  config: CombatSimulationConfig,
): FighterCombatAttributes {
  const zeroed: FighterCombatAttributes = {
    ...fighter,
    health: 0,
  };
  if (fighter.state === 'Defeated') {
    return setFighterInvulnerability(
      {
        ...zeroed,
        currentAction: null,
        hitstunFrames: 0,
        blockstunFrames: 0,
      },
      'none',
      0,
    );
  }
  const result = transitionFighter(zeroed, 'Defeated', config);
  return result.fighter;
}

export interface FighterTickOutcome {
  readonly fighter: FighterCombatAttributes;
  readonly previousState: FighterCombatState;
  readonly exitedStunOrWakeup: boolean;
}

/**
 * Advances frame-based timers and handles automatic lifecycle transitions
 * (Attacking completion, Hitstun recovery, Knockdown -> GettingUp -> Idle).
 * Blocking persists after blockstunFrames reaches 0 until released.
 */
export function advanceFighterTimers(
  fighter: FighterCombatAttributes,
  config: CombatSimulationConfig,
): FighterTickOutcome {
  const previousState = fighter.state;

  if (fighter.state === 'Defeated') {
    return {
      fighter: {
        ...fighter,
        stateElapsedFrames: fighter.stateElapsedFrames + 1,
      },
      previousState,
      exitedStunOrWakeup: false,
    };
  }

  let nextHitstun = Math.max(0, fighter.hitstunFrames - 1);
  let nextBlockstun = Math.max(0, fighter.blockstunFrames - 1);
  let nextInvulnFrames = Math.max(0, fighter.invulnerabilityFrames - 1);
  let nextInvulnerable = fighter.invulnerable && nextInvulnFrames > 0;
  let nextInvulnKind: InvulnerabilityKind = nextInvulnerable
    ? fighter.invulnerabilityKind
    : 'none';

  let nextAction: FighterActionState | null = fighter.currentAction
    ? {
        ...fighter.currentAction,
        elapsedFrames: Math.min(
          fighter.currentAction.totalFrames,
          fighter.currentAction.elapsedFrames + 1,
        ),
      }
    : null;

  let nextState: FighterCombatState = fighter.state;
  let nextStateElapsed = fighter.stateElapsedFrames + 1;
  let exitedStunOrWakeup = false;

  if (fighter.state === 'Hitstun' && nextHitstun === 0) {
    nextState = fighter.grounded ? 'Idle' : 'Jumping';
    nextAction = null;
    nextStateElapsed = 0;
    exitedStunOrWakeup = true;
  } else if (
    fighter.state === 'Knockdown' &&
    nextAction !== null &&
    nextAction.elapsedFrames >= nextAction.totalFrames
  ) {
    const getUpFrames = config.defaultGetUpFrames;
    nextState = 'GettingUp';
    nextAction = {
      kind: 'getting_up',
      elapsedFrames: 0,
      totalFrames: getUpFrames,
    };
    nextInvulnerable = true;
    nextInvulnKind = 'full';
    nextInvulnFrames = getUpFrames;
    nextHitstun = 0;
    nextBlockstun = 0;
    nextStateElapsed = 0;
  } else if (
    fighter.state === 'GettingUp' &&
    nextAction !== null &&
    nextAction.elapsedFrames >= nextAction.totalFrames
  ) {
    nextState = 'Idle';
    nextAction = null;
    nextInvulnerable = false;
    nextInvulnKind = 'none';
    nextInvulnFrames = 0;
    nextStateElapsed = 0;
    exitedStunOrWakeup = true;
  } else if (
    fighter.state === 'Attacking' &&
    nextAction !== null &&
    nextAction.elapsedFrames >= nextAction.totalFrames
  ) {
    nextState = fighter.grounded ? 'Idle' : 'Jumping';
    nextAction = null;
    nextStateElapsed = 0;
  }

  return {
    fighter: {
      ...fighter,
      state: nextState,
      movementState: deriveMovementState(nextState, fighter.grounded),
      currentAction: nextAction,
      hitstunFrames: nextHitstun,
      blockstunFrames: nextBlockstun,
      invulnerable: nextInvulnerable,
      invulnerabilityKind: nextInvulnKind,
      invulnerabilityFrames: nextInvulnFrames,
      stateElapsedFrames: nextStateElapsed,
    },
    previousState,
    exitedStunOrWakeup,
  };
}
