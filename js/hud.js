import { WEAPONS, ARMORY_ITEMS, PERKS, MERCENARIES } from './config.js';

const ROMAN_ROUNDS = ['', 'I', 'II', 'III', 'IV', 'V'];

export class HUDManager {
  constructor() {
    this.el = {
      hud: document.getElementById('hud'),
      nukeFlash: document.getElementById('nuke-flash'),
      damageVignette: document.getElementById('damage-vignette'),
      damageDir: document.getElementById('damage-dir'),
      sniperScope: document.getElementById('sniper-scope'),
      lockBanner: document.getElementById('pointer-lock-banner'),
      minimap: document.getElementById('minimap'),
      sectorLabel: document.getElementById('sector-label'),
      powerStatus: document.getElementById('power-status'),
      squadHud: document.getElementById('squad-hud'),
      roundBadge: document.getElementById('round-badge'),
      waveTitle: document.getElementById('wave-title'),
      waveSub: document.getElementById('wave-sub'),
      btnSkipIntermission: document.getElementById('btn-skip-intermission'),
      objectiveWrap: document.getElementById('objective-bar-wrap'),
      objectiveLabel: document.getElementById('objective-label'),
      objectiveFill: document.getElementById('objective-bar-fill'),
      bossWrap: document.getElementById('boss-bar-wrap'),
      bossFill: document.getElementById('boss-bar-fill'),
      waveAnnouncement: document.getElementById('wave-announcement'),
      credits: document.getElementById('hud-credits'),
      score: document.getElementById('hud-score'),
      perf: document.getElementById('hud-perf'),
      killfeed: document.getElementById('killfeed'),
      crosshair: document.getElementById('crosshair'),
      hitmarker: document.getElementById('hitmarker'),
      downedBanner: document.getElementById('downed-banner'),
      downedSub: document.getElementById('downed-sub'),
      interactPrompt: document.getElementById('interact-prompt'),
      interactText: document.getElementById('interact-text'),
      interactBarWrap: document.getElementById('interact-bar-wrap'),
      interactBarFill: document.getElementById('interact-bar-fill'),
      powerupsBar: document.getElementById('powerups-bar'),
      perksBar: document.getElementById('perks-bar'),
      shieldBar: document.getElementById('shield-bar'),
      shieldVal: document.getElementById('shield-val'),
      hpBar: document.getElementById('hp-bar'),
      hpVal: document.getElementById('hp-val'),
      injectorBadge: document.getElementById('injector-badge'),
      gambinosAuraBadge: document.getElementById('gambinos-aura-badge'),
      reloadWrap: document.getElementById('reload-bar-wrap'),
      reloadFill: document.getElementById('reload-bar-fill'),
      weaponName: document.getElementById('weapon-name'),
      grenadeCount: document.getElementById('grenade-count'),
      ammoMag: document.getElementById('ammo-mag'),
      ammoReserve: document.getElementById('ammo-reserve'),
      weaponSlots: document.getElementById('weapon-slots'),
      armoryCredits: document.getElementById('armory-credits'),
      armoryGrid: document.getElementById('armory-grid'),
      radioCredits: document.getElementById('radio-credits'),
      radioSquadCount: document.getElementById('radio-squad-count'),
      radioGrid: document.getElementById('radio-grid')
    };

    this.minimapCtx = this.el.minimap.getContext('2d');
    this.hitmarkerTimer = 0;
    this.damageFlashTimer = 0;
    this.damageDirTimer = 0;
    this.nukeFlashTimer = 0;
    this.announcementTimer = 0;
    this.crosshairSpread = 0;
    this.killfeedItems = [];
    this.fpsAccum = 0;
    this.fpsFrames = 0;
    this.currentFps = 60;
  }

  setVisible(visible) {
    this.el.hud.classList.toggle('hidden', !visible);
  }

  showAnnouncement(text, duration = 2.6) {
    this.el.waveAnnouncement.textContent = text;
    this.el.waveAnnouncement.classList.remove('hidden');
    this.announcementTimer = duration;
  }

  triggerHitmarker(isHeadshot) {
    this.hitmarkerTimer = 0.14;
    this.el.hitmarker.classList.remove('hidden');
    this.el.hitmarker.classList.toggle('headshot', Boolean(isHeadshot));
  }

  triggerNukeFlash() {
    this.nukeFlashTimer = 0.85;
  }

