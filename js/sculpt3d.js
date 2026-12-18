import * as THREE from 'three';

const SculptCache = new Map();

/**
 * Projette des coordonnées UV tri-planaires (box projection) propres sur n'importe quel BufferGeometry
 * afin que les textures métal brossé, polymère, bois et Pack-a-Punch s'appliquent sans étirement.
 */
export function applyBoxUVs(geo, uvScale = 3.2) {
  geo.computeVertexNormals();
  const pos = geo.attributes.position;
  const norm = geo.attributes.normal;
  const uvs = new Float32Array(pos.count * 2);

  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const nx = Math.abs(norm.getX(i));
    const ny = Math.abs(norm.getY(i));
    const nz = Math.abs(norm.getZ(i));

    let u = 0;
    let v = 0;
    if (nx >= ny && nx >= nz) {
      u = z * uvScale;
      v = y * uvScale;
    } else if (ny >= nx && ny >= nz) {
      u = x * uvScale;
      v = z * uvScale;
    } else {
      u = x * uvScale;
      v = y * uvScale;
    }
    uvs[i * 2] = u;
    uvs[i * 2 + 1] = v;
  }
  geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  return geo;
}

/**
 * Extrude un profil 2D défini dans le plan latéral (z, y) sur une épaisseur X centrée,
 * avec chanfreins (bevel) réalistes et UVs propres.
 * Rappel repère jeu : -Z = avant (canon), +Z = arrière (crosse), +Y = haut, ±X = gauche/droite.
 */
export function extrudeSideProfile(ptsZY, widthX, opts = {}) {
  const {
    bevel = Math.min(widthX * 0.22, 0.0045),
    bevelSegments = 2,
    curveSegments = 8,
    uvScale = 4.0,
    holes = null
  } = opts;

  const shape = new THREE.Shape();
  ptsZY.forEach(([z, y], idx) => {
    if (idx === 0) shape.moveTo(z, y);
    else shape.lineTo(z, y);
  });
  shape.closePath();

  if (holes) {
    for (const hPts of holes) {
      const path = new THREE.Path();
      hPts.forEach(([z, y], idx) => {
        if (idx === 0) path.moveTo(z, y);
        else path.lineTo(z, y);
      });
      path.closePath();
      shape.holes.push(path);
    }
  }

  const bev = bevel > 0.0002 ? bevel : 0;
  const innerDepth = Math.max(0.001, widthX - bev * 2);
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: innerDepth,
    bevelEnabled: bev > 0,
    bevelThickness: bev,
    bevelSize: bev,
    bevelSegments,
    curveSegments
  });

  geo.translate(0, 0, -innerDepth / 2);
  geo.rotateY(-Math.PI / 2);
  return applyBoxUVs(geo, uvScale);
}

/**
 * Génère une pièce tournée au tour (canon étagé, frein de bouche, lunette, fuselage Ray Gun, douille)
 * orientée le long de l'axe Z (points [[z0, r0], [z1, r1], ...]).
 */
export function latheAlongZ(profileZR, segments = 16, uvScale = 3.5) {
  // Pour que les normales pointent vers l'extérieur après rotateX(-PI/2), y_local = -z doit être croissant
  const sorted = [...profileZR].map(([z, r], idx) => ({ yLocal: -z, r: Math.max(0.0001, r), idx }));
  if (sorted.length >= 2 && sorted[0].yLocal > sorted[sorted.length - 1].yLocal) {
    sorted.reverse();
  }
  const pts = sorted.map((p) => new THREE.Vector2(p.r, p.yLocal));
  const geo = new THREE.LatheGeometry(pts, segments);
  geo.rotateX(-Math.PI / 2);
  geo.computeVertexNormals();
  return applyBoxUVs(geo, uvScale);
}

/**
 * Génère un câble, tuyau de gaz, crosse tubulaire ou durite courbe en 3D.
 */
