import * as THREE from 'three';
import { WEAPONS, WEAPON_ORDER, GRENADE_CONFIG, MELEE_CONFIG, AMMO_MODS, AMMO_MOD_ORDER } from './config.js';
import { buildWeaponViewmodel, buildKnifeViewmodel, buildFragGrenadeMesh, applyPackAPunchStyle } from './models-weapons.js';
import { getCartridgeGeometry } from './sculpt3d.js';

const _wOrigin = new THREE.Vector3();
const _wForward = new THREE.Vector3();
const _wRight = new THREE.Vector3();
const _wUp = new THREE.Vector3();
const _wMuzzle = new THREE.Vector3();
const _wDir = new THREE.Vector3();
const _wEnd = new THREE.Vector3();
const _wNetEnd = new THREE.Vector3();
const _wStep = new THREE.Vector3();
const _wNorm = new THREE.Vector3();

export class WeaponSystem {
  constructor(mainScene) {
    this.mainScene = mainScene;
    this.weaponScene = new THREE.Scene();
    this.weaponCamera = new THREE.PerspectiveCamera(65, window.innerWidth / window.innerHeight, 0.02, 10);

    const hemi = new THREE.HemisphereLight(0xf0f7ff, 0x475569, 2.2);
    this.weaponScene.add(hemi);
    const keyLight = new THREE.DirectionalLight(0xfffbeb, 2.6);
    keyLight.position.set(1.8, 2.6, 2.2);
    this.weaponScene.add(keyLight);
    const rimLight = new THREE.DirectionalLight(0x7dd3fc, 1.55);
    rimLight.position.set(-1.8, 1.1, -0.8);
    this.weaponScene.add(rimLight);
    const fillLight = new THREE.DirectionalLight(0xe2e8f0, 1.1);
    fillLight.position.set(-0.8, -1.2, 1.8);
    this.weaponScene.add(fillLight);

    this.holder = new THREE.Group();
    this.weaponScene.add(this.holder);

    this.muzzleLight = new THREE.PointLight(0x00f0ff, 0, 5);
    this.muzzleLight.position.set(0.2, -0.15, -0.9);
    this.weaponScene.add(this.muzzleLight);

    this.models = {};
    this.knifeModel = buildKnifeViewmodel();
    this.knifeModel.visible = false;
    this.holder.add(this.knifeModel);
    this._buildModels();

    this.maxSlots = 2;
    this.slots = [null, null, null]; // { id, mag, reserve, pap }
    this.activeSlotIndex = 0;
    this.activeId = 'pistol';
    this.grenadesCount = GRENADE_CONFIG.startCount;

    this.fireCooldown = 0;
    this.reloadTimer = 0;
    this.reloadDuration = 1.5;
    this.meleeCooldown = 0;
    this.meleeAnim = 0;
    this.recoilOffset = 0;
    this.boltAnim = 0;
    this.pumpAnim = 0;
    this.muzzleFlashTimer = 0;
    this.bobTime = 0;
    this.adsFactor = 0;
    this.wasTriggerDown = false;
    this.swayX = 0;
    this.swayY = 0;
    this.equipAnim = 0;
    this.sprintBlend = 0;
    this.prevYaw = 0;
    this.prevPitch = 0;

    this._brassGeo = getCartridgeGeometry('shell_brass_ej', 0.95);
    this._brassMat = new THREE.MeshStandardMaterial({ color: 0xeab308, metalness: 0.88, roughness: 0.25 });
    this._shotgunShellMat = new THREE.MeshStandardMaterial({ color: 0xb91c1c, metalness: 0.22, roughness: 0.48 });

    this.shells = [];
    this.projectiles = [];
    this.grenades = [];
    this.raycaster = new THREE.Raycaster();
    this.raycaster.layers.enable(1);
    this.reset('zombies');
  }

  _buildModels() {
    for (const id of WEAPON_ORDER) {
      const m = buildWeaponViewmodel(id);
      m.visible = false;
      this.holder.add(m);
      this.models[id] = m;
    }
  }

  setGloveColor(hex) {
    // Met à jour la bande lumineuse des gants et l'écran chrono du poignet
    const colorInt = parseInt(String(hex || '#00f0ff').replace('#', ''), 16) || 0x00f0ff;
    for (const m of [...Object.values(this.models), this.knifeModel]) {
      m.traverse((obj) => {
        if (obj.userData?.isGloveAccent && obj.material) {
          obj.material.color?.setHex(colorInt);
          obj.material.emissive?.setHex(colorInt);
        }
      });
    }
  }

