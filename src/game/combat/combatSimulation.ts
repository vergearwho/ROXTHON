import {
  createFixedTimestepRunner,
  type FixedTimestepConfig,
  type FixedTimestepResult,
} from '@/engine/physics/fixedTimestep.ts';
import {
  advanceFighterTimers,
  applyMeterDelta,
  calculateDamageScaling,
  calculateScaledDamage,
  clampHealth,
  createInitialFighterAttributes,
  incrementFighterCombo,
  markFighterDefeated,
  resetFighterCombo,
  setFighterInvulnerability,
  toNonNegativeFrames,
  transitionFighter,
} from './combatRules.ts';
import { resolveCombatConfig } from './constants.ts';
import { deriveMovementState } from './fighterStateMachine.ts';
import type {
  CombatCommand,
  CombatSimulationConfig,
  CombatSimulationEvent,
  CombatSimulationState,
  FighterCombatAttributes,
  FighterId,
  RoundEndReason,
  RoundWinner,
  SimulationFrameInput,
  SimulationStepResult,
} from './types.ts';

function getOpponentId(id: FighterId): FighterId {
  return id === 'p1' ? 'p2' : 'p1';
}

function getFighter(
  state: CombatSimulationState,
  id: FighterId,
): FighterCombatAttributes {
  return id === 'p1' ? state.p1 : state.p2;
}

function withFighter(
  state: CombatSimulationState,
  id: FighterId,
  fighter: FighterCombatAttributes,
): CombatSimulationState {
  return id === 'p1' ? { ...state, p1: fighter } : { ...state, p2: fighter };
}

/**
 * Creates a fresh deterministic combat simulation state starting in the `idle`
 * round lifecycle phase with full health, zero meter, and opposite facings.
 */
export function createInitialCombatSimulation(
  configOverrides: Partial<CombatSimulationConfig> = {},
  roundNumber = 1,
): CombatSimulationState {
  const config = resolveCombatConfig(configOverrides);
  const safeRoundNumber =
    Number.isInteger(roundNumber) && roundNumber >= 1 ? roundNumber : 1;
  const timerFramesMax = Math.round(config.roundDurationSeconds * config.tickHz);

  return {
    frameIndex: 0,
    tickHz: config.tickHz,
    roundNumber: safeRoundNumber,
    roundState: 'idle',
    roundEndReason: 'none',
    roundWinner: null,
    timerFramesRemaining: timerFramesMax,
    timerFramesMax,
    p1: createInitialFighterAttributes(1, config),
    p2: createInitialFighterAttributes(-1, config),
    config,
  };
}