export function buildTube(points3D, radius, tubularSegments = 16, radialSegments = 8, closed = false) {
  const vecs = points3D.map((p) => (p.isVector3 ? p : new THREE.Vector3(p[0], p[1], p[2])));
  const curve = new THREE.CatmullRomCurve3(vecs, closed);
  return new THREE.TubeGeometry(curve, tubularSegments, radius, radialSegments, closed);
}

/**
 * Sculpte un crâne humanoïde / zombie 3D réaliste (arcade sourcilière, orbites creusées,
 * pommettes, joues émaciées, arête nasale, tempes et mâchoire supérieure).
 */
export function sculptHumanoidHead(cacheKey = 'zombie_head', opts = {}) {
  if (SculptCache.has(cacheKey)) return SculptCache.get(cacheKey);
  const {
    radius = 0.175,
    gaunt = 1.0, // 1.0 = zombie émacié, 0.25 = humain
    browProminence = 1.0
  } = opts;

  const geo = new THREE.SphereGeometry(radius, 22, 18);
  const pos = geo.attributes.position;

  for (let i = 0; i < pos.count; i++) {
    let x = pos.getX(i);
    let y = pos.getY(i);
    let z = pos.getZ(i);

    const nx = x / radius;
    const ny = y / radius;
    const nz = z / radius;

    // Allongement crânien antéro-postérieur et hauteur
    y *= 1.12;
    z *= 1.06;

    // Affinement des tempes et du bas du visage
    if (ny < 0.15) {
      const jawTaper = 0.74 + 0.26 * Math.max(0, (ny + 0.85) / 1.0);
      x *= jawTaper;
      if (ny < -0.55) {
        // Base plate sous le maxillaire (pour accueillir la mâchoire articulée)
        y *= 0.84;
        z *= 0.88;
      }
    } else {
      x *= 0.94;
    }

    // Face avant (-Z) : sculpture anatomique
    if (nz < -0.25) {
      const frontWeight = Math.min(1, (-nz - 0.25) / 0.65);

      // Arcade sourcilière saillante
      const browBand = Math.exp(-Math.pow((ny - 0.18) / 0.13, 2)) * Math.exp(-Math.pow(nx / 0.62, 2));
      z -= radius * 0.16 * browProminence * browBand * frontWeight;

      // Orbites oculaires profondes
      const eyeDistL = Math.hypot((nx + 0.36) / 0.22, (ny - 0.04) / 0.18);
      const eyeDistR = Math.hypot((nx - 0.36) / 0.22, (ny - 0.04) / 0.18);
      const socket = Math.exp(-eyeDistL * eyeDistL) + Math.exp(-eyeDistR * eyeDistR);
      z += radius * 0.21 * socket * frontWeight;

      // Arête nasale / cavité nasale
      const noseBridge = Math.exp(-Math.pow(nx / 0.13, 2)) * Math.exp(-Math.pow((ny + 0.08) / 0.20, 2));
      z -= radius * (gaunt > 0.6 ? 0.09 : 0.15) * noseBridge * frontWeight;

      // Pommettes saillantes + joues creusées sous-malaires
      const cheekBone = (Math.exp(-Math.pow((Math.abs(nx) - 0.52) / 0.18, 2))) * Math.exp(-Math.pow((ny + 0.10) / 0.16, 2));
      x += Math.sign(nx) * radius * 0.08 * cheekBone;
      z -= radius * 0.06 * cheekBone * frontWeight;

      const hollowCheek = (Math.exp(-Math.pow((Math.abs(nx) - 0.45) / 0.20, 2))) * Math.exp(-Math.pow((ny + 0.38) / 0.19, 2));
      x -= Math.sign(nx) * radius * 0.14 * gaunt * hollowCheek;
      z += radius * 0.10 * gaunt * hollowCheek * frontWeight;
    }

    // Nuque & occiput sculptés (+Z)
    if (nz > 0.3 && ny < -0.1) {
      z -= radius * 0.14 * Math.min(1, (-ny - 0.1) * 1.4);
    }

    pos.setXYZ(i, x, y, z);
  }

  geo.computeVertexNormals();
  SculptCache.set(cacheKey, geo);
  return geo;
}

