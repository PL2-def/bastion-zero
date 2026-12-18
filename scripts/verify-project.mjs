import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const rootDir = path.resolve(__dirname, '..');

let errors = 0;
function fail(msg) {
  console.error(`[FAIL] ${msg}`);
  errors++;
}
function ok(msg) {
  console.log(`[OK]   ${msg}`);
}

const requiredFiles = [
  '.nojekyll',
  '.gitignore',
  '.github/workflows/deploy-pages.yml',
  'index.html',
  'css/style.css',
  'README.md',
  'vendor/three.module.min.js',
  'vendor/peerjs.min.js',
  'vendor/addons/postprocessing/EffectComposer.js',
  'vendor/addons/postprocessing/UnrealBloomPass.js',
  'vendor/addons/postprocessing/RenderPass.js',
  'vendor/addons/postprocessing/OutputPass.js',
  'vendor/addons/utils/BufferGeometryUtils.js',
  'assets/sky/night_milkyway.jpg'
];

for (const rel of requiredFiles) {
  const full = path.join(rootDir, rel);
  if (!fs.existsSync(full)) {
    fail(`Fichier requis manquant : ${rel}`);
  } else if (rel !== '.nojekyll' && fs.statSync(full).size === 0) {
    fail(`Fichier requis vide : ${rel}`);
  } else {
    ok(`Présent : ${rel}`);
  }
}

// Vérifier si three.module.min.js référence three.core.min.js
const threeMinPath = path.join(rootDir, 'vendor', 'three.module.min.js');
if (fs.existsSync(threeMinPath)) {
  const threeContent = fs.readFileSync(threeMinPath, 'utf8');
  if (threeContent.includes('three.core.min.js')) {
    const corePath = path.join(rootDir, 'vendor', 'three.core.min.js');
    if (!fs.existsSync(corePath) || fs.statSync(corePath).size === 0) {
      fail('three.module.min.js importe three.core.min.js mais vendor/three.core.min.js est absent !');
    } else {
      ok('Dépendance interne three.core.min.js présente dans vendor/');
    }
  }
}

// Vérifier l'absence de chemins absolus racine qui cassent sur GitHub Pages (/repo/)
function scanPaths(filePath, rel) {
  const content = fs.readFileSync(filePath, 'utf8');
  const badPatterns = [
    /(?:src|href)\s*=\s*["']\/(?!\/)/g,
    /import\s+[^'"]*from\s*["']\/(?!\/)/g,
    /url\(\s*["']?\/(?!\/)/g
  ];
  for (const re of badPatterns) {
    const match = content.match(re);
    if (match) {
      fail(`Chemin absolu racine détecté dans ${rel} : ${match[0]}`);
    }
  }
}

const htmlPath = path.join(rootDir, 'index.html');
if (fs.existsSync(htmlPath)) scanPaths(htmlPath, 'index.html');

const cssPath = path.join(rootDir, 'css', 'style.css');
if (fs.existsSync(cssPath)) scanPaths(cssPath, 'css/style.css');

const jsDir = path.join(rootDir, 'js');
if (fs.existsSync(jsDir)) {
  const jsFiles = fs.readdirSync(jsDir).filter((f) => f.endsWith('.js'));
  if (jsFiles.length === 0) {
    fail('Aucun fichier JS dans js/');
  }
  for (const f of jsFiles) {
    const full = path.join(jsDir, f);
    scanPaths(full, `js/${f}`);
    try {
      execFileSync(process.execPath, ['--check', full], { stdio: 'pipe' });
      ok(`Syntaxe valide : js/${f}`);
    } catch (e) {
      fail(`Erreur de syntaxe dans js/${f} : ${e.stderr?.toString() || e.message}`);
    }
  }
} else {
  fail('Répertoire js/ introuvable');
}

const pbrTextureIds = [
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

function sha256File(filePath) {
  return crypto.createHash('sha256').update(fs.readFileSync(filePath)).digest('hex');
}

let pbrValid = 0;
for (const id of pbrTextureIds) {
  const dir = path.join(rootDir, 'assets', 'textures', id);
  const diffPath = path.join(dir, 'diff.jpg');
  const norPath = path.join(dir, 'nor.jpg');
  const armPath = path.join(dir, 'arm.jpg');
  let texOk = true;
  for (const [label, filePath] of [['diff.jpg', diffPath], ['nor.jpg', norPath], ['arm.jpg', armPath]]) {
    if (!fs.existsSync(filePath) || fs.statSync(filePath).size === 0) {
      fail(`Texture PBR manquante ou vide : assets/textures/${id}/${label}`);
      texOk = false;
    }
  }
  if (texOk) {
    const diffHash = sha256File(diffPath);
    const armHash = sha256File(armPath);
    const norHash = sha256File(norPath);
    if (diffHash === armHash) {
      fail(`Texture PBR corrompue : assets/textures/${id}/diff.jpg est identique à arm.jpg`);
      texOk = false;
    }
    if (diffHash === norHash) {
      fail(`Texture PBR corrompue : assets/textures/${id}/diff.jpg est identique à nor.jpg`);
      texOk = false;
    }
  }
  if (texOk) pbrValid++;
}
if (pbrValid === pbrTextureIds.length) {
  ok(`Textures PBR valides (${pbrValid}/${pbrTextureIds.length})`);
}

if (errors > 0) {
  console.error(`\nVERIFY FAILED (${errors} erreur(s))`);
  process.exit(1);
}

console.log('\nVERIFY OK');
