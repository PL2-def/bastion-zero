import * as THREE from 'three';
import { TextureFactory } from './textures.js';
import { PERKS, WEAPONS } from './config.js';
import { buildWorldWeaponMesh } from './models-weapons.js';

export class ArenaMap {
  constructor(scene) {
    this.scene = scene;
    this.group = new THREE.Group();
    this.scene.add(this.group);

    this.halfSize = 60; // Map 120m x 120m
    this.colliders = [];     // { minX, maxX, minY, maxY, minZ, maxZ, isWall, isWindow, disabled }
    this.ramps = [];         // { axis: 'x'|'z', minX, maxX, minZ, maxZ, start, end, yStart, yEnd }
    this.raycastMeshes = [];
    this.minimapRects = [];
    this.barrels = [];
    this.barrelMeshes = [];
    this.relayZones = [];

    this.doors = [];         // { id, label, cost, pos, w, h, d, mesh, collider, open, animProgress, connects: [z1, z2] }
    this.barricades = [];    // { id, zoneId, pos, outsideSpawnPos, insideEntryPos, dirX, dirZ, planks, maxPlanks, plankMeshes, collider }
    this.perkMachines = [];  // { id, name, pos, group, light, screenMat }
    this.wallBuys = [];      // { id, weaponId, cost, pos }
    this.emergencyLights = [];
    this.mainLights = [];
    this.beaconCones = [];
    this.fans = [];

    this.powerOn = false;
    this.powerSwitchPos = new THREE.Vector3(-48, 0, 0);
    this.powerLever = null;
    this.powerIndicatorMat = null;

    this.armoryPos = new THREE.Vector3(0, 0, 0);
    this.armoryRing = null;
    this.armoryCrystal = null;

    this.packAPunchPos = new THREE.Vector3(0, 2.0, 44);
    this.papRollers = [];
    this.papRing = null;

    this.mysteryBox = {
      pos: new THREE.Vector3(42, 0, -10),
      state: 'IDLE', // IDLE | ROLLING | READY
      timer: 0,
      chosenWeaponId: null,
      lidGroup: null,
      beamMesh: null,
      weaponPreview: null,
      light: null
    };

    this.spawnPoints = [
      new THREE.Vector3(-15.8, 0, -15.8),
      new THREE.Vector3(15.8, 0, -15.8),
      new THREE.Vector3(-15.8, 0, 15.8),
      new THREE.Vector3(15.8, 0, 15.8)
    ];

    this.playerSpawns = [
      new THREE.Vector3(0, 0, 8),
      new THREE.Vector3(-5, 0, 8),
      new THREE.Vector3(5, 0, 8),
      new THREE.Vector3(0, 0, -8)
    ];

    this.navNodes = [];
    this._buildLighting();
    this._buildSky();
    this._buildGeometry();
    this._buildNavGraph();
    this.setPower(false);
  }

  _buildLighting() {
    this.scene.background = new THREE.Color(0x050810);
    this.scene.fog = new THREE.FogExp2(0x050810, 0.0085);

    this.hemiLight = new THREE.HemisphereLight(0x93b4db, 0x1e293b, 1.15);
    this.group.add(this.hemiLight);

    const moonDir = new THREE.DirectionalLight(0xc7dcf5, 1.35);
    moonDir.position.set(38, 65, -28);
    moonDir.castShadow = true;
    moonDir.shadow.mapSize.set(2048, 2048);
    moonDir.shadow.camera.near = 10;
    moonDir.shadow.camera.far = 180;
    const d = 66;
    moonDir.shadow.camera.left = -d;
    moonDir.shadow.camera.right = d;
    moonDir.shadow.camera.top = d;
    moonDir.shadow.camera.bottom = -d;
    moonDir.shadow.bias = -0.0005;
    this.group.add(moonDir);

    // Lumières d'urgence (actives quand courant OFF)
    const emergCoords = [
      [0, 5.5, 0, 0x00e5ff, 4.2, 36],
      [-36, 5.5, 0, 0xff4433, 4.0, 34],
      [36, 5.5, 0, 0x22ff66, 3.8, 34],
      [0, 5.5, -36, 0xff7722, 3.8, 34],
      [0, 5.5, 38, 0xa855f7, 3.8, 34]
    ];
    for (const [x, y, z, col, inten, dist] of emergCoords) {
      const l = new THREE.PointLight(col, inten, dist, 1.5);
      l.position.set(x, y, z);
      this.group.add(l);
      this.emergencyLights.push({ light: l, baseIntensity: inten });
    }

    // Lumières principales (actives quand courant ON)
    const mainCoords = [
      [0, 6.5, 0, 0xbbeeff, 3.8, 38],
      [-38, 6.0, 0, 0x38bdf8, 4.2, 36],
      [-38, 6.0, -14, 0xff9d00, 2.8, 28],
      [38, 6.0, 0, 0x44ff88, 4.0, 36],
      [38, 6.0, 12, 0x00f0ff, 2.8, 28],
      [0, 6.5, -38, 0xfacc15, 4.0, 38],
      [0, 6.5, 40, 0xc084fc, 4.5, 40],
      [-36, 5.0, -36, 0x60a5fa, 2.4, 24],
      [36, 5.0, -36, 0x60a5fa, 2.4, 24],
      [-36, 5.0, 36, 0x60a5fa, 2.4, 24],
      [36, 5.0, 36, 0x60a5fa, 2.4, 24]
    ];
    for (const [x, y, z, col, inten, dist] of mainCoords) {
      const l = new THREE.PointLight(col, 0, dist, 1.4);
      l.position.set(x, y, z);
      this.group.add(l);
      this.mainLights.push({ light: l, targetIntensity: inten });
    }
  }

