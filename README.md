# ROXTHON
Fighting on Another LeveL With The Imagination of Freak

Stylized 3D anime-inspired fighting game targeting PC, Android, and iOS browsers.

> **Current Phase:** Foundation / infrastructure only. No characters, animations, stages, combat mechanics, or gameplay systems have been added yet.

## Tech Stack

- **UI & Build:** React 19, TypeScript (strict), Vite
- **3D Rendering:** Three.js, React Three Fiber, Drei
- **Physics:** `@dimforge/rapier3d-compat` (decoupled from React, fixed-timestep loop)
- **State & Validation:** Zustand, Zod
- **Audio:** Howler.js
- **Production Server:** Express 5 serving `dist/`
- **Quality & Testing:** ESLint, Vitest, Playwright

## Prerequisites

- Node.js 22+
- npm 10+

## Setup

```bash
npm install
```

Copy `.env.example` to `.env` if you need to override non-secret runtime defaults.

## Development

```bash
npm run dev
```

Starts the Vite development server on `http://0.0.0.0:3000`.

## Build & Production Server

```bash
npm run build
npm run start
```

- `npm run build` runs strict TypeScript checks (`tsc -b --noEmit`) followed by `vite build` into `dist/`.
- `npm run start` runs the Express 5 production server (`server.js`), serving `dist/` on `0.0.0.0:3000` with `application/wasm` MIME handling and SPA fallback.
- `npm run preview` serves `dist/` via Vite preview for quick local checks.

## Verification & Testing

```bash
npm run typecheck        # Strict TypeScript check across app, node & test projects
npm run lint             # ESLint flat config across source, scripts, tests, and config files
npm run test             # Vitest unit tests (tests/unit/)
npm run test:watch       # Vitest watch mode
npm run test:e2e         # Playwright E2E tests (tests/e2e/)
npm run assets:index     # Regenerate public/assets/manifests/registry.index.json
npm run assets:validate  # Run Phase 02 asset validation gates
```

See [`docs/ASSET_MANAGEMENT.md`](docs/ASSET_MANAGEMENT.md) for the complete asset registry, manifest schema v2, duplicate-safe acquisition workflow, and validation gates.

> **Note on Playwright:** Browser binaries are intentionally not downloaded during initial setup. Install them on machines/CI environments that run E2E tests with `npx playwright install`.

## Directory Overview

```text
public/assets/
├── characters/          # Character assets (empty)
├── animations/          # Animation assets (empty)
├── stages/              # Stage assets (empty)
├── textures/            # Texture atlases (empty)
├── audio/               # SFX and music (empty)
├── effects/             # VFX assets (empty)
├── ui/                  # UI sprites/icons/fonts (empty)
└── manifests/
    ├── schema/          # JSON Schemas for all 7 asset categories
    └── *.manifest.json  # Empty category manifests (validated by Zod)

src/
├── app/                 # Config & platform capability detection
├── engine/
│   ├── assets/          # Zod manifest schemas & validation helpers
│   ├── audio/           # Howler.js manager configuration shell
│   ├── input/           # Cross-platform input contracts (PC / gamepad / touch)
│   ├── physics/         # Fixed-timestep loop & lazy Rapier WASM initializer
│   └── rendering/       # Three.js renderer defaults & quality tier policy
├── game/                # Reserved for pure simulation & hitbox/hurtbox logic
├── scene/               # Canvas error & WebGL context-loss boundary
├── store/               # Zustand app store shell
├── styles/              # Base CSS & mobile safe-area rules
├── ui/                  # Foundation UI shell
└── utils/               # Shared helpers
```

## Architectural Boundaries

1. **Physics vs. Rendering:** `@dimforge/rapier3d-compat` is initialized lazily outside React and stepped with a fixed-timestep accumulator (`src/engine/physics/`).
2. **Combat Logic Separation:** Hitbox/hurtbox calculations and simulation rules belong in `src/game/`, separate from both Rapier rigid-body physics and React components.
3. **Cross-Platform Readiness:** Viewport safe-area handling, DPR clamping, software-WebGL detection, and explicit audio/input contracts are prepared for PC, Android, and iOS browsers.