  reset() {
    this.clearProjectiles();
    this.maxSlots = 2;
    const pCfg = WEAPONS.pistol;
    this.slots = [
      { id: 'pistol', mag: pCfg.magSize, reserve: pCfg.maxReserve, pap: false, papLevel: 0, ammoMod: null },
      null,
      null
    ];
    this.activeSlotIndex = 0;
    this.grenadesCount = GRENADE_CONFIG.startCount;
    this.fireCooldown = 0;
    this.reloadTimer = 0;
    this.meleeCooldown = 0;
    this.meleeAnim = 0;
    this.recoilOffset = 0;
    this.boltAnim = 0;
    this.pumpAnim = 0;
    this.adsFactor = 0;
    this.swayX = 0;
    this.swayY = 0;
    this.equipAnim = 0;
    this.sprintBlend = 0;
    this.prevYaw = 0;
    this.prevPitch = 0;

    for (const m of Object.values(this.models)) {
      applyPackAPunchStyle(m, false);
    }
    this.switchSlot(0, true);
  }

  clearProjectiles() {
    for (const p of this.projectiles) this.mainScene.remove(p.mesh);
    this.projectiles.length = 0;
    for (const g of this.grenades) this.mainScene.remove(g.mesh);
    this.grenades.length = 0;
    for (const sh of this.shells) this.weaponScene.remove(sh.mesh);
    this.shells.length = 0;
  }

  getActiveSlot() {
    return this.slots[this.activeSlotIndex] || this.slots[0];
  }

  getActiveConfig() {
    const slot = this.getActiveSlot();
    return WEAPONS[slot?.id || 'pistol'];
  }

  getActiveState() {
    return this.getActiveSlot();
  }

  getActiveDisplayName() {
    const slot = this.getActiveSlot();
    const cfg = this.getActiveConfig();
    if (slot?.pap && cfg.papName) {
      const stars = (slot.papLevel || 1) >= 2 ? '★★' : '★';
      const modInfo = slot.ammoMod ? AMMO_MODS[slot.ammoMod] : null;
      return modInfo ? `${cfg.papName} ${stars} [${modInfo.short}]` : `${cfg.papName} ${stars}`;
    }
    return cfg.name;
  }

  _getSlotMaxMag(slot) {
    const cfg = WEAPONS[slot.id];
    const mult = slot.pap ? ((slot.papLevel || 1) >= 2 ? 1.85 : 1.6) : 1.0;
    return Math.round(cfg.magSize * mult);
  }

  _getSlotMaxReserve(slot) {
    const cfg = WEAPONS[slot.id];
    const mult = slot.pap ? ((slot.papLevel || 1) >= 2 ? 1.85 : 1.6) : 1.0;
    return Math.round(cfg.maxReserve * mult);
  }

  hasWeapon(weaponId) {
    return this.slots.findIndex((s, idx) => idx < this.maxSlots && s && s.id === weaponId);
  }

  equipWeapon(weaponId) {
    const cfg = WEAPONS[weaponId];
    if (!cfg) return false;
    const existingIdx = this.hasWeapon(weaponId);
    if (existingIdx !== -1) {
      this.refillWeaponAmmo(weaponId);
      this.switchSlot(existingIdx, true);
      return true;
    }

    const newSlot = {
      id: weaponId,
      mag: cfg.magSize,
      reserve: cfg.maxReserve,
      pap: false,
      papLevel: 0,
      ammoMod: null
    };

    // Chercher un emplacement libre
    for (let i = 0; i < this.maxSlots; i++) {
      if (!this.slots[i]) {
        this.slots[i] = newSlot;
        this.switchSlot(i, true);
        return true;
      }
    }

    // Remplacer l'emplacement actif
    this.slots[this.activeSlotIndex] = newSlot;
    this.switchSlot(this.activeSlotIndex, true);
    return true;
  }

  unlockThirdSlot() {
    this.maxSlots = 3;
  }

  refillWeaponAmmo(weaponId) {
    const idx = this.hasWeapon(weaponId);
    if (idx === -1) return false;
    const s = this.slots[idx];
    s.mag = this._getSlotMaxMag(s);
    s.reserve = this._getSlotMaxReserve(s);
    return true;
  }

  packAPunchActive(sound) {
    const slot = this.getActiveSlot();
    if (!slot || slot.pap) return false;
    slot.pap = true;
    slot.papLevel = 1;
    slot.mag = this._getSlotMaxMag(slot);
    slot.reserve = this._getSlotMaxReserve(slot);
    applyPackAPunchStyle(this.models[slot.id], true);
    sound?.playPackAPunch?.();
    return true;
  }

  rePackAPunchActive(sound) {
    const slot = this.getActiveSlot();
    if (!slot || !slot.pap) return null;
    const pool = AMMO_MOD_ORDER.filter((m) => m !== slot.ammoMod);
    const chosenMod = pool[Math.floor(Math.random() * pool.length)];
    slot.papLevel = 2;
    slot.ammoMod = chosenMod;
    slot.mag = this._getSlotMaxMag(slot);
    slot.reserve = this._getSlotMaxReserve(slot);
    applyPackAPunchStyle(this.models[slot.id], true);
    sound?.playPackAPunch?.();
    return AMMO_MODS[chosenMod] || null;
  }

