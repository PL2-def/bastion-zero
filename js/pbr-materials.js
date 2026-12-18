import * as THREE from 'three';
import { applyBoxUVs } from './sculpt3d.js';

const LOADER = new THREE.TextureLoader();
const BaseImageCache = new Map();
const MaterialCache = new Map();

export const PBR_SETS = {
  asphalt_02: { color: 0x3b424c, roughness: 0.88, metalness: 0.08, tileMeters: 6.0, normalScale: 0.9 },
  hexagonal_concrete_paving: { color: 0x646e7a, roughness: 0.82, metalness: 0.1, tileMeters: 4.0, normalScale: 1.0 },
  concrete_floor_worn_001: { color: 0x5c636e, roughness: 0.85, metalness: 0.1, tileMeters: 4.5, normalScale: 1.0 },
  large_grey_tiles: { color: 0x737d8a, roughness: 0.68, metalness: 0.12, tileMeters: 4.0, normalScale: 0.85 },
  rocks_ground_02: { color: 0x4d4a44, roughness: 0.94, metalness: 0.04, tileMeters: 5.0, normalScale: 1.15 },
  hangar_concrete_floor: { color: 0x59626e, roughness: 0.78, metalness: 0.14, tileMeters: 5.0, normalScale: 0.95 },
  monastery_stone_floor: { color: 0x5b5862, roughness: 0.84, metalness: 0.08, tileMeters: 4.0, normalScale: 1.05 },
  concrete_block_wall: { color: 0x58606b, roughness: 0.88, metalness: 0.06, tileMeters: 4.0, normalScale: 1.1 },
  concrete_wall_008: { color: 0x646d78, roughness: 0.85, metalness: 0.08, tileMeters: 4.0, normalScale: 1.0 },
  defense_wall: { color: 0x4e5763, roughness: 0.86, metalness: 0.1, tileMeters: 5.0, normalScale: 1.1 },
  metal_plate_02: { color: 0x5d6b7d, roughness: 0.45, metalness: 0.82, tileMeters: 3.0, normalScale: 0.9 },
  metal_grate_rusty: { color: 0x5f554f, roughness: 0.58, metalness: 0.74, tileMeters: 2.5, normalScale: 1.0 },
  metal_plate: { color: 0x536070, roughness: 0.48, metalness: 0.78, tileMeters: 3.2, normalScale: 0.95 },
  weathered_planks: { color: 0x6b4d35, roughness: 0.86, metalness: 0.04, tileMeters: 2.4, normalScale: 1.05 },
  corrugated_iron_02: { color: 0x4b5c6e, roughness: 0.52, metalness: 0.76, tileMeters: 3.0, normalScale: 1.1 },
  painted_metal_shutter: { color: 0x554246, roughness: 0.56, metalness: 0.68, tileMeters: 3.2, normalScale: 1.05 },
  green_metal_rust: { color: 0x465947, roughness: 0.62, metalness: 0.64, tileMeters: 3.0, normalScale: 1.0 }
};

function loadSharedTexture(url, isColor, onReady) {
  let entry = BaseImageCache.get(url);
  if (entry) {
    if (entry.loaded) {
      onReady(entry.tex);
    } else if (!entry.failed) {
      entry.waiters.push(onReady);
    }
    return;
  }

  entry = { loaded: false, failed: false, tex: null, waiters: [onReady] };
  BaseImageCache.set(url, entry);

  LOADER.load(
    url,
    (tex) => {
      tex.wrapS = THREE.RepeatWrapping;
      tex.wrapT = THREE.RepeatWrapping;
      tex.colorSpace = isColor ? THREE.SRGBColorSpace : THREE.NoColorSpace;
      tex.anisotropy = 8;
      tex.channel = 0;
      tex.needsUpdate = true;
      entry.tex = tex;
      entry.loaded = true;
      const cbs = entry.waiters.splice(0);
      for (const cb of cbs) cb(tex);
    },
    undefined,
    () => {
      entry.failed = true;
      entry.waiters.length = 0;
    }
  );
}

function makeRepeatedVariant(baseTex, repeatX, repeatY) {
  if (repeatX === 1 && repeatY === 1) return baseTex;
  const clone = baseTex.clone();
  clone.repeat.set(repeatX, repeatY);
  clone.needsUpdate = true;
  return clone;
}

export function applyMetricBoxUVs(geo, tileMeters = 4.0) {
  return applyBoxUVs(geo, 1 / Math.max(0.25, tileMeters));
}

export function loadMilkyWaySkyTexture() {
  const tex = LOADER.load('./assets/sky/night_milkyway.jpg', (loaded) => {
    loaded.colorSpace = THREE.SRGBColorSpace;
    loaded.needsUpdate = true;
  });
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export class PBRMaterials {
  static get(setId, repeatX = 1, repeatY = 1, opts = {}) {
    const preset = PBR_SETS[setId] || PBR_SETS.concrete_wall_008;
    const tint = opts.tint !== undefined ? opts.tint : null;
    const fallbackColor = tint !== null ? tint : preset.color;
    const loadedTint = tint !== null ? tint : 0xffffff;
    const emissive = opts.emissive ?? 0x000000;
    const emissiveIntensity = opts.emissiveIntensity ?? 0;
    const envMapIntensity = opts.envMapIntensity ?? 1.1;

    const key = `${setId}:${repeatX}:${repeatY}:${loadedTint}:${emissive}:${emissiveIntensity}:${envMapIntensity}`;
    if (MaterialCache.has(key)) return MaterialCache.get(key);

    const mat = new THREE.MeshStandardMaterial({
      color: fallbackColor,
      roughness: opts.roughness ?? preset.roughness,
      metalness: opts.metalness ?? preset.metalness,
      emissive,
      emissiveIntensity,
      envMapIntensity
    });

    const basePath = `./assets/textures/${setId}`;

    loadSharedTexture(`${basePath}/diff.jpg`, true, (tex) => {
      mat.map = makeRepeatedVariant(tex, repeatX, repeatY);
      mat.color.setHex(loadedTint);
      mat.needsUpdate = true;
    });

    loadSharedTexture(`${basePath}/nor.jpg`, false, (tex) => {
      mat.normalMap = makeRepeatedVariant(tex, repeatX, repeatY);
      const ns = opts.normalScale ?? preset.normalScale ?? 1.0;
      mat.normalScale.set(ns, ns);
      mat.needsUpdate = true;
    });

    loadSharedTexture(`${basePath}/arm.jpg`, false, (tex) => {
      const repTex = makeRepeatedVariant(tex, repeatX, repeatY);
      mat.aoMap = repTex;
      mat.aoMapIntensity = opts.aoMapIntensity ?? 0.85;
      mat.roughnessMap = repTex;
      mat.metalnessMap = repTex;
      // Avec arm.jpg (R=AO, G=Roughness, B=Metalness), roughness=1 laisse le canal vert piloter le rendu exact
      mat.roughness = opts.roughnessScale ?? 1.0;
      mat.metalness = opts.metalness ?? preset.metalness;
      mat.needsUpdate = true;
    });

    MaterialCache.set(key, mat);
    return mat;
  }
}
