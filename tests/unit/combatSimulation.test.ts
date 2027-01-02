import { describe, expect, it } from 'vitest';
import {
  ALL_FIGHTER_COMBAT_STATES,
  DEFAULT_COMBAT_CONFIG,
  DEFAULT_GET_UP_FRAMES,
  DEFAULT_KNOCKDOWN_FRAMES,
  DEFAULT_MAX_METER,
  DEFAULT_MIN_DAMAGE_SCALING,
  calculateDamageScaling,
  calculateScaledDamage,
  canTransitionFighterState,
  clampHealth,
  clampMeter,
  createCombatSimulationDriver,
  createInitialCombatSimulation,
  runCombatSimulationSequence,
  stepCombatSimulation,
  validateFighterInvariants,
  type CombatSimulationState,
  type SimulationFrameInput,
} from '@/game/combat/index.ts';
import { useCombatStore } from '@/store/useCombatStore.ts';

function startActiveSimulation(
  overrides = {},
): CombatSimulationState {
  const initial = createInitialCombatSimulation(overrides);
  const ready = stepCombatSimulation(initial, { roundControl: 'mark_ready' });
  const active = stepCombatSimulation(ready.state, { roundControl: 'start_round' });
  return active.state;
}

describe('Part 02 fighter state machine & invariants', () => {
  it('supports all 11 canonical fighter states with valid initial invariants', () => {
    expect(ALL_FIGHTER_COMBAT_STATES).toEqual([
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
    ]);

    const sim = createInitialCombatSimulation();
    expect(sim.roundState).toBe('idle');
    expect(sim.roundNumber).toBe(1);
    expect(sim.frameIndex).toBe(0);
    expect(sim.p1.facing).toBe(1);
    expect(sim.p2.facing).toBe(-1);
    expect(sim.p1.meter).toBe(0);
    expect(sim.p1.maxMeter).toBe(DEFAULT_MAX_METER);
    expect(sim.p1.damageScaling).toBe(1);
    expect(sim.p1.comboCounter).toBe(0);
    expect(validateFighterInvariants(sim.p1)).toEqual([]);
    expect(validateFighterInvariants(sim.p2)).toEqual([]);
  });

  it('allows valid combat transitions and blocks contradictory transitions', () => {
    expect(
      canTransitionFighterState('Idle', 'Attacking', { grounded: true, health: 100 }).allowed,
    ).toBe(true);
    expect(
      canTransitionFighterState('Knockdown', 'GettingUp', { grounded: true, health: 50 }).allowed,
    ).toBe(true);
    expect(
      canTransitionFighterState('GettingUp', 'Idle', { grounded: true, health: 50 }).allowed,
    ).toBe(true);
    expect(
      canTransitionFighterState('Hitstun', 'Hitstun', { grounded: true, health: 40 }).allowed,
    ).toBe(true);

    // Contradictory transitions must be rejected.
    expect(
      canTransitionFighterState('Defeated', 'Idle', { grounded: true, health: 0 }).allowed,
    ).toBe(false);
    expect(
      canTransitionFighterState('Knockdown', 'Attacking', { grounded: true, health: 40 }).allowed,
    ).toBe(false);
    expect(
      canTransitionFighterState('Knockdown', 'Blocking', { grounded: true, health: 40 }).allowed,
    ).toBe(false);
    expect(
      canTransitionFighterState('Hitstun', 'Attacking', { grounded: true, health: 40 }).allowed,
    ).toBe(false);
    expect(
      canTransitionFighterState('Hitstun', 'Blocking', { grounded: true, health: 40 }).allowed,
    ).toBe(false);
    expect(
      canTransitionFighterState('Jumping', 'Crouching', { grounded: false, health: 100 }).allowed,
    ).toBe(false);
    expect(
      canTransitionFighterState('Jumping', 'Blocking', { grounded: false, health: 100 }).allowed,
    ).toBe(false);
    expect(
      canTransitionFighterState('Idle', 'Defeated', { grounded: true, health: 20 }).allowed,
    ).toBe(false);
    expect(
      canTransitionFighterState('Idle', 'Attacking', { grounded: true, health: 0 }).allowed,
    ).toBe(false);
  });

  it('clamps health, meter, and damage scaling safely against invalid values', () => {
    expect(clampHealth(-50, 100)).toBe(0);
    expect(clampHealth(250, 100)).toBe(100);
    expect(clampHealth(Number.NaN, 100)).toBe(0);
    expect(clampHealth(Number.POSITIVE_INFINITY, 100)).toBe(0);

    expect(clampMeter(-10, 100)).toBe(0);
    expect(clampMeter(999, 100)).toBe(100);
    expect(clampMeter(Number.NaN, 100)).toBe(0);

    expect(calculateDamageScaling(1, DEFAULT_COMBAT_CONFIG)).toBe(1);
    expect(calculateDamageScaling(2, DEFAULT_COMBAT_CONFIG)).toBe(0.9);
    expect(calculateDamageScaling(5, DEFAULT_COMBAT_CONFIG)).toBe(0.6);
    expect(calculateDamageScaling(20, DEFAULT_COMBAT_CONFIG)).toBe(
      DEFAULT_MIN_DAMAGE_SCALING,
    );
    expect(calculateScaledDamage(0, 1)).toBe(0);
    expect(calculateScaledDamage(-15, 1)).toBe(0);
    expect(calculateScaledDamage(10, 0.9)).toBe(9);
  });

  it('rejects illegal transition commands cleanly and emits transition_rejected', () => {
    const active = startActiveSimulation();
    const res = stepCombatSimulation(active, {
      commands: [
        { type: 'set_grounded', fighter: 'p1', grounded: false },
        { type: 'transition', fighter: 'p1', to: 'Crouching' },
      ],
    });
    expect(res.state.p1.state).toBe('Jumping');
    expect(res.state.p1.movementState).toBe('jumping');
    expect(
      res.events.some((e) => e.type === 'transition_rejected' && e.fighter === 'p1'),
    ).toBe(true);
    expect(validateFighterInvariants(res.state.p1)).toEqual([]);
  });
});

