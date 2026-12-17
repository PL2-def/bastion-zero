import * as THREE from 'three';
import { BO_POINTS } from './config.js';

export class LocalPlayer {
  constructor() {
    this.pos = new THREE.Vector3(0, 0, 8);
    this.vel = new THREE.Vector3();
    this.yaw = 0;
    this.pitch = 0;

    this.radius = 0.48;
    this.standHeight = 1.78;
    this.crouchHeight = 1.12;
    this.eyeStand = 1.62;
    this.eyeCrouch = 0.98;
    this.eyeDowned = 0.62;
    this.currentEyeHeight = this.eyeStand;

    this.onGround = true;
    this.sprinting = false;
    this.crouching = false;

    this.hp = 100;
    this.maxHp = 100;
    this.shield = 100;
    this.maxShield = 100;
    this.shieldRegenDelay = 4.2;
    this.timeSinceDamage = 10;

    this.credits = BO_POINTS.start;
    this.score = 0;
    this.kills = 0;
    this.headshots = 0;
    this.shotsFired = 0;
    this.shotsHit = 0;

    this.damageLevel = 0;
    this.armorLevel = 0;
    this.hasSelfRevive = false;
    this.hasMuleKick = false;
    this.perks = new Set();
    this.quickRevivePurchases = 0;
    this.repairPointsThisRound = 0;

    this.downed = false;
    this.dead = false;
    this.bleedoutTimer = 25;
    this.selfReviveTimer = 0;

    this.stepTimer = 0;
    this.onDamageTakenUI = null;
    this.onDowned = null;
  }

  reset(spawnPos = new THREE.Vector3(0, 0, 8)) {
    this.pos.copy(spawnPos);
    this.vel.set(0, 0, 0);
    this.yaw = 0;
    this.pitch = 0;
    this.onGround = true;
    this.sprinting = false;
    this.crouching = false;
    this.currentEyeHeight = this.eyeStand;

    this.maxHp = 100;
    this.hp = 100;
    this.armorLevel = 0;
    this.damageLevel = 0;
    this.maxShield = 100;
    this.shield = 100;
    this.timeSinceDamage = 10;

    this.credits = BO_POINTS.start;
    this.score = 0;
    this.kills = 0;
    this.headshots = 0;
    this.shotsFired = 0;
    this.shotsHit = 0;
    this.hasSelfRevive = false;
    this.hasMuleKick = false;
    this.perks.clear();
    this.quickRevivePurchases = 0;
    this.repairPointsThisRound = 0;

    this.downed = false;
    this.dead = false;
    this.bleedoutTimer = 25;
    this.selfReviveTimer = 0;
  }

  addPerk(perkId, isSolo = true) {
    if (this.perks.has(perkId)) return false;
    this.perks.add(perkId);
    if (perkId === 'juggernog') {
      this.maxHp = 250;
      this.hp = 250;
    } else if (perkId === 'quick_revive') {
      this.quickRevivePurchases++;
      if (isSolo) this.hasSelfRevive = true;
    }
    return true;
  }

  clearPerks() {
    this.perks.clear();
    this.maxHp = 100;
    if (this.hp > 100) this.hp = 100;
  }

  applyRecoil(pitchKick, yawKick) {
    this.pitch = Math.min(Math.PI / 2 - 0.05, this.pitch + pitchKick);
    this.yaw += yawKick;
  }

  healFull() {
    this.hp = this.maxHp;
    this.shield = this.maxShield;
  }

  revive(hp = 80, shield = 60) {
    this.downed = false;
    this.dead = false;
    this.bleedoutTimer = 25;
    this.selfReviveTimer = 0;
    this.hp = Math.min(this.maxHp, hp);
    this.shield = Math.min(this.maxShield, shield);
  }

  takeDamage(amount, attackerPos, sound, allowDowned = true) {
    if (this.dead || this.downed) return;
    this.timeSinceDamage = 0;

    const prevShield = this.shield;
    let remaining = amount;
    if (this.shield > 0) {
      const absorbed = Math.min(this.shield, remaining * 0.65);
      this.shield = Math.max(0, this.shield - absorbed);
      remaining -= absorbed;
    }
    if (remaining > 0) {
      this.hp = Math.max(0, this.hp - remaining);
    }

    if (prevShield > 0 && this.shield <= 0) {
      sound?.playLowShield();
    } else {
      sound?.playDamageTaken();
    }

    this.onDamageTakenUI?.(attackerPos);

    if (this.hp <= 0) {
      if (allowDowned || this.hasSelfRevive) {
        this.downed = true;
        this.bleedoutTimer = 25;
        this.selfReviveTimer = this.hasSelfRevive ? 3.5 : 0;
        this.clearPerks(); // Perte des atouts à terre (BO Zombies)
        sound?.playDowned();
        this.onDowned?.();
      } else {
        this.dead = true;
        this.clearPerks();
        sound?.playDowned();
      }
    }
  }

