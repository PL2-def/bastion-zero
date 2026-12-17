import * as THREE from 'three';
import { POWERUPS } from './config.js';

const SHARED_PARTICLE_GEO = new THREE.BoxGeometry(0.08, 0.08, 0.08);
const SHARED_SPHERE_GEO = new THREE.SphereGeometry(1, 14, 10);
const SHARED_RING_GEO = new THREE.RingGeometry(0.7, 1.0, 28);

export class FXManager {
  constructor(scene, overlayContainer) {
    this.scene = scene;
    this.overlayContainer = overlayContainer;
    this.tracers = [];
    this.particles = [];
    this.explosions = [];
    this.floatingTexts = [];
    this.pings = [];
    this.pickups = new Map(); // Power-Ups BO au sol
  }

  clear() {
    for (const t of this.tracers) this.scene.remove(t.mesh);
    this.tracers.length = 0;

    for (const p of this.particles) this.scene.remove(p.mesh);
    this.particles.length = 0;

    for (const e of this.explosions) {
      this.scene.remove(e.sphere);
      this.scene.remove(e.ring);
    }
    this.explosions.length = 0;

    for (const f of this.floatingTexts) f.el.remove();
    this.floatingTexts.length = 0;

    for (const pg of this.pings) {
      this.scene.remove(pg.group);
      pg.el.remove();
    }
    this.pings.length = 0;

    for (const pk of this.pickups.values()) {
      this.scene.remove(pk.mesh);
    }
    this.pickups.clear();
  }

  spawnTracer(start, end, color = 0x00f0ff, radius = 0.025, duration = 0.09) {
    const dir = new THREE.Vector3().subVectors(end, start);
    const len = dir.length();
    if (len < 0.05) return;

    const geo = new THREE.CylinderGeometry(radius, radius, len, 6, 1, true);
    const mat = new THREE.MeshBasicMaterial({
      color,
      transparent: true,
      opacity: 0.9,
      depthWrite: false
    });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.copy(start).addScaledVector(dir, 0.5);
    mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize());
    this.scene.add(mesh);

