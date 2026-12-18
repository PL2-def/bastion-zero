import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { TextureFactory } from './textures.js';
import { PBRMaterials, applyMetricBoxUVs, loadMilkyWaySkyTexture } from './pbr-materials.js';
import { PERKS, WEAPONS } from './config.js';
import { buildWorldWeaponMesh } from './models-weapons.js';
import { latheAlongZ } from './sculpt3d.js';

export class ArenaMap {
  constructor(scene) {
    this.scene = scene;
    this.group = new THREE.Group();
    this.scene.add(this.group);

    this.halfSize = 130; // Carte géante 260m x 260m (67 600 m², 9 secteurs stylisés)
    this.colliders = [];
    this.ramps = [];
    this.raycastMeshes = [];
    this.minimapRects = [];
    this.barrels = [];
    this.barrelMeshes = [];
    this.relayZones = [];

    this.doors = [];
    this.barricades = [];
    this.perkMachines = [];
    this.wallBuys = [];
    this.radioPosts = []; // [{ id, label, pos, beaconMat, dishMesh }]
    this.teleporters = [];
    this.traps = [];
    this.teleportPadPos = new THREE.Vector3(0, 0, 6);
    this.arrivalRing = null;
    this.emergencyLights = [];
    this.mainLights = [];
    this.beaconCones = [];
    this.fans = [];
    this.reactorRings = [];
    this.radarDish = null;
    this.teslaArcs = [];
    this.teslaBolts = [];
    this.heliEmbers = [];
    this.milkyWayDome = null;
    this.sporesPoints = null;

    this.powerOn = false;
    this.powerSwitchPos = new THREE.Vector3(-75, 0, -14);
    this.powerLever = null;
    this.powerIndicatorMat = null;

    this.armoryPos = new THREE.Vector3(0, 0, -2);
    this.armoryRing = null;
    this.armoryCrystal = null;

    this.packAPunchPos = new THREE.Vector3(0, 2.2, 73);
    this.papRollers = [];
    this.papRing = null;

    this.mysteryBox = {
      pos: new THREE.Vector3(62, 0, -18),
      state: 'IDLE',
      timer: 0,
      chosenWeaponId: null,
      lidGroup: null,
      beamMesh: null,
      weaponPreview: null,
      light: null
    };

    this.spawnPoints = [
      new THREE.Vector3(-25.5, 0, -25.5),
      new THREE.Vector3(25.5, 0, -25.5),
      new THREE.Vector3(-25.5, 0, 25.5),
      new THREE.Vector3(25.5, 0, 25.5)
    ];

    this.playerSpawns = [
      new THREE.Vector3(0, 0, 12),
      new THREE.Vector3(-6, 0, 12),
      new THREE.Vector3(6, 0, 12),
      new THREE.Vector3(0, 0, 18)
    ];

    this.navNodes = [];
    this.virtualLights = [];
    this.hwPointLights = [];
    this.maxActiveLights = 6;
    this._lightCullAccum = 99;
    this._lastLightCamPos = new THREE.Vector3(9999, 0, 9999);
    this._lastShadowSnapX = 9999;
    this._lastShadowSnapZ = 9999;
    this._teslaUpdateAccum = 0;
    this._matCache = new Map();
    this._aliveBarrelMeshes = [];
    this._barrelsDirty = true;
    this.colliderGrid = new Map();
    this.colliderGridCell = 16;
    this.navNextHopGrid = [];

    this._initLightPool();
    this._buildLighting();
    this._buildSky();
    this._buildGeometry();
    this._buildNavGraph();
    this.setPower(false);
  }

  _getCachedBasicMat(colorHex, extra = '') {
    const key = `b:${colorHex}:${extra}`;
    if (!this._matCache.has(key)) {
      this._matCache.set(key, new THREE.MeshBasicMaterial({ color: colorHex }));
    }
    return this._matCache.get(key);
  }

  _getCachedStdMat(key, factoryFn) {
    if (!this._matCache.has(key)) {
      this._matCache.set(key, factoryFn());
    }
    return this._matCache.get(key);
  }

  _initLightPool() {
    for (let i = 0; i < 6; i++) {
      const l = new THREE.PointLight(0xffffff, 0, 42, 1.4);
      l.position.set(0, -100, 0);
      this.group.add(l);
      this.hwPointLights.push(l);
    }
  }

  _registerVirtualLight(x, y, z, colorHex, intensity, distance, decay = 1.45, glowSize = 0, parentGroup = null) {
    const pos = new THREE.Vector3(x, y, z);
    if (parentGroup) {
      parentGroup.updateMatrixWorld(true);
      parentGroup.localToWorld(pos);
    }
    const vLight = {
      pos,
      color: new THREE.Color(colorHex),
      intensity,
      distance,
      decay
    };
    this.virtualLights.push(vLight);

    if (glowSize > 0) {
      const spMat = new THREE.SpriteMaterial({
        map: TextureFactory.createRadialGlowTexture(),
        color: colorHex,
        blending: THREE.AdditiveBlending,
        transparent: true,
        opacity: 0.42,
        depthWrite: false
      });
      const sp = new THREE.Sprite(spMat);
      sp.position.copy(pos);
      sp.scale.set(glowSize, glowSize, 1);
      this.group.add(sp);
    }
    return vLight;
  }

  setMaxActiveLights(count = 6) {
    this.maxActiveLights = Math.max(1, Math.min(this.hwPointLights.length, Math.round(count)));
    for (let i = 0; i < this.hwPointLights.length; i++) {
      this.hwPointLights[i].visible = i < this.maxActiveLights;
      if (i >= this.maxActiveLights) {
        this.hwPointLights[i].intensity = 0;
      }
    }
    this._lightCullAccum = 99;
  }

  setShadowQuality(quality = 'ultra') {
    if (!this.moonDir) return;
    if (quality === 'low') {
      this.moonDir.castShadow = false;
      return;
    }
    this.moonDir.castShadow = true;
    const size = quality === 'high' ? 1024 : 1536;
    if (this.moonDir.shadow.mapSize.width !== size) {
      this.moonDir.shadow.mapSize.set(size, size);
      if (this.moonDir.shadow.map) {
        this.moonDir.shadow.map.dispose();
        this.moonDir.shadow.map = null;
      }
    }
  }

  _updateLightPool(cameraPos) {
    if (!cameraPos || this.hwPointLights.length === 0) return;
    const selected = [];
    const maxCount = this.maxActiveLights;

    for (let i = 0; i < this.virtualLights.length; i++) {
      const v = this.virtualLights[i];
      if (v.intensity <= 0.05) continue;
      const dx = v.pos.x - cameraPos.x;
      const dy = v.pos.y - cameraPos.y;
      const dz = v.pos.z - cameraPos.z;
      const distSq = dx * dx + dy * dy + dz * dz;
      const maxReach = v.distance + 45;
      if (distSq > maxReach * maxReach) continue;

      const score = v.intensity / (1 + distSq * 0.0028);
      if (selected.length < maxCount) {
        selected.push({ v, score, distSq, maxReach });
        if (selected.length === maxCount) selected.sort((a, b) => a.score - b.score);
      } else if (score > selected[0].score) {
        selected[0] = { v, score, distSq, maxReach };
        selected.sort((a, b) => a.score - b.score);
      }
    }

    selected.sort((a, b) => b.score - a.score);
    for (let i = 0; i < this.hwPointLights.length; i++) {
      const hw = this.hwPointLights[i];
      if (i < selected.length && i < maxCount) {
        const item = selected[i];
        const v = item.v;
        const fadeStart = item.maxReach * 0.78;
        const dist = Math.sqrt(item.distSq);
        const fade = dist > fadeStart
          ? Math.max(0, 1 - (dist - fadeStart) / Math.max(1, item.maxReach - fadeStart))
          : 1;
        hw.position.copy(v.pos);
        hw.color.copy(v.color);
        hw.distance = v.distance;
        hw.decay = v.decay;
        hw.intensity = v.intensity * fade;
      } else {
        hw.intensity = 0;
      }
    }
  }

  _buildLighting() {
    this.scene.background = new THREE.Color(0x060a14);
    this.scene.fog = new THREE.FogExp2(0x060a14, 0.0046);

    this.hemiLight = new THREE.HemisphereLight(0x9ec5f0, 0x1e293b, 1.25);
    this.group.add(this.hemiLight);

    const moonDir = new THREE.DirectionalLight(0xd4e6ff, 1.45);
    moonDir.position.set(52, 92, -42);
    moonDir.castShadow = true;
    moonDir.shadow.mapSize.set(1536, 1536);
    moonDir.shadow.camera.near = 10;
    moonDir.shadow.camera.far = 220;
    const d = 46;
    moonDir.shadow.camera.left = -d;
    moonDir.shadow.camera.right = d;
    moonDir.shadow.camera.top = d;
    moonDir.shadow.camera.bottom = -d;
    moonDir.shadow.bias = -0.0005;
    this.group.add(moonDir);
    this.group.add(moonDir.target);
    this.moonDir = moonDir;

    // Lumières d'ambiance stylisées par secteur (actives même courant coupé)
    const emergCoords = [
      [0, 7.5, 0, 0x00e5ff, 4.8, 52],
      [-55, 7.0, 0, 0xff5533, 4.4, 48],
      [-104, 7.5, 0, 0x10b981, 4.8, 54],
      [55, 7.0, 0, 0x22ff88, 4.4, 48],
      [104, 8.0, 0, 0x38bdf8, 4.6, 54],
      [0, 7.5, -58, 0xff9d00, 4.4, 50],
      [0, 7.5, -106, 0xf59e0b, 4.2, 50],
      [0, 7.5, 58, 0xc084fc, 4.8, 52],
      [0, 7.5, 106, 0x2dd4bf, 4.4, 50]
    ];
    for (const [x, y, z, col, inten, dist] of emergCoords) {
      const l = this._registerVirtualLight(x, y, z, col, inten, dist, 1.4, 0);
      this.emergencyLights.push({ light: l, baseIntensity: inten });
    }

    // Éclairage haute puissance du complexe (actif quand courant ON)
    const mainCoords = [
      [0, 8.5, 0, 0xdbeafe, 4.5, 58],
      [-55, 8.0, 0, 0x38bdf8, 4.8, 54],
      [-104, 8.5, 0, 0x34d399, 4.8, 56],
      [55, 8.0, 0, 0x4ade80, 4.6, 54],
      [104, 8.5, 0, 0x7dd3fc, 4.8, 56],
      [0, 8.5, -58, 0xfde047, 4.6, 56],
      [0, 8.5, -106, 0xfbbf24, 4.4, 54],
      [0, 8.5, 58, 0xe879f9, 5.2, 58],
      [0, 8.5, 106, 0x2dd4bf, 4.6, 54],
      [-60, 6.5, -60, 0x60a5fa, 3.6, 44],
      [60, 6.5, -60, 0x60a5fa, 3.6, 44],
      [-60, 6.5, 60, 0xa78bfa, 3.6, 44],
      [60, 6.5, 60, 0xa78bfa, 3.6, 44]
    ];
    for (const [x, y, z, col, inten, dist] of mainCoords) {
      const l = this._registerVirtualLight(x, y, z, col, 0, dist, 1.35, 0);
      this.mainLights.push({ light: l, targetIntensity: inten });
    }
  }

  _buildSky() {
    // Dôme céleste nocturne avec vraie texture Voie Lactée
    const skyTex = loadMilkyWaySkyTexture();
    const skyDome = new THREE.Mesh(
      new THREE.SphereGeometry(360, 32, 20),
      new THREE.MeshBasicMaterial({
        map: skyTex,
        color: 0x6b8bbd,
        side: THREE.BackSide,
        fog: false,
        depthWrite: false
      })
    );
    this.group.add(skyDome);
    this.milkyWayDome = skyDome;

    // Voûte étoilée dense + nébuleuse colorée
    const starCount = 1400;
    const positions = new Float32Array(starCount * 3);
    const colors = new Float32Array(starCount * 3);
    for (let i = 0; i < starCount; i++) {
      const theta = Math.random() * Math.PI * 2;
      const phi = Math.random() * Math.PI * 0.47;
      const r = 240 + Math.random() * 85;
      positions[i * 3] = Math.cos(theta) * Math.sin(phi) * r;
      positions[i * 3 + 1] = Math.cos(phi) * r + 18;
      positions[i * 3 + 2] = Math.sin(theta) * Math.sin(phi) * r;
      const tint = i % 5 === 0 ? [0.4, 0.9, 1.0] : (i % 7 === 0 ? [0.85, 0.6, 1.0] : [0.85, 0.93, 1.0]);
      colors[i * 3] = tint[0];
      colors[i * 3 + 1] = tint[1];
      colors[i * 3 + 2] = tint[2];
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    this.group.add(new THREE.Points(geo, new THREE.PointsMaterial({ size: 1.35, vertexColors: true, transparent: true, opacity: 0.85 })));

    // Particules atmosphériques Élément 115 dérivant dans le complexe
    const sporeCount = 340;
    const spPos = new Float32Array(sporeCount * 3);
    const spCol = new Float32Array(sporeCount * 3);
    for (let i = 0; i < sporeCount; i++) {
      spPos[i * 3] = (Math.random() - 0.5) * 236;
      spPos[i * 3 + 1] = 0.7 + Math.random() * 8.5;
      spPos[i * 3 + 2] = (Math.random() - 0.5) * 236;
      const isCyan = i % 3 !== 0;
      spCol[i * 3] = isCyan ? 0.15 : 0.75;
      spCol[i * 3 + 1] = isCyan ? 0.92 : 0.45;
      spCol[i * 3 + 2] = 1.0;
    }
    const spGeo = new THREE.BufferGeometry();
    spGeo.setAttribute('position', new THREE.BufferAttribute(spPos, 3));
    spGeo.setAttribute('color', new THREE.BufferAttribute(spCol, 3));
    this.sporesPoints = new THREE.Points(
      spGeo,
      new THREE.PointsMaterial({ size: 0.22, vertexColors: true, transparent: true, opacity: 0.55, depthWrite: false })
    );
    this.group.add(this.sporesPoints);

    // Lune géante avec halo atmosphérique
    const moon = new THREE.Mesh(
      new THREE.SphereGeometry(14, 20, 16),
      new THREE.MeshBasicMaterial({ color: 0xe2f1ff })
    );
    moon.position.set(145, 155, -135);
    this.group.add(moon);
    const moonHalo = new THREE.Mesh(
      new THREE.SphereGeometry(21, 18, 14),
      new THREE.MeshBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.14, depthWrite: false })
    );
    moonHalo.position.copy(moon.position);
    this.group.add(moonHalo);
    this.moonMesh = moon;

    // Couronne de montagnes rocheuses / silhouettes de citadelle à l'horizon
    const mountainMat = new THREE.MeshBasicMaterial({ color: 0x09101d });
    for (let i = 0; i < 28; i++) {
      const a = (i / 28) * Math.PI * 2;
      const dist = 215 + (i % 3) * 18;
      const h = 36 + ((i * 17) % 42);
      const peak = new THREE.Mesh(new THREE.ConeGeometry(28 + (i % 4) * 8, h, 5), mountainMat);
      peak.position.set(Math.cos(a) * dist, h * 0.42, Math.sin(a) * dist);
      peak.rotation.y = a;
      this.group.add(peak);
    }