function applyCommand(
  state: CombatSimulationState,
  command: CombatCommand,
  frameIndex: number,
  events: CombatSimulationEvent[],
): CombatSimulationState {
  switch (command.type) {
    case 'set_facing': {
      const current = getFighter(state, command.fighter);
      if (current.state === 'Defeated' || current.facing === command.facing) {
        return state;
      }
      return withFighter(state, command.fighter, {
        ...current,
        facing: command.facing,
      });
    }

    case 'set_grounded': {
      const current = getFighter(state, command.fighter);
      if (current.state === 'Defeated' || current.grounded === command.grounded) {
        return state;
      }
      const nextState =
        !command.grounded && current.state !== 'Attacking' && current.state !== 'Hitstun'
          ? 'Jumping'
          : command.grounded && current.state === 'Jumping'
            ? 'Idle'
            : current.state;
      const updated: FighterCombatAttributes = {
        ...current,
        grounded: command.grounded,
        state: nextState,
        movementState: deriveMovementState(nextState, command.grounded),
        stateElapsedFrames:
          nextState !== current.state ? 0 : current.stateElapsedFrames,
      };
      if (nextState !== current.state) {
        events.push({
          type: 'state_changed',
          frameIndex,
          fighter: command.fighter,
          from: current.state,
          to: nextState,
        });
      }
      return withFighter(state, command.fighter, updated);
    }

    case 'set_invulnerability': {
      const current = getFighter(state, command.fighter);
      if (current.state === 'Defeated') {
        return state;
      }
      const updated = setFighterInvulnerability(
        current,
        command.kind,
        command.frames,
      );
      return withFighter(state, command.fighter, updated);
    }

    case 'add_meter': {
      const current = getFighter(state, command.fighter);
      const updated = applyMeterDelta(current, command.amount);
      if (updated.meter !== current.meter) {
        events.push({
          type: 'meter_changed',
          frameIndex,
          fighter: command.fighter,
          previousMeter: current.meter,
          meter: updated.meter,
        });
      }
      return withFighter(state, command.fighter, updated);
    }

    case 'reset_combo': {
      const current = getFighter(state, command.fighter);
      const updated = resetFighterCombo(current);
      if (updated !== current) {
        events.push({
          type: 'combo_updated',
          frameIndex,
          fighter: command.fighter,
          comboCounter: 0,
          damageScaling: 1,
        });
      }
      return withFighter(state, command.fighter, updated);
    }

    case 'transition': {
      const current = getFighter(state, command.fighter);
      const result = transitionFighter(current, command.to, state.config, {
        durationFrames: command.durationFrames,
        actionKind: command.actionKind,
        invulnerabilityKind: command.invulnerabilityKind,
      });
      if (result.rejectedReason !== null) {
        events.push({
          type: 'transition_rejected',
          frameIndex,
          fighter: command.fighter,
          from: current.state,
          to: command.to,
          reason: result.rejectedReason,
        });
        return state;
      }
      if (result.changed) {
        events.push({
          type: 'state_changed',
          frameIndex,
          fighter: command.fighter,
          from: current.state,
          to: command.to,
        });
      }
      return withFighter(state, command.fighter, result.fighter);
    }

    case 'apply_damage': {
      const attackerId = getOpponentId(command.target);
      const targetBefore = getFighter(state, command.target);
      const attackerBefore = getFighter(state, attackerId);

      if (targetBefore.state === 'Defeated') {
        events.push({
          type: 'damage_ignored',
          frameIndex,
          target: command.target,
          reason: 'defeated',
        });
        return state;
      }
      if (targetBefore.invulnerable) {
        events.push({
          type: 'damage_ignored',
          frameIndex,
          target: command.target,
          reason: 'invulnerable',
        });
        return state;
      }
      if (!Number.isFinite(command.amount) || command.amount <= 0) {
        events.push({
          type: 'damage_ignored',
          frameIndex,
          target: command.target,
          reason: 'non_positive_damage',
        });
        return state;
      }

      const isBlocked =
        command.isBlocked ?? targetBefore.state === 'Blocking';

      let nextTarget: FighterCombatAttributes;
      let nextAttacker = attackerBefore;

      if (isBlocked) {
        const chipDamage = Math.floor(command.amount);
        const nextHealth = clampHealth(
          targetBefore.health - chipDamage,
          targetBefore.maxHealth,
        );
        const blockstunFrames = toNonNegativeFrames(command.blockstunFrames);
        nextTarget = {
          ...targetBefore,
          health: nextHealth,
          blockstunFrames: Math.max(targetBefore.blockstunFrames, blockstunFrames),
        };
        events.push({
          type: 'damage_blocked',
          frameIndex,
          attacker: attackerId,
          target: command.target,
          chipDamage,
          remainingHealth: nextHealth,
          blockstunFrames: nextTarget.blockstunFrames,
        });
      } else {
        const useScaling = command.useComboScaling ?? true;
        const scalingApplied = useScaling
          ? calculateDamageScaling(attackerBefore.comboCounter + 1, state.config)
          : 1;
        const scaledAmount = calculateScaledDamage(
          command.amount,
          scalingApplied,
        );
        const nextHealth = clampHealth(
          targetBefore.health - scaledAmount,
          targetBefore.maxHealth,
        );
        const hitstunFrames = toNonNegativeFrames(command.hitstunFrames);

        nextAttacker = incrementFighterCombo(attackerBefore, state.config);
        events.push({
          type: 'combo_updated',
          frameIndex,
          fighter: attackerId,
          comboCounter: nextAttacker.comboCounter,
          damageScaling: nextAttacker.damageScaling,
        });

        nextTarget = {
          ...targetBefore,
          health: nextHealth,
        };

        if (nextHealth === 0) {
          nextTarget = markFighterDefeated(nextTarget, state.config);
          events.push({
            type: 'damage_applied',
            frameIndex,
            attacker: attackerId,
            target: command.target,
            rawAmount: command.amount,
            scaledAmount,
            scalingApplied,
            remainingHealth: 0,
            hitstunFrames: 0,
          });
          events.push({
            type: 'state_changed',
            frameIndex,
            fighter: command.target,
            from: targetBefore.state,
            to: 'Defeated',
          });
          events.push({
            type: 'fighter_defeated',
            frameIndex,
            fighter: command.target,
          });
        } else {
          const knockdownFrames = toNonNegativeFrames(command.knockdownFrames);
          if (knockdownFrames > 0) {
            const kdRes = transitionFighter(
              nextTarget,
              'Knockdown',
              state.config,
              { durationFrames: knockdownFrames },
            );
            nextTarget = kdRes.fighter;
            if (kdRes.changed) {
              events.push({
                type: 'state_changed',
                frameIndex,
                fighter: command.target,
                from: targetBefore.state,
                to: 'Knockdown',
              });
            }
          } else if (hitstunFrames > 0) {
            const stunRes = transitionFighter(
              nextTarget,
              'Hitstun',
              state.config,
              { durationFrames: hitstunFrames },
            );
            nextTarget = stunRes.fighter;
            if (stunRes.changed) {
              events.push({
                type: 'state_changed',
                frameIndex,
                fighter: command.target,
                from: targetBefore.state,
                to: 'Hitstun',
              });
            }
          }

          events.push({
            type: 'damage_applied',
            frameIndex,
            attacker: attackerId,
            target: command.target,
            rawAmount: command.amount,
            scaledAmount,
            scalingApplied,
            remainingHealth: nextTarget.health,
            hitstunFrames: nextTarget.hitstunFrames,
          });
        }
      }

      // If chip damage depleted target health to 0, mark defeated cleanly.
      if (isBlocked && nextTarget.health === 0) {
        nextTarget = markFighterDefeated(nextTarget, state.config);
        events.push({
          type: 'state_changed',
          frameIndex,
          fighter: command.target,
          from: targetBefore.state,
          to: 'Defeated',
        });
        events.push({
          type: 'fighter_defeated',
          frameIndex,
          fighter: command.target,
        });
      }

      if (command.attackerMeterGain !== undefined && command.attackerMeterGain !== 0) {
        const before = nextAttacker.meter;
        nextAttacker = applyMeterDelta(nextAttacker, command.attackerMeterGain);
        if (nextAttacker.meter !== before) {
          events.push({
            type: 'meter_changed',
            frameIndex,
            fighter: attackerId,
            previousMeter: before,
            meter: nextAttacker.meter,
          });
        }
      }

      if (command.defenderMeterGain !== undefined && command.defenderMeterGain !== 0) {
        const before = nextTarget.meter;
        nextTarget = applyMeterDelta(nextTarget, command.defenderMeterGain);
        if (nextTarget.meter !== before) {
          events.push({
            type: 'meter_changed',
            frameIndex,
            fighter: command.target,
            previousMeter: before,
            meter: nextTarget.meter,
          });
        }
      }

      let nextState = withFighter(state, command.target, nextTarget);
      nextState = withFighter(nextState, attackerId, nextAttacker);
      return nextState;
    }
  }
}

