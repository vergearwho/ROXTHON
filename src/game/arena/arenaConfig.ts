export const ARENA_ID = 'japanese_temple_courtyard' as const;
export const ARENA_NAME = 'Kurogane Temple Courtyard' as const;

// Playable combat corridor dimensions in meters (Right-handed Y-up, floor top at Y = 0).
export const PLATFORM_TOP_Y = 0;
export const PLATFORM_HALF_WIDTH = 9.0; // Total visual stone deck = 18.0 m wide
export const PLATFORM_HALF_DEPTH = 4.2; // Total visual stone deck = 8.4 m deep
export const ARENA_HALF_WIDTH = 6.2; // Clamped playable horizontal range: [-6.2, +6.2]

// Initial opposite-side spawn offsets.
export const P1_SPAWN_X = -2.35;
export const P2_SPAWN_X = 2.35;
export const FIGHTER_LANE_Z = 0;

// Fighter physical / kinematic parameters (meters & seconds).
export const FIGHTER_RADIUS = 0.42;
export const FIGHTER_MIN_SEPARATION = 0.88; // Pushbox distance so fighters don't collapse inside each other
export const FIGHTER_STANDING_HEIGHT = 1.82;
export const FIGHTER_CROUCH_HEIGHT = 1.24;

export const MOVE_SPEED_FORWARD = 3.8;
export const MOVE_SPEED_BACKWARD = 3.15;
export const CROUCH_WALK_SPEED = 1.45;
export const JUMP_VELOCITY = 8.2;
export const GRAVITY = -21.5;

// Round rules (Phase 04 foundation: no damage simulated yet).
export const INITIAL_ROUND_NUMBER = 1;
export const ROUND_DURATION_SECONDS = 99;
export const ROUND_INTRO_SECONDS = 1.65;
export const MAX_HEALTH = 100;

// Camera defaults tuned for a cinematic side-oriented 3D fighting game.
export const CAMERA_FOV = 44;
export const CAMERA_MIN_Y = 1.45;
export const CAMERA_MAX_Y = 4.6;
export const CAMERA_LOOK_Y_BASE = 1.38;
export const CAMERA_MIN_DISTANCE = 8.4;
export const CAMERA_MAX_DISTANCE = 20.5;
export const CAMERA_MAX_Z = 21.0;

// Atmosphere particle count scaled by quality tier for Intel Iris Xe / mobile safety.
export const PARTICLE_COUNTS = {
  low: 42,
  medium: 84,
  high: 132,
} as const;
