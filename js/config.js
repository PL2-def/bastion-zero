export const GAME_TITLE = 'BASTION ZÉRO — ZOMBIES';
export const NET_PREFIX = 'bastion-zero-fps-v1-';
export const ROOM_CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
export const MAX_PLAYERS = 4;

export const PLAYER_COLORS = [
  { id: 'cyan', label: 'Cyan Tactique', hex: '#00f0ff', int: 0x00f0ff },
  { id: 'amber', label: 'Ambre Sol', hex: '#ff9d00', int: 0xff9d00 },
  { id: 'emerald', label: 'Émeraude', hex: '#22ff88', int: 0x22ff88 },
  { id: 'violet', label: 'Néon Violet', hex: '#b44cff', int: 0xb44cff },
  { id: 'crimson', label: 'Cramoisi', hex: '#ff3366', int: 0xff3366 }
];

export const BO_POINTS = {
  start: 500,
  hit: 10,
  kill: 60,
  headshot: 100,
  melee: 130,
  repair: 10,
  maxRepairPerRound: 120,
  nuke: 400,
  carpenter: 200,
  mysteryBox: 950,
  packAPunch: 5000
};

export const WEAPON_ORDER = ['pistol', 'smg', 'shotgun', 'ar', 'railgun', 'lmg', 'raygun', 'plasma'];

