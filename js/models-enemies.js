import * as THREE from 'three';
import { ENEMY_TYPES } from './config.js';

const GeoCache = new Map();
function boxGeo(w, h, d) {
  const k = `b:${w}:${h}:${d}`;
  if (!GeoCache.has(k)) GeoCache.set(k, new THREE.BoxGeometry(w, h, d));
  return GeoCache.get(k);
}
function cylGeo(rt, rb, h, s = 8) {
  const k = `c:${rt}:${rb}:${h}:${s}`;
  if (!GeoCache.has(k)) GeoCache.set(k, new THREE.CylinderGeometry(rt, rb, h, s));
  return GeoCache.get(k);
}
function sphGeo(r, w = 8, h = 6) {
  const k = `s:${r}:${w}:${h}`;
  if (!GeoCache.has(k)) GeoCache.set(k, new THREE.SphereGeometry(r, w, h));
  return GeoCache.get(k);
}

function addPart(parent, geo, mat, x, y, z, enemyId, isHead = false, hitMeshes = null, castShadow = true) {
  const mesh = new THREE.Mesh(geo, mat);
  mesh.position.set(x, y, z);
  mesh.castShadow = castShadow;
  if (hitMeshes) {
    mesh.userData = { enemyId, isHead };
    hitMeshes.push(mesh);
  }
  parent.add(mesh);
  return mesh;
}

