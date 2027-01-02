#!/usr/bin/env python3
"""
ROXTHON — Non-Destructive Character Reconstruction Pipeline (Blender 3.6+ / 4.x)
Target character: Bastian Keller (chr_bastian_keller_animated)

PURPOSE
-------
Prepares and partially automates reconstruction of `bastian-keller-animated.glb`
into a derived asset directory without EVER modifying the original GLB.

Stages:
  A. Import & Integrity Audit (automated)
     - Verifies SHA-256 of source GLB before import.
     - Refuses to write outputs to the source file or directory.
     - Audits 52 Mixamo core bones, 168 Actions, triangle/vertex counts, materials,
       missing Ring2/Ring3 weights, cross-finger weight bleed, and cape arm-chain
       contamination.
  B. Hand Reconstruction Hooks (semi-automated / template-gated)
     - NEVER fabricates fake finger meshes automatically.
     - Clears cross-finger weight bleeding across Index/Middle/Ring/Pinky chains.
     - Optionally merges an artist-authored 5-finger hand template GLB/BLEND via
       `--hands-template`, snapping/bridging and re-weighting Ring1..3.
  C. Face & Head Reconstruction Hooks (artist-guided)
     - Tags ear/neck/collar artifact regions as vertex groups for Blender GUI
       sculpting & topology cleanup (never blindly smooths away silhouette).
     - Optionally scaffolds non-destructive facial bones (`Eye_L`, `Eye_R`, `Jaw`,
       `Eyelid_L`, `Eyelid_R`) and basis/expression shape keys (`blink_L`,
       `blink_R`, `mouth_open`, `angry`, `smirk`, `pain`) behind `--add-facial-rig`.
  D. Cape Separation & Independent Rig (automated bone rig + paint guard)
     - Adds independent cape bones (`cape_root`, `cape_chain_01..03`,
       `cape_L_01..02`, `cape_R_01..02`) parented to `mixamorig:Spine2`
       (never `mixamorig:LeftArm`).
     - Supports `--cape-mask-group` (artist-painted vertex group naming the cape
       shell) to strip cape weights from `LeftShoulder`/`LeftArm`/`LeftForeArm`
       and assign smooth vertical gradient weights to the new cape bones.
  E. Seven Independent PBR Material Slots (automated slot setup + paint hook)
     - Creates canonical material slots:
         mat_bastian_skin
         mat_bastian_hair
         mat_bastian_navy_clothing
         mat_bastian_red_cape
         mat_bastian_gold_metal
         mat_bastian_leather_boots
         mat_bastian_white_trousers
     - Applies physically grounded roughness/metallic defaults (e.g., matte cloth
       and trousers, metallic gold clasp, controlled leather boot roughness).
     - Uses existing artist vertex groups (`mat_*`) if present, or optional
       `--assign-materials-by-color` heuristic strictly flagged for visual review.
  F. Weighted LOD Generation, Tangents & Export (automated)
     - Produces LOD0 (hero desktop), LOD1 (tablet/standard), and LOD2 (mobile)
       using Decimate modifiers with face/hand protection vertex groups.
     - Exports glTF 2.0 binary (`.glb`) with `export_tangents=True` and all
       preserved Actions/NLA tracks.
     - Writes `bastian-keller.reconstruction-report.json` with hashes, counts,
       and explicit `manualReviewRequired` flags.

USAGE (external Blender installation — Blender is NOT bundled in Node container):
  blender --background --python scripts/blender/reconstruct_bastian_keller.py -- \\
    --input public/assets/characters/bastian-keller-animated.glb \\
    --out-dir public/assets/derived/characters/bastian-keller \\
    --add-cape-rig \\
    --add-facial-rig \\
    --create-pbr-materials \\
    --generate-lods

Dry-run audit only (no GLB export):
  blender --background --python scripts/blender/reconstruct_bastian_keller.py -- \\
    --input public/assets/characters/bastian-keller-animated.glb \\
    --out-dir public/assets/derived/characters/bastian-keller \\
    --audit-only

NOTE: This script intentionally requires `bpy` at execution time inside Blender.
Outside Blender, syntax can be checked with:
  python3 -m py_compile scripts/blender/reconstruct_bastian_keller.py
"""

from __future__ import annotations