function resolveRoundOutcome(state: CombatSimulationState): {
  reason: RoundEndReason;
  winner: RoundWinner;
} | null {
  const p1Defeated = state.p1.state === 'Defeated';
  const p2Defeated = state.p2.state === 'Defeated';

  if (p1Defeated && p2Defeated) {
    return { reason: 'double_ko', winner: 'draw' };
  }
  if (p1Defeated) {
    return { reason: 'p1_defeated', winner: 'p2' };
  }
  if (p2Defeated) {
    return { reason: 'p2_defeated', winner: 'p1' };
  }
  if (state.timerFramesRemaining <= 0) {
    if (state.p1.health > state.p2.health) {
      return { reason: 'time_over', winner: 'p1' };
    }
    if (state.p2.health > state.p1.health) {
      return { reason: 'time_over', winner: 'p2' };
    }
    return { reason: 'time_over', winner: 'draw' };
  }
  return null;
}

/**
 * Advances the deterministic combat simulation by exactly ONE fixed frame.
 *
 * Explicit update ordering:
 * 1. Round lifecycle control (`reset_round`, `mark_ready`, `start_round`).
 * 2. Active-round commands applied in exact input order.
 * 3. Fighter frame timers & automatic transitions (recovery, knockdown -> wakeup).
 * 4. Round timer decrement & defeat / time-over resolution.
 */
