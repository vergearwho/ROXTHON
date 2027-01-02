export type FighterId = 'p1' | 'p2';

export type FighterFacing = 1 | -1; // +1 faces +X (right), -1 faces -X (left)

export type FighterMovementState =
  | 'idle'
  | 'walking'
  | 'running'
  | 'crouching'
  | 'jumping';

export type FighterCombatState =
  | 'Idle'
  | 'Walking'
  | 'Running'
  | 'Crouching'
  | 'Jumping'
  | 'Blocking'
  | 'Attacking'
  | 'Hitstun'
  | 'Knockdown'
  | 'GettingUp'
  | 'Defeated';

export type InvulnerabilityKind = 'none' | 'strike' | 'throw' | 'full';

export type RoundLifecycleState = 'idle' | 'ready' | 'active' | 'finished';

export type RoundEndReason =
  | 'none'
  | 'p1_defeated'
  | 'p2_defeated'
  | 'double_ko'
  | 'time_over';

export type RoundWinner = FighterId | 'draw' | null;

export interface FighterActionState {
  readonly kind: string;
  readonly elapsedFrames: number;
  readonly totalFrames: number;
}

export interface FighterCombatAttributes {
  readonly health: number;
  readonly maxHealth: number;
  readonly meter: number;
  readonly maxMeter: number;
  readonly facing: FighterFacing;
  readonly grounded: boolean;
  readonly movementState: FighterMovementState;
  readonly state: FighterCombatState;
  readonly currentAction: FighterActionState | null;
  readonly hitstunFrames: number;
  readonly blockstunFrames: number;
  readonly invulnerable: boolean;
  readonly invulnerabilityKind: InvulnerabilityKind;
  readonly invulnerabilityFrames: number;
  readonly comboCounter: number;
  readonly damageScaling: number;
  readonly stateElapsedFrames: number;
}

export interface CombatSimulationConfig {
  readonly tickHz: number;
  readonly roundDurationSeconds: number;
  readonly maxHealth: number;
  readonly maxMeter: number;
  readonly minDamageScaling: number;
  readonly comboScalingStep: number;
  readonly comboScalingStartHit: number;
  readonly defaultKnockdownFrames: number;
  readonly defaultGetUpFrames: number;
  readonly maxComboCounter: number;
}

export interface CombatSimulationState {
  readonly frameIndex: number;
  readonly tickHz: number;
  readonly roundNumber: number;
  readonly roundState: RoundLifecycleState;
  readonly roundEndReason: RoundEndReason;
  readonly roundWinner: RoundWinner;
  readonly timerFramesRemaining: number;
  readonly timerFramesMax: number;
  readonly p1: FighterCombatAttributes;
  readonly p2: FighterCombatAttributes;
  readonly config: CombatSimulationConfig;
}

export interface TransitionCommand {
  readonly type: 'transition';
  readonly fighter: FighterId;
  readonly to: FighterCombatState;
  readonly durationFrames?: number | undefined;
  readonly actionKind?: string | undefined;
  readonly invulnerabilityKind?: InvulnerabilityKind | undefined;
}

export interface SetFacingCommand {
  readonly type: 'set_facing';
  readonly fighter: FighterId;
  readonly facing: FighterFacing;
}

export interface SetGroundedCommand {
  readonly type: 'set_grounded';
  readonly fighter: FighterId;
  readonly grounded: boolean;
}

export interface ApplyDamageCommand {
  readonly type: 'apply_damage';
  readonly target: FighterId;
  readonly amount: number;
  readonly hitstunFrames?: number | undefined;
  readonly blockstunFrames?: number | undefined;
  readonly isBlocked?: boolean | undefined;
  readonly useComboScaling?: boolean | undefined;
  readonly attackerMeterGain?: number | undefined;
  readonly defenderMeterGain?: number | undefined;
  readonly knockdownFrames?: number | undefined;
}

export interface AddMeterCommand {
  readonly type: 'add_meter';
  readonly fighter: FighterId;
  readonly amount: number;
}

export interface SetInvulnerabilityCommand {
  readonly type: 'set_invulnerability';
  readonly fighter: FighterId;
  readonly kind: InvulnerabilityKind;
  readonly frames: number;
}

export interface ResetComboCommand {
  readonly type: 'reset_combo';
  readonly fighter: FighterId;
}

export type CombatCommand =
  | TransitionCommand
  | SetFacingCommand
  | SetGroundedCommand
  | ApplyDamageCommand
  | AddMeterCommand
  | SetInvulnerabilityCommand
  | ResetComboCommand;

export type RoundControlInput =
  | 'none'
  | 'mark_ready'
  | 'start_round'
  | 'reset_round';

export interface SimulationFrameInput {
  readonly commands?: readonly CombatCommand[] | undefined;
  readonly roundControl?: RoundControlInput | undefined;
}

export type CombatSimulationEvent =
  | {
      readonly type: 'state_changed';
      readonly frameIndex: number;
      readonly fighter: FighterId;
      readonly from: FighterCombatState;
      readonly to: FighterCombatState;
    }
  | {
      readonly type: 'transition_rejected';
      readonly frameIndex: number;
      readonly fighter: FighterId;
      readonly from: FighterCombatState;
      readonly to: FighterCombatState;
      readonly reason: string;
    }
  | {
      readonly type: 'damage_applied';
      readonly frameIndex: number;
      readonly attacker: FighterId;
      readonly target: FighterId;
      readonly rawAmount: number;
      readonly scaledAmount: number;
      readonly scalingApplied: number;
      readonly remainingHealth: number;
      readonly hitstunFrames: number;
    }
  | {
      readonly type: 'damage_blocked';
      readonly frameIndex: number;
      readonly attacker: FighterId;
      readonly target: FighterId;
      readonly chipDamage: number;
      readonly remainingHealth: number;
      readonly blockstunFrames: number;
    }
  | {
      readonly type: 'damage_ignored';
      readonly frameIndex: number;
      readonly target: FighterId;
      readonly reason: 'invulnerable' | 'defeated' | 'non_positive_damage';
    }
  | {
      readonly type: 'meter_changed';
      readonly frameIndex: number;
      readonly fighter: FighterId;
      readonly previousMeter: number;
      readonly meter: number;
    }
  | {
      readonly type: 'combo_updated';
      readonly frameIndex: number;
      readonly fighter: FighterId;
      readonly comboCounter: number;
      readonly damageScaling: number;
    }
  | {
      readonly type: 'fighter_defeated';
      readonly frameIndex: number;
      readonly fighter: FighterId;
    }
  | {
      readonly type: 'round_ready';
      readonly frameIndex: number;
      readonly roundNumber: number;
    }
  | {
      readonly type: 'round_started';
      readonly frameIndex: number;
      readonly roundNumber: number;
    }
  | {
      readonly type: 'round_finished';
      readonly frameIndex: number;
      readonly roundNumber: number;
      readonly reason: RoundEndReason;
      readonly winner: RoundWinner;
    }
  | {
      readonly type: 'simulation_reset';
      readonly frameIndex: number;
      readonly roundNumber: number;
    };

export interface SimulationStepResult {
  readonly state: CombatSimulationState;
  readonly events: readonly CombatSimulationEvent[];
}
