import * as THREE from 'three';
import { ENEMY_TYPES, DIFFICULTIES, GAME_MODES } from './config.js';
import { buildEnemyModel, animateEnemyModel, HIT_FLASH_MAT } from './models-enemies.js';

const _v1 = new THREE.Vector3();
const _v2 = new THREE.Vector3();
const _v3 = new THREE.Vector3();
const _v4 = new THREE.Vector3();
const _upAxis = new THREE.Vector3(0, 1, 0);

const _enemyProjGeo = new THREE.SphereGeometry(0.16, 8, 8);
const _bossProjGeo = new THREE.SphereGeometry(0.24, 8, 8);
const _projMatCache = new Map();
function getProjMat(colorHex) {
  if (!_projMatCache.has(colorHex)) {
    _projMatCache.set(colorHex, new THREE.MeshBasicMaterial({ color: colorHex }));
  }
  return _projMatCache.get(colorHex);
}

const ZONE_BITS = {
  head: 1,
  armL: 2,
  armR: 4,
  legL: 8,
  legR: 16
};

export class EnemyManager {
  constructor(scene) {
    this.scene = scene;
    this.enemies = new Map();
    this.projectiles = new Map();
    this.nextEnemyNum = 1;
    this.nextProjNum = 1;

    this.mode = 'zombies';
    this.difficulty = DIFFICULTIES.veteran;
    this.playerCount = 1;
    this.goreLevel = 'extreme';

    this.wave = 0;
    this.isSpecialWave = false;
    this.phase = 'IDLE'; // IDLE | INTERMISSION | ACTIVE | VICTORY | DEFEAT
    this.intermissionTimer = 0;
    this.spawnQueue = [];
    this.dyingEnemies = [];
    this.spawnTimer = 0;
    this.totalWaveEnemies = 0;
    this.powerupsDroppedThisRound = 0;
    this.elapsed = 0;

    this._cachedHitMeshes = [];
    this._hitMeshesDirty = true;
    this._projRaycaster = new THREE.Raycaster();

    this.onWaveEvent = null;
  }

  setGoreLevel(level) {
    this.goreLevel = level || 'extreme';
  }

  clear() {
    for (const e of this.enemies.values()) {
      this.scene.remove(e.group);
    }
    this.enemies.clear();

    for (const p of this.projectiles.values()) {
      this.scene.remove(p.mesh);
    }
    this.projectiles.clear();

    for (const d of this.dyingEnemies) {
      this.scene.remove(d.group);
    }
    this.dyingEnemies.length = 0;

    this.spawnQueue.length = 0;
    this._cachedHitMeshes.length = 0;
    this._hitMeshesDirty = true;
    this.wave = 0;
    this.isSpecialWave = false;
    this.phase = 'IDLE';
    this.powerupsDroppedThisRound = 0;
  }

  startMatch(mode = 'zombies', diffId = 'veteran', playerCount = 1) {
    this.clear();
    this.mode = mode;
    this.difficulty = DIFFICULTIES[diffId] || DIFFICULTIES.veteran;
    this.playerCount = Math.max(1, playerCount);
    this.wave = 0;
    this.phase = 'INTERMISSION';
    this.intermissionTimer = 4.5;
  }

  skipIntermission() {
    if (this.phase === 'INTERMISSION') {
      this.intermissionTimer = 0.05;
    }
  }

  getHitMeshes() {
    if (this._hitMeshesDirty) {
      this._cachedHitMeshes.length = 0;
      for (const e of this.enemies.values()) {
        if (e.dead || !e.hitMeshes) continue;
        for (let i = 0; i < e.hitMeshes.length; i++) {
          const hb = e.hitMeshes[i];
          if (!hb.userData.disabled) this._cachedHitMeshes.push(hb);
        }
      }
      this._hitMeshesDirty = false;
    }
    return this._cachedHitMeshes;
  }

  getActiveBoss() {
    for (const e of this.enemies.values()) {
      if (!e.dead && e.cfg.isBoss) return e;
    }
    return null;
  }

  getRemainingCount() {
    return this.enemies.size + this.spawnQueue.length;
  }

  _computeMaxHp(cfg, waveNum) {
    const coopHpScale = 1 + 0.45 * (this.playerCount - 1);
    let roundHp;
    if (cfg.isBoss) {
      roundHp = cfg.hp * (1 + Math.max(0, waveNum - 5) * 0.14);
    } else if (waveNum <= 9) {
      roundHp = cfg.hp + (waveNum - 1) * 35;
    } else {
      roundHp = (cfg.hp + 8 * 35) * Math.pow(1.12, waveNum - 9);
    }
    return Math.round(roundHp * coopHpScale * this.difficulty.enemyHpMult);
  }

