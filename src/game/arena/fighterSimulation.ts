import {
  ARENA_HALF_WIDTH,
  CROUCH_WALK_SPEED,
  FIGHTER_MIN_SEPARATION,
  FIGHTER_RADIUS,
  GRAVITY,
  JUMP_VELOCITY,
  MOVE_SPEED_BACKWARD,
  MOVE_SPEED_FORWARD,
  P1_SPAWN_X,
  P2_SPAWN_X,
  PLATFORM_TOP_Y,
} from './arenaConfig.ts';
import type { FighterAnimState } from './combatClips.ts';

export type FighterFacing = 1 | -1; // +1 faces +X (right), -1 faces -X (left)

export interface FighterInputState {
  readonly left: boolean;
  readonly right: boolean;
  readonly up: boolean;
  readonly down: boolean;
}

export interface FighterBodyState {
  x: number;
  y: number;
  vx: number;
  vy: number;
  facing: FighterFacing;
  grounded: boolean;
  crouching: boolean;
  animState: FighterAnimState;
  prevJumpHeld: boolean;
}

export interface MatchSimulationState {
  p1: FighterBodyState;
  p2: FighterBodyState;
}

export const EMPTY_INPUT: FighterInputState = {
  left: false,
  right: false,
  up: false,
  down: false,
};

export function createInitialFighterBody(
  x: number,
  facing: FighterFacing,
): FighterBodyState {
  return {
    x,
    y: PLATFORM_TOP_Y,
    vx: 0,
    vy: 0,
    facing,
    grounded: true,
    crouching: false,
    animState: 'idle',
    prevJumpHeld: false,
  };
}

export function createInitialMatchSimulation(): MatchSimulationState {
  return {
    p1: createInitialFighterBody(P1_SPAWN_X, 1),
    p2: createInitialFighterBody(P2_SPAWN_X, -1),
  };
}

export function clampToArenaX(x: number): number {
  const limit = ARENA_HALF_WIDTH - FIGHTER_RADIUS;
  return Math.max(-limit, Math.min(limit, x));
}

function stepSingleFighter(
  body: FighterBodyState,
  input: FighterInputState,
  dt: number,
): void {
  const moveDir = (input.right ? 1 : 0) - (input.left ? 1 : 0);
  const jumpPressed = input.up && !body.prevJumpHeld;
  body.prevJumpHeld = input.up;

  if (body.grounded) {
    body.crouching = input.down && !jumpPressed;

    if (jumpPressed) {
      body.vy = JUMP_VELOCITY;
      body.grounded = false;
      body.crouching = false;
      const forwardSpeed =
        moveDir === 0
          ? 0
          : moveDir === body.facing
            ? MOVE_SPEED_FORWARD * 0.92
            : MOVE_SPEED_BACKWARD * 0.88;
      body.vx = moveDir * forwardSpeed;
    } else if (body.crouching) {
      body.vx = moveDir * CROUCH_WALK_SPEED;
    } else if (moveDir !== 0) {
      const speed =
        moveDir === body.facing ? MOVE_SPEED_FORWARD : MOVE_SPEED_BACKWARD;
      body.vx = moveDir * speed;
    } else {
      body.vx = 0;
    }
  } else {
    // Light air steering keeps jumping responsive without floating unrealistically.
    if (moveDir !== 0) {
      const airTarget = moveDir * MOVE_SPEED_FORWARD * 0.72;
      body.vx += (airTarget - body.vx) * Math.min(1, dt * 4.5);
    }
  }

  // Integrate horizontal & vertical kinematics.
  body.x = clampToArenaX(body.x + body.vx * dt);

  if (!body.grounded) {
    body.vy += GRAVITY * dt;
    body.y += body.vy * dt;
    if (body.y <= PLATFORM_TOP_Y) {
      body.y = PLATFORM_TOP_Y;
      body.vy = 0;
      body.grounded = true;
      body.crouching = input.down;
    }
  } else if (body.y < PLATFORM_TOP_Y) {
    body.y = PLATFORM_TOP_Y;
    body.vy = 0;
  }

  // Resolve animation state from physical velocity and ground contact.
  if (!body.grounded) {
    body.animState = 'jump';
  } else if (body.crouching) {
    body.animState = moveDir !== 0 ? 'crouch_walk' : 'crouch';
  } else if (moveDir === 0) {
    body.animState = 'idle';
  } else if (moveDir === body.facing) {
    body.animState = 'walk_forward';
  } else {
    body.animState = 'walk_backward';
  }
}

