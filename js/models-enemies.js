import * as THREE from 'three';
import { ENEMY_TYPES } from './config.js';
import { TextureFactory } from './textures.js';
import {
  extrudeSideProfile,
  latheAlongZ,
  buildTube,
  sculptHumanoidHead,
  sculptMandibleGeo,
  sculptAnatomicalTorso,
  sculptPelvisGeo,
  sculptMuscularLimb,
  sculptCombatBoot,
  sculptQuadrupedBody,
  sculptCanineSkull,
  buildZombieClawHand
} from './sculpt3d.js';

const GeoCache = new Map();
function boxGeo(w, h, d) {
  const k = `b:${w}:${h}:${d}`;
  if (!GeoCache.has(k)) GeoCache.set(k, new THREE.BoxGeometry(w, h, d));
  return GeoCache.get(k);
}
function cylGeo(rt, rb, h, s = 10, hs = 1, open = false, ts = 0, tl = Math.PI * 2) {
  const k = `c:${rt}:${rb}:${h}:${s}:${hs}:${open ? 1 : 0}:${ts.toFixed(2)}:${tl.toFixed(2)}`;
  if (!GeoCache.has(k)) GeoCache.set(k, new THREE.CylinderGeometry(rt, rb, h, s, hs, open, ts, tl));
  return GeoCache.get(k);
}
function sphGeo(r, w = 10, h = 8) {
  const k = `s:${r}:${w}:${h}`;
  if (!GeoCache.has(k)) GeoCache.set(k, new THREE.SphereGeometry(r, w, h));
  return GeoCache.get(k);
}
function coneGeo(r, h, s = 7) {
  const k = `cn:${r}:${h}:${s}`;
  if (!GeoCache.has(k)) GeoCache.set(k, new THREE.ConeGeometry(r, h, s));
  return GeoCache.get(k);
}
function torusGeo(r, t, rs = 6, ts = 14, arc = Math.PI * 2) {
  const k = `tr:${r}:${t}:${rs}:${ts}:${arc.toFixed(2)}`;
  if (!GeoCache.has(k)) GeoCache.set(k, new THREE.TorusGeometry(r, t, rs, ts, arc));
  return GeoCache.get(k);
}

const MatCache = new Map();
export const HIT_FLASH_MAT = new THREE.MeshBasicMaterial({ color: 0xffe4e6 });
const HITBOX_MAT = new THREE.MeshBasicMaterial({ color: 0xffffff });
function getCachedMat(key, factoryFn) {
  if (!MatCache.has(key)) MatCache.set(key, factoryFn());
  return MatCache.get(key);
}

function addPart(parent, geo, mat, x, y, z, enemyId, isHead = false, flashMeshes = null, flashSet = null, castShadow = true) {
  const mesh = new THREE.Mesh(geo, mat);
  mesh.position.set(x, y, z);
  mesh.castShadow = castShadow;
  mesh.receiveShadow = true;
  if (flashMeshes && flashSet && flashSet.has(mat)) {
    mesh.userData.origMat = mat;
    flashMeshes.push(mesh);
  }
  parent.add(mesh);
  return mesh;
}

function addHitbox(parent, w, h, d, x, y, z, enemyId, hitZone, isHead, hitMeshes, hitboxesByZone) {
  const hb = new THREE.Mesh(boxGeo(w, h, d), HITBOX_MAT);
  hb.position.set(x, y, z);
  hb.layers.set(1);
  hb.castShadow = false;
  hb.receiveShadow = false;
  hb.userData = { enemyId, isHead: Boolean(isHead), hitZone, disabled: false };
  parent.add(hb);
  hitMeshes.push(hb);
  if (hitboxesByZone) {
    if (!hitboxesByZone[hitZone]) hitboxesByZone[hitZone] = [];
    hitboxesByZone[hitZone].push(hb);
  }
  return hb;
}

function buildGoreStump(parent, x, y, z, radius, goreWetMat, boneMat, rotX = 0, rotZ = 0) {
  const stump = new THREE.Group();
  stump.position.set(x, y, z);
  stump.rotation.set(rotX, 0, rotZ);

  const flesh = new THREE.Mesh(sphGeo(radius, 8, 6), goreWetMat);
  flesh.scale.set(1.05, 0.58, 1.05);
  const innerRim = new THREE.Mesh(cylGeo(radius * 0.92, radius * 0.72, radius * 0.48, 8), goreWetMat);
  innerRim.position.y = radius * 0.14;
  const bone = new THREE.Mesh(cylGeo(radius * 0.28, radius * 0.34, radius * 0.95, 7), boneMat);
  bone.position.y = radius * 0.55;
  const boneTip = new THREE.Mesh(coneGeo(radius * 0.30, radius * 0.42, 6), boneMat);
  boneTip.position.y = radius * 1.15;

  stump.add(flesh, innerRim, bone, boneTip);
  stump.visible = false;
  parent.add(stump);
  return stump;
}

