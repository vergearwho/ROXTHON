export const DEFAULT_FIXED_TIMESTEP_HZ = 60;
export const DEFAULT_FIXED_TIMESTEP_MS = 1000 / DEFAULT_FIXED_TIMESTEP_HZ;
export const DEFAULT_MAX_FRAME_DELTA_MS = 100;
export const DEFAULT_MAX_STEPS_PER_FRAME = 6;

export interface FixedTimestepConfig {
  readonly stepMs?: number;
  readonly maxFrameDeltaMs?: number;
  readonly maxStepsPerFrame?: number;
}

export interface FixedTimestepState {
  accumulatorMs: number;
  totalSteps: number;
  totalElapsedMs: number;
}

export interface FixedTimestepResult {
  readonly stepsExecuted: number;
  readonly alpha: number;
  readonly clampedDeltaMs: number;
  readonly droppedOverflow: boolean;
}

export interface FixedTimestepRunner {
  readonly stepMs: number;
  readonly getState: () => Readonly<FixedTimestepState>;
  readonly reset: () => void;
  readonly advance: (
    rawDeltaMs: number,
    onStep: (fixedDeltaSeconds: number, stepIndex: number) => void,
  ) => FixedTimestepResult;
}

export function createFixedTimestepRunner(
  config: FixedTimestepConfig = {},
): FixedTimestepRunner {
  const stepMs = config.stepMs ?? DEFAULT_FIXED_TIMESTEP_MS;
  const maxFrameDeltaMs =
    config.maxFrameDeltaMs ?? DEFAULT_MAX_FRAME_DELTA_MS;
  const maxStepsPerFrame =
    config.maxStepsPerFrame ?? DEFAULT_MAX_STEPS_PER_FRAME;

  if (!Number.isFinite(stepMs) || stepMs <= 0) {
    throw new RangeError('stepMs must be a positive finite number');
  }
  if (!Number.isFinite(maxFrameDeltaMs) || maxFrameDeltaMs <= 0) {
    throw new RangeError('maxFrameDeltaMs must be a positive finite number');
  }
  if (!Number.isInteger(maxStepsPerFrame) || maxStepsPerFrame < 1) {
    throw new RangeError('maxStepsPerFrame must be an integer >= 1');
  }

  const fixedDeltaSeconds = stepMs / 1000;
  let accumulatorMs = 0;
  let totalSteps = 0;
  let totalElapsedMs = 0;

  return {
    stepMs,
    getState: () => ({
      accumulatorMs,
      totalSteps,
      totalElapsedMs,
    }),
    reset: () => {
      accumulatorMs = 0;
      totalSteps = 0;
      totalElapsedMs = 0;
    },
    advance: (rawDeltaMs, onStep) => {
      const safeRaw = Number.isFinite(rawDeltaMs) && rawDeltaMs > 0 ? rawDeltaMs : 0;
      const clampedDeltaMs = Math.min(safeRaw, maxFrameDeltaMs);
      accumulatorMs += clampedDeltaMs;

      let stepsExecuted = 0;
      while (accumulatorMs >= stepMs && stepsExecuted < maxStepsPerFrame) {
        onStep(fixedDeltaSeconds, totalSteps);
        accumulatorMs -= stepMs;
        totalSteps += 1;
        totalElapsedMs += stepMs;
        stepsExecuted += 1;
      }

      let droppedOverflow = false;
      if (accumulatorMs >= stepMs) {
        accumulatorMs = accumulatorMs % stepMs;
        droppedOverflow = true;
      }

      return {
        stepsExecuted,
        alpha: accumulatorMs / stepMs,
        clampedDeltaMs,
        droppedOverflow,
      };
    },
  };
}
