import * as THREE from 'three';

function makeCanvasTexture(size, drawFn, repeatX = 1, repeatY = 1) {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  drawFn(ctx, size);

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

function addNoiseGrain(ctx, s, amount = 1800, alpha = 0.08) {
  for (let i = 0; i < amount; i++) {
    const x = (i * 73) % s;
    const y = (i * 137 + Math.floor(i / 7) * 19) % s;
    const light = i % 2 === 0;
    ctx.fillStyle = light ? `rgba(255,255,255,${alpha})` : `rgba(0,0,0,${alpha * 1.4})`;
    ctx.fillRect(x, y, 2, 2);
  }
}

export class TextureFactory {
  static createFloorTexture(repeatX = 24, repeatY = 24) {
    return makeCanvasTexture(512, (ctx, s) => {
      ctx.fillStyle = '#181e26';
      ctx.fillRect(0, 0, s, s);
      addNoiseGrain(ctx, s, 4000, 0.05);

      // Dalles de béton industriel 2x2
      const half = s / 2;
      ctx.strokeStyle = '#0e1319';
      ctx.lineWidth = 6;
      ctx.strokeRect(3, 3, half - 6, half - 6);
      ctx.strokeRect(half + 3, 3, half - 6, half - 6);
      ctx.strokeRect(3, half + 3, half - 6, half - 6);
      ctx.strokeRect(half + 3, half + 3, half - 6, half - 6);

      // Chanfreins intérieurs
      ctx.strokeStyle = '#252f3d';
      ctx.lineWidth = 2;
      ctx.strokeRect(10, 10, half - 20, half - 20);
      ctx.strokeRect(half + 10, half + 10, half - 20, half - 20);

      // Taches d'usure / huile
      ctx.fillStyle = 'rgba(8, 10, 14, 0.35)';
      ctx.beginPath();
      ctx.arc(140, 180, 36, 0, Math.PI * 2);
      ctx.fill();
      ctx.beginPath();
      ctx.arc(390, 360, 48, 0, Math.PI * 2);
      ctx.fill();

      // Fissures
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

      // Boulons d'angle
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

      // Panneaux de blindage / béton
      ctx.fillStyle = '#2a3545';
      ctx.fillRect(14, 18, s - 28, s * 0.62);
      ctx.strokeStyle = '#131922';
      ctx.lineWidth = 5;
      ctx.strokeRect(14, 18, s - 28, s * 0.62);

      // Soubassement sombre
      ctx.fillStyle = '#171e28';
      ctx.fillRect(0, s * 0.72, s, s * 0.28);

      // Rivets
      ctx.fillStyle = '#475870';
      for (const rx of [28, s / 2, s - 34]) {
        for (const ry of [32, s * 0.36, s * 0.6]) {
          ctx.fillRect(rx, ry, 7, 7);
        }
      }

      // Bande de sécurité ambre/sombre
      ctx.fillStyle = '#9a6700';
      ctx.fillRect(0, s * 0.69, s, 10);
      ctx.fillStyle = 'rgba(255, 157, 0, 0.2)';
      ctx.fillRect(0, s * 0.69 - 4, s, 18);

      // Coulures d'humidité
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
      // Veines du bois
      for (let y = 0; y < s; y += 6) {
        ctx.fillStyle = y % 12 === 0 ? 'rgba(30, 18, 10, 0.35)' : 'rgba(110, 76, 48, 0.25)';
        ctx.fillRect(0, y, s, 3);
      }
      ctx.strokeStyle = '#26170d';
      ctx.lineWidth = 4;
      ctx.strokeRect(2, 2, s - 4, s - 4);
      // Clous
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
    return makeCanvasTexture(256, (ctx, s) => {
      ctx.fillStyle = '#1d0b36';
      ctx.fillRect(0, 0, s, s);

      // Motifs circuits énergétiques gravés
      ctx.strokeStyle = '#c026d3';
      ctx.lineWidth = 3;
      for (let i = 0; i < s; i += 32) {
        ctx.beginPath();
        ctx.moveTo(i, 0);
        ctx.lineTo(i + 16, 32);
        ctx.lineTo(i, 64);
        ctx.lineTo(i + 24, 128);
        ctx.lineTo(i, s);
        ctx.stroke();
      }
      ctx.strokeStyle = '#00f0ff';
      ctx.lineWidth = 2;
      for (let y = 16; y < s; y += 48) {
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.lineTo(s * 0.4, y + 12);
        ctx.lineTo(s * 0.7, y - 10);
        ctx.lineTo(s, y + 6);
        ctx.stroke();
      }
      // Points dorés
      ctx.fillStyle = '#facc15';
      for (let x = 20; x < s; x += 64) {
        for (let y = 20; y < s; y += 64) {
          ctx.beginPath();
          ctx.arc(x, y, 4, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    }, 2, 2);
  }

  static createWallBuyTexture(weaponName, cost) {
    return makeCanvasTexture(256, (ctx, s) => {
      ctx.fillStyle = '#121821';
      ctx.fillRect(0, 0, s, s);
      ctx.strokeStyle = '#00e5ff';
      ctx.lineWidth = 5;
      ctx.strokeRect(6, 6, s - 12, s - 12);

      // Dessin à la craie blanche lumineuse façon BO Zombies
      ctx.strokeStyle = '#e2f8ff';
      ctx.fillStyle = '#e2f8ff';
      ctx.lineWidth = 5;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(36, 118);
      ctx.lineTo(214, 118);
      ctx.moveTo(64, 102);
      ctx.lineTo(188, 102);
      ctx.lineTo(188, 134);
      ctx.lineTo(148, 134);
      ctx.lineTo(140, 165);
      ctx.moveTo(86, 134);
      ctx.lineTo(68, 174);
      ctx.stroke();

      ctx.font = 'bold 24px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillStyle = '#ffffff';
      ctx.fillText(weaponName.toUpperCase(), s / 2, 54);

      ctx.fillStyle = '#facc15';
      ctx.font = 'bold 28px sans-serif';
      ctx.fillText(`${cost} PTS`, s / 2, 218);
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
}
