/**
 * Foundational simulation boundary types.
 * Combat mechanics, fighter state machines, and hitbox/hurtbox math are
 * intentionally excluded during the infrastructure phase.
 */
export interface SimulationStepContext {
  readonly stepIndex: number;
  readonly fixedDeltaSeconds: number;
}

export interface BoundingVolumeSpec {
  readonly id: string;
  readonly centerX: number;
  readonly centerY: number;
  readonly centerZ: number;
  readonly halfWidth: number;
  readonly halfHeight: number;
  readonly halfDepth: number;
}
