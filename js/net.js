import { NET_PREFIX, MAX_PLAYERS } from './config.js';

const PUBLIC_WEBRTC_SLOTS = 8;
const DIRECTORY_CHANNEL = `${NET_PREFIX}room-directory-v2`;

const ICE_SERVERS = [
  { urls: 'stun:stun.l.google.com:19302' },
  { urls: 'stun:stun1.l.google.com:19302' },
  { urls: 'stun:stun.cloudflare.com:3478' }
];

export class NetworkManager {
  constructor() {
    this.mode = 'offline'; // 'offline' | 'host' | 'client'
    this.transport = 'webrtc'; // 'webrtc' | 'local'
    this.roomId = '';
    this.roomName = '';
    this.inMatch = false;
    this.localId = 'p_' + Math.random().toString(36).slice(2, 9);
    this.localName = 'Agent';
    this.localColor = '#00f0ff';

    this.peer = null;
    this.hostConn = null; // client -> host
    this.clients = new Map(); // id -> { id, name, color, conn, rtt }
    this.channel = null; // BroadcastChannel de salle pour transport local

    this.lobbyConfig = {
      mode: 'zombies',
      difficulty: 'veteran'
    };

    this.playersList = []; // [{ id, name, color, isHost, rtt }]
    this.pingMs = 0;
    this.pingInterval = null;

    // Annuaire de salles en direct (Local BroadcastChannel + Scan P2P WebRTC)
    this.discoveredRooms = new Map(); // key -> roomInfo
    this.directoryChannel = null;
    this.announceInterval = null;
    this.scannerPeer = null;
    this.isScanning = false;

    this.onStatus = null;
    this.onLobbyUpdate = null;
    this.onRoomsUpdate = null;
    this.onChat = null;
    this.onGameStart = null;
    this.onMessage = null;
    this.onDisconnect = null;

    this._initDirectoryChannel();
    window.addEventListener('beforeunload', () => this.disconnect());
  }

  _initDirectoryChannel() {
    if (typeof BroadcastChannel === 'undefined') return;
    try {
      this.directoryChannel = new BroadcastChannel(DIRECTORY_CHANNEL);
      this.directoryChannel.onmessage = (ev) => {
        const msg = ev.data;
        if (!msg || typeof msg !== 'object') return;
        if (msg.type === 'discover_rooms') {
          if (this.mode === 'host' && this.roomId) {
            this._broadcastRoomDirectory();
          }
        } else if (msg.type === 'room_announce' && msg.room) {
          const r = msg.room;
          if (r.roomId === this.roomId && this.mode === 'host') return;
          this._upsertDiscoveredRoom({ ...r, lastSeen: Date.now() });
        } else if (msg.type === 'room_closed' && msg.roomId) {
          this.discoveredRooms.delete(`${msg.transport || 'local'}:${msg.roomId}`);
          this.discoveredRooms.delete(`webrtc:${msg.roomId}`);
          this.discoveredRooms.delete(`local:${msg.roomId}`);
          this._emitRoomsUpdate();
        }
      };
    } catch {
      // BroadcastChannel indisponible dans certains contextes restreints
    }
  }

  _getRoomSummary() {
    return {
      roomId: this.roomId,
      roomName: this.roomName || `Salle de ${this.localName}`,
      hostName: this.localName,
      hostColor: this.localColor,
      transport: this.transport,
      mode: this.lobbyConfig.mode || 'zombies',
      difficulty: this.lobbyConfig.difficulty || 'veteran',
      playersCount: Math.max(1, this.playersList.length),
      maxPlayers: MAX_PLAYERS,
      inProgress: Boolean(this.inMatch)
    };
  }

  _broadcastRoomDirectory() {
    if (this.mode !== 'host' || !this.roomId || !this.directoryChannel) return;
    try {
      this.directoryChannel.postMessage({
        type: 'room_announce',
        room: this._getRoomSummary()
      });
    } catch {}
  }

  _startRoomAnnouncer() {
    this._stopRoomAnnouncer();
    this._broadcastRoomDirectory();
    this.announceInterval = setInterval(() => {
      this._broadcastRoomDirectory();
    }, 2000);
  }

  _stopRoomAnnouncer() {
    if (this.announceInterval) {
      clearInterval(this.announceInterval);
      this.announceInterval = null;
    }
  }

  _upsertDiscoveredRoom(room) {
    if (!room || !room.roomId) return;
    const key = `${room.transport}:${room.roomId}`;
    this.discoveredRooms.set(key, {
      ...room,
      lastSeen: room.lastSeen || Date.now()
    });
    this._emitRoomsUpdate();
  }

  _emitRoomsUpdate() {
    this.onRoomsUpdate?.(this.getAvailableRooms(), this.isScanning);
  }

