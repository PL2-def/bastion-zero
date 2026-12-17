import { NET_PREFIX, ROOM_CODE_ALPHABET, MAX_PLAYERS } from './config.js';

export function generateRoomCode() {
  let code = '';
  for (let i = 0; i < 6; i++) {
    code += ROOM_CODE_ALPHABET[Math.floor(Math.random() * ROOM_CODE_ALPHABET.length)];
  }
  return code;
}

export class NetworkManager {
  constructor() {
    this.mode = 'offline'; // 'offline' | 'host' | 'client'
    this.transport = 'webrtc'; // 'webrtc' | 'local'
    this.roomCode = '';
    this.localId = 'p_' + Math.random().toString(36).slice(2, 9);
    this.localName = 'Agent';
    this.localColor = '#00f0ff';

    this.peer = null;
    this.hostConn = null; // client -> host
    this.clients = new Map(); // id -> { id, name, color, conn, rtt }
    this.channel = null; // BroadcastChannel pour transport local

    this.lobbyConfig = {
      mode: 'campaign',
      difficulty: 'veteran'
    };

    this.playersList = []; // [{ id, name, color, isHost, rtt }]
    this.pingMs = 0;
    this.pingInterval = null;

    this.onStatus = null;
    this.onLobbyUpdate = null;
    this.onChat = null;
    this.onGameStart = null;
    this.onMessage = null;
    this.onDisconnect = null;
  }

  isConnected() {
    return this.mode === 'host' || this.mode === 'client';
  }

  isHost() {
    return this.mode === 'host' || this.mode === 'offline';
  }

  disconnect() {
    if (this.pingInterval) {
      clearInterval(this.pingInterval);
      this.pingInterval = null;
    }
    if (this.hostConn) {
      try { this.hostConn.close(); } catch {}
      this.hostConn = null;
    }
    for (const c of this.clients.values()) {
      try { c.conn?.close(); } catch {}
    }
    this.clients.clear();
    if (this.peer) {
      try { this.peer.destroy(); } catch {}
      this.peer = null;
    }
    if (this.channel) {
      try { this.channel.close(); } catch {}
      this.channel = null;
    }
    this.mode = 'offline';
    this.roomCode = '';
    this.playersList = [];
    this.pingMs = 0;
  }

  _updatePlayersList() {
    if (this.mode !== 'host') return;
    const list = [
      { id: this.localId, name: this.localName, color: this.localColor, isHost: true, rtt: 0 }
    ];
    for (const c of this.clients.values()) {
      list.push({ id: c.id, name: c.name, color: c.color, isHost: false, rtt: c.rtt || 0 });
    }
    this.playersList = list;
    this.broadcast({
      type: 'lobby_state',
      players: list,
      config: this.lobbyConfig
    });
    this.onLobbyUpdate?.(list, this.lobbyConfig);
  }

  async hostRoom(roomCode, profile, transport = 'webrtc') {
    this.disconnect();
    this.mode = 'host';
    this.transport = transport;
    this.roomCode = (roomCode || generateRoomCode()).toUpperCase();
    this.localName = profile.name;
    this.localColor = profile.color;

    this.playersList = [
      { id: this.localId, name: this.localName, color: this.localColor, isHost: true, rtt: 0 }
    ];

    if (transport === 'local') {
      this._setupLocalHost();
      this.onStatus?.('Salon local prêt — en attente d\'onglets coéquipiers.', 'ok');
      this.onLobbyUpdate?.(this.playersList, this.lobbyConfig);
      return this.roomCode;
    }

    if (!window.Peer) {
      throw new Error('PeerJS non chargé.');
    }

    this.onStatus?.('Initialisation du nœud P2P WebRTC...', 'info');
    return new Promise((resolve, reject) => {
      let settled = false;
      const peerId = NET_PREFIX + this.roomCode;
      this.peer = new window.Peer(peerId, {
        debug: 1,
        config: {
          iceServers: [
            { urls: 'stun:stun.l.google.com:19302' },
            { urls: 'stun:stun1.l.google.com:19302' },
            { urls: 'stun:stun.cloudflare.com:3478' }
          ]
        }
      });

      const timeout = setTimeout(() => {
        if (!settled) {
          settled = true;
          this.disconnect();
          reject(new Error('Délai de connexion au serveur de signalisation dépassé. Essayez le mode Local / Hors-ligne.'));
        }
      }, 9000);

      this.peer.on('open', () => {
        if (settled) return;
        settled = true;
        clearTimeout(timeout);
        this.onStatus?.(`Escouade ouverte (${this.roomCode}). Partagez le code ou le lien !`, 'ok');
        this.onLobbyUpdate?.(this.playersList, this.lobbyConfig);
        resolve(this.roomCode);
      });

      this.peer.on('connection', (conn) => {
        if (this.clients.size >= MAX_PLAYERS - 1) {
          conn.on('open', () => {
            conn.send({ type: 'error', reason: 'Escouade complète (4/4).' });
            conn.close();
          });
          return;
        }
        this._attachHostConn(conn);
      });

      this.peer.on('error', (err) => {
        if (!settled) {
          settled = true;
          clearTimeout(timeout);
          this.disconnect();
          reject(new Error(`Erreur WebRTC : ${err?.type || err?.message || 'inconnue'}`));
        } else {
          this.onStatus?.(`Alerte réseau : ${err?.type || err?.message}`, 'warn');
        }
      });
    });
  }