/**
 * Sculpte une mâchoire inférieure en U (mandibule) avec menton.
 */
export function sculptMandibleGeo(cacheKey = 'mandible_std', scale = 1) {
  if (SculptCache.has(cacheKey)) return SculptCache.get(cacheKey);
  const curve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-0.095 * scale, 0.02 * scale, 0.02 * scale),
    new THREE.Vector3(-0.075 * scale, -0.025 * scale, -0.075 * scale),
    new THREE.Vector3(0, -0.035 * scale, -0.125 * scale),
    new THREE.Vector3(0.075 * scale, -0.025 * scale, -0.075 * scale),
    new THREE.Vector3(0.095 * scale, 0.02 * scale, 0.02 * scale)
  ]);
  const geo = new THREE.TubeGeometry(curve, 14, 0.034 * scale, 8, false);
  applyBoxUVs(geo, 4.0);
  SculptCache.set(cacheKey, geo);
  return geo;
}

/**
 * Sculpte un torse anatomique multi-anneaux (taille, cage thoracique, pectoraux, dorsaux, épaules, voûte).
 * L'origine est en bas du torse (y = 0 -> taille/ceinture, y = height -> base du cou).
 */
export function sculptAnatomicalTorso(cacheKey = 'torso_std', opts = {}) {
  if (SculptCache.has(cacheKey)) return SculptCache.get(cacheKey);
  const {
    height = 0.64,
    waistW = 0.185,
    chestW = 0.275,
    waistD = 0.125,
    chestD = 0.175,
    hunch = 0.045,
    muscle = 1.0
  } = opts;

  const radSegs = 22;
  const hSegs = 12;
  const geo = new THREE.CylinderGeometry(1, 1, height, radSegs, hSegs, false);
  geo.translate(0, height / 2, 0);

  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const vx = pos.getX(i);
    const vy = pos.getY(i);
    const vz = pos.getZ(i);

    const t = Math.max(0, Math.min(1, vy / height));
    const rOrig = Math.hypot(vx, vz);
    const theta = Math.atan2(vx, -vz); // 0 = face (-Z), PI = dos (+Z), ±PI/2 = flancs

    // Profil anatomique vertical (taille -> côtes/pectoraux -> trapèzes/cou)
    let wProfile;
    let dProfile;
    if (t < 0.18) {
      const k = t / 0.18;
      wProfile = waistW * (1.04 - 0.04 * k);
      dProfile = waistD * (1.05 - 0.05 * k);
    } else if (t < 0.76) {
      const k = Math.sin(((t - 0.18) / 0.58) * (Math.PI * 0.5));
      wProfile = waistW + (chestW - waistW) * k;
      dProfile = waistD + (chestD - waistD) * k;
    } else {
      const k = (t - 0.76) / 0.24;
      const smooth = k * k * (3 - 2 * k);
      wProfile = chestW * (1 - 0.58 * smooth);
      dProfile = chestD * (1 - 0.46 * smooth);
    }

    // Relief anatomique des pectoraux, sillon sternal et colonne vertébrale
    const pecBand = Math.exp(-Math.pow((t - 0.66) / 0.18, 2));
    const frontPec = Math.max(0, Math.cos(theta)) * Math.sin(Math.abs(theta) * 2.2) * 0.022 * muscle * pecBand;
    const spineGroove = Math.pow(Math.max(0, -Math.cos(theta)), 4) * -0.016 * pecBand;
    const latFlare = Math.pow(Math.abs(Math.sin(theta)), 2) * 0.018 * muscle * pecBand;

    const scaleR = rOrig > 0.0001 ? rOrig : 0;
    const nx = rOrig > 0.0001 ? vx / rOrig : 0;
    const nz = rOrig > 0.0001 ? vz / rOrig : 0;

    const finalX = nx * scaleR * (wProfile + latFlare);
    let finalZ = nz * scaleR * (dProfile + frontPec + spineGroove);

    // Voûte dorsale naturelle / posture zombie
    const hunchOffset = -Math.sin(t * Math.PI * 0.85) * hunch;
    finalZ += hunchOffset;

    pos.setXYZ(i, finalX, vy, finalZ);
  }

  applyBoxUVs(geo, 2.4);
  SculptCache.set(cacheKey, geo);
  return geo;
}