  getAvailableRooms() {
    const now = Date.now();
    const list = [];
    for (const [key, r] of this.discoveredRooms.entries()) {
      const ttl = r.transport === 'webrtc' ? 35000 : 7500;
      if (now - r.lastSeen > ttl) {
        this.discoveredRooms.delete(key);
        continue;
      }
      list.push(r);
    }
    list.sort((a, b) => (a.inProgress === b.inProgress ? b.lastSeen - a.lastSeen : (a.inProgress ? 1 : -1)));
    return list;
  }

  refreshRooms(preferredTransport = 'webrtc') {
    // Nettoyage des salles expirées + requête locale instantanée
    this.getAvailableRooms();
    try {
      this.directoryChannel?.postMessage({ type: 'discover_rooms' });
    } catch {}

    if (preferredTransport !== 'webrtc' || !window.Peer) {
      this._emitRoomsUpdate();
      return;
    }

    if (this.isScanning) return;
    this.isScanning = true;
    this._emitRoomsUpdate();

    if (this.scannerPeer) {
      try { this.scannerPeer.destroy(); } catch {}
      this.scannerPeer = null;
    }

    let finished = false;
    let settledSlots = 0;
    const totalSlots = PUBLIC_WEBRTC_SLOTS;

    const finishScan = () => {
      if (finished) return;
      finished = true;
      this.isScanning = false;
      if (this.scannerPeer) {
        try { this.scannerPeer.destroy(); } catch {}
        this.scannerPeer = null;
      }
      this._emitRoomsUpdate();
    };

    const markSlotDone = () => {
      settledSlots++;
      if (settledSlots >= totalSlots) {
        finishScan();
      }
    };

    try {
      const scanner = new window.Peer(undefined, {
        debug: 0,
        config: { iceServers: ICE_SERVERS }
      });
      this.scannerPeer = scanner;

      const hardTimeout = setTimeout(finishScan, 3200);

      scanner.on('open', () => {
        for (let i = 1; i <= totalSlots; i++) {
          const slotRoomId = `pub-${i}`;
          if (this.mode === 'host' && this.roomId === slotRoomId) {
            markSlotDone();
            continue;
          }
          let slotDone = false;
          const doneOnce = () => {
            if (!slotDone) {
              slotDone = true;
              markSlotDone();
            }
          };

          try {
            const conn = scanner.connect(NET_PREFIX + slotRoomId, {
              reliable: true,
              serialization: 'json'
            });
            conn.on('open', () => {
              conn.send({ type: 'room_query' });
            });
            conn.on('data', (msg) => {
              if (msg && msg.type === 'room_info' && msg.room) {
                this._upsertDiscoveredRoom({
                  ...msg.room,
                  roomId: slotRoomId,
                  transport: 'webrtc',
                  lastSeen: Date.now()
                });
              }
              try { conn.close(); } catch {}
              doneOnce();
            });
            conn.on('close', doneOnce);
            conn.on('error', doneOnce);
          } catch {
            doneOnce();
          }
        }
      });

      scanner.on('error', (err) => {
        if (err?.type === 'peer-unavailable') {
          markSlotDone();
        } else {
          clearTimeout(hardTimeout);
          finishScan();
        }
      });
    } catch {
      finishScan();
    }
  }

  isConnected() {
    return this.mode === 'host' || this.mode === 'client';
  }

  isHost() {
    return this.mode === 'host' || this.mode === 'offline';
  }