export function buildEnemyModel(id, type) {
  const cfg = ENEMY_TYPES[type] || ENEMY_TYPES.walker;
  const group = new THREE.Group();
  const hitMeshes = [];
  const hitboxesByZone = {};
  const stumps = {};
  const flashMeshes = [];
  const flashSet = new Set();
  const pivots = { type };

  const skinMat = getCachedMat(`skin:${type}`, () => {
    const skinSet = TextureFactory.getZombieSkinSet(type);
    return new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: skinSet.map,
      bumpMap: skinSet.bumpMap,
      bumpScale: 0.014,
      roughnessMap: skinSet.roughnessMap,
      roughness: 0.82,
      metalness: 0.05
    });
  });
  flashSet.add(skinMat);

  const eyeMat = getCachedMat(`eye:${cfg.accent}`, () => new THREE.MeshStandardMaterial({
    color: cfg.accent,
    emissive: cfg.accent,
    emissiveIntensity: 2.4,
    roughness: 0.15
  }));

  const boneMat = getCachedMat('bone', () => new THREE.MeshStandardMaterial({ color: 0xd6cfc2, roughness: 0.55, metalness: 0.08 }));
  const bloodMat = getCachedMat('blood', () => new THREE.MeshStandardMaterial({ color: 0x690d14, roughness: 0.28, metalness: 0.12 }));
  const goreWetMat = getCachedMat('gore_wet', () => new THREE.MeshStandardMaterial({ color: 0x7c0710, roughness: 0.18, metalness: 0.08 }));

  const darkGearMat = getCachedMat('darkGear', () => {
    const dkMetalSet = TextureFactory.getBrushedMetalSet('darkSteel', 2);
    return new THREE.MeshStandardMaterial({
      color: 0xb8c4d4,
      map: dkMetalSet.map,
      bumpMap: dkMetalSet.bumpMap,
      bumpScale: 0.008,
      roughness: 0.56,
      metalness: 0.48
    });
  });
  const metalMat = getCachedMat('metal', () => {
    const gmMetalSet = TextureFactory.getBrushedMetalSet('gunmetal', 2);
    return new THREE.MeshStandardMaterial({
      color: 0xdbe4f0,
      map: gmMetalSet.map,
      bumpMap: gmMetalSet.bumpMap,
      bumpScale: 0.008,
      roughness: 0.34,
      metalness: 0.82
    });
  });
  const chromeMat = getCachedMat('chrome', () => new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.18, metalness: 0.94 }));
  flashSet.add(darkGearMat);

  // ===========================================================================
  // 1. CHIEN DE L'ENFER (HELLHOUND) — Quadrupède anatomique sculpté & magmatique
  // ===========================================================================
  if (type === 'hellhound') {
    const furMat = getCachedMat('fur', () => {
      const hideSet = TextureFactory.getHellhoundHideSet();
      return new THREE.MeshStandardMaterial({
        color: 0xffffff,
        map: hideSet.map,
        bumpMap: hideSet.bumpMap,
        bumpScale: 0.018,
        roughness: 0.78,
        metalness: 0.1
      });
    });
    const emberMat = getCachedMat('ember', () => new THREE.MeshStandardMaterial({
      color: 0xff6a00,
      emissive: 0xff3b00,
      emissiveIntensity: 2.2,
      roughness: 0.25
    }));
    flashSet.add(furMat);

    const bodyPivot = new THREE.Group();
    bodyPivot.position.set(0, 0.58, 0);
    group.add(bodyPivot);
    pivots.torso = bodyPivot;

    // Corps musclé sculpté (poitrail profond, taille fine, arrière-train puissant)
    addPart(bodyPivot, sculptQuadrupedBody('hellhound_body'), furMat, 0, 0, 0, id, false, flashMeshes, flashSet);
    addHitbox(bodyPivot, 0.50, 0.46, 0.96, 0, 0.02, 0, id, 'torso', false, hitMeshes, hitboxesByZone);

    // Noyau ardent interne + côtes apparentes brûlantes sur les flancs
    addPart(bodyPivot, sphGeo(0.16, 10, 8), emberMat, 0, 0.02, -0.14, id, false, null, null, false);
    for (let r = 0; r < 4; r++) {
      const rz = -0.28 + r * 0.11;
      for (const side of [-1, 1]) {
        const rib = addPart(bodyPivot, torusGeo(0.16 - r * 0.01, 0.016, 6, 10, Math.PI * 0.75), emberMat, side * 0.04, 0.04, rz, id, false, null, null, false);
        rib.rotation.y = side * Math.PI * 0.5;
        rib.rotation.z = side * 0.3;
      }
    }

    // Épines osseuses dorsales enflammées
    for (let i = 0; i < 5; i++) {
      const sp = addPart(bodyPivot, coneGeo(0.032, 0.18 - i * 0.015, 6), i % 2 === 0 ? emberMat : boneMat, 0, 0.22 - i * 0.01, -0.30 + i * 0.16, id, false, null, null, false);
      sp.rotation.x = -0.48;
    }

    // Encolure musclée + Crâne de molosse infernal + mâchoire garnie de crocs 3D
    const neck = addPart(bodyPivot, sculptMuscularLimb('dog_neck', 0.26, 0.13, 0.145, 0.115), furMat, 0, 0.08, -0.36, id, false, flashMeshes, flashSet);
    neck.rotation.x = -1.05;
    stumps.head = buildGoreStump(bodyPivot, 0, 0.14, -0.43, 0.105, goreWetMat, boneMat, -Math.PI * 0.42, 0);

    const head = new THREE.Group();
    head.position.set(0, 0.18, -0.48);
    bodyPivot.add(head);
    pivots.head = head;

    addPart(head, sculptCanineSkull('hellhound_skull'), furMat, 0, 0.04, 0, id, true, flashMeshes, flashSet);
    addHitbox(head, 0.36, 0.34, 0.56, 0, 0.04, -0.14, id, 'head', true, hitMeshes, hitboxesByZone);
    // Truffe & naseaux ardents
    addPart(head, sphGeo(0.032, 8, 6), emberMat, 0, 0.04, -0.36, id, true, null, null, false);

    // Crocs supérieurs 3D
    for (const sx of [-0.046, 0.046]) {
      const fang = addPart(head, coneGeo(0.014, 0.065, 6), boneMat, sx, -0.015, -0.31, id, true, null, null, false);
      fang.rotation.x = Math.PI;
      const molar = addPart(head, coneGeo(0.011, 0.042, 6), boneMat, sx * 1.1, -0.01, -0.24, id, true, null, null, false);
      molar.rotation.x = Math.PI;
    }

    // Mâchoire inférieure articulée + crocs inférieurs + langue de braise
    const jaw = new THREE.Group();
    jaw.position.set(0, -0.02, -0.10);
    const jawGeo = GeoCache.get('dog_jaw') || (() => {
      const g = extrudeSideProfile(
        [
          [-0.25, 0.005],
          [0.0, 0.012],
          [0.02, -0.035],
          [-0.22, -0.028]
        ],
        0.10,
        { bevel: 0.014, bevelSegments: 2 }
      );
      GeoCache.set('dog_jaw', g);
      return g;
    })();
    addPart(jaw, jawGeo, furMat, 0, 0, 0, id, true, flashMeshes, flashSet);
    addPart(jaw, boxGeo(0.06, 0.016, 0.18), emberMat, 0, 0.012, -0.12, id, true, null, null, false);
    for (const sx of [-0.038, 0.038]) {
      addPart(jaw, coneGeo(0.012, 0.052, 6), boneMat, sx, 0.028, -0.21, id, true, null, null, false);
    }
    head.add(jaw);
    pivots.jaw = jaw;

    // Oreilles pointues déchiquetées & yeux incandescents
    for (const sx of [-1, 1]) {
      const ear = addPart(head, coneGeo(0.042, 0.16, 5), furMat, sx * 0.11, 0.19, 0.03, id, true, null, null, false);
      ear.rotation.set(-0.28, 0, -sx * 0.28);
      addPart(head, sphGeo(0.032, 8, 8), eyeMat, sx * 0.082, 0.075, -0.16, id, true, null, null, false);
    }

    // 4 Pattes digitigrades articulées à 2 segments (cuisse/épaule + jarret + patte griffue)
    const upperLegGeo = sculptMuscularLimb('dog_uleg', 0.28, 0.082, 0.075, 0.048, 0.35);
    const lowerLegGeo = sculptMuscularLimb('dog_lleg', 0.25, 0.048, 0.042, 0.034, 0.35);
    const makeDogLeg = (lx, lz, isHind) => {
      const hip = new THREE.Group();
      hip.position.set(lx, -0.06, lz);
      const upper = addPart(hip, upperLegGeo, furMat, 0, 0, 0, id, false, flashMeshes, flashSet);
      upper.rotation.x = isHind ? 0.28 : -0.18;

      const hock = new THREE.Group();
      hock.position.set(0, -0.26, isHind ? 0.07 : -0.04);
      const lower = addPart(hock, lowerLegGeo, furMat, 0, 0, 0, id, false, flashMeshes, flashSet);
      lower.rotation.x = isHind ? -0.32 : 0.14;

      // Patte & 3 griffes ardentes
      const pawY = -0.24;
      const pawZ = isHind ? -0.08 : 0.02;
      addPart(hock, sphGeo(0.048, 8, 6), furMat, 0, pawY, pawZ - 0.02, id, false, flashMeshes, flashSet);
      for (const cx of [-0.024, 0, 0.024]) {
        const claw = addPart(hock, coneGeo(0.010, 0.048, 5), emberMat, cx, pawY - 0.01, pawZ - 0.07, id, false, null, null, false);
        claw.rotation.x = -Math.PI / 2 + 0.3;
      }

      hip.add(hock);
      bodyPivot.add(hip);
      return { hip, hock };
    };

    const fl = makeDogLeg(-0.16, -0.28, false);
    const fr = makeDogLeg(0.16, -0.28, false);
    const bl = makeDogLeg(-0.16, 0.30, true);
    const br = makeDogLeg(0.16, 0.30, true);
    pivots.legFL = fl.hip; pivots.hockFL = fl.hock;
    pivots.legFR = fr.hip; pivots.hockFR = fr.hock;
    pivots.legBL = bl.hip; pivots.hockBL = bl.hock;
    pivots.legBR = br.hip; pivots.hockBR = br.hock;

    // Queue fouettante courbée à dard ardent
    const tailPivot = new THREE.Group();
    tailPivot.position.set(0, 0.10, 0.42);
    const tailGeo = GeoCache.get('dog_tail') || (() => {
      const g = buildTube([[0, 0, 0], [0, 0.06, 0.18], [0, 0.16, 0.34]], 0.024, 10, 6);
      GeoCache.set('dog_tail', g);
      return g;
    })();
    addPart(tailPivot, tailGeo, furMat, 0, 0, 0, id, false, null, null, false);
    const tip = addPart(tailPivot, coneGeo(0.032, 0.11, 6), emberMat, 0, 0.18, 0.36, id, false, null, null, false);
    tip.rotation.x = 0.9;
    bodyPivot.add(tailPivot);
    pivots.tail = tailPivot;

    group.userData.pivots = pivots;
    group.userData.stumps = stumps;
    group.userData.hitboxesByZone = hitboxesByZone;
    return { group, hitMeshes, flashMeshes, bodyMat: skinMat, stumps, hitboxesByZone };
  }

  // ===========================================================================
  // 2. BOSS PANZER SOLDAT Ω — Exosquelette Dieselpunk Blindé Massif (3.75m)
  // ===========================================================================
  if (type === 'boss') {
    const armorMat = getCachedMat('boss_armor', () => {
      const panzerSet = TextureFactory.getArmorPlateSet('panzer');
      return new THREE.MeshStandardMaterial({
        color: 0xffffff,
        map: panzerSet.map,
        bumpMap: panzerSet.bumpMap,
        bumpScale: 0.016,
        roughness: 0.36,
        metalness: 0.78
      });
    });
    const trimMat = getCachedMat('boss_trim', () => {
      const trimSet = TextureFactory.getArmorPlateSet('panzerTrim');
      return new THREE.MeshStandardMaterial({
        color: 0xffffff,
        map: trimSet.map,
        bumpMap: trimSet.bumpMap,
        bumpScale: 0.014,
        roughness: 0.38,
        metalness: 0.68
      });
    });
    const lampMat = getCachedMat('boss_lamp', () => new THREE.MeshStandardMaterial({ color: 0xfff3c4, emissive: 0xfacc15, emissiveIntensity: 2.2 }));
    flashSet.add(armorMat, trimMat);

    // Bassin hydraulique blindé
    const pelvisGeo = GeoCache.get('boss_pelvis') || (() => {
      const g = extrudeSideProfile(
        [[-0.36, 0.22], [0.36, 0.22], [0.28, -0.22], [-0.28, -0.22]],
        0.96,
        { bevel: 0.05, bevelSegments: 2 }
      );
      GeoCache.set('boss_pelvis', g);
      return g;
    })();
    addPart(group, pelvisGeo, darkGearMat, 0, 1.35, 0, id, false, flashMeshes, flashSet);
    addHitbox(group, 1.15, 0.50, 0.95, 0, 1.35, 0, id, 'torso', false, hitMeshes, hitboxesByZone);

    // Jambes mécha articulées (Hanche -> Cuisse + Vérin chromé -> Genou -> Jambière + Pied griffu)
    const thighShellGeo = GeoCache.get('boss_thigh') || (() => {
      const g = sculptMuscularLimb('boss_thigh_m', 0.64, 0.22, 0.26, 0.19, 0.45);
      GeoCache.set('boss_thigh', g);
      return g;
    })();
    const shinShellGeo = GeoCache.get('boss_shin') || (() => {
      const g = extrudeSideProfile(
        [[-0.24, 0.04], [0.22, 0.04], [0.24, -0.54], [-0.20, -0.54], [-0.26, -0.22]],
        0.38,
        { bevel: 0.035, bevelSegments: 2 }
      );
      GeoCache.set('boss_shin', g);
      return g;
    })();

    const makeBossLeg = (lx, zoneName) => {
      const side = Math.sign(lx);
      const hip = new THREE.Group();
      hip.position.set(lx, 1.30, 0);
      addPart(hip, thighShellGeo, armorMat, 0, 0, 0, id, false, flashMeshes, flashSet);
      // Vérin hydraulique latéral
      addPart(hip, cylGeo(0.055, 0.055, 0.36, 10), metalMat, side * 0.23, -0.22, 0.06, id, false, null, null, false);
      addPart(hip, cylGeo(0.032, 0.032, 0.48, 10), chromeMat, side * 0.23, -0.34, 0.06, id, false, null, null, false);

      const knee = new THREE.Group();
      knee.position.set(0, -0.62, 0);
      // Rotule blindée
      addPart(knee, sphGeo(0.21, 12, 10), trimMat, 0, 0.02, -0.06, id, false, flashMeshes, flashSet);
      addPart(knee, shinShellGeo, armorMat, 0, 0, 0, id, false, flashMeshes, flashSet);

      // Pied mécanique lourd à 3 griffes stabilisatrices
      addPart(knee, boxGeo(0.44, 0.16, 0.54), metalMat, 0, -0.60, -0.05, id, false, flashMeshes, flashSet);
      for (const tx of [-0.14, 0, 0.14]) {
        const toe = addPart(knee, extrudeSideProfile([[-0.18, -0.08], [0.02, -0.02], [0.02, -0.08]], 0.09, { bevel: 0.01 }), trimMat, tx, -0.60, -0.30, id, false, null, null, false);
        toe.position.y = -0.60;
      }
      const heel = addPart(knee, boxGeo(0.26, 0.12, 0.18), darkGearMat, 0, -0.62, 0.26, id, false, null, null, false);
      heel.rotation.x = -0.2;

      addHitbox(hip, 0.56, 1.32, 0.62, 0, -0.62, 0, id, zoneName, false, hitMeshes, hitboxesByZone);
      hip.add(knee);
      group.add(hip);
      return { hip, knee };
    };
    const legL = makeBossLeg(-0.42, 'legL');
    const legR = makeBossLeg(0.42, 'legR');
    pivots.legL = legL.hip; pivots.kneeL = legL.knee;
    pivots.legR = legR.hip; pivots.kneeR = legR.knee;

    // Torse carapace multi-plaques + Réacteur pectoral rotatif (point faible critique !)
    const torso = new THREE.Group();
    torso.position.set(0, 1.50, 0);
    group.add(torso);
    pivots.torso = torso;

    const chestGeo = GeoCache.get('boss_chest') || (() => {
      const g = sculptAnatomicalTorso('boss_torso_sculpt', {
        height: 1.28,
        waistW: 0.48,
        chestW: 0.76,
        waistD: 0.36,
        chestD: 0.52,
        hunch: 0.05,
        muscle: 1.4
      });
      GeoCache.set('boss_chest', g);
      return g;
    })();
    addPart(torso, chestGeo, armorMat, 0, 0, 0, id, false, flashMeshes, flashSet);

    // Plastron supérieur biseauté & arceau de col blindé
    const plastronGeo = GeoCache.get('boss_plastron') || (() => {
      const g = extrudeSideProfile(
        [[-0.54, 0.45], [-0.42, 1.05], [0.40, 1.05], [0.48, 0.45]],
        1.32,
        { bevel: 0.06, bevelSegments: 2 }
      );
      GeoCache.set('boss_plastron', g);
      return g;
    })();
    addPart(torso, plastronGeo, trimMat, 0, 0, 0, id, false, flashMeshes, flashSet);
    addHitbox(torso, 1.55, 1.32, 1.15, 0, 0.62, 0.05, id, 'torso', false, hitMeshes, hitboxesByZone);

    // Réacteur pectoral vulnérable (isHead = true) avec anneau blindé & pales rotatives
    const coreFrame = addPart(torso, torusGeo(0.28, 0.045, 8, 20), metalMat, 0, 0.72, -0.50, id, true, null, null, true);
    coreFrame.rotation.y = 0;
    const coreDisc = addPart(torso, cylGeo(0.25, 0.25, 0.14, 16), eyeMat, 0, 0.72, -0.47, id, true, null, null, false);
    coreDisc.rotation.x = Math.PI / 2;
    addHitbox(torso, 0.64, 0.64, 0.36, 0, 0.72, -0.48, id, 'head', true, hitMeshes, hitboxesByZone);

    const reactorSpinner = new THREE.Group();
    reactorSpinner.position.set(0, 0.72, -0.54);
    for (let b = 0; b < 4; b++) {
      const blade = new THREE.Mesh(boxGeo(0.46, 0.045, 0.02), darkGearMat);
      blade.rotation.z = (b * Math.PI) / 4;
      reactorSpinner.add(blade);
    }
    torso.add(reactorSpinner);
    pivots.reactorSpinner = reactorSpinner;

    // Jetpack dorsal à double tuyère tournée + conduites de carburant
    const packGeo = GeoCache.get('boss_pack') || (() => {
      const g = extrudeSideProfile(
        [[0.36, 0.22], [0.82, 0.28], [0.84, 1.08], [0.36, 1.12]],
        0.96,
        { bevel: 0.05, bevelSegments: 2 }
      );
      GeoCache.set('boss_pack', g);
      return g;
    })();
    addPart(torso, packGeo, metalMat, 0, 0, 0, id, false, flashMeshes, flashSet);

    const nozzleGeo = GeoCache.get('boss_nozzle') || (() => {
      const g = latheAlongZ([[-0.26, 0.21], [-0.08, 0.14], [0.16, 0.18], [0.22, 0.12]], 14);
      GeoCache.set('boss_nozzle', g);
      return g;
    })();
    for (const nx of [-0.30, 0.30]) {
      const noz = addPart(torso, nozzleGeo, darkGearMat, nx, 0.16, 0.68, id, false, null, null, false);
      noz.rotation.x = Math.PI / 2 - 0.18;
      addPart(torso, sphGeo(0.13, 10, 8), eyeMat, nx, -0.05, 0.72, id, false, null, null, false);
    }

    // Épaulières courbes rivetées + Gyrophares sous cage + Projecteur d'épaule
    const pauldronGeo = GeoCache.get('boss_pauldron') || (() => {
      const g = new THREE.SphereGeometry(0.42, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.58);
      g.scale(1.05, 0.95, 1.12);
      GeoCache.set('boss_pauldron', g);
      return g;
    })();
    for (const sx of [-1, 1]) {
      const pMesh = addPart(torso, pauldronGeo, trimMat, sx * 0.88, 0.96, 0, id, false, flashMeshes, flashSet);
      pMesh.rotation.z = -sx * 0.35;
      addPart(torso, cylGeo(0.085, 0.10, 0.20, 10), eyeMat, sx * 0.86, 1.38, 0.04, id, false, null, null, false);
      addPart(torso, torusGeo(0.11, 0.015, 6, 12), metalMat, sx * 0.86, 1.38, 0.04, id, false, null, null, false);
    }
    // Projecteur tactique frontal gauche
    const spot = addPart(torso, cylGeo(0.10, 0.08, 0.18, 12), metalMat, -0.66, 1.24, -0.32, id, false, null, null, false);
    spot.rotation.x = Math.PI / 2;
    const lens = addPart(torso, cylGeo(0.085, 0.085, 0.02, 12), lampMat, -0.66, 1.24, -0.41, id, false, null, null, false);
    lens.rotation.x = Math.PI / 2;

    // Dôme Scaphandre Blindé (cloche courbe + visière ardente + grille cage faciale)
    const head = new THREE.Group();
    head.position.set(0, 1.18, -0.04);
    torso.add(head);
    pivots.head = head;

    addPart(head, cylGeo(0.36, 0.40, 0.16, 16), metalMat, 0, 0.06, 0, id, true, flashMeshes, flashSet); // collerette
    const dome = addPart(head, sphGeo(0.36, 18, 14), armorMat, 0, 0.34, 0, id, true, flashMeshes, flashSet);
    dome.scale.set(1.0, 1.12, 1.05);
    // Visière incandescente courbe orientée vers l'avant (-Z -> theta autour de PI) & barreaux d'acier
    addPart(head, cylGeo(0.355, 0.355, 0.17, 14, 1, true, Math.PI - 0.85, 1.7), eyeMat, 0, 0.34, 0, id, true, null, null, false);
    addHitbox(head, 0.82, 0.78, 0.84, 0, 0.32, 0, id, 'head', true, hitMeshes, hitboxesByZone);
    for (let b = -2; b <= 2; b++) {
      const ang = b * 0.32;
      addPart(head, cylGeo(0.022, 0.022, 0.24, 6), metalMat, Math.sin(ang) * 0.38, 0.34, -Math.cos(ang) * 0.38, id, true, null, null, false);
    }

    // Bras Droit : Canon Rotatif Gatling Plasma à 3 tubes + câble d'alimentation
    const armR = new THREE.Group();
    armR.position.set(0.96, 0.96, 0);
    addPart(armR, sculptMuscularLimb('boss_uarm', 0.56, 0.20, 0.22, 0.17), armorMat, 0, 0, 0, id, false, flashMeshes, flashSet);

    const gunHousing = new THREE.Group();
    gunHousing.position.set(0, -0.58, -0.22);
    addPart(gunHousing, cylGeo(0.22, 0.24, 0.44, 12), darkGearMat, 0, 0, 0, id, false, flashMeshes, flashSet).rotation.x = Math.PI / 2;

    const gatlingBarrels = new THREE.Group();
    gatlingBarrels.position.set(0, 0, -0.46);
    for (let b = 0; b < 3; b++) {
      const a = (b * Math.PI * 2) / 3;
      const brl = new THREE.Mesh(cylGeo(0.055, 0.055, 0.72, 10), metalMat);
      brl.rotation.x = Math.PI / 2;
      brl.position.set(Math.cos(a) * 0.10, Math.sin(a) * 0.10, 0);
      gatlingBarrels.add(brl);
    }
    const clampRing = new THREE.Mesh(cylGeo(0.17, 0.17, 0.06, 12), trimMat);
    clampRing.rotation.x = Math.PI / 2;
    clampRing.position.z = -0.22;
    gatlingBarrels.add(clampRing);
    gunHousing.add(gatlingBarrels);
    pivots.gatlingBarrels = gatlingBarrels;

    addPart(gunHousing, sphGeo(0.13, 10, 8), eyeMat, 0, 0, -0.84, id, false, null, null, false);
    armR.add(gunHousing);

    const hoseGeo = GeoCache.get('boss_hose') || (() => {
      const g = buildTube([[0.05, -0.52, -0.05], [0.24, -0.35, 0.32], [-0.25, -0.10, 0.55]], 0.045, 12, 8);
      GeoCache.set('boss_hose', g);
      return g;
    })();
    addPart(armR, hoseGeo, darkGearMat, 0, 0, 0, id, false, null, null, false);
    addHitbox(armR, 0.56, 1.15, 0.92, 0, -0.35, -0.24, id, 'armR', false, hitMeshes, hitboxesByZone);
    torso.add(armR);
    pivots.armR = armR;

    // Bras Gauche : Pince Broyeuse Hydraulique à 3 lames biseautées
    const armL = new THREE.Group();
    armL.position.set(-0.96, 0.96, 0);
    addPart(armL, sculptMuscularLimb('boss_uarm', 0.56, 0.20, 0.22, 0.17), armorMat, 0, 0, 0, id, false, flashMeshes, flashSet);
    const gauntletGeo = GeoCache.get('boss_gauntlet') || (() => {
      const g = latheAlongZ([[-0.48, 0.22], [-0.10, 0.20], [0.05, 0.16]], 12);
      GeoCache.set('boss_gauntlet', g);
      return g;
    })();
    addPart(armL, gauntletGeo, metalMat, 0, -0.58, -0.08, id, false, flashMeshes, flashSet);

    const clawBladeGeo = GeoCache.get('boss_claw') || (() => {
      const g = extrudeSideProfile(
        [[-0.42, -0.04], [-0.22, 0.10], [0.0, 0.07], [0.0, -0.01], [-0.20, 0.02]],
        0.055,
        { bevel: 0.008, bevelSegments: 1 }
      );
      GeoCache.set('boss_claw', g);
      return g;
    })();
    for (let c = 0; c < 3; c++) {
      const a = (c * Math.PI * 2) / 3 - Math.PI / 2;
      const clawWrap = new THREE.Group();
      clawWrap.position.set(Math.cos(a) * 0.14, -0.58 + Math.sin(a) * 0.14, -0.54);
      clawWrap.rotation.z = a + Math.PI / 2;
      addPart(clawWrap, clawBladeGeo, chromeMat, 0, 0, 0, id, false, null, null, false);
      armL.add(clawWrap);
    }
    addPart(armL, sphGeo(0.09, 8, 8), eyeMat, 0, -0.58, -0.56, id, false, null, null, false);
    addHitbox(armL, 0.56, 1.15, 0.72, 0, -0.35, -0.15, id, 'armL', false, hitMeshes, hitboxesByZone);
    torso.add(armL);
    pivots.armL = armL;

    // Anneau télégraphe d'onde de choc au sol
    const ring = new THREE.Mesh(
      new THREE.RingGeometry(1.7, 2.1, 36),
      new THREE.MeshBasicMaterial({ color: 0xff1e56, side: THREE.DoubleSide, transparent: true, opacity: 0.45 })
    );
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = 0.06;
    group.add(ring);
    group.userData.telegraphRing = ring;

    group.userData.pivots = pivots;
    group.userData.stumps = stumps;
    group.userData.hitboxesByZone = hitboxesByZone;
    return { group, hitMeshes, flashMeshes, bodyMat: skinMat, stumps, hitboxesByZone };
  }

  // ===========================================================================
  // 3. HUMANOÏDES ZOMBIES ANATOMIQUES SCULPTÉS : walker, runner, spitter, brute
  // ===========================================================================
  const scale = type === 'brute' ? 1.38 : (type === 'spitter' ? 0.96 : 1.0);

  // Sélection de tenue détaillée & matériaux texturés PBR mis en cache
  let outfitKind = 'military';
  let walkerVariant = 0;
  if (type === 'walker') {
    walkerVariant = Math.floor(Math.random() * 3);
    outfitKind = walkerVariant === 0 ? 'military' : (walkerVariant === 1 ? 'labcoat' : 'worker');
  } else if (type === 'spitter') {
    outfitKind = 'hazmat';
  }

  const coatMat = getCachedMat(`coat:${outfitKind}`, () => {
    const clothSet = TextureFactory.getZombieFabricSet(outfitKind);
    return new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: clothSet.map,
      bumpMap: clothSet.bumpMap,
      bumpScale: 0.014,
      roughness: 0.86,
      metalness: 0.05
    });
  });
  const pantsMat = getCachedMat(`pants:${type === 'brute' ? 'brute' : 'std'}`, () => {
    const pantsSet = TextureFactory.getZombieFabricSet('pants');
    return new THREE.MeshStandardMaterial({
      color: type === 'brute' ? 0xd8d0e8 : 0xffffff,
      map: pantsSet.map,
      bumpMap: pantsSet.bumpMap,
      bumpScale: 0.012,
      roughness: 0.88,
      metalness: 0.05
    });
  });
  const riotArmorMat = type === 'brute'
    ? getCachedMat('riot', () => {
        const riotSet = TextureFactory.getArmorPlateSet('riot');
        return new THREE.MeshStandardMaterial({
          color: 0xffffff,
          map: riotSet.map,
          bumpMap: riotSet.bumpMap,
          bumpScale: 0.015,
          roughness: 0.38,
          metalness: 0.76
        });
      })
    : metalMat;

  flashSet.add(coatMat, pantsMat);
  if (type === 'brute') flashSet.add(riotArmorMat);

  // Torse anatomique sculpté (ancré au bassin à y = 0.86*scale, avec bassin rattaché au torse)
  const torso = new THREE.Group();
  torso.position.set(0, 0.86 * scale, 0);
  group.add(torso);
  pivots.torso = torso;

  // Bassin sculpté relié au torse (suivra l'inclinaison des rampants !)
  addPart(torso, sculptPelvisGeo(`pelvis_${scale}`, scale), pantsMat, 0, -0.01 * scale, 0, id, false, flashMeshes, flashSet);

  // Jambes anatomiques à 2 segments (Cuisse -> Genou articulé -> Mollet galbé + Botte sculptée)
  const thighGeo = sculptMuscularLimb(`z_thigh_${scale}`, 0.40 * scale, 0.105 * scale, 0.112 * scale, 0.080 * scale, 0.38);
  const calfGeo = sculptMuscularLimb(`z_calf_${scale}`, 0.36 * scale, 0.080 * scale, 0.084 * scale, 0.056 * scale, 0.34);
  const bootGeo = sculptCombatBoot(`z_boot_${scale}`, 0.74 * scale);

  const makeLeg = (lx, isTornShin, zoneName) => {
    const side = Math.sign(lx);
    const hip = new THREE.Group();
    hip.position.set(lx * scale, 0.86 * scale, 0);
    addPart(hip, thighGeo, pantsMat, 0, 0, 0, id, false, flashMeshes, flashSet);

    const knee = new THREE.Group();
    knee.position.set(0, -0.40 * scale, 0);
    addPart(knee, calfGeo, isTornShin ? skinMat : pantsMat, 0, 0, 0, id, false, flashMeshes, flashSet);

    if (type === 'brute') {
      // Genouillères et jambières blindées anti-émeute
      addPart(knee, sphGeo(0.095 * scale, 10, 8), riotArmorMat, 0, 0.01 * scale, -0.05 * scale, id, false, flashMeshes, flashSet);
      addPart(knee, cylGeo(0.092 * scale, 0.076 * scale, 0.26 * scale, 10), riotArmorMat, 0, -0.18 * scale, -0.02 * scale, id, false, flashMeshes, flashSet);
    }

    addPart(knee, bootGeo, darkGearMat, 0, -0.35 * scale, 0.02 * scale, id, false, flashMeshes, flashSet);
    addHitbox(hip, 0.27 * scale, 0.82 * scale, 0.30 * scale, 0, -0.40 * scale, 0, id, zoneName, false, hitMeshes, hitboxesByZone);
    hip.add(knee);
    group.add(hip);

    stumps[zoneName] = buildGoreStump(torso, lx * scale, -0.02 * scale, 0, 0.088 * scale, goreWetMat, boneMat, 0, Math.PI - side * 0.14);
    return { hip, knee };
  };

  const legL = makeLeg(-0.145, type === 'runner', 'legL');
  const legR = makeLeg(0.145, false, 'legR');
  pivots.legL = legL.hip; pivots.kneeL = legL.knee;
  pivots.legR = legR.hip; pivots.kneeR = legR.knee;

  const torsoMat = type === 'runner' ? skinMat : coatMat;
  const torsoGeo = sculptAnatomicalTorso(`z_torso_${type}`, {
    height: 0.62 * scale,
    waistW: (type === 'runner' ? 0.16 : 0.185) * scale,
    chestW: (type === 'runner' ? 0.245 : (type === 'brute' ? 0.31 : 0.27)) * scale,
    waistD: (type === 'runner' ? 0.11 : 0.13) * scale,
    chestD: (type === 'runner' ? 0.155 : 0.18) * scale,
    hunch: (type === 'spitter' ? 0.08 : (type === 'runner' ? 0.06 : 0.045)) * scale,
    muscle: type === 'brute' ? 1.4 : 1.0
  });
  addPart(torso, torsoGeo, torsoMat, 0, 0, 0, id, false, flashMeshes, flashSet);
  addHitbox(torso, 0.56 * scale, 0.72 * scale, 0.38 * scale, 0, 0.30 * scale, 0, id, 'torso', false, hitMeshes, hitboxesByZone);

  // Ceinture tactique avec boucle et poches
  addPart(torso, cylGeo(0.195 * scale, 0.195 * scale, 0.075 * scale, 16), darkGearMat, 0, 0.04 * scale, 0, id, false, null, null, false).scale.set(1.02, 1, 0.72);
  addPart(torso, boxGeo(0.07 * scale, 0.08 * scale, 0.04 * scale), metalMat, 0, 0.04 * scale, -0.145 * scale, id, false, null, null, false);

  // Plaie thoracique ouverte & côtes osseuses 3D apparentes sur Walker & Runner
  if (type === 'walker' || type === 'runner') {
    const wound = addPart(torso, sphGeo(0.105 * scale, 10, 8), bloodMat, 0.055 * scale, 0.37 * scale, -0.145 * scale, id, false, null, null, false);
    wound.scale.set(1.1, 1.25, 0.45);
    for (let r = 0; r < 3; r++) {
      const rib = addPart(torso, torusGeo(0.085 * scale, 0.011 * scale, 6, 10, Math.PI * 0.7), boneMat, 0.055 * scale, (0.32 + r * 0.05) * scale, -0.14 * scale, id, false, null, null, false);
      rib.rotation.x = Math.PI / 2 + 0.2;
      rib.rotation.z = -0.35;
    }
  }

  // Détails de tenues spécifiques aux archétypes
  if (type === 'walker') {
    if (walkerVariant === 0) {
      // Soldat infecté : bretelles en Y + sacoches de munitions
      for (const sx of [-0.09, 0.09]) {
        addPart(torso, boxGeo(0.042, 0.54, 0.34), darkGearMat, sx, 0.32, -0.02, id, false, null, null, false);
        addPart(torso, boxGeo(0.08, 0.11, 0.06), darkGearMat, sx * 1.3, 0.10, -0.15, id, false, null, null, false);
      }
    } else if (walkerVariant === 1) {
      // Scientifique Labo 115 : pans de blouse déchirés + cravate rouge sombre + badge
      for (const sx of [-0.17, 0.17]) {
        const tail = addPart(torso, boxGeo(0.14, 0.28, 0.24), coatMat, sx, -0.08, 0.02, id, false, null, null, false);
        tail.rotation.z = -sx * 0.35;
      }
      addPart(torso, boxGeo(0.045, 0.26, 0.02), bloodMat, -0.01, 0.40, -0.18, id, false, null, null, false);
      addPart(torso, boxGeo(0.065, 0.045, 0.015), chromeMat, -0.11, 0.46, -0.175, id, false, null, null, false);
    } else {
      // Technicien sécurité : bandes haute-visibilité réfléchissantes
      const hiVisMat = getCachedMat('hiVis', () => new THREE.MeshStandardMaterial({ color: 0xeab308, emissive: 0xca8a04, emissiveIntensity: 0.35, roughness: 0.5 }));
      addPart(torso, cylGeo(0.24, 0.21, 0.045, 16), hiVisMat, 0, 0.26, -0.02, id, false, null, null, false).scale.set(1.04, 1, 0.74);
    }
  } else if (type === 'runner') {
    // Sangles de camisole / contention rompues en croix sur le torse
    const s1 = addPart(torso, boxGeo(0.045, 0.58, 0.33), darkGearMat, 0, 0.34, -0.02, id, false, null, null, false);
    s1.rotation.z = 0.48;
    const s2 = addPart(torso, boxGeo(0.045, 0.58, 0.33), darkGearMat, 0, 0.34, -0.02, id, false, null, null, false);
    s2.rotation.z = -0.48;
  } else if (type === 'spitter') {
    // Pustules toxiques Nova-6 translucides & Double Réservoir dorsal sous pression (point critique !)
    addPart(torso, sphGeo(0.115, 10, 8), eyeMat, 0.16, 0.48, -0.10, id, false, null, null, false);
    addPart(torso, sphGeo(0.085, 10, 8), eyeMat, -0.15, 0.54, 0.06, id, false, null, null, false);
    addPart(torso, sphGeo(0.070, 8, 8), eyeMat, 0.20, 0.58, 0.08, id, false, null, null, false);
    // Filtre pectoral relié au masque à gaz
    addPart(torso, cylGeo(0.065, 0.065, 0.12, 10), darkGearMat, 0, 0.38, -0.20, id, false, null, null, false).rotation.x = Math.PI / 2;

    // Double bouteille dorsale Élément 115 / Nova-6 avec cerclages acier
    for (const tx of [-0.11, 0.11]) {
      addPart(torso, cylGeo(0.095, 0.095, 0.46, 12), eyeMat, tx, 0.36, 0.22, id, true, null, null, false);
      addPart(torso, sphGeo(0.095, 10, 8), metalMat, tx, 0.59, 0.22, id, true, null, null, true);
      addPart(torso, sphGeo(0.095, 10, 8), metalMat, tx, 0.13, 0.22, id, false, null, null, false);
    }
    addHitbox(torso, 0.42, 0.52, 0.28, 0, 0.36, 0.22, id, 'torso', true, hitMeshes, hitboxesByZone);
    addPart(torso, boxGeo(0.42, 0.045, 0.22), metalMat, 0, 0.45, 0.18, id, false, null, null, false);
    addPart(torso, boxGeo(0.42, 0.045, 0.22), metalMat, 0, 0.24, 0.18, id, false, null, null, false);
  } else if (type === 'brute') {
    // Plastron EOD lourd biseauté + Épaulières courbes + Noyau dorsal Élément 115 violet
    const plastronGeo = GeoCache.get('brute_plastron') || (() => {
      const g = extrudeSideProfile(
        [[-0.25 * scale, 0.18 * scale], [-0.22 * scale, 0.56 * scale], [0.22 * scale, 0.56 * scale], [0.24 * scale, 0.18 * scale]],
        0.58 * scale,
        { bevel: 0.035 * scale, bevelSegments: 2 }
      );
      GeoCache.set('brute_plastron', g);
      return g;
    })();
    addPart(torso, plastronGeo, riotArmorMat, 0, 0, -0.02 * scale, id, false, flashMeshes, flashSet);

    const pauldronGeo = GeoCache.get('brute_pauldron') || (() => {
      const g = new THREE.SphereGeometry(0.19 * scale, 12, 10, 0, Math.PI * 2, 0, Math.PI * 0.55);
      GeoCache.set('brute_pauldron', g);
      return g;
    })();
    for (const sx of [-1, 1]) {
      const p = addPart(torso, pauldronGeo, riotArmorMat, sx * 0.36 * scale, 0.56 * scale, 0, id, false, flashMeshes, flashSet);
      p.rotation.z = -sx * 0.42;
    }

    // Berceau dorsal & cœur énergétique violet (point critique !)
    addPart(torso, torusGeo(0.17 * scale, 0.03 * scale, 8, 16), riotArmorMat, 0, 0.40 * scale, 0.22 * scale, id, true, flashMeshes, flashSet);
    addPart(torso, sphGeo(0.155 * scale, 12, 10), eyeMat, 0, 0.40 * scale, 0.24 * scale, id, true, null, null, false);
    addHitbox(torso, 0.42 * scale, 0.42 * scale, 0.28 * scale, 0, 0.40 * scale, 0.24 * scale, id, 'torso', true, hitMeshes, hitboxesByZone);
  }

  // Cou musculaire sculpté + Moignon cervical caché + Tête crânienne 3D + Mâchoire dentée
  const neck = addPart(torso, cylGeo(0.068 * scale, 0.084 * scale, 0.13 * scale, 10), skinMat, 0, 0.64 * scale, -0.04 * scale, id, true, flashMeshes, flashSet);
  neck.rotation.x = 0.22;
  stumps.head = buildGoreStump(torso, 0, 0.68 * scale, -0.04 * scale, 0.088 * scale, goreWetMat, boneMat, 0.20, 0);

  const head = new THREE.Group();
  head.position.set(0, 0.70 * scale, (type === 'runner' ? -0.09 : -0.05) * scale);
  torso.add(head);
  pivots.head = head;

  const skullGeo = sculptHumanoidHead(`z_skull_${scale}`, {
    radius: 0.165 * scale,
    gaunt: type === 'brute' ? 0.65 : 1.0,
    browProminence: type === 'brute' ? 1.35 : 1.05
  });
  addPart(head, skullGeo, skinMat, 0, 0.155 * scale, 0, id, true, flashMeshes, flashSet);
  addHitbox(head, 0.40 * scale, 0.42 * scale, 0.42 * scale, 0, 0.16 * scale, -0.02 * scale, id, 'head', true, hitMeshes, hitboxesByZone);

  // Oreilles sculptées
  for (const sx of [-1, 1]) {
    const ear = addPart(head, sphGeo(0.034 * scale, 8, 6), skinMat, sx * 0.158 * scale, 0.15 * scale, 0.01 * scale, id, true, null, null, false);
    ear.scale.set(0.38, 1.15, 0.72);
  }

  // Dents supérieures apparentes
  for (let t = -2; t <= 2; t++) {
    addPart(head, boxGeo(0.016 * scale, 0.022 * scale, 0.014 * scale), boneMat, t * 0.022 * scale, 0.048 * scale, -0.142 * scale, id, true, null, null, false);
  }

  // Mâchoire inférieure en U articulée + dents inférieures + intérieur gorge sanglant
  const jaw = new THREE.Group();
  jaw.position.set(0, 0.055 * scale, -0.02 * scale);
  addPart(jaw, sculptMandibleGeo(`z_jaw_${scale}`, scale), skinMat, 0, 0, 0, id, true, flashMeshes, flashSet);
  addPart(jaw, sphGeo(0.065 * scale, 8, 6), bloodMat, 0, -0.01 * scale, -0.05 * scale, id, true, null, null, false).scale.set(1, 0.4, 1.2);
  for (let t = -2; t <= 2; t++) {
    addPart(jaw, boxGeo(0.015 * scale, 0.020 * scale, 0.014 * scale), boneMat, t * 0.020 * scale, 0.004 * scale, -0.118 * scale, id, true, null, null, false);
  }
  head.add(jaw);
  pivots.jaw = jaw;

  // Globes oculaires lumineux logés au fond des orbites creusées
  for (const sx of [-1, 1]) {
    addPart(head, sphGeo(0.028 * scale, 8, 8), eyeMat, sx * 0.058 * scale, 0.172 * scale, -0.142 * scale, id, true, null, null, false);
  }

  // Casques / Masques à gaz / Accessoires crâniens
  if (type === 'walker' && walkerVariant === 0) {
    // Casque militaire cabossé de travers
    const helmGeo = GeoCache.get('z_army_helm') || (() => {
      const g = new THREE.SphereGeometry(0.185, 16, 10, 0, Math.PI * 2, 0, Math.PI * 0.56);
      g.scale(1.04, 0.96, 1.10);
      GeoCache.set('z_army_helm', g);
      return g;
    })();
    const helm = addPart(head, helmGeo, coatMat, 0, 0.19, 0.01, id, true, flashMeshes, flashSet);
    helm.rotation.set(-0.14, 0.08, 0.18);
  } else if (type === 'spitter') {
    // Masque à gaz soviétique fissuré : double oculaire cerclé + soupape + tuyau annelé vers le torse !
    for (const sx of [-1, 1]) {
      const rim = addPart(head, cylGeo(0.044, 0.044, 0.028, 12), metalMat, sx * 0.062, 0.172, -0.155, id, true, null, null, false);
      rim.rotation.x = Math.PI / 2;
      const glass = addPart(head, cylGeo(0.036, 0.036, 0.032, 12), eyeMat, sx * 0.062, 0.172, -0.156, id, true, null, null, false);
      glass.rotation.x = Math.PI / 2;
    }
    const snout = addPart(head, cylGeo(0.052, 0.068, 0.11, 12), darkGearMat, 0, 0.085, -0.175, id, true, flashMeshes, flashSet);
    snout.rotation.x = Math.PI / 2 + 0.35;
    const hoseGeo = GeoCache.get('spitter_hose') || (() => {
      const g = buildTube([[0, 0.05, -0.21], [0.04, -0.09, -0.25], [0, -0.26, -0.16]], 0.026, 12, 8);
      GeoCache.set('spitter_hose', g);
      return g;
    })();
    addPart(head, hoseGeo, darkGearMat, 0, 0, 0, id, false, null, null, false);
  } else if (type === 'brute') {
    // Casque lourd anti-émeute fendu + visière balistique relevée brisée
    const bHelmGeo = GeoCache.get('brute_helm') || (() => {
      const g = new THREE.SphereGeometry(0.195 * scale, 16, 12, 0, Math.PI * 2, 0, Math.PI * 0.62);
      g.scale(1.06, 1.0, 1.08);
      GeoCache.set('brute_helm', g);
      return g;
    })();
    addPart(head, bHelmGeo, riotArmorMat, 0, 0.18 * scale, 0.01 * scale, id, true, flashMeshes, flashSet);
    const visor = addPart(head, cylGeo(0.205 * scale, 0.205 * scale, 0.11 * scale, 14, 1, true, Math.PI - 1.05, 2.1), chromeMat, 0, 0.28 * scale, 0, id, true, null, null, false);
    visor.rotation.x = -0.45;
  }

  // Bras anatomiques à 2 segments (Épaule/Biceps -> Coude articulé -> Avant-bras + Main à 5 griffes)
  const makeArm = (ax, sideSign, armThickness = 1.0, zoneName = 'armL') => {
    const uGeo = sculptMuscularLimb(`z_uarm_${scale}_${armThickness}`, 0.30 * scale, 0.082 * scale * armThickness, 0.086 * scale * armThickness, 0.064 * scale * armThickness, 0.42);
    const fGeo = sculptMuscularLimb(`z_farm_${scale}_${armThickness}`, 0.27 * scale, 0.064 * scale * armThickness, 0.068 * scale * armThickness, 0.046 * scale * armThickness, 0.35);

    const shoulder = new THREE.Group();
    shoulder.position.set(ax * scale, 0.54 * scale, -0.02 * scale);
    addPart(shoulder, uGeo, type === 'runner' ? skinMat : coatMat, 0, 0, 0, id, false, flashMeshes, flashSet);

    const elbow = new THREE.Group();
    elbow.position.set(0, -0.30 * scale, 0);
    addPart(elbow, fGeo, skinMat, 0, 0, 0, id, false, flashMeshes, flashSet);

    if (type === 'runner') {
      // Menottes métalliques brisées aux poignets
      const cuff = addPart(elbow, torusGeo(0.054, 0.012, 6, 12), metalMat, 0, -0.23, 0, id, false, null, null, false);
      cuff.rotation.x = Math.PI / 2;
      addPart(elbow, torusGeo(0.022, 0.006, 5, 8), chromeMat, sideSign * 0.05, -0.25, 0, id, false, null, null, false);
    } else if (type === 'brute') {
      // Gantelets blindés anti-émeute
      addPart(elbow, cylGeo(0.082 * scale * armThickness, 0.068 * scale * armThickness, 0.20 * scale, 10), riotArmorMat, 0, -0.14 * scale, -0.01 * scale, id, false, flashMeshes, flashSet);
    }

    const clawHand = buildZombieClawHand(skinMat, bloodMat, sideSign, scale * (armThickness > 1.1 ? 1.28 : 1.0));
    clawHand.position.set(0, -0.26 * scale, 0);
    elbow.add(clawHand);

    addHitbox(shoulder, 0.26 * scale * armThickness, 0.70 * scale, 0.28 * scale * armThickness, 0, -0.28 * scale, 0, id, zoneName, false, hitMeshes, hitboxesByZone);
    shoulder.add(elbow);
    torso.add(shoulder);

    stumps[zoneName] = buildGoreStump(torso, (ax - sideSign * 0.03) * scale, 0.53 * scale, -0.02 * scale, 0.075 * scale * armThickness, goreWetMat, boneMat, 0, -sideSign * 0.65);
    return { shoulder, elbow };
  };

  const armL = makeArm(-0.295, -1, 1.0, 'armL');
  const armR = makeArm(0.295, 1, type === 'brute' ? 1.38 : 1.0, 'armR');
  pivots.armL = armL.shoulder; pivots.elbowL = armL.elbow;
  pivots.armR = armR.shoulder; pivots.elbowR = armR.elbow;

  group.userData.pivots = pivots;
  group.userData.stumps = stumps;
  group.userData.hitboxesByZone = hitboxesByZone;
  return { group, hitMeshes, flashMeshes, bodyMat: skinMat, stumps, hitboxesByZone };
}

