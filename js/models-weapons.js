import * as THREE from 'three';
import { TextureFactory } from './textures.js';
import {
  extrudeSideProfile,
  latheAlongZ,
  buildTube,
  sculptMuscularLimb,
  buildTacticalHandMesh,
  getCartridgeGeometry
} from './sculpt3d.js';

let sharedPapTex = null;
function getPapTex() {
  if (!sharedPapTex) sharedPapTex = TextureFactory.createPapCamoTexture();
  return sharedPapTex;
}

function makeMats(gloveAccent = '#00f0ff') {
  const accentInt = parseInt(String(gloveAccent).replace('#', ''), 16) || 0x00f0ff;
  const gmSet = TextureFactory.getBrushedMetalSet('gunmetal', 2);
  const dkSet = TextureFactory.getBrushedMetalSet('darkSteel', 2);
  const tiSet = TextureFactory.getBrushedMetalSet('titanium', 2);
  const chSet = TextureFactory.getBrushedMetalSet('chrome', 2);
  const brSet = TextureFactory.getBrushedMetalSet('brass', 2);
  const polySet = TextureFactory.getStippledPolymerSet(3);
  const woodSet = TextureFactory.getCheckeredWoodSet(2);
  const sleeveSet = TextureFactory.getTacticalSleeveSet(2);
  const gloveSet = TextureFactory.getCarbonGloveSet(3);

  return {
    gunMetal: new THREE.MeshStandardMaterial({
      color: 0xe6eef8,
      map: gmSet.map,
      bumpMap: gmSet.bumpMap,
      bumpScale: 0.006,
      roughnessMap: gmSet.roughnessMap,
      roughness: 0.30,
      metalness: 0.80,
      envMapIntensity: 1.65
    }),
    darkMetal: new THREE.MeshStandardMaterial({
      color: 0xd8e2f0,
      map: dkSet.map,
      bumpMap: dkSet.bumpMap,
      bumpScale: 0.006,
      roughnessMap: dkSet.roughnessMap,
      roughness: 0.38,
      metalness: 0.72,
      envMapIntensity: 1.55
    }),
    titanium: new THREE.MeshStandardMaterial({
      color: 0xf1f5f9,
      map: tiSet.map,
      bumpMap: tiSet.bumpMap,
      bumpScale: 0.005,
      roughnessMap: tiSet.roughnessMap,
      roughness: 0.25,
      metalness: 0.85,
      envMapIntensity: 1.75
    }),
    chrome: new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: chSet.map,
      bumpMap: chSet.bumpMap,
      bumpScale: 0.003,
      roughness: 0.14,
      metalness: 0.94,
      envMapIntensity: 1.85
    }),
    brass: new THREE.MeshStandardMaterial({
      color: 0xffe49c,
      map: brSet.map,
      bumpMap: brSet.bumpMap,
      bumpScale: 0.003,
      roughness: 0.24,
      metalness: 0.90
    }),
    copper: new THREE.MeshStandardMaterial({
      color: 0xd97742,
      roughness: 0.26,
      metalness: 0.88
    }),
    polymer: new THREE.MeshStandardMaterial({
      color: 0xd4dce8,
      map: polySet.map,
      bumpMap: polySet.bumpMap,
      bumpScale: 0.007,
      roughness: 0.72,
      metalness: 0.14
    }),
    rubber: new THREE.MeshStandardMaterial({
      color: 0x15181f,
      roughness: 0.92,
      metalness: 0.05
    }),
    wood: new THREE.MeshStandardMaterial({
      color: 0xf2d5c2,
      map: woodSet.map,
      bumpMap: woodSet.bumpMap,
      bumpScale: 0.007,
      roughness: 0.52,
      metalness: 0.06
    }),
    boreBlack: new THREE.MeshBasicMaterial({ color: 0x030508 }),
    opticGlass: new THREE.MeshStandardMaterial({
      color: 0x38bdf8,
      emissive: 0x0ea5e9,
      emissiveIntensity: 0.25,
      roughness: 0.08,
      metalness: 0.2,
      transparent: true,
      opacity: 0.28
    }),
    redDot: new THREE.MeshBasicMaterial({ color: 0xff2a55 }),
    shellHull: new THREE.MeshStandardMaterial({ color: 0xb91c1c, roughness: 0.42, metalness: 0.12 }),
    cyanGlow: new THREE.MeshStandardMaterial({ color: 0x00f0ff, emissive: 0x00d8ee, emissiveIntensity: 1.9, roughness: 0.2 }),
    greenGlow: new THREE.MeshStandardMaterial({ color: 0x22ff55, emissive: 0x16dd44, emissiveIntensity: 2.1, roughness: 0.2 }),
    purpleGlow: new THREE.MeshStandardMaterial({ color: 0xc084fc, emissive: 0x9333ea, emissiveIntensity: 2.1, roughness: 0.2 }),
    amberGlow: new THREE.MeshStandardMaterial({ color: 0xffaa33, emissive: 0xd97706, emissiveIntensity: 1.6, roughness: 0.25 }),
    sleeve: new THREE.MeshStandardMaterial({
      color: 0xdce6f5,
      map: sleeveSet.map,
      bumpMap: sleeveSet.bumpMap,
      bumpScale: 0.009,
      roughness: 0.78,
      metalness: 0.08
    }),
    glove: new THREE.MeshStandardMaterial({
      color: 0xd8e0ec,
      map: gloveSet.map,
      bumpMap: gloveSet.bumpMap,
      bumpScale: 0.007,
      roughness: 0.54,
      metalness: 0.24
    }),
    gloveStrip: new THREE.MeshStandardMaterial({
      color: accentInt,
      emissive: accentInt,
      emissiveIntensity: 1.15,
      roughness: 0.25
    })
  };
}

function addMesh(parent, geo, mat, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) {
  const m = new THREE.Mesh(geo, mat);
  m.position.set(x, y, z);
  if (rx || ry || rz) m.rotation.set(rx, ry, rz);
  parent.add(m);
  return m;
}

function addBox(parent, w, h, d, x, y, z, mat, rx = 0, ry = 0, rz = 0) {
  return addMesh(parent, new THREE.BoxGeometry(w, h, d), mat, x, y, z, rx, ry, rz);
}

function addCyl(parent, rt, rb, len, segs, x, y, z, mat, rx = Math.PI / 2, ry = 0, rz = 0) {
  return addMesh(parent, new THREE.CylinderGeometry(rt, rb, len, segs), mat, x, y, z, rx, ry, rz);
}

function addHollowBore(parent, radius, y, z, mats) {
  const bore = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius, 0.014, 12), mats.boreBlack);
  bore.rotation.x = Math.PI / 2;
  bore.position.set(0, y, z - 0.001);
  parent.add(bore);
  return bore;
}

function addPicatinnyRail(parent, len, x, y, z, mats) {
  const baseGeo = extrudeSideProfile(
    [
      [-len / 2, -0.004],
      [len / 2, -0.004],
      [len / 2 - 0.004, 0.004],
      [-len / 2 + 0.004, 0.004]
    ],
    0.021,
    { bevel: 0.0015, bevelSegments: 1 }
  );
  addMesh(parent, baseGeo, mats.darkMetal, x, y, z);

  const teeth = Math.max(4, Math.floor(len / 0.020));
  const step = len / teeth;
  const toothGeo = new THREE.BoxGeometry(0.024, 0.0045, step * 0.52);
  for (let i = 0; i < teeth; i++) {
    const tz = z - len / 2 + step * (i + 0.5);
    addMesh(parent, toothGeo, mats.darkMetal, x, y + 0.0055, tz);
  }
}

function addTriggerAssembly(parent, y, z, mats) {
  // Pontet courbé biseauté
  const guardGeo = extrudeSideProfile(
    [
      [-0.028, 0.010],
      [-0.024, -0.019],
      [0.018, -0.021],
      [0.026, 0.008],
      [0.019, 0.010],
      [0.013, -0.015],
      [-0.018, -0.014],
      [-0.021, 0.010]
    ],
    0.012,
    { bevel: 0.0015, bevelSegments: 1 }
  );
  addMesh(parent, guardGeo, mats.darkMetal, 0, y, z);

  // Queue de détente incurvée
  const trigGeo = extrudeSideProfile(
    [
      [-0.004, 0.010],
      [-0.009, -0.002],
      [-0.006, -0.012],
      [0.001, -0.010],
      [-0.002, -0.001],
      [0.003, 0.010]
    ],
    0.006,
    { bevel: 0.001, bevelSegments: 1 }
  );
  addMesh(parent, trigGeo, mats.chrome, 0, y, z - 0.002);
}