    this.tracers.push({ mesh, life: duration, maxLife: duration });
  }

  spawnImpact(pos, normal = null, color = 0xffcc44, count = 6) {
    for (let i = 0; i < count; i++) {
      const mat = new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 1 });
      const mesh = new THREE.Mesh(SHARED_PARTICLE_GEO, mat);
      mesh.position.copy(pos);

      const vel = new THREE.Vector3(
        (Math.random() - 0.5) * 8,
        Math.random() * 5 + 1,
        (Math.random() - 0.5) * 8
      );
      if (normal) vel.addScaledVector(normal, 4.5);

      this.scene.add(mesh);
      this.particles.push({ mesh, vel, life: 0.35 + Math.random() * 0.2, maxLife: 0.55, gravity: 15 });
    }
  }

  spawnExplosion(pos, radius = 6.5, color = 0xff6600) {
    const sphereMat = new THREE.MeshBasicMaterial({
      color,
      transparent: true,
      opacity: 0.65,
      depthWrite: false
    });
    const sphere = new THREE.Mesh(SHARED_SPHERE_GEO, sphereMat);
    sphere.position.copy(pos);
    this.scene.add(sphere);

    const ringMat = new THREE.MeshBasicMaterial({
      color: 0xffdd77,
      transparent: true,
      opacity: 0.85,
      side: THREE.DoubleSide,
      depthWrite: false
    });
    const ring = new THREE.Mesh(SHARED_RING_GEO, ringMat);
    ring.rotation.x = -Math.PI / 2;
    ring.position.set(pos.x, Math.max(0.06, pos.y), pos.z);
    this.scene.add(ring);

    this.explosions.push({ sphere, ring, radius, life: 0.42, maxLife: 0.42 });
    this.spawnImpact(pos, new THREE.Vector3(0, 1, 0), color, 14);
  }

  spawnToxicCloud(pos, radius = 3.6) {
    this.spawnExplosion(pos.clone().add(new THREE.Vector3(0, 0.7, 0)), radius, 0x33ff55);
  }

  spawnFloatingText(worldPos, text, color = '#ffffff', isHeadshot = false) {
    if (!this.overlayContainer) return;
    const el = document.createElement('div');
    el.className = isHeadshot ? 'dmg-float dmg-head' : 'dmg-float';
    el.textContent = text;
    el.style.color = color;
    this.overlayContainer.appendChild(el);

    this.floatingTexts.push({
      el,
      worldPos: worldPos.clone().add(new THREE.Vector3((Math.random() - 0.5) * 0.4, 0.3, (Math.random() - 0.5) * 0.4)),
      life: 0.8,
      maxLife: 0.8
    });
  }

  spawnPing(pos, type = 'rally', label = 'RALLIEMENT', colorHex = '#00f0ff') {
    const group = new THREE.Group();
    group.position.copy(pos);

    const colorInt = parseInt(colorHex.replace('#', ''), 16) || 0x00f0ff;
    const beamMat = new THREE.MeshBasicMaterial({
      color: colorInt,
      transparent: true,
      opacity: 0.45,
      depthWrite: false
    });
    const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 8, 8), beamMat);
    beam.position.y = 4;
    group.add(beam);

    const diamond = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.38, 0),
      new THREE.MeshBasicMaterial({ color: colorInt })
    );
    diamond.position.y = 1.6;
    group.add(diamond);
    this.scene.add(group);

    const el = document.createElement('div');
    el.className = 'ping-marker';
    el.style.borderColor = colorHex;
    el.style.color = colorHex;
    el.textContent = type === 'enemy' ? `⚠ ${label}` : `◆ ${label}`;
    if (this.overlayContainer) this.overlayContainer.appendChild(el);

    this.pings.push({
      group,
      diamond,
      el,
      pos: pos.clone().add(new THREE.Vector3(0, 2.2, 0)),
      life: 8.0
    });
  }

  _buildPowerupMesh(type) {
    const cfg = POWERUPS[type] || POWERUPS.max_ammo;
    const group = new THREE.Group();
    const glowMat = new THREE.MeshStandardMaterial({
      color: cfg.int,
      emissive: cfg.int,
      emissiveIntensity: 1.6,
      roughness: 0.25,
      metalness: 0.6
    });

    if (type === 'max_ammo') {
      const box = new THREE.Mesh(new THREE.BoxGeometry(0.65, 0.42, 0.42), glowMat);
      const strap = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.08, 0.45), new THREE.MeshBasicMaterial({ color: 0x1e293b }));
      group.add(box, strap);
    } else if (type === 'insta_kill') {
      const skull = new THREE.Mesh(new THREE.OctahedronGeometry(0.34, 1), glowMat);
      const cross1 = new THREE.Mesh(new THREE.BoxGeometry(0.75, 0.1, 0.1), glowMat);
      cross1.rotation.z = 0.6;
      const cross2 = new THREE.Mesh(new THREE.BoxGeometry(0.75, 0.1, 0.1), glowMat);
      cross2.rotation.z = -0.6;
      cross1.position.y = -0.25;
      cross2.position.y = -0.25;
      group.add(skull, cross1, cross2);
    } else if (type === 'double_points') {
      const coin = new THREE.Mesh(new THREE.CylinderGeometry(0.36, 0.36, 0.12, 16), glowMat);
      coin.rotation.x = Math.PI / 2;
      const bar1 = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.1, 0.18), new THREE.MeshBasicMaterial({ color: 0xffffff }));
      bar1.rotation.z = Math.PI / 4;
      const bar2 = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.1, 0.18), new THREE.MeshBasicMaterial({ color: 0xffffff }));
      bar2.rotation.z = -Math.PI / 4;
      group.add(coin, bar1, bar2);
    } else if (type === 'nuke') {
      const body = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.24, 0.65, 12), glowMat);
      const nose = new THREE.Mesh(new THREE.ConeGeometry(0.2, 0.28, 12), glowMat);
      nose.position.y = 0.45;
      const fins = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.16, 0.08), glowMat);
      fins.position.y = -0.25;
      group.add(body, nose, fins);
    } else {
      // Carpenter (marteau)
      const handle = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 0.72, 8), glowMat);
      const head = new THREE.Mesh(new THREE.BoxGeometry(0.52, 0.18, 0.18), glowMat);
      head.position.y = 0.28;
      group.add(handle, head);
    }

    // Halo vert/doré au sol + faisceau léger
    const halo = new THREE.Mesh(
      new THREE.CylinderGeometry(0.45, 0.45, 2.2, 12, 1, true),
      new THREE.MeshBasicMaterial({ color: cfg.int, transparent: true, opacity: 0.18, side: THREE.DoubleSide, depthWrite: false })
    );
    halo.position.y = 0.4;
    group.add(halo);
    return group;
  }

  addPickup(id, pos, type) {
    if (this.pickups.has(id)) return;
    const mesh = this._buildPowerupMesh(type);
    mesh.position.set(pos.x, pos.y + 0.85, pos.z);
    this.scene.add(mesh);

    this.pickups.set(id, {
      id,
      type,
      pos: new THREE.Vector3(pos.x, pos.y + 0.85, pos.z),
      mesh,
      bobPhase: Math.random() * Math.PI * 2,
      life: 25.0
    });
  }

  removePickup(id) {
    const pk = this.pickups.get(id);
    if (!pk) return;
    this.scene.remove(pk.mesh);
    this.pickups.delete(id);
  }

  syncPickups(serverPickups) {
    const activeIds = new Set();
    for (const sp of serverPickups) {
      activeIds.add(sp.id);
      if (!this.pickups.has(sp.id)) {
        this.addPickup(sp.id, new THREE.Vector3(sp.x, sp.y, sp.z), sp.type);
      }
    }
    for (const id of this.pickups.keys()) {
      if (!activeIds.has(id)) {
        this.removePickup(id);
      }
    }
  }

  serializePickups() {
    const out = [];
    for (const pk of this.pickups.values()) {
      out.push({
        id: pk.id,
        type: pk.type,
        x: Number(pk.pos.x.toFixed(2)),
        y: Number((pk.pos.y - 0.85).toFixed(2)),
        z: Number(pk.pos.z.toFixed(2))
      });
    }
    return out;
  }

  update(dt, camera, playerPos, playerDowned, onClaimPickup) {
    for (let i = this.tracers.length - 1; i >= 0; i--) {
      const t = this.tracers[i];
      t.life -= dt;
      if (t.life <= 0) {
        this.scene.remove(t.mesh);
        this.tracers.splice(i, 1);
      } else {
        t.mesh.material.opacity = (t.life / t.maxLife) * 0.9;
      }
    }

    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.life -= dt;
      if (p.life <= 0) {
        this.scene.remove(p.mesh);
        this.particles.splice(i, 1);
      } else {
        p.vel.y -= p.gravity * dt;
        p.mesh.position.addScaledVector(p.vel, dt);
        if (p.mesh.position.y < 0.05) {
          p.mesh.position.y = 0.05;
          p.vel.y *= -0.35;
        }
        p.mesh.material.opacity = Math.max(0, p.life / p.maxLife);
      }
    }

    for (let i = this.explosions.length - 1; i >= 0; i--) {
      const e = this.explosions[i];
      e.life -= dt;
      if (e.life <= 0) {
        this.scene.remove(e.sphere);
        this.scene.remove(e.ring);
        this.explosions.splice(i, 1);
      } else {
        const prog = 1 - e.life / e.maxLife;
        e.sphere.scale.setScalar(0.4 + prog * e.radius);
        e.sphere.material.opacity = (1 - prog) * 0.55;
        e.ring.scale.setScalar(0.5 + prog * e.radius * 1.15);
        e.ring.material.opacity = (1 - prog) * 0.85;
      }
    }

    const w = window.innerWidth;
    const h = window.innerHeight;
    const proj = new THREE.Vector3();

    for (let i = this.floatingTexts.length - 1; i >= 0; i--) {
      const f = this.floatingTexts[i];
      f.life -= dt;
      f.worldPos.y += dt * 1.25;
      if (f.life <= 0) {
        f.el.remove();
        this.floatingTexts.splice(i, 1);
        continue;
      }
      proj.copy(f.worldPos).project(camera);
      if (proj.z > 1) {
        f.el.style.display = 'none';
      } else {
        f.el.style.display = 'block';
        f.el.style.left = `${(proj.x * 0.5 + 0.5) * w}px`;
        f.el.style.top = `${(-proj.y * 0.5 + 0.5) * h}px`;
        f.el.style.opacity = String(Math.min(1, (f.life / f.maxLife) * 1.4));
      }
    }

    for (let i = this.pings.length - 1; i >= 0; i--) {
      const pg = this.pings[i];
      pg.life -= dt;
      if (pg.life <= 0) {
        this.scene.remove(pg.group);
        pg.el.remove();
        this.pings.splice(i, 1);
        continue;
      }
      pg.diamond.rotation.y += dt * 2.5;
      proj.copy(pg.pos).project(camera);
      if (proj.z > 1) {
        pg.el.style.display = 'none';
      } else {
        pg.el.style.display = 'block';
        pg.el.style.left = `${(proj.x * 0.5 + 0.5) * w}px`;
        pg.el.style.top = `${(-proj.y * 0.5 + 0.5) * h}px`;
      }
    }

    // Power-Ups BO flottants (clignotent dans les 6 dernières secondes)
    for (const [id, pk] of this.pickups.entries()) {
      pk.life -= dt;
      if (pk.life <= 0) {
        this.scene.remove(pk.mesh);
        this.pickups.delete(id);
        continue;
      }
      pk.bobPhase += dt * 3.0;
      pk.mesh.rotation.y += dt * 2.0;
      pk.mesh.position.y = pk.pos.y + Math.sin(pk.bobPhase) * 0.14;
      pk.mesh.visible = pk.life > 6 ? true : Math.sin(pk.life * 18) > 0;

      if (!playerDowned && playerPos) {
        const dx = playerPos.x - pk.pos.x;
        const dy = (playerPos.y + 0.8) - pk.pos.y;
        const dz = playerPos.z - pk.pos.z;
        const dist = Math.hypot(dx, dy, dz);
        if (dist < 1.65 && onClaimPickup) {
          onClaimPickup(pk);
        }
      }
    }
  }
}