describe('Part 02 combat rules: health, meter, stun, combo, knockdown & defeat', () => {
  it('reduces health, scales combo damage monotonically, and resets combo on stun recovery', () => {
    let sim = startActiveSimulation();

    // Hit 1: 10 raw * 1.0 = 10 dmg, hitstun 4 frames, attacker gains 12 meter.
    let step = stepCombatSimulation(sim, {
      commands: [
        {
          type: 'apply_damage',
          target: 'p2',
          amount: 10,
          hitstunFrames: 4,
          attackerMeterGain: 12,
          defenderMeterGain: 5,
        },
      ],
    });
    sim = step.state;
    expect(sim.p2.health).toBe(90);
    expect(sim.p2.state).toBe('Hitstun');
    expect(sim.p2.hitstunFrames).toBe(3); // 4 set, then ticked down 1 frame
    expect(sim.p1.comboCounter).toBe(1);
    expect(sim.p1.meter).toBe(12);
    expect(sim.p2.meter).toBe(5);

    // Hit 2 while still in Hitstun: 10 raw * 0.9 = 9 dmg.
    step = stepCombatSimulation(sim, {
      commands: [
        {
          type: 'apply_damage',
          target: 'p2',
          amount: 10,
          hitstunFrames: 3,
          attackerMeterGain: 12,
        },
      ],
    });
    sim = step.state;
    expect(sim.p2.health).toBe(81);
    expect(sim.p1.comboCounter).toBe(2);
    expect(sim.p1.damageScaling).toBe(0.9);
    expect(sim.p1.meter).toBe(24);
    expect(validateFighterInvariants(sim.p1)).toEqual([]);
    expect(validateFighterInvariants(sim.p2)).toEqual([]);

    // Advance 2 frames to finish remaining hitstun -> auto-recover to Idle and reset P1 combo.
    sim = stepCombatSimulation(sim).state;
    expect(sim.p2.state).toBe('Hitstun');
    expect(sim.p2.hitstunFrames).toBe(1);

    sim = stepCombatSimulation(sim).state;
    expect(sim.p2.state).toBe('Idle');
    expect(sim.p2.hitstunFrames).toBe(0);
    expect(sim.p1.comboCounter).toBe(0);
    expect(sim.p1.damageScaling).toBe(1);
  });

  it('handles blocking chip damage and blockstun without breaking Blocking state', () => {
    let sim = startActiveSimulation();
    sim = stepCombatSimulation(sim, {
      commands: [{ type: 'transition', fighter: 'p2', to: 'Blocking' }],
    }).state;
    expect(sim.p2.state).toBe('Blocking');

    const step = stepCombatSimulation(sim, {
      commands: [
        {
          type: 'apply_damage',
          target: 'p2',
          amount: 3,
          blockstunFrames: 2,
          defenderMeterGain: 6,
        },
      ],
    });
    sim = step.state;
    expect(sim.p2.health).toBe(97);
    expect(sim.p2.state).toBe('Blocking');
    expect(sim.p2.blockstunFrames).toBe(1);
    expect(sim.p2.meter).toBe(6);
    expect(sim.p1.comboCounter).toBe(0);
    expect(step.events.some((e) => e.type === 'damage_blocked')).toBe(true);

    // Blockstun expires, yet fighter remains in Blocking until released.
    sim = stepCombatSimulation(sim).state;
    expect(sim.p2.blockstunFrames).toBe(0);
    expect(sim.p2.state).toBe('Blocking');
  });

  it('clamps meter to [0, maxMeter] and rejects invulnerable damage', () => {
    let sim = startActiveSimulation();
    sim = stepCombatSimulation(sim, {
      commands: [
        { type: 'add_meter', fighter: 'p1', amount: 150 },
        { type: 'add_meter', fighter: 'p2', amount: -25 },
        { type: 'set_invulnerability', fighter: 'p2', kind: 'full', frames: 3 },
      ],
    }).state;

    expect(sim.p1.meter).toBe(DEFAULT_MAX_METER);
    expect(sim.p2.meter).toBe(0);
    expect(sim.p2.invulnerable).toBe(true);

    const step = stepCombatSimulation(sim, {
      commands: [{ type: 'apply_damage', target: 'p2', amount: 40 }],
    });
    expect(step.state.p2.health).toBe(100);
    expect(
      step.events.some(
        (e) => e.type === 'damage_ignored' && e.reason === 'invulnerable',
      ),
    ).toBe(true);
  });

  it('transitions cleanly through Knockdown -> GettingUp -> Idle with wakeup invulnerability', () => {
    let sim = startActiveSimulation();
    sim = stepCombatSimulation(sim, {
      commands: [
        {
          type: 'apply_damage',
          target: 'p2',
          amount: 15,
          knockdownFrames: DEFAULT_KNOCKDOWN_FRAMES,
        },
      ],
    }).state;
    expect(sim.p2.state).toBe('Knockdown');
    expect(sim.p2.invulnerable).toBe(true);
    expect(sim.p2.currentAction?.elapsedFrames).toBe(1);

    // Run remaining knockdown frames (total DEFAULT_KNOCKDOWN_FRAMES).
    for (let i = 1; i < DEFAULT_KNOCKDOWN_FRAMES; i += 1) {
      sim = stepCombatSimulation(sim).state;
    }
    expect(sim.p2.state).toBe('GettingUp');
    expect(sim.p2.invulnerable).toBe(true);
    expect(sim.p2.invulnerabilityKind).toBe('full');

    // Run remaining get-up frames.
    for (let i = 0; i < DEFAULT_GET_UP_FRAMES; i += 1) {
      sim = stepCombatSimulation(sim).state;
    }
    expect(sim.p2.state).toBe('Idle');
    expect(sim.p2.invulnerable).toBe(false);
    expect(sim.p2.invulnerabilityKind).toBe('none');
    expect(sim.p2.currentAction).toBeNull();
    expect(validateFighterInvariants(sim.p2)).toEqual([]);
  });

  it('detects defeat, prevents negative health, handles double KO, and ignores commands after round end', () => {
    const active = startActiveSimulation();
    const koStep = stepCombatSimulation(active, {
      commands: [
        { type: 'apply_damage', target: 'p2', amount: 250, useComboScaling: false },
      ],
    });
    expect(koStep.state.p2.health).toBe(0);
    expect(koStep.state.p2.state).toBe('Defeated');
    expect(koStep.state.roundState).toBe('finished');
    expect(koStep.state.roundEndReason).toBe('p2_defeated');
    expect(koStep.state.roundWinner).toBe('p1');
    expect(
      koStep.events.some(
        (e) => e.type === 'fighter_defeated' && e.fighter === 'p2',
      ),
    ).toBe(true);
    expect(validateFighterInvariants(koStep.state.p2)).toEqual([]);

    // Post-finish commands must not alter defeated state.
    const postKo = stepCombatSimulation(koStep.state, {
      commands: [{ type: 'transition', fighter: 'p2', to: 'Idle' }],
    });
    expect(postKo.state.p2.state).toBe('Defeated');
    expect(postKo.state.p2.health).toBe(0);

    // Double KO in the same simulation frame resolves to draw.
    const doubleKo = stepCombatSimulation(active, {
      commands: [
        { type: 'apply_damage', target: 'p1', amount: 120, useComboScaling: false },
        { type: 'apply_damage', target: 'p2', amount: 120, useComboScaling: false },
      ],
    });
    expect(doubleKo.state.roundState).toBe('finished');
    expect(doubleKo.state.roundEndReason).toBe('double_ko');
    expect(doubleKo.state.roundWinner).toBe('draw');

    // Reset advances round number after a finished round.
    const nextRound = stepCombatSimulation(koStep.state, {
      roundControl: 'reset_round',
    });
    expect(nextRound.state.roundNumber).toBe(2);
    expect(nextRound.state.roundState).toBe('ready');
    expect(nextRound.state.p1.health).toBe(100);
    expect(nextRound.state.p2.health).toBe(100);
    expect(nextRound.state.p2.state).toBe('Idle');
  });

  it('resolves time_over winner strictly from remaining health and integer timer frames', () => {
    let sim = startActiveSimulation({ tickHz: 60, roundDurationSeconds: 1 });
    sim = stepCombatSimulation(sim, {
      commands: [
        { type: 'apply_damage', target: 'p2', amount: 15, useComboScaling: false },
      ],
    }).state;

    for (let i = 0; i < 60; i += 1) {
      if (sim.roundState === 'finished') break;
      sim = stepCombatSimulation(sim).state;
    }

    expect(sim.timerFramesRemaining).toBe(0);
    expect(sim.roundState).toBe('finished');
    expect(sim.roundEndReason).toBe('time_over');
    expect(sim.roundWinner).toBe('p1');
  });
});

