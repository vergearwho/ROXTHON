import { useEffect, useMemo, useRef } from 'react';
import { loadAppConfig } from '@/app/config.ts';
import { detectPlatformProfile } from '@/app/platform.ts';
import { buildRendererProfile } from '@/engine/rendering/rendererConfig.ts';
import { fetchCharactersManifest } from '@/game/roster.ts';
import type { TouchInputOverrides } from '@/scene/arena/ArenaFighters.tsx';
import { CombatArenaCanvas } from '@/scene/arena/CombatArenaCanvas.tsx';
import { CanvasBoundary } from '@/scene/CanvasBoundary.tsx';
import { CharacterSelectCanvas } from '@/scene/CharacterSelectCanvas.tsx';
import { useAppStore } from '@/store/useAppStore.ts';
import {
  getActiveCharacterId,
  useSelectionStore,
} from '@/store/useSelectionStore.ts';
import { CharacterSelectOverlay } from '@/ui/CharacterSelectOverlay.tsx';
import { CombatHud } from '@/ui/CombatHud.tsx';
import { FoundationShell } from '@/ui/FoundationShell.tsx';

export function App() {
  const phase = useAppStore((state) => state.phase);
  const qualityTier = useAppStore((state) => state.qualityTier);
  const touchInputsRef = useRef<TouchInputOverrides>({ p1: {}, p2: {} });

  const manifest = useSelectionStore((state) => state.manifest);
  const roster = useSelectionStore((state) => state.roster);
  const activeSlot = useSelectionStore((state) => state.activeSlot);
  const p1Id = useSelectionStore((state) => state.p1Id);
  const p2Id = useSelectionStore((state) => state.p2Id);
  const selectedClip = useSelectionStore((state) => state.selectedClip);
  const isPlaying = useSelectionStore((state) => state.isPlaying);
  const retrySignal = useSelectionStore((state) => state.retrySignal);
  const resetCameraSignal = useSelectionStore((state) => state.resetCameraSignal);

  const setManifestLoading = useSelectionStore((state) => state.setManifestLoading);
  const setManifestReady = useSelectionStore((state) => state.setManifestReady);
  const setManifestError = useSelectionStore((state) => state.setManifestError);
  const setPreviewState = useSelectionStore((state) => state.setPreviewState);
  const setLoadProgress = useSelectionStore((state) => state.setLoadProgress);
  const markCharacterLoaded = useSelectionStore((state) => state.markCharacterLoaded);
  const markCharacterFailed = useSelectionStore((state) => state.markCharacterFailed);
  const setSelectedClip = useSelectionStore((state) => state.setSelectedClip);

  const config = useMemo(() => loadAppConfig(), []);
  const platform = useMemo(() => detectPlatformProfile(), []);
  const rendererProfile = useMemo(
    () => buildRendererProfile(qualityTier, platform),
    [qualityTier, platform],
  );

  useEffect(() => {
    const controller = new AbortController();
    setManifestLoading();
    fetchCharactersManifest(controller.signal)
      .then((loaded) => {
        if (!controller.signal.aborted) {
          setManifestReady(loaded);
        }
      })
      .catch((error: unknown) => {
        if (controller.signal.aborted) return;
        setManifestError(
          error instanceof Error
            ? error.message
            : 'Unable to load characters manifest.',
        );
      });

    return () => {
      controller.abort();
    };
  }, [setManifestLoading, setManifestReady, setManifestError]);

  if (!platform.webgl2Supported) {
    return (
      <CanvasBoundary>
        <FoundationShell
          config={config}
          platform={platform}
          rendererProfile={rendererProfile}
        />
      </CanvasBoundary>
    );
  }

  if (phase === 'arena') {
    return (
      <CanvasBoundary>
        <main className="roxthon-select-stage">
          <CombatArenaCanvas
            manifest={manifest}
            p1Id={p1Id}
            p2Id={p2Id}
            rendererProfile={rendererProfile}
            platform={platform}
            touchInputsRef={touchInputsRef}
          />
          <CombatHud
            touchInputsRef={touchInputsRef}
            resolvedTier={rendererProfile.tier}
            platform={platform}
          />
        </main>
      </CanvasBoundary>
    );
  }

  const activeId = getActiveCharacterId({ activeSlot, p1Id, p2Id });
  const activeFighter = roster.find((f) => f.id === activeId);
  const slotAccentHex = activeSlot === 'p1' ? '#f59e0b' : '#38bdf8';

  return (
    <CanvasBoundary>
      <main className="roxthon-select-stage">
        <CharacterSelectCanvas
          manifest={manifest}
          activeCharacterId={activeId}
          activeCharacterName={activeFighter?.displayName ?? 'Fighter'}
          slotAccentHex={slotAccentHex}
          rendererProfile={rendererProfile}
          isSoftwareGl={platform.isSoftwareGl}
          selectedClip={selectedClip}
          isPlaying={isPlaying}
          retrySignal={retrySignal}
          resetCameraSignal={resetCameraSignal}
          onPreviewUpdate={setPreviewState}
          onLoadProgress={setLoadProgress}
          onCharacterFailed={markCharacterFailed}
          onCharacterLoaded={markCharacterLoaded}
          onSelectClip={setSelectedClip}
        />
        <CharacterSelectOverlay />
      </main>
    </CanvasBoundary>
  );
}