  update(dt, input, camera, map, sound) {
    if (this.dead) return;

    this.timeSinceDamage += dt;
    const regenDelay = Math.max(2.4, this.shieldRegenDelay - this.armorLevel * 0.55);
    if (!this.downed && this.timeSinceDamage >= regenDelay) {
      if (this.hp < this.maxHp) {
        this.hp = Math.min(this.maxHp, this.hp + 28 * dt);
      }
      if (this.shield < this.maxShield) {
        this.shield = Math.min(this.maxShield, this.shield + (18 + this.armorLevel * 6) * dt);
      }
    }

    if (this.downed) {
      if (this.hasSelfRevive) {
        this.selfReviveTimer -= dt;
        if (this.selfReviveTimer <= 0) {
          this.hasSelfRevive = false;
          this.revive(85, this.maxShield * 0.65);
          sound?.playRevive();
        }
      } else {
        this.bleedoutTimer -= dt;
        if (this.bleedoutTimer <= 0) {
          this.dead = true;
        }
      }
    }

    const sens = 0.0022 * (input.settings.sensitivity || 1.0);
    const { dx, dy } = input.consumeLookDelta();
    this.yaw -= dx * sens;
    this.pitch -= dy * sens;

    const keyLookSpeed = 2.1;
    if (input.isDown('ArrowLeft') || input.isDown('KeyJ')) this.yaw += keyLookSpeed * dt;
    if (input.isDown('ArrowRight') || input.isDown('KeyL')) this.yaw -= keyLookSpeed * dt;

    this.pitch = Math.max(-Math.PI / 2 + 0.06, Math.min(Math.PI / 2 - 0.06, this.pitch));

    let moveF = 0;
    let moveR = 0;
    if (input.isDown('KeyW') || input.isDown('ArrowUp')) moveF += 1;
    if (input.isDown('KeyS') || input.isDown('ArrowDown')) moveF -= 1;
    if (input.isDown('KeyD')) moveR += 1;
    if (input.isDown('KeyA')) moveR -= 1;

    const wantsCrouch = input.isDown('ControlLeft') || input.isDown('ControlRight') || input.isDown('KeyC');
    const wasCrouching = this.crouching;
    this.crouching = wantsCrouch && !this.downed;
    this.sprinting = !this.downed && !this.crouching && moveF > 0 && (input.isDown('ShiftLeft') || input.isDown('ShiftRight'));

    if (!wasCrouching && this.crouching && this.onGround && Math.hypot(this.vel.x, this.vel.z) > 8.0) {
      const horiz = new THREE.Vector3(this.vel.x, 0, this.vel.z).normalize();
      this.vel.x += horiz.x * 4.5;
      this.vel.z += horiz.z * 4.5;
    }

    const forward = new THREE.Vector3(-Math.sin(this.yaw), 0, -Math.cos(this.yaw));
    const right = new THREE.Vector3(Math.cos(this.yaw), 0, -Math.sin(this.yaw));
    const wishDir = new THREE.Vector3()
      .addScaledVector(forward, moveF)
      .addScaledVector(right, moveR);
    if (wishDir.lengthSq() > 0) wishDir.normalize();

    const staminMult = this.perks.has('stamin_up') ? 1.22 : 1.0;
    let maxSpeed = 7.6 * staminMult;
    if (this.downed) maxSpeed = 2.1;
    else if (this.crouching) maxSpeed = 4.4 * staminMult;
    else if (this.sprinting) maxSpeed = 10.9 * staminMult;

    const accel = this.onGround ? 14.0 : 4.5;
    const friction = this.onGround ? 10.0 : 1.5;

    this.vel.x -= this.vel.x * Math.min(1, friction * dt);
    this.vel.z -= this.vel.z * Math.min(1, friction * dt);
    this.vel.x += wishDir.x * maxSpeed * accel * dt * 0.45;
    this.vel.z += wishDir.z * maxSpeed * accel * dt * 0.45;

    const horizSpeed = Math.hypot(this.vel.x, this.vel.z);
    if (horizSpeed > maxSpeed && !this.crouching) {
      const scale = maxSpeed / horizSpeed;
      this.vel.x *= scale;
      this.vel.z *= scale;
    }

    if (!this.downed && this.onGround && input.consumePress('Space')) {
      this.vel.y = 8.4;
      this.onGround = false;
      sound?.playStep();
    }

    this.vel.y -= 21.5 * dt;

    this.pos.x += this.vel.x * dt;
    this.pos.z += this.vel.z * dt;
    const bodyHeight = this.crouching ? this.crouchHeight : this.standHeight;
    map.resolveHorizontalCollision(this.pos, this.radius, this.pos.y, bodyHeight, false);

    this.pos.y += this.vel.y * dt;
    const floorY = map.getFloorHeight(this.pos.x, this.pos.z, this.pos.y);
    if (this.pos.y <= floorY) {
      this.pos.y = floorY;
      this.vel.y = 0;
      this.onGround = true;
    } else if (this.pos.y - floorY > 0.12) {
      this.onGround = false;
    }

    if (this.onGround && !this.downed && horizSpeed > 1.8) {
      this.stepTimer -= dt * (this.sprinting ? 1.4 : 1.0);
      if (this.stepTimer <= 0) {
        sound?.playStep();
        this.stepTimer = 0.42;
      }
    }

    const targetEye = this.downed ? this.eyeDowned : (this.crouching ? this.eyeCrouch : this.eyeStand);
    this.currentEyeHeight += (targetEye - this.currentEyeHeight) * Math.min(1, dt * 14);

    camera.position.set(this.pos.x, this.pos.y + this.currentEyeHeight, this.pos.z);
    camera.rotation.order = 'YXZ';
    camera.rotation.y = this.yaw;
    camera.rotation.x = this.pitch;
    camera.rotation.z = 0;
  }
}
