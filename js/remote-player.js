import * as THREE from 'three';
import { TextureFactory } from './textures.js';
import {
  extrudeSideProfile,
  buildTube,
  sculptHumanoidHead,
  sculptAnatomicalTorso,
  sculptPelvisGeo,
  sculptMuscularLimb,
  sculptCombatBoot,
  buildTacticalHandMesh
} from './sculpt3d.js';
import { buildWorldWeaponMesh } from './models-weapons.js';

export class RemotePlayerManager {
  constructor(scene, overlayContainer) {
    this.scene = scene;
    this.overlayContainer = overlayContainer;
    this.players = new Map();
  }

  clear() {
    for (const p of this.players.values()) {
      this.scene.remove(p.group);
      p.el.remove();
    }
    this.players.clear();
  }

  _setAvatarWeapon(p, weaponId = 'pistol', isPap = false) {
    const wid = weaponId || 'pistol';
    const pap = Boolean(isPap);
    if (p.weaponId === wid && p.weaponPap === pap && p.weaponMesh) return;

    if (p.weaponMesh) {
      p.weaponMount.remove(p.weaponMesh);
    }
    const wMesh = buildWorldWeaponMesh(wid, pap);
    // buildWorldWeaponMesh met une échelle 1.85 pour la Boîte Mystère ; ramenons à l'échelle humaine 1:1
    wMesh.scale.setScalar(1.05);
    p.weaponMount.add(wMesh);
    p.weaponMesh = wMesh;
    p.weaponId = wid;
    p.weaponPap = pap;
  }

