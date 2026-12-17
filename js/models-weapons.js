import * as THREE from 'three';
import { TextureFactory } from './textures.js';

let sharedPapTex = null;
function getPapTex() {
  if (!sharedPapTex) sharedPapTex = TextureFactory.createPapCamoTexture();
  return sharedPapTex;
}

function makeMats(gloveAccent = '#00f0ff') {
  const accentInt = parseInt(String(gloveAccent).replace('#', ''), 16) || 0x00f0ff;
  return {
    gunMetal: new THREE.MeshStandardMaterial({ color: 0x3b495e, roughness: 0.32, metalness: 0.72 }),
    darkMetal: new THREE.MeshStandardMaterial({ color: 0x1b2330, roughness: 0.42, metalness: 0.62 }),
    chrome: new THREE.MeshStandardMaterial({ color: 0xcbd5e1, roughness: 0.2, metalness: 0.9 }),
    polymer: new THREE.MeshStandardMaterial({ color: 0x252c38, roughness: 0.68, metalness: 0.15 }),
    wood: new THREE.MeshStandardMaterial({ color: 0x6b3e21, roughness: 0.65, metalness: 0.08 }),
    brass: new THREE.MeshStandardMaterial({ color: 0xd4a438, roughness: 0.28, metalness: 0.85 }),
    opticGlass: new THREE.MeshBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.35 }),
    redDot: new THREE.MeshBasicMaterial({ color: 0xff2a55 }),
    cyanGlow: new THREE.MeshStandardMaterial({ color: 0x00f0ff, emissive: 0x00c4d6, emissiveIntensity: 1.8 }),
    greenGlow: new THREE.MeshStandardMaterial({ color: 0x22ff55, emissive: 0x16cc44, emissiveIntensity: 2.0 }),
    purpleGlow: new THREE.MeshStandardMaterial({ color: 0xc084fc, emissive: 0x9333ea, emissiveIntensity: 2.0 }),
    amberGlow: new THREE.MeshStandardMaterial({ color: 0xffaa33, emissive: 0xd97706, emissiveIntensity: 1.4 }),
    sleeve: new THREE.MeshStandardMaterial({ color: 0x2a3547, roughness: 0.78, metalness: 0.12 }),
    glove: new THREE.MeshStandardMaterial({ color: 0x1b222e, roughness: 0.65, metalness: 0.2 }),
    gloveStrip: new THREE.MeshStandardMaterial({ color: accentInt, emissive: accentInt, emissiveIntensity: 0.7 })
  };
}

function addBox(parent, w, h, d, x, y, z, mat, rx = 0, ry = 0, rz = 0) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
  m.position.set(x, y, z);
  if (rx || ry || rz) m.rotation.set(rx, ry, rz);
  parent.add(m);
  return m;
}

function addCyl(parent, rt, rb, len, segs, x, y, z, mat, rx = Math.PI / 2, ry = 0, rz = 0) {
  const m = new THREE.Mesh(new THREE.CylinderGeometry(rt, rb, len, segs), mat);
  m.position.set(x, y, z);
  m.rotation.set(rx, ry, rz);
  parent.add(m);
  return m;
}

function addPicatinnyRail(parent, len, x, y, z, mat) {
  addBox(parent, 0.022, 0.008, len, x, y, z, mat);
  const teeth = Math.max(3, Math.floor(len / 0.026));
  const step = len / teeth;
  for (let i = 0; i < teeth; i++) {
    const tz = z - len / 2 + step * (i + 0.5);
    addBox(parent, 0.026, 0.006, step * 0.55, x, y + 0.006, tz, mat);
  }
}