export function stepCombatSimulation(
  currentState: CombatSimulationState,
  input: SimulationFrameInput = {},
): SimulationStepResult {
  const events: CombatSimulationEvent[] = [];
  const nextFrameIndex = currentState.frameIndex + 1;
  let state: CombatSimulationState = {
    ...currentState,
    frameIndex: nextFrameIndex,
  };

  // 1. Round lifecycle control
  const control = input.roundControl ?? 'none';
  if (control === 'reset_round') {
    const nextRoundNumber =
      currentState.roundState === 'finished'
        ? currentState.roundNumber + 1
        : currentState.roundNumber;
    const fresh = createInitialCombatSimulation(
      currentState.config,
      nextRoundNumber,
    );
    state = {
      ...fresh,
      frameIndex: nextFrameIndex,
      roundState: 'ready',
    };
    events.push({
      type: 'simulation_reset',
      frameIndex: nextFrameIndex,
      roundNumber: state.roundNumber,
    });
    events.push({
      type: 'round_ready',
      frameIndex: nextFrameIndex,
      roundNumber: state.roundNumber,
    });
    return { state, events };
  }

  if (control === 'mark_ready' && state.roundState === 'idle') {
    state = {
      ...state,
      roundState: 'ready',
    };
    events.push({
      type: 'round_ready',
      frameIndex: nextFrameIndex,
      roundNumber: state.roundNumber,
    });
  } else if (control === 'start_round' && state.roundState === 'ready') {
    state = {
      ...state,
      roundState: 'active',
    };
    events.push({
      type: 'round_started',
      frameIndex: nextFrameIndex,
      roundNumber: state.roundNumber,
    });
  }

  // 2. Apply frame commands in deterministic order only while round is active.
  if (state.roundState === 'active' && input.commands) {
    for (const command of input.commands) {
      state = applyCommand(state, command, nextFrameIndex, events);
    }
  }

  // 3. Advance per-fighter timers and automatic transitions during active/finished rounds.
  if (state.roundState === 'active' || state.roundState === 'finished') {
    const p1Tick = advanceFighterTimers(state.p1, state.config);
    const p2Tick = advanceFighterTimers(state.p2, state.config);

    let nextP1 = p1Tick.fighter;
    let nextP2 = p2Tick.fighter;

    if (p1Tick.previousState !== nextP1.state) {
      events.push({
        type: 'state_changed',
        frameIndex: nextFrameIndex,
        fighter: 'p1',
        from: p1Tick.previousState,
        to: nextP1.state,
      });
    }
    if (p2Tick.previousState !== nextP2.state) {
      events.push({
        type: 'state_changed',
        frameIndex: nextFrameIndex,
        fighter: 'p2',
        from: p2Tick.previousState,
        to: nextP2.state,
      });
    }

    // When a defender finishes recovering from stun/wakeup, end the attacker's combo.
    if (p1Tick.exitedStunOrWakeup) {
      const resetP2 = resetFighterCombo(nextP2);
      if (resetP2 !== nextP2) {
        nextP2 = resetP2;
        events.push({
          type: 'combo_updated',
          frameIndex: nextFrameIndex,
          fighter: 'p2',
          comboCounter: 0,
          damageScaling: 1,
        });
      }
    }
    if (p2Tick.exitedStunOrWakeup) {
      const resetP1 = resetFighterCombo(nextP1);
      if (resetP1 !== nextP1) {
        nextP1 = resetP1;
        events.push({
          type: 'combo_updated',
          frameIndex: nextFrameIndex,
          fighter: 'p1',
          comboCounter: 0,
          damageScaling: 1,
        });
      }
    }

    state = {
      ...state,
      p1: nextP1,
      p2: nextP2,
    };
  }

  // 4. Decrement integer round timer and check defeat / time-over conditions.
  if (state.roundState === 'active') {
    const nextTimer = Math.max(0, state.timerFramesRemaining - 1);
    state = {
      ...state,
      timerFramesRemaining: nextTimer,
    };

    const outcome = resolveRoundOutcome(state);
    if (outcome !== null) {
      state = {
        ...state,
        roundState: 'finished',
        roundEndReason: outcome.reason,
        roundWinner: outcome.winner,
      };
      events.push({
        type: 'round_finished',
        frameIndex: nextFrameIndex,
        roundNumber: state.roundNumber,
        reason: outcome.reason,
        winner: outcome.winner,
      });
    }
  }

  return { state, events };
}

