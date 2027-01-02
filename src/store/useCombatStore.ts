import { create } from 'zustand';
import {
  INITIAL_ROUND_NUMBER,
  ROUND_DURATION_SECONDS,
} from '@/game/arena/arenaConfig.ts';
import type { ArenaQualityOverride } from '@/game/arena/arenaQuality.ts';
import type { FighterAnimState } from '@/game/arena/combatClips.ts';
import type { FighterFacing } from '@/game/arena/fighterSimulation.ts';
import {
  createInitialCombatSimulation,
  stepCombatSimulation,
  type CombatSimulationEvent,
  type CombatSimulationState,
  type FighterCombatAttributes,
  type FighterCombatState,
  type FighterMovementState,
  type RoundLifecycleState,
  type SimulationFrameInput,
} from '@/game/combat/index.ts';

export type RoundPhase = 'loading' | 'intro' | 'fighting' | 'time_over';

export interface CombatFighterSlot {
  readonly id: string;
  readonly displayName: string;
  readonly shortName: string;
  readonly accentHex: string;
  readonly health: number;
  readonly maxHealth: number;
  readonly meter: number;
  readonly maxMeter: number;
  readonly ready: boolean;
  readonly grounded: boolean;
  readonly crouching: boolean;
  readonly facing: FighterFacing;
  readonly movementState: FighterMovementState;
  readonly combatState: FighterCombatState;
  readonly hitstunFrames: number;
  readonly blockstunFrames: number;
  readonly invulnerable: boolean;
  readonly comboCounter: number;
  readonly damageScaling: number;
  readonly animState: FighterAnimState;
}

export type CombatFighterIdentity = Pick<
  CombatFighterSlot,
  'id' | 'displayName' | 'shortName' | 'accentHex'
>;

export interface CombatState {
  readonly roundNumber: number;
  readonly roundPhase: RoundPhase;
  readonly timerSeconds: number;
  readonly introMessage: string;
  readonly arenaError: string | null;
  readonly resetRoundSignal: number;
  readonly qualityOverride: ArenaQualityOverride;
  readonly p1: CombatFighterSlot | null;
  readonly p2: CombatFighterSlot | null;
  readonly simulation: CombatSimulationState;
  readonly lastCombatEvents: readonly CombatSimulationEvent[];

  readonly initializeMatch: (
    p1: CombatFighterIdentity,
    p2: CombatFighterIdentity,
  ) => void;
  readonly setFightersReady: (p1Ready: boolean, p2Ready: boolean) => void;
  readonly setArenaError: (message: string | null) => void;
  readonly setRoundPhase: (phase: RoundPhase, introMessage?: string) => void;
  readonly setQualityOverride: (override: ArenaQualityOverride) => void;
  readonly tickTimer: (elapsedSeconds: number) => void;
  readonly updateFighterMotion: (
    slot: 'p1' | 'p2',
    snapshot: Pick<CombatFighterSlot, 'grounded' | 'crouching' | 'facing' | 'animState'>,
  ) => void;
  readonly markRoundReady: () => void;
  readonly startCombatRound: () => void;
  readonly stepCombatFrame: (
    input?: SimulationFrameInput,
  ) => readonly CombatSimulationEvent[];
  readonly syncCombatSimulation: (
    simulation: CombatSimulationState,
    events?: readonly CombatSimulationEvent[],
  ) => void;
  readonly resetRound: () => void;
  readonly clearMatch: () => void;
}

function projectFighterAttributes(
  slot: CombatFighterSlot,
  attrs: FighterCombatAttributes,
): CombatFighterSlot {
  return {
    ...slot,
    health: attrs.health,
    maxHealth: attrs.maxHealth,
    meter: attrs.meter,
    maxMeter: attrs.maxMeter,
    grounded: attrs.grounded,
    crouching: attrs.state === 'Crouching',
    facing: attrs.facing,
    movementState: attrs.movementState,
    combatState: attrs.state,
    hitstunFrames: attrs.hitstunFrames,
    blockstunFrames: attrs.blockstunFrames,
    invulnerable: attrs.invulnerable,
    comboCounter: attrs.comboCounter,
    damageScaling: attrs.damageScaling,
  };
}

