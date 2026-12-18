import * as THREE from 'three';
import { MERCENARIES, MAX_ACTIVE_MERCENARIES } from './config.js';
import { TextureFactory } from './textures.js';
import {
  extrudeSideProfile,
  sculptHumanoidHead,
  sculptAnatomicalTorso,
  sculptPelvisGeo,
  sculptMuscularLimb,
  sculptCombatBoot,
  buildTacticalHandMesh
} from './sculpt3d.js';
import { buildWorldWeaponMesh } from './models-weapons.js';

export class MercenaryManager {
  constructor(scene, overlayContainer) {
    this.scene = scene;
    this.overlayContainer = overlayContainer;
    this.activeMercs = new Map(); // mercId -> mercInstance
    this.maxActive = MAX_ACTIVE_MERCENARIES;
    this.stance = 'ESCORT'; // 'ESCORT' | 'HOLD' | 'ASSAULT'
    this.holdAnchor = new THREE.Vector3();
    this._losRaycaster = new THREE.Raycaster();
  }

  clear() {
    for (const m of this.activeMercs.values()) {
      this.scene.remove(m.group);
      m.el?.remove();
    }
    this.activeMercs.clear();
    this.stance = 'ESCORT';
  }

  getStanceLabel() {
    if (this.stance === 'HOLD') return 'TENIR POSITION';
    if (this.stance === 'ASSAULT') return 'ASSAUT LIBRE';
    return 'ESCORTE';
  }

  cycleStance(anchorPos) {
    const order = ['ESCORT', 'HOLD', 'ASSAULT'];
    this.stance = order[(order.indexOf(this.stance) + 1) % order.length];
    if (this.stance === 'HOLD' && anchorPos) {
      this.holdAnchor.copy(anchorPos);
    }
    return { stance: this.stance, label: this.getStanceLabel() };
  }

  getTargetPositions() {
    const out = [];
    for (const m of this.activeMercs.values()) {
      if (!m.downed) out.push({ id: m.id, pos: m.pos });
    }
    return out;
  }

  damageMercenary(mercId, amount, callbacks) {
    const m = this.activeMercs.get(mercId);
    if (!m || m.downed) return;
    m.hp = Math.max(0, m.hp - amount);
    if (m.hp <= 0) {
      m.downed = true;
      m.recoverTimer = 16;
      callbacks?.onMercStatus?.(`${m.cfg.name} reprend son souffle (16s)...`, '#ff9d00');
    }
  }

  teleportSquadNear(destPos, map) {
    const list = Array.from(this.activeMercs.values());
    list.forEach((m, idx) => {
      const ang = (idx - 1) * 1.15;
      m.pos.set(destPos.x + Math.cos(ang) * 2.4, destPos.y, destPos.z + Math.sin(ang) * 2.4);
      map.resolveHorizontalCollision(m.pos, 0.48, m.pos.y, 1.8, false);
      m.pos.y = map.getFloorHeight(m.pos.x, m.pos.z, m.pos.y);
      m.group.position.copy(m.pos);
      m.waypoint = null;
      m.waypointTimer = 0;
    });
  }

  getActiveList() {
    return Array.from(this.activeMercs.values());
  }

  hasMercenary(mercId) {
    return this.activeMercs.has(mercId);
  }

  getActiveCount() {
    return this.activeMercs.size;
  }

  canRevivePlayer() {
    for (const m of this.activeMercs.values()) {
      if (!m.downed) return true;
    }
    return false;
  }

  getDamageMultiplier(playerPos) {
    let mult = 1.0;
    for (const m of this.activeMercs.values()) {
      if (m.downed || !m.cfg.damageBoostAura) continue;
      if (m.pos.distanceTo(playerPos) <= 22) {
        mult = Math.max(mult, 1.0 + m.cfg.damageBoostAura);
      }
    }
    return mult;
  }

  dismissMercenary(mercId) {
    const m = this.activeMercs.get(mercId);
    if (!m) return false;
    this.scene.remove(m.group);
    m.el?.remove();
    this.activeMercs.delete(mercId);
    return true;
  }

  healMercenary(mercId) {
    const m = this.activeMercs.get(mercId);
    if (!m) return false;
    m.hp = m.maxHp;
    m.downed = false;
    m.recoverTimer = 0;
    return true;
  }