function addErgonomicGrip(parent, y, z, width, mats, withWoodPanels = false) {
  // Poignée pistolet ergonomique avec empreintes de doigts et queue de castor
  const gripGeo = extrudeSideProfile(
    [
      [-0.018, 0.052],
      [0.028, 0.052],
      [0.036, 0.036],  // creux queue de castor
      [0.052, -0.044], // dos bombé de poignée
      [0.045, -0.054], // talon
      [0.006, -0.052], // base avant
      [0.003, -0.030], // empreinte auriculaire
      [-0.002, -0.018],
      [0.001, -0.006], // empreinte annulaire
      [-0.005, 0.006],
      [-0.002, 0.018], // empreinte majeur
      [-0.012, 0.034]
    ],
    width,
    { bevel: 0.005, bevelSegments: 2, uvScale: 4.5 }
  );
  const grip = addMesh(parent, gripGeo, mats.polymer, 0, y, z);

  if (withWoodPanels) {
    const panelGeo = extrudeSideProfile(
      [
        [-0.006, 0.034],
        [0.022, 0.034],
        [0.038, -0.038],
        [0.010, -0.038]
      ],
      width + 0.004,
      { bevel: 0.003, bevelSegments: 2, uvScale: 5.0 }
    );
    addMesh(parent, panelGeo, mats.wood, 0, y, z);
    // Vis de plaquettes chromées
    for (const [sy, sz] of [[y + 0.022, z + 0.008], [y - 0.024, z + 0.022]]) {
      addCyl(parent, 0.0026, 0.0026, width + 0.006, 8, 0, sy, sz, mats.chrome, 0, 0, Math.PI / 2);
    }
  }
  return grip;
}

function addHoloSight(parent, x, y, z, mats, dotColor = 0xff2a55) {
  const sight = new THREE.Group();
  sight.position.set(x, y, z);

  // Embase rail QD avec levier de verrouillage
  const baseGeo = extrudeSideProfile(
    [
      [-0.036, 0.0],
      [0.034, 0.0],
      [0.030, 0.011],
      [-0.032, 0.011]
    ],
    0.031,
    { bevel: 0.002, bevelSegments: 1 }
  );
  addMesh(sight, baseGeo, mats.darkMetal);
  addBox(sight, 0.004, 0.006, 0.024, -0.017, 0.005, 0.004, mats.chrome); // levier QD

  // Capot de protection EOTech profilé (arche creuse)
  const hoodSideGeo = extrudeSideProfile(
    [
      [-0.025, 0.009],
      [0.025, 0.009],
      [0.021, 0.035],
      [-0.021, 0.035]
    ],
    0.0045,
    { bevel: 0.001, bevelSegments: 1 }
  );
  addMesh(sight, hoodSideGeo, mats.gunMetal, -0.0155, 0, 0);
  addMesh(sight, hoodSideGeo, mats.gunMetal, 0.0155, 0, 0);

  const hoodTopGeo = extrudeSideProfile(
    [
      [-0.021, 0.032],
      [0.021, 0.032],
      [0.018, 0.037],
      [-0.018, 0.037]
    ],
    0.035,
    { bevel: 0.0015, bevelSegments: 1 }
  );
  addMesh(sight, hoodTopGeo, mats.gunMetal);

  // Lentille optique traitée antireflet
  addBox(sight, 0.025, 0.021, 0.002, 0, 0.021, -0.008, mats.opticGlass);

  // Réticule holographique (cercle + point central 1 MOA)
  const retMat = dotColor === 0xff2a55 ? mats.redDot : new THREE.MeshBasicMaterial({ color: dotColor });
  const ring = new THREE.Mesh(new THREE.TorusGeometry(0.0055, 0.00055, 6, 18), retMat);
  ring.position.set(0, 0.021, -0.007);
  const dot = new THREE.Mesh(new THREE.SphereGeometry(0.0014, 6, 6), retMat);
  dot.position.set(0, 0.021, -0.007);
  sight.add(ring, dot);

  parent.add(sight);
  return sight;
}

function addReflexSight(parent, x, y, z, mats, dotColor = 0xff2a55) {
  const sight = new THREE.Group();
  sight.position.set(x, y, z);

  const baseGeo = extrudeSideProfile(
    [
      [-0.026, 0.0],
      [0.026, 0.0],
      [0.023, 0.009],
      [-0.023, 0.009]
    ],
    0.028,
    { bevel: 0.0015, bevelSegments: 1 }
  );
  addMesh(sight, baseGeo, mats.darkMetal);

  // Arche fine panoramique
  const arch = new THREE.Mesh(new THREE.TorusGeometry(0.014, 0.0024, 8, 16, Math.PI), mats.gunMetal);
  arch.position.set(0, 0.015, -0.010);
  sight.add(arch);

  const lens = new THREE.Mesh(new THREE.CircleGeometry(0.0125, 14), mats.opticGlass);
  lens.position.set(0, 0.016, -0.010);
  sight.add(lens);

  const retMat = dotColor === 0xff2a55 ? mats.redDot : new THREE.MeshBasicMaterial({ color: dotColor });
  const dot = new THREE.Mesh(new THREE.SphereGeometry(0.0016, 6, 6), retMat);
  dot.position.set(0, 0.018, -0.009);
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
  const core = new THREE.Mesh(new THREE.OctahedronGeometry(0.042, 0), flashMat);
  const cone = new THREE.Mesh(new THREE.ConeGeometry(0.036, 0.14, 8, 1, true), flashMat);
  cone.rotation.x = -Math.PI / 2;
  cone.position.z = -0.05;
  const fin1 = new THREE.Mesh(new THREE.PlaneGeometry(0.15, 0.042), flashMat);
  const fin2 = new THREE.Mesh(new THREE.PlaneGeometry(0.042, 0.15), flashMat);
  const fin3 = new THREE.Mesh(new THREE.PlaneGeometry(0.12, 0.034), flashMat);
  fin3.rotation.z = Math.PI / 4;
  flashGroup.add(core, cone, fin1, fin2, fin3);
  flashGroup.visible = false;
  group.add(flashGroup);
  group.userData.flash = flashGroup;
  group.userData.flashMat = flashMat;
  group.userData.baseFlashColor = color;
}

/**
 * Construit les avant-bras anatomiques texturés, protège-poignets, montre tactique télémétrique
 * et mains gantées articulées à 5 doigts.
 */