  _spawnEnemy(type, pos, waveNum, isClientMirror = false, forcedId = null, barricade = null) {
    const cfg = ENEMY_TYPES[type] || ENEMY_TYPES.walker;
    const id = forcedId || `e${this.nextEnemyNum++}`;
    const { group, hitMeshes, flashMeshes, bodyMat, stumps, hitboxesByZone } = buildEnemyModel(id, type);
    this.scene.add(group);

    const maxHp = this._computeMaxHp(cfg, waveNum);
    const enemyPos = new THREE.Vector3(pos.x, pos.y || 0, pos.z);
    group.position.copy(enemyPos);

    const aiState = barricade && !cfg.isDog && !cfg.isBoss ? 'BARRICADE' : 'CHASE';

    const enemy = {
      id,
      type,
      cfg,
      group,
      hitMeshes,
      flashMeshes,
      hitboxesByZone,
      stumps,
      bodyMat,
      isFlashing: false,
      shadowsOn: true,
      lodTick: (this.nextEnemyNum & 1),
      pos: enemyPos,
      targetPos: enemyPos.clone(),
      yaw: 0,
      targetYaw: 0,
      hp: maxHp,
      maxHp,
      dead: false,
      aiState,
      barricade,
      plankTimer: 0.7,
      climbProgress: 0,
      climbStartPos: enemyPos.clone(),
      waypoint: null,
      waypointTimer: 0,
      stuckTimer: 0,
      lastPos: enemyPos.clone(),
      attackTimer: 0.5 + Math.random() * 0.5,
      attackAnim: 0,
      shockwaveTimer: cfg.shockwaveCooldown || 8,
      flashTimer: 0,
      slowTimer: 0,
      stunTimer: 0,
      burnTimer: 0,
      burnTick: 0.45,
      burnAttackerId: null,
      animPhase: Math.random() * Math.PI * 2,
      isClientMirror,
      limbHp: {
        head: maxHp * 0.35,
        armL: maxHp * 0.24,
        armR: maxHp * 0.24,
        legL: maxHp * 0.28,
        legR: maxHp * 0.28
      },
      severed: { head: false, armL: false, armR: false, legL: false, legR: false },
      dismemberMask: 0,
      isCrawler: false,
      bleedTimer: 0,
      bleedTick: 0,
      bleedOffset: new THREE.Vector3(0, 1.2, 0),
      crawlSmearDist: 0
    };

    this.enemies.set(id, enemy);
    this._hitMeshesDirty = true;
    return enemy;
  }

  _pickSpawnBarricade(map, isSpecial) {
    const unlocked = map.getUnlockedZones();
    const candidates = map.barricades.filter((b) => unlocked.has(b.zoneId));
    if (candidates.length === 0) return null;
    const bar = candidates[Math.floor(Math.random() * candidates.length)];
    // Chiens et Boss apparaissent directement côté cour/intérieur pour ne pas bloquer aux fenêtres
    if (isSpecial) return { bar, pos: bar.insideEntryPos.clone(), useBarricade: false };
    return { bar, pos: bar.outsideSpawnPos.clone(), useBarricade: true };
  }

  _startNextWave(map) {
    this.wave++;
    this.spawnQueue.length = 0;
    this.powerupsDroppedThisRound = 0;
    map.tickWaveBarrels();

    const isSpecial = this.wave % 5 === 0;
    this.isSpecialWave = isSpecial;
    map.setFogMode(isSpecial);

    const countMult = 1 + 0.4 * (this.playerCount - 1);

    if (isSpecial) {
      const hasBoss = this.mode === 'extraction' ? this.wave >= 5 : this.wave >= 10;
      if (hasBoss) this.spawnQueue.push('boss');
      const dogCount = Math.round((5 + this.wave * 1.4) * countMult);
      for (let i = 0; i < dogCount; i++) {
        this.spawnQueue.push('hellhound');
      }
      this.totalWaveEnemies = this.spawnQueue.length;
      this.onWaveEvent?.('wave_start', { wave: this.wave, isSpecial: true, isBoss: hasBoss });
    } else {
      const baseCount = Math.round((6 + this.wave * 3.2) * countMult);
      for (let i = 0; i < baseCount; i++) {
        const r = Math.random();
        let type = 'walker';
        if (this.wave >= 6 && r > 0.88) type = 'brute';
        else if (this.wave >= 4 && r > 0.72) type = 'spitter';
        else if (this.wave >= 3 && r > 0.44) type = 'runner';
        else if (this.wave === 2 && r > 0.75) type = 'runner';
        this.spawnQueue.push(type);
      }
      this.totalWaveEnemies = this.spawnQueue.length;
      this.onWaveEvent?.('wave_start', { wave: this.wave, isSpecial: false, isBoss: false });
    }

    this.phase = 'ACTIVE';
    this.spawnTimer = 0.5;
  }

  _rollPowerupType() {
    const types = ['max_ammo', 'insta_kill', 'double_points', 'nuke', 'carpenter', 'fire_sale'];
    return types[Math.floor(Math.random() * types.length)];
  }

  applyStatus(enemyId, kind, duration = 3.0, attackerId = null) {
    const e = this.enemies.get(enemyId);
    if (!e || e.dead) return;
    if (kind === 'cryo') {
      e.slowTimer = Math.max(e.slowTimer, duration);
    } else if (kind === 'stun') {
      e.stunTimer = Math.max(e.stunTimer, duration);
    } else if (kind === 'napalm') {
      e.burnTimer = Math.max(e.burnTimer, duration);
      if (attackerId) e.burnAttackerId = attackerId;
    }
  }

  _setHitFlash(e, active) {
    if (e.isFlashing === active || !e.flashMeshes) return;
    e.isFlashing = active;
    for (let i = 0; i < e.flashMeshes.length; i++) {
      const m = e.flashMeshes[i];
      m.material = active ? HIT_FLASH_MAT : (m.userData.origMat || m.material);
    }
  }

  _setEnemyShadow(e, enable) {
    if (e.shadowsOn === enable || !e.flashMeshes) return;
    e.shadowsOn = enable;
    for (let i = 0; i < e.flashMeshes.length; i++) {
      e.flashMeshes[i].castShadow = enable;
    }
  }

