import { execFileSync } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import {
  buildCharacterEntryFromGlb,
  deriveCharacterIdFromFilename,
} from '../src/engine/assets/characterManifestUtils.ts';
import { inspectGlbBuffer } from '../src/engine/assets/glbValidator.ts';
import {
  ASSET_CATEGORIES,
  CHARACTER_ROSTER_SLOT_COUNT,
  MANIFEST_SCHEMAS,
  RegistryIndexSchema,
} from '../src/engine/assets/manifestSchemas.ts';
import { DEFAULT_BUDGET_POLICY } from '../src/engine/assets/qualityBudgets.ts';
import {
  buildRegistryIndex,
  canRegisterAsset,
} from '../src/engine/assets/registry.ts';

const charactersDir = path.resolve(process.cwd(), 'public/assets/characters');
const manifestsDir = path.resolve(process.cwd(), 'public/assets/manifests');
const charactersManifestPath = path.join(
  manifestsDir,
  'characters.manifest.json',
);
const registryIndexPath = path.join(manifestsDir, 'registry.index.json');

function parseArgs(argv) {
  let zipPath = null;
  let expectedAnimations = 168;

  for (const arg of argv) {
    if (arg.startsWith('--expect-animations=')) {
      const val = Number(arg.slice('--expect-animations='.length));
      if (!Number.isInteger(val) || val < 0) {
        throw new Error(`Invalid --expect-animations value: ${arg}`);
      }
      expectedAnimations = val;
    } else if (!arg.startsWith('--') && zipPath === null) {
      zipPath = path.resolve(process.cwd(), arg);
    }
  }
  return { zipPath, expectedAnimations };
}

function readJson(filePath) {
  return JSON.parse(fs.readFileSync(filePath, 'utf8'));
}

function stableJson(value) {
  return JSON.stringify(value, null, 2) + '\n';
}

function extractGlbEntriesFromZip(zipPath, targetDir) {
  const pythonScript = `
import json, os, shutil, stat, sys, zipfile

zip_path, target_dir = sys.argv[1], sys.argv[2]
os.makedirs(target_dir, exist_ok=True)

extracted = []
skipped_non_glb = []
errors = []
seen_names = set()

with zipfile.ZipFile(zip_path, 'r') as zf:
    for info in zf.infolist():
        if info.is_dir():
            continue
        mode = info.external_attr >> 16
        if stat.S_ISLNK(mode):
            errors.append(f"Refused symlink entry in ZIP: {info.filename}")
            continue
        if info.filename.startswith('/') or '..' in info.filename.split('/'):
            errors.append(f"Refused unsafe path in ZIP: {info.filename}")
            continue
        base_name = os.path.basename(info.filename)
        if not base_name.lower().endswith('.glb'):
            skipped_non_glb.append(info.filename)
            continue
        if base_name in seen_names:
            errors.append(f"Duplicate GLB filename inside ZIP: {base_name}")
            continue
        seen_names.add(base_name)
        dest_path = os.path.join(target_dir, base_name)
        if os.path.exists(dest_path):
            errors.append(f"Refused to overwrite existing file: {base_name}")
            continue
        with zf.open(info, 'r') as src, open(dest_path, 'wb') as dst:
            shutil.copyfileobj(src, dst)
        extracted.append({"archivePath": info.filename, "fileName": base_name, "destPath": dest_path})

print(json.dumps({"extracted": extracted, "skippedNonGlb": skipped_non_glb, "errors": errors}))
`;

  const output = execFileSync(
    'python3',
    ['-c', pythonScript, zipPath, targetDir],
    { encoding: 'utf8' },
  );
  return JSON.parse(output);
}

