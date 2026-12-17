import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const rootDir = path.resolve(__dirname, '..');
const vendorDir = path.join(rootDir, 'vendor');

fs.mkdirSync(vendorDir, { recursive: true });

const threeBuildDir = path.join(rootDir, 'node_modules', 'three', 'build');
if (!fs.existsSync(threeBuildDir)) {
  console.error('Erreur: node_modules/three/build introuvable. Lancez npm install d\'abord.');
  process.exit(1);
}

const copied = [];
for (const entry of fs.readdirSync(threeBuildDir)) {
  if (entry.endsWith('.js')) {
    const src = path.join(threeBuildDir, entry);
    const dest = path.join(vendorDir, entry);
    fs.copyFileSync(src, dest);
    copied.push({ name: entry, size: fs.statSync(dest).size });
  }
}

const peerSrc = path.join(rootDir, 'node_modules', 'peerjs', 'dist', 'peerjs.min.js');
if (!fs.existsSync(peerSrc)) {
  console.error('Erreur: node_modules/peerjs/dist/peerjs.min.js introuvable.');
  process.exit(1);
}
const peerDest = path.join(vendorDir, 'peerjs.min.js');
fs.copyFileSync(peerSrc, peerDest);
copied.push({ name: 'peerjs.min.js', size: fs.statSync(peerDest).size });

const required = ['three.module.min.js', 'peerjs.min.js'];
for (const req of required) {
  const target = path.join(vendorDir, req);
  if (!fs.existsSync(target) || fs.statSync(target).size === 0) {
    console.error(`Erreur: fichier requis manquant ou vide dans vendor/: ${req}`);
    process.exit(1);
  }
}

console.log('Synchronisation ./vendor/ réussie :');
for (const f of copied) {
  console.log(` - ${f.name} (${(f.size / 1024).toFixed(1)} Ko)`);
}