  _attachHostConn(conn) {
    let clientId = null;
    conn.on('data', (msg) => {
      if (!msg || typeof msg !== 'object') return;
      if (msg.type === 'hello') {
        clientId = msg.id;
        this.clients.set(clientId, {
          id: clientId,
          name: msg.name || 'Coéquipier',
          color: msg.color || '#ff9d00',
          conn,
          rtt: 0
        });
        this._updatePlayersList();
        return;
      }
      if (msg.type === 'ping_check') {
        conn.send({ type: 'pong_check', ts: msg.ts });
        return;
      }
      if (msg.type === 'pong_rtt') {
        const c = this.clients.get(msg.from);
        if (c) c.rtt = msg.rtt;
        return;
      }
      if (msg.type === 'chat') {
        this.broadcast(msg);
        this.onChat?.(msg);
        return;
      }
      this.onMessage?.(msg, clientId || msg.from);
    });

    conn.on('close', () => {
      if (clientId && this.clients.has(clientId)) {
        this.clients.delete(clientId);
        this._updatePlayersList();
        this.onMessage?.({ type: 'player_left', id: clientId }, clientId);
      }
    });
  }

  async joinRoom(roomCode, profile, transport = 'webrtc') {
    this.disconnect();
    this.mode = 'client';
    this.transport = transport;
    this.roomCode = roomCode.trim().toUpperCase();
    this.localName = profile.name;
    this.localColor = profile.color;

    if (transport === 'local') {
      return this._setupLocalClient();
    }

    if (!window.Peer) {
      throw new Error('PeerJS non chargé.');
    }

    this.onStatus?.(`Connexion à l'escouade ${this.roomCode}...`, 'info');
    return new Promise((resolve, reject) => {
      let settled = false;
      this.peer = new window.Peer(undefined, {
        debug: 1,
        config: {
          iceServers: [
            { urls: 'stun:stun.l.google.com:19302' },
            { urls: 'stun:stun1.l.google.com:19302' },
            { urls: 'stun:stun.cloudflare.com:3478' }
          ]
        }
      });

      const timeout = setTimeout(() => {
        if (!settled) {
          settled = true;
          this.disconnect();
          reject(new Error(`Impossible de joindre l'escouade ${this.roomCode}. Vérifiez le code ou utilisez le mode Local.`));
        }
      }, 10000);

      this.peer.on('open', () => {
        const conn = this.peer.connect(NET_PREFIX + this.roomCode, {
          reliable: true,
          serialization: 'json'
        });
        this.hostConn = conn;

        conn.on('open', () => {
          if (settled) return;
          settled = true;
          clearTimeout(timeout);
          conn.send({
            type: 'hello',
            id: this.localId,
            name: this.localName,
            color: this.localColor
          });
          this._startPingLoop();
          this.onStatus?.(`Connecté à l'escouade ${this.roomCode} !`, 'ok');
          resolve(this.roomCode);
        });

        conn.on('data', (msg) => this._handleClientData(msg));
        conn.on('close', () => {
          this.disconnect();
          this.onDisconnect?.('Connexion à l\'hôte perdue.');
        });
        conn.on('error', (err) => {
          if (!settled) {
            settled = true;
            clearTimeout(timeout);
            this.disconnect();
            reject(new Error(`Connexion refusée : ${err?.message || 'inconnue'}`));
          }
        });
      });

      this.peer.on('error', (err) => {
        if (!settled) {
          settled = true;
          clearTimeout(timeout);
          this.disconnect();
          reject(new Error(`Escouade introuvable (${err?.type || 'erreur'}).`));
        }
      });
    });
  }

  _handleClientData(msg) {
    if (!msg || typeof msg !== 'object') return;
    if (msg.type === 'error') {
      this.disconnect();
      this.onDisconnect?.(msg.reason || 'Erreur de salon.');
      return;
    }
    if (msg.type === 'lobby_state') {
      this.playersList = msg.players || [];
      this.lobbyConfig = msg.config || this.lobbyConfig;
      this.onLobbyUpdate?.(this.playersList, this.lobbyConfig);
      return;
    }
    if (msg.type === 'pong_check') {
      this.pingMs = Math.max(1, Math.round(performance.now() - msg.ts));
      this.sendToHost({ type: 'pong_rtt', from: this.localId, rtt: this.pingMs });
      return;
    }
    if (msg.type === 'chat') {
      this.onChat?.(msg);
      return;
    }
    if (msg.type === 'start_game') {
      this.onGameStart?.(msg);
      return;
    }
    this.onMessage?.(msg, 'host');
  }