  switchSlot(index, force = false) {
    if (index < 0 || index >= this.maxSlots) return false;
    const slot = this.slots[index];
    if (!slot) return false;
    if (this.activeSlotIndex === index && !force) return false;

    this.activeSlotIndex = index;
    this.activeId = slot.id;
    this.reloadTimer = 0;
    this.equipAnim = 1.0;

    for (const [k, m] of Object.entries(this.models)) {
      const visible = k === slot.id;
      m.visible = visible;
      if (visible) applyPackAPunchStyle(m, Boolean(slot.pap));
      if (m.userData.flash) m.userData.flash.visible = false;
    }
    this.knifeModel.visible = false;
    return true;
  }

  cycleWeapon(dir) {
    const valid = [];
    for (let i = 0; i < this.maxSlots; i++) {
      if (this.slots[i]) valid.push(i);
    }
    if (valid.length <= 1) return;
    const pos = valid.indexOf(this.activeSlotIndex);
    const next = valid[(pos + dir + valid.length) % valid.length];
    this.switchSlot(next);
  }

  refillAll() {
    for (let i = 0; i < this.maxSlots; i++) {
      const s = this.slots[i];
      if (!s) continue;
      s.mag = this._getSlotMaxMag(s);
      s.reserve = this._getSlotMaxReserve(s);
    }
    this.grenadesCount = GRENADE_CONFIG.maxCount;
  }

  addAmmoFraction(fraction = 0.4) {
    let added = false;
    for (let i = 0; i < this.maxSlots; i++) {
      const s = this.slots[i];
      if (!s) continue;
      const maxR = this._getSlotMaxReserve(s);
      if (s.reserve < maxR) {
        s.reserve = Math.min(maxR, s.reserve + Math.max(1, Math.round(maxR * fraction)));
        added = true;
      }
    }
    return added;
  }

  startReload(sound, player = null, callbacks = null) {
    const cfg = this.getActiveConfig();
    const st = this.getActiveSlot();
    if (!st || this.reloadTimer > 0) return false;
    const maxMag = this._getSlotMaxMag(st);
    if (st.mag >= maxMag || st.reserve <= 0) return false;
    const speedColaMult = player?.perks?.has('speed_cola') ? 0.5 : 1.0;
    this.reloadDuration = cfg.reloadTime * speedColaMult;
    this.reloadTimer = this.reloadDuration;
    sound?.playReload();
    if (player?.perks?.has('electric_cherry')) {
      const emptyFrac = Math.max(0.25, 1 - st.mag / Math.max(1, maxMag));
      callbacks?.onReloadShockwave?.(emptyFrac);
    }
    return true;
  }

  _finishReload() {
    const st = this.getActiveSlot();
    if (!st) return;
    const maxMag = this._getSlotMaxMag(st);
    const needed = maxMag - st.mag;
    const take = Math.min(needed, st.reserve);
    st.mag += take;
    st.reserve -= take;
  }