/**
 * Sculpte un bassin / hanches organiques reliant sans coupure les jambes et le torse.
 */
export function sculptPelvisGeo(cacheKey = 'pelvis_std', scale = 1) {
  if (SculptCache.has(cacheKey)) return SculptCache.get(cacheKey);
  const geo = new THREE.SphereGeometry(0.18 * scale, 16, 12);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    let x = pos.getX(i) * 1.26;
    let y = pos.getY(i) * 0.78;
    let z = pos.getZ(i) * 0.86;
    if (y < 0) x *= 0.88;
    pos.setXYZ(i, x, y, z);
  }
  applyBoxUVs(geo, 2.6);
  SculptCache.set(cacheKey, geo);
  return geo;
}

/**
 * Sculpte un segment de membre organique (biceps, avant-bras, cuisse, mollet) avec galbe musculaire
 * et extrémités arrondies en rotule (zéro espace vide aux articulations coude/genou/épaule !).
 * Pivot en y = 0 (articulation haute) jusqu'à y = -length (articulation basse).
 */
export function sculptMuscularLimb(cacheKey, length, rTop, rMid, rBot, bulgeT = 0.42, zFlatten = 1.04) {
  if (SculptCache.has(cacheKey)) return SculptCache.get(cacheKey);

  // Profil tourné avec calottes hémisphériques aux deux extrémités pour des jointures invisibles
  const steps = 12;
  const pts = [];
  // Calotte basse (autour de y = -length - rBot*0.45 -> y = -length)
  for (let c = 0; c <= 3; c++) {
    const a = (c / 3) * (Math.PI / 2);
    const y = -length - Math.cos(a) * (rBot * 0.55);
    const r = Math.max(0.002, Math.sin(a) * rBot);
    pts.push(new THREE.Vector2(r, y));
  }
  // Corps musculaire galbé
  for (let i = 1; i < steps; i++) {
    const t = 1 - i / steps; // t=1 en bas, t=0 en haut
    let baseR;
    if (t < bulgeT) {
      const k = t / bulgeT;
      baseR = rTop + (rMid - rTop) * Math.sin(k * Math.PI * 0.5);
    } else {
      const k = (t - bulgeT) / (1 - bulgeT);
      baseR = rMid + (rBot - rMid) * (k * k * (3 - 2 * k));
    }
    pts.push(new THREE.Vector2(baseR, -t * length));
  }
  // Calotte haute (rotule d'articulation centrée en y = 0)
  for (let c = 0; c <= 3; c++) {
    const a = (c / 3) * (Math.PI / 2);
    const y = Math.sin(a) * (rTop * 0.72);
    const r = Math.max(0.002, Math.cos(a) * rTop);
    pts.push(new THREE.Vector2(r, y));
  }

  const geo = new THREE.LatheGeometry(pts, 14);
  if (zFlatten !== 1.0) {
    geo.scale(0.96, 1, zFlatten);
  }
  applyBoxUVs(geo, 3.0);
  SculptCache.set(cacheKey, geo);
  return geo;
}

/**
 * Sculpte une botte de combat 3D détaillée (tige, contrefort talon, coup-de-pied courbé, coque avant et semelle crantée).
 * Origine à la cheville (y = 0), semelle au sol à y = -0.15 * scale.
 */
