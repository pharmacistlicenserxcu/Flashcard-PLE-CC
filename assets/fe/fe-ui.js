/**
 * Fire Emblem Tactical UI & Modals:
 * - 3:2 Pixel Art Battle Arena with Navy HUD, Gold Frame, Smooth Gradient HP Bar
 *   (with Delayed Damage Layer & Large Boss HP Bar), and Synced EXP Bar + Level-Up Popup
 * - Hero Compendium: Default Pokemon-Starter-style Glowing Podium Carousel with Living Idle Canvas
 *   + Grid View + Vault 2,030 Extended Units (100% unique classes in Story Roster)
 * - 3-Page Status Screen, Bag/Convoy, Anna Shop (Infinite Weapons with ∞ indicator), and Chapters/Tower
 */
(function () {
  let ctxRef = null;
  let activeModal = null;
  let statusUnitId = null;
  let statusPage = 1;
  let statusShowAttack = false;
  let reclassFilter = 'recommended'; // 'recommended' | 'all'

  let dexMode = 'story'; // 'story' | 'vault'
  let dexView = 'podium'; // 'podium' | 'grid'
  let dexFilter = 'all';
  let dexSearch = '';
  let dexWeapon = 'all';
  let dexCat = 'all';
  let dexPage = 1;
  let podiumIndex = 0;
  let podiumShowAttack = false;
  let sandboxFree = false;
  let vaultInspectId = null;
  let vaultInspectVar = 0;

  let bagUnitId = null;
  let supplyCat = 'all';
  let shopCat = 'all';
  let shopSearch = '';
  let shopRank = 'all';
  let shopTargetUnitId = null;
  let hintTimer = null;
  let levelUpTimer = null;
  let levelUpStatTimers = [];
  let promoTimers = [];
  let cardFlashTimer = null;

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

  function isWeaponInfinite(def) {
    return !!(def && (def.kind === 'weapon' || def.infinite));
  }

  function formatUses(def, uses) {
    if (isWeaponInfinite(def)) return '∞';
    return String(uses ?? def?.uses ?? 1);
  }

  function setHpBarState(prefix, hp, maxHp, isBoss = false, animKind = '') {
    const safeMax = Math.max(1, Number(maxHp) || 1);
    const safeHp = Math.max(0, Math.min(safeMax, Number(hp) || 0));
    const ratio = safeHp / safeMax;

    const textEl = document.getElementById(`fe${prefix}HpText`);
    const fillEl = document.getElementById(`fe${prefix}HpFill`);
    const delayEl = document.getElementById(`fe${prefix}HpDelay`);
    const panelEl = document.getElementById(`fe${prefix}HpPanel`);

    if (textEl) textEl.textContent = `${safeHp} / ${safeMax}`;
    if (fillEl) {
      fillEl.style.transform = `scaleX(${ratio})`;
      fillEl.classList.toggle('is-low', ratio > 0 && ratio <= 0.28);
      fillEl.classList.toggle('is-mid', ratio > 0.28 && ratio <= 0.55);
    }
    if (delayEl) {
      delayEl.style.transform = `scaleX(${ratio})`;
    }
    if (panelEl) {
      panelEl.classList.toggle('is-boss', !!isBoss);
      if (animKind === 'hurt') {
        panelEl.classList.remove('hp-hurt', 'hp-heal', 'is-hit');
        void panelEl.offsetWidth;
        panelEl.classList.add('hp-hurt', 'is-hit');
      } else if (animKind === 'heal') {
        panelEl.classList.remove('hp-hurt', 'hp-heal', 'is-hit');
        void panelEl.offsetWidth;
        panelEl.classList.add('hp-heal');
      }
    }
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
          <span class="fe-badge" id="feBiomeBadge">Jehanna Dunes</span>
          <span class="fe-badge gold" id="feGoldBadge"><img class="fe-btn-icon fe-pixel" src="assets/fe/ui/icons/gold.png" alt=""><span id="feGoldText">800G</span></span>
          <span class="fe-badge combo" id="feComboBadge" style="display:none;">Streak x0</span>
        </div>
        <div class="fe-bar-right">
          <button type="button" class="fe-nav-btn fe-game-nav" onclick="window.FEUI.openModal('barracks')" title="Hero Compendium">
            <img class="fe-btn-icon fe-pixel" src="assets/fe/ui/icons/heroes.png" alt=""><span class="fe-btn-lbl">Heroes</span>
          </button>
          <button type="button" class="fe-nav-btn fe-game-nav" onclick="window.FEUI.openModal('bag')" title="Bag &amp; Convoy">
            <img class="fe-btn-icon fe-pixel" src="assets/fe/ui/icons/bag.png" alt=""><span class="fe-btn-lbl">Bag</span>
          </button>
          <button type="button" class="fe-nav-btn fe-game-nav" onclick="window.FEUI.openModal('shop')" title="Anna's Armory">
            <img class="fe-btn-icon fe-pixel" src="assets/fe/ui/icons/shop.png" alt=""><span class="fe-btn-lbl">Shop</span>
          </button>
          <button type="button" class="fe-nav-btn fe-game-nav" onclick="window.FEUI.openModal('chapters')" title="Campaign Map &amp; Tower">
            <img class="fe-btn-icon fe-pixel" src="assets/fe/ui/icons/map.png" alt=""><span class="fe-btn-lbl">Map</span>
          </button>
          <div class="fe-bgm-group">
            <button type="button" class="fe-nav-btn fe-game-nav" id="feBgmBtn" onclick="window.FEUI.toggleBgm()" title="เปิด/ปิดเพลงประกอบ BGM" aria-label="เปิดหรือปิดเพลงประกอบ">
              <img class="fe-btn-icon fe-pixel" id="feBgmIcon" src="assets/fe/ui/icons/bgm_on.png" alt=""><span class="fe-btn-lbl">BGM</span>
            </button>
            <button type="button" class="fe-bgm-track-pill" id="feBgmTrackBtn" onclick="window.FEUI.cycleBgmTrack()" title="เปลี่ยนเพลง BGM (Auto / Battle / Boss / March / Shop)" aria-label="เปลี่ยนเพลงประกอบ">AUTO</button>
          </div>
          <button type="button" class="fe-nav-btn fe-icon-only" id="feMuteBtn" onclick="window.FEUI.toggleMute()" title="เสียงเอฟเฟกต์ (SFX)" aria-label="เปิด/ปิดเสียงเอฟเฟกต์">
            <img class="fe-btn-icon fe-pixel" id="feSfxIcon" src="assets/fe/ui/icons/sfx_on.png" alt="">
          </button>
          <button type="button" class="fe-nav-btn fe-icon-only" id="feCollapseBtn" onclick="window.FEUI.toggleCollapse()" title="พับ/ขยาย" aria-label="พับหรือขยายฉากต่อสู้">▾</button>
        </div>
      </div>
      <div class="fe-stage-box">
        <canvas id="feBattleCanvas" class="fe-canvas fe-pixel" width="240" height="160"></canvas>

        <div class="fe-gba-ribbon enemy" id="feEnemyRibbon">
          <span class="fe-boss-pill" id="feEnemyBossTag" style="display:none;">BOSS</span>
          <span id="feEnemyName" style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">Enemy</span>
          <span class="lv-tag" id="feEnemyLv">LV1</span>
        </div>
        <div class="fe-gba-ribbon player" onclick="window.FEUI.openActiveProfile()" title="ดูข้อมูลตัวละคร">
          <span id="fePlayerName" style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">Lyn</span>
          <span class="lv-tag" id="fePlayerLv">LV1</span>
        </div>

        <div class="fe-gba-frame">
          <img class="fe-battle-frame-img fe-pixel" src="assets/fe/ui/fe_battle_frame.png" alt="" aria-hidden="true">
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
            <div class="fe-hp-panel enemy" id="feEnemyHpPanel">
              <div class="fe-hp-meta">
                <span class="fe-hp-lbl">HP</span>
                <span class="fe-hp-nums" id="feEnemyHpText">22 / 22</span>
              </div>
              <div class="fe-hp-bar-track" id="feEnemyHpTrack">
                <div class="fe-hp-bar-delay" id="feEnemyHpDelay"></div>
                <div class="fe-hp-bar-fill" id="feEnemyHpFill"></div>
              </div>
            </div>
            <div class="fe-hp-panel player" id="fePlayerHpPanel" onclick="window.FEUI.openActiveProfile()">
              <div class="fe-hp-meta">
                <span class="fe-hp-lbl">HP</span>
                <span class="fe-hp-nums" id="fePlayerHpText">18 / 18</span>
              </div>
              <div class="fe-hp-bar-track" id="fePlayerHpTrack">
                <div class="fe-hp-bar-delay" id="fePlayerHpDelay"></div>
                <div class="fe-hp-bar-fill" id="fePlayerHpFill"></div>
              </div>
            </div>
          </div>
        </div>

        <div class="fe-cutin" id="feSkillCutIn">
          <img class="cut-port fe-pixel" id="feCutInPortrait" src="" alt="">
          <img class="cut-icon fe-pixel" id="feCutInIcon" src="" alt="">
          <span id="feCutInName">ASTRA</span>
        </div>
        <div class="fe-battle-eff-tags" id="feBattleEffTags"></div>
        <div class="fe-stage-hint" id="feStageHint"></div>
        <div class="fe-dialogue-box" id="feDialogueBox" onclick="window.FEEngine.hideDialogue()">
          <img id="feDlgPortrait" class="fe-pixel" src="" alt="">
          <div class="fe-dlg-body">
            <div class="fe-dlg-speaker" id="feDlgSpeaker"></div>
            <div class="fe-dlg-text" id="feDlgText"></div>
          </div>
          <span class="fe-dlg-skip">แตะปิด</span>
        </div>
        <div class="fe-lvup-popup" id="feLevelUpPopup" onclick="window.FEUI.hideLevelUpPopup()"></div>
      </div>

      <div class="fe-exp-row" id="feExpRow" onclick="window.FEUI.openActiveProfile()" title="ค่าประสบการณ์ตัวละคร">
        <span class="fe-exp-lbl">EXP</span>
        <div class="fe-exp-track">
          <div class="fe-exp-fill" id="fePlayerExpFill"></div>
        </div>
        <span class="fe-exp-nums" id="fePlayerExpText">0 / 100</span>
      </div>

      <div class="fe-quick-strip">
        <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;">
          <button type="button" class="fe-hero-selector-btn" id="feHeroSelectorBtn" onclick="window.FEUI.openModal('barracks')" title="เปิดคลังตัวละคร Hero Compendium">
            <img id="feSelectorPort" class="fe-pixel" src="" alt="">
            <span id="feSelectorLabel">Lyn · Myrmidon (5/5)</span>
            <span class="fe-selector-caret">เปลี่ยนตัว ▾</span>
          </button>
          <div class="fe-quick-skills" id="feQuickSkills" onclick="window.FEUI.openActiveProfile()" title="คลิกเพื่อจัดสกิลที่สวมใส่"></div>
          <button type="button" class="fe-revive-pill" id="feReviveQuickBtn" onclick="window.FEUI.reviveAllKo()" style="display:none;" title="ใช้ Gold ชุบชีวิตตัวละครที่ KO ทันที"></button>
        </div>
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
        <div class="fe-modal" role="dialog" aria-modal="true" onclick="event.stopPropagation()">
          <div class="fe-modal-head">
            <div class="fe-modal-title" id="feModalTitle">Fire Emblem</div>
            <button type="button" class="fe-modal-close" onclick="window.FEUI.closeModal()" aria-label="ปิดหน้าต่าง">✕</button>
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
    el.innerHTML = `<div class="fe-toast-title">${esc(title)}</div><div>${bodyHtml}</div>`;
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

  function flashCardFeedback(kind) {
    const card = document.getElementById('flashcard');
    if (!card) return;
    card.classList.remove('fe-card-flash-correct', 'fe-card-flash-wrong');
    void card.offsetWidth;
    card.classList.add(kind === 'correct' ? 'fe-card-flash-correct' : 'fe-card-flash-wrong');
    clearTimeout(cardFlashTimer);
    cardFlashTimer = setTimeout(() => {
      card.classList.remove('fe-card-flash-correct', 'fe-card-flash-wrong');
    }, 450);
  }

  function pulseRewards(goldEarned, combo) {
    const g = document.getElementById('feGoldBadge');
    const c = document.getElementById('feComboBadge');
    if (g && goldEarned > 0) {
      g.classList.remove('fe-badge-pop');
      void g.offsetWidth;
      g.classList.add('fe-badge-pop');
    }
    if (c && combo >= 2) {
      c.classList.remove('fe-badge-pop');
      void c.offsetWidth;
      c.classList.add('fe-badge-pop');
    }
  }

  function updateExpBar(unit) {
    if (!unit) return;
    const expVal = Math.max(0, Math.min(99, Number(unit.exp) || 0));
    const fill = document.getElementById('fePlayerExpFill');
    const text = document.getElementById('fePlayerExpText');
    if (fill) fill.style.transform = `scaleX(${expVal / 100})`;
    if (text) text.textContent = `${expVal} / 100`;
  }

  function updateHpBarsOnly(unit, enemy, eventTag = '') {
    if (unit) {
      setHpBarState('Player', unit.hp, unit.stats.hp, false, eventTag === 'heal' ? 'heal' : (eventTag === 'player-hurt' ? 'hurt' : ''));
    }
    if (enemy) {
      setHpBarState('Enemy', enemy.hp, enemy.maxHp, !!(enemy.isBoss || enemy.isEpicBoss), eventTag === 'enemy-hurt' ? 'hurt' : '');
    }
  }

  function updateExpAndBadgesOnly(state, unit) {
    const gText = document.getElementById('feGoldText');
    if (gText) gText.textContent = `${state.gold}G`;
    const cBadge = document.getElementById('feComboBadge');
    if (cBadge) {
      if ((state.combo || 0) >= 2) {
        cBadge.style.display = 'inline-flex';
        cBadge.textContent = `Streak x${state.combo}`;
      } else {
        cBadge.style.display = 'none';
      }
    }
    updateExpBar(unit);
  }

  function clearTimerList(list) {
    while (list.length) clearTimeout(list.pop());
  }

  function showLevelUpPopup(hero, cls, lu) {
    const el = document.getElementById('feLevelUpPopup');
    if (!el || !lu) return;
    clearTimeout(levelUpTimer);
    clearTimerList(levelUpStatTimers);

    if (window.FEAudio) window.FEAudio.play('levelUp');

    const statLabels = [
      ['hp', 'HP'], ['atk', 'ATK'], ['skl', 'SKL'], ['spd', 'SPD'],
      ['lck', 'LCK'], ['def', 'DEF'], ['res', 'RES'],
    ];
    const statsHtml = statLabels.map(([k, lbl], idx) => {
      const val = lu.newStats ? lu.newStats[k] : '';
      const gain = lu.gains && lu.gains[k] ? lu.gains[k] : 0;
      const oldVal = typeof val === 'number' ? Math.max(0, val - gain) : val;
      return `<div class="fe-lv-cell" data-lv-cell="${idx}" data-new-val="${val}" data-gain="${gain}">
        <span>${lbl}</span>
        <b>${oldVal}</b>
        <span class="fe-lv-plus" style="opacity:0;">${gain ? `+${gain} ★` : '&nbsp;'}</span>
      </div>`;
    }).join('');

    el.innerHTML = `
      <div class="fe-lv-head">
        ${hero?.portrait ? `<img class="fe-pixel" src="${resolveImg(hero.portrait)}" alt="">` : ''}
        <div>
          <div class="fe-lv-kicker">★ LEVEL UP! ★</div>
          <div class="fe-lv-name">${esc(hero?.name || 'Hero')} · ${esc(cls?.name || '')}</div>
          <div class="fe-lv-num">LV ${lu.oldLv || Math.max(1, lu.lv - 1)} → <b>LV ${lu.lv}</b></div>
        </div>
      </div>
      <div class="fe-lv-grid">${statsHtml}</div>
    `;
    el.classList.add('show');

    // Staggered GBA Stat-Up reveals + crystalline "Ding!" ping per gained stat
    let dingPitch = 0;
    const cells = el.querySelectorAll('.fe-lv-cell');
    cells.forEach((cell, idx) => {
      const t = setTimeout(() => {
        if (!el.classList.contains('show')) return;
        const gain = Number(cell.getAttribute('data-gain') || 0);
        const newVal = cell.getAttribute('data-new-val');
        const bEl = cell.querySelector('b');
        const plusEl = cell.querySelector('.fe-lv-plus');
        cell.classList.add('is-revealed');
        if (bEl && newVal !== null) bEl.textContent = newVal;
        if (gain > 0) {
          cell.classList.add('is-up');
          if (plusEl) plusEl.style.opacity = '1';
          if (window.FEAudio) window.FEAudio.play('statUp', dingPitch++);
        }
      }, 240 + idx * 160);
      levelUpStatTimers.push(t);
    });

    levelUpTimer = setTimeout(() => el.classList.remove('show'), 4600);
  }

  function hideLevelUpPopup() {
    clearTimeout(levelUpTimer);
    clearTimerList(levelUpStatTimers);
    document.getElementById('feLevelUpPopup')?.classList.remove('show');
  }

  function ensurePromoOverlayDOM() {
    if (document.getElementById('fePromoBackdrop')) return;
    const pb = document.createElement('div');
    pb.id = 'fePromoBackdrop';
    pb.className = 'fe-promo-backdrop';
    pb.onclick = (e) => {
      if (e.target === pb) closePromoTheater();
    };
    pb.innerHTML = `
      <div class="fe-promo-box" role="dialog" aria-modal="true" onclick="event.stopPropagation()">
        <div class="fe-promo-head">
          <div class="fe-promo-title">
            <img class="fe-btn-icon fe-pixel" src="assets/fe/ui/icons/emblem.png" alt="">
            <span id="fePromoHeroTitle">Class Change!</span>
          </div>
          <button type="button" class="fe-modal-close" onclick="window.FEUI.closePromoTheater()" aria-label="ปิด">✕</button>
        </div>
        <div class="fe-promo-stage">
          <canvas id="fePromoCanvas" class="fe-canvas fe-pixel" width="240" height="160"></canvas>
          <div class="fe-promo-banner" id="fePromoBanner">CLASS CHANGE!</div>
          <div class="fe-promo-hud">
            <img class="fe-promo-hud-bg fe-pixel" src="assets/fe/ui/fe_promo_frame.png" alt="" aria-hidden="true">
            <div class="fe-promo-hud-top">
              <div class="fe-promo-side-tag" id="fePromoOldTag">Tier 1</div>
              <div class="fe-promo-cls-name" id="fePromoOldName">Myrmidon</div>
              <div class="fe-promo-cls-name new" id="fePromoNewName">Swordmaster</div>
              <div class="fe-promo-side-tag" id="fePromoNewTag">Tier 2</div>
            </div>
            <div class="fe-promo-hud-bot" id="fePromoGainsRow"></div>
          </div>
        </div>
        <div class="fe-promo-foot">
          <span id="fePromoStatusNote" style="font-size:12px;color:#fde68a;font-weight:600;">กำลังปลุกพลังเปลี่ยนคลาส...</span>
          <button type="button" class="fe-btn-sm gold" onclick="window.FEUI.closePromoTheater()">ดำเนินการต่อ</button>
        </div>
      </div>
    `;
    document.body.appendChild(pb);
  }

  function closePromoTheater() {
    clearTimerList(promoTimers);
    window.FEEngine?.stopPromotionTheater?.();
    document.getElementById('fePromoBackdrop')?.classList.remove('show');
  }

  function openPromoTheater({ hero, oldCls, newCls, gains, variantIdx = 0, isPreview = false, mode = 'promote' }) {
    ensurePromoOverlayDOM();
    clearTimerList(promoTimers);
    const isReclass = mode === 'reclass';
    const pb = document.getElementById('fePromoBackdrop');
    const cv = document.getElementById('fePromoCanvas');
    const titleEl = document.getElementById('fePromoHeroTitle');
    const bannerEl = document.getElementById('fePromoBanner');
    const oldNameEl = document.getElementById('fePromoOldName');
    const newNameEl = document.getElementById('fePromoNewName');
    const oldTagEl = document.getElementById('fePromoOldTag');
    const newTagEl = document.getElementById('fePromoNewTag');
    const gainsRow = document.getElementById('fePromoGainsRow');
    const noteEl = document.getElementById('fePromoStatusNote');

    const modeTitle = isReclass
      ? (isPreview ? 'Reclass Preview' : 'Second Seal Reclass!')
      : (isPreview ? 'Promotion Preview' : 'Class Promotion!');
    if (titleEl) titleEl.textContent = `${hero?.name || 'Hero'} · ${modeTitle}`;
    if (bannerEl) {
      bannerEl.textContent = isReclass ? 'RECLASSING SEAL...' : 'AWAKENING CLASS...';
      bannerEl.classList.remove('transformed');
    }
    if (oldNameEl) oldNameEl.textContent = oldCls?.name || '';
    if (newNameEl) {
      newNameEl.textContent = '???';
      newNameEl.classList.remove('revealed');
    }
    if (oldTagEl) oldTagEl.textContent = `T${oldCls?.tier || 1}`;
    if (newTagEl) newTagEl.textContent = `T${newCls?.tier || 2}`;
    if (noteEl) noteEl.textContent = isReclass ? 'กำลังเปลี่ยนสายอาชีพด้วย Second Seal...' : 'กำลังปลุกพลังแห่งแสง...';

    const gainEntries = [
      ['HP', gains?.hp ?? 0],
      ['ATK', gains?.atk ?? 0],
      ['SKL', gains?.skl ?? 0],
      ['SPD', gains?.spd ?? 0],
      ['DEF', gains?.def ?? 0],
      ['RES', gains?.res ?? 0],
    ];
    if (gainsRow) {
      gainsRow.innerHTML = gainEntries.map(([lbl, val], idx) => `
        <div class="fe-promo-gain-cell" data-pgain="${idx}">
          <span>${lbl}</span><b>${val >= 0 ? `+${val}` : val}</b>
        </div>
      `).join('');
    }

    pb.classList.add('show');
    window.FEEngine?.playPromotionTheater?.(cv, {
      oldClassId: oldCls?.id,
      newClassId: newCls?.id,
      variantIdx,
      mode,
      onTransformed() {
        if (bannerEl) {
          bannerEl.textContent = `${newCls?.name || (isReclass ? 'RECLASSED' : 'PROMOTED')}!`;
          bannerEl.classList.add('transformed');
        }
        if (newNameEl) {
          newNameEl.textContent = newCls?.name || '';
          newNameEl.classList.add('revealed');
        }
        if (noteEl) noteEl.textContent = `เปลี่ยนสายเป็น ${newCls?.name || ''} สำเร็จ! กำลังแสดงท่วงท่าใหม่...`;
      },
      onDone() {
        if (noteEl) noteEl.textContent = `${hero?.name || 'Hero'} พร้อมรบในฐานะ ${newCls?.name || ''} แล้ว!`;
        const cells = gainsRow ? gainsRow.querySelectorAll('.fe-promo-gain-cell') : [];
        cells.forEach((cell, idx) => {
          const t = setTimeout(() => {
            if (!pb.classList.contains('show')) return;
            cell.classList.add('is-up');
            if (window.FEAudio) window.FEAudio.play('statUp', idx);
          }, 120 + idx * 140);
          promoTimers.push(t);
        });
      },
    });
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
    if (bBadge) bBadge.textContent = biome?.name || 'Jehanna Dunes';
    const gText = document.getElementById('feGoldText');
    if (gText) gText.textContent = `${state.gold}G`;
    const cBadge = document.getElementById('feComboBadge');
    if (cBadge) {
      if ((state.combo || 0) >= 2) {
        cBadge.style.display = 'inline-flex';
        cBadge.textContent = `Streak x${state.combo}`;
      } else {
        cBadge.style.display = 'none';
      }
    }
    const bgmBtn = document.getElementById('feBgmBtn');
    const bgmIcon = document.getElementById('feBgmIcon');
    const bgmTrackBtn = document.getElementById('feBgmTrackBtn');
    if (bgmBtn && window.FEAudio) {
      const bgmOn = window.FEAudio.isBgmEnabled();
      bgmBtn.classList.toggle('is-off', !bgmOn);
      if (bgmIcon) bgmIcon.src = bgmOn ? 'assets/fe/ui/icons/bgm_on.png' : 'assets/fe/ui/icons/bgm_off.png';
      if (bgmTrackBtn) {
        const mode = window.FEAudio.getBgmMode();
        bgmTrackBtn.textContent = mode.toUpperCase();
        bgmTrackBtn.title = `เพลงปัจจุบัน: ${window.FEAudio.getCurrentTrackTitle()} (แตะเพื่อสลับเพลง)`;
        bgmTrackBtn.classList.toggle('is-off', !bgmOn);
      }
    }
    const muteBtn = document.getElementById('feMuteBtn');
    const sfxIcon = document.getElementById('feSfxIcon');
    if (muteBtn && window.FEAudio) {
      const muted = window.FEAudio.isMuted();
      muteBtn.classList.toggle('is-off', muted);
      if (sfxIcon) sfxIcon.src = muted ? 'assets/fe/ui/icons/sfx_off.png' : 'assets/fe/ui/icons/sfx_on.png';
    }
    if (!activeModal && window.FEAudio?.setContext) {
      const isBoss = !!(enemy && (enemy.isBoss || enemy.isEpicBoss));
      window.FEAudio.setContext(isBoss ? 'boss' : 'battle');
    }

    document.getElementById('fePlayerName').textContent = hero?.name || unit.id;
    document.getElementById('fePlayerLv').textContent = `LV${unit.lv}`;
    if (enemy) {
      const isAnyBoss = !!(enemy.isBoss || enemy.isEpicBoss);
      const bossTag = document.getElementById('feEnemyBossTag');
      if (bossTag) {
        bossTag.style.display = isAnyBoss ? 'inline-block' : 'none';
        bossTag.textContent = enemy.isEpicBoss ? 'EPIC' : 'BOSS';
      }
      document.getElementById('feEnemyName').textContent = enemy.name;
      document.getElementById('feEnemyLv').textContent = `LV${enemy.lv}`;
      document.getElementById('feEnemyRibbon')?.classList.toggle('is-boss', isAnyBoss);
    }

    const fc = window.FECombat.getBattleForecast(catalog, unit, enemy, state.combo || 0);
    document.getElementById('fePlayerHit').textContent = fc.pHit;
    document.getElementById('fePlayerDmg').textContent = fc.pDmg;
    document.getElementById('fePlayerCrt').textContent = fc.pCrit;
    const pWepLabel = `${fc.pWeapon.name}${fc.pWeapon.rank ? ` (${fc.pWeapon.rank})` : ''}`;
    document.getElementById('fePlayerWeaponName').textContent = pWepLabel;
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

    const effBar = document.getElementById('feBattleEffTags');
    if (effBar) {
      if (fc.activeTags?.length) {
        effBar.style.display = 'flex';
        effBar.innerHTML = fc.activeTags.map((tg) => `<span class="fe-eff-pill ${/x2/.test(tg) ? 'is-effective' : ''}">${esc(tg)}</span>`).join('');
      } else {
        effBar.style.display = 'none';
        effBar.innerHTML = '';
      }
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

    setHpBarState('Player', unit.hp, unit.stats.hp, false);
    if (enemy) {
      setHpBarState('Enemy', enemy.hp, enemy.maxHp, !!(enemy.isBoss || enemy.isEpicBoss));
    }
    updateExpBar(unit);

    const selPort = document.getElementById('feSelectorPort');
    const selLbl = document.getElementById('feSelectorLabel');
    if (selPort) selPort.src = resolveImg(hero?.portrait) || '';
    if (selLbl) selLbl.textContent = `${hero?.name || unit.id} · ${uCls?.name || ''} (${state.activeParty.length}/5)`;

    const skStrip = document.getElementById('feQuickSkills');
    if (skStrip && window.FECombat?.getUnitSkillIds) {
      const skIds = window.FECombat.getUnitSkillIds(catalog, unit);
      skStrip.innerHTML = skIds.map((sid) => {
        const s = catalog.skills?.[sid];
        if (!s) return '';
        return s.icon
          ? `<img class="fe-wicon-mini fe-pixel" src="${s.icon}" alt="${esc(s.name)}" title="${esc(s.name)}: ${esc(s.desc)}">`
          : `<span class="fe-skill-chip-mini" title="${esc(s.name)}">${esc(s.name)}</span>`;
      }).join('');
    }

    const revBtn = document.getElementById('feReviveQuickBtn');
    if (revBtn && window.FEProgression?.computeReviveAllCost) {
      const koUnits = state.units.filter((u) => u.retreated || u.hp <= 0);
      if (koUnits.length > 0) {
        const revCost = window.FEProgression.computeReviveAllCost(catalog, koUnits);
        revBtn.style.display = 'inline-flex';
        revBtn.innerHTML = `<img class="fe-btn-icon fe-pixel" src="assets/fe/ui/icons/gold.png" alt=""><span>ชุบชีวิต (${koUnits.length}) · ${revCost.toLocaleString()}G</span>`;
      } else {
        revBtn.style.display = 'none';
      }
    }

    const eq = window.FECombat.getEquippedWeapon(catalog, unit);
    const invEl = document.getElementById('feInvStrip');
    if (invEl) {
      invEl.innerHTML = unit.inv.map((slot, idx) => {
        const def = catalog.items.find((i) => i.id === slot.id);
        if (!def) return '';
        const isEq = eq && eq.slotIndex === idx;
        const cond = def.kind === 'weapon' ? window.FECombat.checkWeaponConditions(catalog, unit, def) : { usable: true, reasons: [] };
        const usesStr = formatUses(def, slot.uses);
        const iconHtml = def.icon ? `<img class="fe-wicon-mini fe-pixel" src="${def.icon}" alt="">` : '';
        const rankTag = def.kind === 'weapon' ? `<span class="fe-inv-rank">${esc(def.rank)}</span>` : '';
        const condTip = !cond.usable ? ` (ใช้งานไม่ได้: ${cond.reasons.join(', ')})` : (def.effectDesc ? ` · ${def.effectDesc}` : '');
        return `<button type="button" class="fe-inv-btn ${isEq ? 'equipped' : ''} ${!cond.usable ? 'unusable' : ''}" onclick="window.FEUI.quickUseOrEquip(${idx})" title="${esc(def.name + condTip)}">
          ${iconHtml}<span>${esc(def.name.split(' ')[0])}</span>${rankTag}<span class="fe-inv-uses">${usesStr}</span>
        </button>`;
      }).join('');
    }

    window.FEEngine.setScene({
      biome,
      playerClassId: unit.classId,
      playerVariantIdx: unit.variantIdx || 0,
      playerWeaponType: fc?.pWeapon?.type || null,
      enemyClassId: enemy?.classId,
      enemyVariantIdx: enemy?.variantIdx || 0,
      enemyWeaponType: enemy?.weaponType || null,
      enemyEntranceType: enemy?.entranceType,
      playerHpRatio: unit.hp / unit.stats.hp,
      enemyHpRatio: enemy ? enemy.hp / enemy.maxHp : 1,
    });
  }

  function openModal(name, extra) {
    ensureArenaDOM();
    activeModal = name;
    if (window.FEAudio) {
      window.FEAudio.play('openMenu');
      if (window.FEAudio.setContext) {
        window.FEAudio.setContext(name === 'shop' ? 'shop' : 'map');
      }
    }
    if (name === 'status' && extra) statusUnitId = extra;
    if (name === 'barracks') {
      const st = ctxRef?.getState();
      if (st) {
        const curIdx = ctxRef.catalog.heroes.findIndex((h) => h.id === st.activeUnitId);
        if (curIdx >= 0) podiumIndex = curIdx;
      }
      podiumShowAttack = false;
    }
    renderModalContent();
    const bodyEl = document.getElementById('feModalBody');
    if (bodyEl) bodyEl.scrollTop = 0;
    document.getElementById('feModalBackdrop')?.classList.add('show');
  }

  function closeModal() {
    activeModal = null;
    vaultInspectId = null;
    window.FEEngine?.clearIdleCanvases?.();
    document.getElementById('feModalBackdrop')?.classList.remove('show');
    if (window.FEAudio) {
      window.FEAudio.play('cancel');
      const enemy = ctxRef?.getState?.()?.currentEnemy;
      if (window.FEAudio.setContext) {
        window.FEAudio.setContext(enemy && (enemy.isBoss || enemy.isEpicBoss) ? 'boss' : 'battle');
      }
    }
  }

  function getCategoryTabIcon(catalog, wtype) {
    const map = {
      sword: 'iron_sword', lance: 'iron_lance', axe: 'iron_axe', bow: 'iron_bow',
      anima: 'fire', light: 'lightning', dark: 'flux', item: 'vulnerary', secret: 'master_seal',
    };
    const item = catalog.items.find((i) => i.id === map[wtype]);
    return item?.icon || '';
  }

  function getFilteredStoryHeroes(catalog, state) {
    const q = dexSearch.trim().toLowerCase();
    return catalog.heroes
      .map((hero, idx) => {
        const unit = state.units.find((u) => u.id === hero.id);
        const cls = catalog.classes[unit ? unit.classId : hero.classId];
        return { hero, idx, unit, cls };
      })
      .filter(({ hero, unit, cls }) => {
        const inParty = unit && state.activeParty.includes(unit.id);
        if (dexFilter === 'party' && !inParty) return false;
        if (dexFilter === 'unlocked' && !unit) return false;
        if (dexFilter === 'locked' && unit) return false;
        if (dexWeapon !== 'all' && !(cls?.weaponTypes || []).includes(dexWeapon)) return false;
        if (q && !`${hero.name} ${hero.title} ${cls?.name || ''}`.toLowerCase().includes(q)) return false;
        return true;
      });
  }

  function renderPodiumCarousel(catalog, state, list) {
    if (!list.length) {
      return `<div class="fe-podium-empty">ไม่พบตัวละครตามเงื่อนไขที่เลือก</div>`;
    }
    podiumIndex = ((podiumIndex % list.length) + list.length) % list.length;

    const offsets = list.length >= 5 ? [-2, -1, 0, 1, 2] : (list.length >= 3 ? [-1, 0, 1] : [0]);
    const cardsHtml = offsets.map((pos) => {
      const targetIdx = ((podiumIndex + pos) % list.length + list.length) % list.length;
      const item = list[targetIdx];
      const isCenter = pos === 0;
      const isLocked = !item.unit;
      const cls = item.cls;
      const inParty = item.unit && state.activeParty.includes(item.unit.id);
      const isActive = item.unit && state.activeUnitId === item.unit.id;

      let artHtml = '';
      if (isCenter) {
        if (podiumShowAttack && cls?.previewGif) {
          artHtml = `<img class="fe-podium-gif fe-pixel" src="${resolveImg(cls.previewGif)}" alt="${esc(item.hero.name)}">`;
        } else {
          artHtml = `<canvas class="fe-podium-canvas fe-pixel" width="136" height="106" data-podium-idle="${esc(cls?.id || '')}" data-move-type="${esc(cls?.moveType || 'infantry')}"></canvas>`;
        }
      } else {
        artHtml = cls?.idleImg
          ? `<img class="fe-podium-side-img fe-pixel" src="${resolveImg(cls.idleImg)}" alt="${esc(item.hero.name)}">`
          : '';
      }

      return `
        <button type="button"
          class="fe-podium-card ${isLocked ? 'locked' : ''} ${isActive ? 'is-active' : ''}"
          data-position="${pos}"
          onclick="window.FEUI.stepPodiumTo(${targetIdx})"
          aria-label="${esc(item.hero.name)} (${esc(cls?.name || '')})">
          <div class="fe-podium-beam"></div>
          <div class="fe-podium-disc"></div>
          <div class="fe-podium-sprite-slot">${artHtml}</div>
          <span class="fe-podium-mini-name">${esc(item.hero.name)}</span>
          ${isCenter && (isActive || inParty) ? `<span class="fe-podium-status-tag ${isActive ? 'active' : ''}">${isActive ? 'ลงสนามอยู่' : 'ทีมหลัก'}</span>` : ''}
        </button>
      `;
    }).join('');

    const cur = list[podiumIndex];
    const curUnit = cur.unit;
    const curCls = cur.cls;
    const curHero = cur.hero;
    const inParty = curUnit && state.activeParty.includes(curUnit.id);
    const isActive = curUnit && state.activeUnitId === curUnit.id;
    const canDeploy = curUnit && !curUnit.retreated && curUnit.hp > 0;
    const isKo = curUnit && (curUnit.retreated || curUnit.hp <= 0);
    const revCost = isKo ? window.FEProgression.computeReviveCost(catalog, curUnit) : 0;
    const caps = window.FEProgression.getStatCaps(catalog, curCls);
    const sk = catalog.skills?.[curCls?.skill];
    const numStr = `#${String(cur.idx + 1).padStart(3, '0')}`;
    const stats = curUnit ? curUnit.stats : (curCls?.base || {});
    const fmtPStat = (k, label) => {
      const v = stats[k] || 0;
      const capped = curUnit && v >= (caps[k] || 99);
      return `<div class="fe-pstat"><span>${label}</span><b class="${capped ? 'fe-stat-capped' : ''}" title="${capped ? `เต็มเพดานคลาส (${caps[k]})` : `เพดานคลาส: ${caps[k]}`}">${k === 'hp' && curUnit ? `${curUnit.hp}/${v}` : v}</b></div>`;
    };

    return `
      <div class="fe-podium-stage" id="fePodiumStage">
        <button type="button" class="fe-podium-nav" onclick="window.FEUI.shiftPodium(-1)" aria-label="ตัวละครก่อนหน้า">‹</button>
        <div class="fe-podium-carousel">${cardsHtml}</div>
        <button type="button" class="fe-podium-nav" onclick="window.FEUI.shiftPodium(1)" aria-label="ตัวละครถัดไป">›</button>
      </div>

      <div class="fe-podium-spotlight-meta">
        <div class="fe-podium-spotlight-head">
          <div class="fe-podium-port-wrap">
            ${curHero.portrait ? `<img class="fe-pixel ${curUnit ? '' : 'locked'}" src="${resolveImg(curHero.portrait)}" alt="${esc(curHero.name)}">` : ''}
          </div>
          <div class="fe-podium-identity">
            <div class="fe-podium-kicker">
              <span class="fe-mono">${numStr}</span>
              <span class="fe-class-pill">${esc(curCls?.name || '')} · Tier ${curCls?.tier || 1}</span>
              <span class="fe-wtype-pill">${(curCls?.weaponTypes || []).map((w) => w.toUpperCase()).join(' / ')}</span>
            </div>
            <div class="fe-podium-hero-name">${esc(curHero.name)} <span class="fe-podium-hero-title">— ${esc(curHero.title)}</span></div>
            <div class="fe-podium-bio">${esc(curHero.bio)}</div>
          </div>
          <div class="fe-podium-anim-toggle">
            <button type="button" class="fe-btn-sm sec" onclick="window.FEUI.togglePodiumAttack()">${podiumShowAttack ? 'ดู Idle' : 'ดูท่าโจมตี'}</button>
          </div>
        </div>

        <div class="fe-podium-stats-bar">
          <div class="fe-pstat"><span>LV</span><b>${curUnit ? curUnit.lv : 1}</b></div>
          ${fmtPStat('hp', 'HP')}
          ${fmtPStat('atk', 'ATK')}
          ${fmtPStat('skl', 'SKL')}
          ${fmtPStat('spd', 'SPD')}
          ${fmtPStat('def', 'DEF')}
          ${fmtPStat('res', 'RES')}
          <div class="fe-pstat skill"><span>SKILL</span><b>${esc(sk?.name || '-')}</b></div>
        </div>

        <div class="fe-podium-actions">
          ${curUnit ? `
            ${isKo ? `
              <button type="button" class="fe-revive-pill" onclick="window.FEUI.reviveHero('${curUnit.id}')">
                <img class="fe-btn-icon fe-pixel" src="assets/fe/ui/icons/gold.png" alt="">
                <span>ชุบชีวิต (${revCost.toLocaleString()}G)</span>
              </button>
            ` : `
              <button type="button" class="fe-btn-sm green" ${(!canDeploy || isActive) ? 'disabled' : ''} onclick="window.FEUI.deployHero('${curUnit.id}')">
                ${isActive ? 'ลงสนามอยู่แล้ว' : 'ส่งลงสนาม'}
              </button>
            `}
            <button type="button" class="fe-btn-sm ${inParty ? 'gold' : 'sec'}" onclick="window.FEUI.togglePartyMember('${curUnit.id}')">
              ${inParty ? 'อยู่ในทีมหลัก (5 คน)' : '+ ใส่ทีมหลัก'}
            </button>
            <button type="button" class="fe-btn-sm sec" onclick="window.FEUI.openStatus('${curUnit.id}')">ข้อมูลละเอียด / เปลี่ยนคลาส</button>
          ` : `
            <div class="fe-locked-notice">ยังไม่ปลดล็อก — เอาชนะ Boss ประจำ Chapter เพื่อชวนเข้าทีม</div>
          `}
          <span class="fe-podium-counter">${podiumIndex + 1} / ${list.length}</span>
        </div>
      </div>
    `;
  }

  function bindPodiumGestures() {
    const stage = document.getElementById('fePodiumStage');
    if (!stage) return;
    let startX = null;
    stage.ontouchstart = (e) => {
      startX = e.touches?.[0]?.clientX ?? null;
    };
    stage.ontouchend = (e) => {
      if (startX === null) return;
      const endX = e.changedTouches?.[0]?.clientX ?? startX;
      const dx = endX - startX;
      startX = null;
      if (Math.abs(dx) > 36) {
        window.FEUI.shiftPodium(dx < 0 ? 1 : -1);
      }
    };
  }

  function renderModalContent() {
    if (!activeModal || !ctxRef) return;
    window.FEEngine?.clearIdleCanvases?.();
    const titleEl = document.getElementById('feModalTitle');
    const bodyEl = document.getElementById('feModalBody');
    const state = ctxRef.getState();
    const { catalog } = ctxRef;

    // ─── 1. HERO COMPENDIUM (Glowing Podium Carousel Default + Grid + Vault 2,030) ───
    if (activeModal === 'barracks') {
      const fullRepo = window.FE_FULL_REPO;
      const totalVault = fullRepo?.entries?.length || 0;
      const syncSt = window.FECloud.getSyncStatus();
      const syncLabel = syncSt === 'synced' ? 'Cloud Synced' : syncSt === 'syncing' ? 'Syncing' : 'Local Save';

      titleEl.innerHTML = `<img class="fe-btn-icon fe-pixel" src="assets/fe/ui/icons/heroes.png" alt=""><span>Hero Compendium</span><span class="fe-title-meta">ปลดล็อก ${state.units.length}/${catalog.heroes.length} คลาสไม่ซ้ำ · Vault ${totalVault} · ${syncLabel}</span>`;

      if (vaultInspectId && fullRepo) {
        const entry = fullRepo.entries.find((e) => e.id === vaultInspectId);
        if (entry) {
          const catName = fullRepo.categories?.[entry.c] || '';
          const variant = entry.v[vaultInspectVar] || entry.v[0];
          const gifUrl = resolveImg(variant?.[1] || '');
          const idleUrl = variant?.[2] || variant?.[1] || '';
          const portUrl = resolveImg(entry.p);
          const ownedUnit = state.units.find((u) => u.id === entry.id);

          bodyEl.innerHTML = `
            <div class="fe-tabs" style="align-items:center;">
              <button type="button" class="fe-btn-sm sec" onclick="window.FEUI.closeVaultInspect()">← กลับคลัง Vault (${totalVault})</button>
              <div style="margin-left:auto;display:flex;gap:6px;">
                <button type="button" class="fe-btn-sm gold" onclick="window.FEUI.recruitVault('${entry.id}')">${ownedUnit ? 'อัปเดตรูปแบบอาวุธ & ส่งลงสนาม' : (sandboxFree ? 'รับฟรี & ส่งลงสนาม' : 'Recruit (400G) & ส่งลงสนาม')}</button>
              </div>
            </div>
            <div class="fe-gba-status-shell">
              <div class="fe-status-left">
                <div class="fe-status-port-frame"><img class="fe-pixel" src="${portUrl}" alt=""></div>
                <div class="fe-status-name-banner">${esc(entry.n)}</div>
                <div class="fe-status-lvhp"><span>Tier ${entry.t}</span><span>${entry.w.join('/').toUpperCase()}</span></div>
                <div class="fe-pedestal-box" style="width:155px;height:100px;">
                  ${statusShowAttack ? `<img class="fe-pixel" style="max-width:140px;max-height:92px;object-fit:contain;" src="${gifUrl}" alt="">` : `<canvas id="feVaultSpotCanvas" class="fe-pixel" style="max-width:110px;max-height:85px;object-fit:contain;"></canvas>`}
                </div>
                <button type="button" class="fe-btn-sm sec" onclick="window.FEUI.toggleStatusPreview()">${statusShowAttack ? 'ดูท่ายืนนิ่ง' : 'ดูท่าโจมตี'}</button>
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
                  <div style="font-size:12px;font-weight:700;color:#fde68a;margin-bottom:5px;">เลือกรูปแบบอาวุธ (${entry.v.length} รูปแบบ):</div>
                  <div style="display:flex;gap:5px;flex-wrap:wrap;">
                    ${entry.v.map((vr, i) => `<button type="button" class="fe-tab-btn ${i === vaultInspectVar ? 'active' : ''}" onclick="window.FEUI.setVaultVar(${i})">${esc(vr[0])}</button>`).join('')}
                  </div>
                </div>
              </div>
            </div>
          `;
          if (!statusShowAttack && idleUrl && window.FEEngine?.renderChromaThumb) {
            const sc = document.getElementById('feVaultSpotCanvas');
            if (sc) window.FEEngine.renderChromaThumb(sc, idleUrl);
          }
          return;
        }
      }

      const koUnits = state.units.filter((u) => u.retreated || u.hp <= 0);
      const koAllCost = koUnits.length ? window.FEProgression.computeReviveAllCost(catalog, koUnits) : 0;
      let html = `
        <div class="fe-tabs" style="align-items:center;">
          <button type="button" class="fe-tab-btn ${dexMode === 'story' ? 'active' : ''}" onclick="window.FEUI.setDexMode('story')">Story Roster (${catalog.heroes.length} คลาสไม่ซ้ำ)</button>
          <button type="button" class="fe-tab-btn ${dexMode === 'vault' ? 'active' : ''}" onclick="window.FEUI.setDexMode('vault')">Vault ทั้งหมด (${totalVault})</button>
          <div style="margin-left:auto;display:flex;gap:6px;flex-wrap:wrap;align-items:center;">
            ${koUnits.length ? `<button type="button" class="fe-revive-pill" onclick="window.FEUI.reviveAllKo()"><img class="fe-btn-icon fe-pixel" src="assets/fe/ui/icons/gold.png" alt=""><span>ชุบทั้งหมด (${koUnits.length} · ${koAllCost.toLocaleString()}G)</span></button>` : ''}
            ${dexMode === 'story' ? `
              <button type="button" class="fe-btn-sm ${dexView === 'podium' ? 'gold' : 'sec'}" onclick="window.FEUI.setDexView('podium')">Podium</button>
              <button type="button" class="fe-btn-sm ${dexView === 'grid' ? 'gold' : 'sec'}" onclick="window.FEUI.setDexView('grid')">Grid</button>
            ` : `
              <button type="button" class="fe-btn-sm ${sandboxFree ? 'green' : 'sec'}" onclick="window.FEUI.toggleSandbox()">${sandboxFree ? 'Free Sandbox: ON' : 'Recruit 400G'}</button>
            `}
            <button type="button" class="fe-btn-sm sec" onclick="window.FEUI.exportSave()">Export</button>
            <button type="button" class="fe-btn-sm sec" onclick="window.FEUI.importSave()">Import</button>
          </div>
        </div>
      `;

      if (dexMode === 'story') {
        const list = getFilteredStoryHeroes(catalog, state);
        html += `
          <div class="fe-dex-filters">
            <div class="fe-tabs" style="margin:0;">
              <button type="button" class="fe-tab-btn ${dexFilter === 'all' ? 'active' : ''}" onclick="window.FEUI.setDexFilter('all')">ทั้งหมด</button>
              <button type="button" class="fe-tab-btn ${dexFilter === 'party' ? 'active' : ''}" onclick="window.FEUI.setDexFilter('party')">ในทีม (${state.activeParty.length}/5)</button>
              <button type="button" class="fe-tab-btn ${dexFilter === 'unlocked' ? 'active' : ''}" onclick="window.FEUI.setDexFilter('unlocked')">ปลดล็อก</button>
              <button type="button" class="fe-tab-btn ${dexFilter === 'locked' ? 'active' : ''}" onclick="window.FEUI.setDexFilter('locked')">ยังไม่ปลดล็อก</button>
            </div>
            <div class="fe-dex-filter-fields">
              <input type="text" placeholder="ค้นหาชื่อหรือคลาส" value="${esc(dexSearch)}" oninput="window.FEUI.setDexSearch(this.value)">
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
        `;

        if (dexView === 'podium') {
          html += renderPodiumCarousel(catalog, state, list);
        } else {
          html += `<div class="fe-dex-grid">`;
          list.forEach(({ hero, idx, unit, cls }) => {
            const inParty = unit && state.activeParty.includes(unit.id);
            const isActive = unit && unit.id === state.activeUnitId;
            const idleSrc = cls?.idleImg || '';
            const portSrc = hero.portrait || '';
            const numStr = `#${String(idx + 1).padStart(3, '0')}`;
            const pillHtml = isActive ? `<span class="fe-dex-pill active">ลงสนามอยู่</span>` : (inParty ? `<span class="fe-dex-pill">ทีมหลัก</span>` : '');

            if (!unit) {
              html += `<div class="fe-dex-card locked" onclick="window.FEUI.openPodiumAt(${idx})">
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
        }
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
              <input type="text" style="flex:1;min-width:140px;" placeholder="ค้นหาคลาสหรือผู้สร้าง (เช่น Ike, Camilla, Saber)" value="${esc(dexSearch)}" oninput="window.FEUI.setDexSearch(this.value)">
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
            <span>พบ <b style="color:#fde68a;">${filtered.length}</b> รูปแบบ (หน้า ${dexPage}/${maxPage})</span>
            <div style="display:flex;gap:5px;">
              <button type="button" class="fe-btn-sm sec" ${dexPage <= 1 ? 'disabled' : ''} onclick="window.FEUI.setDexPage(${dexPage - 1})">‹ ก่อนหน้า</button>
              <button type="button" class="fe-btn-sm sec" ${dexPage >= maxPage ? 'disabled' : ''} onclick="window.FEUI.setDexPage(${dexPage + 1})">ถัดไป ›</button>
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

      if (dexMode === 'story' && dexView === 'podium') {
        bindPodiumGestures();
        bodyEl.querySelectorAll('canvas[data-podium-idle]').forEach((cv) => {
          const cid = cv.getAttribute('data-podium-idle');
          const mt = cv.getAttribute('data-move-type');
          if (cid) window.FEEngine?.registerIdleCanvas?.(cv, cid, mt);
        });
      } else if (dexMode === 'vault' && window.FEEngine?.renderChromaThumb) {
        bodyEl.querySelectorAll('canvas[data-vault-thumb]').forEach((cv) => {
          window.FEEngine.renderChromaThumb(cv, cv.getAttribute('data-vault-thumb'));
        });
      }
      return;
    }

    // ─── 2. 3-PAGE STATUS SCREEN ───
    if (activeModal === 'status') {
      const unit = state.units.find((u) => u.id === statusUnitId) || state.units[0];
      statusUnitId = unit.id;
      const resolved = window.FEProgression.resolveCatalogHeroAndClass(catalog, unit);
      const hero = resolved.hero;
      const cls = resolved.cls;
      const inParty = state.activeParty.includes(unit.id);
      const isActive = state.activeUnitId === unit.id;
      const canDeploy = !unit.retreated && unit.hp > 0;
      const isUnitKo = unit.retreated || unit.hp <= 0;
      const revCost = isUnitKo ? window.FEProgression.computeReviveCost(catalog, unit) : 0;
      const caps = window.FEProgression.getStatCaps(catalog, cls);
      const eq = window.FECombat.getEquippedWeapon(catalog, unit);
      const fc = window.FECombat.getBattleForecast(catalog, unit, state.currentEnemy, state.combo || 0);
      const gifSrc = cls?.previewGif ? resolveImg(cls.previewGif) : '';
      const portSrc = resolveImg(hero?.portrait);

      titleEl.innerHTML = `<span>${esc(hero.name)} — ${esc(hero.title)}</span>`;

      const pageTitles = { 1: 'Personal Data & Skills', 2: 'Items, Conditions & Effects', 3: 'Proficiency, Promote & Reclass' };
      const getSkillProcLabel = (sk) => {
        if (!sk) return '';
        if (sk.proc === 'passive') return 'Passive';
        if (sk.proc === 'skl') return `${unit.stats.skl || 0}%`;
        if (sk.proc === 'skl_half') return `${Math.max(8, Math.floor((unit.stats.skl || 0) * 0.6))}%`;
        if (sk.proc === 'skl_quarter') return `${Math.max(5, Math.floor((unit.stats.skl || 0) * 0.35))}%`;
        if (sk.proc === 'def') return `${unit.stats.def || 0}%`;
        if (sk.proc === 'spd') return `${unit.stats.spd || 0}%`;
        if (sk.proc === 'lck') return `${Math.max(12, (unit.stats.lck || 0) * 2)}%`;
        return '';
      };
      const formatEffPills = (def) => {
        if (!def) return '';
        const pills = [];
        const effLbls = window.FECombat?.EFF_LABELS || { dragon: 'มังกร', undead: 'Undead', armor: 'เกราะหนัก', cavalry: 'ม้า', flying: 'บิน' };
        if (Array.isArray(def.effective) && def.effective.length) {
          pills.push(`<span class="fe-cond-pill eff">⚡ x2 ${esc(def.effective.map((e) => effLbls[e] || e).join('/'))}</span>`);
        }
        if (def.traits?.includes('reaver')) pills.push(`<span class="fe-cond-pill sp">🔄 กลับสามเหลี่ยม</span>`);
        if (def.traits?.includes('magic')) pills.push(`<span class="fe-cond-pill sp">✨ ตีเวท RES</span>`);
        if (def.traits?.includes('brave')) pills.push(`<span class="fe-cond-pill sp">⚔️ ตี 2 รอบ</span>`);
        if (def.traits?.includes('drain')) pills.push(`<span class="fe-cond-pill sp">🩸 ดูดเลือด</span>`);
        if (def.traits?.includes('pierceRes')) pills.push(`<span class="fe-cond-pill sp">💥 เจาะ RES</span>`);
        if (def.traits?.includes('devil')) pills.push(`<span class="fe-cond-pill warn">☠️ เสี่ยงสะท้อน</span>`);
        if (def.crit >= 25) pills.push(`<span class="fe-cond-pill sp">🎯 Crit +${def.crit}</span>`);
        if (def.statBonus && Object.keys(def.statBonus).length) {
          const sbTxt = Object.entries(def.statBonus).map(([k, v]) => `${k.toUpperCase()}+${v}`).join(' ');
          pills.push(`<span class="fe-cond-pill ok">${esc(sbTxt)}</span>`);
        }
        return pills.join('');
      };
      let rightContent = `
        <div class="fe-status-page-head">
          <span class="fe-page-title">${pageTitles[statusPage]}</span>
          <div class="fe-page-arrows">
            <button type="button" class="fe-arrow-btn" onclick="window.FEUI.prevStatusPage()">◄</button>
            <span class="fe-mono" style="font-weight:700;color:#fde68a;">${statusPage}/3</span>
            <button type="button" class="fe-arrow-btn" onclick="window.FEUI.nextStatusPage()">►</button>
          </div>
        </div>
      `;

      if (statusPage === 1) {
        window.FEProgression.ensureUnitSkills?.(catalog, unit);
        const equippedIds = unit.equippedSkills || (cls?.skill ? [cls.skill] : []);
        const learnedIds = unit.learnedSkills || equippedIds;
        const sCell = (lbl, k) => {
          const val = unit.stats[k] || 0;
          const cap = caps[k] || 30;
          const isCap = val >= cap;
          return `<div class="fe-gba-stat-item"><span class="lbl">${lbl}</span><span class="val ${isCap ? 'fe-stat-capped' : ''}">${val}<small style="opacity:0.6;font-size:0.78em;">/${cap}</small></span></div>`;
        };
        rightContent += `
          <div class="fe-gba-stat-grid">
            ${sCell('Str', 'atk')}
            <div class="fe-gba-stat-item"><span class="lbl">Kills</span><span class="val">${unit.kills}</span></div>
            ${sCell('Mag', 'atk')}
            <div class="fe-gba-stat-item"><span class="lbl">Wins</span><span class="val">${unit.wins}</span></div>
            ${sCell('Skill', 'skl')}
            <div class="fe-gba-stat-item"><span class="lbl">Tier</span><span class="val">${cls.tier}</span></div>
            ${sCell('Spd', 'spd')}
            <div class="fe-gba-stat-item"><span class="lbl">Join</span><span class="val">Ch.${unit.chapterRecruited}</span></div>
            ${sCell('Luck', 'lck')}
            <div class="fe-gba-stat-item"><span class="lbl">Cond</span><span class="val" style="${unit.retreated ? 'color:#f87171;' : ''}">${unit.retreated ? 'KO' : 'Ready'}</span></div>
            ${sCell('Def', 'def')}
            <div class="fe-gba-stat-item"><span class="lbl">Res</span><span class="val ${unit.stats.res >= caps.res ? 'fe-stat-capped' : ''}">${unit.stats.res}<small style="opacity:0.6;font-size:0.78em;">/${caps.res}</small></span></div>
            ${sCell('HP', 'hp')}
            <div class="fe-gba-stat-item"><span class="lbl">EXP</span><span class="val">${unit.exp}/100</span></div>
          </div>
          <div style="font-size:11px;color:#94a3b8;">ค่าพลัง <span class="fe-stat-capped" style="font-weight:700;">สีเขียว</span> = เต็มเพดานคลาส · อาวุธถนัด: <b style="color:#fde68a;">${(cls.weaponTypes || []).map((wt) => `${wt.toUpperCase()}(${window.FECombat.rankFromWexp(unit.wexp?.[wt] || 0)})`).join(', ')}</b></div>
          <div class="fe-skill-manager">
            <div style="display:flex;align-items:center;justify-content:space-between;gap:6px;margin-bottom:5px;">
              <span style="font-size:12px;font-weight:700;color:#fde68a;">Equipped Skills (${equippedIds.length}/4) — คลิกเพื่อเลือก/สลับ</span>
              <span style="font-size:10.5px;color:#93c5fd;">Reclass / Promote เพื่อเรียนสกิลเพิ่ม</span>
            </div>
            <div class="fe-skill-list">
              ${learnedIds.map((sid) => {
                const s = catalog.skills?.[sid];
                if (!s) return '';
                const isEq = equippedIds.includes(sid);
                const procTxt = getSkillProcLabel(s);
                return `<button type="button" class="fe-skill-pick-btn ${isEq ? 'equipped' : ''}" onclick="window.FEUI.toggleSkill('${unit.id}', '${sid}')">
                  ${s.icon ? `<img class="fe-wicon-mini fe-pixel" src="${s.icon}" alt="">` : ''}
                  <div style="text-align:left;min-width:0;flex:1;">
                    <div style="display:flex;align-items:center;gap:5px;flex-wrap:wrap;">
                      <b style="color:${isEq ? '#fde68a' : '#e2e8f0'};font-size:12px;">${esc(s.name)}</b>
                      <span class="fe-mono" style="font-size:10px;color:#7dd3fc;">[${esc(procTxt)}]</span>
                      ${isEq ? '<span class="fe-cond-pill ok">สวมใส่ ✓</span>' : '<span class="fe-cond-pill sec">คลิกใส่</span>'}
                    </div>
                    <div style="font-size:11px;color:#cbd5e1;line-height:1.35;">${esc(s.desc)}</div>
                  </div>
                </button>`;
              }).join('')}
            </div>
          </div>
          <div style="font-size:11.5px;color:#94a3b8;line-height:1.45;">${esc(hero.bio)}</div>
        `;
      } else if (statusPage === 2) {
        rightContent += `<div>`;
        if (!unit.inv.length) rightContent += `<div class="fe-gba-item-row">Nothing</div>`;
        unit.inv.forEach((slot, idx) => {
          const def = catalog.items.find((i) => i.id === slot.id);
          const isEq = eq && eq.slotIndex === idx;
          const isWep = def?.kind === 'weapon';
          const cond = isWep ? window.FECombat.checkWeaponConditions(catalog, unit, def) : { usable: true, reasons: [] };
          const usesDisplay = isWeaponInfinite(def) ? '∞' : `${slot.uses}/${def?.uses || slot.uses}`;
          const wepMeta = isWep ? `${def.type.toUpperCase()} · Rank ${def.rank} · Mt ${def.mt} · Hit ${def.hit} · Crit ${def.crit}` : '';
          const effHtml = isWep ? formatEffPills(def) : '';
          const condPill = isWep
            ? (cond.usable
              ? `<span class="fe-cond-pill ok">${isEq ? 'สวมใส่อยู่ ✓' : 'ใช้ได้ ✓'}</span>`
              : `<span class="fe-cond-pill bad">✗ ${esc(cond.reasons.join(' / '))}</span>`)
            : '';
          rightContent += `<div class="fe-gba-item-row ${!cond.usable ? 'unusable' : ''}" style="flex-direction:column;align-items:stretch;gap:4px;">
            <div style="display:flex;align-items:center;justify-content:space-between;gap:6px;">
              <div style="display:flex;align-items:center;gap:7px;min-width:0;">
                ${def?.icon ? `<img class="fe-wicon-mini fe-pixel" src="${def.icon}">` : ''}
                <span style="font-weight:700;">${esc(def?.name || slot.id)}</span>
              </div>
              <div style="display:flex;align-items:center;gap:6px;flex-shrink:0;">
                <span class="fe-mono" style="color:#7dd3fc;">${usesDisplay} ${isEq ? '<b style="color:#fde68a;">E</b>' : ''}</span>
                <button type="button" class="fe-btn-sm" ${isWep && !cond.usable ? 'style="opacity:0.55;"' : ''} onclick="window.FEUI.statusUseOrEquip('${unit.id}', ${idx})">${isWep ? 'ใส่' : 'ใช้'}</button>
                <button type="button" class="fe-btn-sm sec" onclick="window.FEUI.sendToConvoy('${unit.id}', ${idx})">คลัง</button>
              </div>
            </div>
            ${(wepMeta || effHtml || condPill) ? `<div style="display:flex;align-items:center;gap:5px;flex-wrap:wrap;font-size:11px;color:#cbd5e1;">
              ${wepMeta ? `<span class="fe-mono" style="color:#94a3b8;">${wepMeta}</span>` : ''}
              ${condPill}
              ${effHtml}
            </div>` : ''}
          </div>`;
        });
        rightContent += `</div>
          <div class="fe-equip-summary">
            <div><span class="lbl">Equipment</span></div><div><span class="lbl">Rank</span> <span class="val">${fc.unitRank || 'E'}</span></div>
            <div><span class="lbl">Atk</span> <span class="val">${fc.pDmg}${fc.effMult > 1 ? ' ⚡x2' : ''}</span></div><div><span class="lbl">Crit</span> <span class="val">${fc.pCrit}</span></div>
            <div><span class="lbl">Hit</span> <span class="val">${fc.pHit}</span></div><div><span class="lbl">Avoid</span> <span class="val">${unit.stats.spd * 2 + unit.stats.lck}</span></div>
          </div>`;
      } else {
        const thresholds = window.FECombat.WEXP_THRESHOLDS;
        const rOrder = window.FECombat.RANK_ORDER;
        const allWepTypes = Array.from(new Set([...(cls.weaponTypes || []), ...Object.keys(unit.wexp || {})]));
        const secondSealsCount = (unit.inv || []).filter((s) => s.id === 'second_seal').length + (state.convoy || []).filter((s) => s.id === 'second_seal').length;
        const hasSecSeal = !!window.FEProgression.hasSecondSeal?.(state, unit);
        const reclassAll = window.FEProgression.getReclassOptions?.(catalog, unit) || [];
        const reclassShown = reclassFilter === 'all' ? reclassAll : reclassAll.filter((r) => r.isRecommended);

        rightContent += `
          <div>
            <div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:5px;">
              <span style="font-size:12.5px;font-weight:700;color:#fde68a;">Weapon Proficiency (E → S)</span>
              <span style="font-size:10.5px;color:#94a3b8;">Rank S: Hit +5% · Crit +5%</span>
            </div>
            ${allWepTypes.map((wt) => {
              const wexp = unit.wexp?.[wt] || 0;
              const curRank = window.FECombat.rankFromWexp(wexp);
              const rIdx = rOrder.indexOf(curRank);
              const curMin = thresholds[curRank] || 0;
              const nextRank = rOrder[rIdx + 1] || null;
              const nextReq = nextRank ? thresholds[nextRank] : 180;
              const pct = nextRank ? Math.min(100, Math.max(0, Math.round(((wexp - curMin) / Math.max(1, nextReq - curMin)) * 100))) : 100;
              const isClassType = (cls.weaponTypes || []).includes(wt);
              return `<div class="fe-gba-item-row" style="flex-direction:column;align-items:stretch;gap:4px;opacity:${isClassType ? '1' : '0.62'};">
                <div style="display:flex;align-items:center;justify-content:space-between;">
                  <span><b>${wt.toUpperCase()}</b> ${isClassType ? '' : '<small style="color:#94a3b8;">(สายเดิม)</small>'}</span>
                  <span class="fe-mono" style="color:#fde68a;">Rank <b>${curRank}</b> · ${wexp}${nextRank ? `/${nextReq} (→${nextRank})` : ' MAX'}</span>
                </div>
                <div class="fe-wexp-track"><div class="fe-wexp-fill" style="width:${pct}%"></div></div>
              </div>`;
            }).join('')}
          </div>
        `;
        if (cls.promotesTo?.length) {
          const canProm = unit.lv >= 10 && !!window.FEProgression.hasMasterSeal(state, unit);
          rightContent += `<div style="padding:9px 10px;border:1px solid rgba(212,175,55,0.45);border-radius:10px;background:rgba(217,119,6,0.12);">
            <div style="font-size:12px;font-weight:700;color:#fde68a;margin-bottom:6px;">Class Promotion (LV ≥ 10 + Master Seal)</div>
            <div style="display:flex;gap:6px;flex-wrap:wrap;">
              ${cls.promotesTo.map((tcId) => {
                const tc = catalog.classes[tcId];
                if (!tc) return '';
                return `<button type="button" class="fe-btn-sm gold" ${canProm ? '' : 'disabled'} onclick="window.FEUI.doPromote('${unit.id}', '${tcId}')">เป็น ${esc(tc.name)} (T${tc.tier})</button>
                        <button type="button" class="fe-btn-sm sec" onclick="window.FEUI.previewPromotion('${unit.id}', '${tcId}')" title="ดูตัวอย่างอนิเมชันเปลี่ยนคลาส">ดูตัวอย่าง</button>`;
              }).join('')}
            </div>
          </div>`;
        }
        rightContent += `
          <div style="padding:9px 10px;border:1px solid rgba(56,189,248,0.42);border-radius:10px;background:rgba(14,116,144,0.14);">
            <div style="display:flex;align-items:center;justify-content:space-between;gap:6px;flex-wrap:wrap;margin-bottom:6px;">
              <span style="font-size:12px;font-weight:700;color:#7dd3fc;">Reclass ด้วย Second Seal (มี ${secondSealsCount} ชิ้น)</span>
              <div style="display:flex;gap:4px;">
                <button type="button" class="fe-btn-sm ${reclassFilter === 'recommended' ? '' : 'sec'}" style="padding:3px 7px;font-size:10.5px;" onclick="window.FEUI.setReclassFilter('recommended')">สายแนะนำ</button>
                <button type="button" class="fe-btn-sm ${reclassFilter === 'all' ? '' : 'sec'}" style="padding:3px 7px;font-size:10.5px;" onclick="window.FEUI.setReclassFilter('all')">ทั้งหมด Tier ${cls.tier} (${reclassAll.length})</button>
              </div>
            </div>
            <div style="font-size:11px;color:#cbd5e1;margin-bottom:6px;">คง LV เดิมไว้ · เปลี่ยนสายอาวุธและเรียนรู้สกิลประจำคลาสใหม่เก็บไว้ถาวร (ซื้อ Second Seal ได้ที่ Shop)</div>
            <div class="fe-reclass-list">
              ${reclassShown.map(({ cls: rc }) => {
                const rcSk = catalog.skills?.[rc.skill];
                const learned = (unit.learnedSkills || []).includes(rc.skill);
                return `<div class="fe-reclass-row">
                  <div style="min-width:0;flex:1;">
                    <div style="font-size:12px;font-weight:700;color:#f8fafc;">${esc(rc.name)} <small class="fe-mono" style="color:#93c5fd;">[${(rc.weaponTypes || []).map((w) => w.toUpperCase()).join('/')}]</small></div>
                    <div style="font-size:10.5px;color:#cbd5e1;">สกิล: <b>${esc(rcSk?.name || rc.skill || '-')}</b> ${learned ? '<span style="color:#4ade80;">(เรียนแล้ว)</span>' : '<span style="color:#fde68a;">(ปลดล็อกใหม่!)</span>'}</div>
                  </div>
                  <div style="display:flex;gap:4px;flex-shrink:0;">
                    <button type="button" class="fe-btn-sm" ${hasSecSeal ? '' : 'disabled'} onclick="window.FEUI.doReclass('${unit.id}', '${rc.id}')">Reclass</button>
                    <button type="button" class="fe-btn-sm sec" onclick="window.FEUI.previewReclass('${unit.id}', '${rc.id}')">ตัวอย่าง</button>
                  </div>
                </div>`;
              }).join('') || '<div style="font-size:11.5px;color:#94a3b8;">ไม่พบคลาสอื่นใน Tier นี้</div>'}
            </div>
          </div>
        `;
      }

      bodyEl.innerHTML = `
        <div class="fe-tabs" style="align-items:center;">
          <button type="button" class="fe-btn-sm sec" onclick="window.FEUI.openModal('barracks')">← Hero Compendium</button>
          <div style="margin-left:auto;display:flex;gap:6px;flex-wrap:wrap;align-items:center;">
            ${isUnitKo ? `<button type="button" class="fe-revive-pill" onclick="window.FEUI.reviveHero('${unit.id}')"><img class="fe-btn-icon fe-pixel" src="assets/fe/ui/icons/gold.png" alt=""><span>ชุบชีวิต (${revCost.toLocaleString()}G)</span></button>` : ''}
            <button type="button" class="fe-btn-sm ${inParty ? 'gold' : 'sec'}" onclick="window.FEUI.togglePartyMember('${unit.id}')">${inParty ? 'ในทีม ✓' : '+ ใส่ทีม 5 คน'}</button>
            <button type="button" class="fe-btn-sm green" ${(!canDeploy || isActive) ? 'disabled' : ''} onclick="window.FEUI.deployHero('${unit.id}')">${isActive ? 'ลงสนามอยู่' : (canDeploy ? 'ส่งลงสนาม' : 'HP หมด')}</button>
          </div>
        </div>
        <div class="fe-gba-status-shell">
          <div class="fe-status-left">
            <div class="fe-status-port-frame">${portSrc ? `<img class="fe-pixel" src="${portSrc}" alt="">` : ''}</div>
            <div class="fe-status-name-banner">${esc(hero.name)}</div>
            <div style="font-size:12px;font-weight:700;color:#93c5fd;">${esc(cls.name)}</div>
            <div class="fe-status-lvhp">
              <div>LV ${unit.lv} <span style="color:#7dd3fc;">E${unit.exp}</span><br>HP ${unit.hp}/${unit.stats.hp}</div>
              <div class="fe-pedestal-box">
                ${statusShowAttack && gifSrc ? `<img class="fe-pixel" src="${gifSrc}" alt="">` : `<canvas class="fe-pixel" width="76" height="64" data-status-idle="${esc(cls.id)}" data-move-type="${esc(cls.moveType || 'infantry')}"></canvas>`}
              </div>
            </div>
            <button type="button" class="fe-btn-sm sec" onclick="window.FEUI.toggleStatusPreview()">${statusShowAttack ? 'ดู Idle' : 'ดูท่าโจมตี'}</button>
          </div>
          <div class="fe-status-right">
            ${rightContent}
          </div>
        </div>
      `;
      if (!statusShowAttack) {
        const sc = bodyEl.querySelector('canvas[data-status-idle]');
        if (sc) window.FEEngine?.registerIdleCanvas?.(sc, sc.getAttribute('data-status-idle'), sc.getAttribute('data-move-type'), unit.variantIdx || 0, eq?.def?.type || null);
      }
      return;
    }

    // ─── 3. BAG / CONVOY & ANNA SHOP (Infinite Weapons) ───
    if (activeModal === 'bag' || activeModal === 'shop') {
      const isShop = activeModal === 'shop';
      const unitId = isShop ? (shopTargetUnitId || state.activeUnitId) : (bagUnitId || state.activeUnitId);
      const unit = state.units.find((u) => u.id === unitId) || state.units[0];
      if (isShop) shopTargetUnitId = unit.id;
      else bagUnitId = unit.id;

      const resolved = window.FEProgression.resolveCatalogHeroAndClass(catalog, unit);
      const leftPort = isShop ? catalog.ui?.annaPortrait : resolveImg(resolved.hero?.portrait);
      const leftTitle = isShop ? 'Anna — Outrealm Armory' : resolved.hero?.name;

      titleEl.innerHTML = isShop
        ? `<img class="fe-btn-icon fe-pixel" src="assets/fe/ui/icons/shop.png" alt=""><span>Anna's Armory (${catalog.items.length} ไอเท็ม · อาวุธถาวร ∞)</span><span class="fe-badge gold"><img class="fe-btn-icon fe-pixel" src="assets/fe/ui/icons/gold.png" alt="">${state.gold}G</span>`
        : `<img class="fe-btn-icon fe-pixel" src="assets/fe/ui/icons/bag.png" alt=""><span>Bag & Convoy</span><span class="fe-badge gold"><img class="fe-btn-icon fe-pixel" src="assets/fe/ui/icons/gold.png" alt="">${state.gold}G</span>`;

      const catTabs = isShop
        ? [['all', 'All'], ['sword', 'Sword'], ['lance', 'Lance'], ['axe', 'Axe'], ['bow', 'Bow'], ['anima', 'Anima'], ['light', 'Light'], ['dark', 'Dark'], ['item', 'Heal'], ['secret', 'Seal/Boost'], ['sell', 'ขาย 50%']]
        : [['all', 'All'], ['sword', 'Sword'], ['lance', 'Lance'], ['axe', 'Axe'], ['bow', 'Bow'], ['anima', 'Anima'], ['light', 'Light'], ['dark', 'Dark'], ['item', 'Items']];

      const activeTab = isShop ? shopCat : supplyCat;
      const unlock = window.FEProgression.getShopUnlockTier(state);

      const renderSupplyItemMeta = (item) => {
        if (!item) return '';
        if (item.kind !== 'weapon') {
          const statDesc = item.type === 'all' ? 'All Stats' : String(item.type || '').toUpperCase();
          if (item.kind === 'heal') return `<div style="font-size:12px;color:#94a3b8;">ฟื้น HP ${item.mt >= 999 ? 'Full' : '+' + item.mt} · Uses ${item.uses}</div>`;
          if (item.id === 'second_seal') return `<div style="font-size:12px;color:#7dd3fc;">Second Seal · เปลี่ยนสาย Reclass ข้ามอาชีพใน Tier เดียวกัน</div>`;
          if (item.kind === 'seal') return `<div style="font-size:12px;color:#94a3b8;">Promotion Seal · เปลี่ยนคลาสขั้นสูงเมื่อ LV ≥ 10</div>`;
          return `<div style="font-size:12px;color:#94a3b8;">${statDesc} +${item.mt} ถาวร · Uses ${item.uses}</div>`;
        }
        const cond = window.FECombat.checkWeaponConditions(catalog, unit, item);
        const condBadge = cond.usable
          ? `<span class="fe-cond-pill ok">✓ ${esc(resolved.hero?.name)} ใช้ได้</span>`
          : `<span class="fe-cond-pill bad">✗ ${esc(cond.reasons[0] || 'ไม่ตรงเงื่อนไข')}</span>`;
        const effBadge = item.effectDesc ? `<span class="fe-cond-pill eff">⚡ ${esc(item.effectDesc)}</span>` : '';
        return `<div style="font-size:11.5px;color:#94a3b8;">${item.type.toUpperCase()} · Rank ${item.rank} · Mt ${item.mt} · Hit ${item.hit} · Crit ${item.crit} · ∞</div>
                <div style="display:flex;align-items:center;gap:4px;flex-wrap:wrap;margin-top:3px;">${condBadge}${effBadge}</div>`;
      };

      let rightListHtml = '';
      if (!isShop) {
        const filteredConvoy = state.convoy.map((s, idx) => ({ slot: s, idx })).filter(({ slot }) => {
          if (activeTab === 'all') return true;
          const def = catalog.items.find((i) => i.id === slot.id);
          if (activeTab === 'item') return def && def.kind !== 'weapon';
          return def?.type === activeTab;
        });
        if (!filteredConvoy.length) rightListHtml = `<div class="fe-supply-item" style="opacity:0.65;">คลังกลางในหมวดนี้ว่าง</div>`;
        for (const { slot, idx } of filteredConvoy) {
          const def = catalog.items.find((i) => i.id === slot.id);
          const usesStr = isWeaponInfinite(def) ? '∞' : `${slot.uses}/${def?.uses || slot.uses}`;
          rightListHtml += `<div class="fe-supply-item">
            <div style="display:flex;align-items:center;gap:8px;min-width:0;">
              ${def?.icon ? `<img class="fe-wicon-mini fe-pixel" src="${def.icon}">` : ''}
              <div style="min-width:0;"><div><b>${esc(def?.name || slot.id)}</b></div>${renderSupplyItemMeta(def)}</div>
            </div>
            <div style="display:flex;align-items:center;gap:6px;flex-shrink:0;">
              <span class="fe-mono" style="color:#7dd3fc;">${usesStr}</span>
              ${['heal', 'booster'].includes(def?.kind) ? `<button type="button" class="fe-btn-sm green" onclick="window.FEUI.bagUseItem('${unit.id}', ${idx}, true)">ใช้</button>` : ''}
              <button type="button" class="fe-btn-sm" onclick="window.FEUI.takeFromConvoy(${idx}, '${unit.id}')">หยิบ</button>
            </div>
          </div>`;
        }
      } else if (activeTab === 'sell') {
        unit.inv.forEach((slot, idx) => {
          const def = catalog.items.find((i) => i.id === slot.id);
          const sp = window.FEProgression.computeSellPrice(def, slot.uses);
          const usesStr = isWeaponInfinite(def) ? '∞' : `${slot.uses}/${def?.uses}`;
          rightListHtml += `<div class="fe-supply-item">
            <div style="display:flex;align-items:center;gap:8px;">${def?.icon ? `<img class="fe-wicon-mini fe-pixel" src="${def.icon}">` : ''}<span>${esc(def?.name)} (${usesStr})</span></div>
            <button type="button" class="fe-btn-sm gold" onclick="window.FEUI.doSell('unit', '${unit.id}', ${idx})">ขาย +${sp}G</button>
          </div>`;
        });
        state.convoy.forEach((slot, idx) => {
          const def = catalog.items.find((i) => i.id === slot.id);
          const sp = window.FEProgression.computeSellPrice(def, slot.uses);
          const usesStr = isWeaponInfinite(def) ? '∞' : `${slot.uses}/${def?.uses}`;
          rightListHtml += `<div class="fe-supply-item">
            <div style="display:flex;align-items:center;gap:8px;">${def?.icon ? `<img class="fe-wicon-mini fe-pixel" src="${def.icon}">` : ''}<span>[คลัง] ${esc(def?.name)} (${usesStr})</span></div>
            <button type="button" class="fe-btn-sm gold" onclick="window.FEUI.doSell('convoy', '', ${idx})">ขาย +${sp}G</button>
          </div>`;
        });
        if (!rightListHtml) rightListHtml = `<div class="fe-supply-item">ไม่มีไอเท็มให้ขาย</div>`;
      } else {
        const q = shopSearch.trim().toLowerCase();
        const items = catalog.items
          .filter((i) => {
            if (activeTab === 'secret' && !['seal', 'booster'].includes(i.kind)) return false;
            else if (activeTab === 'item' && i.kind !== 'heal') return false;
            else if (activeTab !== 'all' && activeTab !== 'secret' && activeTab !== 'item') {
              if (!(i.kind === 'weapon' && i.type === activeTab)) return false;
            }
            if (shopRank !== 'all' && i.rank !== shopRank) return false;
            if (q && !`${i.name} ${i.type} ${i.rank}`.toLowerCase().includes(q)) return false;
            return true;
          })
          .sort((a, b) => {
            const ua = (['seal', 'booster', 'heal'].includes(a.kind) || window.FECombat.rankIdx(a.rank) <= unlock.maxRankIdx) ? 0 : 1;
            const ub = (['seal', 'booster', 'heal'].includes(b.kind) || window.FECombat.rankIdx(b.rank) <= unlock.maxRankIdx) ? 0 : 1;
            if (ua !== ub) return ua - ub;
            return (a.price || 0) - (b.price || 0);
          });
        if (!items.length) {
          rightListHtml = `<div class="fe-supply-item" style="opacity:0.7;">ไม่พบไอเท็มตามคำค้นหาในหมวดนี้</div>`;
        }
        for (const item of items) {
          const rIdx = window.FECombat.rankIdx(item.rank);
          const unlocked = ['seal', 'booster', 'heal'].includes(item.kind) || rIdx <= unlock.maxRankIdx;
          const canBuy = unlocked && state.gold >= item.price;
          rightListHtml += `<div class="fe-supply-item" style="${unlocked ? '' : 'opacity:0.48;'}">
            <div style="display:flex;align-items:center;gap:8px;min-width:0;">
              ${item.icon ? `<img class="fe-wicon-mini fe-pixel" src="${item.icon}">` : ''}
              <div style="min-width:0;"><div style="font-size:13.5px;"><b>${esc(item.name)}</b></div>${renderSupplyItemMeta(item)}</div>
            </div>
            <button type="button" class="fe-btn-sm gold fe-mono" ${canBuy ? '' : 'disabled'} onclick="window.FEUI.doBuy('${item.id}')">${unlocked ? `${item.price.toLocaleString()}G` : `Ch.${rIdx >= 5 ? 5 : rIdx === 4 ? 3 : 2}+`}</button>
          </div>`;
        }
      }

      bodyEl.innerHTML = `
        <div class="fe-gba-supply-shell">
          <div class="fe-supply-left">
            <div class="fe-supply-portrait">
              ${leftPort ? `<img class="fe-pixel" src="${leftPort}" alt="">` : ''}
              <div style="min-width:0;flex:1;">
                <div style="font-size:12.5px;font-weight:700;color:#fde68a;">${esc(leftTitle)}</div>
                <select onchange="${isShop ? 'window.FEUI.setShopTarget(this.value)' : 'window.FEUI.setBagUnit(this.value)'}" style="width:100%;margin-top:5px;padding:4px 6px;font-size:11.5px;border-radius:7px;border:1px solid rgba(148,163,184,0.3);background:#0f172a;color:#f8fafc;">
                  ${state.units.map((u) => {
                    const uh = window.FEProgression.resolveCatalogHeroAndClass(catalog, u).hero;
                    return `<option value="${u.id}" ${u.id === unit.id ? 'selected' : ''}>${esc(uh?.name || u.id)} (${u.inv.length}/4)</option>`;
                  }).join('')}
                </select>
              </div>
            </div>
            <div class="fe-supply-bag-box">
              <div style="font-size:13px;font-weight:700;color:#93c5fd;margin-bottom:6px;">กระเป๋า ${esc(resolved.hero?.name)} (${unit.inv.length}/4)</div>
              ${unit.inv.length ? unit.inv.map((slot, idx) => {
                const def = catalog.items.find((i) => i.id === slot.id);
                const usesStr = formatUses(def, slot.uses);
                return `<div style="display:flex;align-items:center;justify-content:space-between;gap:5px;font-size:12.5px;padding:6px 0;border-bottom:1px solid rgba(255,255,255,0.08);">
                  <span style="display:flex;align-items:center;gap:6px;">${def?.icon ? `<img class="fe-wicon-mini fe-pixel" src="${def.icon}">` : ''}${esc(def?.name)} (${usesStr})</span>
                  <div style="display:flex;gap:4px;">
                    ${['heal', 'booster'].includes(def?.kind) ? `<button type="button" class="fe-btn-sm green" style="padding:3px 7px;font-size:11px;" onclick="window.FEUI.bagUseItem('${unit.id}', ${idx}, false)">ใช้</button>` : ''}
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
            ${isShop && activeTab !== 'sell' ? `<div class="fe-shop-filter-bar">
              <input type="search" value="${esc(shopSearch)}" placeholder="ค้นหาชื่ออาวุธ/ไอเท็มในร้าน..." oninput="window.FEUI.setShopSearch(this.value)">
              <select onchange="window.FEUI.setShopRank(this.value)" aria-label="กรองตาม Rank">
                <option value="all" ${shopRank === 'all' ? 'selected' : ''}>ทุก Rank</option>
                ${['E', 'D', 'C', 'B', 'A', 'S'].map((rk) => `<option value="${rk}" ${shopRank === rk ? 'selected' : ''}>Rank ${rk}</option>`).join('')}
              </select>
            </div>` : ''}
            <div class="fe-supply-list">${rightListHtml}</div>
          </div>
        </div>
      `;
      return;
    }

    // ─── 4. CHAPTERS & TOWER OF VALNI ───
    if (activeModal === 'chapters') {
      titleEl.innerHTML = `<img class="fe-btn-icon fe-pixel" src="assets/fe/ui/icons/map.png" alt=""><span>Campaign Map & Tower of Valni</span>`;
      let html = `
        <div class="fe-list-row" style="border-color:rgba(212,175,55,0.45);">
          <div>
            <div style="font-weight:700;color:#fde68a;">Main Campaign: Chapter ${state.chapter} (Wave ${state.wave}/${state.maxWaves})</div>
            <div style="font-size:11.5px;color:#94a3b8;">ทุกๆ 5 Chapters (Ch.5, 10, 15...) พบ Epic Dragon Boss ดรอปของแรร์</div>
          </div>
          ${state.mode === 'tower' ? `<button type="button" class="fe-btn-sm" onclick="window.FEUI.exitTower()">กลับ Chapter ${state.chapter}</button>` : `<span class="fe-badge">กำลังลุยอยู่</span>`}
        </div>
        <div style="font-size:13px;font-weight:700;color:#ddd6fe;margin:10px 0 6px;">Tower of Valni (หอคอยฟาร์มเลเวลและ Gold)</div>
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

  document.addEventListener('keydown', (e) => {
    if (!activeModal) return;
    if (e.key === 'Escape') {
      closeModal();
      return;
    }
    if (activeModal === 'barracks' && dexMode === 'story' && dexView === 'podium' && !vaultInspectId) {
      if (document.activeElement && ['INPUT', 'SELECT', 'TEXTAREA'].includes(document.activeElement.tagName)) return;
      if (e.key === 'ArrowLeft') {
        e.preventDefault();
        window.FEUI.shiftPodium(-1);
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        window.FEUI.shiftPodium(1);
      }
    }
  });

  window.FEUI = {
    init(ctx) {
      ctxRef = ctx;
      ensureArenaDOM();
      renderArenaHUD();
    },
    ensureArenaDOM,
    renderArenaHUD,
    updateHpBarsOnly,
    updateExpAndBadgesOnly,
    flashCardFeedback,
    pulseRewards,
    showLevelUpPopup,
    hideLevelUpPopup,
    showToast,
    showHint,
    openModal,
    closeModal,
    openActiveProfile() {
      const st = ctxRef?.getState();
      if (st) window.FEUI.openStatus(st.activeUnitId);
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
    setDexView(v) { dexView = v; renderModalContent(); },
    setDexFilter(f) { dexFilter = f; podiumIndex = 0; renderModalContent(); },
    setDexSearch(val) { dexSearch = val; dexPage = 1; podiumIndex = 0; renderModalContent(); },
    setDexCat(val) { dexCat = val; dexPage = 1; renderModalContent(); },
    setDexWeapon(val) { dexWeapon = val; dexPage = 1; podiumIndex = 0; renderModalContent(); },
    setDexPage(p) { dexPage = p; renderModalContent(); const b = document.getElementById('feModalBody'); if (b) b.scrollTop = 0; },
    shiftPodium(delta) {
      if (window.FEAudio) window.FEAudio.play('cursor');
      podiumIndex += delta;
      podiumShowAttack = false;
      renderModalContent();
    },
    stepPodiumTo(targetIdx) {
      if (targetIdx === podiumIndex) {
        const list = getFilteredStoryHeroes(ctxRef.catalog, ctxRef.getState());
        const item = list[targetIdx];
        if (item?.unit) window.FEUI.openStatus(item.unit.id);
        return;
      }
      podiumIndex = targetIdx;
      podiumShowAttack = false;
      renderModalContent();
    },
    openPodiumAt(heroIdx) {
      dexFilter = 'all';
      dexSearch = '';
      dexWeapon = 'all';
      dexView = 'podium';
      podiumIndex = heroIdx;
      podiumShowAttack = false;
      renderModalContent();
    },
    togglePodiumAttack() {
      podiumShowAttack = !podiumShowAttack;
      renderModalContent();
    },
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
      showToast('Vault Hero Ready', `ส่ง <b>${esc(h.name)}</b> ลงสนามแล้ว (${res.msg})`);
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
      showToast('เปลี่ยนตัวละครลงสนาม', `ส่ง <b>${esc(h?.name || uid)}</b> ลงสู้แล้ว`);
    },
    setBagUnit(uid) { bagUnitId = uid; renderModalContent(); },
    setSupplyCat(c) { supplyCat = c; renderModalContent(); },
    setShopTab(t) { shopCat = t; renderModalContent(); },
    setShopSearch(q) {
      shopSearch = q;
      renderModalContent();
      const inp = document.querySelector('.fe-shop-filter-bar input');
      if (inp) { inp.focus(); inp.setSelectionRange(q.length, q.length); }
    },
    setShopRank(r) { shopRank = r; renderModalContent(); },
    setShopTarget(uid) { shopTargetUnitId = uid; renderModalContent(); },
    toggleBgm() {
      if (window.FEAudio) {
        const on = window.FEAudio.toggleBgm();
        window.FEAudio.play('confirm');
        showHint(on ? `BGM: ${window.FEAudio.getCurrentTrackTitle()}` : 'ปิดเพลง BGM แล้ว');
      }
      renderArenaHUD();
    },
    cycleBgmTrack() {
      if (window.FEAudio) {
        if (!window.FEAudio.isBgmEnabled()) window.FEAudio.setBgmEnabled(true);
        const mode = window.FEAudio.cycleBgmMode();
        window.FEAudio.play('cursor');
        showHint(`BGM [${mode.toUpperCase()}]: ${window.FEAudio.getCurrentTrackTitle()}`);
      }
      renderArenaHUD();
    },
    toggleMute() {
      if (window.FEAudio) window.FEAudio.toggleMute();
      renderArenaHUD();
    },
    toggleCollapse() {
      const el = document.getElementById('feBattleArena');
      if (!el) return;
      const collapsed = el.classList.toggle('collapsed');
      document.body.classList.toggle('fe-arena-collapsed', collapsed);
      const btn = document.getElementById('feCollapseBtn');
      if (btn) btn.textContent = collapsed ? '▸' : '▾';
    },
    reviveHero(uid) {
      const st = ctxRef.getState();
      const res = window.FEProgression.reviveUnit(ctxRef.catalog, st, uid);
      if (!res.ok) {
        if (window.FEAudio) window.FEAudio.play('cancel');
        showToast('ไม่สามารถชุบชีวิตได้', res.msg);
        return;
      }
      if (window.FEAudio) window.FEAudio.play('heal');
      const unit = st.units.find((u) => u.id === uid);
      const h = window.FEProgression.resolveCatalogHeroAndClass(ctxRef.catalog, unit)?.hero;
      showToast('ชุบชีวิตสำเร็จ', `ฟื้นคืนชีพ <b>${esc(h?.name || uid)}</b> HP เต็มแล้ว (-${res.cost.toLocaleString()}G)`);
      ctxRef.saveAndRefresh();
      if (activeModal) renderModalContent();
    },
    reviveAllKo() {
      const st = ctxRef.getState();
      const res = window.FEProgression.reviveAllKoUnits(ctxRef.catalog, st);
      if (!res.ok) {
        if (window.FEAudio) window.FEAudio.play('cancel');
        showToast('ไม่สามารถชุบชีวิตได้', res.msg);
        return;
      }
      if (window.FEAudio) window.FEAudio.play('heal');
      showToast('ชุบชีวิตทีมสำเร็จ', res.msg);
      ctxRef.saveAndRefresh();
      if (activeModal) renderModalContent();
    },
    quickUseOrEquip(slotIdx) {
      const st = ctxRef.getState();
      const unit = st.units.find((u) => u.id === st.activeUnitId);
      const slot = unit?.inv?.[slotIdx];
      if (!slot) return;
      const def = ctxRef.catalog.items.find((i) => i.id === slot.id);
      if (!def) return;
      if (def.kind === 'weapon') {
        const cond = window.FECombat.checkWeaponConditions(ctxRef.catalog, unit, def);
        if (!cond.usable) {
          showHint(cond.reasons[0] || `ต้องใช้ Rank ${def.rank} (${def.type})`);
          return;
        }
        unit.inv.splice(slotIdx, 1);
        unit.inv.unshift(slot);
        if (String(unit.classId).startsWith('repo_')) {
          const entry = window.FE_FULL_REPO?.entries?.find((e) => e.id === unit.id);
          if (entry?.v?.length) {
            const mIdx = entry.v.findIndex((vv) => String(vv[0] || '').toLowerCase().includes(def.type) || (['anima', 'light', 'dark'].includes(def.type) && /magic/i.test(vv[0])));
            if (mIdx >= 0) unit.variantIdx = mIdx;
          }
        }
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
        const cond = window.FECombat.checkWeaponConditions(ctxRef.catalog, unit, def);
        if (!cond.usable) {
          showToast('ไม่สามารถสวมใส่ได้', cond.reasons.join(' · '));
          return;
        }
        unit.inv.splice(idx, 1);
        unit.inv.unshift(slot);
        if (String(unit.classId).startsWith('repo_')) {
          const entry = window.FE_FULL_REPO?.entries?.find((e) => e.id === unit.id);
          if (entry?.v?.length) {
            const mIdx = entry.v.findIndex((vv) => String(vv[0] || '').toLowerCase().includes(def.type) || (['anima', 'light', 'dark'].includes(def.type) && /magic/i.test(vv[0])));
            if (mIdx >= 0) unit.variantIdx = mIdx;
          }
        }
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
      const oldCls = ctxRef.catalog.classes[unit?.classId];
      const hero = window.FEProgression.resolveCatalogHeroAndClass(ctxRef.catalog, unit).hero;
      const res = window.FEProgression.promoteUnit(ctxRef.catalog, st, unit, targetClassId);
      if (res.ok) {
        const newCls = ctxRef.catalog.classes[res.newClassId];
        window.FEEngine.triggerPromotionGlow();
        ctxRef.saveAndRefresh();
        renderModalContent();
        openPromoTheater({
          hero,
          oldCls,
          newCls,
          gains: res.gains,
          variantIdx: unit.variantIdx || 0,
          isPreview: false,
        });
        showToast('Class Promotion', `เปลี่ยนคลาสเป็น <b>${esc(res.newClassName)}</b> สำเร็จ`);
      } else {
        showToast('ยังไม่สามารถเปลี่ยนคลาส', res.msg);
      }
    },
    previewPromotion(uid, targetClassId) {
      const st = ctxRef.getState();
      const unit = st.units.find((u) => u.id === uid);
      const resolved = window.FEProgression.resolveCatalogHeroAndClass(ctxRef.catalog, unit);
      const oldCls = ctxRef.catalog.classes[unit?.classId] || resolved.cls;
      const newCls = ctxRef.catalog.classes[targetClassId];
      const hero = resolved.hero;
      if (!oldCls || !newCls) return;
      openPromoTheater({
        hero,
        oldCls,
        newCls,
        gains: { hp: 3, atk: 2, skl: 2, spd: 2, def: 2, res: 2 },
        variantIdx: unit?.variantIdx || 0,
        isPreview: true,
        mode: 'promote',
      });
    },
    setReclassFilter(f) {
      reclassFilter = f === 'all' ? 'all' : 'recommended';
      renderModalContent();
    },
    toggleSkill(uid, skillId) {
      const st = ctxRef.getState();
      const unit = st.units.find((u) => u.id === uid);
      if (!unit) return;
      const res = window.FEProgression.toggleEquipSkill(ctxRef.catalog, unit, skillId);
      if (!res.ok) {
        if (window.FEAudio) window.FEAudio.play('cancel');
        showToast('ไม่สามารถปรับสกิล', res.msg);
        return;
      }
      if (window.FEAudio) window.FEAudio.play('confirm');
      ctxRef.saveAndRefresh();
      renderModalContent();
    },
    doReclass(uid, targetClassId) {
      const st = ctxRef.getState();
      const unit = st.units.find((u) => u.id === uid);
      const resolved = window.FEProgression.resolveCatalogHeroAndClass(ctxRef.catalog, unit);
      const oldCls = ctxRef.catalog.classes[unit?.classId] || resolved.cls;
      const hero = resolved.hero;
      const res = window.FEProgression.reclassUnit(ctxRef.catalog, st, unit, targetClassId);
      if (!res.ok) {
        if (window.FEAudio) window.FEAudio.play('cancel');
        showToast('ไม่สามารถ Reclass', res.msg);
        return;
      }
      const newCls = ctxRef.catalog.classes[res.newClassId];
      window.FEEngine.triggerPromotionGlow();
      ctxRef.saveAndRefresh();
      renderModalContent();
      openPromoTheater({
        hero,
        oldCls,
        newCls,
        gains: res.gains,
        variantIdx: unit.variantIdx || 0,
        isPreview: false,
        mode: 'reclass',
      });
      const extraNote = res.grantedWeapon ? ` · ได้รับ ${res.grantedWeapon}` : '';
      showToast('Reclass สำเร็จ', `เปลี่ยนสายเป็น <b>${esc(res.newClassName)}</b>${extraNote}`);
    },
    previewReclass(uid, targetClassId) {
      const st = ctxRef.getState();
      const unit = st.units.find((u) => u.id === uid);
      const resolved = window.FEProgression.resolveCatalogHeroAndClass(ctxRef.catalog, unit);
      const oldCls = ctxRef.catalog.classes[unit?.classId] || resolved.cls;
      const newCls = ctxRef.catalog.classes[targetClassId];
      const hero = resolved.hero;
      if (!oldCls || !newCls) return;
      openPromoTheater({
        hero,
        oldCls,
        newCls,
        gains: {
          hp: (newCls.base?.hp || 18) - (oldCls.base?.hp || 18),
          atk: (newCls.base?.atk || 8) - (oldCls.base?.atk || 8),
          skl: (newCls.base?.skl || 8) - (oldCls.base?.skl || 8),
          spd: (newCls.base?.spd || 8) - (oldCls.base?.spd || 8),
          def: (newCls.base?.def || 6) - (oldCls.base?.def || 6),
          res: (newCls.base?.res || 4) - (oldCls.base?.res || 4),
        },
        variantIdx: unit?.variantIdx || 0,
        isPreview: true,
        mode: 'reclass',
      });
    },
    closePromoTheater,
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
      showToast(`Tower of Valni Floor ${fl.floor}`, 'โหมดฟาร์มเลเวลเริ่มต้นแล้ว');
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