  update(dt, input, player, camera, map, enemies, fx, sound, net, callbacks) {
    if (this.fireCooldown > 0) this.fireCooldown -= dt;
    if (this.meleeCooldown > 0) this.meleeCooldown -= dt;
    if (this.meleeAnim > 0) {
      this.meleeAnim = Math.max(0, this.meleeAnim - dt * 3.4);
      if (this.meleeAnim <= 0) {
        this.knifeModel.visible = false;
        if (this.models[this.activeId]) this.models[this.activeId].visible = true;
      }
    }
    if (this.recoilOffset > 0) this.recoilOffset = Math.max(0, this.recoilOffset - dt * 0.45);
    if (this.boltAnim > 0) this.boltAnim = Math.max(0, this.boltAnim - dt * 7.5);
    if (this.pumpAnim > 0) this.pumpAnim = Math.max(0, this.pumpAnim - dt * 2.4);
    if (this.equipAnim > 0) this.equipAnim = Math.max(0, this.equipAnim - dt * 5.2);

    // Inertie souris/visée (Weapon Sway)
    let dyaw = player.yaw - this.prevYaw;
    while (dyaw > Math.PI) dyaw -= Math.PI * 2;
    while (dyaw < -Math.PI) dyaw += Math.PI * 2;
    const dpitch = player.pitch - this.prevPitch;
    this.prevYaw = player.yaw;
    this.prevPitch = player.pitch;

    const targetSwayX = Math.max(-0.025, Math.min(0.025, dyaw * 0.35));
    const targetSwayY = Math.max(-0.025, Math.min(0.025, -dpitch * 0.35));
    this.swayX += (targetSwayX - this.swayX) * Math.min(1, dt * 11);
    this.swayY += (targetSwayY - this.swayY) * Math.min(1, dt * 11);

    if (this.muzzleFlashTimer > 0) {
      this.muzzleFlashTimer -= dt;
      if (this.muzzleFlashTimer <= 0) {
        this.muzzleLight.intensity = 0;
        const flash = this.models[this.activeId]?.userData?.flash;
        if (flash) flash.visible = false;
      }
    }

    if (this.reloadTimer > 0) {
      this.reloadTimer -= dt;
      if (this.reloadTimer <= 0) {
        this.reloadTimer = 0;
        this._finishReload();
      }
    }

    // Changement d'arme [1]-[3] ou molette
    if (input.consumePress('Digit1')) this.switchSlot(0);
    if (input.consumePress('Digit2')) this.switchSlot(1);
    if (input.consumePress('Digit3')) this.switchSlot(2);
    const wheel = input.consumeWheelDelta();
    if (wheel !== 0) this.cycleWeapon(wheel > 0 ? 1 : -1);

    if (input.consumePress('KeyR')) {
      this.startReload(sound, player, callbacks);
    }

    // Visée ADS
    const cfg = this.getActiveConfig();
    const wantsAds = !player.downed && this.reloadTimer <= 0 && this.meleeAnim <= 0 && (input.isMouseDown(2) || input.isDown('KeyQ'));
    const adsTarget = wantsAds ? 1 : 0;
    this.adsFactor += (adsTarget - this.adsFactor) * Math.min(1, dt * 14);

    const baseFov = input.settings.fov || 78;
    const slideBoost = player.slideTimer > 0 ? 5.5 : 0;
    const targetFov = baseFov + slideBoost + (cfg.adsFov - baseFov) * this.adsFactor;
    if (Math.abs(camera.fov - targetFov) > 0.05) {
      camera.fov += (targetFov - camera.fov) * Math.min(1, dt * 16);
      camera.updateProjectionMatrix();
    }

    // Tir
    const triggerDown = !player.downed && (input.isMouseDown(0) || input.isDown('KeyK'));
    const wantsShot = cfg.auto ? triggerDown : (triggerDown && !this.wasTriggerDown);
    this.wasTriggerDown = triggerDown;

    if (wantsShot && this.fireCooldown <= 0 && this.reloadTimer <= 0 && this.meleeAnim <= 0) {
      this._fire(camera, player, map, enemies, fx, sound, net, callbacks);
    }

    // Mêlée [V]
    if (!player.downed && input.consumePress('KeyV') && this.meleeCooldown <= 0) {
      this._doMelee(camera, player, map, enemies, fx, sound, net, callbacks);
    }

    // Grenade [G]
    if (!player.downed && input.consumePress('KeyG') && this.grenadesCount > 0) {
      this._throwGrenade(camera, player, sound);
    }

    this._updateViewmodel(dt, player);
    this._updateShells(dt);
    this._updateProjectiles(dt, player, map, enemies, fx, sound, net, callbacks);
    this._updateGrenades(dt, player, map, enemies, fx, sound, net, callbacks);
  }

  _spawnShell(weaponId, viewPos) {
    if (!['pistol', 'smg', 'shotgun', 'ar', 'railgun', 'lmg'].includes(weaponId)) return;
    if (this.shells.length >= 18) {
      const oldest = this.shells.shift();
      this.weaponScene.remove(oldest.mesh);
    }
    const isShotgun = weaponId === 'shotgun';
    const mesh = new THREE.Mesh(this._brassGeo, isShotgun ? this._shotgunShellMat : this._brassMat);
    mesh.scale.setScalar(isShotgun ? 1.55 : 1.0);
    mesh.position.set(viewPos.x + 0.04, viewPos.y + 0.05, viewPos.z - 0.14);
    mesh.rotation.set(Math.random() * 3, Math.random() * 3, Math.random() * 3);
    this.weaponScene.add(mesh);

    this.shells.push({
      mesh,
      vel: new THREE.Vector3(1.15 + Math.random() * 0.6, 1.35 + Math.random() * 0.5, 0.25 + Math.random() * 0.3),
      rotVel: new THREE.Vector3((Math.random() - 0.5) * 18, (Math.random() - 0.5) * 18, (Math.random() - 0.5) * 18),
      life: 0.65
    });
  }

  _updateShells(dt) {
    for (let i = this.shells.length - 1; i >= 0; i--) {
      const sh = this.shells[i];
      sh.life -= dt;
      if (sh.life <= 0) {
        this.weaponScene.remove(sh.mesh);
        this.shells.splice(i, 1);
        continue;
      }
      sh.vel.y -= 9.5 * dt;
      sh.mesh.position.addScaledVector(sh.vel, dt);
      sh.mesh.rotation.x += sh.rotVel.x * dt;
      sh.mesh.rotation.y += sh.rotVel.y * dt;
      sh.mesh.rotation.z += sh.rotVel.z * dt;
    }
  }