/**
 * Pure deterministic replay runner: processes an ordered sequence of frame
 * inputs and returns the final state plus all emitted events.
 */
export function runCombatSimulationSequence(
  initialState: CombatSimulationState,
  frames: readonly SimulationFrameInput[],
): SimulationStepResult {
  let state = initialState;
  const events: CombatSimulationEvent[] = [];

  for (const frame of frames) {
    const step = stepCombatSimulation(state, frame);
    state = step.state;
    for (const evt of step.events) {
      events.push(evt);
    }
  }

  return { state, events };
}

export interface CombatSimulationDriver {
  readonly getState: () => CombatSimulationState;
  readonly reset: (nextState?: CombatSimulationState) => void;
  readonly advance: (
    rawDeltaMs: number,
    getFrameInput: (stepIndex: number) => SimulationFrameInput,
  ) => {
    readonly timing: FixedTimestepResult;
    readonly state: CombatSimulationState;
    readonly events: readonly CombatSimulationEvent[];
  };
}

/**
 * Integrates the pure combat simulation with the existing fixed-timestep runner
 * (no setTimeout, no setInterval, completely decoupled from rendering FPS).
 */
export function createCombatSimulationDriver(
  initialState: CombatSimulationState = createInitialCombatSimulation(),
  timestepOverrides: Omit<FixedTimestepConfig, 'stepMs'> = {},
): CombatSimulationDriver {
  let state = initialState;
  const runner = createFixedTimestepRunner({
    ...timestepOverrides,
    stepMs: 1000 / initialState.tickHz,
  });

  return {
    getState: () => state,
    reset: (nextState) => {
      state = nextState ?? createInitialCombatSimulation(state.config);
      runner.reset();
    },
    advance: (rawDeltaMs, getFrameInput) => {
      const events: CombatSimulationEvent[] = [];
      const timing = runner.advance(rawDeltaMs, (_fixedDt, stepIndex) => {
        const result = stepCombatSimulation(state, getFrameInput(stepIndex));
        state = result.state;
        for (const evt of result.events) {
          events.push(evt);
        }
      });
      return { timing, state, events };
    },
  };
}
