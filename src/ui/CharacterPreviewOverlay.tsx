import { useState } from 'react';
import type { CharacterPreviewTelemetry } from '@/scene/CharacterPreviewCanvas.tsx';
import { PREVIEW_CHARACTER_NAME } from '@/scene/characterPreviewConfig.ts';

interface CharacterPreviewOverlayProps {
  readonly appName: string;
  readonly telemetry: CharacterPreviewTelemetry;
  readonly isPlaying: boolean;
  readonly selectedClip: string | null;
  readonly onTogglePlay: () => void;
  readonly onSelectClip: (clipName: string) => void;
  readonly onResetCamera: () => void;
}

function formatClipLabel(clipName: string): string {
  return clipName
    .split('_')
    .filter((part) => part.length > 0)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(' ');
}

export function CharacterPreviewOverlay({
  appName,
  telemetry,
  isPlaying,
  selectedClip,
  onTogglePlay,
  onSelectClip,
  onResetCamera,
}: CharacterPreviewOverlayProps) {
  const [dockOpen, setDockOpen] = useState(true);
  const currentClip = selectedClip ?? telemetry.activeClip;

  return (
    <div className="roxthon-hud">
      <header className="roxthon-preview-header">
        <div className="roxthon-preview-title-block">
          <h1 className="roxthon-preview-brand">{appName}</h1>
          <p className="roxthon-preview-subject">
            {PREVIEW_CHARACTER_NAME} — Single Character Preview
          </p>
        </div>

        {telemetry.status === 'ready' && (
          <dl className="roxthon-preview-specs" aria-label="Model specifications">
            <div>
              <dt>Height</dt>
              <dd>
                {telemetry.modelHeight !== null
                  ? `${telemetry.modelHeight.toFixed(2)} m`
                  : '—'}
              </dd>
            </div>
            <div>
              <dt>Bones</dt>
              <dd>{telemetry.boneCount}</dd>
            </div>
            <div>
              <dt>Textures</dt>
              <dd>{telemetry.textureCount}</dd>
            </div>
            <div>
              <dt>Clips</dt>
              <dd>{telemetry.totalClips}</dd>
            </div>
          </dl>
        )}
      </header>

      {telemetry.status === 'loading' && (
        <div className="roxthon-preview-status" role="status">
          Loading {PREVIEW_CHARACTER_NAME}...
        </div>
      )}

      {telemetry.status === 'error' && (
        <div className="roxthon-preview-status roxthon-preview-error" role="alert">
          Failed to load {PREVIEW_CHARACTER_NAME}:{' '}
          {telemetry.error ?? 'Unknown error.'}
        </div>
      )}

      <div className="roxthon-dock-anchor">
        <button
          type="button"
          className="roxthon-dock-toggle"
          onClick={() => setDockOpen((prev) => !prev)}
          aria-expanded={dockOpen}
        >
          {dockOpen ? '▾ Hide Controls' : '▴ Show Controls'}
        </button>

        {dockOpen && (
          <div className="roxthon-dock" role="toolbar" aria-label="Preview controls">
            <button
              type="button"
              className="roxthon-dock-button"
              onClick={onTogglePlay}
              disabled={telemetry.status !== 'ready' || !currentClip}
            >
              {isPlaying ? 'Pause' : 'Play'}
            </button>

            {telemetry.availableIdleClips.length > 0 && (
              <label className="roxthon-dock-field">
                <span className="roxthon-dock-label">Idle</span>
                <select
                  className="roxthon-dock-select"
                  value={currentClip ?? ''}
                  onChange={(event) => onSelectClip(event.target.value)}
                  disabled={telemetry.status !== 'ready'}
                >
                  {telemetry.availableIdleClips.map((clipName) => (
                    <option key={clipName} value={clipName}>
                      {formatClipLabel(clipName)}
                    </option>
                  ))}
                </select>
              </label>
            )}

            <button
              type="button"
              className="roxthon-dock-button"
              onClick={onResetCamera}
              disabled={telemetry.status !== 'ready'}
            >
              Reset View
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