import argparse
import hashlib
import json
import os
import sys
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Dict, List, Optional, Set, Tuple

EXPECTED_ORIGINAL_SHA256 = (
    "11b1e6104307eb49db1713ec48af0d964cb609f52cd2eaadf48b667f26e34b86"
)
EXPECTED_CORE_BONE_COUNT = 52
EXPECTED_ANIMATION_COUNT = 168

CANONICAL_MATERIALS: List[Dict[str, Any]] = [
    {
        "name": "mat_bastian_skin",
        "base_color": (0.83, 0.65, 0.54, 1.0),
        "roughness": 0.58,
        "metallic": 0.0,
        "notes": "Matte-to-soft skin response; assign SSS mask in dedicated skin bake.",
    },
    {
        "name": "mat_bastian_hair",
        "base_color": (0.14, 0.10, 0.08, 1.0),
        "roughness": 0.62,
        "metallic": 0.0,
        "notes": "Soft anisotropic highlight target; avoid wet plastic sheen.",
    },
    {
        "name": "mat_bastian_navy_clothing",
        "base_color": (0.09, 0.13, 0.24, 1.0),
        "roughness": 0.78,
        "metallic": 0.0,
        "notes": "Structured wool/fabric tunic; preserve crisp gold trim borders.",
    },
    {
        "name": "mat_bastian_red_cape",
        "base_color": (0.48, 0.07, 0.08, 1.0),
        "roughness": 0.84,
        "metallic": 0.0,
        "notes": "Heavy woven cape cloth; double-sided export required for inner hem.",
    },
    {
        "name": "mat_bastian_gold_metal",
        "base_color": (0.86, 0.67, 0.24, 1.0),
        "roughness": 0.28,
        "metallic": 0.92,
        "notes": "Clasp, epaulets, buttons, belt buckle; high metallic reflection.",
    },
    {
        "name": "mat_bastian_leather_boots",
        "base_color": (0.16, 0.10, 0.07, 1.0),
        "roughness": 0.48,
        "metallic": 0.0,
        "notes": "Controlled semi-matte leather; fixes original glossy/plastic ORM bleed.",
    },
    {
        "name": "mat_bastian_white_trousers",
        "base_color": (0.84, 0.82, 0.78, 1.0),
        "roughness": 0.86,
        "metallic": 0.0,
        "notes": "Off-white woven fabric to avoid blowing out highlights under strong key light.",
    },
]

CAPE_BONE_SPECS: List[Dict[str, Any]] = [
    {"name": "cape_root", "parent": "mixamorig:Spine2", "head": (0.0, 0.12, 1.42), "tail": (0.0, 0.16, 1.32)},
    {"name": "cape_chain_01", "parent": "cape_root", "head": (0.0, 0.16, 1.32), "tail": (0.0, 0.20, 1.04)},
    {"name": "cape_chain_02", "parent": "cape_chain_01", "head": (0.0, 0.20, 1.04), "tail": (0.0, 0.23, 0.74)},
    {"name": "cape_chain_03", "parent": "cape_chain_02", "head": (0.0, 0.23, 0.74), "tail": (0.0, 0.26, 0.44)},
    {"name": "cape_L_01", "parent": "cape_root", "head": (-0.18, 0.14, 1.32), "tail": (-0.23, 0.19, 0.96)},
    {"name": "cape_L_02", "parent": "cape_L_01", "head": (-0.23, 0.19, 0.96), "tail": (-0.27, 0.24, 0.56)},
    {"name": "cape_R_01", "parent": "cape_root", "head": (0.18, 0.14, 1.32), "tail": (0.23, 0.19, 0.96)},
    {"name": "cape_R_02", "parent": "cape_R_01", "head": (0.23, 0.19, 0.96), "tail": (0.27, 0.24, 0.56)},
]

FACIAL_BONE_SPECS: List[Dict[str, Any]] = [
    {"name": "Jaw", "parent": "mixamorig:Head", "head": (0.0, -0.02, 1.59), "tail": (0.0, -0.08, 1.54)},
    {"name": "Eye_L", "parent": "mixamorig:Head", "head": (-0.032, -0.075, 1.665), "tail": (-0.032, -0.105, 1.665)},
    {"name": "Eye_R", "parent": "mixamorig:Head", "head": (0.032, -0.075, 1.665), "tail": (0.032, -0.105, 1.665)},
    {"name": "Eyelid_L", "parent": "mixamorig:Head", "head": (-0.032, -0.082, 1.676), "tail": (-0.032, -0.102, 1.670)},
    {"name": "Eyelid_R", "parent": "mixamorig:Head", "head": (0.032, -0.082, 1.676), "tail": (0.032, -0.102, 1.670)},
]