  _applyDismemberZone(e, zone, fx, sound, map, hitDir = null, spawnGibFX = true) {
    if (!e || e.cfg.isBoss || e.severed[zone]) return false;
    const pivots = e.group.userData?.pivots;
    const stumps = e.group.userData?.stumps;
    if (!pivots || !pivots[zone]) return false;

    e.severed[zone] = true;
    e.dismemberMask |= ZONE_BITS[zone] || 0;
    pivots[zone].visible = false;
    if (stumps && stumps[zone]) {
      stumps[zone].visible = true;
    }

    const zoneHbs = e.hitboxesByZone?.[zone];
    if (zoneHbs) {
      for (let i = 0; i < zoneHbs.length; i++) {
        zoneHbs[i].layers.set(2);
        zoneHbs[i].userData.disabled = true;
      }
      this._hitMeshesDirty = true;
    }

    const scale = e.type === 'brute' ? 1.38 : (e.type === 'spitter' ? 0.96 : 1.0);
    if (zone === 'head') {
      e.bleedOffset.set(0, e.cfg.isDog ? 0.72 : 1.54 * scale, e.cfg.isDog ? -0.45 : -0.04 * scale);
      e.bleedTimer = Math.max(e.bleedTimer, 1.15);
    } else if (zone === 'armL' || zone === 'armR') {
      const side = zone === 'armL' ? -1 : 1;
      e.bleedOffset.set(side * 0.28 * scale, e.isCrawler ? 0.34 * scale : 1.36 * scale, -0.02);
      e.bleedTimer = Math.max(e.bleedTimer, 1.5);
    } else if (zone === 'legL' || zone === 'legR') {
      const side = zone === 'legL' ? -1 : 1;
      e.bleedOffset.set(side * 0.16 * scale, 0.28 * scale, 0.12);
      e.bleedTimer = Math.max(e.bleedTimer, 1.5);
      if (!e.cfg.isDog && e.hp > 0) {
        e.isCrawler = true;
      }
    }

    if (spawnGibFX && fx) {
      const floorY = map ? map.getFloorHeight(e.pos.x, e.pos.z, e.pos.y) : e.pos.y;
      _v1.copy(e.pos).add(e.bleedOffset);
      if (zone === 'head') {
        fx.spawnHeadExplosion?.(_v1, floorY, hitDir, e.type);
        sound?.playGoreHeadshot?.();
      } else {
        const limbKind = zone.startsWith('arm') ? 'arm' : 'leg';
        fx.spawnLimbDismember?.(limbKind, _v1, floorY, hitDir, e.type);
        sound?.playDismember?.();
      }
    }
    return true;
  }

  _pushDyingEnemy(e, floorY, isHead = false) {
    this._setHitFlash(e, false);
    this._setEnemyShadow(e, false);
    e.group.rotation.order = 'YXZ';
    if (isHead && !e.severed?.head && this.goreLevel === 'off' && e.group.userData?.pivots?.head) {
      e.group.userData.pivots.head.scale.setScalar(0.04);
    }
    if (this.dyingEnemies.length >= 18) {
      const oldest = this.dyingEnemies.shift();
      this.scene.remove(oldest.group);
    }
    const headless = Boolean(e.severed?.head);
    const bleedDur = headless ? 1.05 : Math.min(0.65, e.bleedTimer || 0);
    this.dyingEnemies.push({
      group: e.group,
      startY: e.pos.y,
      floorY,
      life: 1.45,
      maxLife: 1.45,
      fallPitch: e.isCrawler ? 0.15 : (isHead ? Math.PI * 0.47 : -Math.PI * 0.46),
      fallRoll: e.isCrawler ? (Math.random() - 0.5) * 0.2 : (Math.random() - 0.5) * 0.42,
      restOffset: e.cfg.isDog || e.isCrawler ? 0.18 : 0.25,
      bleedTimer: bleedDur,
      bleedTick: 0,
      bleedPos: e.pos.clone().add(e.bleedOffset)
    });
  }

  _updateDyingEnemies(dt, fx = null) {
    for (let i = this.dyingEnemies.length - 1; i >= 0; i--) {
      const d = this.dyingEnemies[i];
      d.life -= dt;
      if (d.life <= 0) {
        this.scene.remove(d.group);
        this.dyingEnemies.splice(i, 1);
        continue;
      }
      const elapsed = d.maxLife - d.life;
      const collapseT = Math.min(1, elapsed / 0.36);
      const ease = 1 - Math.pow(1 - collapseT, 2);
      d.group.rotation.x = d.fallPitch * ease;
      d.group.rotation.z = d.fallRoll * ease;
      const sink = d.life < 0.4 ? (1 - d.life / 0.4) * 0.65 : 0;
      d.group.position.y = d.startY + (d.floorY + d.restOffset - d.startY) * ease - sink;

      if (d.bleedTimer > 0 && fx) {
        d.bleedTimer -= dt;
        d.bleedTick -= dt;
        if (d.bleedTick <= 0) {
          d.bleedTick = 0.085;
          d.bleedPos.set(
            d.group.position.x,
            Math.max(d.floorY + 0.18, d.group.position.y + (1 - ease) * 1.15),
            d.group.position.z
          );
          fx.spawnBloodSpray?.(d.bleedPos, _upAxis, 3, 4.8);
        }
      }
    }
  }

