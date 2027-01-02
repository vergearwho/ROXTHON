import { describe, expect, it } from 'vitest';
import {
  ARENA_HALF_WIDTH,
  CAMERA_MAX_DISTANCE,
  CAMERA_MIN_DISTANCE,
  CAMERA_MIN_Y,
  FIGHTER_MIN_SEPARATION,
  FIGHTER_RADIUS,
  MAX_HEALTH,
  P1_SPAWN_X,
  P2_SPAWN_X,
  PLATFORM_TOP_Y,
  ROUND_DURATION_SECONDS,
} from '@/game/arena/arenaConfig.ts';
import {
  getClipForAnimState,
  getPlaybackRateForAnimState,
  resolveCombatClipSet,
} from '@/game/arena/combatClips.ts';
import { resolveArenaQualityConfig } from '@/game/arena/arenaQuality.ts';
import {
  createInitialMatchSimulation,
  EMPTY_INPUT,
  readFighterInputsFromKeys,
  stepMatchSimulation,
} from '@/game/arena/fighterSimulation.ts';
import { solveFightingCamera } from '@/game/arena/fightingCamera.ts';
import { useCombatStore } from '@/store/useCombatStore.ts';

const FIXED_DT = 1 / 60;

describe('Phase 04 arena simulation & invariants', () => {
  it('spawns P1 and P2 opposite each other, grounded and facing inward', () => {
    const sim = createInitialMatchSimulation();
    expect(sim.p1.x).toBe(P1_SPAWN_X);
    expect(sim.p2.x).toBe(P2_SPAWN_X);
    expect(sim.p1.x).toBeLessThan(0);
    expect(sim.p2.x).toBeGreaterThan(0);
    expect(sim.p1.facing).toBe(1);
    expect(sim.p2.facing).toBe(-1);
    expect(sim.p1.y).toBe(PLATFORM_TOP_Y);
    expect(sim.p2.y).toBe(PLATFORM_TOP_Y);
    expect(sim.p1.grounded).toBe(true);
    expect(sim.p2.grounded).toBe(true);
    expect(sim.p1.animState).toBe('idle');
    expect(sim.p2.animState).toBe('idle');
  });

  it('maps P1 (WASD) and P2 (Arrow keys) independently', () => {
    const keys = new Set(['KeyD', 'KeyW', 'ArrowLeft', 'ArrowDown']);
    const inputs = readFighterInputsFromKeys(keys);
    expect(inputs.p1).toEqual({ left: false, right: true, up: true, down: false });
    expect(inputs.p2).toEqual({ left: true, right: false, up: false, down: true });
  });

  it('clamps both fighters inside arena boundaries and never lets them pass through each other', () => {
    const sim = createInitialMatchSimulation();
    const limit = ARENA_HALF_WIDTH - FIGHTER_RADIUS;

    // Push P1 hard left and P2 hard right for 6 seconds.
    for (let i = 0; i < 360; i += 1) {
      stepMatchSimulation(
        sim,
        { left: true, right: false, up: false, down: false },
        { left: false, right: true, up: false, down: false },
        FIXED_DT,
      );
    }
    expect(sim.p1.x).toBeCloseTo(-limit, 3);
    expect(sim.p2.x).toBeCloseTo(limit, 3);

    // Push both into the center; pushbox separation must hold.
    for (let i = 0; i < 360; i += 1) {
      stepMatchSimulation(
        sim,
        { left: false, right: true, up: false, down: false },
        { left: true, right: false, up: false, down: false },
        FIXED_DT,
      );
    }
    expect(sim.p2.x - sim.p1.x).toBeGreaterThanOrEqual(FIGHTER_MIN_SEPARATION - 0.001);
  });

  it('keeps pushbox separation valid when one fighter is cornered at a wall', () => {
    const sim = createInitialMatchSimulation();
    const limit = ARENA_HALF_WIDTH - FIGHTER_RADIUS;
    sim.p1.x = -limit;
    sim.p2.x = -limit + 0.1;

    stepMatchSimulation(sim, EMPTY_INPUT, EMPTY_INPUT, FIXED_DT);
    expect(sim.p1.x).toBeGreaterThanOrEqual(-limit - 0.0001);
    expect(sim.p2.x - sim.p1.x).toBeGreaterThanOrEqual(FIGHTER_MIN_SEPARATION - 0.001);
  });

  it('executes jump arc with gravity and lands cleanly on PLATFORM_TOP_Y', () => {
    const sim = createInitialMatchSimulation();
    let maxY = PLATFORM_TOP_Y;

    // Press jump on P1 only; P2 stays grounded and stationary.
    for (let i = 0; i < 120; i += 1) {
      stepMatchSimulation(
        sim,
        { left: false, right: false, up: i < 4, down: false },
        EMPTY_INPUT,
        FIXED_DT,
      );
      if (sim.p1.y > maxY) maxY = sim.p1.y;
      expect(sim.p1.y).toBeGreaterThanOrEqual(PLATFORM_TOP_Y);
      expect(sim.p2.y).toBe(PLATFORM_TOP_Y);
      expect(sim.p2.grounded).toBe(true);
    }
    expect(maxY).toBeGreaterThan(1.0);
    expect(sim.p1.y).toBe(PLATFORM_TOP_Y);
    expect(sim.p1.grounded).toBe(true);
    expect(sim.p1.animState).toBe('idle');
  });

  it('switches grounded facing when P1 jumps over P2', () => {
    const sim = createInitialMatchSimulation();
    sim.p1.x = -0.8;
    sim.p2.x = 0.8;

    // Jump forward right over P2.
    for (let i = 0; i < 90; i += 1) {
      stepMatchSimulation(
        sim,
        { left: false, right: true, up: i < 3, down: false },
        EMPTY_INPUT,
        FIXED_DT,
      );
    }
    expect(sim.p1.x).toBeGreaterThan(sim.p2.x);
    expect(sim.p1.facing).toBe(-1);
    expect(sim.p2.facing).toBe(1);
  });

  it('handles crouch and crouch_walk states independently', () => {
    const sim = createInitialMatchSimulation();
    stepMatchSimulation(
      sim,
      { left: false, right: false, up: false, down: true },
      { left: false, right: true, up: false, down: true },
      FIXED_DT,
    );
    expect(sim.p1.crouching).toBe(true);
    expect(sim.p1.animState).toBe('crouch');
    expect(sim.p2.crouching).toBe(true);
    expect(sim.p2.animState).toBe('crouch_walk');
    expect(sim.p1.vx).toBe(0);
    expect(sim.p2.vx).toBeGreaterThan(0);
  });

  it('ignores movement inputs while movementEnabled is false (intro/loading)', () => {
    const sim = createInitialMatchSimulation();
    const startP1X = sim.p1.x;
    stepMatchSimulation(
      sim,
      { left: false, right: true, up: true, down: false },
      EMPTY_INPUT,
      FIXED_DT,
      false,
    );
    expect(sim.p1.x).toBe(startP1X);
    expect(sim.p1.grounded).toBe(true);
  });
});

