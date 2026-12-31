import type { AppConfig } from '@/app/config.ts';
import type { PlatformProfile } from '@/app/platform.ts';
import type { RendererProfile } from '@/engine/rendering/rendererConfig.ts';

interface FoundationShellProps {
  readonly config: AppConfig;
  readonly platform: PlatformProfile;
  readonly rendererProfile: RendererProfile;
}

export function FoundationShell({
  config,
  platform,
  rendererProfile,
}: FoundationShellProps) {
  return (
    <main className="roxthon-shell">
      <section className="roxthon-card" aria-labelledby="roxthon-title">
        <h1 id="roxthon-title" className="roxthon-title">
          {config.name}
        </h1>
        <p className="roxthon-tagline">{config.tagline}</p>

        <dl className="roxthon-meta-grid">
          <div className="roxthon-meta-item">
            <dt className="roxthon-meta-label">Stage</dt>
            <dd className="roxthon-meta-value">Foundation Ready</dd>
          </div>
          <div className="roxthon-meta-item">
            <dt className="roxthon-meta-label">Device Class</dt>
            <dd className="roxthon-meta-value">{platform.deviceClass}</dd>
          </div>
          <div className="roxthon-meta-item">
            <dt className="roxthon-meta-label">WebGL2</dt>
            <dd className="roxthon-meta-value">
              {platform.webgl2Supported ? 'Supported' : 'Unavailable'}
            </dd>
          </div>
          <div className="roxthon-meta-item">
            <dt className="roxthon-meta-label">Quality Profile</dt>
            <dd className="roxthon-meta-value">
              {rendererProfile.tier} (max DPR {rendererProfile.maxPixelRatio})
            </dd>
          </div>
        </dl>

        <p className="roxthon-note">
          Infrastructure prepared for React 19, TypeScript, Vite, Three.js,
          React Three Fiber, Drei, Rapier 3D, Zustand, Zod, Howler.js, Vitest,
          and Playwright. No gameplay systems or character assets are loaded.
        </p>
      </section>
    </main>
  );
}