function deriveRoundPhase(
  roundState: RoundLifecycleState,
  roundEndReason: CombatSimulationState['roundEndReason'],
  fallback: RoundPhase,
): RoundPhase {
  switch (roundState) {
    case 'idle':
      return 'loading';
    case 'ready':
      return 'intro';
    case 'active':
      return 'fighting';
    case 'finished':
      return roundEndReason === 'time_over' ? 'time_over' : fallback;
  }
}

function deriveTimerSeconds(sim: CombatSimulationState): number {
  return Math.max(0, Math.ceil(sim.timerFramesRemaining / sim.tickHz));
}

function buildSlot(
  info: CombatFighterIdentity,
  attrs: FighterCombatAttributes,
): CombatFighterSlot {
  return {
    ...info,
    health: attrs.health,
    maxHealth: attrs.maxHealth,
    meter: attrs.meter,
    maxMeter: attrs.maxMeter,
    ready: false,
    grounded: attrs.grounded,
    crouching: attrs.state === 'Crouching',
    facing: attrs.facing,
    movementState: attrs.movementState,
    combatState: attrs.state,
    hitstunFrames: attrs.hitstunFrames,
    blockstunFrames: attrs.blockstunFrames,
    invulnerable: attrs.invulnerable,
    comboCounter: attrs.comboCounter,
    damageScaling: attrs.damageScaling,
    animState: 'idle',
  };
}

/**
 * Unified combat-state store backing both the Phase 04 arena shell and the
 * Part 02 deterministic combat simulation engine.
 */
