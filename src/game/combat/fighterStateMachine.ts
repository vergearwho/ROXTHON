import type {
  FighterCombatAttributes,
  FighterCombatState,
  FighterMovementState,
} from './types.ts';

export const ALL_FIGHTER_COMBAT_STATES: readonly FighterCombatState[] = [
  'Idle',
  'Walking',
  'Running',
  'Crouching',
  'Jumping',
  'Blocking',
  'Attacking',
  'Hitstun',
  'Knockdown',
  'GettingUp',
  'Defeated',
];

const GROUND_ONLY_STATES: ReadonlySet<FighterCombatState> = new Set([
  'Idle',
  'Walking',
  'Running',
  'Crouching',
  'Blocking',
  'Knockdown',
  'GettingUp',
]);

/**
 * Explicit legal transition graph preventing contradictory fighter states:
 * - Defeated is terminal until an explicit round reset.
 * - Knockdown must recover through GettingUp before returning to Idle/combat.
 * - Hitstun cannot cancel straight into Attacking, Blocking, or locomotion.
 * - GettingUp can only finish into Idle (or suffer defeat if rules force 0 HP).
 */
export const VALID_FIGHTER_TRANSITIONS: Readonly<
  Record<FighterCombatState, readonly FighterCombatState[]>
> = {
  Idle: [
    'Walking',
    'Running',
    'Crouching',
    'Jumping',
    'Blocking',
    'Attacking',
    'Hitstun',
    'Knockdown',
    'Defeated',
  ],
  Walking: [
    'Idle',
    'Running',
    'Crouching',
    'Jumping',
    'Blocking',
    'Attacking',
    'Hitstun',
    'Knockdown',
    'Defeated',
  ],
  Running: [
    'Idle',
    'Walking',
    'Crouching',
    'Jumping',
    'Blocking',
    'Attacking',
    'Hitstun',
    'Knockdown',
    'Defeated',
  ],
  Crouching: [
    'Idle',
    'Walking',
    'Jumping',
    'Blocking',
    'Attacking',
    'Hitstun',
    'Knockdown',
    'Defeated',
  ],
  Jumping: [
    'Idle',
    'Attacking',
    'Hitstun',
    'Knockdown',
    'Defeated',
  ],
  Blocking: [
    'Idle',
    'Crouching',
    'Walking',
    'Hitstun',
    'Knockdown',
    'Defeated',
  ],
  Attacking: [
    'Idle',
    'Jumping',
    'Hitstun',
    'Knockdown',
    'Defeated',
  ],
  Hitstun: [
    'Idle',
    'Jumping',
    'Hitstun',
    'Knockdown',
    'Defeated',
  ],
  Knockdown: [
    'GettingUp',
    'Defeated',
  ],
  GettingUp: [
    'Idle',
    'Defeated',
  ],
  Defeated: [],
};

export interface TransitionCheckResult {
  readonly allowed: boolean;
  readonly reason: string | null;
}

export interface TransitionContext {
  readonly grounded: boolean;
  readonly health: number;
}

/**
 * Validates whether a fighter may legally transition from `from` to `to`
 * given current ground contact and remaining health.
 */
export function canTransitionFighterState(
  from: FighterCombatState,
  to: FighterCombatState,
  context: TransitionContext,
): TransitionCheckResult {
  if (from === 'Defeated') {
    return {
      allowed: false,
      reason: 'Defeated fighters cannot transition until the round resets.',
    };
  }

  if (to === 'Defeated' && context.health > 0) {
    return {
      allowed: false,
      reason: 'Cannot transition to Defeated while health is above 0.',
    };
  }

  if (context.health <= 0 && to !== 'Defeated') {
    return {
      allowed: false,
      reason: 'Fighters with 0 health may only enter the Defeated state.',
    };
  }

  if (from === to) {
    if (to === 'Hitstun') {
      return { allowed: true, reason: null };
    }
    return {
      allowed: false,
      reason: `Fighter is already in state "${from}".`,
    };
  }

  if (!context.grounded && GROUND_ONLY_STATES.has(to)) {
    return {
      allowed: false,
      reason: `Cannot enter ground-only state "${to}" while airborne.`,
    };
  }

  if (context.grounded && to === 'Jumping' && from === 'Blocking') {
    return {
      allowed: false,
      reason: 'Cannot jump directly out of Blocking without returning to Idle.',
    };
  }

  const allowedTargets = VALID_FIGHTER_TRANSITIONS[from];
  if (!allowedTargets.includes(to)) {
    return {
      allowed: false,
      reason: `Illegal state transition from "${from}" to "${to}".`,
    };
  }

  return { allowed: true, reason: null };
}

/**
 * Keeps fighter movementState consistent with the primary combat state
 * and grounded status so contradictory combinations never occur.
 */