  triggerDamageFlash(playerPos, playerYaw, attackerPos) {
    this.damageFlashTimer = 0.35;
    if (attackerPos) {
      const dx = attackerPos.x - playerPos.x;
      const dz = attackerPos.z - playerPos.z;
      const worldAngle = Math.atan2(dx, -dz);
      const relAngle = worldAngle + playerYaw;
      this.el.damageDir.style.transform = `rotate(${relAngle}rad)`;
      this.damageDirTimer = 0.55;
    }
  }

  addKillfeed(text, color = '#00f0ff') {
    const item = document.createElement('div');
    item.className = 'kf-item';
    item.style.borderRightColor = color;
    item.textContent = text;
    this.el.killfeed.prepend(item);
    this.killfeedItems.push({ el: item, life: 4.5 });
    while (this.killfeedItems.length > 5) {
      const oldest = this.killfeedItems.shift();
      oldest.el.remove();
    }
  }

  clearKillfeed() {
    for (const k of this.killfeedItems) k.el.remove();
    this.killfeedItems.length = 0;
  }

  renderArmory(player, weapons, onBuy) {
    this.el.armoryCredits.textContent = `${player.credits} PTS`;
    this.el.armoryGrid.innerHTML = '';

    for (const item of ARMORY_ITEMS) {
      let level = 0;
      let maxed = false;
      let cost = item.baseCost || 0;

      if (item.id === 'damage') {
        level = player.damageLevel;
        maxed = level >= item.maxLevel;
        cost = maxed ? 0 : item.costs[level];
      } else if (item.id === 'third_slot') {
        maxed = weapons.maxSlots >= 3;
        cost = item.costs[0];
      } else if (item.id === 'injector') {
        maxed = player.hasSelfRevive;
        cost = item.baseCost;
      }

      const canAfford = !maxed && player.credits >= cost;
      const card = document.createElement('div');
      card.className = 'armory-card';
      card.innerHTML = `
        <div>
          <h4>[${item.key}] ${item.name}${item.costs && !maxed && item.maxLevel > 1 ? ` (Niv. ${level + 1}/${item.maxLevel})` : ''}</h4>
          <p>${item.desc}</p>
        </div>
        <div class="armory-foot">
          <span class="credits-val">${maxed ? 'ACQUIS / MAX' : `${cost} PTS`}</span>
          <button class="btn small ${canAfford ? 'primary' : 'secondary'}" ${canAfford ? '' : 'disabled'}>
            ${maxed ? 'OK' : 'ACHETER'}
          </button>
        </div>
      `;
      if (canAfford) {
        card.querySelector('button').addEventListener('click', () => onBuy(item.id));
      }
      this.el.armoryGrid.appendChild(card);
    }
  }

  renderRadioPost(player, mercenaries, callbacks) {
    if (!this.el.radioGrid) return;
    this.el.radioCredits.textContent = `${player.credits} PTS`;
    const activeCount = mercenaries.getActiveCount();
    this.el.radioSquadCount.textContent = `ESCOUADE ACTIVE : ${activeCount} / ${mercenaries.maxActive} PNJ`;
    this.el.radioGrid.innerHTML = '';

    for (const m of MERCENARIES) {
      const isCarlos = m.id === 'carlos_gambinos';
      const activeInst = mercenaries.activeMercs.get(m.id);
      const isHired = Boolean(activeInst);
      const squadFull = !isHired && activeCount >= mercenaries.maxActive;
      const healCost = Math.round(m.cost * 0.25);
      const needsHeal = isHired && (activeInst.downed || activeInst.hp < activeInst.maxHp * 0.92);
      const canHire = !isHired && !squadFull && player.credits >= m.cost;
      const canHeal = isHired && needsHeal && player.credits >= healCost;

      const wCfg = WEAPONS[m.weaponId];
      const wLabel = wCfg ? (m.pap ? `${wCfg.papName || wCfg.shortName} ★` : wCfg.shortName) : m.weaponId;

      const card = document.createElement('div');
      card.className = [
        'merc-card',
        isCarlos ? 'legendary' : '',
        isHired ? 'hired' : ''
      ].filter(Boolean).join(' ');
      if (!isCarlos) card.style.borderTopColor = m.colorHex;

      card.innerHTML = `
        <div>
          <div class="merc-top">
            <div>
              <h4 class="merc-name" style="color:${m.colorHex}">[${m.key}] ${isCarlos ? '★ ' : ''}${m.name}</h4>
              <div class="merc-role">${m.role}</div>
            </div>
            <span class="merc-tier ${isCarlos ? 'legend' : ''}">${isHired ? 'EN ESCOUADE' : m.tier}</span>
          </div>
          <div class="merc-stats-row" style="margin:8px 0">
            <span class="merc-stat-chip">🔫 ${wLabel}</span>
            <span class="merc-stat-chip">❤ ${m.hp} PV</span>
            <span class="merc-stat-chip">⚡ Réa ${m.reviveTime}s</span>
          </div>
          <p class="merc-desc">${m.desc}</p>
        </div>
        <div class="merc-actions">
          <span class="credits-val">${isHired ? (needsHeal ? `SOIN : ${healCost} PTS` : 'OPÉRATIONNEL') : `${m.cost} PTS`}</span>
          <div class="merc-btn-group">
            ${isHired
              ? `
                ${needsHeal ? `<button type="button" class="btn small primary btn-merc-heal" ${canHeal ? '' : 'disabled'}>SOIGNER</button>` : ''}
                <button type="button" class="btn small danger btn-merc-dismiss">CONGÉDIER</button>
              `
              : `
                <button type="button" class="btn small ${isCarlos ? 'accent' : 'primary'} btn-merc-hire" ${canHire ? '' : 'disabled'}>
                  ${squadFull ? 'COMPLET (3/3)' : 'RECRUTER'}
                </button>
              `
            }
          </div>
        </div>
      `;

      card.querySelector('.btn-merc-hire')?.addEventListener('click', () => callbacks?.onHire?.(m.id));
      card.querySelector('.btn-merc-heal')?.addEventListener('click', () => callbacks?.onHeal?.(m.id, healCost));
      card.querySelector('.btn-merc-dismiss')?.addEventListener('click', () => callbacks?.onDismiss?.(m.id));
      this.el.radioGrid.appendChild(card);
    }
  }

