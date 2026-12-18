import * as THREE from 'three';
import { ENEMY_TYPES, DIFFICULTIES, GAME_MODES } from './config.js';
import { buildEnemyModel, animateEnemyModel } from './models-enemies.js';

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

    this.wave = 0;
    this.isSpecialWave = false;
    this.phase = 'IDLE'; // IDLE | INTERMISSION | ACTIVE | VICTORY | DEFEAT
    this.intermissionTimer = 0;
    this.spawnQueue = [];
    this.spawnTimer = 0;
    this.totalWaveEnemies = 0;
    this.powerupsDroppedThisRound = 0;
    this.elapsed = 0;

    this.onWaveEvent = null;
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

    this.spawnQueue.length = 0;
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
    const out = [];
    for (const e of this.enemies.values()) {
      if (!e.dead && e.hitMeshes) {
        out.push(...e.hitMeshes);
      }
    }
    return out;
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
    const { group, hitMeshes, bodyMat, flashMats } = buildEnemyModel(id, type);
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
      bodyMat,
      flashMats,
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
      animPhase: Math.random() * Math.PI * 2,
      isClientMirror
    };

    this.enemies.set(id, enemy);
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
    const types = ['max_ammo', 'insta_kill', 'double_points', 'nuke', 'carpenter'];
    return types[Math.floor(Math.random() * types.length)];
  }

  damageEnemy(enemyId, amount, isHead, attackerId, map, fx, onKillCallback, options = {}) {
    const e = this.enemies.get(enemyId);
    if (!e || e.dead) return null;

    let finalDmg = amount;
    if (options.instaKill) {
      finalDmg = (e.cfg.isBoss || e.type === 'brute') ? amount * 3 : e.hp + 999;
    } else {
      const armorMult = isHead ? 1.0 : e.cfg.bodyMult;
      finalDmg = Math.max(1, Math.round(amount * armorMult));
    }

    e.hp = Math.max(0, e.hp - finalDmg);
    e.flashTimer = 0.09;

    if (e.hp <= 0) {
      e.dead = true;
      fx?.spawnExplosion(e.pos.clone().add(new THREE.Vector3(0, e.cfg.height * 0.5, 0)), e.cfg.isBoss ? 3.0 : 1.3, e.cfg.accent);
      this.scene.remove(e.group);
      this.enemies.delete(enemyId);

      // Mutant Nova-6 libère un nuage toxique à sa mort
      if (e.cfg.toxicDeath && options.onToxicDeath) {
        fx?.spawnToxicCloud?.(e.pos.clone(), 3.6);
        options.onToxicDeath(e.pos.clone());
      }

      // Drop Power-Up style Black Ops (4 max par manche, ou garanti sur Boss)
      const dropChance = e.cfg.isBoss ? 1.0 : 0.12;
      if (!options.suppressDrop && (e.cfg.isBoss || (this.powerupsDroppedThisRound < 4 && Math.random() < dropChance))) {
        this.powerupsDroppedThisRound++;
        const dropType = e.cfg.isBoss ? 'max_ammo' : this._rollPowerupType();
        const dropPos = new THREE.Vector3(e.pos.x, map.getFloorHeight(e.pos.x, e.pos.z, e.pos.y), e.pos.z);
        const pkId = `pu_${Date.now()}_${Math.floor(Math.random() * 10000)}`;
        fx?.addPickup(pkId, dropPos, dropType);
      }

      onKillCallback?.(e, attackerId, isHead);
      return { killed: true, finalDmg, enemy: e };
    }

    return { killed: false, finalDmg, enemy: e };
  }

  triggerNuke(map, fx, sound, onKillCallback) {
    sound?.playNuke?.();
    const list = Array.from(this.enemies.values());
    for (const e of list) {
      if (e.cfg.isBoss) {
        this.damageEnemy(e.id, 650, false, 'nuke', map, fx, onKillCallback, { suppressDrop: true });
      } else {
        this.damageEnemy(e.id, e.hp + 999, false, 'nuke', map, fx, onKillCallback, { suppressDrop: true });
      }
    }
    // Si c'est la manche normale et que la queue n'est pas vide, on détruit aussi les zombies déjà en jeu uniquement (fidèle à BO)
  }

  updateHost(dt, map, targets, fx, sound, callbacks) {
    this.elapsed += dt;
    if (this.phase === 'IDLE' || this.phase === 'VICTORY' || this.phase === 'DEFEAT') return;

    if (this.phase === 'INTERMISSION') {
      this.intermissionTimer -= dt;
      if (this.intermissionTimer <= 0) {
        this._startNextWave(map);
      }
      return;
    }

    // Spawn progressif jusqu'à 22 zombies simultanés max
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
        const hitCol = e.flashTimer > 0 ? 0xffffff : 0x000000;
        const inten = e.flashTimer > 0 ? 0.7 : 0;
        for (const m of e.flashMats || [e.bodyMat]) {
          m.emissive?.setHex(hitCol);
          if (m.emissiveIntensity !== undefined) m.emissiveIntensity = inten;
        }
      }
      if (e.attackAnim > 0) {
        e.attackAnim = Math.max(0, e.attackAnim - dt * 3.0);
      }

      // État 1 : À la barricade
      if (e.aiState === 'BARRICADE' && e.barricade) {
        const bar = e.barricade;
        const waitPos = bar.pos.clone().add(new THREE.Vector3(-bar.dirX * 1.05, 0, -bar.dirZ * 1.05));
        const dx = waitPos.x - e.pos.x;
        const dz = waitPos.z - e.pos.z;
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
      let bestDist = Infinity;
      for (const t of targets) {
        const d = e.pos.distanceTo(t.pos);
        if (d < bestDist) {
          bestDist = d;
          target = t;
        }
      }
      if (!target) continue;

      e.waypointTimer -= dt;
      if (e.waypointTimer <= 0 || !e.waypoint) {
        e.waypointTimer = 0.35;
        e.waypoint = map.findNextWaypoint(e.pos, target.pos);
      }

      const steerTarget = (bestDist < 12 && map.getZoneIdAt(e.pos.x, e.pos.z) === map.getZoneIdAt(target.pos.x, target.pos.z))
        ? target.pos
        : e.waypoint;

      const toDest = new THREE.Vector3().subVectors(steerTarget, e.pos);
      const flatDist = Math.hypot(toDest.x, toDest.z);
      const dirX = flatDist > 0.01 ? toDest.x / flatDist : 0;
      const dirZ = flatDist > 0.01 ? toDest.z / flatDist : 0;

      // Orienter vers la cible s'il attaque à distance, sinon vers le waypoint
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

      // Séparation souple entre zombies pour former une vraie horde 3D sans superposition de modèles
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
      animateEnemyModel(e, dt, this.elapsed, speedRatio, e.attackAnim, false);

      // Attaques
      e.attackTimer -= dt;
      if (isMeleeOnly) {
        if (bestDist <= e.cfg.attackRange && e.attackTimer <= 0) {
          e.attackTimer = e.cfg.attackCooldown;
          e.attackAnim = 1.0;
          sound?.playZombieHit?.();
          callbacks?.onDamagePlayer?.(target.id, Math.round(e.cfg.damage * this.difficulty.enemyDmgMult), e.pos);
        }
      } else if (bestDist <= e.cfg.attackRange && e.attackTimer <= 0) {
        e.attackTimer = e.cfg.attackCooldown;
        e.attackAnim = 1.0;
        const muzzle = e.pos.clone().add(new THREE.Vector3(0, e.cfg.height * 0.65, 0));
        const aimPoint = target.pos.clone().add(new THREE.Vector3(0, 1.1, 0));
        const baseDir = new THREE.Vector3().subVectors(aimPoint, muzzle).normalize();

        if (e.type === 'boss') {
          for (const angle of [-0.14, 0, 0.14]) {
            const d = baseDir.clone().applyAxisAngle(new THREE.Vector3(0, 1, 0), angle);
            this._spawnEnemyProjectile(muzzle, d, e.cfg);
          }
        } else {
          this._spawnEnemyProjectile(muzzle, baseDir, e.cfg);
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
          fx?.spawnExplosion(e.pos.clone(), e.cfg.shockwaveRadius, 0xff1e56);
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
      // Fin de manche Chiens -> Max Ammo garanti devant le premier joueur !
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
      new THREE.SphereGeometry(cfg.isBoss ? 0.24 : 0.16, 8, 8),
      new THREE.MeshBasicMaterial({ color: cfg.accent })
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
    const raycaster = new THREE.Raycaster();
    for (const [id, p] of this.projectiles.entries()) {
      p.life -= dt;
      if (p.life <= 0) {
        this.scene.remove(p.mesh);
        this.projectiles.delete(id);
        continue;
      }

      const step = p.vel.clone().multiplyScalar(dt);
      const len = step.length();
      if (len > 0.001) {
        raycaster.set(p.pos, step.clone().normalize());
        raycaster.far = len;
        const wallHits = raycaster.intersectObjects(map.raycastMeshes, false);
        if (wallHits.length > 0) {
          fx?.spawnImpact(wallHits[0].point, wallHits[0].face?.normal, p.color, 3);
          this.scene.remove(p.mesh);
          this.projectiles.delete(id);
          continue;
        }
      }

      p.pos.add(step);
      p.mesh.position.copy(p.pos);

      for (const t of targets) {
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

  updateClientVisuals(dt) {
    this.elapsed += dt;
    for (const e of this.enemies.values()) {
      const prev = e.pos.clone();
      e.pos.lerp(e.targetPos, Math.min(1, dt * 14));
      e.group.position.copy(e.pos);
      let diff = e.targetYaw - e.yaw;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      e.yaw += diff * Math.min(1, dt * 14);
      e.group.rotation.y = e.yaw;
      const spd = prev.distanceTo(e.pos) / Math.max(0.001, dt);
      animateEnemyModel(e, dt, this.elapsed, Math.min(1, spd / 5), e.attackAnim || 0, false);
    }
    for (const p of this.projectiles.values()) {
      p.pos.lerp(p.targetPos, Math.min(1, dt * 18));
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
        atk: e.attackAnim > 0.2 ? 1 : 0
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

  applyNetworkState(snap, map) {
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
      if (!e) {
        e = this._spawnEnemy(se.t, new THREE.Vector3(se.x, se.y, se.z), snap.wave, true, se.id);
      }
      e.targetPos.set(se.x, se.y, se.z);
      e.targetYaw = se.yaw;
      e.hp = se.hp;
      e.maxHp = se.maxHp;
      if (se.atk) e.attackAnim = 0.8;
    }
    for (const [id, e] of this.enemies.entries()) {
      if (!activeIds.has(id)) {
        this.scene.remove(e.group);
        this.enemies.delete(id);
      }
    }

    const activeProj = new Set();
    for (const sp of snap.projectiles) {
      activeProj.add(sp.id);
      let p = this.projectiles.get(sp.id);
      if (!p) {
        const mesh = new THREE.Mesh(
          new THREE.SphereGeometry(0.16, 8, 8),
          new THREE.MeshBasicMaterial({ color: sp.c || 0xff2a55 })
        );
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
