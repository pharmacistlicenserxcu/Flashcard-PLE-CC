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

  function syncToggleButtons() {
    const lobbyBtn = document.getElementById('feLobbyToggleBtn');
    if (lobbyBtn) {
      lobbyBtn.className = 'fe-lobby-toggle ' + (enabled ? '' : 'off');
      lobbyBtn.innerHTML = enabled ? '⚔️ โหมดเกม FE: เปิด' : '⚔️ โหมดเกม FE: ปิด';
    }
    const topBtn = document.getElementById('feTopbarToggleBtn');
    if (topBtn) {
      topBtn.className = 'fe-topbar-toggle ' + (enabled ? '' : 'off');
      topBtn.textContent = enabled ? '⚔️ FE ON' : '⚔️ FE OFF';
    }
    const arena = document.getElementById('feBattleArena');
    if (arena) arena.classList.toggle('hidden', !enabled);
    document.body.classList.toggle('fe-theme-active', enabled);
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
      saveState = local || window.FEProgression.createInitialSave(catalog);

      window.FEUI.ensureArenaDOM();
      const canvas = document.getElementById('feBattleCanvas');
      window.FEEngine.init(catalog, canvas);
      window.FEUI.init({
        catalog,
        getState: () => saveState,
        saveAndRefresh,
        replaceState(newObj) {
          saveState = newObj;
          saveAndRefresh();
        },
      });
      window.FECloud.setStatusListener(() => {
        // Reflected in Barracks header when open
      });

      syncToggleButtons();
      initialized = true;

      // Async cloud pull merge
      const merged = await window.FECloud.pullFromCloud(currentUsername);
      if (merged) {
        saveState = merged;
        window.FEUI.renderArenaHUD();
      }
      return true;
    })();
    return initPromise;
  }

  function maybeShowBossIntro(enemy) {
    if (!enemy || !enemy.isBoss || !enemy.quotes?.intro) return;
    window.FEEngine.showDialogue(enemy.name, enemy.portrait, enemy.quotes.intro, 4200);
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
        ? '⚔️ เปิดโหมดเกม Fire Emblem แล้ว (เข้าทบทวนการ์ดเพื่อเริ่มสู้ได้เลย!)'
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
      saveState = loaded || window.FEProgression.createInitialSave(catalog);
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
      window.FECombat.markActionCommitted(card);
      saveState.stats.totalCards = (saveState.stats.totalCards || 0) + 1;

      const unit = saveState.units.find((u) => u.id === saveState.activeUnitId) || saveState.units[0];
      const enemy = saveState.currentEnemy;
      if (!unit || !enemy) return;

      const resolvedHero = window.FEProgression.resolveCatalogHeroAndClass(catalog, unit);
      const hero = resolvedHero.hero;

      if (status === 'มั่นใจ') {
        const res = window.FECombat.executeConfidentTurn(catalog, saveState, unit, enemy);
        const actions = res.hits.map((h, idx) => ({
          side: 'player',
          targetSide: 'enemy',
          damage: h.dmg,
          isCrit: h.isCrit,
          isSkill: h.isSkill,
          skillData: h.skillData,
          portrait: hero?.portrait,
          spellType: h.spellType,
          onHit() {
            enemy.hp = Math.max(0, enemy.hp - h.dmg);
            if (res.healedHp > 0 && idx === 0) {
              unit.hp = Math.min(unit.stats.hp, unit.hp + res.healedHp);
            }
            window.FEEngine.updateHpRatios(unit.hp / unit.stats.hp, enemy.hp / enemy.maxHp);
          },
        }));

        const lastAct = actions[actions.length - 1];
        if (lastAct) {
          lastAct.onComplete = () => {
            saveState.gold += res.goldEarned;
            const lvUps = window.FEProgression.grantExpAndLevelUp(catalog, unit, res.expGained);
            window.FEEngine.floatText('player', `+${res.expGained} EXP`, '#38bdf8');

            if (res.brokenItems.length) {
              if (window.FEAudio) window.FEAudio.play('weaponBreak');
              for (const b of res.brokenItems) {
                window.FEUI.showToast('💥 อาวุธพัง!', `${b.brokenName} ใช้งานครบจำนวนครั้งแล้ว`);
              }
            }
            for (const ru of res.rankUps) {
              window.FEUI.showToast('⬆️ Weapon Rank Up!', `${hero?.name} ใช้ ${ru.type.toUpperCase()} ถึงระดับ <b>${ru.rank}</b>!`);
            }
            for (const lu of lvUps) {
              if (window.FEAudio) window.FEAudio.play('levelUp');
              const statBadges = Object.entries(lu.gains).map(([k, v]) => `${k.toUpperCase()}+${v}`).join(' ');
              window.FEUI.showToast(`✨ ${hero?.name} LV ${lu.lv}!`, statBadges || 'Stat Roll Complete');
            }

            if (enemy.hp <= 0) {
              if (enemy.isBoss && enemy.quotes?.defeat) {
                window.FEEngine.showDialogue(enemy.name, enemy.portrait, enemy.quotes.defeat, 3200);
              }
              const ev = window.FEProgression.handleEnemyDefeated(catalog, saveState, unit, enemy);
              if (ev.recruitedHero) {
                if (window.FEAudio) window.FEAudio.play('recruit');
                window.FEUI.showToast(`🎉 Recruit: ${ev.recruitedHero.name}!`, `${ev.recruitedHero.title} เข้าร่วม Barracks แล้ว!`);
                window.FEEngine.showDialogue(ev.recruitedHero.name, ev.recruitedHero.portrait, ev.recruitedHero.quotes?.recruit, 4500);
              } else if (ev.duplicateSeal) {
                window.FEUI.showToast('🎖️ Chapter Cleared!', 'ได้รับ Master Seal + 350G (ตัวละครนี้มีอยู่แล้ว)');
              } else if (ev.chapterCleared) {
                window.FEUI.showToast(`🏆 Chapter ${saveState.chapter - 1} Cleared!`, ev.epicDrops.length ? `ดรอปแรร์: ${ev.epicDrops.join(', ')}` : 'ฮีลเต็มทั้งทีม!');
              } else if (ev.towerCleared) {
                window.FEUI.showToast('🏰 Tower Floor Cleared!', 'ได้รับ Gold โบนัสและฮีลเต็มทั้งทีม!');
              }
              maybeShowBossIntro(saveState.currentEnemy);
            }
            saveAndRefresh();
          };
        }
        window.FEEngine.enqueueSequence(actions, true);
      } else {
        // ไม่มั่นใจ -> ศัตรูสวนกลับ (มีโอกาส Dodge) + ยังได้ Training EXP ~40%
        const res = window.FECombat.executeUnsureTurn(catalog, saveState, unit, enemy);
        window.FEEngine.enqueueSequence([
          {
            side: 'enemy',
            targetSide: 'player',
            damage: res.dmg,
            dodged: res.dodged,
            isBlocked: res.blocked,
            onHit() {
              unit.hp = Math.max(0, unit.hp - res.dmg);
              window.FEEngine.updateHpRatios(unit.hp / unit.stats.hp, enemy.hp / enemy.maxHp);
            },
            onComplete() {
              const lvUps = window.FEProgression.grantExpAndLevelUp(catalog, unit, res.trainingExp);
              window.FEEngine.floatText('player', `+${res.trainingExp} Training`, '#93c5fd');
              for (const lu of lvUps) {
                if (window.FEAudio) window.FEAudio.play('levelUp');
                const statBadges = Object.entries(lu.gains).map(([k, v]) => `${k.toUpperCase()}+${v}`).join(' ');
                window.FEUI.showToast(`✨ ${hero?.name} LV ${lu.lv}!`, statBadges || 'Training Level Up!');
              }

              if (unit.hp <= 0) {
                unit.retreated = true;
                if (window.FEAudio) window.FEAudio.play('ko');
                const nextAlive = window.FEProgression.findAlivePartyMember(saveState);
                if (nextAlive) {
                  saveState.activeUnitId = nextAlive.id;
                  const nh = window.FEProgression.resolveCatalogHeroAndClass(catalog, nextAlive).hero;
                  window.FEUI.showToast('🛡️ Party Relay!', `${hero?.name} ถอยทัพ — ส่ง <b>${nh?.name}</b> ลงสู้ต่อ!`);
                } else {
                  // All 5 retreated -> Chapter Retry with full HP!
                  if (saveState.mode === 'tower') saveState.towerWave = 1;
                  else saveState.wave = 1;
                  window.FEProgression.healEntireParty(saveState);
                  saveState.currentEnemy = window.FEProgression.spawnNextEnemy(catalog, saveState);
                  window.FEUI.showToast('🔄 Chapter Retry!', 'ทีมถอยทัพครบ 5 คน — เริ่มด่านนี้ใหม่พร้อมฮีลเต็มทั้งทีม!');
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
