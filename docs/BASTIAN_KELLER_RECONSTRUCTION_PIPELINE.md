# ROXTHON — Bastian Keller Non-Destructive Reconstruction Pipeline

**Character ID:** `chr_bastian_keller_animated`  
**Original Asset (READ-ONLY):** `/public/assets/characters/bastian-keller-animated.glb`  
**Original Size / SHA-256:** `22,534,112` bytes / `11b1e6104307eb49db1713ec48af0d964cb609f52cd2eaadf48b667f26e34b86`  
**Status:** Pipeline prepared — **derived meshes have NOT yet been generated** because Blender and `gltf-transform` are not installed in this runtime container.

---

## 1. Execution Environment Split (Honest Tool Boundary)

| Capability | Runs in This Container (Node.js / Chromium) | Requires External DCC / CLI (Blender 3.6+/4.x, `gltf-transform`) |
| --- | :---: | :---: |
| SHA-256 protection & structural GLB v2 validation | Yes (`validate-character-reconstruction.mjs`) | — |
| Interleaved skin-weight / bleed / `Ring2`–`Ring3` audit | Yes | Also audited inside Blender script |
| Real Chromium `GLTFLoader` + texture decode verification | Yes (`browserGlbValidator.mjs`) | — |
| Python script syntax check (`py_compile`) | Yes | — |
| 5-finger hand geometry sculpting / template bridging | **No** | **Yes (Blender GUI + `--hands-template`)** |
| Ear, neck, collar artifact sculpting & eye/mouth separation | **No** | **Yes (Blender GUI)** |
| Cape shell vertex painting & cloth bone weighting | **No** | **Yes (Blender GUI + `--cape-mask-group`)** |
| Sculpting facial shape keys (`blink_L/R`, `mouth_open`, etc.) | **No** | **Yes (Blender GUI)** |
| PBR texture splitting/rebaking (7 materials) & AO/normal baking | **No** | **Yes (Blender / Substance / DCC)** |
| Weighted LOD0/LOD1/LOD2 Decimate export with `TANGENT` | **No** | **Yes (`reconstruct_bastian_keller.py`)** |
| KTX2 / BasisU GPU texture compression | **No** | **Yes (`gltf-transform` / `toktx`)** |
| Mobile hardware FPS & thermal profiling | **No** (SwiftShader CPU only) | **Yes (physical phone / tablet)** |

---

## 2. Original-to-Derived Non-Destructive Workflow

### Directory Isolation

```text
public/assets/
├── characters/                              # READ-ONLY original OpenGame GLBs
│   └── bastian-keller-animated.glb          # NEVER overwritten or modified
└── derived/
    └── characters/
        └── bastian-keller/                  # Target output directory (created by Blender)
            ├── bastian-keller-reconstructed.blend
            ├── bastian-keller-lod0.glb      # Hero / desktop (~45k–60k tris)
            ├── bastian-keller-lod1.glb      # Standard / tablet (~25k–30k tris)
            ├── bastian-keller-lod2.glb      # Mobile (~12k–18k tris)
            └── bastian-keller.reconstruction-report.json
```

### Mandatory Rules

1. **Zero mutation of originals:** `reconstruct_bastian_keller.py` verifies the input SHA-256 before importing and refuses to write into the source directory.
2. **Preserve core rig & animations:** All **52** core Mixamo bones (`opengame_mixamo_52`, root `mixamorig:Hips`) and all **168** embedded animation clips remain intact. Added cape/facial bones are strictly additive children (`mixamorig:Spine2` → `cape_*`, `mixamorig:Head` → `Jaw`/`Eye_*`/`Eyelid_*`).
3. **Manifest separation:** Live `public/assets/manifests/characters.manifest.json` stays pointed at the verified original until derived GLBs exist, pass strict validation, and pass license/attribution review. The intended derived entry is staged in `docs/proposals/bastian-keller.manifest-proposal.json`.
4. **Rollback:** Because originals are untouched and derived files live in a separate versioned folder, rolling back requires zero asset restoration — simply keep loading the original manifest path.

### External Execution Sequence

