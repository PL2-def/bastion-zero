// Télécharge les textures PBR réelles (CC0 — Poly Haven) utilisées par la carte.
// Usage : node ./scripts/fetch-textures.mjs [--res 1k|2k] [--force]
// Licence : toutes les textures Poly Haven sont CC0 (domaine public) — https://polyhaven.com/license
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const rootDir = path.resolve(path.dirname(__filename), '..');
const outDir = path.join(rootDir, 'assets', 'textures');

const args = process.argv.slice(2);
const res = args.includes('--res') ? args[args.indexOf('--res') + 1] : '1k';
const force = args.includes('--force');
const onlyArg = args.includes('--only') ? args[args.indexOf('--only') + 1].split(',').map((s) => s.trim()).filter(Boolean) : null;

// Doit rester synchronisé avec PBR_SETS dans js/pbr-materials.js
export const TEXTURE_IDS = [
  'asphalt_02',
  'hexagonal_concrete_paving',
  'concrete_floor_worn_001',
  'large_grey_tiles',
  'rocks_ground_02',
  'hangar_concrete_floor',
  'monastery_stone_floor',
  'concrete_block_wall',
  'concrete_wall_008',
  'defense_wall',
  'metal_plate_02',
  'metal_grate_rusty',
  'metal_plate',
  'weathered_planks',
  'corrugated_iron_02',
  'painted_metal_shutter',
  'green_metal_rust'
];

const MAPS = [
  { keys: ['Diffuse', 'col_1', 'col_01', 'diff'], file: 'diff' },
  { keys: ['nor_gl'], file: 'nor' },
  { keys: ['arm'], file: 'arm' }
];

function sha256File(p) {
  return crypto.createHash('sha256').update(fs.readFileSync(p)).digest('hex');
}

async function download(url, dest) {
  const r = await fetch(url);
  if (!r.ok) throw new Error(`${r.status} ${url}`);
  const buf = Buffer.from(await r.arrayBuffer());
  fs.writeFileSync(dest, buf);
  return buf.length;
}

let total = 0;
const targetIds = onlyArg ? TEXTURE_IDS.filter((id) => onlyArg.includes(id)) : TEXTURE_IDS;
for (const id of targetIds) {
  const dir = path.join(outDir, id);
  fs.mkdirSync(dir, { recursive: true });
  const files = await (await fetch(`https://api.polyhaven.com/files/${id}`)).json();
  for (const m of MAPS) {
    const dest = path.join(dir, `${m.file}.jpg`);
    let shouldDownload = force || !fs.existsSync(dest);
    if (!shouldDownload && m.file === 'diff') {
      const diffHash = sha256File(dest);
      const armPath = path.join(dir, 'arm.jpg');
      const norPath = path.join(dir, 'nor.jpg');
      const matchesArm = fs.existsSync(armPath) && sha256File(armPath) === diffHash;
      const matchesNor = fs.existsSync(norPath) && sha256File(norPath) === diffHash;
      if (matchesArm || matchesNor) {
        console.log(`[REPAIR] ${id}/diff.jpg identique à ${matchesArm ? 'arm' : 'nor'} — retéléchargement...`);
        shouldDownload = true;
      }
    }
    if (!shouldDownload) continue;
    const matchedKey = m.keys.find((k) => files?.[k]?.[res]?.jpg);
    const entry = matchedKey ? files[matchedKey][res].jpg : null;
    if (!entry) {
      console.warn(`[WARN] ${id}: carte ${m.keys.join('/')} ${res} introuvable`);
      continue;
    }
    const size = await download(entry.url, dest);
    total += size;
    console.log(`[OK] ${id}/${m.file}.jpg (${(size / 1024).toFixed(0)} Ko)`);
  }
}
console.log(`\nTerminé — ${(total / 1048576).toFixed(1)} Mo téléchargés dans assets/textures/`);