export function sculptCombatBoot(cacheKey = 'boot_std', scale = 1) {
  if (SculptCache.has(cacheKey)) return SculptCache.get(cacheKey);
  const s = scale;
  const pts = [
    [-0.06 * s, 0.02 * s],   // haut devant cheville
    [-0.08 * s, -0.05 * s],  // coup de pied
    [-0.17 * s, -0.08 * s],  // dessus coque orteils
    [-0.20 * s, -0.115 * s], // bout arrondi
    [-0.19 * s, -0.15 * s],  // avant semelle
    [-0.05 * s, -0.15 * s],  // plante avant
    [-0.03 * s, -0.135 * s], // arche semelle
    [0.02 * s, -0.15 * s],   // talon avant
    [0.095 * s, -0.15 * s],  // talon arrière
    [0.10 * s, -0.07 * s],   // contrefort talon
    [0.075 * s, 0.02 * s]    // haut arrière cheville
  ];
  const geo = extrudeSideProfile(pts, 0.125 * s, {
    bevel: 0.018 * s,
    bevelSegments: 2,
    uvScale: 3.5
  });
  SculptCache.set(cacheKey, geo);
  return geo;
}

/**
 * Sculpte le corps musclé d'un prédateur quadrupède (Chien de l'Enfer : poitrail profond, taille levrettée, hanches puissantes).
 */
export function sculptQuadrupedBody(cacheKey = 'hellhound_body') {
  if (SculptCache.has(cacheKey)) return SculptCache.get(cacheKey);
  // Orienté le long de Z : -0.46 (poitrail) à +0.44 (croupe)
  const profile = [
    [-0.48, 0.04],
    [-0.43, 0.17],
    [-0.26, 0.235], // cage thoracique profonde
    [-0.06, 0.21],
    [0.14, 0.155],  // taille fine athlétique
    [0.32, 0.185],  // musculature arrière-train
    [0.44, 0.12],
    [0.48, 0.03]
  ];
  const geo = latheAlongZ(profile, 18, 2.5);
  // Étirer verticalement le poitrail et galber le dos
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    let x = pos.getX(i) * 0.84;
    let y = pos.getY(i) * 1.12;
    const z = pos.getZ(i);
    // Poitrail tombant à l'avant, ventre relevé à l'arrière
    const arch = Math.sin(((z + 0.48) / 0.96) * Math.PI) * 0.045;
    if (z > 0.05 && y < 0) y *= 0.72;
    y += arch;
    pos.setXYZ(i, x, y, z);
  }
  applyBoxUVs(geo, 2.6);
  SculptCache.set(cacheKey, geo);
  return geo;
}

/**
 * Sculpte un crâne de loup / molosse infernal (front, arcades, museau allongé).
 */
export function sculptCanineSkull(cacheKey = 'hellhound_skull') {
  if (SculptCache.has(cacheKey)) return SculptCache.get(cacheKey);
  const profile = [
    [-0.38, 0.025],
    [-0.35, 0.062], // truffe / bout du museau
    [-0.20, 0.078], // chanfrein
    [-0.12, 0.135], // stop frontal & arcades
    [0.02, 0.155],  // boîte crânienne
    [0.13, 0.115],
    [0.18, 0.04]
  ];
  const geo = latheAlongZ(profile, 16, 3.0);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    let x = pos.getX(i);
    let y = pos.getY(i);
    const z = pos.getZ(i);
    if (z < -0.15) {
      y *= 0.82;
      if (y < 0) y *= 0.55; // dessous plat pour la mâchoire inférieure
    } else {
      x *= 1.08;
      y *= 0.92;
    }
    pos.setXYZ(i, x, y, z);
  }
  applyBoxUVs(geo, 3.0);
  SculptCache.set(cacheKey, geo);
  return geo;
}

/**
 * Construit une main gantée tactique articulée à 5 doigts en 3D (paume profilée, coque carbone phalanges,
 * pouce + 4 doigts à 2 segments courbés selon la prise : 'pistol', 'rifle', 'support', 'pump', 'knife').
 * side : +1 = main droite, -1 = main gauche.
 */