  _updateViewmodel(dt, player) {
    const model = this.models[this.activeId];
    const speed = Math.hypot(player.vel.x, player.vel.z);
    if (player.onGround && speed > 0.5 && !player.downed) {
      this.bobTime += dt * (player.sprinting ? 12.5 : 8.5);
    }

    const bobAmp = player.onGround ? Math.min(1, speed / 7) * (1 - this.adsFactor * 0.78) : 0;
    const bobX = Math.cos(this.bobTime * 0.5) * 0.011 * bobAmp;
    const bobY = Math.abs(Math.sin(this.bobTime)) * 0.013 * bobAmp;

    const hipPos = (model?.userData?.hipPos || new THREE.Vector3(0.24, -0.22, -0.44)).clone();
    const adsPos = (model?.userData?.adsPos || new THREE.Vector3(0.0, -0.10, -0.32)).clone();
    const pos = hipPos.lerp(adsPos, this.adsFactor);

    const swayDamp = 1 - this.adsFactor * 0.75;
    pos.x += bobX + this.swayX * swayDamp;
    pos.y -= bobY - this.swayY * swayDamp;
    pos.z += this.recoilOffset * 0.34;

    const wantsSprintPose = player.sprinting && this.fireCooldown <= 0 && this.reloadTimer <= 0 && this.meleeAnim <= 0 && this.adsFactor < 0.15;
    this.sprintBlend += ((wantsSprintPose ? 1 : 0) - this.sprintBlend) * Math.min(1, dt * 10);

    pos.x -= this.sprintBlend * 0.10;
    pos.y -= this.sprintBlend * 0.045;
    pos.y -= this.equipAnim * 0.15;

    let rotX = 0;
    let rotY = (1 - this.adsFactor) * 0.085;
    let rotZ = 0;

    if (this.reloadTimer > 0) {
      const t = Math.sin((this.reloadTimer / Math.max(0.1, this.reloadDuration)) * Math.PI);
      pos.y -= t * 0.13;
      rotX = -t * 0.48;
      if (model?.userData?.mag) {
        model.userData.mag.position.y = model.userData.magRestY - t * 0.12;
      }
    } else {
      rotX = this.recoilOffset * 1.05 - this.equipAnim * 0.45 - this.sprintBlend * 0.12;
      rotY += this.sprintBlend * 0.50;
      rotZ += this.sprintBlend * 0.22;
      if (model?.userData?.mag && model.userData.magRestY !== undefined) {
        model.userData.mag.position.y = model.userData.magRestY;
      }
    }

    // Recul culasse / glissière, chien externe, pompe & rotation hélice plasma
    if (model?.userData?.bolt) {
      model.userData.bolt.position.z = model.userData.boltRestZ + this.boltAnim * 0.048;
    }
    if (model?.userData?.hammer) {
      model.userData.hammer.rotation.x = -0.55 + Math.sin(this.boltAnim * Math.PI) * 0.72;
    }
    if (model?.userData?.pump) {
      const pShift = Math.sin(this.pumpAnim * Math.PI) * 0.085;
      model.userData.pump.position.z = model.userData.pumpRestZ + pShift;
      if (model.userData.pumpHand) {
        model.userData.pumpHand.position.z = (model.userData.pumpHandRestZ ?? model.userData.pumpRestZ) + pShift;
      }
    }
    if (this.activeId === 'plasma' && model?.userData?.mag) {
      model.userData.mag.rotation.z += dt * 2.4;
    }

    if (this.meleeAnim > 0) {
      const swing = Math.sin(this.meleeAnim * Math.PI);
      this.knifeModel.position.set(0.24 - swing * 0.30, -0.18 + swing * 0.05, -0.34 - swing * 0.28);
      this.knifeModel.rotation.set(-swing * 0.4, swing * 0.85, swing * 0.4);
      rotY = 0;
      rotZ = 0;
    }

    this.holder.rotation.set(rotX, rotY, rotZ);
    const cfg = this.getActiveConfig();
    this.holder.visible = !(cfg.isSniper && this.adsFactor > 0.8 && this.meleeAnim <= 0);
    this.holder.position.copy(pos);
  }