  damageEnemy(enemyId, amount, isHead, attackerId, map, fx, onKillCallback, options = {}) {
    const e = this.enemies.get(enemyId);
    if (!e || e.dead) return null;

    const goreLevel = options.goreLevel || this.goreLevel || 'extreme';
    const hitZone = options.hitZone || (isHead ? 'head' : 'torso');
    const weaponId = options.weaponId || 'pistol';
    const sound = options.sound || null;
    const hitDir = options.hitDir || null;

    let finalDmg = amount;
    if (options.instaKill) {
      finalDmg = (e.cfg.isBoss || e.type === 'brute') ? amount * 3 : e.hp + 999;
    } else {
      const armorMult = isHead ? 1.0 : e.cfg.bodyMult;
      finalDmg = Math.max(1, Math.round(amount * armorMult));
    }

    e.hp = Math.max(0, e.hp - finalDmg);
    e.flashTimer = 0.08;

    // Éclaboussure de sang directionnelle sur impact
    if (goreLevel !== 'off' && fx) {
      if (options.hitPoint) _v2.copy(options.hitPoint);
      else _v2.copy(e.pos).addScaledVector(_upAxis, e.cfg.height * 0.55);
      const bloodCount = goreLevel === 'extreme' ? (isHead ? 12 : 7) : (isHead ? 5 : 3);
      fx.spawnBloodSpray?.(_v2, hitDir, bloodCount, isHead ? 8.8 : 6.4);
      if (Math.random() < (goreLevel === 'extreme' ? 0.55 : 0.22)) {
        const floorY = map.getFloorHeight(e.pos.x, e.pos.z, e.pos.y);
        _v3.set(e.pos.x + (Math.random() - 0.5) * 0.7, floorY, e.pos.z + (Math.random() - 0.5) * 0.7);
        fx.spawnBloodPool?.(_v3, null, 0.55 + Math.random() * 0.35);
      }
    }

    // Démembrement en direct sur les bras & jambes
    const isHeavyDismember = ['shotgun', 'railgun', 'melee', 'raygun', 'plasma', 'explosion', 'grenade'].includes(weaponId);
    const limbDmg = finalDmg * (isHeavyDismember ? 1.6 : 1.0);
    if (
      goreLevel === 'extreme' &&
      !e.cfg.isBoss &&
      (hitZone === 'armL' || hitZone === 'armR' || hitZone === 'legL' || hitZone === 'legR') &&
      !e.severed[hitZone]
    ) {
      e.limbHp[hitZone] -= limbDmg;
      if (e.limbHp[hitZone] <= 0) {
        if (this._applyDismemberZone(e, hitZone, fx, sound, map, hitDir, true)) {
          options.onDismember?.(e, hitZone, attackerId);
        }
      }
    }

    if (e.hp <= 0) {
      e.dead = true;
      this._hitMeshesDirty = true;
      const floorY = map.getFloorHeight(e.pos.x, e.pos.z, e.pos.y);

      const shouldFullGib =
        goreLevel === 'extreme' &&
        !e.cfg.isBoss &&
        (['explosion', 'grenade', 'raygun', 'plasma', 'void', 'trap', 'electric_cherry', 'carlos_gambinos', 'astrid_kessel', 'rex_sterling'].includes(weaponId) ||
          (weaponId === 'shotgun' && finalDmg >= e.maxHp * 0.78) ||
          (weaponId === 'railgun' && finalDmg >= e.maxHp * 1.05) ||
          (weaponId === 'melee' && options.instaKill));

      if (shouldFullGib) {
        this._restoreMaterialsOnDeath(e);
        fx?.spawnFullGibExplosion?.(e.pos, floorY, e.type, e.cfg, hitDir);
        sound?.playGibExplosion?.();
        options.onDismember?.(e, 'gib', attackerId);
        this.scene.remove(e.group);
      } else {
        if (goreLevel === 'extreme' && !e.cfg.isBoss && isHead && !e.severed.head) {
          if (this._applyDismemberZone(e, 'head', fx, sound, map, hitDir, true)) {
            options.onDismember?.(e, 'head', attackerId);
          }
        }
        if (e.cfg.isBoss) {
          _v2.copy(e.pos).addScaledVector(_upAxis, e.cfg.height * 0.5);
          fx?.spawnExplosion(_v2, 3.0, e.cfg.accent);
        } else if (goreLevel === 'off') {
          _v2.copy(e.pos).addScaledVector(_upAxis, e.cfg.height * 0.5);
          fx?.spawnExplosion(_v2, 1.3, e.cfg.accent);
        } else if (goreLevel === 'moderate') {
          _v2.set(e.pos.x, floorY, e.pos.z);
          fx?.spawnBloodPool?.(_v2, null, 0.95);
        }
        this._pushDyingEnemy(e, floorY, isHead);
      }

      this.enemies.delete(enemyId);

      // Mutant Nova-6 libère un nuage toxique à sa mort
      if (e.cfg.toxicDeath && options.onToxicDeath) {
        fx?.spawnToxicCloud?.(e.pos, 3.6);
        options.onToxicDeath(e.pos);
      }

      // Drop Power-Up style Black Ops (4 max par manche, ou garanti sur Boss)
      const dropChance = e.cfg.isBoss ? 1.0 : 0.12;
      if (!options.suppressDrop && (e.cfg.isBoss || (this.powerupsDroppedThisRound < 4 && Math.random() < dropChance))) {
        this.powerupsDroppedThisRound++;
        const dropType = e.cfg.isBoss ? 'max_ammo' : this._rollPowerupType();
        _v2.set(e.pos.x, floorY, e.pos.z);
        const pkId = `pu_${Date.now()}_${Math.floor(Math.random() * 10000)}`;
        fx?.addPickup(pkId, _v2, dropType);
      }

      onKillCallback?.(e, attackerId, isHead);
      return { killed: true, gibbed: shouldFullGib, finalDmg, enemy: e };
    }

    return { killed: false, gibbed: false, finalDmg, enemy: e };
  }