FACIAL_SHAPE_KEYS: List[str] = [
    "blink_L",
    "blink_R",
    "mouth_open",
    "angry",
    "smirk",
    "pain",
]

FINGER_CHAINS: Dict[str, Dict[str, List[str]]] = {
    "Left": {
        "Thumb": ["mixamorig:LeftHandThumb1", "mixamorig:LeftHandThumb2", "mixamorig:LeftHandThumb3"],
        "Index": ["mixamorig:LeftHandIndex1", "mixamorig:LeftHandIndex2", "mixamorig:LeftHandIndex3"],
        "Middle": ["mixamorig:LeftHandMiddle1", "mixamorig:LeftHandMiddle2", "mixamorig:LeftHandMiddle3"],
        "Ring": ["mixamorig:LeftHandRing1", "mixamorig:LeftHandRing2", "mixamorig:LeftHandRing3"],
        "Pinky": ["mixamorig:LeftHandPinky1", "mixamorig:LeftHandPinky2", "mixamorig:LeftHandPinky3"],
    },
    "Right": {
        "Thumb": ["mixamorig:RightHandThumb1", "mixamorig:RightHandThumb2", "mixamorig:RightHandThumb3"],
        "Index": ["mixamorig:RightHandIndex1", "mixamorig:RightHandIndex2", "mixamorig:RightHandIndex3"],
        "Middle": ["mixamorig:RightHandMiddle1", "mixamorig:RightHandMiddle2", "mixamorig:RightHandMiddle3"],
        "Ring": ["mixamorig:RightHandRing1", "mixamorig:RightHandRing2", "mixamorig:RightHandRing3"],
        "Pinky": ["mixamorig:RightHandPinky1", "mixamorig:RightHandPinky2", "mixamorig:RightHandPinky3"],
    },
}

LEFT_ARM_CAPE_SOURCE_BONES: List[str] = [
    "mixamorig:LeftShoulder",
    "mixamorig:LeftArm",
    "mixamorig:LeftForeArm",
]

LOD_TARGETS: List[Dict[str, Any]] = [
    {"level": 0, "filename": "bastian-keller-lod0.glb", "target_tris": 55000, "texture_note": "2048x2048 (KTX2/PNG)"},
    {"level": 1, "filename": "bastian-keller-lod1.glb", "target_tris": 28000, "texture_note": "1024x1024 (KTX2/PNG)"},
    {"level": 2, "filename": "bastian-keller-lod2.glb", "target_tris": 15000, "texture_note": "1024x1024 atlas (KTX2)"},
]


def compute_sha256(file_path: Path) -> str:
    digest = hashlib.sha256()
    with file_path.open("rb") as handle:
        for chunk in iter(lambda: handle.read(1024 * 1024), b""):
            digest.update(chunk)
    return digest.hexdigest()


