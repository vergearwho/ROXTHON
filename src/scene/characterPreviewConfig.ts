import type { AnimationClip } from 'three';

export const PREVIEW_CHARACTER_ID = 'chr_bastian_keller_animated';
export const PREVIEW_CHARACTER_NAME = 'Bastian Keller';
export const PREVIEW_CHARACTER_URL =
  '/assets/characters/bastian-keller-animated.glb';

export const IDLE_CLIP_PRIORITY: readonly string[] = [
  'breathing_idle',
  'standing_idle',
  'neutral_idle',
  'fight_idle',
];

const EXCLUDED_IDLE_PATTERN = /falling|defeat|death|sad/i;

export interface CharacterBoundsInput {
  readonly minX: number;
  readonly minY: number;
  readonly minZ: number;
  readonly maxX: number;
  readonly maxY: number;
  readonly maxZ: number;
}

export interface CharacterFraming {
  readonly offset: readonly [number, number, number];
  readonly height: number;
  readonly target: readonly [number, number, number];
  readonly cameraPosition: readonly [number, number, number];
  readonly cameraDistance: number;
}

/**
 * Selects the best embedded idle clip from the loaded GLB without inventing
 * missing animation names. Returns null if no suitable idle clip exists.
 */
export function selectIdleAnimationClip(
  clips: readonly Pick<AnimationClip, 'name'>[],
): string | null {
  const byName = new Set(clips.map((clip) => clip.name));
  for (const preferred of IDLE_CLIP_PRIORITY) {
    if (byName.has(preferred)) {
      return preferred;
    }
  }

  const fallback = clips.find(
    (clip) =>
      /idle/i.test(clip.name) && !EXCLUDED_IDLE_PATTERN.test(clip.name),
  );
  return fallback ? fallback.name : null;
}

/**
 * Returns the ordered subset of embedded idle clips suitable for previewing
 * the character's standing posture and animation playback.
 */
export function listPreviewIdleClips(
  clips: readonly Pick<AnimationClip, 'name'>[],
): string[] {
  const byName = new Set(clips.map((clip) => clip.name));
  const preferred = IDLE_CLIP_PRIORITY.filter((name) => byName.has(name));
  if (preferred.length > 0) {
    return preferred;
  }
  return clips
    .map((clip) => clip.name)
    .filter((name) => /idle/i.test(name) && !EXCLUDED_IDLE_PATTERN.test(name));
}

/**
 * Computes grounding offset (feet flush at y = 0, centered on X/Z), orbit
 * target, and responsive camera placement so the full character stays framed
 * on both desktop landscape and mobile portrait viewports.
 */
export function computeCharacterFraming(
  bounds: CharacterBoundsInput,
  fovDegrees: number,
  aspect: number,
): CharacterFraming {
  const rawWidth = Math.max(0.01, bounds.maxX - bounds.minX);
  const rawHeight = Math.max(0.01, bounds.maxY - bounds.minY);
  const rawDepth = Math.max(0.01, bounds.maxZ - bounds.minZ);

  const centerX = (bounds.minX + bounds.maxX) * 0.5;
  const centerZ = (bounds.minZ + bounds.maxZ) * 0.5;

  const offset: readonly [number, number, number] = [
    -centerX,
    -bounds.minY,
    -centerZ,
  ];

  const safeFov = Math.max(20, Math.min(90, fovDegrees));
  const halfVerticalRad = (safeFov * Math.PI) / 360;
  const safeAspect = Math.max(0.4, aspect);

  // Keep full head-to-toe silhouette comfortably between header and bottom dock.
  const isPortrait = safeAspect < 0.85;
  const paddedHeight = rawHeight * (isPortrait ? 1.82 : 1.58);
  const distForHeight = (paddedHeight * 0.5) / Math.tan(halfVerticalRad);

  const tanHalfHoriz = Math.tan(halfVerticalRad) * safeAspect;
  const paddedWidth = Math.max(rawWidth, rawDepth) * (isPortrait ? 2.0 : 1.65);
  const distForWidth = (paddedWidth * 0.5) / Math.max(0.15, tanHalfHoriz);

  const cameraDistance = Math.max(2.4, Math.max(distForHeight, distForWidth));
  const targetY = rawHeight * (isPortrait ? 0.49 : 0.44);

  // Slight front 3/4 angle so silhouette, depth, and facial features read clearly.
  const azimuthRad = (14 * Math.PI) / 180;
  const camX = Math.sin(azimuthRad) * cameraDistance;
  const camY = rawHeight * (isPortrait ? 0.58 : 0.55);
  const camZ = Math.cos(azimuthRad) * cameraDistance;

  return {
    offset,
    height: rawHeight,
    target: [0, targetY, 0],
    cameraPosition: [camX, camY, camZ],
    cameraDistance,
  };
}