  hireMercenary(mercId, spawnOrigin) {
    const cfg = MERCENARIES.find((item) => item.id === mercId);
    if (!cfg) return { ok: false, reason: 'Mercenaire introuvable.' };

    if (this.activeMercs.has(mercId)) {
      this.healMercenary(mercId);
      return { ok: true, healed: true, cfg };
    }

    if (this.activeMercs.size >= this.maxActive) {
      return { ok: false, reason: `Escouade complète (${this.maxActive}/${this.maxActive}). Congédiez un PNJ d'abord.` };
    }

    const slotIdx = this.activeMercs.size;
    const angle = (slotIdx - 1) * 1.1;
    const spawnPos = new THREE.Vector3(
      (spawnOrigin?.x || 0) + Math.cos(angle) * 2.2,
      spawnOrigin?.y || 0,
      (spawnOrigin?.z || 6) + Math.sin(angle) * 2.2
    );

    const instance = this._createMercenary3D(cfg, spawnPos, slotIdx);
    this.activeMercs.set(mercId, instance);
    return { ok: true, healed: false, cfg };
  }

  _createMercenary3D(cfg, spawnPos, slotIdx) {
    const isCarlos = cfg.id === 'carlos_gambinos';
    const isHeavy = cfg.id === 'rex_sterling' || cfg.id === 'viktor_drago';
    const scale = isCarlos ? 1.09 : (isHeavy ? 1.06 : 1.0);

    const group = new THREE.Group();
    group.position.copy(spawnPos);
    const bodyRoot = new THREE.Group();
    bodyRoot.scale.setScalar(scale);
    group.add(bodyRoot);

    const colorInt = parseInt(cfg.colorHex.replace('#', ''), 16) || 0x00f0ff;
    const armorSet = TextureFactory.getArmorPlateSet(isHeavy ? 'riot' : 'tactical');
    const camoSet = TextureFactory.getTacticalSleeveSet(2);
    const dkSet = TextureFactory.getBrushedMetalSet('darkSteel', 2);
    const brSet = TextureFactory.getBrushedMetalSet('brass', 2);
    const gloveSet = TextureFactory.getCarbonGloveSet(3);

    const humanSkinMat = new THREE.MeshStandardMaterial({
      color: isCarlos ? 0xc68e68 : 0xd4a383,
      roughness: 0.62,
      metalness: 0.04
    });
    const suitOrCamoMat = new THREE.MeshStandardMaterial({
      color: isCarlos ? 0x141418 : (cfg.id === 'helene_roche' ? 0xe2e8f0 : 0xcfdbe8),
      map: camoSet.map,
      bumpMap: camoSet.bumpMap,
      bumpScale: 0.009,
      roughness: isCarlos ? 0.42 : 0.75,
      metalness: isCarlos ? 0.25 : 0.1
    });
    const armorMat = new THREE.MeshStandardMaterial({
      color: isCarlos ? 0x1f1f26 : (cfg.id === 'helene_roche' ? 0xf8fafc : 0xdbe6f5),
      map: armorSet.map,
      bumpMap: armorSet.bumpMap,
      bumpScale: 0.011,
      roughness: 0.36,
      metalness: 0.64
    });
    const darkMat = new THREE.MeshStandardMaterial({
      color: 0xb8c4d4,
      map: dkSet.map,
      bumpMap: dkSet.bumpMap,
      bumpScale: 0.007,
      roughness: 0.45,
      metalness: 0.7
    });
    const goldMat = new THREE.MeshStandardMaterial({
      color: 0xffe082,
      map: brSet.map,
      roughness: 0.18,
      metalness: 0.94
    });
    const gloveMat = new THREE.MeshStandardMaterial({
      color: isCarlos ? 0x18181b : 0xd8e0ec,
      map: gloveSet.map,
      bumpMap: gloveSet.bumpMap,
      bumpScale: 0.007,
      roughness: 0.5,
      metalness: 0.25
    });
    const accentMat = new THREE.MeshStandardMaterial({
      color: colorInt,
      emissive: colorInt,
      emissiveIntensity: isCarlos ? 1.7 : 1.35,
      roughness: 0.2
    });

    // Aura au sol pour Carlos Gambinos (Or) ou Cap. Hélène Roche (Médical)
    let auraRing = null;
    if (isCarlos || cfg.medicAura) {
      auraRing = new THREE.Mesh(
        new THREE.RingGeometry(isCarlos ? 1.15 : 0.85, isCarlos ? 1.38 : 1.0, 32),
        new THREE.MeshBasicMaterial({
          color: isCarlos ? 0xfacc15 : 0x22ff88,
          transparent: true,
          opacity: isCarlos ? 0.55 : 0.35,
          side: THREE.DoubleSide
        })
      );
      auraRing.rotation.x = -Math.PI / 2;
      auraRing.position.y = 0.04;
      group.add(auraRing);
    }

    // Bassin & ceinturon
    const pelvis = new THREE.Mesh(sculptPelvisGeo('merc_pelvis', 1.0), suitOrCamoMat);
    pelvis.position.y = 0.86;
    pelvis.castShadow = true;
    bodyRoot.add(pelvis);

    const belt = new THREE.Mesh(new THREE.CylinderGeometry(0.205, 0.205, 0.075, 16), isCarlos ? goldMat : darkMat);
    belt.scale.set(1.04, 1, 0.74);
    belt.position.y = 0.90;
    bodyRoot.add(belt);

    // Jambes articulées (Cuisse -> Genou -> Mollet + Botte 3D)
    const thighGeo = sculptMuscularLimb('merc_thigh', 0.40, 0.112, 0.118, 0.086, 0.38);
    const calfGeo = sculptMuscularLimb('merc_calf', 0.36, 0.086, 0.090, 0.062, 0.34);
    const bootGeo = sculptCombatBoot('merc_boot', 0.76);

    const makeLeg = (lx) => {
      const hip = new THREE.Group();
      hip.position.set(lx, 0.86, 0);
      const thigh = new THREE.Mesh(thighGeo, suitOrCamoMat);
      thigh.castShadow = true;
      hip.add(thigh);

      const knee = new THREE.Group();
      knee.position.set(0, -0.40, 0);
      const pad = new THREE.Mesh(new THREE.SphereGeometry(0.072, 10, 8), isCarlos ? goldMat : armorMat);
      pad.scale.set(1, 1.15, 0.65);
      pad.position.set(0, 0.01, -0.065);
      const calf = new THREE.Mesh(calfGeo, suitOrCamoMat);
      calf.castShadow = true;
      const boot = new THREE.Mesh(bootGeo, isCarlos ? suitOrCamoMat : darkMat);
      boot.position.set(0, -0.35, 0.02);
      boot.castShadow = true;

      knee.add(pad, calf, boot);
      hip.add(knee);
      bodyRoot.add(hip);
      return { hip, knee };
    };
    const legL = makeLeg(-0.155);
    const legR = makeLeg(0.155);

    // Torse & Tenue personnalisée
    const torsoPivot = new THREE.Group();
    torsoPivot.position.set(0, 0.88, 0);
    bodyRoot.add(torsoPivot);

    const torsoMesh = new THREE.Mesh(
      sculptAnatomicalTorso('merc_torso', {
        height: 0.64,
        waistW: 0.19,
        chestW: 0.285,
        waistD: 0.13,
        chestD: 0.18,
        hunch: 0.01,
        muscle: 1.2
      }),
      suitOrCamoMat
    );
    torsoMesh.castShadow = true;
    torsoPivot.add(torsoMesh);

    if (isCarlos) {
      // Costume blindé sur-mesure du Parrain : veste longue noire, revers dorés, chemise cramoisie & médaillon or
      const coatGeo = extrudeSideProfile(
        [[-0.21, -0.10], [-0.20, 0.54], [0.20, 0.54], [0.22, -0.12]],
        0.48,
        { bevel: 0.03, bevelSegments: 2 }
      );
      torsoPivot.add(new THREE.Mesh(coatGeo, armorMat));
      const shirt = new THREE.Mesh(
        new THREE.BoxGeometry(0.16, 0.36, 0.04),
        new THREE.MeshStandardMaterial({ color: 0x991b1b, roughness: 0.5 })
      );
      shirt.position.set(0, 0.38, -0.21);
      const tie = new THREE.Mesh(new THREE.BoxGeometry(0.045, 0.28, 0.05), goldMat);
      tie.position.set(0, 0.36, -0.215);
      for (const sx of [-1, 1]) {
        const lapel = new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.34, 0.045), goldMat);
        lapel.position.set(sx * 0.10, 0.38, -0.215);
        lapel.rotation.z = -sx * 0.18;
        const pauldron = new THREE.Mesh(new THREE.SphereGeometry(0.13, 12, 10, 0, Math.PI * 2, 0, Math.PI * 0.52), goldMat);
        pauldron.position.set(sx * 0.31, 0.56, 0);
        pauldron.rotation.z = -sx * 0.4;
        torsoPivot.add(lapel, pauldron);
      }
      torsoPivot.add(shirt, tie);
    } else {
      // Gilet tactique & épaulières selon la classe du mercenaire
      const vestGeo = extrudeSideProfile(
        [[-0.21, 0.12], [-0.19, 0.52], [0.19, 0.52], [0.20, 0.12]],
        0.46,
        { bevel: 0.03, bevelSegments: 2 }
      );
      torsoPivot.add(new THREE.Mesh(vestGeo, armorMat));
      const badge = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.05, 0.025), accentMat);
      badge.position.set(0, 0.43, -0.21);
      torsoPivot.add(badge);

      const pauldronGeo = new THREE.SphereGeometry(0.125, 12, 10, 0, Math.PI * 2, 0, Math.PI * 0.55);
      for (const sx of [-1, 1]) {
        const p = new THREE.Mesh(pauldronGeo, isHeavy ? accentMat : armorMat);
        p.position.set(sx * 0.30, 0.55, 0);
        p.rotation.z = -sx * 0.42;
        torsoPivot.add(p);
      }
    }

    // Tête humaine sculptée + Coiffe 3D distinctive pour chacun des 10 mercenaires !
    const headPivot = new THREE.Group();
    headPivot.position.set(0, 0.68, -0.01);
    torsoPivot.add(headPivot);

    const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.068, 0.082, 0.12, 12), humanSkinMat);
    neck.position.y = -0.02;
    const headMesh = new THREE.Mesh(
      sculptHumanoidHead('human_merc_head', { radius: 0.152, gaunt: 0.15, browProminence: 0.75 }),
      humanSkinMat
    );
    headMesh.position.y = 0.14;
    headMesh.castShadow = true;
    headPivot.add(neck, headMesh);

    this._attachHeadgear(headPivot, cfg, armorMat, darkMat, goldMat, accentMat);

    // Bras articulés + mains gantées 5 doigts + Arme 3D réelle (Pack-a-Punch inclus !)
    const aimPivot = new THREE.Group();
    aimPivot.position.set(0, 0.50, 0);
    torsoPivot.add(aimPivot);

    const handMats = {
      glove: gloveMat,
      darkMetal: isCarlos ? goldMat : darkMat,
      gloveStrip: accentMat
    };
    const uArmGeo = sculptMuscularLimb('merc_uarm', 0.27, 0.076, 0.080, 0.062, 0.42);
    const fArmGeo = sculptMuscularLimb('merc_farm', 0.25, 0.062, 0.064, 0.048, 0.35);

    const armR = new THREE.Group();
    armR.position.set(0.28, 0.02, 0);
    armR.rotation.set(0.88, 0.12, -0.08);
    armR.add(new THREE.Mesh(uArmGeo, suitOrCamoMat));
    const elbowR = new THREE.Group();
    elbowR.position.set(0, -0.26, 0);
    elbowR.rotation.set(0.75, 0, 0.22);
    elbowR.add(new THREE.Mesh(fArmGeo, suitOrCamoMat));
    const handR = buildTacticalHandMesh(handMats, 1, 'rifle', 1.12);
    handR.position.set(0, -0.25, 0);
    handR.rotation.x = -1.35;
    elbowR.add(handR);
    armR.add(elbowR);

    const armL = new THREE.Group();
    armL.position.set(-0.28, 0.02, 0);
    armL.rotation.set(1.12, -0.46, 0.16);
    armL.add(new THREE.Mesh(uArmGeo, suitOrCamoMat));
    const elbowL = new THREE.Group();
    elbowL.position.set(0, -0.26, 0);
    elbowL.rotation.set(0.58, 0, -0.35);
    elbowL.add(new THREE.Mesh(fArmGeo, suitOrCamoMat));
    const handL = buildTacticalHandMesh(handMats, -1, 'support', 1.12);
    handL.position.set(0, -0.25, 0);
    handL.rotation.x = -1.25;
    elbowL.add(handL);
    armL.add(elbowL);

    const weaponMount = new THREE.Group();
    weaponMount.position.set(0.18, -0.10, -0.34);
    const weaponMesh = buildWorldWeaponMesh(cfg.weaponId, cfg.pap);
    weaponMesh.scale.setScalar(1.06);
    weaponMount.add(weaponMesh);

    aimPivot.add(armR, armL, weaponMount);
    this.scene.add(group);

    // Étiquette flottante projetée au-dessus du mercenaire
    const el = document.createElement('div');
    el.className = 'remote-tag merc-tag';
    el.innerHTML = `
      <div class="remote-name" style="color:${cfg.colorHex}">${isCarlos ? '★ ' : ''}${cfg.name}</div>
      <div class="merc-role-tag">${cfg.role}</div>
      <div class="remote-hp-bar"><div class="remote-hp-fill" style="background:${cfg.colorHex}"></div></div>
    `;
    this.overlayContainer?.appendChild(el);

    return {
      id: cfg.id,
      cfg,
      slotIdx,
      group,
      bodyRoot,
      torsoPivot,
      headPivot,
      aimPivot,
      auraRing,
      legL: legL.hip,
      kneeL: legL.knee,
      legR: legR.hip,
      kneeR: legR.knee,
      el,
      hpFill: el.querySelector('.remote-hp-fill'),
      pos: spawnPos.clone(),
      yaw: 0,
      pitch: 0,
      hp: cfg.hp,
      maxHp: cfg.hp,
      downed: false,
      recoverTimer: 0,
      fireCooldown: 0.2,
      reviveProgress: 0,
      walkPhase: Math.random() * Math.PI * 2,
      waypoint: null,
      waypointTimer: 0,
      healPulseTimer: 0
    };
  }

  _attachHeadgear(headPivot, cfg, armorMat, darkMat, goldMat, accentMat) {
    const hg = cfg.headgear;
    if (hg === 'fedora_boss') {
      // CARLOS GAMBINOS : Fedora / Borsalino noir à ruban d'or, lunettes aviateur or & cigare incandescent !
      const hatBlack = new THREE.MeshStandardMaterial({ color: 0x111115, roughness: 0.45, metalness: 0.15 });
      const brim = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.29, 0.018, 22), hatBlack);
      brim.scale.set(0.95, 1, 1.08);
      brim.position.set(0, 0.24, -0.01);
      brim.rotation.x = 0.06;
      const crown = new THREE.Mesh(new THREE.CylinderGeometry(0.145, 0.172, 0.14, 18), hatBlack);
      crown.position.set(0, 0.31, -0.005);
      crown.rotation.x = 0.06;
      const goldBand = new THREE.Mesh(new THREE.CylinderGeometry(0.168, 0.174, 0.028, 18), goldMat);
      goldBand.position.set(0, 0.262, -0.008);
      goldBand.rotation.x = 0.06;
      headPivot.add(brim, crown, goldBand);

      // Lunettes d'aviateur dorées miroir
      for (const sx of [-0.056, 0.056]) {
        const lens = new THREE.Mesh(new THREE.SphereGeometry(0.042, 10, 8), goldMat);
        lens.scale.set(1.15, 0.85, 0.35);
        lens.position.set(sx, 0.158, -0.148);
        headPivot.add(lens);
      }
      const bridge = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.008, 0.01), goldMat);
      bridge.position.set(0, 0.165, -0.156);
      headPivot.add(bridge);

      // Bouc / barbe taillée & Cigare cubain à braise rouge ardente !
      const beard = new THREE.Mesh(new THREE.BoxGeometry(0.075, 0.045, 0.04), hatBlack);
      beard.position.set(0, 0.045, -0.142);
      const cigarMat = new THREE.MeshStandardMaterial({ color: 0x5c3419, roughness: 0.8 });
      const emberMat = new THREE.MeshStandardMaterial({ color: 0xff4500, emissive: 0xff2200, emissiveIntensity: 2.5 });
      const cigar = new THREE.Mesh(new THREE.CylinderGeometry(0.011, 0.012, 0.095, 8), cigarMat);
      cigar.rotation.set(Math.PI / 2 + 0.15, 0.28, 0);
      cigar.position.set(0.045, 0.068, -0.185);
      const ember = new THREE.Mesh(new THREE.SphereGeometry(0.012, 8, 8), emberMat);
      ember.position.set(0.058, 0.060, -0.232);
      headPivot.add(beard, cigar, ember);
      return;
    }

    if (hg === 'beret') {
      const beretMat = new THREE.MeshStandardMaterial({ color: 0x0284c7, roughness: 0.72 });
      const beret = new THREE.Mesh(new THREE.SphereGeometry(0.165, 14, 10), beretMat);
      beret.scale.set(1.06, 0.42, 1.08);
      beret.position.set(0.02, 0.26, -0.01);
      beret.rotation.z = -0.24;
      const flash = new THREE.Mesh(new THREE.BoxGeometry(0.028, 0.035, 0.01), goldMat);
      flash.position.set(-0.06, 0.27, -0.155);
      headPivot.add(beret, flash);
      return;
    }

    // Casque tactique / balistique + visière personnalisée
    const helmGeo = new THREE.SphereGeometry(0.178, 16, 12, 0, Math.PI * 2, 0, Math.PI * 0.6);
    const helm = new THREE.Mesh(helmGeo, hg === 'hazmat_gold' ? goldMat : armorMat);
    helm.position.set(0, 0.17, 0.01);
    headPivot.add(helm);

    const visorGeo = new THREE.CylinderGeometry(0.168, 0.168, hg === 'heavy' ? 0.05 : 0.085, 16, 1, true, Math.PI - 0.92, 1.84);
    const visor = new THREE.Mesh(visorGeo, accentMat);
    visor.position.set(0, 0.155, -0.005);
    headPivot.add(visor);

    if (hg === 'hood') {
      // Jumelles de vision nocturne sniper
      for (const sx of [-0.048, 0.048]) {
        const tube = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.026, 0.09, 10), darkMat);
        tube.rotation.x = Math.PI / 2;
        tube.position.set(sx, 0.165, -0.19);
        const lens = new THREE.Mesh(new THREE.CircleGeometry(0.022, 10), accentMat);
        lens.position.set(sx, 0.165, -0.236);
        lens.rotation.y = Math.PI;
        headPivot.add(tube, lens);
      }
    } else if (hg === 'cyber' || hg === 'commando') {
      const crest = new THREE.Mesh(new THREE.BoxGeometry(0.028, 0.08, 0.22), hg === 'commando' ? goldMat : accentMat);
      crest.position.set(0, 0.31, -0.02);
      headPivot.add(crest);
    }
  }

  update(dt, player, map, enemies, fx, sound, camera, callbacks) {
    const w = window.innerWidth;
    const h = window.innerHeight;
    const proj = new THREE.Vector3();
    const list = Array.from(this.activeMercs.values());

    // Désigner le mercenaire actif le plus rapide/proche pour réanimer le joueur s'il est à terre
    let reviver = null;
    if (player.downed && !player.dead) {
      let bestScore = Infinity;
      for (const m of list) {
        if (m.downed) continue;
        const score = m.pos.distanceTo(player.pos) + m.cfg.reviveTime * 3;
        if (score < bestScore) {
          bestScore = score;
          reviver = m;
        }
      }
    }

    for (let idx = 0; idx < list.length; idx++) {
      const m = list[idx];
      if (m.fireCooldown > 0) m.fireCooldown -= dt;
      if (m.auraRing) m.auraRing.rotation.z += dt * 1.1;

      // Aura de soin (Cap. Hélène Roche & Carlos Gambinos)
      if (!m.downed && m.cfg.medicAura && !player.downed && !player.dead) {
        if (m.pos.distanceTo(player.pos) <= 16) {
          player.hp = Math.min(player.maxHp, player.hp + 11 * dt);
          player.shield = Math.min(player.maxShield, player.shield + 14 * dt);
        }
      }

      // Dégâts subis si assailli au corps-à-corps & régénération hors combat
      if (m.downed) {
        m.recoverTimer -= dt;
        m.bodyRoot.position.y = -0.35;
        m.torsoPivot.rotation.x = 0.35;
        m.legL.rotation.x = 0.85;
        m.kneeL.rotation.x = -1.3;
        m.legR.rotation.x = -0.2;
        m.kneeR.rotation.x = -1.3;
        if (m.recoverTimer <= 0) {
          m.downed = false;
          m.hp = m.maxHp;
          sound?.playRevive();
        }
        this._updateOverlayTag(m, camera, proj, w, h);
        continue;
      }

      // Vérifier contact zombies proches contre le mercenaire
      let underAttack = false;
      for (const e of enemies.enemies.values()) {
        if (e.dead || e.aiState !== 'CHASE') continue;
        if (e.pos.distanceTo(m.pos) < 1.65) {
          underAttack = true;
          m.hp -= 16 * dt;
          if (m.hp <= 0) {
            m.hp = 0;
            m.downed = true;
            m.recoverTimer = 16;
            callbacks?.onMercStatus?.(`${m.cfg.name} reprend son souffle (16s)...`, '#ff9d00');
            break;
          }
        }
      }
      if (m.downed) continue;
      if (!underAttack && m.hp < m.maxHp) {
        m.hp = Math.min(m.maxHp, m.hp + (m.cfg.id === 'carlos_gambinos' ? 45 : 18) * dt);
      }

      // Priorité 1 : Courir réanimer le joueur s'il est à terre !
      if (reviver === m) {
        const distToPlayer = m.pos.distanceTo(player.pos);
        if (distToPlayer > 1.85) {
          this._moveMercenaryToward(m, player.pos, dt, map, list, 1.25);
        } else {
          m.reviveProgress += dt;
          const lookDx = player.pos.x - m.pos.x;
          const lookDz = player.pos.z - m.pos.z;
          m.yaw = Math.atan2(-lookDx, -lookDz);
          m.group.rotation.y = m.yaw;
          m.bodyRoot.position.y = -0.28;
          m.legL.rotation.x = 0.75;
          m.kneeL.rotation.x = -1.2;
          if (m.reviveProgress >= m.cfg.reviveTime) {
            m.reviveProgress = 0;
            player.revive(player.maxHp * 0.85, player.maxShield * 0.75);
            sound?.playRevive();
            callbacks?.onMercStatus?.(`★ Réanimé par ${m.cfg.name} !`, m.cfg.colorHex);
          }
        }
        this._updateOverlayTag(m, camera, proj, w, h);
        continue;
      }
      m.reviveProgress = 0;

      // Priorité 2 : Mouvement tactique selon l'ordre d'escouade [T]
      let anchorPos = player.pos;
      let moveGoal = null;
      let stopDist = 1.6;

      if (this.stance === 'HOLD') {
        anchorPos = this.holdAnchor;
      } else if (this.stance === 'ASSAULT') {
        let nearestThreat = null;
        let nearD = 32;
        for (const e of enemies.enemies.values()) {
          if (e.dead) continue;
          const d = e.pos.distanceTo(m.pos);
          if (d < nearD) {
            nearD = d;
            nearestThreat = e;
          }
        }
        if (nearestThreat) {
          moveGoal = nearestThreat.pos;
          stopDist = Math.min(m.cfg.range * 0.65, 11);
        }
      }

      if (!moveGoal) {
        const formAngle = player.yaw + (idx === 0 ? 0.85 : (idx === 1 ? -0.85 : Math.PI));
        const formRadius = 3.2 + (idx === 2 ? 1.0 : 0);
        moveGoal = new THREE.Vector3(
          anchorPos.x + Math.cos(formAngle) * formRadius,
          anchorPos.y,
          anchorPos.z - Math.sin(formAngle) * formRadius
        );
      }

      // Téléportation de sécurité uniquement en mode ESCORT si bloqué très loin (> 68m)
      if (this.stance === 'ESCORT' && m.pos.distanceTo(player.pos) > 68) {
        m.pos.copy(moveGoal);
        m.pos.y = map.getFloorHeight(m.pos.x, m.pos.z, player.pos.y);
      } else if (m.pos.distanceTo(moveGoal) > stopDist) {
        this._moveMercenaryToward(m, moveGoal, dt, map, list, this.stance === 'ASSAULT' ? 1.12 : 1.0);
      } else {
        m.bodyRoot.position.y = 0;
        m.torsoPivot.rotation.x = 0.04;
        m.legL.rotation.x *= 0.84;
        m.legR.rotation.x *= 0.84;
        m.kneeL.rotation.x *= 0.84;
        m.kneeR.rotation.x *= 0.84;
      }

      // Priorité 3 : Acquisition de cible avec vérification de ligne de vue
      const muzzleOrigin = m.pos.clone().add(new THREE.Vector3(0, 1.42, 0));
      const candidates = [];
      for (const e of enemies.enemies.values()) {
        if (e.dead) continue;
        const d = e.pos.distanceTo(m.pos);
        if (d > m.cfg.range) continue;
        const distPlayer = e.pos.distanceTo(player.pos);
        let prio = d * 0.6 + distPlayer * 0.5;
        if (e.cfg.isBoss || e.type === 'brute') prio -= 10;
        candidates.push({ e, prio });
      }
      candidates.sort((a, b) => a.prio - b.prio);

      let bestEnemy = candidates[0]?.e || null;
      let visibleEnemy = null;
      if (m.fireCooldown <= 0 && candidates.length > 0) {
        const limit = Math.min(5, candidates.length);
        for (let ci = 0; ci < limit; ci++) {
          const cand = candidates[ci].e;
          const aimTest = cand.pos.clone().add(new THREE.Vector3(0, cand.cfg.height * 0.64, 0));
          if (this._hasLineOfSight(muzzleOrigin, aimTest, map)) {
            visibleEnemy = cand;
            bestEnemy = cand;
            break;
          }
        }
      }

      if (bestEnemy) {
        const aimPt = bestEnemy.pos.clone().add(new THREE.Vector3(0, bestEnemy.cfg.height * 0.64, 0));
        const dx = aimPt.x - muzzleOrigin.x;
        const dy = aimPt.y - muzzleOrigin.y;
        const dz = aimPt.z - muzzleOrigin.z;
        const horiz = Math.hypot(dx, dz) || 1;

        const targetYaw = Math.atan2(-dx, -dz);
        let yDiff = targetYaw - m.yaw;
        while (yDiff > Math.PI) yDiff -= Math.PI * 2;
        while (yDiff < -Math.PI) yDiff += Math.PI * 2;
        m.yaw += yDiff * Math.min(1, dt * 14);
        m.group.rotation.y = m.yaw;

        m.pitch = Math.max(-0.7, Math.min(0.7, Math.atan2(dy, horiz)));
        m.headPivot.rotation.x = m.pitch * 0.55;
        m.aimPivot.rotation.x = m.pitch * 0.75;

        if (m.fireCooldown <= 0 && visibleEnemy) {
          m.fireCooldown = 1 / m.cfg.fireRate;
          this._fireAtEnemy(m, muzzleOrigin, aimPt, visibleEnemy, enemies, fx, sound, callbacks);
        }
      } else {
        m.headPivot.rotation.x *= 0.9;
        m.aimPivot.rotation.x *= 0.9;
      }

      this._updateOverlayTag(m, camera, proj, w, h);
    }
  }

  _hasLineOfSight(origin, targetPt, map) {
    const dir = new THREE.Vector3().subVectors(targetPt, origin);
    const dist = dir.length();
    if (dist < 0.8) return true;
    dir.divideScalar(dist);
    this._losRaycaster.set(origin, dir);
    this._losRaycaster.far = dist - 0.35;
    const hits = this._losRaycaster.intersectObjects(map.raycastMeshes, false);
    return hits.length === 0;
  }

  _moveMercenaryToward(m, goalPos, dt, map, allMercs, speedMult = 1.0) {
    m.waypointTimer -= dt;
    if (m.waypointTimer <= 0 || !m.waypoint) {
      m.waypointTimer = 0.35;
      m.waypoint = map.findNextWaypoint(m.pos, goalPos);
    }
    const steer = m.pos.distanceTo(goalPos) < 16 ? goalPos : m.waypoint;
    const dx = steer.x - m.pos.x;
    const dz = steer.z - m.pos.z;
    const dist = Math.hypot(dx, dz);
    if (dist < 0.05) return;

    const spd = m.cfg.speed * speedMult;
    m.pos.x += (dx / dist) * spd * dt;
    m.pos.z += (dz / dist) * spd * dt;

    // Séparation entre mercenaires
    for (const other of allMercs) {
      if (other === m) continue;
      const sx = m.pos.x - other.pos.x;
      const sz = m.pos.z - other.pos.z;
      const dSq = sx * sx + sz * sz;
      if (dSq > 0.0001 && dSq < 1.3 * 1.3) {
        const d = Math.sqrt(dSq);
        m.pos.x += (sx / d) * (1.3 - d) * 0.35;
        m.pos.z += (sz / d) * (1.3 - d) * 0.35;
      }
    }

    map.resolveHorizontalCollision(m.pos, 0.48, m.pos.y, 1.8, false);
    const floorY = map.getFloorHeight(m.pos.x, m.pos.z, m.pos.y);
    m.pos.y += (floorY - m.pos.y) * Math.min(1, dt * 14);
    m.group.position.copy(m.pos);

    const targetYaw = Math.atan2(-dx, -dz);
    let diff = targetYaw - m.yaw;
    while (diff > Math.PI) diff -= Math.PI * 2;
    while (diff < -Math.PI) diff += Math.PI * 2;
    m.yaw += diff * Math.min(1, dt * 10);
    m.group.rotation.y = m.yaw;

    m.walkPhase += dt * (spd * 1.65);
    const sL = Math.sin(m.walkPhase);
    const sR = -sL;
    m.legL.rotation.x = sL * 0.58;
    m.legR.rotation.x = sR * 0.58;
    m.kneeL.rotation.x = -Math.max(0, -sL) * 0.72;
    m.kneeR.rotation.x = -Math.max(0, -sR) * 0.72;
    m.bodyRoot.position.y = -Math.abs(sL) * 0.035;
    m.torsoPivot.rotation.x = 0.06;
  }

  _fireAtEnemy(m, muzzleOrigin, aimPt, primaryEnemy, enemies, fx, sound, callbacks) {
    const cfg = m.cfg;
    const isCarlos = cfg.id === 'carlos_gambinos';
    const tracerColor = isCarlos ? 0xfacc15 : (cfg.pap ? 0xe879f9 : parseInt(cfg.colorHex.replace('#', ''), 16));

    sound?.playShot(cfg.weaponId, 0.34, cfg.pap);

    const pellets = cfg.pellets || 1;
    for (let p = 0; p < pellets; p++) {
      const targetPt = aimPt.clone();
      if (pellets > 1) {
        targetPt.x += (Math.random() - 0.5) * 0.55;
        targetPt.y += (Math.random() - 0.5) * 0.45;
        targetPt.z += (Math.random() - 0.5) * 0.55;
      }
      fx.spawnTracer(
        muzzleOrigin,
        targetPt,
        tracerColor,
        isCarlos || cfg.weaponId === 'railgun' ? 0.038 : 0.02,
        0.08
      );
    }

    if (cfg.explosiveRounds && cfg.splashRadius) {
      fx.spawnExplosion(aimPt, cfg.splashRadius * 0.68, tracerColor);
      for (const e of enemies.enemies.values()) {
        if (e.dead) continue;
        const dist = e.pos.distanceTo(primaryEnemy.pos);
        if (dist <= cfg.splashRadius || e.id === primaryEnemy.id) {
          const falloff = e.id === primaryEnemy.id ? 1.0 : Math.max(0.4, 1 - dist / cfg.splashRadius);
          const dmg = Math.round(cfg.damage * falloff);
          callbacks?.onHitEnemy?.(e.id, dmg, false, m.id, aimPt);
        }
      }
    } else {
      const totalDmg = cfg.damage * pellets;
      const isHead = cfg.weaponId === 'railgun' && Math.random() < 0.45;
      callbacks?.onHitEnemy?.(primaryEnemy.id, totalDmg, isHead, m.id, aimPt);
    }
  }

  _updateOverlayTag(m, camera, proj, w, h) {
    if (!m.el) return;
    const pct = Math.max(0, Math.min(100, (m.hp / m.maxHp) * 100));
    m.hpFill.style.width = `${pct}%`;

    proj.copy(m.pos).add(new THREE.Vector3(0, m.downed ? 1.5 : 2.28, 0)).project(camera);
    if (proj.z > 1) {
      m.el.style.display = 'none';
    } else {
      m.el.style.display = 'flex';
      m.el.style.left = `${(proj.x * 0.5 + 0.5) * w}px`;
      m.el.style.top = `${(-proj.y * 0.5 + 0.5) * h}px`;
    }
  }
}