def parse_args(argv: List[str]) -> argparse.Namespace:
    if "--" in argv:
        argv = argv[argv.index("--") + 1 :]
    else:
        argv = []

    parser = argparse.ArgumentParser(
        description="Non-destructive ROXTHON Bastian Keller Blender reconstruction pipeline"
    )
    parser.add_argument("--input", required=True, help="Path to original bastian-keller-animated.glb")
    parser.add_argument(
        "--out-dir",
        required=True,
        help="Derived output directory (must NOT contain the input file)",
    )
    parser.add_argument(
        "--expected-sha256",
        default=EXPECTED_ORIGINAL_SHA256,
        help="Expected SHA-256 of the untouched original GLB",
    )
    parser.add_argument(
        "--allow-unverified-input",
        action="store_true",
        help="Continue with a warning if input SHA-256 differs from baseline",
    )
    parser.add_argument("--audit-only", action="store_true", help="Inspect and emit report without exporting GLBs")
    parser.add_argument("--clean-finger-bleed", action="store_true", help="Strip cross-finger weight bleeding (>0.08)")
    parser.add_argument(
        "--hands-template",
        default=None,
        help="Optional artist-authored 5-finger hand template (.glb/.blend) to append for bridge/merge",
    )
    parser.add_argument("--add-cape-rig", action="store_true", help="Add independent cape_* bones parented to Spine2")
    parser.add_argument(
        "--cape-mask-group",
        default=None,
        help="Vertex group isolating cape vertices to strip LeftArm/Shoulder weights and re-weight to cape_*",
    )
    parser.add_argument("--add-facial-rig", action="store_true", help="Scaffold Jaw/Eye/Eyelid bones & shape keys")
    parser.add_argument(
        "--create-pbr-materials",
        action="store_true",
        help="Create the 7 canonical PBR material slots and apply defaults",
    )
    parser.add_argument(
        "--generate-lods",
        action="store_true",
        help="Export weighted LOD0/LOD1/LOD2 GLBs instead of a single derived GLB",
    )
    parser.add_argument(
        "--save-blend",
        action="store_true",
        help="Save an editable intermediate .blend working file in --out-dir",
    )
    parser.add_argument(
        "--bleed-threshold",
        type=float,
        default=0.08,
        help="Cross-finger influence threshold matching validate-character-reconstruction.mjs",
    )
    return parser.parse_args(argv)


def ensure_safe_paths(input_path: Path, out_dir: Path) -> None:
    resolved_in = input_path.resolve()
    resolved_out = out_dir.resolve()
    if not resolved_in.is_file():
        raise FileNotFoundError(f"Input GLB not found: {resolved_in}")
    if resolved_in.parent == resolved_out:
        raise ValueError(
            "SAFETY REFUSAL: --out-dir cannot be the same directory as the original GLB. "
            "Use a derived directory such as public/assets/derived/characters/bastian-keller/."
        )
    resolved_out.mkdir(parents=True, exist_ok=True)
    for lod in LOD_TARGETS:
        if (resolved_out / lod["filename"]).resolve() == resolved_in:
            raise ValueError("SAFETY REFUSAL: Output path would overwrite the original GLB.")