export const useCombatStore = create<CombatState>((set, get) => ({
  roundNumber: INITIAL_ROUND_NUMBER,
  roundPhase: 'loading',
  timerSeconds: ROUND_DURATION_SECONDS,
  introMessage: 'Loading Fighters',
  arenaError: null,
  resetRoundSignal: 0,
  qualityOverride: 'AUTO',
  p1: null,
  p2: null,
  simulation: createInitialCombatSimulation(),
  lastCombatEvents: [],

  initializeMatch: (p1Info, p2Info) => {
    const simulation = createInitialCombatSimulation({}, INITIAL_ROUND_NUMBER);
    set({
      roundNumber: INITIAL_ROUND_NUMBER,
      roundPhase: 'loading',
      timerSeconds: ROUND_DURATION_SECONDS,
      introMessage: 'Loading Fighters',
      arenaError: null,
      p1: buildSlot(p1Info, simulation.p1),
      p2: buildSlot(p2Info, simulation.p2),
      simulation,
      lastCombatEvents: [],
    });
  },

  setFightersReady: (p1Ready, p2Ready) =>
    set((state) => ({
      p1: state.p1 ? { ...state.p1, ready: p1Ready } : null,
      p2: state.p2 ? { ...state.p2, ready: p2Ready } : null,
    })),

  setArenaError: (arenaError) =>
    set({
      arenaError,
      introMessage: arenaError ? 'Arena Load Failed' : 'Loading Fighters',
    }),

  setRoundPhase: (roundPhase, introMessage) =>
    set((state) => {
      const nextRoundState: RoundLifecycleState =
        roundPhase === 'loading'
          ? 'idle'
          : roundPhase === 'intro'
            ? 'ready'
            : roundPhase === 'fighting'
              ? 'active'
              : 'finished';
      const nextSimulation: CombatSimulationState =
        state.simulation.roundState === nextRoundState
          ? state.simulation
          : {
              ...state.simulation,
              roundState: nextRoundState,
              roundEndReason:
                roundPhase === 'time_over'
                  ? 'time_over'
                  : state.simulation.roundEndReason,
            };

      return {
        roundPhase,
        simulation: nextSimulation,
        introMessage:
          introMessage ??
          (roundPhase === 'intro'
            ? 'Ready'
            : roundPhase === 'fighting'
              ? 'Fight!'
              : roundPhase === 'time_over'
                ? 'Time Over'
                : state.introMessage),
      };
    }),

  setQualityOverride: (qualityOverride) => set({ qualityOverride }),

  tickTimer: (elapsedSeconds) =>
    set((state) => {
      if (state.roundPhase !== 'fighting' || elapsedSeconds <= 0) {
        return state;
      }
      const nextTimer = Math.max(0, state.timerSeconds - elapsedSeconds);
      const framesToSubtract = Math.round(elapsedSeconds * state.simulation.tickHz);
      const nextTimerFrames = Math.max(
        0,
        state.simulation.timerFramesRemaining - framesToSubtract,
      );
      if (nextTimer === 0) {
        const winner =
          state.simulation.p1.health > state.simulation.p2.health
            ? 'p1'
            : state.simulation.p2.health > state.simulation.p1.health
              ? 'p2'
              : 'draw';
        return {
          timerSeconds: 0,
          roundPhase: 'time_over',
          introMessage: 'Time Over',
          simulation: {
            ...state.simulation,
            timerFramesRemaining: 0,
            roundState: 'finished',
            roundEndReason: 'time_over',
            roundWinner: winner,
          },
        };
      }
      return {
        timerSeconds: nextTimer,
        simulation: {
          ...state.simulation,
          timerFramesRemaining: nextTimerFrames,
        },
      };
    }),

  updateFighterMotion: (slot, snapshot) =>
    set((state) => {
      const current = state[slot];
      if (!current) return state;
      if (
        current.grounded === snapshot.grounded &&
        current.crouching === snapshot.crouching &&
        current.facing === snapshot.facing &&
        current.animState === snapshot.animState
      ) {
        return state;
      }
      return {
        [slot]: {
          ...current,
          ...snapshot,
        },
      };
    }),

  markRoundReady: () => {
    const result = stepCombatSimulation(get().simulation, {
      roundControl: 'mark_ready',
    });
    get().syncCombatSimulation(result.state, result.events);
  },

  startCombatRound: () => {
    const result = stepCombatSimulation(get().simulation, {
      roundControl: 'start_round',
    });
    get().syncCombatSimulation(result.state, result.events);
  },

  stepCombatFrame: (input = {}) => {
    const result = stepCombatSimulation(get().simulation, input);
    get().syncCombatSimulation(result.state, result.events);
    return result.events;
  },

  syncCombatSimulation: (simulation, events = []) =>
    set((state) => {
      const nextRoundPhase = deriveRoundPhase(
        simulation.roundState,
        simulation.roundEndReason,
        state.roundPhase,
      );
      const nextIntroMessage =
        simulation.roundState === 'ready'
          ? 'Ready'
          : simulation.roundState === 'active'
            ? ''
            : simulation.roundEndReason === 'time_over'
              ? 'Time Over'
              : simulation.roundState === 'finished'
                ? 'Round Finished'
                : state.introMessage;

      return {
        roundNumber: simulation.roundNumber,
        roundPhase: nextRoundPhase,
        timerSeconds: deriveTimerSeconds(simulation),
        introMessage: nextIntroMessage,
        simulation,
        lastCombatEvents: events,
        p1: state.p1 ? projectFighterAttributes(state.p1, simulation.p1) : null,
        p2: state.p2 ? projectFighterAttributes(state.p2, simulation.p2) : null,
      };
    }),

  resetRound: () =>
    set((state) => {
      const bothReady = Boolean(state.p1?.ready && state.p2?.ready);
      const freshSimulation = createInitialCombatSimulation(
        state.simulation.config,
        state.roundNumber,
      );
      const simulation: CombatSimulationState = {
        ...freshSimulation,
        frameIndex: state.simulation.frameIndex + 1,
        roundState: bothReady ? 'ready' : 'idle',
      };

      return {
        roundPhase: bothReady ? 'intro' : 'loading',
        timerSeconds: ROUND_DURATION_SECONDS,
        introMessage: bothReady ? 'Ready' : 'Loading Fighters',
        resetRoundSignal: state.resetRoundSignal + 1,
        simulation,
        lastCombatEvents: [],
        p1: state.p1
          ? {
              ...projectFighterAttributes(state.p1, simulation.p1),
              animState: 'idle',
            }
          : null,
        p2: state.p2
          ? {
              ...projectFighterAttributes(state.p2, simulation.p2),
              animState: 'idle',
            }
          : null,
      };
    }),

  clearMatch: () =>
    set({
      roundNumber: INITIAL_ROUND_NUMBER,
      roundPhase: 'loading',
      timerSeconds: ROUND_DURATION_SECONDS,
      introMessage: 'Loading Fighters',
      arenaError: null,
      p1: null,
      p2: null,
      simulation: createInitialCombatSimulation(),
      lastCombatEvents: [],
    }),
}));