function addTacticalHands(group, mats, rightHandPos, leftHandPos = null, rightPose = 'rifle', leftPose = 'support') {
  // Avant-bras sculpté ancré directement au poignet (y=0 = poignet -> y=-0.28 = coude) : zéro écart gant/manche !
  const forearmGeo = sculptMuscularLimb('fp_forearm_w2e', 0.28, 0.029, 0.039, 0.043, 0.62, 1.0);

  // Avant-bras & main droite
  const rArm = new THREE.Group();
  rArm.userData.isFirstPersonArm = true;
  rArm.position.set(rightHandPos[0], rightHandPos[1], rightHandPos[2]);

  const rHand = buildTacticalHandMesh(mats, 1, rightPose, 1.0);
  rHand.position.set(0.012, 0.006, 0.005);
  rHand.rotation.set(0.18, -0.06, 0.04);
  rArm.add(rHand);

  const rSleeveRoot = new THREE.Group();
  rSleeveRoot.position.set(0.014, -0.002, 0.038);
  rSleeveRoot.rotation.set(-1.32, 0.26, -0.08);
  addMesh(rSleeveRoot, forearmGeo, mats.sleeve);
  addCyl(rSleeveRoot, 0.031, 0.032, 0.028, 12, 0, -0.016, 0, mats.rubber, 0, 0, 0);
  addCyl(rSleeveRoot, 0.035, 0.039, 0.13, 10, 0, -0.13, -0.006, mats.darkMetal, 0, 0, 0);
  rArm.add(rSleeveRoot);
  group.add(rArm);

  // Avant-bras, montre chrono tactique & main gauche
  let lArm = null;
  if (leftHandPos) {
    lArm = new THREE.Group();
    lArm.userData.isFirstPersonArm = true;
    lArm.position.set(leftHandPos[0], leftHandPos[1], leftHandPos[2]);

    const lHand = buildTacticalHandMesh(mats, -1, leftPose, 1.0);
    lHand.position.set(-0.006, -0.006, 0.006);
    lHand.rotation.set(0.08, 0.22, -0.12);
    lArm.add(lHand);

    const lSleeveRoot = new THREE.Group();
    lSleeveRoot.position.set(-0.010, -0.010, 0.038);
    lSleeveRoot.rotation.set(-1.26, -0.44, 0.14);
    addMesh(lSleeveRoot, forearmGeo, mats.sleeve);
    addCyl(lSleeveRoot, 0.035, 0.039, 0.13, 10, 0, -0.13, -0.006, mats.darkMetal, 0, 0, 0);

    // Montre tactique / ordinateur de poignet illuminé juste derrière le gant gauche
    addCyl(lSleeveRoot, 0.032, 0.032, 0.026, 12, 0, -0.022, 0, mats.rubber, 0, 0, 0);
    const watchCase = addCyl(lSleeveRoot, 0.016, 0.017, 0.009, 12, 0.024, -0.022, -0.014, mats.titanium, 0, 0, -1.1);
    watchCase.rotation.x = 0.25;
    const watchScreen = addCyl(lSleeveRoot, 0.0125, 0.0125, 0.010, 12, 0.025, -0.022, -0.0145, mats.gloveStrip, 0, 0, -1.1);
    watchScreen.rotation.x = 0.25;
    watchScreen.userData.isGloveAccent = true;

    lArm.add(lSleeveRoot);
    group.add(lArm);
  }

  return { rArm, lArm };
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
    // =========================================================================
    // M1911 TACTICAL — Carcasse biseautée, culasse arrondie striée, chien mobile,
    // chambre chromée apparente, plaquettes noyer quadrillées & mire tritium
    // =========================================================================
    const frameGeo = extrudeSideProfile(
      [
        [-0.175, 0.024],
        [0.056, 0.024],
        [0.072, 0.016], // queue de castor (beavertail)
        [0.058, 0.008],
        [0.036, 0.002],
        [-0.168, 0.002],
        [-0.175, 0.009]
      ],
      0.033,
      { bevel: 0.0035, bevelSegments: 2 }
    );
    registerCamo(addMesh(g, frameGeo, mats.gunMetal, 0, 0, 0));
    addPicatinnyRail(g, 0.075, 0, -0.001, -0.125, mats.darkMetal);
    addTriggerAssembly(g, 0.002, -0.018, mats);
    addErgonomicGrip(g, -0.038, 0.022, 0.031, mats, true);

    // Chambre .45 ACP chromée visible à travers la fenêtre d'éjection + canon tourné
    const barrelGeo = latheAlongZ(
      [
        [-0.205, 0.0088],
        [-0.180, 0.0088],
        [-0.176, 0.0105], // bague bushing
        [-0.055, 0.0092],
        [-0.052, 0.0125], // chambre
        [0.005, 0.0125]
      ],
      14
    );
    addMesh(g, barrelGeo, mats.chrome, 0, 0.040, 0);
    addHollowBore(g, 0.0064, 0.040, -0.205, mats);
    // Tige-guide ressort récupérateur sous le canon
    addCyl(g, 0.0055, 0.0055, 0.025, 10, 0, 0.024, -0.175, mats.darkMetal);

    // Chien externe articulé
    const hammerPivot = new THREE.Group();
    hammerPivot.position.set(0, 0.030, 0.056);
    const hammerGeo = extrudeSideProfile(
      [
        [-0.006, 0.0],
        [0.008, 0.0],
        [0.016, 0.020],
        [0.009, 0.024],
        [-0.002, 0.014]
      ],
      0.008,
      { bevel: 0.0015, bevelSegments: 1 }
    );
    addMesh(hammerPivot, hammerGeo, mats.chrome);
    g.add(hammerPivot);
    g.userData.hammer = hammerPivot;

    // Culasse mobile (slide) avec fenêtre d'éjection découpée, stries d'armement & mires tritium
    const slideGroup = new THREE.Group();
    slideGroup.position.set(0, 0, -0.055);
    const slideGeo = extrudeSideProfile(
      [
        [-0.132, 0.025],
        [0.118, 0.025],
        [0.114, 0.057],
        [-0.126, 0.057],
        [-0.134, 0.046]
      ],
      0.036,
      { bevel: 0.005, bevelSegments: 2, uvScale: 4.5 }
    );
    registerCamo(addMesh(slideGroup, slideGeo, mats.titanium));
    // Fenêtre d'éjection simulée sur le flanc droit
    addBox(slideGroup, 0.005, 0.016, 0.046, 0.0165, 0.044, 0.022, mats.darkMetal);
    // Stries de préhension inclinées arrière & avant
    for (let i = 0; i < 6; i++) {
      addBox(slideGroup, 0.0375, 0.022, 0.0024, 0, 0.039, 0.072 + i * 0.0065, mats.darkMetal, 0.22, 0, 0);
    }
    for (let i = 0; i < 4; i++) {
      addBox(slideGroup, 0.0375, 0.018, 0.0024, 0, 0.038, -0.104 + i * 0.0065, mats.darkMetal, 0.22, 0, 0);
    }
    // Guidon & hausse queues-d'aronde + 3 points tritium
    addBox(slideGroup, 0.006, 0.009, 0.014, 0, 0.060, -0.115, mats.darkMetal);
    addMesh(slideGroup, new THREE.SphereGeometry(0.0022, 6, 6), mats.greenGlow, 0, 0.062, -0.110);
    addBox(slideGroup, 0.024, 0.009, 0.015, 0, 0.060, 0.102, mats.darkMetal);
    addMesh(slideGroup, new THREE.SphereGeometry(0.0020, 6, 6), mats.greenGlow, -0.0065, 0.062, 0.109);
    addMesh(slideGroup, new THREE.SphereGeometry(0.0020, 6, 6), mats.greenGlow, 0.0065, 0.062, 0.109);

    g.add(slideGroup);
    g.userData.bolt = slideGroup;
    g.userData.boltRestZ = -0.055;

    // Chargeur acier incliné + talon polymère + balle .45 laiton visible au rechargement
    const magGroup = new THREE.Group();
    magGroup.position.set(0, -0.052, 0.038);
    magGroup.rotation.x = 0.24;
    addBox(magGroup, 0.021, 0.088, 0.032, 0, 0, 0, mats.darkMetal);
    addBox(magGroup, 0.025, 0.010, 0.038, 0, -0.046, 0.002, mats.rubber);
    addMesh(magGroup, getCartridgeGeometry('cart_45', 0.78), mats.brass, 0, 0.047, -0.002);
    g.add(magGroup);
    g.userData.mag = magGroup;
    g.userData.magRestY = -0.052;

    addTacticalHands(g, mats, [0.004, -0.044, 0.038], [-0.024, -0.056, 0.032], 'pistol', 'support');
    addMuzzleFlash(g, 0.040, -0.225, 0xffcc66);
    g.userData.hipPos = new THREE.Vector3(0.165, -0.108, -0.41);
    g.userData.adsPos = new THREE.Vector3(0.0, -0.063, -0.28);
  } else if (weaponId === 'smg') {
    // =========================================================================
    // VIPER MP-40 — Boîtier tubulaire usiné, manchon perforé, compensateur,
    // puits de chargeur nervuré, crosse tubulaire repliable & viseur reflex
    // =========================================================================
    // Boîtier inférieur profilé & puits de chargeur nervuré
    const lowerGeo = extrudeSideProfile(
      [
        [-0.22, -0.022],
        [-0.15, -0.036], // puits de chargeur
        [-0.14, 0.008],
        [0.11, 0.008],
        [0.12, -0.016],
        [0.02, -0.018],
        [-0.08, -0.016],
        [-0.21, -0.012]
      ],
      0.044,
      { bevel: 0.0035, bevelSegments: 2 }
    );
    registerCamo(addMesh(g, lowerGeo, mats.darkMetal));

    // Boîtier supérieur cylindrique tourné
    const upperGeo = latheAlongZ(
      [
        [-0.22, 0.023],
        [-0.21, 0.026],
        [0.11, 0.026],
        [0.125, 0.021],
        [0.13, 0.005]
      ],
      16
    );
    registerCamo(addMesh(g, upperGeo, mats.gunMetal, 0, 0.026, 0));

    // Manchon garde-main ventilé + canon étagé + compensateur multi-évents
    const shroudGeo = extrudeSideProfile(
      [
        [-0.36, -0.006],
        [-0.21, -0.006],
        [-0.21, 0.038],
        [-0.35, 0.034]
      ],
      0.046,
      { bevel: 0.004, bevelSegments: 2 }
    );
    registerCamo(addMesh(g, shroudGeo, mats.darkMetal));
    for (let i = 0; i < 4; i++) {
      addBox(g, 0.049, 0.009, 0.018, 0, 0.020, -0.235 - i * 0.030, mats.boreBlack);
    }

    const barrelGeo = latheAlongZ(
      [
        [-0.535, 0.0175], // compensateur avant
        [-0.515, 0.018],
        [-0.512, 0.0135], // gorge évent
        [-0.495, 0.018],
        [-0.482, 0.018],
        [-0.478, 0.0115], // canon nu
        [-0.355, 0.0135],
        [-0.220, 0.016]   // écrou de canon cranté
      ],
      14
    );
    addMesh(g, barrelGeo, mats.gunMetal, 0, 0.026, 0);
    addHollowBore(g, 0.0095, 0.026, -0.535, mats);
    // Tunnel de guidon avant
    const hoodRing = new THREE.Mesh(new THREE.TorusGeometry(0.013, 0.0022, 8, 14), mats.darkMetal);
    hoodRing.position.set(0, 0.043, -0.465);
    g.add(hoodRing);

    addPicatinnyRail(g, 0.21, 0, 0.053, -0.05, mats);
    addReflexSight(g, 0, 0.058, -0.035, mats, 0x38bdf8);

    // Levier d'armement latéral gauche + culasse chromée visible à droite
    const boltGroup = new THREE.Group();
    boltGroup.position.set(0, 0.026, -0.07);
    addCyl(boltGroup, 0.016, 0.016, 0.065, 10, 0.008, 0, 0, mats.chrome);
    addCyl(boltGroup, 0.0055, 0.0055, 0.028, 8, -0.030, 0.004, -0.015, mats.chrome, 0, 0, Math.PI / 2);
    addMesh(boltGroup, new THREE.SphereGeometry(0.008, 8, 8), mats.darkMetal, -0.044, 0.004, -0.015);
    g.add(boltGroup);
    g.userData.bolt = boltGroup;
    g.userData.boltRestZ = -0.07;

    // Puits nervuré + Chargeur droit 32 coups avec trous témoins & cartouche laiton
    for (let r = 0; r < 3; r++) {
      addBox(g, 0.048, 0.005, 0.054, 0, -0.016 - r * 0.010, -0.18, mats.gunMetal);
    }
    const magGroup = new THREE.Group();
    magGroup.position.set(0, -0.125, -0.185);
    magGroup.rotation.x = -0.06;
    const magGeo = extrudeSideProfile(
      [
        [-0.020, 0.095],
        [0.020, 0.095],
        [0.022, -0.095],
        [-0.018, -0.095]
      ],
      0.026,
      { bevel: 0.0025, bevelSegments: 1 }
    );
    addMesh(magGroup, magGeo, mats.darkMetal);
    addBox(magGroup, 0.030, 0.010, 0.046, 0, -0.096, 0.002, mats.polymer);
    addMesh(magGroup, getCartridgeGeometry('cart_9mm', 0.72), mats.brass, 0, 0.098, 0);
    g.add(magGroup);
    g.userData.mag = magGroup;
    g.userData.magRestY = -0.125;

    addTriggerAssembly(g, -0.016, 0.015, mats);
    addErgonomicGrip(g, -0.056, 0.055, 0.033, mats, false);

    // Crosse tubulaire métallique double branche
    for (const sx of [-0.017, 0.017]) {
      const strutGeo = buildTube(
        [
          [sx, 0.012, 0.115],
          [sx, 0.006, 0.19],
          [sx, -0.008, 0.275]
        ],
        0.0055,
        10,
        8
      );
      addMesh(g, strutGeo, mats.gunMetal);
    }
    const buttGeo = extrudeSideProfile(
      [
        [-0.008, 0.036],
        [0.014, 0.032],
        [0.018, -0.046],
        [-0.004, -0.042]
      ],
      0.040,
      { bevel: 0.003, bevelSegments: 2 }
    );
    addMesh(g, buttGeo, mats.rubber, 0, -0.012, 0.278);

    addTacticalHands(g, mats, [0.004, -0.056, 0.068], [-0.028, -0.035, -0.19], 'rifle', 'support');
    addMuzzleFlash(g, 0.026, -0.555, 0x38bdf8);
    g.userData.hipPos = new THREE.Vector3(0.175, -0.126, -0.45);
    g.userData.adsPos = new THREE.Vector3(0.0, -0.076, -0.31);
  } else if (weaponId === 'shotgun') {
    // =========================================================================
    // BREACHER SG-12 — Boîtier profilé, bande ventilée, frein brise-porte denté,
    // pompe M-LOK sur tringles chromées, porte-cartouches 12G, lampe tactique & crosse
    // =========================================================================
    const recGeo = extrudeSideProfile(
      [
        [-0.19, -0.028],
        [0.08, -0.028],
        [0.10, -0.008],
        [0.07, 0.054], // dos incliné du boîtier
        [-0.18, 0.058],
        [-0.195, 0.042]
      ],
      0.058,
      { bevel: 0.005, bevelSegments: 2 }
    );
    registerCamo(addMesh(g, recGeo, mats.gunMetal));
    // Fenêtre d'éjection & culasse chromée
    addBox(g, 0.006, 0.022, 0.085, 0.0275, 0.024, -0.045, mats.chrome);

    // Canon lourd calibre 12 + couronne brise-porte + tube magasin inférieur
    const barrelGeo = latheAlongZ(
      [
        [-0.665, 0.022], // couronne breacher
        [-0.635, 0.021],
        [-0.630, 0.0165],
        [-0.190, 0.0185]
      ],
      16
    );
    addMesh(g, barrelGeo, mats.darkMetal, 0, 0.040, 0);
    addHollowBore(g, 0.014, 0.040, -0.665, mats);

    // Bande de visée ventilée sur le canon
    for (let i = 0; i < 8; i++) {
      addBox(g, 0.009, 0.006, 0.016, 0, 0.059, -0.23 - i * 0.052, mats.darkMetal);
    }
    addBox(g, 0.010, 0.004, 0.43, 0, 0.063, -0.415, mats.darkMetal);

    // Tube magasin sous le canon + bouchon moleté + collier de serrage + lampe tactique
    const magTubeGeo = latheAlongZ(
      [
        [-0.615, 0.016],
        [-0.585, 0.0175], // bouchon moleté
        [-0.580, 0.0145],
        [-0.190, 0.0145]
      ],
      14
    );
    addMesh(g, magTubeGeo, mats.titanium, 0, 0.002, 0);
    addBox(g, 0.036, 0.058, 0.024, 0, 0.020, -0.54, mats.darkMetal); // collier canon/tube
    // Lampe tactique latérale droite
    addCyl(g, 0.013, 0.011, 0.095, 12, 0.030, 0.020, -0.53, mats.darkMetal);
    addCyl(g, 0.011, 0.011, 0.005, 12, 0.030, 0.020, -0.579, mats.amberGlow);

    // Tringles d'action chromées + Pompe rainurée animée
    addCyl(g, 0.0035, 0.0035, 0.24, 8, -0.018, 0.002, -0.30, mats.chrome);
    addCyl(g, 0.0035, 0.0035, 0.24, 8, 0.018, 0.002, -0.30, mats.chrome);

    const pumpGroup = new THREE.Group();
    pumpGroup.position.set(0, -0.002, -0.36);
    const pumpGeo = extrudeSideProfile(
      [
        [-0.105, -0.024],
        [0.105, -0.024],
        [0.112, 0.016],
        [-0.098, 0.016]
      ],
      0.056,
      { bevel: 0.006, bevelSegments: 2 }
    );
    registerCamo(addMesh(pumpGroup, pumpGeo, mats.polymer));
    // Rainures antidérapantes & insert ambre tactique sur la pompe
    for (let i = -3; i <= 3; i++) {
      addBox(pumpGroup, 0.060, 0.028, 0.008, 0, -0.006, i * 0.026, mats.darkMetal);
    }
    addBox(pumpGroup, 0.059, 0.006, 0.16, 0, 0.010, 0, mats.amberGlow);
    g.add(pumpGroup);
    g.userData.pump = pumpGroup;
    g.userData.pumpRestZ = -0.36;

    // Porte-cartouches latéral gauche (4 cartouches cal. 12 rouge & culot laiton)
    addBox(g, 0.008, 0.044, 0.125, -0.031, 0.014, -0.05, mats.polymer);
    for (let i = 0; i < 4; i++) {
      const sz = -0.095 + i * 0.029;
      addCyl(g, 0.0088, 0.0088, 0.042, 10, -0.038, 0.020, sz, mats.shellHull, 0, 0, 0);
      addCyl(g, 0.0094, 0.0094, 0.014, 10, -0.038, -0.004, sz, mats.brass, 0, 0, 0);
    }

    addPicatinnyRail(g, 0.21, 0, 0.062, -0.05, mats);
    addReflexSight(g, 0, 0.067, -0.035, mats, 0xff9d00);

    addTriggerAssembly(g, -0.028, 0.055, mats);
    addErgonomicGrip(g, -0.062, 0.098, 0.036, mats, false);

    // Crosse tactique profilée avec busc appui-joue & sabot amortisseur caoutchouc
    const stockGeo = extrudeSideProfile(
      [
        [0.08, -0.018],
        [0.14, -0.026],
        [0.32, -0.062],
        [0.33, 0.040],
        [0.24, 0.048], // busc appui-joue
        [0.15, 0.036],
        [0.09, 0.044]
      ],
      0.044,
      { bevel: 0.005, bevelSegments: 2 }
    );
    addMesh(g, stockGeo, mats.polymer);
    addBox(g, 0.046, 0.104, 0.022, 0, -0.011, 0.336, mats.rubber, 0.06, 0, 0);

    // Trappe d'alimentation animée lors du rechargement
    const lifter = addBox(g, 0.032, 0.016, 0.11, 0, -0.030, -0.06, mats.chrome);
    g.userData.mag = lifter;
    g.userData.magRestY = -0.030;

    const hands = addTacticalHands(g, mats, [0.004, -0.060, 0.108], [-0.022, -0.026, -0.36], 'rifle', 'pump');
    g.userData.pumpHand = hands.lArm;
    g.userData.pumpHandRestZ = -0.36;

    addMuzzleFlash(g, 0.040, -0.685, 0xffaa33);
    g.userData.hipPos = new THREE.Vector3(0.185, -0.132, -0.47);
    g.userData.adsPos = new THREE.Vector3(0.0, -0.085, -0.32);
  } else if (weaponId === 'ar') {
    // =========================================================================
    // VANGUARD AR-9 — Upper/Lower sculptés, garde-main octogonal M-LOK ajouré,
    // tube emprunt de gaz, boîtier laser PEQ cyan, chargeur courbe PMAG & EOTech
    // =========================================================================
    // Boîtier inférieur (lower) & supérieur (upper) biseautés
    const receiverGeo = extrudeSideProfile(
      [
        [-0.19, -0.038], // puits de chargeur évasé
        [-0.10, -0.034],
        [-0.08, -0.016],
        [0.09, -0.016],
        [0.11, 0.016],
        [0.09, 0.056],
        [-0.19, 0.056]
      ],
      0.056,
      { bevel: 0.0045, bevelSegments: 2 }
    );
    registerCamo(addMesh(g, receiverGeo, mats.gunMetal));

    // Détails AR-15 : déflecteur d'étuis, forward-assist, trappe d'éjection & T-charging handle
    addCyl(g, 0.007, 0.008, 0.032, 8, 0.030, 0.032, 0.072, mats.darkMetal, Math.PI / 2 - 0.25, 0.28, 0);
    addBox(g, 0.014, 0.018, 0.020, 0.031, 0.032, 0.015, mats.darkMetal);
    addBox(g, 0.038, 0.010, 0.022, 0, 0.048, 0.102, mats.darkMetal); // poignée d'armement en T

    // Culasse mobile visible dans la fenêtre d'éjection
    const bolt = addBox(g, 0.012, 0.022, 0.068, 0.026, 0.028, -0.045, mats.chrome);
    g.userData.bolt = bolt;
    g.userData.boltRestZ = -0.045;

    // Garde-main flottant octogonal M-LOK + ouvertures cyan + tube de gaz inox
    const hgGeo = new THREE.CylinderGeometry(0.034, 0.034, 0.30, 8);
    hgGeo.rotateX(Math.PI / 2);
    hgGeo.rotateZ(Math.PI / 8);
    registerCamo(addMesh(g, hgGeo, mats.darkMetal, 0, 0.026, -0.34));
    for (let i = 0; i < 4; i++) {
      addBox(g, 0.066, 0.008, 0.042, 0, 0.026, -0.235 - i * 0.064, mats.cyanGlow);
    }
    // Tube emprunt de gaz visible
    addMesh(g, buildTube([[0, 0.043, -0.45], [0, 0.044, -0.19]], 0.0028, 8, 6), mats.chrome);

    // Module laser tactique latéral droit (PEQ-15)
    const peq = addBox(g, 0.024, 0.020, 0.072, 0.040, 0.032, -0.39, mats.polymer);
    peq.userData.origMat = mats.polymer;
    addCyl(g, 0.004, 0.004, 0.006, 8, 0.042, 0.034, -0.428, mats.cyanGlow);

    // Canon usiné + cache-flamme 3 branches
    const barrelGeo = latheAlongZ(
      [
        [-0.675, 0.0155], // cache-flamme
        [-0.618, 0.0155],
        [-0.614, 0.0105],
        [-0.485, 0.0120],
        [-0.460, 0.0165], // bloc d'emprunt de gaz
        [-0.190, 0.0135]
      ],
      14
    );
    addMesh(g, barrelGeo, mats.darkMetal, 0, 0.026, 0);
    addHollowBore(g, 0.0085, 0.026, -0.675, mats);

    // Rail Picatinny intégral + mires rabattues + Viseur Holographique EOTech cyan
    addPicatinnyRail(g, 0.56, 0, 0.060, -0.19, mats);
    addBox(g, 0.024, 0.010, 0.022, 0, 0.068, -0.46, mats.darkMetal); // mire avant repliée
    addBox(g, 0.024, 0.010, 0.022, 0, 0.068, 0.065, mats.darkMetal); // mire arrière repliée
    addHoloSight(g, 0, 0.065, -0.035, mats, 0x00f0ff);

    // Chargeur courbe 30 coups PMAG avec nervures, fenêtre transparente & balles laiton
    const magGroup = new THREE.Group();
    magGroup.position.set(0, -0.095, -0.145);
    const magGeo = extrudeSideProfile(
      [
        [-0.026, 0.072],
        [0.026, 0.072],
        [0.016, -0.010],
        [-0.006, -0.088],
        [-0.056, -0.078],
        [-0.036, -0.005]
      ],
      0.032,
      { bevel: 0.003, bevelSegments: 2 }
    );
    addMesh(magGroup, magGeo, mats.polymer);
    // Fenêtre témoin de munitions
    addBox(magGroup, 0.034, 0.065, 0.012, 0, -0.012, -0.012, mats.brass, 0.24, 0, 0);
    addBox(magGroup, 0.035, 0.068, 0.014, 0, -0.012, -0.012, mats.opticGlass, 0.24, 0, 0);
    addMesh(magGroup, getCartridgeGeometry('cart_556', 0.85), mats.brass, 0, 0.075, 0);
    g.add(magGroup);
    g.userData.mag = magGroup;
    g.userData.magRestY = -0.095;

    addTriggerAssembly(g, -0.018, 0.005, mats);
    addErgonomicGrip(g, -0.058, 0.054, 0.035, mats, false);

    // Tube de crosse + écrou cranté + Crosse tactique réglable SOPMOD profilée
    addCyl(g, 0.018, 0.018, 0.22, 12, 0, 0.026, 0.20, mats.darkMetal);
    const stockGeo = extrudeSideProfile(
      [
        [0.14, 0.044],
        [0.31, 0.044],
        [0.32, -0.056],
        [0.27, -0.058],
        [0.16, 0.004]
      ],
      0.044,
      {
        bevel: 0.004,
        bevelSegments: 2,
        holes: [[[0.20, 0.014], [0.27, 0.014], [0.27, -0.024]]]
      }
    );
    addMesh(g, stockGeo, mats.polymer);
    addBox(g, 0.046, 0.102, 0.018, 0, -0.006, 0.326, mats.rubber);

    addTacticalHands(g, mats, [0.004, -0.056, 0.066], [-0.028, -0.026, -0.29], 'rifle', 'support');
    addMuzzleFlash(g, 0.026, -0.695, 0x66f7ff);
    g.userData.hipPos = new THREE.Vector3(0.185, -0.132, -0.48);
    g.userData.adsPos = new THREE.Vector3(0.0, -0.086, -0.34);
  } else if (weaponId === 'railgun') {
    // =========================================================================
    // LONGBOW DMR-X — Châssis sniper CNC, double rail magnétique biseauté,
    // 5 bobines cuivre, câbles haute tension, lunette multi-tourelles & bipied
    // =========================================================================
    const chassisGeo = extrudeSideProfile(
      [
        [-0.22, -0.032],
        [-0.08, -0.032],
        [-0.05, -0.016],
        [0.11, -0.016],
        [0.13, 0.054],
        [-0.20, 0.054],
        [-0.225, 0.024]
      ],
      0.060,
      { bevel: 0.005, bevelSegments: 2 }
    );
    registerCamo(addMesh(g, chassisGeo, mats.titanium));

    // Culasse cannelée sniper mobile
    const boltGroup = new THREE.Group();
    boltGroup.position.set(0.028, 0.028, -0.02);
    addCyl(boltGroup, 0.008, 0.008, 0.08, 10, 0, 0, 0, mats.chrome);
    addCyl(boltGroup, 0.0045, 0.0045, 0.028, 8, 0.018, -0.004, 0.02, mats.chrome, 0, 0, 1.35);
    addMesh(boltGroup, new THREE.SphereGeometry(0.0085, 8, 8), mats.darkMetal, 0.032, -0.008, 0.02);
    g.add(boltGroup);
    g.userData.bolt = boltGroup;
    g.userData.boltRestZ = -0.02;

    // Rails magnétiques supérieur et inférieur profilés + cœur plasma
    const topRailGeo = extrudeSideProfile(
      [
        [-0.75, 0.032],
        [-0.21, 0.032],
        [-0.21, 0.054],
        [-0.71, 0.048]
      ],
      0.030,
      { bevel: 0.003, bevelSegments: 2 }
    );
    const botRailGeo = extrudeSideProfile(
      [
        [-0.75, 0.004],
        [-0.21, 0.004],
        [-0.21, -0.018],
        [-0.71, -0.012]
      ],
      0.030,
      { bevel: 0.003, bevelSegments: 2 }
    );
    registerCamo(addMesh(g, topRailGeo, mats.darkMetal));
    registerCamo(addMesh(g, botRailGeo, mats.darkMetal));
    addBox(g, 0.014, 0.018, 0.56, 0, 0.018, -0.47, mats.cyanGlow); // cœur accélérateur

    // 5 Bobines toroïdales cuivre + berceaux titane + câbles haute tension tressés
    for (let i = 0; i < 5; i++) {
      const cz = -0.27 - i * 0.105;
      const coil = new THREE.Mesh(new THREE.TorusGeometry(0.031, 0.0065, 8, 16), mats.copper);
      coil.position.set(0, 0.018, cz);
      g.add(coil);
      addBox(g, 0.052, 0.072, 0.012, 0, 0.018, cz, mats.gunMetal);
    }
    for (const sx of [-0.031, 0.031]) {
      const cableGeo = buildTube(
        [
          [sx, 0.006, -0.18],
          [sx * 1.15, -0.004, -0.34],
          [sx, 0.012, -0.54]
        ],
        0.0042,
        14,
        8
      );
      addMesh(g, cableGeo, mats.cyanGlow);
    }

    // Lunette Sniper Haute Précision (tournée au tour + tourelles + colliers)
    addPicatinnyRail(g, 0.26, 0, 0.058, -0.04, mats);
    addBox(g, 0.032, 0.026, 0.022, 0, 0.072, -0.11, mats.darkMetal); // collier avant
    addBox(g, 0.032, 0.026, 0.022, 0, 0.072, 0.03, mats.darkMetal);  // collier arrière

    const scopeGeo = latheAlongZ(
      [
        [-0.245, 0.029], // pare-soleil objectif 50mm
        [-0.185, 0.029],
        [-0.145, 0.017], // cône objectif
        [0.055, 0.017],  // corps 34mm
        [0.080, 0.023],  // oculaire
        [0.125, 0.024]
      ],
      18
    );
    addMesh(g, scopeGeo, mats.darkMetal, 0, 0.094, 0);
    // Lentilles avant et arrière traitées
    const lensF = new THREE.Mesh(new THREE.CircleGeometry(0.026, 16), mats.opticGlass);
    lensF.position.set(0, 0.094, -0.243);
    const lensB = new THREE.Mesh(new THREE.CircleGeometry(0.021, 16), mats.opticGlass);
    lensB.position.set(0, 0.094, 0.126);
    g.add(lensF, lensB);
    // Tourelles élévation & dérive moletées
    addCyl(g, 0.011, 0.011, 0.018, 12, 0, 0.116, -0.04, mats.gunMetal, 0, 0, 0);
    addCyl(g, 0.010, 0.010, 0.018, 12, 0.022, 0.094, -0.04, mats.gunMetal, 0, 0, Math.PI / 2);

    // Bipied replié à ressorts
    for (const bx of [-0.032, 0.032]) {
      addCyl(g, 0.006, 0.005, 0.19, 8, bx, -0.036, -0.37, mats.chrome);
      addCyl(g, 0.009, 0.009, 0.022, 8, bx, -0.036, -0.47, mats.rubber);
    }

    // Chargeur condensateur haute capacité avec jauges LED
    const magGroup = new THREE.Group();
    magGroup.position.set(0, -0.075, -0.115);
    const magGeo = extrudeSideProfile(
      [
        [-0.036, 0.055],
        [0.036, 0.055],
        [0.032, -0.055],
        [-0.040, -0.048]
      ],
      0.038,
      { bevel: 0.003, bevelSegments: 2 }
    );
    addMesh(magGroup, magGeo, mats.darkMetal);
    for (let l = 0; l < 3; l++) {
      addBox(magGroup, 0.041, 0.006, 0.028, 0, -0.026 + l * 0.018, -0.004, mats.cyanGlow);
    }
    g.add(magGroup);
    g.userData.mag = magGroup;
    g.userData.magRestY = -0.075;

    addTriggerAssembly(g, -0.018, 0.02, mats);
    addErgonomicGrip(g, -0.058, 0.072, 0.036, mats, false);

    // Crosse sniper squelette avec appui-joue surélevé
    const stockGeo = extrudeSideProfile(
      [
        [0.12, 0.038],
        [0.17, 0.054], // busc appui-joue réglable
        [0.27, 0.054],
        [0.34, 0.042],
        [0.34, -0.058],
        [0.29, -0.058],
        [0.14, -0.012]
      ],
      0.044,
      {
        bevel: 0.004,
        bevelSegments: 2,
        holes: [[[0.18, 0.018], [0.28, 0.018], [0.28, -0.025]]]
      }
    );
    addMesh(g, stockGeo, mats.polymer);
    addBox(g, 0.046, 0.104, 0.020, 0, -0.008, 0.348, mats.rubber);

    addTacticalHands(g, mats, [0.004, -0.058, 0.084], [-0.032, -0.030, -0.26], 'rifle', 'support');
    addMuzzleFlash(g, 0.018, -0.76, 0x99ffff);
    g.userData.hipPos = new THREE.Vector3(0.185, -0.135, -0.48);
    g.userData.adsPos = new THREE.Vector3(0.0, -0.094, -0.30);
  } else if (weaponId === 'lmg') {
    // =========================================================================
    // VULCAN MG-88 — Mitrailleuse lourde à bande : capot d'alimentation,
    // manchon perforé, poignée de transport, boîte 75 coups & bande de 8 balles 3D !
    // =========================================================================
    const recGeo = extrudeSideProfile(
      [
        [-0.25, -0.042],
        [0.10, -0.042],
        [0.12, 0.044],
        [0.09, 0.064], // capot supérieur d'alimentation
        [-0.21, 0.064],
        [-0.25, 0.038]
      ],
      0.076,
      { bevel: 0.0055, bevelSegments: 2 }
    );
    registerCamo(addMesh(g, recGeo, mats.gunMetal));
    // Capot articulé supérieur distinct
    const topCoverGeo = extrudeSideProfile(
      [
        [-0.19, 0.050],
        [0.08, 0.050],
        [0.07, 0.070],
        [-0.17, 0.070]
      ],
      0.068,
      { bevel: 0.004, bevelSegments: 2 }
    );
    registerCamo(addMesh(g, topCoverGeo, mats.darkMetal));

    // Poignée de transport inclinée sur la droite
    const carryArm = new THREE.Group();
    carryArm.position.set(0.022, 0.062, -0.21);
    carryArm.rotation.z = -0.62;
    addCyl(carryArm, 0.005, 0.005, 0.055, 8, 0, 0.025, 0, mats.chrome, 0, 0, 0);
    addCyl(carryArm, 0.012, 0.012, 0.085, 10, 0, 0.055, 0.015, mats.polymer);
    g.add(carryArm);

    // Canon lourd cannelé + manchon de refroidissement ajouré + régulateur gaz + frein de bouche
    const shroudGeo = latheAlongZ(
      [
        [-0.47, 0.029],
        [-0.25, 0.031]
      ],
      16
    );
    registerCamo(addMesh(g, shroudGeo, mats.titanium, 0, 0.028, 0));
    for (let i = 0; i < 5; i++) {
      addBox(g, 0.064, 0.010, 0.020, 0, 0.028, -0.28 - i * 0.038, mats.boreBlack);
    }

    const barrelGeo = latheAlongZ(
      [
        [-0.685, 0.022], // frein de bouche lourd
        [-0.625, 0.022],
        [-0.620, 0.0145],
        [-0.465, 0.0175]
      ],
      16
    );
    addMesh(g, barrelGeo, mats.darkMetal, 0, 0.028, 0);
    addHollowBore(g, 0.011, 0.028, -0.685, mats);
    addCyl(g, 0.013, 0.014, 0.24, 10, 0, -0.010, -0.37, mats.darkMetal); // cylindre à gaz

    // Levier d'armement lourd à droite
    const bolt = addBox(g, 0.024, 0.020, 0.048, 0.046, 0.022, -0.05, mats.chrome);
    g.userData.bolt = bolt;
    g.userData.boltRestZ = -0.05;

    addPicatinnyRail(g, 0.22, 0, 0.074, -0.05, mats);
    addHoloSight(g, 0, 0.079, -0.035, mats, 0xfacc15);

    // Caisse tambour latérale 75 coups + Bande souple de 8 cartouches 7.62 laiton/cuivre !
    const magGroup = new THREE.Group();
    magGroup.position.set(-0.022, -0.105, -0.125);
    const drumGeo = extrudeSideProfile(
      [
        [-0.055, 0.055],
        [0.055, 0.055],
        [0.050, -0.058],
        [-0.050, -0.058]
      ],
      0.108,
      { bevel: 0.012, bevelSegments: 2 }
    );
    registerCamo(addMesh(magGroup, drumGeo, mats.darkMetal));

    const cartGeo = getCartridgeGeometry('cart_762', 1.05);
    for (let i = 0; i < 8; i++) {
      const t = i / 7;
      const bx = -0.048 + Math.sin(t * Math.PI * 0.55) * 0.054;
      const by = 0.045 + t * 0.095;
      const cMesh = addMesh(magGroup, cartGeo, mats.brass, bx, by, 0, 0, 0, (1 - t) * 0.35);
      cMesh.rotation.y = 0.05;
      // Maillon acier désintégrable autour de chaque douille
      addCyl(magGroup, 0.0075, 0.0075, 0.016, 8, bx, by, 0.005, mats.darkMetal);
    }
    g.add(magGroup);
    g.userData.mag = magGroup;
    g.userData.magRestY = -0.105;

    addTriggerAssembly(g, -0.042, 0.035, mats);
    addErgonomicGrip(g, -0.076, 0.084, 0.038, mats, false);

    // Crosse lourde avec épaulière repliable
    const stockGeo = extrudeSideProfile(
      [
        [0.10, 0.042],
        [0.31, 0.034],
        [0.32, -0.058],
        [0.26, -0.062],
        [0.10, -0.024]
      ],
      0.050,
      { bevel: 0.005, bevelSegments: 2 }
    );
    addMesh(g, stockGeo, mats.polymer);
    addBox(g, 0.054, 0.105, 0.020, 0, -0.012, 0.328, mats.rubber);

    addTacticalHands(g, mats, [0.004, -0.072, 0.096], [-0.038, -0.036, -0.29], 'rifle', 'support');
    addMuzzleFlash(g, 0.028, -0.71, 0xfacc15);
    g.userData.hipPos = new THREE.Vector3(0.195, -0.138, -0.49);
    g.userData.adsPos = new THREE.Vector3(0.0, -0.100, -0.34);
  } else if (weaponId === 'raygun') {
    // =========================================================================
    // RAY GUN X-935 — Chef-d'œuvre rétro-futuriste atomique : fuselage tourné
    // rouge cerise métallisé, aileron profilé, cadran analogique 115, cellule
    // verte lumineuse, 3 anneaux chromés & mire circulaire spider-sight !
    // =========================================================================
    const raySet = TextureFactory.getBrushedMetalSet('rayRed', 2);
    const rayRedMat = new THREE.MeshStandardMaterial({
      color: 0xffd6d6,
      map: raySet.map,
      bumpMap: raySet.bumpMap,
      bumpScale: 0.004,
      roughness: 0.20,
      metalness: 0.74
    });

    // Fuselage principal galbé en goutte d'eau (LatheGeometry)
    const fuselageGeo = latheAlongZ(
      [
        [-0.23, 0.026],
        [-0.19, 0.046],
        [-0.11, 0.056],
        [-0.01, 0.054],
        [0.06, 0.044],
        [0.095, 0.028],
        [0.105, 0.008]
      ],
      20
    );
    registerCamo(addMesh(g, fuselageGeo, rayRedMat, 0, 0.024, 0));

    // Ouïes de refroidissement latérales chromées + Cadran analogique Élément 115 à l'arrière
    for (let i = 0; i < 3; i++) {
      addBox(g, 0.112, 0.006, 0.026, 0, 0.024 + (i - 1) * 0.013, -0.09 - i * 0.012, mats.chrome);
    }
    const dialMat = new THREE.MeshBasicMaterial({ map: TextureFactory.createRaygunDialTexture() });
    const dialDisk = new THREE.Mesh(new THREE.CircleGeometry(0.022, 16), dialMat);
    dialDisk.position.set(-0.046, 0.032, 0.015);
    dialDisk.rotation.y = -Math.PI / 2 + 0.18;
    g.add(dialDisk);
    const dialRim = new THREE.Mesh(new THREE.TorusGeometry(0.022, 0.0025, 8, 16), mats.chrome);
    dialRim.position.copy(dialDisk.position);
    dialRim.rotation.copy(dialDisk.rotation);
    g.add(dialRim);

    // Aileron dorsal profilé années 50
    const finGeo = extrudeSideProfile(
      [
        [-0.12, 0.052],
        [0.06, 0.042],
        [0.09, 0.096],
        [0.04, 0.102],
        [-0.08, 0.062]
      ],
      0.010,
      { bevel: 0.0025, bevelSegments: 2 }
    );
    registerCamo(addMesh(g, finGeo, rayRedMat, 0, 0.015, 0));

    // Cellule énergétique verte Élément 115 (animée au rechargement)
    const cellGroup = new THREE.Group();
    cellGroup.position.set(0, 0.064, -0.035);
    addCyl(cellGroup, 0.023, 0.023, 0.105, 14, 0, 0, 0, mats.opticGlass);
    addCyl(cellGroup, 0.014, 0.014, 0.098, 12, 0, 0, 0, mats.greenGlow);
    addCyl(cellGroup, 0.025, 0.025, 0.012, 14, 0, 0, -0.052, mats.brass);
    addCyl(cellGroup, 0.025, 0.025, 0.012, 14, 0, 0, 0.052, mats.brass);
    g.add(cellGroup);
    g.userData.mag = cellGroup;
    g.userData.magRestY = 0.064;

    // Cône émetteur chromé + 3 anneaux paraboliques + pointe aiguille atomique
    const coneGeo = latheAlongZ(
      [
        [-0.45, 0.007],
        [-0.36, 0.016],
        [-0.23, 0.032]
      ],
      16
    );
    addMesh(g, coneGeo, mats.chrome, 0, 0.024, 0);
    for (let i = 0; i < 3; i++) {
      const r = 0.048 - i * 0.008;
      const ring = new THREE.Mesh(new THREE.TorusGeometry(r, 0.0055, 10, 20), mats.chrome);
      ring.position.set(0, 0.024, -0.26 - i * 0.062);
      g.add(ring);
    }
    addCyl(g, 0.003, 0.012, 0.055, 12, 0, 0.024, -0.465, mats.greenGlow);
    addMesh(g, new THREE.SphereGeometry(0.008, 10, 10), mats.greenGlow, 0, 0.024, -0.492);

    // Mire annulaire spider-sight avec croix & bille verte centrale
    const sightGroup = new THREE.Group();
    sightGroup.position.set(0, 0.090, -0.175);
    addMesh(sightGroup, new THREE.TorusGeometry(0.019, 0.0028, 8, 18), mats.chrome);
    addBox(sightGroup, 0.036, 0.0016, 0.0016, 0, 0, 0, mats.chrome);
    addBox(sightGroup, 0.0016, 0.036, 0.0016, 0, 0, 0, mats.chrome);
    addCyl(sightGroup, 0.003, 0.004, 0.022, 8, 0, -0.026, 0, mats.chrome, 0, 0, 0);
    addMesh(sightGroup, new THREE.SphereGeometry(0.0028, 8, 8), mats.greenGlow);
    g.add(sightGroup);

    addTriggerAssembly(g, -0.018, -0.005, mats);
    addErgonomicGrip(g, -0.058, 0.036, 0.034, mats, false);
    addMesh(g, new THREE.SphereGeometry(0.020, 12, 10), mats.chrome, 0, -0.112, 0.062); // pommeau chromé

    addTacticalHands(g, mats, [0.004, -0.055, 0.048], [-0.030, -0.052, 0.022], 'pistol', 'support');
    addMuzzleFlash(g, 0.024, -0.505, 0x22ff55);
    g.userData.hipPos = new THREE.Vector3(0.175, -0.118, -0.43);
    g.userData.adsPos = new THREE.Vector3(0.0, -0.090, -0.29);
  } else {
    // =========================================================================
    // CANON HELIOS Ω (PLASMA) — Châssis titane/carbone futuriste, chambre à
    // double hélice énergétique, fourches magnétiques flottantes & bobines Tesla
    // =========================================================================
    const bodyGeo = extrudeSideProfile(
      [
        [-0.18, -0.038],
        [0.12, -0.038],
        [0.16, 0.012],
        [0.12, 0.068],
        [-0.14, 0.068],
        [-0.19, 0.036]
      ],
      0.084,
      { bevel: 0.007, bevelSegments: 2 }
    );
    registerCamo(addMesh(g, bodyGeo, mats.titanium));

    // Ailettes de radiateur thermique à l'arrière
    for (let i = 0; i < 4; i++) {
      addBox(g, 0.088, 0.062, 0.007, 0, 0.022, 0.05 + i * 0.020, mats.darkMetal, -0.18, 0, 0);
    }

    // Chambre de confinement plasma translucide + double hélice énergétique (animée au rechargement)
    const coreGroup = new THREE.Group();
    coreGroup.position.set(0, 0.024, -0.29);
    addCyl(coreGroup, 0.034, 0.034, 0.34, 16, 0, 0, 0, mats.opticGlass);
    addCyl(coreGroup, 0.017, 0.017, 0.34, 12, 0, 0, 0, mats.purpleGlow);

    for (const phaseOffset of [0, Math.PI]) {
      const helixPts = [];
      for (let s = 0; s <= 18; s++) {
        const t = s / 18;
        const a = t * Math.PI * 4 + phaseOffset;
        helixPts.push([Math.cos(a) * 0.025, Math.sin(a) * 0.025, -0.16 + t * 0.32]);
      }
      addMesh(coreGroup, buildTube(helixPts, 0.0035, 24, 6), mats.cyanGlow);
    }
    g.add(coreGroup);
    g.userData.mag = coreGroup;
    g.userData.magRestY = 0.024;

    // Fourches magnétiques latérales effilées + électrodes Tesla
    const forkGeo = extrudeSideProfile(
      [
        [-0.56, 0.012],
        [-0.17, 0.002],
        [-0.17, 0.046],
        [-0.52, 0.036]
      ],
      0.022,
      { bevel: 0.003, bevelSegments: 2 }
    );
    registerCamo(addMesh(g, forkGeo, mats.darkMetal, -0.056, 0, 0));
    registerCamo(addMesh(g, forkGeo, mats.darkMetal, 0.056, 0, 0));

    for (let i = 0; i < 4; i++) {
      const tz = -0.25 - i * 0.082;
      addCyl(g, 0.009, 0.009, 0.044, 10, -0.045, 0.024, tz, mats.cyanGlow, 0, 0, Math.PI / 2);
      addCyl(g, 0.009, 0.009, 0.044, 10, 0.045, 0.024, tz, mats.cyanGlow, 0, 0, Math.PI / 2);
    }

    addPicatinnyRail(g, 0.22, 0, 0.073, -0.04, mats);
    addHoloSight(g, 0, 0.078, -0.035, mats, 0xd8b4fe);

    addTriggerAssembly(g, -0.038, 0.03, mats);
    addErgonomicGrip(g, -0.074, 0.078, 0.038, mats, false);

    const stockGeo = extrudeSideProfile(
      [
        [0.12, 0.048],
        [0.30, 0.038],
        [0.31, -0.056],
        [0.25, -0.058],
        [0.12, -0.020]
      ],
      0.048,
      { bevel: 0.005, bevelSegments: 2 }
    );
    addMesh(g, stockGeo, mats.polymer);
    addBox(g, 0.050, 0.098, 0.018, 0, -0.010, 0.318, mats.rubber);

    addTacticalHands(g, mats, [0.004, -0.070, 0.090], [-0.042, -0.034, -0.26], 'rifle', 'support');
    addMuzzleFlash(g, 0.024, -0.575, 0xd8b4fe);
    g.userData.hipPos = new THREE.Vector3(0.185, -0.136, -0.47);
    g.userData.adsPos = new THREE.Vector3(0.0, -0.099, -0.33);
  }

  g.userData.camoMeshes = camoMeshes;
  g.userData.weaponId = weaponId;
  return g;
}