export function buildEnemyModel(id, type) {
  const cfg = ENEMY_TYPES[type] || ENEMY_TYPES.walker;
  const group = new THREE.Group();
  const hitMeshes = [];
  const flashMats = [];

  const skinColor = type === 'runner' ? 0x5c6858 : (type === 'spitter' ? 0x3b6345 : 0x586950);
  const skinMat = new THREE.MeshStandardMaterial({ color: skinColor, roughness: 0.85, metalness: 0.05 });
  flashMats.push(skinMat);

  const eyeMat = new THREE.MeshStandardMaterial({
    color: cfg.accent,
    emissive: cfg.accent,
    emissiveIntensity: 2.2
  });

  const bloodMat = new THREE.MeshStandardMaterial({ color: 0x6b0f14, roughness: 0.65 });
  const darkGearMat = new THREE.MeshStandardMaterial({ color: 0x1a2028, roughness: 0.55, metalness: 0.35 });
  const metalMat = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.35, metalness: 0.78 });
  flashMats.push(darkGearMat);

  const pivots = { type };

  if (type === 'hellhound') {
    // Chien de l'Enfer quadrupède enflammé
    const furMat = new THREE.MeshStandardMaterial({ color: 0x1e1314, roughness: 0.85 });
    const emberMat = new THREE.MeshStandardMaterial({
      color: 0xff5500,
      emissive: 0xff3b00,
      emissiveIntensity: 1.9
    });
    flashMats.push(furMat);

    const bodyPivot = new THREE.Group();
    bodyPivot.position.set(0, 0.56, 0);
    group.add(bodyPivot);
    pivots.torso = bodyPivot;

    addPart(bodyPivot, boxGeo(0.42, 0.40, 0.86), furMat, 0, 0, 0, id, false, hitMeshes);
    addPart(bodyPivot, boxGeo(0.32, 0.30, 0.45), emberMat, 0, 0.02, -0.05, id, false, null, false); // cage thoracique ardente
    // Épines dorsales enflammées
    for (let i = 0; i < 4; i++) {
      const sp = addPart(bodyPivot, boxGeo(0.06, 0.16, 0.08), emberMat, 0, 0.24, -0.25 + i * 0.18, id, false, null, false);
      sp.rotation.x = 0.35;
    }

    // Tête & mâchoire
    const head = new THREE.Group();
    head.position.set(0, 0.12, -0.48);
    bodyPivot.add(head);
    pivots.head = head;

    addPart(head, boxGeo(0.32, 0.28, 0.34), furMat, 0, 0.04, -0.10, id, true, hitMeshes);
    addPart(head, boxGeo(0.20, 0.14, 0.24), furMat, 0, 0.02, -0.30, id, true, hitMeshes); // museau
    const jaw = new THREE.Group();
    jaw.position.set(0, -0.06, -0.15);
    addPart(jaw, boxGeo(0.18, 0.07, 0.24), furMat, 0, -0.02, -0.12, id, true, hitMeshes);
    addPart(jaw, boxGeo(0.14, 0.04, 0.04), emberMat, 0, 0.03, -0.21, id, true, null, false); // crocs ardents
    head.add(jaw);
    pivots.jaw = jaw;

    // Oreilles & yeux
    addPart(head, boxGeo(0.06, 0.14, 0.06), furMat, -0.11, 0.22, -0.02, id, true, null, false);
    addPart(head, boxGeo(0.06, 0.14, 0.06), furMat, 0.11, 0.22, -0.02, id, true, null, false);
    addPart(head, sphGeo(0.04, 6, 6), eyeMat, -0.08, 0.08, -0.27, id, true, null, false);
    addPart(head, sphGeo(0.04, 6, 6), eyeMat, 0.08, 0.08, -0.27, id, true, null, false);

    // 4 Pattes articulées
    const makeDogLeg = (lx, lz) => {
      const p = new THREE.Group();
      p.position.set(lx, -0.12, lz);
      addPart(p, boxGeo(0.12, 0.44, 0.13), furMat, 0, -0.22, 0, id, false, hitMeshes);
      addPart(p, boxGeo(0.13, 0.07, 0.16), emberMat, 0, -0.42, -0.02, id, false, null, false);
      bodyPivot.add(p);
      return p;
    };
    pivots.legFL = makeDogLeg(-0.16, -0.28);
    pivots.legFR = makeDogLeg(0.16, -0.28);
    pivots.legBL = makeDogLeg(-0.16, 0.30);
    pivots.legBR = makeDogLeg(0.16, 0.30);

    const tail = addPart(bodyPivot, boxGeo(0.06, 0.06, 0.32), emberMat, 0, 0.14, 0.52, id, false, null, false);
    tail.rotation.x = 0.45;
    pivots.tail = tail;

    group.userData.pivots = pivots;
    return { group, hitMeshes, bodyMat: flashMats[0], flashMats };
  }

  if (type === 'boss') {
    // Panzer Soldat Ω — Exosquelette blindé massif (3.75m)
    const armorMat = new THREE.MeshStandardMaterial({ color: 0x2a1820, roughness: 0.38, metalness: 0.72 });
    const trimMat = new THREE.MeshStandardMaterial({ color: 0x5c2233, roughness: 0.42, metalness: 0.55 });
    flashMats.push(armorMat, trimMat);

    const torso = new THREE.Group();
    torso.position.set(0, 1.85, 0);
    group.add(torso);
    pivots.torso = torso;

    // Bassin & jambes hydrauliques
    addPart(group, boxGeo(1.05, 0.35, 0.72), darkGearMat, 0, 1.32, 0, id, false, hitMeshes);
    const makeBossLeg = (lx) => {
      const lp = new THREE.Group();
      lp.position.set(lx, 1.25, 0);
      addPart(lp, boxGeo(0.42, 0.62, 0.46), armorMat, 0, -0.32, 0, id, false, hitMeshes);
      addPart(lp, cylGeo(0.07, 0.07, 0.55, 8), metalMat, lx > 0 ? 0.22 : -0.22, -0.58, 0.12, id, false, null, false);
      addPart(lp, boxGeo(0.38, 0.60, 0.42), darkGearMat, 0, -0.88, 0, id, false, hitMeshes);
      addPart(lp, boxGeo(0.48, 0.22, 0.62), metalMat, 0, -1.14, -0.06, id, false, hitMeshes);
      group.add(lp);
      return lp;
    };
    pivots.legL = makeBossLeg(-0.40);
    pivots.legR = makeBossLeg(0.40);

    // Torse blindé + réacteur pectoral critique
    addPart(torso, boxGeo(1.42, 1.22, 0.92), armorMat, 0, 0.25, 0, id, false, hitMeshes);
    addPart(torso, boxGeo(1.56, 0.44, 0.98), trimMat, 0, 0.65, 0, id, false, hitMeshes);
    addPart(torso, cylGeo(0.28, 0.28, 0.16, 12), eyeMat, 0, 0.32, -0.45, id, true, hitMeshes, false); // Noyau vulnérable !

    // Jetpack dorsal double tuyère
    addPart(torso, boxGeo(0.92, 0.95, 0.45), metalMat, 0, 0.30, 0.62, id, false, hitMeshes);
    addPart(torso, cylGeo(0.16, 0.22, 0.48, 10), darkGearMat, -0.28, -0.10, 0.68, id, false, null, false);
    addPart(torso, cylGeo(0.16, 0.22, 0.48, 10), darkGearMat, 0.28, -0.10, 0.68, id, false, null, false);
    addPart(torso, cylGeo(0.12, 0.12, 0.10, 8), eyeMat, -0.28, -0.35, 0.68, id, false, null, false);
    addPart(torso, cylGeo(0.12, 0.12, 0.10, 8), eyeMat, 0.28, -0.35, 0.68, id, false, null, false);

    // Épaulières + Gyrophares
    addPart(torso, boxGeo(0.55, 0.46, 0.72), trimMat, -0.92, 0.65, 0, id, false, hitMeshes);
    addPart(torso, boxGeo(0.55, 0.46, 0.72), trimMat, 0.92, 0.65, 0, id, false, hitMeshes);
    addPart(torso, cylGeo(0.10, 0.10, 0.20, 8), eyeMat, -0.92, 0.96, 0, id, false, null, false);
    addPart(torso, cylGeo(0.10, 0.10, 0.20, 8), eyeMat, 0.92, 0.96, 0, id, false, null, false);

    // Scaphandre / Tête avec grille faciale
    const head = new THREE.Group();
    head.position.set(0, 1.15, -0.05);
    torso.add(head);
    pivots.head = head;
    addPart(head, boxGeo(0.64, 0.64, 0.64), armorMat, 0, 0.18, 0, id, true, hitMeshes);
    addPart(head, boxGeo(0.48, 0.22, 0.12), eyeMat, 0, 0.22, -0.30, id, true, hitMeshes, false);
    for (let b = -1; b <= 1; b++) {
      addPart(head, boxGeo(0.05, 0.26, 0.14), metalMat, b * 0.14, 0.22, -0.32, id, true, null, false);
    }

    // Bras droit : Canon Plasma multi-tubes
    const armR = new THREE.Group();
    armR.position.set(0.96, 0.50, 0);
    addPart(armR, boxGeo(0.36, 0.75, 0.38), armorMat, 0, -0.30, -0.10, id, false, hitMeshes);
    addPart(armR, cylGeo(0.22, 0.24, 0.95, 10), metalMat, 0, -0.58, -0.55, id, false, hitMeshes);
    const cannon = armR.children[armR.children.length - 1];
    cannon.rotation.x = Math.PI / 2;
    addPart(armR, sphGeo(0.16, 8, 8), eyeMat, 0, -0.58, -1.04, id, false, null, false);
    torso.add(armR);
    pivots.armR = armR;

    // Bras gauche : Pince broyeuse 3 griffes
    const armL = new THREE.Group();
    armL.position.set(-0.96, 0.50, 0);
    addPart(armL, boxGeo(0.36, 0.80, 0.38), armorMat, 0, -0.32, -0.10, id, false, hitMeshes);
    addPart(armL, boxGeo(0.34, 0.34, 0.52), metalMat, 0, -0.66, -0.32, id, false, hitMeshes);
    addPart(armL, boxGeo(0.08, 0.08, 0.34), metalMat, -0.12, -0.66, -0.68, id, false, null, false);
    addPart(armL, boxGeo(0.08, 0.08, 0.34), metalMat, 0.12, -0.66, -0.68, id, false, null, false);
    addPart(armL, boxGeo(0.08, 0.08, 0.34), metalMat, 0, -0.52, -0.68, id, false, null, false);
    torso.add(armL);
    pivots.armL = armL;

    // Anneau télégraphe rouge au sol
    const ring = new THREE.Mesh(
      new THREE.RingGeometry(1.7, 2.1, 32),
      new THREE.MeshBasicMaterial({ color: 0xff1e56, side: THREE.DoubleSide, transparent: true, opacity: 0.45 })
    );
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = 0.06;
    group.add(ring);
    group.userData.telegraphRing = ring;

    group.userData.pivots = pivots;
    return { group, hitMeshes, bodyMat: flashMats[0], flashMats };
  }

  // Humanoïdes zombies détaillés : walker, runner, spitter, brute
  const scale = type === 'brute' ? 1.38 : 1.0;

  // 3 variantes de tenue pour walker
  let coatColor = cfg.color;
  if (type === 'walker') {
    const v = Math.floor(Math.random() * 3);
    coatColor = v === 0 ? 0x3b4834 : (v === 1 ? 0x76828d : 0x6b5a2b);
  }
  const coatMat = new THREE.MeshStandardMaterial({ color: coatColor, roughness: 0.85 });
  const pantsMat = new THREE.MeshStandardMaterial({ color: type === 'brute' ? 0x1e1b29 : 0x222933, roughness: 0.88 });
  flashMats.push(coatMat, pantsMat);

  // Jambes articulées + bottes
  const makeLeg = (lx) => {
    const lp = new THREE.Group();
    lp.position.set(lx * scale, 0.78 * scale, 0);
    addPart(lp, boxGeo(0.20 * scale, 0.42 * scale, 0.22 * scale), pantsMat, 0, -0.21 * scale, 0, id, false, hitMeshes);
    addPart(lp, boxGeo(0.18 * scale, 0.36 * scale, 0.20 * scale), pantsMat, 0, -0.54 * scale, 0, id, false, hitMeshes);
    addPart(lp, boxGeo(0.20 * scale, 0.14 * scale, 0.29 * scale), darkGearMat, 0, -0.71 * scale, -0.04 * scale, id, false, hitMeshes);
    group.add(lp);
    return lp;
  };
  pivots.legL = makeLeg(-0.15);
  pivots.legR = makeLeg(0.15);

  // Torse & détails anatomiques / armure
  const torso = new THREE.Group();
  torso.position.set(0, 0.80 * scale, 0);
  group.add(torso);
  pivots.torso = torso;

  addPart(torso, boxGeo(0.50 * scale, 0.22 * scale, 0.30 * scale), darkGearMat, 0, 0.08 * scale, 0, id, false, hitMeshes); // ceinture
  addPart(torso, boxGeo(0.54 * scale, 0.56 * scale, 0.32 * scale), coatMat, 0, 0.42 * scale, 0, id, false, hitMeshes);
  // Taches de sang / côtes apparentes
  addPart(torso, boxGeo(0.26 * scale, 0.24 * scale, 0.04 * scale), bloodMat, 0.06 * scale, 0.42 * scale, -0.16 * scale, id, false, null, false);

  if (type === 'spitter') {
    // Pustules & réservoir Nova-6 dorsal
    addPart(torso, sphGeo(0.14, 8, 6), eyeMat, 0.15, 0.46, -0.12, id, false, null, false);
    addPart(torso, sphGeo(0.11, 8, 6), eyeMat, -0.14, 0.55, 0.10, id, false, null, false);
    addPart(torso, cylGeo(0.16, 0.16, 0.48, 10), eyeMat, 0, 0.44, 0.24, id, true, hitMeshes, false); // réservoir dorsal critique
  } else if (type === 'brute') {
    // Plaques anti-émeute + noyau dorsal violet
    addPart(torso, boxGeo(0.64 * scale, 0.34 * scale, 0.38 * scale), metalMat, 0, 0.52 * scale, 0, id, false, hitMeshes);
    addPart(torso, boxGeo(0.28 * scale, 0.22 * scale, 0.36 * scale), metalMat, -0.34 * scale, 0.62 * scale, 0, id, false, hitMeshes);
    addPart(torso, boxGeo(0.28 * scale, 0.22 * scale, 0.36 * scale), metalMat, 0.34 * scale, 0.62 * scale, 0, id, false, hitMeshes);
    addPart(torso, sphGeo(0.22, 8, 8), eyeMat, 0, 0.48 * scale, 0.25 * scale, id, true, hitMeshes, false);
  }

  // Tête sculptée + mâchoire + yeux brillants
  const head = new THREE.Group();
  head.position.set(0, 0.74 * scale, type === 'runner' ? -0.08 : 0);
  torso.add(head);
  pivots.head = head;

  addPart(head, boxGeo(0.32 * scale, 0.34 * scale, 0.34 * scale), skinMat, 0, 0.18 * scale, 0, id, true, hitMeshes);
  const jaw = new THREE.Group();
  jaw.position.set(0, 0.04 * scale, -0.02 * scale);
  addPart(jaw, boxGeo(0.24 * scale, 0.10 * scale, 0.28 * scale), bloodMat, 0, -0.02 * scale, -0.03 * scale, id, true, hitMeshes);
  head.add(jaw);
  pivots.jaw = jaw;

  // Yeux lumineux
  addPart(head, sphGeo(0.036 * scale, 6, 6), eyeMat, -0.075 * scale, 0.21 * scale, -0.165 * scale, id, true, null, false);
  addPart(head, sphGeo(0.036 * scale, 6, 6), eyeMat, 0.075 * scale, 0.21 * scale, -0.165 * scale, id, true, null, false);

  if (type === 'spitter') {
    // Masque à gaz fissuré
    addPart(head, cylGeo(0.10, 0.12, 0.16, 8), darkGearMat, 0, 0.12, -0.20, id, true, hitMeshes);
  } else if (type === 'brute') {
    // Casque blindé fendu
    addPart(head, boxGeo(0.38 * scale, 0.20 * scale, 0.38 * scale), metalMat, 0, 0.30 * scale, 0, id, true, hitMeshes);
  }

  // Bras articulés tendus façon zombie
  const makeArm = (ax, armScale = 1.0) => {
    const ap = new THREE.Group();
    ap.position.set(ax * scale, 0.62 * scale, 0);
    addPart(ap, boxGeo(0.16 * scale * armScale, 0.34 * scale, 0.16 * scale * armScale), coatMat, 0, -0.16 * scale, 0, id, false, hitMeshes);
    addPart(ap, boxGeo(0.14 * scale * armScale, 0.32 * scale, 0.14 * scale * armScale), skinMat, 0, -0.44 * scale, 0, id, false, hitMeshes);
    addPart(ap, boxGeo(0.13 * scale * armScale, 0.14 * scale, 0.16 * scale * armScale), bloodMat, 0, -0.62 * scale, -0.02 * scale, id, false, null, false);
    torso.add(ap);
    return ap;
  };
  pivots.armL = makeArm(-0.36);
  pivots.armR = makeArm(0.36, type === 'brute' ? 1.45 : 1.0);

  group.userData.pivots = pivots;
  return { group, hitMeshes, bodyMat: flashMats[0], flashMats };
}