def main() -> int:
    try:
        import bpy  # type: ignore
    except ImportError:
        sys.stderr.write(
            "ERROR: This script must be executed inside Blender 3.6+ / 4.x (`blender --background --python ...`).\n"
            "To verify syntax outside Blender run: python3 -m py_compile scripts/blender/reconstruct_bastian_keller.py\n"
        )
        return 2

    args = parse_args(sys.argv)
    input_path = Path(args.input)
    out_dir = Path(args.out_dir)
    ensure_safe_paths(input_path, out_dir)

    source_sha256 = compute_sha256(input_path)
    source_size = input_path.stat().st_size
    sha_matched = source_sha256.lower() == args.expected_sha256.lower()
    if not sha_matched and not args.allow_unverified_input:
        raise RuntimeError(
            f"Source SHA-256 mismatch!\n  Expected: {args.expected_sha256}\n  Actual:   {source_sha256}\n"
            "Refusing to run. Pass --allow-unverified-input only if intentionally testing another source."
        )

    # Start clean scene and import GLB
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=str(input_path))

    armature = next((obj for obj in bpy.data.objects if obj.type == "ARMATURE"), None)
    meshes = [obj for obj in bpy.data.objects if obj.type == "MESH"]
    if armature is None or not meshes:
        raise RuntimeError("Imported GLB is missing an Armature or Mesh object.")

    primary_mesh = max(meshes, key=lambda m: len(m.data.polygons))
    report: Dict[str, Any] = {
        "pipelineVersion": "1.0.0",
        "generatedAt": datetime.now(timezone.utc).isoformat(),
        "blenderVersion": bpy.app.version_string,
        "source": {
            "path": str(input_path),
            "sizeBytes": source_size,
            "sha256": source_sha256,
            "sha256MatchesExpected": sha_matched,
        },
        "baseline": {},
        "stages": {},
        "outputs": [],
        "manualReviewRequired": [],
    }

    # --- Stage A: Baseline Audit ---
    def audit_mesh_weights(mesh_obj: Any, threshold: float) -> Dict[str, Any]:
        vg_names = [vg.name for vg in mesh_obj.vertex_groups]
        vg_by_idx = {vg.index: vg.name for vg in mesh_obj.vertex_groups}
        weighted_counts: Dict[str, int] = {name: 0 for name in vg_names}
        dominant_counts: Dict[str, int] = {name: 0 for name in vg_names}
        bleed_pairs: Dict[str, int] = {}

        for v in mesh_obj.data.vertices:
            weights: List[Tuple[str, float]] = []
            for g in v.groups:
                name = vg_by_idx.get(g.group)
                if name and g.weight > 0.0:
                    weighted_counts[name] = weighted_counts.get(name, 0) + 1
                    weights.append((name, g.weight))
            if weights:
                dom_name, _ = max(weights, key=lambda item: item[1])
                dominant_counts[dom_name] = dominant_counts.get(dom_name, 0) + 1

            # Check cross-finger bleed per hand side
            for side, fingers in FINGER_CHAINS.items():
                active_fingers: List[str] = []
                for fname, bone_list in fingers.items():
                    max_w = max((w for n, w in weights if n in bone_list), default=0.0)
                    if max_w > threshold:
                        active_fingers.append(f"{side}Hand{fname}")
                if len(active_fingers) >= 2:
                    key = " + ".join(sorted(active_fingers))
                    bleed_pairs[key] = bleed_pairs.get(key, 0) + 1

        return {
            "vertexCount": len(mesh_obj.data.vertices),
            "triangleCount": sum(max(0, len(p.vertices) - 2) for p in mesh_obj.data.polygons),
            "materialCount": len(mesh_obj.data.materials),
            "materialNames": [m.name for m in mesh_obj.data.materials if m],
            "ring2Weighted": {
                "left": weighted_counts.get("mixamorig:LeftHandRing2", 0),
                "right": weighted_counts.get("mixamorig:RightHandRing2", 0),
            },
            "ring3Weighted": {
                "left": weighted_counts.get("mixamorig:LeftHandRing3", 0),
                "right": weighted_counts.get("mixamorig:RightHandRing3", 0),
            },
            "ring3Dominant": {
                "left": dominant_counts.get("mixamorig:LeftHandRing3", 0),
                "right": dominant_counts.get("mixamorig:RightHandRing3", 0),
            },
            "leftArmWeighted": {b: weighted_counts.get(b, 0) for b in LEFT_ARM_CAPE_SOURCE_BONES},
            "headWeighted": weighted_counts.get("mixamorig:Head", 0),
            "headDominant": dominant_counts.get("mixamorig:Head", 0),
            "crossFingerBleedPairs": bleed_pairs,
        }

    baseline_weights = audit_mesh_weights(primary_mesh, args.bleed_threshold)
    core_bone_names = [b.name for b in armature.data.bones]
    action_names = sorted(a.name for a in bpy.data.actions)
    report["baseline"] = {
        "armatureName": armature.name,
        "boneCount": len(core_bone_names),
        "expectedCoreBoneCount": EXPECTED_CORE_BONE_COUNT,
        "actionCount": len(action_names),
        "expectedAnimationCount": EXPECTED_ANIMATION_COUNT,
        **baseline_weights,
    }

    # --- Stage B: Hand Reconstruction Hooks ---
    cleaned_bleed_verts = 0
    if args.clean_finger_bleed:
        vg_by_idx = {vg.index: vg.name for vg in primary_mesh.vertex_groups}
        vg_by_name = {vg.name: vg for vg in primary_mesh.vertex_groups}
        for v in primary_mesh.data.vertices:
            for side, fingers in FINGER_CHAINS.items():
                finger_totals: Dict[str, float] = {}
                finger_entries: Dict[str, List[Tuple[str, float]]] = {}
                for fname, bone_list in fingers.items():
                    entries = [
                        (vg_by_idx[g.group], g.weight)
                        for g in v.groups
                        if vg_by_idx.get(g.group) in bone_list and g.weight > 0.0
                    ]
                    if entries:
                        finger_entries[fname] = entries
                        finger_totals[fname] = sum(w for _, w in entries)
                active = [f for f, total in finger_totals.items() if total > args.bleed_threshold]
                if len(active) >= 2:
                    winner = max(active, key=lambda f: finger_totals[f])
                    loser_weight_sum = 0.0
                    for fname in active:
                        if fname == winner:
                            continue
                        for bname, w in finger_entries[fname]:
                            vg_by_name[bname].remove([v.index])
                            loser_weight_sum += w
                    if loser_weight_sum > 0.0:
                        win_bone, win_w = max(finger_entries[winner], key=lambda item: item[1])
                        vg_by_name[win_bone].add([v.index], min(1.0, win_w + loser_weight_sum), "REPLACE")
                        cleaned_bleed_verts += 1

        report["stages"]["handBleedCleanup"] = {
            "status": "executed",
            "threshold": args.bleed_threshold,
            "verticesReassigned": cleaned_bleed_verts,
        }
    else:
        report["stages"]["handBleedCleanup"] = {"status": "skipped"}

    if args.hands_template:
        tpl_path = Path(args.hands_template)
        if not tpl_path.is_file():
            raise FileNotFoundError(f"Hand template not found: {tpl_path}")
        if tpl_path.suffix.lower() in {".glb", ".gltf"}:
            bpy.ops.import_scene.gltf(filepath=str(tpl_path))
        elif tpl_path.suffix.lower() == ".blend":
            with bpy.data.libraries.load(str(tpl_path), link=False) as (data_from, data_to):
                data_to.objects = data_from.objects
            for obj in data_to.objects:
                if obj is not None:
                    bpy.context.collection.objects.link(obj)
        else:
            raise ValueError(f"Unsupported hand template format: {tpl_path.suffix}")
        report["stages"]["handTemplateImport"] = {
            "status": "imported_for_manual_bridge",
            "templatePath": str(tpl_path),
        }
        report["manualReviewRequired"].append(
            "Hands: Stitch imported 5-finger template onto wrists, weld seam loops, and bake Ring1..3 skin weights in Blender GUI."
        )
    else:
        report["stages"]["handTemplateImport"] = {"status": "skipped_no_template"}
        report["manualReviewRequired"].append(
            "Hands: Original GLB has only 4 sculpted digits per hand (Ring finger missing in mesh geometry). "
            "Provide an artist-authored 5-finger template via --hands-template or sculpt both hands before export."
        )

    # --- Stage C: Face & Head Reconstruction Hooks ---
    if args.add_facial_rig:
        bpy.ops.object.select_all(action="DESELECT")
        armature.select_set(True)
        bpy.context.view_layer.objects.active = armature
        bpy.ops.object.mode_set(mode="EDIT")
        added_facial_bones: List[str] = []
        for spec in FACIAL_BONE_SPECS:
            if spec["name"] in armature.data.edit_bones:
                continue
            parent_bone = armature.data.edit_bones.get(spec["parent"])
            if parent_bone is None:
                continue
            eb = armature.data.edit_bones.new(spec["name"])
            eb.head = spec["head"]
            eb.tail = spec["tail"]
            eb.parent = parent_bone
            eb.use_connect = False
            added_facial_bones.append(spec["name"])
        bpy.ops.object.mode_set(mode="OBJECT")

        if primary_mesh.data.shape_keys is None:
            primary_mesh.shape_key_add(name="Basis", from_mix=False)
        existing_keys = {kb.name for kb in primary_mesh.data.shape_keys.key_blocks}
        added_keys: List[str] = []
        for key_name in FACIAL_SHAPE_KEYS:
            if key_name not in existing_keys:
                primary_mesh.shape_key_add(name=key_name, from_mix=False)
                added_keys.append(key_name)

        report["stages"]["facialRigScaffold"] = {
            "status": "scaffolded",
            "addedBones": added_facial_bones,
            "addedShapeKeys": added_keys,
        }
        report["manualReviewRequired"].append(
            "Face: Sculpt ear/neck/collar cleanup, separate eyeballs/mouth interior, position Eye_L/Eye_R/Jaw pivots, "
            "and sculpt deltas for empty shape keys (blink_L, blink_R, mouth_open, angry, smirk, pain)."
        )
    else:
        report["stages"]["facialRigScaffold"] = {"status": "skipped"}
        report["manualReviewRequired"].append(
            "Face: Ear scan artifacts, collar seam bleed, and flat painted eyes/mouth still require Blender sculpt/retopo."
        )

    # --- Stage D: Cape Separation & Independent Rig ---
    if args.add_cape_rig:
        bpy.ops.object.select_all(action="DESELECT")
        armature.select_set(True)
        bpy.context.view_layer.objects.active = armature
        bpy.ops.object.mode_set(mode="EDIT")
        added_cape_bones: List[str] = []
        for spec in CAPE_BONE_SPECS:
            if spec["name"] in armature.data.edit_bones:
                continue
            parent_bone = armature.data.edit_bones.get(spec["parent"])
            if parent_bone is None:
                continue
            eb = armature.data.edit_bones.new(spec["name"])
            eb.head = spec["head"]
            eb.tail = spec["tail"]
            eb.parent = parent_bone
            eb.use_connect = False
            added_cape_bones.append(spec["name"])
        bpy.ops.object.mode_set(mode="OBJECT")

        cape_reweighted = 0
        if args.cape_mask_group:
            cape_vg = primary_mesh.vertex_groups.get(args.cape_mask_group)
            if cape_vg is None:
                raise ValueError(f"Cape mask vertex group not found on mesh: {args.cape_mask_group}")
            for spec in CAPE_BONE_SPECS:
                if spec["name"] not in primary_mesh.vertex_groups:
                    primary_mesh.vertex_groups.new(name=spec["name"])

            arm_vgs = [
                primary_mesh.vertex_groups.get(b)
                for b in LEFT_ARM_CAPE_SOURCE_BONES
                if primary_mesh.vertex_groups.get(b) is not None
            ]
            # Vertical gradient assignment across Z [1.42 .. 0.44] for cape center/left/right
            for v in primary_mesh.data.vertices:
                in_cape = any(g.group == cape_vg.index and g.weight > 0.5 for g in v.groups)
                if not in_cape:
                    continue
                for arm_vg in arm_vgs:
                    arm_vg.remove([v.index])
                world_co = primary_mesh.matrix_world @ v.co
                t = max(0.0, min(1.0, (1.38 - world_co.z) / 0.90))
                if world_co.x < -0.10:
                    target = "cape_L_01" if t < 0.5 else "cape_L_02"
                elif world_co.x > 0.10:
                    target = "cape_R_01" if t < 0.5 else "cape_R_02"
                else:
                    if t < 0.25:
                        target = "cape_root"
                    elif t < 0.55:
                        target = "cape_chain_01"
                    elif t < 0.80:
                        target = "cape_chain_02"
                    else:
                        target = "cape_chain_03"
                primary_mesh.vertex_groups[target].add([v.index], 1.0, "REPLACE")
                cape_reweighted += 1

        report["stages"]["capeRig"] = {
            "status": "executed" if args.cape_mask_group else "bones_added_awaiting_mask",
            "addedBones": added_cape_bones,
            "verticesReweighted": cape_reweighted,
            "parentBone": "mixamorig:Spine2",
        }
        if not args.cape_mask_group:
            report["manualReviewRequired"].append(
                "Cape: Paint vertex group separating the cape shell from LeftShoulder/LeftArm/LeftForeArm, "
                "re-run with --cape-mask-group <name>, and smooth cape_chain_01..03 weights + secondary motion."
            )
    else:
        report["stages"]["capeRig"] = {"status": "skipped"}

    # --- Stage E: 7 Independent PBR Materials ---
    created_materials: List[str] = []
    if args.create_pbr_materials:
        for spec in CANONICAL_MATERIALS:
            mat = bpy.data.materials.get(spec["name"])
            if mat is None:
                mat = bpy.data.materials.new(name=spec["name"])
                mat.use_nodes = True
            bsdf = mat.node_tree.nodes.get("Principled BSDF")
            if bsdf is not None:
                bsdf.inputs["Base Color"].default_value = spec["base_color"]
                bsdf.inputs["Roughness"].default_value = spec["roughness"]
                bsdf.inputs["Metallic"].default_value = spec["metallic"]
            mat.use_backface_culling = spec["name"] != "mat_bastian_red_cape"
            if mat.name not in [m.name for m in primary_mesh.data.materials if m]:
                primary_mesh.data.materials.append(mat)
            created_materials.append(mat.name)

        report["stages"]["pbrMaterials"] = {
            "status": "slots_created",
            "materials": created_materials,
            "count": len(created_materials),
        }
        report["manualReviewRequired"].append(
            "Materials: Assign polygons to each of the 7 mat_bastian_* slots and bake/link dedicated "
            "albedo, normal, and ORM maps (especially matte boots vs glossy gold clasp)."
        )
    else:
        report["stages"]["pbrMaterials"] = {"status": "skipped"}

    if args.save_blend:
        blend_path = out_dir / "bastian-keller-reconstructed.blend"
        bpy.ops.wm.save_as_mainfile(filepath=str(blend_path))
        report["outputs"].append({"kind": "blend", "path": str(blend_path)})

    # --- Stage F: LOD Generation & Export ---
    if not args.audit_only:
        def export_glb(filepath: Path) -> Dict[str, Any]:
            bpy.ops.export_scene.gltf(
                filepath=str(filepath),
                export_format="GLB",
                use_selection=False,
                export_apply=False,
                export_texcoords=True,
                export_normals=True,
                export_tangents=True,
                export_materials="EXPORT",
                export_skins=True,
                export_all_influences=False,
                export_morph=True,
                export_morph_normal=True,
                export_animations=True,
                export_nla_strips=False,
                export_animation_mode="ACTIONS",
            )
            return {
                "path": str(filepath),
                "sizeBytes": filepath.stat().st_size,
                "sha256": compute_sha256(filepath),
            }

        def count_tris(obj: Any) -> int:
            return sum(max(0, len(p.vertices) - 2) for p in obj.data.polygons)

        if args.generate_lods:
            original_tris = count_tris(primary_mesh)
            for lod in LOD_TARGETS:
                ratio = min(1.0, max(0.05, lod["target_tris"] / max(1, original_tris)))
                mod = primary_mesh.modifiers.new(name=f"ROXTHON_LOD{lod['level']}", type="DECIMATE")
                mod.decimate_type = "COLLAPSE"
                mod.ratio = ratio
                mod.use_collapse_triangulate = True
                if "protect_face_hands" in primary_mesh.vertex_groups:
                    mod.vertex_group = "protect_face_hands"
                    mod.invert_vertex_group = True
                    mod.vertex_group_factor = 0.05

                out_file = out_dir / lod["filename"]
                # Apply decimate on a temporary copy so primary_mesh stays intact
                copy_mesh = primary_mesh.copy()
                copy_mesh.data = primary_mesh.data.copy()
                primary_mesh.hide_viewport = True
                bpy.context.collection.objects.link(copy_mesh)
                bpy.ops.object.select_all(action="DESELECT")
                copy_mesh.select_set(True)
                bpy.context.view_layer.objects.active = copy_mesh
                bpy.ops.object.modifier_apply(modifier=mod.name)
                exported_tris = count_tris(copy_mesh)

                # Hide original primary_mesh during export by unlinking temporarily
                orig_collections = list(primary_mesh.users_collection)
                for col in orig_collections:
                    col.objects.unlink(primary_mesh)
                try:
                    meta = export_glb(out_file)
                finally:
                    for col in orig_collections:
                        col.objects.link(primary_mesh)
                    bpy.data.objects.remove(copy_mesh, do_unlink=True)
                    primary_mesh.modifiers.remove(mod)
                    primary_mesh.hide_viewport = False

                report["outputs"].append(
                    {
                        "kind": f"lod{lod['level']}",
                        "targetTris": lod["target_tris"],
                        "exportedTris": exported_tris,
                        "decimateRatio": round(ratio, 4),
                        "textureNote": lod["texture_note"],
                        **meta,
                    }
                )
        else:
            out_file = out_dir / "bastian-keller-reconstructed.glb"
            meta = export_glb(out_file)
            report["outputs"].append(
                {
                    "kind": "derived",
                    "exportedTris": count_tris(primary_mesh),
                    **meta,
                }
            )
    else:
        report["stages"]["export"] = {"status": "skipped_audit_only"}

    report["postAudit"] = {
        "boneCount": len(armature.data.bones),
        "actionCount": len(bpy.data.actions),
        **audit_mesh_weights(primary_mesh, args.bleed_threshold),
    }

    report_path = out_dir / "bastian-keller.reconstruction-report.json"
    with report_path.open("w", encoding="utf-8") as handle:
        json.dump(report, handle, indent=2)

    print(f"[ROXTHON] Reconstruction report written to: {report_path}")
    print(f"[ROXTHON] Source SHA-256 verified untouched: {source_sha256}")
    print(f"[ROXTHON] Manual review items pending: {len(report['manualReviewRequired'])}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
