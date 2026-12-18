import * as THREE from 'three';
import { POWERUPS } from './config.js';
import { TextureFactory } from './textures.js';
import { buildSeveredLimbMesh } from './models-enemies.js';

const MAX_PARTICLES = 650;
const MAX_MEAT_GIBS = 160;
const MAX_BONE_GIBS = 110;
const MAX_BLOOD_POOLS = 180;
const MAX_DECALS = 48;
const MAX_SEVERED_LIMBS = 20;
const MAX_TRACERS = 24;
const MAX_EXPLOSIONS = 10;
const MAX_SHOCKWAVES = 10;
const MAX_FLOAT_TEXTS = 24;

const _up = new THREE.Vector3(0, 1, 0);
const _zAxis = new THREE.Vector3(0, 0, 1);
const _yAxis = new THREE.Vector3(0, 1, 0);
const _pos = new THREE.Vector3();
const _quat = new THREE.Quaternion();
const _twistQuat = new THREE.Quaternion();
const _euler = new THREE.Euler();
const _scale = new THREE.Vector3();
const _mat4 = new THREE.Matrix4();
const _color = new THREE.Color();
const _dir = new THREE.Vector3();

const UNIT_CYL_GEO = new THREE.CylinderGeometry(1, 1, 1, 6, 1, true);
const SHARED_PARTICLE_GEO = new THREE.BoxGeometry(0.08, 0.08, 0.08);
const SHARED_SPHERE_GEO = new THREE.SphereGeometry(1, 14, 10);
const SHARED_RING_GEO = new THREE.RingGeometry(0.7, 1.0, 28);
const SHARED_DECAL_GEO = new THREE.CircleGeometry(1, 10);
const SHARED_POOL_GEO = new THREE.PlaneGeometry(1, 1);

function createOrganicMeatGeo() {
  const geo = new THREE.DodecahedronGeometry(0.115, 0);
  geo.scale(1.18, 0.84, 1.38);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const jitter = 0.82 + ((Math.sin(i * 1.9 + 0.4) * 0.5 + 0.5) * 0.36);
    pos.setXYZ(i, pos.getX(i) * jitter, pos.getY(i) * (0.85 + Math.cos(i * 2.3) * 0.2), pos.getZ(i) * jitter);
  }
  geo.computeVertexNormals();
  return geo;
}

function createBoneShardGeo() {
  const geo = new THREE.CylinderGeometry(0.018, 0.036, 0.24, 6);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    pos.setX(i, pos.getX(i) + Math.sin(i * 2.1) * 0.008);
    pos.setZ(i, pos.getZ(i) + Math.cos(i * 1.7) * 0.008);
  }
  geo.computeVertexNormals();
  return geo;
}

const SHARED_MEAT_GEO = createOrganicMeatGeo();
const SHARED_BONE_GEO = createBoneShardGeo();
const MEAT_PALETTE = [0x58050b, 0x7f0912, 0x990f1b, 0x6b0710];
const BONE_PALETTE = [0xe5dec9, 0xd6c7b2, 0xc98a8a, 0xd9b8b4];
const BLOOD_PALETTE = [0x6e060e, 0x8f0b16, 0x520409, 0xb0101e];