  // Transport Local BroadcastChannel (pour jeu multi-onglets sans internet)
  _setupLocalHost() {
    this.channel = new BroadcastChannel(NET_PREFIX + this.roomCode);
    this.channel.onmessage = (ev) => {
      const msg = ev.data;
      if (!msg || msg.sender === this.localId) return;
      if (msg.target && msg.target !== 'host' && msg.target !== this.localId) return;

      if (msg.type === 'hello') {
        if (this.clients.size >= MAX_PLAYERS - 1) return;
        this.clients.set(msg.id, {
          id: msg.id,
          name: msg.name,
          color: msg.color,
          conn: null,
          rtt: 1
        });
        this._updatePlayersList();
        return;
      }
      if (msg.type === 'ping_check') {
        this.channel.postMessage({ type: 'pong_check', ts: msg.ts, target: msg.sender, sender: this.localId });
        return;
      }
      if (msg.type === 'chat') {
        this.broadcast(msg);
        this.onChat?.(msg);
        return;
      }
      if (msg.type === 'player_left') {
        this.clients.delete(msg.id);
        this._updatePlayersList();
        this.onMessage?.(msg, msg.id);
        return;
      }
      this.onMessage?.(msg, msg.sender || msg.from);
    };
  }

  _setupLocalClient() {
    return new Promise((resolve, reject) => {
      this.channel = new BroadcastChannel(NET_PREFIX + this.roomCode);
      let resolved = false;

      const timer = setTimeout(() => {
        if (!resolved) {
          this.disconnect();
          reject(new Error(`Aucun salon local "${this.roomCode}" trouvé dans cet autre onglet.`));
        }
      }, 2800);

      this.channel.onmessage = (ev) => {
        const msg = ev.data;
        if (!msg || msg.sender === this.localId) return;
        if (msg.target && msg.target !== this.localId) return;

        if (!resolved && msg.type === 'lobby_state') {
          resolved = true;
          clearTimeout(timer);
          this.onStatus?.(`Connecté en local à ${this.roomCode} !`, 'ok');
          this._handleClientData(msg);
          resolve(this.roomCode);
          return;
        }
        this._handleClientData(msg);
      };

      this.channel.postMessage({
        type: 'hello',
        id: this.localId,
        name: this.localName,
        color: this.localColor,
        sender: this.localId,
        target: 'host'
      });
    });
  }

  _startPingLoop() {
    if (this.pingInterval) clearInterval(this.pingInterval);
    this.pingInterval = setInterval(() => {
      if (this.mode === 'client') {
        this.sendToHost({ type: 'ping_check', ts: performance.now(), sender: this.localId });
      }
    }, 2500);
  }

  setLobbyConfig(partial) {
    this.lobbyConfig = { ...this.lobbyConfig, ...partial };
    if (this.mode === 'host') {
      this._updatePlayersList();
    }
  }

  sendChat(text) {
    const msg = {
      type: 'chat',
      sender: this.localId,
      name: this.localName,
      color: this.localColor,
      text: text.slice(0, 140)
    };
    if (this.mode === 'host') {
      this.broadcast(msg);
      this.onChat?.(msg);
    } else if (this.mode === 'client') {
      this.sendToHost(msg);
    }
  }

  startMatchBroadcast(config) {
    if (this.mode !== 'host') return;
    const payload = {
      type: 'start_game',
      mode: config.mode,
      difficulty: config.difficulty,
      players: this.playersList
    };
    this.broadcast(payload);
    this.onGameStart?.(payload);
  }

  broadcast(msg) {
    if (this.mode !== 'host') return;
    if (this.transport === 'local') {
      this.channel?.postMessage({ ...msg, sender: this.localId });
      return;
    }
    for (const c of this.clients.values()) {
      if (c.conn?.open) {
        c.conn.send(msg);
      }
    }
  }

  sendToHost(msg) {
    if (this.mode !== 'client') return;
    const payload = { ...msg, from: this.localId, sender: this.localId };
    if (this.transport === 'local') {
      this.channel?.postMessage({ ...payload, target: 'host' });
      return;
    }
    if (this.hostConn?.open) {
      this.hostConn.send(payload);
    }
  }

  sendFireFx(start, end, weaponId) {
    if (!this.isConnected()) return;
    const msg = {
      type: 'fire_fx',
      from: this.localId,
      w: weaponId,
      sx: Number(start.x.toFixed(2)),
      sy: Number(start.y.toFixed(2)),
      sz: Number(start.z.toFixed(2)),
      ex: Number(end.x.toFixed(2)),
      ey: Number(end.y.toFixed(2)),
      ez: Number(end.z.toFixed(2))
    };
    if (this.mode === 'host') this.broadcast(msg);
    else this.sendToHost(msg);
  }
}