export const WEAPONS = {
  pistol: {
    id: 'pistol',
    slot: 1,
    name: 'M1911 Tactical',
    papName: 'Mustang & Sally',
    shortName: 'M1911',
    type: 'hitscan',
    auto: false,
    fireRate: 6.5,
    damage: 26,
    headshotMult: 2.0,
    pellets: 1,
    pierce: 1,
    spread: 0.014,
    adsSpread: 0.004,
    magSize: 8,
    maxReserve: 80,
    reloadTime: 1.35,
    adsFov: 64,
    recoilPitch: 0.018,
    recoilYaw: 0.006,
    range: 110,
    color: 0xffcc66,
    explosiveOnPap: true,
    splashDamage: 140,
    splashRadius: 3.6,
    projectileSpeed: 52,
    unlockedByDefault: true
  },
  smg: {
    id: 'smg',
    slot: 2,
    name: 'Viper MP-40',
    papName: 'Spectre Quantique',
    shortName: 'MP-40',
    type: 'hitscan',
    auto: true,
    fireRate: 11.5,
    damage: 24,
    headshotMult: 1.9,
    pellets: 1,
    pierce: 1,
    spread: 0.022,
    adsSpread: 0.008,
    magSize: 32,
    maxReserve: 192,
    reloadTime: 1.65,
    adsFov: 60,
    recoilPitch: 0.011,
    recoilYaw: 0.007,
    range: 110,
    color: 0x38bdf8,
    wallCost: 1000,
    unlockedByDefault: false
  },
  shotgun: {
    id: 'shotgun',
    slot: 3,
    name: 'Breacher SG-12',
    papName: 'Briseur d\'Enfer',
    shortName: 'SG-12',
    type: 'hitscan',
    auto: false,
    fireRate: 1.4,
    damage: 18,
    headshotMult: 1.75,
    pellets: 8,
    pierce: 1,
    spread: 0.066,
    adsSpread: 0.04,
    magSize: 8,
    maxReserve: 48,
    reloadTime: 2.1,
    adsFov: 64,
    recoilPitch: 0.05,
    recoilYaw: 0.018,
    range: 65,
    color: 0xff9d00,
    wallCost: 1250,
    unlockedByDefault: false
  },
  ar: {
    id: 'ar',
    slot: 4,
    name: 'Vanguard AR-9',
    papName: 'Valkyrie MK-IX',
    shortName: 'AR-9',
    type: 'hitscan',
    auto: true,
    fireRate: 9.5,
    damage: 32,
    headshotMult: 2.0,
    pellets: 1,
    pierce: 1,
    spread: 0.014,
    adsSpread: 0.004,
    magSize: 30,
    maxReserve: 180,
    reloadTime: 1.8,
    adsFov: 56,
    recoilPitch: 0.014,
    recoilYaw: 0.006,
    range: 150,
    color: 0x00f0ff,
    wallCost: 1500,
    unlockedByDefault: false
  },
  railgun: {
    id: 'railgun',
    slot: 5,
    name: 'Longbow DMR-X',
    papName: 'Éclipse Zéro',
    shortName: 'DMR-X',
    type: 'hitscan',
    auto: false,
    fireRate: 1.45,
    damage: 115,
    headshotMult: 2.8,
    pellets: 1,
    pierce: 4,
    spread: 0.005,
    adsSpread: 0.0005,
    magSize: 6,
    maxReserve: 42,
    reloadTime: 2.1,
    adsFov: 32,
    recoilPitch: 0.042,
    recoilYaw: 0.01,
    range: 200,
    color: 0x66f7ff,
    isSniper: true,
    wallCost: 2000,
    unlockedByDefault: false
  },
  lmg: {
    id: 'lmg',
    slot: 6,
    name: 'Vulcan MG-88',
    papName: 'Fureur Titane',
    shortName: 'MG-88',
    type: 'hitscan',
    auto: true,
    fireRate: 10.5,
    damage: 36,
    headshotMult: 1.9,
    pellets: 1,
    pierce: 2,
    spread: 0.02,
    adsSpread: 0.007,
    magSize: 75,
    maxReserve: 300,
    reloadTime: 3.4,
    adsFov: 58,
    recoilPitch: 0.015,
    recoilYaw: 0.009,
    range: 150,
    color: 0xfacc15,
    boxOnly: true,
    unlockedByDefault: false
  },
  raygun: {
    id: 'raygun',
    slot: 7,
    name: 'Ray Gun X-935',
    papName: 'Porter\'s X2 Ray Gun',
    shortName: 'RAY GUN',
    type: 'projectile',
    projectileKind: 'raygun',
    auto: true,
    fireRate: 3.6,
    damage: 155,
    splashDamage: 110,
    splashRadius: 3.4,
    headshotMult: 1.5,
    pellets: 1,
    pierce: 1,
    spread: 0.008,
    adsSpread: 0.003,
    magSize: 20,
    maxReserve: 160,
    reloadTime: 2.2,
    adsFov: 60,
    recoilPitch: 0.02,
    recoilYaw: 0.006,
    projectileSpeed: 64,
    range: 150,
    color: 0x22ff55,
    boxOnly: true,
    wonderWeapon: true,
    unlockedByDefault: false
  },
  plasma: {
    id: 'plasma',
    slot: 8,
    name: 'Canon Helios Ω',
    papName: 'Supernova Ω',
    shortName: 'HELIOS',
    type: 'projectile',
    projectileKind: 'plasma',
    auto: true,
    fireRate: 4.2,
    damage: 110,
    splashDamage: 85,
    splashRadius: 4.2,
    headshotMult: 1.5,
    pellets: 1,
    pierce: 1,
    spread: 0.01,
    adsSpread: 0.004,
    magSize: 20,
    maxReserve: 100,
    reloadTime: 2.2,
    adsFov: 58,
    recoilPitch: 0.024,
    recoilYaw: 0.008,
    projectileSpeed: 56,
    range: 140,
    color: 0xb44cff,
    boxOnly: true,
    wonderWeapon: true,
    unlockedByDefault: false
  }
};

export const GRENADE_CONFIG = {
  maxCount: 4,
  startCount: 2,
  fuseTime: 1.8,
  radius: 7.2,
  damage: 240,
  throwSpeed: 24,
  gravity: 22
};

export const MELEE_CONFIG = {
  range: 2.6,
  damage: 110,
  cooldown: 0.55,
  knockback: 9
};

