/**
 * Fire Emblem GBA Mode Orchestrator (window.FEGameMode).
 * Connects PLE CC Flashcard hooks (onCardShown, onCardFlipped, onCardMarked, onUserChanged)
 * cleanly to Engine, Combat, Progression, Cloud Sync, and UI.
 */
(function () {
  let catalog = null;
  let saveState = null;
  let currentUsername = 'anonymous';
  let initialized = false;
  let initPromise = null;
  let enabled = true;
  let pendingSpawnTimer = null;

  const FE_TOGGLE_ICON_SVG =
    '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M14.5 17.5 3 6V3h3l11.5 11.5"/><path d="M13 19l6-6"/><path d="m16 16 4 4"/><path d="m19 21 2-2"/><path d="M14.5 6.5 18 3h3v3l-3.5 3.5"/><path d="m5 14 4 4"/><path d="m7 17-3 3"/><path d="m3 19 2 2"/></svg>';

  function updateToggleButton(btn, baseClass, labelText) {
    if (!btn) return;
    btn.className = baseClass + (enabled ? '' : ' off');
    btn.setAttribute('aria-pressed', enabled ? 'true' : 'false');
    let labelEl = btn.querySelector('.fe-toggle-label');
    if (!labelEl) {
      btn.innerHTML =
        FE_TOGGLE_ICON_SVG +
        '<span class="fe-toggle-label"></span>' +
        '<span class="fe-status-dot" aria-hidden="true"></span>';
      labelEl = btn.querySelector('.fe-toggle-label');
    }
    labelEl.textContent = labelText;
  }

  function syncToggleButtons() {
    updateToggleButton(
      document.getElementById('feLobbyToggleBtn'),
      'fe-lobby-toggle',
      enabled ? 'โหมดเกม FE: เปิด' : 'โหมดเกม FE: ปิด'
    );
    updateToggleButton(
      document.getElementById('feTopbarToggleBtn'),
      'fe-topbar-toggle',
      enabled ? 'FE ON' : 'FE OFF'
    );
    const arena = document.getElementById('feBattleArena');
    if (arena) arena.classList.toggle('hidden', !enabled);
    document.body.classList.toggle('fe-theme-active', enabled);
    if (!enabled) document.body.classList.remove('fe-arena-collapsed');
    if (window.FEAudio?.setActiveMode) window.FEAudio.setActiveMode(enabled);
  }

  function saveAndRefresh() {
    if (!saveState) return;
    window.FECloud.scheduleCloudSave(currentUsername, saveState);
    window.FEUI.renderArenaHUD();
  }

  async function init() {
    if (initialized) return true;
    if (initPromise) return initPromise;
    initPromise = (async () => {
      enabled = window.FECloud.isModeEnabled();
      try {
        if (window.FE_CATALOG && window.FE_CATALOG.classes) {
          catalog = window.FE_CATALOG;
        } else {
          const res = await fetch('assets/fe/fe-catalog.json');
          if (!res.ok) throw new Error('Failed to load fe-catalog.json');
          catalog = await res.json();
        }
      } catch (err) {
        console.warn('[FEGameMode] Catalog load failed:', err);
        return false;
      }

      const local = window.FECloud.loadLocal(currentUsername);
      saveState = local
        ? window.FEProgression.migrateSave(catalog, local)
        : window.FEProgression.createInitialSave(catalog);

      window.FEUI.ensureArenaDOM();
      const canvas = document.getElementById('feBattleCanvas');
      window.FEEngine.init(catalog, canvas);
      window.FEUI.init({
        catalog,
        getState: () => saveState,
        saveAndRefresh,
        replaceState(newObj) {
          saveState = window.FEProgression.migrateSave(catalog, newObj);
          saveAndRefresh();
        },
      });
      window.FECloud.setStatusListener(() => {});

      syncToggleButtons();
      initialized = true;

      const merged = await window.FECloud.pullFromCloud(currentUsername);
      if (merged) {
        saveState = window.FEProgression.migrateSave(catalog, merged);
        window.FEUI.renderArenaHUD();
      }
      return true;
    })();
    return initPromise;
  }

  function maybeShowBossIntro(enemy) {
    if (!enemy || !enemy.isBoss || !enemy.quotes?.intro) return;
    window.FEEngine.showDialogue(enemy.name, enemy.portrait, enemy.quotes.intro, 4000);
  }

  function flushPendingEnemySpawn() {
    if (!pendingSpawnTimer) return;
    clearTimeout(pendingSpawnTimer);
    pendingSpawnTimer = null;
  }

  const FEGameMode = {
    async init() {
      return init();
    },
    isEnabled() {
      return enabled;
    },
    async toggle() {
      enabled = !enabled;
      window.FECloud.setModeEnabled(enabled);
      if (enabled && !initialized) await init();
      if (enabled && initialized) {
        window.FEUI.ensureArenaDOM();
        window.FEUI.renderArenaHUD();
      }
      syncToggleButtons();
      const msg = enabled
        ? 'เปิดโหมดเกม Fire Emblem แล้ว'
        : 'ปิดโหมดเกม Fire Emblem แล้ว (แสดงเฉพาะ Flashcard)';
      if (typeof window.showToast === 'function') {
        window.showToast(msg);
      } else if (window.FEUI && initialized) {
        window.FEUI.showToast('Fire Emblem Mode', msg, 2200);
      }
    },
    async onUserChanged(username) {
      currentUsername = (username || 'anonymous').toLowerCase();
      window.FECombat.resetSessionGuard();
      if (!initialized) {
        await init();
        return;
      }
      const loaded = await window.FECloud.pullFromCloud(currentUsername);
      saveState = loaded
        ? window.FEProgression.migrateSave(catalog, loaded)
        : window.FEProgression.createInitialSave(catalog);
      window.FEUI.renderArenaHUD();
    },
    onCardShown(card) {
      window.FECombat.onCardShown(card);
      if (enabled && !initialized) init();
    },
    onCardFlipped(card) {
      window.FECombat.onCardFlipped(card);
    },
    onCardMarked(card, status) {
      if (!enabled || !initialized || !saveState || !catalog) return;
      const guard = window.FECombat.checkAntiSpam(card);
      if (!guard.allowed) {
        window.FEUI.showHint(guard.msg);
        return;
      }
      flushPendingEnemySpawn();
      window.FECombat.markActionCommitted(card);
      saveState.stats.totalCards = (saveState.stats.totalCards || 0) + 1;

      const unit = saveState.units.find((u) => u.id === saveState.activeUnitId) || saveState.units[0];
      const enemy = saveState.currentEnemy;
      if (!unit || !enemy) return;

      const resolvedHero = window.FEProgression.resolveCatalogHeroAndClass(catalog, unit);
      const hero = resolvedHero.hero;

      if (status === 'มั่นใจ') {
        window.FEUI.flashCardFeedback('correct');
        const res = window.FECombat.executeConfidentTurn(catalog, saveState, unit, enemy);
        const actions = res.hits.map((h, idx) => ({
          side: 'player',
          targetSide: 'enemy',
          damage: h.dmg,
          isCrit: h.isCrit,
          dodged: !!h.dodged,
          isSkill: h.isSkill,
          skillData: h.skillData,
          portrait: hero?.portrait,
          spellType: h.spellType,
          weaponType: h.weaponType,
          weaponId: h.weaponId,
          isEffective: !!h.isEffective,
          isBrave: !!h.isBrave,
          onHit() {
            if (!h.dodged) {
              enemy.hp = Math.max(0, enemy.hp - h.dmg);
            }
            if (idx === 0) {
              if (!h.dodged && res.effMult > 1) {
                window.FEEngine.floatText('enemy', `EFFECTIVE x${res.effMult}!`, '#facc15');
              }
              if (res.healedHp > 0) {
                unit.hp = Math.min(unit.stats.hp, unit.hp + res.healedHp);
                window.FEEngine.floatText('player', `+${res.healedHp} HP`, '#4ade80');
              }
              if (res.backfireDmg > 0) {
                unit.hp = Math.max(1, unit.hp - res.backfireDmg);
                window.FEEngine.floatText('player', `Devil -${res.backfireDmg}`, '#f87171');
              }
            }
            window.FEEngine.updateHpRatios(unit.hp / unit.stats.hp, enemy.hp / enemy.maxHp);
            window.FEUI.updateHpBarsOnly(unit, enemy, res.healedHp > 0 && idx === 0 ? 'heal' : (h.dodged ? '' : 'enemy-hurt'));
          },
        }));

        const lastAct = actions[actions.length - 1];
        if (lastAct) {
          lastAct.onComplete = () => {
            saveState.gold += res.goldEarned;
            const lvUps = window.FEProgression.grantExpAndLevelUp(catalog, unit, res.expGained);
            window.FEEngine.floatText('player', `+${res.expGained} EXP`, '#38bdf8');
            window.FEUI.pulseRewards(res.goldEarned, saveState.combo || 0);

            for (const ru of res.rankUps) {
              window.FEUI.showToast('Weapon Rank Up', `${hero?.name} ใช้ ${ru.type.toUpperCase()} ถึงระดับ <b>${ru.rank}</b>`);
            }
            if (lvUps.length) {
              window.FEEngine.triggerLevelUpVfx();
              const latest = lvUps[lvUps.length - 1];
              window.FEUI.showLevelUpPopup(hero, resolvedHero.cls, latest);
            }

            if (enemy.hp <= 0) {
              const lootText = `+${res.goldEarned}G`;
              if (enemy.isBoss && enemy.quotes?.defeat) {
                window.FEEngine.showDialogue(enemy.name, enemy.portrait, enemy.quotes.defeat, 3000);
              }
              window.FEEngine.triggerEnemyDefeat(lootText);
              const ev = window.FEProgression.handleEnemyDefeated(catalog, saveState, unit, enemy);
              if (ev.replayCleared) {
                window.FEUI.showToast('ผ่านบท ' + ev.replayCleared, 'กลับสู่บท ' + saveState.chapter);
              } else if (ev.recruitedHero) {
                if (window.FEAudio) window.FEAudio.play('recruit');
                window.FEUI.showToast(`Recruit: ${ev.recruitedHero.name}`, `${ev.recruitedHero.title} เข้าร่วม Hero Compendium แล้ว`);
                window.FEEngine.showDialogue(ev.recruitedHero.name, ev.recruitedHero.portrait, ev.recruitedHero.quotes?.recruit, 4200);
              } else if (ev.duplicateSeal) {
                window.FEUI.showToast('Chapter Cleared', 'ได้รับ Master Seal + 350G');
              } else if (ev.chapterCleared) {
                window.FEUI.showToast(`Chapter ${saveState.chapter - 1} Cleared`, ev.epicDrops.length ? `ดรอปแรร์: ${ev.epicDrops.join(', ')}` : 'ฟื้นฟู HP เต็มทั้งทีม');
              } else if (ev.towerCleared) {
                window.FEUI.showToast('Tower Floor Cleared', 'ได้รับ Gold โบนัสและฟื้นฟู HP เต็มทั้งทีม');
              }
              const nextEnemy = saveState.currentEnemy;
              pendingSpawnTimer = setTimeout(() => {
                pendingSpawnTimer = null;
                saveAndRefresh();
                if (saveState.currentEnemy === nextEnemy) maybeShowBossIntro(nextEnemy);
              }, 380);
              window.FECloud.scheduleCloudSave(currentUsername, saveState);
              window.FEUI.updateExpAndBadgesOnly(saveState, unit);
              return;
            }
            saveAndRefresh();
          };
        }
        window.FEEngine.enqueueSequence(actions, true);
      } else {
        window.FEUI.flashCardFeedback('wrong');
        const res = window.FECombat.executeUnsureTurn(catalog, saveState, unit, enemy);
        window.FEEngine.enqueueSequence([
          {
            side: 'enemy',
            targetSide: 'player',
            damage: res.dmg,
            dodged: res.dodged,
            isBlocked: res.blocked,
            weaponType: res.enemyType,
            spellType: res.spellType,
            onHit() {
              unit.hp = Math.max(0, unit.hp - res.dmg);
              if (res.miracleTriggered) {
                window.FEEngine.floatText('player', 'MIRACLE!', '#fde047');
              }
              window.FEEngine.updateHpRatios(unit.hp / unit.stats.hp, enemy.hp / enemy.maxHp);
              window.FEUI.updateHpBarsOnly(unit, enemy, res.dmg > 0 ? 'player-hurt' : '');
            },
            onComplete() {
              const lvUps = window.FEProgression.grantExpAndLevelUp(catalog, unit, res.trainingExp);
              window.FEEngine.floatText('player', `+${res.trainingExp} EXP`, '#93c5fd');
              if (lvUps.length) {
                window.FEEngine.triggerLevelUpVfx();
                window.FEUI.showLevelUpPopup(hero, resolvedHero.cls, lvUps[lvUps.length - 1]);
              }

              if (unit.hp <= 0) {
                unit.retreated = true;
                if (window.FEAudio) window.FEAudio.play('ko');
                const nextAlive = window.FEProgression.findAlivePartyMember(saveState);
                if (nextAlive) {
                  saveState.activeUnitId = nextAlive.id;
                  const nh = window.FEProgression.resolveCatalogHeroAndClass(catalog, nextAlive).hero;
                  window.FEUI.showToast('Party Relay', `${hero?.name} ถอยทัพ — ส่ง <b>${nh?.name}</b> ลงสู้ต่อ`);
                } else {
                  if (saveState.mode === 'tower') saveState.towerWave = 1;
                  else if (saveState.mode === 'replay') saveState.replayWave = 1;
                  else saveState.wave = 1;
                  window.FEProgression.healEntireParty(saveState);
                  saveState.currentEnemy = window.FEProgression.spawnNextEnemy(catalog, saveState);
                  window.FEUI.showToast('Chapter Retry', 'ทีมถอยทัพครบ 5 คน — เริ่มด่านนี้ใหม่พร้อมฟื้นฟู HP เต็มทั้งทีม');
                }
              }
              saveAndRefresh();
            },
          },
        ], true);
      }
    },
  };

  window.FEGameMode = FEGameMode;

  document.addEventListener('DOMContentLoaded', () => {
    init();
  });
})();
