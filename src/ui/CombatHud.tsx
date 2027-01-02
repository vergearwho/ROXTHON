import type { PointerEvent as ReactPointerEvent } from 'react';
import type { ResolvedQualityTier } from '@/app/config.ts';
import type { PlatformProfile } from '@/app/platform.ts';
import { ARENA_NAME, MAX_HEALTH } from '@/game/arena/arenaConfig.ts';
import { resolveArenaQualityConfig } from '@/game/arena/arenaQuality.ts';
import type { FighterInputState } from '@/game/arena/fighterSimulation.ts';
import type { TouchInputOverrides } from '@/scene/arena/ArenaFighters.tsx';
import { useAppStore } from '@/store/useAppStore.ts';
import { useCombatStore } from '@/store/useCombatStore.ts';

export interface CombatHudProps {
  readonly touchInputsRef: React.MutableRefObject<TouchInputOverrides>;
  readonly resolvedTier: ResolvedQualityTier;
  readonly platform: Pick<PlatformProfile, 'deviceClass' | 'isSoftwareGl'>;
}

function TouchPad({
  slot,
  label,
  touchInputsRef,
}: {
  slot: 'p1' | 'p2';
  label: string;
  touchInputsRef: React.MutableRefObject<TouchInputOverrides>;
}) {
  const bindDir = (dir: keyof FighterInputState) => ({
    onPointerDown: (event: ReactPointerEvent<HTMLButtonElement>) => {
      event.preventDefault();
      event.currentTarget.setPointerCapture?.(event.pointerId);
      touchInputsRef.current[slot][dir] = true;
    },
    onPointerUp: () => {
      touchInputsRef.current[slot][dir] = false;
    },
    onPointerCancel: () => {
      touchInputsRef.current[slot][dir] = false;
    },
    onPointerLeave: () => {
      touchInputsRef.current[slot][dir] = false;
    },
  });

  return (
    <div className={`arena-touchpad arena-touchpad-${slot}`} aria-label={`${label} movement controls`}>
      <span className="arena-touchpad-label">{label}</span>
      <div className="arena-touchpad-keys">
        <button type="button" className="arena-touch-btn" {...bindDir('left')} aria-label={`${label} move left`}>
          ←
        </button>
        <div className="arena-touchpad-vert">
          <button type="button" className="arena-touch-btn" {...bindDir('up')} aria-label={`${label} jump`}>
            ↑
          </button>
          <button type="button" className="arena-touch-btn" {...bindDir('down')} aria-label={`${label} crouch`}>
            ↓
          </button>
        </div>
        <button type="button" className="arena-touch-btn" {...bindDir('right')} aria-label={`${label} move right`}>
          →
        </button>
      </div>
    </div>
  );
}