export function buildTacticalHandMesh(mats, side = 1, pose = 'rifle', scale = 1) {
  const hand = new THREE.Group();
  const s = scale;

  // Paume ergonomique biseautée
  const palmGeo = SculptCache.get('hand_palm') || (() => {
    const g = extrudeSideProfile(
      [
        [-0.044, 0.022],
        [0.036, 0.024],
        [0.044, -0.018],
        [-0.038, -0.022]
      ],
      0.032,
      { bevel: 0.007, bevelSegments: 2, uvScale: 5.0 }
    );
    SculptCache.set('hand_palm', g);
    return g;
  })();
  const palm = new THREE.Mesh(palmGeo, mats.glove);
  hand.add(palm);

  // Coque de protection métacarpienne carbone + liseré lumineux d'équipe
  const knuckleGeo = SculptCache.get('hand_knuckle') || (() => {
    const g = extrudeSideProfile(
      [
        [-0.036, 0.026],
        [-0.008, 0.029],
        [-0.004, 0.016],
        [-0.038, 0.014]
      ],
      0.035,
      { bevel: 0.003, bevelSegments: 1, uvScale: 6.0 }
    );
    SculptCache.set('hand_knuckle', g);
    return g;
  })();
  const knuckle = new THREE.Mesh(knuckleGeo, mats.darkMetal);
  knuckle.position.x = side * 0.004;
  hand.add(knuckle);

  const stripGeo = SculptCache.get('hand_strip') || (() => {
    const g = new THREE.CapsuleGeometry(0.0045, 0.034, 4, 8);
    g.rotateX(Math.PI / 2);
    SculptCache.set('hand_strip', g);
    return g;
  })();
  const strip = new THREE.Mesh(stripGeo, mats.gloveStrip);
  strip.position.set(side * 0.015, 0.015, 0.004);
  strip.userData.isGloveAccent = true;
  hand.add(strip);

  // Géométries partagées des phalanges
  const phalanx1Geo = SculptCache.get('finger_p1') || (() => {
    const g = new THREE.CapsuleGeometry(0.0068, 0.020, 4, 8);
    g.translate(0, -0.012, 0);
    SculptCache.set('finger_p1', g);
    return g;
  })();
  const phalanx2Geo = SculptCache.get('finger_p2') || (() => {
    const g = new THREE.CapsuleGeometry(0.0058, 0.017, 4, 8);
    g.translate(0, -0.010, 0);
    SculptCache.set('finger_p2', g);
    return g;
  })();

  // 4 doigts (index, majeur, annulaire, auriculaire)
  const fingerZ = [-0.033, -0.018, -0.003, 0.012];
  const fingerLen = [0.96, 1.05, 0.98, 0.84];

  for (let f = 0; f < 4; f++) {
    const fRoot = new THREE.Group();
    fRoot.position.set(-side * 0.012, -0.014, fingerZ[f]);
    fRoot.scale.setScalar(fingerLen[f]);

    const p1 = new THREE.Mesh(phalanx1Geo, mats.glove);
    const p2Group = new THREE.Group();
    p2Group.position.set(0, -0.023, 0);
    const p2 = new THREE.Mesh(phalanx2Geo, mats.darkMetal);
    p2Group.add(p2);
    fRoot.add(p1, p2Group);

    if (pose === 'support') {
      // Main gauche en berceau (C-clamp / garde-main)
      fRoot.rotation.set(0.25, 0, side * 1.15);
      p2Group.rotation.z = side * 1.05;
    } else if (pose === 'pump') {
      fRoot.rotation.set(0.1, 0, side * 1.3);
      p2Group.rotation.z = side * 1.2;
    } else if (f === 0 && (pose === 'rifle' || pose === 'pistol')) {
      // Index tendu et recourbé sur la détente !
      fRoot.position.set(-side * 0.008, 0.004, -0.038);
      fRoot.rotation.set(1.22, -side * 0.18, side * 0.35);
      p2Group.rotation.z = side * 0.95;
    } else {
      // Majeur, annulaire, auriculaire refermés autour de la poignée pistolet
      fRoot.rotation.set(0.18, 0, -side * 1.25);
      p2Group.rotation.z = -side * 1.15;
    }

    hand.add(fRoot);
  }

  // Pouce articulé
  const thumbRoot = new THREE.Group();
  thumbRoot.position.set(-side * 0.010, 0.018, -0.012);
  const tp1 = new THREE.Mesh(phalanx1Geo, mats.glove);
  const tp2 = new THREE.Mesh(phalanx2Geo, mats.glove);
  tp2.position.set(0, -0.020, 0);
  tp2.rotation.x = 0.55;
  thumbRoot.add(tp1, tp2);

  if (pose === 'support' || pose === 'pump') {
    thumbRoot.rotation.set(1.35, side * 0.35, -side * 0.55);
  } else {
    thumbRoot.rotation.set(1.25, -side * 0.4, -side * 0.45);
  }
  hand.add(thumbRoot);

  if (s !== 1) hand.scale.setScalar(s);
  return hand;
}