export function applyPackAPunchStyle(modelGroup, isPap) {
  if (!modelGroup) return;
  const camoMeshes = modelGroup.userData.camoMeshes || [];
  const metalBump = TextureFactory.getBrushedMetalSet('titanium', 2).bumpMap;
  const papMat = isPap
    ? new THREE.MeshStandardMaterial({
        map: getPapTex(),
        emissiveMap: getPapTex(),
        emissive: 0xa855f7,
        emissiveIntensity: 0.85,
        bumpMap: metalBump,
        bumpScale: 0.004,
        roughness: 0.18,
        metalness: 0.90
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

  // Lame tactique Bowie / KA-BAR biseautée à pointe clip-point + gouttière (fuller) & dents dorsales
  const bladeGeo = extrudeSideProfile(
    [
      [-0.295, 0.006], // pointe acérée
      [-0.215, 0.026], // clip-point
      [-0.045, 0.024], // dos de lame
      [-0.045, -0.010],
      [-0.195, -0.011], // tranchant
      [-0.255, -0.004]
    ],
    0.0055,
    { bevel: 0.0018, bevelSegments: 2 }
  );
  addMesh(g, bladeGeo, mats.chrome);
  // Gouttière centrale sombre (blood groove)
  addBox(g, 0.0065, 0.006, 0.13, 0, 0.011, -0.13, mats.darkMetal);
  // Dents scie sur le dos près de la garde
  for (let i = 0; i < 5; i++) {
    addBox(g, 0.005, 0.006, 0.005, 0, 0.026, -0.056 - i * 0.010, mats.chrome, 0.6, 0, 0);
  }

  // Garde profilée + manche Kraton rainuré ovale + pommeau brise-vitre
  const guardGeo = extrudeSideProfile(
    [
      [-0.046, 0.036],
      [-0.034, 0.036],
      [-0.032, -0.032],
      [-0.046, -0.030]
    ],
    0.022,
    { bevel: 0.0025, bevelSegments: 1 }
  );
  addMesh(g, guardGeo, mats.darkMetal);

  const handleGeo = latheAlongZ(
    [
      [-0.034, 0.015],
      [-0.010, 0.018],
      [0.040, 0.019],
      [0.078, 0.016],
      [0.092, 0.019]
    ],
    14
  );
  const handle = addMesh(g, handleGeo, mats.polymer, 0, 0.004, 0);
  handle.scale.set(0.76, 1.08, 1.0);
  for (let i = 0; i < 5; i++) {
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.0165, 0.0018, 6, 14), mats.darkMetal);
    ring.scale.set(0.76, 1.08, 1.0);
    ring.position.set(0, 0.004, -0.016 + i * 0.022);
    g.add(ring);
  }
  addCyl(g, 0.012, 0.016, 0.016, 10, 0, 0.004, 0.098, mats.gunMetal);

  addTacticalHands(g, mats, [0.005, -0.008, 0.038], null, 'knife');
  g.position.set(0.24, -0.22, -0.35);
  return g;
}

