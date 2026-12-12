/**
 * Fire Emblem GBA Progression Engine:
 * 5 Starters, Infinite Chapters, Defeat-to-Recruit, Tower of Valni,
 * Per-Unit Level Up & Split Promotion, Bag/Convoy & 3-Tab FE8 Shop.
 */
(function () {
  const DEFAULT_STARTER_IDS = ['lyn', 'franz', 'ross', 'lute', 'neimi'];
  const STARTER_WEAPONS = {
    myrmidon: 'iron_sword',
    cavalier: 'iron_lance',
    fighter: 'iron_axe',
    mage: 'fire',
    archer: 'iron_bow',
    soldier: 'iron_lance',
    knight: 'iron_lance',
    pegasus_knight: 'iron_lance',
    wyvern_rider: 'iron_lance',
    monk: 'lightning',
    shaman: 'flux',
    brawler: 'iron_axe',
    swordmaster: 'steel_sword',
    assassin: 'killing_edge',
    vanguard: 'steel_sword',
    lord_hector: 'steel_axe',
    lord_eliwood: 'steel_sword',
    lord_ephraim: 'steel_lance',
    lord_eirika: 'steel_sword',
    lord_roy: 'steel_sword',
    lord_chrom: 'steel_sword',
    lord_alm: 'steel_sword',
    lord_micaiah: 'shine',
    lord_camilla: 'steel_axe',
    lord_edelgard: 'steel_axe',
    halberdier: 'steel_lance',
    falcoknight: 'steel_lance',
    wyvern_lord: 'steel_lance',
    paladin: 'steel_lance',
    general: 'steel_lance',
    sniper: 'steel_bow',
    bishop: 'shine',
    druid: 'luna_tome',
    manakete: 'fire',
    fan_beatrix: 'steel_sword',
    fan_sephiroth: 'killing_edge',
    fan_youli: 'shine',
    fan_dancer: 'iron_sword',
    trueblade: 'silver_sword',
    dread_fighter: 'steel_sword',
    fan_witch: 'flux',
    kitsune: 'iron_sword',
  };

  function cloneStats(s) {
    return {
      hp: s.hp || 18,
      atk: s.atk || 6,
      skl: s.skl || 6,
      spd: s.spd || 6,
      lck: s.lck || 4,
      def: s.def || 4,
      res: s.res || 2,
    };
  }

  function resolveCatalogHeroAndClass(catalog, unitOrId) {
    const uid = typeof unitOrId === 'string' ? unitOrId : unitOrId?.id;
    const hero = catalog.heroes.find((h) => h.id === uid);
    if (hero) {
      const cid = typeof unitOrId === 'object' && unitOrId?.classId ? unitOrId.classId : hero.classId;
      return { hero, cls: catalog.classes[cid], isVault: false };
    }
    const repo = window.FE_FULL_REPO;
    const entry = repo?.entries?.find((e) => e.id === uid);
    if (entry) {
      const varIdx = (typeof unitOrId === 'object' ? unitOrId?.variantIdx : 0) || 0;
      const variant = entry.v[varIdx] || entry.v[0] || ['Default', '', ''];
      const catName = repo.categories?.[entry.c] || 'Custom';
      const statsObj = {
        hp: entry.b[0], atk: entry.b[1], skl: entry.b[2],
        spd: entry.b[3], lck: entry.b[4], def: entry.b[5], res: entry.b[6],
      };
      return {
        isVault: true,
        hero: {
          id: entry.id,
          name: entry.n,
          title: entry.a || 'FEUniverse Custom',
          classId: entry.id,
          portrait: entry.p,
          bio: `หมวด: ${catName} · ผู้สร้าง: ${entry.a} (${entry.v.length} รูปแบบอาวุธ)`,
          quotes: {
            intro: 'เตรียมรับมือไว้ให้ดี!',
            defeat: 'ฝีมือไม่ธรรมดาเลย...',
            recruit: 'ร่วมเดินทางไปด้วยกันเถอะ!',
          },
        },
        cls: {
          id: entry.id,
          name: entry.n,
          tier: entry.t || 1,
          weaponTypes: entry.w || ['sword'],
          promotesTo: [],
          skill: entry.s || 'sol',
          base: statsObj,
          growth: { hp: 75, atk: 55, skl: 55, spd: 55, lck: 45, def: 40, res: 35 },
          previewGif: variant[1],
          idleRel: variant[2],
          variants: entry.v,
          isRepoUrl: true,
          classCard: '',
        },
      };
    }
    return { hero: catalog.heroes[0], cls: catalog.classes[catalog.heroes[0].classId], isVault: false };
  }

  function innateSkillForClass(cls) {
    if (!cls) return 'paragon';
    const id = String(cls.id || '').toLowerCase();
    const mt = String(cls.moveType || '').toLowerCase();
    const wts = cls.weaponTypes || [];
    if (/(monk|cleric|bishop|troubadour|valkyrie|micaiah)/.test(id) || wts.includes('light')) return 'slayer';
    if (/(myrmidon|swordmaster|assassin|thief|rogue|trueblade|samurai|ronin)/.test(id)) return 'adept';
    if (/(fighter|berserker|warrior|oni|pirate|gladiator|brigand)/.test(id)) return 'wrath';
    if (mt === 'heavy' || /(knight|general|baron|spartan|hector|edelgard)/.test(id)) return 'renewal';
    if (/(mage|sage|druid|shaman|necromancer|archsage|arcanist|summoner)/.test(id)) return 'ignis';
    if (/(archer|sniper|ranger|marksman|ballista|nomad)/.test(id)) return 'sure_shot';
    if (mt === 'flying' || /(pegasus|falco|wyvern|griffon|harrier|malig)/.test(id)) return 'death_blow';
    if (mt === 'cavalry' || /(cavalier|paladin|lord_)/.test(id)) return 'weapon_faire';
    return 'paragon';
  }

  function ensureUnitSkills(catalog, unit) {
    if (!unit) return unit;
    const cls = resolveCatalogHeroAndClass(catalog, unit)?.cls;
    if (!Array.isArray(unit.learnedSkills)) unit.learnedSkills = [];
    if (!Array.isArray(unit.equippedSkills)) unit.equippedSkills = [];

    const addLearn = (sid) => {
      if (!sid) return;
      if (catalog?.skills && !catalog.skills[sid]) return;
      if (!unit.learnedSkills.includes(sid)) unit.learnedSkills.push(sid);
    };
    addLearn(cls?.skill);
    addLearn(innateSkillForClass(cls));

    const validLearned = unit.learnedSkills.filter((sid) => !catalog?.skills || catalog.skills[sid]);
    unit.learnedSkills = Array.from(new Set(validLearned));

    if (!unit.equippedSkills.length && unit.learnedSkills.length) {
      unit.equippedSkills = unit.learnedSkills.slice(0, 4);
    } else {
      unit.equippedSkills = Array.from(new Set(unit.equippedSkills.filter((sid) => unit.learnedSkills.includes(sid)))).slice(0, 4);
      if (!unit.equippedSkills.length && unit.learnedSkills.length) {
        unit.equippedSkills = unit.learnedSkills.slice(0, 4);
      }
    }
    return unit;
  }

  function toggleEquipSkill(catalog, unit, skillId) {
    if (!unit || !skillId) return { ok: false, msg: 'ไม่พบสกิล' };
    ensureUnitSkills(catalog, unit);
    if (!unit.learnedSkills.includes(skillId)) {
      return { ok: false, msg: 'ตัวละครนี้ยังไม่เคยเรียนรู้สกิลนี้ (Promote/Reclass เพื่อปลดล็อก)' };
    }
    const idx = unit.equippedSkills.indexOf(skillId);
    if (idx >= 0) {
      if (unit.equippedSkills.length <= 1) {
        return { ok: false, msg: 'ต้องติดตั้งสกิลไว้อย่างน้อย 1 ช่อง' };
      }
      unit.equippedSkills.splice(idx, 1);
      return { ok: true, equipped: false, msg: 'ถอดสกิลออกแล้ว' };
    }
    if (unit.equippedSkills.length >= 4) {
      return { ok: false, msg: 'ติดตั้งสกิลได้สูงสุด 4 ช่อง (ถอดสกิลเดิมออกก่อน)' };
    }
    unit.equippedSkills.push(skillId);
    return { ok: true, equipped: true, msg: 'ติดตั้งสกิลสำเร็จ' };
  }

  function makeUnitInstance(catalog, heroId, chapterRecruited = 1, variantIdx = 0) {
    const resolved = resolveCatalogHeroAndClass(catalog, { id: heroId, variantIdx });
    const hero = resolved.hero;
    const cls = resolved.cls;
    const stats = cloneStats(cls.base);
    const wexp = {};
    const startWexp = cls.tier >= 3 ? 75 : cls.tier === 2 ? 40 : 0;
    for (const wt of cls.weaponTypes) {
      wexp[wt] = startWexp;
    }

    const primaryType = cls.weaponTypes[0] || 'sword';
    const typeStarterMap = { sword: 'iron_sword', lance: 'iron_lance', axe: 'iron_axe', bow: 'iron_bow', anima: 'fire', light: 'lightning', dark: 'flux' };
    const startWeaponId = STARTER_WEAPONS[cls.id] || typeStarterMap[primaryType] || 'iron_sword';
    const wDef = catalog.items.find((i) => i.id === startWeaponId);
    const vulnDef = catalog.items.find((i) => i.id === 'vulnerary');

    const inv = [];
    if (wDef) inv.push({ id: wDef.id, uses: wDef.infinite || wDef.kind === 'weapon' ? 999 : wDef.uses });
    if (vulnDef) inv.push({ id: vulnDef.id, uses: vulnDef.uses });

    const unit = {
      id: hero.id,
      classId: cls.id,
      variantIdx: variantIdx || 0,
      lv: 1,
      exp: 0,
      hp: stats.hp,
      stats,
      wexp,
      inv,
      learnedSkills: [],
      equippedSkills: [],
      kills: 0,
      wins: 0,
      chapterRecruited,
      retreated: false,
    };
    return ensureUnitSkills(catalog, unit);
  }

  function createInitialSave(catalog) {
    const starterIds = catalog.heroes.filter((h) => h.isStarter).map((h) => h.id);
    const partyIds = starterIds.length ? starterIds.slice(0, 5) : catalog.heroes.slice(0, 5).map((h) => h.id);
    const units = partyIds.map((id) => makeUnitInstance(catalog, id, 1));
    const save = {
      v: 1,
      gold: 800,
      combo: 0,
      mode: 'chapter', // 'chapter' | 'tower'
      chapter: 1,
      wave: 1,
      maxWaves: 9,
      biomeId: catalog.biomes.find((b) => b.id === 'desert')?.id || catalog.biomes[0]?.id || 'desert',
      towerFloor: 1,
      towerWave: 1,
      towerMaxWaves: 5,
      activeParty: units.map((u) => u.id),
      activeUnitId: units[0]?.id || 'lyn',
      units,
      convoy: [{ id: 'vulnerary', uses: 3 }],
      recentEnemyIds: [],
      currentEnemy: null,
      stats: { totalCards: 0, totalWins: 0, maxChapter: 1 },
      updatedAt: Date.now(),
    };
    save.currentEnemy = spawnNextEnemy(catalog, save);
    return save;
  }

  function scaleEnemyStats(baseStats, targetLv, isBoss, isEpicBoss) {
    const growthScale = Math.max(0, targetLv - 1);
    const mult = isEpicBoss ? 1.55 : isBoss ? 1.25 : 1.0;
    const hp = Math.round((baseStats.hp + growthScale * 2.4) * (isEpicBoss ? 1.85 : isBoss ? 1.45 : 1.0));
    return {
      hp,
      atk: Math.round((baseStats.atk + growthScale * 0.85) * mult),
      skl: Math.round((baseStats.skl + growthScale * 0.75) * mult),
      spd: Math.round((baseStats.spd + growthScale * 0.65) * mult),
      lck: Math.round((baseStats.lck + growthScale * 0.4) * mult),
      def: Math.round((baseStats.def + growthScale * 0.6) * mult),
      res: Math.round((baseStats.res + growthScale * 0.5) * mult),
    };
  }

  function pickBiomeForChapter(catalog, ch) {
    const bList = catalog.biomes || [];
    if (!bList.length) return { id: 'plains', name: 'Plains', bg: '', platform: '' };
    return bList[(ch - 1) % bList.length];
  }

  function inferEntranceType(catalog, enemyObj) {
    if (!enemyObj) return 'humanoid';
    if (enemyObj.entranceType) return enemyObj.entranceType;
    if (enemyObj.isBoss || enemyObj.isEpicBoss) return 'boss';
    const cid = String(enemyObj.classId || '').toLowerCase();
    const cls = catalog?.classes?.[cid];
    if (cls?.moveType === 'burrower' || /bael|revenant|entombed|spider|zombie/.test(cid + ' ' + (enemyObj.title || ''))) return 'burrower';
    if (cls?.moveType === 'flying' || /gargoyle|deathgoyle|wyvern|pegas|falco|griffon|harrier|malig|dragon/.test(cid + ' ' + (enemyObj.title || ''))) return 'flying';
    return 'humanoid';
  }

  function migrateSave(catalog, save) {
    if (!save || !catalog) return save;
    const heroMap = new Map((catalog.heroes || []).map((h) => [h.id, h]));
    const classSet = new Set(Object.keys(catalog.classes || {}));
    const itemMap = new Map((catalog.items || []).map((i) => [i.id, i]));
    const LEGACY_HERO_REMAP = {
      cordelia: 'sumia',
      robin: 'robin',
      karel: 'karel',
      raven: 'gerik',
      lloyd: 'joshua',
      linus: 'echidna',
      ursula: 'larachel',
      limstella: 'lewyn',
      lonqu: 'joshua',
      owain: 'ryoma',
      felix: 'ryoma',
      alear: 'byleth',
      cloud: 'ike',
      rutger: 'joshua',
      finn: 'seth',
    };

    const normalizeInv = (arr) => {
      if (!Array.isArray(arr)) return [];
      const out = [];
      for (const slot of arr) {
        if (!slot) continue;
        if (slot.id === 'hammerne') {
          save.gold = (save.gold || 0) + 3200;
          continue;
        }
        const def = itemMap.get(slot.id);
        if (def && (def.kind === 'weapon' || def.infinite)) {
          out.push({ id: slot.id, uses: 999 });
        } else {
          out.push(slot);
        }
      }
      return out;
    };

    if (Array.isArray(save.units)) {
      const seenUnitIds = new Set();
      const cleanedUnits = [];
      for (const u of save.units) {
        if (!u) continue;
        let nextId = u.id;
        if (!heroMap.has(nextId) && !String(nextId).startsWith('repo_')) {
          nextId = LEGACY_HERO_REMAP[nextId] || 'lyn';
        }
        if (seenUnitIds.has(nextId)) continue;
        seenUnitIds.add(nextId);
        u.id = nextId;
        const heroDef = heroMap.get(nextId);
        if (heroDef && !classSet.has(u.classId)) {
          u.classId = heroDef.classId;
        }
        u.inv = normalizeInv(u.inv);
        if (!u.inv.some((s) => itemMap.get(s.id)?.kind === 'weapon')) {
          const fallback = STARTER_WEAPONS[u.classId] || 'iron_sword';
          if (itemMap.has(fallback)) u.inv.unshift({ id: fallback, uses: 999 });
        }
        ensureUnitSkills(catalog, u);
        cleanedUnits.push(u);
      }
      save.units = cleanedUnits;
      if (Array.isArray(save.activeParty)) {
        save.activeParty = save.activeParty.map((id) => (seenUnitIds.has(id) ? id : null)).filter(Boolean);
        if (!save.activeParty.length && save.units.length) save.activeParty = [save.units[0].id];
      }
      if (!seenUnitIds.has(save.activeUnitId) && save.units.length) {
        save.activeUnitId = save.activeParty?.[0] || save.units[0].id;
      }
    }
    save.convoy = normalizeInv(save.convoy);
    if (!Array.isArray(save.recentEnemyIds)) save.recentEnemyIds = [];
    if (save.currentEnemy) {
      save.currentEnemy.entranceType = inferEntranceType(catalog, save.currentEnemy);
    }
    return save;
  }

  function inferEnemyTraitsFromText(s, moveType = '') {
    const text = String(s || '').toLowerCase();
    const mt = String(moveType || '').toLowerCase();
    const t = [];
    if (/(dragon|idunn|manakete|wyvern|draco)/.test(text)) t.push('dragon');
    if (/(revenant|entombed|bonewalker|wight|bael|gargoyle|deathgoyle|cyclops|gorgon|maelduin|demon|duma|zombie|skeleton|necro|monster|dark-type|dismounted, monsters)/.test(text) || mt === 'burrower') {
      t.push('undead');
    }
    if (/(knight|general|baron|great_knight|spartan|armor|hector|edelgard)/.test(text) || mt === 'heavy') {
      t.push('armor');
    }
    if (/(cavalier|paladin|great_knight|dark_knight|gold_knight|ranger|valkyrie|maelduin|nomad|cavs|valks)/.test(text) || mt === 'cavalry') {
      t.push('cavalry');
    }
    if (/(pegas|falco|wyvern|griffon|harrier|malig|dark_flier|gargoyle|deathgoyle|pegs)/.test(text) || mt === 'flying') {
      t.push('flying');
    }
    return Array.from(new Set(t));
  }

  function inferWeaponFromVariant(variantLabel, fallbackTypes) {
    const lbl = String(variantLabel || '').toLowerCase();
    if (/sword|blade|knife|dagger/.test(lbl)) return 'sword';
    if (/lance|spear|scythe|naginata/.test(lbl)) return 'lance';
    if (/axe|hammer|club/.test(lbl)) return 'axe';
    if (/bow|crossbow|ballista/.test(lbl)) return 'bow';
    if (/dark/.test(lbl)) return 'dark';
    if (/light|staff/.test(lbl)) return 'light';
    if (/anima|magic|fire|thunder|wind/.test(lbl)) return 'anima';
    const list = Array.isArray(fallbackTypes) && fallbackTypes.length ? fallbackTypes : ['sword'];
    return list[Math.floor(Math.random() * list.length)];
  }

  function pickNonRepeating(pool, recentSet) {
    if (!pool || !pool.length) return null;
    const fresh = pool.filter((item) => !recentSet.has(item.id));
    const src = fresh.length ? fresh : pool;
    return src[Math.floor(Math.random() * src.length)];
  }

  function recordRecentEnemy(state, enemyId) {
    if (!state || !enemyId) return;
    if (!Array.isArray(state.recentEnemyIds)) state.recentEnemyIds = [];
    state.recentEnemyIds.push(enemyId);
    if (state.recentEnemyIds.length > 20) {
      state.recentEnemyIds = state.recentEnemyIds.slice(-20);
    }
  }

  function spawnNextEnemy(catalog, state) {
    const isTower = state.mode === 'tower';
    const chapter = state.mode === 'replay' ? state.replayChapter : state.chapter;
    const wave = state.mode === 'replay' ? state.replayWave : state.wave;
    const levelBase = isTower
      ? Math.max(1, (state.towerFloor - 1) * 3 + Math.floor(state.towerWave / 2))
      : Math.max(1, (chapter - 1) * 2 + Math.floor(wave / 2));

    const isBoss = isTower ? state.towerWave >= state.towerMaxWaves : wave >= state.maxWaves;
    const isEpicBoss = !isTower && isBoss && chapter % 5 === 0;
    const recentSet = new Set(Array.isArray(state.recentEnemyIds) ? state.recentEnemyIds : []);

    if (!isTower && isBoss && !isEpicBoss) {
      // Chapter Boss is a Recruitable Hero (prioritize unrecruited ones)
      const owned = new Set(state.units.map((u) => u.id));
      const pool = catalog.heroes.filter((h) => !owned.has(h.id));
      const chosen = pool.length
        ? pool[(chapter - 1) % pool.length]
        : catalog.heroes[(chapter * 3) % catalog.heroes.length];
      const cls = catalog.classes[chosen.classId];
      const stats = scaleEnemyStats(cls.base, levelBase + 2, true, false);
      const weaponType = (cls.weaponTypes || ['sword'])[0];
      const traits = inferEnemyTraitsFromText(`${chosen.id} ${cls.id} ${cls.name}`, cls.moveType);
      recordRecentEnemy(state, chosen.id);
      return {
        id: chosen.id,
        name: chosen.name,
        title: chosen.title,
        classId: cls.id,
        variantIdx: 0,
        weaponType,
        traits,
        lv: levelBase + 2,
        hp: stats.hp,
        maxHp: stats.hp,
        stats,
        isBoss: true,
        isEpicBoss: false,
        entranceType: 'boss',
        recruitHeroId: chosen.id,
        portrait: chosen.portrait,
        quotes: chosen.quotes,
      };
    }

    // Epic Boss (every 5th Chapter) or Tower Floor Boss
    if (isBoss) {
      const regularPool = catalog.enemies.filter((e) => !e.isEpicBoss);
      const epicPool = catalog.enemies.filter((e) => e.isEpicBoss);
      const chosen = isEpicBoss && epicPool.length
        ? epicPool[(Math.floor(chapter / 5) - 1) % epicPool.length]
        : regularPool[(state.towerFloor * 7 + state.towerWave) % regularPool.length];
      const cls = catalog.classes[chosen.classId];
      const stats = scaleEnemyStats(cls.base, levelBase + 3, true, isEpicBoss);
      const weaponType = (cls.weaponTypes || ['axe'])[0];
      const traits = Array.isArray(chosen.traits) && chosen.traits.length
        ? chosen.traits
        : inferEnemyTraitsFromText(`${chosen.id} ${cls.id} ${cls.name}`, cls.moveType);
      recordRecentEnemy(state, chosen.id);
      return {
        id: chosen.id,
        name: isEpicBoss ? chosen.name : `${chosen.name} Boss`,
        title: isEpicBoss ? 'Epic Guardian' : 'Tower Boss',
        classId: cls.id,
        variantIdx: 0,
        weaponType,
        traits,
        lv: levelBase + 3,
        hp: stats.hp,
        maxHp: stats.hp,
        stats,
        isBoss: true,
        isEpicBoss,
        entranceType: chosen.entranceType || inferEntranceType(catalog, chosen),
        recruitHeroId: null,
        portrait: chosen.portrait,
        quotes: chosen.quotes,
      };
    }

    // Regular Wave: Mix 40% Animated Catalog Heroes/Classes + 40% FE-Repo Vault (22 Fantasy Categories) + 20% Classic Monsters
    const roll = Math.random();
    const fullRepo = window.FE_FULL_REPO;

    // Pool B (40%): Extended FE-Repo Vault (~1,979 fantasy characters across 22 categories, excluding Advance Wars)
    if (roll >= 0.4 && roll < 0.8 && fullRepo?.entries?.length) {
      const fantasyCats = new Set();
      (fullRepo.categories || []).forEach((cn, idx) => {
        if (!/Advance Wars/i.test(cn)) fantasyCats.add(idx);
      });
      const pool = fullRepo.entries.filter((e) => fantasyCats.has(e.c));
      const pick = pickNonRepeating(pool, recentSet);
      if (pick) {
        const variantCount = Array.isArray(pick.v) ? pick.v.length : 1;
        const variantIdx = Math.floor(Math.random() * Math.max(1, variantCount));
        const variantLabel = pick.v?.[variantIdx]?.[0] || '';
        const vaultTitle = fullRepo.categories?.[pick.c] || 'Outrealm Foe';
        const weaponType = inferWeaponFromVariant(variantLabel, pick.w);
        const traits = inferEnemyTraitsFromText(`${vaultTitle} ${pick.n} ${pick.raw || ''}`);
        const stats = scaleEnemyStats({
          hp: pick.b[0], atk: pick.b[1], skl: pick.b[2],
          spd: pick.b[3], lck: pick.b[4], def: pick.b[5], res: pick.b[6],
        }, levelBase, false, false);
        const vEnt = traits.includes('undead') && /Monster|Basic Types/i.test(vaultTitle)
          ? 'burrower'
          : (traits.includes('flying') ? 'flying' : 'humanoid');
        recordRecentEnemy(state, pick.id);
        return {
          id: pick.id,
          name: pick.n,
          title: vaultTitle,
          classId: pick.id,
          variantIdx,
          weaponType,
          traits,
          lv: levelBase,
          hp: stats.hp,
          maxHp: stats.hp,
          stats,
          isBoss: false,
          isEpicBoss: false,
          entranceType: vEnt,
          recruitHeroId: null,
          portrait: pick.p,
          quotes: { intro: 'เตรียมรับมือ!', defeat: 'อึก...' },
        };
      }
    }

    // Pool A (40% or fallback if Vault absent): Animated Heroes & Non-Boss Catalog Classes (Full Spritesheets!)
    if (roll < 0.4 || (!fullRepo?.entries?.length && roll < 0.75)) {
      const animatedPool = [];
      (catalog.heroes || []).forEach((h) => {
        const c = catalog.classes[h.classId];
        if (c) animatedPool.push({ id: `chal_${h.id}`, baseId: h.id, name: h.name, title: h.title, cls: c, portrait: h.portrait, quotes: h.quotes });
      });
      Object.values(catalog.classes || {}).forEach((c) => {
        if (!c || /^(enemy_|boss_)/.test(c.id)) return;
        animatedPool.push({ id: `cls_${c.id}`, baseId: c.id, name: c.name, title: `Outrealm ${c.name}`, cls: c, portrait: '', quotes: null });
      });
      const pick = pickNonRepeating(animatedPool, recentSet);
      if (pick) {
        const cls = pick.cls;
        const wList = cls.weaponTypes?.length ? cls.weaponTypes : ['sword'];
        const weaponType = wList[Math.floor(Math.random() * wList.length)];
        const traits = inferEnemyTraitsFromText(`${pick.name} ${cls.id} ${cls.name}`, cls.moveType);
        const stats = scaleEnemyStats(cls.base, levelBase, false, false);
        const entType = cls.moveType === 'flying' ? 'flying' : 'humanoid';
        recordRecentEnemy(state, pick.id);
        return {
          id: pick.id,
          name: pick.name,
          title: pick.title,
          classId: cls.id,
          variantIdx: 0,
          weaponType,
          traits,
          lv: levelBase,
          hp: stats.hp,
          maxHp: stats.hp,
          stats,
          isBoss: false,
          isEpicBoss: false,
          entranceType: entType,
          recruitHeroId: null,
          portrait: pick.portrait || '',
          quotes: pick.quotes || { intro: 'มาประลองฝีมือกัน!', defeat: 'ยอมรับในฝีมือ...' },
        };
      }
    }

    // Pool C (20%): Classic Monsters
    const regularPool = catalog.enemies.filter((e) => !e.isEpicBoss);
    const chosen = pickNonRepeating(regularPool, recentSet) || regularPool[((isTower ? state.towerFloor * 7 + state.towerWave : chapter * 11 + wave)) % regularPool.length];
    const cls = catalog.classes[chosen.classId];
    const stats = scaleEnemyStats(cls.base, levelBase, false, false);
    const wList = cls.weaponTypes?.length ? cls.weaponTypes : ['axe'];
    const weaponType = wList[Math.floor(Math.random() * wList.length)];
    const traits = Array.isArray(chosen.traits) && chosen.traits.length
      ? chosen.traits
      : inferEnemyTraitsFromText(`${chosen.id} ${cls.id} ${cls.name}`, cls.moveType);
    recordRecentEnemy(state, chosen.id);
    return {
      id: chosen.id,
      name: chosen.name,
      title: cls.name,
      classId: cls.id,
      variantIdx: 0,
      weaponType,
      traits,
      lv: levelBase,
      hp: stats.hp,
      maxHp: stats.hp,
      stats,
      isBoss: false,
      isEpicBoss: false,
      entranceType: chosen.entranceType || inferEntranceType(catalog, chosen),
      recruitHeroId: null,
      portrait: chosen.portrait,
      quotes: chosen.quotes,
    };
  }

  const STAT_KEYS = ['hp', 'atk', 'skl', 'spd', 'lck', 'def', 'res'];

  function getStatCaps(catalog, unitOrClass) {
    const cls = unitOrClass && unitOrClass.base
      ? unitOrClass
      : resolveCatalogHeroAndClass(catalog, unitOrClass)?.cls;
    const tier = cls?.tier || 1;
    const key = `${cls?.id || ''} ${cls?.name || ''}`.toLowerCase();

    if (tier <= 1) {
      return { hp: 60, atk: 20, skl: 20, spd: 20, lck: 30, def: 20, res: 20 };
    }
    if (tier === 2) {
      if (/swordmaster|assassin|rogue|blader|samurai|ronin|lyn|eirika|lucina|marth|miku|kitsune|muse/.test(key)) {
        return { hp: 60, atk: 24, skl: 29, spd: 30, lck: 30, def: 22, res: 23 };
      }
      if (/berserker|zerker|warrior|hero|hector|gladiator|oni|greil|edelgard/.test(key)) {
        return { hp: 60, atk: 30, skl: 27, spd: 26, lck: 30, def: 25, res: 22 };
      }
      if (/general|great_knight|heavy|oswin/.test(key)) {
        return { hp: 60, atk: 29, skl: 26, spd: 24, lck: 30, def: 30, res: 25 };
      }
      if (/wyvern|falco|pegas|griffon|harrier|camilla|arbalest|sky_wrench/.test(key)) {
        return { hp: 60, atk: 27, skl: 26, spd: 28, lck: 30, def: 27, res: 24 };
      }
      if (/sniper|ranger|nomad|bow/.test(key)) {
        return { hp: 60, atk: 25, skl: 30, spd: 28, lck: 30, def: 24, res: 24 };
      }
      if (/sage|bishop|druid|valkyrie|mage|summoner|arcanist|witch|miko|angel|diviner|tamamo|micaiah|celica|court_mage|magus|rose_lord/.test(key)) {
        return { hp: 60, atk: 28, skl: 27, spd: 26, lck: 30, def: 22, res: 30 };
      }
      return { hp: 60, atk: 26, skl: 27, spd: 26, lck: 30, def: 25, res: 25 };
    }
    // Tier 3 (Radiant Dawn / Overclass caps)
    if (/trueblade|sephiroth|artoria/.test(key)) {
      return { hp: 70, atk: 34, skl: 40, spd: 40, lck: 40, def: 28, res: 28 };
    }
    if (/baron|sentinel|vanguard|mahout|heracles|zephiel|greil|heavy_infantry|harbinger/.test(key)) {
      return { hp: 80, atk: 40, skl: 34, spd: 32, lck: 40, def: 40, res: 30 };
    }
    if (/archsage|necromancer|oracle|dragon|grima/.test(key)) {
      return { hp: 75, atk: 40, skl: 36, spd: 35, lck: 40, def: 32, res: 40 };
    }
    return { hp: 75, atk: 36, skl: 40, spd: 38, lck: 40, def: 34, res: 34 };
  }

  function grantExpAndLevelUp(catalog, unit, expAmount) {
    const cls = resolveCatalogHeroAndClass(catalog, unit).cls;
    const growths = cls?.growth || { hp: 70, atk: 50, skl: 50, spd: 50, lck: 40, def: 35, res: 30 };
    const caps = getStatCaps(catalog, cls);
    unit.exp += expAmount;
    const levelUps = [];
    while (unit.exp >= 100) {
      unit.exp -= 100;
      const oldLv = unit.lv;
      const oldStats = cloneStats(unit.stats);
      unit.lv += 1;
      const gains = {};
      for (const stat of STAT_KEYS) {
        const cap = caps[stat] || 30;
        if ((unit.stats[stat] || 0) >= cap) continue;
        const rate = growths[stat] || 40;
        const inc = Math.random() * 100 < rate ? 1 : 0;
        if (inc > 0) {
          const nextVal = Math.min(cap, (unit.stats[stat] || 0) + inc);
          const actual = nextVal - (unit.stats[stat] || 0);
          if (actual > 0) {
            unit.stats[stat] = nextVal;
            gains[stat] = actual;
          }
        }
      }
      if (gains.hp && !unit.retreated) unit.hp = Math.min(unit.stats.hp, unit.hp + gains.hp);
      levelUps.push({ oldLv, lv: unit.lv, oldStats, newStats: cloneStats(unit.stats), gains, caps });
    }
    return levelUps;
  }

  function healEntireParty(state, preserveActive = true) {
    for (const u of state.units) {
      u.hp = u.stats.hp;
      u.retreated = false;
    }
    const curExists = state.units.some((u) => u.id === state.activeUnitId);
    if ((!preserveActive || !curExists) && state.activeParty.length) {
      state.activeUnitId = state.activeParty[0];
    }
  }

  function findAlivePartyMember(state) {
    for (const uid of state.activeParty) {
      const u = state.units.find((x) => x.id === uid);
      if (u && u.hp > 0 && !u.retreated) return u;
    }
    return null;
  }

  // Preserve the campaign encounter while travelling, including partially depleted HP.
  function travel(catalog, state, mode, number) {
    const floor = catalog.towerFloors.find(f => f.floor === number);
    if (mode === 'tower' && !floor) return;
    if (mode === 'replay' && !(Number.isInteger(number) && number > 0 && number < state.chapter)) return;
    if (state.mode === 'chapter') state.campaignEnemy = state.currentEnemy;
    state.mode = mode;
    if (mode === 'tower') {
      state.towerFloor = number;
      state.towerWave = 1;
      state.towerMaxWaves = floor.waves;
      state.biomeId = floor.biome;
    } else {
      state.replayChapter = mode === 'replay' ? number : null;
      state.replayWave = 1;
      state.biomeId = pickBiomeForChapter(catalog, state.replayChapter || state.chapter).id;
    }
    state.currentEnemy = (mode === 'chapter' && state.campaignEnemy) || spawnNextEnemy(catalog, state);
    if (mode === 'chapter') delete state.campaignEnemy;
  }

  function handleEnemyDefeated(catalog, state, activeUnit, enemy) {
    activeUnit.kills = (activeUnit.kills || 0) + 1;
    activeUnit.wins = (activeUnit.wins || 0) + 1;
    state.stats.totalWins = (state.stats.totalWins || 0) + 1;

    const events = {
      chapterCleared: false,
      towerCleared: false,
      recruitedHero: null,
      duplicateSeal: false,
      epicDrops: [],
      biomeChanged: false,
    };

    if (state.mode === 'replay') {
      if (enemy.isBoss) {
        events.replayCleared = state.replayChapter;
        travel(catalog, state, 'chapter');
      } else {
        state.replayWave++;
        state.currentEnemy = spawnNextEnemy(catalog, state);
      }
      return events;
    }
    if (state.mode === 'tower') {
      if (state.towerWave >= state.towerMaxWaves) {
        events.towerCleared = true;
        state.clearedFloors ||= {};
        state.clearedFloors[state.towerFloor] = true;
        state.towerWave = 1;
        state.gold += 150 * state.towerFloor;
        healEntireParty(state);
      } else {
        state.towerWave += 1;
      }
      state.currentEnemy = spawnNextEnemy(catalog, state);
      return events;
    }

    // Chapter progression
    if (enemy.isBoss) {
      events.chapterCleared = true;

      if (enemy.recruitHeroId) {
        const already = state.units.find((u) => u.id === enemy.recruitHeroId);
        if (!already) {
          const newHero = makeUnitInstance(catalog, enemy.recruitHeroId, state.chapter);
          state.units.push(newHero);
          events.recruitedHero = catalog.heroes.find((h) => h.id === enemy.recruitHeroId);
        } else {
          state.convoy.push({ id: 'master_seal', uses: 1 });
          state.gold += 350;
          events.duplicateSeal = true;
        }
      }

      if (enemy.isEpicBoss) {
        state.convoy.push({ id: 'master_seal', uses: 1 });
        const rarePool = catalog.items.filter((i) => i.rank === 'B' || i.rank === 'S');
        if (rarePool.length) {
          const drop = rarePool[Math.floor(Math.random() * rarePool.length)];
          state.convoy.push({ id: drop.id, uses: drop.uses });
          events.epicDrops.push(drop.name);
        }
        events.epicDrops.push('Master Seal');
      }

      state.chapter += 1;
      state.stats.maxChapter = Math.max(state.stats.maxChapter || 1, state.chapter);
      state.wave = 1;
      const newBiome = pickBiomeForChapter(catalog, state.chapter);
      state.biomeId = newBiome.id;
      events.biomeChanged = true;
      healEntireParty(state);
    } else {
      state.wave += 1;
    }

    state.currentEnemy = spawnNextEnemy(catalog, state);
    return events;
  }

  function hasMasterSeal(state, unit) {
    const isSealId = (id) => /(?:^|_)master_seal$|crest$|crown$|seal$|contract$|whip$|brace$|guiding_ring$|orions_bolt$/i.test(id || '');
    const inUnit = unit.inv.findIndex((s) => isSealId(s.id));
    if (inUnit >= 0) return { where: 'unit', idx: inUnit };
    const inConvoy = state.convoy.findIndex((s) => isSealId(s.id));
    if (inConvoy >= 0) return { where: 'convoy', idx: inConvoy };
    return null;
  }

  function promoteUnit(catalog, state, unit, targetClassId) {
    const oldCls = catalog.classes[unit.classId];
    const newCls = catalog.classes[targetClassId];
    if (!oldCls || !newCls || !oldCls.promotesTo.includes(targetClassId)) {
      return { ok: false, msg: 'ไม่สามารถเปลี่ยนเป็นคลาสนี้ได้' };
    }
    if (unit.lv < 10) {
      return { ok: false, msg: 'ต้องมี LV >= 10 ก่อนเปลี่ยนคลาส' };
    }
    const sealLoc = hasMasterSeal(state, unit);
    if (!sealLoc) {
      return { ok: false, msg: 'ต้องใช้ Master Seal (ซื้อได้ที่ Secret Shop)' };
    }

    if (sealLoc.where === 'unit') unit.inv.splice(sealLoc.idx, 1);
    else state.convoy.splice(sealLoc.idx, 1);

    unit.classId = newCls.id;
    unit.lv = 1;
    unit.exp = 0;
    const newCaps = getStatCaps(catalog, newCls);
    const promoAdds = { hp: 3, atk: 2, skl: 2, spd: 2, def: 2, res: 2 };
    const actualGains = { hp: 0, atk: 0, skl: 0, spd: 0, def: 0, res: 0 };
    for (const [k, add] of Object.entries(promoAdds)) {
      const prev = unit.stats[k] || 0;
      const next = Math.min(newCaps[k] || 40, prev + add);
      unit.stats[k] = next;
      actualGains[k] = Math.max(0, next - prev);
    }
    unit.hp = unit.stats.hp;
    unit.retreated = false;
    unit.wexp = unit.wexp || {};
    for (const wt of newCls.weaponTypes) {
      unit.wexp[wt] = Math.max(unit.wexp[wt] || 0, newCls.tier >= 3 ? 75 : 40);
    }
    ensureUnitSkills(catalog, unit);
    return {
      ok: true,
      oldClassId: oldCls.id,
      newClassId: newCls.id,
      oldClassName: oldCls.name,
      newClassName: newCls.name,
      gains: actualGains,
    };
  }

  function hasSecondSeal(state, unit) {
    const inUnit = unit?.inv?.findIndex((s) => s.id === 'second_seal');
    if (inUnit >= 0) return { where: 'unit', idx: inUnit };
    const inConvoy = state?.convoy?.findIndex((s) => s.id === 'second_seal');
    if (inConvoy >= 0) return { where: 'convoy', idx: inConvoy };
    return null;
  }

  function getReclassOptions(catalog, unit) {
    if (!catalog?.classes || !unit) return [];
    const resolved = resolveCatalogHeroAndClass(catalog, unit);
    const curCls = resolved?.cls;
    const curTier = curCls?.tier || 1;
    const curMove = curCls?.moveType || 'infantry';
    const curWeapons = new Set(curCls?.weaponTypes || []);
    const isMagic = curWeapons.has('anima') || curWeapons.has('light') || curWeapons.has('dark');

    const candidates = Object.values(catalog.classes).filter((c) => {
      if (!c || c.id === unit.classId) return false;
      if (/^(enemy_|boss_)/.test(c.id)) return false;
      return (c.tier || 1) === curTier;
    });

    return candidates
      .map((c) => {
        const cWts = c.weaponTypes || [];
        const sharesWeapon = cWts.some((w) => curWeapons.has(w));
        const sameMove = (c.moveType || 'infantry') === curMove;
        const cIsMag = cWts.includes('anima') || cWts.includes('light') || cWts.includes('dark');
        const isRecommended = sharesWeapon || sameMove || (isMagic && cIsMag);
        return { cls: c, isRecommended };
      })
      .sort((a, b) => {
        if (a.isRecommended !== b.isRecommended) return a.isRecommended ? -1 : 1;
        return a.cls.name.localeCompare(b.cls.name);
      });
  }

  function reclassUnit(catalog, state, unit, targetClassId, opts = {}) {
    if (!unit) return { ok: false, msg: 'ไม่พบตัวละคร' };
    const resolved = resolveCatalogHeroAndClass(catalog, unit);
    const oldCls = catalog.classes[unit.classId] || resolved?.cls;
    const newCls = catalog.classes[targetClassId];
    if (!oldCls || !newCls) return { ok: false, msg: 'ไม่พบคลาสปลายทาง' };
    if (newCls.id === unit.classId) return { ok: false, msg: 'ตัวละครนี้อยู่ในคลาสนี้อยู่แล้ว' };
    if (/^(enemy_|boss_)/.test(newCls.id)) return { ok: false, msg: 'ไม่สามารถเปลี่ยนเป็นคลาสมอนสเตอร์/บอสได้' };

    if (!opts.free) {
      const sealLoc = hasSecondSeal(state, unit);
      if (!sealLoc) {
        return { ok: false, msg: 'ต้องใช้ Second Seal (ซื้อได้ที่ Shop หมวด Seal/Boost)' };
      }
      if (sealLoc.where === 'unit') unit.inv.splice(sealLoc.idx, 1);
      else state.convoy.splice(sealLoc.idx, 1);
    }

    const oldStats = cloneStats(unit.stats);
    const newCaps = getStatCaps(catalog, newCls);
    const statDiffs = {};
    for (const k of STAT_KEYS) {
      const baseDelta = (newCls.base?.[k] || 0) - (oldCls.base?.[k] || 0);
      const minFloor = newCls.base?.[k] || 1;
      const maxCap = newCaps[k] || 40;
      const nextVal = Math.max(minFloor, Math.min(maxCap, (unit.stats[k] || minFloor) + baseDelta));
      statDiffs[k] = nextVal - (unit.stats[k] || 0);
      unit.stats[k] = nextVal;
    }

    unit.classId = newCls.id;
    unit.hp = Math.min(unit.stats.hp, Math.max(1, (unit.hp || unit.stats.hp) + (statDiffs.hp || 0)));
    unit.retreated = false;
    unit.wexp = unit.wexp || {};
    const minWexp = newCls.tier >= 3 ? 75 : (newCls.tier === 2 ? 40 : 0);
    for (const wt of newCls.weaponTypes || []) {
      unit.wexp[wt] = Math.max(unit.wexp[wt] || 0, minWexp);
    }

    const prevLearned = new Set(unit.learnedSkills || []);
    ensureUnitSkills(catalog, unit);
    const newlyLearned = (unit.learnedSkills || []).filter((sid) => !prevLearned.has(sid));

    // Ensure unit has at least one usable weapon for the new class
    const typeStarterMap = { sword: 'iron_sword', lance: 'iron_lance', axe: 'iron_axe', bow: 'iron_bow', anima: 'fire', light: 'lightning', dark: 'flux' };
    const hasUsableInInv = unit.inv.some((slot) => {
      const d = catalog.items?.find((i) => i.id === slot.id);
      return d && d.kind === 'weapon' && (newCls.weaponTypes || []).includes(d.type);
    });
    let grantedWeapon = null;
    if (!hasUsableInInv) {
      const primaryType = newCls.weaponTypes?.[0] || 'sword';
      const fallbackId = STARTER_WEAPONS[newCls.id] || typeStarterMap[primaryType] || 'iron_sword';
      const wDef = catalog.items?.find((i) => i.id === fallbackId);
      if (wDef) {
        const entry = { id: wDef.id, uses: 999 };
        if (unit.inv.length < 4) unit.inv.unshift(entry);
        else state.convoy.push(entry);
        grantedWeapon = wDef.name;
      }
    }

    return {
      ok: true,
      oldClassId: oldCls.id,
      newClassId: newCls.id,
      oldClassName: oldCls.name,
      newClassName: newCls.name,
      oldStats,
      gains: statDiffs,
      newlyLearned,
      grantedWeapon,
    };
  }

  function getShopUnlockTier(state) {
    const maxCh = Math.max(state.chapter || 1, state.stats?.maxChapter || 1);
    return {
      maxRankIdx: maxCh >= 5 ? 5 : maxCh >= 3 ? 4 : maxCh >= 2 ? 3 : 2,
      secretOpen: maxCh >= 1,
    };
  }

  function computeSellPrice(itemDef, uses) {
    if (!itemDef || !itemDef.price) return 0;
    if (itemDef.infinite || itemDef.kind === 'weapon') {
      return Math.max(50, Math.floor(itemDef.price * 0.5));
    }
    const ratio = itemDef.uses > 0 ? Math.max(0, Math.min(1, uses / itemDef.uses)) : 1;
    return Math.max(10, Math.floor(itemDef.price * 0.5 * ratio));
  }

  function buyItem(catalog, state, targetUnitId, itemId) {
    const def = catalog.items.find((i) => i.id === itemId);
    if (!def) return { ok: false, msg: 'ไม่พบไอเท็ม' };
    if (state.gold < def.price) return { ok: false, msg: 'Gold ไม่เพียงพอ' };

    const unit = state.units.find((u) => u.id === targetUnitId);
    const entry = { id: def.id, uses: (def.infinite || def.kind === 'weapon') ? 999 : def.uses };
    if (unit && unit.inv.length < 4) {
      unit.inv.push(entry);
      state.gold -= def.price;
      return { ok: true, msg: `ซื้อ ${def.name} ให้ ${unit.id} แล้ว` };
    }
    state.convoy.push(entry);
    state.gold -= def.price;
    return { ok: true, msg: `ซื้อ ${def.name} เก็บเข้า Convoy (คลังกลาง) แล้ว` };
  }

  function sellItem(catalog, state, sourceType, unitId, slotIdx) {
    let arr = state.convoy;
    if (sourceType === 'unit') {
      const u = state.units.find((x) => x.id === unitId);
      if (!u) return { ok: false, msg: 'ไม่พบตัวละคร' };
      arr = u.inv;
    }
    const slot = arr[slotIdx];
    if (!slot) return { ok: false, msg: 'ไม่พบไอเท็ม' };
    const def = catalog.items.find((i) => i.id === slot.id);
    const price = computeSellPrice(def, slot.uses);
    arr.splice(slotIdx, 1);
    state.gold += price;
    return { ok: true, gold: price, msg: `ขาย ${def?.name || slot.id} ได้ +${price}G` };
  }

  function useConsumable(catalog, state, unit, slotIdx, fromConvoy = false) {
    const arr = fromConvoy ? state.convoy : unit.inv;
    const slot = arr[slotIdx];
    if (!slot) return { ok: false, msg: 'ไม่พบไอเท็ม' };
    const def = catalog.items.find((i) => i.id === slot.id);
    if (!def) return { ok: false, msg: 'ข้อมูลไอเท็มไม่ถูกต้อง' };

    if (def.kind === 'heal') {
      if (unit.hp >= unit.stats.hp && !unit.retreated) return { ok: false, msg: 'HP เต็มอยู่แล้ว' };
      const wasKo = !!(unit.retreated || unit.hp <= 0);
      const before = Math.max(0, unit.hp);
      unit.hp = Math.min(unit.stats.hp, before + def.mt);
      if (unit.hp > 0) unit.retreated = false;
      slot.uses -= 1;
      if (slot.uses <= 0) arr.splice(slotIdx, 1);
      const gained = unit.hp - before;
      return {
        ok: true,
        kind: 'heal',
        healed: gained,
        revived: wasKo && unit.hp > 0,
        msg: (wasKo && unit.hp > 0) ? `ฟื้นคืนชีพ! HP +${gained}` : `ฟื้นฟู HP +${gained}`,
      };
    }

    if (def.kind === 'booster') {
      const statKey = def.type;
      const caps = getStatCaps(catalog, unit);
      if (statKey === 'all') {
        let boostedCount = 0;
        STAT_KEYS.forEach((k) => {
          const cap = caps[k] || 30;
          const prev = unit.stats[k] || 0;
          if (prev < cap) {
            const next = Math.min(cap, prev + def.mt);
            if (next > prev) {
              if (k === 'hp') {
                unit.hp = Math.max(0, unit.hp) + (next - prev);
                if (unit.hp > 0) unit.retreated = false;
              }
              unit.stats[k] = next;
              boostedCount += 1;
            }
          }
        });
        if (boostedCount === 0) {
          return { ok: false, msg: 'ค่าพลังทุกช่องเต็มเพดานคลาสนี้แล้ว (เปลี่ยนคลาสเพื่อปลดเพดาน Stat!)' };
        }
        arr.splice(slotIdx, 1);
        return { ok: true, kind: 'booster', msg: `${def.name}: ทุกสเตตัสที่ยังไม่เต็ม +${def.mt} ถาวร!` };
      }
      const cap = caps[statKey] || 30;
      const prev = unit.stats[statKey] || 0;
      if (prev >= cap) {
        return { ok: false, msg: `${statKey.toUpperCase()} เต็มเพดานคลาสนี้แล้ว (${cap})` };
      }
      const next = Math.min(cap, prev + def.mt);
      const gained = next - prev;
      unit.stats[statKey] = next;
      if (statKey === 'hp') {
        unit.hp = Math.max(0, unit.hp) + gained;
        if (unit.hp > 0) unit.retreated = false;
      }
      arr.splice(slotIdx, 1);
      return { ok: true, kind: 'booster', msg: `${def.name}: ${statKey.toUpperCase()} +${gained} ถาวร!` };
    }

    if (def.kind === 'repair') {
      const targetSlot = unit.inv.find((s) => {
        const d = catalog.items.find((i) => i.id === s.id);
        return d && d.repairable && s.uses < d.uses;
      });
      if (!targetSlot) return { ok: false, msg: 'ไม่มีอาวุธ S-Rank ที่สึกหรอในตัวละครนี้' };
      const td = catalog.items.find((i) => i.id === targetSlot.id);
      targetSlot.uses = td.uses;
      slot.uses -= 1;
      if (slot.uses <= 0) arr.splice(slotIdx, 1);
      return { ok: true, kind: 'repair', msg: `ซ่อม ${td.name} กลับมา ${td.uses}/${td.uses} แล้ว!` };
    }

    return { ok: false, msg: 'ไม่สามารถกดใช้ไอเท็มนี้ได้โดยตรง' };
  }

  function transferItem(state, fromType, fromUnitId, slotIdx, toType, toUnitId) {
    const srcArr = fromType === 'convoy' ? state.convoy : (state.units.find((u) => u.id === fromUnitId)?.inv);
    const dstArr = toType === 'convoy' ? state.convoy : (state.units.find((u) => u.id === toUnitId)?.inv);
    if (!srcArr || !dstArr || !srcArr[slotIdx]) return { ok: false, msg: 'ไม่พบไอเท็ม' };
    if (toType === 'unit' && dstArr.length >= 4) return { ok: false, msg: 'กระเป๋าตัวละครเต็ม (สูงสุด 4 ช่อง)' };
    const [item] = srcArr.splice(slotIdx, 1);
    dstArr.push(item);
    return { ok: true, msg: 'ย้ายไอเท็มสำเร็จ' };
  }

  function recruitVaultUnit(catalog, state, repoId, variantIdx = 0, freeSandbox = false) {
    const existing = state.units.find((u) => u.id === repoId);
    if (existing) {
      existing.variantIdx = variantIdx;
      return { ok: true, unit: existing, msg: 'อัปเดตรูปแบบอาวุธแล้ว' };
    }
    const cost = freeSandbox ? 0 : 400;
    if (state.gold < cost) {
      return { ok: false, msg: `ต้องใช้ ${cost}G (หรือเปิดโหมด Free Sandbox)` };
    }
    state.gold -= cost;
    const unit = makeUnitInstance(catalog, repoId, state.chapter, variantIdx);
    state.units.push(unit);
    return { ok: true, unit, msg: `Recruit สำเร็จ${cost ? ` (-${cost}G)` : ' (Sandbox ฟรี)'}!` };
  }

  function computeReviveCost(catalog, unit) {
    if (!unit) return 600;
    const cls = resolveCatalogHeroAndClass(catalog, unit)?.cls;
    const tier = cls?.tier || 1;
    const raw = 500 + (unit.lv || 1) * 75 + (tier - 1) * 450;
    return Math.round(raw / 50) * 50;
  }

  function computeReviveAllCost(catalog, koUnits) {
    if (!koUnits || !koUnits.length) return 0;
    const sum = koUnits.reduce((acc, u) => acc + computeReviveCost(catalog, u), 0);
    if (koUnits.length >= 2) {
      return Math.round((sum * 0.9) / 50) * 50;
    }
    return sum;
  }

  function reviveUnit(catalog, state, unitId) {
    const unit = state.units.find((u) => u.id === unitId);
    if (!unit) return { ok: false, msg: 'ไม่พบตัวละคร' };
    if (!unit.retreated && unit.hp > 0) return { ok: false, msg: 'ตัวละครนี้ยังมีชีวิตอยู่' };
    const cost = computeReviveCost(catalog, unit);
    if ((state.gold || 0) < cost) {
      return { ok: false, cost, msg: `Gold ไม่พอสำหรับชุบชีวิต (ต้องใช้ ${cost.toLocaleString()}G)` };
    }
    state.gold -= cost;
    unit.retreated = false;
    unit.hp = unit.stats.hp;
    return { ok: true, cost, msg: `ชุบชีวิตสำเร็จ (-${cost.toLocaleString()}G)` };
  }

  function reviveAllKoUnits(catalog, state) {
    const koList = (state.units || []).filter((u) => u.retreated || u.hp <= 0);
    if (!koList.length) return { ok: false, msg: 'ไม่มีตัวละครที่ KO อยู่' };
    const totalCost = computeReviveAllCost(catalog, koList);
    if ((state.gold || 0) < totalCost) {
      return { ok: false, cost: totalCost, msg: `Gold ไม่พอสำหรับชุบทั้งหมด (${totalCost.toLocaleString()}G)` };
    }
    state.gold -= totalCost;
    for (const u of koList) {
      u.retreated = false;
      u.hp = u.stats.hp;
    }
    return { ok: true, count: koList.length, cost: totalCost, msg: `ชุบชีวิต ${koList.length} ตัวละครแล้ว (-${totalCost.toLocaleString()}G)` };
  }

  window.FEProgression = {
    DEFAULT_STARTER_IDS,
    createInitialSave,
    migrateSave,
    resolveCatalogHeroAndClass,
    makeUnitInstance,
    recruitVaultUnit,
    pickBiomeForChapter,
    spawnNextEnemy,
    getStatCaps,
    grantExpAndLevelUp,
    healEntireParty,
    findAlivePartyMember,
    travel,
    handleEnemyDefeated,
    hasMasterSeal,
    promoteUnit,
    hasSecondSeal,
    getReclassOptions,
    reclassUnit,
    ensureUnitSkills,
    toggleEquipSkill,
    innateSkillForClass,
    getShopUnlockTier,
    computeSellPrice,
    computeReviveCost,
    computeReviveAllCost,
    reviveUnit,
    reviveAllKoUnits,
    buyItem,
    sellItem,
    useConsumable,
    transferItem,
  };
})();