  _fire(camera, player, map, enemies, fx, sound, net, callbacks) {
    const cfg = this.getActiveConfig();
    const st = this.getActiveSlot();
    if (!st) return;

    if (st.mag <= 0) {
      this.fireCooldown = 0.22;
      sound?.playDryFire();
      if (st.reserve > 0) this.startReload(sound, player, callbacks);
      return;
    }

    st.mag--;
    const hasDoubleTap = player.perks?.has('double_tap');
    const hasDeadshot = player.perks?.has('deadshot');
    const rateMult = hasDoubleTap ? 1.33 : 1.0;
    this.fireCooldown = 1 / (cfg.fireRate * rateMult);
    this.recoilOffset = Math.min(0.14, this.recoilOffset + 0.055);
    this.boltAnim = 1.0;
    if (cfg.id === 'shotgun') this.pumpAnim = 1.0;

    this.muzzleFlashTimer = 0.045;
    const modColor = st.ammoMod && AMMO_MODS[st.ammoMod] ? AMMO_MODS[st.ammoMod].int : null;
    this.muzzleLight.color.setHex(modColor || (st.pap ? 0xe879f9 : cfg.color));
    this.muzzleLight.intensity = 3.8;

    const flash = this.models[this.activeId]?.userData?.flash;
    if (flash) {
      flash.visible = true;
      flash.rotation.z = Math.random() * Math.PI;
    }

    sound?.playShot(this.activeId, 1.0, st.pap);
    const recoilScale = hasDeadshot ? 0.65 : 1.0;
    player.applyRecoil(cfg.recoilPitch * (1 - this.adsFactor * 0.35) * recoilScale, (Math.random() - 0.5) * cfg.recoilYaw * recoilScale);
    player.addTrauma?.(cfg.id === 'shotgun' || cfg.id === 'railgun' ? 0.16 : 0.045);
    player.shotsFired++;
    this._spawnShell(this.activeId, this.holder.position);
    callbacks?.onFire?.();

    camera.getWorldPosition(_wOrigin);
    _wForward.set(0, 0, -1).applyQuaternion(camera.quaternion);
    _wRight.set(1, 0, 0).applyQuaternion(camera.quaternion);
    _wUp.set(0, 1, 0).applyQuaternion(camera.quaternion);

    _wMuzzle.copy(_wOrigin)
      .addScaledVector(_wRight, 0.16 * (1 - this.adsFactor))
      .addScaledVector(_wUp, -0.12)
      .addScaledVector(_wForward, 0.55);

    const papDmgMult = (st.papLevel || 0) >= 2 ? 2.55 : (st.pap ? 2.1 : 1.0);
    const dtDmgMult = hasDoubleTap ? 1.35 : 1.0;
    const auraMult = player.auraDamageMult || 1.0;
    const dmgScale = (1 + player.damageLevel * 0.15) * papDmgMult * dtDmgMult * auraMult;
    const deadshotSpread = hasDeadshot ? 0.55 : 1.0;
    const deadshotHead = hasDeadshot ? 1.4 : 1.0;
    const ammoMod = st.ammoMod || null;

    const useProjectile = cfg.type === 'projectile' || (cfg.explosiveOnPap && st.pap);
    if (useProjectile) {
      const spread = (cfg.adsSpread + (cfg.spread - cfg.adsSpread) * (1 - this.adsFactor)) * deadshotSpread;
      _wDir.copy(_wForward)
        .addScaledVector(_wRight, (Math.random() - 0.5) * spread * 2)
        .addScaledVector(_wUp, (Math.random() - 0.5) * spread * 2)
        .normalize();
      this._spawnSpecialProjectile(_wMuzzle, _wDir, cfg, st.pap, dmgScale, ammoMod);
      _wNetEnd.copy(_wMuzzle).addScaledVector(_wDir, 26);
      net?.sendFireFx?.(_wMuzzle, _wNetEnd, this.activeId);
      if (st.mag === 0 && st.reserve > 0) this.startReload(sound, player, callbacks);
      return;
    }

    const spread = (cfg.adsSpread + (cfg.spread - cfg.adsSpread) * (1 - this.adsFactor)) * deadshotSpread;
    const enemyHitMeshes = enemies.getHitMeshes();
    const barrelMeshes = map.getAliveBarrelMeshes();

    let anyHit = false;
    let anyHead = false;
    const tracerColor = modColor || (st.pap ? 0xe879f9 : cfg.color);

    for (let p = 0; p < cfg.pellets; p++) {
      _wDir.copy(_wForward)
        .addScaledVector(_wRight, (Math.random() - 0.5) * spread * 2)
        .addScaledVector(_wUp, (Math.random() - 0.5) * spread * 2)
        .normalize();

      this.raycaster.set(_wOrigin, _wDir);
      this.raycaster.far = cfg.range;

      const wallHits = this.raycaster.intersectObjects(map.raycastMeshes, false);
      const wallDist = wallHits.length > 0 ? wallHits[0].distance : cfg.range;

      const barrelHits = barrelMeshes.length > 0 ? this.raycaster.intersectObjects(barrelMeshes, false) : [];
      const barrelHit = barrelHits.length > 0 && barrelHits[0].distance < wallDist ? barrelHits[0] : null;

      const eHits = enemyHitMeshes.length > 0 ? this.raycaster.intersectObjects(enemyHitMeshes, false) : [];
      const hitEnemyIds = new Set();
      if (wallHits.length > 0) _wEnd.copy(wallHits[0].point);
      else _wEnd.copy(_wOrigin).addScaledVector(_wDir, cfg.range);

      let pelletHitEntity = false;
      if (barrelHit && (!eHits.length || barrelHit.distance < eHits[0].distance)) {
        const bId = barrelHit.object.userData.barrelId;
        callbacks?.onBarrelHit?.(bId, cfg.damage * dmgScale, barrelHit.point);
        fx.spawnImpact(barrelHit.point, barrelHit.face?.normal, 0xffaa00, 5);
        _wEnd.copy(barrelHit.point);
        anyHit = true;
        pelletHitEntity = true;
      } else {
        for (let hi = 0; hi < eHits.length; hi++) {
          const h = eHits[hi];
          if (h.distance > wallDist) break;
          const { enemyId, isHead, hitZone } = h.object.userData;
          if (!enemyId || hitEnemyIds.has(enemyId)) continue;

          hitEnemyIds.add(enemyId);
          const dmg = Math.round(cfg.damage * dmgScale * (isHead ? cfg.headshotMult * deadshotHead : 1));
          callbacks?.onEnemyHit?.(enemyId, dmg, isHead, this.activeId, h.point, ammoMod, hitZone || (isHead ? 'head' : 'torso'), _wDir);
          if (isHead) fx.spawnImpact(h.point, null, 0xfacc15, 4);
          anyHit = true;
          pelletHitEntity = true;
          if (isHead) anyHead = true;

          if (hitEnemyIds.size >= cfg.pierce) {
            _wEnd.copy(h.point);
            break;
          }
        }

        if (!pelletHitEntity && wallHits.length > 0) {
          const wh = wallHits[0];
          const hasNorm = Boolean(wh.face?.normal);
          if (hasNorm) {
            _wNorm.copy(wh.face.normal).transformDirection(wh.object.matrixWorld).normalize();
          }
          fx.spawnImpact(wh.point, hasNorm ? _wNorm : null, 0x94a3b8, 4);
          if (p === 0 && hasNorm) {
            fx.spawnImpactDecal?.(wh.point, _wNorm, 0x0b0f17, this.activeId === 'shotgun' ? 0.16 : 0.12);
          }
        }
      }

      if (p === 0 || this.activeId === 'shotgun') {
        fx.spawnTracer(
          _wMuzzle,
          _wEnd,
          tracerColor,
          this.activeId === 'railgun' ? 0.045 : 0.02,
          this.activeId === 'railgun' ? 0.16 : 0.08
        );
      }
      if (p === 0) {
        net?.sendFireFx?.(_wMuzzle, _wEnd, this.activeId);
      }
    }

    if (anyHit) {
      player.shotsHit++;
      sound?.playHitmarker(anyHead);
      callbacks?.onHitmarker?.(anyHead);
    }

    if (st.mag === 0 && st.reserve > 0) {
      this.startReload(sound, player, callbacks);
    }
  }

