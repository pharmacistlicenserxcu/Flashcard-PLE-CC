/**
 * Fire Emblem GBA Combat Engine:
 * Weapon Triangle, Double Attack, Critical/Streak, Class Skill Procs,
 * Weapon Rank (E->S), Durability & Break Fallback, Anti-Spam Guard,
 * and Party Relay KO / Chapter Retry.
 */
(function () {
  const RANK_ORDER = ['E', 'D', 'C', 'B', 'A', 'S'];
  const WEXP_THRESHOLDS = { E: 0, D: 15, C: 40, B: 75, A: 120, S: 180 };

  const RUSTY_FALLBACK = {
    id: '__rusty',
    name: 'Rusty Blade',
    kind: 'weapon',
    type: 'sword',
    rank: 'E',
    mt: 2,
    hit: 80,
    crit: 0,
    uses: 999,
    maxUses: 999,
    repairable: false,
    infinite: true,
    icon: '',
  };

  let lastActionAt = 0;
  let currentCardId = null;
  let flippedCurrent = false;
  const ratedSessionCards = new Set();

  function rankFromWexp(wexp) {
    let r = 'E';
    for (const k of RANK_ORDER) {
      if ((wexp || 0) >= WEXP_THRESHOLDS[k]) r = k;
    }
    return r;
  }

  function rankIdx(r) {
    const idx = RANK_ORDER.indexOf(r || 'E');
    return idx >= 0 ? idx : 0;
  }

  function getItemDef(catalog, itemId) {
    return catalog?.items?.find((x) => x.id === itemId) || null;
  }

  function getUnitCls(catalog, unit) {
    if (!unit) return null;
    if (catalog?.classes?.[unit.classId]) return catalog.classes[unit.classId];
    return window.FEProgression?.resolveCatalogHeroAndClass?.(catalog, unit)?.cls || null;
  }

  function canUnitUseWeapon(catalog, unit, itemDef) {
    if (!itemDef || itemDef.kind !== 'weapon') return false;
    const cls = getUnitCls(catalog, unit);
    if (!cls) return false;
    if (!cls.weaponTypes.includes(itemDef.type)) return false;
    const unitRank = rankFromWexp(unit.wexp?.[itemDef.type] || 0);
    return rankIdx(unitRank) >= rankIdx(itemDef.rank);
  }

  function getEquippedWeapon(catalog, unit) {
    if (!unit || !Array.isArray(unit.inv)) return null;
    for (let i = 0; i < unit.inv.length; i++) {
      const slot = unit.inv[i];
      if (!slot) continue;
      const def = getItemDef(catalog, slot.id);
      if (!def || def.kind !== 'weapon') continue;
      if (!def.infinite && slot.uses <= 0) continue;
      if (canUnitUseWeapon(catalog, unit, def)) {
        return { slotIndex: i, slot, def };
      }
    }
    return null;
  }

  function getWeaponTriangleBonus(atkType, defType) {
    const phys = { sword: 'axe', axe: 'lance', lance: 'sword' };
    const mag = { anima: 'light', light: 'dark', dark: 'anima' };
    if (phys[atkType] === defType || mag[atkType] === defType) return { hit: 15, dmg: 2, adv: 1 };
    if (phys[defType] === atkType || mag[defType] === atkType) return { hit: -15, dmg: -2, adv: -1 };
    return { hit: 0, dmg: 0, adv: 0 };
  }

  function isMagicType(wtype) {
    return wtype === 'anima' || wtype === 'light' || wtype === 'dark';
  }

  function rollSkillProc(catalog, unit, skillId) {
    if (!skillId || skillId === 'vantage') return null;
    const skillDef = catalog?.skills?.[skillId];
    if (!skillDef) return null;
    let chance = 0;
    if (skillDef.proc === 'skl') chance = unit.stats.skl;
    else if (skillDef.proc === 'skl_half') chance = Math.max(8, Math.floor(unit.stats.skl * 0.6));
    else if (skillDef.proc === 'skl_quarter') chance = Math.max(5, Math.floor(unit.stats.skl * 0.35));
    else if (skillDef.proc === 'def') chance = unit.stats.def;
    if (Math.random() * 100 < chance) return skillDef;
    return null;
  }

  function computePlayerHit(catalog, unit, enemy, weaponDef, streak, skillProc) {
    const enemyCls = catalog.classes[enemy.classId];
    const enemyType = enemyCls?.weaponTypes?.[0] || 'axe';
    const tri = getWeaponTriangleBonus(weaponDef.type, enemyType);
    const sBonus = rankFromWexp(unit.wexp?.[weaponDef.type] || 0) === 'S' ? 5 : 0;
    const magic = isMagicType(weaponDef.type);

    let effMult = 1;
    if (weaponDef.effective?.includes('armor') && ['knight', 'general', 'baron', 'great_knight'].includes(enemy.classId)) {
      effMult = 2;
    }

    let atkPower = unit.stats.atk + weaponDef.mt * effMult + tri.dmg;
    let defStat = magic ? enemy.stats.res : enemy.stats.def;
    if (skillProc && (skillProc.id === 'luna' || skillProc.id === 'pierce' || skillProc.id === 'aether')) {
      defStat = 0;
    } else if (skillProc && skillProc.id === 'flare') {
      defStat = Math.floor(defStat * 0.5);
    }

    let baseDmg = Math.max(1, atkPower - defStat);
    if (skillProc?.id === 'astra') baseDmg = Math.max(1, Math.floor(baseDmg * 0.55));
    if (skillProc?.id === 'lethality') {
      baseDmg = enemy.isBoss ? Math.floor(baseDmg * 2.5) : enemy.hp;
    }

    const vantageCrit = catalog.classes[unit.classId]?.skill === 'vantage' && unit.hp < unit.stats.hp * 0.5 ? 10 : 0;
    const critChance = Math.min(85, Math.floor(unit.stats.skl / 2) + (weaponDef.crit || 0) + sBonus + vantageCrit + Math.min(20, streak * 3));
    const guaranteedCrit = streak > 0 && streak % 5 === 0;
    const isCrit = guaranteedCrit || (Math.random() * 100 < critChance);
    const finalDmg = isCrit ? baseDmg * 3 : baseDmg;

    const hitRate = Math.min(100, Math.max(55, weaponDef.hit + unit.stats.skl * 2 + tri.hit + sBonus - enemy.stats.spd * 2));
    return { dmg: finalDmg, isCrit, hitRate, tri, magic };
  }

  function getBattleForecast(catalog, unit, enemy, streak = 0) {
    if (!unit || !enemy) {
      return {
        pHit: 90, pDmg: 8, pCrit: 5, pTri: 0, pWeapon: RUSTY_FALLBACK,
        eHit: 75, eDmg: 5, eCrit: 0, eTri: 0, eWeaponName: 'Strike', eWeaponIcon: '',
      };
    }
    const eq = getEquippedWeapon(catalog, unit);
    const cls = getUnitCls(catalog, unit);
    const weaponDef = eq ? eq.def : { ...RUSTY_FALLBACK, type: cls?.weaponTypes?.[0] || 'sword' };
    const eCls = catalog.classes?.[enemy.classId];
    const eType = eCls?.weaponTypes?.[0] || 'axe';
    const tri = getWeaponTriangleBonus(weaponDef.type, eType);
    const sBonus = rankFromWexp(unit.wexp?.[weaponDef.type] || 0) === 'S' ? 5 : 0;
    const magic = isMagicType(weaponDef.type);

    let effMult = 1;
    if (weaponDef.effective?.includes('armor') && ['knight', 'general', 'baron', 'great_knight'].includes(enemy.classId)) {
      effMult = 2;
    }
    const pDmg = Math.max(1, unit.stats.atk + weaponDef.mt * effMult + tri.dmg - (magic ? enemy.stats.res : enemy.stats.def));
    const pHit = Math.min(100, Math.max(55, weaponDef.hit + unit.stats.skl * 2 + tri.hit + sBonus - enemy.stats.spd * 2));
    const pCrit = Math.min(85, Math.floor(unit.stats.skl / 2) + (weaponDef.crit || 0) + sBonus + Math.min(20, streak * 3));

    const eMagic = isMagicType(eType) || enemy.classId?.includes('dragon') || enemy.classId?.includes('demon');
    const eDmg = Math.max(2, enemy.stats.atk + 5 - tri.dmg - (eMagic ? unit.stats.res : unit.stats.def));
    const eHit = Math.min(95, Math.max(25, 80 + enemy.stats.skl * 2 - tri.hit - (unit.stats.spd * 2 + unit.stats.lck)));
    const eCrit = enemy.isBoss ? Math.max(5, Math.floor(enemy.stats.skl / 3)) : 0;

    const eDefaultWeapon = catalog.items?.find((i) => i.kind === 'weapon' && i.type === eType && i.rank === (enemy.isBoss ? 'C' : 'E'));

    return {
      pHit, pDmg, pCrit, pTri: tri.adv, pWeapon: weaponDef,
      eHit, eDmg, eCrit, eTri: -tri.adv,
      eWeaponName: enemy.isEpicBoss ? 'Dark Breath' : (eDefaultWeapon?.name || (eType.toUpperCase() + ' Strike')),
      eWeaponIcon: eDefaultWeapon?.icon || '',
    };
  }

  function consumeWeaponUse(catalog, unit, equipped) {
    // Weapons never break (infinite durability)
    if (!equipped || equipped.def?.kind === 'weapon' || equipped.def?.infinite) {
      return { broke: false, brokenName: '' };
    }
    equipped.slot.uses = Math.max(0, equipped.slot.uses - 1);
    if (equipped.slot.uses > 0) return { broke: false, brokenName: '' };
    const name = equipped.def.name;
    unit.inv.splice(equipped.slotIndex, 1);
    return { broke: true, depleted: false, brokenName: name };
  }

  function addWexp(unit, wtype, amount) {
    if (!wtype || wtype === 'item') return null;
    unit.wexp = unit.wexp || {};
    const prevRank = rankFromWexp(unit.wexp[wtype] || 0);
    unit.wexp[wtype] = Math.min(220, (unit.wexp[wtype] || 0) + amount);
    const newRank = rankFromWexp(unit.wexp[wtype]);
    return newRank !== prevRank ? newRank : null;
  }

  const FECombat = {
    RANK_ORDER,
    WEXP_THRESHOLDS,
    RUSTY_FALLBACK,
    rankFromWexp,
    rankIdx,
    getItemDef,
    canUnitUseWeapon,
    getEquippedWeapon,
    getWeaponTriangleBonus,
    getBattleForecast,

    onCardShown(card) {
      currentCardId = card ? card.id : null;
      flippedCurrent = false;
    },
    onCardFlipped(card) {
      if (card && card.id === currentCardId) {
        flippedCurrent = true;
      } else {
        flippedCurrent = true;
      }
    },
    resetSessionGuard() {
      ratedSessionCards.clear();
      flippedCurrent = false;
      lastActionAt = 0;
    },
    checkAntiSpam(card) {
      const now = Date.now();
      if (!flippedCurrent) {
        return { allowed: false, reason: 'unflipped', msg: 'พลิกดูเฉลยก่อนโจมตี' };
      }
      if (now - lastActionAt < 300) {
        return { allowed: false, reason: 'cooldown', msg: 'รอจังหวะสักครู่...' };
      }
      if (card?.id && ratedSessionCards.has(card.id)) {
        return { allowed: false, reason: 'duplicate', msg: 'การ์ดใบนี้โจมตีไปแล้วในรอบนี้' };
      }
      return { allowed: true };
    },
    markActionCommitted(card) {
      lastActionAt = Date.now();
      if (card?.id) ratedSessionCards.add(card.id);
    },

    executeConfidentTurn(catalog, state, unit, enemy) {
      state.combo = (state.combo || 0) + 1;
      const equipped = getEquippedWeapon(catalog, unit);
      const cls = getUnitCls(catalog, unit);
      const weaponDef = equipped ? equipped.def : { ...RUSTY_FALLBACK, type: cls?.weaponTypes?.[0] || 'sword' };
      const skillProc = rollSkillProc(catalog, unit, cls?.skill);

      const totalSwings = skillProc?.id === 'astra'
        ? 5
        : ((unit.stats.spd - enemy.stats.spd >= 4 ? 2 : 1) * (weaponDef.id?.startsWith('brave_') ? 2 : 1));

      const hits = [];
      let simEnemyHp = enemy.hp;
      let totalDmgDealt = 0;
      let healedHp = 0;
      const brokenItems = [];
      const rankUps = [];

      for (let i = 0; i < totalSwings; i++) {
        if (simEnemyHp <= 0) break;
        const calc = computePlayerHit(catalog, unit, enemy, weaponDef, state.combo, skillProc);
        simEnemyHp = Math.max(0, simEnemyHp - calc.dmg);
        totalDmgDealt += calc.dmg;

        if (skillProc && (skillProc.id === 'sol' || skillProc.id === 'aether' || skillProc.id === 'flare')) {
          healedHp += Math.max(1, Math.floor(calc.dmg * 0.5));
        } else if (weaponDef.id === 'nosferatu') {
          healedHp += Math.max(1, Math.floor(calc.dmg * 0.5));
        }

        const br = consumeWeaponUse(catalog, unit, equipped);
        if (br.broke) brokenItems.push(br);

        const rUp = addWexp(unit, weaponDef.type, 3);
        if (rUp) rankUps.push({ type: weaponDef.type, rank: rUp });

        hits.push({
          dmg: calc.dmg,
          isCrit: calc.isCrit,
          spellType: calc.magic ? weaponDef.type : (enemy.isEpicBoss ? null : null),
          isSkill: i === 0 && !!skillProc,
          skillData: i === 0 ? skillProc : null,
        });
      }

      const enemyDefeated = simEnemyHp <= 0;
      const lvDiff = Math.max(-5, enemy.lv - unit.lv);
      const baseExp = Math.max(14, Math.min(60, 24 + lvDiff * 4 + (enemyDefeated ? 16 : 0)));
      const goldEarned = enemyDefeated ? (enemy.isBoss ? 180 + state.chapter * 35 : 45 + state.chapter * 8) : 12;

      return {
        hits,
        totalDmgDealt,
        healedHp,
        enemyDefeated,
        expGained: baseExp,
        goldEarned,
        brokenItems,
        rankUps,
        weaponUsed: weaponDef,
      };
    },

    executeUnsureTurn(catalog, state, unit, enemy) {
      state.combo = 0;
      const enemyCls = catalog.classes[enemy.classId];
      const enemyType = enemyCls?.weaponTypes?.[0] || 'axe';
      const equipped = getEquippedWeapon(catalog, unit);
      const unitType = equipped ? equipped.def.type : (getUnitCls(catalog, unit)?.weaponTypes?.[0] || 'sword');
      const tri = getWeaponTriangleBonus(enemyType, unitType);

      const unitCls = getUnitCls(catalog, unit);
      const blocked = unitCls?.skill === 'great_shield' && Math.random() * 100 < unit.stats.def;

      const dodgeChance = Math.min(70, Math.max(20, (unit.stats.spd * 2 + unit.stats.lck) - (enemy.stats.skl + 15 + tri.hit * 0.5)));
      const dodged = !blocked && (Math.random() * 100 < dodgeChance);

      const magic = isMagicType(enemyType) || enemyCls?.id?.includes('dragon') || enemyCls?.id?.includes('demon');
      const rawDmg = Math.max(2, enemy.stats.atk + 5 + tri.dmg - (magic ? unit.stats.res : unit.stats.def));
      const dmg = (dodged || blocked) ? 0 : rawDmg;

      const trainingExp = Math.max(8, Math.floor((20 + Math.max(0, enemy.lv - unit.lv) * 2) * 0.4));

      return {
        dodged,
        blocked,
        dmg,
        trainingExp,
        enemyType,
      };
    },
  };

  window.FECombat = FECombat;
})();
