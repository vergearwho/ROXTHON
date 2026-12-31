export type InputDeviceKind = 'keyboard' | 'gamepad' | 'touch';

export interface DirectionalVector {
  readonly x: number;
  readonly y: number;
}

/**
 * Cross-platform raw input snapshot contract.
 * Gameplay-specific action mappings and combat bindings will be defined later in src/game/.
 */
export interface RawInputFrame {
  readonly timestampMs: number;
  readonly device: InputDeviceKind;
  readonly direction: DirectionalVector;
  readonly pressedButtons: readonly string[];
}
