import { useEffect, useState } from 'react';
import { classifyAssetErrorKind } from '@/engine/assets/characterLoader.ts';
import {
  formatBytesAsMegabytes,
  formatSlotNumber,
  isManifestEntryLoadable,
  type RosterFighter,
} from '@/game/roster.ts';
import { useAppStore } from '@/store/useAppStore.ts';
import { useCombatStore } from '@/store/useCombatStore.ts';
import {
  canConfirmActiveSelection,
  getActiveCharacterId,
  isFighterAssetReady,
  isMatchupReady,
  useSelectionStore,
} from '@/store/useSelectionStore.ts';

function formatClipLabel(clipName: string): string {
  return clipName
    .split(/[_-]+/)
    .filter(Boolean)
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join(' ');
}

function useGridColumns(): number {
  const [cols, setCols] = useState(() =>
    typeof window !== 'undefined' && window.innerWidth <= 900 ? 3 : 9,
  );
  useEffect(() => {
    const onResize = () => {
      setCols(window.innerWidth <= 900 ? 3 : 9);
    };
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);
  return cols;
}

export function CharacterSelectOverlay() {
  const roster = useSelectionStore((s) => s.roster);
  const manifestStatus = useSelectionStore((s) => s.manifestStatus);
  const manifestError = useSelectionStore((s) => s.manifestError);
  const activeSlot = useSelectionStore((s) => s.activeSlot);
  const p1Id = useSelectionStore((s) => s.p1Id);
  const p2Id = useSelectionStore((s) => s.p2Id);
  const p1Confirmed = useSelectionStore((s) => s.p1Confirmed);
  const p2Confirmed = useSelectionStore((s) => s.p2Confirmed);
  const loadedById = useSelectionStore((s) => s.loadedById);
  const failedById = useSelectionStore((s) => s.failedById);
  const loadProgress = useSelectionStore((s) => s.loadProgress);
  const preview = useSelectionStore((s) => s.preview);
  const selectedClip = useSelectionStore((s) => s.selectedClip);
  const isPlaying = useSelectionStore((s) => s.isPlaying);

  const setActiveSlot = useSelectionStore((s) => s.setActiveSlot);
  const selectCharacter = useSelectionStore((s) => s.selectCharacter);
  const moveSelection = useSelectionStore((s) => s.moveSelection);
  const confirmActivePlayer = useSelectionStore((s) => s.confirmActivePlayer);
  const unconfirmPlayer = useSelectionStore((s) => s.unconfirmPlayer);
  const swapPlayers = useSelectionStore((s) => s.swapPlayers);
  const resetMatchup = useSelectionStore((s) => s.resetMatchup);
  const setSelectedClip = useSelectionStore((s) => s.setSelectedClip);
  const togglePlaying = useSelectionStore((s) => s.togglePlaying);
  const triggerRetryActive = useSelectionStore((s) => s.triggerRetryActive);
  const triggerResetCamera = useSelectionStore((s) => s.triggerResetCamera);
  const setPhase = useAppStore((s) => s.setPhase);
  const initializeMatch = useCombatStore((s) => s.initializeMatch);

  const columns = useGridColumns();

  const activeId = getActiveCharacterId({ activeSlot, p1Id, p2Id });
  const activeFighter: RosterFighter | undefined = roster.find(
    (f) => f.id === activeId,
  );
  const p1Fighter = roster.find((f) => f.id === p1Id);
  const p2Fighter = roster.find((f) => f.id === p2Id);

  const p1LockedReady =
    p1Confirmed && isFighterAssetReady({ roster, loadedById, failedById }, p1Id);
  const p2LockedReady =
    p2Confirmed && isFighterAssetReady({ roster, loadedById, failedById }, p2Id);
  const bothConfirmed = isMatchupReady({
    p1Id,
    p2Id,
    p1Confirmed,
    p2Confirmed,
    roster,
    loadedById,
    failedById,
  });
  const confirmable = canConfirmActiveSelection({
    activeSlot,
    p1Id,
    p2Id,
    roster,
    loadedById,
    failedById,
    preview,
  });

  // Global keyboard navigation for desktop arcade-style character selection.
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      const tag = target?.tagName?.toLowerCase() ?? '';
      const isFormControl =
        tag === 'select' || tag === 'input' || tag === 'textarea';
      if (isFormControl) return;

      const key = event.key;
      const lower = key.toLowerCase();

      if (bothConfirmed) {
        if (key === 'Escape' || key === 'Backspace') {
          event.preventDefault();
          resetMatchup();
        }
        return;
      }

      if (key === 'ArrowLeft' || lower === 'a') {
        event.preventDefault();
        moveSelection('left', columns);
      } else if (key === 'ArrowRight' || lower === 'd') {
        event.preventDefault();
        moveSelection('right', columns);
      } else if (key === 'ArrowUp' || lower === 'w') {
        event.preventDefault();
        moveSelection('up', columns);
      } else if (key === 'ArrowDown' || lower === 's') {
        event.preventDefault();
        moveSelection('down', columns);
      } else if (key === 'Tab') {
        event.preventDefault();
        setActiveSlot(activeSlot === 'p1' ? 'p2' : 'p1');
      } else if (key === '1') {
        event.preventDefault();
        setActiveSlot('p1');
      } else if (key === '2') {
        event.preventDefault();
        setActiveSlot('p2');
      } else if (key === 'Enter' || key === ' ') {
        // Allow native focused buttons to execute their own click handler first.
        if (tag === 'button') return;
        event.preventDefault();
        confirmActivePlayer();
      } else if (key === 'Escape' || key === 'Backspace') {
        event.preventDefault();
        if (activeSlot === 'p1' && p1Confirmed) {
          unconfirmPlayer('p1');
        } else if (activeSlot === 'p2' && p2Confirmed) {
          unconfirmPlayer('p2');
        } else if (activeSlot === 'p2' && p1Confirmed) {
          unconfirmPlayer('p1');
        }
      } else if (lower === 'r') {
        event.preventDefault();
        triggerResetCamera();
      } else if (lower === 'p') {
        event.preventDefault();
        togglePlaying();
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    activeSlot,
    bothConfirmed,
    columns,
    confirmActivePlayer,
    moveSelection,
    p1Confirmed,
    p2Confirmed,
    resetMatchup,
    setActiveSlot,
    togglePlaying,
    triggerResetCamera,
    unconfirmPlayer,
  ]);

  const progressRatio =
    loadProgress && loadProgress.totalBytes && loadProgress.totalBytes > 0
      ? Math.min(1, loadProgress.loadedBytes / loadProgress.totalBytes)
      : null;

  const activePreviewMatches = preview.characterId === activeId;
  const activeErrorMessage =
    activePreviewMatches && preview.status === 'error'
      ? preview.error
      : activeId && Object.hasOwn(failedById, activeId)
        ? failedById[activeId]
        : activeFighter && !isManifestEntryLoadable(activeFighter.status)
          ? `Asset is not ready in the manifest (status: ${activeFighter.status}).`
          : null;
  const activeErrorKind = activeErrorMessage
    ? classifyAssetErrorKind(activeErrorMessage)
    : null;

  const isCurrentSlotConfirmed =
    activeSlot === 'p1' ? p1LockedReady : p2LockedReady;

  return (
    <div
      className="cs-hud"
      data-active-slot={activeSlot}
      data-p1-id={p1Id ?? ''}
      data-p2-id={p2Id ?? ''}
      data-p1-confirmed={String(p1LockedReady)}
      data-p2-confirmed={String(p2LockedReady)}
      data-matchup-ready={String(bothConfirmed)}
    >
      {/* Slim 3-zone top bar */}
      <header className="cs-topbar">
        <div className="cs-brand-zone">
          <h1 className="cs-wordmark">ROXTHON</h1>
        </div>

        <nav className="cs-player-switcher" aria-label="Active player slot">
          <button
            type="button"
            className={`cs-slot-tab cs-slot-tab-p1${activeSlot === 'p1' ? ' is-active' : ''}${p1LockedReady ? ' is-locked' : ''}`}
            onClick={() => setActiveSlot('p1')}
            aria-pressed={activeSlot === 'p1'}
          >
            <span className="cs-slot-code">P1</span>
            <span className="cs-slot-name">
              {p1Fighter ? p1Fighter.shortName : 'Selecting'}
            </span>
            {p1LockedReady && <span className="cs-slot-state">Locked</span>}
          </button>

          <span className="cs-vs-divider" aria-hidden="true">
            VS
          </span>

          <button
            type="button"
            className={`cs-slot-tab cs-slot-tab-p2${activeSlot === 'p2' ? ' is-active' : ''}${p2LockedReady ? ' is-locked' : ''}`}
            onClick={() => setActiveSlot('p2')}
            aria-pressed={activeSlot === 'p2'}
          >
            <span className="cs-slot-code">P2</span>
            <span className="cs-slot-name">
              {p2Fighter ? p2Fighter.shortName : 'Selecting'}
            </span>
            {p2LockedReady && <span className="cs-slot-state">Locked</span>}
          </button>
        </nav>

        <div className="cs-top-actions">
          <button
            type="button"
            className="cs-ghost-btn"
            onClick={triggerResetCamera}
          >
            Reset View
          </button>
        </div>
      </header>

      {/* Center viewport: unobstructed 3D model, surfacing only real loading/error states */}
      <div className="cs-center-zone">
        {manifestStatus === 'error' && (
          <section className="cs-status-card cs-error-card" role="alert">
            <h2 className="cs-status-title">Roster Registry Unavailable</h2>
            <p className="cs-status-copy">
              {manifestError ?? 'Could not load characters.manifest.json.'}
            </p>
          </section>
        )}

        {manifestStatus === 'loading' && (
          <div className="cs-status-card" role="status" aria-live="polite">
            <p className="cs-status-copy">Loading fighter registry…</p>
          </div>
        )}

        {manifestStatus === 'ready' &&
          preview.status === 'loading' &&
          activePreviewMatches &&
          !activeErrorMessage &&
          activeFighter && (
          <div
            className="cs-loading-banner"
            role="status"
            aria-live="polite"
            data-testid="model-loading-indicator"
          >
            <div className="cs-loading-row">
              <span className="cs-loading-name">
                Loading {activeFighter.displayName}
              </span>
              <span className="cs-loading-bytes">
                {loadProgress
                  ? loadProgress.totalBytes
                    ? `${formatBytesAsMegabytes(loadProgress.loadedBytes)} / ${formatBytesAsMegabytes(loadProgress.totalBytes)}`
                    : formatBytesAsMegabytes(loadProgress.loadedBytes)
                  : 'Preparing…'}
              </span>
            </div>
            <div className="cs-progress-track" aria-hidden="true">
              <div
                className={`cs-progress-fill cs-progress-${activeSlot}${progressRatio === null ? ' is-indeterminate' : ''}`}
                style={
                  progressRatio !== null
                    ? { width: `${Math.round(progressRatio * 100)}%` }
                    : undefined
                }
              />
            </div>
          </div>
        )}

        {manifestStatus === 'ready' && activeErrorMessage && activeFighter && (
          <section
            className="cs-status-card cs-error-card"
            role="alert"
            data-testid="model-error-panel"
          >
            <h2 className="cs-status-title">
              {activeFighter.displayName} —{' '}
              {activeErrorKind === 'missing' ? 'Model Unavailable' : 'Load Failed'}
            </h2>
            <p className="cs-status-copy">{activeErrorMessage}</p>
            <p className="cs-status-path">Expected file: {activeFighter.assetPath}</p>
            <div className="cs-status-actions">
              <button
                type="button"
                className="cs-primary-btn"
                onClick={triggerRetryActive}
              >
                Retry Load
              </button>
            </div>
          </section>
        )}

        {bothConfirmed && p1Fighter && p2Fighter && (
          <section
            className="cs-matchup-overlay"
            role="dialog"
            aria-label="Matchup confirmed"
            data-testid="matchup-ready-panel"
          >
            <p className="cs-matchup-kicker">
              {p1Fighter.id === p2Fighter.id ? 'Mirror Match Ready' : 'Matchup Ready'}
            </p>
            <div className="cs-matchup-row">
              <div className="cs-matchup-fighter cs-matchup-p1">
                <span className="cs-matchup-player">Player 1</span>
                <strong className="cs-matchup-name">{p1Fighter.displayName}</strong>
              </div>
              <span className="cs-matchup-vs" aria-hidden="true">
                VS
              </span>
              <div className="cs-matchup-fighter cs-matchup-p2">
                <span className="cs-matchup-player">Player 2</span>
                <strong className="cs-matchup-name">{p2Fighter.displayName}</strong>
              </div>
            </div>
            <p className="cs-matchup-note">
              Both fighters are confirmed for Kurogane Temple Courtyard.
            </p>
            <div className="cs-matchup-actions">
              <button
                type="button"
                className="cs-primary-btn"
                data-testid="enter-arena-btn"
                onClick={() => {
                  initializeMatch(
                    {
                      id: p1Fighter.id,
                      displayName: p1Fighter.displayName,
                      shortName: p1Fighter.shortName,
                      accentHex: p1Fighter.accentHex,
                    },
                    {
                      id: p2Fighter.id,
                      displayName: p2Fighter.displayName,
                      shortName: p2Fighter.shortName,
                      accentHex: p2Fighter.accentHex,
                    },
                  );
                  setPhase('arena');
                }}
              >
                Enter Arena
              </button>
              <button
                type="button"
                className="cs-secondary-btn"
                onClick={resetMatchup}
              >
                Change Fighters
              </button>
              <button
                type="button"
                className="cs-secondary-btn"
                onClick={swapPlayers}
              >
                Swap Sides
              </button>
            </div>
          </section>
        )}
      </div>

      {/* Bottom Dock: Nameplate + 10-Fighter Roster Strip + Confirm Action */}
      <footer className="cs-bottom-region">
        {activeFighter && !bothConfirmed && (
          <div className="cs-nameplate-row">
            <div className="cs-nameplate">
              <span className={`cs-fighter-index cs-index-${activeSlot}`}>
                {formatSlotNumber(activeFighter.slot)}
              </span>
              <div className="cs-nameplate-copy">
                <h2 className="cs-fighter-name" data-testid="active-fighter-name">
                  {activeFighter.displayName}
                </h2>
                <p className="cs-fighter-meta">
                  <span>{activeSlot === 'p1' ? 'Player 1' : 'Player 2'}</span>
                  <span aria-hidden="true">·</span>
                  <span>
                    {activePreviewMatches &&
                    preview.status === 'ready' &&
                    preview.boneCount > 0
                      ? `${preview.boneCount} bones`
                      : activeFighter.boneCount
                        ? `${activeFighter.boneCount} bones`
                        : 'Rig pending'}
                  </span>
                  <span aria-hidden="true">·</span>
                  <span>
                    {activePreviewMatches && preview.status === 'ready'
                      ? `${preview.totalClips} clips`
                      : formatBytesAsMegabytes(activeFighter.fileSizeBytes)}
                  </span>
                  {activePreviewMatches &&
                    preview.status === 'ready' &&
                    preview.modelHeight !== null && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span>{preview.modelHeight.toFixed(2)} m</span>
                    </>
                  )}
                </p>
              </div>
            </div>

            {activePreviewMatches &&
              preview.status === 'ready' &&
              preview.availableIdleClips.length > 0 && (
              <div className="cs-idle-controls">
                <label className="cs-idle-label" htmlFor="roxthon-idle-select">
                  Idle
                </label>
                <select
                  id="roxthon-idle-select"
                  className="cs-idle-select"
                  value={selectedClip ?? preview.activeClip ?? ''}
                  onChange={(event) => setSelectedClip(event.target.value)}
                >
                  {preview.availableIdleClips.map((clipName) => (
                    <option key={clipName} value={clipName}>
                      {formatClipLabel(clipName)}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  className="cs-secondary-btn cs-compact-btn"
                  onClick={togglePlaying}
                  aria-pressed={!isPlaying}
                >
                  {isPlaying ? 'Pause' : 'Play'}
                </button>
              </div>
            )}
          </div>
        )}

        <div className="cs-dock">
          <div
            className="cs-roster-grid"
            role="listbox"
            aria-label="Character roster"
            data-testid="character-roster"
          >
            {roster.map((fighter) => {
              const isP1 = p1Id === fighter.id;
              const isP2 = p2Id === fighter.id;
              const isActive = activeId === fighter.id;
              const failedMessage = Object.hasOwn(failedById, fighter.id)
                ? failedById[fighter.id]
                : null;
              const hasFailed = failedMessage !== null;
              const loadable = isManifestEntryLoadable(fighter.status);
              const cardFailureLabel = !loadable
                ? 'Missing'
                : failedMessage
                  ? classifyAssetErrorKind(failedMessage) === 'missing'
                    ? 'Missing'
                    : 'Load Error'
                  : null;

              const classes = ['cs-roster-card'];
              if (isActive) classes.push('is-focused');
              if (isP1) classes.push('is-p1');
              if (isP2) classes.push('is-p2');
              if (hasFailed || !loadable) classes.push('is-unavailable');

              return (
                <button
                  key={fighter.id}
                  type="button"
                  role="option"
                  aria-selected={isActive}
                  aria-label={`${fighter.displayName}${isP1 ? ', Player 1' : ''}${isP2 ? ', Player 2' : ''}${cardFailureLabel ? `, ${cardFailureLabel.toLowerCase()}` : ''}`}
                  className={classes.join(' ')}
                  style={{ '--fighter-accent': fighter.accentHex } as React.CSSProperties}
                  onClick={() => selectCharacter(fighter.id)}
                  data-fighter-id={fighter.id}
                >
                  <span className="cs-card-top">
                    <span className="cs-card-num">
                      {formatSlotNumber(fighter.slot)}
                    </span>
                    <span className="cs-card-tags">
                      {isP1 && <span className="cs-tag cs-tag-p1">P1</span>}
                      {isP2 && <span className="cs-tag cs-tag-p2">P2</span>}
                    </span>
                  </span>
                  <span className="cs-card-monogram" aria-hidden="true">
                    {fighter.monogram}
                  </span>
                  <span className="cs-card-bottom">
                    <span className="cs-card-name">{fighter.shortName}</span>
                    {cardFailureLabel && (
                      <span className="cs-card-missing">{cardFailureLabel}</span>
                    )}
                  </span>
                </button>
              );
            })}
          </div>

          <div className="cs-dock-actions">
            <p className="cs-key-hint">
              Arrows move · Tab switch player · Enter confirm · Drag to orbit
            </p>
            <div className="cs-confirm-group">
              {isCurrentSlotConfirmed && !bothConfirmed && (
                <button
                  type="button"
                  className="cs-secondary-btn"
                  onClick={() => unconfirmPlayer(activeSlot)}
                >
                  Unlock {activeSlot.toUpperCase()}
                </button>
              )}
              <button
                type="button"
                className={`cs-confirm-btn cs-confirm-${activeSlot}`}
                disabled={!confirmable || bothConfirmed}
                onClick={confirmActivePlayer}
              >
                {bothConfirmed
                  ? 'Both Ready'
                  : activeErrorMessage
                    ? activeErrorKind === 'missing'
                      ? 'Model Missing'
                      : 'Load Failed'
                    : !activePreviewMatches || preview.status === 'loading'
                      ? 'Loading…'
                      : `Confirm ${activeSlot === 'p1' ? 'Player 1' : 'Player 2'}`}
              </button>
            </div>
          </div>
        </div>
      </footer>
    </div>
  );
}
