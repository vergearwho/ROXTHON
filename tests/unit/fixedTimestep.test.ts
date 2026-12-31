import { describe, expect, it } from 'vitest';
import {
  DEFAULT_FIXED_TIMESTEP_MS,
  createFixedTimestepRunner,
} from '@/engine/physics/fixedTimestep.ts';

describe('createFixedTimestepRunner', () => {
  it('executes exact fixed steps and preserves remainder', () => {
    const runner = createFixedTimestepRunner({ stepMs: 10 });
    const indices: number[] = [];

    const result = runner.advance(25, (_dt, stepIndex) => {
      indices.push(stepIndex);
    });

    expect(indices).toEqual([0, 1]);
    expect(result.stepsExecuted).toBe(2);
    expect(result.droppedOverflow).toBe(false);
    expect(result.alpha).toBeCloseTo(0.5, 5);
    expect(runner.getState().totalSteps).toBe(2);
    expect(runner.getState().accumulatorMs).toBeCloseTo(5, 5);
  });

  it('clamps large frame deltas to avoid spiral of death', () => {
    const runner = createFixedTimestepRunner({
      stepMs: 10,
      maxFrameDeltaMs: 35,
      maxStepsPerFrame: 10,
    });

    const result = runner.advance(1000, () => {});
    expect(result.clampedDeltaMs).toBe(35);
    expect(result.stepsExecuted).toBe(3);
  });

  it('drops overflow steps when exceeding maxStepsPerFrame', () => {
    const runner = createFixedTimestepRunner({
      stepMs: 10,
      maxFrameDeltaMs: 100,
      maxStepsPerFrame: 4,
    });

    const result = runner.advance(85, () => {});
    expect(result.stepsExecuted).toBe(4);
    expect(result.droppedOverflow).toBe(true);
    expect(runner.getState().accumulatorMs).toBeCloseTo(5, 5);
  });

  it('ignores non-positive or non-finite deltas', () => {
    const runner = createFixedTimestepRunner();
    expect(runner.stepMs).toBeCloseTo(DEFAULT_FIXED_TIMESTEP_MS, 5);

    const neg = runner.advance(-16, () => {});
    const nan = runner.advance(Number.NaN, () => {});
    expect(neg.stepsExecuted).toBe(0);
    expect(nan.stepsExecuted).toBe(0);
    expect(runner.getState().totalSteps).toBe(0);
  });
});