  _createAvatar(id, name, colorHex) {
    const group = new THREE.Group();
    const bodyRoot = new THREE.Group();
    group.add(bodyRoot);

    const colorInt = parseInt((colorHex || '#00f0ff').replace('#', ''), 16) || 0x00f0ff;

    const armorSet = TextureFactory.getArmorPlateSet('tactical');
    const camoSet = TextureFactory.getTacticalSleeveSet(2);
    const dkSet = TextureFactory.getBrushedMetalSet('darkSteel', 2);
    const gloveSet = TextureFactory.getCarbonGloveSet(3);

    const armorMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: armorSet.map,
      bumpMap: armorSet.bumpMap,
      bumpScale: 0.012,
      roughness: 0.38,
      metalness: 0.62
    });
    const camoMat = new THREE.MeshStandardMaterial({
      color: 0xdce6f5,
      map: camoSet.map,
      bumpMap: camoSet.bumpMap,
      bumpScale: 0.01,
      roughness: 0.78,
      metalness: 0.1
    });
    const darkMat = new THREE.MeshStandardMaterial({
      color: 0xc2ccd8,
      map: dkSet.map,
      bumpMap: dkSet.bumpMap,
      bumpScale: 0.008,
      roughness: 0.48,
      metalness: 0.68
    });
    const gloveMat = new THREE.MeshStandardMaterial({
      color: 0xd8e0ec,
      map: gloveSet.map,
      bumpMap: gloveSet.bumpMap,
      bumpScale: 0.007,
      roughness: 0.54,
      metalness: 0.24
    });
    const accentMat = new THREE.MeshStandardMaterial({
      color: colorInt,
      emissive: colorInt,
      emissiveIntensity: 1.35,
      roughness: 0.18,
      metalness: 0.3
    });

    const handMats = {
      glove: gloveMat,
      darkMetal: darkMat,
      gloveStrip: accentMat
    };

    // Bassin & ceinturon tactique avec holster de cuisse
    const pelvis = new THREE.Mesh(sculptPelvisGeo('op_pelvis', 1.0), camoMat);
    pelvis.position.y = 0.86;
    pelvis.castShadow = true;
    bodyRoot.add(pelvis);

    const belt = new THREE.Mesh(new THREE.CylinderGeometry(0.205, 0.205, 0.08, 16), darkMat);
    belt.scale.set(1.04, 1, 0.74);
    belt.position.y = 0.90;
    bodyRoot.add(belt);

    // Jambes articulées à 2 segments (Hanche -> Cuisse + Holster -> Genou + Genouillère -> Mollet + Botte 3D)
    const thighGeo = sculptMuscularLimb('op_thigh', 0.40, 0.112, 0.118, 0.086, 0.38);
    const calfGeo = sculptMuscularLimb('op_calf', 0.36, 0.086, 0.090, 0.062, 0.34);
    const bootGeo = sculptCombatBoot('op_boot', 0.76);

    const makeLeg = (lx, hasHolster = false) => {
      const hip = new THREE.Group();
      hip.position.set(lx, 0.86, 0);
      const thigh = new THREE.Mesh(thighGeo, camoMat);
      thigh.castShadow = true;
      hip.add(thigh);

      if (hasHolster) {
        const holster = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.16, 0.11), darkMat);
        holster.position.set(0.11, -0.18, -0.01);
        hip.add(holster);
      }

      const knee = new THREE.Group();
      knee.position.set(0, -0.40, 0);
      const pad = new THREE.Mesh(new THREE.SphereGeometry(0.075, 10, 8), armorMat);
      pad.scale.set(1.0, 1.15, 0.65);
      pad.position.set(0, 0.01, -0.065);
      const padPip = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.025, 0.02), accentMat);
      padPip.position.set(0, 0.01, -0.11);

      const calf = new THREE.Mesh(calfGeo, camoMat);
      calf.castShadow = true;
      const boot = new THREE.Mesh(bootGeo, darkMat);
      boot.position.set(0, -0.35, 0.02);
      boot.castShadow = true;

      knee.add(pad, padPip, calf, boot);
      hip.add(knee);
      bodyRoot.add(hip);
      return { hip, knee };
    };

    const legL = makeLeg(-0.155, false);
    const legR = makeLeg(0.155, true);

    // Torse anatomique + Gilet porte-plaques JPC biseauté + Chargeurs STANAG + Sac à dos + Radio
    const torsoPivot = new THREE.Group();
    torsoPivot.position.set(0, 0.88, 0);
    bodyRoot.add(torsoPivot);

    const torsoMesh = new THREE.Mesh(
      sculptAnatomicalTorso('op_torso', {
        height: 0.64,
        waistW: 0.19,
        chestW: 0.28,
        waistD: 0.13,
        chestD: 0.18,
        hunch: 0.015,
        muscle: 1.15
      }),
      camoMat
    );
    torsoMesh.castShadow = true;
    torsoPivot.add(torsoMesh);

    // Gilet balistique avant/arrière biseauté
    const vestGeo = extrudeSideProfile(
      [
        [-0.21, 0.12],
        [-0.19, 0.52],
        [0.19, 0.52],
        [0.20, 0.12]
      ],
      0.46,
      { bevel: 0.03, bevelSegments: 2 }
    );
    const vest = new THREE.Mesh(vestGeo, armorMat);
    vest.castShadow = true;
    torsoPivot.add(vest);

    // Bandeau IFF lumineux poitrine & dos + 3 porte-chargeurs avant
    const iffFront = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.045, 0.02), accentMat);
    iffFront.position.set(0, 0.44, -0.205);
    const iffBack = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.045, 0.02), accentMat);
    iffBack.position.set(0, 0.44, 0.255);
    torsoPivot.add(iffFront, iffBack);

    for (let m = -1; m <= 1; m++) {
      const pouch = new THREE.Mesh(new THREE.BoxGeometry(0.085, 0.14, 0.055), darkMat);
      pouch.position.set(m * 0.105, 0.23, -0.215);
      torsoPivot.add(pouch);
    }

    // Sac à dos d'assaut profilé + antenne radio souple
    const packGeo = extrudeSideProfile(
      [
        [0.18, 0.10],
        [0.34, 0.12],
        [0.32, 0.52],
        [0.18, 0.54]
      ],
      0.34,
      { bevel: 0.03, bevelSegments: 2 }
    );
    const pack = new THREE.Mesh(packGeo, darkMat);
    pack.castShadow = true;
    const antenna = new THREE.Mesh(new THREE.CylinderGeometry(0.004, 0.006, 0.36, 6), darkMat);
    antenna.position.set(-0.18, 0.68, 0.16);
    torsoPivot.add(pack, antenna);

    // Épaulières courbes Spec-Ops
    const pauldronGeo = new THREE.SphereGeometry(0.125, 12, 10, 0, Math.PI * 2, 0, Math.PI * 0.55);
    for (const sx of [-1, 1]) {
      const pMesh = new THREE.Mesh(pauldronGeo, armorMat);
      pMesh.position.set(sx * 0.30, 0.55, 0);
      pMesh.rotation.z = -sx * 0.42;
      torsoPivot.add(pMesh);
    }

    // Tête sculptée (cagoule) + Casque tactique FAST + Montage NVG + Casque audio Peltor + Visière HUD courbe
    const headPivot = new THREE.Group();
    headPivot.position.set(0, 0.68, -0.01);
    torsoPivot.add(headPivot);

    const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.072, 0.085, 0.12, 12), darkMat);
    neck.position.y = -0.02;
    const headMesh = new THREE.Mesh(
      sculptHumanoidHead('op_head', { radius: 0.155, gaunt: 0.2, browProminence: 0.8 }),
      darkMat
    );
    headMesh.position.y = 0.14;
    headMesh.castShadow = true;

    const helmetGeo = new THREE.SphereGeometry(0.178, 18, 12, 0, Math.PI * 2, 0, Math.PI * 0.58);
    helmetGeo.scale(1.02, 0.98, 1.08);
    const helmet = new THREE.Mesh(helmetGeo, armorMat);
    helmet.position.set(0, 0.17, 0.01);
    helmet.rotation.x = -0.08;
    helmet.castShadow = true;

    // Embase NVG frontale & rails ARC latéraux + écouteurs tactiques
    const nvgMount = new THREE.Mesh(new THREE.BoxGeometry(0.065, 0.055, 0.03), darkMat);
    nvgMount.position.set(0, 0.24, -0.175);
    for (const sx of [-1, 1]) {
      const earCup = new THREE.Mesh(new THREE.CylinderGeometry(0.048, 0.048, 0.036, 12), darkMat);
      earCup.rotation.z = Math.PI / 2;
      earCup.position.set(sx * 0.165, 0.14, 0.01);
      headPivot.add(earCup);
    }

    // Visière panoramique HUD lumineuse courbée vers l'avant (-Z)
    const visorGeo = new THREE.CylinderGeometry(0.168, 0.168, 0.082, 16, 1, true, Math.PI - 0.92, 1.84);
    const visor = new THREE.Mesh(visorGeo, accentMat);
    visor.position.set(0, 0.155, -0.005);

    headPivot.add(neck, headMesh, helmet, nvgMount, visor);

    // Pivot de visée (bras articulés + mains gantées 5 doigts + Arme 3D réelle synchronisée)
    const aimPivot = new THREE.Group();
    aimPivot.position.set(0, 0.50, 0);
    torsoPivot.add(aimPivot);

    const uArmGeo = sculptMuscularLimb('op_uarm', 0.27, 0.076, 0.080, 0.062, 0.42);
    const fArmGeo = sculptMuscularLimb('op_farm', 0.25, 0.062, 0.064, 0.048, 0.35);

    // Bras droit épaulant l'arme
    const armR = new THREE.Group();
    armR.position.set(0.28, 0.02, 0);
    armR.rotation.set(0.88, 0.12, -0.08);
    armR.add(new THREE.Mesh(uArmGeo, camoMat));
    const elbowR = new THREE.Group();
    elbowR.position.set(0, -0.26, 0);
    elbowR.rotation.set(0.75, 0, 0.22);
    elbowR.add(new THREE.Mesh(fArmGeo, camoMat));
    const handR = buildTacticalHandMesh(handMats, 1, 'rifle', 1.15);
    handR.position.set(0, -0.25, 0);
    handR.rotation.x = -1.35;
    elbowR.add(handR);
    armR.add(elbowR);

    // Bras gauche soutenant le garde-main
    const armL = new THREE.Group();
    armL.position.set(-0.28, 0.02, 0);
    armL.rotation.set(1.12, -0.46, 0.16);
    armL.add(new THREE.Mesh(uArmGeo, camoMat));
    const elbowL = new THREE.Group();
    elbowL.position.set(0, -0.26, 0);
    elbowL.rotation.set(0.58, 0, -0.35);
    elbowL.add(new THREE.Mesh(fArmGeo, camoMat));
    const handL = buildTacticalHandMesh(handMats, -1, 'support', 1.15);
    handL.position.set(0, -0.25, 0);
    handL.rotation.x = -1.25;
    elbowL.add(handL);
    armL.add(elbowL);

    const weaponMount = new THREE.Group();
    weaponMount.position.set(0.18, -0.10, -0.34);
    aimPivot.add(armR, armL, weaponMount);

    this.scene.add(group);

    const el = document.createElement('div');
    el.className = 'remote-tag';
    el.innerHTML = `
      <div class="remote-name" style="color:${colorHex || '#00f0ff'}"></div>
      <div class="remote-hp-bar"><div class="remote-hp-fill"></div></div>
      <div class="remote-downed-badge" style="display:none">⚠ À TERRE — [E] RÉANIMER</div>
    `;
    el.querySelector('.remote-name').textContent = name || 'Allié';
    if (this.overlayContainer) this.overlayContainer.appendChild(el);

    const playerObj = {
      id,
      name,
      colorHex: colorHex || '#00f0ff',
      colorInt,
      group,
      bodyRoot,
      torsoPivot,
      headPivot,
      aimPivot,
      weaponMount,
      weaponMesh: null,
      weaponId: null,
      weaponPap: false,
      legL: legL.hip,
      kneeL: legL.knee,
      legR: legR.hip,
      kneeR: legR.knee,
      el,
      hpFill: el.querySelector('.remote-hp-fill'),
      downedBadge: el.querySelector('.remote-downed-badge'),
      pos: new THREE.Vector3(),
      targetPos: new THREE.Vector3(),
      yaw: 0,
      targetYaw: 0,
      pitch: 0,
      hp: 100,
      shield: 100,
      downed: false,
      dead: false,
      crouching: false,
      walkPhase: 0
    };

    this._setAvatarWeapon(playerObj, 'pistol', false);
    return playerObj;
  }

  upsertFromState(state) {
    let p = this.players.get(state.id);
    if (!p) {
      p = this._createAvatar(state.id, state.name, state.color);
      p.pos.set(state.x, state.y, state.z);
      p.group.position.copy(p.pos);
      this.players.set(state.id, p);
    }
    p.targetPos.set(state.x, state.y, state.z);
    p.targetYaw = state.yaw || 0;
    p.pitch = state.pitch || 0;
    p.hp = state.hp ?? 100;
    p.shield = state.shield ?? 100;
    p.downed = Boolean(state.downed);
    p.dead = Boolean(state.dead);
    p.crouching = Boolean(state.crouching);
    if (state.w) {
      this._setAvatarWeapon(p, state.w, state.pap);
    }
    if (state.name && state.name !== p.name) {
      p.name = state.name;
      p.el.querySelector('.remote-name').textContent = state.name;
    }
  }

  removePlayer(id) {
    const p = this.players.get(id);
    if (!p) return;
    this.scene.remove(p.group);
    p.el.remove();
    this.players.delete(id);
  }

  getNearestDowned(pos, maxDist = 3.2) {
    let best = null;
    let bestD = maxDist;
    for (const p of this.players.values()) {
      if (!p.downed || p.dead) continue;
      const d = p.pos.distanceTo(pos);
      if (d < bestD) {
        bestD = d;
        best = p;
      }
    }
    return best;
  }

  getAlivePositions() {
    const list = [];
    for (const p of this.players.values()) {
      if (!p.downed && !p.dead) {
        list.push({ id: p.id, pos: p.pos });
      }
    }
    return list;
  }

  update(dt, camera) {
    const w = window.innerWidth;
    const h = window.innerHeight;
    const proj = new THREE.Vector3();

    for (const p of this.players.values()) {
      p.group.visible = !p.dead;
      if (p.dead) {
        p.el.style.display = 'none';
        continue;
      }

      const prevPos = p.pos.clone();
      p.pos.lerp(p.targetPos, Math.min(1, dt * 14));
      p.group.position.copy(p.pos);

      let diff = p.targetYaw - p.yaw;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      p.yaw += diff * Math.min(1, dt * 14);
      p.group.rotation.y = p.yaw;

      const clampedPitch = Math.max(-0.85, Math.min(0.85, p.pitch || 0));
      p.headPivot.rotation.x = clampedPitch * 0.65;
      p.aimPivot.rotation.x = clampedPitch * 0.75;

      const moveDist = prevPos.distanceTo(p.pos);

      if (p.downed) {
        // Posture réaliste d'opérateur blessé assis au sol (sans écrasement scale.y !)
        p.bodyRoot.position.y = -0.68;
        p.torsoPivot.rotation.x = -0.46;
        p.legL.rotation.x = 1.38;
        p.legR.rotation.x = 1.28;
        p.kneeL.rotation.x = -0.35;
        p.kneeR.rotation.x = -0.52;
      } else if (p.crouching) {
        // Accroupissement tactique articulé (flexion hanches + genoux)
        const s = moveDist > 0.004 ? Math.sin((p.walkPhase += dt * 10)) * 0.32 : 0;
        p.bodyRoot.position.y = -0.32;
        p.torsoPivot.rotation.x = 0.20;
        p.legL.rotation.x = 0.82 + s;
        p.legR.rotation.x = 0.82 - s;
        p.kneeL.rotation.x = -1.24;
        p.kneeR.rotation.x = -1.24;
      } else {
        p.bodyRoot.position.y = 0;
        p.torsoPivot.rotation.x = 0.04;
        if (moveDist > 0.004) {
          p.walkPhase += dt * 12;
          const sL = Math.sin(p.walkPhase);
          const sR = -sL;
          p.legL.rotation.x = sL * 0.58;
          p.legR.rotation.x = sR * 0.58;
          p.kneeL.rotation.x = -Math.max(0, -sL) * 0.72;
          p.kneeR.rotation.x = -Math.max(0, -sR) * 0.72;
          p.bodyRoot.position.y = -Math.abs(sL) * 0.035;
        } else {
          p.legL.rotation.x *= 0.84;
          p.legR.rotation.x *= 0.84;
          p.kneeL.rotation.x *= 0.84;
          p.kneeR.rotation.x *= 0.84;
        }
      }

      const hpPct = Math.max(0, Math.min(100, (p.hp / 250) * 100));
      p.hpFill.style.width = `${Math.min(100, hpPct)}%`;
      p.downedBadge.style.display = p.downed ? 'block' : 'none';

      const tagHeight = p.downed ? 1.25 : (p.crouching ? 1.75 : 2.18);
      proj.copy(p.pos).add(new THREE.Vector3(0, tagHeight, 0)).project(camera);
      if (proj.z > 1) {
        p.el.style.display = 'none';
      } else {
        p.el.style.display = 'flex';
        p.el.style.left = `${(proj.x * 0.5 + 0.5) * w}px`;
        p.el.style.top = `${(-proj.y * 0.5 + 0.5) * h}px`;
      }
    }
  }
}