export const ENEMY_TYPES = {
  walker: {
    id: 'walker',
    name: 'Zombie Infecté',
    hp: 100,
    speed: 3.7,
    damage: 24,
    attackRange: 2.0,
    attackCooldown: 1.05,
    radius: 0.52,
    height: 1.85,
    color: 0x4b5542,
    accent: 0xff9d00,
    credits: 60,
    score: 100,
    bodyMult: 1.0,
    headMult: 2.2
  },
  runner: {
    id: 'runner',
    name: 'Zombie Sprinteur',
    hp: 115,
    speed: 7.4,
    damage: 26,
    attackRange: 2.1,
    attackCooldown: 0.85,
    radius: 0.5,
    height: 1.82,
    color: 0x4a2f2f,
    accent: 0xff2233,
    credits: 70,
    score: 130,
    bodyMult: 1.0,
    headMult: 2.2
  },
  hellhound: {
    id: 'hellhound',
    name: 'Chien de l\'Enfer',
    hp: 95,
    speed: 9.2,
    damage: 28,
    attackRange: 2.2,
    attackCooldown: 0.8,
    radius: 0.58,
    height: 1.15,
    color: 0x261414,
    accent: 0xff5500,
    credits: 80,
    score: 150,
    isDog: true,
    bodyMult: 1.0,
    headMult: 2.0
  },
  spitter: {
    id: 'spitter',
    name: 'Mutant Nova-6',
    hp: 130,
    speed: 4.4,
    damage: 18,
    attackRange: 26,
    preferredDist: 13,
    attackCooldown: 1.8,
    projectileSpeed: 28,
    radius: 0.58,
    height: 1.72,
    color: 0x243b2a,
    accent: 0x44ff44,
    credits: 90,
    score: 180,
    toxicDeath: true,
    bodyMult: 1.0,
    headMult: 2.0
  },
  brute: {
    id: 'brute',
    name: 'Brute Blindée',
    hp: 460,
    speed: 3.4,
    damage: 36,
    attackRange: 24,
    preferredDist: 9,
    attackCooldown: 2.0,
    projectileSpeed: 24,
    radius: 0.95,
    height: 2.55,
    color: 0x2a2438,
    accent: 0xb44cff,
    credits: 150,
    score: 350,
    bodyMult: 0.7,
    headMult: 2.3
  },
  boss: {
    id: 'boss',
    name: 'Panzer Soldat Ω',
    hp: 2200,
    speed: 3.6,
    damage: 40,
    attackRange: 34,
    preferredDist: 13,
    attackCooldown: 1.8,
    shockwaveCooldown: 7.5,
    shockwaveRadius: 11.5,
    shockwaveDamage: 48,
    projectileSpeed: 27,
    radius: 1.45,
    height: 3.75,
    color: 0x26151b,
    accent: 0xff1e56,
    credits: 500,
    score: 1500,
    bodyMult: 0.8,
    headMult: 2.2,
    isBoss: true
  }
};

export const PERKS = {
  quick_revive: {
    id: 'quick_revive',
    name: 'Réanimation Rapide',
    abbr: 'QR',
    desc: 'Auto-réanimation en Solo ; réanimation 2x plus rapide en Coop.',
    soloCost: 500,
    coopCost: 1500,
    color: '#00e5ff',
    int: 0x00e5ff,
    requiresPowerSolo: false,
    requiresPowerCoop: true
  },
  juggernog: {
    id: 'juggernog',
    name: 'Mastodonte',
    abbr: 'JG',
    desc: 'Augmente votre Santé maximale à 250 PV.',
    cost: 2500,
    color: '#ff2a44',
    int: 0xff2a44,
    requiresPower: true
  },
  speed_cola: {
    id: 'speed_cola',
    name: 'Passe-Passe',
    abbr: 'SC',
    desc: 'Recharge vos armes 2x plus vite.',
    cost: 3000,
    color: '#22ff77',
    int: 0x22ff77,
    requiresPower: true
  },
  double_tap: {
    id: 'double_tap',
    name: 'Double Coup II',
    abbr: 'DT',
    desc: '+33 % cadence de tir et +35 % dégâts par balle.',
    cost: 2000,
    color: '#ff9d00',
    int: 0xff9d00,
    requiresPower: true
  },
  stamin_up: {
    id: 'stamin_up',
    name: 'Énergie',
    abbr: 'SU',
    desc: '+22 % vitesse de déplacement et sprint prolongé.',
    cost: 2000,
    color: '#facc15',
    int: 0xfacc15,
    requiresPower: true
  }
};