function addHoloSight(parent, x, y, z, mats, dotColor = 0xff2a55) {
  const sight = new THREE.Group();
  sight.position.set(x, y, z);
  addBox(sight, 0.032, 0.012, 0.065, 0, 0, 0, mats.darkMetal);
  addBox(sight, 0.005, 0.028, 0.042, -0.015, 0.018, 0, mats.gunMetal);
  addBox(sight, 0.005, 0.028, 0.042, 0.015, 0.018, 0, mats.gunMetal);
  addBox(sight, 0.035, 0.005, 0.042, 0, 0.032, 0, mats.gunMetal);
  addBox(sight, 0.024, 0.022, 0.003, 0, 0.018, -0.014, mats.opticGlass);
  const dotMat = dotColor === 0xff2a55 ? mats.redDot : new THREE.MeshBasicMaterial({ color: dotColor });
  const dot = new THREE.Mesh(new THREE.SphereGeometry(0.0022, 6, 6), dotMat);
  dot.position.set(0, 0.018, -0.012);
  sight.add(dot);
  parent.add(sight);
  return sight;
}

function addMuzzleFlash(group, y, z, color) {
  const flashGroup = new THREE.Group();
  flashGroup.position.set(0, y, z);
  const flashMat = new THREE.MeshBasicMaterial({
    color,
    transparent: true,
    opacity: 0.92,
    depthWrite: false,
    side: THREE.DoubleSide
  });
  const core = new THREE.Mesh(new THREE.OctahedronGeometry(0.045, 0), flashMat);
  const fin1 = new THREE.Mesh(new THREE.PlaneGeometry(0.14, 0.045), flashMat);
  const fin2 = new THREE.Mesh(new THREE.PlaneGeometry(0.045, 0.14), flashMat);
  const fin3 = new THREE.Mesh(new THREE.PlaneGeometry(0.11, 0.035), flashMat);
  fin3.rotation.z = Math.PI / 4;
  flashGroup.add(core, fin1, fin2, fin3);
  flashGroup.visible = false;
  group.add(flashGroup);
  group.userData.flash = flashGroup;
  group.userData.flashMat = flashMat;
  group.userData.baseFlashColor = color;
}

function addTacticalHands(group, mats, rightHandPos, leftHandPos = null) {
  // Bras droit tenant la poignée pistolet
  const rArm = new THREE.Group();
  rArm.position.set(rightHandPos[0], rightHandPos[1], rightHandPos[2]);
  addBox(rArm, 0.068, 0.068, 0.24, 0.04, -0.06, 0.14, mats.sleeve, -0.25, -0.2, 0);
  addBox(rArm, 0.056, 0.058, 0.085, 0.005, -0.01, 0.01, mats.glove, 0.1, 0, 0);
  addBox(rArm, 0.058, 0.012, 0.04, 0.005, 0.02, 0.015, mats.gloveStrip);
  group.add(rArm);

  // Bras gauche en support sur le garde-main / chargeur
  if (leftHandPos) {
    const lArm = new THREE.Group();
    lArm.position.set(leftHandPos[0], leftHandPos[1], leftHandPos[2]);
    addBox(lArm, 0.066, 0.066, 0.28, -0.1, -0.07, 0.13, mats.sleeve, -0.18, 0.42, 0.15);
    addBox(lArm, 0.058, 0.048, 0.08, 0, 0, 0, mats.glove, 0, 0.2, 0);
    addBox(lArm, 0.06, 0.01, 0.036, 0, 0.024, 0.01, mats.gloveStrip);
    group.add(lArm);
  }
}

