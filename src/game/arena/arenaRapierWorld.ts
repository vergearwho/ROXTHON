import {
  ARENA_HALF_WIDTH,
  FIGHTER_CROUCH_HEIGHT,
  FIGHTER_RADIUS,
  FIGHTER_STANDING_HEIGHT,
  GRAVITY,
  PLATFORM_HALF_DEPTH,
  PLATFORM_HALF_WIDTH,
  PLATFORM_TOP_Y,
} from './arenaConfig.ts';
import type { MatchSimulationState } from './fighterSimulation.ts';
import { initRapier, type RapierModule } from '@/engine/physics/rapierRuntime.ts';
import type RAPIER from '@dimforge/rapier3d-compat';

export interface ArenaPhysicsWorld {
  readonly syncFromSimulation: (sim: MatchSimulationState, dt: number) => void;
  readonly isFloorGrounded: (x: number, y: number) => boolean;
  readonly dispose: () => void;
}

/**
 * Initializes a lightweight Rapier 3D world containing the temple stone floor,
 * left/right playable boundary walls, and kinematic capsule bodies mirroring
 * both fighters. Keeps WASM resources cleanly disposable on arena unmount.
 */
export async function createArenaPhysicsWorld(): Promise<ArenaPhysicsWorld | null> {
  let rapier: RapierModule;
  try {
    rapier = await initRapier();
  } catch {
    return null;
  }

  const world = new rapier.World({ x: 0, y: GRAVITY, z: 0 });

  // Static stone fighting platform collider with top surface flush at PLATFORM_TOP_Y = 0.
  const floorHalfThickness = 0.5;
  const floorBody = world.createRigidBody(
    rapier.RigidBodyDesc.fixed().setTranslation(
      0,
      PLATFORM_TOP_Y - floorHalfThickness,
      0,
    ),
  );
  world.createCollider(
    rapier.ColliderDesc.cuboid(
      PLATFORM_HALF_WIDTH,
      floorHalfThickness,
      PLATFORM_HALF_DEPTH,
    ),
    floorBody,
  );

  // Invisible boundary wall colliders aligned exactly with visual temple lane boundaries.
  const wallHeight = 5.0;
  const wallHalfThickness = 0.25;
  for (const side of [-1, 1] as const) {
    const wallBody = world.createRigidBody(
      rapier.RigidBodyDesc.fixed().setTranslation(
        side * (ARENA_HALF_WIDTH + wallHalfThickness),
        PLATFORM_TOP_Y + wallHeight * 0.5,
        0,
      ),
    );
    world.createCollider(
      rapier.ColliderDesc.cuboid(wallHalfThickness, wallHeight * 0.5, 2.0),
      wallBody,
    );
  }

  // Kinematic position-based fighter capsule bodies (standby for future Phase 05 spatial queries).
  const standingHalfHeight = Math.max(
    0.2,
    (FIGHTER_STANDING_HEIGHT - FIGHTER_RADIUS * 2) * 0.5,
  );
  const crouchHalfHeight = Math.max(
    0.15,
    (FIGHTER_CROUCH_HEIGHT - FIGHTER_RADIUS * 2) * 0.5,
  );

  const createFighterBody = (x: number) => {
    const body = world.createRigidBody(
      rapier.RigidBodyDesc.kinematicPositionBased().setTranslation(
        x,
        PLATFORM_TOP_Y + standingHalfHeight + FIGHTER_RADIUS,
        0,
      ),
    );
    const collider = world.createCollider(
      rapier.ColliderDesc.capsule(standingHalfHeight, FIGHTER_RADIUS),
      body,
    );
    return { body, collider };
  };

  const p1 = createFighterBody(-2.35);
  const p2 = createFighterBody(2.35);

  const applyBody = (
    target: { body: RAPIER.RigidBody; collider: RAPIER.Collider },
    x: number,
    y: number,
    crouching: boolean,
  ) => {
    const halfH = crouching ? crouchHalfHeight : standingHalfHeight;
    target.collider.setHalfHeight(halfH);
    target.body.setNextKinematicTranslation({
      x,
      y: Math.max(PLATFORM_TOP_Y, y) + halfH + FIGHTER_RADIUS,
      z: 0,
    });
  };

  let disposed = false;

  return {
    syncFromSimulation: (sim, dt) => {
      if (disposed) return;
      applyBody(p1, sim.p1.x, sim.p1.y, sim.p1.crouching);
      applyBody(p2, sim.p2.x, sim.p2.y, sim.p2.crouching);
      world.timestep = Math.max(1 / 240, Math.min(0.05, dt));
      world.step();
    },
    isFloorGrounded: (x, y) => {
      if (disposed) return y <= PLATFORM_TOP_Y + 0.02;
      const ray = new rapier.Ray(
        { x, y: y + 0.25, z: 0 },
        { x: 0, y: -1, z: 0 },
      );
      const hit = world.castRay(ray, 0.35, true, undefined, undefined, undefined, floorBody);
      return hit !== null && hit.timeOfImpact <= 0.27;
    },
    dispose: () => {
      if (disposed) return;
      disposed = true;
      world.free();
    },
  };
}