    // 8 Miradors périmétriques géants avec faisceaux de projecteurs balayant le ciel
    const towerCoords = [
      [-126, -126], [126, -126], [-126, 126], [126, 126],
      [0, -128], [0, 128], [-128, 0], [128, 0]
    ];
    const towerMat = new THREE.MeshStandardMaterial({ color: 0x151e2c, roughness: 0.65, metalness: 0.5 });
    const trimCyan = new THREE.MeshBasicMaterial({ color: 0x00f0ff });
    for (const [tx, tz] of towerCoords) {
      const tower = new THREE.Mesh(new THREE.BoxGeometry(4.4, 24, 4.4), towerMat);
      tower.position.set(tx, 12, tz);
      const cab = new THREE.Mesh(new THREE.BoxGeometry(6.2, 3.4, 6.2), towerMat);
      cab.position.set(tx, 24.5, tz);
      const neonRim = new THREE.Mesh(new THREE.BoxGeometry(6.4, 0.25, 6.4), trimCyan);
      neonRim.position.set(tx, 26.3, tz);
      this.group.add(tower, cab, neonRim);

      const cone = new THREE.Mesh(
        new THREE.ConeGeometry(12, 48, 12, 1, true),
        new THREE.MeshBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.055, side: THREE.DoubleSide, depthWrite: false })
      );
      cone.position.set(tx * 0.88, 15, tz * 0.88);
      cone.lookAt(0, 0, 0);
      cone.rotateX(Math.PI / 2);
      this.group.add(cone);
      this.beaconCones.push(cone);
    }
  }

  _addBox(cx, cy, cz, w, h, d, material, options = {}) {
    const geo = new THREE.BoxGeometry(w, h, d);
    if (options.metricUV !== false && material?.userData?.tileMeters) {
      applyMetricBoxUVs(geo, material.userData.tileMeters);
    }
    const mesh = new THREE.Mesh(geo, material);
    mesh.position.set(cx, cy, cz);
    mesh.castShadow = options.castShadow !== false;
    mesh.receiveShadow = options.receiveShadow !== false;
    this.group.add(mesh);

    if (options.raycast !== false) {
      this.raycastMeshes.push(mesh);
    }

    let collider = null;
    if (options.collide !== false) {
      collider = {
        minX: cx - w / 2,
        maxX: cx + w / 2,
        minY: cy - h / 2,
        maxY: cy + h / 2,
        minZ: cz - d / 2,
        maxZ: cz + d / 2,
        isWall: Boolean(options.isWall),
        isWindow: Boolean(options.isWindow),
        disabled: false
      };
      this.colliders.push(collider);
    }

    if (options.minimap !== false) {
      this.minimapRects.push({
        x: cx - w / 2,
        z: cz - d / 2,
        w,
        d,
        color: options.minimapColor || '#334155'
      });
    }

    return { mesh, collider };
  }

  _addRamp(axis, start, end, fixedCoord, width, yStart, yEnd, material) {
    const minCoord = Math.min(start, end);
    const maxCoord = Math.max(start, end);
    const len = maxCoord - minCoord;
    const dy = yEnd - yStart;
    const slopeLen = Math.hypot(len, dy);
    const angle = Math.atan2(dy, end - start);
    const thickness = 0.45;

    let mesh;
    if (axis === 'x') {
      mesh = new THREE.Mesh(new THREE.BoxGeometry(slopeLen, thickness, width), material);
      mesh.position.set((start + end) / 2, (yStart + yEnd) / 2 - thickness * 0.45, fixedCoord);
      mesh.rotation.z = angle;
      this.ramps.push({
        axis: 'x',
        minX: minCoord, maxX: maxCoord,
        minZ: fixedCoord - width / 2, maxZ: fixedCoord + width / 2,
        start, end, yStart, yEnd
      });
      this.minimapRects.push({ x: minCoord, z: fixedCoord - width / 2, w: len, d: width, color: '#475569' });
    } else {
      mesh = new THREE.Mesh(new THREE.BoxGeometry(width, thickness, slopeLen), material);
      mesh.position.set(fixedCoord, (yStart + yEnd) / 2 - thickness * 0.45, (start + end) / 2);
      mesh.rotation.x = -angle;
      this.ramps.push({
        axis: 'z',
        minX: fixedCoord - width / 2, maxX: fixedCoord + width / 2,
        minZ: minCoord, maxZ: maxCoord,
        start, end, yStart, yEnd
      });
      this.minimapRects.push({ x: fixedCoord - width / 2, z: minCoord, w: width, d: len, color: '#475569' });
    }
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    this.group.add(mesh);
    this.raycastMeshes.push(mesh);
  }

  /**
   * Construit une cloison avec une ouverture de porte monumentale (largeur doorW, hauteur 4.2m)
   * et un portique néon stylisé autour du passage.
   */
  _addWallWithGate(axis, fixedCoord, spanMin, spanMax, gateCenter, gateW, wallH, wallMat, neonHex = 0x00f0ff) {
    const leftLen = (gateCenter - gateW / 2) - spanMin;
    const rightLen = spanMax - (gateCenter + gateW / 2);
    const linteauH = wallH - 4.2;
    const neonMat = this._getCachedBasicMat(neonHex, 'gate');

    if (axis === 'z') {
      // Mur aligné le long de Z à X = fixedCoord
      if (leftLen > 0.2) {
        this._addBox(fixedCoord, wallH / 2, spanMin + leftLen / 2, 1.0, wallH, leftLen, wallMat, { isWall: true });
      }
      if (rightLen > 0.2) {
        this._addBox(fixedCoord, wallH / 2, spanMax - rightLen / 2, 1.0, wallH, rightLen, wallMat, { isWall: true });
      }
      if (linteauH > 0.2) {
        this._addBox(fixedCoord, 4.2 + linteauH / 2, gateCenter, 1.0, linteauH, gateW, wallMat, { isWall: true });
      }
      // Arche néon stylisée encadrant le portail
      const topBar = new THREE.Mesh(new THREE.BoxGeometry(1.22, 0.18, gateW + 0.5), neonMat);
      topBar.position.set(fixedCoord, 4.25, gateCenter);
      const pL = new THREE.Mesh(new THREE.BoxGeometry(1.22, 4.3, 0.22), neonMat);
      pL.position.set(fixedCoord, 2.15, gateCenter - gateW / 2 - 0.12);
      const pR = new THREE.Mesh(new THREE.BoxGeometry(1.22, 4.3, 0.22), neonMat);
      pR.position.set(fixedCoord, 2.15, gateCenter + gateW / 2 + 0.12);
      this.group.add(topBar, pL, pR);
    } else {
      // Mur aligné le long de X à Z = fixedCoord
      if (leftLen > 0.2) {
        this._addBox(spanMin + leftLen / 2, wallH / 2, fixedCoord, leftLen, wallH, 1.0, wallMat, { isWall: true });
      }
      if (rightLen > 0.2) {
        this._addBox(spanMax - rightLen / 2, wallH / 2, fixedCoord, rightLen, wallH, 1.0, wallMat, { isWall: true });
      }
      if (linteauH > 0.2) {
        this._addBox(gateCenter, 4.2 + linteauH / 2, fixedCoord, gateW, linteauH, 1.0, wallMat, { isWall: true });
      }
      const topBar = new THREE.Mesh(new THREE.BoxGeometry(gateW + 0.5, 0.18, 1.22), neonMat);
      topBar.position.set(gateCenter, 4.25, fixedCoord);
      const pL = new THREE.Mesh(new THREE.BoxGeometry(0.22, 4.3, 1.22), neonMat);
      pL.position.set(gateCenter - gateW / 2 - 0.12, 2.15, fixedCoord);
      const pR = new THREE.Mesh(new THREE.BoxGeometry(0.22, 4.3, 1.22), neonMat);
      pR.position.set(gateCenter + gateW / 2 + 0.12, 2.15, fixedCoord);
      this.group.add(topBar, pL, pR);
    }
  }

  _buildGeometry() {
    const floorMat = PBRMaterials.get('asphalt_02', 44, 44);
    const grateMat = PBRMaterials.get('metal_grate_rusty', 1, 1);
    grateMat.userData.tileMeters = 2.5;
    const wallMat = PBRMaterials.get('concrete_wall_008', 1, 1);
    wallMat.userData.tileMeters = 4.0;
    const extWallMat = PBRMaterials.get('defense_wall', 1, 1);
    extWallMat.userData.tileMeters = 5.0;
    const pillarMat = PBRMaterials.get('concrete_block_wall', 1, 1);
    pillarMat.userData.tileMeters = 4.0;
    const darkSteelMat = PBRMaterials.get('metal_plate_02', 1, 1, { tint: 0xb8c6d8 });
    darkSteelMat.userData.tileMeters = 3.0;
    const hazardTex = TextureFactory.createHazardTexture(2, 1);
    const hazardMat = new THREE.MeshStandardMaterial({ map: hazardTex, roughness: 0.55, metalness: 0.36 });
    const sandbagMat = new THREE.MeshStandardMaterial({ color: 0x6e5f45, roughness: 0.9, metalness: 0.05 });

    // Sol géant 260 x 260m (Asphalte PBR) + Dalles PBR par secteur
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(260, 260), floorMat);
    floor.rotation.x = -Math.PI / 2;
    floor.receiveShadow = true;
    this.group.add(floor);
    this.raycastMeshes.push(floor);

    const sectorPads = [
      { x: 0, z: 0, w: 56, d: 56, set: 'hexagonal_concrete_paving', rx: 14, ry: 14, y: 0.014 },
      { x: -55, z: 0, w: 54, d: 68, set: 'concrete_floor_worn_001', rx: 12, ry: 15, y: 0.015 },
      { x: -104, z: 0, w: 44, d: 96, set: 'rocks_ground_02', rx: 9, ry: 19, y: 0.015 },
      { x: 55, z: 0, w: 54, d: 68, set: 'large_grey_tiles', rx: 13, ry: 17, y: 0.015 },
      { x: 104, z: 0, w: 44, d: 96, set: 'concrete_floor_worn_001', rx: 9, ry: 20, y: 0.014 },
      { x: 0, z: -57, w: 80, d: 58, set: 'hangar_concrete_floor', rx: 16, ry: 12, y: 0.015 },
      { x: 0, z: -106, w: 144, d: 40, set: 'concrete_block_wall', rx: 28, ry: 8, y: 0.014 },
      { x: 0, z: 57, w: 80, d: 58, set: 'monastery_stone_floor', rx: 20, ry: 14, y: 0.015 },
      { x: 0, z: 106, w: 144, d: 40, set: 'metal_plate', rx: 36, ry: 10, y: 0.015 }
    ];
    for (const pad of sectorPads) {
      const m = new THREE.Mesh(
        new THREE.PlaneGeometry(pad.w, pad.d),
        PBRMaterials.get(pad.set, pad.rx, pad.ry)
      );
      m.rotation.x = -Math.PI / 2;
      m.position.set(pad.x, pad.y, pad.z);
      m.receiveShadow = true;
      this.group.add(m);
    }

    // Enceinte fortifiée extérieure ±130m
    const extH = 14;
    const S = this.halfSize;
    this._addBox(0, extH / 2, -S - 0.5, 262, extH, 1, extWallMat, { isWall: true, minimap: false });
    this._addBox(0, extH / 2, S + 0.5, 262, extH, 1, extWallMat, { isWall: true, minimap: false });
    this._addBox(-S - 0.5, extH / 2, 0, 1, extH, 262, extWallMat, { isWall: true, minimap: false });
    this._addBox(S + 0.5, extH / 2, 0, 1, extH, 262, extWallMat, { isWall: true, minimap: false });

    const W = 7.4; // hauteur des murs de secteurs

    // =========================================================================
    // 1. ESPLANADE DU COMMANDEMENT (Centre : -28..28 x -28..28, 56 x 56m)
    // =========================================================================
    // Double anneau lumineux d'héliport + lignes axiales cyber-tactiques au sol
    for (const [rIn, rOut, col] of [[15.5, 16.3, 0xf59e0b], [7.2, 7.6, 0x00f0ff]]) {
      const ring = new THREE.Mesh(
        new THREE.RingGeometry(rIn, rOut, 56),
        new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: 0.45, side: THREE.DoubleSide })
      );
      ring.rotation.x = -Math.PI / 2;
      ring.position.set(0, 0.028, -2);
      this.group.add(ring);
    }

    // Murs de la Cour centrale avec 4 Portails Monumentaux (largeur 8m : -4..4)
    this._addWallWithGate('z', -28, -28, 28, 0, 8, W, wallMat, 0xff9d00);
    this._addWallWithGate('z', 28, -28, 28, 0, 8, W, wallMat, 0x22ff88);
    this._addWallWithGate('x', -28, -28, 28, 0, 8, W, wallMat, 0x38bdf8);
    this._addWallWithGate('x', 28, -28, 28, 0, 8, W, wallMat, 0xd946ef);

    this._buildSectorSign(-27.3, 5.3, 0, Math.PI / 2, 'CENTRALE TESLA', 'PORTE OUEST — 750 PTS', '#ff9d00');
    this._buildSectorSign(27.3, 5.3, 0, -Math.PI / 2, 'LABO CRYO-115', 'PORTE EST — 750 PTS', '#22ff88');
    this._buildSectorSign(0, 5.3, -27.3, 0, 'GARE & HANGAR BLINDÉ', 'PORTE NORD — 1000 PTS', '#38bdf8');
    this._buildSectorSign(0, 5.3, 27.3, Math.PI, 'CATHÉDRALE RÉACTEUR', 'PORTE SUD — 1250 PTS', '#d946ef');

    // Pavillon de Commandement Central & Armurerie (0, 0, -2)
    const armoryPed = this._addBox(0, 0.85, -2, 1.8, 1.7, 1.8, pillarMat, { isWall: true, minimapColor: '#00f0ff' });
    armoryPed.mesh.userData.isArmory = true;
    this.armoryRing = new THREE.Mesh(
      new THREE.RingGeometry(2.8, 3.3, 48),
      new THREE.MeshBasicMaterial({ color: 0x00f0ff, transparent: true, opacity: 0.75, side: THREE.DoubleSide })
    );
    this.armoryRing.rotation.x = -Math.PI / 2;
    this.armoryRing.position.set(0, 0.04, -2);
    this.group.add(this.armoryRing);

    this.armoryCrystal = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.56, 0),
      new THREE.MeshStandardMaterial({ color: 0x00f0ff, emissive: 0x00c4e0, emissiveIntensity: 1.7, roughness: 0.18 })
    );
    this.armoryCrystal.position.set(0, 2.6, -2);
    this.group.add(this.armoryCrystal);

    for (const [px, pz] of [[-5.5, -7.5], [5.5, -7.5], [-5.5, 3.5], [5.5, 3.5]]) {
      this._addBox(px, 2.6, pz, 0.75, 5.2, 0.75, darkSteelMat, { isWall: true });
    }
    this._addBox(0, 5.4, -2, 13.0, 0.4, 13.0, darkSteelMat, { isWall: false, minimap: false });

    // POSTE RADIO TACTIQUE PRINCIPAL (Recrutement PNJ & Carlos Gambinos !)
    this._buildRadioPost('radio_main', 'Poste Radio QG', -12.5, 0, -2.5, 0.25, darkSteelMat, sandbagMat);

    // Épave d'Hélicoptère Militaire Blackhawk 3D en flammes dans la Cour Sud-Est
    this._buildCrashedHelicopter(13.5, 0, 12.5, -0.52, darkSteelMat);

    // Couvertures tactiques & lampadaires de l'Esplanade
    this._buildSandbagCover(-14, 0, 13, 5.2, 0.4, sandbagMat);
    this._buildSandbagCover(14, 0, -14, 5.2, 0, sandbagMat);
    this._buildStreetLamp(-18, 0, -12, 0x38bdf8);
    this._buildStreetLamp(18, 0, -12, 0x38bdf8);
    this._buildStreetLamp(-18, 0, 16, 0xff9d00);

    // 4 Bunkers d'apparition aux coins de l'Esplanade
    this._buildCornerSpawnBunker('bar_c_nw', 'courtyard', -27.5, -27.5, 1, 0, wallMat, hazardMat);
    this._buildCornerSpawnBunker('bar_c_ne', 'courtyard', 27.5, -27.5, -1, 0, wallMat, hazardMat);
    this._buildCornerSpawnBunker('bar_c_sw', 'courtyard', -27.5, 27.5, 1, 0, wallMat, hazardMat);
    this._buildCornerSpawnBunker('bar_c_se', 'courtyard', 27.5, 27.5, -1, 0, wallMat, hazardMat);

    // =========================================================================
    // 2. SECTEUR OUEST : CENTRALE TESLA (x: -82..-28, z: -34..34)
    // =========================================================================
    // Raccordement étanche Cour (-28..28) -> Centrale (-34..34) en x = -28
    this._addBox(-28, W / 2, -31, 1.0, W, 6, wallMat, { isWall: true });
    this._addBox(-28, W / 2, 31, 1.0, W, 6, wallMat, { isWall: true });

    // Cloisons Nord/Sud de la Centrale (z = ±34) avec portes vers les Grands Boulevards NO/SO (x = -58)
    for (const sz of [-34, 34]) {
      this._addBox(-34, W / 2, sz, 12, W, 1.0, wallMat, { isWall: true }); // -40..-28
      this._addWallWithGate('x', sz, -82, -40, -58, 8, W, wallMat, 0x38bdf8);
    }
    // Mur Ouest de la Centrale (x = -82) avec portail vers les Mines Géothermiques 115
    this._addWallWithGate('z', -82, -34, 34, 0, 8, W, wallMat, 0x10b981);
    this._buildSectorSign(-81.3, 5.3, 0, Math.PI / 2, 'MINES ÉLÉMENT 115', 'ACCÈS EXCAVATION — 1250 PTS', '#10b981');

    // 4 Bobines Tesla Géantes + arcs énergétiques + 3 Générateurs
    for (const [tx, tz] of [[-44, -18], [-44, 18], [-68, -18], [-68, 18]]) {
      this._buildTeslaCoil(tx, 0, tz, darkSteelMat);
    }
    this._buildTeslaArcNetwork([
      [new THREE.Vector3(-44, 8.3, -18), new THREE.Vector3(-44, 8.3, 18)],
      [new THREE.Vector3(-68, 8.3, -18), new THREE.Vector3(-68, 8.3, 18)],
      [new THREE.Vector3(-44, 8.3, -18), new THREE.Vector3(-68, 8.3, -18)],
      [new THREE.Vector3(-44, 8.3, 18), new THREE.Vector3(-68, 8.3, 18)]
    ]);
    for (const gz of [-14, 14]) {
      this._buildGenerator(-56, 0, gz, darkSteelMat, hazardMat);
    }
    // Passerelle haute de la Centrale (y = 3.6)
    this._addBox(-60, 3.35, 0, 5.2, 0.5, 30, grateMat, { isWall: false, minimapColor: '#3b526b' });
    this._addRamp('z', -23, -15, -60, 5.2, 0, 3.6, hazardMat);
    this._addRamp('z', 23, 15, -60, 5.2, 0, 3.6, hazardMat);

    // Interrupteur de Courant Principal à (-75, 0, -14)
    this._buildPowerSwitch(-78.5, 0, -14, darkSteelMat);

    // =========================================================================
    // 3. EXTRÊME-OUEST : EXCAVATION & MINES ÉLÉMENT 115 (x: -126..-82, z: -48..48)
    // =========================================================================
    this._addBox(-82, W / 2, -41, 1.0, W, 14, wallMat, { isWall: true });
    this._addBox(-82, W / 2, 41, 1.0, W, 14, wallMat, { isWall: true });
    this._addBox(-104, W / 2, -48, 44, W, 1.0, extWallMat, { isWall: true });
    this._addBox(-104, W / 2, 48, 44, W, 1.0, extWallMat, { isWall: true });
    // Mur du fond x = -126 avec 2 fenêtres barricades
    this._addBox(-126, W / 2, -35, 1.0, W, 26, extWallMat, { isWall: true });
    this._addBox(-126, W / 2, 0, 1.0, W, 36, extWallMat, { isWall: true });
    this._addBox(-126, W / 2, 35, 1.0, W, 26, extWallMat, { isWall: true });
    this._buildWallBarricade('bar_fw_n', 'far_west', -126, -20, 'z', 1, 0, -129, -123, extWallMat, hazardMat);
    this._buildWallBarricade('bar_fw_s', 'far_west', -126, 20, 'z', 1, 0, -129, -123, extWallMat, hazardMat);

    // Formations cristallines géantes Élément 115 & plateforme de minage
    for (const [cx, cz, s, col] of [
      [-96, -26, 1.35, 0x10b981], [-112, -30, 1.6, 0x00f0ff],
      [-96, 26, 1.35, 0x00f0ff], [-112, 30, 1.65, 0x10b981],
      [-105, 0, 1.9, 0x34d399]
    ]) {
      this._buildCrystalCluster(cx, 0, cz, s, col);
    }
    this._addBox(-117, 3.15, 0, 6.0, 0.5, 28, grateMat, { isWall: false, minimapColor: '#0f766e' });
    this._addRamp('z', -22, -14, -117, 6.0, 0, 3.4, hazardMat);
    this._addRamp('z', 22, 14, -117, 6.0, 0, 3.4, hazardMat);

    // =========================================================================
    // 4. SECTEUR EST : LABORATOIRE CRYO-GÉNÉTIQUE 115 (x: 28..82, z: -34..34)
    // =========================================================================
    this._addBox(28, W / 2, -31, 1.0, W, 6, wallMat, { isWall: true });
    this._addBox(28, W / 2, 31, 1.0, W, 6, wallMat, { isWall: true });

    for (const sz of [-34, 34]) {
      this._addBox(34, W / 2, sz, 12, W, 1.0, wallMat, { isWall: true });
      this._addWallWithGate('x', sz, 40, 82, 58, 8, W, wallMat, 0x22ff88);
    }
    this._addWallWithGate('z', 82, -34, 34, 0, 8, W, wallMat, 0x38bdf8);
    this._buildSectorSign(81.3, 5.3, 0, -Math.PI / 2, 'OBSERVATOIRE RADAR', 'TERRASSE EST — 1250 PTS', '#38bdf8');

    // 6 Cuves Cryo-Bio + arches de décontamination + Mezzanine + Boîte Mystère
    for (const [vx, vz] of [[42, -16], [42, 16], [56, -16], [56, 16], [70, 14], [49, 0]]) {
      this._buildBioTank(vx, 0, vz, darkSteelMat);
    }
    this._addBox(73, 3.15, 12, 5.5, 0.5, 22, grateMat, { isWall: false, minimapColor: '#3b526b' });
    this._addRamp('z', -7, 1, 73, 5.5, 0, 3.4, hazardMat);
    this._buildMysteryBox(62, 0, -22);

    // =========================================================================
    // 5. EXTRÊME-EST : OBSERVATOIRE RADAR & ASTROPORT (x: 82..126, z: -48..48)
    // =========================================================================
    this._addBox(82, W / 2, -41, 1.0, W, 14, wallMat, { isWall: true });
    this._addBox(82, W / 2, 41, 1.0, W, 14, wallMat, { isWall: true });
    this._addBox(104, W / 2, -48, 44, W, 1.0, extWallMat, { isWall: true });
    this._addBox(104, W / 2, 48, 44, W, 1.0, extWallMat, { isWall: true });
    this._addBox(126, W / 2, -35, 1.0, W, 26, extWallMat, { isWall: true });
    this._addBox(126, W / 2, 0, 1.0, W, 36, extWallMat, { isWall: true });
    this._addBox(126, W / 2, 35, 1.0, W, 26, extWallMat, { isWall: true });
    this._buildWallBarricade('bar_fe_n', 'far_east', 126, -20, 'z', -1, 0, 129, 123, extWallMat, hazardMat);
    this._buildWallBarricade('bar_fe_s', 'far_east', 126, 20, 'z', -1, 0, 129, 123, extWallMat, hazardMat);

    // Grande Parabole Radar Satellite Rotative 3D + Terrasse Sniper + Poste Radio Est
    this._buildGiantRadarTower(108, 0, 0, darkSteelMat);
    this._addBox(118, 3.55, -18, 6.5, 0.5, 22, grateMat, { isWall: false, minimapColor: '#0284c7' });
    this._addRamp('z', 1, -7, 118, 6.5, 0, 3.8, hazardMat);
    this._buildRadioPost('radio_east', 'Relais Radio Est', 95, 0, 30, -0.5, darkSteelMat, sandbagMat);

    // =========================================================================
    // 6. SECTEUR NORD : GARE FERROVIAIRE & HANGAR BLINDÉ (x: -40..40, z: -86..-28)
    // =========================================================================
    this._addBox(-34, W / 2, -28, 12, W, 1.0, wallMat, { isWall: true });
    this._addBox(34, W / 2, -28, 12, W, 1.0, wallMat, { isWall: true });

    // Cloisons Ouest/Est du Hangar (x = ±40) ouvertes sur les Grands Boulevards NO/NE (z = -60)
    this._addWallWithGate('z', -40, -86, -28, -60, 8, W, wallMat, 0x38bdf8);
    this._addWallWithGate('z', 40, -86, -28, -60, 8, W, wallMat, 0x38bdf8);

    // Mur Nord du Hangar (z = -86) avec portail vers le Bastion d'Artillerie Nord
    this._addWallWithGate('x', -86, -40, 40, 0, 8, W, wallMat, 0xf59e0b);
    this._buildSectorSign(0, 5.3, -85.3, 0, 'BASTION D\'ARTILLERIE', ' CITADELLE NORD — 1250 PTS', '#f59e0b');

    // Train Blindé sur rails + Véhicule Blindé 6x6 APC + Conteneurs + Passerelle
    this._buildArmoredTrain(0, 0, -68, darkSteelMat, hazardMat);
    this._buildArmoredAPC(-22, 0, -45, 0.28, darkSteelMat);
    this._buildContainer(22, 0, -45, 4.2, 3.6, 10.5, 0x1e3a5f);
    this._addBox(0, 3.45, -50, 30, 0.5, 4.8, grateMat, { isWall: false, minimapColor: '#3b526b' });
    this._addRamp('x', -23, -15, -50, 4.8, 0, 3.7, hazardMat);
    this._addRamp('x', 23, 15, -50, 4.8, 0, 3.7, hazardMat);

    // =========================================================================
    // 7. EXTRÊME-NORD : BASTION D'ARTILLERIE (x: -72..72, z: -126..-86)
    // =========================================================================
    this._addBox(-56, W / 2, -86, 32, W, 1.0, wallMat, { isWall: true });
    this._addBox(56, W / 2, -86, 32, W, 1.0, wallMat, { isWall: true });
    this._addBox(-72, W / 2, -106, 1.0, W, 40, extWallMat, { isWall: true });
    this._addBox(72, W / 2, -106, 1.0, W, 40, extWallMat, { isWall: true });
    this._addBox(-48, W / 2, -126, 48, W, 1.0, extWallMat, { isWall: true });
    this._addBox(0, W / 2, -126, 40, W, 1.0, extWallMat, { isWall: true });
    this._addBox(48, W / 2, -126, 48, W, 1.0, extWallMat, { isWall: true });
    this._buildWallBarricade('bar_fn_w', 'far_north', -22, -126, 'x', 0, 1, -129, -123, extWallMat, hazardMat);
    this._buildWallBarricade('bar_fn_e', 'far_north', 22, -126, 'x', 0, 1, -129, -123, extWallMat, hazardMat);

    // 2 Canons d'Artillerie Lourde 3D + Hérissons Tchèques + Chemin de ronde
    this._buildArtilleryCannon(-34, 0, -108, -0.25, darkSteelMat);
    this._buildArtilleryCannon(34, 0, -108, 0.25, darkSteelMat);
    for (const hx of [-14, 0, 14]) {
      this._buildCzechHedgehog(hx, 0, -104, darkSteelMat);
    }
    this._addBox(0, 3.05, -118, 40, 0.5, 5.2, grateMat, { isWall: false, minimapColor: '#78350f' });
    this._addRamp('x', -28, -20, -118, 5.2, 0, 3.3, hazardMat);
    this._addRamp('x', 28, 20, -118, 5.2, 0, 3.3, hazardMat);

    // =========================================================================
    // 8. SECTEUR SUD : CATHÉDRALE DU RÉACTEUR & PACK-A-PUNCH (x: -40..40, z: 28..86)
    // =========================================================================
    this._addBox(-34, W / 2, 28, 12, W, 1.0, wallMat, { isWall: true });
    this._addBox(34, W / 2, 28, 12, W, 1.0, wallMat, { isWall: true });

    this._addWallWithGate('z', -40, 28, 86, 60, 8, W, wallMat, 0xd946ef);
    this._addWallWithGate('z', 40, 28, 86, 60, 8, W, wallMat, 0xd946ef);
    this._addWallWithGate('x', 86, -40, 40, 0, 8, W, wallMat, 0x2dd4bf);
    this._buildSectorSign(0, 5.3, 85.3, Math.PI, 'BASSIN BIO-OMEGA', 'DOCKS SUD — 1250 PTS', '#2dd4bf');

    // Colonne de Fusion Plasma Géante au centre (0, 0, 52) + Piliers néon
    this._buildFusionReactorSpire(0, 0, 50, darkSteelMat);
    for (const [px, pz] of [[-18, 42], [18, 42], [-20, 66], [20, 66]]) {
      this._buildNeonPillar(px, 0, pz, pillarMat, 0xd946ef);
    }

    // Autel surélevé Pack-a-Punch (y = 2.2)
    this._addBox(0, 1.1, 73, 15, 2.2, 11, darkSteelMat, { isWall: false, minimapColor: '#581c87' });
    this._addRamp('x', -14.5, -7.5, 73, 5.0, 0, 2.2, hazardMat);
    this._addRamp('x', 14.5, 7.5, 73, 5.0, 0, 2.2, hazardMat);
    this._buildPackAPunch(0, 2.2, 75.5);

    // =========================================================================
    // 9. EXTRÊME-SUD : BASSIN BIO-OMEGA (x: -72..72, z: 86..126)
    // =========================================================================
    this._addBox(-56, W / 2, 86, 32, W, 1.0, wallMat, { isWall: true });
    this._addBox(56, W / 2, 86, 32, W, 1.0, wallMat, { isWall: true });
    this._addBox(-72, W / 2, 106, 1.0, W, 40, extWallMat, { isWall: true });
    this._addBox(72, W / 2, 106, 1.0, W, 40, extWallMat, { isWall: true });
    this._addBox(-48, W / 2, 126, 48, W, 1.0, extWallMat, { isWall: true });
    this._addBox(0, W / 2, 126, 40, W, 1.0, extWallMat, { isWall: true });
    this._addBox(48, W / 2, 126, 48, W, 1.0, extWallMat, { isWall: true });
    this._buildWallBarricade('bar_fs_w', 'far_south', -22, 126, 'x', 0, -1, 129, 123, extWallMat, hazardMat);
    this._buildWallBarricade('bar_fs_e', 'far_south', 22, 126, 'x', 0, -1, 129, 123, extWallMat, hazardMat);

    // Bassins luminescents de refroidissement + Poste Radio Sud
    this._buildCoolantPool(-36, 106, 26, 14, 0x14b8a6);
    this._buildCoolantPool(36, 106, 26, 14, 0x14b8a6);
    this._buildRadioPost('radio_south', 'Relais Radio Omega', 0, 0, 114, Math.PI, darkSteelMat, sandbagMat);

    // =========================================================================
    // 10. QUATRE GRANDS BOULEVARDS D'ANGLE (x: ±40..±82, z: ±34..±86)
    // =========================================================================
    this._buildGrandBoulevard(-1, -1, wallMat, pillarMat, sandbagMat); // NO
    this._buildGrandBoulevard(1, -1, wallMat, pillarMat, sandbagMat);  // NE
    this._buildGrandBoulevard(-1, 1, wallMat, pillarMat, sandbagMat);  // SO
    this._buildGrandBoulevard(1, 1, wallMat, pillarMat, sandbagMat);   // SE

    // =========================================================================
    // 11. PORTES DÉBLOCABLES (12 portes reliant tout le complexe géant)
    // =========================================================================
    this._buildDoor('door_west', 'Porte Centrale Tesla', 750, -28, 0, 0.9, 4.2, 8.0, ['courtyard', 'west']);
    this._buildDoor('door_east', 'Porte Labo Cryo-115', 750, 28, 0, 0.9, 4.2, 8.0, ['courtyard', 'east']);
    this._buildDoor('door_north', 'Porte Gare & Hangar', 1000, 0, -28, 8.0, 4.2, 0.9, ['courtyard', 'north']);
    this._buildDoor('door_south', 'Porte Cathédrale Réacteur', 1250, 0, 28, 8.0, 4.2, 0.9, ['courtyard', 'south']);

    this._buildDoor('door_nw', 'Boulevard Nord-Ouest', 850, -58, -34, 8.0, 4.2, 0.9, ['west', 'north']);
    this._buildDoor('door_ne', 'Boulevard Nord-Est', 850, 58, -34, 8.0, 4.2, 0.9, ['east', 'north']);
    this._buildDoor('door_sw', 'Boulevard Sud-Ouest', 850, -58, 34, 8.0, 4.2, 0.9, ['west', 'south']);
    this._buildDoor('door_se', 'Boulevard Sud-Est', 850, 58, 34, 8.0, 4.2, 0.9, ['east', 'south']);

    this._buildDoor('door_far_west', 'Sas Mines Élément 115', 1250, -82, 0, 0.9, 4.2, 8.0, ['west', 'far_west']);
    this._buildDoor('door_far_east', 'Sas Observatoire Radar', 1250, 82, 0, 0.9, 4.2, 8.0, ['east', 'far_east']);
    this._buildDoor('door_far_north', 'Sas Bastion d\'Artillerie', 1250, 0, -86, 8.0, 4.2, 0.9, ['north', 'far_north']);
    this._buildDoor('door_far_south', 'Sas Bassin Bio-Omega', 1250, 0, 86, 8.0, 4.2, 0.9, ['south', 'far_south']);

    // =========================================================================
    // 12. DISTRIBUTEURS D'ATOUTS (PERK-A-COLA) & RÂTELIERS D'ARMES 3D MURAUX
    // =========================================================================
    this._buildPerkMachine('quick_revive', new THREE.Vector3(-18.0, 0, -25.0), 0);
    this._buildPerkMachine('juggernog', new THREE.Vector3(-42.0, 0, -31.0), 0);
    this._buildPerkMachine('speed_cola', new THREE.Vector3(42.0, 0, 31.0), Math.PI);
    this._buildPerkMachine('double_tap', new THREE.Vector3(-34.0, 0, -80.0), Math.PI / 2);
    this._buildPerkMachine('stamin_up', new THREE.Vector3(34.0, 0, 80.0), -Math.PI / 2);
    this._buildPerkMachine('deadshot', new THREE.Vector3(108.0, 0, -36.0), 0);
    this._buildPerkMachine('electric_cherry', new THREE.Vector3(-105.0, 0, -36.0), 0);

    // =========================================================================
    // 12B. TÉLÉPORTEURS QUANTIQUES 115, PIÈGES TACTIQUES & RELAIS DE CONTRAT
    // =========================================================================
    this._buildArrivalPad(0, 0, 6, darkSteelMat);
    this._buildTeleporter('tp_west', 'Téléporteur Mines 115', -110, 0, 0, this.teleportPadPos, darkSteelMat);
    this._buildTeleporter('tp_east', 'Téléporteur Observatoire', 110, 0, 22, this.teleportPadPos, darkSteelMat);
    this._buildTeleporter('tp_north', 'Téléporteur Bastion Nord', 0, 0, -110, this.teleportPadPos, darkSteelMat);
    this._buildTeleporter('tp_south', 'Téléporteur Bassin Omega', 0, 0, 102, this.teleportPadPos, darkSteelMat);

    this._buildTrap('trap_tesla', 'Piège Arc Tesla (Porte Ouest)', {
      switchPos: new THREE.Vector3(-32, 0, 0),
      consolePos: new THREE.Vector3(-31.2, 0, -5.2),
      center: new THREE.Vector3(-28, 0, 0),
      minX: -30.5, maxX: -25.5, minZ: -4.2, maxZ: 4.2,
      axis: 'z',
      colorHex: 0x00f0ff
    }, darkSteelMat);
    this._buildTrap('trap_laser', 'Piège Laser Plasma (Porte Sud)', {
      switchPos: new THREE.Vector3(0, 0, 32),
      consolePos: new THREE.Vector3(5.2, 0, 31.2),
      center: new THREE.Vector3(0, 0, 28),
      minX: -4.2, maxX: 4.2, minZ: 25.5, maxZ: 30.5,
      axis: 'x',
      colorHex: 0xff2a55
    }, darkSteelMat);

    this._buildRelayZones();

    this._buildWallBuy('smg', new THREE.Vector3(-27.3, 1.8, 12.0), Math.PI / 2);
    this._buildWallBuy('shotgun', new THREE.Vector3(27.3, 1.8, -12.0), -Math.PI / 2);
    this._buildWallBuy('ar', new THREE.Vector3(-46.0, 1.8, 33.3), Math.PI);
    this._buildWallBuy('railgun', new THREE.Vector3(125.2, 1.8, -32.0), -Math.PI / 2);
    this._buildWallBuy('lmg', new THREE.Vector3(-125.2, 1.8, 0.0), Math.PI / 2, 2750);

    // =========================================================================
    // 13. TONNEAUX EXPLOSIFS RÉPARTIS SUR LES 9 SECTEURS
    // =========================================================================
    this._buildBarrels();
    this._finalizeStaticBatches();
    this._buildColliderGrid();
  }

  _buildGrandBoulevard(signX, signZ, wallMat, pillarMat, sandbagMat) {
    // Enceinte extérieure fermant le boulevard (x: signX*40..signX*82, z: signZ*34..signZ*86)
    const W = 7.4;
    this._addBox(signX * 82, W / 2, signZ * 60, 1.0, W, 52, wallMat, { isWall: true });
    this._addBox(signX * 61, W / 2, signZ * 86, 42, W, 1.0, wallMat, { isWall: true });

    // Arches lumineuses, piliers stylisés et barricades de sacs de sable
    const accent = signZ < 0 ? 0x38bdf8 : 0xc084fc;
    this._buildNeonPillar(signX * 62, 0, signZ * 60, pillarMat, accent);
    this._buildStreetLamp(signX * 52, 0, signZ * 48, accent);
    this._buildStreetLamp(signX * 72, 0, signZ * 72, accent);
    this._buildSandbagCover(signX * 54, 0, signZ * 68, 5.0, 0.7 * signX * signZ, sandbagMat);
  }

  // ===========================================================================
  // NOUVEAUX GRANDS DÉCORS 3D STYLISÉS & POSTES RADIO
  // ===========================================================================

  _buildRadioPost(id, label, x, y, z, rotY, metalMat, sandbagMat) {
    const g = new THREE.Group();
    g.position.set(x, y, z);
    g.rotation.y = rotY;

    const oliveMat = new THREE.MeshStandardMaterial({ color: 0x2f3e2e, roughness: 0.75, metalness: 0.2 });
    const screenMat = new THREE.MeshStandardMaterial({ color: 0x22ff88, emissive: 0x10b981, emissiveIntensity: 2.0 });
    const amberMat = new THREE.MeshStandardMaterial({ color: 0xfacc15, emissive: 0xf59e0b, emissiveIntensity: 1.8 });
    const beaconMat = new THREE.MeshStandardMaterial({ color: 0x22ff88, emissive: 0x22ff88, emissiveIntensity: 2.4 });

    // Table blindée de communication + sacs de sable
    const desk = new THREE.Mesh(new THREE.BoxGeometry(2.5, 1.05, 1.25), metalMat);
    desk.position.y = 0.525;
    desk.castShadow = true;
    g.add(desk);

    const sbFront = new THREE.Mesh(new THREE.BoxGeometry(2.8, 0.65, 0.45), sandbagMat);
    sbFront.position.set(0, 0.325, -0.85);
    g.add(sbFront);

    // Auvent militaire sur 4 montants acier
    for (const [px, pz] of [[-1.3, -0.7], [1.3, -0.7], [-1.3, 0.7], [1.3, 0.7]]) {
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 2.8, 8), metalMat);
      pole.position.set(px, 1.4, pz);
      g.add(pole);
    }
    const canopy = new THREE.Mesh(new THREE.BoxGeometry(3.1, 0.14, 2.0), oliveMat);
    canopy.position.set(0, 2.82, 0);
    canopy.rotation.x = 0.08;
    g.add(canopy);

    // Émetteur-récepteur radio militaire multi-cadrans + écran oscilloscope vert + combiné
    const radioBox = new THREE.Mesh(new THREE.BoxGeometry(1.15, 0.58, 0.65), oliveMat);
    radioBox.position.set(-0.35, 1.34, 0);
    const oscScreen = new THREE.Mesh(new THREE.BoxGeometry(0.52, 0.28, 0.04), screenMat);
    oscScreen.position.set(-0.52, 1.38, 0.33);
    const dial1 = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 0.06, 12), amberMat);
    dial1.rotation.x = Math.PI / 2;
    dial1.position.set(-0.02, 1.42, 0.33);
    const laptop = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.38, 0.05), screenMat);
    laptop.position.set(0.65, 1.26, 0.08);
    laptop.rotation.x = -0.32;
    g.add(radioBox, oscScreen, dial1, laptop);

    // Panneau lumineux "POSTE RADIO — MERCENAIRES"
    const signTex = TextureFactory.createSignTexture('POSTE RADIO', 'RECRUTER PNJ [E]', '#22ff88');
    const sign = new THREE.Mesh(
      new THREE.PlaneGeometry(2.8, 0.88),
      new THREE.MeshBasicMaterial({ map: signTex, side: THREE.DoubleSide })
    );
    sign.position.set(0, 3.38, 0);
    g.add(sign);

    // Mât d'antenne radio haute portée (13.5m) + parabole tournante + balise émeraude
    const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.22, 13.5, 8), metalMat);
    mast.position.set(-1.15, 6.75, -0.55);
    g.add(mast);
    for (let h = 3; h <= 11; h += 2.5) {
      const ring = new THREE.Mesh(new THREE.TorusGeometry(0.32 - h * 0.015, 0.025, 6, 12), metalMat);
      ring.rotation.x = Math.PI / 2;
      ring.position.set(-1.15, h, -0.55);
      g.add(ring);
    }

    const dishMesh = new THREE.Group();
    dishMesh.position.set(-1.15, 11.8, -0.55);
    const dishCone = new THREE.Mesh(new THREE.ConeGeometry(0.65, 0.35, 14, 1, true), metalMat);
    dishCone.rotation.x = Math.PI / 2;
    dishMesh.add(dishCone);
    g.add(dishMesh);

    const beacon = new THREE.Mesh(new THREE.SphereGeometry(0.22, 10, 8), beaconMat);
    beacon.position.set(-1.15, 13.65, -0.55);
    g.add(beacon);

    // Anneau holographique vert au sol
    const floorRing = new THREE.Mesh(
      new THREE.RingGeometry(2.1, 2.45, 36),
      new THREE.MeshBasicMaterial({ color: 0x22ff88, transparent: true, opacity: 0.65, side: THREE.DoubleSide })
    );
    floorRing.rotation.x = -Math.PI / 2;
    floorRing.position.set(0, 0.03, 0.35);
    g.add(floorRing);

    const light = this._registerVirtualLight(0, 2.4, 0.6, 0x22ff88, 2.2, 14, 1.5, 3.0, g);
    void light;

    this.group.add(g);
    this.raycastMeshes.push(desk);
    this.colliders.push({
      minX: x - 1.5, maxX: x + 1.5,
      minY: 0, maxY: 2.8,
      minZ: z - 1.1, maxZ: z + 0.9,
      isWall: true
    });
    this.minimapRects.push({ x: x - 1.4, z: z - 1.0, w: 2.8, d: 2.0, color: '#22ff88' });

    this.radioPosts.push({
      id,
      label,
      pos: new THREE.Vector3(x, y, z),
      dishMesh,
      floorRing
    });
  }

  _buildCrashedHelicopter(x, y, z, rotY, metalMat) {
    const g = new THREE.Group();
    g.position.set(x, y, z);
    g.rotation.set(0.08, rotY, -0.14);

    const hullMat = PBRMaterials.get('green_metal_rust', 2, 2, { tint: 0xb8ccb4 });
    const glassMat = new THREE.MeshStandardMaterial({ color: 0x38bdf8, roughness: 0.15, metalness: 0.8, transparent: true, opacity: 0.42 });
    const fireMat = new THREE.MeshStandardMaterial({ color: 0xff6600, emissive: 0xff3b00, emissiveIntensity: 2.2 });

    // Fuselage profilé + nez vitré + poutre de queue
    const cabin = new THREE.Mesh(new THREE.BoxGeometry(2.5, 1.9, 5.4), hullMat);
    cabin.position.set(0, 1.15, 0);
    cabin.castShadow = true;
    const nose = new THREE.Mesh(new THREE.SphereGeometry(1.22, 12, 10), glassMat);
    nose.scale.set(0.95, 0.78, 1.25);
    nose.position.set(0, 1.0, -2.7);
    const tailBoom = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.58, 5.6, 10), hullMat);
    tailBoom.rotation.x = Math.PI / 2 - 0.12;
    tailBoom.position.set(0, 1.45, 5.1);
    const tailFin = new THREE.Mesh(new THREE.BoxGeometry(0.18, 1.8, 1.1), hullMat);
    tailFin.position.set(0, 2.2, 7.6);
    g.add(cabin, nose, tailBoom, tailFin);

    // Rotor principal à 4 pales tordues
    const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.35, 0.42, 0.6, 10), metalMat);
    hub.position.set(0, 2.35, -0.2);
    g.add(hub);
    for (let b = 0; b < 4; b++) {
      const blade = new THREE.Mesh(new THREE.BoxGeometry(5.6, 0.06, 0.32), metalMat);
      blade.position.set(0, 2.55, -0.2);
      blade.rotation.set(0.06 * (b % 2 === 0 ? 1 : -1), (b * Math.PI) / 2 + 0.3, 0.09);
      g.add(blade);
    }

    // Braises incandescentes & panache animé du moteur
    const ember = new THREE.Mesh(new THREE.DodecahedronGeometry(0.55, 0), fireMat);
    ember.position.set(0.8, 1.9, 0.5);
    const fireLight = this._registerVirtualLight(1.2, 2.4, 0.5, 0xff5500, 2.6, 14, 1.6, 3.4, g);
    void fireLight;
    g.add(ember);

    const sparkMat = new THREE.MeshBasicMaterial({ color: 0xff8c1a, transparent: true, opacity: 0.85 });
    for (let i = 0; i < 14; i++) {
      const sp = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.14, 0.14), sparkMat);
      const basePos = new THREE.Vector3(0.8 + (Math.random() - 0.5) * 0.9, 2.0, 0.5 + (Math.random() - 0.5) * 0.9);
      sp.position.copy(basePos);
      g.add(sp);
      this.heliEmbers.push({
        mesh: sp,
        basePos,
        phase: Math.random() * 5,
        speed: 1.4 + Math.random() * 1.4
      });
    }

    this.group.add(g);
    this.raycastMeshes.push(cabin);
    this.colliders.push({
      minX: x - 2.6, maxX: x + 2.6,
      minY: 0, maxY: 2.6,
      minZ: z - 3.6, maxZ: z + 4.4,
      isWall: true
    });
    this.minimapRects.push({ x: x - 2.4, z: z - 3.4, w: 4.8, d: 7.4, color: '#4d5d43' });
  }

  _buildTeslaArcNetwork(pairs) {
    const segs = 10;
    for (const [start, end] of pairs) {
      const pts = [];
      for (let i = 0; i <= segs; i++) {
        pts.push(new THREE.Vector3().lerpVectors(start, end, i / segs));
      }
      const geo = new THREE.BufferGeometry().setFromPoints(pts);
      const mat = new THREE.LineBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.9 });
      const line = new THREE.Line(geo, mat);
      line.visible = false;
      this.group.add(line);
      this.teslaBolts.push({ line, start: start.clone(), end: end.clone(), segs });
    }
  }

  _buildTeslaCoil(x, y, z, metalMat) {
    const g = new THREE.Group();
    g.position.set(x, y, z);
    const copperMat = new THREE.MeshStandardMaterial({ color: 0xd97742, roughness: 0.28, metalness: 0.88 });
    const chromeMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.16, metalness: 0.94 });
    const arcMat = new THREE.MeshStandardMaterial({ color: 0x00f0ff, emissive: 0x00d8ff, emissiveIntensity: 2.2 });

    const base = new THREE.Mesh(new THREE.CylinderGeometry(1.4, 1.7, 1.2, 12), metalMat);
    base.position.y = 0.6;
    const coil = new THREE.Mesh(new THREE.CylinderGeometry(0.75, 0.85, 5.2, 16), copperMat);
    coil.position.y = 3.8;
    coil.castShadow = true;
    g.add(base, coil);

    for (let r = 0; r < 3; r++) {
      const ring = new THREE.Mesh(new THREE.TorusGeometry(1.15 - r * 0.12, 0.16, 10, 22), chromeMat);
      ring.rotation.x = Math.PI / 2;
      ring.position.y = 6.6 + r * 0.55;
      g.add(ring);
    }
    const crown = new THREE.Mesh(new THREE.SphereGeometry(0.52, 12, 10), arcMat);
    crown.position.y = 8.3;
    g.add(crown);
    this.teslaArcs.push(crown);

    this.group.add(g);
    this.raycastMeshes.push(base, coil);
    this.colliders.push({
      minX: x - 1.6, maxX: x + 1.6,
      minY: 0, maxY: 8.5,
      minZ: z - 1.6, maxZ: z + 1.6,
      isWall: true
    });
    this.minimapRects.push({ x: x - 1.5, z: z - 1.5, w: 3.0, d: 3.0, color: '#0284c7' });
  }

  _buildCrystalCluster(x, y, z, scale, colorInt) {
    const g = new THREE.Group();
    g.position.set(x, y, z);
    const rockMat = this._getCachedStdMat('crys_rock', () => new THREE.MeshStandardMaterial({ color: 0x161c26, roughness: 0.9 }));
    const crysMat = this._getCachedStdMat(`crys_${colorInt}`, () => new THREE.MeshStandardMaterial({
      color: colorInt,
      emissive: colorInt,
      emissiveIntensity: 1.65,
      roughness: 0.16,
      metalness: 0.3
    }));

    const mound = new THREE.Mesh(new THREE.DodecahedronGeometry(1.8 * scale, 0), rockMat);
    mound.scale.y = 0.55;
    mound.position.y = 0.5 * scale;
    g.add(mound);

    const angles = [[0, 0, 0, 4.4], [0.32, 0, 0.28, 3.1], [-0.35, 0.4, -0.22, 2.9], [0.18, -0.5, -0.35, 2.5]];
    for (const [rx, ry, rz, h] of angles) {
      const spire = new THREE.Mesh(new THREE.ConeGeometry(0.52 * scale, h * scale, 6), crysMat);
      spire.position.set(rx * 1.4 * scale, (h * 0.45) * scale, rz * 1.4 * scale);
      spire.rotation.set(rx, ry, rz);
      g.add(spire);
    }

    this.group.add(g);
    this.colliders.push({
      minX: x - 1.7 * scale, maxX: x + 1.7 * scale,
      minY: 0, maxY: 4.5 * scale,
      minZ: z - 1.7 * scale, maxZ: z + 1.7 * scale,
      isWall: true
    });
    this.minimapRects.push({ x: x - 1.5 * scale, z: z - 1.5 * scale, w: 3 * scale, d: 3 * scale, color: '#10b981' });
  }

  _buildGiantRadarTower(x, y, z, metalMat) {
    const g = new THREE.Group();
    g.position.set(x, y, z);

    const ped = new THREE.Mesh(new THREE.CylinderGeometry(2.2, 3.0, 5.5, 12), metalMat);
    ped.position.y = 2.75;
    ped.castShadow = true;
    g.add(ped);

    const dishGroup = new THREE.Group();
    dishGroup.position.y = 7.4;
    const dishGeo = latheAlongZ(
      [
        [-2.2, 5.4],
        [-1.3, 4.0],
        [-0.5, 2.2],
        [0.0, 0.4]
      ],
      20
    );
    const dishMat = new THREE.MeshStandardMaterial({ color: 0xcbd5e1, roughness: 0.32, metalness: 0.82, side: THREE.DoubleSide });
    const dish = new THREE.Mesh(dishGeo, dishMat);
    dish.rotation.x = -0.55;
    const receiver = new THREE.Mesh(
      new THREE.SphereGeometry(0.48, 12, 10),
      new THREE.MeshStandardMaterial({ color: 0x00f0ff, emissive: 0x00d8ff, emissiveIntensity: 2.2 })
    );
    receiver.position.set(0, 1.9, -2.8);
    dishGroup.add(dish, receiver);
    g.add(dishGroup);
    this.radarDish = dishGroup;

    this.group.add(g);
    this.raycastMeshes.push(ped);
    this.colliders.push({
      minX: x - 3.0, maxX: x + 3.0,
      minY: 0, maxY: 9.0,
      minZ: z - 3.0, maxZ: z + 3.0,
      isWall: true
    });
    this.minimapRects.push({ x: x - 2.8, z: z - 2.8, w: 5.6, d: 5.6, color: '#38bdf8' });
  }

  _buildArmoredTrain(x, y, z, metalMat, hazardMat) {
    // Rails métalliques traversant le hangar
    for (const rz of [z - 1.1, z + 1.1]) {
      const rail = new THREE.Mesh(new THREE.BoxGeometry(76, 0.14, 0.18), metalMat);
      rail.position.set(0, 0.07, rz);
      this.group.add(rail);
    }
    const locoMat = PBRMaterials.get('metal_plate', 1, 1, { tint: 0x8ea0b8 });
    locoMat.userData.tileMeters = 3.2;
    const headlightMat = new THREE.MeshStandardMaterial({ color: 0xfff3c4, emissive: 0xfacc15, emissiveIntensity: 2.0 });

    const chassis = this._addBox(x, 1.65, z, 18.0, 2.7, 3.4, locoMat, { isWall: true, minimapColor: '#475569' });
    const turret = new THREE.Mesh(new THREE.BoxGeometry(6.5, 1.2, 2.8), hazardMat);
    turret.position.set(x - 2.5, 3.55, z);
    const lamp = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.32, 0.2, 12), headlightMat);
    lamp.rotation.z = Math.PI / 2;
    lamp.position.set(x - 9.05, 2.2, z);
    this.group.add(turret, lamp);
    return chassis;
  }

  _buildArmoredAPC(x, y, z, rotY, metalMat) {
    const g = new THREE.Group();
    g.position.set(x, y, z);
    g.rotation.y = rotY;
    const oliveMat = PBRMaterials.get('green_metal_rust', 2, 2, { tint: 0xb2c2a8 });
    const wheelMat = new THREE.MeshStandardMaterial({ color: 0x11151c, roughness: 0.9 });

    const hull = new THREE.Mesh(new THREE.BoxGeometry(3.0, 1.65, 6.4), oliveMat);
    hull.position.y = 1.25;
    hull.castShadow = true;
    const turret = new THREE.Mesh(new THREE.CylinderGeometry(0.85, 1.05, 0.75, 8), metalMat);
    turret.position.set(0, 2.45, -0.4);
    const cannon = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.11, 2.6, 8), metalMat);
    cannon.rotation.x = Math.PI / 2;
    cannon.position.set(0, 2.5, -2.0);
    g.add(hull, turret, cannon);

    for (const wz of [-2.1, 0, 2.1]) {
      for (const wx of [-1.55, 1.55]) {
        const w = new THREE.Mesh(new THREE.CylinderGeometry(0.58, 0.58, 0.42, 12), wheelMat);
        w.rotation.z = Math.PI / 2;
        w.position.set(wx, 0.58, wz);
        g.add(w);
      }
    }

    this.group.add(g);
    this.raycastMeshes.push(hull);
    this.colliders.push({
      minX: x - 2.4, maxX: x + 2.4,
      minY: 0, maxY: 2.8,
      minZ: z - 3.3, maxZ: z + 3.3,
      isWall: true
    });
    this.minimapRects.push({ x: x - 2.2, z: z - 3.1, w: 4.4, d: 6.2, color: '#4d5d43' });
  }

  _buildArtilleryCannon(x, y, z, rotY, metalMat) {
    const g = new THREE.Group();
    g.position.set(x, y, z);
    g.rotation.y = rotY;

    const base = new THREE.Mesh(new THREE.CylinderGeometry(2.6, 3.0, 0.9, 12), metalMat);
    base.position.y = 0.45;
    const shield = new THREE.Mesh(new THREE.BoxGeometry(3.4, 2.4, 0.45), metalMat);
    shield.position.set(0, 1.8, -0.8);
    shield.rotation.x = 0.28;
    const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.34, 8.5, 12), metalMat);
    barrel.position.set(0, 3.6, -3.4);
    barrel.rotation.x = Math.PI / 3;
    g.add(base, shield, barrel);

    this.group.add(g);
    this.raycastMeshes.push(base, shield);
    this.colliders.push({
      minX: x - 2.8, maxX: x + 2.8,
      minY: 0, maxY: 3.2,
      minZ: z - 2.8, maxZ: z + 2.8,
      isWall: true
    });
    this.minimapRects.push({ x: x - 2.5, z: z - 2.5, w: 5.0, d: 5.0, color: '#64748b' });
  }

  _buildCzechHedgehog(x, y, z, metalMat) {
    const g = new THREE.Group();
    g.position.set(x, y + 0.75, z);
    for (const [rx, ry, rz] of [[0.6, 0, 0.6], [-0.6, 0.5, 0.4], [0.2, -0.4, -0.7]]) {
      const beam = new THREE.Mesh(new THREE.BoxGeometry(0.22, 2.1, 0.22), metalMat);
      beam.rotation.set(rx, ry, rz);
      g.add(beam);
    }
    this.group.add(g);
    this.colliders.push({
      minX: x - 0.9, maxX: x + 0.9,
      minY: 0, maxY: 1.6,
      minZ: z - 0.9, maxZ: z + 0.9,
      isWall: true
    });
  }

  _buildFusionReactorSpire(x, y, z, metalMat) {
    const g = new THREE.Group();
    g.position.set(x, y, z);

    const coreMat = new THREE.MeshStandardMaterial({ color: 0xe879f9, emissive: 0xc026d3, emissiveIntensity: 2.3 });
    const goldMat = new THREE.MeshStandardMaterial({ color: 0xfacc15, roughness: 0.22, metalness: 0.9 });

    const base = new THREE.Mesh(new THREE.CylinderGeometry(3.2, 3.8, 1.4, 16), metalMat);
    base.position.y = 0.7;
    const beam = new THREE.Mesh(new THREE.CylinderGeometry(1.1, 1.1, 15, 16), coreMat);
    beam.position.y = 8.0;
    g.add(base, beam);

    for (let i = 0; i < 3; i++) {
      const ring = new THREE.Mesh(new THREE.TorusGeometry(2.6 + i * 0.45, 0.14, 10, 28), i % 2 === 0 ? goldMat : metalMat);
      ring.position.y = 4.2 + i * 2.6;
      ring.rotation.x = 0.5 * (i + 1);
      g.add(ring);
      this.reactorRings.push(ring);
    }

    this.group.add(g);
    this.raycastMeshes.push(base, beam);
    this.colliders.push({
      minX: x - 3.4, maxX: x + 3.4,
      minY: 0, maxY: 14,
      minZ: z - 3.4, maxZ: z + 3.4,
      isWall: true
    });
    this.minimapRects.push({ x: x - 3.2, z: z - 3.2, w: 6.4, d: 6.4, color: '#d946ef' });
  }

  _buildNeonPillar(x, y, z, pillarMat, neonHex) {
    this._addBox(x, 3.6, z, 2.6, 7.2, 2.6, pillarMat, { isWall: true });
    const stripMat = this._getCachedBasicMat(neonHex, 'strip');
    for (const [sx, sz] of [[-1.33, 0], [1.33, 0], [0, -1.33], [0, 1.33]]) {
      const strip = new THREE.Mesh(new THREE.BoxGeometry(0.14, 6.2, 0.14), stripMat);
      strip.position.set(x + sx, 3.6, z + sz);
      this.group.add(strip);
    }
  }

  _buildStreetLamp(x, y, z, glowHex) {
    const poleMat = this._getCachedStdMat('lamp_pole', () => new THREE.MeshStandardMaterial({ color: 0x1e293b, metalness: 0.75, roughness: 0.35 }));
    const bulbMat = this._getCachedBasicMat(glowHex, 'bulb');
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.10, 0.16, 5.8, 8), poleMat);
    pole.position.set(x, 2.9, z);
    const head = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.22, 0.45), poleMat);
    head.position.set(x, 5.85, z);
    const bulb = new THREE.Mesh(new THREE.BoxGeometry(0.75, 0.12, 0.32), bulbMat);
    bulb.position.set(x, 5.74, z);
    this.group.add(pole, head, bulb);
  }

  _buildCoolantPool(x, z, w, d, colorHex) {
    const pool = new THREE.Mesh(
      new THREE.PlaneGeometry(w, d),
      new THREE.MeshStandardMaterial({
        color: colorHex,
        emissive: colorHex,
        emissiveIntensity: 0.85,
        roughness: 0.12,
        metalness: 0.4
      })
    );
    pool.rotation.x = -Math.PI / 2;
    pool.position.set(x, 0.032, z);
    this.group.add(pool);
    this.minimapRects.push({ x: x - w / 2, z: z - d / 2, w, d, color: '#0d9488' });
  }

  // ===========================================================================
  // ÉLÉMENTS DE GAMEPLAY EXISTANTS (BARRICADES, PORTES, BOÎTE, PAP, PERKS)
  // ===========================================================================

  _buildCornerSpawnBunker(id, zoneId, cornerX, cornerZ, inwardX, _inwardZ, wallMat, hazardMat) {
    const signX = Math.sign(cornerX);
    const signZ = Math.sign(cornerZ);
    const innerFaceX = cornerX - signX * 3.4;
    const midZ = cornerZ - signZ * 1.8;

    this._addBox(cornerX - signX * 1.7, 3.6, cornerZ - signZ * 3.6, 3.6, 7.2, 0.6, wallMat, { isWall: true, minimap: false });
    this._addBox(innerFaceX, 0.5, midZ, 0.6, 1.0, 3.6, hazardMat, { isWall: true, isWindow: true, minimap: false });
    this._addBox(innerFaceX, 5.2, midZ, 0.6, 4.0, 3.6, wallMat, { isWall: true, minimap: false });

    const barPos = new THREE.Vector3(innerFaceX, 0, midZ);
    const outSpawn = new THREE.Vector3(cornerX - signX * 1.5, 0, midZ);
    const inEntry = new THREE.Vector3(innerFaceX + inwardX * 1.8, 0, midZ);
    this._createBarricadeObject(id, zoneId, barPos, outSpawn, inEntry, inwardX, 0, 'z');
  }

  _buildWallBarricade(id, zoneId, wx, wz, spanAxis, dirX, dirZ, outCoord, inCoord, wallMat, hazardMat) {
    if (spanAxis === 'z') {
      this._addBox(wx, 0.5, wz, 1.0, 1.0, 4.0, hazardMat, { isWall: true, isWindow: true });
      this._addBox(wx, 5.3, wz, 1.0, 4.2, 4.0, wallMat, { isWall: true });
      this._createBarricadeObject(
        id,
        zoneId,
        new THREE.Vector3(wx, 0, wz),
        new THREE.Vector3(outCoord, 0, wz),
        new THREE.Vector3(inCoord, 0, wz),
        dirX,
        dirZ,
        'z'
      );
    } else {
      this._addBox(wx, 0.5, wz, 4.0, 1.0, 1.0, hazardMat, { isWall: true, isWindow: true });
      this._addBox(wx, 5.3, wz, 4.0, 4.2, 1.0, wallMat, { isWall: true });
      this._createBarricadeObject(
        id,
        zoneId,
        new THREE.Vector3(wx, 0, wz),
        new THREE.Vector3(wx, 0, outCoord),
        new THREE.Vector3(wx, 0, inCoord),
        dirX,
        dirZ,
        'x'
      );
    }
  }

  _createBarricadeObject(id, zoneId, pos, outsideSpawnPos, insideEntryPos, dirX, dirZ, spanAxis) {
    const w = spanAxis === 'z' ? 0.8 : 3.6;
    const d = spanAxis === 'z' ? 3.6 : 0.8;
    const winCollider = {
      minX: pos.x - w / 2,
      maxX: pos.x + w / 2,
      minY: 0,
      maxY: 3.4,
      minZ: pos.z - d / 2,
      maxZ: pos.z + d / 2,
      isWall: true,
      isWindow: true,
      disabled: false
    };
    this.colliders.push(winCollider);

    const woodMat = PBRMaterials.get('weathered_planks', 1, 1);
    const plankMeshes = [];
    for (let i = 0; i < 5; i++) {
      const len = 3.2;
      const geo = spanAxis === 'z'
        ? new THREE.BoxGeometry(0.14, 0.24, len)
        : new THREE.BoxGeometry(len, 0.24, 0.14);
      const pm = new THREE.Mesh(geo, woodMat);
      pm.position.set(pos.x, 1.15 + i * 0.34, pos.z);
      if (spanAxis === 'z') pm.rotation.x = (i % 2 === 0 ? 0.06 : -0.06);
      else pm.rotation.z = (i % 2 === 0 ? 0.06 : -0.06);
      pm.castShadow = true;
      this.group.add(pm);
      plankMeshes.push(pm);
    }

    this.barricades.push({
      id,
      zoneId,
      pos: pos.clone(),
      outsideSpawnPos,
      insideEntryPos,
      dirX,
      dirZ,
      planks: 5,
      maxPlanks: 5,
      plankMeshes,
      collider: winCollider
    });
  }

  _buildDoor(id, label, cost, cx, cz, w, h, d, connects) {
    const doorMat = PBRMaterials.get('painted_metal_shutter', 1, 1, {
      tint: 0x8a3a42,
      emissive: 0x4a0e14,
      emissiveIntensity: 0.42
    });
    doorMat.userData.tileMeters = 3.2;
    const { mesh, collider } = this._addBox(cx, h / 2, cz, w, h, d, doorMat, {
      isWall: true,
      minimapColor: '#ef4444'
    });
    const stripe = new THREE.Mesh(
      new THREE.BoxGeometry(w + 0.06, 0.38, d + 0.06),
      new THREE.MeshBasicMaterial({ color: 0xf59e0b })
    );
    mesh.add(stripe);

    this.doors.push({
      id,
      label,
      cost,
      pos: new THREE.Vector3(cx, 0, cz),
      baseY: h / 2,
      mesh,
      collider,
      open: false,
      animProgress: 0,
      connects
    });
  }

  _buildSectorSign(x, y, z, rotY, title, sub, accentHex) {
    const tex = TextureFactory.createSignTexture(title, sub, accentHex);
    const mesh = new THREE.Mesh(
      new THREE.PlaneGeometry(6.4, 2.0),
      new THREE.MeshBasicMaterial({ map: tex, side: THREE.DoubleSide })
    );
    mesh.position.set(x, y, z);
    mesh.rotation.y = rotY;
    this.group.add(mesh);
  }

  _buildSandbagCover(x, _y, z, len, rotY, mat) {
    const w = Math.abs(Math.sin(rotY)) < 0.5 ? len : 1.1;
    const d = Math.abs(Math.sin(rotY)) < 0.5 ? 1.1 : len;
    this._addBox(x, 0.6, z, w, 1.2, d, mat, { isWall: false, minimapColor: '#78664a' });
  }

  _buildContainer(x, _y, z, w, h, d, colorInt) {
    const mat = PBRMaterials.get('corrugated_iron_02', 1, 1, { tint: colorInt || 0x4a6b8a });
    mat.userData.tileMeters = 3.0;
    this._addBox(x, h / 2, z, w, h, d, mat, { isWall: true, minimapColor: '#334155' });
  }

  _buildGenerator(x, y, z, metalMat, hazardMat) {
    const g = new THREE.Group();
    g.position.set(x, y, z);
    const body = new THREE.Mesh(new THREE.CylinderGeometry(1.4, 1.5, 3.4, 14), metalMat);
    body.rotation.z = Math.PI / 2;
    body.position.y = 1.6;
    body.castShadow = true;
    const base = new THREE.Mesh(new THREE.BoxGeometry(4.2, 0.6, 3.0), hazardMat);
    base.position.y = 0.3;
    const fan = new THREE.Mesh(
      new THREE.BoxGeometry(0.15, 2.1, 0.36),
      new THREE.MeshStandardMaterial({ color: 0x38bdf8, emissive: 0x0284c7, emissiveIntensity: 0.9 })
    );
    fan.position.set(1.8, 1.6, 0);
    g.add(body, base, fan);
    this.fans.push(fan);
    this.group.add(g);
    this.raycastMeshes.push(body, base);
    this.colliders.push({
      minX: x - 2.1, maxX: x + 2.1,
      minY: 0, maxY: 3.2,
      minZ: z - 1.5, maxZ: z + 1.5,
      isWall: true
    });
    this.minimapRects.push({ x: x - 2.0, z: z - 1.5, w: 4.0, d: 3.0, color: '#475569' });
  }

  _buildBioTank(x, y, z, metalMat) {
    const g = new THREE.Group();
    g.position.set(x, y, z);
    const base = new THREE.Mesh(new THREE.CylinderGeometry(1.3, 1.45, 0.7, 12), metalMat);
    base.position.y = 0.35;
    const cap = new THREE.Mesh(new THREE.CylinderGeometry(1.35, 1.35, 0.6, 12), metalMat);
    cap.position.y = 3.9;
    const glass = new THREE.Mesh(
      new THREE.CylinderGeometry(1.05, 1.05, 3.0, 14),
      new THREE.MeshStandardMaterial({ color: 0x22ff88, emissive: 0x16a34a, emissiveIntensity: 0.95, transparent: true, opacity: 0.48 })
    );
    glass.position.y = 2.15;
    const crystal = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.65, 0),
      new THREE.MeshStandardMaterial({ color: 0x4ade80, emissive: 0x22ff55, emissiveIntensity: 1.9 })
    );
    crystal.position.y = 2.15;
    g.add(base, glass, crystal, cap);
    this.group.add(g);
    this.raycastMeshes.push(base, glass, cap);
    this.colliders.push({
      minX: x - 1.35, maxX: x + 1.35,
      minY: 0, maxY: 4.2,
      minZ: z - 1.35, maxZ: z + 1.35,
      isWall: true
    });
    this.minimapRects.push({ x: x - 1.35, z: z - 1.35, w: 2.7, d: 2.7, color: '#15803d' });
  }

  _buildPowerSwitch(x, _y, z, metalMat) {
    const consoleMesh = this._addBox(x, 1.15, z, 1.4, 2.3, 1.8, metalMat, { isWall: true, minimapColor: '#facc15' });
    this.powerIndicatorMat = new THREE.MeshStandardMaterial({
      color: 0xff2233,
      emissive: 0xff0000,
      emissiveIntensity: 2.2
    });
    const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.24, 10, 8), this.powerIndicatorMat);
    bulb.position.set(x + 0.6, 2.3, z);
    this.group.add(bulb);

    const leverPivot = new THREE.Group();
    leverPivot.position.set(x + 0.74, 1.45, z);
    const arm = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.95, 0.14), new THREE.MeshStandardMaterial({ color: 0xfacc15 }));
    arm.position.y = 0.42;
    const handle = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.1, 0.46, 8), new THREE.MeshStandardMaterial({ color: 0xdc2626 }));
    handle.rotation.x = Math.PI / 2;
    handle.position.y = 0.9;
    leverPivot.add(arm, handle);
    leverPivot.rotation.z = -0.65;
    this.group.add(leverPivot);
    this.powerLever = leverPivot;
    consoleMesh.mesh.userData.isPower = true;
  }

  _buildMysteryBox(x, y, z) {
    this.mysteryBox.pos.set(x, y, z);
    const woodMat = PBRMaterials.get('weathered_planks', 1, 1);
    woodMat.userData.tileMeters = 2.2;
    const trimMat = new THREE.MeshStandardMaterial({ color: 0xf59e0b, emissive: 0xb45309, emissiveIntensity: 0.75, metalness: 0.6 });

    const base = this._addBox(x, 0.48, z, 2.8, 0.96, 1.4, woodMat, { isWall: true, minimapColor: '#facc15' });
    base.mesh.userData.isMysteryBox = true;

    const lidGroup = new THREE.Group();
    lidGroup.position.set(x, 0.96, z - 0.68);
    const lid = new THREE.Mesh(new THREE.BoxGeometry(2.84, 0.22, 1.42), woodMat);
    lid.position.set(0, 0.11, 0.68);
    const qMark = new THREE.Mesh(new THREE.BoxGeometry(0.58, 0.05, 0.58), trimMat);
    qMark.position.set(0, 0.24, 0.68);
    lidGroup.add(lid, qMark);
    this.group.add(lidGroup);
    this.mysteryBox.lidGroup = lidGroup;

    const beam = new THREE.Mesh(
      new THREE.CylinderGeometry(0.46, 0.78, 65, 12, 1, true),
      new THREE.MeshBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.22, side: THREE.DoubleSide, depthWrite: false })
    );
    beam.position.set(x, 32, z);
    this.group.add(beam);
    this.mysteryBox.beamMesh = beam;

    const light = this._registerVirtualLight(x, 2.3, z, 0x38bdf8, 2.6, 16, 1.5, 3.4);
    this.mysteryBox.light = light;
  }

  _buildPackAPunch(x, y, z) {
    this.packAPunchPos.set(x, y, z - 1.5);
    const bodyMat = new THREE.MeshStandardMaterial({ color: 0x24123b, roughness: 0.32, metalness: 0.75 });
    const neonMat = new THREE.MeshStandardMaterial({ color: 0xd946ef, emissive: 0xa21caf, emissiveIntensity: 1.9 });
    const goldMat = new THREE.MeshStandardMaterial({ color: 0xfacc15, emissive: 0xca8a04, emissiveIntensity: 0.9, metalness: 0.88 });

    this._addBox(x, y + 1.4, z, 3.0, 2.8, 1.7, bodyMat, { isWall: true, minimapColor: '#d946ef' });
    const arch = new THREE.Mesh(new THREE.BoxGeometry(3.2, 0.3, 1.85), neonMat);
    arch.position.set(x, y + 2.95, z);
    this.group.add(arch);

    for (const rx of [-0.58, 0.58]) {
      const roller = new THREE.Mesh(new THREE.CylinderGeometry(0.26, 0.26, 1.0, 10), goldMat);
      roller.rotation.z = Math.PI / 2;
      roller.position.set(x + rx, y + 1.45, z - 0.9);
      this.group.add(roller);
      this.papRollers.push(roller);
    }

    this.papRing = new THREE.Mesh(
      new THREE.RingGeometry(2.0, 2.4, 36),
      new THREE.MeshBasicMaterial({ color: 0xd946ef, transparent: true, opacity: 0.72, side: THREE.DoubleSide })
    );
    this.papRing.rotation.x = -Math.PI / 2;
    this.papRing.position.set(x, y + 0.04, z - 1.8);
    this.group.add(this.papRing);
  }

  _buildPerkMachine(perkId, pos, rotY) {
    const cfg = PERKS[perkId];
    if (!cfg) return;
    const g = new THREE.Group();
    g.position.copy(pos);
    g.rotation.y = rotY;

    const bodyMat = new THREE.MeshStandardMaterial({ color: cfg.int, roughness: 0.32, metalness: 0.58 });
    const trimMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.22, metalness: 0.85 });
    const screenMat = new THREE.MeshStandardMaterial({ color: cfg.int, emissive: cfg.int, emissiveIntensity: 1.6 });

    const body = new THREE.Mesh(new THREE.BoxGeometry(1.2, 2.5, 0.98), bodyMat);
    body.position.y = 1.25;
    body.castShadow = true;
    const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.6, 0.65, 0.45, 12), trimMat);
    cap.position.y = 2.7;
    const screen = new THREE.Mesh(new THREE.BoxGeometry(0.78, 0.68, 0.08), screenMat);
    screen.position.set(0, 1.88, 0.50);
    const crest = new THREE.Mesh(new THREE.OctahedronGeometry(0.3, 0), screenMat);
    crest.position.y = 3.22;
    g.add(body, cap, screen, crest);
    this.group.add(g);

    const light = this._registerVirtualLight(pos.x, pos.y + 2.6, pos.z, cfg.int, 1.7, 11, 1.5, 2.6);

    this.raycastMeshes.push(body);
    this.colliders.push({
      minX: pos.x - 0.68, maxX: pos.x + 0.68,
      minY: 0, maxY: 2.85,
      minZ: pos.z - 0.68, maxZ: pos.z + 0.68,
      isWall: true
    });
    this.minimapRects.push({ x: pos.x - 0.6, z: pos.z - 0.6, w: 1.2, d: 1.2, color: cfg.color });

    this.perkMachines.push({ id: perkId, cfg, pos: pos.clone(), group: g, light, screenMat, crest });
  }

  _buildWallBuy(weaponId, pos, rotY, customCost = null) {
    const wCfg = WEAPONS[weaponId];
    if (!wCfg) return;
    const cost = customCost || wCfg.wallCost || 2000;
    const wbGroup = new THREE.Group();
    wbGroup.position.copy(pos);
    wbGroup.rotation.y = rotY;

    const tex = TextureFactory.createWallBuyTexture(wCfg.shortName, cost);
    const plaque = new THREE.Mesh(
      new THREE.PlaneGeometry(2.2, 1.3),
      new THREE.MeshBasicMaterial({ map: tex, side: THREE.DoubleSide })
    );
    wbGroup.add(plaque);

    const bracketMat = new THREE.MeshStandardMaterial({ color: 0x334155, metalness: 0.82, roughness: 0.32 });
    for (const bx of [-0.42, 0.38]) {
      const hook = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.08, 0.16), bracketMat);
      hook.position.set(bx, -0.06, 0.07);
      wbGroup.add(hook);
    }

    const weapon3D = buildWorldWeaponMesh(weaponId);
    weapon3D.scale.setScalar(1.55);
    weapon3D.position.set(-0.18, -0.02, 0.13);
    weapon3D.rotation.y = -Math.PI / 2;
    wbGroup.add(weapon3D);

    this._registerVirtualLight(0, 0.15, 0.55, 0x38bdf8, 0.95, 6.0, 1.6, 1.8, wbGroup);

    this.group.add(wbGroup);
    this.wallBuys.push({
      id: `wb_${weaponId}`,
      weaponId,
      name: wCfg.name,
      cost,
      ammoCost: Math.round(cost * 0.5),
      pos: pos.clone()
    });
  }

  _buildArrivalPad(x, y, z, metalMat) {
    const pad = new THREE.Mesh(new THREE.CylinderGeometry(2.3, 2.5, 0.14, 24), metalMat);
    pad.position.set(x, y + 0.07, z);
    pad.receiveShadow = true;
    const ring = new THREE.Mesh(
      new THREE.RingGeometry(1.85, 2.25, 32),
      new THREE.MeshBasicMaterial({ color: 0x00f0ff, transparent: true, opacity: 0.7, side: THREE.DoubleSide })
    );
    ring.rotation.x = -Math.PI / 2;
    ring.position.set(x, y + 0.15, z);
    this.group.add(pad, ring);
    this.arrivalRing = ring;
  }

  _buildTeleporter(id, label, x, y, z, destPos, metalMat) {
    const g = new THREE.Group();
    g.position.set(x, y, z);

    const pad = new THREE.Mesh(new THREE.CylinderGeometry(2.0, 2.2, 0.22, 24), metalMat);
    pad.position.y = 0.11;
    pad.receiveShadow = true;
    g.add(pad);

    const coreMat = new THREE.MeshStandardMaterial({
      color: 0x00f0ff,
      emissive: 0x00d8ff,
      emissiveIntensity: 1.8,
      transparent: true,
      opacity: 0.65
    });
    const ringMesh = new THREE.Mesh(new THREE.TorusGeometry(1.85, 0.09, 10, 32), coreMat);
    ringMesh.rotation.x = Math.PI / 2;
    ringMesh.position.y = 0.28;
    g.add(ringMesh);

    const portalArch = new THREE.Mesh(new THREE.TorusGeometry(2.0, 0.11, 10, 28, Math.PI), metalMat);
    portalArch.position.y = 1.65;
    g.add(portalArch);

    const coreMesh = new THREE.Mesh(
      new THREE.CylinderGeometry(1.45, 1.45, 3.2, 18, 1, true),
      new THREE.MeshBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.16, side: THREE.DoubleSide, depthWrite: false })
    );
    coreMesh.position.y = 1.7;
    g.add(coreMesh);

    const light = this._registerVirtualLight(0, 2.2, 0, 0x00f0ff, 2.2, 14, 1.5, 3.2, g);

    this.group.add(g);
    this.minimapRects.push({ x: x - 1.8, z: z - 1.8, w: 3.6, d: 3.6, color: '#00f0ff' });

    this.teleporters.push({
      id,
      label,
      pos: new THREE.Vector3(x, y, z),
      dest: destPos.clone(),
      cooldown: 0,
      ringMesh,
      coreMesh,
      coreMat,
      light
    });
  }

  _buildTrap(id, label, cfg, metalMat) {
    const g = new THREE.Group();
    const { switchPos, consolePos, center, minX, maxX, minZ, maxZ, axis, colorHex } = cfg;

    // Borne latérale pour ne jamais obstruer le passage
    const post = this._addBox(consolePos.x, 0.85, consolePos.z, 0.72, 1.7, 0.72, metalMat, { isWall: true, minimapColor: '#f59e0b' });
    post.mesh.userData.isTrapSwitch = id;

    const statusMat = new THREE.MeshStandardMaterial({
      color: 0xfacc15,
      emissive: 0xf59e0b,
      emissiveIntensity: 1.8
    });
    const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.18, 10, 8), statusMat);
    bulb.position.set(consolePos.x, 1.85, consolePos.z);
    g.add(bulb);

    // Groupe des faisceaux / arcs actifs dans l'ouverture du portail
    const beamGroup = new THREE.Group();
    beamGroup.visible = false;
    const beams = [];
    const beamMat = new THREE.MeshBasicMaterial({ color: colorHex, transparent: true, opacity: 0.85 });

    for (let i = 0; i < 4; i++) {
      const h = 0.65 + i * 0.82;
      if (axis === 'z') {
        const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.055, 7.6, 8), beamMat);
        bar.rotation.x = Math.PI / 2;
        bar.position.set(center.x, h, center.z);
        beamGroup.add(bar);
        beams.push({ mesh: bar, baseY: h, phase: i * 1.1 });
      } else {
        const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.055, 7.6, 8), beamMat);
        bar.rotation.z = Math.PI / 2;
        bar.position.set(center.x, h, center.z);
        beamGroup.add(bar);
        beams.push({ mesh: bar, baseY: h, phase: i * 1.1 });
      }
    }

    const trapLight = this._registerVirtualLight(center.x, 2.4, center.z, colorHex, 0, 14, 1.5, 0);
    g.add(beamGroup);
    this.group.add(g);

    this.traps.push({
      id,
      label,
      cost: 1000,
      pos: switchPos.clone(),
      consolePos: consolePos.clone(),
      center: center.clone(),
      minX,
      maxX,
      minZ,
      maxZ,
      axis,
      colorHex,
      activeTimer: 0,
      cooldownTimer: 0,
      duration: 22,
      cooldown: 35,
      tickTimer: 0,
      beamGroup,
      beams,
      light: trapLight,
      statusMat
    });
  }

  _buildRelayZones() {
    const spots = [
      { id: 'relay_courtyard', zoneId: 'courtyard', label: 'Relais Esplanade Alpha', x: 0, z: 14 },
      { id: 'relay_west', zoneId: 'west', label: 'Relais Centrale Tesla', x: -52, z: 0 },
      { id: 'relay_east', zoneId: 'east', label: 'Relais Labo Cryo-115', x: 50, z: -6 },
      { id: 'relay_north', zoneId: 'north', label: 'Relais Hangar Blindé', x: 0, z: -40 }
    ];

    for (const s of spots) {
      const ringMesh = new THREE.Mesh(
        new THREE.RingGeometry(5.1, 5.5, 44),
        new THREE.MeshBasicMaterial({ color: 0x22ff88, transparent: true, opacity: 0.78, side: THREE.DoubleSide })
      );
      ringMesh.rotation.x = -Math.PI / 2;
      ringMesh.position.set(s.x, 0.045, s.z);
      ringMesh.visible = false;

      const beaconMesh = new THREE.Mesh(
        new THREE.CylinderGeometry(0.16, 0.28, 18, 12, 1, true),
        new THREE.MeshBasicMaterial({ color: 0x22ff88, transparent: true, opacity: 0.26, side: THREE.DoubleSide, depthWrite: false })
      );
      beaconMesh.position.set(s.x, 9, s.z);
      beaconMesh.visible = false;

      const light = this._registerVirtualLight(s.x, 2.2, s.z, 0x22ff88, 0, 14, 1.5, 0);

      this.group.add(ringMesh, beaconMesh);
      this.relayZones.push({
        id: s.id,
        zoneId: s.zoneId,
        label: s.label,
        pos: new THREE.Vector3(s.x, 0, s.z),
        radius: 5.5,
        active: false,
        ringMesh,
        beaconMesh,
        light
      });
    }
  }

  _buildBarrels() {
    const barrelTex = TextureFactory.createBarrelTexture();
    const barrelMat = new THREE.MeshStandardMaterial({ map: barrelTex, roughness: 0.42, metalness: 0.32 });
    const sharedBarrelGeo = new THREE.CylinderGeometry(0.52, 0.52, 1.38, 14);
    const barrelCoords = [
      [-18, 0, -6], [18, 0, 6],
      [-50, 0, -8], [-50, 0, 8], [-100, 0, -14], [-100, 0, 14],
      [48, 0, -8], [48, 0, 8], [96, 0, -14], [96, 0, 14],
      [-14, 0, -56], [14, 0, -56], [0, 0, -98],
      [-14, 0, 56], [14, 0, 56], [0, 0, 102],
      [-60, 0, -56], [60, 0, -56], [-60, 0, 56], [60, 0, 56]
    ];

    barrelCoords.forEach(([x, y, z], index) => {
      const mesh = new THREE.Mesh(sharedBarrelGeo, barrelMat);
      mesh.position.set(x, y + 0.69, z);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      mesh.userData = { barrelId: index };
      this.group.add(mesh);
      this.barrelMeshes.push(mesh);

      this.barrels.push({
        id: index,
        pos: new THREE.Vector3(x, y + 0.69, z),
        mesh,
        hp: 40,
        alive: true,
        respawnCounter: 0
      });
    });
    this._barrelsDirty = true;
  }

  markBarrelsDirty() {
    this._barrelsDirty = true;
  }

  getAliveBarrelMeshes() {
    if (this._barrelsDirty) {
      this._aliveBarrelMeshes.length = 0;
      for (let i = 0; i < this.barrels.length; i++) {
        if (this.barrels[i].alive) this._aliveBarrelMeshes.push(this.barrels[i].mesh);
      }
      this._barrelsDirty = false;
    }
    return this._aliveBarrelMeshes;
  }

  _finalizeStaticBatches() {
    const exemptSet = new Set();
    const markExempt = (obj) => {
      if (!obj) return;
      obj.traverse((child) => exemptSet.add(child));
    };

    markExempt(this.milkyWayDome);
    markExempt(this.sporesPoints);
    markExempt(this.moonMesh);
    for (const c of this.beaconCones) markExempt(c);
    markExempt(this.armoryCrystal);
    markExempt(this.armoryRing);
    markExempt(this.arrivalRing);
    markExempt(this.papRing);
    for (const r of this.papRollers) markExempt(r);
    for (const f of this.fans) markExempt(f);
    for (const r of this.reactorRings) markExempt(r);
    markExempt(this.radarDish);
    markExempt(this.powerLever);
    for (const t of this.teslaArcs) markExempt(t);
    for (const tb of this.teslaBolts) markExempt(tb.line);
    for (const e of this.heliEmbers) markExempt(e.mesh);
    for (const d of this.doors) markExempt(d.mesh);
    for (const b of this.barricades) {
      for (const pm of b.plankMeshes) markExempt(pm);
    }
    for (const b of this.barrels) markExempt(b.mesh);
    for (const rp of this.radioPosts) {
      markExempt(rp.dishMesh);
      markExempt(rp.floorRing);
    }
    for (const pm of this.perkMachines) markExempt(pm.crest);
    for (const tp of this.teleporters) {
      markExempt(tp.ringMesh);
      markExempt(tp.coreMesh);
    }
    for (const tr of this.traps) markExempt(tr.beamGroup);
    for (const rz of this.relayZones) {
      markExempt(rz.ringMesh);
      markExempt(rz.beaconMesh);
    }
    markExempt(this.mysteryBox.lidGroup);
    markExempt(this.mysteryBox.beamMesh);

    this.group.updateMatrixWorld(true);
    const raycastSet = new Set(this.raycastMeshes);
    const buckets = new Map();
    const worldPos = new THREE.Vector3();

    this.group.traverse((obj) => {
      if (!obj.isMesh || exemptSet.has(obj)) return;
      if (Array.isArray(obj.material) || !obj.material || obj.material.transparent) return;

      worldPos.setFromMatrixPosition(obj.matrixWorld);
      const sx = Math.max(-1, Math.min(1, Math.round(worldPos.x / 76)));
      const sz = Math.max(-1, Math.min(1, Math.round(worldPos.z / 76)));
      const isRc = raycastSet.has(obj) ? 1 : 0;
      const castS = obj.castShadow ? 1 : 0;
      const key = `${obj.material.uuid}|${sx},${sz}|${isRc}|${castS}`;
      let bucket = buckets.get(key);
      if (!bucket) {
        bucket = { material: obj.material, isRc: isRc === 1, castShadow: castS === 1, meshes: [] };
        buckets.set(key, bucket);
      }
      bucket.meshes.push(obj);
    });

    for (const bucket of buckets.values()) {
      if (bucket.meshes.length < 2) continue;
      const geos = [];
      for (const m of bucket.meshes) {
        const g = m.geometry.index ? m.geometry.toNonIndexed() : m.geometry.clone();
        g.applyMatrix4(m.matrixWorld);
        if (!g.attributes.normal) g.computeVertexNormals();
        if (!g.attributes.uv) {
          g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2));
        }
        for (const attr of Object.keys(g.attributes)) {
          if (attr !== 'position' && attr !== 'normal' && attr !== 'uv') {
            g.deleteAttribute(attr);
          }
        }
        g.morphAttributes = {};
        geos.push(g);
      }

      const mergedGeo = mergeGeometries(geos, false);
      for (const g of geos) g.dispose();
      if (!mergedGeo) continue;

      mergedGeo.computeBoundingBox();
      mergedGeo.computeBoundingSphere();

      const mergedMesh = new THREE.Mesh(mergedGeo, bucket.material);
      mergedMesh.castShadow = bucket.castShadow;
      mergedMesh.receiveShadow = true;
      mergedMesh.matrixAutoUpdate = false;
      mergedMesh.updateMatrix();
      this.group.add(mergedMesh);

      for (const m of bucket.meshes) {
        if (m.parent) m.parent.remove(m);
        raycastSet.delete(m);
      }
      if (bucket.isRc) {
        raycastSet.add(mergedMesh);
      }
    }

    this.raycastMeshes = Array.from(raycastSet);
  }

  _cellKey(cx, cz) {
    return (cx + 32) * 64 + (cz + 32);
  }

  _buildColliderGrid() {
    this.colliderGrid.clear();
    const cs = this.colliderGridCell;
    for (let i = 0; i < this.colliders.length; i++) {
      const c = this.colliders[i];
      const minCX = Math.floor(c.minX / cs);
      const maxCX = Math.floor(c.maxX / cs);
      const minCZ = Math.floor(c.minZ / cs);
      const maxCZ = Math.floor(c.maxZ / cs);
      for (let cx = minCX; cx <= maxCX; cx++) {
        for (let cz = minCZ; cz <= maxCZ; cz++) {
          const k = this._cellKey(cx, cz);
          let arr = this.colliderGrid.get(k);
          if (!arr) {
            arr = [];
            this.colliderGrid.set(k, arr);
          }
          arr.push(c);
        }
      }
    }
  }

  _buildNavGraph() {
    // Graphe de navigation couvrant intégralement les 9 secteurs + 4 boulevards (260x260m)
    this.navNodes = [
      // Esplanade Centrale
      { id: 'c_mid', zone: 'courtyard', pos: new THREE.Vector3(0, 0, 10), neighbors: ['c_w', 'c_e', 'c_n', 'c_s'] },
      { id: 'c_w', zone: 'courtyard', pos: new THREE.Vector3(-21, 0, 0), neighbors: ['c_mid', 'd_w'] },
      { id: 'c_e', zone: 'courtyard', pos: new THREE.Vector3(21, 0, 0), neighbors: ['c_mid', 'd_e'] },
      { id: 'c_n', zone: 'courtyard', pos: new THREE.Vector3(0, 0, -21), neighbors: ['c_mid', 'd_n'] },
      { id: 'c_s', zone: 'courtyard', pos: new THREE.Vector3(0, 0, 21), neighbors: ['c_mid', 'd_s'] },

      // Ouest : Centrale Tesla & Mines 115
      { id: 'd_w', zone: 'west', pos: new THREE.Vector3(-28, 0, 0), neighbors: ['c_w', 'w_mid'], door: 'door_west' },
      { id: 'w_mid', zone: 'west', pos: new THREE.Vector3(-52, 0, 0), neighbors: ['d_w', 'w_back', 'w_nw', 'w_sw'] },
      { id: 'w_back', zone: 'west', pos: new THREE.Vector3(-73, 0, 0), neighbors: ['w_mid', 'd_fw'] },
      { id: 'w_nw', zone: 'west', pos: new THREE.Vector3(-58, 0, -27), neighbors: ['w_mid', 'd_nw'] },
      { id: 'w_sw', zone: 'west', pos: new THREE.Vector3(-58, 0, 27), neighbors: ['w_mid', 'd_sw'] },
      { id: 'd_fw', zone: 'far_west', pos: new THREE.Vector3(-82, 0, 0), neighbors: ['w_back', 'fw_mid'], door: 'door_far_west' },
      { id: 'fw_mid', zone: 'far_west', pos: new THREE.Vector3(-98, 0, 0), neighbors: ['d_fw', 'fw_n', 'fw_s'] },
      { id: 'fw_n', zone: 'far_west', pos: new THREE.Vector3(-114, 0, -20), neighbors: ['fw_mid'] },
      { id: 'fw_s', zone: 'far_west', pos: new THREE.Vector3(-114, 0, 20), neighbors: ['fw_mid'] },

      // Est : Labo Cryo-115 & Observatoire Radar
      { id: 'd_e', zone: 'east', pos: new THREE.Vector3(28, 0, 0), neighbors: ['c_e', 'e_mid'], door: 'door_east' },
      { id: 'e_mid', zone: 'east', pos: new THREE.Vector3(52, 0, 0), neighbors: ['d_e', 'e_back', 'e_ne', 'e_se'] },
      { id: 'e_back', zone: 'east', pos: new THREE.Vector3(73, 0, 0), neighbors: ['e_mid', 'd_fe'] },
      { id: 'e_ne', zone: 'east', pos: new THREE.Vector3(58, 0, -27), neighbors: ['e_mid', 'd_ne'] },
      { id: 'e_se', zone: 'east', pos: new THREE.Vector3(58, 0, 27), neighbors: ['e_mid', 'd_se'] },
      { id: 'd_fe', zone: 'far_east', pos: new THREE.Vector3(82, 0, 0), neighbors: ['e_back', 'fe_mid'], door: 'door_far_east' },
      { id: 'fe_mid', zone: 'far_east', pos: new THREE.Vector3(96, 0, 0), neighbors: ['d_fe', 'fe_n', 'fe_s'] },
      { id: 'fe_n', zone: 'far_east', pos: new THREE.Vector3(114, 0, -22), neighbors: ['fe_mid'] },
      { id: 'fe_s', zone: 'far_east', pos: new THREE.Vector3(114, 0, 22), neighbors: ['fe_mid'] },

      // Nord : Gare Blindée & Bastion d'Artillerie
      { id: 'd_n', zone: 'north', pos: new THREE.Vector3(0, 0, -28), neighbors: ['c_n', 'n_mid'], door: 'door_north' },
      { id: 'n_mid', zone: 'north', pos: new THREE.Vector3(0, 0, -44), neighbors: ['d_n', 'n_back', 'n_nw', 'n_ne'] },
      { id: 'n_nw', zone: 'north', pos: new THREE.Vector3(-36, 0, -60), neighbors: ['n_mid', 'blvd_nw', 'n_back'] },
      { id: 'n_ne', zone: 'north', pos: new THREE.Vector3(36, 0, -60), neighbors: ['n_mid', 'blvd_ne', 'n_back'] },
      { id: 'n_back', zone: 'north', pos: new THREE.Vector3(0, 0, -80), neighbors: ['n_nw', 'n_ne', 'd_fn'] },
      { id: 'd_fn', zone: 'far_north', pos: new THREE.Vector3(0, 0, -86), neighbors: ['n_back', 'fn_mid'], door: 'door_far_north' },
      { id: 'fn_mid', zone: 'far_north', pos: new THREE.Vector3(0, 0, -98), neighbors: ['d_fn', 'fn_w', 'fn_e'] },
      { id: 'fn_w', zone: 'far_north', pos: new THREE.Vector3(-42, 0, -102), neighbors: ['fn_mid'] },
      { id: 'fn_e', zone: 'far_north', pos: new THREE.Vector3(42, 0, -102), neighbors: ['fn_mid'] },

      // Sud : Cathédrale Réacteur & Bassin Bio-Omega
      { id: 'd_s', zone: 'south', pos: new THREE.Vector3(0, 0, 28), neighbors: ['c_s', 's_mid'], door: 'door_south' },
      { id: 's_mid', zone: 'south', pos: new THREE.Vector3(0, 0, 38), neighbors: ['d_s', 's_sw', 's_se'] },
      { id: 's_sw', zone: 'south', pos: new THREE.Vector3(-32, 0, 60), neighbors: ['s_mid', 'blvd_sw', 's_back'] },
      { id: 's_se', zone: 'south', pos: new THREE.Vector3(32, 0, 60), neighbors: ['s_mid', 'blvd_se', 's_back'] },
      { id: 's_back', zone: 'south', pos: new THREE.Vector3(0, 0, 81), neighbors: ['s_sw', 's_se', 'd_fs'] },
      { id: 'd_fs', zone: 'far_south', pos: new THREE.Vector3(0, 0, 86), neighbors: ['s_back', 'fs_mid'], door: 'door_far_south' },
      { id: 'fs_mid', zone: 'far_south', pos: new THREE.Vector3(0, 0, 98), neighbors: ['d_fs', 'fs_w', 'fs_e'] },
      { id: 'fs_w', zone: 'far_south', pos: new THREE.Vector3(-42, 0, 102), neighbors: ['fs_mid'] },
      { id: 'fs_e', zone: 'far_south', pos: new THREE.Vector3(42, 0, 102), neighbors: ['fs_mid'] },

      // Grands Boulevards d'Angle
      { id: 'd_nw', zone: 'west', pos: new THREE.Vector3(-58, 0, -34), neighbors: ['w_nw', 'blvd_nw'], door: 'door_nw' },
      { id: 'blvd_nw', zone: 'north', pos: new THREE.Vector3(-58, 0, -58), neighbors: ['d_nw', 'n_nw'] },
      { id: 'd_ne', zone: 'east', pos: new THREE.Vector3(58, 0, -34), neighbors: ['e_ne', 'blvd_ne'], door: 'door_ne' },
      { id: 'blvd_ne', zone: 'north', pos: new THREE.Vector3(58, 0, -58), neighbors: ['d_ne', 'n_ne'] },
      { id: 'd_sw', zone: 'west', pos: new THREE.Vector3(-58, 0, 34), neighbors: ['w_sw', 'blvd_sw'], door: 'door_sw' },
      { id: 'blvd_sw', zone: 'south', pos: new THREE.Vector3(-58, 0, 58), neighbors: ['d_sw', 's_sw'] },
      { id: 'd_se', zone: 'east', pos: new THREE.Vector3(58, 0, 34), neighbors: ['e_se', 'blvd_se'], door: 'door_se' },
      { id: 'blvd_se', zone: 'south', pos: new THREE.Vector3(58, 0, 58), neighbors: ['d_se', 's_se'] }
    ];
    this.navNodes.forEach((n, idx) => { n.idx = idx; });
    this.navMap = new Map(this.navNodes.map((n) => [n.id, n]));
    this._rebuildNavTable();
  }

  _rebuildNavTable() {
    const nCount = this.navNodes.length;
    this.navNextHopGrid = new Array(nCount * nCount).fill(null);
    const closedDoors = new Set();
    for (const d of this.doors) {
      if (!d.open) closedDoors.add(d.id);
    }

    for (let sIdx = 0; sIdx < nCount; sIdx++) {
      const start = this.navNodes[sIdx];
      const visited = new Set([start.id]);
      const queue = [];
      for (const nbId of start.neighbors) {
        const nb = this.navMap.get(nbId);
        if (!nb || (nb.door && closedDoors.has(nb.door))) continue;
        visited.add(nbId);
        queue.push({ id: nbId, firstHop: nb });
        this.navNextHopGrid[sIdx * nCount + nb.idx] = nb.pos;
      }

      let qHead = 0;
      while (qHead < queue.length) {
        const cur = queue[qHead++];
        const node = this.navMap.get(cur.id);
        for (const nbId of node.neighbors) {
          if (visited.has(nbId)) continue;
          const nb = this.navMap.get(nbId);
          if (!nb || (nb.door && closedDoors.has(nb.door))) continue;
          visited.add(nbId);
          this.navNextHopGrid[sIdx * nCount + nb.idx] = cur.firstHop.pos;
          queue.push({ id: nbId, firstHop: cur.firstHop });
        }
      }
    }
  }

  getZoneIdAt(x, z) {
    if (Math.abs(x) <= 28 && Math.abs(z) <= 28) return 'courtyard';
    if (x < -82 && Math.abs(z) <= 48) return 'far_west';
    if (x > 82 && Math.abs(z) <= 48) return 'far_east';
    if (z < -86 && Math.abs(x) <= 72) return 'far_north';
    if (z > 86 && Math.abs(x) <= 72) return 'far_south';
    if (x < -28 && Math.abs(z) <= 34) return 'west';
    if (x > 28 && Math.abs(z) <= 34) return 'east';
    if (z < -28) return 'north';
    if (z > 28) return 'south';
    return 'courtyard';
  }

  getZoneAt(x, z) {
    const id = this.getZoneIdAt(x, z);
    const names = {
      courtyard: 'ESPLANADE DU COMMANDEMENT',
      west: 'CENTRALE TESLA',
      far_west: 'MINES ÉLÉMENT 115',
      east: 'LABO CRYO-GÉNÉTIQUE',
      far_east: 'OBSERVATOIRE RADAR',
      north: 'GARE & HANGAR BLINDÉ',
      far_north: 'BASTION D\'ARTILLERIE',
      south: 'CATHÉDRALE DU RÉACTEUR',
      far_south: 'BASSIN BIO-OMEGA'
    };
    return names[id] || 'BASTION ZÉRO';
  }

  getNearestRadioPost(pos, maxDist = 3.9) {
    let best = null;
    let bestD = maxDist;
    for (const rp of this.radioPosts) {
      const d = rp.pos.distanceTo(pos);
      if (d < bestD) {
        bestD = d;
        best = rp;
      }
    }
    return best;
  }

  getUnlockedZones() {
    const unlocked = new Set(['courtyard']);
    let changed = true;
    while (changed) {
      changed = false;
      for (const d of this.doors) {
        if (!d.open) continue;
        const [a, b] = d.connects;
        if (unlocked.has(a) && !unlocked.has(b)) {
          unlocked.add(b);
          changed = true;
        } else if (unlocked.has(b) && !unlocked.has(a)) {
          unlocked.add(a);
          changed = true;
        }
      }
    }
    return unlocked;
  }

  findNextWaypoint(fromPos, toPos) {
    const fromZone = this.getZoneIdAt(fromPos.x, fromPos.z);
    const toZone = this.getZoneIdAt(toPos.x, toPos.z);
    const fdx = fromPos.x - toPos.x;
    const fdz = fromPos.z - toPos.z;
    if (fromZone === toZone && (fdx * fdx + fdz * fdz) < 784) {
      return toPos;
    }

    const nCount = this.navNodes.length;
    let startIdx = -1;
    let goalIdx = -1;
    let bestStartD = Infinity;
    let bestGoalD = Infinity;
    for (let i = 0; i < nCount; i++) {
      const nPos = this.navNodes[i].pos;
      const ds = (fromPos.x - nPos.x) * (fromPos.x - nPos.x) + (fromPos.z - nPos.z) * (fromPos.z - nPos.z);
      if (ds < bestStartD) {
        bestStartD = ds;
        startIdx = i;
      }
      const dg = (toPos.x - nPos.x) * (toPos.x - nPos.x) + (toPos.z - nPos.z) * (toPos.z - nPos.z);
      if (dg < bestGoalD) {
        bestGoalD = dg;
        goalIdx = i;
      }
    }
    if (startIdx === -1 || goalIdx === -1 || startIdx === goalIdx) return toPos;
    return this.navNextHopGrid[startIdx * nCount + goalIdx] || toPos;
  }

  openDoor(doorId) {
    const d = this.doors.find((item) => item.id === doorId);
    if (!d || d.open) return false;
    d.open = true;
    d.collider.disabled = true;
    const idx = this.raycastMeshes.indexOf(d.mesh);
    if (idx !== -1) this.raycastMeshes.splice(idx, 1);
    this._rebuildNavTable();
    return true;
  }

  setPower(on) {
    this.powerOn = Boolean(on);
    if (this.powerLever) {
      this.powerLever.rotation.z = this.powerOn ? 0.65 : -0.65;
    }
    if (this.powerIndicatorMat) {
      this.powerIndicatorMat.color.setHex(this.powerOn ? 0x22ff55 : 0xff2233);
      this.powerIndicatorMat.emissive.setHex(this.powerOn ? 0x22ff55 : 0xff0000);
    }
    for (const ml of this.mainLights) {
      ml.light.intensity = this.powerOn ? ml.targetIntensity : 0;
    }
    for (const el of this.emergencyLights) {
      el.light.intensity = this.powerOn ? el.baseIntensity * 0.35 : el.baseIntensity;
    }
    for (const pm of this.perkMachines) {
      const active = this.powerOn || !pm.cfg.requiresPower;
      pm.light.intensity = active ? 1.8 : 0.35;
      pm.screenMat.emissiveIntensity = active ? 1.6 : 0.2;
    }
    for (const tb of this.teslaBolts) {
      tb.line.visible = this.powerOn;
    }
    for (const tp of this.teleporters) {
      const active = this.powerOn && tp.cooldown <= 0;
      tp.light.intensity = active ? 2.4 : (this.powerOn ? 0.6 : 0.2);
      tp.coreMat.emissiveIntensity = active ? 1.8 : 0.25;
      tp.coreMesh.visible = this.powerOn;
    }
    if (this.hemiLight) {
      this.hemiLight.intensity = this.powerOn ? 1.65 : 1.25;
    }
    this._lightCullAccum = 99;
  }

  damagePlank(barricadeId) {
    const b = this.barricades.find((x) => x.id === barricadeId);
    if (!b || b.planks <= 0) return 0;
    b.planks--;
    b.plankMeshes[b.planks].visible = false;
    return b.planks;
  }

  repairPlank(barricadeId) {
    const b = this.barricades.find((x) => x.id === barricadeId);
    if (!b || b.planks >= b.maxPlanks) return false;
    b.plankMeshes[b.planks].visible = true;
    b.planks++;
    return true;
  }

  repairAllBarricades() {
    for (const b of this.barricades) {
      b.planks = b.maxPlanks;
      for (const pm of b.plankMeshes) pm.visible = true;
    }
  }

  triggerMysteryBox(chosenWeaponId, isFireSale = false) {
    const mb = this.mysteryBox;
    if (mb.state !== 'IDLE') return false;
    mb.state = 'ROLLING';
    mb.timer = isFireSale ? 1.8 : 3.2;
    mb.chosenWeaponId = chosenWeaponId;
    if (mb.weaponPreview) {
      this.group.remove(mb.weaponPreview);
      mb.weaponPreview = null;
    }
    return true;
  }

  claimMysteryBox() {
    const mb = this.mysteryBox;
    if (mb.state !== 'READY') return null;
    const wid = mb.chosenWeaponId;
    mb.state = 'IDLE';
    mb.timer = 0;
    mb.chosenWeaponId = null;
    if (mb.weaponPreview) {
      this.group.remove(mb.weaponPreview);
      mb.weaponPreview = null;
    }
    return wid;
  }

  updateMysteryBox(dt, elapsed) {
    const mb = this.mysteryBox;
    if (mb.beamMesh) {
      mb.beamMesh.material.opacity = 0.16 + Math.sin(elapsed * 2.4) * 0.06;
    }

    if (mb.state === 'ROLLING') {
      mb.timer -= dt;
      if (mb.lidGroup) {
        mb.lidGroup.rotation.x = Math.min(1.25, mb.lidGroup.rotation.x + dt * 3.5);
      }
      if (!mb.weaponPreview) {
        mb.weaponPreview = buildWorldWeaponMesh(mb.chosenWeaponId || 'raygun');
        mb.weaponPreview.position.set(mb.pos.x, mb.pos.y + 1.35, mb.pos.z);
        this.group.add(mb.weaponPreview);
      }
      mb.weaponPreview.position.y = mb.pos.y + 1.35 + Math.sin(elapsed * 14) * 0.18;
      mb.weaponPreview.rotation.y += dt * 7.5;

      if (mb.timer <= 0) {
        mb.state = 'READY';
        mb.timer = 10.0;
      }
    } else if (mb.state === 'READY') {
      mb.timer -= dt;
      if (mb.weaponPreview) {
        mb.weaponPreview.position.y = mb.pos.y + 1.55 + Math.sin(elapsed * 3.2) * 0.08;
        mb.weaponPreview.rotation.y += dt * 1.8;
      }
      if (mb.timer <= 0) {
        this.claimMysteryBox();
      }
    } else if (mb.lidGroup && mb.lidGroup.rotation.x > 0) {
      mb.lidGroup.rotation.x = Math.max(0, mb.lidGroup.rotation.x - dt * 3.0);
    }
  }

  setFogMode(isSpecial) {
    if (!this.scene.fog) return;
    if (isSpecial) {
      this.scene.background.setHex(0x16070a);
      this.scene.fog.color.setHex(0x1a080d);
      this.scene.fog.density = 0.0082;
    } else {
      this.scene.background.setHex(0x060a14);
      this.scene.fog.color.setHex(0x060a14);
      this.scene.fog.density = 0.0046;
    }
  }

  resetMatchState() {
    this.resetBarrels();
    this.setActiveRelay(null);
    this.setPower(false);
    this.repairAllBarricades();
    this.setFogMode(false);

    for (const d of this.doors) {
      d.open = false;
      d.animProgress = 0;
      d.collider.disabled = false;
      d.mesh.visible = true;
      d.mesh.position.y = d.baseY;
      if (!this.raycastMeshes.includes(d.mesh)) {
        this.raycastMeshes.push(d.mesh);
      }
    }

    if (this.mysteryBox.weaponPreview) {
      this.group.remove(this.mysteryBox.weaponPreview);
      this.mysteryBox.weaponPreview = null;
    }
    this.mysteryBox.state = 'IDLE';
    this.mysteryBox.timer = 0;
    this.mysteryBox.chosenWeaponId = null;

    for (const tp of this.teleporters) {
      tp.cooldown = 0;
    }
    for (const tr of this.traps) {
      tr.activeTimer = 0;
      tr.cooldownTimer = 0;
      tr.tickTimer = 0;
      tr.beamGroup.visible = false;
      tr.light.intensity = 0;
      tr.statusMat.color.setHex(0xfacc15);
      tr.statusMat.emissive.setHex(0xf59e0b);
    }
    this._rebuildNavTable();
    this._lightCullAccum = 99;
  }

  resetBarrels() {
    for (const b of this.barrels) {
      b.alive = true;
      b.hp = 40;
      b.respawnCounter = 0;
      b.mesh.visible = true;
    }
    this._barrelsDirty = true;
  }

  tickWaveBarrels() {
    let changed = false;
    for (const b of this.barrels) {
      if (!b.alive) {
        b.respawnCounter++;
        if (b.respawnCounter >= 2) {
          b.alive = true;
          b.hp = 40;
          b.respawnCounter = 0;
          b.mesh.visible = true;
          changed = true;
        }
      }
    }
    if (changed) this._barrelsDirty = true;
  }

  setActiveRelay(indexOrNull) {
    this.relayZones.forEach((z, idx) => {
      const isActive = indexOrNull === idx;
      z.active = isActive;
      z.ringMesh.visible = isActive;
      if (z.beaconMesh) z.beaconMesh.visible = isActive;
      if (z.light) z.light.intensity = isActive ? 2.4 : 0;
    });
    this._lightCullAccum = 99;
  }

  getActiveRelay() {
    return this.relayZones.find((z) => z.active) || null;
  }

  getFloorHeight(x, z, currentY) {
    let bestY = 0;

    for (let i = 0; i < this.ramps.length; i++) {
      const r = this.ramps[i];
      if (x >= r.minX - 0.15 && x <= r.maxX + 0.15 && z >= r.minZ - 0.15 && z <= r.maxZ + 0.15) {
        const coord = r.axis === 'x' ? x : z;
        const t = Math.max(0, Math.min(1, (coord - r.start) / (r.end - r.start)));
        const rampY = r.yStart + t * (r.yEnd - r.yStart);
        if (rampY <= currentY + 1.05 && rampY > bestY) {
          bestY = rampY;
        }
      }
    }

    const cs = this.colliderGridCell;
    const cx = Math.floor(x / cs);
    const cz = Math.floor(z / cs);
    const cell = this.colliderGrid.get(this._cellKey(cx, cz));
    if (cell) {
      for (let i = 0; i < cell.length; i++) {
        const c = cell[i];
        if (c.isWall || c.disabled) continue;
        if (x >= c.minX && x <= c.maxX && z >= c.minZ && z <= c.maxZ) {
          if (c.maxY <= currentY + 0.85 && c.maxY > bestY) {
            bestY = c.maxY;
          }
        }
      }
    }

    return bestY;
  }

  resolveHorizontalCollision(pos, radius, footY, bodyHeight, ignoreWindows = false) {
    const limit = this.halfSize - radius - 0.2;
    if (pos.x < -limit) pos.x = -limit;
    if (pos.x > limit) pos.x = limit;
    if (pos.z < -limit) pos.z = -limit;
    if (pos.z > limit) pos.z = limit;

    const cs = this.colliderGridCell;
    const minCX = Math.floor((pos.x - radius) / cs);
    const maxCX = Math.floor((pos.x + radius) / cs);
    const minCZ = Math.floor((pos.z - radius) / cs);
    const maxCZ = Math.floor((pos.z + radius) / cs);
    const rSq = radius * radius;

    for (let cx = minCX; cx <= maxCX; cx++) {
      for (let cz = minCZ; cz <= maxCZ; cz++) {
        const cell = this.colliderGrid.get(this._cellKey(cx, cz));
        if (!cell) continue;
        for (let i = 0; i < cell.length; i++) {
          const c = cell[i];
          if (c.disabled) continue;
          if (ignoreWindows && c.isWindow) continue;
          if (c.maxY <= footY + 0.55) continue;
          if (c.minY >= footY + bodyHeight - 0.05) continue;

          const closestX = Math.max(c.minX, Math.min(pos.x, c.maxX));
          const closestZ = Math.max(c.minZ, Math.min(pos.z, c.maxZ));
          const dx = pos.x - closestX;
          const dz = pos.z - closestZ;
          const distSq = dx * dx + dz * dz;

          if (distSq < rSq) {
            const dist = Math.sqrt(distSq);
            if (dist > 0.0001) {
              const push = radius - dist;
              pos.x += (dx / dist) * push;
              pos.z += (dz / dist) * push;
            } else {
              const penLeft = Math.abs(pos.x - c.minX);
              const penRight = Math.abs(pos.x - c.maxX);
              const penTop = Math.abs(pos.z - c.minZ);
              const penBottom = Math.abs(pos.z - c.maxZ);
              const minPen = Math.min(penLeft, penRight, penTop, penBottom);
              if (minPen === penLeft) pos.x = c.minX - radius;
              else if (minPen === penRight) pos.x = c.maxX + radius;
              else if (minPen === penTop) pos.z = c.minZ - radius;
              else pos.z = c.maxZ + radius;
            }
          }
        }
      }
    }
  }

  update(dt, elapsed, cameraPos = null) {
    if (this.milkyWayDome) {
      this.milkyWayDome.rotation.y += dt * 0.004;
    }
    if (this.sporesPoints) {
      this.sporesPoints.position.y = Math.sin(elapsed * 0.45) * 0.55;
      this.sporesPoints.rotation.y += dt * 0.008;
    }
    if (cameraPos) {
      if (this.moonDir && this.moonDir.castShadow) {
        const snapX = Math.round(cameraPos.x / 4) * 4;
        const snapZ = Math.round(cameraPos.z / 4) * 4;
        if (snapX !== this._lastShadowSnapX || snapZ !== this._lastShadowSnapZ) {
          this._lastShadowSnapX = snapX;
          this._lastShadowSnapZ = snapZ;
          this.moonDir.target.position.set(snapX, 0, snapZ);
          this.moonDir.position.set(snapX + 52, 92, snapZ - 42);
        }
      }
      this._lightCullAccum += dt;
      if (this._lightCullAccum >= 0.09 || cameraPos.distanceToSquared(this._lastLightCamPos) > 0.36) {
        this._lightCullAccum = 0;
        this._lastLightCamPos.copy(cameraPos);
        this._updateLightPool(cameraPos);
      }
    }
    for (const emb of this.heliEmbers) {
      const t = (elapsed * emb.speed + emb.phase) % 2.4;
      emb.mesh.position.set(
        emb.basePos.x + Math.sin(elapsed * 3 + emb.phase) * 0.28,
        emb.basePos.y + t * 1.6,
        emb.basePos.z + Math.cos(elapsed * 2.5 + emb.phase) * 0.28
      );
      emb.mesh.scale.setScalar(Math.max(0.2, 1 - t / 2.4));
    }
    if (this.powerOn) {
      const nearTesla = !cameraPos || ((cameraPos.x + 56) * (cameraPos.x + 56) + cameraPos.z * cameraPos.z) < 8100;
      this._teslaUpdateAccum += dt;
      if (nearTesla && this._teslaUpdateAccum >= 0.042) {
        this._teslaUpdateAccum = 0;
        for (const tb of this.teslaBolts) {
          tb.line.visible = true;
          const arr = tb.line.geometry.attributes.position;
          for (let i = 1; i < tb.segs; i++) {
            const alpha = i / tb.segs;
            const bx = THREE.MathUtils.lerp(tb.start.x, tb.end.x, alpha);
            const by = THREE.MathUtils.lerp(tb.start.y, tb.end.y, alpha);
            const bz = THREE.MathUtils.lerp(tb.start.z, tb.end.z, alpha);
            arr.setXYZ(i, bx + (Math.random() - 0.5) * 1.2, by + (Math.random() - 0.5) * 1.5, bz + (Math.random() - 0.5) * 1.2);
          }
          arr.needsUpdate = true;
        }
      }
    }
    if (this.armoryCrystal) {
      this.armoryCrystal.rotation.y += dt * 1.4;
      this.armoryCrystal.position.y = 2.6 + Math.sin(elapsed * 2.5) * 0.14;
    }
    if (this.armoryRing) {
      this.armoryRing.rotation.z += dt * 0.4;
    }
    if (this.papRing) {
      this.papRing.rotation.z -= dt * 0.9;
    }
    if (this.radarDish) {
      this.radarDish.rotation.y += dt * 0.45;
    }
    for (let i = 0; i < this.reactorRings.length; i++) {
      const r = this.reactorRings[i];
      r.rotation.y += dt * (i % 2 === 0 ? 1.5 : -1.2);
      r.rotation.z += dt * 0.7;
    }
    for (const rp of this.radioPosts) {
      if (rp.dishMesh) rp.dishMesh.rotation.y += dt * 1.6;
      if (rp.floorRing) rp.floorRing.rotation.z += dt * 0.6;
    }
    for (const r of this.papRollers) {
      r.rotation.x += dt * (this.powerOn ? 4.5 : 0.4);
    }
    for (const f of this.fans) {
      f.rotation.x += dt * (this.powerOn ? 8.5 : 0.8);
    }
    for (const pm of this.perkMachines) {
      if (pm.crest) pm.crest.rotation.y += dt * 1.8;
    }
    if (this.arrivalRing) {
      this.arrivalRing.rotation.z -= dt * 0.8;
    }
    for (const tp of this.teleporters) {
      if (tp.cooldown > 0) tp.cooldown = Math.max(0, tp.cooldown - dt);
      const ready = this.powerOn && tp.cooldown <= 0;
      tp.ringMesh.rotation.z += dt * (ready ? 2.2 : 0.4);
      tp.coreMesh.visible = this.powerOn;
      tp.coreMesh.material.opacity = ready ? 0.16 + Math.sin(elapsed * 4) * 0.05 : 0.05;
      tp.light.intensity = ready ? 2.2 : (this.powerOn ? 0.6 : 0.2);
    }
    for (const tr of this.traps) {
      if (tr.activeTimer > 0) {
        tr.activeTimer = Math.max(0, tr.activeTimer - dt);
        tr.beamGroup.visible = true;
        tr.light.intensity = 3.2;
        tr.statusMat.color.setHex(0x22ff88);
        tr.statusMat.emissive.setHex(0x22ff88);
        for (const bm of tr.beams) {
          bm.mesh.position.y = bm.baseY + Math.sin(elapsed * 14 + bm.phase) * 0.22;
        }
        if (tr.activeTimer <= 0) {
          tr.beamGroup.visible = false;
          tr.light.intensity = 0;
        }
      } else if (tr.cooldownTimer > 0) {
        tr.cooldownTimer = Math.max(0, tr.cooldownTimer - dt);
        tr.statusMat.color.setHex(0xff2a55);
        tr.statusMat.emissive.setHex(0xdc2626);
      } else {
        tr.statusMat.color.setHex(this.powerOn ? 0xfacc15 : 0x64748b);
        tr.statusMat.emissive.setHex(this.powerOn ? 0xf59e0b : 0x1e293b);
      }
    }
    for (const rz of this.relayZones) {
      if (rz.active) {
        rz.ringMesh.rotation.z += dt * 0.9;
        rz.ringMesh.scale.setScalar(1 + Math.sin(elapsed * 3.5) * 0.03);
      }
    }
    for (let i = 0; i < this.beaconCones.length; i++) {
      this.beaconCones[i].rotation.z = Math.sin(elapsed * 0.45 + i) * 0.28;
    }
    for (const d of this.doors) {
      if (d.open && d.animProgress < 1) {
        d.animProgress = Math.min(1, d.animProgress + dt * 2.2);
        d.mesh.position.y = d.baseY + d.animProgress * 4.5;
        if (d.animProgress >= 1) d.mesh.visible = false;
      }
    }
    this.updateMysteryBox(dt, elapsed);
  }
}
