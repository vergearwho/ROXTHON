import {
  CAMERA_FOV,
  CAMERA_LOOK_Y_BASE,
  CAMERA_MAX_DISTANCE,
  CAMERA_MAX_Y,
  CAMERA_MAX_Z,
  CAMERA_MIN_DISTANCE,
  CAMERA_MIN_Y,
  PLATFORM_TOP_Y,
} from './arenaConfig.ts';

export interface CameraTargetSolution {
  readonly position: readonly [number, number, number];
  readonly lookAt: readonly [number, number, number];
}

export interface FighterCameraPoint {
  readonly x: number;
  readonly y: number;
}

/**
 * Computes a side-oriented fighting-game camera target keeping both fighters
 * comfortably framed across desktop landscape and mobile portrait aspect ratios,
 * showcasing the temple roofs and sky horizon while preventing floor clipping.
 */
export function solveFightingCamera(
  p1: FighterCameraPoint,
  p2: FighterCameraPoint,
  aspect: number,
  fovDegrees = CAMERA_FOV,
): CameraTargetSolution {
  const safeAspect = Math.max(0.42, Math.min(2.6, aspect));
  const isPortrait = safeAspect < 0.85;
  const safeFovRad = (Math.max(24, Math.min(72, fovDegrees)) * Math.PI) / 180;
  const tanHalfV = Math.tan(safeFovRad * 0.5);
  const tanHalfH = tanHalfV * safeAspect;

  const midX = (p1.x + p2.x) * 0.5;
  const maxFighterY = Math.max(p1.y, p2.y);
  const avgFighterY = (p1.y + p2.y) * 0.5;
  const separation = Math.abs(p2.x - p1.x);

  // Horizontal span includes generous side padding so fighters and limbs stay fully inside safe margins.
  const paddedWidth = Math.max(
    isPortrait ? 6.8 : 7.6,
    separation + (isPortrait ? 3.8 : 4.2),
  );
  const distForWidth = (paddedWidth * 0.5) / Math.max(0.16, tanHalfH);

  // Vertical span accommodates full fighter height + jump apex + temple roofline above HUD clearances.
  const verticalSpan =
    (isPortrait ? 6.8 : 4.85) + Math.max(0, maxFighterY - PLATFORM_TOP_Y) * 0.9;
  const distForHeight = (verticalSpan * 0.5) / Math.max(0.16, tanHalfV);

  const distance = Math.max(
    CAMERA_MIN_DISTANCE,
    Math.min(CAMERA_MAX_DISTANCE, Math.max(distForWidth, distForHeight)),
  );

  // Keep lookY slightly lifted so the sweeping temple roofs and twilight sky frame both fighters.
  const lookY = Math.max(
    PLATFORM_TOP_Y + 0.95,
    Math.min(
      2.6,
      CAMERA_LOOK_Y_BASE +
        Math.max(0, avgFighterY - PLATFORM_TOP_Y) * 0.4 +
        (isPortrait ? 0.35 : 0.25),
    ),
  );

  // Hero low-angle fighting camera: reveals the platform markings clearly while looking up slightly toward the temple.
  const camY = Math.max(
    CAMERA_MIN_Y,
    Math.min(
      CAMERA_MAX_Y,
      lookY + (isPortrait ? 0.45 : 0.32) + distance * 0.045,
    ),
  );

  const clampedMidX = Math.max(-3.6, Math.min(3.6, midX));
  const camZ = Math.min(CAMERA_MAX_Z, Math.max(CAMERA_MIN_DISTANCE, distance));

  return {
    position: [clampedMidX, camY, camZ],
    lookAt: [clampedMidX, lookY, 0],
  };
}