describe('combat clip resolver', () => {
  it('selects real embedded clips matching ROXTHON GLB inventory', () => {
    const clips = [
      'breathing_idle',
      'fight_idle',
      'standard_walk',
      'walk_backward',
      'falling_idle',
      'sneak_walk',
    ];
    const set = resolveCombatClipSet(clips);
    expect(set.idle).toBe('fight_idle');
    expect(set.walkForward).toBe('standard_walk');
    expect(set.walkBackward).toBe('walk_backward');
    expect(set.jump).toBe('falling_idle');
    expect(set.crouch).toBe('sneak_walk');

    expect(getClipForAnimState(set, 'crouch_walk')).toBe('sneak_walk');
    expect(getPlaybackRateForAnimState('crouch')).toBeLessThan(0.2);
    expect(getPlaybackRateForAnimState('crouch_walk')).toBeGreaterThan(0.5);
  });

  it('falls back safely when optional clips are absent', () => {
    const set = resolveCombatClipSet(['breathing_idle']);
    expect(set.idle).toBe('breathing_idle');
    expect(set.walkForward).toBe('breathing_idle');
    expect(set.jump).toBe('breathing_idle');
  });
});

describe('fighting camera solver', () => {
  it('keeps camera above the floor and zooms out as fighters separate', () => {
    const closeCam = solveFightingCamera({ x: -1, y: 0 }, { x: 1, y: 0 }, 16 / 9);
    const farCam = solveFightingCamera({ x: -5.5, y: 0 }, { x: 5.5, y: 0 }, 16 / 9);

    expect(closeCam.position[1]).toBeGreaterThanOrEqual(CAMERA_MIN_Y);
    expect(farCam.position[1]).toBeGreaterThanOrEqual(CAMERA_MIN_Y);
    expect(farCam.position[2]).toBeGreaterThan(closeCam.position[2]);
    expect(farCam.position[2]).toBeLessThanOrEqual(CAMERA_MAX_DISTANCE);
    expect(closeCam.position[2]).toBeGreaterThanOrEqual(CAMERA_MIN_DISTANCE);
  });

  it('backs out farther on portrait mobile aspect ratios to keep both fighters visible', () => {
    const desktop = solveFightingCamera({ x: -2.35, y: 0 }, { x: 2.35, y: 0 }, 1440 / 900);
    const mobile = solveFightingCamera({ x: -2.35, y: 0 }, { x: 2.35, y: 0 }, 390 / 844);
    expect(mobile.position[2]).toBeGreaterThan(desktop.position[2]);
  });
});