export function buildFragGrenadeMesh() {
  const g = new THREE.Group();
  const dkSet = TextureFactory.getBrushedMetalSet('darkSteel', 2);
  const bodyMat = new THREE.MeshStandardMaterial({
    color: 0x3b5234,
    bumpMap: dkSet.bumpMap,
    bumpScale: 0.01,
    roughness: 0.55,
    metalness: 0.35
  });
  const metalMat = new THREE.MeshStandardMaterial({ color: 0x94a3b8, roughness: 0.3, metalness: 0.85 });
  const ledMat = new THREE.MeshStandardMaterial({ color: 0xff3333, emissive: 0xef4444, emissiveIntensity: 2.2 });

  const body = new THREE.Mesh(new THREE.SphereGeometry(0.13, 14, 12), bodyMat);
  body.scale.set(1, 1.24, 1);
  g.add(body);

  // Anneaux de fragmentation quadrillés
  for (const ry of [-0.06, 0, 0.06]) {
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.126 * Math.sqrt(1 - ry * ry * 14), 0.009, 6, 16), bodyMat);
    ring.rotation.x = Math.PI / 2;
    ring.position.y = ry;
    g.add(ring);
  }

  // Bouchon allumeur, cuillère & LED thermique
  const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.045, 0.055, 10), metalMat);
  neck.position.y = 0.17;
  const spoon = new THREE.Mesh(new THREE.BoxGeometry(0.026, 0.17, 0.014), metalMat);
  spoon.position.set(0.055, 0.095, 0);
  spoon.rotation.z = -0.25;
  const led = new THREE.Mesh(new THREE.SphereGeometry(0.022, 8, 8), ledMat);
  led.position.y = 0.205;
  g.add(neck, spoon, led);

  return g;
}

export function buildWorldWeaponMesh(weaponId, isPap = false) {
  const m = buildWeaponViewmodel(weaponId, '#00f0ff');
  const toRemove = [];
  for (const ch of m.children) {
    if (ch.userData?.isFirstPersonArm) {
      toRemove.push(ch);
    }
  }
  for (const r of toRemove) m.remove(r);
  if (isPap) applyPackAPunchStyle(m, true);
  m.scale.setScalar(1.85);
  return m;
}
