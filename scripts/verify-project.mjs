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
  'vendor/peerjs.min.js'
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

if (errors > 0) {
  console.error(`\nVERIFY FAILED (${errors} erreur(s))`);
  process.exit(1);
}

console.log('\nVERIFY OK');