  disconnect() {
    const oldRoomId = this.roomId;
    const oldTransport = this.transport;
    const wasHost = this.mode === 'host';

    this._stopRoomAnnouncer();
    if (wasHost && oldRoomId && this.directoryChannel) {
      try {
        this.directoryChannel.postMessage({
          type: 'room_closed',
          roomId: oldRoomId,
          transport: oldTransport
        });
      } catch {}
    }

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
    this.roomId = '';
    this.roomName = '';
    this.inMatch = false;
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
      roomName: this.roomName,
      players: list,
      config: this.lobbyConfig
    });
    this._broadcastRoomDirectory();
    this.onLobbyUpdate?.(list, this.lobbyConfig, this.roomName);
  }

  async hostRoom(customRoomName, profile, transport = 'webrtc') {
    this.disconnect();
    this.mode = 'host';
    this.transport = transport;
    this.inMatch = false;
    this.localName = profile.name;
    this.localColor = profile.color;
    this.roomName = (customRoomName || '').trim() || `Salle de ${this.localName}`;

    this.playersList = [
      { id: this.localId, name: this.localName, color: this.localColor, isHost: true, rtt: 0 }
    ];

    if (transport === 'local') {
      this.roomId = 'loc-' + Math.random().toString(36).slice(2, 8);
      this._setupLocalHost();
      this._startRoomAnnouncer();
      this.onStatus?.(`Salle locale "${this.roomName}" ouverte !`, 'ok');
      this.onLobbyUpdate?.(this.playersList, this.lobbyConfig, this.roomName);
      return this.roomId;
    }

    if (!window.Peer) {
      throw new Error('PeerJS non chargé.');
    }

    this.onStatus?.('Ouverture de la salle publique P2P WebRTC...', 'info');
    return this._claimWebRtcSlot(1);
  }

  _claimWebRtcSlot(slotIndex) {
    return new Promise((resolve, reject) => {
      let settled = false;
      const candidateRoomId = slotIndex <= PUBLIC_WEBRTC_SLOTS
        ? `pub-${slotIndex}`
        : `pub-${Math.random().toString(36).slice(2, 7)}`;
      const peerId = NET_PREFIX + candidateRoomId;

      const peer = new window.Peer(peerId, {
        debug: 0,
        config: { iceServers: ICE_SERVERS }
      });
      this.peer = peer;

      const timeout = setTimeout(() => {
        if (!settled) {
          settled = true;
          this.disconnect();
          reject(new Error('Délai du serveur de salles dépassé. Essayez le mode Réseau Local / Multi-onglets.'));
        }
      }, 9000);

      peer.on('open', () => {
        if (settled) return;
        settled = true;
        clearTimeout(timeout);
        this.roomId = candidateRoomId;
        this._startRoomAnnouncer();
        this.onStatus?.(`Salle "${this.roomName}" publiée et visible dans la liste !`, 'ok');
        this.onLobbyUpdate?.(this.playersList, this.lobbyConfig, this.roomName);
        resolve(this.roomId);
      });

      peer.on('connection', (conn) => {
        this._attachHostConn(conn);
      });

      peer.on('error', (err) => {
        if (!settled) {
          settled = true;
          clearTimeout(timeout);
          try { peer.destroy(); } catch {}
          if (err?.type === 'unavailable-id' && slotIndex <= PUBLIC_WEBRTC_SLOTS) {
            // Cet emplacement public est déjà occupé par une autre salle : passer au suivant !
            this._claimWebRtcSlot(slotIndex + 1).then(resolve).catch(reject);
            return;
          }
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

      // Requête du navigateur de salles (ne consomme pas de place joueur)
      if (msg.type === 'room_query') {
        conn.send({ type: 'room_info', room: this._getRoomSummary() });
        setTimeout(() => {
          if (!clientId) {
            try { conn.close(); } catch {}
          }
        }, 450);
        return;
      }

      if (msg.type === 'hello') {
        if (this.clients.size >= MAX_PLAYERS - 1) {
          conn.send({ type: 'error', reason: 'Cette salle est complète (4/4).' });
          setTimeout(() => { try { conn.close(); } catch {} }, 150);
          return;
        }
        clientId = msg.id;
        this.clients.set(clientId, {
          id: clientId,
          name: msg.name || 'Coéquipier',
          color: msg.color || '#ff9d00',
          conn,
          rtt: 0
        });
        this._updatePlayersList();
        if (this.inMatch) {
          conn.send({
            type: 'start_game',
            mode: this.lobbyConfig.mode,
            difficulty: this.lobbyConfig.difficulty,
            roomName: this.roomName,
            players: this.playersList
          });
        }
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

  async joinRoom(roomId, profile, transport = 'webrtc', knownRoomName = '') {
    this.disconnect();
    this.mode = 'client';
    this.transport = transport;
    this.roomId = String(roomId || '').trim();
    this.roomName = knownRoomName || 'Salle Coop';
    this.localName = profile.name;
    this.localColor = profile.color;

    if (!this.roomId) {
      throw new Error('Identifiant de salle manquant.');
    }

    if (transport === 'local') {
      return this._setupLocalClient();
    }

    if (!window.Peer) {
      throw new Error('PeerJS non chargé.');
    }

    this.onStatus?.(`Connexion à "${this.roomName}"...`, 'info');
    return new Promise((resolve, reject) => {
      let settled = false;
      this.peer = new window.Peer(undefined, {
        debug: 0,
        config: { iceServers: ICE_SERVERS }
      });

      const timeout = setTimeout(() => {
        if (!settled) {
          settled = true;
          this.disconnect();
          reject(new Error('Impossible de joindre cette salle (fermée ou hors de portée).'));
        }
      }, 10000);

      this.peer.on('open', () => {
        const conn = this.peer.connect(NET_PREFIX + this.roomId, {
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
          this.onStatus?.(`Connecté à "${this.roomName}" !`, 'ok');
          resolve(this.roomId);
        });

        conn.on('data', (msg) => this._handleClientData(msg));
        conn.on('close', () => {
          this.disconnect();
          this.onDisconnect?.('La salle a été fermée par l\'hôte.');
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
          reject(new Error(`Salle indisponible (${err?.type || 'erreur'}).`));
        }
      });
    });
  }

  _handleClientData(msg) {
    if (!msg || typeof msg !== 'object') return;
    if (msg.type === 'error') {
      this.disconnect();
      this.onDisconnect?.(msg.reason || 'Erreur de salle.');
      return;
    }
    if (msg.type === 'lobby_state') {
      this.playersList = msg.players || [];
      this.lobbyConfig = msg.config || this.lobbyConfig;
      if (msg.roomName) this.roomName = msg.roomName;
      this.onLobbyUpdate?.(this.playersList, this.lobbyConfig, this.roomName);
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
      this.inMatch = true;
      if (msg.roomName) this.roomName = msg.roomName;
      this.onGameStart?.(msg);
      return;
    }
    this.onMessage?.(msg, 'host');
  }

  _setupLocalHost() {
    this.channel = new BroadcastChannel(NET_PREFIX + this.roomId);
    this.channel.onmessage = (ev) => {
      const msg = ev.data;
      if (!msg || msg.sender === this.localId) return;
      if (msg.target && msg.target !== 'host' && msg.target !== this.localId) return;

      if (msg.type === 'hello') {
        if (this.clients.size >= MAX_PLAYERS - 1) {
          this.channel.postMessage({
            type: 'error',
            reason: 'Cette salle est complète (4/4).',
            target: msg.id,
            sender: this.localId
          });
          return;
        }
        this.clients.set(msg.id, {
          id: msg.id,
          name: msg.name,
          color: msg.color,
          conn: null,
          rtt: 1
        });
        this._updatePlayersList();
        if (this.inMatch) {
          this.channel.postMessage({
            type: 'start_game',
            mode: this.lobbyConfig.mode,
            difficulty: this.lobbyConfig.difficulty,
            roomName: this.roomName,
            players: this.playersList,
            target: msg.id,
            sender: this.localId
          });
        }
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
      this.channel = new BroadcastChannel(NET_PREFIX + this.roomId);
      let resolved = false;

      const timer = setTimeout(() => {
        if (!resolved) {
          this.disconnect();
          reject(new Error('Cette salle locale n\'est plus active.'));
        }
      }, 2800);

      this.channel.onmessage = (ev) => {
        const msg = ev.data;
        if (!msg || msg.sender === this.localId) return;
        if (msg.target && msg.target !== this.localId) return;

        if (!resolved && (msg.type === 'lobby_state' || msg.type === 'error')) {
          resolved = true;
          clearTimeout(timer);
          if (msg.type === 'error') {
            this.disconnect();
            reject(new Error(msg.reason || 'Salle complète.'));
            return;
          }
          if (msg.roomName) this.roomName = msg.roomName;
          this.onStatus?.(`Connecté à "${this.roomName}" !`, 'ok');
          this._handleClientData(msg);
          resolve(this.roomId);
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
      this._startPingLoop();
    });
  }

  _startPingLoop() {
    if (this.pingInterval) clearInterval(this.pingInterval);
    this.pingInterval = setInterval(() => {
      if (this.mode === 'client') {
        this.sendToHost({ type: 'ping_check', ts: performance.now(), sender: this.localId });
      }
    }, 2000);
  }

  setLobbyConfig(partial) {
    if (this.mode !== 'host') return;
    this.lobbyConfig = { ...this.lobbyConfig, ...partial };
    this._updatePlayersList();
  }

  sendChat(text) {
    const msg = {
      type: 'chat',
      from: this.localName,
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
    this.inMatch = true;
    const payload = {
      type: 'start_game',
      mode: config.mode,
      difficulty: config.difficulty,
      roomName: this.roomName,
      players: this.playersList
    };
    this.broadcast(payload);
    this._broadcastRoomDirectory();
    this.onGameStart?.(payload);
  }

  broadcast(msg) {
    if (this.mode !== 'host') return;
    if (this.transport === 'local' && this.channel) {
      this.channel.postMessage({ ...msg, sender: this.localId });
      return;
    }
    for (const c of this.clients.values()) {
      try {
        c.conn?.send(msg);
      } catch {}
    }
  }

  sendToHost(msg) {
    if (this.mode !== 'client') return;
    if (this.transport === 'local' && this.channel) {
      this.channel.postMessage({ ...msg, sender: this.localId, target: 'host' });
      return;
    }
    try {
      this.hostConn?.send({ ...msg, from: this.localId });
    } catch {}
  }

  sendFireFx(start, end, weaponId) {
    if (!this.isConnected()) return;
    const payload = {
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
    if (this.mode === 'host') this.broadcast(payload);
    else this.sendToHost(payload);
  }
}