export function buildSeveredLimbMesh(kind, zombieType = 'walker') {
  const boneMat = getCachedMat('bone', () => new THREE.MeshStandardMaterial({ color: 0xd6cfc2, roughness: 0.55, metalness: 0.08 }));
  const goreWetMat = getCachedMat('gore_wet', () => new THREE.MeshStandardMaterial({ color: 0x7c0710, roughness: 0.18, metalness: 0.08 }));
  const bloodMat = getCachedMat('blood', () => new THREE.MeshStandardMaterial({ color: 0x690d14, roughness: 0.28, metalness: 0.12 }));
  const darkGearMat = getCachedMat('darkGear', () => {
    const dkMetalSet = TextureFactory.getBrushedMetalSet('darkSteel', 2);
    return new THREE.MeshStandardMaterial({
      color: 0xb8c4d4,
      map: dkMetalSet.map,
      bumpMap: dkMetalSet.bumpMap,
      bumpScale: 0.008,
      roughness: 0.56,
      metalness: 0.48
    });
  });
  const skinMat = getCachedMat(`skin:${zombieType}`, () => {
    const skinSet = TextureFactory.getZombieSkinSet(zombieType);
    return new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: skinSet.map,
      bumpMap: skinSet.bumpMap,
      bumpScale: 0.014,
      roughnessMap: skinSet.roughnessMap,
      roughness: 0.82,
      metalness: 0.05
    });
  });
  const pantsMat = getCachedMat(`pants:${zombieType === 'brute' ? 'brute' : 'std'}`, () => {
    const pantsSet = TextureFactory.getZombieFabricSet('pants');
    return new THREE.MeshStandardMaterial({
      color: zombieType === 'brute' ? 0xd8d0e8 : 0xffffff,
      map: pantsSet.map,
      bumpMap: pantsSet.bumpMap,
      bumpScale: 0.012,
      roughness: 0.88,
      metalness: 0.05
    });
  });

  const g = new THREE.Group();
  const scale = zombieType === 'brute' ? 1.32 : (zombieType === 'spitter' ? 0.96 : 1.0);

  if (kind === 'head') {
    if (zombieType === 'hellhound') {
      const furMat = getCachedMat('fur', () => {
        const hideSet = TextureFactory.getHellhoundHideSet();
        return new THREE.MeshStandardMaterial({
          color: 0xffffff,
          map: hideSet.map,
          bumpMap: hideSet.bumpMap,
          bumpScale: 0.018,
          roughness: 0.78,
          metalness: 0.1
        });
      });
      const skull = new THREE.Mesh(sculptCanineSkull('hellhound_skull'), furMat);
      g.add(skull);
      const stump = new THREE.Mesh(sphGeo(0.095, 8, 6), goreWetMat);
      stump.position.set(0, -0.02, 0.14);
      g.add(stump);
    } else {
      const skull = new THREE.Mesh(sculptHumanoidHead(`z_skull_${scale}`, { radius: 0.165 * scale }), skinMat);
      const jaw = new THREE.Mesh(sculptMandibleGeo(`z_jaw_${scale}`, scale), skinMat);
      jaw.position.set(0, -0.10 * scale, -0.02 * scale);
      const stump = new THREE.Mesh(cylGeo(0.078 * scale, 0.092 * scale, 0.07 * scale, 8), goreWetMat);
      stump.position.set(0, -0.14 * scale, 0);
      const bone = new THREE.Mesh(cylGeo(0.024 * scale, 0.028 * scale, 0.09 * scale, 6), boneMat);
      bone.position.set(0, -0.17 * scale, 0);
      g.add(skull, jaw, stump, bone);
    }
    return g;
  }

  if (kind === 'arm') {
    const uGeo = sculptMuscularLimb(`z_uarm_${scale}_1`, 0.30 * scale, 0.082 * scale, 0.086 * scale, 0.064 * scale, 0.42);
    const fGeo = sculptMuscularLimb(`z_farm_${scale}_1`, 0.27 * scale, 0.064 * scale, 0.068 * scale, 0.046 * scale, 0.35);
    const cap = new THREE.Mesh(sphGeo(0.078 * scale, 8, 6), goreWetMat);
    cap.position.y = 0.24 * scale;
    const bone = new THREE.Mesh(cylGeo(0.022 * scale, 0.026 * scale, 0.09 * scale, 6), boneMat);
    bone.position.y = 0.30 * scale;
    const upper = new THREE.Mesh(uGeo, skinMat);
    upper.position.y = 0.24 * scale;
    const fore = new THREE.Mesh(fGeo, skinMat);
    fore.position.y = -0.05 * scale;
    const hand = buildZombieClawHand(skinMat, bloodMat, 1, scale);
    hand.position.y = -0.31 * scale;
    g.add(cap, bone, upper, fore, hand);
    return g;
  }

  // 'leg'
  const thighGeo = sculptMuscularLimb(`z_thigh_${scale}`, 0.40 * scale, 0.105 * scale, 0.112 * scale, 0.080 * scale, 0.38);
  const calfGeo = sculptMuscularLimb(`z_calf_${scale}`, 0.36 * scale, 0.080 * scale, 0.084 * scale, 0.056 * scale, 0.34);
  const bootGeo = sculptCombatBoot(`z_boot_${scale}`, 0.74 * scale);
  const cap = new THREE.Mesh(sphGeo(0.095 * scale, 8, 6), goreWetMat);
  cap.position.y = 0.36 * scale;
  const bone = new THREE.Mesh(cylGeo(0.028 * scale, 0.032 * scale, 0.10 * scale, 6), boneMat);
  bone.position.y = 0.43 * scale;
  const thigh = new THREE.Mesh(thighGeo, pantsMat);
  thigh.position.y = 0.36 * scale;
  const calf = new THREE.Mesh(calfGeo, pantsMat);
  calf.position.y = -0.03 * scale;
  const boot = new THREE.Mesh(bootGeo, darkGearMat);
  boot.position.set(0, -0.38 * scale, 0.02 * scale);
  g.add(cap, bone, thigh, calf, boot);
  return g;
}