/**
 * Construit une main griffue de zombie à 5 doigts crochus ensanglantés.
 */
export function buildZombieClawHand(skinMat, clawMat, side = 1, scale = 1) {
  const hand = new THREE.Group();

  const palmGeo = SculptCache.get('z_palm') || (() => {
    const g = new THREE.SphereGeometry(0.052, 10, 8);
    g.scale(0.65, 1.15, 0.95);
    SculptCache.set('z_palm', g);
    return g;
  })();
  const palm = new THREE.Mesh(palmGeo, skinMat);
  palm.position.y = -0.035;
  hand.add(palm);

  const fingerGeo = SculptCache.get('z_finger') || (() => {
    const g = new THREE.ConeGeometry(0.013, 0.082, 6);
    g.translate(0, -0.041, 0);
    SculptCache.set('z_finger', g);
    return g;
  })();

  for (let i = 0; i < 4; i++) {
    const f = new THREE.Mesh(fingerGeo, i % 2 === 0 ? clawMat : skinMat);
    const spread = (i - 1.5) * 0.022;
    f.position.set(side * 0.006, -0.072, spread);
    f.rotation.set(0.35 + (i % 2) * 0.16, 0, -side * (0.38 + i * 0.06));
    hand.add(f);
  }

  const thumb = new THREE.Mesh(fingerGeo, clawMat);
  thumb.scale.setScalar(0.82);
  thumb.position.set(-side * 0.018, -0.045, -0.036);
  thumb.rotation.set(0.65, 0, side * 0.45);
  hand.add(thumb);

  if (scale !== 1) hand.scale.setScalar(scale);
  return hand;
}

/**
 * Construit une cartouche 3D tournée au tour (culot, gorge d'extraction, étui laiton, ogive cuivrée).
 */
export function getCartridgeGeometry(cacheKey = 'cartridge_762', scale = 1) {
  if (SculptCache.has(cacheKey)) return SculptCache.get(cacheKey);
  const s = scale;
  const geo = latheAlongZ(
    [
      [-0.036 * s, 0.0005 * s], // pointe ogive
      [-0.024 * s, 0.0038 * s], // ogive
      [-0.016 * s, 0.0042 * s], // collet
      [-0.012 * s, 0.0060 * s], // épaulement
      [0.018 * s, 0.0063 * s],  // corps douille
      [0.020 * s, 0.0048 * s],  // gorge d'extraction
      [0.022 * s, 0.0065 * s],  // bourrelet culot
      [0.023 * s, 0.0005 * s]
    ],
    10,
    6.0
  );
  SculptCache.set(cacheKey, geo);
  return geo;
}
