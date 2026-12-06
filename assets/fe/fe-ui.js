/**
 * Fire Emblem HD-2D Tactical UI & Modals:
 * - Modern 3:2 Battle Arena + Floating Glass HUD + Seamless Terrain
 * - Hero Compendium (NO Pokédex text; Story Profile Portrait + Calm Standing Idle; Vault 2,030 Transparent Sprites)
 * - 3-Page Status Screen (with Idle/Attack Toggle) + Modernized Bag & Anna Shop (84+ Items)
 */
(function () {
  let ctxRef = null;
  let activeModal = null;
  let statusUnitId = null;
  let statusPage = 1;
  let statusShowAttack = false;

  let dexMode = 'story'; // 'story' | 'vault'
  let dexFilter = 'all';
  let dexSearch = '';
  let dexCat = 'all';
  let dexWeapon = 'all';
  let dexPage = 1;
  let sandboxFree = false;
  let vaultInspectId = null;
  let vaultInspectVar = 0;

  let bagUnitId = null;
  let supplyCat = 'all';
  let shopCat = 'sword';
  let shopTargetUnitId = null;
  let hintTimer = null;

  function esc(str) {
    return String(str || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function resolveImg(path) {
    if (!path) return '';
    return window.FEEngine?.resolveFeRepoUrl ? window.FEEngine.resolveFeRepoUrl(path) : path;
  }

  function buildHpTicksHtml(hp, maxHp) {
    const totalTicks = 20;
    const ratio = maxHp > 0 ? Math.max(0, Math.min(1, hp / maxHp)) : 0;
    const lit = Math.ceil(ratio * totalTicks);
    const isLow = ratio > 0 && ratio <= 0.35;
    let html = '';
    for (let i = 0; i < totalTicks; i++) {
      html += `<span class="fe-hp-tick ${i < lit ? (isLow ? 'low' : 'on') : ''}"></span>`;
    }
    return html;
  }

  function ensureArenaDOM() {
    if (document.getElementById('feBattleArena')) return;
    const viewport = document.querySelector('#studyView .study-viewport');
    const stage = viewport?.querySelector('.stage');
    if (!viewport || !stage) return;

    const wrap = document.createElement('div');
    wrap.id = 'feBattleArena';
    wrap.className = 'fe-arena-wrap';
    wrap.innerHTML = `
      <div class="fe-arena-bar">
        <div class="fe-bar-left">
          <span class="fe-badge" id="feChBadge">Ch.1 · 1/9</span>
          <span class="fe-badge" id="feBiomeBadge">Plains</span>
          <span class="fe-badge gold" id="feGoldBadge">800G</span>
          <span class="fe-badge combo" id="feComboBadge" style="display:none;">🔥 x0</span>
        </div>
        <div class="fe-bar-right">
          <button type="button" class="fe-nav-btn" onclick="window.FEUI.openModal('barracks')">⚔️ Heroes</button>
          <button type="button" class="fe-nav-btn" onclick="window.FEUI.openModal('bag')">Bag</button>
          <button type="button" class="fe-nav-btn" onclick="window.FEUI.openModal('shop')">Shop</button>
          <button type="button" class="fe-nav-btn" onclick="window.FEUI.openModal('chapters')">Tower</button>
          <button type="button" class="fe-nav-btn" id="feMuteBtn" onclick="window.FEUI.toggleMute()" title="เสียง">🔊</button>
          <button type="button" class="fe-nav-btn" id="feCollapseBtn" onclick="window.FEUI.toggleCollapse()" title="พับ/ขยาย">▾</button>
        </div>
      </div>
      <div class="fe-stage-box">
        <canvas id="feBattleCanvas" class="fe-canvas fe-pixel" width="240" height="160"></canvas>
        <img id="feVaultGifOverlay" class="fe-vault-gif-overlay" src="" alt="">

        <div class="fe-gba-ribbon enemy">
          <span id="feEnemyName" style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">Enemy</span>
          <span class="lv-tag" id="feEnemyLv">LV1</span>
        </div>
        <div class="fe-gba-ribbon player" onclick="window.FEUI.openActiveProfile()" title="คลิกเพื่อดูข้อมูลตัวละคร">
          <span id="fePlayerName" style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">Lyn</span>
          <span class="lv-tag" id="fePlayerLv">LV1</span>
        </div>

        <div class="fe-gba-frame">
          <div class="fe-frame-top-row">
            <div class="fe-stat-cell enemy">
              <div class="fe-stat-mini-row"><span>HIT</span><span id="feEnemyHit">75</span></div>
              <div class="fe-stat-mini-row"><span>DMG</span><span id="feEnemyDmg">5</span></div>
              <div class="fe-stat-mini-row"><span>CRT</span><span id="feEnemyCrt">0</span></div>
            </div>
            <div class="fe-weapon-cell enemy">
              <img id="feEnemyWepIcon" class="fe-wicon-mini fe-pixel" src="" alt="" style="display:none;">
              <span id="feEnemyTriArrow" class="fe-tri-arrow"></span>
              <span id="feEnemyWeaponName" style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">Strike</span>
            </div>
            <div class="fe-weapon-cell player">
              <img id="fePlayerWepIcon" class="fe-wicon-mini fe-pixel" src="" alt="" style="display:none;">
              <span id="fePlayerTriArrow" class="fe-tri-arrow"></span>
              <span id="fePlayerWeaponName" style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">Iron Sword</span>
            </div>
            <div class="fe-stat-cell player">
              <div class="fe-stat-mini-row"><span>HIT</span><span id="fePlayerHit">95</span></div>
              <div class="fe-stat-mini-row"><span>DMG</span><span id="fePlayerDmg">8</span></div>
              <div class="fe-stat-mini-row"><span>CRT</span><span id="fePlayerCrt">5</span></div>
            </div>
          </div>
          <div class="fe-frame-bot-row">
            <div class="fe-hp-panel enemy">
              <span class="fe-hp-big" id="feEnemyHpText">22</span>
              <div class="fe-hp-ticks" id="feEnemyHpTicks"></div>
            </div>
            <div class="fe-hp-panel player" onclick="window.FEUI.openActiveProfile()">
              <span class="fe-hp-big" id="fePlayerHpText">18</span>
              <div class="fe-hp-ticks" id="fePlayerHpTicks"></div>
            </div>
          </div>
        </div>

        <div class="fe-cutin" id="feSkillCutIn">
          <img class="cut-port fe-pixel" id="feCutInPortrait" src="" alt="">
          <img class="cut-icon fe-pixel" id="feCutInIcon" src="" alt="">
          <span id="feCutInName">ASTRA!</span>
        </div>
        <div class="fe-stage-hint" id="feStageHint"></div>
        <div class="fe-dialogue-box" id="feDialogueBox" onclick="window.FEEngine.hideDialogue()">
          <img id="feDlgPortrait" class="fe-pixel" src="" alt="">
          <div class="fe-dlg-body">
            <div class="fe-dlg-speaker" id="feDlgSpeaker"></div>
            <div class="fe-dlg-text" id="feDlgText"></div>
          </div>
          <span class="fe-dlg-skip">แตะปิด</span>
        </div>
      </div>

      <div class="fe-quick-strip">
        <button type="button" class="fe-hero-selector-btn" id="feHeroSelectorBtn" onclick="window.FEUI.openModal('barracks')" title="เปิดหน้าต่างเลือกตัวละคร">
          <img id="feSelectorPort" class="fe-pixel" src="" alt="">
          <span id="feSelectorLabel">Lyn · Myrmidon (5/5)</span>
          <span style="color:#93c5fd;font-size:11.5px;">เปลี่ยนตัว ▾</span>
        </button>
        <div class="fe-inv-strip" id="feInvStrip"></div>
      </div>
    `;
    viewport.insertBefore(wrap, stage);

    if (!document.getElementById('feToastStack')) {
      const ts = document.createElement('div');
      ts.id = 'feToastStack';
      ts.className = 'fe-toast-stack';
      document.body.appendChild(ts);
    }

    if (!document.getElementById('feModalBackdrop')) {
      const mb = document.createElement('div');
      mb.id = 'feModalBackdrop';
      mb.className = 'fe-modal-backdrop';
      mb.onclick = (e) => {
        if (e.target === mb) closeModal();
      };
      mb.innerHTML = `
        <div class="fe-modal" onclick="event.stopPropagation()">
          <div class="fe-modal-head">
            <div class="fe-modal-title" id="feModalTitle">Fire Emblem</div>
            <button type="button" class="fe-modal-close" onclick="window.FEUI.closeModal()">✕</button>
          </div>
          <div class="fe-modal-body" id="feModalBody"></div>
        </div>
      `;
      document.body.appendChild(mb);
    }
  }

  function showToast(title, bodyHtml, duration = 3400) {
    const stack = document.getElementById('feToastStack');
    if (!stack) return;
    const el = document.createElement('div');
    el.className = 'fe-toast';
    el.innerHTML = `<div style="font-weight:800;color:#fde68a;margin-bottom:2px;">${esc(title)}</div><div>${bodyHtml}</div>`;
    stack.appendChild(el);
    setTimeout(() => el.remove(), duration);
  }

  function showHint(msg) {
    const el = document.getElementById('feStageHint');
    if (!el) return;
    el.textContent = msg;
    el.classList.add('show');
    clearTimeout(hintTimer);
    hintTimer = setTimeout(() => el.classList.remove('show'), 1800);
  }

  function renderArenaHUD() {
    if (!ctxRef) return;
    const { catalog } = ctxRef;
    const state = ctxRef.getState();
    if (!state) return;

    const unit = state.units.find((u) => u.id === state.activeUnitId) || state.units[0];
    const resolved = window.FEProgression.resolveCatalogHeroAndClass(catalog, unit);
    const hero = resolved.hero;
    const uCls = resolved.cls;
    const enemy = state.currentEnemy;
    const biome = catalog.biomes.find((b) => b.id === state.biomeId) || catalog.biomes[0];

    const chBadge = document.getElementById('feChBadge');
    if (chBadge) {
      if (state.mode === 'tower') {
        chBadge.className = 'fe-badge tower';
        chBadge.textContent = `Tower F${state.towerFloor} · ${state.towerWave}/${state.towerMaxWaves}`;
      } else {
        chBadge.className = 'fe-badge';
        chBadge.textContent = `Ch.${state.chapter} · ${state.wave}/${state.maxWaves}`;
      }
    }
    const bBadge = document.getElementById('feBiomeBadge');
    if (bBadge) bBadge.textContent = biome?.name || 'Plains';
    const gBadge = document.getElementById('feGoldBadge');
    if (gBadge) gBadge.textContent = `💰 ${state.gold}G`;
    const cBadge = document.getElementById('feComboBadge');
    if (cBadge) {
      if ((state.combo || 0) >= 2) {
        cBadge.style.display = 'inline-flex';
        cBadge.textContent = `🔥 x${state.combo}`;
      } else {
        cBadge.style.display = 'none';
      }
    }
    const muteBtn = document.getElementById('feMuteBtn');
    if (muteBtn && window.FEAudio) {
      muteBtn.textContent = window.FEAudio.isMuted() ? '🔇' : '🔊';
    }

    document.getElementById('fePlayerName').textContent = hero?.name || unit.id;
    document.getElementById('fePlayerLv').textContent = `LV${unit.lv}`;
    if (enemy) {
      document.getElementById('feEnemyName').textContent = (enemy.isEpicBoss ? '🐉 ' : enemy.isBoss ? '👑 ' : '') + enemy.name;
      document.getElementById('feEnemyLv').textContent = `LV${enemy.lv}`;
    }

    const fc = window.FECombat.getBattleForecast(catalog, unit, enemy, state.combo || 0);
    document.getElementById('fePlayerHit').textContent = fc.pHit;
    document.getElementById('fePlayerDmg').textContent = fc.pDmg;
    document.getElementById('fePlayerCrt').textContent = fc.pCrit;
    document.getElementById('fePlayerWeaponName').textContent = fc.pWeapon.name;
    const pwImg = document.getElementById('fePlayerWepIcon');
    if (pwImg) {
      pwImg.src = fc.pWeapon.icon || '';
      pwImg.style.display = fc.pWeapon.icon ? 'inline-block' : 'none';
    }
    const pArr = document.getElementById('fePlayerTriArrow');
    if (pArr) {
      pArr.className = 'fe-tri-arrow ' + (fc.pTri > 0 ? 'up' : fc.pTri < 0 ? 'down' : '');
      pArr.textContent = fc.pTri > 0 ? '▲' : fc.pTri < 0 ? '▼' : '';
    }

    document.getElementById('feEnemyHit').textContent = fc.eHit;
    document.getElementById('feEnemyDmg').textContent = fc.eDmg;
    document.getElementById('feEnemyCrt').textContent = fc.eCrit;
    document.getElementById('feEnemyWeaponName').textContent = fc.eWeaponName;
    const ewImg = document.getElementById('feEnemyWepIcon');
    if (ewImg) {
      ewImg.src = fc.eWeaponIcon || '';
      ewImg.style.display = fc.eWeaponIcon ? 'inline-block' : 'none';
    }
    const eArr = document.getElementById('feEnemyTriArrow');
    if (eArr) {
      eArr.className = 'fe-tri-arrow ' + (fc.eTri > 0 ? 'up' : fc.eTri < 0 ? 'down' : '');
      eArr.textContent = fc.eTri > 0 ? '▲' : fc.eTri < 0 ? '▼' : '';
    }

    document.getElementById('fePlayerHpText').textContent = unit.hp;
    document.getElementById('fePlayerHpTicks').innerHTML = buildHpTicksHtml(unit.hp, unit.stats.hp);
    if (enemy) {
      document.getElementById('feEnemyHpText').textContent = enemy.hp;
      document.getElementById('feEnemyHpTicks').innerHTML = buildHpTicksHtml(enemy.hp, enemy.maxHp);
    }

    const selPort = document.getElementById('feSelectorPort');
    const selLbl = document.getElementById('feSelectorLabel');
    if (selPort) selPort.src = resolveImg(hero?.portrait) || '';
    if (selLbl) selLbl.textContent = `${hero?.name || unit.id} · ${uCls?.name || ''} (${state.activeParty.length}/5)`;

    const eq = window.FECombat.getEquippedWeapon(catalog, unit);
    const invEl = document.getElementById('feInvStrip');
    if (invEl) {
      invEl.innerHTML = unit.inv.map((slot, idx) => {
        const def = catalog.items.find((i) => i.id === slot.id);
        if (!def) return '';
        const isEq = eq && eq.slotIndex === idx;
        const dep = def.kind === 'weapon' && slot.uses <= 0;
        const iconHtml = def.icon ? `<img class="fe-wicon-mini fe-pixel" src="${def.icon}" alt="">` : '';
        return `<button type="button" class="fe-inv-btn ${isEq ? 'equipped' : ''} ${dep ? 'depleted' : ''}" onclick="window.FEUI.quickUseOrEquip(${idx})" title="${esc(def.name)}">
          ${iconHtml}<span>${esc(def.name.split(' ')[0])}</span><span style="color:#93c5fd;">${slot.uses}</span>
        </button>`;
      }).join('');
    }

    window.FEEngine.setScene({
      biome,
      playerClassId: unit.classId,
      playerVariantIdx: unit.variantIdx || 0,
      enemyClassId: enemy?.classId,
      playerHpRatio: unit.hp / unit.stats.hp,
      enemyHpRatio: enemy ? enemy.hp / enemy.maxHp : 1,
    });
  }

  function openModal(name, extra) {
    ensureArenaDOM();
    activeModal = name;
    if (name === 'status' && extra) statusUnitId = extra;
    renderModalContent();
    const bodyEl = document.getElementById('feModalBody');
    if (bodyEl) bodyEl.scrollTop = 0;
    document.getElementById('feModalBackdrop')?.classList.add('show');
  }

  function closeModal() {
    activeModal = null;
    vaultInspectId = null;
    document.getElementById('feModalBackdrop')?.classList.remove('show');
  }

  function getCategoryTabIcon(catalog, wtype) {
    const map = {
      sword: 'iron_sword', lance: 'iron_lance', axe: 'iron_axe', bow: 'iron_bow',
      staff: 'hammerne', anima: 'fire', light: 'lightning', dark: 'flux', item: 'vulnerary', secret: 'master_seal',
    };
    const item = catalog.items.find((i) => i.id === map[wtype]);
    return item?.icon || '';
  }

  function renderModalContent() {
    if (!activeModal || !ctxRef) return;
    const titleEl = document.getElementById('feModalTitle');
    const bodyEl = document.getElementById('feModalBody');
    const state = ctxRef.getState();
    const { catalog } = ctxRef;

    // ─── 1. HERO COMPENDIUM (Story Portrait+Idle & 2,030 Vault) ───
    if (activeModal === 'barracks') {
      const fullRepo = window.FE_FULL_REPO;
      const totalVault = fullRepo?.entries?.length || 0;
      const syncSt = window.FECloud.getSyncStatus();
      const syncLabel = syncSt === 'synced' ? '🟢 Cloud Synced' : syncSt === 'syncing' ? '🟡 Syncing' : '⚪ Local';

      titleEl.innerHTML = `<span>⚔️ Hero Compendium</span><span style="font-size:12px;color:#94a3b8;font-weight:600;">ปลดล็อก ${state.units.length} ตัว · คลังตัวเสริม ${totalVault} แบบ · ${syncLabel}</span>`;

      if (vaultInspectId && fullRepo) {
        const entry = fullRepo.entries.find((e) => e.id === vaultInspectId);
        if (entry) {
          const catName = fullRepo.categories?.[entry.c] || '';
          const variant = entry.v[vaultInspectVar] || entry.v[0];
          const gifUrl = resolveImg(variant?.[1] || '');
          const idleUrl = variant?.[2] || variant?.[1] || '';
          const portUrl = resolveImg(entry.p);
          const ownedUnit = state.units.find((u) => u.id === entry.id);

          let vHtml = `
            <div class="fe-tabs" style="align-items:center;">
              <button type="button" class="fe-btn-sm sec" onclick="window.FEUI.closeVaultInspect()">← กลับคอลเลกชัน (${totalVault})</button>
              <div style="margin-left:auto;display:flex;gap:6px;">
                <button type="button" class="fe-btn-sm gold" onclick="window.FEUI.recruitVault('${entry.id}')">${ownedUnit ? 'อัปเดตรูปแบบอาวุธ & ส่งลงสนาม' : (sandboxFree ? '⚔️ รับฟรี & ส่งลงสนาม' : '⚔️ ซื้อเข้าทีม (400G) & ส่งลงสนาม')}</button>
              </div>
            </div>
            <div class="fe-gba-status-shell">
              <div class="fe-status-left">
                <div class="fe-status-port-frame"><img class="fe-pixel" src="${portUrl}" alt=""></div>
                <div class="fe-status-name-banner">${esc(entry.n)}</div>
                <div class="fe-status-lvhp"><span>Tier ${entry.t}</span><span>${entry.w.join('/').toUpperCase()}</span></div>
                <div class="fe-pedestal-box" style="width:155px;height:100px;background:#0b1120;border:1px solid rgba(255,255,255,0.12);">
                  ${statusShowAttack ? `<img class="fe-pixel" style="max-width:140px;max-height:92px;object-fit:contain;" src="${gifUrl}" alt="">` : `<canvas id="feVaultSpotCanvas" class="fe-pixel" style="max-width:110px;max-height:85px;object-fit:contain;"></canvas>`}
                </div>
                <button type="button" class="fe-btn-sm sec" onclick="window.FEUI.toggleStatusPreview()">${statusShowAttack ? '⏸ ดูท่ายืนนิ่ง' : '▶ ดูท่าโจมตี'}</button>
              </div>
              <div class="fe-status-right">
                <div class="fe-status-page-head">
                  <span class="fe-page-title">Custom Class Spotlight</span>
                  <span style="font-size:11px;color:#93c5fd;">${esc(entry.id)}</span>
                </div>
                <div style="font-size:12px;color:#cbd5e1;line-height:1.5;">
                  <div><b>หมวด:</b> ${esc(catName)}</div>
                  <div><b>ผู้สร้าง (F2U/F2E):</b> ${esc(entry.a)}</div>
                  <div><b>Skill ประจำคลาส:</b> ${esc(catalog.skills?.[entry.s]?.name || entry.s)}</div>
                </div>
                <div class="fe-gba-stat-grid">
                  <div class="fe-gba-stat-item"><span class="lbl">HP</span><span class="val">${entry.b[0]}</span></div>
                  <div class="fe-gba-stat-item"><span class="lbl">Atk</span><span class="val">${entry.b[1]}</span></div>
                  <div class="fe-gba-stat-item"><span class="lbl">Skill</span><span class="val">${entry.b[2]}</span></div>
                  <div class="fe-gba-stat-item"><span class="lbl">Spd</span><span class="val">${entry.b[3]}</span></div>
                  <div class="fe-gba-stat-item"><span class="lbl">Luck</span><span class="val">${entry.b[4]}</span></div>
                  <div class="fe-gba-stat-item"><span class="lbl">Def</span><span class="val">${entry.b[5]}</span></div>
                  <div class="fe-gba-stat-item"><span class="lbl">Res</span><span class="val">${entry.b[6]}</span></div>
                </div>
                <div>
                  <div style="font-size:12px;font-weight:800;color:#fde68a;margin-bottom:5px;">เลือกรูปแบบอาวุธ (${entry.v.length} รูปแบบ):</div>
                  <div style="display:flex;gap:5px;flex-wrap:wrap;">
                    ${entry.v.map((vr, i) => `<button type="button" class="fe-tab-btn ${i === vaultInspectVar ? 'active' : ''}" onclick="window.FEUI.setVaultVar(${i})">${esc(vr[0])}</button>`).join('')}
                  </div>
                </div>
              </div>
            </div>
          `;
          bodyEl.innerHTML = vHtml;
          if (!statusShowAttack && idleUrl && window.FEEngine?.renderChromaThumb) {
            const sc = document.getElementById('feVaultSpotCanvas');
            if (sc) window.FEEngine.renderChromaThumb(sc, idleUrl);
          }
          return;
        }
      }

      let html = `
        <div class="fe-tabs" style="align-items:center;">
          <button type="button" class="fe-tab-btn ${dexMode === 'story' ? 'active' : ''}" onclick="window.FEUI.setDexMode('story')">Story Roster (${catalog.heroes.length})</button>
          <button type="button" class="fe-tab-btn ${dexMode === 'vault' ? 'active' : ''}" onclick="window.FEUI.setDexMode('vault')">คลาส & Fan-Anim ทั้งหมด (${totalVault})</button>
          <div style="margin-left:auto;display:flex;gap:5px;flex-wrap:wrap;">
            ${dexMode === 'vault' ? `<button type="button" class="fe-btn-sm ${sandboxFree ? 'green' : 'sec'}" onclick="window.FEUI.toggleSandbox()">${sandboxFree ? '🔓 Free Sandbox: ON' : '🪙 ซื้อตัวละ 400G'}</button>` : ''}
            <button type="button" class="fe-btn-sm sec" onclick="window.FEUI.exportSave()">Export</button>
            <button type="button" class="fe-btn-sm sec" onclick="window.FEUI.importSave()">Import</button>
          </div>
        </div>
      `;

      if (dexMode === 'story') {
        html += `
          <div class="fe-dex-filters">
            <div class="fe-tabs" style="margin:0;">
              <button type="button" class="fe-tab-btn ${dexFilter === 'all' ? 'active' : ''}" onclick="window.FEUI.setDexFilter('all')">ทั้งหมด</button>
              <button type="button" class="fe-tab-btn ${dexFilter === 'party' ? 'active' : ''}" onclick="window.FEUI.setDexFilter('party')">ในทีม (${state.activeParty.length}/5)</button>
              <button type="button" class="fe-tab-btn ${dexFilter === 'unlocked' ? 'active' : ''}" onclick="window.FEUI.setDexFilter('unlocked')">ปลดล็อก</button>
              <button type="button" class="fe-tab-btn ${dexFilter === 'locked' ? 'active' : ''}" onclick="window.FEUI.setDexFilter('locked')">ยังไม่ปลดล็อก</button>
            </div>
            <div class="fe-dex-filter-fields">
              <input type="text" placeholder="ค้นหาชื่อ/คลาส..." value="${esc(dexSearch)}" oninput="window.FEUI.setDexSearch(this.value)">
              <select onchange="window.FEUI.setDexWeapon(this.value)">
                <option value="all" ${dexWeapon === 'all' ? 'selected' : ''}>ทุกอาวุธ</option>
                <option value="sword" ${dexWeapon === 'sword' ? 'selected' : ''}>Sword</option>
                <option value="lance" ${dexWeapon === 'lance' ? 'selected' : ''}>Lance</option>
                <option value="axe" ${dexWeapon === 'axe' ? 'selected' : ''}>Axe</option>
                <option value="bow" ${dexWeapon === 'bow' ? 'selected' : ''}>Bow</option>
                <option value="anima" ${dexWeapon === 'anima' ? 'selected' : ''}>Anima</option>
                <option value="light" ${dexWeapon === 'light' ? 'selected' : ''}>Light</option>
                <option value="dark" ${dexWeapon === 'dark' ? 'selected' : ''}>Dark</option>
              </select>
            </div>
          </div>
          <div class="fe-dex-grid">
        `;
        const q = dexSearch.trim().toLowerCase();
        catalog.heroes.forEach((hero, idx) => {
          const unit = state.units.find((u) => u.id === hero.id);
          const cls = catalog.classes[unit ? unit.classId : hero.classId];
          const inParty = unit && state.activeParty.includes(unit.id);
          const isActive = unit && unit.id === state.activeUnitId;
          if (dexFilter === 'party' && !inParty) return;
          if (dexFilter === 'unlocked' && !unit) return;
          if (dexFilter === 'locked' && unit) return;
          if (dexWeapon !== 'all' && !(cls?.weaponTypes || []).includes(dexWeapon)) return;
          if (q && !`${hero.name} ${hero.title} ${cls?.name || ''}`.toLowerCase().includes(q)) return;

          const idleSrc = cls?.idleImg || '';
          const portSrc = hero.portrait || '';
          const numStr = `#${String(idx + 1).padStart(3, '0')}`;
          const pillHtml = isActive ? `<span class="fe-dex-pill active">ลงสนามอยู่</span>` : (inParty ? `<span class="fe-dex-pill">ทีมหลัก</span>` : '');

          if (!unit) {
            html += `<div class="fe-dex-card locked">
              <div class="fe-dex-art">
                <span class="fe-dex-number">${numStr}</span>
                ${portSrc ? `<img class="fe-dex-port fe-pixel" loading="lazy" src="${portSrc}" alt="">` : ''}
                ${idleSrc ? `<img class="fe-dex-idle fe-pixel" loading="lazy" src="${idleSrc}" alt="">` : ''}
              </div>
              <div class="fe-dex-info">
                <div class="fe-dex-name">??? (${esc(hero.name)})</div>
                <div class="fe-dex-sub">${esc(cls?.name || '')} · ชนะ Boss เพื่อ Recruit</div>
              </div>
            </div>`;
            return;
          }
          html += `<button type="button" class="fe-dex-card ${isActive ? 'active-unit' : ''}" onclick="window.FEUI.openStatus('${unit.id}')">
            <div class="fe-dex-art">
              <span class="fe-dex-number">${numStr}</span>
              ${pillHtml}
              ${portSrc ? `<img class="fe-dex-port fe-pixel" loading="lazy" src="${portSrc}" alt="">` : ''}
              ${idleSrc ? `<img class="fe-dex-idle fe-pixel" loading="lazy" src="${idleSrc}" alt="">` : ''}
            </div>
            <div class="fe-dex-info">
              <div class="fe-dex-name">${esc(hero.name)}</div>
              <div class="fe-dex-sub">${esc(cls?.name || '')} · LV ${unit.lv} · HP ${unit.hp}/${unit.stats.hp}</div>
            </div>
          </button>`;
        });
        html += `</div>`;
      } else if (fullRepo) {
        const q = dexSearch.trim().toLowerCase();
        const filtered = fullRepo.entries.filter((e) => {
          if (dexCat !== 'all' && String(e.c) !== String(dexCat)) return false;
          if (dexWeapon !== 'all' && !e.w.includes(dexWeapon)) return false;
          if (q && !`${e.n} ${e.a} ${e.raw}`.toLowerCase().includes(q)) return false;
          return true;
        });
        const perPage = 24;
        const maxPage = Math.max(1, Math.ceil(filtered.length / perPage));
        dexPage = Math.max(1, Math.min(maxPage, dexPage));
        const slice = filtered.slice((dexPage - 1) * perPage, dexPage * perPage);

        html += `
          <div class="fe-dex-filters">
            <div class="fe-dex-filter-fields" style="width:100%;">
              <input type="text" style="flex:1;min-width:140px;" placeholder="ค้นหาคลาส/Fan-Anim/ผู้สร้าง (เช่น Ike, Camilla, Sephiroth)..." value="${esc(dexSearch)}" oninput="window.FEUI.setDexSearch(this.value)">
              <select onchange="window.FEUI.setDexCat(this.value)">
                <option value="all" ${dexCat === 'all' ? 'selected' : ''}>ทุกหมวด 23 หมวด (${totalVault})</option>
                ${fullRepo.categories.map((cn, ci) => `<option value="${ci}" ${String(dexCat) === String(ci) ? 'selected' : ''}>${esc(cn)}</option>`).join('')}
              </select>
              <select onchange="window.FEUI.setDexWeapon(this.value)">
                <option value="all" ${dexWeapon === 'all' ? 'selected' : ''}>ทุกอาวุธ</option>
                <option value="sword" ${dexWeapon === 'sword' ? 'selected' : ''}>Sword</option>
                <option value="lance" ${dexWeapon === 'lance' ? 'selected' : ''}>Lance</option>
                <option value="axe" ${dexWeapon === 'axe' ? 'selected' : ''}>Axe</option>
                <option value="bow" ${dexWeapon === 'bow' ? 'selected' : ''}>Bow</option>
                <option value="anima" ${dexWeapon === 'anima' ? 'selected' : ''}>Anima</option>
                <option value="light" ${dexWeapon === 'light' ? 'selected' : ''}>Light</option>
                <option value="dark" ${dexWeapon === 'dark' ? 'selected' : ''}>Dark</option>
              </select>
            </div>
          </div>
          <div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:10px;font-size:12px;color:#cbd5e1;">
            <span>พบ <b style="color:#fde68a;">${filtered.length}</b> คลาส/Fan-Anim (หน้า ${dexPage}/${maxPage})</span>
            <div style="display:flex;gap:5px;">
              <button type="button" class="fe-btn-sm sec" ${dexPage <= 1 ? 'disabled' : ''} onclick="window.FEUI.setDexPage(${dexPage - 1})">◀ ก่อนหน้า</button>
              <button type="button" class="fe-btn-sm sec" ${dexPage >= maxPage ? 'disabled' : ''} onclick="window.FEUI.setDexPage(${dexPage + 1})">ถัดไป ▶</button>
            </div>
          </div>
          <div class="fe-dex-grid">
        `;
        for (const e of slice) {
          const owned = state.units.find((u) => u.id === e.id);
          const isActive = owned && state.activeUnitId === e.id;
          const v0 = e.v[0] || ['Default', '', ''];
          const idleOrGif = v0[2] || v0[1];
          const pillHtml = isActive ? `<span class="fe-dex-pill active">ลงสนาม</span>` : (owned ? `<span class="fe-dex-pill">มีแล้ว</span>` : '');
          html += `<button type="button" class="fe-dex-card ${isActive ? 'active-unit' : ''}" onclick="window.FEUI.inspectVault('${e.id}')">
            <div class="fe-dex-art" style="justify-content:center;">
              <span class="fe-dex-number">${esc(e.id.replace('repo_', '#'))}</span>
              ${pillHtml}
              <canvas class="fe-dex-idle fe-pixel" style="margin:0;max-width:100px;max-height:66px;" data-vault-thumb="${esc(idleOrGif)}"></canvas>
            </div>
            <div class="fe-dex-info">
              <div class="fe-dex-name">${esc(e.n)}</div>
              <div class="fe-dex-sub">by ${esc(e.a)} · ${e.v.length} ท่า</div>
            </div>
          </button>`;
        }
        html += `</div>`;
      }
      bodyEl.innerHTML = html;
      if (dexMode === 'vault' && window.FEEngine?.renderChromaThumb) {
        bodyEl.querySelectorAll('canvas[data-vault-thumb]').forEach((cv) => {
          window.FEEngine.renderChromaThumb(cv, cv.getAttribute('data-vault-thumb'));
        });
      }
      return;
    }

    // ─── 2. MODERN 3-PAGE STATUS SCREEN ───
    if (activeModal === 'status') {
      const unit = state.units.find((u) => u.id === statusUnitId) || state.units[0];
      statusUnitId = unit.id;
      const resolved = window.FEProgression.resolveCatalogHeroAndClass(catalog, unit);
      const hero = resolved.hero;
      const cls = resolved.cls;
      const inParty = state.activeParty.includes(unit.id);
      const isActive = state.activeUnitId === unit.id;
      const canDeploy = !unit.retreated && unit.hp > 0;
      const eq = window.FECombat.getEquippedWeapon(catalog, unit);
      const fc = window.FECombat.getBattleForecast(catalog, unit, state.currentEnemy, state.combo || 0);
      const spriteSrc = statusShowAttack
        ? (cls?.previewGif ? resolveImg(cls.previewGif) : '')
        : (cls?.idleImg ? resolveImg(cls.idleImg) : (cls?.previewGif ? resolveImg(cls.previewGif) : ''));
      const portSrc = resolveImg(hero?.portrait);

      titleEl.innerHTML = `<span>📜 ${esc(hero.name)} — ${esc(hero.title)}</span>`;

      const pageTitles = { 1: 'Personal data', 2: 'Items & Gear', 3: 'Weapon Ranks & Promote' };
      let rightContent = `
        <div class="fe-status-page-head">
          <span class="fe-page-title">${pageTitles[statusPage]}</span>
          <div class="fe-page-arrows">
            <button type="button" class="fe-arrow-btn" onclick="window.FEUI.prevStatusPage()">◄</button>
            <span style="font-family:'IBM Plex Mono',monospace;font-weight:800;color:#fde68a;">${statusPage}/3</span>
            <button type="button" class="fe-arrow-btn" onclick="window.FEUI.nextStatusPage()">►</button>
          </div>
        </div>
      `;

      if (statusPage === 1) {
        const sk = catalog.skills?.[cls.skill];
        rightContent += `
          <div class="fe-gba-stat-grid">
            <div class="fe-gba-stat-item"><span class="lbl">Str</span><span class="val">${unit.stats.atk}</span></div>
            <div class="fe-gba-stat-item"><span class="lbl">Kills</span><span class="val">${unit.kills}</span></div>
            <div class="fe-gba-stat-item"><span class="lbl">Mag</span><span class="val">${unit.stats.atk}</span></div>
            <div class="fe-gba-stat-item"><span class="lbl">Wins</span><span class="val">${unit.wins}</span></div>
            <div class="fe-gba-stat-item"><span class="lbl">Skill</span><span class="val">${unit.stats.skl}</span></div>
            <div class="fe-gba-stat-item"><span class="lbl">Tier</span><span class="val">${cls.tier}</span></div>
            <div class="fe-gba-stat-item"><span class="lbl">Spd</span><span class="val">${unit.stats.spd}</span></div>
            <div class="fe-gba-stat-item"><span class="lbl">Join</span><span class="val">Ch.${unit.chapterRecruited}</span></div>
            <div class="fe-gba-stat-item"><span class="lbl">Luck</span><span class="val">${unit.stats.lck}</span></div>
            <div class="fe-gba-stat-item"><span class="lbl">Cond</span><span class="val">${unit.retreated ? 'KO' : 'Ready'}</span></div>
            <div class="fe-gba-stat-item"><span class="lbl">Def</span><span class="val">${unit.stats.def}</span></div>
            <div class="fe-gba-stat-item"><span class="lbl">Res</span><span class="val">${unit.stats.res}</span></div>
            <div class="fe-gba-stat-item"><span class="lbl">HP</span><span class="val">${unit.stats.hp}</span></div>
          </div>
          <div style="font-size:12px;color:#cbd5e1;line-height:1.45;">${esc(hero.bio)}</div>
          <div>
            <div style="font-size:12px;font-weight:800;color:#fde68a;margin-bottom:4px;">Class Skill</div>
            ${sk ? `<div class="fe-gba-item-row">${sk.icon ? `<img class="fe-wicon-mini fe-pixel" src="${sk.icon}">` : ''}<span><b>${esc(sk.name)}</b> — ${esc(sk.desc)}</span></div>` : '<span style="font-size:11px;">---</span>'}
          </div>
        `;
      } else if (statusPage === 2) {
        rightContent += `<div>`;
        if (!unit.inv.length) rightContent += `<div class="fe-gba-item-row">Nothing</div>`;
        unit.inv.forEach((slot, idx) => {
          const def = catalog.items.find((i) => i.id === slot.id);
          const isEq = eq && eq.slotIndex === idx;
          rightContent += `<div class="fe-gba-item-row">
            <div style="display:flex;align-items:center;gap:7px;">
              ${def?.icon ? `<img class="fe-wicon-mini fe-pixel" src="${def.icon}">` : ''}
              <span>${esc(def?.name || slot.id)}</span>
            </div>
            <div style="display:flex;align-items:center;gap:6px;">
              <span style="font-family:'IBM Plex Mono',monospace;color:#7dd3fc;">${slot.uses}/${def?.uses || slot.uses} ${isEq ? '<b style="color:#fde68a;">E</b>' : ''}</span>
              <button type="button" class="fe-btn-sm" onclick="window.FEUI.statusUseOrEquip('${unit.id}', ${idx})">${def?.kind === 'weapon' ? 'ใส่' : 'ใช้'}</button>
              <button type="button" class="fe-btn-sm sec" onclick="window.FEUI.sendToConvoy('${unit.id}', ${idx})">คลัง</button>
            </div>
          </div>`;
        });
        rightContent += `</div>
          <div class="fe-equip-summary">
            <div><span class="lbl">Equipment</span></div><div><span class="lbl">Rng</span> <span class="val">1-2</span></div>
            <div><span class="lbl">Atk</span> <span class="val">${fc.pDmg}</span></div><div><span class="lbl">Crit</span> <span class="val">${fc.pCrit}</span></div>
            <div><span class="lbl">Hit</span> <span class="val">${fc.pHit}</span></div><div><span class="lbl">Avoid</span> <span class="val">${unit.stats.spd * 2 + unit.stats.lck}</span></div>
          </div>`;
      } else {
        rightContent += `
          <div>
            <div style="font-size:12.5px;font-weight:800;color:#fde68a;margin-bottom:5px;">Weapon Ranks (E → S)</div>
            ${cls.weaponTypes.map((wt) => {
              const wexp = unit.wexp?.[wt] || 0;
              return `<div class="fe-gba-item-row"><span>${wt.toUpperCase()}</span><span style="color:#fde68a;font-family:'IBM Plex Mono',monospace;">Rank ${window.FECombat.rankFromWexp(wexp)} (${wexp} WEXP)</span></div>`;
            }).join('')}
          </div>
        `;
        if (cls.promotesTo?.length) {
          const canProm = unit.lv >= 10 && !!window.FEProgression.hasMasterSeal(state, unit);
          rightContent += `<div style="padding:10px;border:1px solid rgba(250,204,21,0.45);border-radius:10px;background:rgba(217,119,6,0.12);">
            <div style="font-size:12px;font-weight:800;color:#fde68a;margin-bottom:6px;">👑 Class Promotion (LV >= 10 + Master Seal)</div>
            <div style="display:flex;gap:6px;flex-wrap:wrap;">
              ${cls.promotesTo.map((tcId) => {
                const tc = catalog.classes[tcId];
                if (!tc) return '';
                return `<button type="button" class="fe-btn-sm gold" ${canProm ? '' : 'disabled'} onclick="window.FEUI.doPromote('${unit.id}', '${tcId}')">เป็น ${esc(tc.name)} (T${tc.tier})</button>`;
              }).join('')}
            </div>
          </div>`;
        } else {
          rightContent += `<div style="font-size:12px;color:#94a3b8;">คลาสนี้อยู่ในขั้นสูงสุดหรือสายเฉพาะตัวแล้ว</div>`;
        }
      }

      bodyEl.innerHTML = `
        <div class="fe-tabs" style="align-items:center;">
          <button type="button" class="fe-btn-sm sec" onclick="window.FEUI.openModal('barracks')">← Hero Compendium</button>
          <div style="margin-left:auto;display:flex;gap:6px;flex-wrap:wrap;">
            <button type="button" class="fe-btn-sm ${inParty ? 'gold' : 'sec'}" onclick="window.FEUI.togglePartyMember('${unit.id}')">${inParty ? 'ในทีม ✓' : '+ ใส่ทีม 5 คน'}</button>
            <button type="button" class="fe-btn-sm green" ${(!canDeploy || isActive) ? 'disabled' : ''} onclick="window.FEUI.deployHero('${unit.id}')">${isActive ? 'ลงสนามอยู่ ✓' : (canDeploy ? '⚔️ ส่งลงสนาม' : 'HP หมด')}</button>
          </div>
        </div>
        <div class="fe-gba-status-shell">
          <div class="fe-status-left">
            <div class="fe-status-port-frame">${portSrc ? `<img class="fe-pixel" src="${portSrc}" alt="">` : ''}</div>
            <div class="fe-status-name-banner">${esc(hero.name)}</div>
            <div style="font-size:12px;font-weight:700;color:#93c5fd;">${esc(cls.name)}</div>
            <div class="fe-status-lvhp">
              <div>LV ${unit.lv} <span style="color:#7dd3fc;">E${unit.exp}</span><br>HP ${unit.hp}/${unit.stats.hp}</div>
              <div class="fe-pedestal-box">${spriteSrc ? `<img class="fe-pixel" src="${spriteSrc}" alt="">` : ''}</div>
            </div>
            <button type="button" class="fe-btn-sm sec" onclick="window.FEUI.toggleStatusPreview()">${statusShowAttack ? '⏸ ดูท่ายืนนิ่ง' : '▶ ดูท่าโจมตี'}</button>
          </div>
          <div class="fe-status-right">
            ${rightContent}
          </div>
        </div>
      `;
      return;
    }

    // ─── 3. MODERN BAG / CONVOY & ANNA SHOP (84+ Items) ───
    if (activeModal === 'bag' || activeModal === 'shop') {
      const isShop = activeModal === 'shop';
      const unitId = isShop ? (shopTargetUnitId || state.activeUnitId) : (bagUnitId || state.activeUnitId);
      const unit = state.units.find((u) => u.id === unitId) || state.units[0];
      if (isShop) shopTargetUnitId = unit.id;
      else bagUnitId = unit.id;

      const resolved = window.FEProgression.resolveCatalogHeroAndClass(catalog, unit);
      const leftPort = isShop ? catalog.ui?.annaPortrait : resolveImg(resolved.hero?.portrait);
      const leftTitle = isShop ? 'Anna — Outrealm Shop' : resolved.hero?.name;

      titleEl.innerHTML = isShop
        ? `<span>🪙 Anna's Armory & Vendor (${catalog.items.length} ไอเท็ม)</span><span class="fe-badge gold">💰 ${state.gold}G</span>`
        : `<span>🎒 Bag & Convoy</span><span class="fe-badge gold">💰 ${state.gold}G</span>`;

      const catTabs = isShop
        ? [['sword', 'Sword'], ['lance', 'Lance'], ['axe', 'Axe'], ['bow', 'Bow'], ['anima', 'Anima'], ['light', 'Light'], ['dark', 'Dark'], ['item', 'Heal'], ['secret', 'Seal/Boost'], ['sell', 'ขาย 50%']]
        : [['all', 'All'], ['sword', 'Sword'], ['lance', 'Lance'], ['axe', 'Axe'], ['bow', 'Bow'], ['anima', 'Anima'], ['light', 'Light'], ['dark', 'Dark'], ['item', 'Items']];

      const activeTab = isShop ? shopCat : supplyCat;
      const unlock = window.FEProgression.getShopUnlockTier(state);

      let rightListHtml = '';
      if (!isShop) {
        const filteredConvoy = state.convoy.map((s, idx) => ({ slot: s, idx })).filter(({ slot }) => {
          if (activeTab === 'all') return true;
          const def = catalog.items.find((i) => i.id === slot.id);
          if (activeTab === 'item') return def && def.kind !== 'weapon';
          return def?.type === activeTab;
        });
        if (!filteredConvoy.length) rightListHtml = `<div class="fe-supply-item" style="opacity:0.6;">คลังกลางในหมวดนี้ว่าง</div>`;
        for (const { slot, idx } of filteredConvoy) {
          const def = catalog.items.find((i) => i.id === slot.id);
          rightListHtml += `<div class="fe-supply-item">
            <div style="display:flex;align-items:center;gap:7px;">
              ${def?.icon ? `<img class="fe-wicon-mini fe-pixel" src="${def.icon}">` : ''}
              <span>${esc(def?.name || slot.id)}</span>
            </div>
            <div style="display:flex;align-items:center;gap:6px;">
              <span style="color:#7dd3fc;">${slot.uses}/${def?.uses || slot.uses}</span>
              ${['heal', 'booster', 'repair'].includes(def?.kind) ? `<button type="button" class="fe-btn-sm green" onclick="window.FEUI.bagUseItem('${unit.id}', ${idx}, true)">ใช้</button>` : ''}
              <button type="button" class="fe-btn-sm" onclick="window.FEUI.takeFromConvoy(${idx}, '${unit.id}')">หยิบ</button>
            </div>
          </div>`;
        }
      } else if (activeTab === 'sell') {
        unit.inv.forEach((slot, idx) => {
          const def = catalog.items.find((i) => i.id === slot.id);
          const sp = window.FEProgression.computeSellPrice(def, slot.uses);
          rightListHtml += `<div class="fe-supply-item">
            <div style="display:flex;align-items:center;gap:7px;">${def?.icon ? `<img class="fe-wicon-mini fe-pixel" src="${def.icon}">` : ''}<span>${esc(def?.name)} (${slot.uses}/${def?.uses})</span></div>
            <button type="button" class="fe-btn-sm gold" onclick="window.FEUI.doSell('unit', '${unit.id}', ${idx})">ขาย +${sp}G</button>
          </div>`;
        });
        state.convoy.forEach((slot, idx) => {
          const def = catalog.items.find((i) => i.id === slot.id);
          const sp = window.FEProgression.computeSellPrice(def, slot.uses);
          rightListHtml += `<div class="fe-supply-item">
            <div style="display:flex;align-items:center;gap:7px;">${def?.icon ? `<img class="fe-wicon-mini fe-pixel" src="${def.icon}">` : ''}<span>[คลัง] ${esc(def?.name)} (${slot.uses}/${def?.uses})</span></div>
            <button type="button" class="fe-btn-sm gold" onclick="window.FEUI.doSell('convoy', '', ${idx})">ขาย +${sp}G</button>
          </div>`;
        });
        if (!rightListHtml) rightListHtml = `<div class="fe-supply-item">ไม่มีไอเท็มให้ขาย</div>`;
      } else {
        const items = catalog.items.filter((i) => {
          if (activeTab === 'secret') return ['seal', 'booster', 'repair'].includes(i.kind);
          if (activeTab === 'item') return i.kind === 'heal';
          return i.kind === 'weapon' && i.type === activeTab;
        });
        for (const item of items) {
          const rIdx = window.FECombat.rankIdx(item.rank);
          const unlocked = activeTab === 'secret' || rIdx <= unlock.maxRankIdx;
          const canBuy = unlocked && state.gold >= item.price;
          const info = item.kind === 'weapon'
            ? `Rank ${item.rank} · Mt ${item.mt} · Hit ${item.hit} · Crit ${item.crit} · Uses ${item.uses}`
            : (item.kind === 'heal' ? `ฟื้น HP ${item.mt >= 999 ? 'Full' : '+' + item.mt} · Uses ${item.uses}` : `Uses ${item.uses}`);
          rightListHtml += `<div class="fe-supply-item" style="${unlocked ? '' : 'opacity:0.45;'}">
            <div style="display:flex;align-items:center;gap:8px;">
              ${item.icon ? `<img class="fe-wicon-mini fe-pixel" src="${item.icon}">` : ''}
              <div><div style="font-size:13.5px;"><b>${esc(item.name)}</b></div><div style="font-size:12px;color:#94a3b8;">${info}</div></div>
            </div>
            <button type="button" class="fe-btn-sm gold" ${canBuy ? '' : 'disabled'} onclick="window.FEUI.doBuy('${item.id}')">${unlocked ? `${item.price}G` : `Ch.${rIdx}+`}</button>
          </div>`;
        }
      }

      bodyEl.innerHTML = `
        <div class="fe-gba-supply-shell">
          <div class="fe-supply-left">
            <div class="fe-supply-portrait">
              ${leftPort ? `<img class="fe-pixel" src="${leftPort}" alt="">` : ''}
              <div style="min-width:0;flex:1;">
                <div style="font-size:12.5px;font-weight:800;color:#fde68a;">${esc(leftTitle)}</div>
                <select onchange="${isShop ? 'window.FEUI.setShopTarget(this.value)' : 'window.FEUI.setBagUnit(this.value)'}" style="width:100%;margin-top:5px;padding:4px 6px;font-size:11.5px;border-radius:7px;border:1px solid rgba(148,163,184,0.3);background:#0f172a;color:#f8fafc;">
                  ${state.units.map((u) => {
                    const uh = window.FEProgression.resolveCatalogHeroAndClass(catalog, u).hero;
                    return `<option value="${u.id}" ${u.id === unit.id ? 'selected' : ''}>${esc(uh?.name || u.id)} (${u.inv.length}/4)</option>`;
                  }).join('')}
                </select>
              </div>
            </div>
            <div class="fe-supply-bag-box">
              <div style="font-size:13px;font-weight:800;color:#93c5fd;margin-bottom:6px;">กระเป๋า ${esc(resolved.hero?.name)} (${unit.inv.length}/4)</div>
              ${unit.inv.length ? unit.inv.map((slot, idx) => {
                const def = catalog.items.find((i) => i.id === slot.id);
                return `<div style="display:flex;align-items:center;justify-content:space-between;gap:5px;font-size:12.5px;padding:6px 0;border-bottom:1px solid rgba(255,255,255,0.08);">
                  <span style="display:flex;align-items:center;gap:6px;">${def?.icon ? `<img class="fe-wicon-mini fe-pixel" src="${def.icon}">` : ''}${esc(def?.name)} (${slot.uses})</span>
                  <div style="display:flex;gap:4px;">
                    ${['heal', 'booster', 'repair'].includes(def?.kind) ? `<button type="button" class="fe-btn-sm green" style="padding:3px 7px;font-size:11px;" onclick="window.FEUI.bagUseItem('${unit.id}', ${idx}, false)">ใช้</button>` : ''}
                    <button type="button" class="fe-btn-sm sec" style="padding:3px 7px;font-size:11px;" onclick="window.FEUI.sendToConvoy('${unit.id}', ${idx})">→</button>
                  </div>
                </div>`;
              }).join('') : '<div style="font-size:12.5px;color:#64748b;">กระเป๋าว่าง</div>'}
            </div>
          </div>
          <div class="fe-supply-right">
            <div class="fe-cat-icon-tabs">
              ${catTabs.map(([k, lbl]) => {
                const ic = getCategoryTabIcon(catalog, k);
                return `<button type="button" class="fe-cat-icon-btn ${activeTab === k ? 'active' : ''}" onclick="${isShop ? `window.FEUI.setShopTab('${k}')` : `window.FEUI.setSupplyCat('${k}')`}">
                  ${ic ? `<img class="fe-wicon-mini fe-pixel" src="${ic}">` : ''}<span>${lbl}</span>
                </button>`;
              }).join('')}
            </div>
            <div class="fe-supply-list">${rightListHtml}</div>
          </div>
        </div>
      `;
      return;
    }

    // ─── 4. CHAPTERS & TOWER OF VALNI ───
    if (activeModal === 'chapters') {
      titleEl.innerHTML = `<span>🗺️ Infinite Chapters & Tower of Valni</span>`;
      let html = `
        <div class="fe-list-row" style="border-color:rgba(96,165,250,0.45);">
          <div>
            <div style="font-weight:800;color:#fde68a;">Main Campaign: Chapter ${state.chapter} (Wave ${state.wave}/${state.maxWaves})</div>
            <div style="font-size:11.5px;color:#94a3b8;">ทุกๆ 5 Chapters (Ch.5, 10, 15...) พบ Epic Dragon Boss ดรอปของแรร์!</div>
          </div>
          ${state.mode === 'tower' ? `<button type="button" class="fe-btn-sm" onclick="window.FEUI.exitTower()">กลับ Chapter ${state.chapter}</button>` : `<span class="fe-badge">กำลังลุยอยู่</span>`}
        </div>
        <div style="font-size:13px;font-weight:800;color:#ddd6fe;margin:10px 0 6px;">🏰 Tower of Valni (หอคอยฟาร์มเลเวลตัวละครใหม่)</div>
      `;
      for (const fl of catalog.towerFloors) {
        const active = state.mode === 'tower' && state.towerFloor === fl.floor;
        html += `<div class="fe-list-row">
          <div>
            <div><b>${esc(fl.name)}</b> <span style="color:#93c5fd;">(แนะนำ LV ${fl.recommendedLv}+)</span></div>
            <div style="font-size:11px;color:#94a3b8;">ศัตรู ${fl.waves} ตัว · รางวัลเคลียร์ ${150 * fl.floor}G</div>
          </div>
          <button type="button" class="fe-btn-sm ${active ? 'gold' : ''}" onclick="window.FEUI.enterTower(${fl.floor})">${active ? 'กำลังลุย' : 'เข้าชั้นนี้'}</button>
        </div>`;
      }
      bodyEl.innerHTML = html;
    }
  }

  window.FEUI = {
    init(ctx) {
      ctxRef = ctx;
      ensureArenaDOM();
      renderArenaHUD();
    },
    ensureArenaDOM,
    renderArenaHUD,
    showToast,
    showHint,
    openModal,
    closeModal,
    openActiveProfile() {
      const st = ctxRef?.getState();
      if (st) openStatus(st.activeUnitId);
    },
    openStatus(uid) {
      statusPage = 1;
      statusShowAttack = false;
      openModal('status', uid);
    },
    toggleStatusPreview() {
      statusShowAttack = !statusShowAttack;
      renderModalContent();
    },
    prevStatusPage() {
      statusPage = statusPage <= 1 ? 3 : statusPage - 1;
      renderModalContent();
    },
    nextStatusPage() {
      statusPage = statusPage >= 3 ? 1 : statusPage + 1;
      renderModalContent();
    },
    setDexMode(m) { dexMode = m; dexPage = 1; vaultInspectId = null; statusShowAttack = false; renderModalContent(); },
    setDexFilter(f) { dexFilter = f; renderModalContent(); },
    setDexSearch(val) { dexSearch = val; dexPage = 1; renderModalContent(); },
    setDexCat(val) { dexCat = val; dexPage = 1; renderModalContent(); },
    setDexWeapon(val) { dexWeapon = val; dexPage = 1; renderModalContent(); },
    setDexPage(p) { dexPage = p; renderModalContent(); const b = document.getElementById('feModalBody'); if (b) b.scrollTop = 0; },
    toggleSandbox() { sandboxFree = !sandboxFree; renderModalContent(); },
    inspectVault(repoId) { vaultInspectId = repoId; vaultInspectVar = 0; statusShowAttack = false; renderModalContent(); },
    closeVaultInspect() { vaultInspectId = null; renderModalContent(); },
    setVaultVar(i) { vaultInspectVar = i; renderModalContent(); },
    recruitVault(repoId) {
      const st = ctxRef.getState();
      const res = window.FEProgression.recruitVaultUnit(ctxRef.catalog, st, repoId, vaultInspectVar, sandboxFree);
      if (!res.ok) {
        showToast('ไม่สามารถ Recruit ได้', res.msg);
        return;
      }
      if (!st.activeParty.includes(repoId)) {
        if (st.activeParty.length >= 5) st.activeParty.pop();
        st.activeParty.push(repoId);
      }
      st.activeUnitId = repoId;
      ctxRef.saveAndRefresh();
      closeModal();
      if (window.FEAudio) window.FEAudio.play('recruit');
      const h = window.FEProgression.resolveCatalogHeroAndClass(ctxRef.catalog, res.unit).hero;
      showToast('⚔️ Vault Hero Ready!', `ส่ง <b>${esc(h.name)}</b> ลงสนามแล้ว (${res.msg})`);
    },
    deployHero(uid) {
      const st = ctxRef.getState();
      const target = st.units.find((u) => u.id === uid);
      if (!target || target.retreated || target.hp <= 0) return;
      if (!st.activeParty.includes(uid)) {
        if (st.activeParty.length >= 5) st.activeParty.pop();
        st.activeParty.push(uid);
      }
      st.activeUnitId = uid;
      ctxRef.saveAndRefresh();
      closeModal();
      const h = window.FEProgression.resolveCatalogHeroAndClass(ctxRef.catalog, target).hero;
      showToast('⚔️ เปลี่ยนตัวละครลงสนาม!', `ส่ง <b>${esc(h?.name || uid)}</b> ลงสู้แล้ว`);
    },
    setBagUnit(uid) { bagUnitId = uid; renderModalContent(); },
    setSupplyCat(c) { supplyCat = c; renderModalContent(); },
    setShopTab(t) { shopCat = t; renderModalContent(); },
    setShopTarget(uid) { shopTargetUnitId = uid; renderModalContent(); },
    toggleMute() {
      if (window.FEAudio) window.FEAudio.toggleMute();
      renderArenaHUD();
    },
    toggleCollapse() {
      const el = document.getElementById('feBattleArena');
      if (!el) return;
      el.classList.toggle('collapsed');
      const btn = document.getElementById('feCollapseBtn');
      if (btn) btn.textContent = el.classList.contains('collapsed') ? '▸' : '▾';
    },
    quickUseOrEquip(slotIdx) {
      const st = ctxRef.getState();
      const unit = st.units.find((u) => u.id === st.activeUnitId);
      const slot = unit?.inv?.[slotIdx];
      if (!slot) return;
      const def = ctxRef.catalog.items.find((i) => i.id === slot.id);
      if (!def) return;
      if (def.kind === 'weapon') {
        if (!window.FECombat.canUnitUseWeapon(ctxRef.catalog, unit, def)) {
          showHint(`ต้องใช้ Rank ${def.rank} (${def.type})`);
          return;
        }
        if (slot.uses <= 0) {
          showHint(`${def.name} พัง/หมดแล้ว ซ่อมด้วย Hammerne`);
          return;
        }
        unit.inv.splice(slotIdx, 1);
        unit.inv.unshift(slot);
        ctxRef.saveAndRefresh();
      } else {
        const res = window.FEProgression.useConsumable(ctxRef.catalog, st, unit, slotIdx, false);
        if (res.ok) {
          if (window.FEAudio) window.FEAudio.play('heal');
          window.FEEngine.floatText('player', res.msg, '#4ade80');
          ctxRef.saveAndRefresh();
        } else {
          showHint(res.msg);
        }
      }
    },
    statusUseOrEquip(uid, idx) {
      const st = ctxRef.getState();
      const unit = st.units.find((u) => u.id === uid);
      const slot = unit?.inv?.[idx];
      if (!slot) return;
      const def = ctxRef.catalog.items.find((i) => i.id === slot.id);
      if (def?.kind === 'weapon') {
        if (!window.FECombat.canUnitUseWeapon(ctxRef.catalog, unit, def)) {
          showToast('ไม่สามารถสวมใส่ได้', `ต้องการ Weapon Rank ${def.rank}`);
          return;
        }
        unit.inv.splice(idx, 1);
        unit.inv.unshift(slot);
      } else {
        const res = window.FEProgression.useConsumable(ctxRef.catalog, st, unit, idx, false);
        if (res.ok && window.FEAudio) window.FEAudio.play('heal');
        showToast(res.ok ? 'ใช้งานสำเร็จ' : 'แจ้งเตือน', res.msg);
      }
      ctxRef.saveAndRefresh();
      renderModalContent();
    },
    bagUseItem(uid, idx, fromConvoy) {
      const st = ctxRef.getState();
      const unit = st.units.find((u) => u.id === uid);
      const res = window.FEProgression.useConsumable(ctxRef.catalog, st, unit, idx, fromConvoy);
      if (res.ok && window.FEAudio) window.FEAudio.play('heal');
      showToast(res.ok ? 'ใช้งานสำเร็จ' : 'แจ้งเตือน', res.msg);
      ctxRef.saveAndRefresh();
      renderModalContent();
    },
    sendToConvoy(uid, idx) {
      const st = ctxRef.getState();
      window.FEProgression.transferItem(st, 'unit', uid, idx, 'convoy', '');
      ctxRef.saveAndRefresh();
      renderModalContent();
    },
    takeFromConvoy(idx, uid) {
      const st = ctxRef.getState();
      const res = window.FEProgression.transferItem(st, 'convoy', '', idx, 'unit', uid);
      if (!res.ok) showToast('กระเป๋าเต็ม', res.msg);
      ctxRef.saveAndRefresh();
      renderModalContent();
    },
    togglePartyMember(uid) {
      const st = ctxRef.getState();
      const idx = st.activeParty.indexOf(uid);
      if (idx >= 0) {
        if (st.activeParty.length <= 1) {
          showToast('ทีมต้องมีอย่างน้อย 1 ตัว', 'ไม่สามารถถอดสมาชิกคนสุดท้ายได้');
          return;
        }
        st.activeParty.splice(idx, 1);
        if (st.activeUnitId === uid) st.activeUnitId = st.activeParty[0];
      } else {
        if (st.activeParty.length >= 5) {
          showToast('ทีมเต็ม 5 ตัวแล้ว', 'กรุณาถอดสมาชิกในทีมออกก่อน 1 ตัว');
          return;
        }
        st.activeParty.push(uid);
      }
      ctxRef.saveAndRefresh();
      renderModalContent();
    },
    doPromote(uid, targetClassId) {
      const st = ctxRef.getState();
      const unit = st.units.find((u) => u.id === uid);
      const res = window.FEProgression.promoteUnit(ctxRef.catalog, st, unit, targetClassId);
      if (res.ok) {
        window.FEEngine.triggerPromotionGlow();
        showToast('👑 Class Promotion!', `เปลี่ยนคลาสเป็น <b>${esc(res.newClassName)}</b> สำเร็จ!`);
        ctxRef.saveAndRefresh();
        renderModalContent();
      } else {
        showToast('ยังไม่สามารถเปลี่ยนคลาส', res.msg);
      }
    },
    doBuy(itemId) {
      const st = ctxRef.getState();
      const res = window.FEProgression.buyItem(ctxRef.catalog, st, shopTargetUnitId || st.activeUnitId, itemId);
      if (res.ok && window.FEAudio) window.FEAudio.play('coin');
      showToast(res.ok ? 'ซื้อสำเร็จ' : 'ซื้อไม่สำเร็จ', res.msg);
      ctxRef.saveAndRefresh();
      renderModalContent();
    },
    doSell(srcType, uid, idx) {
      const st = ctxRef.getState();
      const res = window.FEProgression.sellItem(ctxRef.catalog, st, srcType, uid, idx);
      if (res.ok && window.FEAudio) window.FEAudio.play('coin');
      showToast('ขายไอเท็ม', res.msg);
      ctxRef.saveAndRefresh();
      renderModalContent();
    },
    enterTower(floorNum) {
      const st = ctxRef.getState();
      const fl = ctxRef.catalog.towerFloors.find((f) => f.floor === floorNum);
      if (!fl) return;
      st.mode = 'tower';
      st.towerFloor = fl.floor;
      st.towerWave = 1;
      st.towerMaxWaves = fl.waves;
      st.biomeId = fl.biome;
      st.currentEnemy = window.FEProgression.spawnNextEnemy(ctxRef.catalog, st);
      ctxRef.saveAndRefresh();
      closeModal();
      showToast(`🏰 Tower of Valni Floor ${fl.floor}`, 'โหมดฟาร์มเวลเริ่มต้นแล้ว!');
    },
    exitTower() {
      const st = ctxRef.getState();
      st.mode = 'chapter';
      st.biomeId = window.FEProgression.pickBiomeForChapter(ctxRef.catalog, st.chapter).id;
      st.currentEnemy = window.FEProgression.spawnNextEnemy(ctxRef.catalog, st);
      ctxRef.saveAndRefresh();
      closeModal();
    },
    exportSave() {
      const code = window.FECloud.exportCode(ctxRef.getState());
      navigator.clipboard?.writeText(code).catch(() => {});
      prompt('คัดลอก Save Code นี้เก็บไว้หรือนำไปวางในเครื่องอื่น:', code);
    },
    importSave() {
      const code = prompt('วาง Save Code ที่ต้องการนำเข้า:');
      if (!code) return;
      const obj = window.FECloud.importCode(code);
      if (!obj) {
        alert('Save Code ไม่ถูกต้อง');
        return;
      }
      ctxRef.replaceState(obj);
      renderModalContent();
      showToast('Import Save สำเร็จ', 'โหลดข้อมูลทีมเรียบร้อยแล้ว');
    },
  };
})();