  _spawnSpecialProjectile(origin, dir, cfg, isPap, dmgScale, ammoMod = null) {
    const kind = cfg.projectileKind || 'plasma';
    const isRay = kind === 'raygun';
    const color = isRay ? (isPap ? 0xff2a55 : 0x22ff55) : (isPap ? 0xf472b6 : 0xd8b4fe);

    const mesh = new THREE.Group();
    const core = new THREE.Mesh(
      new THREE.SphereGeometry(isRay ? 0.14 : 0.17, 10, 8),
      new THREE.MeshBasicMaterial({ color })
    );
    mesh.add(core);
    if (isRay) {
      const ring = new THREE.Mesh(
        new THREE.TorusGeometry(0.24, 0.035, 6, 14),
        new THREE.MeshBasicMaterial({ color })
      );
      mesh.add(ring);
    }
    mesh.position.copy(origin);
    this.mainScene.add(mesh);

    this.projectiles.push({
      mesh,
      kind,
      color,
      ammoMod,
      pos: origin.clone(),
      vel: dir.clone().multiplyScalar(cfg.projectileSpeed || 54),
      life: 2.5,
      directDamage: Math.round(cfg.damage * dmgScale),
      splashDamage: Math.round((cfg.splashDamage || 80) * dmgScale),
      splashRadius: cfg.splashRadius || 3.5
    });
  }

  _updateProjectiles(dt, player, map, enemies, fx, sound, net, callbacks) {
    const enemyHitMeshes = enemies.getHitMeshes();
    const barrelMeshes = map.getAliveBarrelMeshes();

    for (let i = this.projectiles.length - 1; i >= 0; i--) {
      const p = this.projectiles[i];
      p.life -= dt;
      if (p.life <= 0) {
        this.mainScene.remove(p.mesh);
        this.projectiles.splice(i, 1);
        continue;
      }

      _wStep.copy(p.vel).multiplyScalar(dt);
      const stepLen = _wStep.length();
      _wDir.copy(_wStep).multiplyScalar(1 / Math.max(0.0001, stepLen));
      this.raycaster.set(p.pos, _wDir);
      this.raycaster.far = stepLen + 0.22;

      const hits = this.raycaster.intersectObjects([...enemyHitMeshes, ...barrelMeshes, ...map.raycastMeshes], false);
      if (hits.length > 0) {
        const hit = hits[0];
        const hitPos = hit.point;
        fx.spawnExplosion(hitPos, p.splashRadius, p.color);
        sound?.playExplosion(0.65);

        let hitAny = false;
        let hitHead = false;
        const directId = hit.object.userData?.enemyId;
        const directZone = hit.object.userData?.hitZone || 'torso';

        if (hit.object.userData?.barrelId !== undefined) {
          callbacks?.onBarrelHit?.(hit.object.userData.barrelId, p.directDamage + p.splashDamage, hitPos);
          hitAny = true;
        }

        for (const e of enemies.enemies.values()) {
          if (e.dead) continue;
          const dist = e.pos.distanceTo(hitPos);
          if (dist <= p.splashRadius || e.id === directId) {
            const isDirect = e.id === directId;
            const falloff = isDirect ? 1 : Math.max(0.35, 1 - dist / p.splashRadius);
            const dmg = Math.round((isDirect ? p.directDamage : 0) + p.splashDamage * falloff);
            const isHead = isDirect && Boolean(hit.object.userData?.isHead);
            callbacks?.onEnemyHit?.(e.id, dmg, isHead, this.activeId, hitPos, p.ammoMod || null, isDirect ? directZone : 'torso', _wDir);
            hitAny = true;
            if (isHead) hitHead = true;
          }
        }

        if (hitAny) {
          player.shotsHit++;
          sound?.playHitmarker(hitHead);
          callbacks?.onHitmarker?.(hitHead);
        }

        this.mainScene.remove(p.mesh);
        this.projectiles.splice(i, 1);
      } else {
        p.pos.add(_wStep);
        p.mesh.position.copy(p.pos);
        p.mesh.rotation.z += dt * 12;
      }
    }
  }