  update(dt, ctx) {
    const {
      player,
      weapons,
      enemies,
      map,
      remotePlayers,
      mercenaries,
      fx,
      input,
      net,
      interactInfo,
      powerupTimers
    } = ctx;

    this.fpsAccum += dt;
    this.fpsFrames++;
    if (this.fpsAccum >= 0.5) {
      this.currentFps = Math.round(this.fpsFrames / this.fpsAccum);
      this.fpsAccum = 0;
      this.fpsFrames = 0;
    }

    if (this.hitmarkerTimer > 0) {
      this.hitmarkerTimer -= dt;
      if (this.hitmarkerTimer <= 0) this.el.hitmarker.classList.add('hidden');
    }
    if (this.nukeFlashTimer > 0) {
      this.nukeFlashTimer -= dt;
      this.el.nukeFlash.style.opacity = String(Math.max(0, Math.min(0.92, this.nukeFlashTimer / 0.85)));
    } else {
      this.el.nukeFlash.style.opacity = '0';
    }
    if (this.damageFlashTimer > 0) {
      this.damageFlashTimer -= dt;
      this.el.damageVignette.style.opacity = String(Math.max(0, this.damageFlashTimer / 0.35));
    } else {
      this.el.damageVignette.style.opacity = '0';
    }
    if (this.damageDirTimer > 0) {
      this.damageDirTimer -= dt;
      this.el.damageDir.style.opacity = String(Math.max(0, this.damageDirTimer / 0.55));
    } else {
      this.el.damageDir.style.opacity = '0';
    }
    if (this.announcementTimer > 0) {
      this.announcementTimer -= dt;
      if (this.announcementTimer <= 0) this.el.waveAnnouncement.classList.add('hidden');
    }

    for (let i = this.killfeedItems.length - 1; i >= 0; i--) {
      this.killfeedItems[i].life -= dt;
      if (this.killfeedItems[i].life <= 0) {
        this.killfeedItems[i].el.remove();
        this.killfeedItems.splice(i, 1);
      }
    }

    this.el.lockBanner.classList.toggle('hidden', input.isLocked);

    const cfg = weapons.getActiveConfig();
    const isScoped = Boolean(cfg.isSniper && weapons.adsFactor > 0.78);
    this.el.sniperScope.classList.toggle('hidden', !isScoped);
    this.el.crosshair.classList.toggle('hidden', isScoped);

    const moveFactor = Math.hypot(player.vel.x, player.vel.z) * 0.7;
    const adsTight = 1 - weapons.adsFactor * 0.65;
    this.crosshairSpread += ((6 + moveFactor + weapons.recoilOffset * 90) * adsTight - this.crosshairSpread) * Math.min(1, dt * 18);
    const gap = Math.round(this.crosshairSpread);
    this.el.crosshair.querySelector('.ch-top').style.bottom = `${gap}px`;
    this.el.crosshair.querySelector('.ch-bottom').style.top = `${gap}px`;
    this.el.crosshair.querySelector('.ch-left').style.right = `${gap}px`;
    this.el.crosshair.querySelector('.ch-right').style.left = `${gap}px`;

    // Manche style BO
    const roundDisplay = Math.max(1, enemies.wave || 1);
    this.el.roundBadge.textContent = ROMAN_ROUNDS[roundDisplay] || String(roundDisplay);

    if (enemies.phase === 'INTERMISSION') {
      const nextW = enemies.wave + 1;
      this.el.roundBadge.textContent = ROMAN_ROUNDS[nextW] || String(nextW);
      this.el.waveTitle.textContent = `MANCHE ${nextW}`;
      this.el.waveSub.textContent = `Début dans ${Math.ceil(enemies.intermissionTimer)}s`;
      this.el.btnSkipIntermission.classList.toggle('hidden', !net.isHost());
    } else {
      this.el.waveTitle.textContent = enemies.isSpecialWave ? `MANCHE SPÉCIALE ${enemies.wave}` : `MANCHE ${enemies.wave}`;
      this.el.waveSub.textContent = `Ennemis : ${enemies.getRemainingCount()}`;
      this.el.btnSkipIntermission.classList.add('hidden');
    }

    this.el.objectiveWrap.classList.add('hidden');

    const boss = enemies.getActiveBoss();
    if (boss) {
      this.el.bossWrap.classList.remove('hidden');
      this.el.bossFill.style.width = `${Math.max(0, (boss.hp / boss.maxHp) * 100)}%`;
    } else {
      this.el.bossWrap.classList.add('hidden');
    }

    // Secteur & Statut Courant
    this.el.sectorLabel.textContent = map.getZoneAt(player.pos.x, player.pos.z);
    this.el.powerStatus.textContent = map.powerOn ? '⚡ COURANT : ACTIF' : '⚡ COURANT : COUPÉ';
    this.el.powerStatus.className = `power-badge ${map.powerOn ? 'on' : 'off'}`;

    this.el.credits.textContent = `${player.credits} PTS`;
    this.el.score.textContent = `${player.score} SCORE`;
    this.el.perf.textContent = net.isConnected() && net.mode === 'client'
      ? `${this.currentFps} FPS • ${net.pingMs} ms`
      : `${this.currentFps} FPS`;

    // Atouts actifs
    let perksHtml = '';
    for (const pId of player.perks) {
      const pCfg = PERKS[pId];
      if (!pCfg) continue;
      perksHtml += `<span class="perk-badge" style="background:${pCfg.color}" title="${pCfg.name}">${pCfg.abbr}</span>`;
    }
    this.el.perksBar.innerHTML = perksHtml;

    // Timers Power-Ups actifs
    let puHtml = '';
    if (powerupTimers?.instaKill > 0) {
      puHtml += `<div class="powerup-pill" style="border-color:#00f0ff;color:#00f0ff">☠ MORT INSTANTANÉE ${Math.ceil(powerupTimers.instaKill)}s</div>`;
    }
    if (powerupTimers?.doublePoints > 0) {
      puHtml += `<div class="powerup-pill" style="border-color:#ff9d00;color:#ff9d00">×2 DOUBLE POINTS ${Math.ceil(powerupTimers.doublePoints)}s</div>`;
    }
    this.el.powerupsBar.innerHTML = puHtml;

    const shPct = Math.max(0, Math.min(100, (player.shield / player.maxShield) * 100));
    const hpPct = Math.max(0, Math.min(100, (player.hp / player.maxHp) * 100));
    this.el.shieldBar.style.width = `${shPct}%`;
    this.el.shieldVal.textContent = String(Math.ceil(player.shield));
    this.el.hpBar.style.width = `${hpPct}%`;
    this.el.hpBar.classList.toggle('low', player.hp <= 45);
    this.el.hpVal.textContent = String(Math.ceil(player.hp));
    this.el.injectorBadge.classList.toggle('hidden', !player.hasSelfRevive);
    if (this.el.gambinosAuraBadge) {
      this.el.gambinosAuraBadge.classList.toggle('hidden', !(player.auraDamageMult > 1.01));
    }

    if (player.downed) {
      this.el.downedBanner.classList.remove('hidden');
      if (player.hasSelfRevive) {
        this.el.downedSub.textContent = `Réanimation Rapide en cours : ${Math.max(0, player.selfReviveTimer).toFixed(1)} s`;
      } else {
        this.el.downedSub.textContent = `Hémorragie : ${Math.ceil(player.bleedoutTimer)} s — Un allié peut vous réanimer [E]`;
      }
    } else {
      this.el.downedBanner.classList.add('hidden');
    }

    if (interactInfo) {
      this.el.interactPrompt.classList.remove('hidden');
      this.el.interactText.textContent = interactInfo.label;
      if (interactInfo.progress !== undefined && interactInfo.progress > 0) {
        this.el.interactBarWrap.classList.remove('hidden');
        this.el.interactBarFill.style.width = `${Math.min(100, interactInfo.progress * 100)}%`;
      } else {
        this.el.interactBarWrap.classList.add('hidden');
      }
    } else {
      this.el.interactPrompt.classList.add('hidden');
    }

    const st = weapons.getActiveSlot();
    this.el.weaponName.textContent = weapons.getActiveDisplayName();
    this.el.weaponName.classList.toggle('pap-weapon', Boolean(st?.pap));
    this.el.ammoMag.textContent = String(st?.mag ?? 0);
    this.el.ammoReserve.textContent = String(st?.reserve ?? 0);
    this.el.grenadeCount.textContent = String(weapons.grenadesCount);

    if (weapons.reloadTimer > 0) {
      this.el.reloadWrap.classList.remove('hidden');
      const pct = (1 - weapons.reloadTimer / Math.max(0.1, weapons.reloadDuration)) * 100;
      this.el.reloadFill.style.width = `${Math.max(0, Math.min(100, pct))}%`;
    } else {
      this.el.reloadWrap.classList.add('hidden');
    }

    // Emplacements d'armes équipées (1 à 3)
    let slotsHtml = '';
    for (let i = 0; i < weapons.maxSlots; i++) {
      const s = weapons.slots[i];
      const wCfg = s ? WEAPONS[s.id] : null;
      const label = wCfg ? (s.pap ? `${wCfg.shortName} ★` : wCfg.shortName) : 'VIDE';
      const cls = [
        'w-slot',
        weapons.activeSlotIndex === i ? 'active' : '',
        !s ? 'locked' : ''
      ].filter(Boolean).join(' ');
      slotsHtml += `<div class="${cls}">[${i + 1}] ${label}</div>`;
    }
    this.el.weaponSlots.innerHTML = slotsHtml;

    const mercList = mercenaries ? mercenaries.getActiveList() : [];
    if (remotePlayers.players.size > 0 || mercList.length > 0) {
      let sqHtml = '';
      for (const rp of remotePlayers.players.values()) {
        sqHtml += `
          <div class="squad-member-hud" style="border-left-color:${rp.colorHex}">
            <div class="sm-top">
              <span>${rp.name}</span>
              <span>${rp.downed ? '⚠ À TERRE' : `${Math.ceil(rp.hp)} PV`}</span>
            </div>
          </div>
        `;
      }
      for (const m of mercList) {
        const isCarlos = m.cfg.id === 'carlos_gambinos';
        sqHtml += `
          <div class="squad-member-hud" style="border-left-color:${m.cfg.colorHex}">
            <div class="sm-top">
              <span>${isCarlos ? '★ ' : '📻 '}${m.cfg.name}</span>
              <span>${m.downed ? `REPOS ${Math.ceil(m.recoverTimer)}s` : `${Math.ceil(m.hp)} PV`}</span>
            </div>
          </div>
        `;
      }
      this.el.squadHud.innerHTML = sqHtml;
    } else {
      this.el.squadHud.innerHTML = '';
    }

    this._drawMinimap(player, map, enemies, remotePlayers, mercList, fx);
  }

