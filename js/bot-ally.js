import * as THREE from 'three';

export class BotAlly {
  constructor(scene) {
    this.scene = scene;
    this.enabled = false;
    this.pos = new THREE.Vector3(2.5, 2.5, 8);
    this.fireCooldown = 0;
    this.reviveCooldown = 0;
    this.reviveProgress = 0;
    this.phase = 0;

    this.group = new THREE.Group();
    const hullMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, metalness: 0.72, roughness: 0.3 });
    const darkMat = new THREE.MeshStandardMaterial({ color: 0x0f172a, metalness: 0.8, roughness: 0.35 });
    const glowMat = new THREE.MeshStandardMaterial({
      color: 0x00f0ff,
      emissive: 0x00f0ff,
      emissiveIntensity: 1.8
    });

    const core = new THREE.Mesh(new THREE.OctahedronGeometry(0.34, 1), hullMat);
    const wingL = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.08, 0.22), darkMat);
    wingL.position.set(-0.42, 0.05, 0.05);
    const wingR = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.08, 0.22), darkMat);
    wingR.position.set(0.42, 0.05, 0.05);

    const thrusterL = new THREE.Mesh(new THREE.CylinderGeometry(0.10, 0.12, 0.26, 8), glowMat);
    thrusterL.position.set(-0.56, 0.05, 0.05);
    const thrusterR = new THREE.Mesh(new THREE.CylinderGeometry(0.10, 0.12, 0.26, 8), glowMat);
    thrusterR.position.set(0.56, 0.05, 0.05);

    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.46, 0.04, 8, 20), glowMat);
    ring.rotation.x = Math.PI / 2;
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.13, 10, 8), glowMat);
    eye.position.z = -0.34;
    const gun = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.045, 0.34, 8), darkMat);
    gun.rotation.x = Math.PI / 2;
    gun.position.set(0, -0.22, -0.25);

    this.group.add(core, wingL, wingR, thrusterL, thrusterR, ring, eye, gun);
    this.group.visible = false;
    this.scene.add(this.group);
  }

  setEnabled(enabled, playerPos) {
    this.enabled = Boolean(enabled);
    this.group.visible = this.enabled;
    this.reviveCooldown = 0;
    this.reviveProgress = 0;
    if (playerPos) {
      this.pos.set(playerPos.x + 2.2, playerPos.y + 2.5, playerPos.z + 1.5);
    }
  }

  canRevivePlayer() {
    return this.enabled && this.reviveCooldown <= 0;
  }

  update(dt, player, enemies, fx, sound, onHitEnemy) {
    if (!this.enabled) return;
    this.phase += dt * 3.0;
    if (this.fireCooldown > 0) this.fireCooldown -= dt;
    if (this.reviveCooldown > 0) this.reviveCooldown -= dt;

    if (player.downed && !player.dead && this.reviveCooldown <= 0) {
      const target = player.pos.clone().add(new THREE.Vector3(0, 1.5, 0));
      this.pos.lerp(target, Math.min(1, dt * 4.5));
      this.group.position.copy(this.pos);
      if (this.pos.distanceTo(target) < 1.8) {
        this.reviveProgress += dt;
        if (this.reviveProgress >= 3.0) {
          this.reviveProgress = 0;
          this.reviveCooldown = 90;
          player.revive(75, player.maxShield * 0.6);
          sound?.playRevive();
        }
      }
      return;
    }
    this.reviveProgress = 0;

    const followTarget = new THREE.Vector3(
      player.pos.x + Math.cos(player.yaw) * 2.4,
      player.pos.y + 2.45 + Math.sin(this.phase) * 0.25,
      player.pos.z - Math.sin(player.yaw) * 2.4
    );
    this.pos.lerp(followTarget, Math.min(1, dt * 3.2));
    this.group.position.copy(this.pos);

    let bestEnemy = null;
    let bestDist = 26;
    for (const e of enemies.enemies.values()) {
      if (e.dead) continue;
      const d = e.pos.distanceTo(this.pos);
      if (d < bestDist) {
        bestDist = d;
        bestEnemy = e;
      }
    }

    if (bestEnemy) {
      this.group.lookAt(bestEnemy.pos.x, bestEnemy.pos.y + 1.0, bestEnemy.pos.z);
      if (this.fireCooldown <= 0) {
        this.fireCooldown = 0.5;
        const targetPt = bestEnemy.pos.clone().add(new THREE.Vector3(0, bestEnemy.cfg.height * 0.6, 0));
        fx.spawnTracer(this.pos, targetPt, 0x00f0ff, 0.02, 0.08);
        sound?.playShot('smg', 0.32, false);
        onHitEnemy?.(bestEnemy.id, 18, false, 'drone', targetPt);
      }
    } else {
      this.group.rotation.y += dt * 1.4;
    }
  }
}
