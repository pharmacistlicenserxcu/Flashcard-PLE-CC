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

  function getUnitSkillIds(catalog, unit) {
    if (Array.isArray(unit?.equippedSkills) && unit.equippedSkills.length) {
      return unit.equippedSkills;
    }
    const cls = getUnitCls(catalog, unit);
    return cls?.skill ? [cls.skill] : [];
  }

  function checkWeaponConditions(catalog, unit, itemDef) {
    if (!itemDef || itemDef.kind !== 'weapon') {
      return { usable: false, reasons: ['ไม่ใช่ไอเท็มประเภทอาวุธ'], unitRank: 'E', reqRank: 'E', reqType: '' };
    }
    const cls = getUnitCls(catalog, unit);
    if (!cls) {
      return { usable: false, reasons: ['ไม่พบข้อมูลคลาส'], unitRank: 'E', reqRank: itemDef.rank || 'E', reqType: itemDef.type || '' };
    }
    const reasons = [];
    const wTypes = cls.weaponTypes || [];
    if (!wTypes.includes(itemDef.type)) {
      reasons.push(`คลาสนี้ใช้ ${String(itemDef.type || '').toUpperCase()} ไม่ได้`);
    }
    const unitRank = rankFromWexp(unit.wexp?.[itemDef.type] || 0);
    const reqRank = itemDef.rank || 'E';
    if (rankIdx(unitRank) < rankIdx(reqRank)) {
      reasons.push(`ต้องใช้ Rank ${reqRank} (ปัจจุบัน ${unitRank})`);
    }
    const minTier = itemDef.minTier || (reqRank === 'S' ? 2 : 1);
    if ((cls.tier || 1) < minTier) {
      reasons.push(`ต้องเป็นคลาส Tier ${minTier}+ (Promote ก่อน)`);
    }
    if (Array.isArray(itemDef.prfHeroes) && itemDef.prfHeroes.length && !itemDef.prfHeroes.includes(unit.id)) {
      reasons.push('อาวุธเฉพาะตัว (Prf)');
    }
    return { usable: reasons.length === 0, reasons, unitRank, reqRank, reqType: itemDef.type };
  }

  function canUnitUseWeapon(catalog, unit, itemDef) {
    return checkWeaponConditions(catalog, unit, itemDef).usable;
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

  function getWeaponTriangleBonus(atkType, defType, atkWeaponDef) {
    const phys = { sword: 'axe', axe: 'lance', lance: 'sword' };
    const mag = { anima: 'light', light: 'dark', dark: 'anima' };
    const isReaver = !!atkWeaponDef?.traits?.includes('reaver');
    let adv = 0;
    if (phys[atkType] === defType || mag[atkType] === defType) adv = 1;
    else if (phys[defType] === atkType || mag[defType] === atkType) adv = -1;
    if (isReaver && adv !== 0) {
      return { hit: -adv * 30, dmg: -adv * 4, adv: -adv, reversed: true };
    }
    return { hit: adv * 15, dmg: adv * 2, adv, reversed: false };
  }

  function isMagicType(wtype) {
    return wtype === 'anima' || wtype === 'light' || wtype === 'dark';
  }

  function getEnemyTraits(catalog, enemy) {
    if (!enemy) return [];
    const eSpec = catalog?.enemies?.find((e) => e.id === enemy.id);
    const eCls = catalog?.classes?.[enemy.classId];
    const traits = new Set([
      ...(Array.isArray(enemy.traits) ? enemy.traits : []),
      ...(Array.isArray(eSpec?.traits) ? eSpec.traits : []),
    ]);
    const s = `${enemy.id || ''} ${enemy.classId || ''} ${enemy.title || ''} ${eCls?.name || ''}`.toLowerCase();
    const mt = String(eCls?.moveType || '').toLowerCase();
    if (/dragon|idunn|manakete|wyvern|draco/.test(s)) traits.add('dragon');
    if (/revenant|entombed|bonewalker|wight|bael|gargoyle|deathgoyle|cyclops|gorgon|maelduin|demon|duma|zombie|skeleton|necro|monster|dark-type|dismounted, monsters/.test(s) || mt === 'burrower') {
      traits.add('undead');
    }
    if (/knight|general|baron|great_knight|spartan|armor|hector|edelgard/.test(s) || mt === 'heavy') {
      traits.add('armor');
    }
    if (/cavalier|paladin|great_knight|dark_knight|gold_knight|ranger|valkyrie|maelduin|nomad|cavs|valks/.test(s) || mt === 'cavalry') {
      traits.add('cavalry');
    }
    if (/pegas|falco|wyvern|griffon|harrier|malig|dark_flier|gargoyle|deathgoyle|pegs/.test(s) || mt === 'flying') {
      traits.add('flying');
    }
    return Array.from(traits);
  }

  const EFF_LABELS = {
    dragon: 'มังกร',
    undead: 'Undead/ปีศาจ',
    armor: 'เกราะหนัก',
    cavalry: 'ทหารม้า',
    flying: 'หน่วยบิน',
  };

  function computeWeaponMatchup(catalog, unit, enemy, weaponDef) {
    const skillIds = getUnitSkillIds(catalog, unit);
    const eTraits = getEnemyTraits(catalog, enemy);
    const wepEff = Array.isArray(weaponDef?.effective) ? [...weaponDef.effective] : [];
    if (skillIds.includes('slayer') && !wepEff.includes('undead')) {
      wepEff.push('undead');
    }
    const matchedTraits = wepEff.filter((t) => eTraits.includes(t));
    const effMult = matchedTraits.length > 0 ? 2 : 1;
    const isMagicAtk = isMagicType(weaponDef?.type) || !!weaponDef?.traits?.includes('magic');
    const isDrain = !!weaponDef?.traits?.includes('drain') || weaponDef?.id === 'nosferatu';
    const isBrave = !!weaponDef?.traits?.includes('brave') || !!weaponDef?.id?.startsWith('brave_');
    const isReaver = !!weaponDef?.traits?.includes('reaver');
    const isPierceRes = !!weaponDef?.traits?.includes('pierceRes') || weaponDef?.id === 'luna_tome';
    const isDevil = !!weaponDef?.traits?.includes('devil');
    const statBonus = weaponDef?.statBonus || {};

    const eCls = catalog?.classes?.[enemy?.classId];
    const eType = enemy?.weaponType || eCls?.weaponTypes?.[0] || 'axe';
    const tri = getWeaponTriangleBonus(weaponDef?.type || 'sword', eType, weaponDef);

    const activeTags = [];
    if (matchedTraits.length) {
      activeTags.push(`⚡ x2 ${matchedTraits.map((t) => EFF_LABELS[t] || t).join('/')}`);
    }
    if (tri.reversed) activeTags.push(tri.adv > 0 ? '🔄 สามเหลี่ยมกลับด้าน ▲' : '🔄 สามเหลี่ยมกลับด้าน ▼');
    if (weaponDef?.traits?.includes('magic')) activeTags.push('✨ ตีเวท RES');
    if (isDrain) activeTags.push('🩸 ดูดเลือด');
    if (isBrave) activeTags.push('⚔️ ตี 2 รอบ');
    if (isPierceRes) activeTags.push('💥 เจาะ RES');

    return {
      effMult,
      matchedTraits,
      eTraits,
      isMagicAtk,
      isDrain,
      isBrave,
      isReaver,
      isPierceRes,
      isDevil,
      statBonus,
      tri,
      activeTags,
    };
  }

  function computePassiveBonuses(catalog, unit, weaponDef) {
    const ids = new Set(getUnitSkillIds(catalog, unit));
    const sb = weaponDef?.statBonus || {};
    const lowHp = unit.hp < unit.stats.hp * 0.5;
    return {
      atk: (ids.has('death_blow') ? 4 : 0) + (ids.has('weapon_faire') ? 4 : 0),
      hit: ids.has('weapon_faire') ? 5 : 0,
      crit: (ids.has('vantage') && lowHp ? 15 : 0) + (ids.has('wrath') && lowHp ? 25 : 0) + (ids.has('death_blow') ? 8 : 0),
      spd: sb.spd || 0,
      skl: sb.skl || 0,
      lck: sb.lck || 0,
      def: sb.def || 0,
      res: sb.res || 0,
      avo: sb.avo || 0,
      paragon: ids.has('paragon'),
      renewal: ids.has('renewal'),
      miracle: ids.has('miracle'),
      greatShield: ids.has('great_shield'),
      adept: ids.has('adept'),
    };
  }

  function computeHitRates(catalog, unit, enemy, weaponDef, matchup, passive) {
    const tri = matchup.tri;
    const sBonus = rankFromWexp(unit.wexp?.[weaponDef?.type] || 0) === 'S' ? 5 : 0;
    const effSkl = (unit.stats.skl || 0) + (passive.skl || 0);
    const effLck = (unit.stats.lck || 0) + (passive.lck || 0);
    const effSpd = (unit.stats.spd || 0) + (passive.spd || 0);

    const pAcc = (weaponDef?.hit || 85) + effSkl * 2 + Math.floor(effLck / 2) + (tri.hit || 0) + sBonus + (passive.hit || 0);
    const eAvo = (enemy.stats.spd || 0) * 2 + (enemy.stats.lck || 0);
    const pHit = Math.min(100, Math.max(25, Math.round(pAcc - eAvo)));

    const eCls = catalog?.classes?.[enemy?.classId];
    const eType = enemy?.weaponType || eCls?.weaponTypes?.[0] || 'axe';
    const eDefaultWeapon = catalog?.items?.find((i) => i.kind === 'weapon' && i.type === eType && i.rank === (enemy.isBoss ? 'C' : 'E'));
    const eAcc = (eDefaultWeapon?.hit || 78) + (enemy.stats.skl || 0) * 2 + Math.floor((enemy.stats.lck || 0) / 2) - (tri.hit || 0);
    const pAvo = effSpd * 2 + effLck + (passive.avo || 0);
    const eHit = Math.min(95, Math.max(15, Math.round(eAcc - pAvo)));

    return { pHit, eHit, eDefaultWeapon, eType, sBonus };
  }

  const PROC_PRIORITY = ['lethality', 'aether', 'astra', 'dragon_fang', 'ignis', 'vengeance', 'sure_shot', 'luna', 'flare', 'sol', 'pierce'];

  function rollSkillProc(catalog, unit, passiveStats) {
    const equipped = new Set(getUnitSkillIds(catalog, unit));
    const effSkl = (unit.stats.skl || 0) + (passiveStats?.skl || 0);
    for (const skillId of PROC_PRIORITY) {
      if (!equipped.has(skillId)) continue;
      const skillDef = catalog?.skills?.[skillId];
      if (!skillDef) continue;
      let chance = 0;
      if (skillDef.proc === 'skl') chance = effSkl;
      else if (skillDef.proc === 'skl_half') chance = Math.max(8, Math.floor(effSkl * 0.6));
      else if (skillDef.proc === 'skl_quarter') chance = Math.max(5, Math.floor(effSkl * 0.35));
      else if (skillDef.proc === 'def') chance = (unit.stats.def || 0) + (passiveStats?.def || 0);
      if (chance > 0 && Math.random() * 100 < chance) return skillDef;
    }
    return null;
  }

  function computePlayerHit(catalog, unit, enemy, weaponDef, streak, skillProc, matchup, passive) {
    const tri = matchup.tri;
    const sBonus = rankFromWexp(unit.wexp?.[weaponDef.type] || 0) === 'S' ? 5 : 0;
    const effSkl = (unit.stats.skl || 0) + passive.skl;

    let atkPower = (unit.stats.atk || 0) + passive.atk + (weaponDef.mt || 0) * matchup.effMult + tri.dmg;
    if (skillProc?.id === 'dragon_fang') atkPower += Math.floor((unit.stats.atk || 0) * 0.5);
    if (skillProc?.id === 'ignis') atkPower += Math.floor(Math.max(unit.stats.res || 0, unit.stats.def || 0) * 0.5);
    if (skillProc?.id === 'vengeance') atkPower += Math.floor(Math.max(0, (unit.stats.hp || 0) - (unit.hp || 0)) * 0.5);

    let defStat = matchup.isMagicAtk ? (enemy.stats.res || 0) : (enemy.stats.def || 0);
    if (matchup.isPierceRes && matchup.isMagicAtk) defStat = 0;
    if (skillProc && (skillProc.id === 'luna' || skillProc.id === 'pierce' || skillProc.id === 'aether')) {
      defStat = 0;
    } else if (skillProc && skillProc.id === 'flare') {
      defStat = Math.floor(defStat * 0.5);
    }

    let baseDmg = Math.max(1, atkPower - defStat);
    if (skillProc?.id === 'astra') baseDmg = Math.max(1, Math.floor(baseDmg * 0.55));
    if (skillProc?.id === 'sure_shot') baseDmg = Math.max(1, Math.floor(baseDmg * 1.3));
    if (skillProc?.id === 'lethality') {
      baseDmg = enemy.isBoss ? Math.floor(baseDmg * 2.5) : enemy.hp;
    }

    const rates = computeHitRates(catalog, unit, enemy, weaponDef, matchup, passive);
    const hitRate = skillProc?.id === 'sure_shot' ? 100 : rates.pHit;
    // Direct 1RN roll matching the exact displayed HIT percentage
    const guaranteedHit = skillProc?.id === 'sure_shot' || (streak > 0 && streak % 5 === 0) || hitRate >= 100;
    const roll = Math.random() * 100;
    const dodged = !guaranteedHit && (roll >= hitRate);
    if (dodged) {
      return { dmg: 0, isCrit: false, dodged: true, hitRate, tri, magic: matchup.isMagicAtk };
    }

    const critChance = Math.min(85, Math.floor(effSkl / 2) + (weaponDef.crit || 0) + sBonus + passive.crit + Math.min(20, streak * 3));
    const guaranteedCrit = streak > 0 && streak % 5 === 0;
    const isCrit = guaranteedCrit || (Math.random() * 100 < critChance);
    const finalDmg = isCrit ? baseDmg * 3 : baseDmg;

    return { dmg: finalDmg, isCrit, dodged: false, hitRate, tri, magic: matchup.isMagicAtk };
  }

  function getBattleForecast(catalog, unit, enemy, streak = 0) {
    if (!unit || !enemy) {
      return {
        pHit: 90, pDmg: 8, pCrit: 5, pTri: 0, pWeapon: RUSTY_FALLBACK,
        eHit: 75, eDmg: 5, eCrit: 0, eTri: 0, eWeaponName: 'Strike', eWeaponIcon: '',
        effMult: 1, matchedTraits: [], activeTags: [], unitRank: 'E',
      };
    }
    const eq = getEquippedWeapon(catalog, unit);
    const cls = getUnitCls(catalog, unit);
    const weaponDef = eq ? eq.def : { ...RUSTY_FALLBACK, type: cls?.weaponTypes?.[0] || 'sword' };
    const matchup = computeWeaponMatchup(catalog, unit, enemy, weaponDef);
    const passive = computePassiveBonuses(catalog, unit, weaponDef);
    const tri = matchup.tri;
    const unitRank = rankFromWexp(unit.wexp?.[weaponDef.type] || 0);
    const rates = computeHitRates(catalog, unit, enemy, weaponDef, matchup, passive);
    const sBonus = rates.sBonus;
    const effSkl = (unit.stats.skl || 0) + passive.skl;

    const defStat = (matchup.isPierceRes && matchup.isMagicAtk)
      ? 0
      : (matchup.isMagicAtk ? (enemy.stats.res || 0) : (enemy.stats.def || 0));
    const pDmg = Math.max(1, (unit.stats.atk || 0) + passive.atk + (weaponDef.mt || 0) * matchup.effMult + tri.dmg - defStat);
    const pHit = rates.pHit;
    const pCrit = Math.min(85, Math.floor(effSkl / 2) + (weaponDef.crit || 0) + sBonus + passive.crit + Math.min(20, streak * 3));

    const eCls = catalog.classes?.[enemy.classId];
    const eType = rates.eType;
    const eMagic = isMagicType(eType) || enemy.classId?.includes('dragon') || enemy.classId?.includes('demon');
    const uDef = (unit.stats.def || 0) + passive.def;
    const uRes = (unit.stats.res || 0) + passive.res;
    const eDmg = Math.max(2, (enemy.stats.atk || 0) + 5 - tri.dmg - (eMagic ? uRes : uDef));
    const eHit = rates.eHit;
    const eCrit = enemy.isBoss ? Math.max(5, Math.floor((enemy.stats.skl || 0) / 3)) : 0;

    const eDefaultWeapon = rates.eDefaultWeapon;

    return {
      pHit, pDmg, pCrit, pTri: tri.adv, pWeapon: weaponDef,
      eHit, eDmg, eCrit, eTri: -tri.adv,
      eWeaponName: enemy.isEpicBoss ? 'Dark Breath' : (eDefaultWeapon?.name || (eType.toUpperCase() + ' Strike')),
      eWeaponIcon: eDefaultWeapon?.icon || '',
      effMult: matchup.effMult,
      matchedTraits: matchup.matchedTraits,
      activeTags: matchup.activeTags,
      unitRank,
    };
  }

  function consumeWeaponUse(catalog, unit, equipped) {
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
    EFF_LABELS,
    rankFromWexp,
    rankIdx,
    getItemDef,
    getUnitSkillIds,
    checkWeaponConditions,
    canUnitUseWeapon,
    getEquippedWeapon,
    getEnemyTraits,
    computeWeaponMatchup,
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
      const matchup = computeWeaponMatchup(catalog, unit, enemy, weaponDef);
      const passive = computePassiveBonuses(catalog, unit, weaponDef);
      const skillProc = rollSkillProc(catalog, unit, passive);

      const effSpd = (unit.stats.spd || 0) + passive.spd;
      const adeptExtra = passive.adept && (Math.random() * 100 < effSpd) ? 1 : 0;
      const doubleFactor = (effSpd - (enemy.stats.spd || 0) >= 4 ? 2 : 1) * (matchup.isBrave ? 2 : 1);
      const totalSwings = skillProc?.id === 'astra' ? 5 : (doubleFactor + adeptExtra);

      const hits = [];
      let simEnemyHp = enemy.hp;
      let totalDmgDealt = 0;
      let healedHp = passive.renewal ? Math.max(1, Math.round((unit.stats.hp || 20) * 0.15)) : 0;
      let backfireDmg = 0;
      const brokenItems = [];
      const rankUps = [];

      for (let i = 0; i < totalSwings; i++) {
        if (simEnemyHp <= 0) break;
        const calc = computePlayerHit(catalog, unit, enemy, weaponDef, state.combo, skillProc, matchup, passive);
        if (!calc.dodged) {
          simEnemyHp = Math.max(0, simEnemyHp - calc.dmg);
          totalDmgDealt += calc.dmg;

          if (skillProc && (skillProc.id === 'sol' || skillProc.id === 'aether' || skillProc.id === 'flare')) {
            healedHp += Math.max(1, Math.floor(calc.dmg * 0.5));
          } else if (matchup.isDrain) {
            healedHp += Math.max(1, Math.floor(calc.dmg * 0.5));
          }

          if (matchup.isDevil && backfireDmg === 0) {
            const risk = Math.max(4, 20 - ((unit.stats.lck || 0) + passive.lck));
            if (Math.random() * 100 < risk && unit.hp > 1) {
              backfireDmg = Math.min(unit.hp - 1, Math.max(2, Math.floor(calc.dmg * 0.3)));
            }
          }
        }

        const br = consumeWeaponUse(catalog, unit, equipped);
        if (br.broke) brokenItems.push(br);

        const rUp = addWexp(unit, weaponDef.type, 3);
        if (rUp) rankUps.push({ type: weaponDef.type, rank: rUp });

        hits.push({
          dmg: calc.dmg,
          isCrit: calc.isCrit,
          dodged: !!calc.dodged,
          spellType: weaponDef.spellVfx || (calc.magic ? (isMagicType(weaponDef.type) || weaponDef.type === 'breath' ? weaponDef.type : 'sword_wave') : null),
          weaponType: weaponDef.type || 'sword',
          weaponId: weaponDef.id || '',
          isEffective: matchup.effMult > 1,
          isBrave: !!matchup.isBrave,
          isSkill: i === 0 && !!skillProc,
          skillData: i === 0 ? skillProc : null,
        });
      }

      const enemyDefeated = simEnemyHp <= 0;
      const lvDiff = (enemy.lv || 1) - (unit.lv || 1);
      let baseExp = 9;
      if (enemyDefeated) {
        if (enemy.isBoss) {
          const bossRaw = 48 + lvDiff * 2 + (enemy.isEpicBoss ? 6 : 0);
          baseExp = lvDiff < -4
            ? Math.max(20, 45 + (lvDiff + 4) * 3)
            : Math.max(45, Math.min(60, bossRaw));
        } else {
          const killRaw = 25 + lvDiff;
          if (lvDiff < -3) {
            baseExp = Math.max(8, 22 + (lvDiff + 3) * 2);
          } else if (lvDiff > 3) {
            baseExp = Math.min(34, killRaw);
          } else {
            baseExp = Math.max(22, Math.min(28, killRaw));
          }
        }
      } else {
        baseExp = lvDiff < -3
          ? Math.max(4, 8 + (lvDiff + 3))
          : Math.max(8, Math.min(10, 9 + Math.round(lvDiff * 0.5)));
      }
      if (passive.paragon) baseExp = Math.round(baseExp * 1.5);
      const rewardChapter = state.mode === 'replay' ? state.replayChapter : state.chapter;
      const goldEarned = enemyDefeated ? (enemy.isBoss ? 180 + rewardChapter * 35 : 45 + rewardChapter * 8) : 12;

      return {
        hits,
        totalDmgDealt,
        healedHp,
        backfireDmg,
        effMult: matchup.effMult,
        matchedTraits: matchup.matchedTraits,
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
      const equipped = getEquippedWeapon(catalog, unit);
      const unitWeapon = equipped ? equipped.def : { ...RUSTY_FALLBACK, type: getUnitCls(catalog, unit)?.weaponTypes?.[0] || 'sword' };
      const matchup = computeWeaponMatchup(catalog, unit, enemy, unitWeapon);
      const passive = computePassiveBonuses(catalog, unit, unitWeapon);
      const rates = computeHitRates(catalog, unit, enemy, unitWeapon, matchup, passive);
      const enemyType = rates.eType;
      const tri = matchup.tri;

      const uDef = (unit.stats.def || 0) + passive.def;
      const uRes = (unit.stats.res || 0) + passive.res;
      const uLck = (unit.stats.lck || 0) + passive.lck;

      const blocked = passive.greatShield && Math.random() * 100 < uDef;
      const dodged = !blocked && (Math.random() * 100 >= rates.eHit);

      const magic = isMagicType(enemyType) || enemyCls?.id?.includes('dragon') || enemyCls?.id?.includes('demon');
      const rawDmg = Math.max(2, (enemy.stats.atk || 0) + 5 - tri.dmg - (magic ? uRes : uDef));
      let dmg = (dodged || blocked) ? 0 : rawDmg;
      let miracleTriggered = false;
      if (dmg >= unit.hp && unit.hp > 1 && passive.miracle && (Math.random() * 100 < Math.max(12, uLck * 2))) {
        dmg = unit.hp - 1;
        miracleTriggered = true;
      }

      const spellType = enemy.isEpicBoss
        ? 'dark_breath'
        : (rates.eDefaultWeapon?.spellVfx || (isMagicType(enemyType) ? enemyType : (enemyCls?.id?.includes('dragon') ? 'breath' : (enemyCls?.id?.includes('demon') ? 'dark' : null))));

      const uLvDiff = (enemy.lv || 1) - (unit.lv || 1);
      let trainingExp = uLvDiff <= -4 ? 3 : (uLvDiff >= 2 ? 5 : 4);
      if (passive.paragon) trainingExp = Math.round(trainingExp * 1.5);

      return {
        dodged,
        blocked,
        miracleTriggered,
        dmg,
        trainingExp,
        enemyType,
        spellType,
      };
    },
  };

  window.FECombat = FECombat;
})();