export function animateEnemyModel(enemy, dt, elapsed, speedRatio, attackAnim = 0, isClimbing = false) {
  const p = enemy.group?.userData?.pivots;
  if (!p) return;

  enemy.animPhase = (enemy.animPhase || 0) + dt * (4.5 + speedRatio * 7.8);
  const ph = enemy.animPhase;

  // 1. Galop quadrupède articulé du Chien de l'Enfer
  if (p.type === 'hellhound') {
    const amp = Math.max(0.22, speedRatio);
    const fL = Math.sin(ph * 1.45);
    const fR = Math.sin(ph * 1.45 + 0.55);
    const bL = Math.sin(ph * 1.45 + Math.PI);
    const bR = Math.sin(ph * 1.45 + Math.PI + 0.55);

    p.legFL.rotation.x = fL * 0.62 * amp;
    p.legFR.rotation.x = fR * 0.62 * amp;
    p.legBL.rotation.x = bL * 0.66 * amp;
    p.legBR.rotation.x = bR * 0.66 * amp;

    if (p.hockFL) {
      p.hockFL.rotation.x = -Math.max(0, -fL) * 0.65 * amp;
      p.hockFR.rotation.x = -Math.max(0, -fR) * 0.65 * amp;
      p.hockBL.rotation.x = Math.max(0, bL) * 0.65 * amp;
      p.hockBR.rotation.x = Math.max(0, bR) * 0.65 * amp;
    }

    p.torso.position.y = 0.58 + Math.abs(Math.sin(ph * 1.45)) * 0.09 * speedRatio;
    p.torso.rotation.x = Math.cos(ph * 1.45) * 0.12 * speedRatio;
    if (p.head && p.head.visible) p.head.rotation.x = -Math.cos(ph * 1.45) * 0.08 * speedRatio - attackAnim * 0.25;
    p.jaw.rotation.x = 0.16 + Math.abs(Math.sin(elapsed * 7.5)) * 0.12 + attackAnim * 0.62;
    p.tail.rotation.y = Math.sin(elapsed * 10) * 0.38;
    p.tail.rotation.x = Math.cos(ph * 1.45) * 0.18;
    return;
  }

  // 2. Marche lourde hydraulique & rotation Gatling/Turbine du Panzer Soldat Ω
  if (p.type === 'boss') {
    const s = Math.sin(ph * 0.68);
    const stride = s * 0.44 * speedRatio;
    p.legL.rotation.x = stride;
    p.legR.rotation.x = -stride;
    if (p.kneeL) {
      p.kneeL.rotation.x = -Math.max(0, -s) * 0.52 * speedRatio;
      p.kneeR.rotation.x = -Math.max(0, s) * 0.52 * speedRatio;
    }
    p.torso.position.y = 1.50 - Math.abs(s) * 0.07 * speedRatio;
    p.torso.rotation.z = s * 0.045 * speedRatio;
    p.torso.rotation.y = -s * 0.06 * speedRatio;

    p.armR.rotation.x = 0.58 + Math.sin(ph * 0.68) * 0.08;
    p.armL.rotation.x = 0.68 + Math.sin(attackAnim * Math.PI) * 1.05;

    if (p.gatlingBarrels) {
      p.gatlingBarrels.rotation.z += dt * (4.5 + attackAnim * 18.0);
    }
    if (p.reactorSpinner) {
      p.reactorSpinner.rotation.z -= dt * 6.5;
    }
    return;
  }

  // 3. Mode Rampant (Crawler) si une ou deux jambes amputées !
  const scale = p.type === 'brute' ? 1.38 : (p.type === 'spitter' ? 0.96 : 1.0);
  const swipe = Math.sin(attackAnim * Math.PI);
  if (enemy.isCrawler) {
    p.torso.position.y = 0.25 * scale;
    p.torso.position.z = -0.18 * scale;
    p.torso.rotation.x = 1.34 + Math.sin(ph * 0.7) * 0.05;
    p.torso.rotation.z = Math.sin(ph * 0.85) * 0.14;
    p.torso.rotation.y = Math.cos(ph * 0.85) * 0.12;

    if (p.legL.visible) {
      p.legL.position.y = 0.24 * scale;
      p.legL.position.z = 0.14 * scale;
      p.legL.rotation.x = -1.42 + Math.sin(ph) * 0.08;
      if (p.kneeL) p.kneeL.rotation.x = 0.12;
    }
    if (p.legR.visible) {
      p.legR.position.y = 0.24 * scale;
      p.legR.position.z = 0.14 * scale;
      p.legR.rotation.x = -1.42 - Math.sin(ph) * 0.08;
      if (p.kneeR) p.kneeR.rotation.x = 0.12;
    }

    p.armL.rotation.x = 0.32 + Math.sin(ph * 1.1) * 0.56 + swipe * 0.65;
    p.armR.rotation.x = 0.32 + Math.sin(ph * 1.1 + Math.PI) * 0.56 + swipe * 0.65;
    p.armL.rotation.z = 0.22;
    p.armR.rotation.z = -0.22;
    if (p.elbowL) p.elbowL.rotation.x = 0.45 + Math.cos(ph * 1.1) * 0.28;
    if (p.elbowR) p.elbowR.rotation.x = 0.45 - Math.cos(ph * 1.1) * 0.28;

    if (p.head && p.head.visible) {
      p.head.rotation.x = -0.88 + Math.sin(ph * 0.8) * 0.08;
      p.head.rotation.z = Math.cos(ph * 0.6) * 0.14;
    }
    if (p.jaw) {
      p.jaw.rotation.x = 0.22 + Math.abs(Math.sin(elapsed * 5.5)) * 0.24 + swipe * 0.48;
    }
    return;
  }

  // 4. Marche, Sprint, Boitement & Coup de griffe articulé des Zombies debout
  const isRunner = p.type === 'runner';
  const isWalker = p.type === 'walker';
  const limp = isWalker ? 0.13 : 0.04;
  const amp = Math.max(0.14, speedRatio);
  const strideAmp = (isRunner ? 0.78 : 0.52) * amp;

  const sL = Math.sin(ph);
  const sR = Math.sin(ph + Math.PI);
  p.legL.position.y = 0.86 * scale;
  p.legL.position.z = 0;
  p.legR.position.y = 0.86 * scale;
  p.legR.position.z = 0;
  p.legL.rotation.x = sL * strideAmp;
  p.legR.rotation.x = sR * strideAmp * (isWalker ? 0.76 : 1.0);

  if (p.kneeL && p.kneeR) {
    p.kneeL.rotation.x = -Math.max(0, -sL) * (isRunner ? 0.95 : 0.62) * amp;
    p.kneeR.rotation.x = -Math.max(0, -sR) * (isRunner ? 0.95 : (isWalker ? 0.35 : 0.62)) * amp;
  }

  p.torso.position.y = 0.86 * scale - Math.abs(sL) * 0.045 * amp;
  p.torso.position.z = 0;

  if (isClimbing) {
    p.armL.rotation.x = 2.05 + Math.sin(ph * 2) * 0.52;
    p.armR.rotation.x = 2.05 - Math.sin(ph * 2) * 0.52;
    p.armL.rotation.z = 0.12;
    p.armR.rotation.z = -0.12;
    if (p.elbowL) p.elbowL.rotation.x = 0.55 + Math.cos(ph * 2) * 0.35;
    if (p.elbowR) p.elbowR.rotation.x = 0.55 - Math.cos(ph * 2) * 0.35;
  } else if (isRunner) {
    p.armL.rotation.x = 0.95 - sL * 0.55 * amp + swipe * 1.25;
    p.armR.rotation.x = 0.95 - sR * 0.55 * amp + swipe * 1.15;
    p.armL.rotation.z = 0.10 - swipe * 0.25;
    p.armR.rotation.z = -0.10 + swipe * 0.25;
    if (p.elbowL) p.elbowL.rotation.x = 0.72 - swipe * 0.45;
    if (p.elbowR) p.elbowR.rotation.x = 0.72 - swipe * 0.45;
  } else {
    const baseRaise = p.type === 'spitter' ? 1.05 : 1.26;
    p.armL.rotation.x = baseRaise + Math.sin(ph + 0.6) * 0.18 + swipe * 1.15;
    p.armR.rotation.x = baseRaise + Math.cos(ph) * 0.18 + swipe * 0.95;
    p.armL.rotation.y = swipe * 0.35;
    p.armR.rotation.y = -swipe * 0.35;
    if (p.elbowL) p.elbowL.rotation.x = 0.34 + Math.sin(ph + 1.2) * 0.12 - swipe * 0.25;
    if (p.elbowR) p.elbowR.rotation.x = 0.38 + Math.cos(ph + 0.5) * 0.12 - swipe * 0.25;
  }

  p.torso.rotation.x = (isRunner ? 0.28 : 0.14) + Math.sin(ph * 2) * 0.04 + swipe * 0.16;
  p.torso.rotation.z = Math.sin(ph) * limp;
  p.torso.rotation.y = -Math.sin(ph) * 0.08 * amp;

  if (p.head && p.head.visible) {
    p.head.rotation.z = Math.cos(ph * 0.5) * 0.16;
    p.head.rotation.x = Math.sin(ph) * 0.08 - (isRunner ? 0.16 : 0.05);
  }
  if (p.jaw) {
    p.jaw.rotation.x = 0.14 + Math.abs(Math.sin(elapsed * 4.8 + (enemy.animPhase || 0) * 0.2)) * 0.20 + swipe * 0.48;
  }
}