  _buildSky() {
    // Ciel étoilé
    const starCount = 700;
    const positions = new Float32Array(starCount * 3);
    for (let i = 0; i < starCount; i++) {
      const theta = Math.random() * Math.PI * 2;
      const phi = Math.random() * Math.PI * 0.45;
      const r = 175 + Math.random() * 55;
      positions[i * 3] = Math.cos(theta) * Math.sin(phi) * r;
      positions[i * 3 + 1] = Math.cos(phi) * r + 15;
      positions[i * 3 + 2] = Math.sin(theta) * Math.sin(phi) * r;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    this.group.add(new THREE.Points(geo, new THREE.PointsMaterial({ color: 0x99d9ff, size: 1.0, transparent: true, opacity: 0.72 })));

    // Lune blafarde
    const moon = new THREE.Mesh(
      new THREE.SphereGeometry(9, 16, 12),
      new THREE.MeshBasicMaterial({ color: 0xdbeafe })
    );
    moon.position.set(85, 110, -85);
    this.group.add(moon);
    this.moonMesh = moon;

    // 4 Tours de garde périmétriques avec faisceaux de projecteurs
    for (const [tx, tz] of [[-58, -58], [58, -58], [-58, 58], [58, 58]]) {
      const tower = new THREE.Mesh(
        new THREE.BoxGeometry(3.2, 16, 3.2),
        new THREE.MeshStandardMaterial({ color: 0x161d29, roughness: 0.7 })
      );
      tower.position.set(tx, 8, tz);
      this.group.add(tower);

      const lamp = new THREE.Mesh(
        new THREE.SphereGeometry(0.65, 8, 8),
        new THREE.MeshBasicMaterial({ color: 0xbae6fd })
      );
      lamp.position.set(tx, 16.5, tz);
      this.group.add(lamp);

      const cone = new THREE.Mesh(
        new THREE.ConeGeometry(8, 28, 12, 1, true),
        new THREE.MeshBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.06, side: THREE.DoubleSide, depthWrite: false })
      );
      cone.position.set(tx * 0.85, 8, tz * 0.85);
      cone.lookAt(0, 0, 0);
      cone.rotateX(Math.PI / 2);
      this.group.add(cone);
      this.beaconCones.push(cone);
    }
  }

  _addBox(cx, cy, cz, w, h, d, material, options = {}) {
    const geo = new THREE.BoxGeometry(w, h, d);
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

  _buildGeometry() {
    const floorTex = TextureFactory.createFloorTexture(26, 26);
    const grateTex = TextureFactory.createGrateTexture(8, 2);
    const wallTex = TextureFactory.createWallTexture(5, 2);
    const extWallTex = TextureFactory.createExteriorWallTexture(14, 2);
    const pillarTex = TextureFactory.createWallTexture(2, 2);
    const hazardTex = TextureFactory.createHazardTexture(2, 1);

    const floorMat = new THREE.MeshStandardMaterial({ map: floorTex, roughness: 0.78, metalness: 0.22 });
    const grateMat = new THREE.MeshStandardMaterial({ map: grateTex, roughness: 0.48, metalness: 0.65 });
    const wallMat = new THREE.MeshStandardMaterial({ map: wallTex, roughness: 0.58, metalness: 0.40 });
    const extWallMat = new THREE.MeshStandardMaterial({ map: extWallTex, roughness: 0.65, metalness: 0.35 });
    const pillarMat = new THREE.MeshStandardMaterial({ map: pillarTex, roughness: 0.5, metalness: 0.45 });
    const hazardMat = new THREE.MeshStandardMaterial({ map: hazardTex, roughness: 0.58, metalness: 0.35 });
    const darkSteelMat = new THREE.MeshStandardMaterial({ color: 0x1a2230, roughness: 0.42, metalness: 0.7 });
    const sandbagMat = new THREE.MeshStandardMaterial({ color: 0x6b5c43, roughness: 0.92, metalness: 0.05 });

    // Sol principal 120 x 120
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(120, 120), floorMat);
    floor.rotation.x = -Math.PI / 2;
    floor.receiveShadow = true;
    this.group.add(floor);
    this.raycastMeshes.push(floor);

    // Murs périmétriques extérieurs (enceinte à ±60)
    const wallH = 11;
    const S = this.halfSize;
    this._addBox(0, wallH / 2, -S - 0.5, 122, wallH, 1, extWallMat, { isWall: true, minimap: false });
    this._addBox(0, wallH / 2, S + 0.5, 122, wallH, 1, extWallMat, { isWall: true, minimap: false });
    this._addBox(-S - 0.5, wallH / 2, 0, 1, wallH, 122, extWallMat, { isWall: true, minimap: false });
    this._addBox(S + 0.5, wallH / 2, 0, 1, wallH, 122, extWallMat, { isWall: true, minimap: false });

    // =====================================================
    // 1. COUR DE QUARANTAINE (Centre : -18..18 x -18..18)
    // =====================================================
    // Marquage Hélipad au sol
    const heliRing = new THREE.Mesh(
      new THREE.RingGeometry(10.5, 11.2, 48),
      new THREE.MeshBasicMaterial({ color: 0xca8a04, transparent: true, opacity: 0.45, side: THREE.DoubleSide })
    );
    heliRing.rotation.x = -Math.PI / 2;
    heliRing.position.set(0, 0.02, 0);
    this.group.add(heliRing);

    // Cloisons séparant la Cour des 4 secteurs avec ouvertures de portes (largeur 6m : -3..3)
    // Mur Ouest (x = -18) & Mur Est (x = +18)
    for (const sx of [-18, 18]) {
      this._addBox(sx, 3.2, -10.5, 1.0, 6.4, 15, wallMat, { isWall: true });
      this._addBox(sx, 3.2, 10.5, 1.0, 6.4, 15, wallMat, { isWall: true });
      this._addBox(sx, 5.2, 0, 1.0, 2.4, 6, wallMat, { isWall: true }); // linteau porte
    }
    // Mur Nord (z = -18) & Mur Sud (z = +18)
    for (const sz of [-18, 18]) {
      this._addBox(-10.5, 3.2, sz, 15, 6.4, 1.0, wallMat, { isWall: true });
      this._addBox(10.5, 3.2, sz, 15, 6.4, 1.0, wallMat, { isWall: true });
      this._addBox(0, 5.2, sz, 6, 2.4, 1.0, wallMat, { isWall: true });
    }

    // Panneaux indicateurs de secteurs dans la Cour
    this._buildSectorSign(-17.4, 4.4, 0, Math.PI / 2, 'CENTRALE ÉLECTRIQUE', 'PORTE OUEST — 750 PTS', '#ff9d00');
    this._buildSectorSign(17.4, 4.4, 0, -Math.PI / 2, 'LABO ÉLÉMENT 115', 'PORTE EST — 750 PTS', '#22ff88');
    this._buildSectorSign(0, 4.4, -17.4, 0, 'HANGAR BLINDÉ', 'PORTE NORD — 1000 PTS', '#38bdf8');
    this._buildSectorSign(0, 4.4, 17.4, Math.PI, 'RÉACTEUR / PACK-A-PUNCH', 'PORTE SUD — 1250 PTS', '#c084fc');

    // Station d'Armurerie centrale (0,0,0) avec auvent de poste de commandement
    const armoryPed = this._addBox(0, 0.85, 0, 1.6, 1.7, 1.6, pillarMat, { isWall: true, minimapColor: '#00f0ff' });
    armoryPed.mesh.userData.isArmory = true;
    this.armoryRing = new THREE.Mesh(
      new THREE.RingGeometry(2.6, 3.0, 48),
      new THREE.MeshBasicMaterial({ color: 0x00f0ff, transparent: true, opacity: 0.72, side: THREE.DoubleSide })
    );
    this.armoryRing.rotation.x = -Math.PI / 2;
    this.armoryRing.position.set(0, 0.04, 0);
    this.group.add(this.armoryRing);

    this.armoryCrystal = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.52, 0),
      new THREE.MeshStandardMaterial({ color: 0x00f0ff, emissive: 0x00aacc, emissiveIntensity: 1.5, roughness: 0.2 })
    );
    this.armoryCrystal.position.set(0, 2.5, 0);
    this.group.add(this.armoryCrystal);

    // 4 piliers d'auvent autour du centre + toit ajouré
    for (const [px, pz] of [[-4.5, -4.5], [4.5, -4.5], [-4.5, 4.5], [4.5, 4.5]]) {
      this._addBox(px, 2.3, pz, 0.7, 4.6, 0.7, darkSteelMat, { isWall: true });
    }
    this._addBox(0, 4.75, 0, 10.5, 0.35, 10.5, darkSteelMat, { isWall: false, minimap: false });

    // Épave de Jeep militaire 3D (Cour Sud-Ouest) + Sacs de sable + Caisses
    this._buildMilitaryJeep(-8.5, 0, 9.5, 0.35, darkSteelMat);
    this._buildSandbagCover(8.5, 0, -9.5, 4.2, 0, sandbagMat);
    this._buildSandbagCover(-8.5, 0, -9.5, 4.2, Math.PI / 2, sandbagMat);
    this._addBox(9.5, 0.65, 9.0, 2.0, 1.3, 2.0, hazardMat, { isWall: false, minimapColor: '#b45309' });

    // 4 Bunkers d'apparition Zombie aux coins de la Cour (avec barricades vers l'intérieur)
    // Chaque bunker occupe un petit coin isolé (3.4 x 3.4m) pour un spawn 100% propre
    this._buildCornerSpawnBunker('bar_c_nw', 'courtyard', -17.5, -17.5, 1, 0, wallMat, hazardMat);
    this._buildCornerSpawnBunker('bar_c_ne', 'courtyard', 17.5, -17.5, -1, 0, wallMat, hazardMat);
    this._buildCornerSpawnBunker('bar_c_sw', 'courtyard', -17.5, 17.5, 1, 0, wallMat, hazardMat);
    this._buildCornerSpawnBunker('bar_c_se', 'courtyard', 17.5, 17.5, -1, 0, wallMat, hazardMat);

    // =====================================================
    // 2. SECTEUR OUEST : CENTRALE ÉLECTRIQUE (x: -55..-18, z: -22..22)
    // =====================================================
    // Cloisons externes de la Centrale (z = ±22, avec ouverture couloir coin à x = -38..-30)
    for (const sz of [-22, 22]) {
      this._addBox(-24, 3.2, sz, 12, 6.4, 1.0, wallMat, { isWall: true });
      this._addBox(-48, 3.2, sz, 18, 6.4, 1.0, wallMat, { isWall: true });
      this._addBox(-34, 5.2, sz, 8, 2.4, 1.0, wallMat, { isWall: true });
    }
    // Mur du fond Ouest à x = -55 avec fenêtre barricade au centre (z = 0)
    this._addBox(-55, 3.2, -12, 1.0, 6.4, 20, wallMat, { isWall: true });
    this._addBox(-55, 3.2, 12, 1.0, 6.4, 20, wallMat, { isWall: true });
    this._buildWallBarricade('bar_west', 'west', -55, 0, 'z', 1, 0, -58, -52.5, wallMat, hazardMat);

    // 3 Turbines / Générateurs détaillés
    for (const gz of [-12, 0, 12]) {
      this._buildGenerator(-34, 0, gz, darkSteelMat, hazardMat);
    }
    // Passerelle surélevée de la Centrale (y = 3.2) avec 2 rampes
    this._addBox(-43, 2.95, 0, 4.5, 0.5, 22, grateMat, { isWall: false, minimapColor: '#3b526b' });
    this._addRamp('z', -17, -11, -43, 4.5, 0, 3.2, hazardMat);
    this._addRamp('z', 17, 11, -43, 4.5, 0, 3.2, hazardMat);

    // Interrupteur de Courant sur console à (-48, 0, 0)
    this._buildPowerSwitch(-50.5, 0, 0, darkSteelMat);

    // =====================================================
    // 3. SECTEUR EST : LABO ÉLÉMENT 115 (x: 18..55, z: -22..22)
    // =====================================================
    for (const sz of [-22, 22]) {
      this._addBox(24, 3.2, sz, 12, 6.4, 1.0, wallMat, { isWall: true });
      this._addBox(48, 3.2, sz, 18, 6.4, 1.0, wallMat, { isWall: true });
      this._addBox(34, 5.2, sz, 8, 2.4, 1.0, wallMat, { isWall: true });
    }
    // Mur du fond Est à x = +55 avec fenêtre barricade au centre (z = 0)
    this._addBox(55, 3.2, -12, 1.0, 6.4, 20, wallMat, { isWall: true });
    this._addBox(55, 3.2, 12, 1.0, 6.4, 20, wallMat, { isWall: true });
    this._buildWallBarricade('bar_east', 'east', 55, 0, 'z', -1, 0, 58, 52.5, wallMat, hazardMat);

    // 4 Cuves Élément 115 luminescentes
    for (const [vx, vz] of [[28, -11], [28, 11], [44, 11], [36, 0]]) {
      this._buildBioTank(vx, 0, vz, darkSteelMat);
    }
    // Passerelle Labo (y = 3.2)
    this._addBox(49, 2.95, 10, 4.5, 0.5, 14, grateMat, { isWall: false, minimapColor: '#3b526b' });
    this._addRamp('z', -3, 3, 49, 4.5, 0, 3.2, hazardMat);

    // Boîte Mystère 3D à (42, 0, -11)
    this._buildMysteryBox(42, 0, -11);

    // =====================================================
    // 4. SECTEUR NORD : HANGAR BLINDÉ (x: -26..26, z: -55..-18)
    // =====================================================
    for (const sx of [-26, 26]) {
      this._addBox(sx, 3.2, -24, 1.0, 6.4, 12, wallMat, { isWall: true });
      this._addBox(sx, 3.2, -48, 1.0, 6.4, 16, wallMat, { isWall: true });
      this._addBox(sx, 5.2, -35, 1.0, 2.4, 10, wallMat, { isWall: true });
    }
    // Mur Nord à z = -55 avec barricade centrale
    this._addBox(-14, 3.2, -55, 24, 6.4, 1.0, wallMat, { isWall: true });
    this._addBox(14, 3.2, -55, 24, 6.4, 1.0, wallMat, { isWall: true });
    this._buildWallBarricade('bar_north', 'north', 0, -55, 'x', 0, 1, -58, -52.5, wallMat, hazardMat);

    // Conteneurs maritimes militaires + Camion blindé 3D
    this._buildContainer(-14, 0, -34, 4.0, 3.4, 9.5, 0x1e3a5f);
    this._buildContainer(14, 0, -34, 4.0, 3.4, 9.5, 0x3f4d36);
    this._buildMilitaryTruck(0, 0, -45, darkSteelMat);

    // Passerelle panoramique du Hangar (y = 3.5)
    this._addBox(0, 3.25, -34, 24, 0.5, 4.2, grateMat, { isWall: false, minimapColor: '#3b526b' });
    this._addRamp('x', -18, -12, -34, 4.2, 0, 3.5, hazardMat);
    this._addRamp('x', 18, 12, -34, 4.2, 0, 3.5, hazardMat);

    // =====================================================
    // 5. SECTEUR SUD : RÉACTEUR & PACK-A-PUNCH (x: -26..26, z: 18..55)
    // =====================================================
    for (const sx of [-26, 26]) {
      this._addBox(sx, 3.2, 24, 1.0, 6.4, 12, wallMat, { isWall: true });
      this._addBox(sx, 3.2, 48, 1.0, 6.4, 16, wallMat, { isWall: true });
      this._addBox(sx, 5.2, 35, 1.0, 2.4, 10, wallMat, { isWall: true });
    }
    // Mur Sud à z = +55 avec barricade centrale
    this._addBox(-14, 3.2, 55, 24, 6.4, 1.0, wallMat, { isWall: true });
    this._addBox(14, 3.2, 55, 24, 6.4, 1.0, wallMat, { isWall: true });
    this._buildWallBarricade('bar_south', 'south', 0, 55, 'x', 0, -1, 58, 52.5, wallMat, hazardMat);

    // Piliers octogonaux d'arène pour le kiting
    for (const [px, pz] of [[-12, 29], [12, 29], [-14, 44], [14, 44]]) {
      this._addBox(px, 3.0, pz, 2.6, 6.0, 2.6, pillarMat, { isWall: true });
    }
    // Plateforme surélevée Pack-a-Punch (y = 2.0) + 2 rampes
    this._addBox(0, 1.0, 44, 12, 2.0, 10, darkSteelMat, { isWall: false, minimapColor: '#4c1d95' });
    this._addRamp('x', -11, -6, 44, 4.5, 0, 2.0, hazardMat);
    this._addRamp('x', 11, 6, 44, 4.5, 0, 2.0, hazardMat);

    this._buildPackAPunch(0, 2.0, 45.5);

    // =====================================================
    // 6. COURSIVES D'ANGLE (Boucle complète entre secteurs)
    // =====================================================
    // Angle NO: relie West (z=-22, x=-34) <-> North (x=-26, z=-35)
    this._buildCornerCorridor(-34, -35, -1, -1, wallMat);
    // Angle NE: relie East (z=-22, x=+34) <-> North (x=+26, z=-35)
    this._buildCornerCorridor(34, -35, 1, -1, wallMat);
    // Angle SO: relie West (z=+22, x=-34) <-> South (x=-26, z=+35)
    this._buildCornerCorridor(-34, 35, -1, 1, wallMat);
    // Angle SE: relie East (z=+22, x=+34) <-> South (x=+26, z=+35)
    this._buildCornerCorridor(34, 35, 1, 1, wallMat);

    // =====================================================
    // 7. PORTES DÉBLOCABLES (4 principales + 4 d'angle)
    // =====================================================
    this._buildDoor('door_west', 'Porte Centrale Électrique', 750, -18, 0, 0.8, 3.9, 6.0, ['courtyard', 'west']);
    this._buildDoor('door_east', 'Porte Labo Élément 115', 750, 18, 0, 0.8, 3.9, 6.0, ['courtyard', 'east']);
    this._buildDoor('door_north', 'Porte Hangar Blindé', 1000, 0, -18, 6.0, 3.9, 0.8, ['courtyard', 'north']);
    this._buildDoor('door_south', 'Porte Chambre Réacteur', 1250, 0, 18, 6.0, 3.9, 0.8, ['courtyard', 'south']);

    this._buildDoor('door_nw', 'Sas Nord-Ouest', 750, -34, -22, 8.0, 3.9, 0.8, ['west', 'north']);
    this._buildDoor('door_ne', 'Sas Nord-Est', 750, 34, -22, 8.0, 3.9, 0.8, ['east', 'north']);
    this._buildDoor('door_sw', 'Sas Sud-Ouest', 750, -34, 22, 8.0, 3.9, 0.8, ['west', 'south']);
    this._buildDoor('door_se', 'Sas Sud-Est', 750, 34, 22, 8.0, 3.9, 0.8, ['east', 'south']);

    // =====================================================
    // 8. DISTRIBUTEURS D'ATOUTS (PERK-A-COLA) & ACHATS MURAUX
    // =====================================================
    this._buildPerkMachine('quick_revive', new THREE.Vector3(-11.5, 0, -15.5), 0);
    this._buildPerkMachine('juggernog', new THREE.Vector3(-25.0, 0, -17.5), 0);
    this._buildPerkMachine('speed_cola', new THREE.Vector3(24.0, 0, 17.5), Math.PI);
    this._buildPerkMachine('double_tap', new THREE.Vector3(-21.5, 0, -48.0), Math.PI / 2);
    this._buildPerkMachine('stamin_up', new THREE.Vector3(21.5, 0, 48.0), -Math.PI / 2);

    this._buildWallBuy('smg', new THREE.Vector3(-17.3, 1.8, 7.5), Math.PI / 2);
    this._buildWallBuy('shotgun', new THREE.Vector3(17.3, 1.8, -7.5), -Math.PI / 2);
    this._buildWallBuy('ar', new THREE.Vector3(-34.0, 1.8, 21.3), Math.PI);
    this._buildWallBuy('railgun', new THREE.Vector3(0.0, 1.8, -54.3), 0);

    // =====================================================
    // 9. TONNEAUX EXPLOSIFS
    // =====================================================
    this._buildBarrels();
  }

  _buildCornerCorridor(cx, cz, signX, signZ, wallMat) {
    // Murs extérieurs des sas d'angle
    const outerX = cx + signX * 7.5;
    const outerZ = cz + signZ * 7.5;
    this._addBox(outerX, 3.2, cz - signZ * 3, 1.0, 6.4, 24, wallMat, { isWall: true });
    this._addBox(cx - signX * 3, 3.2, outerZ, 24, 6.4, 1.0, wallMat, { isWall: true });
  }

  _buildCornerSpawnBunker(id, zoneId, cornerX, cornerZ, inwardX, _inwardZ, wallMat, hazardMat) {
    // Bunker 3.6 x 3.6m dans un coin de la Cour (ex: x=-18..-14.4, z=-18..-14.4)
    const signX = Math.sign(cornerX); // -1 ou +1
    const signZ = Math.sign(cornerZ);
    const innerX = cornerX - signX * 3.6;
    const innerZ = cornerZ - signZ * 3.6;
    // Cloison pleine sur Z
    this._addBox(cornerX - signX * 1.8, 2.8, innerZ, 3.6, 5.6, 0.6, wallMat, { isWall: true });
    // Fenêtre barricade sur X (entre cornerZ et innerZ)
    const midZ = (cornerZ + innerZ) / 2;
    this._addBox(innerX, 0.5, midZ, 0.6, 1.0, 3.6, hazardMat, { isWall: true, isWindow: true });
    this._addBox(innerX, 4.2, midZ, 0.6, 2.8, 3.6, wallMat, { isWall: true });

    const dirX = -signX;
    this._createBarricadeObject(
      id,
      zoneId,
      new THREE.Vector3(innerX, 0, midZ),
      new THREE.Vector3(cornerX - signX * 1.8, 0, midZ),
      new THREE.Vector3(innerX + dirX * 1.8, 0, midZ),
      dirX,
      0,
      'z'
    );
  }

  _buildWallBarricade(id, zoneId, wx, wz, axis, dirX, dirZ, outCoord, inCoord, wallMat, hazardMat) {
    if (axis === 'z') {
      this._addBox(wx, 0.5, wz, 1.0, 1.0, 4.0, hazardMat, { isWall: true, isWindow: true });
      this._addBox(wx, 4.6, wz, 1.0, 3.6, 4.0, wallMat, { isWall: true });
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
      this._addBox(wx, 4.6, wz, 4.0, 3.6, 1.0, wallMat, { isWall: true });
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
    // Collider de fenêtre pour empêcher le joueur de passer à travers même sans planches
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

    const woodMat = new THREE.MeshStandardMaterial({
      map: TextureFactory.createWoodTexture(),
      roughness: 0.82
    });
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
    const doorMat = new THREE.MeshStandardMaterial({
      color: 0x3b1f22,
      emissive: 0x5c1118,
      emissiveIntensity: 0.45,
      roughness: 0.45,
      metalness: 0.65
    });
    const { mesh, collider } = this._addBox(cx, h / 2, cz, w, h, d, doorMat, {
      isWall: true,
      minimapColor: '#ef4444'
    });
    // Bande jaune/noire sur la porte
    const stripe = new THREE.Mesh(
      new THREE.BoxGeometry(w + 0.06, 0.35, d + 0.06),
      new THREE.MeshBasicMaterial({ color: 0xf59e0b })
    );
    stripe.position.y = 0;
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
      new THREE.PlaneGeometry(5.4, 1.8),
      new THREE.MeshBasicMaterial({ map: tex, side: THREE.DoubleSide })
    );
    mesh.position.set(x, y, z);
    mesh.rotation.y = rotY;
    this.group.add(mesh);
  }

  _buildMilitaryJeep(x, y, z, rotY, metalMat) {
    const g = new THREE.Group();
    g.position.set(x, y, z);
    g.rotation.y = rotY;
    const oliveMat = new THREE.MeshStandardMaterial({ color: 0x3d4a35, roughness: 0.72, metalness: 0.25 });
    const wheelMat = new THREE.MeshStandardMaterial({ color: 0x11151c, roughness: 0.9 });

    const body = new THREE.Mesh(new THREE.BoxGeometry(2.3, 1.0, 4.6), oliveMat);
    body.position.y = 0.85;
    body.castShadow = true;
    g.add(body);

    const hood = new THREE.Mesh(new THREE.BoxGeometry(2.1, 0.35, 1.5), oliveMat);
    hood.position.set(0, 1.45, -1.35);
    g.add(hood);

    const cabin = new THREE.Mesh(new THREE.BoxGeometry(2.1, 0.95, 2.2), oliveMat);
    cabin.position.set(0, 1.75, 0.45);
    cabin.castShadow = true;
    g.add(cabin);

    for (const [wx, wz] of [[-1.15, -1.45], [1.15, -1.45], [-1.15, 1.45], [1.15, 1.45]]) {
      const wheel = new THREE.Mesh(new THREE.CylinderGeometry(0.48, 0.48, 0.36, 12), wheelMat);
      wheel.rotation.z = Math.PI / 2;
      wheel.position.set(wx, 0.48, wz);
      g.add(wheel);
    }

    const beacon = new THREE.Mesh(
      new THREE.CylinderGeometry(0.14, 0.16, 0.22, 8),
      new THREE.MeshStandardMaterial({ color: 0xff9d00, emissive: 0xff6600, emissiveIntensity: 1.5 })
    );
    beacon.position.set(0, 2.34, 0.45);
    g.add(beacon);

    this.group.add(g);
    this.raycastMeshes.push(body, cabin);
    this.colliders.push({
      minX: x - 2.1, maxX: x + 2.1,
      minY: 0, maxY: 2.3,
      minZ: z - 2.4, maxZ: z + 2.4,
      isWall: true
    });
    this.minimapRects.push({ x: x - 2.0, z: z - 2.2, w: 4.0, d: 4.4, color: '#4d5d43' });
  }

  _buildMilitaryTruck(x, y, z, metalMat) {
    const g = new THREE.Group();
    g.position.set(x, y, z);
    const oliveMat = new THREE.MeshStandardMaterial({ color: 0x364131, roughness: 0.75 });
    const cab = new THREE.Mesh(new THREE.BoxGeometry(2.8, 2.1, 2.5), oliveMat);
    cab.position.set(-2.2, 1.45, 0);
    cab.castShadow = true;
    const cargo = new THREE.Mesh(new THREE.BoxGeometry(4.8, 2.5, 2.8), metalMat);
    cargo.position.set(1.6, 1.65, 0);
    cargo.castShadow = true;
    g.add(cab, cargo);
    this.group.add(g);
    this.raycastMeshes.push(cab, cargo);
    this.colliders.push({
      minX: x - 3.6, maxX: x + 4.1,
      minY: 0, maxY: 3.0,
      minZ: z - 1.5, maxZ: z + 1.5,
      isWall: true
    });
    this.minimapRects.push({ x: x - 3.6, z: z - 1.5, w: 7.7, d: 3.0, color: '#4b5563' });
  }

  _buildSandbagCover(x, y, z, len, rotY, mat) {
    const w = rotY === 0 ? len : 1.0;
    const d = rotY === 0 ? 1.0 : len;
    this._addBox(x, 0.58, z, w, 1.16, d, mat, { isWall: false, minimapColor: '#78664a' });
  }

  _buildContainer(x, y, z, w, h, d, colorInt) {
    const mat = new THREE.MeshStandardMaterial({ color: colorInt, roughness: 0.62, metalness: 0.35 });
    this._addBox(x, h / 2, z, w, h, d, mat, { isWall: true, minimapColor: '#334155' });
  }

  _buildGenerator(x, y, z, metalMat, hazardMat) {
    const g = new THREE.Group();
    g.position.set(x, y, z);
    const body = new THREE.Mesh(new THREE.CylinderGeometry(1.4, 1.5, 3.2, 14), metalMat);
    body.rotation.z = Math.PI / 2;
    body.position.y = 1.6;
    body.castShadow = true;
    const base = new THREE.Mesh(new THREE.BoxGeometry(4.0, 0.6, 3.0), hazardMat);
    base.position.y = 0.3;
    const fan = new THREE.Mesh(
      new THREE.BoxGeometry(0.15, 2.0, 0.35),
      new THREE.MeshStandardMaterial({ color: 0x38bdf8, emissive: 0x0284c7, emissiveIntensity: 0.8 })
    );
    fan.position.set(1.7, 1.6, 0);
    g.add(body, base, fan);
    this.fans.push(fan);
    this.group.add(g);
    this.raycastMeshes.push(body, base);
    this.colliders.push({
      minX: x - 2.0, maxX: x + 2.0,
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
    cap.position.y = 3.8;
    const glass = new THREE.Mesh(
      new THREE.CylinderGeometry(1.05, 1.05, 2.9, 14),
      new THREE.MeshStandardMaterial({ color: 0x22ff88, emissive: 0x16a34a, emissiveIntensity: 0.9, transparent: true, opacity: 0.48 })
    );
    glass.position.y = 2.1;
    const crystal = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.65, 0),
      new THREE.MeshStandardMaterial({ color: 0x4ade80, emissive: 0x22ff55, emissiveIntensity: 1.8 })
    );
    crystal.position.y = 2.1;
    g.add(base, glass, crystal, cap);
    this.group.add(g);
    this.raycastMeshes.push(base, glass, cap);
    this.colliders.push({
      minX: x - 1.35, maxX: x + 1.35,
      minY: 0, maxY: 4.1,
      minZ: z - 1.35, maxZ: z + 1.35,
      isWall: true
    });
    this.minimapRects.push({ x: x - 1.35, z: z - 1.35, w: 2.7, d: 2.7, color: '#15803d' });
  }

  _buildPowerSwitch(x, y, z, metalMat) {
    const consoleMesh = this._addBox(x, 1.1, z, 1.3, 2.2, 1.6, metalMat, { isWall: true, minimapColor: '#facc15' });
    this.powerIndicatorMat = new THREE.MeshStandardMaterial({
      color: 0xff2233,
      emissive: 0xff0000,
      emissiveIntensity: 2.0
    });
    const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.22, 10, 8), this.powerIndicatorMat);
    bulb.position.set(x + 0.55, 2.2, z);
    this.group.add(bulb);

    const leverPivot = new THREE.Group();
    leverPivot.position.set(x + 0.68, 1.4, z);
    const arm = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.9, 0.14), new THREE.MeshStandardMaterial({ color: 0xfacc15 }));
    arm.position.y = 0.4;
    const handle = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.1, 0.42, 8), new THREE.MeshStandardMaterial({ color: 0xdc2626 }));
    handle.rotation.x = Math.PI / 2;
    handle.position.y = 0.85;
    leverPivot.add(arm, handle);
    leverPivot.rotation.z = -0.65; // OFF
    this.group.add(leverPivot);
    this.powerLever = leverPivot;
    consoleMesh.mesh.userData.isPower = true;
  }

  _buildMysteryBox(x, y, z) {
    this.mysteryBox.pos.set(x, y, z);
    const woodMat = new THREE.MeshStandardMaterial({ map: TextureFactory.createWoodTexture(), roughness: 0.72 });
    const trimMat = new THREE.MeshStandardMaterial({ color: 0xf59e0b, emissive: 0xb45309, emissiveIntensity: 0.7, metalness: 0.6 });

    const base = this._addBox(x, 0.48, z, 2.7, 0.96, 1.35, woodMat, { isWall: true, minimapColor: '#facc15' });
    base.mesh.userData.isMysteryBox = true;

    const lidGroup = new THREE.Group();
    lidGroup.position.set(x, 0.96, z - 0.65);
    const lid = new THREE.Mesh(new THREE.BoxGeometry(2.74, 0.22, 1.38), woodMat);
    lid.position.set(0, 0.11, 0.65);
    const qMark = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.05, 0.55), trimMat);
    qMark.position.set(0, 0.24, 0.65);
    lidGroup.add(lid, qMark);
    this.group.add(lidGroup);
    this.mysteryBox.lidGroup = lidGroup;

    // Faisceau lumineux vertical visible dans tout le ciel
    const beam = new THREE.Mesh(
      new THREE.CylinderGeometry(0.42, 0.68, 48, 12, 1, true),
      new THREE.MeshBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.22, side: THREE.DoubleSide, depthWrite: false })
    );
    beam.position.set(x, 24, z);
    this.group.add(beam);
    this.mysteryBox.beamMesh = beam;

    const light = new THREE.PointLight(0x38bdf8, 2.4, 14, 1.5);
    light.position.set(x, 2.2, z);
    this.group.add(light);
    this.mysteryBox.light = light;
  }

  _buildPackAPunch(x, y, z) {
    this.packAPunchPos.set(x, y, z);
    const bodyMat = new THREE.MeshStandardMaterial({ color: 0x24123b, roughness: 0.35, metalness: 0.72 });
    const neonMat = new THREE.MeshStandardMaterial({ color: 0xd946ef, emissive: 0xa21caf, emissiveIntensity: 1.8 });
    const goldMat = new THREE.MeshStandardMaterial({ color: 0xfacc15, emissive: 0xca8a04, emissiveIntensity: 0.9, metalness: 0.85 });

    this._addBox(x, y + 1.35, z, 2.8, 2.7, 1.6, bodyMat, { isWall: true, minimapColor: '#d946ef' });
    // Arche néon & bobines
    const arch = new THREE.Mesh(new THREE.BoxGeometry(3.0, 0.28, 1.75), neonMat);
    arch.position.set(x, y + 2.85, z);
    this.group.add(arch);

    for (const rx of [-0.55, 0.55]) {
      const roller = new THREE.Mesh(new THREE.CylinderGeometry(0.26, 0.26, 0.95, 10), goldMat);
      roller.rotation.z = Math.PI / 2;
      roller.position.set(x + rx, y + 1.4, z - 0.85);
      this.group.add(roller);
      this.papRollers.push(roller);
    }

    this.papRing = new THREE.Mesh(
      new THREE.RingGeometry(1.9, 2.25, 36),
      new THREE.MeshBasicMaterial({ color: 0xd946ef, transparent: true, opacity: 0.7, side: THREE.DoubleSide })
    );
    this.papRing.rotation.x = -Math.PI / 2;
    this.papRing.position.set(x, y + 0.04, z - 1.5);
    this.group.add(this.papRing);
  }

  _buildPerkMachine(perkId, pos, rotY) {
    const cfg = PERKS[perkId];
    if (!cfg) return;
    const g = new THREE.Group();
    g.position.copy(pos);
    g.rotation.y = rotY;

    const bodyMat = new THREE.MeshStandardMaterial({ color: cfg.int, roughness: 0.35, metalness: 0.55 });
    const trimMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.25, metalness: 0.8 });
    const screenMat = new THREE.MeshStandardMaterial({ color: cfg.int, emissive: cfg.int, emissiveIntensity: 1.5 });

    const body = new THREE.Mesh(new THREE.BoxGeometry(1.15, 2.45, 0.95), bodyMat);
    body.position.y = 1.225;
    body.castShadow = true;
    const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.58, 0.62, 0.45, 12), trimMat);
    cap.position.y = 2.65;
    const screen = new THREE.Mesh(new THREE.BoxGeometry(0.75, 0.65, 0.08), screenMat);
    screen.position.set(0, 1.85, 0.48);
    const crest = new THREE.Mesh(new THREE.OctahedronGeometry(0.28, 0), screenMat);
    crest.position.y = 3.15;
    g.add(body, cap, screen, crest);
    this.group.add(g);

    const light = new THREE.PointLight(cfg.int, 1.6, 10, 1.5);
    light.position.set(pos.x, pos.y + 2.5, pos.z);
    this.group.add(light);

    this.raycastMeshes.push(body);
    this.colliders.push({
      minX: pos.x - 0.65, maxX: pos.x + 0.65,
      minY: 0, maxY: 2.8,
      minZ: pos.z - 0.65, maxZ: pos.z + 0.65,
      isWall: true
    });
    this.minimapRects.push({ x: pos.x - 0.6, z: pos.z - 0.6, w: 1.2, d: 1.2, color: cfg.color });

    this.perkMachines.push({ id: perkId, cfg, pos: pos.clone(), group: g, light, screenMat, crest });
  }

  _buildWallBuy(weaponId, pos, rotY) {
    const wCfg = WEAPONS[weaponId];
    if (!wCfg) return;
    const tex = TextureFactory.createWallBuyTexture(wCfg.shortName, wCfg.wallCost);
    const plaque = new THREE.Mesh(
      new THREE.PlaneGeometry(2.1, 1.25),
      new THREE.MeshBasicMaterial({ map: tex, side: THREE.DoubleSide })
    );
    plaque.position.copy(pos);
    plaque.rotation.y = rotY;
    this.group.add(plaque);
    this.wallBuys.push({
      id: `wb_${weaponId}`,
      weaponId,
      name: wCfg.name,
      cost: wCfg.wallCost,
      ammoCost: Math.round(wCfg.wallCost * 0.5),
      pos: pos.clone()
    });
  }

  _buildBarrels() {
    const barrelTex = TextureFactory.createBarrelTexture();
    const barrelMat = new THREE.MeshStandardMaterial({ map: barrelTex, roughness: 0.45, metalness: 0.3 });
    const barrelCoords = [
      [-12, 0, -4], [12, 0, 4],
      [-28, 0, -10], [-28, 0, 10],
      [28, 0, -10], [28, 0, 10],
      [-8, 0, -34], [8, 0, -34],
      [-10, 0, 34], [10, 0, 34]
    ];

    barrelCoords.forEach(([x, y, z], index) => {
      const geo = new THREE.CylinderGeometry(0.5, 0.5, 1.35, 14);
      const mesh = new THREE.Mesh(geo, barrelMat.clone());
      mesh.position.set(x, y + 0.675, z);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      mesh.userData = { barrelId: index };
      this.group.add(mesh);
      this.barrelMeshes.push(mesh);

      this.barrels.push({
        id: index,
        pos: new THREE.Vector3(x, y + 0.675, z),
        mesh,
        hp: 40,
        alive: true,
        respawnCounter: 0
      });
    });
  }

  _buildNavGraph() {
    // Nœuds clés par secteur et aux passages de portes pour guider les zombies sans blocage
    this.navNodes = [
      { id: 'c_mid', zone: 'courtyard', pos: new THREE.Vector3(0, 0, 6), neighbors: ['c_w', 'c_e', 'c_n', 'c_s'] },
      { id: 'c_w', zone: 'courtyard', pos: new THREE.Vector3(-13, 0, 0), neighbors: ['c_mid', 'd_w'], door: null },
      { id: 'c_e', zone: 'courtyard', pos: new THREE.Vector3(13, 0, 0), neighbors: ['c_mid', 'd_e'], door: null },
      { id: 'c_n', zone: 'courtyard', pos: new THREE.Vector3(0, 0, -13), neighbors: ['c_mid', 'd_n'], door: null },
      { id: 'c_s', zone: 'courtyard', pos: new THREE.Vector3(0, 0, 13), neighbors: ['c_mid', 'd_s'], door: null },

      { id: 'd_w', zone: 'west', pos: new THREE.Vector3(-18, 0, 0), neighbors: ['c_w', 'w_mid'], door: 'door_west' },
      { id: 'w_mid', zone: 'west', pos: new THREE.Vector3(-25, 0, 0), neighbors: ['d_w', 'w_back', 'w_nw', 'w_sw'] },
      { id: 'w_back', zone: 'west', pos: new THREE.Vector3(-48, 0, 0), neighbors: ['w_mid'] },
      { id: 'w_nw', zone: 'west', pos: new THREE.Vector3(-34, 0, -18), neighbors: ['w_mid', 'd_nw'] },
      { id: 'w_sw', zone: 'west', pos: new THREE.Vector3(-34, 0, 18), neighbors: ['w_mid', 'd_sw'] },

      { id: 'd_e', zone: 'east', pos: new THREE.Vector3(18, 0, 0), neighbors: ['c_e', 'e_mid'], door: 'door_east' },
      { id: 'e_mid', zone: 'east', pos: new THREE.Vector3(25, 0, 0), neighbors: ['d_e', 'e_back', 'e_ne', 'e_se'] },
      { id: 'e_back', zone: 'east', pos: new THREE.Vector3(46, 0, 0), neighbors: ['e_mid'] },
      { id: 'e_ne', zone: 'east', pos: new THREE.Vector3(34, 0, -18), neighbors: ['e_mid', 'd_ne'] },
      { id: 'e_se', zone: 'east', pos: new THREE.Vector3(34, 0, 18), neighbors: ['e_mid', 'd_se'] },

      { id: 'd_n', zone: 'north', pos: new THREE.Vector3(0, 0, -18), neighbors: ['c_n', 'n_mid'], door: 'door_north' },
      { id: 'n_mid', zone: 'north', pos: new THREE.Vector3(0, 0, -25), neighbors: ['d_n', 'n_back', 'n_nw', 'n_ne'] },
      { id: 'n_back', zone: 'north', pos: new THREE.Vector3(0, 0, -50), neighbors: ['n_mid'] },
      { id: 'n_nw', zone: 'north', pos: new THREE.Vector3(-22, 0, -35), neighbors: ['n_mid', 'd_nw'] },
      { id: 'n_ne', zone: 'north', pos: new THREE.Vector3(22, 0, -35), neighbors: ['n_mid', 'd_ne'] },

      { id: 'd_s', zone: 'south', pos: new THREE.Vector3(0, 0, 18), neighbors: ['c_s', 's_mid'], door: 'door_south' },
      { id: 's_mid', zone: 'south', pos: new THREE.Vector3(0, 0, 26), neighbors: ['d_s', 's_back', 's_sw', 's_se'] },
      { id: 's_back', zone: 'south', pos: new THREE.Vector3(0, 0, 50), neighbors: ['s_mid'] },
      { id: 's_sw', zone: 'south', pos: new THREE.Vector3(-22, 0, 35), neighbors: ['s_mid', 'd_sw'] },
      { id: 's_se', zone: 'south', pos: new THREE.Vector3(22, 0, 35), neighbors: ['s_mid', 'd_se'] },

      { id: 'd_nw', zone: 'west', pos: new THREE.Vector3(-34, 0, -22), neighbors: ['w_nw', 'n_nw'], door: 'door_nw' },
      { id: 'd_ne', zone: 'east', pos: new THREE.Vector3(34, 0, -22), neighbors: ['e_ne', 'n_ne'], door: 'door_ne' },
      { id: 'd_sw', zone: 'west', pos: new THREE.Vector3(-34, 0, 22), neighbors: ['w_sw', 's_sw'], door: 'door_sw' },
      { id: 'd_se', zone: 'east', pos: new THREE.Vector3(34, 0, 22), neighbors: ['e_se', 's_se'], door: 'door_se' }
    ];
    this.navMap = new Map(this.navNodes.map((n) => [n.id, n]));
  }

  getZoneIdAt(x, z) {
    if (Math.abs(x) <= 18 && Math.abs(z) <= 18) return 'courtyard';
    if (x < -18 && Math.abs(z) <= 22) return 'west';
    if (x > 18 && Math.abs(z) <= 22) return 'east';
    if (z < -18) return 'north';
    if (z > 18) return 'south';
    return 'courtyard';
  }

  getZoneAt(x, z) {
    const id = this.getZoneIdAt(x, z);
    const names = {
      courtyard: 'COUR DE QUARANTAINE',
      west: 'CENTRALE ÉLECTRIQUE',
      east: 'LABO ÉLÉMENT 115',
      north: 'HANGAR BLINDÉ',
      south: 'CHAMBRE DU RÉACTEUR'
    };
    return names[id] || 'BASTION ZÉRO';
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
    if (fromZone === toZone && fromPos.distanceTo(toPos) < 26) {
      return toPos;
    }

    const nearestNode = (p) => {
      let best = null;
      let bestD = Infinity;
      for (const n of this.navNodes) {
        const d = Math.hypot(p.x - n.pos.x, p.z - n.pos.z);
        if (d < bestD) {
          bestD = d;
          best = n;
        }
      }
      return best;
    };

    const start = nearestNode(fromPos);
    const goal = nearestNode(toPos);
    if (!start || !goal || start.id === goal.id) return toPos;

    const closedDoors = new Set(this.doors.filter((d) => !d.open).map((d) => d.id));
    const queue = [[start.id]];
    const visited = new Set([start.id]);

    while (queue.length > 0) {
      const path = queue.shift();
      const currId = path[path.length - 1];
      if (currId === goal.id) {
        const nextId = path[1] || goal.id;
        return this.navMap.get(nextId)?.pos || toPos;
      }
      const node = this.navMap.get(currId);
      for (const nbId of node.neighbors) {
        if (visited.has(nbId)) continue;
        const nb = this.navMap.get(nbId);
        if (nb.door && closedDoors.has(nb.door)) continue;
        visited.add(nbId);
        queue.push([...path, nbId]);
      }
    }
    return toPos;
  }

  openDoor(doorId) {
    const d = this.doors.find((item) => item.id === doorId);
    if (!d || d.open) return false;
    d.open = true;
    d.collider.disabled = true;
    const idx = this.raycastMeshes.indexOf(d.mesh);
    if (idx !== -1) this.raycastMeshes.splice(idx, 1);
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
      el.light.intensity = this.powerOn ? el.baseIntensity * 0.25 : el.baseIntensity;
    }
    for (const pm of this.perkMachines) {
      const active = this.powerOn || !pm.cfg.requiresPower;
      pm.light.intensity = active ? 1.8 : 0.35;
      pm.screenMat.emissiveIntensity = active ? 1.6 : 0.2;
    }
    if (this.hemiLight) {
      this.hemiLight.intensity = this.powerOn ? 1.55 : 1.15;
    }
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

  triggerMysteryBox(chosenWeaponId) {
    const mb = this.mysteryBox;
    if (mb.state !== 'IDLE') return false;
    mb.state = 'ROLLING';
    mb.timer = 3.2;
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
        mb.timer = 10.0; // 10s pour récupérer l'arme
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
    } else {
      if (mb.lidGroup && mb.lidGroup.rotation.x > 0) {
        mb.lidGroup.rotation.x = Math.max(0, mb.lidGroup.rotation.x - dt * 3.0);
      }
    }
  }

  setFogMode(isSpecial) {
    if (!this.scene.fog) return;
    if (isSpecial) {
      this.scene.background.setHex(0x140709);
      this.scene.fog.color.setHex(0x18090c);
      this.scene.fog.density = 0.0145;
    } else {
      this.scene.background.setHex(0x050810);
      this.scene.fog.color.setHex(0x050810);
      this.scene.fog.density = 0.0085;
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
  }

  resetBarrels() {
    for (const b of this.barrels) {
      b.alive = true;
      b.hp = 40;
      b.respawnCounter = 0;
      b.mesh.visible = true;
    }
  }

  tickWaveBarrels() {
    for (const b of this.barrels) {
      if (!b.alive) {
        b.respawnCounter++;
        if (b.respawnCounter >= 2) {
          b.alive = true;
          b.hp = 40;
          b.respawnCounter = 0;
          b.mesh.visible = true;
        }
      }
    }
  }

  setActiveRelay(indexOrNull) {
    this.relayZones.forEach((z, idx) => {
      const isActive = indexOrNull === idx;
      z.active = isActive;
      z.ringMesh.visible = isActive;
    });
  }

  getActiveRelay() {
    return this.relayZones.find((z) => z.active) || null;
  }

  getFloorHeight(x, z, currentY) {
    let bestY = 0;

    for (const r of this.ramps) {
      if (x >= r.minX - 0.15 && x <= r.maxX + 0.15 && z >= r.minZ - 0.15 && z <= r.maxZ + 0.15) {
        const coord = r.axis === 'x' ? x : z;
        const t = Math.max(0, Math.min(1, (coord - r.start) / (r.end - r.start)));
        const rampY = r.yStart + t * (r.yEnd - r.yStart);
        if (rampY <= currentY + 1.05 && rampY > bestY) {
          bestY = rampY;
        }
      }
    }

    for (const c of this.colliders) {
      if (c.isWall || c.disabled) continue;
      if (x >= c.minX && x <= c.maxX && z >= c.minZ && z <= c.maxZ) {
        if (c.maxY <= currentY + 0.85 && c.maxY > bestY) {
          bestY = c.maxY;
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

    for (const c of this.colliders) {
      if (c.disabled) continue;
      if (ignoreWindows && c.isWindow) continue;
      if (c.maxY <= footY + 0.55) continue;
      if (c.minY >= footY + bodyHeight - 0.05) continue;

      const closestX = Math.max(c.minX, Math.min(pos.x, c.maxX));
      const closestZ = Math.max(c.minZ, Math.min(pos.z, c.maxZ));
      const dx = pos.x - closestX;
      const dz = pos.z - closestZ;
      const distSq = dx * dx + dz * dz;

      if (distSq < radius * radius) {
        const dist = Math.sqrt(distSq);
        if (dist > 0.0001) {
          const push = radius - dist;
          pos.x += (dx / dist) * push;
          pos.z += (dz / dist) * push;
        } else {
          const penLeft = Math.abs(pos.x - c.minX);
          const penRight = Math.abs(c.maxX - pos.x);
          const penTop = Math.abs(pos.z - c.minZ);
          const penBottom = Math.abs(c.maxZ - pos.z);
          const minPen = Math.min(penLeft, penRight, penTop, penBottom);
          if (minPen === penLeft) pos.x = c.minX - radius;
          else if (minPen === penRight) pos.x = c.maxX + radius;
          else if (minPen === penTop) pos.z = c.minZ - radius;
          else pos.z = c.maxZ + radius;
        }
      }
    }
  }

  update(dt, elapsed) {
    if (this.armoryCrystal) {
      this.armoryCrystal.rotation.y += dt * 1.4;
      this.armoryCrystal.position.y = 2.5 + Math.sin(elapsed * 2.5) * 0.14;
    }
    if (this.armoryRing) {
      this.armoryRing.rotation.z += dt * 0.4;
    }
    if (this.papRing) {
      this.papRing.rotation.z -= dt * 0.9;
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
    for (let i = 0; i < this.beaconCones.length; i++) {
      this.beaconCones[i].rotation.z = Math.sin(elapsed * 0.5 + i) * 0.25;
    }
    for (const d of this.doors) {
      if (d.open && d.animProgress < 1) {
        d.animProgress = Math.min(1, d.animProgress + dt * 2.2);
        d.mesh.position.y = d.baseY + d.animProgress * 4.2;
        if (d.animProgress >= 1) d.mesh.visible = false;
      }
    }
    this.updateMysteryBox(dt, elapsed);
  }
}