  _restoreMaterialsOnDeath(e) {
    this._setHitFlash(e, false);
  }

  triggerNuke(map, fx, sound, onKillCallback) {
    sound?.playNuke?.();
    const list = Array.from(this.enemies.values());
    for (const e of list) {
      if (e.cfg.isBoss) {
        this.damageEnemy(e.id, 650, false, 'nuke', map, fx, onKillCallback, { suppressDrop: true, weaponId: 'explosion', sound, goreLevel: this.goreLevel });
      } else {
        this.damageEnemy(e.id, e.hp + 999, false, 'nuke', map, fx, onKillCallback, { suppressDrop: true, weaponId: 'explosion', sound, goreLevel: this.goreLevel });
      }
    }
  }

  updateHost(dt, map, targets, fx, sound, callbacks) {
    this.elapsed += dt;
    this._updateDyingEnemies(dt, fx);
    if (this.phase === 'IDLE' || this.phase === 'VICTORY' || this.phase === 'DEFEAT') return;

    // Spawn progressif jusqu'à 22 zombies simultanés max
    if (this.phase === 'INTERMISSION') {
      this.intermissionTimer -= dt;
      if (this.intermissionTimer <= 0) {
        this._startNextWave(map);
      }
      return;
    }

    const maxActive = Math.min(22, 10 + this.wave);
    if (this.spawnQueue.length > 0 && this.enemies.size < maxActive) {
      this.spawnTimer -= dt;
      if (this.spawnTimer <= 0) {
        const type = this.spawnQueue.shift();
        const isDogOrBoss = type === 'hellhound' || type === 'boss';
        const pick = this._pickSpawnBarricade(map, isDogOrBoss);
        const spawnPos = pick ? pick.pos : map.spawnPoints[0].clone();
        spawnPos.x += (Math.random() - 0.5) * 1.1;
        spawnPos.z += (Math.random() - 0.5) * 1.1;

        this._spawnEnemy(type, spawnPos, this.wave, false, null, pick?.useBarricade ? pick.bar : null);
        this.spawnTimer = isDogOrBoss ? 0.75 : Math.max(0.42, 1.15 - this.wave * 0.04);
      }
    }

    for (const e of this.enemies.values()) {
      if (e.dead) continue;

      if (e.flashTimer > 0) {
        e.flashTimer -= dt;
        this._setHitFlash(e, e.flashTimer > 0);
      } else if (e.isFlashing) {
        this._setHitFlash(e, false);
      }
      if (e.attackAnim > 0) {
        e.attackAnim = Math.max(0, e.attackAnim - dt * 3.0);
      }

      // Hémorragie active sur membre amputé
      if (e.bleedTimer > 0 && fx) {
        e.bleedTimer -= dt;
        e.bleedTick -= dt;
        if (e.bleedTick <= 0) {
          e.bleedTick = 0.11;
          _v4.copy(e.pos).add(e.bleedOffset);
          fx.spawnBloodSpray?.(_v4, _upAxis, 3, 4.5);
        }
      }

      if (e.burnTimer > 0) {
        e.burnTimer = Math.max(0, e.burnTimer - dt);
        e.burnTick -= dt;
        if (e.burnTick <= 0) {
          e.burnTick = 0.5;
          _v4.copy(e.pos).addScaledVector(_upAxis, e.cfg.height * 0.55);
          fx?.spawnImpact?.(_v4, null, 0xff6a00, 3);
          const burnDmg = Math.max(14, Math.round(e.maxHp * 0.12));
          const res = this.damageEnemy(e.id, burnDmg, false, e.burnAttackerId || 'napalm', map, fx, callbacks?.onStatusKill, {
            weaponId: 'napalm',
            sound,
            goreLevel: this.goreLevel,
            onDismember: callbacks?.onDismember
          });
          if (res?.killed) continue;
        }
      }

      if (e.stunTimer > 0) {
        e.stunTimer = Math.max(0, e.stunTimer - dt);
        e.group.rotation.y = e.yaw + Math.sin(this.elapsed * 45) * 0.16;
        continue;
      }

      if (e.slowTimer > 0) {
        e.slowTimer = Math.max(0, e.slowTimer - dt);
      }

      // État 1 : À la barricade
      if (e.aiState === 'BARRICADE' && e.barricade) {
        const bar = e.barricade;
        const waitX = bar.pos.x - bar.dirX * 1.05;
        const waitZ = bar.pos.z - bar.dirZ * 1.05;
        const dx = waitX - e.pos.x;
        const dz = waitZ - e.pos.z;
        const dist = Math.hypot(dx, dz);

        e.yaw = Math.atan2(-bar.dirX, -bar.dirZ);
        e.group.rotation.y = e.yaw;

        if (dist > 0.35) {
          const sp = Math.min(e.cfg.speed, 4.2);
          e.pos.x += (dx / dist) * sp * dt;
          e.pos.z += (dz / dist) * sp * dt;
          animateEnemyModel(e, dt, this.elapsed, 0.7, 0, false);
        } else if (bar.planks > 0) {
          e.plankTimer -= dt;
          if (e.plankTimer <= 0) {
            e.plankTimer = 1.4;
            e.attackAnim = 1.0;
            map.damagePlank(bar.id);
            sound?.playPlankBreak?.();
          }
          animateEnemyModel(e, dt, this.elapsed, 0.0, e.attackAnim, false);
        } else {
          e.aiState = 'CLIMBING';
          e.climbProgress = 0;
          e.climbStartPos.copy(e.pos);
        }
        e.group.position.copy(e.pos);
        continue;
      }

      // État 2 : Escalade de la fenêtre ouverte
      if (e.aiState === 'CLIMBING' && e.barricade) {
        e.climbProgress += dt / 0.75;
        const bar = e.barricade;
        e.yaw = Math.atan2(-bar.dirX, -bar.dirZ);
        e.group.rotation.y = e.yaw;
        if (e.climbProgress >= 1) {
          e.pos.copy(bar.insideEntryPos);
          e.aiState = 'CHASE';
        } else {
          e.pos.lerpVectors(e.climbStartPos, bar.insideEntryPos, e.climbProgress);
          e.pos.y = Math.sin(e.climbProgress * Math.PI) * 0.85;
        }
        e.group.position.copy(e.pos);
        animateEnemyModel(e, dt, this.elapsed, 0.6, 0, true);
        continue;
      }

      // État 3 : Poursuite & Combat
      let target = null;
      let bestDistSq = Infinity;
      for (let i = 0; i < targets.length; i++) {
        const t = targets[i];
        const dx = t.pos.x - e.pos.x;
        const dy = t.pos.y - e.pos.y;
        const dz = t.pos.z - e.pos.z;
        const dSq = dx * dx + dy * dy + dz * dz;
        if (dSq < bestDistSq) {
          bestDistSq = dSq;
          target = t;
        }
      }
      if (!target) continue;
      const bestDist = Math.sqrt(bestDistSq);

      // LOD de distance (ombres & cadence d'animation > 42m)
      const isFar = bestDistSq > 1764;
      this._setEnemyShadow(e, !isFar);

      e.waypointTimer -= dt;
      if (e.waypointTimer <= 0 || !e.waypoint) {
        e.waypointTimer = 0.35;
        e.waypoint = map.findNextWaypoint(e.pos, target.pos);
      }

      const steerTarget = (bestDist < 12 && map.getZoneIdAt(e.pos.x, e.pos.z) === map.getZoneIdAt(target.pos.x, target.pos.z))
        ? target.pos
        : e.waypoint;

      const toDestX = steerTarget.x - e.pos.x;
      const toDestZ = steerTarget.z - e.pos.z;
      const flatDist = Math.hypot(toDestX, toDestZ);
      const dirX = flatDist > 0.01 ? toDestX / flatDist : 0;
      const dirZ = flatDist > 0.01 ? toDestZ / flatDist : 0;

      const faceVecX = bestDist <= e.cfg.attackRange ? (target.pos.x - e.pos.x) : dirX;
      const faceVecZ = bestDist <= e.cfg.attackRange ? (target.pos.z - e.pos.z) : dirZ;
      const faceLen = Math.hypot(faceVecX, faceVecZ) || 1;
      e.yaw = Math.atan2(-(faceVecX / faceLen), -(faceVecZ / faceLen));
      e.group.rotation.y = e.yaw;

      const isMeleeOnly = !e.cfg.projectileSpeed;
      let moveSpeed = e.cfg.speed;
      if (e.type === 'walker' && this.wave >= 4) {
        moveSpeed = Math.min(6.4, e.cfg.speed + (this.wave - 3) * 0.35);
      }
      if (e.isCrawler) {
        moveSpeed *= (e.severed.legL && e.severed.legR) ? 0.34 : 0.48;
      }
      if (e.slowTimer > 0) {
        moveSpeed *= 0.55;
      }

      let moveX = 0;
      let moveZ = 0;
      if (isMeleeOnly) {
        if (bestDist > 1.35) {
          moveX = dirX * moveSpeed;
          moveZ = dirZ * moveSpeed;
        }
      } else {
        const pref = e.cfg.preferredDist || 12;
        const radial = bestDist > pref + 2 ? 1 : (bestDist < pref - 2 ? -0.5 : 0);
        moveX = dirX * radial * moveSpeed;
        moveZ = dirZ * radial * moveSpeed;
      }

      // Déblocage si coincé contre un obstacle
      e.stuckTimer += dt;
      if (e.stuckTimer >= 0.4) {
        const moved = e.pos.distanceTo(e.lastPos);
        e.lastPos.copy(e.pos);
        if (moved < 0.25 && (Math.abs(moveX) + Math.abs(moveZ)) > 0.5) {
          const sign = Math.random() < 0.5 ? 1 : -1;
          e.pos.x += -dirZ * sign * 0.8;
          e.pos.z += dirX * sign * 0.8;
        }
        e.stuckTimer = 0;
      }

      e.pos.x += moveX * dt;
      e.pos.z += moveZ * dt;

      // Traînée de sang au sol sous un zombie rampant (Crawler)
      if (e.isCrawler && fx && this.goreLevel === 'extreme') {
        e.crawlSmearDist += Math.hypot(moveX * dt, moveZ * dt);
        if (e.crawlSmearDist >= 1.35) {
          e.crawlSmearDist = 0;
          fx.spawnBloodPool?.(e.pos, null, 0.52);
        }
      }

      // Séparation souple entre zombies
      for (const other of this.enemies.values()) {
        if (other === e || other.dead || other.aiState !== 'CHASE') continue;
        const sdx = e.pos.x - other.pos.x;
        const sdz = e.pos.z - other.pos.z;
        const minSep = (e.cfg.radius + other.cfg.radius) * 0.88;
        const distSq = sdx * sdx + sdz * sdz;
        if (distSq > 0.0001 && distSq < minSep * minSep) {
          const dist = Math.sqrt(distSq);
          const push = (minSep - dist) * Math.min(1, dt * 9);
          e.pos.x += (sdx / dist) * push;
          e.pos.z += (sdz / dist) * push;
        }
      }

      map.resolveHorizontalCollision(e.pos, e.cfg.radius, e.pos.y, e.cfg.height, false);
      const floorY = map.getFloorHeight(e.pos.x, e.pos.z, e.pos.y);
      e.pos.y += (floorY - e.pos.y) * Math.min(1, dt * 12);
      e.group.position.copy(e.pos);

      const speedRatio = Math.hypot(moveX, moveZ) / Math.max(1, e.cfg.speed);
      e.lodTick++;
      if (!isFar || (e.lodTick & 1) === 0) {
        animateEnemyModel(e, isFar ? dt * 2 : dt, this.elapsed, speedRatio, e.attackAnim, false);
      }

      // Attaques (dégâts réduits si bras amputés)
      const armDmgMult = Math.max(0.4, 1 - (e.severed.armL ? 0.25 : 0) - (e.severed.armR ? 0.25 : 0));
      e.attackTimer -= dt;
      if (isMeleeOnly) {
        if (bestDist <= e.cfg.attackRange && e.attackTimer <= 0) {
          e.attackTimer = e.cfg.attackCooldown;
          e.attackAnim = 1.0;
          sound?.playZombieHit?.();
          callbacks?.onDamagePlayer?.(target.id, Math.round(e.cfg.damage * this.difficulty.enemyDmgMult * armDmgMult), e.pos);
        }
      } else if (bestDist <= e.cfg.attackRange && e.attackTimer <= 0) {
        e.attackTimer = e.cfg.attackCooldown;
        e.attackAnim = 1.0;
        _v1.copy(e.pos).addScaledVector(_upAxis, e.cfg.height * 0.65);
        _v2.copy(target.pos).addScaledVector(_upAxis, 1.1);
        _v3.subVectors(_v2, _v1).normalize();

        if (e.type === 'boss') {
          for (const angle of [-0.14, 0, 0.14]) {
            _v4.copy(_v3).applyAxisAngle(_upAxis, angle);
            this._spawnEnemyProjectile(_v1, _v4, e.cfg);
          }
        } else {
          this._spawnEnemyProjectile(_v1, _v3, e.cfg);
        }
      }

      // Onde de choc Panzer Soldat Ω
      if (e.type === 'boss') {
        e.shockwaveTimer -= dt;
        const ring = e.group.userData.telegraphRing;
        if (ring) {
          const warn = e.shockwaveTimer < 1.5;
          ring.material.opacity = warn ? 0.92 : 0.35;
          ring.scale.setScalar(warn ? 1 + (1.5 - e.shockwaveTimer) * 3.2 : 1);
        }
        if (e.shockwaveTimer <= 0) {
          e.shockwaveTimer = e.cfg.shockwaveCooldown;
          fx?.spawnExplosion(e.pos, e.cfg.shockwaveRadius, 0xff1e56);
          sound?.playExplosion(0.85);
          for (const t of targets) {
            if (t.pos.distanceTo(e.pos) <= e.cfg.shockwaveRadius) {
              callbacks?.onDamagePlayer?.(t.id, Math.round(e.cfg.shockwaveDamage * this.difficulty.enemyDmgMult), e.pos);
            }
          }
        }
      }
    }

    this._updateEnemyProjectiles(dt, map, targets, fx, callbacks);

    // Fin de manche
    if (this.phase === 'ACTIVE' && this.enemies.size === 0 && this.spawnQueue.length === 0) {
      if (this.isSpecialWave && targets.length > 0) {
        const tp = targets[0].pos;
        const pkId = `pu_max_${Date.now()}`;
        const dropPos = new THREE.Vector3(tp.x + 1.5, map.getFloorHeight(tp.x + 1.5, tp.z, tp.y), tp.z + 1.5);
        fx?.addPickup(pkId, dropPos, 'max_ammo');
      }
      map.setFogMode(false);
      this._finishWave();
    }
  }