export const POWERUPS = {
  max_ammo: { id: 'max_ammo', label: 'MUNITIONS MAX', color: '#facc15', int: 0xfacc15 },
  insta_kill: { id: 'insta_kill', label: 'MORT INSTANTANÉE', color: '#00f0ff', int: 0x00f0ff, duration: 30 },
  double_points: { id: 'double_points', label: 'DOUBLE POINTS x2', color: '#ff9d00', int: 0xff9d00, duration: 30 },
  nuke: { id: 'nuke', label: 'BOMBE NUCLÉAIRE', color: '#ffffff', int: 0xfff3b0 },
  carpenter: { id: 'carpenter', label: 'CHARPENTIER', color: '#38bdf8', int: 0x38bdf8 }
};

export const DIFFICULTIES = {
  recruit: {
    id: 'recruit',
    label: 'Recrue',
    desc: 'Dégâts reçus réduits (0.75x) et points +15%. Idéal pour explorer le complexe.',
    enemyHpMult: 0.85,
    enemyDmgMult: 0.75,
    creditMult: 1.15
  },
  veteran: {
    id: 'veteran',
    label: 'Vétéran',
    desc: 'Équilibre Black Ops Zombies authentique (1.0x).',
    enemyHpMult: 1.0,
    enemyDmgMult: 1.0,
    creditMult: 1.0
  },
  nightmare: {
    id: 'nightmare',
    label: 'Cauchemar',
    desc: 'Zombies renforcés (1.3x PV et dégâts). Pour escouades aguerries.',
    enemyHpMult: 1.3,
    enemyDmgMult: 1.3,
    creditMult: 1.25
  }
};

export const GAME_MODES = {
  zombies: {
    id: 'zombies',
    label: 'Survie Zombies (Manches Infinies — BO)',
    desc: 'Manches sans fin, portes, courant, Boîte Mystère, Pack-a-Punch, Atouts, Chiens (manche 5) & Panzer (manche 10+).',
    maxWaves: Infinity
  },
  extraction: {
    id: 'extraction',
    label: 'Opération Extraction (10 Manches + Panzer)',
    desc: 'Survivez jusqu\'à la manche 10 et éliminez le Boss Panzer Soldat Ω pour sécuriser le complexe.',
    maxWaves: 10
  }
};

export const ARMORY_ITEMS = [
  {
    id: 'ammo',
    key: '1',
    name: 'Ravitaillement Munitions',
    desc: 'Remplit les chargeurs & réserves de toutes vos armes équipées.',
    baseCost: 500,
    maxLevel: Infinity
  },
  {
    id: 'medkit',
    key: '2',
    name: 'Plaques d\'Armure & Soin',
    desc: 'Restaure 100 % Santé et Bouclier tactique.',
    baseCost: 600,
    maxLevel: Infinity
  },
  {
    id: 'grenades',
    key: '3',
    name: 'Pack Grenades Frag',
    desc: 'Recharge vos grenades Frag au maximum (4).',
    baseCost: 400,
    maxLevel: Infinity
  },
  {
    id: 'damage',
    key: '4',
    name: 'Munitions Élément 115',
    desc: '+15 % dégâts supplémentaires sur toutes les armes par niveau.',
    costs: [1200, 2000, 3200],
    maxLevel: 3
  },
  {
    id: 'third_slot',
    key: '5',
    name: 'Sangle Tactique (3e Arme)',
    desc: 'Permet de porter 3 armes simultanément (façon Coup de Pied).',
    costs: [3000],
    maxLevel: 1
  },
  {
    id: 'injector',
    key: '6',
    name: 'Injecteur Auto-Réanimation',
    desc: 'Vous relève automatiquement en 3,5 s si vous tombez à terre (1 charge).',
    baseCost: 1500,
    maxLevel: 1
  }
];

export const DEFAULT_SETTINGS = {
  playerName: 'Agent-' + Math.floor(100 + Math.random() * 899),
  playerColor: 'cyan',
  sensitivity: 1.0,
  fov: 78,
  volume: 0.65,
  music: true,
  muted: false
};
