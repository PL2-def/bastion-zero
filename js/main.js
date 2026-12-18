import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { PLAYER_COLORS, ARMORY_ITEMS, MERCENARIES, BO_POINTS, WEAPONS, POWERUPS, GAME_MODES, DIFFICULTIES, AMMO_MODS } from './config.js';
import { SoundEngine } from './audio.js';
import { InputManager } from './input.js';
import { ArenaMap } from './map.js';
import { FXManager } from './fx.js';
import { WeaponSystem } from './weapons.js';
import { LocalPlayer } from './player.js';
import { RemotePlayerManager } from './remote-player.js';
import { MercenaryManager } from './mercenaries.js';
import { BotAlly } from './bot-ally.js';
import { EnemyManager } from './enemies.js';
import { NetworkManager } from './net.js';
import { HUDManager } from './hud.js';
import { TextureFactory } from './textures.js';

const BEST_ENDLESS_KEY = 'bastion_zero_zombies_best_v2';

class BastionZeroGame {
  constructor() {
    this.canvas = document.getElementById('game-canvas');
    this.renderer = new THREE.WebGLRenderer({ canvas: this.canvas, antialias: true, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.setSize(window.innerWidth, window.innerHeight);
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.08;
    this.renderer.autoClear = false;

    const studioEnv = TextureFactory.createStudioEnvironment(this.renderer);
    this.mainScene = new THREE.Scene();
    this.mainScene.environment = studioEnv;
    this.mainCamera = new THREE.PerspectiveCamera(78, window.innerWidth / window.innerHeight, 0.1, 480);

    this.composer = new EffectComposer(this.renderer);
    this.renderPass = new RenderPass(this.mainScene, this.mainCamera);
    this.bloomPass = new UnrealBloomPass(
      new THREE.Vector2(Math.max(1, Math.floor(window.innerWidth / 2)), Math.max(1, Math.floor(window.innerHeight / 2))),
      0.36,
      0.45,
      0.86
    );
    this.outputPass = new OutputPass();
    this.composer.addPass(this.renderPass);
    this.composer.addPass(this.bloomPass);
    this.composer.addPass(this.outputPass);
    this.useBloom = true;

    // Lampe tactique d'épaule du joueur pour révéler les reliefs PBR des zombies et alliés dans l'obscurité
    this.flashlight = new THREE.SpotLight(0xeef6ff, 3.2, 32, Math.PI / 3.8, 0.58, 1.2);
    this.flashlight.position.set(0.18, -0.12, 0.05);
    this.flashlight.target.position.set(0, -0.08, -6);
    this.mainCamera.add(this.flashlight);
    this.mainCamera.add(this.flashlight.target);
    this.mainScene.add(this.mainCamera);

    this.sound = new SoundEngine();
    this.input = new InputManager(this.canvas);
    this.map = new ArenaMap(this.mainScene);
    this.fx = new FXManager(this.mainScene, document.getElementById('floating-overlay'));
    this.weapons = new WeaponSystem(this.mainScene);
    this.weapons.weaponScene.environment = studioEnv;
    this.player = new LocalPlayer();
    this.remotePlayers = new RemotePlayerManager(this.mainScene, document.getElementById('floating-overlay'));
    this.mercenaries = new MercenaryManager(this.mainScene, document.getElementById('floating-overlay'));
    this.botAlly = new BotAlly(this.mainScene);
    this.enemies = new EnemyManager(this.mainScene);
    this.net = new NetworkManager();
    this.hud = new HUDManager();

    this.appState = 'MENU';
    this.matchConfig = { mode: 'zombies', difficulty: 'veteran', isCoop: false };
    this.powerupTimers = { instaKill: 0, doublePoints: 0, fireSale: 0 };
    this.contract = null;
    this.contractTickSound = 0;
    this.ammoModCooldown = 0;
    this.matchTime = 0;
    this.multiKillCount = 0;
    this.multiKillTimer = 0;
    this.headshotStreak = 0;
    this.firstBloodDone = false;
    this.firstElemModMedal = false;
    this.firstGibMedal = false;
    this.reviveHoldTimer = 0;
    this.reviveTargetId = null;
    this.repairHoldTimer = 0;
    this.repairTargetId = null;
    this.netSyncAccum = 0;
    this.lastTime = performance.now();
    this.elapsed = 0;

    this._initSettingsUI();
    this._initMenuAndModals();
    this._initNetworkCallbacks();
    if (document.readyState === 'complete') {
      setTimeout(() => this._checkUrlInvite(), 150);
    } else {
      window.addEventListener('load', () => setTimeout(() => this._checkUrlInvite(), 150), { once: true });
    }

    window.addEventListener('resize', () => this._onResize());
    requestAnimationFrame((t) => this._loop(t));
  }

  _applyGraphicsQuality(quality = 'ultra') {
    const q = quality === 'low' || quality === 'high' ? quality : 'ultra';
    this.useBloom = q === 'ultra';
    this.bloomPass.enabled = this.useBloom;
    this.map.setShadowQuality(q);
    this.map.setMaxActiveLights(q === 'ultra' ? 6 : (q === 'high' ? 4 : 2));
    this.renderer.shadowMap.enabled = q !== 'low';
    this.renderer.shadowMap.needsUpdate = true;
    const pr = q === 'low' ? 1 : (q === 'high' ? Math.min(window.devicePixelRatio, 1.25) : Math.min(window.devicePixelRatio, 1.5));
    this.renderer.setPixelRatio(pr);
    this.composer.setPixelRatio(pr);
    const w = window.innerWidth;
    const h = window.innerHeight;
    this.renderer.setSize(w, h);
    this.composer.setSize(w, h);
    this.bloomPass.setSize(Math.max(1, Math.floor(w / 2)), Math.max(1, Math.floor(h / 2)));
  }

  _renderMainScene() {
    if (this.useBloom) {
      this.composer.render();
    } else {
      this.renderer.clear();
      this.renderer.render(this.mainScene, this.mainCamera);
    }
  }

  _onResize() {
    const w = window.innerWidth;
    const h = window.innerHeight;
    this.renderer.setSize(w, h);
    this.composer.setSize(w, h);
    this.bloomPass.setSize(Math.max(1, Math.floor(w / 2)), Math.max(1, Math.floor(h / 2)));
    this.mainCamera.aspect = w / h;
    this.mainCamera.updateProjectionMatrix();
    this.weapons.weaponCamera.aspect = w / h;
    this.weapons.weaponCamera.updateProjectionMatrix();
  }

  _getSelectedColorObj() {
    return PLAYER_COLORS.find((c) => c.id === this.input.settings.playerColor) || PLAYER_COLORS[0];
  }

  _getProfile() {
    const nameEl = document.getElementById('input-name');
    const name = (nameEl?.value || this.input.settings.playerName || 'Agent').trim() || 'Agent';
    return { name, color: this._getSelectedColorObj().hex };
  }

  _initSettingsUI() {
    const s = this.input.settings;
    this.sound.setVolume(s.volume);
    this.sound.setMuted(s.muted);
    this.sound.setMusicEnabled(s.music);
    this.mainCamera.fov = s.fov;
    this.mainCamera.updateProjectionMatrix();
    this.weapons.setGloveColor(this._getSelectedColorObj().hex);

    document.getElementById('input-name').value = s.playerName;
    document.getElementById('opt-sens').value = s.sensitivity;
    document.getElementById('val-sens').textContent = Number(s.sensitivity).toFixed(1);
    document.getElementById('opt-fov').value = s.fov;
    document.getElementById('val-fov').textContent = `${s.fov}°`;
    document.getElementById('opt-vol').value = Math.round(s.volume * 100);
    document.getElementById('val-vol').textContent = `${Math.round(s.volume * 100)}%`;
    document.getElementById('opt-music').checked = s.music;
    document.getElementById('opt-mute').checked = s.muted;
    const qEl = document.getElementById('opt-quality');
    if (qEl) qEl.value = s.graphicsQuality || 'ultra';
    const shEl = document.getElementById('opt-shake');
    if (shEl) shEl.checked = s.screenShake !== false;
    const goreEl = document.getElementById('opt-gore');
    if (goreEl) goreEl.value = s.goreLevel || 'extreme';
    this.fx.setGoreLevel(s.goreLevel || 'extreme');
    this.enemies.setGoreLevel(s.goreLevel || 'extreme');
    this._applyGraphicsQuality(s.graphicsQuality || 'ultra');

    const swatches = document.getElementById('color-picker');
    for (const c of PLAYER_COLORS) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'swatch' + (c.id === s.playerColor ? ' selected' : '');
      btn.style.background = c.hex;
      btn.title = c.label;
      btn.addEventListener('click', () => {
        swatches.querySelectorAll('.swatch').forEach((el) => el.classList.remove('selected'));
        btn.classList.add('selected');
        this.input.saveSettings({ playerColor: c.id });
        this.weapons.setGloveColor(c.hex);
      });
      swatches.appendChild(btn);
    }

    document.getElementById('input-name').addEventListener('change', (e) => {
      this.input.saveSettings({ playerName: e.target.value.trim() || 'Agent' });
    });

    const bestEndless = Number(localStorage.getItem(BEST_ENDLESS_KEY) || 0);
    document.getElementById('best-endless-badge').textContent = `RECORD SURVIE : MANCHE ${bestEndless}`;
    this._applyKeyboardLayoutDisplay(s.keyboardLayout || 'azerty');
  }

  _applyKeyboardLayoutDisplay(layout) {
    const isQwerty = layout === 'qwerty';
    document.getElementById('btn-layout-azerty')?.classList.toggle('active', !isQwerty);
    document.getElementById('btn-layout-qwerty')?.classList.toggle('active', isQwerty);
    const keysMove = document.getElementById('keys-move');
    if (keysMove) {
      keysMove.innerHTML = isQwerty
        ? '<kbd class="keycap">W</kbd><kbd class="keycap">A</kbd><kbd class="keycap">S</kbd><kbd class="keycap">D</kbd>'
        : '<kbd class="keycap">Z</kbd><kbd class="keycap">Q</kbd><kbd class="keycap">S</kbd><kbd class="keycap">D</kbd>';
    }
    const adsAlt = document.getElementById('key-ads-alt');
    if (adsAlt) adsAlt.textContent = isQwerty ? 'Q' : 'A';
  }

  _switchSettingsTab(tabName) {
    const isControls = tabName === 'controls';
    document.getElementById('tab-btn-general')?.classList.toggle('active', !isControls);
    document.getElementById('tab-btn-controls')?.classList.toggle('active', isControls);
    document.getElementById('settings-tab-general')?.classList.toggle('hidden', isControls);
    document.getElementById('settings-tab-controls')?.classList.toggle('hidden', !isControls);
  }

  _renderRoomsBrowser(rooms = [], scanning = false) {
    const listEl = document.getElementById('rooms-list');
    const badgeEl = document.getElementById('rooms-count-badge');
    if (!listEl || !badgeEl) return;

    const selectedTransport = document.getElementById('coop-transport')?.value || 'webrtc';
    const filtered = rooms.filter((r) => r.transport === selectedTransport || r.transport === 'local');
    badgeEl.textContent = String(filtered.length);

    if (filtered.length === 0) {
      listEl.innerHTML = `<div class="rooms-empty">${
        scanning
          ? 'Recherche des salles publiques ouvertes...'
          : 'Aucune salle ouverte pour le moment. Créez une salle ci-dessus ou cliquez sur Actualiser.'
      }</div>`;
      return;
    }

    listEl.innerHTML = '';
    for (const r of filtered) {
      const modeLbl = GAME_MODES[r.mode]?.id === 'extraction' ? 'Extraction' : 'Survie Zombies';
      const diffLbl = DIFFICULTIES[r.difficulty]?.label || 'Vétéran';
      const full = r.playersCount >= (r.maxPlayers || 4);
      const item = document.createElement('div');
      item.className = 'room-item';
      item.style.borderLeftColor = r.hostColor || '#00f0ff';

      const infoDiv = document.createElement('div');
      const titleDiv = document.createElement('div');
      titleDiv.className = 'room-item-title';
      titleDiv.textContent = r.roomName || `Salle de ${r.hostName}`;

      const metaDiv = document.createElement('div');
      metaDiv.className = 'room-item-meta';
      metaDiv.innerHTML = `
        <span>Hôte : <strong style="color:${r.hostColor || '#00f0ff'}"></strong></span>
        <span>• ${modeLbl} (${diffLbl})</span>
        <span>• ${r.transport === 'local' ? 'Local' : 'P2P'}</span>
        ${r.inProgress ? '<span style="color:#ff9d00">• En cours</span>' : ''}
      `;
      metaDiv.querySelector('strong').textContent = r.hostName || 'Agent';
      infoDiv.append(titleDiv, metaDiv);

      const rightDiv = document.createElement('div');
      rightDiv.style.display = 'flex';
      rightDiv.style.alignItems = 'center';
      rightDiv.style.gap = '8px';
      rightDiv.innerHTML = `
        <span class="room-slots-pill">${r.playersCount}/${r.maxPlayers || 4}</span>
        <button type="button" class="btn small primary" ${full ? 'disabled' : ''}>
          ${full ? 'COMPLET' : 'REJOINDRE'}
        </button>
      `;
      if (!full) {
        rightDiv.querySelector('button').addEventListener('click', () => {
          this._joinSelectedRoom(r);
        });
      }

      item.append(infoDiv, rightDiv);
      listEl.appendChild(item);
    }
  }

  async _joinSelectedRoom(room) {
    this.sound.init();
    try {
      this._setCoopStatus?.(`Connexion à la salle "${room.roomName}"...`, '');
      await this.net.joinRoom(room.roomId, this._getProfile(), room.transport, room.roomName);
      if (this.appState !== 'PLAYING') {
        this._enterLobby();
      }
    } catch (err) {
      this._setCoopStatus?.(err.message, 'err');
      this.net.refreshRooms(document.getElementById('coop-transport').value);
    }
  }

  _initMenuAndModals() {
    const showScreen = (id) => {
      for (const sid of ['screen-menu', 'screen-lobby', 'modal-radio', 'modal-armory', 'modal-pause', 'modal-settings', 'modal-guide', 'screen-end']) {
        document.getElementById(sid)?.classList.toggle('hidden', sid !== id);
      }
    };
    this._showScreen = showScreen;

    document.getElementById('btn-start-solo').addEventListener('click', () => {
      this.sound.init();
      this.net.disconnect();
      const mode = document.getElementById('solo-mode').value;
      const difficulty = document.getElementById('solo-diff').value;
      this._startMatch({ mode, difficulty, isCoop: false, players: [] });
    });

    const setCoopStatus = (msg, cls = '') => {
      const box = document.getElementById('coop-status');
      if (!box) return;
      box.textContent = msg;
      box.className = `status-box ${cls}`;
    };
    this._setCoopStatus = setCoopStatus;

    document.getElementById('btn-host-coop').addEventListener('click', async () => {
      this.sound.init();
      const transport = document.getElementById('coop-transport').value;
      const profile = this._getProfile();
      const customName = document.getElementById('input-room-name').value.trim() || `Escouade de ${profile.name}`;
      try {
        setCoopStatus(`Création de la salle "${customName}"...`, '');
        await this.net.hostRoom(customName, profile, transport);
        this.net.setLobbyConfig({
          mode: document.getElementById('lobby-mode').value,
          difficulty: document.getElementById('lobby-diff').value
        });
        this._enterLobby();
      } catch (err) {
        setCoopStatus(err.message, 'err');
      }
    });

    document.getElementById('btn-refresh-rooms').addEventListener('click', () => {
      this.net.refreshRooms(document.getElementById('coop-transport').value);
    });
    document.getElementById('coop-transport').addEventListener('change', (e) => {
      this.net.refreshRooms(e.target.value);
    });

    document.getElementById('btn-copy-invite').addEventListener('click', async () => {
      const url = new URL(window.location.href);
      url.searchParams.set('room', this.net.roomId);
      url.searchParams.set('name', this.net.roomName);
      if (this.net.transport === 'local') url.searchParams.set('transport', 'local');
      else url.searchParams.delete('transport');
      try {
        await navigator.clipboard.writeText(url.toString());
        document.getElementById('btn-copy-invite').textContent = '✓ Lien copié !';
        setTimeout(() => {
          document.getElementById('btn-copy-invite').textContent = '🔗 Copier lien direct vers la salle';
        }, 2000);
      } catch {
        window.prompt('Copiez ce lien direct vers votre salle :', url.toString());
      }
    });

    document.getElementById('lobby-mode').addEventListener('change', (e) => {
      this.net.setLobbyConfig({ mode: e.target.value });
    });
    document.getElementById('lobby-diff').addEventListener('change', (e) => {
      this.net.setLobbyConfig({ difficulty: e.target.value });
    });

    const sendChat = () => {
      const inp = document.getElementById('lobby-chat-input');
      const txt = inp.value.trim();
      if (!txt) return;
      this.net.sendChat(txt);
      inp.value = '';
    };
    document.getElementById('btn-lobby-chat').addEventListener('click', sendChat);
    document.getElementById('lobby-chat-input').addEventListener('keydown', (e) => {
      if (e.key === 'Enter') sendChat();
    });

    document.getElementById('btn-lobby-leave').addEventListener('click', () => {
      this.net.disconnect();
      this.appState = 'MENU';
      showScreen('screen-menu');
      this.net.refreshRooms(document.getElementById('coop-transport').value);
    });

    document.getElementById('btn-lobby-start').addEventListener('click', () => {
      this.net.startMatchBroadcast(this.net.lobbyConfig);
    });

    document.getElementById('btn-open-guide').addEventListener('click', () => showScreen('modal-guide'));
    document.getElementById('btn-close-guide').addEventListener('click', () => showScreen('screen-menu'));

    let returnFromSettings = 'screen-menu';
    document.getElementById('btn-open-settings').addEventListener('click', () => {
      returnFromSettings = 'screen-menu';
      this._switchSettingsTab('general');
      showScreen('modal-settings');
    });
    document.getElementById('btn-open-controls').addEventListener('click', () => {
      returnFromSettings = 'screen-menu';
      this._switchSettingsTab('controls');
      showScreen('modal-settings');
    });
    document.getElementById('btn-pause-settings').addEventListener('click', () => {
      returnFromSettings = 'modal-pause';
      this._switchSettingsTab('general');
      showScreen('modal-settings');
    });
    document.getElementById('btn-pause-controls').addEventListener('click', () => {
      returnFromSettings = 'modal-pause';
      this._switchSettingsTab('controls');
      showScreen('modal-settings');
    });
    document.getElementById('tab-btn-general').addEventListener('click', () => this._switchSettingsTab('general'));
    document.getElementById('tab-btn-controls').addEventListener('click', () => this._switchSettingsTab('controls'));

    document.getElementById('btn-layout-azerty').addEventListener('click', () => {
      this.input.saveSettings({ keyboardLayout: 'azerty' });
      this._applyKeyboardLayoutDisplay('azerty');
    });
    document.getElementById('btn-layout-qwerty').addEventListener('click', () => {
      this.input.saveSettings({ keyboardLayout: 'qwerty' });
      this._applyKeyboardLayoutDisplay('qwerty');
    });
    document.getElementById('btn-close-settings').addEventListener('click', () => {
      const sens = Number(document.getElementById('opt-sens').value);
      const fov = Number(document.getElementById('opt-fov').value);
      const volume = Number(document.getElementById('opt-vol').value) / 100;
      const music = document.getElementById('opt-music').checked;
      const muted = document.getElementById('opt-mute').checked;
      const graphicsQuality = document.getElementById('opt-quality')?.value || 'ultra';
      const screenShake = document.getElementById('opt-shake')?.checked ?? true;
      const goreLevel = document.getElementById('opt-gore')?.value || 'extreme';
      this.input.saveSettings({ sensitivity: sens, fov, volume, music, muted, graphicsQuality, screenShake, goreLevel });
      this.sound.setVolume(volume);
      this.sound.setMusicEnabled(music);
      this.sound.setMuted(muted);
      this.fx.setGoreLevel(goreLevel);
      this.enemies.setGoreLevel(goreLevel);
      this._applyGraphicsQuality(graphicsQuality);
      this.mainCamera.fov = fov;
      this.mainCamera.updateProjectionMatrix();
      showScreen(returnFromSettings);
    });

    document.getElementById('opt-sens').addEventListener('input', (e) => {
      document.getElementById('val-sens').textContent = Number(e.target.value).toFixed(1);
    });
    document.getElementById('opt-fov').addEventListener('input', (e) => {
      document.getElementById('val-fov').textContent = `${e.target.value}°`;
    });
    document.getElementById('opt-vol').addEventListener('input', (e) => {
      document.getElementById('val-vol').textContent = `${e.target.value}%`;
    });

    document.getElementById('btn-close-armory').addEventListener('click', () => this._closeArmory());
    document.getElementById('btn-close-radio').addEventListener('click', () => this._closeRadioPost());
    document.getElementById('btn-resume').addEventListener('click', () => this._resumePlay());
    document.getElementById('btn-quit-match').addEventListener('click', () => this._quitToMenu());
    document.getElementById('btn-replay').addEventListener('click', () => {
      if (this.matchConfig.isCoop && this.net.mode === 'host') {
        this.net.startMatchBroadcast(this.net.lobbyConfig);
      } else if (!this.matchConfig.isCoop) {
        this._startMatch(this.matchConfig);
      } else {
        this._enterLobby();
      }
    });
    document.getElementById('btn-end-menu').addEventListener('click', () => this._quitToMenu());
    document.getElementById('btn-skip-intermission').addEventListener('click', () => {
      if (this.net.isHost()) this.enemies.skipIntermission();
    });

    this.input.onPointerLockLost = () => {
      if (this.appState === 'PLAYING') this._pauseMatch();
    };
    this.input.onPauseKey = () => {
      if (this.appState === 'PLAYING') this._pauseMatch();
      else if (this.appState === 'PAUSED') this._resumePlay();
      else if (this.appState === 'ARMORY') this._closeArmory();
      else if (this.appState === 'RADIO') this._closeRadioPost();
    };

    this.player.onDamageTakenUI = (attackerPos) => {
      this.hud.triggerDamageFlash(this.player.pos, this.player.yaw, attackerPos);
    };

    window.addEventListener('keydown', (e) => {
      if (e.code === 'KeyM' && document.activeElement?.tagName !== 'INPUT') {
        const nextMute = !this.sound.muted;
        this.sound.setMuted(nextMute);
        this.input.saveSettings({ muted: nextMute });
        document.getElementById('opt-mute').checked = nextMute;
      }
      if (this.appState === 'PLAYING' && e.code === 'Enter' && this.net.isHost()) {
        this.enemies.skipIntermission();
      }
      if (this.appState === 'ARMORY') {
        if (e.code === 'KeyE') {
          this._closeArmory();
          return;
        }
        const idxMap = { Digit1: 0, Digit2: 1, Digit3: 2, Digit4: 3, Digit5: 4, Digit6: 5, Digit7: 6 };
        if (idxMap[e.code] !== undefined) {
          const item = ARMORY_ITEMS[idxMap[e.code]];
          if (item) this._buyArmoryItem(item.id);
        }
      } else if (this.appState === 'RADIO') {
        if (e.code === 'KeyE') {
          this._closeRadioPost();
          return;
        }
        const radioMap = {
          Digit1: 0, Digit2: 1, Digit3: 2, Digit4: 3, Digit5: 4,
          Digit6: 5, Digit7: 6, Digit8: 7, Digit9: 8, Digit0: 9
        };
        if (radioMap[e.code] !== undefined) {
          const merc = MERCENARIES[radioMap[e.code]];
          if (merc) this._hireMercenary(merc.id);
        }
      }
    });
  }

  _initNetworkCallbacks() {
    this.net.onStatus = (msg, level) => {
      this._setCoopStatus?.(msg, level === 'ok' ? 'ok' : (level === 'warn' ? 'warn' : ''));
    };

    this.net.onRoomsUpdate = (rooms, scanning) => {
      this._renderRoomsBrowser(rooms, scanning);
    };

    this.net.onLobbyUpdate = (players, config, roomName) => {
      const titleEl = document.getElementById('lobby-room-name-display');
      if (titleEl) titleEl.textContent = roomName || this.net.roomName || 'SALLE D\'ESCOUADE';
      document.getElementById('lobby-transport-badge').textContent =
        this.net.transport === 'local' ? 'SALLE RÉSEAU LOCAL' : 'SALLE PUBLIQUE P2P';

      const listEl = document.getElementById('lobby-players');
      listEl.innerHTML = '';
      for (const p of players) {
        const row = document.createElement('div');
        row.className = 'player-row';
        row.style.borderLeftColor = p.color || '#00f0ff';
        row.innerHTML = `
          <span><strong>${p.name}</strong> ${p.isHost ? '(Hôte)' : ''}</span>
          <span class="muted">${p.isHost ? 'Hôte' : `${p.rtt || 0} ms`}</span>
        `;
        listEl.appendChild(row);
      }

      const isHost = this.net.mode === 'host';
      document.getElementById('lobby-mode').value = config.mode || 'zombies';
      document.getElementById('lobby-diff').value = config.difficulty || 'veteran';
      document.getElementById('lobby-mode').disabled = !isHost;
      document.getElementById('lobby-diff').disabled = !isHost;
      document.getElementById('btn-lobby-start').classList.toggle('hidden', !isHost);
      document.getElementById('lobby-wait-msg').classList.toggle('hidden', isHost);
    };

    this.net.onChat = (msg) => {
      const log = document.getElementById('lobby-chat-log');
      const line = document.createElement('div');
      const author = msg.from || msg.name || 'Allié';
      line.innerHTML = `<strong style="color:${msg.color || '#00f0ff'}"></strong> `;
      line.querySelector('strong').textContent = `${author}:`;
      line.appendChild(document.createTextNode(msg.text));
      log.appendChild(line);
      log.scrollTop = log.scrollHeight;
    };

    this.net.onGameStart = (payload) => {
      this._startMatch({
        mode: payload.mode || 'zombies',
        difficulty: payload.difficulty || 'veteran',
        isCoop: true,
        players: payload.players || []
      });
    };

    this.net.onDisconnect = (reason) => {
      if (this.appState === 'PLAYING' || this.appState === 'LOBBY') {
        this._quitToMenu();
        this._setCoopStatus?.(reason || 'Déconnecté du salon.', 'err');
      }
    };

    this.net.onMessage = (msg, fromId) => {
      if (!msg || !msg.type) return;

      if (msg.type === 'fire_fx' && msg.from !== this.net.localId) {
        this.fx.spawnTracer(
          new THREE.Vector3(msg.sx, msg.sy, msg.sz),
          new THREE.Vector3(msg.ex, msg.ey, msg.ez),
          0xffaa44,
          0.02,
          0.08
        );
        const rp = this.remotePlayers.players.get(msg.from);
        if (rp) {
          const d = rp.pos.distanceTo(this.player.pos);
          this.sound.playShot(msg.w, Math.max(0.1, 1 - d / 45), false);
        }
        if (this.net.mode === 'host') this.net.broadcast(msg);
        return;
      }

      if (msg.type === 'tactical_ping') {
        if (msg.from !== this.net.localId) {
          this.fx.spawnPing(new THREE.Vector3(msg.x, msg.y, msg.z), msg.pingType, msg.label, msg.color);
          this.sound.playPing();
        }
        if (this.net.mode === 'host') this.net.broadcast(msg);
        return;
      }

      if (msg.type === 'player_left') {
        this.remotePlayers.removePlayer(msg.id);
        this.hud.addKillfeed('Un coéquipier a quitté la partie', '#ff9d00');
        return;
      }

      if (this.net.mode === 'host') {
        if (msg.type === 'player_state') {
          this.remotePlayers.upsertFromState(msg);
        } else if (msg.type === 'damage_enemy') {
          this._handleEnemyHit(
            msg.enemyId,
            msg.amount,
            msg.isHead,
            msg.weapon,
            new THREE.Vector3(msg.hx, msg.hy, msg.hz),
            fromId,
            null,
            msg.hitZone || (msg.isHead ? 'head' : 'torso'),
            null
          );
        } else if (msg.type === 'damage_barrel') {
          this._handleBarrelHit(msg.barrelId, msg.amount, fromId);
        } else if (msg.type === 'explosion_damage') {
          this._handleExplosionDamage(new THREE.Vector3(msg.x, msg.y, msg.z), msg.radius, msg.amount, fromId);
        } else if (msg.type === 'revive_ally') {
          if (msg.targetId === this.net.localId && this.player.downed) {
            this.player.revive(80, 60);
            this.sound.playRevive();
            this.hud.addKillfeed('Réanimé par un coéquipier !', '#22ff88');
          } else {
            this.net.broadcast({ type: 'game_event', event: 'revive', targetId: msg.targetId });
          }
        } else if (msg.type === 'pickup_claim') {
          const pk = this.fx.pickups.get(msg.pickupId);
          if (pk) {
            this._activatePowerUp(pk.type, fromId);
            this.fx.removePickup(msg.pickupId);
          }
        } else if (msg.type === 'open_door') {
          if (this.map.openDoor(msg.doorId)) {
            this.sound.playDoorOpen();
            this.net.broadcast({ type: 'game_event', event: 'door_opened', doorId: msg.doorId });
          }
        } else if (msg.type === 'turn_power') {
          if (!this.map.powerOn) {
            this.map.setPower(true);
            this.sound.playPowerOn();
            this.net.broadcast({ type: 'game_event', event: 'power_on' });
          }
        } else if (msg.type === 'repair_barricade') {
          this.map.repairPlank(msg.barricadeId);
        } else if (msg.type === 'mystery_box_use') {
          if (this.map.mysteryBox.state === 'IDLE') {
            this.map.triggerMysteryBox(msg.weaponId, this.powerupTimers.fireSale > 0);
            this.sound.playMysteryBoxJingle();
          }
        } else if (msg.type === 'mystery_box_claim') {
          this.map.claimMysteryBox();
        } else if (msg.type === 'activate_trap') {
          const tr = this.map.traps.find((t) => t.id === msg.trapId);
          if (tr && this.map.powerOn && tr.activeTimer <= 0 && tr.cooldownTimer <= 0) {
            tr.activeTimer = tr.duration;
            tr.cooldownTimer = tr.cooldown;
            this.sound.playTeslaZap();
            this.net.broadcast({ type: 'game_event', event: 'trap_activated', trapId: tr.id });
          }
        }
        return;
      }

      if (this.net.mode === 'client') {
        if (msg.type === 'world_snapshot') {
          this.enemies.applyNetworkState(msg.enemies, this.map, this.fx, this.sound);
          this.fx.syncPickups(msg.pickups || []);
          for (const ps of msg.players || []) {
            if (ps.id !== this.net.localId) {
              this.remotePlayers.upsertFromState(ps);
            }
          }
          if (msg.barrels) {
            for (const b of this.map.barrels) {
              b.alive = Boolean(msg.barrels[b.id]);
              b.mesh.visible = b.alive;
            }
            this.map.markBarrelsDirty();
          }
          if (msg.doors) {
            for (const did of msg.doors) this.map.openDoor(did);
          }
          if (msg.powerOn !== undefined && msg.powerOn !== this.map.powerOn) {
            this.map.setPower(msg.powerOn);
          }
          if (msg.barricades) {
            this.map.barricades.forEach((b, idx) => {
              const targetPlanks = msg.barricades[idx];
              if (targetPlanks !== undefined && targetPlanks !== b.planks) {
                b.planks = targetPlanks;
                b.plankMeshes.forEach((pm, pIdx) => { pm.visible = pIdx < targetPlanks; });
              }
            });
          }
          if (msg.mb && msg.mb.state === 'ROLLING' && this.map.mysteryBox.state === 'IDLE') {
            this.map.triggerMysteryBox(msg.mb.w);
          } else if (msg.mb && msg.mb.state === 'IDLE' && this.map.mysteryBox.state !== 'IDLE') {
            this.map.claimMysteryBox();
          }
        } else if (msg.type === 'game_event') {
          this._handleClientGameEvent(msg);
        }
      }
    };
  }

  _checkUrlInvite() {
    const params = new URLSearchParams(window.location.search);
    const room = params.get('room');
    const roomName = params.get('name') || 'Salle Invitée';
    const transport = params.get('transport') === 'local' ? 'local' : 'webrtc';
    if (transport === 'local') {
      document.getElementById('coop-transport').value = 'local';
    }
    this.net.refreshRooms(document.getElementById('coop-transport').value);
    if (room) {
      this._setCoopStatus?.(`Salle "${roomName}" détectée dans le lien — connexion automatique...`, 'ok');
      setTimeout(() => {
        this._joinSelectedRoom({ roomId: room, roomName, transport });
      }, 350);
    }
  }

  _enterLobby() {
    this.appState = 'LOBBY';
    document.getElementById('lobby-chat-log').innerHTML = '';
    this._showScreen('screen-lobby');
    this.net.onLobbyUpdate?.(this.net.playersList, this.net.lobbyConfig);
  }

  _startMatch(cfg) {
    this.matchConfig = cfg;
    this.appState = 'PLAYING';
    this.powerupTimers = { instaKill: 0, doublePoints: 0, fireSale: 0 };
    this.contract = null;
    this.contractTickSound = 0;
    this.ammoModCooldown = 0;
    this.matchTime = 0;
    this.multiKillCount = 0;
    this.multiKillTimer = 0;
    this.headshotStreak = 0;
    this.firstBloodDone = false;
    this.firstElemModMedal = false;
    this.firstGibMedal = false;
    this._showScreen(null);
    this.hud.setVisible(true);
    this.hud.clearKillfeed();
    this.fx.clear();
    this.remotePlayers.clear();
    this.mercenaries.clear();
    this.botAlly.setEnabled(false);
    this.map.resetMatchState();
    this.sound.setCombatIntensity(0);

    const players = cfg.players && cfg.players.length > 0 ? cfg.players : [{ id: this.net.localId }];
    const myIdx = Math.max(0, players.findIndex((p) => p.id === this.net.localId));
    const spawnPos = this.map.playerSpawns[myIdx % this.map.playerSpawns.length];

    this.player.reset(spawnPos);
    this.weapons.reset();
    this.weapons.setGloveColor(this._getSelectedColorObj().hex);
    this.enemies.startMatch(cfg.mode, cfg.difficulty, players.length);

    this.enemies.onWaveEvent = (ev, data) => {
      if (ev === 'wave_start') {
        this.player.repairPointsThisRound = 0;
        this.sound.playRoundStart(data.isSpecial);
        this.sound.setCombatIntensity(data.isSpecial || data.isBoss ? 2 : 1);
        let txt = `MANCHE ${data.wave}`;
        if (data.isBoss) txt = `⚠ MANCHE ${data.wave} — CHIENS & PANZER SOLDAT Ω`;
        else if (data.isSpecial) txt = `⚠ MANCHE ${data.wave} — CHIENS DE L'ENFER`;
        this.hud.showAnnouncement(txt);
        if (data.wave >= 3 && data.wave % 3 === 0 && !this.contract && this.net.isHost()) {
          this._startRadioContract();
        }
        if (this.net.mode === 'host') this.net.broadcast({ type: 'game_event', event: 'wave_start', data });
      } else if (ev === 'wave_clear') {
        this.sound.playWaveClear();
        this.sound.setCombatIntensity(0);
        if (this.player.downed) this.player.revive(80, 60);
        this.hud.showAnnouncement(`MANCHE ${data.wave} SURVÉCUE`, 2.2);
        if (this.net.mode === 'host') this.net.broadcast({ type: 'game_event', event: 'wave_clear', data });
      } else if (ev === 'victory') {
        this.sound.playWaveClear();
        this.sound.setCombatIntensity(0);
        if (this.net.mode === 'host') this.net.broadcast({ type: 'game_event', event: 'victory', data });
        this._endMatch(true);
      }
    };

    this.input.setGameplayActive(true);
    this.input.requestLock();
  }

  _startRadioContract() {
    const unlocked = this.map.getUnlockedZones();
    const eligible = this.map.relayZones
      .map((rz, idx) => ({ rz, idx }))
      .filter((entry) => unlocked.has(entry.rz.zoneId));
    const pick = eligible.length > 0
      ? eligible[Math.floor(Math.random() * eligible.length)]
      : { rz: this.map.relayZones[0], idx: 0 };
    if (!pick.rz) return;
    this.map.setActiveRelay(pick.idx);
    this.contract = {
      relayIdx: pick.idx,
      label: pick.rz.label,
      pos: pick.rz.pos.clone(),
      radius: pick.rz.radius,
      progress: 0,
      duration: 18,
      timeLeft: 45
    };
    this.hud.addKillfeed(`📡 Contrat Radio : sécurisez ${pick.rz.label} !`, '#22ff88');
  }

  _pauseMatch() {
    this.appState = 'PAUSED';
    this.input.setGameplayActive(false);
    this.input.exitLock();
    this._showScreen('modal-pause');
  }

  _resumePlay() {
    this.appState = 'PLAYING';
    this._showScreen(null);
    this.input.setGameplayActive(true);
    this.input.requestLock();
  }

  _openArmory() {
    this.appState = 'ARMORY';
    this.input.setGameplayActive(false);
    this.input.exitLock();
    this.hud.renderArmory(this.player, this.weapons, (id) => this._buyArmoryItem(id), {
      droneEnabled: this.botAlly.enabled,
      isFireSale: this.powerupTimers.fireSale > 0
    });
    this._showScreen('modal-armory');
  }

  _closeArmory() {
    this._resumePlay();
  }

  _openRadioPost() {
    this.appState = 'RADIO';
    this.input.setGameplayActive(false);
    this.input.exitLock();
    this._refreshRadioUI();
    this._showScreen('modal-radio');
  }

  _closeRadioPost() {
    this._resumePlay();
  }

  _refreshRadioUI() {
    this.hud.renderRadioPost(this.player, this.mercenaries, {
      onHire: (mercId) => this._hireMercenary(mercId),
      onHeal: (mercId, healCost) => {
        if (this.player.credits < healCost) return;
        this.player.credits -= healCost;
        this.mercenaries.healMercenary(mercId);
        this.sound.playPickup();
        this._refreshRadioUI();
      },
      onDismiss: (mercId) => {
        this.mercenaries.dismissMercenary(mercId);
        this.sound.playDryFire();
        this._refreshRadioUI();
      }
    });
  }

  _hireMercenary(mercId) {
    const cfg = MERCENARIES.find((m) => m.id === mercId);
    if (!cfg || this.mercenaries.hasMercenary(mercId)) return;
    if (this.mercenaries.getActiveCount() >= this.mercenaries.maxActive) {
      this.sound.playDryFire();
      return;
    }
    if (this.player.credits < cfg.cost) {
      this.sound.playDryFire();
      return;
    }
    this.player.credits -= cfg.cost;
    const nearRadio = this.map.getNearestRadioPost(this.player.pos, 8) || { pos: this.player.pos };
    const res = this.mercenaries.hireMercenary(mercId, nearRadio.pos);
    if (res.ok) {
      this.sound.playPowerOn();
      const isCarlos = cfg.id === 'carlos_gambinos';
      this.hud.showAnnouncement(isCarlos ? '★ CARLOS GAMBINOS EST DANS LA PLACE !' : `📻 RENFORT : ${cfg.name.toUpperCase()}`, 2.4);
      this.hud.addKillfeed(`${isCarlos ? '★ ' : '📻 '}${cfg.name} a rejoint votre escouade !`, cfg.colorHex);
    }
    this._refreshRadioUI();
  }

  _buyArmoryItem(itemId) {
    const item = ARMORY_ITEMS.find((i) => i.id === itemId);
    if (!item) return;
    const fireSaleMult = this.powerupTimers.fireSale > 0 ? 0.7 : 1.0;

    if (itemId === 'ammo') {
      const cost = Math.round(item.baseCost * fireSaleMult);
      if (this.player.credits < cost) return;
      this.player.credits -= cost;
      this.weapons.refillAll();
    } else if (itemId === 'medkit') {
      const cost = Math.round(item.baseCost * fireSaleMult);
      if (this.player.credits < cost) return;
      this.player.credits -= cost;
      this.player.healFull();
    } else if (itemId === 'grenades') {
      const cost = Math.round(item.baseCost * fireSaleMult);
      if (this.player.credits < cost) return;
      this.player.credits -= cost;
      this.weapons.grenadesCount = 4;
    } else if (itemId === 'damage') {
      if (this.player.damageLevel >= item.maxLevel) return;
      const cost = item.costs[this.player.damageLevel];
      if (this.player.credits < cost) return;
      this.player.credits -= cost;
      this.player.damageLevel++;
    } else if (itemId === 'third_slot') {
      if (this.weapons.maxSlots >= 3) return;
      const cost = item.costs[0];
      if (this.player.credits < cost) return;
      this.player.credits -= cost;
      this.weapons.unlockThirdSlot();
      this.player.hasMuleKick = true;
    } else if (itemId === 'injector') {
      if (this.player.hasSelfRevive || this.player.credits < item.baseCost) return;
      this.player.credits -= item.baseCost;
      this.player.hasSelfRevive = true;
    } else if (itemId === 'drone') {
      if (this.botAlly.enabled) return;
      const cost = item.costs[0];
      if (this.player.credits < cost) return;
      this.player.credits -= cost;
      this.botAlly.setEnabled(true, this.player.pos);
      this.hud.showAnnouncement('🤖 DRONE GARDIEN X-115 DÉPLOYÉ !', 2.2);
      this.hud.addKillfeed('Drone Gardien X-115 déployé en soutien', '#00f0ff');
    }

    this.sound.playPickup();
    this.hud.renderArmory(this.player, this.weapons, (id) => this._buyArmoryItem(id), {
      droneEnabled: this.botAlly.enabled,
      isFireSale: this.powerupTimers.fireSale > 0
    });
  }

  _endMatch(victory) {
    this.appState = 'END';
    this.input.setGameplayActive(false);
    this.input.exitLock();
    this.hud.setVisible(false);

    if (this.matchConfig.mode === 'zombies') {
      const prev = Number(localStorage.getItem(BEST_ENDLESS_KEY) || 0);
      if (this.enemies.wave > prev) {
        localStorage.setItem(BEST_ENDLESS_KEY, String(this.enemies.wave));
        document.getElementById('best-endless-badge').textContent = `RECORD SURVIE : MANCHE ${this.enemies.wave}`;
      }
    }

    document.getElementById('end-title').textContent = victory ? 'EXTRACTION RÉUSSIE !' : 'VOUS AVEZ SURVÉCU...';
    document.getElementById('end-subtitle').textContent = victory
      ? 'Le complexe Bastion Zéro a été purgé et sécurisé.'
      : `Vous avez survécu jusqu'à la manche ${this.enemies.wave}.`;

    const acc = this.player.shotsFired > 0
      ? Math.round((this.player.shotsHit / this.player.shotsFired) * 100)
      : 0;

    document.getElementById('end-stats').innerHTML = `
      <div class="stat-tile"><div class="sv">${this.enemies.wave}</div><div class="sl">MANCHES</div></div>
      <div class="stat-tile"><div class="sv">${this.player.kills}</div><div class="sl">ZOMBIES TUÉS</div></div>
      <div class="stat-tile"><div class="sv">${this.player.headshots}</div><div class="sl">HEADSHOTS</div></div>
      <div class="stat-tile"><div class="sv">${this.player.dismemberments}</div><div class="sl">DÉMEMBREMENTS</div></div>
      <div class="stat-tile"><div class="sv">${acc}%</div><div class="sl">PRÉCISION</div></div>
      <div class="stat-tile"><div class="sv">${this.player.score}</div><div class="sl">SCORE TOTAL</div></div>
      <div class="stat-tile"><div class="sv">${this.player.credits}</div><div class="sl">POINTS RESTANTS</div></div>
    `;
    this._showScreen('screen-end');
  }

  _quitToMenu() {
    this.net.disconnect();
    this.appState = 'MENU';
    this.input.setGameplayActive(false);
    this.input.exitLock();
    this.hud.setVisible(false);
    this.fx.clear();
    this.remotePlayers.clear();
    this.enemies.clear();
    this.weapons.clearProjectiles();
    this.mercenaries.clear();
    this.botAlly.setEnabled(false);
    this.contract = null;
    this.sound.setCombatIntensity(0);
    this.map.setFogMode(false);
    this._showScreen('screen-menu');
    this.net.refreshRooms(document.getElementById('coop-transport').value);
  }

  _getPointsMult() {
    return this.powerupTimers.doublePoints > 0 ? 2 : 1;
  }

  _awardLocalPoints(pts, worldPos = null, color = '#facc15') {
    const finalPts = Math.round(pts * this._getPointsMult());
    this.player.credits += finalPts;
    this.player.score += finalPts;
    if (worldPos) {
      this.fx.spawnFloatingText(worldPos, `+${finalPts}`, color, false);
    }
    return finalPts;
  }

  _recordPlayerKill(e, weaponId, head) {
    if (!this.firstBloodDone) {
      this.firstBloodDone = true;
      this.hud.pushMedal('PREMIER SANG', '+100 PTS', '#ff2a55', '🩸');
      this._awardLocalPoints(100);
      this.sound.playMedal();
    }

    this.multiKillTimer = 2.4;
    this.multiKillCount++;
    if (this.multiKillCount === 2) {
      this.hud.pushMedal('DOUBLE ÉLIMINATION', 'Enchaînement rapide', '#38bdf8', '⚡');
      this.sound.playMedal();
    } else if (this.multiKillCount === 4) {
      this.hud.pushMedal('CARNAGE ×4', '+150 PTS', '#facc15', '🔥');
      this._awardLocalPoints(150);
      this.sound.playMedal();
    } else if (this.multiKillCount === 6) {
      this.hud.pushMedal('MASSACRE ×6', '+300 PTS', '#d946ef', '💀');
      this._awardLocalPoints(300);
      this.sound.playMedal();
    }

    if (head) {
      this.headshotStreak++;
      if (this.headshotStreak > 0 && this.headshotStreak % 3 === 0) {
        this.hud.pushMedal('TIREUR D\'ÉLITE', `${this.headshotStreak} Headshots d'affilée (+150 PTS)`, '#facc15', '🎯');
        this._awardLocalPoints(150);
        this.sound.playMedal();
      }
    } else {
      this.headshotStreak = 0;
    }

    if (weaponId === 'melee') {
      this.hud.pushMedal('BOUCHER BOWIE', '+50 PTS', '#22ff88', '🔪');
      this._awardLocalPoints(50);
      this.sound.playMedal();
    }

    if (e.cfg.isBoss) {
      this.hud.pushMedal('TOMBEUR DE PANZER', '+500 PTS', '#ff9d00', '🏆');
      this._awardLocalPoints(500);
      this.sound.playMedal();
    }
  }

  _onEnemyDismembered(e, zone, attackerId) {
    if (attackerId === this.net.localId) {
      this.player.dismemberments++;
      if (zone === 'gib' && !this.firstGibMedal) {
        this.firstGibMedal = true;
        this.hud.pushMedal('PULVÉRISATION', '+100 PTS • Overkill', '#ff2a55', '💥');
        this._awardLocalPoints(100);
        this.sound.playMedal();
      } else if (this.player.dismemberments > 0 && this.player.dismemberments % 5 === 0) {
        this.hud.pushMedal('BOUCHERIE', `${this.player.dismemberments} Démembrements (+150 PTS)`, '#dc2626', '🩸');
        this._awardLocalPoints(150);
        this.sound.playMedal();
      }
    }
    const goreLevel = this.input.settings.goreLevel || 'extreme';
    if (goreLevel === 'extreme' && e?.pos && this.player.pos.distanceTo(e.pos) <= 5.5) {
      this.hud.triggerBloodSplatter(zone === 'gib' ? 0.95 : 0.72);
      this.player.addTrauma(0.08);
    }
  }

  _onEnemyKilled(e, killerId, head, weaponId) {
    const baseKillPts = weaponId === 'melee' ? BO_POINTS.melee : (head ? BO_POINTS.headshot : BO_POINTS.kill);
    const bossBonus = e.cfg.isBoss ? e.cfg.credits : 0;
    const totalReward = Math.round((baseKillPts + bossBonus) * this.enemies.difficulty.creditMult) * this._getPointsMult();

    const isMercKiller = MERCENARIES.some((m) => m.id === killerId);
    if (killerId === this.net.localId) {
      this.player.kills++;
      if (head) this.player.headshots++;
      this.player.credits += totalReward;
      this.player.score += totalReward + e.cfg.score;
      this.hud.addKillfeed(`${e.cfg.name} éliminé${head ? ' (HEADSHOT)' : ''}`, head ? '#facc15' : '#00f0ff');
      this._recordPlayerKill(e, weaponId, head);
    } else if (isMercKiller) {
      const mercCfg = MERCENARIES.find((m) => m.id === killerId);
      const assistPts = Math.round(35 * this._getPointsMult());
      this.player.credits += assistPts;
      this.player.score += assistPts;
      this.hud.addKillfeed(`${mercCfg?.name || 'Mercenaire'} ➔ ${e.cfg.name} (+${assistPts} PTS)`, mercCfg?.colorHex || '#22ff88');
    } else if (killerId !== 'nuke') {
      this.net.broadcast({
        type: 'game_event',
        event: 'kill_reward',
        targetId: killerId,
        credits: totalReward,
        score: totalReward + e.cfg.score,
        isHead: head,
        enemyName: e.cfg.name
      });
      this.hud.addKillfeed(`${e.cfg.name} éliminé${head ? ' (HEADSHOT)' : ''}`, head ? '#facc15' : '#00f0ff');
    }
  }

  _applyAmmoModProc(enemyId, hitPoint, ammoMod, attackerId) {
    if (!ammoMod || !hitPoint || !this.net.isHost()) return;
    if (ammoMod === 'cryo') {
      this.enemies.applyStatus(enemyId, 'cryo', 3.5);
      this.fx.spawnImpact(hitPoint, null, 0x38bdf8, 5);
    } else if (ammoMod === 'napalm') {
      this.enemies.applyStatus(enemyId, 'napalm', 4.0, attackerId);
      this.fx.spawnImpact(hitPoint, null, 0xff6a00, 6);
    } else if (ammoMod === 'arc' && this.ammoModCooldown <= 0) {
      this.ammoModCooldown = 1.5;
      this.sound.playTeslaZap();
      const near = [];
      for (const e of this.enemies.enemies.values()) {
        if (e.dead || e.id === enemyId) continue;
        const d = e.pos.distanceTo(hitPoint);
        if (d <= 7.5) near.push({ e, d });
      }
      near.sort((a, b) => a.d - b.d);
      let prevPt = hitPoint.clone();
      for (const item of near.slice(0, 4)) {
        const targetPt = item.e.pos.clone().add(new THREE.Vector3(0, item.e.cfg.height * 0.55, 0));
        this.fx.spawnLightningArc(prevPt, targetPt, 0x00f0ff, 0.22);
        this.enemies.applyStatus(item.e.id, 'stun', 1.1);
        this.enemies.damageEnemy(item.e.id, 68, false, attackerId, this.map, this.fx, (en, kId, hd) => this._onEnemyKilled(en, kId, hd, 'arc'), {
          weaponId: 'arc',
          sound: this.sound,
          goreLevel: this.input.settings.goreLevel || 'extreme',
          onDismember: (en, zone, kId) => this._onEnemyDismembered(en, zone, kId)
        });
        prevPt = targetPt;
      }
    } else if (ammoMod === 'void' && this.ammoModCooldown <= 0) {
      this.ammoModCooldown = 2.4;
      this.fx.spawnShockwaveRing(hitPoint, 5.4, 0xd946ef, 0.42);
      this.sound.playExplosion(0.55);
      for (const e of Array.from(this.enemies.enemies.values())) {
        if (e.dead) continue;
        const d = e.pos.distanceTo(hitPoint);
        if (d <= 5.5) {
          e.pos.lerp(hitPoint, 0.35);
          this.enemies.damageEnemy(e.id, 95, false, attackerId, this.map, this.fx, (en, kId, hd) => this._onEnemyKilled(en, kId, hd, 'void'), {
            weaponId: 'void',
            sound: this.sound,
            goreLevel: this.input.settings.goreLevel || 'extreme',
            onDismember: (en, zone, kId) => this._onEnemyDismembered(en, zone, kId)
          });
        }
      }
    }
  }

  _triggerReloadShockwave(emptyFraction) {
    if (!this.net.isHost()) return;
    const radius = 5.5;
    this.fx.spawnShockwaveRing(this.player.pos, radius, 0x38bdf8, 0.36);
    this.sound.playTeslaZap();
    const dmg = Math.round(75 + 90 * emptyFraction);
    for (const e of Array.from(this.enemies.enemies.values())) {
      if (e.dead) continue;
      if (e.pos.distanceTo(this.player.pos) <= radius) {
        const pt = e.pos.clone().add(new THREE.Vector3(0, e.cfg.height * 0.55, 0));
        this.fx.spawnLightningArc(this.player.pos.clone().add(new THREE.Vector3(0, 1.1, 0)), pt, 0x38bdf8, 0.2);
        this.enemies.applyStatus(e.id, 'stun', 1.4);
        this.enemies.damageEnemy(e.id, dmg, false, this.net.localId, this.map, this.fx, (en, kId, hd) => this._onEnemyKilled(en, kId, hd, 'electric_cherry'), {
          weaponId: 'electric_cherry',
          sound: this.sound,
          goreLevel: this.input.settings.goreLevel || 'extreme',
          onDismember: (en, zone, kId) => this._onEnemyDismembered(en, zone, kId)
        });
      }
    }
  }

  _handleEnemyHit(enemyId, amount, isHead, weaponId, hitPoint, attackerId = this.net.localId, ammoMod = null, hitZone = null, hitDir = null) {
    if (this.net.mode === 'client') {
      if (hitPoint) {
        this.fx.spawnFloatingText(hitPoint, isHead ? `${amount}!` : `${amount}`, isHead ? '#facc15' : '#ffffff', isHead);
      }
      this.net.sendToHost({
        type: 'damage_enemy',
        enemyId,
        amount,
        isHead,
        hitZone: hitZone || (isHead ? 'head' : 'torso'),
        weapon: weaponId,
        hx: hitPoint?.x || 0,
        hy: hitPoint?.y || 1,
        hz: hitPoint?.z || 0
      });
      return;
    }

    const instaKill = this.powerupTimers.instaKill > 0;
    const goreLevel = this.input.settings.goreLevel || 'extreme';
    const res = this.enemies.damageEnemy(
      enemyId,
      amount,
      isHead,
      attackerId,
      this.map,
      this.fx,
      (e, killerId, head) => this._onEnemyKilled(e, killerId, head, weaponId),
      {
        instaKill,
        hitZone: hitZone || (isHead ? 'head' : 'torso'),
        hitPoint,
        hitDir,
        weaponId,
        sound: this.sound,
        goreLevel,
        onDismember: (e, zone, atkId) => this._onEnemyDismembered(e, zone, atkId),
        onToxicDeath: (deathPos) => {
          this.sound.playExplosion(0.5);
          if (this.player.pos.distanceTo(deathPos) < 3.6) {
            this.player.takeDamage(22, deathPos, this.sound, this.matchConfig.isCoop || this.mercenaries.canRevivePlayer() || this.botAlly.canRevivePlayer(), 'toxic');
          }
        }
      }
    );

    if (ammoMod && res && !res.killed) {
      this._applyAmmoModProc(enemyId, hitPoint, ammoMod, attackerId);
    }

    if (res && attackerId === this.net.localId) {
      if (!res.killed && weaponId !== 'explosion' && weaponId !== 'melee') {
        const hitPts = BO_POINTS.hit * this._getPointsMult();
        this.player.credits += hitPts;
        this.player.score += hitPts;
      }
      if (hitPoint) {
        this.fx.spawnFloatingText(hitPoint, isHead ? `${res.finalDmg}!` : `${res.finalDmg}`, isHead ? '#facc15' : '#ffffff', isHead);
      }
    } else if (
      res &&
      attackerId !== this.net.localId &&
      attackerId !== 'nuke' &&
      !MERCENARIES.some((m) => m.id === attackerId) &&
      !res.killed
    ) {
      this.net.broadcast({
        type: 'game_event',
        event: 'hit_reward',
        targetId: attackerId,
        credits: BO_POINTS.hit * this._getPointsMult()
      });
    }
  }

  _activatePowerUp(type, claimerId = this.net.localId) {
    const cfg = POWERUPS[type] || POWERUPS.max_ammo;
    this.sound.playPowerUp();
    this.hud.showAnnouncement(`★ ${cfg.label}`, 2.4);
    this.hud.addKillfeed(`BONUS : ${cfg.label}`, cfg.color);

    if (type === 'max_ammo') {
      this.weapons.refillAll();
    } else if (type === 'insta_kill') {
      this.powerupTimers.instaKill = cfg.duration;
    } else if (type === 'double_points') {
      this.powerupTimers.doublePoints = cfg.duration;
    } else if (type === 'fire_sale') {
      this.powerupTimers.fireSale = cfg.duration;
    } else if (type === 'nuke') {
      this.hud.triggerNukeFlash();
      if (this.net.isHost()) {
        this.enemies.triggerNuke(this.map, this.fx, this.sound, () => {});
      }
      this._awardLocalPoints(BO_POINTS.nuke);
    } else if (type === 'carpenter') {
      this.map.repairAllBarricades();
      this.sound.playPlankRepair();
      this._awardLocalPoints(BO_POINTS.carpenter);
    }

    if (this.net.mode === 'host' && claimerId !== 'broadcasted') {
      this.net.broadcast({ type: 'game_event', event: 'powerup_activated', powerupType: type });
    }
  }

  _handleBarrelHit(barrelId, amount) {
    if (this.net.mode === 'client') {
      this.net.sendToHost({ type: 'damage_barrel', barrelId, amount });
      return;
    }
    const b = this.map.barrels[barrelId];
    if (!b || !b.alive) return;
    b.hp -= amount;
    if (b.hp <= 0) {
      b.alive = false;
      b.mesh.visible = false;
      b.respawnCounter = 0;
      this.map.markBarrelsDirty();
      this.fx.spawnExplosion(b.pos, 7.5, 0xff5500);
      this.sound.playExplosion(0.95);
      this._handleExplosionDamage(b.pos, 7.5, 260, this.net.localId);
      if (this.net.mode === 'host') {
        this.net.broadcast({ type: 'game_event', event: 'explosion', x: b.pos.x, y: b.pos.y, z: b.pos.z, r: 7.5 });
      }
    }
  }

  _handleExplosionDamage(pos, radius, baseDamage, attackerId) {
    if (this.net.mode === 'client') {
      this.net.sendToHost({ type: 'explosion_damage', x: pos.x, y: pos.y, z: pos.z, radius, amount: baseDamage });
      return;
    }
    const list = Array.from(this.enemies.enemies.values());
    for (const e of list) {
      const dist = e.pos.distanceTo(pos);
      if (dist <= radius) {
        const dmg = Math.round(baseDamage * Math.max(0.35, 1 - dist / radius));
        const blastDir = e.pos.clone().sub(pos);
        if (blastDir.lengthSq() > 0.001) blastDir.normalize();
        else blastDir.set(0, 1, 0);
        this._handleEnemyHit(e.id, dmg, false, 'explosion', e.pos.clone().add(new THREE.Vector3(0, 1.2, 0)), attackerId, null, 'torso', blastDir);
      }
    }
  }

  _handleClientGameEvent(msg) {
    if (msg.event === 'wave_start') {
      this.player.repairPointsThisRound = 0;
      this.sound.playRoundStart(msg.data.isSpecial);
      let txt = `MANCHE ${msg.data.wave}`;
      if (msg.data.isBoss) txt = `⚠ MANCHE ${msg.data.wave} — CHIENS & PANZER SOLDAT Ω`;
      else if (msg.data.isSpecial) txt = `⚠ MANCHE ${msg.data.wave} — CHIENS DE L'ENFER`;
      this.hud.showAnnouncement(txt);
    } else if (msg.event === 'wave_clear') {
      this.sound.playWaveClear();
      if (this.player.downed) this.player.revive(80, 60);
      this.hud.showAnnouncement(`MANCHE ${msg.data.wave} SURVÉCUE`, 2.2);
    } else if (msg.event === 'victory') {
      this.sound.playWaveClear();
      this._endMatch(true);
    } else if (msg.event === 'defeat') {
      this._endMatch(false);
    } else if (msg.event === 'kill_reward') {
      if (msg.targetId === this.net.localId) {
        this.player.kills++;
        if (msg.isHead) this.player.headshots++;
        this.player.credits += msg.credits;
        this.player.score += msg.score;
      }
      this.hud.addKillfeed(`${msg.enemyName} éliminé${msg.isHead ? ' (HEADSHOT)' : ''}`, msg.isHead ? '#facc15' : '#00f0ff');
    } else if (msg.event === 'hit_reward' && msg.targetId === this.net.localId) {
      this.player.credits += msg.credits;
      this.player.score += msg.credits;
    } else if (msg.event === 'damage_player' && msg.targetId === this.net.localId) {
      this.player.takeDamage(msg.amount, new THREE.Vector3(msg.ax, msg.ay, msg.az), this.sound, true);
    } else if (msg.event === 'revive' && msg.targetId === this.net.localId) {
      this.player.revive(80, 60);
      this.sound.playRevive();
      this.hud.addKillfeed('Réanimé par un coéquipier !', '#22ff88');
    } else if (msg.event === 'explosion') {
      this.fx.spawnExplosion(new THREE.Vector3(msg.x, msg.y, msg.z), msg.r || 6.5, 0xff5500);
      this.sound.playExplosion(0.7);
    } else if (msg.event === 'door_opened') {
      this.map.openDoor(msg.doorId);
      this.sound.playDoorOpen();
    } else if (msg.event === 'power_on') {
      this.map.setPower(true);
      this.sound.playPowerOn();
      this.hud.showAnnouncement('⚡ COURANT RÉTABLI !', 2.4);
    } else if (msg.event === 'powerup_activated') {
      this._activatePowerUp(msg.powerupType, 'broadcasted');
    } else if (msg.event === 'trap_activated') {
      const tr = this.map.traps.find((t) => t.id === msg.trapId);
      if (tr) {
        tr.activeTimer = tr.duration;
        tr.cooldownTimer = tr.cooldown;
        this.sound.playTeslaZap();
      }
    }
  }

  _sendTacticalPing() {
    const ray = new THREE.Raycaster();
    ray.layers.enable(1);
    const origin = new THREE.Vector3();
    this.mainCamera.getWorldPosition(origin);
    const dir = new THREE.Vector3(0, 0, -1).applyQuaternion(this.mainCamera.quaternion);
    ray.set(origin, dir);
    ray.far = 110;

    const eHits = ray.intersectObjects(this.enemies.getHitMeshes(), false);
    const wHits = ray.intersectObjects(this.map.raycastMeshes, false);

    let pos = null;
    let pingType = 'rally';
    let label = `${this._getProfile().name} : RALLIEMENT`;
    let color = this._getSelectedColorObj().hex;

    if (eHits.length > 0 && (!wHits.length || eHits[0].distance < wHits[0].distance)) {
      pos = eHits[0].point;
      const e = this.enemies.enemies.get(eHits[0].object.userData.enemyId);
      pingType = 'enemy';
      label = e ? e.cfg.name.toUpperCase() : 'ZOMBIE';
      color = '#ff2a55';
    } else if (wHits.length > 0) {
      pos = wHits[0].point;
    }

    if (!pos) return;
    this.fx.spawnPing(pos, pingType, label, color);
    this.sound.playPing();

    if (this.net.isConnected()) {
      const msg = {
        type: 'tactical_ping',
        from: this.net.localId,
        x: Number(pos.x.toFixed(2)),
        y: Number(pos.y.toFixed(2)),
        z: Number(pos.z.toFixed(2)),
        pingType,
        label,
        color
      };
      if (this.net.mode === 'host') this.net.broadcast(msg);
      else this.net.sendToHost(msg);
    }
  }

  _updateInteractions(dt) {
    if (this.player.downed) {
      this.reviveHoldTimer = 0;
      this.repairHoldTimer = 0;
      return null;
    }

    // 1. Réanimation d'un coéquipier à terre
    const downedAlly = this.remotePlayers.getNearestDowned(this.player.pos, 3.2);
    if (downedAlly) {
      const reviveDur = this.player.perks.has('quick_revive') ? 1.3 : 2.6;
      if (this.input.isDown('KeyE')) {
        if (this.reviveTargetId !== downedAlly.id) {
          this.reviveTargetId = downedAlly.id;
          this.reviveHoldTimer = 0;
        }
        this.reviveHoldTimer += dt;
        if (this.reviveHoldTimer >= reviveDur) {
          this.reviveHoldTimer = 0;
          this.reviveTargetId = null;
          this.sound.playRevive();
          if (this.net.mode === 'host') {
            this.net.broadcast({ type: 'game_event', event: 'revive', targetId: downedAlly.id });
          } else {
            this.net.sendToHost({ type: 'revive_ally', targetId: downedAlly.id });
          }
        }
        return { label: `Réanimation de ${downedAlly.name}...`, progress: this.reviveHoldTimer / reviveDur };
      }
      this.reviveHoldTimer = 0;
      return { label: `[E] Maintenir pour réanimer ${downedAlly.name}` };
    }
    this.reviveHoldTimer = 0;

    // 2. Réparation de Barricade proche
    let nearBar = null;
    let nearBarDist = 3.4;
    for (const b of this.map.barricades) {
      if (b.planks >= b.maxPlanks) continue;
      const d = this.player.pos.distanceTo(b.pos);
      if (d < nearBarDist) {
        nearBarDist = d;
        nearBar = b;
      }
    }
    if (nearBar) {
      if (this.input.isDown('KeyE')) {
        if (this.repairTargetId !== nearBar.id) {
          this.repairTargetId = nearBar.id;
          this.repairHoldTimer = 0;
        }
        this.repairHoldTimer += dt;
        if (this.repairHoldTimer >= 0.55) {
          this.repairHoldTimer = 0;
          if (this.map.repairPlank(nearBar.id)) {
            this.sound.playPlankRepair();
            if (this.player.repairPointsThisRound < BO_POINTS.maxRepairPerRound) {
              this.player.repairPointsThisRound += BO_POINTS.repair;
              this._awardLocalPoints(BO_POINTS.repair);
            }
            if (this.net.mode === 'client') {
              this.net.sendToHost({ type: 'repair_barricade', barricadeId: nearBar.id });
            }
          }
        }
        return { label: `Réparation barricade (${nearBar.planks}/${nearBar.maxPlanks})...`, progress: this.repairHoldTimer / 0.55 };
      }
      this.repairHoldTimer = 0;
      return { label: `[E] Maintenir pour réparer la barricade (${nearBar.planks}/${nearBar.maxPlanks})` };
    }
    this.repairHoldTimer = 0;

    // 3. Interrupteur de Courant (Centrale Ouest)
    if (!this.map.powerOn && this.player.pos.distanceTo(this.map.powerSwitchPos) <= 3.8) {
      if (this.input.consumePress('KeyE')) {
        this.map.setPower(true);
        this.sound.playPowerOn();
        this.hud.showAnnouncement('⚡ COURANT RÉTABLI !', 2.4);
        if (this.net.mode === 'host') this.net.broadcast({ type: 'game_event', event: 'power_on' });
        else if (this.net.mode === 'client') this.net.sendToHost({ type: 'turn_power' });
      }
      return { label: '[E] Activer le Courant Principal ⚡' };
    }

    // 4. Portes déblocables
    for (const d of this.map.doors) {
      if (d.open) continue;
      if (this.player.pos.distanceTo(d.pos) <= 3.9) {
        if (this.input.consumePress('KeyE')) {
          if (this.player.credits >= d.cost) {
            this.player.credits -= d.cost;
            this.map.openDoor(d.id);
            this.sound.playDoorOpen();
            if (this.net.mode === 'host') this.net.broadcast({ type: 'game_event', event: 'door_opened', doorId: d.id });
            else if (this.net.mode === 'client') this.net.sendToHost({ type: 'open_door', doorId: d.id });
          } else {
            this.sound.playDryFire();
          }
        }
        return { label: `[E] Ouvrir ${d.label} (${d.cost} PTS)` };
      }
    }

    // 5. Boîte Mystère (Labo Est)
    const mb = this.map.mysteryBox;
    const isFireSale = this.powerupTimers.fireSale > 0;
    const boxCost = isFireSale ? BO_POINTS.fireSaleBox : BO_POINTS.mysteryBox;
    if (this.player.pos.distanceTo(mb.pos) <= 3.5) {
      if (mb.state === 'IDLE') {
        if (this.input.consumePress('KeyE')) {
          if (this.player.credits >= boxCost) {
            this.player.credits -= boxCost;
            const pool = ['smg', 'shotgun', 'ar', 'railgun', 'lmg', 'raygun', 'plasma'];
            const currentId = this.weapons.getActiveConfig().id;
            const filtered = pool.filter((id) => id !== currentId);
            const chosen = filtered[Math.floor(Math.random() * filtered.length)];
            this.map.triggerMysteryBox(chosen, isFireSale);
            this.sound.playMysteryBoxJingle();
            if (this.net.mode === 'client') {
              this.net.sendToHost({ type: 'mystery_box_use', weaponId: chosen });
            }
          } else {
            this.sound.playDryFire();
          }
        }
        return { label: `[E] Boîte Mystère (${boxCost} PTS${isFireSale ? ' • BRADERIE' : ''})` };
      }
      if (mb.state === 'ROLLING') {
        return { label: 'Boîte Mystère en cours...' };
      }
      if (mb.state === 'READY' && mb.chosenWeaponId) {
        const wName = WEAPONS[mb.chosenWeaponId]?.name || mb.chosenWeaponId;
        if (this.input.consumePress('KeyE')) {
          const wid = this.map.claimMysteryBox();
          if (wid) {
            this.weapons.equipWeapon(wid);
            this.sound.playPickup();
            if (this.net.mode === 'client') this.net.sendToHost({ type: 'mystery_box_claim' });
          }
        }
        return { label: `[E] Récupérer ${wName}` };
      }
    }

    // 6. Machine Pack-a-Punch (Réacteur Sud — Niv. I & Re-Pack-a-Punch Élémentaire II)
    if (this.player.pos.distanceTo(this.map.packAPunchPos) <= 3.8) {
      if (!this.map.powerOn) {
        return { label: 'Pack-a-Punch : Courant requis ⚡' };
      }
      const activeSlot = this.weapons.getActiveSlot();
      if (activeSlot?.pap) {
        if (this.input.consumePress('KeyE')) {
          if (this.player.credits >= BO_POINTS.rePackAPunch) {
            this.player.credits -= BO_POINTS.rePackAPunch;
            const mod = this.weapons.rePackAPunchActive(this.sound);
            if (mod) {
              this.hud.showAnnouncement(`★★ MOD ÉLÉMENTAIRE : ${mod.name.toUpperCase()}`, 2.4);
              this.hud.addKillfeed(`${this.weapons.getActiveDisplayName()} — ${mod.desc}`, mod.color);
              if (!this.firstElemModMedal) {
                this.firstElemModMedal = true;
                this.hud.pushMedal('MAÎTRE ÉLÉMENTAIRE', mod.name, mod.color, '✦');
                this.sound.playMedal();
              }
            }
          } else {
            this.sound.playDryFire();
          }
        }
        return { label: `[E] Re-Pack-a-Punch "${this.weapons.getActiveDisplayName()}" (${BO_POINTS.rePackAPunch} PTS • Mod Élémentaire)` };
      }
      if (this.input.consumePress('KeyE')) {
        if (this.player.credits >= BO_POINTS.packAPunch) {
          this.player.credits -= BO_POINTS.packAPunch;
          this.weapons.packAPunchActive(this.sound);
          this.hud.showAnnouncement(`★ ${this.weapons.getActiveDisplayName()}`, 2.2);
        } else {
          this.sound.playDryFire();
        }
      }
      return { label: `[E] Pack-a-Punch "${this.weapons.getActiveDisplayName()}" (${BO_POINTS.packAPunch} PTS)` };
    }

    // 7. Distributeurs d'Atouts (Perk-a-Cola)
    for (const pm of this.map.perkMachines) {
      if (this.player.pos.distanceTo(pm.pos) <= 3.2) {
        const needsPower = pm.id === 'quick_revive'
          ? (this.matchConfig.isCoop ? pm.cfg.requiresPowerCoop : pm.cfg.requiresPowerSolo)
          : pm.cfg.requiresPower;
        if (needsPower && !this.map.powerOn) {
          return { label: `${pm.cfg.name} : Courant requis ⚡` };
        }
        if (this.player.perks.has(pm.id)) {
          return { label: `${pm.cfg.name} déjà actif` };
        }
        if (pm.id === 'quick_revive' && !this.matchConfig.isCoop && this.player.quickRevivePurchases >= 3) {
          return { label: 'Réanimation Rapide épuisée (max 3 en solo)' };
        }
        const cost = pm.id === 'quick_revive'
          ? (this.matchConfig.isCoop ? pm.cfg.coopCost : pm.cfg.soloCost)
          : pm.cfg.cost;
        if (this.input.consumePress('KeyE')) {
          if (this.player.credits >= cost) {
            this.player.credits -= cost;
            this.player.addPerk(pm.id, !this.matchConfig.isCoop);
            this.sound.playPerkDrink();
            this.hud.showAnnouncement(`ATOUT : ${pm.cfg.name.toUpperCase()}`, 2.0);
          } else {
            this.sound.playDryFire();
          }
        }
        return { label: `[E] Boire ${pm.cfg.name} (${cost} PTS)` };
      }
    }

    // 8. Achats Muraux
    for (const wb of this.map.wallBuys) {
      const dx = this.player.pos.x - wb.pos.x;
      const dz = this.player.pos.z - wb.pos.z;
      if (Math.hypot(dx, dz) <= 3.0 && Math.abs(this.player.pos.y - (wb.pos.y - 1.8)) < 2.2) {
        const ownedIdx = this.weapons.hasWeapon(wb.weaponId);
        const isOwned = ownedIdx !== -1;
        const rawCost = isOwned ? wb.ammoCost : wb.cost;
        const cost = isOwned && isFireSale ? Math.round(rawCost * 0.7) : rawCost;
        if (this.input.consumePress('KeyE')) {
          if (this.player.credits >= cost) {
            this.player.credits -= cost;
            if (isOwned) this.weapons.refillWeaponAmmo(wb.weaponId);
            else this.weapons.equipWeapon(wb.weaponId);
            this.sound.playPickup();
          } else {
            this.sound.playDryFire();
          }
        }
        return { label: isOwned ? `[E] Munitions ${wb.name} (${cost} PTS)` : `[E] Acheter ${wb.name} (${cost} PTS)` };
      }
    }

    // 8B. Téléporteurs Quantiques 115
    for (const tp of this.map.teleporters || []) {
      if (this.player.pos.distanceTo(tp.pos) <= 2.6) {
        if (!this.map.powerOn) {
          return { label: `${tp.label} : Courant requis ⚡` };
        }
        if (tp.cooldown > 0) {
          return { label: `${tp.label} en recharge (${Math.ceil(tp.cooldown)}s)` };
        }
        if (this.input.consumePress('KeyE')) {
          if (this.player.credits >= BO_POINTS.teleporter) {
            this.player.credits -= BO_POINTS.teleporter;
            tp.cooldown = 25;
            this.player.pos.copy(tp.dest);
            this.player.vel.set(0, 0, 0);
            this.mercenaries.teleportSquadNear(tp.dest, this.map);
            if (this.botAlly.enabled) {
              this.botAlly.pos.set(tp.dest.x + 2, tp.dest.y + 2.5, tp.dest.z + 1.5);
            }
            this.fx.spawnShockwaveRing(tp.dest, 6.0, 0x00f0ff, 0.45);
            this.sound.playTeleporter();
            this.hud.showAnnouncement('⚡ TÉLÉPORTATION QUANTIQUE !', 1.8);
          } else {
            this.sound.playDryFire();
          }
        }
        return { label: `[E] ${tp.label} ➔ Esplanade (${BO_POINTS.teleporter} PTS)` };
      }
    }

    // 8C. Pièges Tactiques (Arc Tesla & Laser Plasma)
    for (const tr of this.map.traps || []) {
      if (this.player.pos.distanceTo(tr.pos) <= 3.8 || this.player.pos.distanceTo(tr.consolePos) <= 3.2) {
        if (!this.map.powerOn) {
          return { label: `${tr.label} : Courant requis ⚡` };
        }
        if (tr.activeTimer > 0) {
          return { label: `${tr.label} ACTIF (${Math.ceil(tr.activeTimer)}s)` };
        }
        if (tr.cooldownTimer > 0) {
          return { label: `${tr.label} en refroidissement (${Math.ceil(tr.cooldownTimer)}s)` };
        }
        if (this.input.consumePress('KeyE')) {
          if (this.player.credits >= tr.cost) {
            this.player.credits -= tr.cost;
            tr.activeTimer = tr.duration;
            tr.cooldownTimer = tr.cooldown;
            this.sound.playTeslaZap();
            this.hud.showAnnouncement(`⚡ ${tr.label.toUpperCase()} ACTIVÉ !`, 2.0);
            if (this.net.mode === 'host') this.net.broadcast({ type: 'game_event', event: 'trap_activated', trapId: tr.id });
            else if (this.net.mode === 'client') this.net.sendToHost({ type: 'activate_trap', trapId: tr.id });
          } else {
            this.sound.playDryFire();
          }
        }
        return { label: `[E] Activer ${tr.label} (${tr.cost} PTS)` };
      }
    }

    // 9. Poste Radio Tactique (Recrutement des 10 Mercenaires PNJ dont Carlos Gambinos)
    const nearRadio = this.map.getNearestRadioPost(this.player.pos, 4.1);
    if (nearRadio) {
      if (this.input.consumePress('KeyE')) {
        this._openRadioPost();
      }
      return { label: `[E] 📻 Ouvrir ${nearRadio.label} (Recruter Mercenaires PNJ)` };
    }

    // 10. Station d'Armurerie centrale
    if (this.player.pos.distanceTo(this.map.armoryPos) <= 4.0) {
      if (this.input.consumePress('KeyE')) {
        this._openArmory();
      }
      return { label: '[E] Ouvrir l\'Armurerie Tactique' };
    }

    return null;
  }

  _updateActiveTraps(dt) {
    for (const tr of this.map.traps) {
      if (tr.activeTimer <= 0) continue;
      tr.tickTimer -= dt;
      if (tr.tickTimer > 0) continue;
      tr.tickTimer = 0.4;

      for (const e of Array.from(this.enemies.enemies.values())) {
        if (e.dead) continue;
        if (e.pos.x >= tr.minX && e.pos.x <= tr.maxX && e.pos.z >= tr.minZ && e.pos.z <= tr.maxZ) {
          const hitPt = e.pos.clone().add(new THREE.Vector3(0, e.cfg.height * 0.55, 0));
          this.fx.spawnLightningArc(tr.center.clone().add(new THREE.Vector3(0, 1.8, 0)), hitPt, tr.colorHex, 0.18);
          this.enemies.applyStatus(e.id, 'stun', 0.65);
          this._handleEnemyHit(e.id, e.cfg.isBoss ? 110 : 140, false, 'trap', hitPt, this.net.localId, null, 'torso', null);
        }
      }
    }
  }

  _updateContract(dt) {
    if (!this.contract) return;
    this.contract.timeLeft -= dt;

    let anyInZone = false;
    if (!this.player.downed && !this.player.dead && this.player.pos.distanceTo(this.contract.pos) <= this.contract.radius) {
      anyInZone = true;
    }
    if (!anyInZone) {
      for (const rp of this.remotePlayers.players.values()) {
        if (!rp.downed && !rp.dead && rp.pos.distanceTo(this.contract.pos) <= this.contract.radius) {
          anyInZone = true;
          break;
        }
      }
    }

    if (anyInZone) {
      this.contract.progress += dt;
      this.contractTickSound -= dt;
      if (this.contractTickSound <= 0) {
        this.contractTickSound = 1.4;
        this.sound.playObjectiveTick();
      }
    }

    if (this.contract.progress >= this.contract.duration) {
      const donePos = this.contract.pos.clone();
      this.map.setActiveRelay(null);
      this.contract = null;
      this._awardLocalPoints(1500, donePos.clone().add(new THREE.Vector3(0, 1.5, 0)), '#22ff88');
      this.sound.playContractComplete();
      this.hud.pushMedal('CONTRAT ACCOMPLI', '+1500 PTS & Braderie 115', '#22ff88', '📡');
      this.hud.showAnnouncement('📡 CONTRAT RADIO RÉUSSI (+1500 PTS) !', 2.4);
      const dropType = Math.random() < 0.65 ? 'fire_sale' : 'max_ammo';
      this.fx.addPickup(`pu_ct_${Date.now()}`, donePos, dropType);
    } else if (this.contract.timeLeft <= 0) {
      this.map.setActiveRelay(null);
      this.contract = null;
      this.hud.addKillfeed('Contrat Radio expiré', '#ff9d00');
    }
  }

  _loop(now) {
    requestAnimationFrame((t) => this._loop(t));
    const dt = Math.min(0.05, (now - this.lastTime) / 1000);
    this.lastTime = now;
    this.elapsed += dt;

    this.map.update(dt, this.elapsed, this.mainCamera.position);

    if (this.appState === 'PLAYING') {
      this.matchTime += dt;
      if (this.powerupTimers.instaKill > 0) this.powerupTimers.instaKill = Math.max(0, this.powerupTimers.instaKill - dt);
      if (this.powerupTimers.doublePoints > 0) this.powerupTimers.doublePoints = Math.max(0, this.powerupTimers.doublePoints - dt);
      if (this.powerupTimers.fireSale > 0) this.powerupTimers.fireSale = Math.max(0, this.powerupTimers.fireSale - dt);
      if (this.ammoModCooldown > 0) this.ammoModCooldown = Math.max(0, this.ammoModCooldown - dt);
      if (this.multiKillTimer > 0) {
        this.multiKillTimer -= dt;
        if (this.multiKillTimer <= 0) this.multiKillCount = 0;
      }

      this.player.auraDamageMult = this.mercenaries.getDamageMultiplier(this.player.pos);
      this.player.update(dt, this.input, this.mainCamera, this.map, this.sound);

      this.weapons.update(dt, this.input, this.player, this.mainCamera, this.map, this.enemies, this.fx, this.sound, this.net, {
        onEnemyHit: (eid, amt, head, wid, pt, ammoMod, hitZone, hitDir) =>
          this._handleEnemyHit(eid, amt, head, wid, pt, this.net.localId, ammoMod, hitZone, hitDir),
        onBarrelHit: (bid, amt) => this._handleBarrelHit(bid, amt),
        onExplosionDamage: (pos, r, amt) => this._handleExplosionDamage(pos, r, amt, this.net.localId),
        onHitmarker: (head) => this.hud.triggerHitmarker(head),
        onReloadShockwave: (emptyFrac) => this._triggerReloadShockwave(emptyFrac)
      });

      if (this.input.consumePress('KeyF') || this.input.consumeClick(1)) {
        this._sendTacticalPing();
      }
      if (this.input.consumePress('KeyT') && (this.mercenaries.getActiveCount() > 0 || this.botAlly.enabled)) {
        const res = this.mercenaries.cycleStance(this.player.pos);
        this.sound.playCommandOrder();
        this.hud.addKillfeed(`📻 Ordre Escouade : ${res.label}`, '#22ff88');
      }

      const interactInfo = this._updateInteractions(dt);

      if (this.net.isHost()) {
        const allowDowned = this.matchConfig.isCoop || this.mercenaries.canRevivePlayer() || this.botAlly.canRevivePlayer();
        const targets = [];
        if (!this.player.downed && !this.player.dead) {
          targets.push({ id: this.net.localId, pos: this.player.pos });
        }
        for (const t of this.remotePlayers.getAlivePositions()) {
          targets.push(t);
        }
        for (const mt of this.mercenaries.getTargetPositions()) {
          targets.push(mt);
        }

        this.enemies.updateHost(dt, this.map, targets, this.fx, this.sound, {
          onStatusKill: (e, kId, hd) => this._onEnemyKilled(e, kId, hd, 'napalm'),
          onDismember: (e, zone, atkId) => this._onEnemyDismembered(e, zone, atkId),
          onDamagePlayer: (targetId, amount, attackerPos) => {
            if (this.mercenaries.activeMercs.has(targetId)) {
              this.mercenaries.damageMercenary(targetId, amount, {
                onMercStatus: (txt, col) => this.hud.addKillfeed(txt, col)
              });
            } else if (targetId === this.net.localId) {
              this.player.takeDamage(amount, attackerPos, this.sound, allowDowned);
            } else if (this.net.mode === 'host') {
              this.net.broadcast({
                type: 'game_event',
                event: 'damage_player',
                targetId,
                amount,
                ax: attackerPos.x,
                ay: attackerPos.y,
                az: attackerPos.z
              });
            }
          }
        });

        this.mercenaries.update(dt, this.player, this.map, this.enemies, this.fx, this.sound, this.mainCamera, {
          onHitEnemy: (eid, amt, head, mercId, pt) => this._handleEnemyHit(eid, amt, head, mercId, pt, mercId),
          onMercStatus: (txt, col) => this.hud.addKillfeed(txt, col)
        });

        this.botAlly.update(dt, this.player, this.enemies, this.fx, this.sound, (eid, amt, head, wid, pt) => {
          this._handleEnemyHit(eid, amt, head, wid, pt, this.net.localId);
        });

        this._updateActiveTraps(dt);
        this._updateContract(dt);

        const localOut = this.player.dead || (this.player.downed && !this.player.hasSelfRevive && !this.mercenaries.canRevivePlayer() && !this.botAlly.canRevivePlayer() && !this.matchConfig.isCoop);
        let anyAllyUp = false;
        for (const rp of this.remotePlayers.players.values()) {
          if (!rp.downed && !rp.dead) anyAllyUp = true;
        }
        const allCoopDown = this.matchConfig.isCoop && (this.player.downed || this.player.dead) && !anyAllyUp;

        if ((!this.matchConfig.isCoop && localOut) || allCoopDown) {
          if (this.net.mode === 'host') this.net.broadcast({ type: 'game_event', event: 'defeat' });
          this._endMatch(false);
        }
      } else {
        this.enemies.updateClientVisuals(dt, this.fx);
      }

      this.remotePlayers.update(dt, this.mainCamera);

      this.fx.update(dt, this.mainCamera, this.player.pos, this.player.downed, (pk) => {
        if (this.net.mode === 'client') {
          this.fx.removePickup(pk.id);
          this.net.sendToHost({ type: 'pickup_claim', pickupId: pk.id });
          return;
        }
        this._activatePowerUp(pk.type, this.net.localId);
        this.fx.removePickup(pk.id);
      }, this.map);

      if (this.net.isConnected()) {
        this.netSyncAccum += dt;
        if (this.netSyncAccum >= 0.05) {
          this.netSyncAccum = 0;
          const myState = {
            type: 'player_state',
            id: this.net.localId,
            name: this._getProfile().name,
            color: this._getSelectedColorObj().hex,
            x: Number(this.player.pos.x.toFixed(2)),
            y: Number(this.player.pos.y.toFixed(2)),
            z: Number(this.player.pos.z.toFixed(2)),
            yaw: Number(this.player.yaw.toFixed(2)),
            pitch: Number(this.player.pitch.toFixed(2)),
            hp: Math.round(this.player.hp),
            shield: Math.round(this.player.shield),
            downed: this.player.downed,
            dead: this.player.dead,
            crouching: this.player.crouching,
            w: this.weapons.activeId,
            pap: Boolean(this.weapons.getActiveSlot()?.pap)
          };

          if (this.net.mode === 'client') {
            this.net.sendToHost(myState);
          } else if (this.net.mode === 'host') {
            const allPlayers = [myState];
            for (const rp of this.remotePlayers.players.values()) {
              allPlayers.push({
                id: rp.id,
                name: rp.name,
                color: rp.colorHex,
                x: Number(rp.pos.x.toFixed(2)),
                y: Number(rp.pos.y.toFixed(2)),
                z: Number(rp.pos.z.toFixed(2)),
                yaw: Number(rp.yaw.toFixed(2)),
                pitch: Number(rp.pitch.toFixed(2)),
                hp: Math.round(rp.hp),
                shield: Math.round(rp.shield),
                downed: rp.downed,
                dead: rp.dead,
                crouching: rp.crouching,
                w: rp.weaponId || 'pistol',
                pap: Boolean(rp.weaponPap)
              });
            }
            this.net.broadcast({
              type: 'world_snapshot',
              players: allPlayers,
              enemies: this.enemies.serializeState(),
              pickups: this.fx.serializePickups(),
              barrels: this.map.barrels.map((b) => b.alive),
              doors: this.map.doors.filter((d) => d.open).map((d) => d.id),
              powerOn: this.map.powerOn,
              barricades: this.map.barricades.map((b) => b.planks),
              mb: {
                state: this.map.mysteryBox.state,
                w: this.map.mysteryBox.chosenWeaponId
              }
            });
          }
        }
      }

      this.hud.update(dt, {
        player: this.player,
        weapons: this.weapons,
        enemies: this.enemies,
        map: this.map,
        remotePlayers: this.remotePlayers,
        mercenaries: this.mercenaries,
        botAlly: this.botAlly,
        contract: this.contract,
        matchTime: this.matchTime,
        fx: this.fx,
        input: this.input,
        net: this.net,
        interactInfo,
        powerupTimers: this.powerupTimers
      });

      this.input.endFrame();

      this._renderMainScene();
      this.renderer.clearDepth();
      this.renderer.render(this.weapons.weaponScene, this.weapons.weaponCamera);
    } else if (this.appState === 'MENU' || this.appState === 'LOBBY') {
      const ang = this.elapsed * 0.11;
      this.mainCamera.position.set(
        Math.cos(ang) * 82,
        30 + Math.sin(this.elapsed * 0.22) * 6,
        Math.sin(ang) * 82
      );
      this.mainCamera.lookAt(0, 3.5, 0);
      this._renderMainScene();
    }
  }
}

window.addEventListener('DOMContentLoaded', () => {
  window.__bastionGame = new BastionZeroGame();
});
