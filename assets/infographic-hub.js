(function () {
  'use strict';

  const SUPABASE_URL = 'https://vaeobhcaqhzjedlqcidy.supabase.co';
  const SUPABASE_ANON_KEY = 'sb_publishable_ink1y0gIqA5Dp52Yr73O1w_mZobP3iR';
  const API_ENDPOINT = SUPABASE_URL + '/functions/v1/infographic-api';

  const ADMIN_STORAGE_KEY = 'ple_pokemon_cloud_login_v1';
  const FLASHCARD_ADMIN_FLAG_KEY = 'fc_admin_flag_v1';
  const CATALOG_CACHE_KEY = 'ple_infographic_catalog_swr_v1';
  const PROGRESS_STORAGE_KEY = 'ple_infographic_progress_v1';
  const QUIZ_APP_URL = 'https://rxcumcq.pharmacistlicense-rxcu.workers.dev/';
  const ALLOWED_ADMINS = ['admin', 'maxnum'];

  const ICON_CIRCLE =
    '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"/></svg>';
  const ICON_CHECK_CIRCLE =
    '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"/><path d="m9 12 2 2 4-4"/></svg>';

  const TOP_TAG_LABELS = {
    CC: 'CC1',
    IP: 'IP1',
    PC: 'PC1',
    CLASSROOM: 'RxCU POI',
  };

  const state = {
    items: [],
    topTag: '',
    track: '',
    search: '',
    currentDoc: null,
    isAdmin: false,
    chapters: [],
    activeChapter: '01',
    topicGroups: {},
    activeTopicKey: '',
  };

  function escapeHtml(value) {
    return String(value == null ? '' : value)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function getAdminSession() {
    try {
      const raw = localStorage.getItem(ADMIN_STORAGE_KEY);
      if (!raw) return null;
      const parsed = JSON.parse(raw);
      const username = String(parsed && parsed.username ? parsed.username : '').trim().toLowerCase();
      const token = String(parsed && parsed.token ? parsed.token : '').trim();
      const expires = Number(parsed && parsed.expires ? parsed.expires : 0);
      if (!ALLOWED_ADMINS.includes(username) || !token) return null;
      if (expires && expires <= Date.now()) return null;
      return { username, token };
    } catch (_) {
      return null;
    }
  }

  function loadProgressMap() {
    try {
      const raw = localStorage.getItem(PROGRESS_STORAGE_KEY);
      return raw ? JSON.parse(raw) : {};
    } catch (_) {
      return {};
    }
  }

  function saveProgressEntry(slug, patch) {
    if (!slug) return {};
    const map = loadProgressMap();
    const prev = map[slug] || { completed: false, visitedChapters: [], updatedAt: 0 };
    const next = Object.assign({}, prev, patch, { updatedAt: Date.now() });
    map[slug] = next;
    try {
      localStorage.setItem(PROGRESS_STORAGE_KEY, JSON.stringify(map));
    } catch (_) {}
    return next;
  }

  function showToast(msg) {
    const el = document.getElementById('hubToast');
    if (!el) return;
    el.textContent = msg;
    el.classList.remove('hidden');
    clearTimeout(showToast._timer);
    showToast._timer = setTimeout(function () {
      el.classList.add('hidden');
    }, 2600);
  }

  async function callApi(payload) {
    const res = await fetch(API_ENDPOINT, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        apikey: SUPABASE_ANON_KEY,
      },
      body: JSON.stringify(payload),
    });
    const data = await res.json().catch(function () {
      return { success: false, error: 'NETWORK_PARSE_ERROR' };
    });
    if (!res.ok || !data.success) {
      throw new Error(data.error || 'API_REQUEST_FAILED');
    }
    return data;
  }

  // ===========================================================================
  // AUTO-INJECTED INTERACTIVE RUNTIME ENHANCER (~2 KB, Idempotent & Safe)
  // ===========================================================================
  function buildInteractiveRuntimeHtml(themeConfig, slug) {
    const safeTheme = themeConfig && typeof themeConfig === 'object' ? themeConfig : {};
    const cssOverrides = [];
    if (safeTheme.baseFontSize && /^\d{2}(\.\d)?px$/.test(safeTheme.baseFontSize)) {
      cssOverrides.push(':root { --base-font-size: ' + safeTheme.baseFontSize + ' !important; }');
    }
    if (safeTheme.fontFamily) {
      const cleanFont = String(safeTheme.fontFamily).replace(/[^a-zA-Z0-9\s,-]/g, '');
      if (cleanFont) {
        cssOverrides.push("body { font-family: '" + cleanFont + "', sans-serif !important; }");
      }
    }
    if (safeTheme.accentColor && /^#[0-9a-fA-F]{3,8}$/.test(safeTheme.accentColor)) {
      const c = safeTheme.accentColor;
      cssOverrides.push(
        '.chapter-num, .section-tag, .sub-heading, .text-tealclin { color: ' + c + ' !important; }' +
        '.callout-teal { border-left-color: ' + c + ' !important; }' +
        '.border-tealclin { border-color: ' + c + ' !important; }'
      );
    }
    if (safeTheme.maxWidth && /^\d{3,4}px$/.test(safeTheme.maxWidth)) {
      cssOverrides.push('.editorial-page { max-width: ' + safeTheme.maxWidth + ' !important; }');
    }

    return `
<style id="rx-runtime-enhancer-css">
  ${cssOverrides.join('\n  ')}
  .editorial-page img, figure img { cursor: zoom-in; }
  .rx-recall-mask {
    background: #0F172A; color: transparent; border-radius: 3px;
    padding: 0 5px; cursor: pointer; user-select: none; transition: all .18s ease;
  }
  .rx-recall-mask.revealed {
    background: #CCFBF1; color: #0F766E; user-select: auto; font-weight: 700;
  }
  .rx-widget-card {
    border: 1px solid #CBD5E1; background: #FFFFFF; padding: 1rem 1.15rem; margin: 1rem 0;
  }
  .rx-dt-btn {
    padding: 0.38rem 0.75rem; font-size: 0.84rem; font-weight: 600;
    border: 1px solid #CBD5E1; background: #F8FAFC; color: #0F172A; cursor: pointer;
  }
  .rx-dt-btn.active { background: #0F766E; border-color: #0F766E; color: #FFFFFF; }
  .rx-flip-card {
    border: 1px solid #CBD5E1; background: #F8FAFC; padding: 1rem 1.15rem;
    margin: 0.85rem 0; cursor: pointer; transition: border-color .15s ease;
  }
  .rx-flip-card:hover { border-color: #0F766E; }
  .rx-flip-card .rx-flip-a { display: none; margin-top: 0.65rem; padding-top: 0.65rem; border-top: 1px dashed #CBD5E1; color: #0F766E; font-weight: 600; }
  .rx-flip-card.flipped .rx-flip-a { display: block; }
  #rx-lightbox-overlay {
    position: fixed; inset: 0; background: rgba(15,23,42,0.92); z-index: 99999;
    display: none; flex-direction: column; align-items: center; justify-content: center; padding: 1.25rem;
  }
  #rx-lightbox-overlay.open { display: flex; }
  #rx-lightbox-img {
    max-width: 94vw; max-height: 82vh; object-fit: contain;
    transform-origin: center center; transition: transform 0.1s ease-out; cursor: grab;
  }
  #rx-lightbox-caption { color: #E2E8F0; font-size: 0.86rem; margin-top: 0.75rem; text-align: center; max-width: 780px; }
  #rx-lightbox-close {
    position: absolute; top: 0.9rem; right: 1.1rem; background: rgba(255,255,255,0.14);
    color: #FFF; border: 1px solid rgba(255,255,255,0.3); padding: 0.3rem 0.7rem; font-size: 0.82rem; cursor: pointer;
  }
  .rx-embedded-header-hidden { display: none !important; }
  /* Ink Annotation Canvas Layer (Ported from PLE CC Quiz) */
  article[id^="chapter-"], body.rx-ink-single-host { position: relative; isolation: isolate; }
  .rx-ink-canvas {
    position: absolute; inset: 0; width: 100%; height: 100%;
    z-index: 25; pointer-events: none; border-radius: inherit;
  }
  body.rx-ink-draw-active { -webkit-user-select: none; user-select: none; }
  body.rx-ink-draw-active .rx-ink-canvas {
    pointer-events: auto; touch-action: none; cursor: crosshair;
  }
  body.rx-ink-eraser-active .rx-ink-canvas { cursor: none; }
  body.rx-ink-hidden .rx-ink-canvas { display: none !important; }
  #rx-ink-eraser-cursor {
    position: fixed; pointer-events: none; z-index: 99998;
    border: 1.5px solid #dc2626; background: rgba(220,38,38,0.1);
    border-radius: 50%; transform: translate(-50%,-50%); display: none;
  }
  @media print {
    #rx-lightbox-overlay, #rx-ink-eraser-cursor { display: none !important; }
    .rx-recall-mask { background: transparent !important; color: #0F172A !important; padding: 0 !important; }
    .rx-flip-card .rx-flip-a { display: block !important; }
    .rx-dt-btn, [data-dt-target], [data-rx-branch] { display: none !important; }
    [data-rx-panel], [data-dt-panel] { display: block !important; margin-top: 8px !important; break-inside: avoid; page-break-inside: avoid; }
  }
</style>
<script id="rx-runtime-enhancer-js">
(function(){
  if (window.__RX_RUNTIME_ENHANCED__) return;
  window.__RX_RUNTIME_ENHANCED__ = true;
  var SLUG = ${JSON.stringify(slug || '')};

  function notifyParent(type, detail) {
    try { window.parent.postMessage({ source: 'rx-infographic-frame', slug: SLUG, type: type, detail: detail || {} }, '*'); } catch (_) {}
  }

  // 1. Image Lightbox (wheel/pinch zoom + Esc + figcaption)
  var overlay = document.createElement('div');
  overlay.id = 'rx-lightbox-overlay';
  overlay.className = 'no-print';
  overlay.innerHTML = '<button type="button" id="rx-lightbox-close">ปิด (Esc)</button><img id="rx-lightbox-img" alt=""><div id="rx-lightbox-caption"></div>';
  document.body.appendChild(overlay);
  var lbImg = overlay.querySelector('#rx-lightbox-img');
  var lbCap = overlay.querySelector('#rx-lightbox-caption');
  var scale = 1;

  function closeLightbox() {
    overlay.classList.remove('open');
    scale = 1;
    lbImg.style.transform = 'scale(1)';
  }
  overlay.querySelector('#rx-lightbox-close').addEventListener('click', closeLightbox);
  overlay.addEventListener('click', function(e){ if (e.target === overlay) closeLightbox(); });
  document.addEventListener('keydown', function(e){ if (e.key === 'Escape') closeLightbox(); });
  overlay.addEventListener('wheel', function(e){
    if (!overlay.classList.contains('open')) return;
    e.preventDefault();
    scale = Math.min(4, Math.max(0.75, scale + (e.deltaY < 0 ? 0.2 : -0.2)));
    lbImg.style.transform = 'scale(' + scale.toFixed(2) + ')';
  }, { passive: false });

  document.addEventListener('click', function(e){
    if (document.body.classList.contains('rx-ink-draw-active')) return;
    var img = e.target.closest && e.target.closest('img');
    if (img && img.id !== 'rx-lightbox-img' && !img.hasAttribute('data-no-lightbox')) {
      lbImg.src = img.currentSrc || img.src;
      var fig = img.closest('figure');
      var capEl = fig ? fig.querySelector('figcaption') : null;
      lbCap.textContent = (capEl ? capEl.textContent : img.alt) || '';
      scale = 1;
      lbImg.style.transform = 'scale(1)';
      overlay.classList.add('open');
      return;
    }

    // 2. Universal Widgets Delegation
    var recallEl = e.target.closest && e.target.closest('[data-rx-widget="recall-mask"], .rx-recall-mask');
    if (recallEl && !recallEl.hasAttribute('onclick')) {
      recallEl.classList.toggle('revealed');
      return;
    }

    var flipEl = e.target.closest && e.target.closest('[data-rx-widget="flip-card"]');
    if (flipEl) {
      flipEl.classList.toggle('flipped');
      return;
    }

    var dtBtn = e.target.closest && e.target.closest('[data-rx-branch]');
    if (dtBtn) {
      var tree = dtBtn.closest('[data-rx-widget="decision-tree"]');
      if (tree) {
        var targetKey = dtBtn.getAttribute('data-rx-branch');
        tree.querySelectorAll('[data-rx-branch]').forEach(function(b){
          b.classList.toggle('active', b === dtBtn);
        });
        tree.querySelectorAll('[data-rx-panel]').forEach(function(p){
          p.style.display = p.getAttribute('data-rx-panel') === targetKey ? 'block' : 'none';
        });
      }
    }
  });

  // Mini Clinical Calculator Widget
  document.addEventListener('input', function(e){
    var calc = e.target.closest && e.target.closest('[data-rx-widget="mini-calc"]');
    if (!calc) return;
    var formula = calc.getAttribute('data-rx-formula') || 'crcl';
    var out = calc.querySelector('[data-rx-output]');
    if (!out) return;
    if (formula === 'crcl') {
      var age = parseFloat((calc.querySelector('[name="age"]') || {}).value);
      var wt = parseFloat((calc.querySelector('[name="weight"]') || {}).value);
      var scr = parseFloat((calc.querySelector('[name="scr"]') || {}).value);
      var sex = ((calc.querySelector('[name="sex"]') || {}).value) || 'M';
      if (age > 0 && wt > 0 && scr > 0) {
        var crcl = ((140 - age) * wt) / (72 * scr) * (sex === 'F' ? 0.85 : 1);
        out.textContent = crcl.toFixed(1) + ' mL/min';
      } else {
        out.textContent = '—';
      }
    }
  });

  // Fallback chapter switcher if document doesn't define window.selectChapter
  function fallbackSelectChapter(ch) {
    var articles = document.querySelectorAll('article[id^="chapter-"]');
    articles.forEach(function(el) {
      var idNum = el.id.replace(/^chapter-/, '');
      if (ch === 'all') {
        el.classList.remove('hidden');
        el.classList.add('print-break');
      } else if (idNum === String(ch)) {
        el.classList.remove('hidden');
        el.classList.remove('print-break');
      } else {
        el.classList.add('hidden');
        el.classList.remove('print-break');
      }
    });
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  // Hook selectChapter if present to sync chapter visits
  if (typeof window.selectChapter === 'function') {
    var origSelect = window.selectChapter;
    window.selectChapter = function(ch) {
      var res = origSelect.apply(this, arguments);
      notifyParent('chapter-selected', { chapter: String(ch) });
      if (typeof window.__rxSyncInkAfterChapter === 'function') {
        window.__rxSyncInkAfterChapter(String(ch));
      }
      return res;
    };
  }

  // =========================================================================
  // PER-CHAPTER INK ANNOTATION ENGINE (Ported from PLE CC Quiz)
  // =========================================================================
  var INK_LS_KEY = 'ple_infographic_ink_v1:' + (SLUG || 'default');
  var INK_COLORS = {
    black: '#1C2320', red: '#DC2626', blue: '#2563EB', green: '#16A34A',
    teal: '#0D9488', violet: '#7C3AED', orange: '#EA580C', pink: '#DB2777'
  };
  var HL_COLORS = {
    yellow: '#FACC15', green: '#4ADE80', cyan: '#38BDF8', red: '#F87171',
    violet: '#A78BFA', orange: '#FB923C', pink: '#F472B6', teal: '#2DD4BF'
  };
  var inkCfg = {
    toolbarOpen: false, tool: 'hand', lastDrawTool: 'pen',
    color: 'black', highlightColor: 'yellow',
    penSize: 3, highlightSize: 18, eraserSize: 18, visible: true
  };
  var inkData = {}; // chapterKey -> { strokes: [] }
  var inkHistory = {}; // chapterKey -> { undo: [], redo: [] }
  var inkActiveDraw = null;
  var inkCurrentChapter = '01';
  var inkResizeTimer = 0;

  var eraserCursor = document.createElement('div');
  eraserCursor.id = 'rx-ink-eraser-cursor';
  eraserCursor.className = 'no-print';
  document.body.appendChild(eraserCursor);

  function loadInkData() {
    try {
      var raw = localStorage.getItem(INK_LS_KEY);
      if (raw) {
        var parsed = JSON.parse(raw);
        if (parsed && typeof parsed === 'object') inkData = parsed;
      }
    } catch (_) { inkData = {}; }
  }
  function saveInkData() {
    try {
      var out = {};
      Object.keys(inkData).forEach(function(k) {
        if (inkData[k] && Array.isArray(inkData[k].strokes) && inkData[k].strokes.length > 0) {
          out[k] = { strokes: inkData[k].strokes };
        }
      });
      if (Object.keys(out).length === 0) localStorage.removeItem(INK_LS_KEY);
      else localStorage.setItem(INK_LS_KEY, JSON.stringify(out));
    } catch (_) {}
  }
  function getChapterDoc(ch) {
    var k = String(ch || '01');
    if (!inkData[k] || !Array.isArray(inkData[k].strokes)) inkData[k] = { strokes: [] };
    return inkData[k];
  }
  function getChapterHist(ch) {
    var k = String(ch || '01');
    if (!inkHistory[k]) inkHistory[k] = { undo: [], redo: [] };
    return inkHistory[k];
  }
  function cloneStrokes(arr) { return JSON.parse(JSON.stringify(arr || [])); }
  function pushUndo(ch, preStrokes) {
    var h = getChapterHist(ch);
    h.undo.push(cloneStrokes(preStrokes));
    if (h.undo.length > 30) h.undo.shift();
    h.redo = [];
  }
  function anyChapterHasStrokes() {
    return Object.keys(inkData).some(function(k) {
      return inkData[k] && Array.isArray(inkData[k].strokes) && inkData[k].strokes.length > 0;
    });
  }
  function notifyInkState() {
    var h = getChapterHist(inkCurrentChapter);
    var doc = getChapterDoc(inkCurrentChapter);
    notifyParent('ink-state', {
      activeChapter: inkCurrentChapter,
      canUndo: h.undo.length > 0,
      canRedo: h.redo.length > 0,
      chapterHasStrokes: doc.strokes.length > 0,
      anyHasStrokes: anyChapterHasStrokes()
    });
  }
  function resolveInkColor(key, toolType) {
    if (toolType === 'highlighter') return HL_COLORS[key] || HL_COLORS.yellow;
    return INK_COLORS[key] || INK_COLORS.black;
  }
  function drawStrokeBatch(ctx, strokes, surfaceWidth, alpha) {
    if (!strokes.length) return;
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    for (var i = 0; i < strokes.length; i++) {
      var s = strokes[i];
      if (!s || !Array.isArray(s.pts) || !s.pts.length) continue;
      var t = s.tool || 'pen';
      var col = resolveInkColor(s.color || (t === 'highlighter' ? 'yellow' : 'black'), t);
      var sz = Number(s.size) || (t === 'highlighter' ? 18 : 3);
      ctx.strokeStyle = col;
      ctx.fillStyle = col;
      ctx.lineWidth = sz;
      var pts = s.pts;
      if (pts.length === 1) {
        ctx.beginPath();
        ctx.arc(pts[0][0] * surfaceWidth, pts[0][1], sz * 0.5, 0, Math.PI * 2);
        ctx.fill();
        continue;
      }
      ctx.beginPath();
      ctx.moveTo(pts[0][0] * surfaceWidth, pts[0][1]);
      if (pts.length === 2) {
        ctx.lineTo(pts[1][0] * surfaceWidth, pts[1][1]);
      } else {
        for (var j = 1; j < pts.length - 1; j++) {
          var x1 = pts[j][0] * surfaceWidth, y1 = pts[j][1];
          var x2 = pts[j + 1][0] * surfaceWidth, y2 = pts[j + 1][1];
          ctx.quadraticCurveTo(x1, y1, (x1 + x2) * 0.5, (y1 + y2) * 0.5);
        }
        var last = pts[pts.length - 1];
        ctx.lineTo(last[0] * surfaceWidth, last[1]);
      }
      ctx.stroke();
    }
    ctx.restore();
  }
  function redrawCanvas(canvas) {
    if (!canvas) return;
    var ch = canvas.getAttribute('data-ink-chapter') || '01';
    var rect = canvas.getBoundingClientRect();
    var w = rect.width, h = rect.height;
    if (!w || !h) return;
    var dpr = Math.min(window.devicePixelRatio || 1, 2, 4096 / Math.max(w, h), Math.sqrt(8000000 / (w * h)));
    var cw = Math.max(1, Math.floor(w * dpr));
    var chPx = Math.max(1, Math.floor(h * dpr));
    if (canvas.width !== cw || canvas.height !== chPx) {
      canvas.width = cw;
      canvas.height = chPx;
    }
    var ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.setTransform(cw / w, 0, 0, chPx / h, 0, 0);
    ctx.clearRect(0, 0, w, h);
    var doc = getChapterDoc(ch);
    if (!doc.strokes.length) return;
    var hl = [], pen = [];
    for (var i = 0; i < doc.strokes.length; i++) {
      var st = doc.strokes[i];
      if (!st) continue;
      if (st.tool === 'highlighter') hl.push(st);
      else pen.push(st);
    }
    drawStrokeBatch(ctx, hl, w, 0.36);
    drawStrokeBatch(ctx, pen, w, 1);
  }
  function redrawAllCanvases() {
    document.querySelectorAll('canvas.rx-ink-canvas').forEach(redrawCanvas);
  }
  function decimatePts(pts, sw) {
    if (!pts || pts.length <= 2) return pts;
    var out = [pts[0]];
    var px = pts[0][0] * sw, py = pts[0][1];
    for (var i = 1; i < pts.length - 1; i++) {
      var cx = pts[i][0] * sw, cy = pts[i][1];
      var dx = cx - px, dy = cy - py;
      if (dx * dx + dy * dy >= 2.2) { out.push(pts[i]); px = cx; py = cy; }
    }
    out.push(pts[pts.length - 1]);
    return out;
  }
  function distSegSq(px, py, ax, ay, bx, by) {
    var abx = bx - ax, aby = by - ay;
    var lenSq = abx * abx + aby * aby;
    if (lenSq <= 0.0001) return (px - ax) * (px - ax) + (py - ay) * (py - ay);
    var t = Math.max(0, Math.min(1, ((px - ax) * abx + (py - ay) * aby) / lenSq));
    var dx = px - (ax + t * abx), dy = py - (ay + t * aby);
    return dx * dx + dy * dy;
  }
  function eraseAt(ch, canvas, pt) {
    var doc = getChapterDoc(ch);
    if (!doc.strokes.length) return false;
    var w = pt.w, cx = pt.xPx, cy = pt.yPx, rad = inkCfg.eraserSize * 0.5;
    var changed = false, next = [];
    for (var i = 0; i < doc.strokes.length; i++) {
      var s = doc.strokes[i];
      var pts = s.pts || [];
      if (!pts.length) continue;
      var hitR = rad + (Number(s.size) || 3) * 0.45;
      var hitRSq = hitR * hitR;
      var hit = false;
      if (pts.length === 1) {
        var dx = pts[0][0] * w - cx, dy = pts[0][1] - cy;
        hit = (dx * dx + dy * dy <= hitRSq);
      } else {
        for (var j = 1; j < pts.length; j++) {
          var p0 = pts[j - 1], p1 = pts[j];
          if (distSegSq(cx, cy, p0[0] * w, p0[1], p1[0] * w, p1[1]) <= hitRSq) {
            hit = true; break;
          }
        }
      }
      if (hit) changed = true;
      else next.push(s);
    }
    if (changed) {
      doc.strokes = next;
      redrawCanvas(canvas);
    }
    return changed;
  }
  function getLocalPt(canvas, clientX, clientY) {
    var r = canvas.getBoundingClientRect();
    var w = Math.max(r.width, 1);
    var xPx = Math.max(0, Math.min(w, clientX - r.left));
    var yPx = Math.max(0, Math.min(r.height, clientY - r.top));
    return { w: w, xPx: xPx, xNorm: Math.round((xPx / w) * 10000) / 10000, yPx: Math.round(yPx * 10) / 10 };
  }
  function updateEraser(x, y, show) {
    if (!show) { eraserCursor.style.display = 'none'; return; }
    eraserCursor.style.display = 'block';
    eraserCursor.style.left = x + 'px';
    eraserCursor.style.top = y + 'px';
    eraserCursor.style.width = inkCfg.eraserSize + 'px';
    eraserCursor.style.height = inkCfg.eraserSize + 'px';
  }
  function applyInkBodyClasses() {
    var draw = inkCfg.toolbarOpen && inkCfg.visible && (inkCfg.tool === 'pen' || inkCfg.tool === 'highlighter' || inkCfg.tool === 'eraser');
    document.body.classList.toggle('rx-ink-draw-active', draw);
    document.body.classList.toggle('rx-ink-eraser-active', draw && inkCfg.tool === 'eraser');
    document.body.classList.toggle('rx-ink-hidden', !inkCfg.visible);
    if (!draw || inkCfg.tool !== 'eraser') updateEraser(0, 0, false);
  }
  function startInkStroke(e, canvas, forcedTool) {
    if (inkActiveDraw) return;
    var toolToUse = forcedTool || inkCfg.tool;
    if (toolToUse === 'hand') return;
    var ch = canvas.getAttribute('data-ink-chapter') || '01';
    inkCurrentChapter = ch;
    var doc = getChapterDoc(ch);
    var pre = cloneStrokes(doc.strokes);
    var pt = getLocalPt(canvas, e.clientX, e.clientY);
    try { canvas.setPointerCapture(e.pointerId); } catch (_) {}
    if (toolToUse === 'eraser') {
      var erased = eraseAt(ch, canvas, pt);
      inkActiveDraw = { pointerId: e.pointerId, ch: ch, canvas: canvas, tool: 'eraser', pre: pre, mutated: erased };
      if (e.pointerType !== 'touch') updateEraser(e.clientX, e.clientY, true);
      return;
    }
    var isHl = toolToUse === 'highlighter';
    var stroke = {
      tool: isHl ? 'highlighter' : 'pen',
      color: isHl ? inkCfg.highlightColor : inkCfg.color,
      size: isHl ? inkCfg.highlightSize : inkCfg.penSize,
      pts: [[pt.xNorm, pt.yPx]]
    };
    doc.strokes.push(stroke);
    inkActiveDraw = { pointerId: e.pointerId, ch: ch, canvas: canvas, tool: stroke.tool, pre: pre, stroke: stroke, sw: pt.w };
    redrawCanvas(canvas);
  }
  function bindInkCanvas(canvas) {
    if (canvas.dataset.inkBound === '1') return;
    canvas.dataset.inkBound = '1';
    canvas.addEventListener('pointerdown', function(e) {
      if (!inkCfg.toolbarOpen || inkCfg.tool === 'hand' || !inkCfg.visible) return;
      if (e.button && e.button !== 0 && e.pointerType === 'mouse') return;
      e.preventDefault();
      e.stopPropagation();
      startInkStroke(e, canvas, inkCfg.tool);
    });
    canvas.addEventListener('pointermove', function(e) {
      if (!inkActiveDraw && inkCfg.toolbarOpen && inkCfg.tool === 'eraser' && e.pointerType === 'mouse') {
        updateEraser(e.clientX, e.clientY, true);
        return;
      }
      if (!inkActiveDraw || inkActiveDraw.pointerId !== e.pointerId) return;
      var events = (typeof e.getCoalescedEvents === 'function') ? e.getCoalescedEvents() : [e];
      var list = (events && events.length) ? events : [e];
      if (inkActiveDraw.tool === 'eraser') {
        if (e.pointerType !== 'touch') updateEraser(e.clientX, e.clientY, true);
        for (var i = 0; i < list.length; i++) {
          if (eraseAt(inkActiveDraw.ch, inkActiveDraw.canvas, getLocalPt(inkActiveDraw.canvas, list[i].clientX, list[i].clientY))) {
            inkActiveDraw.mutated = true;
          }
        }
        return;
      }
      var st = inkActiveDraw.stroke;
      for (var k = 0; k < list.length; k++) {
        var pt = getLocalPt(inkActiveDraw.canvas, list[k].clientX, list[k].clientY);
        var last = st.pts[st.pts.length - 1];
        if (!last || Math.hypot((pt.xNorm - last[0]) * pt.w, pt.yPx - last[1]) >= 1.2) {
          st.pts.push([pt.xNorm, pt.yPx]);
        }
      }
      redrawCanvas(inkActiveDraw.canvas);
    });
    function endStroke(e) {
      if (!inkActiveDraw || inkActiveDraw.pointerId !== e.pointerId) return;
      var s = inkActiveDraw;
      inkActiveDraw = null;
      try { if (s.canvas.hasPointerCapture(e.pointerId)) s.canvas.releasePointerCapture(e.pointerId); } catch (_) {}
      if (s.tool === 'eraser') updateEraser(0, 0, false);
      var doc = getChapterDoc(s.ch);
      if (s.tool === 'pen' || s.tool === 'highlighter') {
        s.stroke.pts = decimatePts(s.stroke.pts, s.sw);
        pushUndo(s.ch, s.pre);
        saveInkData();
        redrawCanvas(s.canvas);
      } else if (s.tool === 'eraser' && s.mutated) {
        pushUndo(s.ch, s.pre);
        saveInkData();
      }
      notifyInkState();
    }
    canvas.addEventListener('pointerup', endStroke);
    canvas.addEventListener('pointercancel', endStroke);
    canvas.addEventListener('pointerleave', function() {
      if (!inkActiveDraw) updateEraser(0, 0, false);
    });
  }
  function mountInkCanvases() {
    loadInkData();
    var articles = Array.prototype.slice.call(document.querySelectorAll('article[id^="chapter-"]'));
    var ro = (typeof ResizeObserver !== 'undefined') ? new ResizeObserver(function() {
      clearTimeout(inkResizeTimer);
      inkResizeTimer = setTimeout(redrawAllCanvases, 40);
    }) : null;
    if (!articles.length) {
      document.body.classList.add('rx-ink-single-host');
      var singleCanvas = document.createElement('canvas');
      singleCanvas.className = 'rx-ink-canvas no-print';
      singleCanvas.setAttribute('data-ink-chapter', '01');
      singleCanvas.setAttribute('aria-hidden', 'true');
      document.body.appendChild(singleCanvas);
      bindInkCanvas(singleCanvas);
      if (ro) ro.observe(document.body);
      articles = [document.body];
    } else {
      articles.forEach(function(art) {
        var chNum = (art.id || 'chapter-01').replace(/^chapter-/, '').trim() || '01';
        var existing = art.querySelector(':scope > canvas.rx-ink-canvas');
        if (!existing) {
          existing = document.createElement('canvas');
          existing.className = 'rx-ink-canvas no-print';
          existing.setAttribute('data-ink-chapter', chNum);
          existing.setAttribute('aria-hidden', 'true');
          art.appendChild(existing);
        }
        bindInkCanvas(existing);
        // Apple Pencil writes immediately even in Hand mode
        art.addEventListener('touchstart', function(e) {
          if (!inkCfg.toolbarOpen || !inkCfg.visible) return;
          var t = e.touches && e.touches[0];
          if (t && t.touchType === 'stylus') e.preventDefault();
        }, { passive: false });
        art.addEventListener('pointerdown', function(e) {
          if (!inkCfg.toolbarOpen || !inkCfg.visible) return;
          if (e.pointerType === 'pen' && inkCfg.tool === 'hand') {
            e.preventDefault();
            startInkStroke(e, existing, inkCfg.lastDrawTool || 'pen');
          }
        });
        if (ro) ro.observe(art);
      });
    }
    window.addEventListener('resize', redrawAllCanvases, { passive: true });
    window.__rxSyncInkAfterChapter = function(ch) {
      inkCurrentChapter = String(ch || '01');
      setTimeout(function() {
        redrawAllCanvases();
        notifyInkState();
      }, 60);
    };
    redrawAllCanvases();
    notifyInkState();
  }

  // Discover chapters and hide duplicate sticky header inside Reader Shell
  function discoverChapters() {
    var articles = Array.prototype.slice.call(document.querySelectorAll('article[id^="chapter-"]'));
    var chapters = [];
    articles.forEach(function(art, idx) {
      var num = art.id.replace(/^chapter-/, '').trim();
      var tabBtn = document.getElementById('tab-' + num);
      var rawTitle = '';
      if (tabBtn && tabBtn.textContent) {
        rawTitle = tabBtn.textContent.trim().replace(/^\\d+\\s+/, '').trim();
      }
      if (!rawTitle) {
        var h = art.querySelector('h1, h2');
        if (h && h.textContent) rawTitle = h.textContent.replace(/\\s+/g, ' ').trim();
      }
      if (!rawTitle) rawTitle = 'บทที่ ' + (idx + 1);
      chapters.push({ num: num, title: rawTitle });
    });

    if (chapters.length > 1) {
      var innerHeader = document.querySelector('body > header.no-print');
      if (!innerHeader) {
        var stickyHdr = document.querySelector('header.no-print');
        if (stickyHdr) innerHeader = stickyHdr;
      }
      if (innerHeader) innerHeader.classList.add('rx-embedded-header-hidden');
    }

    var active = chapters.length ? chapters[0].num : '01';
    for (var i = 0; i < articles.length; i++) {
      if (!articles[i].classList.contains('hidden')) {
        active = articles[i].id.replace(/^chapter-/, '').trim();
        break;
      }
    }

    notifyParent('chapters-discovered', {
      chapters: chapters,
      activeChapter: active,
      hasFontControl: typeof window.adjustFont === 'function'
    });
  }

  // PostMessage Bridge (Print A4, Select Chapter, Adjust Font from Parent Shell)
  window.addEventListener('message', function(ev){
    var d = ev.data || {};
    if (d.target !== 'rx-infographic-frame') return;
    if (d.cmd === 'print-a4') {
      if (typeof window.selectChapter === 'function') {
        try { window.selectChapter('all'); } catch (_) {}
      } else {
        fallbackSelectChapter('all');
      }
      setTimeout(function(){ window.focus(); window.print(); }, 120);
    } else if (d.cmd === 'select-chapter' && d.chapter != null) {
      var targetCh = String(d.chapter);
      if (typeof window.selectChapter === 'function') {
        try { window.selectChapter(targetCh); } catch (_) { fallbackSelectChapter(targetCh); }
      } else {
        fallbackSelectChapter(targetCh);
        notifyParent('chapter-selected', { chapter: targetCh });
      }
    } else if (d.cmd === 'adjust-font' && typeof window.adjustFont === 'function') {
      try { window.adjustFont(Number(d.delta || 0)); } catch (_) {}
      setTimeout(redrawAllCanvases, 80);
    } else if (d.cmd === 'ink-config' && d.config) {
      Object.assign(inkCfg, d.config);
      applyInkBodyClasses();
      redrawAllCanvases();
      notifyInkState();
    } else if (d.cmd === 'ink-undo') {
      var hu = getChapterHist(inkCurrentChapter);
      if (hu.undo.length) {
        var du = getChapterDoc(inkCurrentChapter);
        hu.redo.push(cloneStrokes(du.strokes));
        du.strokes = hu.undo.pop();
        saveInkData();
        redrawAllCanvases();
        notifyInkState();
      }
    } else if (d.cmd === 'ink-redo') {
      var hr = getChapterHist(inkCurrentChapter);
      if (hr.redo.length) {
        var dr = getChapterDoc(inkCurrentChapter);
        hr.undo.push(cloneStrokes(dr.strokes));
        dr.strokes = hr.redo.pop();
        saveInkData();
        redrawAllCanvases();
        notifyInkState();
      }
    } else if (d.cmd === 'ink-clear-chapter') {
      var dc = getChapterDoc(inkCurrentChapter);
      if (dc.strokes.length) {
        pushUndo(inkCurrentChapter, dc.strokes);
        dc.strokes = [];
        saveInkData();
        redrawAllCanvases();
        notifyInkState();
      }
    } else if (d.cmd === 'ink-clear-all') {
      inkData = {};
      inkHistory = {};
      saveInkData();
      redrawAllCanvases();
      notifyInkState();
    }
  });

  function bootRuntime() {
    discoverChapters();
    mountInkCanvases();
  }
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', bootRuntime);
  } else {
    bootRuntime();
  }
  notifyParent('ready', { chapter: '01' });
})();
<\/script>`;
  }

  function injectEnhancerIntoSrcdoc(rawHtml, themeConfig, slug) {
    const snippet = buildInteractiveRuntimeHtml(themeConfig, slug);
    if (/<\/body\s*>/i.test(rawHtml)) {
      return rawHtml.replace(/<\/body\s*>/i, snippet + '\n</body>');
    }
    return rawHtml + '\n' + snippet;
  }

  // ===========================================================================
  // LIBRARY CATALOG RENDERING
  // ===========================================================================
  function filterCatalogItems() {
    const q = state.search.trim().toLowerCase();
    return state.items.filter(function (item) {
      if (state.topTag && item.top_tag !== state.topTag) return false;
      if (state.track && item.track !== state.track) return false;
      if (q) {
        const hay = [
          item.title,
          item.subtitle,
          item.topic,
          item.subtopic,
          item.course_code,
          Array.isArray(item.tags) ? item.tags.join(' ') : '',
        ]
          .join(' ')
          .toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }

  function naturalCompare(a, b) {
    return String(a || '').localeCompare(String(b || ''), 'th', { numeric: true, sensitivity: 'base' });
  }

  function groupCatalogByTopic(items) {
    const map = {};
    items.forEach(function (item) {
      const key = String(item.topic || item.track || 'ทั่วไป').trim();
      if (!map[key]) {
        map[key] = {
          key: key,
          title: key,
          track: String(item.track || 'Clinic'),
          items: [],
        };
      }
      map[key].items.push(item);
    });
    const groups = Object.keys(map)
      .sort(naturalCompare)
      .map(function (k) {
        map[k].items.sort(function (a, b) {
          return naturalCompare(a.subtopic || a.title, b.subtopic || b.title);
        });
        return map[k];
      });
    return { map: map, groups: groups };
  }

  function computeItemProgress(item, progressMap) {
    const slug = String(item.slug || '');
    const chapters = Math.max(1, Number(item.chapter_count || 1));
    const prog = progressMap[slug] || { completed: false, visitedChapters: [] };
    const visitedCount = Array.isArray(prog.visitedChapters) ? prog.visitedChapters.length : 0;
    const pct = prog.completed
      ? 100
      : Math.min(95, Math.round((visitedCount / chapters) * 100));
    return { slug: slug, chapters: chapters, completed: Boolean(prog.completed), pct: pct };
  }

  const ICON_CHEVRON_RIGHT =
    '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m9 18 6-6-6-6"/></svg>';
  const ICON_CHECK_SM =
    '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 6 9 17l-5-5"/></svg>';

  function openTopicDrawer(topicKey) {
    const group = state.topicGroups[topicKey];
    const drawer = document.getElementById('topicDrawer');
    const backdrop = document.getElementById('topicDrawerBackdrop');
    const list = document.getElementById('topicDrawerList');
    const titleEl = document.getElementById('topicDrawerTitle');
    const subEl = document.getElementById('topicDrawerSubtitle');
    const iconEl = document.getElementById('topicDrawerIcon');
    if (!group || !drawer || !backdrop || !list) return;

    state.activeTopicKey = topicKey;
    const trackName = group.track || 'Clinic';
    const titleGroup = drawer.querySelector('.topic-drawer-title-group');
    if (titleGroup) titleGroup.setAttribute('data-track', trackName);
    if (titleEl) titleEl.textContent = group.title;
    if (subEl) subEl.textContent = group.items.length + ' เรื่อง';
    if (iconEl) {
      iconEl.innerHTML =
        typeof window.getFlashcardSubjectIconSvg === 'function'
          ? window.getFlashcardSubjectIconSvg(group.title, trackName)
          : '';
    }

    const progressMap = loadProgressMap();
    list.innerHTML = group.items
      .map(function (item) {
        const p = computeItemProgress(item, progressMap);
        const itemTrack = String(item.track || 'Clinic');
        const subtopic = String(item.subtopic || '').trim();
        const statusCls = p.completed ? ' is-completed' : p.pct > 0 ? ' is-reading' : '';
        const statusTxt = p.completed ? 'อ่านจบแล้ว' : p.pct > 0 ? 'กำลังอ่าน' : 'ยังไม่ได้อ่าน';
        const iconSvg =
          typeof window.getFlashcardSubjectIconSvg === 'function'
            ? window.getFlashcardSubjectIconSvg(item.topic || item.title, itemTrack)
            : '';

        return (
          '<a class="topic-sheet-item' +
          statusCls +
          '" data-track="' +
          escapeHtml(itemTrack) +
          '" href="infographics.html?slug=' +
          encodeURIComponent(p.slug) +
          '">' +
          (iconSvg ? '<span class="topic-item-icon" aria-hidden="true">' + iconSvg + '</span>' : '') +
          '<div class="topic-item-body">' +
          (subtopic ? '<span class="topic-item-subtopic">' + escapeHtml(subtopic) + '</span>' : '') +
          '<span class="topic-item-title">' +
          escapeHtml(item.title) +
          '</span>' +
          '<span class="topic-item-meta">' +
          p.chapters +
          ' บท · ' +
          statusTxt +
          '</span>' +
          '</div>' +
          '<span class="topic-item-status">' +
          (!p.completed && p.pct > 0 ? '<span class="topic-item-pct">' + p.pct + '%</span>' : '') +
          '<span class="topic-item-radio" aria-hidden="true">' +
          (p.completed ? ICON_CHECK_SM : '') +
          '</span>' +
          '</span>' +
          '</a>'
        );
      })
      .join('');

    drawer.classList.remove('hidden');
    backdrop.classList.remove('hidden');
    document.body.style.overflow = 'hidden';
    requestAnimationFrame(function () {
      drawer.classList.add('open');
      backdrop.classList.add('open');
    });
  }

  function closeTopicDrawer() {
    const drawer = document.getElementById('topicDrawer');
    const backdrop = document.getElementById('topicDrawerBackdrop');
    if (!drawer || !backdrop || drawer.classList.contains('hidden')) return;
    drawer.classList.remove('open');
    backdrop.classList.remove('open');
    document.body.style.overflow = '';
    state.activeTopicKey = '';
    setTimeout(function () {
      if (!state.activeTopicKey) {
        drawer.classList.add('hidden');
        backdrop.classList.add('hidden');
      }
    }, 240);
  }

  function renderLibraryCards() {
    const grid = document.getElementById('cardsGrid');
    const empty = document.getElementById('emptyState');
    const summary = document.getElementById('catalogSummaryText');
    if (!grid) return;

    const filtered = filterCatalogItems();
    const progressMap = loadProgressMap();
    const grouped = groupCatalogByTopic(filtered);
    state.topicGroups = grouped.map;

    summary.textContent =
      'แสดง ' + grouped.groups.length + ' หมวด (' + filtered.length + ' เรื่อง)';

    if (grouped.groups.length === 0) {
      grid.innerHTML = '';
      empty.classList.remove('hidden');
      return;
    }

    empty.classList.add('hidden');
    grid.innerHTML = grouped.groups
      .map(function (group) {
        const trackName = group.track || 'Clinic';
        const trackKey = trackName.toLowerCase() === 'product'
          ? 'product'
          : trackName.toLowerCase() === 'sap'
          ? 'sap'
          : 'clinic';

        let sumPct = 0;
        let doneCount = 0;
        group.items.forEach(function (item) {
          const p = computeItemProgress(item, progressMap);
          sumPct += p.pct;
          if (p.completed) doneCount++;
        });
        const avgPct = Math.round(sumPct / Math.max(1, group.items.length));
        const allDone = doneCount === group.items.length && group.items.length > 0;
        const iconSvg =
          typeof window.getFlashcardSubjectIconSvg === 'function'
            ? window.getFlashcardSubjectIconSvg(group.title, trackName)
            : '';

        return (
          '<button type="button" class="infographic-card topic-group-card ' +
          trackKey +
          '-card" data-topic-group="' +
          escapeHtml(group.key) +
          '">' +
          '<div class="deck-card-top">' +
          (iconSvg
            ? '<span class="deck-subject-icon" aria-hidden="true">' + iconSvg + '</span>'
            : '<span></span>') +
          '<span class="deck-pct-badge ' +
          (avgPct === 0 ? 'zero' : '') +
          '">' +
          avgPct +
          '%</span>' +
          '</div>' +
          '<h2 class="deck-name">' +
          escapeHtml(group.title) +
          '</h2>' +
          '<div class="deck-footer">' +
          '<div class="deck-meta">' +
          '<span>' +
          group.items.length +
          ' เรื่อง</span>' +
          (allDone
            ? '<span class="done">อ่านครบแล้ว</span>'
            : '<span class="topic-open-hint">เลือกเรื่อง ' + ICON_CHEVRON_RIGHT + '</span>') +
          '</div>' +
          '<div class="deck-bar"><div class="deck-bar-fill ' +
          trackKey +
          '-fill" style="transform:scaleX(' +
          (avgPct / 100).toFixed(3) +
          ')"></div></div>' +
          '</div>' +
          '</button>'
        );
      })
      .join('');
  }

  async function initLibraryView() {
    document.getElementById('libraryView').classList.remove('hidden');
    document.getElementById('readerView').classList.add('hidden');

    // URL pre-filter support (?topic=...&track=...)
    const params = new URLSearchParams(window.location.search);
    if (params.get('track')) state.track = params.get('track');
    if (params.get('topic')) state.search = params.get('topic');
    if (state.search) {
      const sInput = document.getElementById('searchInput');
      sInput.value = state.search;
      document.getElementById('btnClearSearch').classList.remove('hidden');
    }

    // 0 ms SWR instant paint from localStorage
    try {
      const cachedRaw = localStorage.getItem(CATALOG_CACHE_KEY);
      if (cachedRaw) {
        const cached = JSON.parse(cachedRaw);
        if (cached && Array.isArray(cached.items)) {
          state.items = cached.items;
          renderLibraryCards();
        }
      }
    } catch (_) {}

    // Revalidate in background
    try {
      const fresh = await callApi({ action: 'list' });
      state.items = Array.isArray(fresh.items) ? fresh.items : [];
      try {
        localStorage.setItem(
          CATALOG_CACHE_KEY,
          JSON.stringify({ ts: Date.now(), items: state.items, topicCounts: fresh.topicCounts || {} })
        );
      } catch (_) {}
      renderLibraryCards();
    } catch (err) {
      if (!state.items.length) {
        document.getElementById('catalogSummaryText').textContent =
          'ไม่สามารถเชื่อมต่อเซิร์ฟเวอร์ได้ กรุณาลองรีเฟรชอีกครั้ง';
      }
    }
  }

  // ===========================================================================
  // READER VIEW (?slug=...)
  // ===========================================================================
  function updateReadChecklistButton(slug) {
    const prog = loadProgressMap()[slug] || {};
    const btn = document.getElementById('btnToggleReadComplete');
    const icon = document.getElementById('readCompleteIcon');
    const label = document.getElementById('readCompleteLabel');
    if (prog.completed) {
      btn.classList.add('completed');
      icon.innerHTML = ICON_CHECK_CIRCLE;
      label.textContent = 'อ่านจบแล้ว';
    } else {
      btn.classList.remove('completed');
      icon.innerHTML = ICON_CIRCLE;
      label.textContent = 'ทำเครื่องหมายว่าอ่านจบ';
    }
  }

  async function initReaderView(slug) {
    document.getElementById('libraryView').classList.add('hidden');
    document.getElementById('readerView').classList.remove('hidden');

    const loadingBanner = document.getElementById('readerLoadingBanner');
    const errBox = document.getElementById('readerErrorState');
    const frameWrap = document.getElementById('readerFrameWrap');
    const frame = document.getElementById('infographicFrame');

    loadingBanner.classList.remove('hidden');
    errBox.classList.add('hidden');
    frameWrap.classList.remove('hidden');

    try {
      const res = await callApi({ action: 'get', slug: slug });
      const doc = res.item;
      state.currentDoc = doc;

      document.title = doc.title + ' — PLE-CC Flashcard';
      document.getElementById('readerDocTitle').textContent = doc.title;

      const topTagBadge = document.getElementById('readerTopTagBadge');
      if (topTagBadge) {
        topTagBadge.textContent = TOP_TAG_LABELS[doc.top_tag] || doc.top_tag || 'CC1';
      }

      const trackBadge = document.getElementById('readerTrackBadge');
      trackBadge.textContent = doc.track || 'Clinic';
      trackBadge.setAttribute('data-track', doc.track || 'Clinic');

      // Deep-link button -> Live Quiz Worker (?topic=...&track=...)
      const quizUrl = new URL(QUIZ_APP_URL);
      if (doc.topic) quizUrl.searchParams.set('topic', doc.topic);
      if (doc.track) quizUrl.searchParams.set('track', doc.track);
      document.getElementById('btnPracticeTopic').href = quizUrl.toString();

      // Companion deep-link button -> Local Flashcard index.html (?topic=...&track=...)
      const fcBtn = document.getElementById('btnPracticeFlashcard');
      if (fcBtn) {
        if (doc.topic || doc.track) {
          const fcParams = new URLSearchParams();
          if (doc.topic) fcParams.set('topic', doc.topic);
          if (doc.track) fcParams.set('track', doc.track);
          fcBtn.href = 'index.html?' + fcParams.toString();
          fcBtn.classList.remove('hidden');
        } else {
          fcBtn.classList.add('hidden');
        }
      }

      // Admin Edit button
      if (state.isAdmin) {
        const editBtn = document.getElementById('btnEditInStudio');
        editBtn.href = 'infographic-studio.html?slug=' + encodeURIComponent(doc.slug);
        editBtn.classList.remove('hidden');
      }

      // Record initial visit chapter 01
      const existingProg = loadProgressMap()[doc.slug] || { visitedChapters: [] };
      const visited = new Set(existingProg.visitedChapters || []);
      visited.add('01');
      saveProgressEntry(doc.slug, { visitedChapters: Array.from(visited) });
      updateReadChecklistButton(doc.slug);

      // Render inside sandboxed iframe via srcdoc + Runtime Enhancer
      frame.srcdoc = injectEnhancerIntoSrcdoc(
        String(doc.html_content || ''),
        doc.theme_config || {},
        doc.slug
      );
      frame.onload = function () {
        loadingBanner.classList.add('hidden');
      };
    } catch (err) {
      loadingBanner.classList.add('hidden');
      frameWrap.classList.add('hidden');
      errBox.classList.remove('hidden');
    }
  }

  function bindEvents() {
    // TopTag pills
    document.getElementById('topTagPills').addEventListener('click', function (e) {
      const btn = e.target.closest('[data-top-tag]');
      if (!btn) return;
      state.topTag = btn.getAttribute('data-top-tag') || '';
      document.querySelectorAll('#topTagPills .filter-pill').forEach(function (el) {
        el.classList.toggle('active', el === btn);
      });
      renderLibraryCards();
    });

    // Track pills
    document.getElementById('trackPills').addEventListener('click', function (e) {
      const btn = e.target.closest('[data-track]');
      if (!btn) return;
      state.track = btn.getAttribute('data-track') || '';
      document.querySelectorAll('#trackPills .track-pill').forEach(function (el) {
        el.classList.toggle('active', el === btn);
      });
      renderLibraryCards();
    });

    // Search input
    const searchInput = document.getElementById('searchInput');
    const clearBtn = document.getElementById('btnClearSearch');
    searchInput.addEventListener('input', function () {
      state.search = searchInput.value;
      clearBtn.classList.toggle('hidden', !state.search);
      renderLibraryCards();
    });
    clearBtn.addEventListener('click', function () {
      searchInput.value = '';
      state.search = '';
      clearBtn.classList.add('hidden');
      renderLibraryCards();
    });

    document.getElementById('btnResetFilters').addEventListener('click', function () {
      state.topTag = '';
      state.track = '';
      state.search = '';
      searchInput.value = '';
      clearBtn.classList.add('hidden');
      document.querySelectorAll('#topTagPills .filter-pill').forEach(function (el, i) {
        el.classList.toggle('active', i === 0);
      });
      document.querySelectorAll('#trackPills .track-pill').forEach(function (el, i) {
        el.classList.toggle('active', i === 0);
      });
      renderLibraryCards();
    });

    // Topic group card click -> open slide-out selector drawer
    const cardsGrid = document.getElementById('cardsGrid');
    if (cardsGrid) {
      cardsGrid.addEventListener('click', function (e) {
        const card = e.target.closest('[data-topic-group]');
        if (!card) return;
        const key = card.getAttribute('data-topic-group');
        if (key) openTopicDrawer(key);
      });
    }
    const closeDrawerBtn = document.getElementById('btnCloseTopicDrawer');
    if (closeDrawerBtn) closeDrawerBtn.addEventListener('click', closeTopicDrawer);
    const drawerBackdrop = document.getElementById('topicDrawerBackdrop');
    if (drawerBackdrop) drawerBackdrop.addEventListener('click', closeTopicDrawer);
    document.addEventListener('keydown', function (ev) {
      if (ev.key === 'Escape' && state.activeTopicKey) closeTopicDrawer();
    });

    // Reader controls
    document.getElementById('btnBackToLibrary').addEventListener('click', function () {
      window.location.href = 'infographics.html';
    });

    function postToFrame(payload) {
      const frame = document.getElementById('infographicFrame');
      if (!frame || !frame.contentWindow) return;
      try {
        frame.contentWindow.postMessage(Object.assign({ target: 'rx-infographic-frame' }, payload), '*');
      } catch (_) {}
    }

    function closeMobileDrawer() {
      const body = document.getElementById('readerBody');
      const scrim = document.getElementById('chapterSidebarScrim');
      const toggleBtn = document.getElementById('btnToggleChapterSidebar');
      if (body) body.classList.remove('drawer-open');
      if (scrim) scrim.classList.add('hidden');
      if (toggleBtn && window.innerWidth < 960) toggleBtn.setAttribute('aria-expanded', 'false');
    }

    function renderChapterSidebar() {
      const list = document.getElementById('chapterNavList');
      const sidebar = document.getElementById('chapterSidebar');
      const toggleBtn = document.getElementById('btnToggleChapterSidebar');
      const showAllBtn = document.getElementById('btnShowAllChapters');
      if (!list || !sidebar || !toggleBtn) return;

      if (!state.chapters || state.chapters.length <= 1) {
        sidebar.classList.add('hidden');
        toggleBtn.classList.add('hidden');
        closeMobileDrawer();
        return;
      }

      sidebar.classList.remove('hidden');
      toggleBtn.classList.remove('hidden');
      const slug = state.currentDoc ? state.currentDoc.slug : '';
      const prog = (slug && loadProgressMap()[slug]) || { visitedChapters: [] };
      const visitedSet = new Set(prog.visitedChapters || []);

      list.innerHTML = state.chapters
        .map(function (ch) {
          const isActive = state.activeChapter === ch.num;
          const isVisited = visitedSet.has(ch.num);
          return (
            '<button type="button" role="tab" aria-selected="' +
            (isActive ? 'true' : 'false') +
            '" class="chapter-nav-btn' +
            (isActive ? ' active' : '') +
            (isVisited ? ' visited' : '') +
            '" data-chapter="' +
            escapeHtml(ch.num) +
            '">' +
            '<span class="chapter-num-mono">' +
            escapeHtml(ch.num) +
            '</span>' +
            '<span class="chapter-title-txt">' +
            escapeHtml(ch.title) +
            '</span>' +
            '<span class="chapter-visited-dot" aria-hidden="true"></span>' +
            '</button>'
          );
        })
        .join('');

      if (showAllBtn) {
        showAllBtn.textContent = 'แสดงทั้งหมด (' + state.chapters.length + ' บท)';
        showAllBtn.classList.toggle('active', state.activeChapter === 'all');
      }
    }

    function syncSidebarActiveAndVisited() {
      const slug = state.currentDoc ? state.currentDoc.slug : '';
      const prog = (slug && loadProgressMap()[slug]) || { visitedChapters: [] };
      const visitedSet = new Set(prog.visitedChapters || []);
      document.querySelectorAll('#chapterNavList .chapter-nav-btn').forEach(function (btn) {
        const ch = btn.getAttribute('data-chapter');
        const isActive = ch === state.activeChapter;
        btn.classList.toggle('active', isActive);
        btn.classList.toggle('visited', visitedSet.has(ch));
        btn.setAttribute('aria-selected', isActive ? 'true' : 'false');
      });
      const showAllBtn = document.getElementById('btnShowAllChapters');
      if (showAllBtn) showAllBtn.classList.toggle('active', state.activeChapter === 'all');
    }

    document.getElementById('chapterNavList').addEventListener('click', function (e) {
      const btn = e.target.closest('[data-chapter]');
      if (!btn) return;
      const ch = btn.getAttribute('data-chapter');
      state.activeChapter = ch;
      syncSidebarActiveAndVisited();
      postToFrame({ cmd: 'select-chapter', chapter: ch });
      if (window.innerWidth < 960) closeMobileDrawer();
    });

    document.getElementById('btnShowAllChapters').addEventListener('click', function () {
      state.activeChapter = 'all';
      syncSidebarActiveAndVisited();
      postToFrame({ cmd: 'select-chapter', chapter: 'all' });
      if (window.innerWidth < 960) closeMobileDrawer();
    });

    document.getElementById('btnFontDec').addEventListener('click', function () {
      postToFrame({ cmd: 'adjust-font', delta: -1 });
    });

    document.getElementById('btnFontInc').addEventListener('click', function () {
      postToFrame({ cmd: 'adjust-font', delta: 1 });
    });

    document.getElementById('btnToggleChapterSidebar').addEventListener('click', function () {
      const body = document.getElementById('readerBody');
      const scrim = document.getElementById('chapterSidebarScrim');
      const toggleBtn = document.getElementById('btnToggleChapterSidebar');
      if (!body) return;
      if (window.innerWidth < 960) {
        const open = body.classList.toggle('drawer-open');
        if (scrim) scrim.classList.toggle('hidden', !open);
        toggleBtn.setAttribute('aria-expanded', open ? 'true' : 'false');
      } else {
        const collapsed = body.classList.toggle('sidebar-collapsed');
        toggleBtn.setAttribute('aria-expanded', collapsed ? 'false' : 'true');
      }
    });

    document.getElementById('btnCloseChapterSidebar').addEventListener('click', closeMobileDrawer);
    document.getElementById('chapterSidebarScrim').addEventListener('click', closeMobileDrawer);

    document.getElementById('btnToggleReadComplete').addEventListener('click', function () {
      if (!state.currentDoc) return;
      const slug = state.currentDoc.slug;
      const cur = loadProgressMap()[slug] || {};
      const nextCompleted = !cur.completed;
      saveProgressEntry(slug, { completed: nextCompleted });
      updateReadChecklistButton(slug);
      showToast(nextCompleted ? 'บันทึกว่าอ่านจบเรื่องนี้แล้ว' : 'ยกเลิกเครื่องหมายอ่านจบแล้ว');
    });

    document.getElementById('btnPrintReader').addEventListener('click', function () {
      postToFrame({ cmd: 'print-a4' });
    });

    // =========================================================================
    // INK ANNOTATION TOOLBAR CONTROLLER (Outer Reader Shell)
    // =========================================================================
    const PEN_COLORS = {
      black: '#1C2320', red: '#DC2626', blue: '#2563EB', green: '#16A34A',
      teal: '#0D9488', violet: '#7C3AED', orange: '#EA580C', pink: '#DB2777'
    };
    const HL_COLORS = {
      yellow: '#FACC15', green: '#4ADE80', cyan: '#38BDF8', red: '#F87171',
      violet: '#A78BFA', orange: '#FB923C', pink: '#F472B6', teal: '#2DD4BF'
    };
    const EYE_OPEN_SVG = '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2 12s3-7 10-7 10 7 10 7-3 7-10 7-10-7-10-7Z"/><circle cx="12" cy="12" r="3"/></svg>';
    const EYE_OFF_SVG = '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9.88 9.88a3 3 0 1 0 4.24 4.24"/><path d="M10.73 5.08A10.43 10.43 0 0 1 12 5c7 0 10 7 10 7a13.16 13.16 0 0 1-1.67 2.68"/><path d="M6.61 6.61A13.526 13.526 0 0 0 2 12s3 7 10 7a9.74 9.74 0 0 0 5.39-1.61"/><line x1="2" x2="22" y1="2" y2="22"/></svg>';

    const inkState = {
      toolbarOpen: false,
      tool: 'pen',
      lastDrawTool: 'pen',
      color: 'black',
      highlightColor: 'yellow',
      penSize: 3,
      highlightSize: 18,
      eraserSize: 18,
      visible: true,
      canUndo: false,
      canRedo: false,
      chapterHasStrokes: false,
      anyHasStrokes: false
    };

    const btnToggleInk = document.getElementById('btnToggleInkToolbar');
    const inkToolbar = document.getElementById('infoInkToolbar');
    const inkPaletteBtn = document.getElementById('inkPaletteButton');
    const inkPalette = document.getElementById('inkPalette');
    const inkSlider = document.getElementById('inkSizeSlider');
    const inkValLbl = document.getElementById('inkSizeValueLabel');
    const inkDot = document.getElementById('inkSizePreviewDot');
    const inkUndoBtn = document.getElementById('btnInkUndo');
    const inkRedoBtn = document.getElementById('btnInkRedo');
    const inkVisBtn = document.getElementById('btnInkVisibility');
    const inkHasDot = document.getElementById('inkHasDot');
    const inkResetMenu = document.getElementById('inkResetMenu');

    function closeInkPalette() {
      if (!inkPalette || !inkPaletteBtn) return;
      inkPalette.classList.remove('is-open');
      inkPaletteBtn.setAttribute('aria-expanded', 'false');
    }

    function positionInkPalette() {
      if (!inkPalette || !inkPaletteBtn || !inkPalette.classList.contains('is-open')) return;
      const rect = inkPaletteBtn.getBoundingClientRect();
      const pw = inkPalette.offsetWidth || 196;
      const ph = inkPalette.offsetHeight || 108;
      const left = Math.max(8, Math.min(rect.left + rect.width / 2 - pw / 2, window.innerWidth - pw - 8));
      const top = rect.bottom + ph + 10 > window.innerHeight ? Math.max(8, rect.top - ph - 8) : rect.bottom + 8;
      inkPalette.style.left = Math.round(left) + 'px';
      inkPalette.style.top = Math.round(top) + 'px';
    }

    function syncInkConfigToFrame() {
      postToFrame({
        cmd: 'ink-config',
        config: {
          toolbarOpen: inkState.toolbarOpen,
          tool: inkState.tool,
          lastDrawTool: inkState.lastDrawTool,
          color: inkState.color,
          highlightColor: inkState.highlightColor,
          penSize: inkState.penSize,
          highlightSize: inkState.highlightSize,
          eraserSize: inkState.eraserSize,
          visible: inkState.visible
        }
      });
    }

    function renderInkToolbarUI() {
      if (btnToggleInk) {
        btnToggleInk.classList.toggle('active', inkState.toolbarOpen);
        btnToggleInk.setAttribute('aria-pressed', inkState.toolbarOpen ? 'true' : 'false');
      }
      if (inkToolbar) inkToolbar.classList.toggle('show', inkState.toolbarOpen);
      if (inkHasDot) inkHasDot.classList.toggle('hidden', !inkState.anyHasStrokes);
      if (!inkState.toolbarOpen) closeInkPalette();

      const toolMap = {
        hand: 'inkToolHand',
        pen: 'inkToolPen',
        highlighter: 'inkToolHighlighter',
        eraser: 'inkToolEraser'
      };
      Object.keys(toolMap).forEach(function (k) {
        const el = document.getElementById(toolMap[k]);
        if (el) el.classList.toggle('active', inkState.tool === k);
      });

      const isHl = inkState.tool === 'highlighter' || (inkState.tool === 'hand' && inkState.lastDrawTool === 'highlighter');
      const isEr = inkState.tool === 'eraser';
      const activeKey = isHl ? inkState.highlightColor : inkState.color;
      const activeHex = isHl ? (HL_COLORS[activeKey] || HL_COLORS.yellow) : (PEN_COLORS[activeKey] || PEN_COLORS.black);

      if (inkPaletteBtn && inkPaletteBtn.firstElementChild) {
        inkPaletteBtn.firstElementChild.style.background = activeHex;
      }
      if (inkPalette) {
        if (inkPalette.parentElement !== document.body) document.body.appendChild(inkPalette);
        const map = isHl ? HL_COLORS : PEN_COLORS;
        inkPalette.innerHTML = Object.keys(map).map(function (c) {
          return '<button type="button" data-ink-color="' + c + '" title="' + c + '" aria-label="' + c + '" aria-pressed="' + (c === activeKey ? 'true' : 'false') + '" style="background:' + map[c] + '"></button>';
        }).join('');
      }

      const curVal = isEr ? inkState.eraserSize : (isHl ? inkState.highlightSize : inkState.penSize);
      if (inkSlider) {
        inkSlider.min = isEr ? '8' : (isHl ? '10' : '1.5');
        inkSlider.max = isEr ? '44' : (isHl ? '36' : '10');
        inkSlider.step = isEr ? '2' : (isHl ? '2' : '0.5');
        inkSlider.value = String(curVal);
      }
      if (inkValLbl) inkValLbl.textContent = curVal + 'px';
      if (inkDot) {
        if (isEr) {
          const erVis = Math.min(18, Math.max(8, Math.round(curVal * 0.45)));
          inkDot.style.width = erVis + 'px';
          inkDot.style.height = erVis + 'px';
          inkDot.style.borderRadius = '50%';
          inkDot.style.background = 'transparent';
          inkDot.style.border = '1.5px solid #DC2626';
          inkDot.style.opacity = '1';
        } else if (isHl) {
          const hlVis = Math.min(16, Math.max(8, Math.round(curVal * 0.55)));
          inkDot.style.width = '16px';
          inkDot.style.height = hlVis + 'px';
          inkDot.style.borderRadius = '3px';
          inkDot.style.background = activeHex;
          inkDot.style.border = 'none';
          inkDot.style.opacity = '0.72';
        } else {
          const penVis = Math.min(14, Math.max(3, Math.round(curVal * 1.4)));
          inkDot.style.width = penVis + 'px';
          inkDot.style.height = penVis + 'px';
          inkDot.style.borderRadius = '50%';
          inkDot.style.background = activeHex;
          inkDot.style.border = 'none';
          inkDot.style.opacity = '1';
        }
      }

      const presets = isEr ? { S: 12, M: 20, L: 34 } : (isHl ? { S: 12, M: 18, L: 28 } : { S: 2, M: 3, L: 6 });
      ['S', 'M', 'L'].forEach(function (p) {
        const el = document.getElementById('inkSizePreset' + p);
        if (el) el.classList.toggle('active', Math.abs(curVal - presets[p]) < 0.3);
      });

      if (inkUndoBtn) inkUndoBtn.disabled = !inkState.canUndo;
      if (inkRedoBtn) inkRedoBtn.disabled = !inkState.canRedo;
      if (inkVisBtn) {
        inkVisBtn.innerHTML = inkState.visible ? EYE_OPEN_SVG : EYE_OFF_SVG;
        inkVisBtn.classList.toggle('active', !inkState.visible);
      }
    }

    if (btnToggleInk) {
      btnToggleInk.addEventListener('click', function () {
        inkState.toolbarOpen = !inkState.toolbarOpen;
        if (inkState.toolbarOpen && inkState.tool === 'hand') {
          inkState.tool = inkState.lastDrawTool || 'pen';
        }
        if (inkState.toolbarOpen && !inkState.visible) inkState.visible = true;
        renderInkToolbarUI();
        syncInkConfigToFrame();
      });
    }

    ['hand', 'pen', 'highlighter', 'eraser'].forEach(function (t) {
      const id = 'inkTool' + t.charAt(0).toUpperCase() + t.slice(1);
      const btn = document.getElementById(id);
      if (btn) {
        btn.addEventListener('click', function () {
          inkState.tool = t;
          if (t === 'pen' || t === 'highlighter') inkState.lastDrawTool = t;
          if (t !== 'hand' && !inkState.visible) inkState.visible = true;
          renderInkToolbarUI();
          syncInkConfigToFrame();
        });
      }
    });

    if (inkPaletteBtn && inkPalette) {
      inkPaletteBtn.addEventListener('click', function (ev) {
        ev.preventDefault();
        ev.stopPropagation();
        const open = inkPalette.classList.toggle('is-open');
        inkPaletteBtn.setAttribute('aria-expanded', open ? 'true' : 'false');
        if (open) positionInkPalette();
      });
      inkPalette.addEventListener('click', function (ev) {
        const sw = ev.target.closest('[data-ink-color]');
        if (!sw) return;
        const c = sw.getAttribute('data-ink-color');
        const isHl = inkState.tool === 'highlighter' || (inkState.tool === 'hand' && inkState.lastDrawTool === 'highlighter');
        if (isHl) {
          inkState.highlightColor = c;
          inkState.tool = 'highlighter';
          inkState.lastDrawTool = 'highlighter';
        } else {
          inkState.color = c;
          inkState.tool = 'pen';
          inkState.lastDrawTool = 'pen';
        }
        if (!inkState.visible) inkState.visible = true;
        closeInkPalette();
        renderInkToolbarUI();
        syncInkConfigToFrame();
      });
      document.addEventListener('pointerdown', function (ev) {
        if (inkPalette.classList.contains('is-open') && !inkPalette.contains(ev.target) && !inkPaletteBtn.contains(ev.target)) {
          closeInkPalette();
        }
        if (inkResetMenu && inkResetMenu.open && !inkResetMenu.contains(ev.target)) {
          inkResetMenu.open = false;
        }
      });
      document.addEventListener('keydown', function (ev) {
        if (ev.key === 'Escape' && inkPalette.classList.contains('is-open')) closeInkPalette();
      });
      window.addEventListener('resize', positionInkPalette, { passive: true });
    }

    document.querySelectorAll('[data-ink-preset]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        const p = btn.getAttribute('data-ink-preset');
        const isEr = inkState.tool === 'eraser';
        const isHl = inkState.tool === 'highlighter' || (inkState.tool === 'hand' && inkState.lastDrawTool === 'highlighter');
        const map = isEr ? { S: 12, M: 20, L: 34 } : (isHl ? { S: 12, M: 18, L: 28 } : { S: 2, M: 3, L: 6 });
        if (!map[p]) return;
        if (isEr) inkState.eraserSize = map[p];
        else if (isHl) inkState.highlightSize = map[p];
        else inkState.penSize = map[p];
        renderInkToolbarUI();
        syncInkConfigToFrame();
      });
    });

    if (inkSlider) {
      inkSlider.addEventListener('input', function () {
        const v = parseFloat(inkSlider.value);
        if (isNaN(v)) return;
        if (inkState.tool === 'eraser') inkState.eraserSize = v;
        else if (inkState.tool === 'highlighter' || (inkState.tool === 'hand' && inkState.lastDrawTool === 'highlighter')) inkState.highlightSize = v;
        else inkState.penSize = v;
        renderInkToolbarUI();
        syncInkConfigToFrame();
      });
    }

    if (inkUndoBtn) inkUndoBtn.addEventListener('click', function () { postToFrame({ cmd: 'ink-undo' }); });
    if (inkRedoBtn) inkRedoBtn.addEventListener('click', function () { postToFrame({ cmd: 'ink-redo' }); });
    if (inkVisBtn) {
      inkVisBtn.addEventListener('click', function () {
        inkState.visible = !inkState.visible;
        renderInkToolbarUI();
        syncInkConfigToFrame();
      });
    }
    const clearChBtn = document.getElementById('btnInkClearChapter');
    if (clearChBtn) {
      clearChBtn.addEventListener('click', function () {
        if (inkResetMenu) inkResetMenu.open = false;
        if (confirm('ต้องการล้างรอยโน้ตเฉพาะบทนี้ใช่ไหม?')) postToFrame({ cmd: 'ink-clear-chapter' });
      });
    }
    const clearAllBtn = document.getElementById('btnInkClearAll');
    if (clearAllBtn) {
      clearAllBtn.addEventListener('click', function () {
        if (inkResetMenu) inkResetMenu.open = false;
        if (confirm('ต้องการล้างรอยโน้ตทุกบทในเรื่องนี้ใช่ไหม?')) postToFrame({ cmd: 'ink-clear-all' });
      });
    }

    renderInkToolbarUI();

    // Receive chapter discovery & progress from iframe bridge
    window.addEventListener('message', function (ev) {
      const d = ev.data || {};
      if (d.source !== 'rx-infographic-frame' || !state.currentDoc) return;
      if (d.type === 'chapters-discovered' && d.detail) {
        state.chapters = Array.isArray(d.detail.chapters) ? d.detail.chapters : [];
        state.activeChapter = d.detail.activeChapter || (state.chapters[0] && state.chapters[0].num) || '01';
        const fontRow = document.getElementById('chapterFontRow');
        if (fontRow) fontRow.classList.toggle('hidden', !d.detail.hasFontControl);
        renderChapterSidebar();
        const toggleBtn = document.getElementById('btnToggleChapterSidebar');
        if (toggleBtn) {
          toggleBtn.setAttribute('aria-expanded', window.innerWidth >= 960 ? 'true' : 'false');
        }
      } else if (d.type === 'chapter-selected' && d.detail && d.detail.chapter) {
        const ch = String(d.detail.chapter);
        state.activeChapter = ch;
        const slug = state.currentDoc.slug;
        const cur = loadProgressMap()[slug] || { visitedChapters: [] };
        const set = new Set(cur.visitedChapters || []);
        if (ch === 'all') {
          for (let i = 1; i <= (state.chapters.length || state.currentDoc.chapter_count || 1); i++) {
            set.add(String(i).padStart(2, '0'));
          }
        } else {
          set.add(ch);
        }
        saveProgressEntry(slug, { visitedChapters: Array.from(set) });
        syncSidebarActiveAndVisited();
      } else if (d.type === 'ink-state' && d.detail) {
        inkState.canUndo = Boolean(d.detail.canUndo);
        inkState.canRedo = Boolean(d.detail.canRedo);
        inkState.chapterHasStrokes = Boolean(d.detail.chapterHasStrokes);
        inkState.anyHasStrokes = Boolean(d.detail.anyHasStrokes);
        renderInkToolbarUI();
      } else if (d.type === 'ready') {
        syncInkConfigToFrame();
      }
    });
  }

  function init() {
    const admin = getAdminSession();
    let isFlashcardAdmin = false;
    try { isFlashcardAdmin = localStorage.getItem(FLASHCARD_ADMIN_FLAG_KEY) === '1'; } catch (_) {}
    state.isAdmin = Boolean(admin) || isFlashcardAdmin;
    if (state.isAdmin) {
      document.getElementById('btnAdminStudioTop').classList.remove('hidden');
    }

    bindEvents();

    const params = new URLSearchParams(window.location.search);
    const slug = (params.get('slug') || '').trim().toLowerCase();
    if (slug) {
      initReaderView(slug);
    } else {
      initLibraryView();
    }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
