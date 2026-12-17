import * as THREE from 'three';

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

  _createAvatar(id, name, colorHex) {
    const group = new THREE.Group();
    const colorInt = parseInt((colorHex || '#00f0ff').replace('#', ''), 16);

    const armorMat = new THREE.MeshStandardMaterial({ color: 0x263244, roughness: 0.38, metalness: 0.62 });
    const darkMat = new THREE.MeshStandardMaterial({ color: 0x111722, roughness: 0.55, metalness: 0.45 });
    const accentMat = new THREE.MeshStandardMaterial({
      color: colorInt,
      emissive: colorInt,
      emissiveIntensity: 1.0
    });

    // Jambes articulées + genouillères + bottes
    const makeLeg = (lx) => {
      const lp = new THREE.Group();
      lp.position.set(lx, 0.78, 0);
      const thigh = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.40, 0.24), armorMat);
      thigh.position.y = -0.20;
      const shin = new THREE.Mesh(new THREE.BoxGeometry(0.20, 0.38, 0.22), darkMat);
      shin.position.y = -0.56;
      const pad = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.14, 0.08), accentMat);
      pad.position.set(0, -0.38, -0.12);
      const boot = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.14, 0.30), darkMat);
      boot.position.set(0, -0.71, -0.04);
      lp.add(thigh, shin, pad, boot);
      group.add(lp);
      return lp;
    };
    const legL = makeLeg(-0.16);
    const legR = makeLeg(0.16);

    // Gilet pare-balles & épaulières
    const torso = new THREE.Mesh(new THREE.BoxGeometry(0.60, 0.78, 0.36), armorMat);
    torso.position.y = 1.18;
    torso.castShadow = true;

    const vest = new THREE.Mesh(new THREE.BoxGeometry(0.64, 0.52, 0.40), darkMat);
    vest.position.y = 1.24;

    const chestStrip = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.12, 0.42), accentMat);
    chestStrip.position.y = 1.32;

    const pack = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.54, 0.20), darkMat);
    pack.position.set(0, 1.22, 0.26);

    const pauldronL = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.22, 0.28), armorMat);
    pauldronL.position.set(-0.40, 1.48, 0);
    const pauldronR = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.22, 0.28), armorMat);
    pauldronR.position.set(0.40, 1.48, 0);

    // Casque tactique & visière
    const head = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.38, 0.40), armorMat);
    head.position.y = 1.80;
    head.castShadow = true;

    const helmetRim = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.16, 0.44), darkMat);
    helmetRim.position.y = 1.90;

    const visor = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.14, 0.08), accentMat);
    visor.position.set(0, 1.80, -0.19);

    // Bras & fusil détaillé
    const armL = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.18, 0.48), armorMat);
    armL.position.set(-0.32, 1.22, -0.22);
    armL.rotation.y = -0.35;
    const armR = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.18, 0.50), armorMat);
    armR.position.set(0.36, 1.22, -0.20);

    const gunGroup = new THREE.Group();
    gunGroup.position.set(0.32, 1.24, -0.52);
    const gunBody = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.12, 0.56), darkMat);
    const gunBarrel = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.30, 8), darkMat);
    gunBarrel.rotation.x = Math.PI / 2;
    gunBarrel.position.set(0, 0.02, -0.38);
    const gunRail = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.03, 0.35), accentMat);
    gunRail.position.set(0, 0.07, -0.05);
    gunGroup.add(gunBody, gunBarrel, gunRail);

    group.add(torso, vest, chestStrip, pack, pauldronL, pauldronR, head, helmetRim, visor, armL, armR, gunGroup);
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

    return {
      id,
      name,
      colorHex: colorHex || '#00f0ff',
      colorInt,
      group,
      legL,
      legR,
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

      if (p.downed) p.group.scale.y = 0.45;
      else if (p.crouching) p.group.scale.y = 0.7;
      else p.group.scale.y = 1.0;

      const moveDist = prevPos.distanceTo(p.pos);
      if (moveDist > 0.005) {
        p.walkPhase += dt * 12;
        p.legL.rotation.x = Math.sin(p.walkPhase) * 0.55;
        p.legR.rotation.x = -Math.sin(p.walkPhase) * 0.55;
      } else {
        p.legL.rotation.x *= 0.85;
        p.legR.rotation.x *= 0.85;
      }

      const hpPct = Math.max(0, Math.min(100, (p.hp / 250) * 100));
      p.hpFill.style.width = `${Math.min(100, hpPct)}%`;
      p.downedBadge.style.display = p.downed ? 'block' : 'none';

      proj.copy(p.pos).add(new THREE.Vector3(0, p.downed ? 1.3 : 2.35, 0)).project(camera);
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