  _finishWave() {
    const modeCfg = GAME_MODES[this.mode] || GAME_MODES.zombies;
    if (this.wave >= modeCfg.maxWaves) {
      this.phase = 'VICTORY';
      this.onWaveEvent?.('victory', { wave: this.wave });
    } else {
      this.phase = 'INTERMISSION';
      this.intermissionTimer = 10.0;
      this.onWaveEvent?.('wave_clear', { wave: this.wave });
    }
  }

  _spawnEnemyProjectile(origin, dir, cfg) {
    const id = `ep${this.nextProjNum++}`;
    const mesh = new THREE.Mesh(
      cfg.isBoss ? _bossProjGeo : _enemyProjGeo,
      getProjMat(cfg.accent)
    );
    mesh.position.copy(origin);
    this.scene.add(mesh);

    this.projectiles.set(id, {
      id,
      mesh,
      pos: origin.clone(),
      vel: dir.clone().multiplyScalar(cfg.projectileSpeed || 28),
      damage: Math.round(cfg.damage * this.difficulty.enemyDmgMult),
      color: cfg.accent,
      life: 3.0
    });
  }

  _updateEnemyProjectiles(dt, map, targets, fx, callbacks) {
    const raycaster = this._projRaycaster;
    for (const [id, p] of this.projectiles.entries()) {
      p.life -= dt;
      if (p.life <= 0) {
        this.scene.remove(p.mesh);
        this.projectiles.delete(id);
        continue;
      }

      _v1.copy(p.vel).multiplyScalar(dt);
      const len = _v1.length();
      if (len > 0.001) {
        _v2.copy(_v1).multiplyScalar(1 / len);
        raycaster.set(p.pos, _v2);
        raycaster.far = len;
        const wallHits = raycaster.intersectObjects(map.raycastMeshes, false);
        if (wallHits.length > 0) {
          fx?.spawnImpact(wallHits[0].point, wallHits[0].face?.normal, p.color, 3);
          this.scene.remove(p.mesh);
          this.projectiles.delete(id);
          continue;
        }
      }

      p.pos.add(_v1);
      p.mesh.position.copy(p.pos);

      for (let i = 0; i < targets.length; i++) {
        const t = targets[i];
        const dx = p.pos.x - t.pos.x;
        const dz = p.pos.z - t.pos.z;
        const dy = p.pos.y - (t.pos.y + 1.0);
        if (dx * dx + dz * dz < 0.65 * 0.65 && Math.abs(dy) < 1.05) {
          callbacks?.onDamagePlayer?.(t.id, p.damage, p.pos);
          this.scene.remove(p.mesh);
          this.projectiles.delete(id);
          break;
        }
      }
    }
  }