```bash
# 1. Run Blender audit + rig/material scaffold (save intermediate .blend for artist passes)
blender --background --python scripts/blender/reconstruct_bastian_keller.py -- \
  --input public/assets/characters/bastian-keller-animated.glb \
  --out-dir public/assets/derived/characters/bastian-keller \
  --clean-finger-bleed \
  --add-cape-rig \
  --add-facial-rig \
  --create-pbr-materials \
  --save-blend

# 2. Artist completes manual passes inside bastian-keller-reconstructed.blend:
#    - Bridge/sculpt 5-finger hands (both L/R) & paint Ring1..3 weights.
#    - Sculpt ear/neck/collar cleanup, separate eyes/mouth, paint expression shape keys.
#    - Paint vertex group isolating cape shell & run with --cape-mask-group <name>.
#    - Assign polygons & bake dedicated PBR maps for all 7 mat_bastian_* slots.
#    - Paint `protect_face_hands` vertex group to shield face/hands during LOD decimation.

# 3. Export LOD0/LOD1/LOD2 with TANGENT attributes and all 168 Actions preserved.

# 4. Validate derived GLBs in Node.js + real Chromium GLTFLoader:
node scripts/validate-character-reconstruction.mjs \
  --original public/assets/characters/bastian-keller-animated.glb \
  --derived public/assets/derived/characters/bastian-keller/bastian-keller-lod0.glb \
  --lod1 public/assets/derived/characters/bastian-keller/bastian-keller-lod1.glb \
  --lod2 public/assets/derived/characters/bastian-keller/bastian-keller-lod2.glb \
  --require-strict \
  --json public/assets/derived/characters/bastian-keller/validation-report.json
```

---

## 3. Verified Baseline Defects Driving Reconstruction

| Area | Verified Original GLB Finding (`bastian-keller-animated.glb`) | Reconstruction Target |
| --- | --- | --- |
| **Hands** | 4 sculpted digits/hand (ring finger missing from mesh). `LeftHandRing3 = 0`, `RightHandRing3 = 0` weighted verts. `Ring2` has `0` dominant verts (`L=57`, `R=73`). Cross-finger bleed (`w > 0.08`): `L Middle+Ring=149`, `R Middle+Ring=128`, `L Pinky+Ring=42`, `R Pinky+Ring=41`, `L Index+Middle=33`, `R Index+Middle=64`, triple-bleed `L=13`, `R=14`. | 5 anatomically proportioned digits/hand, clean ring-finger topology, `Ring2`/`Ring3` dominant weights > 0, `0` cross-finger bleed vertices. |
| **Face / Head** | Single rigid `Head` bone holding `77,040` weighted verts (`w > 0`, `45.6%`; `69,629` dominant, `41.2%`). No jaw/eye/eyelid bones or morph targets. Flat painted eyes/mouth, lumpy ear scan artifacts, blotchy neck/collar seam bleed. | Clean ear/jaw/nose/lip profile, separated eyes & mouth interior, optional `Jaw`/`Eye_L`/`Eye_R`/`Eyelid_L`/`Eyelid_R` bones, 6 shape keys (`blink_L`, `blink_R`, `mouth_open`, `angry`, `smirk`, `pain`). |
| **Cape** | No cape bones. Skinned onto left arm chain (`w > 0`: `LeftShoulder=18,694`, `LeftArm=18,952`, `LeftForeArm=13,232` vs Right `7,699`/`5,791`/`6,832`). Chest clasp seam crushing. | Detached from left arm chain; independent `cape_root`, `cape_chain_01..03`, `cape_L_01..02`, `cape_R_01..02` parented to `mixamorig:Spine2`; torso/arm clearance. |
| **Materials** | 1 shared material (`bastian-keller`, `doubleSided: true`), 1 shared ORM map → leather boots look glossy/plastic. No `TANGENT` vertex attribute. | 7 canonical PBR material slots (`mat_bastian_skin`, `mat_bastian_hair`, `mat_bastian_navy_clothing`, `mat_bastian_red_cape`, `mat_bastian_gold_metal`, `mat_bastian_leather_boots`, `mat_bastian_white_trousers`) + exported `TANGENT` attribute. |

---

## 4. Animation Compatibility Test Plan (All 168 Clips)

### Bone Name & Root-Motion Invariants

- Verify Three.js sanitizes `mixamorig:*` → `mixamorig*` identically between original and derived GLBs (`0` broken tracks, `0` invalid node targets).
- Preserve `mixamorig:Hips` rest rotation (`[-0.7071068, 0.0000296, 0.0000321, 0.7071068]`, `-90°` X) so **local Y on `mixamorig:Hips`** remains world forward/back meters.
- Verify all `168` clip names match the original set across all 9 verified categories:

| Category | Verified Clip Count | Primary Reconstruction Checks |
| --- | ---: | --- |
| Idle | 19 | Relaxed 5-finger curl, resting cape drape clear of legs/floor, collar seam stability. |
| Movement | 13 | Shoulder/cape independence, hip/trouser crease deformation, `catwalk_walk` (`4.93 m` root motion). |
| Running | 9 | Arm swing without pulling cape; foot-to-ground heel/toe roll. |
| Jumping | 8 | Vertical cape trail clearance; knee/boot bend (`running_jump`, `4.27 m` displacement). |
| Attacking | 44 | Fist closure (`hook_punch`, `elbow_uppercut_combo`) verifying all 5 digits curl cleanly with zero inter-finger collapse; high-extension kicks (`thrust_kick`, `flip_kick` `4.47 m`, `hurricane_kick` `3.30 m`). |
| Blocking | 2 | Forearm guard alignment without cape clipping across chest/face. |
| Dodging | 5 | High-velocity lateral/vertical displacement (`jump_away` `3.13 m` XZ, `aerial_evade` `2.67 m` XZ, `corkscrew_evade` `2.26 m` XZ). |
| Hit reactions | 12 | Neck/head whip stability, jaw/facial expression compatibility (`body_blow_impact` `3.26 m`). |
| Other | 56 | Full playback smoke pass (`falling_to_roll` `3.65 m`, `dive_roll` `3.59 m`, `running_slide` `6.42 m`, `front_flip` `6.27 m`, `running_front_flip` `4.23 m`). |