export function deriveMovementState(
  state: FighterCombatState,
  grounded: boolean,
): FighterMovementState {
  if (!grounded) {
    return 'jumping';
  }
  switch (state) {
    case 'Walking':
      return 'walking';
    case 'Running':
      return 'running';
    case 'Crouching':
      return 'crouching';
    case 'Jumping':
      return 'jumping';
    case 'Idle':
    case 'Blocking':
    case 'Attacking':
    case 'Hitstun':
    case 'Knockdown':
    case 'GettingUp':
    case 'Defeated':
    default:
      return 'idle';
  }
}

/**
 * Returns an array of invariant violations for testing and safety verification.
 * An empty array indicates a completely valid, non-contradictory fighter snapshot.
 */
export function validateFighterInvariants(
  fighter: FighterCombatAttributes,
  minDamageScaling = 0.2,
): string[] {
  const issues: string[] = [];

  if (!Number.isFinite(fighter.maxHealth) || fighter.maxHealth <= 0) {
    issues.push('maxHealth must be a positive finite number.');
  }
  if (
    !Number.isFinite(fighter.health) ||
    fighter.health < 0 ||
    fighter.health > fighter.maxHealth
  ) {
    issues.push('health must be finite and within [0, maxHealth].');
  }
  if (!Number.isFinite(fighter.maxMeter) || fighter.maxMeter <= 0) {
    issues.push('maxMeter must be a positive finite number.');
  }
  if (
    !Number.isFinite(fighter.meter) ||
    fighter.meter < 0 ||
    fighter.meter > fighter.maxMeter
  ) {
    issues.push('meter must be finite and within [0, maxMeter].');
  }
  if (fighter.facing !== 1 && fighter.facing !== -1) {
    issues.push('facing must be 1 or -1.');
  }
  if (!Number.isInteger(fighter.hitstunFrames) || fighter.hitstunFrames < 0) {
    issues.push('hitstunFrames must be a non-negative integer.');
  }
  if (!Number.isInteger(fighter.blockstunFrames) || fighter.blockstunFrames < 0) {
    issues.push('blockstunFrames must be a non-negative integer.');
  }
  if (
    !Number.isInteger(fighter.invulnerabilityFrames) ||
    fighter.invulnerabilityFrames < 0
  ) {
    issues.push('invulnerabilityFrames must be a non-negative integer.');
  }
  if (
    !Number.isInteger(fighter.stateElapsedFrames) ||
    fighter.stateElapsedFrames < 0
  ) {
    issues.push('stateElapsedFrames must be a non-negative integer.');
  }
  if (!Number.isInteger(fighter.comboCounter) || fighter.comboCounter < 0) {
    issues.push('comboCounter must be a non-negative integer.');
  }
  if (
    !Number.isFinite(fighter.damageScaling) ||
    fighter.damageScaling < minDamageScaling - 0.0001 ||
    fighter.damageScaling > 1.0001
  ) {
    issues.push(
      `damageScaling must be within [${minDamageScaling}, 1].`,
    );
  }
  if (fighter.health === 0 && fighter.state !== 'Defeated') {
    issues.push('Fighter with 0 health must be in Defeated state.');
  }
  if (fighter.state === 'Defeated' && fighter.health > 0) {
    issues.push('Fighter in Defeated state must have 0 health.');
  }
  if (fighter.invulnerable && fighter.invulnerabilityKind === 'none') {
    issues.push('invulnerable cannot be true when invulnerabilityKind is "none".');
  }
  if (!fighter.invulnerable && fighter.invulnerabilityKind !== 'none') {
    issues.push('invulnerabilityKind must be "none" when invulnerable is false.');
  }
  if (!fighter.grounded && GROUND_ONLY_STATES.has(fighter.state)) {
    issues.push(`Airborne fighter cannot be in ground-only state "${fighter.state}".`);
  }
  const expectedMovement = deriveMovementState(fighter.state, fighter.grounded);
  if (fighter.movementState !== expectedMovement) {
    issues.push(
      `movementState "${fighter.movementState}" contradicts state "${fighter.state}" (grounded=${String(fighter.grounded)}, expected "${expectedMovement}").`,
    );
  }
  if (fighter.currentAction !== null) {
    if (
      !Number.isInteger(fighter.currentAction.elapsedFrames) ||
      fighter.currentAction.elapsedFrames < 0 ||
      !Number.isInteger(fighter.currentAction.totalFrames) ||
      fighter.currentAction.totalFrames < 1 ||
      fighter.currentAction.elapsedFrames > fighter.currentAction.totalFrames
    ) {
      issues.push('currentAction frame counters are out of bounds.');
    }
  }

  return issues;
}