export function animateEnemyModel(enemy, dt, elapsed, speedRatio, attackAnim = 0, isClimbing = false) {
  const p = enemy.group?.userData?.pivots;
  if (!p) return;

  enemy.animPhase = (enemy.animPhase || 0) + dt * (4.5 + speedRatio * 7.5);
  const ph = enemy.animPhase;

  if (p.type === 'hellhound') {
    const stride = Math.sin(ph * 1.4) * 0.65 * Math.max(0.25, speedRatio);
    p.legFL.rotation.x = stride;
    p.legFR.rotation.x = stride * 0.85;
    p.legBL.rotation.x = -stride;
    p.legBR.rotation.x = -stride * 0.85;
    p.torso.position.y = 0.56 + Math.abs(Math.sin(ph * 1.4)) * 0.08 * speedRatio;
    p.torso.rotation.x = Math.cos(ph * 1.4) * 0.10 * speedRatio;
    p.jaw.rotation.x = 0.15 + Math.sin(elapsed * 8) * 0.1 + attackAnim * 0.55;
    p.tail.rotation.y = Math.sin(elapsed * 10) * 0.35;
    return;
  }

  if (p.type === 'boss') {
    const stride = Math.sin(ph * 0.65) * 0.42 * speedRatio;
    p.legL.rotation.x = stride;
    p.legR.rotation.x = -stride;
    p.torso.rotation.z = Math.sin(ph * 0.65) * 0.04 * speedRatio;
    p.armR.rotation.x = Math.PI * 0.15 + Math.sin(ph * 0.65) * 0.08;
    p.armL.rotation.x = Math.PI * 0.22 - attackAnim * 0.9;
    return;
  }

  // Marche / Sprint / Boitement zombie
  const limp = p.type === 'walker' ? 0.12 : 0.03;
  const strideAmp = (p.type === 'runner' ? 0.78 : 0.52) * Math.max(0.15, speedRatio);
  p.legL.rotation.x = Math.sin(ph) * strideAmp;
  p.legR.rotation.x = -Math.sin(ph) * strideAmp;

  // Bras tendus vers l'avant (horizontal ~ PI/2) + balancement + coup de griffe
  const baseRaise = isClimbing ? 2.1 : (p.type === 'runner' ? 1.45 : 1.32);
  const swipe = Math.sin(attackAnim * Math.PI) * 1.15;
  p.armL.rotation.x = baseRaise + Math.sin(ph + 0.6) * 0.18 + (isClimbing ? Math.sin(ph * 2) * 0.5 : swipe);
  p.armR.rotation.x = baseRaise + Math.cos(ph) * 0.18 + (isClimbing ? -Math.sin(ph * 2) * 0.5 : swipe * 0.9);

  // Posture voûtée & hochement de tête
  p.torso.rotation.x = (p.type === 'runner' ? 0.26 : 0.12) + Math.sin(ph * 2) * 0.04;
  p.torso.rotation.z = Math.sin(ph) * limp;
  p.head.rotation.z = Math.cos(ph * 0.5) * 0.16;
  p.head.rotation.x = Math.sin(ph) * 0.08;
  if (p.jaw) {
    p.jaw.rotation.x = 0.12 + Math.abs(Math.sin(elapsed * 4.5)) * 0.18 + attackAnim * 0.4;
  }
}