  updateClientVisuals(dt, fx = null) {
    this.elapsed += dt;
    this._updateDyingEnemies(dt, fx);
    const lerpF = Math.min(1, dt * 14);
    const invDt = 1 / Math.max(0.001, dt);
    for (const e of this.enemies.values()) {
      _v1.copy(e.pos);
      e.pos.lerp(e.targetPos, lerpF);
      e.group.position.copy(e.pos);
      let diff = e.targetYaw - e.yaw;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      e.yaw += diff * lerpF;
      e.group.rotation.y = e.yaw;
      const spd = _v1.distanceTo(e.pos) * invDt;
      animateEnemyModel(e, dt, this.elapsed, Math.min(1, spd / 5), e.attackAnim || 0, false);
    }
    const pLerp = Math.min(1, dt * 18);
    for (const p of this.projectiles.values()) {
      p.pos.lerp(p.targetPos, pLerp);
      p.mesh.position.copy(p.pos);
    }
  }

  serializeState() {
    const enemiesArr = [];
    for (const e of this.enemies.values()) {
      enemiesArr.push({
        id: e.id,
        t: e.type,
        x: Number(e.pos.x.toFixed(2)),
        y: Number(e.pos.y.toFixed(2)),
        z: Number(e.pos.z.toFixed(2)),
        yaw: Number(e.yaw.toFixed(2)),
        hp: e.hp,
        maxHp: e.maxHp,
        atk: e.attackAnim > 0.2 ? 1 : 0,
        dm: e.dismemberMask || 0
      });
    }
    const projArr = [];
    for (const p of this.projectiles.values()) {
      projArr.push({
        id: p.id,
        x: Number(p.pos.x.toFixed(2)),
        y: Number(p.pos.y.toFixed(2)),
        z: Number(p.pos.z.toFixed(2)),
        c: p.color
      });
    }
    return {
      wave: this.wave,
      isSpecial: this.isSpecialWave,
      phase: this.phase,
      intermission: Number(this.intermissionTimer.toFixed(1)),
      remaining: this.getRemainingCount(),
      enemies: enemiesArr,
      projectiles: projArr
    };
  }

