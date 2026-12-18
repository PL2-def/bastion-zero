import { DEFAULT_SETTINGS } from './config.js';

const SETTINGS_STORAGE_KEY = 'bastion_zero_settings_v1';

export class InputManager {
  constructor(canvas) {
    this.canvas = canvas;
    this.keys = new Set();
    this.justPressed = new Set();
    this.mouseButtons = new Set();
    this.justClicked = new Set();

    this.lookDeltaX = 0;
    this.lookDeltaY = 0;
    this.wheelDelta = 0;

    this.isLocked = false;
    this.wasLockedInGame = false;
    this.isDragging = false;
    this.lastMouseX = 0;
    this.lastMouseY = 0;
    this.gameplayActive = false;

    this.onPointerLockLost = null;
    this.onPauseKey = null;

    this.settings = this.loadSettings();
    this._bindEvents();
  }

  loadSettings() {
    try {
      const raw = localStorage.getItem(SETTINGS_STORAGE_KEY);
      if (raw) {
        return { ...DEFAULT_SETTINGS, ...JSON.parse(raw) };
      }
    } catch {
      // Ignorer erreur localStorage
    }
    return { ...DEFAULT_SETTINGS };
  }

  saveSettings(partial) {
    this.settings = { ...this.settings, ...partial };
    try {
      localStorage.setItem(SETTINGS_STORAGE_KEY, JSON.stringify(this.settings));
    } catch {
      // Ignorer erreur localStorage
    }
  }

  setGameplayActive(active) {
    this.gameplayActive = active;
    if (!active) {
      this.keys.clear();
      this.mouseButtons.clear();
      this.isDragging = false;
      this.wasLockedInGame = false;
    }
  }

  requestLock() {
    if (!this.canvas || document.pointerLockElement === this.canvas) return;
    try {
      const p = this.canvas.requestPointerLock?.();
      if (p && typeof p.catch === 'function') {
        p.catch(() => {});
      }
    } catch {
      // Le pointer lock peut être refusé dans certains contextes automatisés
    }
  }

  exitLock() {
    this.wasLockedInGame = false;
    if (document.pointerLockElement) {
      try {
        document.exitPointerLock();
      } catch {
        // Ignorer
      }
    }
  }

  _bindEvents() {
    window.addEventListener('keydown', (e) => {
      if (this._isTypingInInput(e.target)) return;

      if (this.gameplayActive) {
        if (['Space', 'Tab', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.code)) {
          e.preventDefault();
        }
      }

      if ((e.code === 'Escape' || e.code === 'KeyP') && !e.repeat) {
        if (this.onPauseKey) this.onPauseKey();
      }

      if (!this.keys.has(e.code)) {
        this.justPressed.add(e.code);
      }
      this.keys.add(e.code);
    });

    window.addEventListener('keyup', (e) => {
      this.keys.delete(e.code);
    });

    window.addEventListener('blur', () => {
      this.keys.clear();
      this.mouseButtons.clear();
      this.isDragging = false;
    });

    document.addEventListener('pointerlockchange', () => {
      const locked = document.pointerLockElement === this.canvas;
      if (this.isLocked && !locked && this.gameplayActive && this.wasLockedInGame) {
        this.isLocked = false;
        this.wasLockedInGame = false;
        if (this.onPointerLockLost) this.onPointerLockLost();
      } else {
        this.isLocked = locked;
        if (locked && this.gameplayActive) {
          this.wasLockedInGame = true;
        }
      }
    });

    this.canvas.addEventListener('mousedown', (e) => {
      if (!this.gameplayActive) return;
      this.mouseButtons.add(e.button);
      this.justClicked.add(e.button);
      this.lastMouseX = e.clientX;
      this.lastMouseY = e.clientY;
      if (e.button === 0 && !this.isLocked) {
        this.isDragging = true;
        this.requestLock();
      }
    });

    window.addEventListener('mouseup', (e) => {
      this.mouseButtons.delete(e.button);
      if (e.button === 0) {
        this.isDragging = false;
      }
    });

    window.addEventListener('mousemove', (e) => {
      if (!this.gameplayActive) return;
      if (this.isLocked) {
        // Garde contre les pics brusques de movementX/Y lors du verrouillage
        const mx = Math.abs(e.movementX) < 250 ? e.movementX : 0;
        const my = Math.abs(e.movementY) < 250 ? e.movementY : 0;
        this.lookDeltaX += mx;
        this.lookDeltaY += my;
      } else if (this.isDragging) {
        const dx = e.clientX - this.lastMouseX;
        const dy = e.clientY - this.lastMouseY;
        this.lastMouseX = e.clientX;
        this.lastMouseY = e.clientY;
        this.lookDeltaX += dx;
        this.lookDeltaY += dy;
      }
    });

    this.canvas.addEventListener('contextmenu', (e) => {
      if (this.gameplayActive) e.preventDefault();
    });

    window.addEventListener('wheel', (e) => {
      if (!this.gameplayActive) return;
      this.wheelDelta += Math.sign(e.deltaY);
    }, { passive: true });
  }

  _isTypingInInput(target) {
    if (!target) return false;
    const tag = target.tagName;
    return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT';
  }

  isDown(code) {
    return this.keys.has(code);
  }

  consumePress(code) {
    if (this.justPressed.has(code)) {
      this.justPressed.delete(code);
      return true;
    }
    return false;
  }

  isMouseDown(btn = 0) {
    return this.mouseButtons.has(btn);
  }

  consumeClick(btn = 0) {
    if (this.justClicked.has(btn)) {
      this.justClicked.delete(btn);
      return true;
    }
    return false;
  }

  consumeLookDelta() {
    const dx = this.lookDeltaX;
    const dy = this.lookDeltaY;
    this.lookDeltaX = 0;
    this.lookDeltaY = 0;
    return { dx, dy };
  }

  consumeWheelDelta() {
    const w = this.wheelDelta;
    this.wheelDelta = 0;
    return w;
  }

  endFrame() {
    this.justPressed.clear();
    this.justClicked.clear();
    this.lookDeltaX = 0;
    this.lookDeltaY = 0;
    this.wheelDelta = 0;
  }
}