  _drawMinimap(player, map, enemies, remotePlayers, mercList, fx) {
    const ctx = this.minimapCtx;
    const size = 176;
    // Fenêtre radar tactique centrée sur le joueur (144m x 144m) pour une lisibilité parfaite sur la carte 260x260m
    const viewHalf = 72;
    const scale = size / (viewHalf * 2);
    const camX = Math.max(-map.halfSize + viewHalf, Math.min(map.halfSize - viewHalf, player.pos.x));
    const camZ = Math.max(-map.halfSize + viewHalf, Math.min(map.halfSize - viewHalf, player.pos.z));

    const toMap = (x, z) => ({
      mx: (x - (camX - viewHalf)) * scale,
      my: (z - (camZ - viewHalf)) * scale
    });

    ctx.clearRect(0, 0, size, size);
    ctx.fillStyle = '#080e1a';
    ctx.fillRect(0, 0, size, size);

    for (const r of map.minimapRects) {
      const p = toMap(r.x, r.z);
      const rw = Math.max(1.5, r.w * scale);
      const rd = Math.max(1.5, r.d * scale);
      if (p.mx + rw < 0 || p.mx > size || p.my + rd < 0 || p.my > size) continue;
      ctx.fillStyle = r.color;
      ctx.fillRect(p.mx, p.my, rw, rd);
    }

    // Portes verrouillées
    for (const d of map.doors) {
      if (d.open) continue;
      const dp = toMap(d.pos.x, d.pos.z);
      ctx.fillStyle = '#ef4444';
      ctx.fillRect(dp.mx - 3, dp.my - 3, 6, 6);
    }

    // Postes Radio 📻
    ctx.font = 'bold 10px sans-serif';
    for (const rp of map.radioPosts || []) {
      const rpt = toMap(rp.pos.x, rp.pos.z);
      ctx.fillStyle = '#22ff88';
      ctx.fillText('R', rpt.mx - 4, rpt.my + 4);
    }

    // Icônes clés : Courant (⚡), Boîte Mystère (?), Pack-a-Punch (★), Armurerie (●)
    const pwr = toMap(map.powerSwitchPos.x, map.powerSwitchPos.z);
    ctx.fillStyle = map.powerOn ? '#22ff88' : '#facc15';
    ctx.fillText('⚡', pwr.mx - 4, pwr.my + 4);

    const mb = toMap(map.mysteryBox.pos.x, map.mysteryBox.pos.z);
    ctx.fillStyle = '#38bdf8';
    ctx.fillText('?', mb.mx - 3, mb.my + 4);

    const pap = toMap(map.packAPunchPos.x, map.packAPunchPos.z);
    ctx.fillStyle = '#e879f9';
    ctx.fillText('★', pap.mx - 4, pap.my + 4);

    const arm = toMap(map.armoryPos.x, map.armoryPos.z);
    ctx.strokeStyle = '#00f0ff';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(arm.mx, arm.my, 4, 0, Math.PI * 2);
    ctx.stroke();

    // Ennemis
    for (const e of enemies.enemies.values()) {
      const ep = toMap(e.pos.x, e.pos.z);
      ctx.fillStyle = e.cfg.isBoss ? '#ff1e56' : (e.cfg.isDog ? '#ff9d00' : '#ff4444');
      ctx.beginPath();
      ctx.arc(ep.mx, ep.my, e.cfg.isBoss ? 4.0 : 2.2, 0, Math.PI * 2);
      ctx.fill();
    }

    // Pings
    for (const pg of fx.pings) {
      const pp = toMap(pg.pos.x, pg.pos.z);
      ctx.strokeStyle = '#facc15';
      ctx.beginPath();
      ctx.arc(pp.mx, pp.my, 4, 0, Math.PI * 2);
      ctx.stroke();
    }

    // Mercenaires PNJ recrutés
    for (const m of mercList) {
      const mp = toMap(m.pos.x, m.pos.z);
      ctx.fillStyle = m.downed ? '#fb923c' : m.cfg.colorHex;
      ctx.fillRect(mp.mx - 2.6, mp.my - 2.6, 5.2, 5.2);
    }

    // Coéquipiers humains
    for (const rp of remotePlayers.players.values()) {
      if (rp.dead) continue;
      const mp = toMap(rp.pos.x, rp.pos.z);
      ctx.fillStyle = rp.downed ? '#ff2a55' : rp.colorHex;
      ctx.beginPath();
      ctx.arc(mp.mx, mp.my, 3.2, 0, Math.PI * 2);
      ctx.fill();
    }

    // Joueur local + cône de vision
    const lp = toMap(player.pos.x, player.pos.z);
    const dirAngle = -player.yaw - Math.PI / 2;
    ctx.fillStyle = 'rgba(0, 240, 255, 0.24)';
    ctx.beginPath();
    ctx.moveTo(lp.mx, lp.my);
    ctx.arc(lp.mx, lp.my, 18, dirAngle - 0.5, dirAngle + 0.5);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(lp.mx, lp.my, 3.2, 0, Math.PI * 2);
    ctx.fill();
  }
}