  applyNetworkState(snap, map, fx = null, sound = null) {
    this.wave = snap.wave;
    if (snap.isSpecial !== this.isSpecialWave) {
      this.isSpecialWave = Boolean(snap.isSpecial);
      map.setFogMode(this.isSpecialWave);
    }
    this.phase = snap.phase;
    this.intermissionTimer = snap.intermission;

    const activeIds = new Set();
    for (const se of snap.enemies) {
      activeIds.add(se.id);
      let e = this.enemies.get(se.id);
      let isNew = false;
      if (!e) {
        e = this._spawnEnemy(se.t, _v1.set(se.x, se.y, se.z), snap.wave, true, se.id);
        isNew = true;
      }
      e.targetPos.set(se.x, se.y, se.z);
      e.targetYaw = se.yaw;
      e.hp = se.hp;
      e.maxHp = se.maxHp;
      if (se.atk) e.attackAnim = 0.8;
      if (se.dm && se.dm !== e.dismemberMask) {
        for (const [zone, bit] of Object.entries(ZONE_BITS)) {
          if ((se.dm & bit) && !e.severed[zone]) {
            this._applyDismemberZone(e, zone, fx, sound, map, null, !isNew && this.goreLevel === 'extreme');
          }
        }
      }
    }
    for (const [id, e] of this.enemies.entries()) {
      if (!activeIds.has(id)) {
        this._pushDyingEnemy(e, map.getFloorHeight(e.pos.x, e.pos.z, e.pos.y), Boolean(e.severed?.head));
        this.enemies.delete(id);
        this._hitMeshesDirty = true;
      }
    }

    const activeProj = new Set();
    for (const sp of snap.projectiles) {
      activeProj.add(sp.id);
      let p = this.projectiles.get(sp.id);
      if (!p) {
        const col = sp.c || 0xff2a55;
        const mesh = new THREE.Mesh(_enemyProjGeo, getProjMat(col));
        mesh.position.set(sp.x, sp.y, sp.z);
        this.scene.add(mesh);
        p = { id: sp.id, mesh, pos: new THREE.Vector3(sp.x, sp.y, sp.z), targetPos: new THREE.Vector3(sp.x, sp.y, sp.z) };
        this.projectiles.set(sp.id, p);
      }
      p.targetPos.set(sp.x, sp.y, sp.z);
    }
    for (const [id, p] of this.projectiles.entries()) {
      if (!activeProj.has(id)) {
        this.scene.remove(p.mesh);
        this.projectiles.delete(id);
      }
    }
  }
}