describe('Part 02 determinism & fixed-timestep integration', () => {
  const inputTape: readonly SimulationFrameInput[] = [
    { roundControl: 'mark_ready' },
    { roundControl: 'start_round' },
    { commands: [{ type: 'transition', fighter: 'p1', to: 'Attacking', durationFrames: 4, actionKind: 'light' }] },
    { commands: [{ type: 'apply_damage', target: 'p2', amount: 12, hitstunFrames: 6, attackerMeterGain: 15 }] },
    {},
    { commands: [{ type: 'apply_damage', target: 'p2', amount: 12, hitstunFrames: 5, attackerMeterGain: 15 }] },
    { commands: [{ type: 'transition', fighter: 'p2', to: 'Blocking' }] }, // rejected while in hitstun
    {},
    {},
    {},
    {},
    {},
    { commands: [{ type: 'transition', fighter: 'p2', to: 'Blocking' }] },
    { commands: [{ type: 'apply_damage', target: 'p2', amount: 2, blockstunFrames: 2, defenderMeterGain: 5 }] },
    {},
    {},
  ];

  it('produces bit-identical final state and events for identical input sequences', () => {
    const runA = runCombatSimulationSequence(
      createInitialCombatSimulation(),
      inputTape,
    );
    const runB = runCombatSimulationSequence(
      createInitialCombatSimulation(),
      inputTape,
    );
    expect(runA).toEqual(runB);
    expect(validateFighterInvariants(runA.state.p1)).toEqual([]);
    expect(validateFighterInvariants(runA.state.p2)).toEqual([]);
  });

  it('produces identical simulation state regardless of variable render frame deltas', () => {
    const totalMs = inputTape.length * (1000 / 60) + 0.01;
    const drive = (deltasMs: readonly number[]) => {
      const driver = createCombatSimulationDriver();
      for (const dt of deltasMs) {
        driver.advance(dt, (stepIndex) => inputTape[stepIndex] ?? {});
      }
      return driver.getState();
    };

    const steady60 = drive(
      Array.from({ length: inputTape.length }, () => 1000 / 60 + 0.001),
    );
    const jitteredDeltas: number[] = [];
    let elapsed = 0;
    const pattern = [12, 29, 7, 41, 19, 33, 8];
    let idx = 0;
    while (elapsed < totalMs) {
      const next = Math.min(pattern[idx % pattern.length] ?? 16, totalMs - elapsed);
      jitteredDeltas.push(next);
      elapsed += next;
      idx += 1;
    }
    const jittered = drive(jitteredDeltas);

    expect(jittered).toEqual(steady60);
    expect(jittered.frameIndex).toBe(inputTape.length);
  });
});