/**
 * Resolves fighter-vs-fighter horizontal pushbox overlap when both are near
 * the same elevation, respecting the arena boundary walls so neither fighter
 * can be shoved out of bounds.
 */
function resolvePushboxSeparation(
  p1: FighterBodyState,
  p2: FighterBodyState,
): void {
  const verticalOverlap = Math.abs(p1.y - p2.y) < 1.05;
  if (!verticalOverlap) return;

  const dx = p2.x - p1.x;
  const dist = Math.abs(dx);
  if (dist >= FIGHTER_MIN_SEPARATION) return;

  const sign = dx === 0 ? (p1.facing === 1 ? 1 : -1) : dx > 0 ? 1 : -1;
  const pushHalf = (FIGHTER_MIN_SEPARATION - dist) * 0.5;

  let nextP1 = clampToArenaX(p1.x - sign * pushHalf);
  let nextP2 = clampToArenaX(p2.x + sign * pushHalf);

  // If one fighter is pinned at a wall, shift the remaining separation to the other.
  const remaining = FIGHTER_MIN_SEPARATION - Math.abs(nextP2 - nextP1);
  if (remaining > 0.0001) {
    const p1Wall = Math.abs(nextP1 - clampToArenaX(nextP1 - sign * remaining)) < 0.0001;
    if (p1Wall) {
      nextP2 = clampToArenaX(nextP2 + sign * remaining);
    } else {
      nextP1 = clampToArenaX(nextP1 - sign * remaining);
    }
  }

  p1.x = nextP1;
  p2.x = nextP2;
}

/**
 * Keeps grounded fighters continuously facing their opponent (classic 2.5D
 * fighting-game side orientation; allows airborne cross-ups to swap sides upon landing).
 */
function updateOpponentFacing(
  p1: FighterBodyState,
  p2: FighterBodyState,
): void {
  const dx = p2.x - p1.x;
  if (Math.abs(dx) < 0.08) return;
  if (p1.grounded) {
    p1.facing = dx >= 0 ? 1 : -1;
  }
  if (p2.grounded) {
    p2.facing = dx >= 0 ? -1 : 1;
  }
}

/**
 * Advances both fighters by a fixed simulation timestep.
 * No combat damage or hit detection is performed in Phase 04.
 */
export function stepMatchSimulation(
  state: MatchSimulationState,
  p1Input: FighterInputState,
  p2Input: FighterInputState,
  fixedDeltaSeconds: number,
  movementEnabled = true,
): void {
  const safeDt = Math.max(0, Math.min(0.05, fixedDeltaSeconds));
  const effP1 = movementEnabled ? p1Input : EMPTY_INPUT;
  const effP2 = movementEnabled ? p2Input : EMPTY_INPUT;

  stepSingleFighter(state.p1, effP1, safeDt);
  stepSingleFighter(state.p2, effP2, safeDt);
  resolvePushboxSeparation(state.p1, state.p2);
  updateOpponentFacing(state.p1, state.p2);
}

/**
 * Pure helper mapping live keyboard codes + optional touch overrides to
 * independent P1 (WASD) and P2 (Arrow keys) inputs.
 */
export function readFighterInputsFromKeys(
  pressedCodes: ReadonlySet<string>,
  p1Override?: Partial<FighterInputState>,
  p2Override?: Partial<FighterInputState>,
): { p1: FighterInputState; p2: FighterInputState } {
  return {
    p1: {
      left: Boolean(pressedCodes.has('KeyA') || p1Override?.left),
      right: Boolean(pressedCodes.has('KeyD') || p1Override?.right),
      up: Boolean(pressedCodes.has('KeyW') || p1Override?.up),
      down: Boolean(pressedCodes.has('KeyS') || p1Override?.down),
    },
    p2: {
      left: Boolean(pressedCodes.has('ArrowLeft') || p2Override?.left),
      right: Boolean(pressedCodes.has('ArrowRight') || p2Override?.right),
      up: Boolean(pressedCodes.has('ArrowUp') || p2Override?.up),
      down: Boolean(pressedCodes.has('ArrowDown') || p2Override?.down),
    },
  };
}
