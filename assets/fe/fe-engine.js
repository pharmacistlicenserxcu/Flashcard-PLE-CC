/**
 * Fire Emblem GBA Canvas Animation Engine (Authentic 240x160 3:2 Renderer).
 * Supports both Core 78 Sprite Sheets AND all 2,030 Extended FE-Repo Vault units
 * via Dual Asset Resolver (Local _FE_Repo_Assets -> jsDelivr CDN -> GitHub Raw).
 */
(function () {
  const NATIVE_W = 240;
  const NATIVE_H = 160;
  const PLAYER_X = 188;
  const ENEMY_X = 52;
  const GROUND_Y = 104;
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

  const state = {
    biome: null,
    playerClassId: null,
    playerVariantIdx: 0,
    enemyClassId: null,
    enemyVariantIdx: 0,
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
    playerFlashMs: 0,
    enemyFlashMs: 0,
    hitStopMs: 0,
    shakeMs: 0,
    shakeMag: 0,
    promoGlowMs: 0,
    spellVfx: null,
    slashVfx: null,
    lungeAnim: null, // { side, targetSide, elapsedMs, durMs, hitAtMs, act }
    floaters: [],
    activeQueue: [],
    currentAction: null,
    activeGifOverlay: null, // kept unused for combat; sprites animate cleanly on canvas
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
      // Clear top-right FEBuilder palette bar
      for (let py = 0; py < Math.min(10, c.height); py++) {
        for (let px = Math.max(0, c.width - 42); px < c.width; px++) {
          d[(py * c.width + px) * 4 + 3] = 0;
        }
      }
      // Sample dominant edge background color (top-left, mid-left, mid-right)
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

  function loadSpriteMeta(classId) {
    if (!classId || !catalog?.classes?.[classId]) return Promise.resolve(null);
    const cls = catalog.classes[classId];
    if (metaCache.has(classId)) return metaCache.get(classId);
    const bundledMeta = window.FE_SPRITE_META?.[classId];
    const metaPromise = bundledMeta
      ? Promise.resolve(bundledMeta)
      : fetch(cls.spriteMeta).then((r) => (r.ok ? r.json() : null)).catch(() => null);
    const p = Promise.all([metaPromise, loadImageWithFallback(cls.sprite)]).then(([meta, img]) => {
      if (!meta || !img) return null;
      return { meta, img };
    });
    metaCache.set(classId, p);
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
      // Compute tight bottom anchor
      let anchorX = Math.floor(cleaned.width / 2);
      let anchorY = cleaned.height - 6;
      try {
        const g = cleaned.getContext('2d');
        const d = g.getImageData(0, 0, cleaned.width, cleaned.height).data;
        let minX = cleaned.width, maxX = 0, maxY = 0;
        for (let y = 0; y < cleaned.height; y++) {
          for (let x = 0; x < cleaned.width; x++) {
            if (d[(y * cleaned.width + x) * 4 + 3] > 20) {
              if (x < minX) minX = x;
              if (x > maxX) maxX = x;
              if (y > maxY) maxY = y;
            }
          }
        }
        if (maxX >= minX) {
          anchorX = Math.round((minX + maxX) / 2);
          anchorY = maxY + 1;
        }
      } catch (_) {}
      repoIdleCache.set(key, { canvas: cleaned, anchorX, anchorY, gifRel: v?.[1] || '' });
    });
  }

  function ensureSprite(classId, variantIdx = 0) {
    if (!classId) return;
    if (catalog?.classes?.[classId]) {
      if (syncSprites.has(classId)) return;
      syncSprites.set(classId, null);
      loadSpriteMeta(classId).then((res) => syncSprites.set(classId, res));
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
    state.floaters.push({ x, y, vy: -0.4, text, color, lifeMs: 950, maxMs: 950, scale });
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

  function triggerVaultGifOverlay(side, repoId, variantIdx, durMs) {
    const entry = window.FE_FULL_REPO?.entries?.find((e) => e.id === repoId);
    const v = entry?.v?.[variantIdx] || entry?.v?.[0];
    if (!v?.[1]) return;
    const gifUrl = resolveFeRepoUrl(v[1]);
    const el = document.getElementById('feVaultGifOverlay');
    if (el) {
      el.src = gifUrl;
      el.className = 'fe-vault-gif-overlay show ' + side;
    }
    state.activeGifOverlay = { side, untilMs: performance.now() + durMs };
  }

  function hideVaultGifOverlay() {
    const el = document.getElementById('feVaultGifOverlay');
    if (el) el.className = 'fe-vault-gif-overlay';
    state.activeGifOverlay = null;
  }

  function advanceSide(side, dtMs) {
    const classId = side === 'player' ? state.playerClassId : state.enemyClassId;
    const bundle = syncSprites.get(classId);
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
    if (!act || act.side !== side || act.hitFired) return;
    const targetStep = animName === 'crit' ? meta.critHitStep : meta.hitStep;
    if (step >= targetStep) {
      act.hitFired = true;
      fireActionImpact(act);
    }
  }

  function fireActionImpact(act) {
    if (act.dodged) {
      resetAnim(act.targetSide, 'dodge');
      if (window.FEAudio) window.FEAudio.play('dodge');
      addFloater(act.targetSide === 'player' ? PLAYER_X : ENEMY_X, 48, 'MISS!', '#93c5fd', 1.05);
      if (typeof act.onHit === 'function') act.onHit();
      return;
    }

    if (act.isBlocked) {
      if (window.FEAudio) window.FEAudio.play('dodge');
      addFloater(act.targetSide === 'player' ? PLAYER_X : ENEMY_X, 46, 'GUARD! 0', '#fde047', 1.05);
      if (typeof act.onHit === 'function') act.onHit();
      return;
    }

    state.hitStopMs = act.isCrit ? 110 : 65;
    if (act.targetSide === 'enemy') state.enemyFlashMs = 140;
    else state.playerFlashMs = 140;

    state.shakeMs = act.isCrit ? 260 : 120;
    state.shakeMag = act.isCrit ? 4.5 : 2;

    if (act.spellType && catalog?.spells?.[act.spellType]) {
      ensureImg(catalog.spells[act.spellType].src);
      state.spellVfx = { id: act.spellType, targetSide: act.targetSide, elapsedMs: 0, durMs: 420 };
    } else {
      state.slashVfx = {
        x: act.targetSide === 'enemy' ? ENEMY_X : PLAYER_X,
        y: GROUND_Y - 26,
        side: act.side,
        isCrit: !!act.isCrit,
        elapsedMs: 0,
        durMs: 260,
      };
    }

    if (window.FEAudio) {
      if (act.isCrit) window.FEAudio.play('crit');
      else if (act.spellType) window.FEAudio.play('magic');
      else window.FEAudio.play('hit');
    }

    const tx = act.targetSide === 'enemy' ? ENEMY_X : PLAYER_X;
    const label = act.isCrit ? `CRIT -${act.damage}!` : `-${act.damage}`;
    const color = act.isCrit ? '#fde047' : (act.targetSide === 'enemy' ? '#ffffff' : '#fca5a5');
    addFloater(tx, 46, label, color, act.isCrit ? 1.25 : 1.0);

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
    if (window.FEAudio && !next.dodged) {
      if (next.isSkill) window.FEAudio.play('skill');
      else if (next.spellType) window.FEAudio.play('magic');
      else window.FEAudio.play('slash');
    }
    if (next.isSkill && next.skillData) {
      showSkillCutIn(next.side, next.skillData, next.portrait);
    }
    const classId = next.side === 'player' ? state.playerClassId : state.enemyClassId;
    const bundle = syncSprites.get(classId);

    if (bundle) {
      resetAnim(next.side, next.isCrit ? 'crit' : 'attack');
    } else {
      // Extended Vault repo_* unit or sprite still loading: animate fluid canvas dash lunge + slash VFX!
      state.lungeAnim = {
        side: next.side,
        targetSide: next.targetSide,
        elapsedMs: 0,
        durMs: 680,
        hitAtMs: 280,
        act: next,
      };
    }
  }

  function computeLungeOffset(side) {
    const la = state.lungeAnim;
    if (!la) return { x: 0, y: 0, trails: [] };
    const p = Math.max(0, Math.min(1, la.elapsedMs / la.durMs));
    const dir = side === 'enemy' ? 1 : -1;
    if (la.side === side) {
      let dist = 0;
      let hop = 0;
      if (p < 0.2) {
        dist = -10 * (p / 0.2);
      } else if (p < 0.42) {
        const t = (p - 0.2) / 0.22;
        dist = -10 + 102 * t;
        hop = -Math.sin(t * Math.PI) * 10;
      } else if (p < 0.65) {
        const t = (p - 0.42) / 0.23;
        dist = 92 - 14 * t;
      } else {
        const t = (p - 0.65) / 0.35;
        dist = 78 * (1 - t);
        hop = -Math.sin(t * Math.PI) * 6;
      }
      const x = dir * dist;
      const trails = (p >= 0.22 && p <= 0.58)
        ? [{ x: x - dir * 12, y: hop * 0.7, a: 0.38 }, { x: x - dir * 24, y: hop * 0.4, a: 0.18 }]
        : [];
      return { x, y: hop, trails };
    }
    if (la.targetSide === side && p >= 0.38 && p <= 0.65) {
      const dodged = la.act?.dodged;
      return { x: dodged ? -dir * 16 : -dir * 4, y: dodged ? -4 : 0, trails: [] };
    }
    return { x: 0, y: 0, trails: [] };
  }

  function drawUnit(side) {
    if (state.activeGifOverlay && state.activeGifOverlay.side === side) return;

    const classId = side === 'player' ? state.playerClassId : state.enemyClassId;
    const baseX = side === 'player' ? PLAYER_X : ENEMY_X;
    const baseY = GROUND_Y;
    const flashMs = side === 'player' ? state.playerFlashMs : state.enemyFlashMs;
    const lunge = computeLungeOffset(side);

    const bundle = syncSprites.get(classId);
    if (bundle) {
      const animName = side === 'player' ? state.playerAnim : state.enemyAnim;
      const seq = bundle.meta.anims[animName] || bundle.meta.anims.idle;
      const step = Math.min(seq.length - 1, side === 'player' ? state.playerStep : state.enemyStep);
      const frameIdx = seq[step] ? seq[step][0] : 0;
      const { fw, fh, anchorX, anchorY } = bundle.meta;
      const scale = fh > 92 ? 92 / fh : 1;

      let offsetX = lunge.x, offsetY = lunge.y;
      if (animName === 'dodge' && bundle.meta.syntheticDodge) {
        offsetX += side === 'player' ? 12 : -12;
        offsetY -= 3;
      } else if (animName === 'crit' && bundle.meta.syntheticCrit) {
        offsetY -= Math.sin((step / Math.max(1, seq.length)) * Math.PI) * 8;
      }

      for (const tr of lunge.trails) {
        ctx.save();
        ctx.globalAlpha = tr.a;
        ctx.translate(Math.round(baseX + tr.x), Math.round(baseY + tr.y));
        ctx.scale(side === 'enemy' ? -scale : scale, scale);
        ctx.drawImage(bundle.img, frameIdx * fw, 0, fw, fh, -anchorX, -anchorY, fw, fh);
        ctx.restore();
      }

      ctx.save();
      ctx.translate(Math.round(baseX + offsetX), Math.round(baseY + offsetY));
      ctx.scale(side === 'enemy' ? -scale : scale, scale);
      if (flashMs > 0) ctx.filter = 'brightness(2.8) contrast(1.2)';
      ctx.drawImage(bundle.img, frameIdx * fw, 0, fw, fh, -anchorX, -anchorY, fw, fh);
      ctx.restore();
      return;
    }

    // Extended Vault Unit idle / lunge dash frame
    if (String(classId).startsWith('repo_')) {
      const vIdx = side === 'player' ? state.playerVariantIdx : (state.enemyVariantIdx || 0);
      const repoBundle = repoIdleCache.get(`${classId}:${vIdx}`);
      if (repoBundle?.canvas) {
        const ch = repoBundle.canvas.height;
        const scale = ch > 105 ? 92 / ch : 1;
        for (const tr of lunge.trails) {
          ctx.save();
          ctx.globalAlpha = tr.a;
          ctx.translate(Math.round(baseX + tr.x), Math.round(baseY + tr.y));
          ctx.scale(side === 'enemy' ? -scale : scale, scale);
          ctx.drawImage(repoBundle.canvas, -repoBundle.anchorX, -repoBundle.anchorY);
          ctx.restore();
        }
        ctx.save();
        ctx.translate(Math.round(baseX + lunge.x), Math.round(baseY + lunge.y));
        ctx.scale(side === 'enemy' ? -scale : scale, scale);
        if (flashMs > 0) ctx.filter = 'brightness(2.8)';
        ctx.drawImage(repoBundle.canvas, -repoBundle.anchorX, -repoBundle.anchorY);
        ctx.restore();
      }
    }
  }

  function renderFrame(ts) {
    if (!lastTs) lastTs = ts;
    const dtMs = Math.min(50, ts - lastTs);
    lastTs = ts;

    if (canvas && ctx) {
      if (state.playerFlashMs > 0) state.playerFlashMs = Math.max(0, state.playerFlashMs - dtMs);
      if (state.enemyFlashMs > 0) state.enemyFlashMs = Math.max(0, state.enemyFlashMs - dtMs);
      if (state.shakeMs > 0) state.shakeMs = Math.max(0, state.shakeMs - dtMs);
      if (state.promoGlowMs > 0) state.promoGlowMs = Math.max(0, state.promoGlowMs - dtMs);

      if (state.hitStopMs > 0) {
        state.hitStopMs = Math.max(0, state.hitStopMs - dtMs);
      } else {
        advanceSide('player', dtMs);
        advanceSide('enemy', dtMs);
        if (state.lungeAnim) {
          const la = state.lungeAnim;
          la.elapsedMs += dtMs;
          if (!la.act.hitFired && la.elapsedMs >= la.hitAtMs) {
            la.act.hitFired = true;
            fireActionImpact(la.act);
          }
          if (la.elapsedMs >= la.durMs) {
            const doneSide = la.side;
            state.lungeAnim = null;
            onSideAnimDone(doneSide);
          }
        }
      }

      state.playerDisplayRatio += (state.playerHpRatio - state.playerDisplayRatio) * Math.min(1, dtMs * 0.015);
      state.enemyDisplayRatio += (state.enemyHpRatio - state.enemyDisplayRatio) * Math.min(1, dtMs * 0.015);

      ctx.save();
      ctx.fillStyle = '#182238';
      ctx.fillRect(0, 0, NATIVE_W, NATIVE_H);

      if (state.shakeMs > 0) {
        const dx = (Math.random() - 0.5) * 2 * state.shakeMag;
        const dy = (Math.random() - 0.5) * 2 * state.shakeMag;
        ctx.translate(dx, dy);
      }

      // 1. Background + Clean Seamless HD-2D Terrain Ground + Unit Shadows
      const biome = state.biome;
      const groundPalettes = {
        plains: ['#4b6b2b', '#334d1d', '#243615'],
        forest: ['#335c2c', '#21401c', '#152912'],
        castle: ['#6c7280', '#4a505c', '#2d323b'],
        desert: ['#c9a462', '#9e7b42', '#6b5128'],
        mountain: ['#7c6852', '#574838', '#382e23'],
        ruins: ['#585466', '#3a3745', '#222029'],
        tower: ['#627294', '#404c66', '#262e3d'],
        night: ['#273d36', '#182622', '#0d1714'],
        snow: ['#9bb8cc', '#6f8ea6', '#486278'],
        volcano: ['#5c3228', '#3d1f18', '#24110c'],
      };
      const gp = groundPalettes[biome?.id] || groundPalettes.plains;

      if (biome) {
        ensureImg(biome.bg);
        const bgImg = syncImages.get(biome.bg);
        if (bgImg) {
          ctx.drawImage(bgImg, 0, 0, NATIVE_W, NATIVE_H);
        }
      }
      // Seamless ground floor below y = GROUND_Y - 6
      const gTop = GROUND_Y - 6;
      const grad = ctx.createLinearGradient(0, gTop, 0, NATIVE_H);
      grad.addColorStop(0, gp[0]);
      grad.addColorStop(0.28, gp[1]);
      grad.addColorStop(1, gp[2]);
      ctx.fillStyle = grad;
      ctx.fillRect(0, gTop, NATIVE_W, NATIVE_H - gTop);
      ctx.fillStyle = 'rgba(255, 255, 255, 0.16)';
      ctx.fillRect(0, gTop, NATIVE_W, 1);

      // Soft ground shadows under both fighters
      ctx.save();
      ctx.fillStyle = 'rgba(0, 0, 0, 0.42)';
      ctx.beginPath();
      ctx.ellipse(ENEMY_X, GROUND_Y - 1, 18, 4, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.beginPath();
      ctx.ellipse(PLAYER_X, GROUND_Y - 1, 18, 4, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();

      // 2. Units
      drawUnit('enemy');
      drawUnit('player');

      // 3. Spell VFX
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

      // 3b. Melee Slash Arc VFX
      if (state.slashVfx) {
        const sv = state.slashVfx;
        sv.elapsedMs += dtMs;
        const prog = Math.min(1, sv.elapsedMs / sv.durMs);
        ctx.save();
        ctx.globalAlpha = Math.max(0, 1 - prog);
        ctx.translate(sv.x, sv.y);
        if (sv.side === 'player') ctx.scale(-1, 1);
        ctx.strokeStyle = sv.isCrit ? '#fde047' : (sv.side === 'enemy' ? '#f87171' : '#93c5fd');
        ctx.lineWidth = sv.isCrit ? 4 : 3;
        ctx.beginPath();
        ctx.arc(0, 0, 18 + prog * 10, -Math.PI * 0.45, Math.PI * 0.4);
        ctx.stroke();
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.moveTo(-14, -14);
        ctx.lineTo(14 * prog + 6, 14 * prog + 6);
        ctx.stroke();
        ctx.restore();
        if (sv.elapsedMs >= sv.durMs) state.slashVfx = null;
      }

      // 4. Promotion Glow
      if (state.promoGlowMs > 0) {
        ctx.save();
        const alpha = Math.sin((state.promoGlowMs / 900) * Math.PI) * 0.72;
        ctx.fillStyle = `rgba(253, 224, 71, ${Math.max(0, alpha)})`;
        ctx.fillRect(PLAYER_X - 28, 0, 56, NATIVE_H);
        ctx.restore();
      }

      // 5. Floating Numbers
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
    }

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
    if (nEl) nEl.textContent = skillData.name || 'SKILL!';
    el.className = 'fe-cutin show ' + (side === 'enemy' ? 'enemy' : 'player');
    clearTimeout(cutInTimer);
    cutInTimer = setTimeout(() => el.classList.remove('show'), 950);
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
      if (!rafId) {
        lastTs = 0;
        rafId = requestAnimationFrame(renderFrame);
      }
    },
    setScene({ biome, playerClassId, playerVariantIdx, enemyClassId, playerHpRatio, enemyHpRatio }) {
      if (biome) {
        state.biome = biome;
        preloadBiome(biome);
      }
      if (typeof playerVariantIdx === 'number') state.playerVariantIdx = playerVariantIdx;
      if (playerClassId) {
        state.playerClassId = playerClassId;
        ensureSprite(playerClassId, state.playerVariantIdx);
      }
      if (enemyClassId) {
        state.enemyClassId = enemyClassId;
        state.enemyVariantIdx = 0;
        ensureSprite(enemyClassId, 0);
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
    updateHpRatios(playerRatio, enemyRatio) {
      state.playerHpRatio = Math.max(0, Math.min(1, playerRatio));
      state.enemyHpRatio = Math.max(0, Math.min(1, enemyRatio));
    },
    enqueueSequence(actions, interrupt = true) {
      if (interrupt) {
        hideVaultGifOverlay();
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
      state.activeQueue.push(...actions);
      startNextQueuedAction();
    },
    floatText(side, text, color = '#fde047') {
      addFloater(side === 'player' ? PLAYER_X : ENEMY_X, 38, text, color, 1.0);
    },
    triggerPromotionGlow() {
      state.promoGlowMs = 900;
      if (window.FEAudio) window.FEAudio.play('promote');
    },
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
        // Crop tight bounding box of non-transparent pixels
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
