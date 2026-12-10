/**
 * Fire Emblem GBA Canvas Animation Engine (Authentic 240x160 3:2 Renderer).
 * Features:
 * - Living Pixel Idle Loop (breathing, hover, shadow pulse) in Arena & Podium Canvases
 * - Monster Entrance Animations (burrower, flying, humanoid, boss)
 * - Combat Dash + Trail + Weapon Slash + Hit Flash + Particles + Knockback
 * - Enemy Defeat Dissolve & Loot Drop VFX + Level-Up Gold Pillar
 * - Respects prefers-reduced-motion and caps canvas-only screen shake
 */
(function () {
  const NATIVE_W = 240;
  const NATIVE_H = 160;
  const PLAYER_X = 186;
  const ENEMY_X = 54;
  const GROUND_Y = 96;
  const TICK_MS = 1000 / 60;

  let canvas = null;
  let ctx = null;
  let catalog = null;
  let rafId = null;
  let lastTs = 0;

  const imgCache = new Map();
  const metaCache = new Map();
  const syncSprites = new Map();
  const syncImages = new Map();
  const repoIdleCache = new Map();
  const idleCanvasRegistry = new Map(); // canvasEl -> { classId, moveType, variantIdx, hoverSeed }

  const reducedMotionQuery = typeof window !== 'undefined' && window.matchMedia
    ? window.matchMedia('(prefers-reduced-motion: reduce)')
    : null;
  function isReducedMotion() {
    return !!(reducedMotionQuery && reducedMotionQuery.matches);
  }

  const state = {
    biome: null,
    playerClassId: null,
    playerVariantIdx: 0,
    playerWeaponType: null,
    enemyClassId: null,
    enemyVariantIdx: 0,
    enemyWeaponType: null,
    enemyEntranceType: 'humanoid',
    playerHpRatio: 1,
    enemyHpRatio: 1,
    playerDisplayRatio: 1,
    enemyDisplayRatio: 1,
    playerAnim: 'idle',
    enemyAnim: 'idle',
    playerStep: 0,
    enemyStep: 0,
    playerTickAcc: 0,
    enemyTickAcc: 0,
    idleClockMs: 0,
    playerFlashMs: 0,
    playerFlashMaxMs: 280,
    playerFlashKind: 'hit',
    enemyFlashMs: 0,
    enemyFlashMaxMs: 280,
    enemyFlashKind: 'hit',
    playerHurtMs: 0,
    playerHurtMaxMs: 260,
    enemyHurtMs: 0,
    enemyHurtMaxMs: 260,
    playerDodgeMs: 0,
    enemyDodgeMs: 0,
    playerKnockX: 0,
    enemyKnockX: 0,
    hitStopMs: 0,
    shakeMs: 0,
    shakeMag: 0,
    vignetteMs: 0,
    promoGlowMs: 0,
    levelUpVfxMs: 0,
    entranceAnim: null, // { type, elapsedMs, durMs, shockFired }
    enemyDefeatAnim: null, // { elapsedMs, durMs, lootLabel }
    shockwave: null, // { x, y, elapsedMs, durMs, color }
    impactStar: null, // { x, y, color, isCrit, elapsedMs, durMs }
    whooshVfx: null, // { x, y, dir, elapsedMs, durMs }
    spellVfx: null,
    slashVfx: null,
    lungeAnim: null, // { side, targetSide, elapsedMs, durMs, hitAtMs, act, maxDash }
    particles: [],
    floaters: [],
    activeQueue: [],
    currentAction: null,
  };

  function encodeRepoPath(relPath) {
    return String(relPath || '')
      .split('/')
      .map((seg) => encodeURIComponent(seg))
      .join('/');
  }

  function resolveFeRepoUrl(relPath) {
    if (!relPath) return '';
    if (relPath.startsWith('assets/')) return relPath;
    const clean = relPath.startsWith('REPO:') ? relPath.slice(5) : relPath;
    const enc = encodeRepoPath(clean);
    if (location.protocol === 'file:' && !navigator.onLine) {
      return `../_FE_Repo_Assets/${enc}`;
    }
    return `https://raw.githubusercontent.com/Klokinator/FE-Repo/main/${enc}`;
  }

  function resolveFeRepoFallbackUrl(relPath) {
    if (!relPath || relPath.startsWith('assets/')) return '';
    const clean = relPath.startsWith('REPO:') ? relPath.slice(5) : relPath;
    return `../_FE_Repo_Assets/${encodeRepoPath(clean)}`;
  }

  function removeChromaKeyToCanvas(img) {
    if (!img) return null;
    const useW = img.width > 260 ? 240 : img.width;
    const c = document.createElement('canvas');
    c.width = useW;
    c.height = img.height;
    const g = c.getContext('2d', { willReadFrequently: true });
    g.drawImage(img, 0, 0, useW, img.height, 0, 0, useW, img.height);
    try {
      const idata = g.getImageData(0, 0, c.width, c.height);
      const d = idata.data;
      for (let py = 0; py < Math.min(10, c.height); py++) {
        for (let px = Math.max(0, c.width - 42); px < c.width; px++) {
          d[(py * c.width + px) * 4 + 3] = 0;
        }
      }
      const samples = [
        [2, 14],
        [2, Math.min(c.height - 2, 40)],
        [Math.max(0, c.width - 4), Math.min(c.height - 2, 40)],
      ];
      let r0 = d[0], g0 = d[1], b0 = d[2], a0 = d[3];
      for (const [sx, sy] of samples) {
        const idx = (sy * c.width + sx) * 4;
        if (d[idx + 3] > 200) {
          r0 = d[idx]; g0 = d[idx + 1]; b0 = d[idx + 2]; a0 = d[idx + 3];
          break;
        }
      }
      if (a0 > 128) {
        for (let i = 0; i < d.length; i += 4) {
          if (d[i + 3] > 0 && Math.abs(d[i] - r0) <= 10 && Math.abs(d[i + 1] - g0) <= 10 && Math.abs(d[i + 2] - b0) <= 10) {
            d[i + 3] = 0;
          }
        }
      }
      g.putImageData(idata, 0, 0);
    } catch (_) {}
    return c;
  }

  function loadImageWithFallback(src, fallbackSrc) {
    if (!src) return Promise.resolve(null);
    if (imgCache.has(src)) return imgCache.get(src);
    const p = new Promise((resolve) => {
      const im = new Image();
      if (src.startsWith('http')) im.crossOrigin = 'anonymous';
      im.onload = () => resolve(im);
      im.onerror = () => {
        if (fallbackSrc && fallbackSrc !== src) {
          const fb = new Image();
          fb.crossOrigin = 'anonymous';
          fb.onload = () => resolve(fb);
          fb.onerror = () => resolve(null);
          fb.src = fallbackSrc;
        } else {
          resolve(null);
        }
      };
      im.src = src;
    });
    imgCache.set(src, p);
    return p;
  }

  function resolveSpriteKey(classId, weaponType) {
    if (!classId || !weaponType) return classId;
    const cls = catalog?.classes?.[classId];
    if (cls?.weaponSprites?.[weaponType]) return `${classId}__${weaponType}`;
    if (['anima', 'light', 'dark'].includes(weaponType) && cls?.weaponSprites) {
      const magKey = ['anima', 'light', 'dark'].find((m) => cls.weaponSprites[m]);
      if (magKey) return `${classId}__${magKey}`;
    }
    return classId;
  }

  function getSpriteBundle(classId, weaponType) {
    const key = resolveSpriteKey(classId, weaponType);
    return syncSprites.get(key) || syncSprites.get(classId) || null;
  }

  function loadSpriteMeta(spriteKey) {
    if (!spriteKey) return Promise.resolve(null);
    const [baseCid, wt] = String(spriteKey).split('__');
    const cls = catalog?.classes?.[baseCid];
    if (!cls) return Promise.resolve(null);
    if (metaCache.has(spriteKey)) return metaCache.get(spriteKey);
    const ws = (wt && cls.weaponSprites?.[wt]) ? cls.weaponSprites[wt] : cls;
    const metaStem = ws.spriteMeta ? ws.spriteMeta.split('/').pop().replace(/\.json$/, '') : spriteKey;
    const bundledMeta = window.FE_SPRITE_META?.[metaStem] || window.FE_SPRITE_META?.[spriteKey] || (!wt ? window.FE_SPRITE_META?.[baseCid] : null);
    const metaPromise = bundledMeta
      ? Promise.resolve(bundledMeta)
      : fetch(ws.spriteMeta).then((r) => (r.ok ? r.json() : null)).catch(() => null);
    const p = Promise.all([metaPromise, loadImageWithFallback(ws.sprite)]).then(([meta, img]) => {
      if (!meta || !img) return null;
      return { meta, img };
    });
    metaCache.set(spriteKey, p);
    return p;
  }

  function ensureRepoIdle(repoId, variantIdx = 0) {
    const key = `${repoId}:${variantIdx}`;
    if (repoIdleCache.has(key)) return;
    repoIdleCache.set(key, null);
    const entry = window.FE_FULL_REPO?.entries?.find((e) => e.id === repoId);
    if (!entry) return;
    const v = entry.v[variantIdx] || entry.v[0];
    const rel = v?.[2] || v?.[1];
    if (!rel) return;
    const primary = resolveFeRepoUrl(rel);
    const fb = resolveFeRepoFallbackUrl(rel);
    loadImageWithFallback(primary, fb).then((im) => {
      if (!im) return;
      const cleaned = removeChromaKeyToCanvas(im);
      let anchorX = Math.floor(cleaned.width / 2);
      let anchorY = cleaned.height - 6;
      let contentH = cleaned.height;
      try {
        const g = cleaned.getContext('2d');
        const d = g.getImageData(0, 0, cleaned.width, cleaned.height).data;
        let minX = cleaned.width, minY = cleaned.height, maxX = -1, maxY = -1;
        for (let y = 0; y < cleaned.height; y++) {
          for (let x = 0; x < cleaned.width; x++) {
            if (d[(y * cleaned.width + x) * 4 + 3] > 20) {
              if (x < minX) minX = x;
              if (x > maxX) maxX = x;
              if (y < minY) minY = y;
              if (y > maxY) maxY = y;
            }
          }
        }
        if (maxX >= minX && maxY >= minY) {
          anchorX = Math.round((minX + maxX) / 2);
          anchorY = maxY + 1;
          contentH = maxY - minY + 1;
        }
      } catch (_) {}
      repoIdleCache.set(key, { canvas: cleaned, anchorX, anchorY, contentH, gifRel: v?.[1] || '' });
    });
  }

  function ensureSprite(classId, variantIdx = 0, weaponType = null) {
    if (!classId) return;
    if (catalog?.classes?.[classId]) {
      const key = resolveSpriteKey(classId, weaponType);
      if (!syncSprites.has(key)) {
        syncSprites.set(key, null);
        loadSpriteMeta(key).then((res) => syncSprites.set(key, res));
      }
      if (key !== classId && !syncSprites.has(classId)) {
        syncSprites.set(classId, null);
        loadSpriteMeta(classId).then((res) => syncSprites.set(classId, res));
      }
    } else if (String(classId).startsWith('repo_')) {
      ensureRepoIdle(classId, variantIdx);
    }
  }

  function ensureImg(src) {
    if (!src || syncImages.has(src)) return;
    syncImages.set(src, null);
    loadImageWithFallback(src).then((im) => syncImages.set(src, im));
  }

  function preloadBiome(biomeObj) {
    if (!biomeObj) return;
    ensureImg(biomeObj.bg);
    ensureImg(biomeObj.platform);
  }

  function addFloater(x, y, text, color = '#fff', scale = 1) {
    state.floaters.push({ x, y, vy: -0.45, text, color, lifeMs: 950, maxMs: 950, scale });
  }

  function spawnParticles(x, y, colors, count = 10, opts = {}) {
    if (isReducedMotion()) return;
    const cap = Math.min(count, 18);
    for (let i = 0; i < cap; i++) {
      if (state.particles.length >= 42) state.particles.shift();
      const angle = (opts.angleMin ?? -Math.PI) + Math.random() * ((opts.angleMax ?? Math.PI) - (opts.angleMin ?? -Math.PI));
      const speed = (opts.speedMin ?? 0.5) + Math.random() * ((opts.speedMax ?? 2.2) - (opts.speedMin ?? 0.5));
      state.particles.push({
        x: x + (Math.random() - 0.5) * (opts.spreadX ?? 10),
        y: y + (Math.random() - 0.5) * (opts.spreadY ?? 8),
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed + (opts.vyBias ?? -0.6),
        gravity: opts.gravity ?? 0.06,
        size: opts.size ?? (Math.random() < 0.5 ? 2 : 3),
        color: colors[i % colors.length],
        lifeMs: opts.lifeMs ?? (320 + Math.random() * 240),
        maxMs: opts.lifeMs ?? 480,
      });
    }
  }

  function resetAnim(side, animName) {
    if (side === 'player') {
      state.playerAnim = animName;
      state.playerStep = 0;
      state.playerTickAcc = 0;
    } else {
      state.enemyAnim = animName;
      state.enemyStep = 0;
      state.enemyTickAcc = 0;
    }
  }

  function getMoveType(classId) {
    if (catalog?.classes?.[classId]?.moveType) return catalog.classes[classId].moveType;
    const s = String(classId || '').toLowerCase();
    if (/pegas|falco|wyvern|griffon|harrier|malig|gargoyle|dragon|angel/.test(s)) return 'flying';
    if (/mage|sage|druid|witch|necro|gorgon|oracle|miko/.test(s)) return 'hover';
    return 'infantry';
  }

  function computeIdleMotion(side, classId, clockMs) {
    if (isReducedMotion()) return { x: 0, y: 0, sx: 1, sy: 1, shadowScale: 1 };
    const mt = getMoveType(classId);
    const phase = side === 'player' ? 0 : 1.7;
    if (mt === 'flying') {
      const hover = Math.sin(clockMs / 310 + phase) * 2.6;
      return {
        x: Math.cos(clockMs / 620 + phase) * 0.8,
        y: hover - 4,
        sx: 1,
        sy: 1,
        shadowScale: 1 - (hover + 4) * 0.03,
      };
    }
    if (mt === 'hover') {
      const lev = Math.sin(clockMs / 420 + phase) * 1.4;
      return { x: 0, y: lev - 1.5, sx: 1, sy: 1, shadowScale: 1 - lev * 0.02 };
    }
    // Crisp GBA breathing cycle (subtle squash/stretch around bottom feet anchor)
    const breath = Math.sin(clockMs / 380 + phase);
    const step = breath > 0.2 ? 1 : (breath < -0.5 ? -1 : 0);
    return {
      x: 0,
      y: step === 1 ? -0.6 : 0,
      sx: step === -1 ? 1.02 : 1,
      sy: step === 1 ? 1.03 : (step === -1 ? 0.97 : 1),
      shadowScale: 1,
    };
  }

  function triggerEnemyEntrance(type = 'humanoid') {
    if (isReducedMotion()) {
      state.entranceAnim = null;
      return;
    }
    const durMap = { burrower: 520, flying: 540, boss: 600, humanoid: 440 };
    state.entranceAnim = {
      type: type || 'humanoid',
      elapsedMs: 0,
      durMs: durMap[type] || 440,
      shockFired: false,
    };
    if (type === 'burrower') {
      spawnParticles(ENEMY_X, GROUND_Y - 2, ['#d6b680', '#a8844c', '#7c5d32'], 12, {
        angleMin: -Math.PI, angleMax: 0, speedMin: 0.6, speedMax: 1.9, vyBias: -1.1, lifeMs: 420,
      });
    }
  }

  function triggerEnemyDefeat(lootLabel = '') {
    if (isReducedMotion()) {
      state.enemyDefeatAnim = null;
      return;
    }
    state.enemyFlashMs = 180;
    state.enemyDefeatAnim = { elapsedMs: 0, durMs: 440, lootLabel };
    spawnParticles(ENEMY_X, GROUND_Y - 22, ['#fde047', '#f8fafc', '#fbbf24', '#93c5fd'], 14, {
      speedMin: 0.8, speedMax: 2.5, vyBias: -1.0, lifeMs: 480,
    });
    if (lootLabel) {
      addFloater(ENEMY_X, 34, lootLabel, '#fde047', 1.05);
    }
  }

  function triggerLevelUpVfx() {
    if (isReducedMotion()) return;
    state.levelUpVfxMs = 1350;
    state.playerFlashMs = 260;
    state.shockwave = { x: PLAYER_X, y: GROUND_Y - 10, elapsedMs: 0, durMs: 520, color: '#fde047' };
    spawnParticles(PLAYER_X, GROUND_Y - 12, ['#fde047', '#fef08a', '#ffffff', '#60a5fa'], 26, {
      angleMin: -Math.PI * 0.92, angleMax: -Math.PI * 0.08, speedMin: 0.9, speedMax: 2.8, vyBias: -1.6, gravity: -0.02, lifeMs: 820,
    });
  }

  let promoTheaterRaf = null;
  function stopPromotionTheater() {
    if (promoTheaterRaf) {
      cancelAnimationFrame(promoTheaterRaf);
      promoTheaterRaf = null;
    }
  }

  function playPromotionTheater(canvasEl, opts) {
    stopPromotionTheater();
    if (!canvasEl) return;
    const oldClassId = opts.oldClassId;
    const newClassId = opts.newClassId;
    const isReclass = opts.mode === 'reclass';
    const reduced = isReducedMotion();

    Promise.all([
      loadSpriteMeta(oldClassId),
      loadSpriteMeta(newClassId),
    ]).then(([oldBundle, newBundle]) => {
      if (!canvasEl.isConnected) return;
      const g = canvasEl.getContext('2d');
      if (!g) return;
      g.imageSmoothingEnabled = false;

      const W = 240;
      const H = 160;
      const PLAT_X = 126;
      const PLAT_Y = 106;
      const stars = Array.from({ length: 28 }, (_, i) => ({
        x: (i * 47 + 19) % W,
        y: (i * 29 + 11) % 108,
        p: i * 0.7,
      }));
      const sparks = [];
      let transformed = false;
      let atkDone = false;
      let atkStep = 0;
      let atkAcc = 0;
      const emptyFrameCache = new Map();
      const startTs = performance.now();
      let prevTs = startTs;

      function isFrameEmpty(bundle, fIdx) {
        const key = `${bundle.meta?.id || ''}:${fIdx}`;
        if (emptyFrameCache.has(key)) return emptyFrameCache.get(key);
        const { fw, fh } = bundle.meta;
        let empty = true;
        try {
          const off = document.createElement('canvas');
          off.width = fw;
          off.height = fh;
          const og = off.getContext('2d');
          og.drawImage(bundle.img, fIdx * fw, 0, fw, fh, 0, 0, fw, fh);
          const data = og.getImageData(0, 0, fw, fh).data;
          for (let y = 0; y < fh && empty; y += 3) {
            for (let x = 0; x < fw; x += 3) {
              if (data[(y * fw + x) * 4 + 3] > 20) {
                empty = false;
                break;
              }
            }
          }
        } catch (_) {
          empty = false;
        }
        emptyFrameCache.set(key, empty);
        return empty;
      }

      function computeStageScale(bundle) {
        if (!bundle || !bundle.meta) return 1;
        const idleIdx = bundle.meta.anims?.idle?.[0]?.[0] || 0;
        const bnd = getIdleContentBounds(bundle, idleIdx);
        const ch = Math.max(16, bnd.bh || 48);
        if (ch > 68) return 68 / ch;
        if (ch < 36) return Math.min(1.45, 44 / ch);
        return 1;
      }

      if (!reduced && window.FEAudio) {
        window.FEAudio.play('promoteCharge');
      }
      if (reduced) {
        transformed = true;
        if (typeof opts.onTransformed === 'function') opts.onTransformed();
        if (typeof opts.onDone === 'function') opts.onDone();
      }

      function drawPlatform(cx, cy, glowAlpha) {
        g.save();
        g.fillStyle = '#1e293b';
        g.fillRect(cx - 46, cy + 2, 92, 10);
        g.fillStyle = '#334155';
        g.fillRect(cx - 44, cy - 2, 88, 6);
        g.fillStyle = isReclass ? '#38bdf8' : '#64748b';
        g.fillRect(cx - 42, cy - 2, 84, 2);
        if (glowAlpha > 0) {
          g.fillStyle = isReclass
            ? `rgba(56, 189, 248, ${glowAlpha * 0.55})`
            : `rgba(253, 224, 71, ${glowAlpha * 0.55})`;
          g.beginPath();
          g.ellipse(cx, cy, 42, 7, 0, 0, Math.PI * 2);
          g.fill();
        }
        g.restore();
      }

      function frame(ts) {
        if (!canvasEl.isConnected) {
          stopPromotionTheater();
          return;
        }
        const dt = Math.min(50, ts - prevTs);
        prevTs = ts;
        const elapsed = reduced ? 4000 : (ts - startTs);

        // Background starry void
        const bgGrad = g.createLinearGradient(0, 0, 0, H);
        bgGrad.addColorStop(0, isReclass ? '#07111e' : '#070b19');
        bgGrad.addColorStop(0.65, isReclass ? '#0f2744' : '#101d3b');
        bgGrad.addColorStop(1, '#090e1c');
        g.fillStyle = bgGrad;
        g.fillRect(0, 0, W, H);

        for (const st of stars) {
          const a = 0.35 + 0.55 * Math.abs(Math.sin(ts / 520 + st.p));
          g.fillStyle = `rgba(226, 232, 240, ${a.toFixed(2)})`;
          g.fillRect(st.x, st.y, 1.5, 1.5);
        }

        const chargeDur = 1150;
        const flashPeak = 1220;
        const atkStart = 1480;

        if (!transformed && elapsed >= flashPeak) {
          transformed = true;
          if (window.FEAudio) window.FEAudio.play('promote');
          if (typeof opts.onTransformed === 'function') opts.onTransformed();
          for (let i = 0; i < 28; i++) {
            const ang = (Math.PI * 2 * i) / 28;
            const spd = 1.2 + (i % 4) * 0.65;
            sparks.push({
              x: PLAT_X,
              y: PLAT_Y - 18,
              vx: Math.cos(ang) * spd,
              vy: Math.sin(ang) * spd - 0.5,
              life: 700,
              maxLife: 700,
              col: i % 2 === 0 ? (isReclass ? '#38bdf8' : '#fde047') : '#f8fafc',
            });
          }
        }

        const chargeRatio = Math.min(1, elapsed / chargeDur);
        drawPlatform(PLAT_X, PLAT_Y, transformed ? 0.45 : 0.25 + chargeRatio * 0.75);

        // Rising light pillar & rings during charge
        if (!transformed) {
          const bw = 18 + chargeRatio * 26;
          const pGrad = g.createLinearGradient(PLAT_X - bw, 0, PLAT_X + bw, 0);
          pGrad.addColorStop(0, 'rgba(56, 189, 248, 0)');
          pGrad.addColorStop(0.5, isReclass
            ? `rgba(56, 189, 248, ${(0.22 + chargeRatio * 0.48).toFixed(2)})`
            : `rgba(253, 224, 71, ${(0.22 + chargeRatio * 0.48).toFixed(2)})`);
          pGrad.addColorStop(1, 'rgba(56, 189, 248, 0)');
          g.fillStyle = pGrad;
          g.fillRect(PLAT_X - bw, 0, bw * 2, PLAT_Y + 2);

          for (let r = 0; r < 3; r++) {
            const prog = ((elapsed / 420) + r * 0.33) % 1;
            const ry = PLAT_Y - prog * 56;
            const rw = 28 - prog * 10;
            g.strokeStyle = isReclass
              ? `rgba(125, 211, 252, ${(1 - prog).toFixed(2)})`
              : `rgba(253, 224, 71, ${(1 - prog).toFixed(2)})`;
            g.lineWidth = 1.5;
            g.beginPath();
            g.ellipse(PLAT_X, ry, rw, 5, 0, 0, Math.PI * 2);
            g.stroke();
          }
        }

        // Select sprite & frame safely anchored to pedestal center
        const bundle = transformed ? (newBundle || oldBundle) : (oldBundle || newBundle);
        if (bundle && bundle.meta) {
          const { fw, fh, anchorX, anchorY, anims } = bundle.meta;
          const idleIdx = anims?.idle?.[0]?.[0] || 0;
          const scale = computeStageScale(bundle);
          let frameIdx = idleIdx;
          let drawX = PLAT_X;
          let drawY = PLAT_Y;

          if (!transformed) {
            const jit = chargeRatio > 0.45 ? Math.sin(elapsed * 0.14) * chargeRatio * 1.6 : 0;
            drawX += jit;
          } else if (elapsed >= atkStart && !atkDone) {
            const seq = anims?.attack && anims.attack.length > 1 ? anims.attack : anims?.idle;
            if (seq && seq.length > 1) {
              atkAcc += dt;
              const fDur = Math.max(18, (seq[atkStep]?.[1] || 4) * TICK_MS);
              if (atkAcc >= fDur) {
                atkAcc -= fDur;
                atkStep += 1;
                if (atkStep >= seq.length || elapsed - atkStart >= 3400) {
                  atkDone = true;
                  if (typeof opts.onDone === 'function') opts.onDone();
                }
              }
              frameIdx = seq[Math.min(atkStep, seq.length - 1)]?.[0] ?? idleIdx;
            } else {
              atkDone = true;
              if (typeof opts.onDone === 'function') opts.onDone();
            }
          } else if (atkDone) {
            const breath = Math.sin(ts / 360);
            drawY += breath > 0.35 ? -0.6 : 0;
          }

          if (!isFrameEmpty(bundle, frameIdx)) {
            g.save();
            g.translate(Math.round(drawX), Math.round(drawY));
            g.scale(scale, scale);
            if (!transformed && chargeRatio > 0.28) {
              const bright = (1 + chargeRatio * 2.2).toFixed(2);
              g.filter = `brightness(${bright}) contrast(1.15)`;
            }
            g.drawImage(bundle.img, frameIdx * fw, 0, fw, fh, -anchorX, -anchorY, fw, fh);
            g.restore();
          }
        }

        // Radial sparks
        for (let i = sparks.length - 1; i >= 0; i--) {
          const sp = sparks[i];
          sp.x += sp.vx * (dt / 16);
          sp.y += sp.vy * (dt / 16);
          sp.vy += 0.04;
          sp.life -= dt;
          if (sp.life <= 0) {
            sparks.splice(i, 1);
            continue;
          }
          g.fillStyle = sp.col;
          g.globalAlpha = Math.max(0, sp.life / sp.maxLife);
          g.fillRect(Math.round(sp.x), Math.round(sp.y), 2.5, 2.5);
          g.globalAlpha = 1;
        }

        // Clean Whiteout Flash across transformation peak
        if (!reduced && elapsed >= 1100 && elapsed <= 1500) {
          const wAlpha = elapsed < flashPeak
            ? (elapsed - 1100) / 120
            : Math.max(0, 1 - (elapsed - flashPeak) / 280);
          g.fillStyle = `rgba(255, 255, 255, ${Math.min(0.95, Math.max(0, wAlpha)).toFixed(2)})`;
          g.fillRect(0, 0, W, H);
        }

        promoTheaterRaf = requestAnimationFrame(frame);
      }

      promoTheaterRaf = requestAnimationFrame(frame);
    });
  }

  function advanceSide(side, dtMs) {
    const classId = side === 'player' ? state.playerClassId : state.enemyClassId;
    const wType = side === 'player' ? state.playerWeaponType : state.enemyWeaponType;
    const bundle = getSpriteBundle(classId, wType);
    if (!bundle) return;
    const animName = side === 'player' ? state.playerAnim : state.enemyAnim;
    const seq = bundle.meta.anims[animName] || bundle.meta.anims.idle;
    if (!seq || !seq.length) return;

    let step = side === 'player' ? state.playerStep : state.enemyStep;
    let acc = (side === 'player' ? state.playerTickAcc : state.enemyTickAcc) + dtMs;
    if (step >= seq.length) step = 0;

    let guard = 0;
    while (guard++ < 8) {
      const frameDurMs = Math.max(16, (seq[step][1] || 4) * TICK_MS);
      if (acc < frameDurMs) break;
      acc -= frameDurMs;
      step++;
      if (step >= seq.length) {
        if (animName === 'idle') {
          step = 0;
        } else {
          if (side === 'player') {
            state.playerAnim = 'idle';
            state.playerStep = 0;
            state.playerTickAcc = 0;
          } else {
            state.enemyAnim = 'idle';
            state.enemyStep = 0;
            state.enemyTickAcc = 0;
          }
          onSideAnimDone(side);
          return;
        }
      } else {
        checkHitFrameTrigger(side, animName, step, bundle.meta);
      }
    }
    if (side === 'player') {
      state.playerStep = step;
      state.playerTickAcc = acc;
    } else {
      state.enemyStep = step;
      state.enemyTickAcc = acc;
    }
  }

  function checkHitFrameTrigger(side, animName, step, meta) {
    const act = state.currentAction;
    if (!act || act.side !== side) return;
    const targetStep = animName === 'crit' ? meta.critHitStep : meta.hitStep;
    if (act.dodged && !act.dodgeStarted) {
      const preStep = Math.max(0, targetStep - 2);
      if (step >= preStep) {
        act.dodgeStarted = true;
        resetAnim(act.targetSide, 'dodge');
        if (!isReducedMotion()) {
          if (act.targetSide === 'player') state.playerDodgeMs = 460;
          else state.enemyDodgeMs = 460;
        }
      }
    }
    if (act.hitFired) return;
    if (step >= targetStep) {
      act.hitFired = true;
      fireActionImpact(act);
    }
  }

  function fireActionImpact(act) {
    const tx = act.targetSide === 'enemy' ? ENEMY_X : PLAYER_X;
    if (act.dodged) {
      if (!act.dodgeStarted) {
        act.dodgeStarted = true;
        resetAnim(act.targetSide, 'dodge');
        if (!isReducedMotion()) {
          if (act.targetSide === 'player') state.playerDodgeMs = 460;
          else state.enemyDodgeMs = 460;
        }
      }
      if (!isReducedMotion()) {
        state.whooshVfx = {
          x: tx,
          y: GROUND_Y - 26,
          dir: act.targetSide === 'player' ? 1 : -1,
          elapsedMs: 0,
          durMs: 280,
        };
        spawnParticles(tx, GROUND_Y - 2, ['#e2e8f0', '#93c5fd'], 8, {
          angleMin: -Math.PI, angleMax: 0, speedMin: 0.7, speedMax: 1.8, vyBias: -0.5, lifeMs: 280,
        });
      }
      if (window.FEAudio) window.FEAudio.play('dodge');
      addFloater(tx, 40, 'MISS!', '#7dd3fc', 1.24);
      if (typeof act.onHit === 'function') act.onHit();
      return;
    }

    if (act.isBlocked) {
      if (window.FEAudio) window.FEAudio.play('dodge');
      addFloater(tx, 46, 'GUARD! 0', '#fde047', 1.08);
      spawnParticles(tx, GROUND_Y - 22, ['#fde047', '#ffffff'], 8, { speedMin: 0.7, speedMax: 1.8 });
      if (typeof act.onHit === 'function') act.onHit();
      return;
    }

    const reduced = isReducedMotion();
    const flashDur = act.isCrit ? 360 : 280;
    const hurtDur = reduced ? 0 : (act.isCrit ? 340 : 260);
    const knock = reduced ? 0 : (act.isCrit ? 16 : 10);
    state.hitStopMs = reduced ? 0 : (act.isCrit ? 110 : 65);
    if (act.targetSide === 'enemy') {
      state.enemyFlashMs = flashDur;
      state.enemyFlashMaxMs = flashDur;
      state.enemyFlashKind = act.isCrit ? 'crit' : 'hit';
      state.enemyHurtMs = hurtDur;
      state.enemyHurtMaxMs = hurtDur || 260;
      state.enemyKnockX = -knock;
    } else {
      state.playerFlashMs = flashDur;
      state.playerFlashMaxMs = flashDur;
      state.playerFlashKind = act.isCrit ? 'crit' : 'hit';
      state.playerHurtMs = hurtDur;
      state.playerHurtMaxMs = hurtDur || 260;
      state.playerKnockX = knock;
      if (!reduced) state.vignetteMs = 260;
    }

    // Mild, bounded canvas-only screen shake & impact rings/starburst
    if (!reduced) {
      state.shakeMs = act.isCrit ? 240 : 150;
      state.shakeMag = act.isCrit ? 4.2 : 2.5;
      state.shockwave = {
        x: tx,
        y: GROUND_Y - 12,
        elapsedMs: 0,
        durMs: act.isCrit ? 320 : 240,
        color: act.isCrit ? '#fde047' : (act.targetSide === 'enemy' ? '#93c5fd' : '#f87171'),
      };
      state.impactStar = {
        x: tx,
        y: GROUND_Y - 26,
        isCrit: !!act.isCrit,
        color: act.isCrit ? '#fde047' : (act.targetSide === 'enemy' ? '#ffffff' : '#fca5a5'),
        elapsedMs: 0,
        durMs: act.isCrit ? 220 : 160,
      };
    }

    const hasSpell = !!(act.spellType && catalog?.spells?.[act.spellType]);
    if (hasSpell) {
      ensureImg(catalog.spells[act.spellType].src);
      state.spellVfx = { id: act.spellType, targetSide: act.targetSide, elapsedMs: 0, durMs: 500 };
    }
    const isPhysWep = ['sword', 'lance', 'axe', 'bow'].includes(act.weaponType);
    if (!hasSpell || isPhysWep) {
      state.slashVfx = {
        x: tx,
        y: GROUND_Y - 26,
        side: act.side,
        weaponType: act.weaponType || 'sword',
        isCrit: !!act.isCrit,
        isEffective: !!act.isEffective,
        isBrave: !!act.isBrave,
        elapsedMs: 0,
        durMs: act.isCrit ? 300 : 260,
      };
    }

    // Directional impact sparks away from attacker
    const awayCenter = act.targetSide === 'enemy' ? Math.PI : 0;
    const sparkColors = act.isCrit
      ? ['#fde047', '#ffffff', '#f97316']
      : (act.targetSide === 'enemy' ? ['#ffffff', '#93c5fd', '#fde047'] : ['#fca5a5', '#ef4444', '#ffffff']);
    spawnParticles(tx, GROUND_Y - 24, sparkColors, act.isCrit ? 18 : 12, {
      angleMin: awayCenter - 1.15,
      angleMax: awayCenter + 1.15,
      speedMin: 1.1,
      speedMax: act.isCrit ? 3.6 : 2.6,
      vyBias: -0.65,
      lifeMs: act.isCrit ? 440 : 320,
    });

    if (window.FEAudio) {
      if (act.isCrit) window.FEAudio.play('crit');
      else if (act.spellType) window.FEAudio.play('magic');
      else window.FEAudio.play('hit');
    }

    const label = act.isCrit ? `CRIT -${act.damage}!` : `-${act.damage}`;
    const color = act.isCrit ? '#fde047' : (act.targetSide === 'enemy' ? '#ffffff' : '#fca5a5');
    addFloater(tx, 44, label, color, act.isCrit ? 1.32 : 1.08);

    if (typeof act.onHit === 'function') act.onHit();
  }

  function onSideAnimDone(side) {
    const act = state.currentAction;
    if (!act || act.side !== side) return;
    if (!act.hitFired) {
      act.hitFired = true;
      fireActionImpact(act);
    }
    if (typeof act.onComplete === 'function') act.onComplete();
    state.currentAction = null;
    startNextQueuedAction();
  }

  function startNextQueuedAction() {
    if (state.currentAction || !state.activeQueue.length) return;
    const next = state.activeQueue.shift();
    state.currentAction = next;
    if (next.spellType && catalog?.spells?.[next.spellType]) {
      ensureImg(catalog.spells[next.spellType].src);
    }
    if (window.FEAudio && !next.dodged) {
      if (next.isSkill) window.FEAudio.play('skill');
      else if (next.spellType) window.FEAudio.play('magic');
      else window.FEAudio.play('slash');
    }
    if (next.isSkill && next.skillData) {
      showSkillCutIn(next.side, next.skillData, next.portrait);
    }
    const classId = next.side === 'player' ? state.playerClassId : state.enemyClassId;
    const wType = next.side === 'player' ? state.playerWeaponType : state.enemyWeaponType;
    const bundle = getSpriteBundle(classId, wType);

    if (bundle) {
      resetAnim(next.side, next.isCrit ? 'crit' : 'attack');
      // Subtle forward dash + trail even on GBA sprite animations for crisp RPG feel
      if (!isReducedMotion() && !next.spellType) {
        state.lungeAnim = {
          side: next.side,
          targetSide: next.targetSide,
          elapsedMs: 0,
          durMs: 520,
          hitAtMs: 9999, // sprite hitStep handles impact
          act: next,
          maxDash: 36,
          spriteBacked: true,
        };
      }
    } else {
      state.lungeAnim = {
        side: next.side,
        targetSide: next.targetSide,
        elapsedMs: 0,
        durMs: 620,
        hitAtMs: 250,
        act: next,
        maxDash: 94,
        spriteBacked: false,
      };
    }
  }

  function computeLungeOffset(side) {
    const la = state.lungeAnim;
    if (!la) return { x: 0, y: 0, trails: [] };
    const p = Math.max(0, Math.min(1, la.elapsedMs / la.durMs));
    const dir = side === 'enemy' ? 1 : -1;
    const maxDash = la.maxDash || 90;
    if (la.side === side) {
      let dist = 0;
      let hop = 0;
      if (p < 0.18) {
        dist = -6 * (p / 0.18);
      } else if (p < 0.42) {
        const t = (p - 0.18) / 0.24;
        dist = -6 + (maxDash + 6) * t;
        hop = -Math.sin(t * Math.PI) * (la.spriteBacked ? 4 : 9);
      } else if (p < 0.65) {
        const t = (p - 0.42) / 0.23;
        dist = maxDash - 10 * t;
      } else {
        const t = (p - 0.65) / 0.35;
        dist = (maxDash - 10) * (1 - t);
        hop = -Math.sin(t * Math.PI) * 4;
      }
      const x = dir * dist;
      const trails = (p >= 0.2 && p <= 0.56)
        ? [
            { x: x - dir * 10, y: hop * 0.7, a: 0.36 },
            { x: x - dir * 20, y: hop * 0.4, a: 0.16 },
          ]
        : [];
      return { x, y: hop, trails };
    }
    if (la.targetSide === side && p >= 0.38 && p <= 0.65 && !la.spriteBacked) {
      const dodged = la.act?.dodged;
      return { x: dodged ? -dir * 16 : -dir * 4, y: dodged ? -4 : 0, trails: [] };
    }
    return { x: 0, y: 0, trails: [] };
  }

  function computeEntranceOffset(side) {
    if (side !== 'enemy' || !state.entranceAnim) return { x: 0, y: 0, clipGround: false, alpha: 1 };
    const ea = state.entranceAnim;
    const p = Math.max(0, Math.min(1, ea.elapsedMs / ea.durMs));
    const easeOut = 1 - Math.pow(1 - p, 3);
    if (ea.type === 'burrower') {
      return { x: 0, y: (1 - easeOut) * 40, clipGround: true, alpha: Math.min(1, p * 2.2) };
    }
    if (ea.type === 'flying') {
      return {
        x: (1 - easeOut) * -58,
        y: (1 - easeOut) * -42 - Math.sin(p * Math.PI) * 8,
        clipGround: false,
        alpha: Math.min(1, p * 2.5),
      };
    }
    if (ea.type === 'boss') {
      if (p < 0.65) {
        const t = p / 0.65;
        return { x: 0, y: (1 - t * t) * -76, clipGround: false, alpha: 1 };
      }
      const bounce = Math.sin(((p - 0.65) / 0.35) * Math.PI) * -4;
      return { x: 0, y: bounce, clipGround: false, alpha: 1 };
    }
    // humanoid walk-in
    const bob = p < 0.95 ? -Math.abs(Math.sin(p * Math.PI * 3)) * 2.5 : 0;
    return { x: (1 - easeOut) * -52, y: bob, clipGround: false, alpha: Math.min(1, p * 3) };
  }

  let tintCanvas = null;
  let tintCtx = null;
  function getTintContext(w, h) {
    if (typeof document === 'undefined') return null;
    if (!tintCanvas) {
      tintCanvas = document.createElement('canvas');
      tintCtx = tintCanvas.getContext('2d');
    }
    const cw = Math.max(16, Math.ceil(w));
    const ch = Math.max(16, Math.ceil(h));
    if (tintCanvas.width < cw) tintCanvas.width = cw;
    if (tintCanvas.height < ch) tintCanvas.height = ch;
    return tintCtx;
  }

  function drawUnit(side) {
    const classId = side === 'player' ? state.playerClassId : state.enemyClassId;
    const baseX = side === 'player' ? PLAYER_X : ENEMY_X;
    const baseY = GROUND_Y;
    const flashMs = side === 'player' ? state.playerFlashMs : state.enemyFlashMs;
    const flashMax = side === 'player' ? (state.playerFlashMaxMs || 280) : (state.enemyFlashMaxMs || 280);
    const flashKind = side === 'player' ? state.playerFlashKind : state.enemyFlashKind;
    const hurtMs = side === 'player' ? state.playerHurtMs : state.enemyHurtMs;
    const hurtMax = side === 'player' ? (state.playerHurtMaxMs || 260) : (state.enemyHurtMaxMs || 260);
    const knockX = side === 'player' ? state.playerKnockX : state.enemyKnockX;
    const lunge = computeLungeOffset(side);
    const ent = computeEntranceOffset(side);

    const isAttacking = (side === 'player' ? state.playerAnim : state.enemyAnim) !== 'idle' || !!state.lungeAnim;
    const idleMo = isAttacking ? { x: 0, y: 0, sx: 1, sy: 1, shadowScale: 1 } : computeIdleMotion(side, classId, state.idleClockMs);

    let defeatAlpha = 1;
    let defeatY = 0;
    if (side === 'enemy' && state.enemyDefeatAnim) {
      const dp = Math.min(1, state.enemyDefeatAnim.elapsedMs / state.enemyDefeatAnim.durMs);
      defeatAlpha = Math.max(0, 1 - dp);
      defeatY = dp * 6;
    }

    const dodgeMs = side === 'player' ? state.playerDodgeMs : state.enemyDodgeMs;
    const dodgeProg = dodgeMs > 0 ? Math.sin((1 - dodgeMs / 460) * Math.PI) : 0;
    const dodgeDir = side === 'player' ? 1 : -1;
    const dodgeX = dodgeProg * dodgeDir * 22;
    const dodgeY = -dodgeProg * 6;

    const reduced = isReducedMotion();
    let hurtX = 0, hurtY = 0, hurtSx = 1, hurtSy = 1;
    if (hurtMs > 0 && !reduced) {
      const decay = Math.min(1, hurtMs / Math.max(1, hurtMax));
      const mag = hurtMax > 280 ? 4.5 : 3.0;
      hurtX = Math.sin(hurtMs * 0.16) * mag * decay;
      hurtY = Math.cos(hurtMs * 0.23) * 1.2 * decay;
      if (hurtMs > hurtMax - 130) {
        hurtSx = 0.9;
        hurtSy = 1.07;
      }
    }

    let flashColor = null;
    let flashAlpha = 0;
    if (flashMs > 0) {
      const beat = Math.floor(Math.max(0, flashMax - flashMs) / 55);
      flashColor = beat % 2 === 0 ? '#ffffff' : (flashKind === 'crit' ? '#fde047' : '#ef4444');
      flashAlpha = beat % 2 === 0 ? 0.92 : 0.65;
    }

    const totalX = baseX + lunge.x + knockX + hurtX + ent.x + idleMo.x + dodgeX;
    const totalY = baseY + lunge.y + hurtY + ent.y + idleMo.y + defeatY + dodgeY;

    const wType = side === 'player' ? state.playerWeaponType : state.enemyWeaponType;
    const bundle = getSpriteBundle(classId, wType);
    if (bundle) {
      const animName = side === 'player' ? state.playerAnim : state.enemyAnim;
      const seq = bundle.meta.anims[animName] || bundle.meta.anims.idle;
      const step = Math.min(seq.length - 1, side === 'player' ? state.playerStep : state.enemyStep);
      const frameIdx = seq[step] ? seq[step][0] : 0;
      const { fw, fh, anchorX, anchorY } = bundle.meta;
      const idleIdx = bundle.meta.anims?.idle?.[0]?.[0] || 0;
      const contentH = getIdleContentBounds(bundle, idleIdx).bh;
      const scale = contentH > 88 ? 88 / contentH : 1;

      let offsetX = 0, offsetY = 0;
      if (animName === 'crit' && bundle.meta.syntheticCrit) {
        offsetY -= Math.sin((step / Math.max(1, seq.length)) * Math.PI) * 8;
      }

      if (defeatAlpha > 0.25 && !state.entranceAnim) {
        for (const tr of lunge.trails) {
          ctx.save();
          ctx.globalAlpha = tr.a;
          ctx.translate(Math.round(baseX + tr.x), Math.round(baseY + tr.y));
          ctx.scale(side === 'enemy' ? -scale : scale, scale);
          ctx.drawImage(bundle.img, frameIdx * fw, 0, fw, fh, -anchorX, -anchorY, fw, fh);
          ctx.restore();
        }
        if (dodgeProg > 0.12) {
          const ghosts = [
            { dx: -dodgeDir * 8, dy: dodgeY * 0.5, a: 0.42 * dodgeProg },
            { dx: -dodgeDir * 16, dy: dodgeY * 0.2, a: 0.22 * dodgeProg },
          ];
          for (const gh of ghosts) {
            ctx.save();
            ctx.globalAlpha = gh.a;
            ctx.translate(Math.round(totalX + gh.dx), Math.round(baseY + gh.dy));
            ctx.scale(side === 'enemy' ? -scale : scale, scale);
            ctx.drawImage(bundle.img, frameIdx * fw, 0, fw, fh, -anchorX, -anchorY, fw, fh);
            ctx.restore();
          }
        }
      }

      ctx.save();
      if (ent.clipGround) {
        ctx.beginPath();
        ctx.rect(0, 0, NATIVE_W, GROUND_Y + 2);
        ctx.clip();
      }
      ctx.globalAlpha = Math.min(ent.alpha, defeatAlpha);
      ctx.translate(Math.round(totalX + offsetX), Math.round(totalY + offsetY));
      ctx.scale((side === 'enemy' ? -scale : scale) * idleMo.sx * hurtSx, scale * idleMo.sy * hurtSy);
      ctx.drawImage(bundle.img, frameIdx * fw, 0, fw, fh, -anchorX, -anchorY, fw, fh);
      if (flashColor && flashAlpha > 0) {
        const tc = getTintContext(fw, fh);
        if (tc) {
          tc.clearRect(0, 0, fw, fh);
          tc.globalCompositeOperation = 'source-over';
          tc.imageSmoothingEnabled = false;
          tc.drawImage(bundle.img, frameIdx * fw, 0, fw, fh, 0, 0, fw, fh);
          tc.globalCompositeOperation = 'source-in';
          tc.fillStyle = flashColor;
          tc.fillRect(0, 0, fw, fh);
          tc.globalCompositeOperation = 'source-over';
          ctx.save();
          ctx.globalAlpha = flashAlpha * Math.min(ent.alpha, defeatAlpha);
          ctx.drawImage(tintCanvas, 0, 0, fw, fh, -anchorX, -anchorY, fw, fh);
          ctx.restore();
        }
      }
      ctx.restore();
      return;
    }

    if (String(classId).startsWith('repo_')) {
      const vIdx = side === 'player' ? state.playerVariantIdx : (state.enemyVariantIdx || 0);
      const repoBundle = repoIdleCache.get(`${classId}:${vIdx}`);
      if (repoBundle?.canvas) {
        const contentH = repoBundle.contentH || repoBundle.canvas.height;
        const scale = contentH > 88 ? 88 / contentH : 1;
        for (const tr of lunge.trails) {
          ctx.save();
          ctx.globalAlpha = tr.a;
          ctx.translate(Math.round(baseX + tr.x), Math.round(baseY + tr.y));
          ctx.scale(side === 'enemy' ? -scale : scale, scale);
          ctx.drawImage(repoBundle.canvas, -repoBundle.anchorX, -repoBundle.anchorY);
          ctx.restore();
        }
        if (dodgeProg > 0.12) {
          const ghosts = [
            { dx: -dodgeDir * 8, dy: dodgeY * 0.5, a: 0.42 * dodgeProg },
            { dx: -dodgeDir * 16, dy: dodgeY * 0.2, a: 0.22 * dodgeProg },
          ];
          for (const gh of ghosts) {
            ctx.save();
            ctx.globalAlpha = gh.a;
            ctx.translate(Math.round(totalX + gh.dx), Math.round(baseY + gh.dy));
            ctx.scale(side === 'enemy' ? -scale : scale, scale);
            ctx.drawImage(repoBundle.canvas, -repoBundle.anchorX, -repoBundle.anchorY);
            ctx.restore();
          }
        }
        ctx.save();
        if (ent.clipGround) {
          ctx.beginPath();
          ctx.rect(0, 0, NATIVE_W, GROUND_Y + 2);
          ctx.clip();
        }
        ctx.globalAlpha = Math.min(ent.alpha, defeatAlpha);
        ctx.translate(Math.round(totalX), Math.round(totalY));
        ctx.scale((side === 'enemy' ? -scale : scale) * idleMo.sx * hurtSx, scale * idleMo.sy * hurtSy);
        ctx.drawImage(repoBundle.canvas, -repoBundle.anchorX, -repoBundle.anchorY);
        if (flashColor && flashAlpha > 0) {
          const rw = repoBundle.canvas.width;
          const rh = repoBundle.canvas.height;
          const tc = getTintContext(rw, rh);
          if (tc) {
            tc.clearRect(0, 0, rw, rh);
            tc.globalCompositeOperation = 'source-over';
            tc.imageSmoothingEnabled = false;
            tc.drawImage(repoBundle.canvas, 0, 0);
            tc.globalCompositeOperation = 'source-in';
            tc.fillStyle = flashColor;
            tc.fillRect(0, 0, rw, rh);
            tc.globalCompositeOperation = 'source-over';
            ctx.save();
            ctx.globalAlpha = flashAlpha * Math.min(ent.alpha, defeatAlpha);
            ctx.drawImage(tintCanvas, 0, 0, rw, rh, -repoBundle.anchorX, -repoBundle.anchorY, rw, rh);
            ctx.restore();
          }
        }
        ctx.restore();
      }
    }
  }

  function getIdleContentBounds(bundle, idleIdx) {
    if (bundle._idleBounds) return bundle._idleBounds;
    const { fw, fh, anchorX, anchorY } = bundle.meta;
    let bounds = { cx: anchorX, by: anchorY, bw: fw * 0.5, bh: fh * 0.65 };
    try {
      const off = document.createElement('canvas');
      off.width = fw;
      off.height = fh;
      const og = off.getContext('2d');
      og.drawImage(bundle.img, idleIdx * fw, 0, fw, fh, 0, 0, fw, fh);
      const data = og.getImageData(0, 0, fw, fh).data;
      let minX = fw, minY = fh, maxX = -1, maxY = -1;
      for (let y = 0; y < fh; y++) {
        for (let x = 0; x < fw; x++) {
          if (data[(y * fw + x) * 4 + 3] > 20) {
            if (x < minX) minX = x;
            if (x > maxX) maxX = x;
            if (y < minY) minY = y;
            if (y > maxY) maxY = y;
          }
        }
      }
      if (maxX >= minX && maxY >= minY) {
        bounds = {
          cx: (minX + maxX + 1) / 2,
          by: maxY + 1,
          bw: maxX - minX + 1,
          bh: maxY - minY + 1,
        };
      }
    } catch (_) {}
    bundle._idleBounds = bounds;
    return bounds;
  }

  function renderIdlePreviews(clockMs) {
    if (idleCanvasRegistry.size === 0) return;
    for (const [cv, info] of idleCanvasRegistry.entries()) {
      if (!cv.isConnected) {
        idleCanvasRegistry.delete(cv);
        continue;
      }
      const bundle = getSpriteBundle(info.classId, info.weaponType);
      if (!bundle) {
        ensureSprite(info.classId, info.variantIdx || 0, info.weaponType);
        continue;
      }
      const { fw, fh, anims } = bundle.meta;
      const idleIdx = anims?.idle?.[0]?.[0] || 0;
      const bnd = getIdleContentBounds(bundle, idleIdx);
      const cw = cv.width || 120;
      const ch = cv.height || 96;
      const g = cv.getContext('2d');
      if (!g) continue;
      g.imageSmoothingEnabled = false;
      g.clearRect(0, 0, cw, ch);

      const mt = info.moveType || getMoveType(info.classId);
      const reduced = isReducedMotion();
      let dy = 0;
      let sy = 1;
      let sx = 1;
      if (!reduced) {
        const t = clockMs + (info.hoverSeed || 0);
        if (mt === 'flying') {
          dy = Math.sin(t / 300) * 2.5 - 3;
        } else if (mt === 'hover') {
          dy = Math.sin(t / 420) * 1.4 - 1.5;
        } else {
          const b = Math.sin(t / 380);
          sy = b > 0.25 ? 1.03 : (b < -0.45 ? 0.97 : 1);
          sx = b < -0.45 ? 1.02 : 1;
        }
      }

      // Compute tight scale using trimmed sprite bounding box so small/large sprites fill the podium
      const fitScale = Math.max(
        1.1,
        Math.min((cw - 16) / Math.max(12, bnd.bw), (ch - 18) / Math.max(16, bnd.bh), 2.35)
      );
      // Soft podium shadow
      g.save();
      g.fillStyle = 'rgba(15, 23, 42, 0.45)';
      g.beginPath();
      g.ellipse(cw / 2, ch - 8, 22 * (1 - dy * 0.02), 5, 0, 0, Math.PI * 2);
      g.fill();
      g.restore();

      g.save();
      g.translate(Math.round(cw / 2), Math.round(ch - 9 + dy));
      g.scale(fitScale * sx, fitScale * sy);
      g.drawImage(bundle.img, idleIdx * fw, 0, fw, fh, -bnd.cx, -bnd.by, fw, fh);
      g.restore();
    }
  }

  function renderFrame(ts) {
    if (!lastTs) lastTs = ts;
    const dtMs = Math.min(50, ts - lastTs);
    lastTs = ts;
    state.idleClockMs += dtMs;

    if (canvas && ctx) {
      if (state.playerFlashMs > 0) state.playerFlashMs = Math.max(0, state.playerFlashMs - dtMs);
      if (state.enemyFlashMs > 0) state.enemyFlashMs = Math.max(0, state.enemyFlashMs - dtMs);
      if (state.shakeMs > 0) state.shakeMs = Math.max(0, state.shakeMs - dtMs);
      if (state.promoGlowMs > 0) state.promoGlowMs = Math.max(0, state.promoGlowMs - dtMs);
      if (state.levelUpVfxMs > 0) state.levelUpVfxMs = Math.max(0, state.levelUpVfxMs - dtMs);

      if (state.playerHurtMs > 0) {
        state.playerHurtMs = Math.max(0, state.playerHurtMs - dtMs);
        state.playerKnockX *= Math.pow(0.84, dtMs / 16);
      } else {
        state.playerKnockX = 0;
      }
      if (state.enemyHurtMs > 0) {
        state.enemyHurtMs = Math.max(0, state.enemyHurtMs - dtMs);
        state.enemyKnockX *= Math.pow(0.84, dtMs / 16);
      } else {
        state.enemyKnockX = 0;
      }
      if (state.playerDodgeMs > 0) state.playerDodgeMs = Math.max(0, state.playerDodgeMs - dtMs);
      if (state.enemyDodgeMs > 0) state.enemyDodgeMs = Math.max(0, state.enemyDodgeMs - dtMs);
      if (state.vignetteMs > 0) state.vignetteMs = Math.max(0, state.vignetteMs - dtMs);

      if (state.entranceAnim) {
        const ea = state.entranceAnim;
        ea.elapsedMs += dtMs;
        if (ea.type === 'boss' && !ea.shockFired && ea.elapsedMs / ea.durMs >= 0.65) {
          ea.shockFired = true;
          state.shakeMs = 170;
          state.shakeMag = 3.5;
          state.shockwave = { x: ENEMY_X, y: GROUND_Y - 2, elapsedMs: 0, durMs: 360, color: '#fde047' };
          spawnParticles(ENEMY_X, GROUND_Y - 2, ['#fde047', '#d6b680', '#ffffff'], 14, {
            angleMin: -Math.PI, angleMax: 0, speedMin: 0.9, speedMax: 2.6, vyBias: -0.9, lifeMs: 420,
          });
        } else if (ea.type === 'flying' && !ea.shockFired && ea.elapsedMs / ea.durMs >= 0.8) {
          ea.shockFired = true;
          spawnParticles(ENEMY_X, GROUND_Y - 2, ['#e2e8f0', '#d6b680'], 8, {
            angleMin: -Math.PI, angleMax: 0, speedMin: 0.7, speedMax: 1.8, vyBias: -0.5, lifeMs: 300,
          });
        }
        if (ea.elapsedMs >= ea.durMs) state.entranceAnim = null;
      }

      if (state.enemyDefeatAnim) {
        state.enemyDefeatAnim.elapsedMs += dtMs;
        if (state.enemyDefeatAnim.elapsedMs >= state.enemyDefeatAnim.durMs) {
          state.enemyDefeatAnim = null;
        }
      }

      if (state.hitStopMs > 0) {
        state.hitStopMs = Math.max(0, state.hitStopMs - dtMs);
      } else {
        advanceSide('player', dtMs);
        advanceSide('enemy', dtMs);
        if (state.lungeAnim) {
          const la = state.lungeAnim;
          la.elapsedMs += dtMs;
          if (!la.spriteBacked && !la.act.hitFired && la.elapsedMs >= la.hitAtMs) {
            la.act.hitFired = true;
            fireActionImpact(la.act);
          }
          if (la.elapsedMs >= la.durMs) {
            const doneSide = la.side;
            const wasSprite = la.spriteBacked;
            state.lungeAnim = null;
            if (!wasSprite) onSideAnimDone(doneSide);
          }
        }
      }

      state.playerDisplayRatio += (state.playerHpRatio - state.playerDisplayRatio) * Math.min(1, dtMs * 0.015);
      state.enemyDisplayRatio += (state.enemyHpRatio - state.enemyDisplayRatio) * Math.min(1, dtMs * 0.015);

      ctx.save();
      ctx.fillStyle = '#182238';
      ctx.fillRect(0, 0, NATIVE_W, NATIVE_H);

      if (state.shakeMs > 0 && !isReducedMotion()) {
        const dx = (Math.random() - 0.5) * 2 * state.shakeMag;
        const dy = (Math.random() - 0.5) * 2 * state.shakeMag;
        ctx.translate(dx, dy);
      }

      const biome = state.biome;
      const groundPalettes = {
        desert: ['#d4ae6a', '#a88145', '#6e5226'],
        plains: ['#4b6b2b', '#334d1d', '#243615'],
        forest: ['#335c2c', '#21401c', '#152912'],
        castle: ['#6c7280', '#4a505c', '#2d323b'],
        mountain: ['#7c6852', '#574838', '#382e23'],
        ruins: ['#585466', '#3a3745', '#222029'],
        tower: ['#627294', '#404c66', '#262e3d'],
        night: ['#273d36', '#182622', '#0d1714'],
        snow: ['#9bb8cc', '#6f8ea6', '#486278'],
        volcano: ['#5c3228', '#3d1f18', '#24110c'],
      };
      const gp = groundPalettes[biome?.id] || groundPalettes.desert;

      if (biome) {
        ensureImg(biome.bg);
        const bgImg = syncImages.get(biome.bg);
        if (bgImg) {
          ctx.drawImage(bgImg, 0, 0, NATIVE_W, NATIVE_H);
        }
      }
      const gTop = GROUND_Y - 6;
      const grad = ctx.createLinearGradient(0, gTop, 0, NATIVE_H);
      grad.addColorStop(0, gp[0]);
      grad.addColorStop(0.28, gp[1]);
      grad.addColorStop(1, gp[2]);
      ctx.fillStyle = grad;
      ctx.fillRect(0, gTop, NATIVE_W, NATIVE_H - gTop);
      ctx.fillStyle = 'rgba(255, 255, 255, 0.16)';
      ctx.fillRect(0, gTop, NATIVE_W, 1);

      // Dynamic ground shadows under both fighters
      const eIdle = computeIdleMotion('enemy', state.enemyClassId, state.idleClockMs);
      const pIdle = computeIdleMotion('player', state.playerClassId, state.idleClockMs);
      ctx.save();
      ctx.fillStyle = 'rgba(0, 0, 0, 0.42)';
      ctx.beginPath();
      ctx.ellipse(ENEMY_X, GROUND_Y - 1, Math.max(8, 18 * eIdle.shadowScale), 4, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.beginPath();
      ctx.ellipse(PLAYER_X, GROUND_Y - 1, Math.max(8, 18 * pIdle.shadowScale), 4, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();

      drawUnit('enemy');
      drawUnit('player');

      // Shockwave Ring (Boss impact)
      if (state.shockwave) {
        const sw = state.shockwave;
        sw.elapsedMs += dtMs;
        const p = Math.min(1, sw.elapsedMs / sw.durMs);
        ctx.save();
        ctx.globalAlpha = Math.max(0, 1 - p);
        ctx.strokeStyle = sw.color;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.ellipse(sw.x, sw.y, 12 + p * 34, 4 + p * 9, 0, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
        if (sw.elapsedMs >= sw.durMs) state.shockwave = null;
      }

      // Spell VFX
      if (state.spellVfx) {
        state.spellVfx.elapsedMs += dtMs;
        const sp = catalog?.spells?.[state.spellVfx.id];
        const spImg = sp ? syncImages.get(sp.src) : null;
        if (spImg && sp) {
          const prog = Math.min(0.999, state.spellVfx.elapsedMs / state.spellVfx.durMs);
          const fIdx = Math.floor(prog * sp.frameCount);
          ctx.save();
          ctx.globalAlpha = 0.85;
          if (state.spellVfx.targetSide === 'player') {
            ctx.translate(NATIVE_W, 0);
            ctx.scale(-1, 1);
          }
          ctx.drawImage(spImg, fIdx * sp.fw, 0, sp.fw, sp.fh, 0, 0, NATIVE_W, NATIVE_H);
          ctx.restore();
        }
        if (state.spellVfx.elapsedMs >= state.spellVfx.durMs) state.spellVfx = null;
      }

      // Weapon-Specific Physical Impact VFX
      if (state.slashVfx) {
        const sv = state.slashVfx;
        sv.elapsedMs += dtMs;
        const prog = Math.min(1, sv.elapsedMs / sv.durMs);
        const wType = sv.weaponType || 'sword';
        const priCol = sv.isCrit ? '#fde047' : (sv.side === 'enemy' ? '#f87171' : (wType === 'axe' ? '#fb923c' : (wType === 'bow' ? '#4ade80' : '#93c5fd')));
        ctx.save();
        ctx.globalAlpha = Math.max(0, 1 - prog);
        ctx.translate(sv.x, sv.y);
        if (sv.side === 'player') ctx.scale(-1, 1);

        if (sv.isEffective) {
          ctx.strokeStyle = '#fde047';
          ctx.lineWidth = 1.6;
          ctx.beginPath();
          ctx.arc(0, 0, 22 + prog * 14, 0, Math.PI * 2);
          ctx.stroke();
        }

        if (wType === 'lance') {
          const tip = -28 + prog * 44;
          ctx.strokeStyle = priCol;
          ctx.lineWidth = sv.isCrit ? 4 : 3;
          ctx.beginPath();
          ctx.moveTo(tip - 24, 0);
          ctx.lineTo(tip + 8, 0);
          ctx.stroke();
          ctx.strokeStyle = '#ffffff';
          ctx.lineWidth = 1.6;
          ctx.beginPath();
          ctx.moveTo(tip - 16, 0);
          ctx.lineTo(tip + 10, 0);
          ctx.stroke();
          ctx.strokeStyle = priCol;
          ctx.lineWidth = 1.4;
          ctx.beginPath();
          ctx.ellipse(2, 0, 4 + prog * 9, 10 + prog * 14, 0, 0, Math.PI * 2);
          ctx.stroke();
        } else if (wType === 'axe') {
          ctx.strokeStyle = priCol;
          ctx.lineWidth = sv.isCrit ? 5.5 : 4.2;
          ctx.beginPath();
          ctx.arc(-4, -2, 20 + prog * 10, -Math.PI * 0.72, Math.PI * 0.35);
          ctx.stroke();
          ctx.strokeStyle = '#ffffff';
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.arc(-4, -2, 18 + prog * 9, -Math.PI * 0.55, Math.PI * 0.25);
          ctx.stroke();
          // Ground cleave dust wave
          ctx.strokeStyle = '#fed7aa';
          ctx.lineWidth = 1.8;
          ctx.beginPath();
          ctx.ellipse(2, 22, 8 + prog * 18, 3 + prog * 4, 0, 0, Math.PI * 2);
          ctx.stroke();
        } else if (wType === 'bow') {
          const ax = -26 + prog * 28;
          const ay = -16 + prog * 16;
          ctx.strokeStyle = priCol;
          ctx.lineWidth = 2.4;
          ctx.beginPath();
          ctx.moveTo(ax - 12, ay - 7);
          ctx.lineTo(ax + 4, ay + 2);
          ctx.stroke();
          ctx.strokeStyle = '#ffffff';
          ctx.lineWidth = 1.5;
          const r = 8 + prog * 10;
          ctx.beginPath();
          ctx.moveTo(-r, 0); ctx.lineTo(r, 0);
          ctx.moveTo(0, -r); ctx.lineTo(0, r);
          ctx.stroke();
        } else {
          // Sword crescent + cross on Crit/Brave
          ctx.strokeStyle = priCol;
          ctx.lineWidth = sv.isCrit ? 4.2 : 3.2;
          ctx.beginPath();
          ctx.arc(0, 0, 18 + prog * 11, -Math.PI * 0.45, Math.PI * 0.4);
          ctx.stroke();
          ctx.strokeStyle = '#ffffff';
          ctx.lineWidth = 1.6;
          ctx.beginPath();
          ctx.moveTo(-14, -14);
          ctx.lineTo(14 * prog + 6, 14 * prog + 6);
          if (sv.isCrit || sv.isBrave) {
            ctx.moveTo(14, -14);
            ctx.lineTo(-14 * prog - 6, 14 * prog + 6);
          }
          ctx.stroke();
        }
        ctx.restore();
        if (sv.elapsedMs >= sv.durMs) state.slashVfx = null;
      }

      // Impact Starburst
      if (state.impactStar) {
        const st = state.impactStar;
        st.elapsedMs += dtMs;
        const p = Math.min(1, st.elapsedMs / st.durMs);
        const rays = st.isCrit ? 8 : 6;
        const maxR = (st.isCrit ? 22 : 15) * Math.sin(p * Math.PI * 0.85 + 0.25);
        ctx.save();
        ctx.globalAlpha = Math.max(0, 1 - p);
        ctx.translate(st.x, st.y);
        ctx.strokeStyle = st.color;
        ctx.lineWidth = st.isCrit ? 2.2 : 1.6;
        for (let i = 0; i < rays; i++) {
          const ang = (Math.PI * 2 * i) / rays + p * 0.4;
          ctx.beginPath();
          ctx.moveTo(Math.cos(ang) * 3, Math.sin(ang) * 3);
          ctx.lineTo(Math.cos(ang) * maxR, Math.sin(ang) * maxR);
          ctx.stroke();
        }
        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.arc(0, 0, Math.max(1.5, (st.isCrit ? 6 : 4) * (1 - p)), 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
        if (st.elapsedMs >= st.durMs) state.impactStar = null;
      }

      // Dodge Wind Whoosh Arc
      if (state.whooshVfx) {
        const wh = state.whooshVfx;
        wh.elapsedMs += dtMs;
        const p = Math.min(1, wh.elapsedMs / wh.durMs);
        ctx.save();
        ctx.globalAlpha = Math.max(0, (1 - p) * 0.85);
        ctx.translate(wh.x, wh.y);
        ctx.scale(wh.dir, 1);
        ctx.strokeStyle = '#bae6fd';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(4, 0, 14 + p * 12, -Math.PI * 0.45, Math.PI * 0.45);
        ctx.stroke();
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.arc(-2, -3, 10 + p * 10, -Math.PI * 0.35, Math.PI * 0.35);
        ctx.stroke();
        ctx.restore();
        if (wh.elapsedMs >= wh.durMs) state.whooshVfx = null;
      }

      // Impact & Dust Particles
      for (let i = state.particles.length - 1; i >= 0; i--) {
        const pt = state.particles[i];
        pt.x += pt.vx * (dtMs / 16);
        pt.y += pt.vy * (dtMs / 16);
        pt.vy += pt.gravity * (dtMs / 16);
        pt.lifeMs -= dtMs;
        if (pt.lifeMs <= 0) {
          state.particles.splice(i, 1);
          continue;
        }
        ctx.save();
        ctx.globalAlpha = Math.min(1, pt.lifeMs / 180);
        ctx.fillStyle = pt.color;
        ctx.fillRect(Math.round(pt.x), Math.round(pt.y), pt.size, pt.size);
        ctx.restore();
      }

      // Promotion / Level-Up Gold Pillar
      if (state.promoGlowMs > 0 || state.levelUpVfxMs > 0) {
        const curMs = Math.max(state.promoGlowMs, state.levelUpVfxMs);
        const maxMs = state.promoGlowMs > 0 ? 900 : 950;
        ctx.save();
        const alpha = Math.sin((curMs / maxMs) * Math.PI) * 0.48;
        const pillarGrad = ctx.createLinearGradient(PLAYER_X - 24, 0, PLAYER_X + 24, 0);
        pillarGrad.addColorStop(0, 'rgba(253, 224, 71, 0)');
        pillarGrad.addColorStop(0.5, `rgba(253, 224, 71, ${Math.max(0, alpha)})`);
        pillarGrad.addColorStop(1, 'rgba(253, 224, 71, 0)');
        ctx.fillStyle = pillarGrad;
        ctx.fillRect(PLAYER_X - 24, 0, 48, GROUND_Y + 4);
        ctx.restore();
      }

      // Floating Damage / EXP / Loot Numbers
      for (let i = state.floaters.length - 1; i >= 0; i--) {
        const fl = state.floaters[i];
        fl.y += fl.vy * (dtMs / 16);
        fl.lifeMs -= dtMs;
        if (fl.lifeMs <= 0) {
          state.floaters.splice(i, 1);
          continue;
        }
        ctx.save();
        ctx.globalAlpha = Math.min(1, fl.lifeMs / 250);
        ctx.font = `bold ${Math.round(11 * fl.scale)}px "IBM Plex Mono", monospace`;
        ctx.textAlign = 'center';
        ctx.lineWidth = 3;
        ctx.strokeStyle = '#0f172a';
        ctx.strokeText(fl.text, Math.round(fl.x), Math.round(fl.y));
        ctx.fillStyle = fl.color;
        ctx.fillText(fl.text, Math.round(fl.x), Math.round(fl.y));
        ctx.restore();
      }

      ctx.restore();

      // Player hit red edge vignette (outside screen-shake transform)
      if (state.vignetteMs > 0 && !isReducedMotion()) {
        const va = Math.min(0.42, (state.vignetteMs / 260) * 0.42);
        const vg = ctx.createRadialGradient(NATIVE_W / 2, NATIVE_H / 2, 50, NATIVE_W / 2, NATIVE_H / 2, NATIVE_W * 0.65);
        vg.addColorStop(0, 'rgba(239, 68, 68, 0)');
        vg.addColorStop(1, `rgba(239, 68, 68, ${va.toFixed(3)})`);
        ctx.fillStyle = vg;
        ctx.fillRect(0, 0, NATIVE_W, NATIVE_H);
      }
    }

    renderIdlePreviews(state.idleClockMs);
    rafId = requestAnimationFrame(renderFrame);
  }

  let cutInTimer = null;
  function showSkillCutIn(side, skillData, portraitSrc) {
    const el = document.getElementById('feSkillCutIn');
    if (!el) return;
    const pEl = document.getElementById('feCutInPortrait');
    const iEl = document.getElementById('feCutInIcon');
    const nEl = document.getElementById('feCutInName');
    if (pEl) pEl.src = resolveFeRepoUrl(portraitSrc) || '';
    if (iEl) {
      iEl.src = skillData.icon || '';
      iEl.style.display = skillData.icon ? 'inline-block' : 'none';
    }
    if (nEl) nEl.textContent = skillData.name || 'SKILL';
    el.className = 'fe-cutin show ' + (side === 'enemy' ? 'enemy' : 'player');
    clearTimeout(cutInTimer);
    cutInTimer = setTimeout(() => el.classList.remove('show'), 900);
  }

  let dlgTimer = null;
  let dlgTypeTimer = null;
  function showDialogue(speakerName, portraitSrc, text, autoMs = 4200) {
    const box = document.getElementById('feDialogueBox');
    if (!box) return;
    const pImg = document.getElementById('feDlgPortrait');
    const nameEl = document.getElementById('feDlgSpeaker');
    const txtEl = document.getElementById('feDlgText');
    if (pImg) {
      pImg.src = resolveFeRepoUrl(portraitSrc) || '';
      pImg.style.display = portraitSrc ? 'block' : 'none';
    }
    if (nameEl) nameEl.textContent = speakerName || '';
    if (txtEl) txtEl.textContent = '';
    box.classList.add('show');

    clearInterval(dlgTypeTimer);
    clearTimeout(dlgTimer);
    let idx = 0;
    const full = String(text || '');
    dlgTypeTimer = setInterval(() => {
      idx += 2;
      if (txtEl) txtEl.textContent = full.slice(0, idx);
      if (idx >= full.length) clearInterval(dlgTypeTimer);
    }, 22);

    if (autoMs > 0) {
      dlgTimer = setTimeout(() => box.classList.remove('show'), autoMs);
    }
  }

  function hideDialogue() {
    clearInterval(dlgTypeTimer);
    clearTimeout(dlgTimer);
    document.getElementById('feDialogueBox')?.classList.remove('show');
  }

  window.FEEngine = {
    NATIVE_W,
    NATIVE_H,
    resolveFeRepoUrl,
    resolveFeRepoFallbackUrl,
    init(cat, canvasEl) {
      catalog = cat;
      canvas = canvasEl;
      if (canvas) {
        canvas.width = NATIVE_W;
        canvas.height = NATIVE_H;
        ctx = canvas.getContext('2d');
        ctx.imageSmoothingEnabled = false;
      }
      if (catalog?.spells) {
        for (const k of ['anima', 'light', 'dark', 'breath', 'aura', 'aurora', 'sword_wave']) {
          if (catalog.spells[k]?.src) ensureImg(catalog.spells[k].src);
        }
      }
      if (!rafId) {
        lastTs = 0;
        rafId = requestAnimationFrame(renderFrame);
      }
    },
    setScene({ biome, playerClassId, playerVariantIdx, playerWeaponType, enemyClassId, enemyVariantIdx, enemyWeaponType, enemyEntranceType, playerHpRatio, enemyHpRatio }) {
      if (biome) {
        state.biome = biome;
        preloadBiome(biome);
      }
      if (typeof playerVariantIdx === 'number') state.playerVariantIdx = playerVariantIdx;
      if (playerWeaponType !== undefined) state.playerWeaponType = playerWeaponType || null;
      if (playerClassId) {
        state.playerClassId = playerClassId;
        ensureSprite(playerClassId, state.playerVariantIdx, state.playerWeaponType);
      }
      if (enemyClassId) {
        const nextVarIdx = typeof enemyVariantIdx === 'number' ? enemyVariantIdx : 0;
        const nextEWep = enemyWeaponType !== undefined ? (enemyWeaponType || null) : state.enemyWeaponType;
        const enemyChanged = state.enemyClassId !== enemyClassId || state.enemyVariantIdx !== nextVarIdx;
        state.enemyClassId = enemyClassId;
        state.enemyVariantIdx = nextVarIdx;
        state.enemyWeaponType = nextEWep;
        if (enemyEntranceType) state.enemyEntranceType = enemyEntranceType;
        ensureSprite(enemyClassId, state.enemyVariantIdx, state.enemyWeaponType);
        if (enemyChanged) {
          triggerEnemyEntrance(enemyEntranceType || state.enemyEntranceType);
        }
      }
      if (typeof playerHpRatio === 'number') {
        state.playerHpRatio = Math.max(0, Math.min(1, playerHpRatio));
        state.playerDisplayRatio = state.playerHpRatio;
      }
      if (typeof enemyHpRatio === 'number') {
        state.enemyHpRatio = Math.max(0, Math.min(1, enemyHpRatio));
        state.enemyDisplayRatio = state.enemyHpRatio;
      }
    },
    triggerEnemyEntrance,
    triggerEnemyDefeat,
    triggerLevelUpVfx,
    registerIdleCanvas(canvasEl, classId, moveType, variantIdx = 0, weaponType = null) {
      if (!canvasEl || !classId) return;
      ensureSprite(classId, variantIdx, weaponType);
      idleCanvasRegistry.set(canvasEl, {
        classId,
        moveType: moveType || getMoveType(classId),
        variantIdx,
        weaponType,
        hoverSeed: Math.floor(Math.random() * 1400),
      });
    },
    clearIdleCanvases() {
      idleCanvasRegistry.clear();
    },
    updateHpRatios(playerRatio, enemyRatio) {
      state.playerHpRatio = Math.max(0, Math.min(1, playerRatio));
      state.enemyHpRatio = Math.max(0, Math.min(1, enemyRatio));
    },
    enqueueSequence(actions, interrupt = true) {
      if (interrupt) {
        state.lungeAnim = null;
        state.slashVfx = null;
        if (state.currentAction) {
          if (!state.currentAction.hitFired && typeof state.currentAction.onHit === 'function') state.currentAction.onHit();
          if (typeof state.currentAction.onComplete === 'function') state.currentAction.onComplete();
        }
        for (const q of state.activeQueue) {
          if (!q.hitFired && typeof q.onHit === 'function') q.onHit();
          if (typeof q.onComplete === 'function') q.onComplete();
        }
        state.activeQueue = [];
        state.currentAction = null;
        resetAnim('player', 'idle');
        resetAnim('enemy', 'idle');
      }
      for (const a of actions || []) {
        if (a?.spellType && catalog?.spells?.[a.spellType]?.src) {
          ensureImg(catalog.spells[a.spellType].src);
        }
      }
      state.activeQueue.push(...actions);
      startNextQueuedAction();
    },
    floatText(side, text, color = '#fde047') {
      addFloater(side === 'player' ? PLAYER_X : ENEMY_X, 38, text, color, 1.0);
    },
    triggerPromotionGlow() {
      state.promoGlowMs = 1100;
    },
    playPromotionTheater,
    stopPromotionTheater,
    showDialogue,
    hideDialogue,
    renderChromaThumb(canvasEl, relPath) {
      if (!canvasEl || !relPath) return;
      const primary = resolveFeRepoUrl(relPath);
      const fb = resolveFeRepoFallbackUrl(relPath);
      loadImageWithFallback(primary, fb).then((im) => {
        if (!im || !canvasEl.isConnected) return;
        const cleaned = removeChromaKeyToCanvas(im);
        if (!cleaned) return;
        let minX = 0, minY = 0, maxX = cleaned.width, maxY = cleaned.height;
        try {
          const d = cleaned.getContext('2d', { willReadFrequently: true }).getImageData(0, 0, cleaned.width, cleaned.height).data;
          let bx0 = cleaned.width, by0 = cleaned.height, bx1 = 0, by1 = 0;
          for (let y = 0; y < cleaned.height; y++) {
            for (let x = 0; x < cleaned.width; x++) {
              if (d[(y * cleaned.width + x) * 4 + 3] > 20) {
                if (x < bx0) bx0 = x;
                if (y < by0) by0 = y;
                if (x > bx1) bx1 = x;
                if (y > by1) by1 = y;
              }
            }
          }
          if (bx1 > bx0 && by1 > by0) {
            minX = Math.max(0, bx0 - 2);
            minY = Math.max(0, by0 - 2);
            maxX = Math.min(cleaned.width, bx1 + 3);
            maxY = Math.min(cleaned.height, by1 + 3);
          }
        } catch (_) {}
        const cw = maxX - minX;
        const ch = maxY - minY;
        canvasEl.width = cw;
        canvasEl.height = ch;
        const g = canvasEl.getContext('2d');
        g.imageSmoothingEnabled = false;
        g.clearRect(0, 0, cw, ch);
        g.drawImage(cleaned, minX, minY, cw, ch, 0, 0, cw, ch);
      });
    },
    getState() {
      return state;
    },
  };
})();