describe('useCombatStore Phase 04 state contract', () => {
  it('initializes at Round 1, 99 seconds, and 100% health without unimplemented damage', () => {
    const store = useCombatStore.getState();
    store.initializeMatch(
      {
        id: 'chr_bastian_keller_animated',
        displayName: 'Bastian Keller',
        shortName: 'Bastian',
        accentHex: '#f59e0b',
      },
      {
        id: 'chr_dorje_sherpa_animated',
        displayName: 'Dorje Sherpa',
        shortName: 'Dorje',
        accentHex: '#38bdf8',
      },
    );

    const s = useCombatStore.getState();
    expect(s.roundNumber).toBe(1);
    expect(s.timerSeconds).toBe(ROUND_DURATION_SECONDS);
    expect(s.p1?.health).toBe(MAX_HEALTH);
    expect(s.p2?.health).toBe(MAX_HEALTH);
    expect(s.roundPhase).toBe('loading');

    // Timer does not tick before fighting phase.
    s.tickTimer(5);
    expect(useCombatStore.getState().timerSeconds).toBe(ROUND_DURATION_SECONDS);

    s.setFightersReady(true, true);
    s.setRoundPhase('fighting', '');
    s.tickTimer(3);
    expect(useCombatStore.getState().timerSeconds).toBe(ROUND_DURATION_SECONDS - 3);
    expect(useCombatStore.getState().p1?.health).toBe(MAX_HEALTH);
    expect(useCombatStore.getState().p2?.health).toBe(MAX_HEALTH);

    s.resetRound();
    const after = useCombatStore.getState();
    expect(after.timerSeconds).toBe(ROUND_DURATION_SECONDS);
    expect(after.p1?.health).toBe(MAX_HEALTH);
    expect(after.p2?.health).toBe(MAX_HEALTH);
    expect(after.roundPhase).toBe('intro');
  });

  it('tracks arena qualityOverride state changes independently of match state', () => {
    const store = useCombatStore.getState();
    store.setQualityOverride('MOBILE');
    expect(useCombatStore.getState().qualityOverride).toBe('MOBILE');
    store.setQualityOverride('HIGH');
    expect(useCombatStore.getState().qualityOverride).toBe('HIGH');
    store.setQualityOverride('AUTO');
    expect(useCombatStore.getState().qualityOverride).toBe('AUTO');
  });
});

describe('arena quality profile resolver (MOBILE vs HIGH)', () => {
  it('auto-selects MOBILE for mobile devices or software WebGL and HIGH for capable desktops', () => {
    const mobileAuto = resolveArenaQualityConfig('AUTO', 'high', {
      deviceClass: 'mobile',
      isSoftwareGl: false,
    });
    const swAuto = resolveArenaQualityConfig('AUTO', 'high', {
      deviceClass: 'desktop',
      isSoftwareGl: true,
    });
    const desktopAuto = resolveArenaQualityConfig('AUTO', 'high', {
      deviceClass: 'desktop',
      isSoftwareGl: false,
    });

    expect(mobileAuto.mode).toBe('MOBILE');
    expect(swAuto.mode).toBe('MOBILE');
    expect(desktopAuto.mode).toBe('HIGH');
  });

  it('scales shadow maps, particles, clouds, bamboo, DPR, and anisotropy between MOBILE and HIGH', () => {
    const mobile = resolveArenaQualityConfig('MOBILE', 'high', {
      deviceClass: 'desktop',
      isSoftwareGl: false,
    });
    const high = resolveArenaQualityConfig('HIGH', 'low', {
      deviceClass: 'mobile',
      isSoftwareGl: false,
    });

    expect(mobile.mode).toBe('MOBILE');
    expect(high.mode).toBe('HIGH');
    expect(mobile.shadowMapSize).toBeLessThan(high.shadowMapSize);
    expect(mobile.particleCount).toBeLessThan(high.particleCount);
    expect(mobile.cloudLayerCount).toBeLessThan(high.cloudLayerCount);
    expect(mobile.bambooCount).toBeLessThan(high.bambooCount);
    expect(mobile.maxPixelRatio).toBeLessThan(high.maxPixelRatio);
    expect(mobile.textureAnisotropy).toBeLessThan(high.textureAnisotropy);
  });
});
