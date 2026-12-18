import * as THREE from 'three';
import { TextureFactory } from './textures.js';
import { extrudeSideProfile, latheAlongZ } from './sculpt3d.js';

export class BotAlly {
  constructor(scene) {
    this.scene = scene;
    this.enabled = false;
    this.pos = new THREE.Vector3(2.5, 2.5, 8);
    this.fireCooldown = 0;
    this.reviveCooldown = 0;
    this.reviveProgress = 0;
    this.phase = 0;
    this.rotors = [];

    this.group = new THREE.Group();

    const armorSet = TextureFactory.getArmorPlateSet('tactical');
    const tiSet = TextureFactory.getBrushedMetalSet('titanium', 2);
    const dkSet = TextureFactory.getBrushedMetalSet('darkSteel', 2);

    const hullMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: armorSet.map,
      bumpMap: armorSet.bumpMap,
      bumpScale: 0.01,
      metalness: 0.78,
      roughness: 0.28
    });
    const tiMat = new THREE.MeshStandardMaterial({
      color: 0xe2e8f0,
      map: tiSet.map,
      bumpMap: tiSet.bumpMap,
      bumpScale: 0.006,
      metalness: 0.88,
      roughness: 0.24
    });
    const darkMat = new THREE.MeshStandardMaterial({
      color: 0xcbd5e1,
      map: dkSet.map,
      bumpMap: dkSet.bumpMap,
      bumpScale: 0.006,
      metalness: 0.82,
      roughness: 0.36
    });
    const glowMat = new THREE.MeshStandardMaterial({
      color: 0x00f0ff,
      emissive: 0x00d8ee,
      emissiveIntensity: 2.0,
      roughness: 0.15
    });
    const amberLed = new THREE.MeshStandardMaterial({
      color: 0xfacc15,
      emissive: 0xf59e0b,
      emissiveIntensity: 1.8
    });

    // Châssis furtif aérodynamique central
    const bodyGeo = extrudeSideProfile(
      [
        [-0.36, -0.04],
        [-0.22, 0.11],
        [0.20, 0.12],
        [0.34, 0.03],
        [0.26, -0.09],
        [-0.24, -0.09]
      ],
      0.34,
      { bevel: 0.035, bevelSegments: 2 }
    );
    this.group.add(new THREE.Mesh(bodyGeo, hullMat));

    // Dôme radar supérieur & antennes télémétriques
    const dome = new THREE.Mesh(new THREE.SphereGeometry(0.14, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.5), tiMat);
    dome.position.set(0, 0.11, -0.02);
    const ant1 = new THREE.Mesh(new THREE.CylinderGeometry(0.005, 0.007, 0.20, 6), tiMat);
    ant1.position.set(-0.08, 0.20, 0.18);
    ant1.rotation.x = -0.25;
    const ant2 = new THREE.Mesh(new THREE.CylinderGeometry(0.005, 0.007, 0.16, 6), tiMat);
    ant2.position.set(0.08, 0.18, 0.18);
    ant2.rotation.x = -0.25;
    this.group.add(dome, ant1, ant2);

    // Bloc optique frontal avec œil scanner cyan
    const opticPod = new THREE.Mesh(new THREE.SphereGeometry(0.095, 12, 10), darkMat);
    opticPod.position.set(0, 0.01, -0.35);
    const eyeLens = new THREE.Mesh(new THREE.SphereGeometry(0.062, 10, 10), glowMat);
    eyeLens.position.set(0, 0.01, -0.40);
    this.group.add(opticPod, eyeLens);

    // 4 Bras carbone en X + Nacelles carénées (ducted fans) + Hélices rotatives
    const rotorPositions = [
      [-0.44, 0.04, -0.36],
      [0.44, 0.04, -0.36],
      [-0.44, 0.04, 0.36],
      [0.44, 0.04, 0.36]
    ];
    const shroudGeo = new THREE.CylinderGeometry(0.19, 0.18, 0.085, 18, 1, true);
    const shroudRimGeo = new THREE.TorusGeometry(0.185, 0.016, 8, 18);
    shroudRimGeo.rotateX(Math.PI / 2);
    const glowRingGeo = new THREE.TorusGeometry(0.15, 0.009, 6, 16);
    glowRingGeo.rotateX(Math.PI / 2);

    for (let i = 0; i < rotorPositions.length; i++) {
      const [rx, ry, rz] = rotorPositions[i];
      // Bras porteur
      const armLen = Math.hypot(rx, rz);
      const arm = new THREE.Mesh(new THREE.BoxGeometry(0.045, 0.032, armLen), darkMat);
      arm.position.set(rx * 0.5, ry * 0.5, rz * 0.5);
      arm.rotation.y = Math.atan2(rx, rz);
      this.group.add(arm);

      // Carénage de turbine
      const pod = new THREE.Group();
      pod.position.set(rx, ry, rz);
      pod.add(new THREE.Mesh(shroudGeo, hullMat));
      const topRim = new THREE.Mesh(shroudRimGeo, tiMat);
      topRim.position.y = 0.04;
      const botGlow = new THREE.Mesh(glowRingGeo, glowMat);
      botGlow.position.y = -0.042;
      const navLed = new THREE.Mesh(new THREE.SphereGeometry(0.018, 6, 6), rz < 0 ? glowMat : amberLed);
      navLed.position.set(Math.sign(rx) * 0.195, 0, 0);
      pod.add(topRim, botGlow, navLed);

      // Hélice tri-pale rotative
      const rotor = new THREE.Group();
      const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.028, 0.05, 10), tiMat);
      rotor.add(hub);
      for (let b = 0; b < 3; b++) {
        const blade = new THREE.Mesh(new THREE.BoxGeometry(0.31, 0.006, 0.032), tiMat);
        blade.rotation.y = (b * Math.PI) / 3;
        rotor.add(blade);
      }
      pod.add(rotor);
      this.rotors.push(rotor);
      this.group.add(pod);
    }

    // Tourelle ventrale stabilisée (Gimbal) à double canon tourné
    this.turret = new THREE.Group();
    this.turret.position.set(0, -0.13, -0.06);
    const mount = new THREE.Mesh(new THREE.SphereGeometry(0.085, 10, 8), darkMat);
    this.turret.add(mount);

    const barrelGeo = latheAlongZ(
      [
        [-0.34, 0.016],
        [-0.28, 0.019],
        [-0.27, 0.012],
        [-0.04, 0.015]
      ],
      10
    );
    for (const bx of [-0.034, 0.034]) {
      const brl = new THREE.Mesh(barrelGeo, tiMat);
      brl.position.set(bx, -0.035, 0);
      this.turret.add(brl);
    }
    const laserSight = new THREE.Mesh(new THREE.CylinderGeometry(0.01, 0.01, 0.08, 8), glowMat);
    laserSight.rotation.x = Math.PI / 2;
    laserSight.position.set(0, -0.01, -0.16);
    this.turret.add(laserSight);
    this.group.add(this.turret);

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

    // Rotation haute vitesse des 4 rotors carénés
    for (let i = 0; i < this.rotors.length; i++) {
      this.rotors[i].rotation.y += dt * 36 * (i % 2 === 0 ? 1 : -1);
    }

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
      player.pos.y + 2.45 + Math.sin(this.phase) * 0.22,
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
      // En Three.js, Object3D.lookAt oriente +Z vers la cible ; notre drone a son avant en -Z
      this.group.rotateY(Math.PI);
      if (this.fireCooldown <= 0) {
        this.fireCooldown = 0.5;
        const targetPt = bestEnemy.pos.clone().add(new THREE.Vector3(0, bestEnemy.cfg.height * 0.6, 0));
        fx.spawnTracer(this.pos, targetPt, 0x00f0ff, 0.02, 0.08);
        sound?.playShot('smg', 0.32, false);
        onHitEnemy?.(bestEnemy.id, 18, false, 'drone', targetPt);
      }
    } else {
      this.group.rotation.x = Math.sin(this.phase * 0.7) * 0.05;
      this.group.rotation.z = Math.cos(this.phase * 0.5) * 0.05;
      this.group.rotation.y += dt * 1.1;
    }
  }
}
