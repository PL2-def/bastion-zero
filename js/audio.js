export class SoundEngine {
  constructor() {
    this.ctx = null;
    this.masterGain = null;
    this.musicGain = null;
    this.volume = 0.65;
    this.muted = false;
    this.musicEnabled = true;
    this.musicTimer = null;
    this.noiseBuffer = null;
    this._musicStep = 0;
  }

  init() {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') {
        this.ctx.resume().catch(() => {});
      }
      return;
    }
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;

    this.ctx = new AudioCtx();
    this.masterGain = this.ctx.createGain();
    this.masterGain.gain.value = this.muted ? 0 : this.volume;
    this.masterGain.connect(this.ctx.destination);

    this.musicGain = this.ctx.createGain();
    this.musicGain.gain.value = this.musicEnabled ? 0.13 : 0;
    this.musicGain.connect(this.masterGain);

    const sampleRate = this.ctx.sampleRate;
    const len = sampleRate * 1.5;
    this.noiseBuffer = this.ctx.createBuffer(1, len, sampleRate);
    const data = this.noiseBuffer.getChannelData(0);
    for (let i = 0; i < len; i++) {
      data[i] = Math.random() * 2 - 1;
    }

    if (this.musicEnabled) {
      this.startAmbientLoop();
    }
  }

  setVolume(v) {
    this.volume = Math.max(0, Math.min(1, v));
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(this.muted ? 0 : this.volume, this.ctx.currentTime, 0.02);
    }
  }

  setMuted(m) {
    this.muted = Boolean(m);
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(this.muted ? 0 : this.volume, this.ctx.currentTime, 0.02);
    }
  }

  setMusicEnabled(enabled) {
    this.musicEnabled = Boolean(enabled);
    if (this.musicGain && this.ctx) {
      this.musicGain.gain.setTargetAtTime(this.musicEnabled ? 0.13 : 0, this.ctx.currentTime, 0.08);
    }
    if (this.musicEnabled && this.ctx && !this.musicTimer) {
      this.startAmbientLoop();
    }
  }

  startAmbientLoop() {
    if (this.musicTimer) return;
    // Basse sombre type ambiance Zombies
    const notes = [49, 49, 55, 58.27, 49, 49, 65.41, 55];
    this.musicTimer = window.setInterval(() => {
      if (!this.ctx || !this.musicEnabled || this.muted || this.ctx.state !== 'running') return;
      const now = this.ctx.currentTime;
      const freq = notes[this._musicStep % notes.length];
      this._musicStep++;

      const osc = this.ctx.createOscillator();
      const filter = this.ctx.createBiquadFilter();
      const g = this.ctx.createGain();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(freq, now);

      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(190, now);
      filter.frequency.exponentialRampToValueAtTime(85, now + 0.65);

      g.gain.setValueAtTime(0.001, now);
      g.gain.linearRampToValueAtTime(0.22, now + 0.05);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.68);

      osc.connect(filter);
      filter.connect(g);
      g.connect(this.musicGain);
      osc.start(now);
      osc.stop(now + 0.7);
    }, 700);
  }

  _playNoise(duration, filterType, freqStart, freqEnd, gainVal, delay = 0) {
    if (!this.ctx || !this.noiseBuffer || this.muted) return;
    const now = this.ctx.currentTime + delay;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;

    const filter = this.ctx.createBiquadFilter();
    filter.type = filterType;
    filter.frequency.setValueAtTime(freqStart, now);
    if (freqEnd !== freqStart) {
      filter.frequency.exponentialRampToValueAtTime(Math.max(20, freqEnd), now + duration);
    }

    const g = this.ctx.createGain();
    g.gain.setValueAtTime(gainVal, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + duration);

    src.connect(filter);
    filter.connect(g);
    g.connect(this.masterGain);
    src.start(now);
    src.stop(now + duration);
  }

  _playTone(type, freqStart, freqEnd, duration, gainVal, delay = 0) {
    if (!this.ctx || this.muted) return;
    const now = this.ctx.currentTime + delay;
    const osc = this.ctx.createOscillator();
    osc.type = type;
    osc.frequency.setValueAtTime(freqStart, now);
    if (freqEnd !== freqStart) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(20, freqEnd), now + duration);
    }
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(gainVal, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + duration);

    osc.connect(g);
    g.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + duration);
  }

  playShot(weaponId, distFactor = 1.0, isPap = false) {
    if (!this.ctx || this.muted) return;
    const att = Math.max(0.12, Math.min(1, distFactor));
    if (weaponId === 'pistol') {
      this._playNoise(0.08, 'bandpass', 2200, 460, 0.34 * att);
      this._playTone('triangle', 310, 90, 0.08, 0.28 * att);
    } else if (weaponId === 'smg') {
      this._playNoise(0.06, 'bandpass', 2400, 580, 0.30 * att);
      this._playTone('triangle', 260, 110, 0.06, 0.22 * att);
    } else if (weaponId === 'ar') {
      this._playNoise(0.09, 'bandpass', 1800, 380, 0.36 * att);
      this._playTone('triangle', 220, 75, 0.08, 0.25 * att);
    } else if (weaponId === 'lmg') {
      this._playNoise(0.11, 'lowpass', 1650, 260, 0.44 * att);
      this._playTone('sawtooth', 190, 60, 0.1, 0.30 * att);
    } else if (weaponId === 'shotgun') {
      this._playNoise(0.24, 'lowpass', 2200, 180, 0.65 * att);
      this._playTone('sawtooth', 160, 42, 0.18, 0.42 * att);
    } else if (weaponId === 'railgun') {
      this._playTone('sawtooth', 1300, 190, 0.26, 0.35 * att);
      this._playTone('sine', 2400, 420, 0.18, 0.25 * att);
      this._playNoise(0.14, 'highpass', 1400, 600, 0.24 * att);
    } else if (weaponId === 'raygun') {
      this._playTone('sine', 1650, 380, 0.20, 0.36 * att);
      this._playTone('square', 920, 220, 0.16, 0.18 * att);
    } else if (weaponId === 'plasma') {
      this._playTone('sine', 680, 140, 0.16, 0.32 * att);
      this._playTone('triangle', 980, 260, 0.12, 0.18 * att);
    }

    if (isPap) {
      // Laser harmonique distinctif façon Pack-a-Punch BO
      this._playTone('sine', 1450, 520, 0.14, 0.18 * att);
    }
  }

  playDryFire() {
    this._playTone('square', 950, 700, 0.035, 0.14);
  }

  playReload() {
    this._playTone('triangle', 340, 520, 0.08, 0.16, 0);
    this._playTone('triangle', 540, 760, 0.09, 0.18, 0.16);
  }

  playHitmarker(isHeadshot = false) {
    if (isHeadshot) {
      this._playTone('sine', 1650, 2200, 0.08, 0.28);
      this._playTone('triangle', 2450, 2900, 0.1, 0.22, 0.03);
    } else {
      this._playTone('triangle', 880, 520, 0.055, 0.2);
    }
  }

  playExplosion(distFactor = 1.0) {
    const att = Math.max(0.15, Math.min(1, distFactor));
    this._playNoise(0.55, 'lowpass', 720, 65, 0.72 * att);
    this._playTone('sine', 120, 28, 0.45, 0.52 * att);
  }

  playDamageTaken() {
    this._playNoise(0.12, 'lowpass', 650, 160, 0.34);
    this._playTone('sawtooth', 140, 65, 0.14, 0.24);
  }

  playZombieHit() {
    this._playNoise(0.08, 'bandpass', 540, 180, 0.25);
  }

  playLowShield() {
    this._playTone('sine', 640, 440, 0.11, 0.15);
    this._playTone('sine', 640, 440, 0.11, 0.15, 0.14);
  }

  playStep() {
    this._playNoise(0.05, 'lowpass', 320, 110, 0.1);
  }

  playMelee() {
    this._playNoise(0.11, 'bandpass', 900, 220, 0.28);
    this._playTone('sine', 240, 90, 0.1, 0.2);
  }

  playPickup() {
    this._playTone('sine', 580, 920, 0.09, 0.18);
    this._playTone('sine', 880, 1280, 0.1, 0.16, 0.07);
  }

  playPlankBreak() {
    this._playNoise(0.14, 'bandpass', 480, 160, 0.28);
    this._playTone('sawtooth', 150, 70, 0.12, 0.16);
  }

  playPlankRepair() {
    this._playNoise(0.06, 'highpass', 900, 400, 0.22);
    this._playTone('triangle', 320, 180, 0.07, 0.24);
  }

  playDoorOpen() {
    this._playNoise(0.45, 'lowpass', 340, 120, 0.36);
    this._playTone('sawtooth', 110, 185, 0.38, 0.2);
  }

  playPowerOn() {
    this._playTone('sawtooth', 90, 440, 0.65, 0.28);
    this._playTone('sine', 220, 880, 0.5, 0.22, 0.15);
  }

  playMysteryBoxJingle() {
    const notes = [523.25, 659.25, 783.99, 659.25, 880, 1046.5];
    notes.forEach((n, idx) => {
      this._playTone('sine', n, n, 0.16, 0.18, idx * 0.13);
    });
  }

  playPackAPunch() {
    this._playTone('sawtooth', 260, 780, 0.32, 0.24, 0);
    this._playTone('sine', 520, 1240, 0.35, 0.25, 0.12);
    this._playTone('triangle', 780, 1560, 0.3, 0.22, 0.25);
  }

  playPerkDrink() {
    this._playTone('sine', 440, 620, 0.12, 0.22, 0);
    this._playTone('sine', 620, 880, 0.16, 0.24, 0.1);
    this._playTone('sine', 880, 1180, 0.22, 0.22, 0.22);
  }

  playPowerUp() {
    this._playTone('sine', 523.25, 1046.5, 0.24, 0.28, 0);
    this._playTone('triangle', 783.99, 1567.98, 0.28, 0.22, 0.1);
  }

  playNuke() {
    this._playNoise(1.1, 'lowpass', 900, 45, 0.85);
    this._playTone('sine', 160, 26, 0.95, 0.6);
  }

  playRoundStart(isSpecial = false) {
    if (isSpecial) {
      this._playTone('sawtooth', 110, 82, 0.55, 0.32, 0);
      this._playTone('sawtooth', 164, 110, 0.6, 0.28, 0.25);
    } else {
      this._playTone('sawtooth', 146.83, 196, 0.38, 0.24, 0);
      this._playTone('triangle', 220, 293.66, 0.48, 0.24, 0.22);
    }
  }

  playWaveStart() {
    this.playRoundStart(false);
  }

  playWaveClear() {
    this._playTone('sine', 523.25, 659.25, 0.18, 0.22, 0);
    this._playTone('sine', 659.25, 783.99, 0.22, 0.22, 0.15);
    this._playTone('sine', 783.99, 1046.5, 0.35, 0.24, 0.3);
  }

  playObjectiveTick() {
    this._playTone('sine', 1040, 1040, 0.05, 0.12);
  }

  playPing() {
    this._playTone('sine', 1120, 1480, 0.1, 0.2);
  }

  playDowned() {
    this._playTone('sawtooth', 420, 140, 0.42, 0.26);
    this._playTone('sawtooth', 320, 110, 0.42, 0.22, 0.22);
  }

  playRevive() {
    this._playTone('sine', 440, 660, 0.18, 0.22, 0);
    this._playTone('sine', 660, 990, 0.28, 0.25, 0.14);
  }
}