export function buildWeaponViewmodel(weaponId, gloveAccent = '#00f0ff') {
  const mats = makeMats(gloveAccent);
  const g = new THREE.Group();
  const camoMeshes = [];
  const registerCamo = (m) => {
    m.userData.origMat = m.material;
    camoMeshes.push(m);
    return m;
  };

  if (weaponId === 'pistol') {
    // M1911 Tactical
    registerCamo(addBox(g, 0.038, 0.042, 0.24, 0, 0.005, -0.05, mats.gunMetal)); // carcasse
    const slide = registerCamo(addBox(g, 0.04, 0.038, 0.25, 0, 0.04, -0.055, mats.chrome));
    g.userData.bolt = slide;
    g.userData.boltRestZ = -0.055;
    addBox(g, 0.034, 0.008, 0.08, 0, 0.015, -0.13, mats.darkMetal); // rail inf
    addCyl(g, 0.009, 0.009, 0.07, 10, 0, 0.038, -0.19, mats.darkMetal); // canon
    addBox(g, 0.034, 0.085, 0.048, 0, -0.05, 0.03, mats.polymer, 0.24, 0, 0); // poignée
    addBox(g, 0.036, 0.065, 0.036, 0, -0.05, 0.03, mats.wood, 0.24, 0, 0); // plaquettes bois
    addBox(g, 0.01, 0.025, 0.042, 0, -0.015, -0.015, mats.darkMetal); // pontet
    const mag = addBox(g, 0.024, 0.08, 0.036, 0, -0.065, 0.035, mats.darkMetal, 0.24, 0, 0);
    g.userData.mag = mag;
    g.userData.magRestY = -0.065;
    // Mires tritium
    addBox(g, 0.007, 0.012, 0.008, 0, 0.063, -0.165, mats.greenGlow);
    addBox(g, 0.007, 0.01, 0.01, -0.01, 0.062, 0.058, mats.greenGlow);
    addBox(g, 0.007, 0.01, 0.01, 0.01, 0.062, 0.058, mats.greenGlow);

    addTacticalHands(g, mats, [0.0, -0.055, 0.04], [-0.03, -0.07, 0.03]);
    addMuzzleFlash(g, 0.038, -0.24, 0xffcc66);
    g.userData.hipPos = new THREE.Vector3(0.15, -0.145, -0.34);
    g.userData.adsPos = new THREE.Vector3(0.0, -0.068, -0.28);
  } else if (weaponId === 'smg') {
    // Viper MP-40
    registerCamo(addBox(g, 0.058, 0.075, 0.34, 0, 0.01, -0.06, mats.gunMetal));
    registerCamo(addBox(g, 0.052, 0.045, 0.22, 0, 0.02, -0.29, mats.darkMetal)); // carénage
    addCyl(g, 0.014, 0.015, 0.24, 10, 0, 0.024, -0.39, mats.darkMetal); // canon
    addCyl(g, 0.022, 0.02, 0.06, 10, 0, 0.024, -0.50, mats.gunMetal); // compensateur
    addPicatinnyRail(g, 0.24, 0, 0.052, -0.06, mats.darkMetal);
    addHoloSight(g, 0, 0.06, -0.04, mats);
    const bolt = addBox(g, 0.014, 0.018, 0.045, 0.032, 0.028, -0.08, mats.chrome);
    g.userData.bolt = bolt;
    g.userData.boltRestZ = -0.08;
    // Chargeur incliné long
    const mag = addBox(g, 0.032, 0.19, 0.046, 0, -0.10, -0.19, mats.darkMetal, -0.18, 0, 0);
    g.userData.mag = mag;
    g.userData.magRestY = -0.10;
    addBox(g, 0.036, 0.095, 0.048, 0, -0.065, 0.05, mats.polymer, 0.22, 0, 0); // poignée
    addBox(g, 0.032, 0.025, 0.18, 0, 0.005, 0.18, mats.darkMetal); // crosse repliable
    addBox(g, 0.036, 0.075, 0.025, 0, -0.02, 0.27, mats.polymer);

    addTacticalHands(g, mats, [0.0, -0.065, 0.06], [-0.035, -0.04, -0.18]);
    addMuzzleFlash(g, 0.024, -0.55, 0x38bdf8);
    g.userData.hipPos = new THREE.Vector3(0.16, -0.16, -0.38);
    g.userData.adsPos = new THREE.Vector3(0.0, -0.078, -0.31);
  } else if (weaponId === 'shotgun') {
    // Breacher SG-12
    registerCamo(addBox(g, 0.076, 0.095, 0.42, 0, 0.015, -0.04, mats.gunMetal));
    addCyl(g, 0.022, 0.024, 0.48, 12, 0, 0.042, -0.42, mats.darkMetal); // canon principal
    addCyl(g, 0.017, 0.017, 0.44, 10, 0, 0.005, -0.40, mats.gunMetal); // tube magasin
    addBox(g, 0.045, 0.016, 0.035, 0, 0.024, -0.56, mats.darkMetal); // bague canon
    const pump = registerCamo(addBox(g, 0.064, 0.052, 0.20, 0, -0.012, -0.34, mats.amberGlow));
    g.userData.pump = pump;
    g.userData.pumpRestZ = -0.34;
    // Cartouches sur le flanc gauche
    for (let i = 0; i < 4; i++) {
      addCyl(g, 0.008, 0.008, 0.042, 8, -0.044, 0.015, -0.10 + i * 0.026, mats.redDot, 0, 0, 0);
      addCyl(g, 0.0085, 0.0085, 0.012, 8, -0.044, -0.006, -0.10 + i * 0.026, mats.brass, 0, 0, 0);
    }
    addPicatinnyRail(g, 0.22, 0, 0.068, -0.05, mats.darkMetal);
    addHoloSight(g, 0, 0.075, -0.04, mats);
    addBox(g, 0.042, 0.095, 0.055, 0, -0.065, 0.10, mats.polymer, 0.3, 0, 0);
    addBox(g, 0.046, 0.085, 0.22, 0, -0.01, 0.24, mats.polymer, 0.08, 0, 0);
    const mag = addBox(g, 0.038, 0.03, 0.14, 0, -0.04, -0.06, mats.darkMetal);
    g.userData.mag = mag;
    g.userData.magRestY = -0.04;

    addTacticalHands(g, mats, [0.0, -0.065, 0.11], [-0.03, -0.045, -0.34]);
    addMuzzleFlash(g, 0.042, -0.68, 0xffaa33);
    g.userData.hipPos = new THREE.Vector3(0.17, -0.17, -0.40);
    g.userData.adsPos = new THREE.Vector3(0.0, -0.092, -0.33);
  } else if (weaponId === 'ar') {
    // Vanguard AR-9
    registerCamo(addBox(g, 0.068, 0.092, 0.38, 0, 0.01, -0.04, mats.gunMetal)); // boîtier
    registerCamo(addBox(g, 0.06, 0.076, 0.28, 0, 0.022, -0.34, mats.darkMetal)); // garde-main M-LOK
    // Ouvertures latérales lumineuses
    addBox(g, 0.064, 0.012, 0.22, 0, 0.026, -0.34, mats.cyanGlow);
    addCyl(g, 0.014, 0.015, 0.26, 10, 0, 0.026, -0.54, mats.darkMetal); // canon
    addBox(g, 0.034, 0.034, 0.065, 0, 0.026, -0.66, mats.gunMetal); // cache-flamme
    addPicatinnyRail(g, 0.56, 0, 0.062, -0.18, mats.darkMetal);
    addHoloSight(g, 0, 0.070, -0.03, mats, 0x00f0ff);
    const bolt = addBox(g, 0.012, 0.02, 0.055, 0.036, 0.026, -0.05, mats.chrome);
    g.userData.bolt = bolt;
    g.userData.boltRestZ = -0.05;
    const mag = addBox(g, 0.04, 0.16, 0.062, 0, -0.10, -0.12, mats.darkMetal, 0.18, 0, 0);
    g.userData.mag = mag;
    g.userData.magRestY = -0.10;
    addBox(g, 0.038, 0.095, 0.052, 0, -0.065, 0.07, mats.polymer, 0.24, 0, 0); // poignée
    addBox(g, 0.042, 0.095, 0.22, 0, 0.0, 0.24, mats.polymer); // crosse

    addTacticalHands(g, mats, [0.0, -0.065, 0.08], [-0.03, -0.025, -0.28]);
    addMuzzleFlash(g, 0.026, -0.71, 0x66f7ff);
    g.userData.hipPos = new THREE.Vector3(0.17, -0.17, -0.41);
    g.userData.adsPos = new THREE.Vector3(0.0, -0.088, -0.34);
  } else if (weaponId === 'railgun') {
    // Longbow DMR-X
    registerCamo(addBox(g, 0.072, 0.092, 0.44, 0, 0.01, -0.02, mats.gunMetal));
    registerCamo(addBox(g, 0.032, 0.028, 0.56, 0, 0.044, -0.42, mats.darkMetal)); // rail sup
    registerCamo(addBox(g, 0.032, 0.028, 0.56, 0, -0.012, -0.42, mats.darkMetal)); // rail inf
    addBox(g, 0.018, 0.022, 0.58, 0, 0.016, -0.41, mats.cyanGlow); // cœur magnétique
    // Bobines accélératrices
    for (let i = 0; i < 4; i++) {
      addBox(g, 0.056, 0.082, 0.024, 0, 0.016, -0.26 - i * 0.12, mats.gunMetal);
    }
    // Lunette sniper détaillée
    addBox(g, 0.028, 0.022, 0.14, 0, 0.068, -0.04, mats.darkMetal);
    addCyl(g, 0.022, 0.022, 0.28, 12, 0, 0.092, -0.05, mats.darkMetal);
    addCyl(g, 0.028, 0.022, 0.05, 12, 0, 0.092, -0.20, mats.gunMetal);
    addCyl(g, 0.026, 0.022, 0.04, 12, 0, 0.092, 0.10, mats.gunMetal);
    addBox(g, 0.04, 0.012, 0.004, 0, 0.092, -0.22, mats.opticGlass);
    // Bipied replié
    addCyl(g, 0.007, 0.007, 0.18, 6, -0.035, -0.045, -0.38, mats.chrome);
    addCyl(g, 0.007, 0.007, 0.18, 6, 0.035, -0.045, -0.38, mats.chrome);
    const mag = addBox(g, 0.042, 0.11, 0.075, 0, -0.08, -0.10, mats.darkMetal);
    g.userData.mag = mag;
    g.userData.magRestY = -0.08;
    addBox(g, 0.038, 0.095, 0.05, 0, -0.065, 0.08, mats.polymer, 0.22, 0, 0);
    addBox(g, 0.045, 0.10, 0.24, 0, 0.0, 0.26, mats.polymer);

    addTacticalHands(g, mats, [0.0, -0.065, 0.09], [-0.035, -0.035, -0.26]);
    addMuzzleFlash(g, 0.016, -0.73, 0x99ffff);
    g.userData.hipPos = new THREE.Vector3(0.17, -0.17, -0.41);
    g.userData.adsPos = new THREE.Vector3(0.0, -0.092, -0.30);
  } else if (weaponId === 'lmg') {
    // Vulcan MG-88
    registerCamo(addBox(g, 0.088, 0.11, 0.44, 0, 0.01, -0.04, mats.gunMetal));
    addCyl(g, 0.02, 0.024, 0.42, 12, 0, 0.032, -0.44, mats.darkMetal); // canon lourd
    addCyl(g, 0.032, 0.032, 0.24, 10, 0, 0.032, -0.36, mats.gunMetal); // manchon refroidissement
    addBox(g, 0.042, 0.042, 0.07, 0, 0.032, -0.66, mats.darkMetal); // frein de bouche
    addPicatinnyRail(g, 0.34, 0, 0.072, -0.10, mats.darkMetal);
    addHoloSight(g, 0, 0.08, -0.03, mats, 0xfacc15);
    // Caisse de munitions + bande de cartouches dorées
    const mag = registerCamo(addBox(g, 0.11, 0.12, 0.11, -0.02, -0.10, -0.13, mats.darkMetal));
    g.userData.mag = mag;
    g.userData.magRestY = -0.10;
    for (let i = 0; i < 6; i++) {
      addCyl(g, 0.006, 0.006, 0.045, 6, -0.052 + i * 0.01, -0.015 + i * 0.008, -0.13, mats.brass, 0, 0, Math.PI / 2);
    }
    const bolt = addBox(g, 0.016, 0.022, 0.055, 0.048, 0.03, -0.04, mats.chrome);
    g.userData.bolt = bolt;
    g.userData.boltRestZ = -0.04;
    addBox(g, 0.042, 0.10, 0.054, 0, -0.07, 0.09, mats.polymer, 0.22, 0, 0);
    addBox(g, 0.052, 0.10, 0.22, 0, 0.0, 0.26, mats.polymer);

    addTacticalHands(g, mats, [0.0, -0.07, 0.10], [-0.045, -0.04, -0.28]);
    addMuzzleFlash(g, 0.032, -0.71, 0xfacc15);
    g.userData.hipPos = new THREE.Vector3(0.18, -0.18, -0.42);
    g.userData.adsPos = new THREE.Vector3(0.0, -0.098, -0.34);
  } else if (weaponId === 'raygun') {
    // Ray Gun X-935 (iconique rétro-futuriste rouge/chrome/vert 115)
    const rayRed = new THREE.MeshStandardMaterial({ color: 0xb91c1c, roughness: 0.28, metalness: 0.65 });
    const rayGroup = registerCamo(addCyl(g, 0.044, 0.052, 0.30, 14, 0, 0.02, -0.08, rayRed));
    rayGroup.userData.origMat = rayRed;
    addCyl(g, 0.028, 0.042, 0.22, 14, 0, 0.02, -0.32, mats.chrome); // canon conique
    // 3 anneaux d'accélération chromés
    for (let i = 0; i < 3; i++) {
      const ring = new THREE.Mesh(new THREE.TorusGeometry(0.046 - i * 0.006, 0.007, 8, 18), mats.chrome);
      ring.position.set(0, 0.02, -0.24 - i * 0.065);
      g.add(ring);
    }
    // Cône émetteur vert
    addCyl(g, 0.036, 0.015, 0.05, 12, 0, 0.02, -0.44, mats.greenGlow);
    // Chambre Élément 115 verte sur le dessus
    const mag = addCyl(g, 0.022, 0.022, 0.11, 10, 0, 0.065, -0.06, mats.greenGlow);
    g.userData.mag = mag;
    g.userData.magRestY = 0.065;
    // Aileron dorsal
    addBox(g, 0.012, 0.055, 0.16, 0, 0.075, 0.02, rayRed, -0.18, 0, 0);
    // Anneau mire circulaire
    const sightRing = new THREE.Mesh(new THREE.TorusGeometry(0.02, 0.004, 8, 16), mats.chrome);
    sightRing.position.set(0, 0.085, -0.16);
    g.add(sightRing);
    const dot = new THREE.Mesh(new THREE.SphereGeometry(0.003, 6, 6), mats.greenGlow);
    dot.position.set(0, 0.085, -0.16);
    g.add(dot);
    // Poignée ergonomique
    addBox(g, 0.038, 0.095, 0.052, 0, -0.06, 0.04, mats.polymer, 0.25, 0, 0);

    addTacticalHands(g, mats, [0.0, -0.06, 0.05], [-0.035, -0.055, 0.02]);
    addMuzzleFlash(g, 0.02, -0.48, 0x22ff55);
    g.userData.hipPos = new THREE.Vector3(0.16, -0.155, -0.35);
    g.userData.adsPos = new THREE.Vector3(0.0, -0.085, -0.29);
  } else {
    // Canon Helios Ω (Plasma)
    registerCamo(addBox(g, 0.095, 0.11, 0.42, 0, 0.01, -0.05, mats.darkMetal));
    const core = addCyl(g, 0.04, 0.04, 0.34, 14, 0, 0.025, -0.28, mats.purpleGlow);
    g.userData.mag = core;
    g.userData.magRestY = 0.025;
    // Fourches magnétiques
    registerCamo(addBox(g, 0.024, 0.055, 0.36, -0.058, 0.025, -0.36, mats.gunMetal));
    registerCamo(addBox(g, 0.024, 0.055, 0.36, 0.058, 0.025, -0.36, mats.gunMetal));
    // Bobines Tesla latérales
    for (let i = 0; i < 3; i++) {
      addCyl(g, 0.015, 0.015, 0.075, 8, -0.058, 0.025, -0.28 - i * 0.09, mats.cyanGlow, 0, 0, 0);
      addCyl(g, 0.015, 0.015, 0.075, 8, 0.058, 0.025, -0.28 - i * 0.09, mats.cyanGlow, 0, 0, 0);
    }
    addHoloSight(g, 0, 0.082, -0.04, mats, 0xd8b4fe);
    addBox(g, 0.042, 0.10, 0.055, 0, -0.068, 0.08, mats.polymer, 0.22, 0, 0);
    addBox(g, 0.05, 0.09, 0.20, 0, 0.0, 0.23, mats.polymer);

    addTacticalHands(g, mats, [0.0, -0.068, 0.09], [-0.045, -0.035, -0.25]);
    addMuzzleFlash(g, 0.025, -0.56, 0xd8b4fe);
    g.userData.hipPos = new THREE.Vector3(0.17, -0.17, -0.40);
    g.userData.adsPos = new THREE.Vector3(0.0, -0.10, -0.33);
  }

  g.userData.camoMeshes = camoMeshes;
  g.userData.weaponId = weaponId;
  return g;
}