  _doMelee(camera, player, map, enemies, fx, sound, net, callbacks) {
    this.meleeCooldown = MELEE_CONFIG.cooldown;
    this.meleeAnim = 1.0;
    if (this.models[this.activeId]) this.models[this.activeId].visible = false;
    this.knifeModel.visible = true;
    sound?.playMelee();

    camera.getWorldPosition(_wOrigin);
    _wDir.set(0, 0, -1).applyQuaternion(camera.quaternion);

    this.raycaster.set(_wOrigin, _wDir);
    this.raycaster.far = MELEE_CONFIG.range;

    const wallHits = this.raycaster.intersectObjects(map.raycastMeshes, false);
    const wallDist = wallHits.length > 0 ? wallHits[0].distance : MELEE_CONFIG.range;

    const hits = this.raycaster.intersectObjects(enemies.getHitMeshes(), false);
    if (hits.length > 0 && hits[0].distance <= wallDist) {
      const h = hits[0];
      const hitZone = h.object.userData?.hitZone || 'torso';
      const isHead = hitZone === 'head' || Boolean(h.object.userData?.isHead);
      const dmg = Math.round(MELEE_CONFIG.damage * (1 + player.damageLevel * 0.15) * (player.auraDamageMult || 1.0));
      callbacks?.onEnemyHit?.(h.object.userData.enemyId, dmg, isHead, 'melee', h.point, null, hitZone, _wDir);
      fx.spawnImpact(h.point, null, isHead ? 0xfacc15 : 0xff3344, 6);
      sound?.playHitmarker(isHead);
      callbacks?.onHitmarker?.(isHead);
    }
  }

  _throwGrenade(camera, player, sound) {
    this.grenadesCount--;
    sound?.playMelee();

    const origin = new THREE.Vector3();
    camera.getWorldPosition(origin);
    const dir = new THREE.Vector3(0, 0, -1).applyQuaternion(camera.quaternion);
    origin.addScaledVector(dir, 0.7);

    const vel = dir.multiplyScalar(GRENADE_CONFIG.throwSpeed);
    vel.y += 4.5;

    const mesh = buildFragGrenadeMesh();
    mesh.position.copy(origin);
    this.mainScene.add(mesh);

    this.grenades.push({
      mesh,
      pos: origin,
      vel,
      fuse: GRENADE_CONFIG.fuseTime
    });
  }

  _updateGrenades(dt, player, map, enemies, fx, sound, net, callbacks) {
    for (let i = this.grenades.length - 1; i >= 0; i--) {
      const g = this.grenades[i];
      g.fuse -= dt;
      g.vel.y -= GRENADE_CONFIG.gravity * dt;

      const prevX = g.pos.x;
      const prevZ = g.pos.z;
      g.pos.addScaledVector(g.vel, dt);

      const floorY = map.getFloorHeight(g.pos.x, g.pos.z, g.pos.y) + 0.16;
      if (g.pos.y < floorY) {
        g.pos.y = floorY;
        g.vel.y *= -0.45;
        g.vel.x *= 0.72;
        g.vel.z *= 0.72;
      }

      const beforeResolve = g.pos.clone();
      map.resolveHorizontalCollision(g.pos, 0.18, g.pos.y - 0.16, 0.32);
      if (Math.abs(g.pos.x - beforeResolve.x) > 0.001) g.vel.x *= -0.5;
      if (Math.abs(g.pos.z - beforeResolve.z) > 0.001) g.vel.z *= -0.5;

      g.mesh.position.copy(g.pos);
      g.mesh.rotation.x += dt * 8;
      g.mesh.rotation.z += dt * 6;

      if (g.fuse <= 0 || Number.isNaN(prevX) || Number.isNaN(prevZ)) {
        const pos = g.pos.clone();
        fx.spawnExplosion(pos, GRENADE_CONFIG.radius, 0xff7700);
        sound?.playExplosion(1.0);
        callbacks?.onExplosionDamage?.(pos, GRENADE_CONFIG.radius, Math.round(GRENADE_CONFIG.damage * (player.auraDamageMult || 1.0)), 'grenade');
        this.mainScene.remove(g.mesh);
        this.grenades.splice(i, 1);
      }
    }
  }
}
