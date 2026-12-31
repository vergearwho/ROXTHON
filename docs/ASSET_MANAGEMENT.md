# ROXTHON — Asset Management Workflow (Phase 02)

This document defines the permanent asset registry, validation gates, and duplicate-safe acquisition workflow for ROXTHON.

> **Current State:** All 7 category manifests use `schemaVersion: 2` and are empty (`0` downloaded, `0` validated). All **10 character roster slots** in `public/assets/manifests/characters.manifest.json` are strictly `unassigned`, and `public/assets/manifests/skeleton-profiles.json` is empty until approved rigs and roster specifications are supplied.

## Directory Layout

```text
public/assets/
├── characters/                  # Approved character models (originals preserved unmodified)
├── animations/
│   └── shared/                  # Shared clips reusable across compatible skeleton profiles
├── stages/
│   ├── arenas/                  # Fighting stages
│   ├── backgrounds/             # Skyboxes & vistas
│   └── props/                   # Reusable props
├── textures/
│   ├── characters/
│   ├── stages/
│   ├── effects/
│   └── shared/                  # Shared PBR/cel/ramp/noise maps
├── audio/
│   ├── music/
│   ├── ambience/
│   ├── ui/
│   ├── sfx/
│   └── voice/
├── effects/
│   ├── particles/
│   ├── shaders/
│   └── meshes/
├── ui/
│   ├── icons/
│   ├── portraits/
│   ├── fonts/
│   └── atlases/
└── manifests/
    ├── registry.index.json      # Generated central index & deduplication map
    ├── skeleton-profiles.json   # Canonical rig bone contracts (currently empty)
    ├── characters.manifest.json # 10 unassigned slots + character asset entries
    ├── animations.manifest.json # Categorized animation clip entries
    ├── stages.manifest.json     # Stages, backgrounds, and props
    ├── textures.manifest.json   # Texture metadata & color-space records
    ├── audio.manifest.json      # Audio metadata, buses, and cross-browser format lists
    ├── effects.manifest.json    # Particles, special attacks, and impact VFX
    ├── ui.manifest.json         # Icons, portraits, fonts, atlases, layouts
    └── schema/                  # Draft 2020-12 JSON schemas generated from Zod v4
```

## Status Lifecycle

```text
planned → approved → acquiring → downloaded → validated
                                      ↓
                                   rejected
validated → deprecated
```

- `downloaded` and `validated` entries **must** include `sha256` and `fileSizeBytes`.
- `validated` entries **must** include `verification.verifiedAt`, `attribution.licenseId`, `attribution.author`, and `attribution.attributionText` (when `attributionRequired` is `true`).
- Empty manifests and unassigned roster slots pass validation cleanly without falsely marking missing assets as downloaded or verified.

## Duplicate-Safe Acquisition Workflow

1. **Pre-register** the approved entry as `planned` with a globally unique `id`, canonical `dedupeKey` (e.g., `provider:externalId:version` or `local:<id>:<version>`), and known license details. Leave `sha256`, `fileSizeBytes`, and `originRef` as `null` until acquired.
2. **Pre-flight duplicate check** against `registry.index.json` (`idIndex`, `dedupeKeyIndex`, `checksumIndex`) using `canRegisterAsset()` in `src/engine/assets/registry.ts`. Skip downloading if an identical `id`, `dedupeKey`, or `sha256` already exists.
3. **Acquire only approved assets.** Record the exact repo-relative path under `/assets/...`, compute `sha256` and `fileSizeBytes`, and preserve original approved character `.glb` files unmodified.
4. **Regenerate index** via `npm run assets:index`.
5. **Run validation** via `npm run assets:validate`. Promote to `validated` only after all applicable checks pass.

## Automated Validation Gates (`npm run assets:validate`)

1. **Schema v2 validation** — Parses all 7 category manifests, `skeleton-profiles.json`, and `registry.index.json` against Zod v4 schemas.
2. **Registry freshness & duplicate detection** — Recomputes `registry.index.json` and rejects duplicate `id`, `dedupeKey`, or `sha256` values or stale index files.
3. **Cross-reference & orphan check** — Validates `textureRefs`, `backgroundRefs`, `propRefs`, `animationSetRef`, `mobileFallbackAssetId`, `environmentMapTextureRef`, `skeletonProfileId`, and roster slot assignment consistency; warns on unregistered files on disk.
4. **File integrity (SHA-256 & byte size)** — Recomputes SHA-256 (`node:crypto`) and byte length for every `downloaded` or `validated` entry and fails on missing files or mismatches.
5. **GLB structural & Three.js loading check** — Runs `inspectGlbBuffer()` (header magic, version 2, chunk lengths, external URI warnings, skins/joints, animation clip names) and Three.js `GLTFLoader.parse()` on every `.glb` entry present on disk.
6. **Skeleton compatibility check** — Compares GLB skin joint node names against the referenced profile in `skeleton-profiles.json` (`rootBone` and `requiredBones`).
7. **Licensing & attribution check** — Enforces required license/author/attribution records for `validated` entries.

## Configurable Quality & Budget Policy

Desktop and mobile threshold profiles live in `src/engine/assets/qualityBudgets.ts` and are reflected in `registry.index.json` under `budgetPolicy`. Enforcement is deliberately **disabled (`enforced: false`, all thresholds `null`)** until actual character models, target devices, and graphics requirements have been reviewed.

## Commands

```bash
npm run assets:index      # Regenerate public/assets/manifests/registry.index.json
npm run assets:validate   # Run all asset validation gates
node scripts/build-registry-index.mjs --schemas  # Regenerate Draft 2020-12 JSON schemas from Zod
```
