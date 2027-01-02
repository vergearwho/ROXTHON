export {
  DEFAULT_COMBAT_CONFIG,
  DEFAULT_COMBO_SCALING_START_HIT,
  DEFAULT_COMBO_SCALING_STEP,
  DEFAULT_GET_UP_FRAMES,
  DEFAULT_KNOCKDOWN_FRAMES,
  DEFAULT_MAX_COMBO_COUNTER,
  DEFAULT_MAX_METER,
  DEFAULT_MIN_DAMAGE_SCALING,
  resolveCombatConfig,
} from './constants.ts';
export {
  advanceFighterTimers,
  applyMeterDelta,
  calculateDamageScaling,
  calculateScaledDamage,
  clampHealth,
  clampMeter,
  createInitialFighterAttributes,
  incrementFighterCombo,
  markFighterDefeated,
  resetFighterCombo,
  setFighterInvulnerability,
  toNonNegativeFrames,
  transitionFighter,
} from './combatRules.ts';
export type { FighterTickOutcome } from './combatRules.ts';
export {
  createCombatSimulationDriver,
  createInitialCombatSimulation,
  runCombatSimulationSequence,
  stepCombatSimulation,
} from './combatSimulation.ts';
export type { CombatSimulationDriver } from './combatSimulation.ts';
export {
  ALL_FIGHTER_COMBAT_STATES,
  VALID_FIGHTER_TRANSITIONS,
  canTransitionFighterState,
  deriveMovementState,
  validateFighterInvariants,
} from './fighterStateMachine.ts';
export type {
  TransitionCheckResult,
  TransitionContext,
} from './fighterStateMachine.ts';
export type {
  AddMeterCommand,
  ApplyDamageCommand,
  CombatCommand,
  CombatSimulationConfig,
  CombatSimulationEvent,
  CombatSimulationState,
  FighterActionState,
  FighterCombatAttributes,
  FighterCombatState,
  FighterFacing,
  FighterId,
  FighterMovementState,
  InvulnerabilityKind,
  ResetComboCommand,
  RoundControlInput,
  RoundEndReason,
  RoundLifecycleState,
  RoundWinner,
  SetFacingCommand,
  SetGroundedCommand,
  SetInvulnerabilityCommand,
  SimulationFrameInput,
  SimulationStepResult,
  TransitionCommand,
} from './types.ts';