function main() {
  const { zipPath, expectedAnimations } = parseArgs(process.argv.slice(2));
  if (!zipPath) {
    console.error(
      'Usage: npm run characters:import -- <path-to-characters.zip> [--expect-animations=168]',
    );
    process.exit(1);
  }
  if (!fs.existsSync(zipPath)) {
    console.error(`ZIP archive not found: ${zipPath}`);
    process.exit(1);
  }

  console.log(`Extracting unmodified GLB files from ${zipPath}...`);
  const extractResult = extractGlbEntriesFromZip(zipPath, charactersDir);

  if (extractResult.errors.length > 0) {
    for (const err of extractResult.errors) {
      console.error(`[ERROR][extract] ${err}`);
    }
    if (extractResult.extracted.length === 0) {
      process.exit(1);
    }
  }

  if (extractResult.skippedNonGlb.length > 0) {
    console.log(
      `Skipped ${extractResult.skippedNonGlb.length} non-GLB archive entries.`,
    );
  }

  const manifests = {};
  for (const category of ASSET_CATEGORIES) {
    manifests[category] = MANIFEST_SCHEMAS[category].parse(
      readJson(path.join(manifestsDir, `${category}.manifest.json`)),
    );
  }

  const acquiredAt = new Date().toISOString();
  const registrationErrors = [];
  const summaryRows = [];

  for (const item of extractResult.extracted) {
    const buffer = fs.readFileSync(item.destPath);
    const sha256 = crypto.createHash('sha256').update(buffer).digest('hex');
    const fileSizeBytes = buffer.byteLength;
    const glbInspection = inspectGlbBuffer(buffer);
    const id = deriveCharacterIdFromFilename(item.fileName);

    const { index } = buildRegistryIndex(manifests, null, DEFAULT_BUDGET_POLICY);
    const duplicateCheck = canRegisterAsset(index, {
      id,
      dedupeKey: `opengame:${item.fileName}:1.0.0`,
      sha256,
    });
    if (!duplicateCheck.allowed) {
      registrationErrors.push(
        `Duplicate prevented for ${item.fileName}: ${duplicateCheck.reason} (existing: ${duplicateCheck.existingAssetId})`,
      );
      continue;
    }

    const freeSlot = manifests.characters.rosterSlots.find(
      (slot) => slot.status === 'unassigned',
    );
    if (!freeSlot) {
      registrationErrors.push(
        `No unassigned roster slots remaining (max ${CHARACTER_ROSTER_SLOT_COUNT}) for ${item.fileName}.`,
      );
      continue;
    }

    const entry = buildCharacterEntryFromGlb({
      id,
      rosterSlot: freeSlot.slot,
      fileName: item.fileName,
      sha256,
      fileSizeBytes,
      acquiredAt,
      glbInspection,
      expectedAnimationCount: expectedAnimations,
    });

    freeSlot.status = 'assigned';
    freeSlot.characterId = entry.id;
    freeSlot.displayName = entry.name;
    manifests.characters.entries.push(entry);

    summaryRows.push({
      slot: freeSlot.slot,
      id: entry.id,
      fileName: item.fileName,
      fileSizeBytes,
      glbValid: glbInspection.valid,
      meshes: glbInspection.meshCount,
      bones: glbInspection.jointNodeNames.length,
      animations: glbInspection.animationNames.length,
      expectedAnimations,
      status: entry.status,
    });
  }

  // Validate updated manifest strictly before writing to disk.
  const validatedCharacters = MANIFEST_SCHEMAS.characters.parse(
    manifests.characters,
  );
  fs.writeFileSync(charactersManifestPath, stableJson(validatedCharacters));

  manifests.characters = validatedCharacters;
  const { index: updatedIndex, issues: indexIssues } = buildRegistryIndex(
    manifests,
    new Date().toISOString(),
    DEFAULT_BUDGET_POLICY,
  );
  const validatedIndex = RegistryIndexSchema.parse(updatedIndex);
  fs.writeFileSync(registryIndexPath, stableJson(validatedIndex));

  console.log('=== CHARACTER IMPORT REPORT ===');
  console.log(
    `Imported: ${summaryRows.length} GLB file(s) (expected ${CHARACTER_ROSTER_SLOT_COUNT} total roster slots).`,
  );
  for (const row of summaryRows) {
    console.log(
      `  [Slot ${row.slot}] ${row.id} | ${row.fileName} | ${row.fileSizeBytes} bytes | GLB:${row.glbValid ? 'OK' : 'FAIL'} | meshes:${row.meshes} | joints:${row.bones} | anims:${row.animations}/${row.expectedAnimations} | status:${row.status}`,
    );
  }
  const missingCount = Math.max(
    0,
    CHARACTER_ROSTER_SLOT_COUNT -
      validatedCharacters.rosterSlots.filter((s) => s.status === 'assigned')
        .length,
  );
  if (missingCount > 0) {
    console.warn(`[WARN] ${missingCount} character roster slot(s) still unassigned.`);
  }
  for (const err of [...registrationErrors, ...indexIssues.map((i) => i.message)]) {
    console.error(`[ERROR] ${err}`);
  }
  if (extractResult.errors.length > 0 || registrationErrors.length > 0) {
    process.exit(1);
  }
}

main();