describe('Part 02 useCombatStore integration', () => {
  it('delegates combat simulation updates through the existing Zustand store without duplicating state', () => {
    const store = useCombatStore.getState();
    store.initializeMatch(
      {
        id: 'chr_bastian_keller_animated',
        displayName: 'Bastian Keller',
        shortName: 'Bastian',
        accentHex: '#f59e0b',
      },
      {
        id: 'chr_dorje_sherpa_animated',
        displayName: 'Dorje Sherpa',
        shortName: 'Dorje',
        accentHex: '#38bdf8',
      },
    );
    store.setFightersReady(true, true);
    store.markRoundReady();
    expect(useCombatStore.getState().simulation.roundState).toBe('ready');
    expect(useCombatStore.getState().roundPhase).toBe('intro');

    store.startCombatRound();
    expect(useCombatStore.getState().simulation.roundState).toBe('active');
    expect(useCombatStore.getState().roundPhase).toBe('fighting');

    const events = store.stepCombatFrame({
      commands: [
        {
          type: 'apply_damage',
          target: 'p2',
          amount: 20,
          hitstunFrames: 5,
          attackerMeterGain: 18,
        },
      ],
    });
    expect(events.some((e) => e.type === 'damage_applied')).toBe(true);

    const after = useCombatStore.getState();
    expect(after.p1?.meter).toBe(18);
    expect(after.p1?.comboCounter).toBe(1);
    expect(after.p2?.health).toBe(80);
    expect(after.p2?.combatState).toBe('Hitstun');
    expect(after.lastCombatEvents).toEqual(events);

    store.resetRound();
    const resetState = useCombatStore.getState();
    expect(resetState.p1?.meter).toBe(0);
    expect(resetState.p2?.health).toBe(100);
    expect(resetState.p2?.combatState).toBe('Idle');
    expect(resetState.simulation.roundState).toBe('ready');
  });
});
