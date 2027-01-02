import { DEFAULT_FIXED_TIMESTEP_HZ } from '@/engine/physics/fixedTimestep.ts';
import {
  MAX_HEALTH,
  ROUND_DURATION_SECONDS,
} from '@/game/arena/arenaConfig.ts';
import type { CombatSimulationConfig } from './types.ts';

export const DEFAULT_MAX_METER = 100;
export const DEFAULT_MIN_DAMAGE_SCALING = 0.2;
export const DEFAULT_COMBO_SCALING_STEP = 0.1;
export const DEFAULT_COMBO_SCALING_START_HIT = 2;
export const DEFAULT_KNOCKDOWN_FRAMES = 45;
export const DEFAULT_GET_UP_FRAMES = 24;
export const DEFAULT_MAX_COMBO_COUNTER = 999;

export const DEFAULT_COMBAT_CONFIG: CombatSimulationConfig = Object.freeze({
  tickHz: DEFAULT_FIXED_TIMESTEP_HZ,
  roundDurationSeconds: ROUND_DURATION_SECONDS,
  maxHealth: MAX_HEALTH,
  maxMeter: DEFAULT_MAX_METER,
  minDamageScaling: DEFAULT_MIN_DAMAGE_SCALING,
  comboScalingStep: DEFAULT_COMBO_SCALING_STEP,
  comboScalingStartHit: DEFAULT_COMBO_SCALING_START_HIT,
  defaultKnockdownFrames: DEFAULT_KNOCKDOWN_FRAMES,
  defaultGetUpFrames: DEFAULT_GET_UP_FRAMES,
  maxComboCounter: DEFAULT_MAX_COMBO_COUNTER,
});

export function resolveCombatConfig(
  overrides: Partial<CombatSimulationConfig> = {},
): CombatSimulationConfig {
  const merged: CombatSimulationConfig = {
    tickHz: overrides.tickHz ?? DEFAULT_COMBAT_CONFIG.tickHz,
    roundDurationSeconds:
      overrides.roundDurationSeconds ??
      DEFAULT_COMBAT_CONFIG.roundDurationSeconds,
    maxHealth: overrides.maxHealth ?? DEFAULT_COMBAT_CONFIG.maxHealth,
    maxMeter: overrides.maxMeter ?? DEFAULT_COMBAT_CONFIG.maxMeter,
    minDamageScaling:
      overrides.minDamageScaling ?? DEFAULT_COMBAT_CONFIG.minDamageScaling,
    comboScalingStep:
      overrides.comboScalingStep ?? DEFAULT_COMBAT_CONFIG.comboScalingStep,
    comboScalingStartHit:
      overrides.comboScalingStartHit ??
      DEFAULT_COMBAT_CONFIG.comboScalingStartHit,
    defaultKnockdownFrames:
      overrides.defaultKnockdownFrames ??
      DEFAULT_COMBAT_CONFIG.defaultKnockdownFrames,
    defaultGetUpFrames:
      overrides.defaultGetUpFrames ?? DEFAULT_COMBAT_CONFIG.defaultGetUpFrames,
    maxComboCounter:
      overrides.maxComboCounter ?? DEFAULT_COMBAT_CONFIG.maxComboCounter,
  };

  if (!Number.isInteger(merged.tickHz) || merged.tickHz <= 0) {
    throw new RangeError('tickHz must be a positive integer');
  }
  if (
    !Number.isFinite(merged.roundDurationSeconds) ||
    merged.roundDurationSeconds <= 0
  ) {
    throw new RangeError('roundDurationSeconds must be a positive number');
  }
  if (!Number.isFinite(merged.maxHealth) || merged.maxHealth <= 0) {
    throw new RangeError('maxHealth must be a positive number');
  }
  if (!Number.isFinite(merged.maxMeter) || merged.maxMeter <= 0) {
    throw new RangeError('maxMeter must be a positive number');
  }
  if (
    !Number.isFinite(merged.minDamageScaling) ||
    merged.minDamageScaling <= 0 ||
    merged.minDamageScaling > 1
  ) {
    throw new RangeError('minDamageScaling must be in the range (0, 1]');
  }
  if (!Number.isFinite(merged.comboScalingStep) || merged.comboScalingStep < 0) {
    throw new RangeError('comboScalingStep must be a non-negative number');
  }
  if (
    !Number.isInteger(merged.comboScalingStartHit) ||
    merged.comboScalingStartHit < 1
  ) {
    throw new RangeError('comboScalingStartHit must be an integer >= 1');
  }
  if (
    !Number.isInteger(merged.defaultKnockdownFrames) ||
    merged.defaultKnockdownFrames < 1
  ) {
    throw new RangeError('defaultKnockdownFrames must be an integer >= 1');
  }
  if (
    !Number.isInteger(merged.defaultGetUpFrames) ||
    merged.defaultGetUpFrames < 1
  ) {
    throw new RangeError('defaultGetUpFrames must be an integer >= 1');
  }
  if (
    !Number.isInteger(merged.maxComboCounter) ||
    merged.maxComboCounter < 1
  ) {
    throw new RangeError('maxComboCounter must be an integer >= 1');
  }

  return Object.freeze(merged);
}
