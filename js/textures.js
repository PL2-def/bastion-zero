import * as THREE from 'three';

const TexCache = new Map();

function makeCanvasTexture(size, drawFn, repeatX = 1, repeatY = 1, isData = false) {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  drawFn(ctx, size);

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.colorSpace = isData ? THREE.NoColorSpace : THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

// Générateur pseudo-aléatoire déterministe pour des textures cohérentes
function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function addNoiseGrain(ctx, s, amount = 1800, alpha = 0.08, seed = 1337) {
  const rnd = mulberry32(seed);
  for (let i = 0; i < amount; i++) {
    const x = Math.floor(rnd() * s);
    const y = Math.floor(rnd() * s);
    const sz = rnd() > 0.7 ? 2 : 1;
    const light = i % 2 === 0;
    ctx.fillStyle = light ? `rgba(255,255,255,${alpha})` : `rgba(0,0,0,${alpha * 1.35})`;
    ctx.fillRect(x, y, sz, sz);
  }
}

function drawVeinBranch(ctx, x0, y0, angle, len, width, steps, rnd, color) {
  ctx.strokeStyle = color;
  ctx.lineCap = 'round';
  let x = x0;
  let y = y0;
  let a = angle;
  for (let i = 0; i < steps; i++) {
    const nx = x + Math.cos(a) * (len / steps);
    const ny = y + Math.sin(a) * (len / steps);
    ctx.lineWidth = Math.max(0.6, width * (1 - i / (steps * 1.15)));
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(nx, ny);
    ctx.stroke();
    x = nx;
    y = ny;
    a += (rnd() - 0.5) * 0.85;
    if (i === Math.floor(steps * 0.45) && width > 1.3) {
      drawVeinBranch(ctx, x, y, a + (rnd() > 0.5 ? 0.65 : -0.65), len * 0.55, width * 0.6, Math.max(3, steps - 3), rnd, color);
    }
  }
}

export class TextureFactory {
  static createStudioEnvironment(renderer) {
    if (TexCache.has('env_studio')) return TexCache.get('env_studio');
    const pmrem = new THREE.PMREMGenerator(renderer);
    pmrem.compileEquirectangularShader();

    const envScene = new THREE.Scene();
    envScene.background = new THREE.Color(0x111927);

    // Dôme dégradé ambiant industriel
    const domeGeo = new THREE.SphereGeometry(30, 24, 16);
    const domeMat = new THREE.MeshBasicMaterial({ color: 0x1e2c42, side: THREE.BackSide });
    envScene.add(new THREE.Mesh(domeGeo, domeMat));

    const panels = [
      // Softbox zénithale froide
      { pos: [0, 18, 0], rot: [Math.PI / 2, 0, 0], size: [22, 22], color: 0xdbeafe },
      // Key light chaude latérale
      { pos: [16, 8, 12], rot: [0, -Math.PI * 0.35, 0], size: [14, 10], color: 0xfff1d6 },
      // Rim light cyan tactique
      { pos: [-16, 6, -12], rot: [0, Math.PI * 0.75, 0], size: [14, 10], color: 0x38bdf8 },
      // Rim secondaire ambre/industriel
      { pos: [-14, -4, 14], rot: [0, Math.PI * 0.25, 0], size: [10, 6], color: 0xf59e0b },
      // Sol sombre réfléchissant
      { pos: [0, -16, 0], rot: [-Math.PI / 2, 0, 0], size: [28, 28], color: 0x0b101a }
    ];

    const tempGeos = [domeGeo];
    const tempMats = [domeMat];
    for (const p of panels) {
      const g = new THREE.PlaneGeometry(p.size[0], p.size[1]);
      const m = new THREE.MeshBasicMaterial({ color: p.color, side: THREE.DoubleSide });
      const mesh = new THREE.Mesh(g, m);
      mesh.position.set(p.pos[0], p.pos[1], p.pos[2]);
      mesh.rotation.set(p.rot[0], p.rot[1], p.rot[2]);
      envScene.add(mesh);
      tempGeos.push(g);
      tempMats.push(m);
    }

    const rt = pmrem.fromScene(envScene, 0.035);
    for (const g of tempGeos) g.dispose();
    for (const m of tempMats) m.dispose();
    pmrem.dispose();

    TexCache.set('env_studio', rt.texture);
    return rt.texture;
  }

  // ============================================================================
  // TEXTURES PBR D'ARMES & ÉQUIPEMENTS TACTIQUES
  // ============================================================================

  static getBrushedMetalSet(variant = 'gunmetal', repeat = 2) {
    const key = `metal_${variant}_${repeat}`;
    if (TexCache.has(key)) return TexCache.get(key);

    const palettes = {
      gunmetal: { base: '#3b485c', dark: '#242e3d', highlight: '#7689a3', scratch: 'rgba(215,230,250,0.28)' },
      darkSteel: { base: '#1e2531', dark: '#11161f', highlight: '#47566e', scratch: 'rgba(180,200,225,0.22)' },
      chrome: { base: '#cbd5e1', dark: '#94a3b8', highlight: '#f8fafc', scratch: 'rgba(255,255,255,0.45)' },
      brass: { base: '#c9972c', dark: '#8f6514', highlight: '#f5d076', scratch: 'rgba(255,245,200,0.35)' },
      rayRed: { base: '#b91c1c', dark: '#7f1d1d', highlight: '#ef4444', scratch: 'rgba(255,220,220,0.26)' },
      titanium: { base: '#526075', dark: '#333e4f', highlight: '#94a3b8', scratch: 'rgba(226,232,240,0.3)' }
    };
    const pal = palettes[variant] || palettes.gunmetal;

    const map = makeCanvasTexture(256, (ctx, s) => {
      const rnd = mulberry32(4101 + variant.length * 97);
      const grad = ctx.createLinearGradient(0, 0, 0, s);
      grad.addColorStop(0, pal.highlight);
      grad.addColorStop(0.25, pal.base);
      grad.addColorStop(0.75, pal.dark);
      grad.addColorStop(1, pal.base);
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, s, s);

      // Lignes d'usinage CNC / métal brossé fin
      for (let y = 0; y < s; y += 2) {
        const a = 0.04 + rnd() * 0.08;
        ctx.fillStyle = rnd() > 0.5 ? `rgba(255,255,255,${a})` : `rgba(0,0,0,${a * 1.2})`;
        ctx.fillRect(0, y, s, 1);
      }

      // Traces d'huile et patine militaire
      for (let i = 0; i < 9; i++) {
        const x = rnd() * s;
        const y = rnd() * s;
        const r = 18 + rnd() * 38;
        const g = ctx.createRadialGradient(x, y, 2, x, y, r);
        g.addColorStop(0, 'rgba(8,12,18,0.22)');
        g.addColorStop(1, 'rgba(8,12,18,0)');
        ctx.fillStyle = g;
        ctx.fillRect(x - r, y - r, r * 2, r * 2);
      }

      // Jointures techniques & micro-rivets
      ctx.strokeStyle = 'rgba(10,14,22,0.42)';
      ctx.lineWidth = 2;
      ctx.strokeRect(4, 18, s - 8, s - 36);
      ctx.strokeStyle = 'rgba(255,255,255,0.12)';
      ctx.lineWidth = 1;
      ctx.strokeRect(5, 19, s - 10, s - 38);

      // Micro-rayures d'usure sur les arêtes
      ctx.strokeStyle = pal.scratch;
      ctx.lineWidth = 1;
      for (let i = 0; i < 28; i++) {
        const sx = rnd() * s;
        const sy = rnd() * s;
        const ang = (rnd() - 0.5) * 0.45;
        const len = 8 + rnd() * 26;
        ctx.beginPath();
        ctx.moveTo(sx, sy);
        ctx.lineTo(sx + Math.cos(ang) * len, sy + Math.sin(ang) * len);
        ctx.stroke();
      }
    }, repeat, repeat, false);

    const bumpMap = makeCanvasTexture(256, (ctx, s) => {
      const rnd = mulberry32(5101 + variant.length * 53);
      ctx.fillStyle = '#808080';
      ctx.fillRect(0, 0, s, s);
      for (let y = 0; y < s; y += 2) {
        const v = Math.floor(116 + rnd() * 26);
        ctx.fillStyle = `rgb(${v},${v},${v})`;
        ctx.fillRect(0, y, s, 1);
      }
      ctx.strokeStyle = '#383838';
      ctx.lineWidth = 2;
      ctx.strokeRect(4, 18, s - 8, s - 36);
      ctx.strokeStyle = '#b8b8b8';
      ctx.lineWidth = 1;
      for (let i = 0; i < 22; i++) {
        const sx = rnd() * s;
        const sy = rnd() * s;
        ctx.beginPath();
        ctx.moveTo(sx, sy);
        ctx.lineTo(sx + 10 + rnd() * 18, sy + (rnd() - 0.5) * 4);
        ctx.stroke();
      }
    }, repeat, repeat, true);

    const roughnessMap = makeCanvasTexture(256, (ctx, s) => {
      const rnd = mulberry32(6101 + variant.length * 31);
      ctx.fillStyle = '#767676';
      ctx.fillRect(0, 0, s, s);
      addNoiseGrain(ctx, s, 2600, 0.12, 77);
      // Rayures polies plus brillantes (plus sombres en roughness)
      ctx.strokeStyle = '#303030';
      ctx.lineWidth = 1.2;
      for (let i = 0; i < 24; i++) {
        const sx = rnd() * s;
        const sy = rnd() * s;
        ctx.beginPath();
        ctx.moveTo(sx, sy);
        ctx.lineTo(sx + 14 + rnd() * 20, sy + (rnd() - 0.5) * 5);
        ctx.stroke();
      }
    }, repeat, repeat, true);

    const set = { map, bumpMap, roughnessMap };
    TexCache.set(key, set);
    return set;
  }

  static getStippledPolymerSet(repeat = 3) {
    const key = `polymer_${repeat}`;
    if (TexCache.has(key)) return TexCache.get(key);

    const map = makeCanvasTexture(256, (ctx, s) => {
      ctx.fillStyle = '#212733';
      ctx.fillRect(0, 0, s, s);
      addNoiseGrain(ctx, s, 3200, 0.06, 202);
      // Motif stippling grip tactique en nid d'abeille / losanges
      const step = 8;
      for (let y = 0; y < s; y += step) {
        const offset = ((y / step) % 2) * (step / 2);
        for (let x = 0; x < s; x += step) {
          ctx.fillStyle = '#141820';
          ctx.beginPath();
          ctx.arc((x + offset) % s, y + 4, 2.3, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = 'rgba(255,255,255,0.06)';
          ctx.fillRect(((x + offset) % s) - 1, y + 1, 2, 1);
        }
      }
    }, repeat, repeat, false);

    const bumpMap = makeCanvasTexture(256, (ctx, s) => {
      ctx.fillStyle = '#969696';
      ctx.fillRect(0, 0, s, s);
      const step = 8;
      for (let y = 0; y < s; y += step) {
        const offset = ((y / step) % 2) * (step / 2);
        for (let x = 0; x < s; x += step) {
          ctx.fillStyle = '#363636';
          ctx.beginPath();
          ctx.arc((x + offset) % s, y + 4, 2.4, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    }, repeat, repeat, true);

    const set = { map, bumpMap };
    TexCache.set(key, set);
    return set;
  }

  static getCheckeredWoodSet(repeat = 2) {
    const key = `walnut_${repeat}`;
    if (TexCache.has(key)) return TexCache.get(key);

    const map = makeCanvasTexture(256, (ctx, s) => {
      const rnd = mulberry32(909);
      ctx.fillStyle = '#68381c';
      ctx.fillRect(0, 0, s, s);
      // Fibres organiques de noyer verni
      for (let y = 0; y < s; y += 2) {
        const wave = Math.sin(y * 0.07) * 10;
        ctx.strokeStyle = y % 6 === 0 ? 'rgba(38,16,6,0.48)' : 'rgba(145,88,46,0.28)';
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.bezierCurveTo(s * 0.33, y + wave, s * 0.66, y - wave, s, y);
        ctx.stroke();
      }
      // Quadrillage losange de crosse (checkering) au centre
      ctx.strokeStyle = 'rgba(28,12,4,0.45)';
      ctx.lineWidth = 1;
      for (let i = -s; i < s * 2; i += 10) {
        ctx.beginPath();
        ctx.moveTo(i, 0);
        ctx.lineTo(i + s, s);
        ctx.moveTo(i + s, 0);
        ctx.lineTo(i, s);
        ctx.stroke();
      }
      addNoiseGrain(ctx, s, 1200, 0.04, 910 + Math.floor(rnd() * 10));
    }, repeat, repeat, false);

    const bumpMap = makeCanvasTexture(256, (ctx, s) => {
      ctx.fillStyle = '#888888';
      ctx.fillRect(0, 0, s, s);
      ctx.strokeStyle = '#484848';
      ctx.lineWidth = 1.2;
      for (let i = -s; i < s * 2; i += 10) {
        ctx.beginPath();
        ctx.moveTo(i, 0);
        ctx.lineTo(i + s, s);
        ctx.moveTo(i + s, 0);
        ctx.lineTo(i, s);
        ctx.stroke();
      }
    }, repeat, repeat, true);

    const set = { map, bumpMap };
    TexCache.set(key, set);
    return set;
  }

  static getTacticalSleeveSet(repeat = 2) {
    const key = `sleeve_camo_${repeat}`;
    if (TexCache.has(key)) return TexCache.get(key);

    const map = makeCanvasTexture(256, (ctx, s) => {
      const rnd = mulberry32(3030);
      ctx.fillStyle = '#222d3d';
      ctx.fillRect(0, 0, s, s);

      // Motifs camouflage tactique urbain / nocturne
      const camoColors = ['#18202c', '#2e3d52', '#141b24', '#394b63'];
      for (let i = 0; i < 44; i++) {
        ctx.fillStyle = camoColors[i % camoColors.length];
        const x = Math.floor(rnd() * 32) * 8;
        const y = Math.floor(rnd() * 32) * 8;
        const w = (2 + Math.floor(rnd() * 5)) * 8;
        const h = (1 + Math.floor(rnd() * 4)) * 8;
        ctx.fillRect(x, y, w, h);
      }

      // Trame tissu Ripstop
      ctx.strokeStyle = 'rgba(0,0,0,0.22)';
      ctx.lineWidth = 1;
      for (let i = 0; i < s; i += 6) {
        ctx.beginPath();
        ctx.moveTo(i, 0);
        ctx.lineTo(i, s);
        ctx.moveTo(0, i);
        ctx.lineTo(s, i);
        ctx.stroke();
      }

      // Coutures doubles renforcées
      ctx.strokeStyle = 'rgba(180,200,230,0.22)';
      ctx.setLineDash([5, 4]);
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(s * 0.5, 0);
      ctx.lineTo(s * 0.5, s);
      ctx.moveTo(s * 0.5 + 4, 0);
      ctx.lineTo(s * 0.5 + 4, s);
      ctx.stroke();
      ctx.setLineDash([]);
    }, repeat, repeat, false);

    const bumpMap = makeCanvasTexture(256, (ctx, s) => {
      ctx.fillStyle = '#808080';
      ctx.fillRect(0, 0, s, s);
      ctx.strokeStyle = '#606060';
      ctx.lineWidth = 1;
      for (let i = 0; i < s; i += 6) {
        ctx.beginPath();
        ctx.moveTo(i, 0);
        ctx.lineTo(i, s);
        ctx.moveTo(0, i);
        ctx.lineTo(s, i);
        ctx.stroke();
      }
      // Plis de manche
      for (let y = 24; y < s; y += 52) {
        const g = ctx.createLinearGradient(0, y - 10, 0, y + 10);
        g.addColorStop(0, '#808080');
        g.addColorStop(0.5, '#b0b0b0');
        g.addColorStop(1, '#585858');
        ctx.fillStyle = g;
        ctx.fillRect(0, y - 10, s, 20);
      }
    }, repeat, repeat, true);

    const set = { map, bumpMap };
    TexCache.set(key, set);
    return set;
  }

  static getCarbonGloveSet(repeat = 3) {
    const key = `glove_carbon_${repeat}`;
    if (TexCache.has(key)) return TexCache.get(key);

    const map = makeCanvasTexture(128, (ctx, s) => {
      ctx.fillStyle = '#171d26';
      ctx.fillRect(0, 0, s, s);
      // Tressage fibre de carbone / kevlar
      for (let y = 0; y < s; y += 8) {
        for (let x = 0; x < s; x += 8) {
          const diag = ((x + y) / 8) % 2 === 0;
          ctx.fillStyle = diag ? '#242d3b' : '#12171f';
          ctx.fillRect(x, y, 7, 3);
          ctx.fillStyle = diag ? '#12171f' : '#2a3445';
          ctx.fillRect(x, y + 4, 3, 7);
        }
      }
    }, repeat, repeat, false);

    const bumpMap = makeCanvasTexture(128, (ctx, s) => {
      ctx.fillStyle = '#787878';
      ctx.fillRect(0, 0, s, s);
      for (let y = 0; y < s; y += 8) {
        for (let x = 0; x < s; x += 8) {
          const diag = ((x + y) / 8) % 2 === 0;
          ctx.fillStyle = diag ? '#a8a8a8' : '#525252';
          ctx.fillRect(x, y, 6, 3);
        }
      }
    }, repeat, repeat, true);

    const set = { map, bumpMap };
    TexCache.set(key, set);
    return set;
  }

  static createRaygunDialTexture() {
    if (TexCache.has('raygun_dial')) return TexCache.get('raygun_dial');
    const tex = makeCanvasTexture(128, (ctx, s) => {
      const c = s / 2;
      ctx.fillStyle = '#0f172a';
      ctx.fillRect(0, 0, s, s);
      ctx.fillStyle = '#e2f2e8';
      ctx.beginPath();
      ctx.arc(c, c, c - 6, 0, Math.PI * 2);
      ctx.fill();

      // Zone rouge danger 115
      ctx.strokeStyle = '#dc2626';
      ctx.lineWidth = 8;
      ctx.beginPath();
      ctx.arc(c, c, c - 16, -0.35, 0.75);
      ctx.stroke();

      // Graduations
      ctx.strokeStyle = '#1e293b';
      ctx.lineWidth = 2;
      for (let a = -2.4; a <= 0.75; a += 0.35) {
        ctx.beginPath();
        ctx.moveTo(c + Math.cos(a) * (c - 22), c + Math.sin(a) * (c - 22));
        ctx.lineTo(c + Math.cos(a) * (c - 10), c + Math.sin(a) * (c - 10));
        ctx.stroke();
      }

      ctx.fillStyle = '#0f172a';
      ctx.font = 'bold 20px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('115', c, c + 26);

      // Aiguille
      ctx.strokeStyle = '#dc2626';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(c, c);
      ctx.lineTo(c + 26, c - 18);
      ctx.stroke();
      ctx.fillStyle = '#1e293b';
      ctx.beginPath();
      ctx.arc(c, c, 5, 0, Math.PI * 2);
      ctx.fill();
    }, 1, 1, false);
    TexCache.set('raygun_dial', tex);
    return tex;
  }

  // ============================================================================
  // TEXTURES PBR ORGANIQUES & PERSONNAGES (ZOMBIES, CHIEN, BOSS, SOLDAT COOP)
  // ============================================================================

  static getZombieSkinSet(variant = 'walker') {
    const key = `zskin_${variant}`;
    if (TexCache.has(key)) return TexCache.get(key);

    const cfgMap = {
      walker: { base: '#637359', blotch1: 'rgba(72,54,64,0.38)', blotch2: 'rgba(130,145,115,0.32)', vein: 'rgba(42,18,32,0.58)', wound: 'rgba(115,14,20,0.78)' },
      runner: { base: '#6b635e', blotch1: 'rgba(92,35,38,0.45)', blotch2: 'rgba(148,136,128,0.32)', vein: 'rgba(75,10,18,0.68)', wound: 'rgba(145,12,18,0.85)' },
      spitter: { base: '#3d6647', blotch1: 'rgba(28,88,38,0.48)', blotch2: 'rgba(115,185,95,0.35)', vein: 'rgba(34,255,88,0.62)', wound: 'rgba(74,222,128,0.75)' },
      brute: { base: '#585266', blotch1: 'rgba(62,34,88,0.45)', blotch2: 'rgba(120,114,136,0.3)', vein: 'rgba(138,43,226,0.6)', wound: 'rgba(98,16,38,0.8)' }
    };
    const pal = cfgMap[variant] || cfgMap.walker;

    const map = makeCanvasTexture(256, (ctx, s) => {
      const rnd = mulberry32(7700 + variant.length * 131);
      ctx.fillStyle = pal.base;
      ctx.fillRect(0, 0, s, s);
      addNoiseGrain(ctx, s, 4500, 0.075, 881);

      // Marbrures nécrotiques sous-cutanées
      for (let i = 0; i < 24; i++) {
        const x = rnd() * s;
        const y = rnd() * s;
        const r = 14 + rnd() * 40;
        const g = ctx.createRadialGradient(x, y, 2, x, y, r);
        g.addColorStop(0, i % 2 === 0 ? pal.blotch1 : pal.blotch2);
        g.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = g;
        ctx.fillRect(x - r, y - r, r * 2, r * 2);
      }

      // Réseau de veines sombres ramifiées
      for (let v = 0; v < 14; v++) {
        drawVeinBranch(ctx, rnd() * s, rnd() * s, rnd() * Math.PI * 2, 42 + rnd() * 44, 2.2, 6, rnd, pal.vein);
      }

      // Lacérations & croûtes de sang séché
      for (let w = 0; w < 6; w++) {
        const wx = 20 + rnd() * (s - 40);
        const wy = 20 + rnd() * (s - 40);
        const ang = rnd() * Math.PI;
        ctx.strokeStyle = pal.wound;
        ctx.lineWidth = 2.6;
        ctx.beginPath();
        ctx.moveTo(wx, wy);
        ctx.lineTo(wx + Math.cos(ang) * 26, wy + Math.sin(ang) * 26);
        ctx.stroke();
      }
    }, 1, 1, false);

    const bumpMap = makeCanvasTexture(256, (ctx, s) => {
      const rnd = mulberry32(7700 + variant.length * 131);
      ctx.fillStyle = '#808080';
      ctx.fillRect(0, 0, s, s);
      addNoiseGrain(ctx, s, 5000, 0.14, 882);

      // Relief des veines & creux des cicatrices
      for (let i = 0; i < 24; i++) {
        rnd(); rnd(); rnd();
      }
      for (let v = 0; v < 14; v++) {
        drawVeinBranch(ctx, rnd() * s, rnd() * s, rnd() * Math.PI * 2, 42 + rnd() * 44, 2.5, 6, rnd, 'rgba(205,205,205,0.65)');
      }
      for (let w = 0; w < 6; w++) {
        const wx = 20 + rnd() * (s - 40);
        const wy = 20 + rnd() * (s - 40);
        const ang = rnd() * Math.PI;
        ctx.strokeStyle = '#242424';
        ctx.lineWidth = 3.2;
        ctx.beginPath();
        ctx.moveTo(wx, wy);
        ctx.lineTo(wx + Math.cos(ang) * 26, wy + Math.sin(ang) * 26);
        ctx.stroke();
      }
    }, 1, 1, true);

    const roughnessMap = makeCanvasTexture(256, (ctx, s) => {
      const rnd = mulberry32(7900 + variant.length);
      ctx.fillStyle = '#c2c2c2'; // peau mate
      ctx.fillRect(0, 0, s, s);
      // Zones humides / sang brillant
      for (let i = 0; i < 12; i++) {
        const x = rnd() * s;
        const y = rnd() * s;
        const r = 10 + rnd() * 22;
        const g = ctx.createRadialGradient(x, y, 1, x, y, r);
        g.addColorStop(0, '#262626');
        g.addColorStop(1, 'rgba(194,194,194,0)');
        ctx.fillStyle = g;
        ctx.fillRect(x - r, y - r, r * 2, r * 2);
      }
    }, 1, 1, true);

    const set = { map, bumpMap, roughnessMap };
    TexCache.set(key, set);
    return set;
  }

  static getZombieFabricSet(outfit = 'military') {
    const key = `zcloth_${outfit}`;
    if (TexCache.has(key)) return TexCache.get(key);

    const styles = {
      military: { base: '#3a4733', dark: '#232c1e', stain: 'rgba(88,14,18,0.55)', dirt: 'rgba(18,16,12,0.45)' },
      labcoat: { base: '#9aa5b1', dark: '#616e7c', stain: 'rgba(120,14,20,0.68)', dirt: 'rgba(38,42,36,0.42)' },
      worker: { base: '#6e5b2c', dark: '#453818', stain: 'rgba(96,14,18,0.55)', dirt: 'rgba(20,18,15,0.48)' },
      hazmat: { base: '#6d7a32', dark: '#414b1b', stain: 'rgba(34,197,94,0.45)', dirt: 'rgba(20,28,18,0.5)' },
      pants: { base: '#212834', dark: '#131820', stain: 'rgba(70,12,16,0.45)', dirt: 'rgba(12,12,10,0.5)' }
    };
    const st = styles[outfit] || styles.military;

    const map = makeCanvasTexture(256, (ctx, s) => {
      const rnd = mulberry32(4400 + outfit.length * 71);
      ctx.fillStyle = st.base;
      ctx.fillRect(0, 0, s, s);

      // Trame textile tissée
      ctx.fillStyle = st.dark;
      for (let y = 0; y < s; y += 4) {
        ctx.fillRect(0, y, s, 1);
      }
      for (let x = 0; x < s; x += 4) {
        ctx.fillRect(x, 0, 1, s);
      }

      // Salissures, suie et éclaboussures de sang
      for (let i = 0; i < 16; i++) {
        const x = rnd() * s;
        const y = rnd() * s;
        const r = 16 + rnd() * 44;
        const g = ctx.createRadialGradient(x, y, 2, x, y, r);
        g.addColorStop(0, i % 3 === 0 ? st.stain : st.dirt);
        g.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = g;
        ctx.fillRect(x - r, y - r, r * 2, r * 2);
      }
      addNoiseGrain(ctx, s, 2600, 0.06, 441);
    }, 2, 2, false);

    const bumpMap = makeCanvasTexture(256, (ctx, s) => {
      ctx.fillStyle = '#808080';
      ctx.fillRect(0, 0, s, s);
      ctx.fillStyle = '#5c5c5c';
      for (let y = 0; y < s; y += 4) ctx.fillRect(0, y, s, 1);
      for (let x = 0; x < s; x += 4) ctx.fillRect(x, 0, 1, s);
      // Plis froissés
      const rnd = mulberry32(4455);
      ctx.strokeStyle = '#a8a8a8';
      ctx.lineWidth = 3;
      for (let i = 0; i < 10; i++) {
        ctx.beginPath();
        const y = rnd() * s;
        ctx.moveTo(0, y);
        ctx.quadraticCurveTo(s * 0.5, y + (rnd() - 0.5) * 36, s, y + (rnd() - 0.5) * 18);
        ctx.stroke();
      }
    }, 2, 2, true);

    const set = { map, bumpMap };
    TexCache.set(key, set);
    return set;
  }

  static getHellhoundHideSet() {
    if (TexCache.has('hellhound_hide')) return TexCache.get('hellhound_hide');

    const drawCracks = (ctx, s, color, width) => {
      const rnd = mulberry32(666);
      for (let i = 0; i < 16; i++) {
        drawVeinBranch(ctx, rnd() * s, rnd() * s, rnd() * Math.PI * 2, 55 + rnd() * 50, width, 7, rnd, color);
      }
    };

    const map = makeCanvasTexture(256, (ctx, s) => {
      ctx.fillStyle = '#1b1112';
      ctx.fillRect(0, 0, s, s);
      // Poils calcinés & cendres
      const rnd = mulberry32(667);
      for (let i = 0; i < 600; i++) {
        ctx.strokeStyle = i % 2 === 0 ? '#2b1a18' : '#0f090a';
        ctx.lineWidth = 1.4;
        const x = rnd() * s;
        const y = rnd() * s;
        ctx.beginPath();
        ctx.moveTo(x, y);
        ctx.lineTo(x + (rnd() - 0.5) * 5, y + 8 + rnd() * 10);
        ctx.stroke();
      }
      drawCracks(ctx, s, '#ff6a00', 2.6);
      drawCracks(ctx, s, '#ffd066', 1.1);
    }, 1.5, 1.5, false);

    const bumpMap = makeCanvasTexture(256, (ctx, s) => {
      ctx.fillStyle = '#909090';
      ctx.fillRect(0, 0, s, s);
      addNoiseGrain(ctx, s, 4000, 0.16, 668);
      drawCracks(ctx, s, '#202020', 3.4);
    }, 1.5, 1.5, true);

    const emissiveMap = makeCanvasTexture(256, (ctx, s) => {
      ctx.fillStyle = '#000000';
      ctx.fillRect(0, 0, s, s);
      drawCracks(ctx, s, '#ff3b00', 3.6);
      drawCracks(ctx, s, '#ffaa22', 1.4);
    }, 1.5, 1.5, false);

    const set = { map, bumpMap, emissiveMap };
    TexCache.set('hellhound_hide', set);
    return set;
  }

  static getArmorPlateSet(style = 'tactical') {
    const key = `armor_${style}`;
    if (TexCache.has(key)) return TexCache.get(key);

    const palettes = {
      tactical: { base: '#273447', panel: '#314158', seam: '#121822', rivet: '#64748b', chevron: false },
      riot: { base: '#2c3340', panel: '#394252', seam: '#141820', rivet: '#94a3b8', chevron: true },
      panzer: { base: '#2e1922', panel: '#422230', seam: '#140a0e', rivet: '#cbd5e1', chevron: true },
      panzerTrim: { base: '#5e2234', panel: '#752b41', seam: '#260d15', rivet: '#facc15', chevron: false }
    };
    const pal = palettes[style] || palettes.tactical;

    const map = makeCanvasTexture(256, (ctx, s) => {
      const rnd = mulberry32(8200 + style.length * 43);
      ctx.fillStyle = pal.base;
      ctx.fillRect(0, 0, s, s);
      addNoiseGrain(ctx, s, 2800, 0.055, 821);

      // Plaques blindées biseautées
      ctx.fillStyle = pal.panel;
      ctx.fillRect(10, 10, s - 20, s * 0.44);
      ctx.fillRect(10, s * 0.58, s - 20, s * 0.36);

      ctx.strokeStyle = pal.seam;
      ctx.lineWidth = 4;
      ctx.strokeRect(10, 10, s - 20, s * 0.44);
      ctx.strokeRect(10, s * 0.58, s - 20, s * 0.36);

      // Bande chevrons industriels sur armure lourde
      if (pal.chevron) {
        ctx.save();
        ctx.beginPath();
        ctx.rect(12, s * 0.50, s - 24, 16);
        ctx.clip();
        ctx.fillStyle = '#d99100';
        ctx.fillRect(0, s * 0.50, s, 16);
        ctx.fillStyle = '#14161c';
        for (let x = -s; x < s * 2; x += 24) {
          ctx.beginPath();
          ctx.moveTo(x, s * 0.50);
          ctx.lineTo(x + 12, s * 0.50);
          ctx.lineTo(x - 4, s * 0.50 + 16);
          ctx.lineTo(x - 16, s * 0.50 + 16);
          ctx.closePath();
          ctx.fill();
        }
        ctx.restore();
      }

      // Rivets & impacts métalliques
      ctx.fillStyle = pal.rivet;
      for (const rx of [20, s / 2, s - 24]) {
        for (const ry of [20, s * 0.46, s * 0.65, s - 22]) {
          ctx.beginPath();
          ctx.arc(rx, ry, 3.2, 0, Math.PI * 2);
          ctx.fill();
        }
      }

      ctx.strokeStyle = 'rgba(226,232,240,0.32)';
      ctx.lineWidth = 1.3;
      for (let i = 0; i < 18; i++) {
        const x = rnd() * s;
        const y = rnd() * s;
        ctx.beginPath();
        ctx.moveTo(x, y);
        ctx.lineTo(x + (rnd() - 0.5) * 26, y + (rnd() - 0.5) * 14);
        ctx.stroke();
      }
    }, 1.5, 1.5, false);

    const bumpMap = makeCanvasTexture(256, (ctx, s) => {
      ctx.fillStyle = '#808080';
      ctx.fillRect(0, 0, s, s);
      ctx.fillStyle = '#9c9c9c';
      ctx.fillRect(10, 10, s - 20, s * 0.44);
      ctx.fillRect(10, s * 0.58, s - 20, s * 0.36);
      ctx.strokeStyle = '#2a2a2a';
      ctx.lineWidth = 4;
      ctx.strokeRect(10, 10, s - 20, s * 0.44);
      ctx.strokeRect(10, s * 0.58, s - 20, s * 0.36);
      ctx.fillStyle = '#dadada';
      for (const rx of [20, s / 2, s - 24]) {
        for (const ry of [20, s * 0.46, s * 0.65, s - 22]) {
          ctx.beginPath();
          ctx.arc(rx, ry, 3.2, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    }, 1.5, 1.5, true);

    const set = { map, bumpMap };
    TexCache.set(key, set);
    return set;
  }

  // ============================================================================
  // TEXTURES DE CARTE & ENVIRONNEMENT (CONSERVÉES + AMÉLIORÉES)
  // ============================================================================

  static createFloorTexture(repeatX = 24, repeatY = 24) {
    return makeCanvasTexture(512, (ctx, s) => {
      ctx.fillStyle = '#181e26';
      ctx.fillRect(0, 0, s, s);
      addNoiseGrain(ctx, s, 4000, 0.05);

      const half = s / 2;
      ctx.strokeStyle = '#0e1319';
      ctx.lineWidth = 6;
      ctx.strokeRect(3, 3, half - 6, half - 6);
      ctx.strokeRect(half + 3, 3, half - 6, half - 6);
      ctx.strokeRect(3, half + 3, half - 6, half - 6);
      ctx.strokeRect(half + 3, half + 3, half - 6, half - 6);

      ctx.strokeStyle = '#252f3d';
      ctx.lineWidth = 2;
      ctx.strokeRect(10, 10, half - 20, half - 20);
      ctx.strokeRect(half + 10, half + 10, half - 20, half - 20);

      ctx.fillStyle = 'rgba(8, 10, 14, 0.35)';
      ctx.beginPath();
      ctx.arc(140, 180, 36, 0, Math.PI * 2);
      ctx.fill();
      ctx.beginPath();
      ctx.arc(390, 360, 48, 0, Math.PI * 2);
      ctx.fill();

      ctx.strokeStyle = 'rgba(5, 7, 10, 0.75)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(64, 90);
      ctx.lineTo(112, 128);
      ctx.lineTo(135, 174);
      ctx.lineTo(175, 198);
      ctx.stroke();

      ctx.beginPath();
      ctx.moveTo(310, 290);
      ctx.lineTo(355, 320);
      ctx.lineTo(395, 315);
      ctx.stroke();

      ctx.fillStyle = '#384659';
      for (const bx of [18, half - 24, half + 18, s - 24]) {
        for (const by of [18, half - 24, half + 18, s - 24]) {
          ctx.fillRect(bx, by, 6, 6);
        }
      }
    }, repeatX, repeatY);
  }

  static createGrateTexture(repeatX = 6, repeatY = 2) {
    return makeCanvasTexture(256, (ctx, s) => {
      ctx.fillStyle = '#111824';
      ctx.fillRect(0, 0, s, s);
      ctx.fillStyle = '#2b384c';
      for (let y = 0; y < s; y += 16) {
        ctx.fillRect(0, y, s, 4);
      }
      for (let x = 0; x < s; x += 16) {
        ctx.fillRect(x, 0, 4, s);
      }
      ctx.strokeStyle = '#475569';
      ctx.lineWidth = 4;
      ctx.strokeRect(2, 2, s - 4, s - 4);
    }, repeatX, repeatY);
  }

  static createWallTexture(repeatX = 4, repeatY = 2) {
    return makeCanvasTexture(512, (ctx, s) => {
      ctx.fillStyle = '#222b38';
      ctx.fillRect(0, 0, s, s);
      addNoiseGrain(ctx, s, 3200, 0.055);

      ctx.fillStyle = '#2a3545';
      ctx.fillRect(14, 18, s - 28, s * 0.62);
      ctx.strokeStyle = '#131922';
      ctx.lineWidth = 5;
      ctx.strokeRect(14, 18, s - 28, s * 0.62);

      ctx.fillStyle = '#171e28';
      ctx.fillRect(0, s * 0.72, s, s * 0.28);

      ctx.fillStyle = '#475870';
      for (const rx of [28, s / 2, s - 34]) {
        for (const ry of [32, s * 0.36, s * 0.6]) {
          ctx.fillRect(rx, ry, 7, 7);
        }
      }

      ctx.fillStyle = '#9a6700';
      ctx.fillRect(0, s * 0.69, s, 10);
      ctx.fillStyle = 'rgba(255, 157, 0, 0.2)';
      ctx.fillRect(0, s * 0.69 - 4, s, 18);

      ctx.fillStyle = 'rgba(0, 0, 0, 0.24)';
      for (const sx of [95, 220, 385]) {
        ctx.fillRect(sx, s * 0.69, 8, 90);
      }
    }, repeatX, repeatY);
  }

  static createExteriorWallTexture(repeatX = 12, repeatY = 2) {
    return makeCanvasTexture(512, (ctx, s) => {
      ctx.fillStyle = '#121821';
      ctx.fillRect(0, 0, s, s);
      addNoiseGrain(ctx, s, 3500, 0.045);

      for (let x = 0; x < s; x += 128) {
        ctx.fillStyle = '#1a222f';
        ctx.fillRect(x + 8, 12, 112, s - 24);
        ctx.strokeStyle = '#0c1017';
        ctx.lineWidth = 4;
        ctx.strokeRect(x + 8, 12, 112, s - 24);
      }
      ctx.fillStyle = '#334155';
      ctx.fillRect(0, s * 0.85, s, 10);
    }, repeatX, repeatY);
  }

  static createHazardTexture(repeatX = 2, repeatY = 2) {
    return makeCanvasTexture(512, (ctx, s) => {
      ctx.fillStyle = '#252c36';
      ctx.fillRect(0, 0, s, s);
      addNoiseGrain(ctx, s, 2000, 0.05);

      ctx.save();
      ctx.beginPath();
      ctx.rect(0, 0, s, 68);
      ctx.rect(0, s - 68, s, 68);
      ctx.clip();
      ctx.fillStyle = '#d99100';
      ctx.fillRect(0, 0, s, s);
      ctx.fillStyle = '#151920';
      for (let i = -s; i < s * 2; i += 56) {
        ctx.beginPath();
        ctx.moveTo(i, 0);
        ctx.lineTo(i + 28, 0);
        ctx.lineTo(i - 36, s);
        ctx.lineTo(i - 64, s);
        ctx.closePath();
        ctx.fill();
      }
      ctx.restore();

      ctx.strokeStyle = '#404c5e';
      ctx.lineWidth = 6;
      ctx.strokeRect(18, 82, s - 36, s - 164);
    }, repeatX, repeatY);
  }

  static createWoodTexture(repeatX = 1, repeatY = 1) {
    return makeCanvasTexture(256, (ctx, s) => {
      ctx.fillStyle = '#4a321f';
      ctx.fillRect(0, 0, s, s);
      for (let y = 0; y < s; y += 6) {
        ctx.fillStyle = y % 12 === 0 ? 'rgba(30, 18, 10, 0.35)' : 'rgba(110, 76, 48, 0.25)';
        ctx.fillRect(0, y, s, 3);
      }
      ctx.strokeStyle = '#26170d';
      ctx.lineWidth = 4;
      ctx.strokeRect(2, 2, s - 4, s - 4);
      ctx.fillStyle = '#7b8794';
      for (const nx of [18, s - 22]) {
        for (const ny of [22, s - 26]) {
          ctx.beginPath();
          ctx.arc(nx, ny, 4, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    }, repeatX, repeatY);
  }

  static createBarrelTexture() {
    return makeCanvasTexture(256, (ctx, s) => {
      ctx.fillStyle = '#991b1b';
      ctx.fillRect(0, 0, s, s);
      addNoiseGrain(ctx, s, 1000, 0.05);

      ctx.fillStyle = '#5c1010';
      ctx.fillRect(0, 0, s, 26);
      ctx.fillRect(0, s * 0.31, s, 14);
      ctx.fillRect(0, s * 0.65, s, 14);
      ctx.fillRect(0, s - 26, s, 26);

      ctx.fillStyle = '#facc15';
      ctx.fillRect(0, s * 0.42, s, 40);
      ctx.fillStyle = '#18181b';
      ctx.font = 'bold 26px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('EXPLOSIF', s / 2, s * 0.42 + 29);
    }, 1, 1);
  }

  static createPapCamoTexture() {
    if (TexCache.has('pap_camo')) return TexCache.get('pap_camo');
    const tex = makeCanvasTexture(256, (ctx, s) => {
      const grad = ctx.createLinearGradient(0, 0, s, s);
      grad.addColorStop(0, '#1a0633');
      grad.addColorStop(0.5, '#2d0b59');
      grad.addColorStop(1, '#120526');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, s, s);

      // Filigranes damas / gravures arcanes-cyber Pack-a-Punch
      ctx.strokeStyle = '#e879f9';
      ctx.lineWidth = 2.6;
      for (let i = 0; i < s; i += 32) {
        ctx.beginPath();
        ctx.moveTo(i, 0);
        ctx.bezierCurveTo(i + 24, 64, i - 20, 160, i + 12, s);
        ctx.stroke();
      }
      ctx.strokeStyle = '#00f0ff';
      ctx.lineWidth = 1.8;
      for (let y = 16; y < s; y += 40) {
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.lineTo(s * 0.35, y + 14);
        ctx.lineTo(s * 0.68, y - 12);
        ctx.lineTo(s, y + 6);
        ctx.stroke();
      }
      ctx.fillStyle = '#facc15';
      for (let x = 20; x < s; x += 48) {
        for (let y = 20; y < s; y += 48) {
          ctx.beginPath();
          ctx.arc(x, y, 3.2, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    }, 3, 3);
    TexCache.set('pap_camo', tex);
    return tex;
  }

  static createWallBuyTexture(weaponName, cost) {
    return makeCanvasTexture(256, (ctx, s) => {
      ctx.fillStyle = 'rgba(11, 17, 26, 0.92)';
      ctx.fillRect(0, 0, s, s);

      // Halo craie bleue style Black Ops Zombies
      ctx.shadowColor = '#00f0ff';
      ctx.shadowBlur = 12;
      ctx.strokeStyle = '#38bdf8';
      ctx.lineWidth = 4;
      ctx.strokeRect(8, 8, s - 16, s - 16);

      ctx.strokeStyle = 'rgba(226, 248, 255, 0.45)';
      ctx.lineWidth = 2;
      ctx.setLineDash([8, 6]);
      ctx.strokeRect(18, 72, s - 36, 98);
      ctx.setLineDash([]);

      ctx.font = 'bold 25px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillStyle = '#ffffff';
      ctx.fillText(weaponName.toUpperCase(), s / 2, 48);

      ctx.fillStyle = '#facc15';
      ctx.shadowColor = '#f59e0b';
      ctx.font = 'bold 28px sans-serif';
      ctx.fillText(`${cost} PTS`, s / 2, 222);
      ctx.shadowBlur = 0;
    }, 1, 1);
  }

  static createSignTexture(title, subtitle = '', accentHex = '#00f0ff') {
    return makeCanvasTexture(512, (ctx, s) => {
      ctx.fillStyle = '#0b121c';
      ctx.fillRect(0, 0, s, s);
      ctx.strokeStyle = accentHex;
      ctx.lineWidth = 10;
      ctx.strokeRect(12, 12, s - 24, s - 24);

      ctx.fillStyle = accentHex;
      ctx.font = 'bold 54px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(title, s / 2, s * 0.44);

      if (subtitle) {
        ctx.fillStyle = '#cbd5e1';
        ctx.font = 'bold 30px sans-serif';
        ctx.fillText(subtitle, s / 2, s * 0.68);
      }
    }, 1, 1);
  }

  static createBloodSplatterTexture() {
    if (TexCache.has('blood_splat')) return TexCache.get('blood_splat');
    const rnd = mulberry32(9115);
    const canvas = document.createElement('canvas');
    canvas.width = 256;
    canvas.height = 256;
    const ctx = canvas.getContext('2d');
    const cx = 128;
    const cy = 128;

    ctx.clearRect(0, 0, 256, 256);

    // Lobes organiques irréguliers de sang artériel sombre
    for (let i = 0; i < 11; i++) {
      const a = (i / 11) * Math.PI * 2 + rnd() * 0.4;
      const dist = i === 0 ? 0 : 12 + rnd() * 32;
      const r = 22 + rnd() * 30;
      const lx = cx + Math.cos(a) * dist;
      const ly = cy + Math.sin(a) * dist;
      const grad = ctx.createRadialGradient(lx, ly, r * 0.12, lx, ly, r);
      grad.addColorStop(0, 'rgba(69, 4, 10, 0.96)');
      grad.addColorStop(0.6, 'rgba(127, 9, 18, 0.90)');
      grad.addColorStop(0.88, 'rgba(163, 18, 29, 0.62)');
      grad.addColorStop(1, 'rgba(127, 9, 18, 0)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(lx, ly, r, 0, Math.PI * 2);
      ctx.fill();
    }

    // Traînées et projections radiales autour de la flaque
    for (let i = 0; i < 18; i++) {
      const a = rnd() * Math.PI * 2;
      const startR = 30 + rnd() * 20;
      const endR = startR + 24 + rnd() * 44;
      const sx = cx + Math.cos(a) * startR;
      const sy = cy + Math.sin(a) * startR;
      const ex = cx + Math.cos(a) * endR;
      const ey = cy + Math.sin(a) * endR;
      ctx.strokeStyle = rnd() > 0.4 ? 'rgba(130, 8, 16, 0.85)' : 'rgba(163, 18, 29, 0.72)';
      ctx.lineWidth = 2.5 + rnd() * 5.5;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(sx, sy);
      ctx.lineTo(ex, ey);
      ctx.stroke();

      ctx.fillStyle = 'rgba(115, 7, 15, 0.88)';
      ctx.beginPath();
      ctx.arc(ex + (rnd() - 0.5) * 8, ey + (rnd() - 0.5) * 8, 2.5 + rnd() * 5.5, 0, Math.PI * 2);
      ctx.fill();
    }

    const tex = new THREE.CanvasTexture(canvas);
    tex.wrapS = THREE.ClampToEdgeWrapping;
    tex.wrapT = THREE.ClampToEdgeWrapping;
    tex.colorSpace = THREE.SRGBColorSpace;
    TexCache.set('blood_splat', tex);
    return tex;
  }

  static createRadialGlowTexture() {
    if (TexCache.has('radial_glow')) return TexCache.get('radial_glow');
    const canvas = document.createElement('canvas');
    canvas.width = 128;
    canvas.height = 128;
    const ctx = canvas.getContext('2d');
    const grad = ctx.createRadialGradient(64, 64, 2, 64, 64, 64);
    grad.addColorStop(0, 'rgba(255, 255, 255, 1.0)');
    grad.addColorStop(0.32, 'rgba(255, 255, 255, 0.52)');
    grad.addColorStop(0.68, 'rgba(255, 255, 255, 0.14)');
    grad.addColorStop(1, 'rgba(255, 255, 255, 0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 128, 128);

    const tex = new THREE.CanvasTexture(canvas);
    tex.wrapS = THREE.ClampToEdgeWrapping;
    tex.wrapT = THREE.ClampToEdgeWrapping;
    tex.colorSpace = THREE.SRGBColorSpace;
    TexCache.set('radial_glow', tex);
    return tex;
  }
}