export function applyPackAPunchStyle(modelGroup, isPap) {
  if (!modelGroup) return;
  const camoMeshes = modelGroup.userData.camoMeshes || [];
  const papMat = isPap
    ? new THREE.MeshStandardMaterial({
        map: getPapTex(),
        emissive: 0x7e22ce,
        emissiveIntensity: 0.75,
        roughness: 0.22,
        metalness: 0.85
      })
    : null;

  for (const m of camoMeshes) {
    m.material = isPap ? papMat : (m.userData.origMat || m.material);
  }

  if (modelGroup.userData.flashMat) {
    modelGroup.userData.flashMat.color.setHex(
      isPap ? 0xe879f9 : (modelGroup.userData.baseFlashColor || 0x00f0ff)
    );
  }
}

export function buildKnifeViewmodel(gloveAccent = '#00f0ff') {
  const mats = makeMats(gloveAccent);
  const g = new THREE.Group();
  // Lame tactique biseautée
  addBox(g, 0.008, 0.032, 0.20, 0, 0.01, -0.14, mats.chrome);
  addBox(g, 0.006, 0.02, 0.06, 0, 0.005, -0.26, mats.chrome, 0.35, 0, 0);
  // Garde & manche cranté
  addBox(g, 0.016, 0.062, 0.018, 0, 0.0, -0.04, mats.darkMetal);
  addCyl(g, 0.018, 0.016, 0.13, 8, 0, -0.01, 0.03, mats.polymer);
  addTacticalHands(g, mats, [0.0, -0.02, 0.03], null);
  g.position.set(0.24, -0.22, -0.35);
  return g;
}

export function buildWorldWeaponMesh(weaponId) {
  const m = buildWeaponViewmodel(weaponId, '#00f0ff');
  // Retirer les bras/gants pour la version flottante (Boîte Mystère / au sol)
  const toRemove = [];
  for (const ch of m.children) {
    if (ch.type === 'Group' && ch !== m.userData.flash) {
      // Ne garder que les sous-groupes non-bras si possible ; ici les mains n'ont pas de userData.bolt/mag
      const hasSleeve = ch.children.some((c) => c.geometry?.parameters?.depth >= 0.24);
      if (hasSleeve) toRemove.push(ch);
    }
  }
  for (const r of toRemove) m.remove(r);
  m.scale.setScalar(1.85);
  return m;
}
