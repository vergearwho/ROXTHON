import { useMemo } from 'react';
import { loadAppConfig } from '@/app/config.ts';
import { detectPlatformProfile } from '@/app/platform.ts';
import { buildRendererProfile } from '@/engine/rendering/rendererConfig.ts';
import { CanvasBoundary } from '@/scene/CanvasBoundary.tsx';
import { useAppStore } from '@/store/useAppStore.ts';
import { FoundationShell } from '@/ui/FoundationShell.tsx';

export function App() {
  const qualityTier = useAppStore((state) => state.qualityTier);

  const config = useMemo(() => loadAppConfig(), []);
  const platform = useMemo(() => detectPlatformProfile(), []);
  const rendererProfile = useMemo(
    () => buildRendererProfile(qualityTier, platform),
    [qualityTier, platform],
  );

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
