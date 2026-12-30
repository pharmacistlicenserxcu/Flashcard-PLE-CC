(function () {
  'use strict';

  const SUPABASE_URL = 'https://vaeobhcaqhzjedlqcidy.supabase.co';
  const SUPABASE_ANON_KEY = 'sb_publishable_ink1y0gIqA5Dp52Yr73O1w_mZobP3iR';
  const API_ENDPOINT = SUPABASE_URL + '/functions/v1/infographic-api';
  const ADMIN_STORAGE_KEY = 'ple_pokemon_cloud_login_v1';
  const CATALOG_CACHE_KEY = 'ple_infographic_catalog_swr_v1';
  const QUIZ_CLOUD_GAS_URL = 'https://script.google.com/macros/s/AKfycby14F6sdMW67mOv2D6EzRW3NMP6rVnzUHKWjwr_8i10y3NWTOrQPvqmmy6p9LIITNrM/exec';
  const ALLOWED_ADMINS = ['admin', 'maxnum'];

  const STARTER_HTML_TEMPLATE = `<!DOCTYPE html>
<html lang="th">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>Clinical Reference — RxCU StudyHub</title>
  <link href="https://fonts.googleapis.com/css2?family=K2D:wght@300;400;500;600;700;800&display=swap" rel="stylesheet">
  <script src="https://cdn.tailwindcss.com"><\/script>
  <style>
    :root { --base-font-size: 14.5px; }
    html { font-size: var(--base-font-size); }
    body { font-family: 'K2D', sans-serif; background: #F8FAFC; color: #0F172A; line-height: 1.75; margin: 0; }
    .editorial-page { max-width: 920px; margin: 1.75rem auto; background: #FFFFFF; border: 1px solid #CBD5E1; padding: 2.25rem 2.5rem; }
    .chapter-num { font-size: 3rem; font-weight: 800; line-height: 1; color: #0F766E; }
    .section-heading { font-size: 1.05rem; font-weight: 700; border-bottom: 1.5px solid #0F172A; padding-bottom: 0.35rem; margin: 1.8rem 0 1rem; display: flex; justify-content: space-between; }
    .section-tag { font-size: 0.72rem; font-weight: 700; color: #0F766E; letter-spacing: 0.08em; text-transform: uppercase; }
    .med-table { width: 100%; border-collapse: collapse; font-size: 0.92rem; }
    .med-table thead th { text-align: left; font-weight: 700; border-top: 1.5px solid #0F172A; border-bottom: 1.5px solid #0F172A; padding: 0.6rem 0.55rem; background: #F8FAFC; }
    .med-table tbody td { padding: 0.6rem 0.55rem; border-bottom: 1px solid #E2E8F0; vertical-align: top; }
    .callout-teal { border-left: 3px solid #0F766E; padding: 0.8rem 1.1rem; background: #F8FAFC; border-top: 1px solid #E2E8F0; border-right: 1px solid #E2E8F0; border-bottom: 1px solid #E2E8F0; }
    .callout-amber { border-left: 3px solid #B45309; padding: 0.8rem 1.1rem; background: #F8FAFC; border-top: 1px solid #E2E8F0; border-right: 1px solid #E2E8F0; border-bottom: 1px solid #E2E8F0; }
    .callout-crimson { border-left: 3px solid #BE123C; padding: 0.8rem 1.1rem; background: #F8FAFC; border-top: 1px solid #E2E8F0; border-right: 1px solid #E2E8F0; border-bottom: 1px solid #E2E8F0; }
    @media print {
      @page { size: A4 portrait; margin: 12mm 11mm; }
      body { background: #FFF !important; -webkit-print-color-adjust: exact !important; print-color-adjust: exact !important; }
      .editorial-page { max-width: 100% !important; margin: 0 !important; padding: 0 !important; border: none !important; }
      .no-print { display: none !important; }
    }
  </style>
</head>
<body>
  <article id="chapter-01" class="editorial-page">
    <div class="flex items-end justify-between gap-4 pb-4 border-b-2 border-slate-900">
      <div class="flex items-start gap-4">
        <div class="chapter-num">01</div>
        <div>
          <p class="text-xs font-bold uppercase tracking-widest text-teal-700">CLINICAL REFERENCE • PLE-CC1 &amp; CC2</p>
          <h1 class="text-2xl font-extrabold text-slate-900 mt-0.5">หัวข้อสรุปทางคลินิก</h1>
        </div>
      </div>
    </div>
    <h2 class="section-heading"><span>1.1 สาระสำคัญทางคลินิก</span><span class="section-tag">KEY CONCEPTS</span></h2>
    <div class="callout-teal text-sm">วางเนื้อหา หรือใช้ปุ่มลัดด้านบนเพื่อแทรกตารางเปรียบเทียบยา, Active Recall, Decision Tree และรูปภาพ</div>
  </article>
</body>
</html>`;

  const studioState = {
    admin: null,
    docsList: [],
    currentId: '',
    currentStatus: 'draft',
    revisions: [],
    media: [],
    slugManuallyEdited: false,
    previewTimer: null,
  };

  function escapeHtml(value) {
    return String(value == null ? '' : value)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function slugify(text) {
    return String(text || '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/-{2,}/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 100);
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

  function showToast(msg, isError) {
    const el = document.getElementById('studioToast');
    if (!el) return;
    el.textContent = msg;
    el.classList.toggle('is-error', Boolean(isError));
    el.classList.remove('hidden');
    clearTimeout(showToast._t);
    showToast._t = setTimeout(function () {
      el.classList.add('hidden');
    }, 3200);
  }

  async function deriveCloudVerifier(username, password) {
    const encoder = new TextEncoder();
    const key = await crypto.subtle.importKey('raw', encoder.encode(password), 'PBKDF2', false, ['deriveBits']);
    const bits = await crypto.subtle.deriveBits(
      {
        name: 'PBKDF2',
        hash: 'SHA-256',
        salt: encoder.encode('ple-cc-pokemon-cloud-v1:' + username),
        iterations: 600000,
      },
      key,
      256
    );
    return Array.from(new Uint8Array(bits), function (n) {
      return n.toString(16).padStart(2, '0');
    }).join('');
  }

  async function handleStudioAdminSignIn(e) {
    e.preventDefault();
    const errEl = document.getElementById('studioAdminError');
    const btn = document.getElementById('btnStudioAdminLogin');
    const username = String(document.getElementById('studioAdminUser').value || '').trim().toLowerCase();
    const password = String(document.getElementById('studioAdminPass').value || '');

    errEl.classList.add('hidden');
    if (!ALLOWED_ADMINS.includes(username)) {
      errEl.textContent = 'อนุญาตเฉพาะบัญชี admin หรือ maxnum เท่านั้น';
      errEl.classList.remove('hidden');
      return;
    }
    if (!password) {
      errEl.textContent = 'กรุณากรอกรหัสผ่าน Cloud';
      errEl.classList.remove('hidden');
      return;
    }
    if (!window.crypto || !window.crypto.subtle) {
      errEl.textContent = 'เบราว์เซอร์ไม่รองรับการเข้ารหัส (ต้องเปิดผ่าน HTTPS หรือ localhost)';
      errEl.classList.remove('hidden');
      return;
    }

    btn.disabled = true;
    btn.textContent = 'กำลังตรวจสอบสิทธิ์...';
    try {
      const verifier = await deriveCloudVerifier(username, password);
      const res = await fetch(QUIZ_CLOUD_GAS_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'text/plain;charset=UTF-8' },
        credentials: 'omit',
        cache: 'no-store',
        body: JSON.stringify({
          action: 'pokemonCloudSignIn',
          username: username,
          verifier: verifier,
          legacyProfileLink: false,
        }),
      });
      const data = await res.json().catch(function () { return null; });
      if (!res.ok || !data || !data.ok || !data.token) {
        errEl.textContent = 'เข้าสู่ระบบไม่สำเร็จ กรุณาตรวจสอบชื่อผู้ใช้และรหัสผ่าน';
        errEl.classList.remove('hidden');
        return;
      }
      const entry = JSON.stringify({
        username: username,
        token: data.token,
        owner: data.owner,
        expires: data.expires,
        isAdmin: true,
      });
      try { localStorage.setItem(ADMIN_STORAGE_KEY, entry); } catch (_) {}
      try { localStorage.setItem('fc_admin_flag_v1', '1'); } catch (_) {}
      document.getElementById('studioAdminPass').value = '';
      await initStudio();
    } catch (_) {
      errEl.textContent = 'เชื่อมต่อระบบยืนยันตัวตนไม่สำเร็จ กรุณาลองอีกครั้ง';
      errEl.classList.remove('hidden');
    } finally {
      btn.disabled = false;
      btn.textContent = 'เข้าสู่ระบบ Studio';
    }
  }

  async function callAdminApi(action, payload) {
    const body = Object.assign({}, payload || {}, {
      action: action,
      auth: {
        username: studioState.admin.username,
        token: studioState.admin.token,
      },
    });
    const res = await fetch(API_ENDPOINT, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        apikey: SUPABASE_ANON_KEY,
      },
      body: JSON.stringify(body),
    });
    const data = await res.json().catch(function () {
      return { success: false, error: 'INVALID_SERVER_RESPONSE' };
    });
    if (!res.ok || !data.success) {
      throw new Error(data.error || 'REQUEST_FAILED');
    }
    return data;
  }

  // Exact same Runtime Enhancer as Student Reader for 100% live parity
  function buildPreviewSrcdoc(rawHtml) {
    const accent = document.getElementById('themePreset').value;
    const font = document.getElementById('themeFont').value;
    const cssOverrides = [];
    if (font) {
      cssOverrides.push("body { font-family: '" + font.replace(/[^a-zA-Z0-9\s-]/g, '') + "', sans-serif !important; }");
    }
    if (accent && /^#[0-9a-fA-F]{3,8}$/.test(accent)) {
      cssOverrides.push(
        '.chapter-num, .section-tag, .sub-heading, .text-tealclin { color: ' + accent + ' !important; }' +
        '.callout-teal { border-left-color: ' + accent + ' !important; }'
      );
    }

    const runtime = `
<style id="rx-studio-runtime-css">
  ${cssOverrides.join('\n')}
  .editorial-page img, figure img { cursor: zoom-in; }
  .rx-recall-mask { background:#0F172A; color:transparent; border-radius:3px; padding:0 5px; cursor:pointer; user-select:none; }
  .rx-recall-mask.revealed { background:#CCFBF1; color:#0F766E; user-select:auto; font-weight:700; }
  .rx-widget-card { border:1px solid #CBD5E1; background:#FFF; padding:1rem 1.15rem; margin:1rem 0; }
  .rx-dt-btn { padding:0.38rem 0.75rem; font-size:0.84rem; font-weight:600; border:1px solid #CBD5E1; background:#F8FAFC; cursor:pointer; }
  .rx-dt-btn.active { background:#0F766E; border-color:#0F766E; color:#FFF; }
  .rx-flip-card { border:1px solid #CBD5E1; background:#F8FAFC; padding:1rem 1.15rem; margin:0.85rem 0; cursor:pointer; }
  .rx-flip-card .rx-flip-a { display:none; margin-top:0.65rem; padding-top:0.65rem; border-top:1px dashed #CBD5E1; color:#0F766E; font-weight:600; }
  .rx-flip-card.flipped .rx-flip-a { display:block; }
  #rx-lightbox-overlay { position:fixed; inset:0; background:rgba(15,23,42,0.92); z-index:99999; display:none; flex-direction:column; align-items:center; justify-content:center; padding:1rem; }
  #rx-lightbox-overlay.open { display:flex; }
  #rx-lightbox-img { max-width:92vw; max-height:80vh; object-fit:contain; }
  #rx-lightbox-caption { color:#E2E8F0; font-size:0.85rem; margin-top:0.6rem; }
</style>
<script>
(function(){
  if (window.__RX_RUNTIME_ENHANCED__) return;
  window.__RX_RUNTIME_ENHANCED__ = true;
  var ov = document.createElement('div');
  ov.id = 'rx-lightbox-overlay';
  ov.innerHTML = '<img id="rx-lightbox-img" alt=""><div id="rx-lightbox-caption"></div>';
  document.body.appendChild(ov);
  var lbImg = ov.querySelector('#rx-lightbox-img');
  var lbCap = ov.querySelector('#rx-lightbox-caption');
  ov.addEventListener('click', function(){ ov.classList.remove('open'); });
  document.addEventListener('keydown', function(e){ if(e.key==='Escape') ov.classList.remove('open'); });
  document.addEventListener('click', function(e){
    var img = e.target.closest && e.target.closest('img');
    if (img && img.id !== 'rx-lightbox-img') {
      lbImg.src = img.currentSrc || img.src;
      var fig = img.closest('figure');
      lbCap.textContent = (fig && fig.querySelector('figcaption') ? fig.querySelector('figcaption').textContent : img.alt) || '';
      ov.classList.add('open');
      return;
    }
    var rec = e.target.closest && e.target.closest('[data-rx-widget="recall-mask"], .rx-recall-mask');
    if (rec && !rec.hasAttribute('onclick')) { rec.classList.toggle('revealed'); return; }
    var flip = e.target.closest && e.target.closest('[data-rx-widget="flip-card"]');
    if (flip) { flip.classList.toggle('flipped'); return; }
    var dt = e.target.closest && e.target.closest('[data-rx-branch]');
    if (dt) {
      var tree = dt.closest('[data-rx-widget="decision-tree"]');
      if (tree) {
        var key = dt.getAttribute('data-rx-branch');
        tree.querySelectorAll('[data-rx-branch]').forEach(function(b){ b.classList.toggle('active', b === dt); });
        tree.querySelectorAll('[data-rx-panel]').forEach(function(p){ p.style.display = p.getAttribute('data-rx-panel') === key ? 'block' : 'none'; });
      }
    }
  });
  document.addEventListener('input', function(e){
    var calc = e.target.closest && e.target.closest('[data-rx-widget="mini-calc"]');
    if (!calc) return;
    var out = calc.querySelector('[data-rx-output]');
    var age = parseFloat((calc.querySelector('[name="age"]')||{}).value);
    var wt = parseFloat((calc.querySelector('[name="weight"]')||{}).value);
    var scr = parseFloat((calc.querySelector('[name="scr"]')||{}).value);
    var sex = ((calc.querySelector('[name="sex"]')||{}).value) || 'M';
    if (out) out.textContent = (age>0 && wt>0 && scr>0) ? (((140-age)*wt)/(72*scr)*(sex==='F'?0.85:1)).toFixed(1) + ' mL/min' : '—';
  });
})();
<\/script>`;

    if (/<\/body\s*>/i.test(rawHtml)) {
      return rawHtml.replace(/<\/body\s*>/i, runtime + '\n</body>');
    }
    return rawHtml + '\n' + runtime;
  }

  function updateEditorStatsAndPreview(immediate) {
    const editor = document.getElementById('htmlCodeEditor');
    const html = editor.value;
    const lines = html.split('\n').length;
    const kb = (new Blob([html]).size / 1024).toFixed(1);
    const chMatches = html.match(/\bid\s*=\s*["']chapter-[a-zA-Z0-9_-]+["']/gi) || [];
    const edMatches = html.match(/class\s*=\s*["'][^"']*\beditorial-page\b[^"']*["']/gi) || [];
    const chapters = Math.max(1, chMatches.length, edMatches.length);

    document.getElementById('editorStats').textContent =
      'บรรทัด: ' + lines + ' | ขนาด: ' + kb + ' KB | ตรวจพบบทเรียน: ' + chapters + ' บท';

    clearTimeout(studioState.previewTimer);
    studioState.previewTimer = setTimeout(
      function () {
        document.getElementById('livePreviewFrame').srcdoc = buildPreviewSrcdoc(html);
      },
      immediate ? 0 : 350
    );
  }

  function insertAtCursor(snippet, wrapSelectionPrefix, wrapSelectionSuffix) {
    const ta = document.getElementById('htmlCodeEditor');
    const start = ta.selectionStart || 0;
    const end = ta.selectionEnd || 0;
    const selected = ta.value.slice(start, end);

    let replacement = snippet;
    if (wrapSelectionPrefix && wrapSelectionSuffix) {
      replacement = wrapSelectionPrefix + (selected || 'ข้อความที่ต้องการปิดซ่อน') + wrapSelectionSuffix;
    }

    ta.setRangeText(replacement, start, end, 'end');
    ta.focus();
    updateEditorStatsAndPreview(false);
  }

  function handleSnippetButton(type) {
    if (type === 'recall') {
      insertAtCursor(
        '',
        '<span class="drug-fullname rx-recall-mask" data-rx-widget="recall-mask" onclick="this.classList.toggle(\'revealed\')">',
        '</span>'
      );
      return;
    }

    const snippets = {
      'decision-tree': `\n<div class="rx-widget-card" data-rx-widget="decision-tree">
  <div class="text-xs font-bold uppercase tracking-wider text-teal-700 mb-2">Clinical Decision Switcher</div>
  <div class="flex flex-wrap gap-2 mb-3">
    <button type="button" class="rx-dt-btn active" data-rx-branch="opt1">CrCl ≥ 60 mL/min</button>
    <button type="button" class="rx-dt-btn" data-rx-branch="opt2">CrCl 30–59 mL/min</button>
    <button type="button" class="rx-dt-btn" data-rx-branch="opt3">CrCl &lt; 30 mL/min</button>
  </div>
  <div data-rx-panel="opt1" class="text-sm"><strong>แนวทางที่ 1:</strong> ใช้สูตรมาตรฐาน TDF + 3TC + DTG ได้ตามปกติ</div>
  <div data-rx-panel="opt2" style="display:none" class="text-sm"><strong>แนวทางที่ 2:</strong> หลีกเลี่ยง TDF → เปลี่ยนเป็น TAF หรือ ABC (ตรวจ HLA-B*5701 ก่อน)</div>
  <div data-rx-panel="opt3" style="display:none" class="text-sm"><strong>แนวทางที่ 3:</strong> ใช้ ABC + 3TC (ปรับขนาดตามไต) + DTG</div>
</div>\n`,
      'flip-card': `\n<div class="rx-flip-card" data-rx-widget="flip-card">
  <div class="rx-flip-q text-sm font-bold">คำถามทบทวน: ยาต้านไวรัสตัวใดต้องตรวจยีน HLA-B*5701 ก่อนเริ่มยาทุกราย? (คลิกเพื่อดูเฉลย)</div>
  <div class="rx-flip-a text-sm">เฉลย: Abacavir (ABC) — เพื่อป้องกัน Fatal Hypersensitivity Reaction และห้าม Re-challenge เด็ดขาด</div>
</div>\n`,
      'med-table': `\n<div class="overflow-x-auto my-4">
  <table class="med-table">
    <thead>
      <tr>
        <th class="w-[22%]">ชื่อยา</th>
        <th class="w-[38%]">กลไกการออกฤทธิ์</th>
        <th class="w-[40%]">ADR สำคัญ &amp; ข้อควรระวัง</th>
      </tr>
    </thead>
    <tbody>
      <tr>
        <td class="font-bold text-teal-700">ตัวอย่างยา A</td>
        <td>อธิบายกลไกหลัก</td>
        <td>จุดเน้นออกสอบ PLE-CC</td>
      </tr>
    </tbody>
  </table>
</div>\n`,
      'callout-teal': `\n<div class="callout-teal my-3 text-sm">
  <div class="text-xs font-bold uppercase tracking-wider text-teal-700 mb-1">Clinical Pearl</div>
  <p>สรุปหลักการสำคัญทางคลินิกที่ต้องจำ...</p>
</div>\n`,
      'callout-amber': `\n<div class="callout-amber my-3 text-sm">
  <div class="text-xs font-bold uppercase tracking-wider text-amber-700 mb-1">Caution / DDI</div>
  <p>ข้อควรระวังหรืออันตรกิริยาระหว่างยา...</p>
</div>\n`,
      'callout-crimson': `\n<div class="callout-crimson my-3 text-sm">
  <div class="text-xs font-bold uppercase tracking-wider text-rose-700 mb-1">Contraindication / Exam Trap</div>
  <p>ข้อห้ามใช้เด็ดขาดและกับดักข้อสอบที่พบบ่อย...</p>
</div>\n`,
      'mini-calc': `\n<div class="rx-widget-card no-print" data-rx-widget="mini-calc" data-rx-formula="crcl">
  <div class="text-xs font-bold uppercase tracking-wider text-teal-700 mb-2">Cockcroft-Gault CrCl Mini Calculator</div>
  <div class="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
    <label>เพศ <select name="sex" class="w-full border p-1"><option value="M">ชาย</option><option value="F">หญิง (×0.85)</option></select></label>
    <label>อายุ (ปี) <input type="number" name="age" placeholder="55" class="w-full border p-1"></label>
    <label>น้ำหนัก (kg) <input type="number" name="weight" placeholder="60" class="w-full border p-1"></label>
    <label>SCr (mg/dL) <input type="number" step="0.1" name="scr" placeholder="1.2" class="w-full border p-1"></label>
  </div>
  <div class="mt-2 text-sm">ค่าการทำงานของไตประมาณการ: <strong data-rx-output class="text-teal-700">—</strong></div>
</div>\n`,
      'new-chapter': `\n<article id="chapter-02" class="editorial-page">
  <div class="flex items-end justify-between gap-4 pb-4 border-b-2 border-slate-900">
    <div class="flex items-start gap-4">
      <div class="chapter-num">02</div>
      <div>
        <p class="text-xs font-bold uppercase tracking-widest text-teal-700">CLINICAL REFERENCE</p>
        <h2 class="text-2xl font-extrabold text-slate-900 mt-0.5">ชื่อบทเรียนใหม่</h2>
      </div>
    </div>
  </div>
  <h3 class="section-heading"><span>2.1 หัวข้อย่อย</span><span class="section-tag">OVERVIEW</span></h3>
  <p class="text-sm">เนื้อหาบทเรียน...</p>
</article>\n`,
    };

    if (snippets[type]) {
      insertAtCursor(snippets[type]);
    }
  }

  // ===========================================================================
  // CLIENT-SIDE WEBP COMPRESSION + SUPABASE STORAGE UPLOAD
  // ===========================================================================
  function fileToBase64(blob) {
    return new Promise(function (resolve, reject) {
      const reader = new FileReader();
      reader.onload = function () {
        const result = String(reader.result || '');
        resolve(result.split(',')[1] || '');
      };
      reader.onerror = reject;
      reader.readAsDataURL(blob);
    });
  }

  async function compressImageToWebP(file) {
    if (file.type === 'image/svg+xml') {
      const base64Data = await fileToBase64(file);
      return {
        base64Data: base64Data,
        mimeType: 'image/svg+xml',
        width: 0,
        height: 0,
        filename: file.name,
      };
    }

    const bitmapUrl = URL.createObjectURL(file);
    try {
      const img = await new Promise(function (resolve, reject) {
        const el = new Image();
        el.onload = function () { resolve(el); };
        el.onerror = reject;
        el.src = bitmapUrl;
      });

      const maxWidth = 1200;
      let targetW = img.naturalWidth || img.width;
      let targetH = img.naturalHeight || img.height;
      if (targetW > maxWidth) {
        const ratio = maxWidth / targetW;
        targetW = maxWidth;
        targetH = Math.round(targetH * ratio);
      }

      const canvas = document.createElement('canvas');
      canvas.width = targetW;
      canvas.height = targetH;
      const ctx = canvas.getContext('2d');
      ctx.drawImage(img, 0, 0, targetW, targetH);

      const webpBlob = await new Promise(function (resolve) {
        canvas.toBlob(resolve, 'image/webp', 0.85);
      });

      const finalBlob = webpBlob || file;
      const finalMime = webpBlob ? 'image/webp' : file.type;
      const base64Data = await fileToBase64(finalBlob);

      return {
        base64Data: base64Data,
        mimeType: finalMime,
        width: targetW,
        height: targetH,
        filename: file.name.replace(/\.[^.]+$/, '') + '.webp',
      };
    } finally {
      URL.revokeObjectURL(bitmapUrl);
    }
  }

  async function uploadAndInsertImage(file) {
    if (!file || !/^image\/(png|jpeg|webp|svg\+xml)$/i.test(file.type)) {
      showToast('รองรับเฉพาะไฟล์ภาพ WebP, PNG, JPEG หรือ SVG เท่านั้น', true);
      return;
    }

    const statusEl = document.getElementById('imageUploadStatus');
    statusEl.textContent = 'กำลังบีบอัดเป็น WebP และอัปโหลดขึ้น Supabase CDN...';
    document.getElementById('mediaDrawer').classList.remove('hidden');

    try {
      const compressed = await compressImageToWebP(file);
      const slug = slugify(document.getElementById('metaSlug').value || document.getElementById('metaTitle').value) || 'clinical-draft';
      const caption = document.getElementById('imgCaptionOpt').value.trim();

      const res = await callAdminApi('uploadImage', {
        slug: slug,
        filename: compressed.filename,
        mimeType: compressed.mimeType,
        base64Data: compressed.base64Data,
        altText: caption || compressed.filename,
        width: compressed.width,
        height: compressed.height,
      });

      studioState.media.unshift(res.media);
      renderMediaGallery();
      insertFigureHtml(res.publicUrl, caption, compressed.width, compressed.height);
      statusEl.textContent = 'อัปโหลดสำเร็จและแทรกโค้ด <figure> ลงที่เคอร์เซอร์แล้ว';
      showToast('อัปโหลดภาพ WebP ขึ้น CDN สำเร็จ');
    } catch (err) {
      statusEl.textContent = 'คลิกเลือกรูปภาพ ลากไฟล์มาวาง หรือกด Ctrl+V วางภาพจากคลิปบอร์ด';
      showToast('อัปโหลดรูปภาพไม่สำเร็จ: ' + err.message, true);
    }
  }

  function insertFigureHtml(publicUrl, captionText, widthPx, heightPx) {
    const widthOpt = document.getElementById('imgWidthOpt').value || '100%';
    const alignOpt = document.getElementById('imgAlignOpt').value || 'center';
    const cap = captionText != null ? captionText : document.getElementById('imgCaptionOpt').value.trim();

    const marginStyle =
      alignOpt === 'left'
        ? 'margin: 1.25rem auto 1.25rem 0;'
        : alignOpt === 'right'
        ? 'margin: 1.25rem 0 1.25rem auto;'
        : 'margin: 1.25rem auto;';

    const dims =
      widthPx && heightPx ? ` width="${Number(widthPx)}" height="${Number(heightPx)}"` : '';

    const html =
      `\n<figure style="max-width: ${escapeHtml(widthOpt)}; ${marginStyle}">\n` +
      `  <img src="${escapeHtml(publicUrl)}" alt="${escapeHtml(cap || 'Clinical Diagram')}" loading="lazy"${dims} style="width: 100%; height: auto; border: 1px solid #CBD5E1; background: #FFFFFF;">\n` +
      (cap
        ? `  <figcaption style="font-size: 0.8rem; color: #475569; margin-top: 0.4rem; text-align: center;">${escapeHtml(cap)}</figcaption>\n`
        : '') +
      `</figure>\n`;

    insertAtCursor(html);
  }

  function renderMediaGallery() {
    const container = document.getElementById('mediaGalleryList');
    if (!studioState.media.length) {
      container.innerHTML = '<div style="font-size:0.76rem;color:#64748B;">ยังไม่มีรูปภาพที่อัปโหลดในเรื่องนี้</div>';
      return;
    }
    container.innerHTML = studioState.media
      .map(function (m) {
        const kb = Math.max(1, Math.round((m.size_bytes || 0) / 1024));
        return (
          '<div class="media-item-card">' +
          '<img src="' + escapeHtml(m.public_url) + '" alt="' + escapeHtml(m.alt_text) + '" loading="lazy">' +
          '<div style="white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">' +
          escapeHtml(m.alt_text || m.storage_path) +
          ' (' + kb + ' KB)</div>' +
          '<button type="button" class="btn-insert-img" data-url="' +
          escapeHtml(m.public_url) +
          '" data-alt="' +
          escapeHtml(m.alt_text) +
          '" data-w="' +
          Number(m.width || 0) +
          '" data-h="' +
          Number(m.height || 0) +
          '">แทรกลงโค้ดตรงเคอร์เซอร์</button>' +
          '</div>'
        );
      })
      .join('');
  }

  // ===========================================================================
  // DOCUMENT CRUD, IMPORT HTML & REVISIONS
  // ===========================================================================
  function updateStatusUI(status, slug) {
    studioState.currentStatus = status;
    const badge = document.getElementById('docStatusBadge');
    badge.textContent = status === 'published' ? 'PUBLISHED' : 'DRAFT';
    badge.className = 'status-pill ' + (status === 'published' ? 'published' : 'draft');

    const readerLink = document.getElementById('btnOpenPublicReader');
    if (status === 'published' && slug) {
      readerLink.href = 'infographics.html?slug=' + encodeURIComponent(slug);
      readerLink.classList.remove('hidden');
    } else {
      readerLink.classList.add('hidden');
    }
  }

  function populateFormFromDoc(doc) {
    studioState.currentId = doc.id || '';
    studioState.slugManuallyEdited = Boolean(doc.slug);

    document.getElementById('metaTitle').value = doc.title || '';
    document.getElementById('metaSlug').value = doc.slug || '';
    document.getElementById('metaSubtitle').value = doc.subtitle || '';
    document.getElementById('metaTopTag').value = doc.top_tag || 'CC';
    document.getElementById('metaBank').value = doc.bank || 'CC';
    document.getElementById('metaTrack').value = doc.track || 'Clinic';
    document.getElementById('metaCourseCode').value = doc.course_code || '';
    document.getElementById('metaTopic').value = doc.topic || '';
    document.getElementById('metaSubtopic').value = doc.subtopic || '';
    document.getElementById('metaTags').value = Array.isArray(doc.tags) ? doc.tags.join(', ') : '';
    document.getElementById('metaChangeNote').value = '';

    const tc = doc.theme_config || {};
    document.getElementById('themePreset').value = tc.accentColor || '';
    document.getElementById('themeFont').value = tc.fontFamily || '';

    document.getElementById('htmlCodeEditor').value = doc.html_content || STARTER_HTML_TEMPLATE;
    updateStatusUI(doc.status || 'draft', doc.slug);
    updateEditorStatsAndPreview(true);
  }

  function resetToNewDoc() {
    studioState.currentId = '';
    studioState.revisions = [];
    studioState.media = [];
    studioState.slugManuallyEdited = false;
    document.getElementById('docSwitcher').value = '';
    populateFormFromDoc({
      title: '',
      slug: '',
      subtitle: '',
      top_tag: 'CC',
      bank: 'CC',
      track: 'Clinic',
      topic: '',
      subtopic: '',
      tags: [],
      html_content: STARTER_HTML_TEMPLATE,
      status: 'draft',
    });
    renderMediaGallery();
  }

  async function refreshAdminDocList(selectedSlug) {
    const res = await callAdminApi('adminList', {});
    studioState.docsList = Array.isArray(res.items) ? res.items : [];
    const sel = document.getElementById('docSwitcher');
    sel.innerHTML =
      '<option value="">เอกสารใหม่ (New Draft)</option>' +
      studioState.docsList
        .map(function (d) {
          const mark = d.status === 'published' ? '[Published]' : '[Draft]';
          return (
            '<option value="' +
            escapeHtml(d.slug) +
            '">' +
            mark +
            ' ' +
            escapeHtml(d.title) +
            ' (v' +
            Number(d.version || 1) +
            ')</option>'
          );
        })
        .join('');
    if (selectedSlug) {
      sel.value = selectedSlug;
    }
  }

  async function loadDocIntoStudio(slug) {
    if (!slug) {
      resetToNewDoc();
      return;
    }
    try {
      const res = await callAdminApi('adminGet', { slug: slug });
      studioState.revisions = res.revisions || [];
      studioState.media = res.media || [];
      populateFormFromDoc(res.item);
      renderMediaGallery();
      document.getElementById('docSwitcher').value = res.item.slug;
    } catch (err) {
      showToast('โหลดข้อมูลเอกสารไม่สำเร็จ: ' + err.message, true);
    }
  }

  async function saveCurrentDocument(targetStatus) {
    const title = document.getElementById('metaTitle').value.trim();
    let slug = slugify(document.getElementById('metaSlug').value);
    if (!slug && title) {
      slug = slugify(title);
      document.getElementById('metaSlug').value = slug;
    }
    const htmlContent = document.getElementById('htmlCodeEditor').value;

    if (!title) {
      showToast('กรุณาระบุชื่อเรื่อง (Title) ก่อนบันทึก', true);
      document.getElementById('metaDrawer').classList.remove('hidden');
      document.getElementById('metaTitle').focus();
      return;
    }
    if (!slug) {
      showToast('กรุณาระบุ Slug URL ภาษาอังกฤษตัวพิมพ์เล็ก (เช่น hiv-clinical-ref)', true);
      document.getElementById('metaDrawer').classList.remove('hidden');
      document.getElementById('metaSlug').focus();
      return;
    }

    const themeConfig = {};
    const accent = document.getElementById('themePreset').value;
    const font = document.getElementById('themeFont').value;
    if (accent) themeConfig.accentColor = accent;
    if (font) themeConfig.fontFamily = font;

    try {
      const res = await callAdminApi('save', {
        data: {
          id: studioState.currentId || undefined,
          slug: slug,
          title: title,
          subtitle: document.getElementById('metaSubtitle').value.trim(),
          top_tag: document.getElementById('metaTopTag').value,
          bank: document.getElementById('metaBank').value,
          track: document.getElementById('metaTrack').value,
          course_code: document.getElementById('metaCourseCode').value.trim(),
          topic: document.getElementById('metaTopic').value.trim(),
          subtopic: document.getElementById('metaSubtopic').value.trim(),
          tags: document.getElementById('metaTags').value,
          html_content: htmlContent,
          theme_config: themeConfig,
          change_note: document.getElementById('metaChangeNote').value.trim(),
          status: targetStatus || studioState.currentStatus || 'draft',
        },
      });

      studioState.currentId = res.item.id;
      studioState.revisions = res.revisions || [];
      document.getElementById('metaChangeNote').value = '';
      updateStatusUI(res.item.status, res.item.slug);
      try { localStorage.removeItem(CATALOG_CACHE_KEY); } catch (_) {}
      await refreshAdminDocList(res.item.slug);

      showToast(
        res.item.status === 'published'
          ? 'เผยแพร่ออนไลน์สำเร็จ (v' + res.item.version + ')'
          : 'บันทึก Draft สำเร็จ (v' + res.item.version + ')'
      );
    } catch (err) {
      showToast('บันทึกไม่สำเร็จ: ' + err.message, true);
    }
  }

  function importHtmlFileObject(file) {
    const reader = new FileReader();
    reader.onload = function () {
      const text = String(reader.result || '');
      document.getElementById('htmlCodeEditor').value = text;

      // Auto-extract <title> & filename slug if blank
      const titleMatch = text.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
      const extractedTitle = titleMatch ? titleMatch[1].replace(/\s+/g, ' ').trim() : '';
      const titleInput = document.getElementById('metaTitle');
      const slugInput = document.getElementById('metaSlug');

      if (extractedTitle && !titleInput.value.trim()) {
        titleInput.value = extractedTitle;
      }
      if (!slugInput.value.trim()) {
        const baseName = file.name.replace(/\.[^.]+$/, '').replace(/_k2d$/i, '');
        slugInput.value = slugify(baseName || extractedTitle);
      }

      updateEditorStatsAndPreview(true);
      showToast('นำเข้าไฟล์ ' + file.name + ' เรียบร้อยแล้ว');
    };
    reader.readAsText(file, 'utf-8');
  }

  function renderRevisionsModal() {
    const list = document.getElementById('revisionsList');
    if (!studioState.revisions.length) {
      list.innerHTML = '<p style="color:#64748B;font-size:0.85rem;">ยังไม่มีประวัติเวอร์ชันของเอกสารนี้</p>';
      return;
    }
    list.innerHTML = studioState.revisions
      .map(function (r) {
        const dt = new Date(r.created_at).toLocaleString('th-TH');
        return (
          '<div class="revision-row">' +
          '<div>' +
          '<strong>v' + Number(r.version) + ' — ' + escapeHtml(r.title) + '</strong>' +
          '<div style="color:#64748B;font-size:0.75rem;">' +
          escapeHtml(dt) + ' • โดย ' + escapeHtml(r.saved_by) +
          (r.change_note ? ' • ' + escapeHtml(r.change_note) : '') +
          '</div>' +
          '</div>' +
          '<button type="button" class="btn-insert-img" data-restore-id="' + Number(r.id) + '">ย้อนใช้เวอร์ชันนี้</button>' +
          '</div>'
        );
      })
      .join('');
  }

  function bindStudioEvents() {
    const editor = document.getElementById('htmlCodeEditor');

    editor.addEventListener('input', function () {
      updateEditorStatsAndPreview(false);
    });

    // Tab indentation + Ctrl/Cmd+S shortcut
    editor.addEventListener('keydown', function (e) {
      if (e.key === 'Tab') {
        e.preventDefault();
        insertAtCursor('  ');
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
        e.preventDefault();
        saveCurrentDocument(studioState.currentStatus);
      }
    });

    // Ctrl+V Image Paste Upload anywhere in Studio
    document.addEventListener('paste', function (e) {
      const items = e.clipboardData && e.clipboardData.items;
      if (!items) return;
      for (let i = 0; i < items.length; i++) {
        if (items[i].type.indexOf('image/') === 0) {
          e.preventDefault();
          const imgFile = items[i].getAsFile();
          if (imgFile) uploadAndInsertImage(imgFile);
          return;
        }
      }
    });

    // Drag & Drop (.html file OR image file) onto editor pane
    const dropZone = document.getElementById('editorDropZone');
    const overlay = document.getElementById('htmlDropOverlay');
    dropZone.addEventListener('dragover', function (e) {
      e.preventDefault();
      overlay.classList.remove('hidden');
    });
    dropZone.addEventListener('dragleave', function (e) {
      if (!dropZone.contains(e.relatedTarget)) overlay.classList.add('hidden');
    });
    dropZone.addEventListener('drop', function (e) {
      e.preventDefault();
      overlay.classList.add('hidden');
      const file = e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0];
      if (!file) return;
      if (/\.html?$/i.test(file.name) || file.type === 'text/html') {
        importHtmlFileObject(file);
      } else if (file.type.indexOf('image/') === 0) {
        uploadAndInsertImage(file);
      }
    });

    document.getElementById('htmlFileInput').addEventListener('change', function (e) {
      const f = e.target.files && e.target.files[0];
      if (f) importHtmlFileObject(f);
      e.target.value = '';
    });

    document.getElementById('imageFileInput').addEventListener('change', function (e) {
      const f = e.target.files && e.target.files[0];
      if (f) uploadAndInsertImage(f);
      e.target.value = '';
    });

    // Auto-slugify Title when Slug hasn't been manually edited
    document.getElementById('metaTitle').addEventListener('input', function (e) {
      if (!studioState.slugManuallyEdited) {
        document.getElementById('metaSlug').value = slugify(e.target.value);
      }
    });
    document.getElementById('metaSlug').addEventListener('input', function () {
      studioState.slugManuallyEdited = true;
    });

    // Theme overrides live refresh
    document.getElementById('themePreset').addEventListener('change', function () {
      updateEditorStatsAndPreview(true);
    });
    document.getElementById('themeFont').addEventListener('change', function () {
      updateEditorStatsAndPreview(true);
    });

    // Snippet toolbar
    document.querySelector('.snippet-toolbar').addEventListener('click', function (e) {
      const btn = e.target.closest('[data-snippet]');
      if (btn) handleSnippetButton(btn.getAttribute('data-snippet'));
    });

    // Media drawer toggle & gallery insert
    document.getElementById('btnToggleMediaDrawer').addEventListener('click', function () {
      document.getElementById('mediaDrawer').classList.toggle('hidden');
    });
    document.getElementById('btnCloseMediaDrawer').addEventListener('click', function () {
      document.getElementById('mediaDrawer').classList.add('hidden');
    });
    document.getElementById('mediaGalleryList').addEventListener('click', function (e) {
      const btn = e.target.closest('.btn-insert-img');
      if (!btn) return;
      insertFigureHtml(
        btn.getAttribute('data-url'),
        btn.getAttribute('data-alt'),
        btn.getAttribute('data-w'),
        btn.getAttribute('data-h')
      );
      showToast('แทรกรูปภาพลงในโค้ดแล้ว');
    });

    // Metadata drawer toggle
    document.getElementById('btnToggleMetaDrawer').addEventListener('click', function () {
      const drawer = document.getElementById('metaDrawer');
      const hidden = drawer.classList.toggle('hidden');
      document.getElementById('metaChevron').textContent = hidden ? '▸' : '▾';
    });

    // Layout mode & Viewport toggles
    document.getElementById('layoutModeGroup').addEventListener('click', function (e) {
      const btn = e.target.closest('[data-layout]');
      if (!btn) return;
      document.getElementById('studioMainGrid').setAttribute('data-layout', btn.getAttribute('data-layout'));
      document.querySelectorAll('#layoutModeGroup .seg-btn').forEach(function (b) {
        b.classList.toggle('active', b === btn);
      });
    });

    document.getElementById('viewportGroup').addEventListener('click', function (e) {
      const btn = e.target.closest('[data-vp]');
      if (!btn) return;
      document.getElementById('previewViewportFrameWrap').style.maxWidth = btn.getAttribute('data-vp');
      document.querySelectorAll('#viewportGroup .seg-btn').forEach(function (b) {
        b.classList.toggle('active', b === btn);
      });
    });

    // Topbar actions
    document.getElementById('docSwitcher').addEventListener('change', function (e) {
      loadDocIntoStudio(e.target.value);
    });
    document.getElementById('btnNewDoc').addEventListener('click', resetToNewDoc);
    document.getElementById('btnSaveDraft').addEventListener('click', function () {
      saveCurrentDocument('draft');
    });
    document.getElementById('btnPublishOnline').addEventListener('click', function () {
      saveCurrentDocument('published');
    });

    document.getElementById('btnExportHtml').addEventListener('click', function () {
      const slug = slugify(document.getElementById('metaSlug').value) || 'clinical-infographic';
      const blob = new Blob([editor.value], { type: 'text/html;charset=utf-8' });
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = slug + '.html';
      a.click();
      setTimeout(function () { URL.revokeObjectURL(a.href); }, 1000);
    });

    document.getElementById('btnDeleteDoc').addEventListener('click', async function () {
      if (!studioState.currentId) {
        resetToNewDoc();
        return;
      }
      const title = document.getElementById('metaTitle').value;
      if (!window.confirm('ยืนยันการลบเอกสาร "' + title + '" ถาวรหรือไม่?')) return;
      try {
        await callAdminApi('delete', { id: studioState.currentId });
        try { localStorage.removeItem(CATALOG_CACHE_KEY); } catch (_) {}
        await refreshAdminDocList('');
        resetToNewDoc();
        showToast('ลบเอกสารเรียบร้อยแล้ว');
      } catch (err) {
        showToast('ลบไม่สำเร็จ: ' + err.message, true);
      }
    });

    // Revisions modal
    document.getElementById('btnOpenRevisions').addEventListener('click', function () {
      renderRevisionsModal();
      document.getElementById('revisionsModal').classList.remove('hidden');
    });
    document.getElementById('btnCloseRevisionsModal').addEventListener('click', function () {
      document.getElementById('revisionsModal').classList.add('hidden');
    });
    document.getElementById('revisionsList').addEventListener('click', async function (e) {
      const btn = e.target.closest('[data-restore-id]');
      if (!btn) return;
      const revId = Number(btn.getAttribute('data-restore-id'));
      if (!window.confirm('ต้องการกู้คืนเนื้อหากลับไปยังเวอร์ชันนี้ใช่หรือไม่?')) return;
      try {
        const res = await callAdminApi('restoreRevision', { revisionId: revId });
        studioState.revisions = res.revisions || [];
        populateFormFromDoc(res.item);
        document.getElementById('revisionsModal').classList.add('hidden');
        showToast('กู้คืนเวอร์ชันสำเร็จ (บันทึกเป็น v' + res.item.version + ')');
      } catch (err) {
        showToast('กู้คืนไม่สำเร็จ: ' + err.message, true);
      }
    });
  }

  async function initStudio() {
    const loginForm = document.getElementById('studioAdminLoginForm');
    if (loginForm && !loginForm.dataset.bound) {
      loginForm.dataset.bound = '1';
      loginForm.addEventListener('submit', handleStudioAdminSignIn);
    }

    const admin = getAdminSession();
    if (!admin) {
      document.getElementById('adminGateView').classList.remove('hidden');
      document.getElementById('studioWorkspace').classList.add('hidden');
      return;
    }

    studioState.admin = admin;
    document.getElementById('adminGateView').classList.add('hidden');
    document.getElementById('studioWorkspace').classList.remove('hidden');

    if (!studioState.eventsBound) {
      studioState.eventsBound = true;
      bindStudioEvents();
    }

    const params = new URLSearchParams(window.location.search);
    const initialSlug = (params.get('slug') || '').trim().toLowerCase();

    try {
      await refreshAdminDocList(initialSlug);
      if (initialSlug) {
        await loadDocIntoStudio(initialSlug);
      } else {
        resetToNewDoc();
      }
    } catch (err) {
      resetToNewDoc();
      showToast('เซสชัน Admin หมดอายุหรือเชื่อมต่อไม่ได้ กรุณาเข้าสู่ระบบใหม่', true);
    }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initStudio);
  } else {
    initStudio();
  }
})();