export class FXManager {
  constructor(scene, overlayContainer) {
    this.scene = scene;
    this.overlayContainer = overlayContainer;
    this.goreLevel = 'extreme';

    // Pools zéro-allocation pour tracés, explosions, ondes, pings et pickups
    this.tracers = [];
    this.tracerPool = [];
    this.explosions = [];
    this.explosionPool = [];
    this.shockwaves = [];
    this.shockwavePool = [];
    this.lightningArcs = [];
    this.pings = [];
    this.pickups = new Map();

    // Pools InstancedMesh haute performance
    this.particles = [];
    this.particleWriteCursor = 0;
    this.particlesMesh = this._makeInstanced(
      SHARED_PARTICLE_GEO,
      new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.94 }),
      MAX_PARTICLES
    );

    this.meatGibs = [];
    this.meatCursor = 0;
    this.meatMesh = this._makeInstanced(
      SHARED_MEAT_GEO,
      new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.2, metalness: 0.08 }),
      MAX_MEAT_GIBS
    );

    this.boneGibs = [];
    this.boneCursor = 0;
    this.boneMesh = this._makeInstanced(
      SHARED_BONE_GEO,
      new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.45, metalness: 0.06 }),
      MAX_BONE_GIBS
    );

    this.bloodPools = [];
    this.bloodPoolCursor = 0;
    this.bloodPoolsMesh = this._makeInstanced(
      SHARED_POOL_GEO,
      new THREE.MeshStandardMaterial({
        map: TextureFactory.createBloodSplatterTexture(),
        color: 0xffffff,
        transparent: true,
        alphaTest: 0.04,
        opacity: 0.94,
        roughness: 0.14,
        metalness: 0.08,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -2
      }),
      MAX_BLOOD_POOLS,
      false
    );

    this.decals = [];
    this.decalCursor = 0;
    this.decalsMesh = this._makeInstanced(
      SHARED_DECAL_GEO,
      new THREE.MeshBasicMaterial({
        color: 0x0c1018,
        transparent: true,
        opacity: 0.72,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -1
      }),
      MAX_DECALS,
      false
    );

    this.severedLimbs = [];
    this.limbMeshPool = new Map();

    // Pool DOM pour textes flottants
    this.floatingTexts = [];
    this.floatDomPool = [];
    this._initFloatingPool();
  }

  _makeInstanced(geo, mat, maxCount, useColor = true) {
    const inst = new THREE.InstancedMesh(geo, mat, maxCount);
    inst.frustumCulled = false;
    inst.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    if (useColor) {
      inst.count = 1;
      inst.setColorAt(0, _color.setHex(0xffffff));
    }
    inst.count = 0;
    inst.visible = false;
    this.scene.add(inst);
    return inst;
  }

  _initFloatingPool() {
    if (!this.overlayContainer) return;
    for (let i = 0; i < MAX_FLOAT_TEXTS; i++) {
      const el = document.createElement('div');
      el.className = 'dmg-float';
      el.style.display = 'none';
      this.overlayContainer.appendChild(el);
      this.floatDomPool.push(el);
    }
  }

  setGoreLevel(level) {
    this.goreLevel = level || 'extreme';
    if (this.goreLevel === 'off') {
      this._clearGoreOnly();
    }
  }

  _clearGoreOnly() {
    this.meatGibs.length = 0;
    this.meatMesh.count = 0;
    this.meatMesh.visible = false;

    this.boneGibs.length = 0;
    this.boneMesh.count = 0;
    this.boneMesh.visible = false;

    this.bloodPools.length = 0;
    this.bloodPoolsMesh.count = 0;
    this.bloodPoolsMesh.visible = false;

    for (let i = 0; i < this.severedLimbs.length; i++) {
      this._releaseLimb(this.severedLimbs[i]);
    }
    this.severedLimbs.length = 0;
  }

  clear() {
    for (let i = 0; i < this.tracers.length; i++) {
      const t = this.tracers[i];
      t.mesh.visible = false;
      this.tracerPool.push(t.mesh);
    }
    this.tracers.length = 0;

    this.particles.length = 0;
    this.particlesMesh.count = 0;
    this.particlesMesh.visible = false;

    this.decals.length = 0;
    this.decalsMesh.count = 0;
    this.decalsMesh.visible = false;

    this._clearGoreOnly();

    for (let i = 0; i < this.explosions.length; i++) {
      const e = this.explosions[i];
      e.sphere.visible = false;
      e.ring.visible = false;
      this.explosionPool.push(e);
    }
    this.explosions.length = 0;

    for (let i = 0; i < this.shockwaves.length; i++) {
      const sw = this.shockwaves[i];
      sw.ring.visible = false;
      this.shockwavePool.push(sw.ring);
    }
    this.shockwaves.length = 0;

    for (const l of this.lightningArcs) {
      this.scene.remove(l.line);
      l.line.geometry.dispose();
    }
    this.lightningArcs.length = 0;

    for (const f of this.floatingTexts) {
      f.el.style.display = 'none';
      this.floatDomPool.push(f.el);
    }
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

  _pushParticle(x, y, z, vx, vy, vz, colorHex, scaleVal = 1.0, life = 0.45, gravity = 15) {
    const slot = {
      x, y, z,
      vx, vy, vz,
      colorHex,
      scale: scaleVal,
      life,
      maxLife: life,
      gravity
    };
    if (this.particles.length < MAX_PARTICLES) {
      this.particles.push(slot);
    } else {
      this.particles[this.particleWriteCursor] = slot;
      this.particleWriteCursor = (this.particleWriteCursor + 1) % MAX_PARTICLES;
    }
  }

  _pushMeatGib(x, y, z, vx, vy, vz, scaleVal = 1.0) {
    const slot = {
      x, y, z,
      vx, vy, vz,
      rx: Math.random() * 6.28,
      ry: Math.random() * 6.28,
      rz: Math.random() * 6.28,
      vrx: (Math.random() - 0.5) * 14,
      vry: (Math.random() - 0.5) * 14,
      vrz: (Math.random() - 0.5) * 14,
      colorHex: MEAT_PALETTE[Math.floor(Math.random() * MEAT_PALETTE.length)],
      scale: scaleVal,
      life: 4.5 + Math.random() * 1.5,
      maxLife: 6.0,
      bounced: false
    };
    if (this.meatGibs.length < MAX_MEAT_GIBS) {
      this.meatGibs.push(slot);
    } else {
      this.meatGibs[this.meatCursor] = slot;
      this.meatCursor = (this.meatCursor + 1) % MAX_MEAT_GIBS;
    }
  }

  _pushBoneGib(x, y, z, vx, vy, vz, scaleVal = 1.0) {
    const slot = {
      x, y, z,
      vx, vy, vz,
      rx: Math.random() * 6.28,
      ry: Math.random() * 6.28,
      rz: Math.random() * 6.28,
      vrx: (Math.random() - 0.5) * 16,
      vry: (Math.random() - 0.5) * 16,
      vrz: (Math.random() - 0.5) * 16,
      colorHex: BONE_PALETTE[Math.floor(Math.random() * BONE_PALETTE.length)],
      scale: scaleVal,
      life: 5.0 + Math.random() * 1.5,
      maxLife: 6.5,
      bounced: false
    };
    if (this.boneGibs.length < MAX_BONE_GIBS) {
      this.boneGibs.push(slot);
    } else {
      this.boneGibs[this.boneCursor] = slot;
      this.boneCursor = (this.boneCursor + 1) % MAX_BONE_GIBS;
    }
  }

  spawnBloodSpray(pos, dir = null, count = 10, speed = 7.5) {
    if (this.goreLevel === 'off') return;
    const baseCount = this.goreLevel === 'moderate' ? Math.max(2, Math.round(count * 0.45)) : count;
    const dx = dir ? dir.x : 0;
    const dy = dir ? dir.y : 0.45;
    const dz = dir ? dir.z : 0;

    for (let i = 0; i < baseCount; i++) {
      const col = BLOOD_PALETTE[i % BLOOD_PALETTE.length];
      const sp = speed * (0.45 + Math.random() * 0.85);
      const vx = dx * sp + (Math.random() - 0.5) * sp * 0.95;
      const vy = dy * sp * 0.5 + 1.6 + Math.random() * (sp * 0.65);
      const vz = dz * sp + (Math.random() - 0.5) * sp * 0.95;
      this._pushParticle(pos.x, pos.y, pos.z, vx, vy, vz, col, 0.8 + Math.random() * 1.15, 0.38 + Math.random() * 0.25, 17);
    }
  }

  spawnBloodPool(pos, normal = null, size = 0.78) {
    if (this.goreLevel === 'off') return;
    const nx = normal ? normal.x : 0;
    const ny = normal ? normal.y : 1;
    const nz = normal ? normal.z : 0;
    const slot = {
      x: pos.x + nx * 0.025,
      y: pos.y + (ny > 0.5 ? 0.022 + Math.random() * 0.008 : nx === 0 && nz === 0 ? 0.025 : ny * 0.025),
      z: pos.z + nz * 0.025,
      nx, ny, nz,
      rot: Math.random() * Math.PI * 2,
      targetSize: size,
      life: 16.0,
      maxLife: 16.0
    };
    if (this.bloodPools.length < MAX_BLOOD_POOLS) {
      this.bloodPools.push(slot);
    } else {
      this.bloodPools[this.bloodPoolCursor] = slot;
      this.bloodPoolCursor = (this.bloodPoolCursor + 1) % MAX_BLOOD_POOLS;
    }
  }

  spawnHeadExplosion(pos, _floorY = 0, hitDir = null, zombieType = 'walker') {
    if (this.goreLevel !== 'extreme') {
      this.spawnBloodSpray(pos, _up, 12, 8.5);
      return;
    }
    const bx = hitDir ? hitDir.x * 2.5 : 0;
    const bz = hitDir ? hitDir.z * 2.5 : 0;

    // Geyser artériel + gerbe sanglante
    this.spawnBloodSpray(pos, _up, 26, 9.5);

    // Morceaux de matière cervicale / crânienne & esquilles d'os
    for (let i = 0; i < 6; i++) {
      this._pushMeatGib(
        pos.x, pos.y, pos.z,
        bx + (Math.random() - 0.5) * 6.5,
        2.8 + Math.random() * 4.5,
        bz + (Math.random() - 0.5) * 6.5,
        0.75 + Math.random() * 0.55
      );
    }
    for (let i = 0; i < 5; i++) {
      this._pushBoneGib(
        pos.x, pos.y, pos.z,
        bx + (Math.random() - 0.5) * 7.5,
        3.2 + Math.random() * 5.0,
        bz + (Math.random() - 0.5) * 7.5,
        0.7 + Math.random() * 0.4
      );
    }

    // Crâne tranché expulsé en rotation si coup tranchant ou projectile
    if (Math.random() < 0.7) {
      this._spawnSeveredLimb('head', pos, hitDir, zombieType, 6.2);
    }
  }

  spawnLimbDismember(limbKind, pos, floorY = 0, hitDir = null, zombieType = 'walker') {
    if (this.goreLevel !== 'extreme') {
      this.spawnBloodSpray(pos, hitDir, 10, 7.0);
      return;
    }
    this.spawnBloodSpray(pos, hitDir, 18, 8.5);

    for (let i = 0; i < 4; i++) {
      this._pushMeatGib(
        pos.x, pos.y, pos.z,
        (Math.random() - 0.5) * 5.5,
        2.2 + Math.random() * 3.8,
        (Math.random() - 0.5) * 5.5,
        0.7 + Math.random() * 0.45
      );
    }
    for (let i = 0; i < 2; i++) {
      this._pushBoneGib(
        pos.x, pos.y, pos.z,
        (Math.random() - 0.5) * 5.5,
        2.4 + Math.random() * 3.8,
        (Math.random() - 0.5) * 5.5,
        0.75 + Math.random() * 0.35
      );
    }

    _pos.set(pos.x, floorY, pos.z);
    this.spawnBloodPool(_pos, null, 0.85 + Math.random() * 0.35);
    this._spawnSeveredLimb(limbKind, pos, hitDir, zombieType, 5.2);
  }

  spawnFullGibExplosion(pos, floorY = 0, zombieType = 'walker', enemyCfg = null, hitDir = null) {
    if (this.goreLevel !== 'extreme') {
      _pos.set(pos.x, floorY + 0.9, pos.z);
      this.spawnExplosion(_pos, 1.5, 0x990f1b);
      return;
    }
    const cx = pos.x;
    const cy = pos.y + (enemyCfg?.height || 1.8) * 0.5;
    const cz = pos.z;
    const bx = hitDir ? hitDir.x * 3.2 : 0;
    const bz = hitDir ? hitDir.z * 3.2 : 0;

    _pos.set(cx, cy, cz);
    this.spawnBloodSpray(_pos, _up, 38, 10.5);

    const meatCount = enemyCfg?.isDog ? 9 : 14;
    for (let i = 0; i < meatCount; i++) {
      this._pushMeatGib(
        cx + (Math.random() - 0.5) * 0.4,
        cy + (Math.random() - 0.5) * 0.5,
        cz + (Math.random() - 0.5) * 0.4,
        bx + (Math.random() - 0.5) * 9.5,
        3.0 + Math.random() * 6.5,
        bz + (Math.random() - 0.5) * 9.5,
        0.85 + Math.random() * 0.85
      );
    }

    const boneCount = enemyCfg?.isDog ? 5 : 8;
    for (let i = 0; i < boneCount; i++) {
      this._pushBoneGib(
        cx + (Math.random() - 0.5) * 0.4,
        cy + (Math.random() - 0.5) * 0.5,
        cz + (Math.random() - 0.5) * 0.4,
        bx + (Math.random() - 0.5) * 10.5,
        3.5 + Math.random() * 6.8,
        bz + (Math.random() - 0.5) * 10.5,
        0.85 + Math.random() * 0.55
      );
    }

    // Projeter les membres physiques dans la déflagration
    if (!enemyCfg?.isDog) {
      _pos.set(cx, cy + 0.45, cz);
      this._spawnSeveredLimb('head', _pos, hitDir, zombieType, 6.8);
      _pos.set(cx - 0.25, cy + 0.15, cz);
      this._spawnSeveredLimb('arm', _pos, hitDir, zombieType, 6.4);
      _pos.set(cx + 0.25, cy - 0.2, cz);
      this._spawnSeveredLimb('leg', _pos, hitDir, zombieType, 5.8);
    } else {
      _pos.set(cx, cy + 0.2, cz);
      this._spawnSeveredLimb('head', _pos, hitDir, zombieType, 6.4);
    }

    // Multiples flaques sanglantes larges au sol
    for (let p = 0; p < 3; p++) {
      _pos.set(cx + (Math.random() - 0.5) * 1.4, floorY, cz + (Math.random() - 0.5) * 1.4);
      this.spawnBloodPool(_pos, null, 1.15 + Math.random() * 0.65);
    }
  }

  _acquireLimb(kind, zombieType) {
    const key = `${kind}:${zombieType}`;
    let pool = this.limbMeshPool.get(key);
    if (!pool) {
      pool = [];
      this.limbMeshPool.set(key, pool);
    }
    if (pool.length > 0) {
      const mesh = pool.pop();
      mesh.visible = true;
      return { mesh, poolKey: key };
    }
    const mesh = buildSeveredLimbMesh(kind, zombieType);
    this.scene.add(mesh);
    return { mesh, poolKey: key };
  }

  _releaseLimb(item) {
    item.mesh.visible = false;
    const pool = this.limbMeshPool.get(item.poolKey);
    if (pool) pool.push(item.mesh);
  }

  _spawnSeveredLimb(kind, pos, hitDir = null, zombieType = 'walker', speed = 5.5) {
    if (this.severedLimbs.length >= MAX_SEVERED_LIMBS) {
      const oldest = this.severedLimbs.shift();
      this._releaseLimb(oldest);
    }
    const { mesh, poolKey } = this._acquireLimb(kind, zombieType);
    mesh.position.copy(pos);
    mesh.rotation.set(Math.random() * 3, Math.random() * 3, Math.random() * 3);

    const bx = hitDir ? hitDir.x * speed * 0.65 : 0;
    const bz = hitDir ? hitDir.z * speed * 0.65 : 0;

    this.severedLimbs.push({
      mesh,
      poolKey,
      vx: bx + (Math.random() - 0.5) * speed,
      vy: 2.6 + Math.random() * 3.4,
      vz: bz + (Math.random() - 0.5) * speed,
      vrx: (Math.random() - 0.5) * 11,
      vry: (Math.random() - 0.5) * 11,
      vrz: (Math.random() - 0.5) * 11,
      life: 7.0,
      maxLife: 7.0,
      bounced: false
    });
  }

  spawnTracer(start, end, color = 0x00f0ff, radius = 0.025, duration = 0.09) {
    _dir.subVectors(end, start);
    const len = _dir.length();
    if (len < 0.05) return;

    let mesh;
    if (this.tracerPool.length > 0) {
      mesh = this.tracerPool.pop();
      mesh.material.color.setHex(color);
      mesh.material.opacity = 0.9;
      mesh.visible = true;
    } else {
      if (this.tracers.length >= MAX_TRACERS) {
        const oldest = this.tracers.shift();
        mesh = oldest.mesh;
        mesh.material.color.setHex(color);
        mesh.material.opacity = 0.9;
      } else {
        const mat = new THREE.MeshBasicMaterial({
          color,
          transparent: true,
          opacity: 0.9,
          depthWrite: false
        });
        mesh = new THREE.Mesh(UNIT_CYL_GEO, mat);
        this.scene.add(mesh);
      }
    }

    mesh.position.copy(start).addScaledVector(_dir, 0.5);
    mesh.quaternion.setFromUnitVectors(_yAxis, _dir.multiplyScalar(1 / len));
    mesh.scale.set(radius, len, radius);
    this.tracers.push({ mesh, life: duration, maxLife: duration });
  }

  spawnImpact(pos, normal = null, color = 0xffcc44, count = 6) {
    const nx = normal ? normal.x : 0;
    const ny = normal ? normal.y : 0;
    const nz = normal ? normal.z : 0;
    for (let i = 0; i < count; i++) {
      this._pushParticle(
        pos.x, pos.y, pos.z,
        (Math.random() - 0.5) * 8 + nx * 4.5,
        Math.random() * 5 + 1 + ny * 4.5,
        (Math.random() - 0.5) * 8 + nz * 4.5,
        color,
        1.0,
        0.35 + Math.random() * 0.2,
        15
      );
    }
  }

  spawnExplosion(pos, radius = 6.5, color = 0xff6600) {
    let slot;
    if (this.explosionPool.length > 0) {
      slot = this.explosionPool.pop();
      slot.sphere.material.color.setHex(color);
      slot.sphere.material.opacity = 0.65;
      slot.ring.material.opacity = 0.85;
      slot.sphere.visible = true;
      slot.ring.visible = true;
    } else if (this.explosions.length >= MAX_EXPLOSIONS) {
      slot = this.explosions.shift();
      slot.sphere.material.color.setHex(color);
      slot.sphere.material.opacity = 0.65;
      slot.ring.material.opacity = 0.85;
    } else {
      const sphereMat = new THREE.MeshBasicMaterial({
        color,
        transparent: true,
        opacity: 0.65,
        depthWrite: false
      });
      const sphere = new THREE.Mesh(SHARED_SPHERE_GEO, sphereMat);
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
      this.scene.add(ring);
      slot = { sphere, ring, radius, life: 0.42, maxLife: 0.42 };
    }

    slot.sphere.position.copy(pos);
    slot.sphere.scale.setScalar(0.4);
    slot.ring.position.set(pos.x, Math.max(0.06, pos.y), pos.z);
    slot.ring.scale.setScalar(0.5);
    slot.radius = radius;
    slot.life = 0.42;
    slot.maxLife = 0.42;
    this.explosions.push(slot);
    this.spawnImpact(pos, _up, color, 12);
  }

  spawnToxicCloud(pos, radius = 3.6) {
    _pos.set(pos.x, pos.y + 0.7, pos.z);
    this.spawnExplosion(_pos, radius, 0x33ff55);
  }

  spawnLightningArc(start, end, color = 0x00f0ff, duration = 0.16) {
    const segs = 6;
    const pts = [];
    for (let i = 0; i <= segs; i++) {
      const p = new THREE.Vector3().lerpVectors(start, end, i / segs);
      if (i > 0 && i < segs) {
        p.x += (Math.random() - 0.5) * 0.65;
        p.y += (Math.random() - 0.5) * 0.65;
        p.z += (Math.random() - 0.5) * 0.65;
      }
      pts.push(p);
    }
    const geo = new THREE.BufferGeometry().setFromPoints(pts);
    const mat = new THREE.LineBasicMaterial({ color, transparent: true, opacity: 1.0 });
    const line = new THREE.Line(geo, mat);
    this.scene.add(line);
    this.lightningArcs.push({ line, life: duration, maxLife: duration });
  }

  spawnShockwaveRing(pos, radius = 5.0, color = 0x00f0ff, duration = 0.38) {
    let ring;
    if (this.shockwavePool.length > 0) {
      ring = this.shockwavePool.pop();
      ring.material.color.setHex(color);
      ring.material.opacity = 0.9;
      ring.visible = true;
    } else if (this.shockwaves.length >= MAX_SHOCKWAVES) {
      const oldest = this.shockwaves.shift();
      ring = oldest.ring;
      ring.material.color.setHex(color);
      ring.material.opacity = 0.9;
    } else {
      const mat = new THREE.MeshBasicMaterial({
        color,
        transparent: true,
        opacity: 0.9,
        side: THREE.DoubleSide,
        depthWrite: false
      });
      ring = new THREE.Mesh(SHARED_RING_GEO, mat);
      ring.rotation.x = -Math.PI / 2;
      this.scene.add(ring);
    }
    ring.position.set(pos.x, Math.max(0.06, pos.y + 0.06), pos.z);
    ring.scale.setScalar(0.4);
    this.shockwaves.push({ ring, radius, life: duration, maxLife: duration });
  }

  spawnImpactDecal(pos, normal = _up, _color = 0x0c1018, size = 0.24) {
    const n = normal || _up;
    const len = Math.hypot(n.x, n.y, n.z) || 1;
    const nx = n.x / len;
    const ny = n.y / len;
    const nz = n.z / len;
    const slot = {
      x: pos.x + nx * 0.025,
      y: pos.y + ny * 0.025,
      z: pos.z + nz * 0.025,
      nx, ny, nz,
      size,
      life: 8.0,
      maxLife: 8.0
    };
    if (this.decals.length < MAX_DECALS) {
      this.decals.push(slot);
    } else {
      this.decals[this.decalCursor] = slot;
      this.decalCursor = (this.decalCursor + 1) % MAX_DECALS;
    }
  }

  spawnFloatingText(worldPos, text, color = '#ffffff', isHeadshot = false) {
    if (!this.overlayContainer) return;
    let el;
    if (this.floatDomPool.length > 0) {
      el = this.floatDomPool.pop();
    } else if (this.floatingTexts.length > 0) {
      const oldest = this.floatingTexts.shift();
      el = oldest.el;
    } else {
      return;
    }
    el.className = isHeadshot ? 'dmg-float dmg-head' : 'dmg-float';
    el.textContent = text;
    el.style.color = color;
    el.style.opacity = '1';
    el.style.display = 'block';

    this.floatingTexts.push({
      el,
      worldPos: worldPos.clone().add(_pos.set((Math.random() - 0.5) * 0.4, 0.3, (Math.random() - 0.5) * 0.4)),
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
      pos: pos.clone().add(_pos.set(0, 2.2, 0)),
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
    } else if (type === 'fire_sale') {
      const tag = new THREE.Mesh(new THREE.OctahedronGeometry(0.4, 0), glowMat);
      const ring = new THREE.Mesh(new THREE.TorusGeometry(0.42, 0.05, 6, 16), glowMat);
      group.add(tag, ring);
    } else {
      const handle = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 0.72, 8), glowMat);
      const head = new THREE.Mesh(new THREE.BoxGeometry(0.52, 0.18, 0.18), glowMat);
      head.position.y = 0.28;
      group.add(handle, head);
    }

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
        _pos.set(sp.x, sp.y, sp.z);
        this.addPickup(sp.id, _pos, sp.type);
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

  update(dt, camera, playerPos, playerDowned, onClaimPickup, map = null) {
    for (let i = this.tracers.length - 1; i >= 0; i--) {
      const t = this.tracers[i];
      t.life -= dt;
      if (t.life <= 0) {
        t.mesh.visible = false;
        this.tracerPool.push(t.mesh);
        this.tracers[i] = this.tracers[this.tracers.length - 1];
        this.tracers.pop();
      } else {
        t.mesh.material.opacity = (t.life / t.maxLife) * 0.9;
      }
    }

    // Particules & gouttelettes de sang (InstancedMesh)
    if (this.particles.length > 0) {
      for (let i = this.particles.length - 1; i >= 0; i--) {
        const p = this.particles[i];
        p.life -= dt;
        if (p.life <= 0) {
          this.particles[i] = this.particles[this.particles.length - 1];
          this.particles.pop();
          continue;
        }
        p.vy -= p.gravity * dt;
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.z += p.vz * dt;
        if (p.y < 0.05) {
          p.y = 0.05;
          p.vy *= -0.32;
          p.vx *= 0.65;
          p.vz *= 0.65;
        }
        const s = p.scale * Math.min(1, (p.life / p.maxLife) * 1.4);
        _pos.set(p.x, p.y, p.z);
        _quat.identity();
        _scale.set(s, s, s);
        _mat4.compose(_pos, _quat, _scale);
        this.particlesMesh.setMatrixAt(i, _mat4);
        this.particlesMesh.setColorAt(i, _color.setHex(p.colorHex));
      }
      this.particlesMesh.count = this.particles.length;
      this.particlesMesh.visible = this.particles.length > 0;
      if (this.particles.length > 0) {
        this.particlesMesh.instanceMatrix.needsUpdate = true;
        if (this.particlesMesh.instanceColor) this.particlesMesh.instanceColor.needsUpdate = true;
      }
    } else if (this.particlesMesh.visible) {
      this.particlesMesh.count = 0;
      this.particlesMesh.visible = false;
    }

    // Viscères & lambeaux de chair 3D (InstancedMesh)
    if (this.meatGibs.length > 0) {
      for (let i = this.meatGibs.length - 1; i >= 0; i--) {
        const m = this.meatGibs[i];
        m.life -= dt;
        if (m.life <= 0) {
          this.meatGibs[i] = this.meatGibs[this.meatGibs.length - 1];
          this.meatGibs.pop();
          continue;
        }
        const floorY = map ? map.getFloorHeight(m.x, m.z, m.y) + 0.065 : 0.065;
        if (m.y > floorY + 0.005 || m.vy > 0) {
          m.vy -= 18.0 * dt;
          m.x += m.vx * dt;
          m.y += m.vy * dt;
          m.z += m.vz * dt;
          m.rx += m.vrx * dt;
          m.ry += m.vry * dt;
          m.rz += m.vrz * dt;
          if (m.y <= floorY) {
            m.y = floorY;
            if (!m.bounced) {
              m.bounced = true;
              _pos.set(m.x, floorY - 0.065, m.z);
              this.spawnBloodPool(_pos, null, 0.45 + Math.random() * 0.25);
            }
            m.vy = Math.abs(m.vy) > 1.8 ? -m.vy * 0.28 : 0;
            m.vx *= 0.48;
            m.vz *= 0.48;
            m.vrx *= 0.35;
            m.vry *= 0.35;
            m.vrz *= 0.35;
          }
        }
        const fade = m.life < 0.7 ? Math.max(0.01, m.life / 0.7) : 1.0;
        const s = m.scale * fade;
        _pos.set(m.x, m.y, m.z);
        _euler.set(m.rx, m.ry, m.rz);
        _quat.setFromEuler(_euler);
        _scale.set(s, s, s);
        _mat4.compose(_pos, _quat, _scale);
        this.meatMesh.setMatrixAt(i, _mat4);
        this.meatMesh.setColorAt(i, _color.setHex(m.colorHex));
      }
      this.meatMesh.count = this.meatGibs.length;
      this.meatMesh.visible = this.meatGibs.length > 0;
      if (this.meatGibs.length > 0) {
        this.meatMesh.instanceMatrix.needsUpdate = true;
        if (this.meatMesh.instanceColor) this.meatMesh.instanceColor.needsUpdate = true;
      }
    } else if (this.meatMesh.visible) {
      this.meatMesh.count = 0;
      this.meatMesh.visible = false;
    }

    // Esquilles osseuses 3D (InstancedMesh)
    if (this.boneGibs.length > 0) {
      for (let i = this.boneGibs.length - 1; i >= 0; i--) {
        const b = this.boneGibs[i];
        b.life -= dt;
        if (b.life <= 0) {
          this.boneGibs[i] = this.boneGibs[this.boneGibs.length - 1];
          this.boneGibs.pop();
          continue;
        }
        const floorY = map ? map.getFloorHeight(b.x, b.z, b.y) + 0.045 : 0.045;
        if (b.y > floorY + 0.005 || b.vy > 0) {
          b.vy -= 18.0 * dt;
          b.x += b.vx * dt;
          b.y += b.vy * dt;
          b.z += b.vz * dt;
          b.rx += b.vrx * dt;
          b.ry += b.vry * dt;
          b.rz += b.vrz * dt;
          if (b.y <= floorY) {
            b.y = floorY;
            b.vy = Math.abs(b.vy) > 1.8 ? -b.vy * 0.34 : 0;
            b.vx *= 0.54;
            b.vz *= 0.54;
            b.vrx *= 0.4;
            b.vry *= 0.4;
            b.vrz *= 0.4;
          }
        }
        const fade = b.life < 0.7 ? Math.max(0.01, b.life / 0.7) : 1.0;
        const s = b.scale * fade;
        _pos.set(b.x, b.y, b.z);
        _euler.set(b.rx, b.ry, b.rz);
        _quat.setFromEuler(_euler);
        _scale.set(s, s, s);
        _mat4.compose(_pos, _quat, _scale);
        this.boneMesh.setMatrixAt(i, _mat4);
        this.boneMesh.setColorAt(i, _color.setHex(b.colorHex));
      }
      this.boneMesh.count = this.boneGibs.length;
      this.boneMesh.visible = this.boneGibs.length > 0;
      if (this.boneGibs.length > 0) {
        this.boneMesh.instanceMatrix.needsUpdate = true;
        if (this.boneMesh.instanceColor) this.boneMesh.instanceColor.needsUpdate = true;
      }
    } else if (this.boneMesh.visible) {
      this.boneMesh.count = 0;
      this.boneMesh.visible = false;
    }

    // Membres coupés physiques 3D
    for (let i = this.severedLimbs.length - 1; i >= 0; i--) {
      const lb = this.severedLimbs[i];
      lb.life -= dt;
      if (lb.life <= 0) {
        this._releaseLimb(lb);
        this.severedLimbs[i] = this.severedLimbs[this.severedLimbs.length - 1];
        this.severedLimbs.pop();
        continue;
      }
      const floorY = map ? map.getFloorHeight(lb.mesh.position.x, lb.mesh.position.z, lb.mesh.position.y) + 0.11 : 0.11;
      if (lb.mesh.position.y > floorY + 0.005 || lb.vy > 0) {
        lb.vy -= 18.0 * dt;
        lb.mesh.position.x += lb.vx * dt;
        lb.mesh.position.y += lb.vy * dt;
        lb.mesh.position.z += lb.vz * dt;
        lb.mesh.rotation.x += lb.vrx * dt;
        lb.mesh.rotation.y += lb.vry * dt;
        lb.mesh.rotation.z += lb.vrz * dt;
        if (lb.mesh.position.y <= floorY) {
          lb.mesh.position.y = floorY;
          if (!lb.bounced) {
            lb.bounced = true;
            _pos.set(lb.mesh.position.x, floorY - 0.11, lb.mesh.position.z);
            this.spawnBloodPool(_pos, null, 0.78);
          }
          lb.vy = Math.abs(lb.vy) > 1.8 ? -lb.vy * 0.25 : 0;
          lb.vx *= 0.42;
          lb.vz *= 0.42;
          lb.vrx *= 0.3;
          lb.vry *= 0.3;
          lb.vrz *= 0.3;
        }
      } else if (lb.life < 0.6) {
        lb.mesh.position.y -= dt * 0.45;
      }
    }

    // Flaques de sang persistantes (InstancedMesh)
    if (this.bloodPools.length > 0) {
      for (let i = this.bloodPools.length - 1; i >= 0; i--) {
        const bp = this.bloodPools[i];
        bp.life -= dt;
        if (bp.life <= 0) {
          this.bloodPools[i] = this.bloodPools[this.bloodPools.length - 1];
          this.bloodPools.pop();
          continue;
        }
        const age = bp.maxLife - bp.life;
        const spreadT = Math.min(1, age / 0.22);
        const fadeOut = bp.life < 1.8 ? Math.max(0.01, bp.life / 1.8) : 1.0;
        const sz = bp.targetSize * (0.55 + 0.45 * spreadT) * fadeOut;

        _dir.set(bp.nx, bp.ny, bp.nz);
        _quat.setFromUnitVectors(_zAxis, _dir);
        _twistQuat.setFromAxisAngle(_zAxis, bp.rot);
        _quat.multiply(_twistQuat);
        _pos.set(bp.x, bp.y, bp.z);
        _scale.set(sz, sz, 1);
        _mat4.compose(_pos, _quat, _scale);
        this.bloodPoolsMesh.setMatrixAt(i, _mat4);
      }
      this.bloodPoolsMesh.count = this.bloodPools.length;
      this.bloodPoolsMesh.visible = this.bloodPools.length > 0;
      if (this.bloodPools.length > 0) {
        this.bloodPoolsMesh.instanceMatrix.needsUpdate = true;
      }
    } else if (this.bloodPoolsMesh.visible) {
      this.bloodPoolsMesh.count = 0;
      this.bloodPoolsMesh.visible = false;
    }

    // Impacts muraux (InstancedMesh)
    if (this.decals.length > 0) {
      for (let i = this.decals.length - 1; i >= 0; i--) {
        const dc = this.decals[i];
        dc.life -= dt;
        if (dc.life <= 0) {
          this.decals[i] = this.decals[this.decals.length - 1];
          this.decals.pop();
          continue;
        }
        const s = dc.size * (dc.life < 1.6 ? Math.max(0.01, dc.life / 1.6) : 1.0);
        _dir.set(dc.nx, dc.ny, dc.nz);
        _quat.setFromUnitVectors(_zAxis, _dir);
        _pos.set(dc.x, dc.y, dc.z);
        _scale.set(s, s, 1);
        _mat4.compose(_pos, _quat, _scale);
        this.decalsMesh.setMatrixAt(i, _mat4);
      }
      this.decalsMesh.count = this.decals.length;
      this.decalsMesh.visible = this.decals.length > 0;
      if (this.decals.length > 0) {
        this.decalsMesh.instanceMatrix.needsUpdate = true;
      }
    } else if (this.decalsMesh.visible) {
      this.decalsMesh.count = 0;
      this.decalsMesh.visible = false;
    }

    for (let i = this.explosions.length - 1; i >= 0; i--) {
      const e = this.explosions[i];
      e.life -= dt;
      if (e.life <= 0) {
        e.sphere.visible = false;
        e.ring.visible = false;
        this.explosionPool.push(e);
        this.explosions[i] = this.explosions[this.explosions.length - 1];
        this.explosions.pop();
      } else {
        const prog = 1 - e.life / e.maxLife;
        e.sphere.scale.setScalar(0.4 + prog * e.radius);
        e.sphere.material.opacity = (1 - prog) * 0.55;
        e.ring.scale.setScalar(0.5 + prog * e.radius * 1.15);
        e.ring.material.opacity = (1 - prog) * 0.85;
      }
    }

    for (let i = this.lightningArcs.length - 1; i >= 0; i--) {
      const l = this.lightningArcs[i];
      l.life -= dt;
      if (l.life <= 0) {
        this.scene.remove(l.line);
        l.line.geometry.dispose();
        this.lightningArcs.splice(i, 1);
      } else {
        l.line.material.opacity = Math.max(0, l.life / l.maxLife);
      }
    }

    for (let i = this.shockwaves.length - 1; i >= 0; i--) {
      const sw = this.shockwaves[i];
      sw.life -= dt;
      if (sw.life <= 0) {
        sw.ring.visible = false;
        this.shockwavePool.push(sw.ring);
        this.shockwaves[i] = this.shockwaves[this.shockwaves.length - 1];
        this.shockwaves.pop();
      } else {
        const prog = 1 - sw.life / sw.maxLife;
        sw.ring.scale.setScalar(0.4 + prog * sw.radius);
        sw.ring.material.opacity = (1 - prog) * 0.9;
      }
    }

    const w = window.innerWidth;
    const h = window.innerHeight;

    for (let i = this.floatingTexts.length - 1; i >= 0; i--) {
      const f = this.floatingTexts[i];
      f.life -= dt;
      f.worldPos.y += dt * 1.25;
      if (f.life <= 0) {
        f.el.style.display = 'none';
        this.floatDomPool.push(f.el);
        this.floatingTexts[i] = this.floatingTexts[this.floatingTexts.length - 1];
        this.floatingTexts.pop();
        continue;
      }
      _pos.copy(f.worldPos).project(camera);
      if (_pos.z > 1) {
        f.el.style.display = 'none';
      } else {
        const px = (_pos.x * 0.5 + 0.5) * w;
        const py = (-_pos.y * 0.5 + 0.5) * h;
        f.el.style.display = 'block';
        f.el.style.transform = `translate3d(${px.toFixed(1)}px, ${py.toFixed(1)}px, 0) translate(-50%, -50%)`;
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
      _pos.copy(pg.pos).project(camera);
      if (_pos.z > 1) {
        pg.el.style.display = 'none';
      } else {
        pg.el.style.display = 'block';
        pg.el.style.left = `${(_pos.x * 0.5 + 0.5) * w}px`;
        pg.el.style.top = `${(-_pos.y * 0.5 + 0.5) * h}px`;
      }
    }

    // Power-Ups BO flottants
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