### Deformation & Transition Checklist (Run After Blender Export)

1. Load derived `LOD0` inside Three.js preview and scrub start / 25% / 50% / 75% / end frames for representative clips from each category.
2. Inspect left and right hands close-up during open-palm idle vs tight fist (`hook_punch`) — verify zero web stretching between `Index`/`Middle`/`Ring`/`Pinky`.
3. Inspect left shoulder/arm during high punches and raises — verify zero cape pulling from `LeftArm`/`LeftForeArm`.
4. Verify crossfades (`0.25 s`–`0.35 s`) between `breathing_idle` ↔ `fight_idle` ↔ `hook_punch` ↔ `thrust_kick` ↔ hit reaction produce zero snapping on `cape_*` or `Head`.
5. Confirm root-motion clamping / in-place extraction strategy before combat state-machine integration so `4–6 m` clip displacements do not teleport fighters outside arena bounds.

---

## 5. Mobile Optimization Report

### Verified Current Baseline (`390×844` Headless Chromium SwiftShader)

| Metric | Verified Original Baseline |
| --- | --- |
| Triangles | `186,270` character (`186,338` total incl. `68` stage tris) |
| Vertices | `168,954` |
| Materials / Draw Calls | `1` material / `4` total draw calls (incl. stage) |
| Embedded Textures | `4096×4096` Color JPEG (`1.53 MB`), `2048×2048` Normal JPEG (`0.88 MB`), `2048×2048` ORM JPEG (`0.61 MB`) |
| Uncompressed GPU Texture Memory | `96.00 MB` raw RGBA / **`128.00 MB` with mipmaps** |
| GLB File Size | `22.53 MB` (`22,534,112` bytes) |
| Textures / Geometries in `renderer.info` | `8` GPU textures / `4` GPU geometries |
| JS Heap (dev StrictMode double-mount) | `159.26 MB` used / `179.29 MB` total |
| Timing (CPU SwiftShader only — NOT phone GPU) | `478.7 ms` initial render, `0.7 ms` steady JS submit, `386–462 ms` fenced frame (`~2.2–2.6 FPS` CPU) |

> **Important:** SwiftShader CPU timing cannot predict real mobile GPU FPS or thermals. All FPS claims must be re-measured on physical Android/iOS hardware after derived GLBs are exported.

### Reconstruction Optimization Targets

| Target Profile | Triangles | Texture Resolution & Compression | Est. GPU Tex Mem (w/ mips) | Notes |
| --- | ---: | --- | ---: | --- |
| **LOD0 (Hero / Desktop)** | `45,000–60,000` | `2048×2048` KTX2 (BasisU UASTC/ETC1S) | `~10–21 MB` (BC7/ASTC) or `~21–32 MB` RGBA | Protected face/hands via `protect_face_hands` vertex group. |
| **LOD1 (Standard / Tablet)** | `25,000–30,000` | `1024×1024` KTX2 | `~4–8 MB` compressed | Mid-range fighters & 2P split/wide shots. |
| **LOD2 (Mobile / Performance)** | `12,000–18,000` | `1024×1024` packed atlas (KTX2) | `~2.5–5.5 MB` compressed | Lowest shader/vertex load; preserves silhouette & cape readability. |

### Draw-Call Trade-Off: 7 PBR Materials vs Mobile Atlasing

- Splitting 1 material into **7 separate PBR materials** adds up to **`+6` draw calls per fighter** (`+12` for a 2-fighter match).
- **Recommended strategy:**
  - Keep **7 independent materials in the Blender master `.blend` and LOD0** for clean authoring, lighting parity, and skin/metal/leather calibration.
  - For **LOD1/LOD2 mobile builds**, pack albedo/normal/ORM into a single **shared PBR atlas** (or 2 materials: opaque + double-sided cape) so mobile draw calls stay near `1–2` per fighter while preserving the calibrated roughness/metallic separation baked from the 7 source materials.

### Animation Payload Optimization

- All `168` clips are preserved in the canonical derived master archive (`LOD0`).
- For mobile combat downloads, a future phase can split the clips into:
  1. **Core fighting pack** (idle, walk, run, jump, block, dodge, core punches/kicks, hit reactions, KO, victory — ~35–50 clips) bundled into the match GLB.
  2. **Extended pack** (remaining emotes/variant moves) loaded lazily on demand.