export function CombatHud({
  touchInputsRef,
  resolvedTier,
  platform,
}: CombatHudProps) {
  const roundNumber = useCombatStore((s) => s.roundNumber);
  const roundPhase = useCombatStore((s) => s.roundPhase);
  const timerSeconds = useCombatStore((s) => s.timerSeconds);
  const introMessage = useCombatStore((s) => s.introMessage);
  const arenaError = useCombatStore((s) => s.arenaError);
  const qualityOverride = useCombatStore((s) => s.qualityOverride);
  const p1 = useCombatStore((s) => s.p1);
  const p2 = useCombatStore((s) => s.p2);
  const resetRound = useCombatStore((s) => s.resetRound);
  const clearMatch = useCombatStore((s) => s.clearMatch);
  const setQualityOverride = useCombatStore((s) => s.setQualityOverride);

  const setPhase = useAppStore((s) => s.setPhase);

  const activeQuality = resolveArenaQualityConfig(
    qualityOverride,
    resolvedTier,
    platform,
  );

  const handleToggleQuality = () => {
    setQualityOverride(activeQuality.mode === 'MOBILE' ? 'HIGH' : 'MOBILE');
  };

  const handleReturnToSelect = () => {
    clearMatch();
    setPhase('character_select');
  };

  const p1HealthPct = p1
    ? Math.max(0, Math.min(100, Math.round((p1.health / MAX_HEALTH) * 100)))
    : 100;
  const p2HealthPct = p2
    ? Math.max(0, Math.min(100, Math.round((p2.health / MAX_HEALTH) * 100)))
    : 100;

  const formattedTimer = String(Math.max(0, Math.floor(timerSeconds))).padStart(2, '0');
  const showCenterBanner = roundPhase !== 'fighting' || Boolean(arenaError);

  return (
    <div
      className="arena-hud"
      data-testid="combat-hud"
      data-round-phase={roundPhase}
      data-round-timer={formattedTimer}
      data-p1-health={String(p1HealthPct)}
      data-p2-health={String(p2HealthPct)}
    >
      {/* Classic fighting-game top HUD */}
      <header className="arena-topbar">
        {/* Player 1 Health & Name */}
        <section className="arena-fighter-hud arena-hud-p1" aria-label="Player 1 status">
          <div className="arena-name-row">
            <span className="arena-slot-badge arena-badge-p1">P1</span>
            <span className="arena-fighter-name" data-testid="hud-p1-name">
              {p1?.displayName ?? 'Player 1'}
            </span>
            <span className="arena-health-num" data-testid="hud-p1-health">
              {p1HealthPct}%
            </span>
          </div>
          <div className="arena-health-track" role="progressbar" aria-valuenow={p1HealthPct} aria-valuemin={0} aria-valuemax={100}>
            <div
              className="arena-health-fill arena-fill-p1"
              style={{ width: `${p1HealthPct}%` }}
            />
          </div>
        </section>

        {/* Center Round Timer + VS */}
        <div className="arena-center-clock">
          <span className="arena-round-label" data-testid="hud-round-indicator">
            Round {roundNumber}
          </span>
          <span className="arena-timer-value" data-testid="hud-round-timer">
            {formattedTimer}
          </span>
          <span className="arena-vs-label" aria-hidden="true">
            VS
          </span>
        </div>

        {/* Player 2 Health & Name */}
        <section className="arena-fighter-hud arena-hud-p2" aria-label="Player 2 status">
          <div className="arena-name-row arena-name-row-p2">
            <span className="arena-health-num" data-testid="hud-p2-health">
              {p2HealthPct}%
            </span>
            <span className="arena-fighter-name" data-testid="hud-p2-name">
              {p2?.displayName ?? 'Player 2'}
            </span>
            <span className="arena-slot-badge arena-badge-p2">P2</span>
          </div>
          <div className="arena-health-track arena-track-p2" role="progressbar" aria-valuenow={p2HealthPct} aria-valuemin={0} aria-valuemax={100}>
            <div
              className="arena-health-fill arena-fill-p2"
              style={{ width: `${p2HealthPct}%` }}
            />
          </div>
        </section>
      </header>

      {/* Center transient state banner (Loading / Ready / Fight! / Time Over / Error) */}
      <div className="arena-center-zone">
        {arenaError ? (
          <section className="cs-status-card cs-error-card" role="alert" data-testid="arena-error-panel">
            <h2 className="cs-status-title">Arena Load Failed</h2>
            <p className="cs-status-copy">{arenaError}</p>
            <div className="cs-status-actions">
              <button
                type="button"
                className="cs-primary-btn"
                onClick={handleReturnToSelect}
              >
                Return to Select
              </button>
            </div>
          </section>
        ) : (
          showCenterBanner && (
            <div
              className={`arena-callout${introMessage === 'Fight!' ? ' is-fight' : ''}`}
              role="status"
              aria-live="polite"
              data-testid="arena-round-callout"
            >
              <span className="arena-callout-sub">{ARENA_NAME}</span>
              <strong className="arena-callout-title">
                {introMessage || (roundPhase === 'loading' ? 'Loading Fighters' : '')}
              </strong>
              {roundPhase === 'time_over' && (
                <button
                  type="button"
                  className="cs-primary-btn arena-callout-btn"
                  onClick={resetRound}
                >
                  Reset Round
                </button>
              )}
            </div>
          )
        )}
      </div>

      {/* Bottom control strip & mobile touch pads */}
      <footer className="arena-bottombar">
        <div className="arena-touch-row">
          <TouchPad slot="p1" label="P1" touchInputsRef={touchInputsRef} />
          <TouchPad slot="p2" label="P2" touchInputsRef={touchInputsRef} />
        </div>

        <div className="arena-footer-strip">
          <div className="arena-controls-hint">
            <span className="arena-hint-group">
              <strong className="arena-hint-p1">P1</strong> A/D Move · W Jump · S Crouch
            </span>
            <span className="arena-hint-sep" aria-hidden="true">·</span>
            <span className="arena-hint-group">
              <strong className="arena-hint-p2">P2</strong> ←/→ Move · ↑ Jump · ↓ Crouch
            </span>
          </div>

          <div className="arena-actions">
            <button
              type="button"
              className={`cs-secondary-btn cs-compact-btn arena-quality-btn${activeQuality.mode === 'HIGH' ? ' is-high' : ''}`}
              onClick={handleToggleQuality}
              data-testid="arena-quality-toggle"
              aria-label={`Switch arena quality profile from ${activeQuality.mode} to ${activeQuality.mode === 'MOBILE' ? 'HIGH' : 'MOBILE'}`}
            >
              {activeQuality.mode}
            </button>
            <button
              type="button"
              className="cs-secondary-btn cs-compact-btn"
              onClick={resetRound}
            >
              Reset Round
            </button>
            <button
              type="button"
              className="cs-ghost-btn arena-return-btn"
              onClick={handleReturnToSelect}
              data-testid="return-to-select-btn"
            >
              Change Fighters
            </button>
          </div>
        </div>
      </footer>
    </div>
  );
}
