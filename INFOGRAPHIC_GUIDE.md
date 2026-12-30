# INFOGRAPHIC_GUIDE.md — คู่มือการสร้างและเผยแพร่คลังสรุปเนื้อหา

คู่มือนี้ใช้ร่วมกันทั้งสำหรับ **ทีมวิชาการเภสัชศาสตร์ (RxCU)** และ **AI Agent** ในการสร้างเอกสารสรุปเนื้อหา (`Clinic` / `Product` / `SAP`) พร้อมแผนภาพและ Interactive Widgets แล้วนำขึ้นเผยแพร่ผ่าน **`infographic-studio.html`**

> ข้อตกลงชื่อเรียก: ใช้คำว่า **`คลังสรุปเนื้อหา`** (หรือปุ่มสั้น **`สรุปเนื้อหา`**) เท่านั้น ไม่ใช้คำว่า `"คลังสรุปภาพ"`

---

## 1. ภาพรวมสถาปัตยกรรม (How It Works)

- **หน้านักศึกษา:** `infographics.html` (Catalog Grid) และ `infographics.html?slug=<slug>` (Isolated Reader)
- **หน้าแอดมิน (Paste-First Studio):** `infographic-studio.html`
- **Backend (Deploy แล้ว — ห้ามสร้างซ้ำ):**
  - Edge Function Endpoint: `https://vaeobhcaqhzjedlqcidy.supabase.co/functions/v1/infographic-api`
  - Tables (RLS locked, เรียกผ่าน `infographic-api` เท่านั้น):
    - `clinical_infographics` (เนื้อหาหลักและ metadata)
    - `clinical_infographic_revisions` (ประวัติเวอร์ชันย้อนหลัง 15 รายการ)
    - `clinical_infographic_media` (รายการไฟล์ภาพ CDN)
  - Storage Bucket: `infographic-media` (public read, WebP/PNG/JPG/SVG ≤ 3 MiB; ตัว Studio บีบอัดภาพเป็น WebP กว้างไม่เกิน `1200px` ให้อัตโนมัติ)
- **Sandbox & Runtime Enhancer:**
  - เอกสาร HTML แสดงผลภายใน `<iframe sandbox="allow-scripts allow-modals allow-popups allow-same-origin">` ผ่าน `srcdoc`
  - `assets/infographic-hub.js` จะ inject ระบบ Zoom Lightbox, Interactive Widgets (`data-rx-widget`), ตัวดักการเปลี่ยนบท (`selectChapter`), และ Print A4 bridge ให้อัตโนมัติ (รวมถึง **คลี่ทุก panel ของ Interactive Mechanism / Decision Tree อัตโนมัติเมื่อพิมพ์ A4**)
- **Cross-App Deep-Links (เชื่อมอัตโนมัติจาก `topic` และ `track`):**
  - ปุ่ม **`ฝึกทำข้อสอบหัวข้อนี้`** → `https://rxcumcq.pharmacistlicense-rxcu.workers.dev/?topic=<topic>&track=<track>`
  - ปุ่ม **`ทบทวน Flashcard`** → `index.html?topic=<topic>&track=<track>`

---

## 2. มาตรฐาน Metadata (เชื่อม Canonical Blueprint)

| ฟิลด์ใน Studio | ข้อกำหนด | ตัวอย่าง |
| --- | --- | --- |
| `Title` | ชื่อเรื่องสั้น กระชับ (บนการ์ดแสดงสูงสุด 2 บรรทัด) | `Heart Failure (HFrEF & HFpEF)` |
| `Slug` | ภาษาอังกฤษตัวพิมพ์เล็ก ขีดกลางเท่านั้น (`a-z`, `0-9`, `-`) | `heart-failure-hfref-hfpef` |
| `Subtitle` | คำโปรยสั้นสำหรับค้นหาและคำอธิบาย | `สรุปพยาธิสรีรวิทยา กลไก GDMT ยา 4 เสา และ Thai vs AHA/ACC` |
| `Top Tag` | เลือกจาก `CC`, `IP`, `PC`, `CLASSROOM` | `CC` (แสดงในหน้า Reader เป็น `CC1`) |
| `Bank` | `CC`, `IP`, `PC`, `Y1`–`Y5` | `CC` |
| `Track` | `Clinic`, `Product`, `SAP` | `Clinic` |
| `Topic` | **ต้องตรงกับชื่อมาตรฐาน Canonical Blueprint** เพื่อให้ deep-link ไป Flashcard/Quiz เปิดถูกหมวดทันที | `2. Cardiovascular` |
| `Subtopic` | หัวข้อย่อยตาม Blueprint (แสดงในหน้าค้นหา) | `2.2 Stable Heart Failure` |
| `Tags` | คำค้นหาคั่นด้วยจุลภาค | `HF, HFrEF, GDMT, ARNI, SGLT2i, MRA` |
| `Change Note` | บันทึกสิ่งที่แก้ในเวอร์ชันนี้ | `เพิ่มตารางยา 5 คอลัมน์และ Decision Tree ปรับตาม eGFR` |

### รายชื่อ `Topic` มาตรฐาน (ที่ใช้ใน `datalist` ของ Studio)
- **Clinic:** `1. Musculoskeletal`, `2. Cardiovascular`, `3. Dermatologic`, `4. Endocrine`, `5. Gastrointestinal`, `6. Hematologic`, `7. Immunologic`, `8. Infectious diseases`, `9. Neurologic`, `10. Psychiatric`, `11. Pulmonary`, `12. Gynaecologic/GU`, `13. Eye disorder`, `14. Oncologic`, `15. Renal`, `17. Medicinal Chemistry`, `18. Clinical Nutrition`, `19. Herbal Medicine`, `20. Toxicology & Poisoning`
- **Product:** `1. Titrations`, `2. Chromatography`, `3. Spectroscopy & Optics`, `4. Preformulation & GMP`, `5. Pharmaceutical Calc`, `6. Solid Dosage Forms`, `7. Liquid & Semisolids`, `8. Biopharm & Drug Release`, `9. Sterile & Special Forms`, `10. Biotech Products`, `11. Herbal Products`, `12. Food Products & QA`
- **SAP:** `1. Law & Regulations Ethics`, `2. Health Systems & Policy`, `3. Pharmacoeconomics`, `4. Research & Biostats`

---

## 3. มาตรฐานฟอนต์ สี และ 2 แม่แบบเอกสาร (Official Templates)

### มาตรฐานงานภาพภายในเอกสาร (`iframe`)
- **ฟอนต์หลัก:** `Bai Jamjuree`, `Noto Sans Thai`, และ `IBM Plex Mono` (สำหรับตัวเลข สูตรยา ค่าทางห้องปฏิบัติการ และ `tabular-nums`)
- **สีหลัก (Accent):** `#0E7490` (Teal ของ PLE-CC Flashcard)
- **สีพื้น/ขอบ/ตัวอักษร:** พื้น `#F6F5F1`, หน้าเอกสาร `#FFFFFF`, ขอบ `#E4E2DA`, ตัวอักษร `#1C2320` / `#555C54`
- **ห้ามใช้:** Side-stripe border หนากว่า `1px` ที่หลุดสไตล์, gradient text, emoji ในปุ่มเมนู, ภาพ Base64 (`data:image/...`)
- **ภาษา:** ใช้ **English** สำหรับศัพท์เทคนิค เภสัชวิทยา กลไกยา และชื่อโรคโดยตรง (เช่น `hydrolyze`, `prodrug`, `reabsorption`, `active metabolite`, `first-line`, `adverse drug reaction`, `contraindication`)

---

### Template A: มาตรฐาน Clinic 5 บท (Official 5-Chapter Clinical Standard)

บังคับใช้โครงสร้าง 5 บทนี้เป็นมาตรฐานสำหรับทุกโรคในสาย **Clinic**:

1. **Chapter 01 — Pathophysiology ของโรค**
   - สาเหตุ กลไกการเกิดโรค พยาธิสรีรวิทยาระดับระบบ/โมเลกุล และความเชื่อมโยงกับอาการแสดงและเป้าหมายการรักษา
2. **Chapter 02 — Pharmacology ของยา (เน้นตามกลุ่มยา + Interactive)**
   - **2a Interactive Mechanism Explorer:** แผนภาพ WebP (สไตล์ Nature Reviews, `1344×756` 16:9) ด้านบน + แถบปุ่มกด (`data-rx-widget="decision-tree"` + `data-rx-branch` / `data-rx-panel`) ด้านล่าง ให้กดเลือกขั้นตอน/ตำแหน่งออกฤทธิ์ว่ายากลุ่มไหนยับยั้งตรงไหน (เมื่อพิมพ์ A4 ระบบจะคลี่แสดงทุกขั้นตอนอัตโนมัติ)
   - **2b Drug Class Comparison:** สรุปและเปรียบเทียบกลไกระดับกลุ่มยา (Class-by-class) และจุดเด่น/จุดต่างที่ออกสอบ
3. **Chapter 03 — Drug Details อย่างละเอียด (รายกลุ่มยา)**
   - แยกหัวข้อชัดเจนตาม **Drug Class**
   - ใช้ **ตาราง 5 คอลัมน์มาตรฐาน** ต่อกลุ่มยา:
     `ยา & Indication | Dose หลัก / ปรับไต-ตับ | ADR เด่น | Contraindication | DDI สำคัญ`
   - มีปุ่ม **Active Recall** ซ่อน/เฉลยชื่อยา, ADR หรือ DDI สำคัญด้วย `<span class="rx-recall-mask" data-rx-widget="recall-mask">`
4. **Chapter 04 — Pharmacotherapy อ้างอิง Guideline**
   - **หลักอ้างอิง:** ยึด **Thai Guideline** เป็นหลัก (ตรงกับข้อสอบสภาเภสัชกรรม) และใส่กล่อง Highlight **`Thai vs International Diff`** เปรียบเทียบจุดต่างกับ International Guideline (ADA / AHA-ACC / KDIGO / GINA / GOLD / ESC / IDSA)
   - **4a นิยาม เกณฑ์วินิจฉัย การแบ่งระยะ และเป้าหมายการรักษา**
   - **4b การเลือกยา (First-line / Second-line / Stepwise):** บังคับมี **Interactive Patient-Profile Decision Tree** (`data-rx-widget="decision-tree"`) กดเลือกเงื่อนไขผู้ป่วย (เช่น `eGFR < 30`, `Pregnancy`, `ASCVD/HF`, `Comorbidity`) เพื่อดูสูตรยาที่ต้องเลือก/ปรับ (คลี่ทุกเงื่อนไขอัตโนมัติเมื่อพิมพ์ A4)
   - **4c จุดสำคัญอื่นตาม Guideline (แบ่งกลุ่มชัดเจน):** Special Populations (ไต, ตับ, ตั้งครรภ์/ให้นมบุตร, ผู้สูงอายุ, โรคร่วม), Non-pharmacologic, Monitoring parameters, และ Patient counseling
5. **Chapter 05 — จุดสำคัญสรุปรวม (Flexible Summary Modules)**
   - **แกนหลักแนะนำ:** High-Yield Pearls + กับดักข้อสอบ (Exam Traps)
   - **โมดูลเลือกใส่ได้ตามความเหมาะสมของแต่ละโรค:**
     - ตาราง Monitoring & Counseling / Red Flags สำหรับสอบ OSPE (CC2)
     - Mini Flip Cards (`data-rx-widget="flip-card"`) ทบทวนเร็ว 3–5 ข้อ
     - One-Page Cheat Sheet ย่อรวมจากบท 1–4

#### โครงสร้าง HTML มาตรฐานของ Template A (5 บท)

```html
<!DOCTYPE html>
<html lang="th">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>ชื่อโรค — PLE-CC Clinical Reference</title>
  <link rel="preconnect" href="https://fonts.googleapis.com">
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
  <link href="https://fonts.googleapis.com/css2?family=Bai+Jamjuree:wght@400;500;600;700&family=IBM+Plex+Mono:wght@500;600&family=Noto+Sans+Thai:wght@400..700&display=swap" rel="stylesheet">
  <style>
    :root {
      --bg: #F6F5F1; --paper: #FFFFFF; --ink: #1C2320; --ink-soft: #555C54;
      --border: #E4E2DA; --border-strong: #D0CCC2;
      --accent: #0E7490; --accent-soft: #ECFEFF;
      --warn: #B45309; --warn-soft: #FEF3C7;
      --danger: #B91C1C; --danger-soft: #FEE2E2;
      --base-font-size: 14.5px;
    }
    *, *::before, *::after { box-sizing: border-box; }
    html { font-size: var(--base-font-size); }
    body { margin: 0; background: var(--bg); color: var(--ink); font-family: 'Bai Jamjuree', 'Noto Sans Thai', sans-serif; line-height: 1.7; }
    .chapter-nav {
      position: sticky; top: 0; z-index: 20;
      background: var(--paper); border-bottom: 1px solid var(--border);
      padding: 8px 16px; display: flex; align-items: center; gap: 6px; overflow-x: auto;
    }
    .tab-btn {
      white-space: nowrap; flex-shrink: 0; height: 30px; padding: 0 10px;
      font-family: inherit; font-size: 12px; font-weight: 500;
      background: var(--bg); color: var(--ink-soft);
      border: 1px solid var(--border); border-radius: 6px; cursor: pointer;
    }
    .tab-btn.active { background: var(--ink); border-color: var(--ink); color: #FFFFFF; font-weight: 600; }
    .tab-btn.all-btn { color: var(--accent); border-color: var(--accent); background: var(--paper); }
    .tab-btn.all-btn.active { background: var(--accent); color: #FFFFFF; }
    .editorial-page {
      max-width: 960px; margin: 20px auto;
      background: var(--paper); border: 1px solid var(--border); border-radius: 12px;
      padding: 28px 32px;
    }
    .editorial-page.hidden { display: none; }
    .chapter-header {
      display: flex; align-items: flex-start; gap: 16px;
      padding-bottom: 16px; border-bottom: 1.5px solid var(--ink);
    }
    .chapter-num {
      font-family: 'IBM Plex Mono', monospace; font-variant-numeric: tabular-nums;
      font-size: 2.25rem; font-weight: 600; line-height: 1; color: var(--accent);
    }
    .chapter-title { margin: 2px 0 0; font-size: 1.45rem; font-weight: 600; line-height: 1.3; }
    .section-heading {
      margin: 24px 0 12px; padding-bottom: 6px;
      border-bottom: 1px solid var(--border-strong);
      font-size: 1.02rem; font-weight: 600;
      display: flex; justify-content: space-between; align-items: center; gap: 8px; flex-wrap: wrap;
    }
    .section-tag { font-family: 'IBM Plex Mono', monospace; font-size: 0.72rem; font-weight: 600; color: var(--accent); }
    .class-heading {
      margin: 18px 0 8px; padding: 6px 10px; border-radius: 6px;
      background: var(--accent-soft); color: var(--accent);
      font-size: 0.94rem; font-weight: 600;
    }
    .table-wrap { overflow-x: auto; margin: 8px 0 16px; }
    .med-table { width: 100%; min-width: 720px; border-collapse: collapse; font-size: 0.86rem; }
    .med-table th {
      text-align: left; font-weight: 600; background: var(--bg);
      border-top: 1px solid var(--ink); border-bottom: 1px solid var(--ink);
      padding: 8px 9px;
    }
    .med-table td { padding: 8px 9px; border-bottom: 1px solid var(--border); vertical-align: top; }
    .callout {
      padding: 12px 14px; border-radius: 8px; border: 1px solid var(--border);
      background: var(--bg); margin: 12px 0; font-size: 0.9rem;
    }
    .callout.teal { background: var(--accent-soft); border-color: #A5F3FC; }
    .callout.warn { background: var(--warn-soft); border-color: #FDE68A; color: #78350F; }
    .callout.danger { background: var(--danger-soft); border-color: #FECACA; color: #7F1D1D; }
    .rx-btn-recall {
      height: 30px; padding: 0 10px; font-family: inherit; font-size: 0.78rem; font-weight: 600;
      border-radius: 6px; border: 1px solid var(--accent); background: var(--paper); color: var(--accent);
      cursor: pointer;
    }
    .rx-btn-recall.active { background: var(--accent); color: #FFFFFF; }
    body.recall-mode .rx-recall-toggle { background: var(--ink); color: transparent; border-radius: 3px; padding: 0 4px; cursor: pointer; user-select: none; }
    body.recall-mode .rx-recall-toggle.revealed { background: #CCFBF1; color: var(--accent); user-select: auto; }
    .num { font-family: 'IBM Plex Mono', monospace; font-variant-numeric: tabular-nums; }
    figure { margin: 14px 0; padding: 10px; border: 1px solid var(--border); border-radius: 8px; background: var(--paper); }
    figure img { width: 100%; height: auto; display: block; border-radius: 4px; }
    figcaption { margin-top: 8px; font-size: 0.8rem; color: var(--ink-soft); text-align: center; }
    @media (max-width: 640px) {
      .editorial-page { margin: 8px; padding: 16px; border-radius: 10px; }
    }
    @media print {
      @page { size: A4 portrait; margin: 12mm 11mm; }
      body { background: #FFFFFF !important; -webkit-print-color-adjust: exact !important; print-color-adjust: exact !important; }
      .chapter-nav, .no-print, .rx-dt-btn, [data-rx-branch] { display: none !important; }
      .editorial-page { display: block !important; max-width: 100% !important; margin: 0 !important; padding: 0 !important; border: none !important; }
      .print-break { break-before: page; page-break-before: always; }
      [data-rx-panel] { display: block !important; margin-top: 8px !important; break-inside: avoid; page-break-inside: avoid; }
      .rx-recall-toggle { background: transparent !important; color: var(--ink) !important; padding: 0 !important; }
      .table-wrap { overflow: visible !important; }
      .med-table { min-width: 0 !important; font-size: 0.78rem; }
      table, figure, .callout { break-inside: avoid; page-break-inside: avoid; }
    }
  </style>
</head>
<body>
  <nav class="chapter-nav no-print" aria-label="บทเรียน">
    <button id="tab-01" class="tab-btn active" type="button" onclick="selectChapter('01')">01 Pathophysiology</button>
    <button id="tab-02" class="tab-btn" type="button" onclick="selectChapter('02')">02 Pharmacology</button>
    <button id="tab-03" class="tab-btn" type="button" onclick="selectChapter('03')">03 Drug Details</button>
    <button id="tab-04" class="tab-btn" type="button" onclick="selectChapter('04')">04 Pharmacotherapy</button>
    <button id="tab-05" class="tab-btn" type="button" onclick="selectChapter('05')">05 Summary</button>
    <button id="tab-all" class="tab-btn all-btn" type="button" onclick="selectChapter('all')">แสดงทั้งหมด</button>
  </nav>

  <!-- CHAPTER 01: PATHOPHYSIOLOGY -->
  <article id="chapter-01" class="editorial-page">
    <header class="chapter-header">
      <div class="chapter-num">01</div>
      <div>
        <div class="section-tag">PLE-CC1 &amp; PLE-CC2 · Clinic</div>
        <h1 class="chapter-title">Pathophysiology ของโรค</h1>
      </div>
    </header>
    <h2 class="section-heading"><span>1.1 กลไกการเกิดโรคและพยาธิสรีรวิทยา</span><span class="section-tag">Etiology &amp; Mechanism</span></h2>
    <div class="callout teal">อธิบายกลไกหลัก สาเหตุ และความเชื่อมโยงกับอาการทางคลินิก</div>
  </article>

  <!-- CHAPTER 02: PHARMACOLOGY (2a Interactive MoA + 2b Class Comparison) -->
  <article id="chapter-02" class="editorial-page hidden">
    <header class="chapter-header">
      <div class="chapter-num">02</div>
      <div>
        <div class="section-tag">Mechanism of Action</div>
        <h2 class="chapter-title">Pharmacology ของยา (แบ่งตามกลุ่มยา)</h2>
      </div>
    </header>
    <h3 class="section-heading"><span>2a แผนภาพกลไกและ Interactive Mechanism Explorer</span><span class="section-tag">Interactive MoA</span></h3>
    <figure>
      <img src="URL_OR_RELATIVE_WEBP" alt="Mechanism of Action Diagram" loading="lazy">
      <figcaption>ภาพที่ 2.1: แผนภาพกลไกการเกิดโรคและจุดออกฤทธิ์ยับยั้งของกลุ่มยา (คลิกภาพเพื่อซูม)</figcaption>
    </figure>
    <div class="rx-widget-card" data-rx-widget="decision-tree">
      <div style="display:flex;flex-wrap:wrap;gap:6px;margin-bottom:10px;">
        <button type="button" class="rx-dt-btn active" data-rx-branch="step-1">1. ตำแหน่ง / กลไกที่ 1</button>
        <button type="button" class="rx-dt-btn" data-rx-branch="step-2">2. ตำแหน่ง / กลไกที่ 2</button>
      </div>
      <div data-rx-panel="step-1" class="callout teal"><strong>ขั้นตอนที่ 1:</strong> อธิบายเป้าหมายและกลุ่มยาที่ออกฤทธิ์ตรงนี้</div>
      <div data-rx-panel="step-2" class="callout teal" style="display:none"><strong>ขั้นตอนที่ 2:</strong> อธิบายเป้าหมายและกลุ่มยาที่ออกฤทธิ์ตรงนี้</div>
    </div>
    <h3 class="section-heading"><span>2b เปรียบเทียบระดับกลุ่มยา</span><span class="section-tag">Class Comparison</span></h3>
    <div class="table-wrap">
      <table class="med-table">
        <thead><tr><th>กลุ่มยา (Drug Class)</th><th>กลไกหลัก</th><th>ผลทางคลินิก / จุดต่างที่ออกสอบ</th></tr></thead>
        <tbody><tr><td>ตัวอย่าง Class A</td><td>อธิบาย receptor/enzyme</td><td>สรุปจุดเด่น</td></tr></tbody>
      </table>
    </div>
  </article>

  <!-- CHAPTER 03: DRUG DETAILS (5-Column Standard Table + Active Recall) -->
  <article id="chapter-03" class="editorial-page hidden">
    <header class="chapter-header">
      <div class="chapter-num">03</div>
      <div>
        <div class="section-tag">Detailed Pharmacology</div>
        <h2 class="chapter-title">Drug Details รายกลุ่มยา</h2>
      </div>
    </header>
    <div class="section-heading">
      <span>3.1 รายละเอียดยา 5 คอลัมน์มาตรฐาน</span>
      <button type="button" id="btnRecallAll" class="rx-btn-recall no-print" onclick="toggleRecallMode()">ฝึกจำ Active Recall</button>
    </div>
    <div class="class-heading">Class 1: ชื่อกลุ่มยา</div>
    <div class="table-wrap">
      <table class="med-table">
        <thead>
          <tr>
            <th style="width:18%">ยา &amp; Indication</th>
            <th style="width:20%">Dose หลัก / ปรับไต-ตับ</th>
            <th style="width:22%">ADR เด่น</th>
            <th style="width:18%">Contraindication</th>
            <th style="width:22%">DDI สำคัญ</th>
          </tr>
        </thead>
        <tbody>
          <tr>
            <td><strong class="rx-recall-toggle" onclick="this.classList.toggle('revealed')">Generic Name</strong><br>Indication หลัก</td>
            <td class="num">Initial / Target<br>eGFR cutoff</td>
            <td><span class="rx-recall-mask" data-rx-widget="recall-mask">ADR สำคัญ</span></td>
            <td>ข้อห้ามใช้เด็ดขาด</td>
            <td>CYP / Transporter / Electrolyte DDI</td>
          </tr>
        </tbody>
      </table>
    </div>
  </article>

  <!-- CHAPTER 04: PHARMACOTHERAPY (Thai Guideline + International Diff + Decision Tree) -->
  <article id="chapter-04" class="editorial-page hidden">
    <header class="chapter-header">
      <div class="chapter-num">04</div>
      <div>
        <div class="section-tag">Evidence-Based Guideline</div>
        <h2 class="chapter-title">Pharmacotherapy อ้างอิง Guideline</h2>
      </div>
    </header>
    <h3 class="section-heading"><span>4a นิยาม เกณฑ์วินิจฉัย และเป้าหมายการรักษา</span><span class="section-tag">Thai Guideline First</span></h3>
    <div class="callout teal">ยึด <strong>Thai Guideline (ระบุปี พ.ศ.)</strong> เป็นหลัก</div>
    <div class="callout warn"><strong>Thai vs International Guideline:</strong> ระบุจุดต่างสำคัญเทียบ ADA / AHA-ACC / KDIGO / GINA / GOLD / ESC / IDSA</div>

    <h3 class="section-heading"><span>4b การเลือกยาและ Interactive Decision Tree</span><span class="section-tag">Drug Selection</span></h3>
    <div class="rx-widget-card" data-rx-widget="decision-tree">
      <div style="display:flex;flex-wrap:wrap;gap:6px;margin-bottom:10px;">
        <button type="button" class="rx-dt-btn active" data-rx-branch="std">ผู้ป่วยทั่วไป (First-line)</button>
        <button type="button" class="rx-dt-btn" data-rx-branch="ckd">ไตเสื่อม (eGFR &lt; 30)</button>
        <button type="button" class="rx-dt-btn" data-rx-branch="preg">ตั้งครรภ์ / ให้นม</button>
      </div>
      <div data-rx-panel="std" class="callout teal"><strong>ผู้ป่วยทั่วไป:</strong> สูตรยา First-line และลำดับการเพิ่มยา</div>
      <div data-rx-panel="ckd" class="callout warn" style="display:none"><strong>CKD / eGFR &lt; 30:</strong> ยาที่ต้องเลี่ยงและตัวเลือกทดแทน</div>
      <div data-rx-panel="preg" class="callout danger" style="display:none"><strong>ตั้งครรภ์:</strong> ยาที่ห้ามใช้และยาที่ปลอดภัย</div>
    </div>

    <h3 class="section-heading"><span>4c กลุ่มผู้ป่วยพิเศษและข้อแนะนำอื่นตาม Guideline</span><span class="section-tag">Special Populations</span></h3>
    <div class="callout">แบ่งหัวข้อย่อยชัดเจน: Renal, Hepatic, Elderly, Pregnancy/Lactation, Comorbidities, Non-pharmacologic, Monitoring</div>
  </article>

  <!-- CHAPTER 05: SUMMARY (Flexible Modules) -->
  <article id="chapter-05" class="editorial-page hidden">
    <header class="chapter-header">
      <div class="chapter-num">05</div>
      <div>
        <div class="section-tag">Key Takeaways</div>
        <h2 class="chapter-title">จุดสำคัญสรุปรวม</h2>
      </div>
    </header>
    <h3 class="section-heading"><span>5.1 High-Yield Pearls &amp; Exam Traps</span><span class="section-tag">Must-Know</span></h3>
    <div class="callout teal">สรุปหลักการสำคัญที่ต้องจำให้แม่น 5–10 ข้อ</div>
    <div class="callout danger">กับดักข้อสอบ / คำลวงที่พบบ่อย</div>
    <!-- Optional Modules: Monitoring/OSPE Red Flags Table, Mini Flip Cards (data-rx-widget="flip-card"), One-Page Cheat Sheet -->
  </article>

  <script>
    const CHAPTERS = ['01', '02', '03', '04', '05'];
    let recallActive = false;
    function selectChapter(target) {
      CHAPTERS.forEach((num, idx) => {
        const page = document.getElementById('chapter-' + num);
        if (!page) return;
        const show = target === 'all' || target === num;
        page.classList.toggle('hidden', !show);
        page.classList.toggle('print-break', target === 'all' && idx > 0);
      });
      [...CHAPTERS, 'all'].forEach((k) => {
        const btn = document.getElementById('tab-' + k);
        if (btn) btn.classList.toggle('active', k === target);
      });
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
    function toggleRecallMode() {
      recallActive = !recallActive;
      document.body.classList.toggle('recall-mode', recallActive);
      const btn = document.getElementById('btnRecallAll');
      if (btn) {
        btn.classList.toggle('active', recallActive);
        btn.textContent = recallActive ? 'แสดงคำตอบทั้งหมด' : 'ฝึกจำ Active Recall';
      }
      if (!recallActive) {
        document.querySelectorAll('.rx-recall-toggle').forEach((el) => el.classList.remove('revealed'));
      }
    }
  </script>
</body>
</html>
```

---

### Template B: Quick 1-Page Sheet
เหมาะสำหรับสรุป **Product** (Excipients, Titration, GMP, Calculations), **SAP** (กฎหมาย, RDU, Pharmacoeconomics, Biostats), หรือ **CC2** (ฉลากช่วย, Red Flags, ขนาดยาเด็ก) ให้จบในหน้า A4 เดียว

```html
<!DOCTYPE html>
<html lang="th">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>Quick Sheet — PLE-CC</title>
  <link href="https://fonts.googleapis.com/css2?family=Bai+Jamjuree:wght@400;500;600;700&family=IBM+Plex+Mono:wght@500;600&family=Noto+Sans+Thai:wght@400..700&display=swap" rel="stylesheet">
  <style>
    :root {
      --bg: #F6F5F1; --paper: #FFFFFF; --ink: #1C2320; --ink-soft: #555C54;
      --border: #E4E2DA; --accent: #0E7490; --accent-soft: #ECFEFF;
    }
    *, *::before, *::after { box-sizing: border-box; }
    body { margin: 0; background: var(--bg); color: var(--ink); font-family: 'Bai Jamjuree', 'Noto Sans Thai', sans-serif; line-height: 1.55; }
    .editorial-page { max-width: 820px; margin: 16px auto; background: var(--paper); border: 1px solid var(--border); border-radius: 12px; padding: 24px; }
    .sheet-head { border-bottom: 1.5px solid var(--ink); padding-bottom: 10px; margin-bottom: 16px; display: flex; justify-content: space-between; align-items: baseline; gap: 8px; flex-wrap: wrap; }
    .sheet-head h1 { margin: 0; font-size: 1.3rem; font-weight: 600; }
    .sheet-meta { font-family: 'IBM Plex Mono', monospace; font-size: 0.75rem; color: var(--accent); font-weight: 600; }
    .grid-2 { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 12px; margin: 12px 0; }
    .box { background: var(--bg); border: 1px solid var(--border); border-radius: 8px; padding: 12px; font-size: 0.88rem; }
    .med-table { width: 100%; border-collapse: collapse; font-size: 0.86rem; margin-top: 10px; }
    .med-table th { text-align: left; background: var(--accent-soft); padding: 7px 8px; border-bottom: 1px solid var(--accent); }
    .med-table td { padding: 7px 8px; border-bottom: 1px solid var(--border); vertical-align: top; }
    .num { font-family: 'IBM Plex Mono', monospace; font-variant-numeric: tabular-nums; }
    @media (max-width: 640px) { .editorial-page { margin: 8px; padding: 14px; } .grid-2 { grid-template-columns: 1fr; } }
    @media print {
      @page { size: A4 portrait; margin: 10mm; }
      body { background: #FFFFFF !important; -webkit-print-color-adjust: exact !important; print-color-adjust: exact !important; }
      .editorial-page { max-width: 100% !important; margin: 0 !important; padding: 0 !important; border: none !important; }
      .no-print { display: none !important; }
    }
  </style>
</head>
<body>
  <article id="chapter-01" class="editorial-page">
    <header class="sheet-head">
      <h1>ชื่อหัวข้อ Quick Sheet (1 หน้า A4)</h1>
      <span class="sheet-meta">PLE-CC1 · Product / SAP / CC2</span>
    </header>
    <div class="grid-2">
      <div class="box"><strong>หลักการ / สูตรสำคัญ</strong><br>เนื้อหาสั้นกระชับพร้อมหน่วย</div>
      <div class="box"><strong>ข้อสอบชอบหลอก</strong><br>จุดต่างหรือข้อควรระวัง</div>
    </div>
    <table class="med-table">
      <thead><tr><th>รายการ</th><th>หน้าที่ / เกณฑ์</th><th>จุดเน้น</th></tr></thead>
      <tbody><tr><td>ตัวอย่าง</td><td>อธิบายสั้น ๆ</td><td class="num">1–2%</td></tr></tbody>
    </table>
  </article>
</body>
</html>
```

---

## 4. Interactive Widgets ที่ระบบรองรับอัตโนมัติ

`assets/infographic-hub.js` จะฉีด CSS/JS เสริมเข้าไปใน `iframe` ให้ทำงานทันที (และในโหมด `พิมพ์ A4` จะ **คลี่แสดงทุก panel** ของ `data-rx-panel` และ `data-dt-panel` พร้อมเปิดเฉลย Active Recall และ Flip Card อัตโนมัติ):

1. **Image Lightbox (ซูมภาพอัตโนมัติ):** ทุก `<img>` ในเอกสารคลิกขยายซูมด้วย wheel/pinch และกด `Esc` ปิดได้ (ถ้าไม่ต้องการให้ภาพใดซูม ให้เติม `data-no-lightbox`).
2. **Active Recall Mask (ปิดซ่อนคำสำคัญแล้วคลิกเฉลย):**
   ```html
   <span class="rx-recall-mask" data-rx-widget="recall-mask">Abacavir (ABC)</span>
   ```
3. **Interactive Mechanism Explorer / Decision Tree:**
   ```html
   <div class="rx-widget-card" data-rx-widget="decision-tree">
     <button type="button" class="rx-dt-btn active" data-rx-branch="opt1">CrCl ≥ 60</button>
     <button type="button" class="rx-dt-btn" data-rx-branch="opt2">CrCl &lt; 30</button>
     <div data-rx-panel="opt1">ใช้สูตรมาตรฐานได้</div>
     <div data-rx-panel="opt2" style="display:none">ปรับขนาดยาตามไต</div>
   </div>
   ```
4. **Flip Card (การ์ดคำถาม-เฉลยในเนื้อหา):**
   ```html
   <div class="rx-flip-card" data-rx-widget="flip-card">
     <div class="rx-flip-q">คำถามทบทวน</div>
     <div class="rx-flip-a">เฉลย</div>
   </div>
   ```
5. **Mini Clinical Calculator (`CrCl` Cockcroft-Gault):**
   ```html
   <div class="rx-widget-card no-print" data-rx-widget="mini-calc" data-rx-formula="crcl">
     <select name="sex"><option value="M">ชาย</option><option value="F">หญิง</option></select>
     <input type="number" name="age" placeholder="อายุ">
     <input type="number" name="weight" placeholder="น้ำหนัก kg">
     <input type="number" step="0.1" name="scr" placeholder="SCr mg/dL">
     <strong data-rx-output>—</strong>
   </div>
   ```
6. **Print A4 Bridge:** ปุ่ม `พิมพ์ A4` ใน Reader จะเรียก `selectChapter('all')` อัตโนมัติ, ซ่อนปุ่มแท็บและปุ่มสลับเงื่อนไข, และคลี่ทุก `[data-rx-panel]`, `[data-dt-panel]`, `.rx-recall-mask`, `.rx-flip-a` ออกมาครบถ้วน

---

## 5. แนวทางภาพประกอบ Medical Diagram & สูตร Prompt

- **ห้ามฝัง Base64 (`data:image/...`) ในไฟล์ HTML เด็ดขาด** เพราะทำให้โหลดช้าและเกินขนาด DB
- **วิธีแนบภาพที่ถูกต้อง:**
  1. อัปโหลดผ่านแผง **`แทรกภาพ`** ใน `infographic-studio.html` (ลากวาง หรือกด `Ctrl+V` ภาพจากคลิปบอร์ด → บีบอัดเป็น WebP ≤ `1200px` ขึ้น Supabase Storage CDN อัตโนมัติ)
  2. หรือภาพอ้างอิงหลักของ repo เก็บไว้ที่ `images/infographics/<slug>-<name>.webp` แล้วอ้างอิง `./images/infographics/<slug>-<name>.webp` (ตัวอย่างจริง: `images/infographics/hiv-life-cycle-moa.webp`, `1344×756`, `124.6 KB`)

### สูตร Prompt สร้างภาพ Medical Diagram (สไตล์ Nature Reviews)
คัดลอกไปใช้กับเครื่องมือสร้างภาพ โดยเปลี่ยนเฉพาะส่วน `[...]` แล้วบันทึกเป็น WebP ขนาด `1344×756` (16:9):

```text
Clean, publication-grade Nature Reviews-style medical schematic diagram on a pure white (#FFFFFF) background.
Aspect ratio 16:9 landscape, crisp flat vector illustration with subtle soft shadows, zero clutter, generous whitespace.
Subject: [ระบุกลไก/วงจร/อวัยวะ เช่น 7-step HIV-1 Life Cycle inside a CD4+ T-lymphocyte / Renin-Angiotensin-Aldosterone System (RAAS)].
Number each step sequentially with small dark teal (#0E7490) circular badges (1, 2, 3...).
Show drug class inhibition targets using clean muted crimson (#B91C1C) flat T-bar arrows (⊣) with crisp rounded pill labels listing exact drug classes and key abbreviations: [เช่น ACEi (-pril), ARB (-sartan), MRA, SGLT2i].
Palette restricted to clinical teal (#0E7490), slate gray (#334155), soft ice blue (#E0F2FE), warm amber highlight (#D97706), and muted crimson (#B91C1C) for inhibition only.
Sans-serif English typography only, strictly accurate medical spelling, high contrast, print-ready for A4 PDF. No cartoon mascots, no glowing neon effects, no watermarks.
```

---

## 6. Master AI Prompt (สร้าง HTML ตามมาตรฐาน Clinic 5 บท / Quick Sheet)

คัดลอกข้อความนี้ไปสั่ง AI (Gemini / Claude / GPT) แล้วกรอกข้อมูลใน `[...]` ให้ครบ:

```text
สร้างเอกสาร HTML แบบไฟล์เดียวพร้อมวางลงระบบ คลังสรุปเนื้อหา PLE-CC Flashcard โดยยึดมาตรฐานต่อไปนี้:

ข้อมูลหัวข้อ:
- ชื่อโรค/หัวข้อ: [เช่น Heart Failure (HFrEF & HFpEF)]
- สายวิชา (Track): [Clinic / Product / SAP]
- แม่แบบ: [Template A: Clinic 5 บท / Template B: Quick 1-Page Sheet]
- Thai Guideline หลัก (ระบุปี พ.ศ.): [เช่น แนวทางเวชปฏิบัติภาวะหัวใจล้มเหลวของประเทศไทย]
- International Guideline สำหรับเทียบจุดต่าง: [เช่น AHA/ACC/HFSA 2022, ESC 2023]
- จุดเน้นออกสอบ PLE-CC1/CC2: [ระบุหัวข้อย่อย]

หากเลือก Template A (Clinic 5 บท) ให้เรียงเนื้อหาตามลำดับนี้ทุกบท:
- บทที่ 01 Pathophysiology ของโรค: สาเหตุ กลไกการเกิดโรค ความเชื่อมโยงอาการแสดงและเป้าหมายการรักษา
- บทที่ 02 Pharmacology ของยา (เน้นตามกลุ่มยา):
  - 2a เว้นช่อง <figure> สำหรับภาพ WebP สไตล์ Nature Reviews ด้านบน + สร้าง Interactive Mechanism Explorer ด้านล่างด้วย data-rx-widget="decision-tree" และปุ่ม data-rx-branch / data-rx-panel ให้กดเลือกดูว่ายากลุ่มไหนออกฤทธิ์ยับยั้งตรงไหน
  - 2b ตารางเปรียบเทียบระดับกลุ่มยา (Drug Class Comparison)
- บทที่ 03 Drug Details อย่างละเอียด:
  - แยกหัวข้อตาม Drug Class
  - ใช้ตาราง 5 คอลัมน์มาตรฐาน: ยา & Indication | Dose หลัก / ปรับไต-ตับ | ADR เด่น | Contraindication | DDI สำคัญ
  - ใส่ปุ่ม Active Recall toggle และครอบจุดสำคัญด้วย <span class="rx-recall-mask" data-rx-widget="recall-mask">...</span>
- บทที่ 04 Pharmacotherapy อ้างอิง Guideline:
  - ยึด Thai Guideline เป็นหลัก + กล่อง Highlight "Thai vs International Guideline" แสดงจุดต่างสำคัญ
  - 4a นิยาม เกณฑ์วินิจฉัย การแบ่งระยะ และเป้าหมายการรักษา
  - 4b การเลือกยา (First-line / Second-line / Stepwise) พร้อม Interactive Decision Tree (data-rx-widget="decision-tree") กดเลือกเงื่อนไขผู้ป่วย เช่น eGFR < 30, Pregnancy, ASCVD/HF
  - 4c จุดสำคัญอื่นตาม Guideline แบ่งกลุ่มชัดเจน (Renal, Hepatic, Elderly, Pregnancy/Lactation, Comorbidities, Non-pharmacologic, Monitoring)
- บทที่ 05 จุดสำคัญสรุปรวม:
  - ใส่ High-Yield Pearls + กับดักข้อสอบ (Exam Traps) เป็นแกนหลัก และเลือกเสริม Monitoring/OSPE Red Flags (CC2), Mini Flip Cards (data-rx-widget="flip-card"), หรือ One-Page Cheat Sheet ตามความเหมาะสมของโรคนั้น

ข้อบังคับด้านดีไซน์และเทคนิค:
1. ใช้ฟอนต์ Google Fonts: Bai Jamjuree, Noto Sans Thai และ IBM Plex Mono (tabular-nums สำหรับตัวเลขและขนาดยา)
2. ใช้ชุดสี PLE-CC Flashcard: bg #F6F5F1, paper #FFFFFF, ink #1C2320, ink-soft #555C54, border #E4E2DA, accent #0E7490 (soft #ECFEFF), warn #B45309/#FEF3C7, danger #B91C1C/#FEE2E2
3. ห้ามใช้ emoji ในปุ่มหรือหัวข้อ UI, ห้ามใช้ side-stripe border หนากว่า 1px, ห้ามใช้ gradient text, ห้ามใส่ Base64 image
4. ใช้ภาษาอังกฤษสำหรับศัพท์ทางเทคนิค เภสัชวิทยา กลไกยา และชื่อโรคโดยตรง
5. สร้าง <nav class="chapter-nav no-print"> พร้อมฟังก์ชัน selectChapter('01'..'05'|'all') และ <article id="chapter-XX" class="editorial-page">
6. ใส่ @media print สำหรับ A4 portrait (margin 12mm 11mm, .print-break คั่นบทเมื่อแสดงทั้งหมด, คลี่ทุก [data-rx-panel] อัตโนมัติ, ซ่อนปุ่มสลับ, break-inside: avoid บนตาราง/callout/figure)
7. รองรับมือถือ 390px โดยไม่เกิด horizontal overflow (ห่อตารางด้วย .table-wrap { overflow-x: auto })
8. ส่งออกเป็นโค้ด HTML สมบูรณ์ตั้งแต่ <!DOCTYPE html> ถึง </html>
```

---

## 7. ขั้นตอนการอัปโหลดและเผยแพร่ผ่าน `infographic-studio.html`

1. **เข้าสู่ระบบ Admin:** เปิด `infographic-studio.html` และล็อกอินด้วยบัญชี **Cloud Admin** (`admin` หรือ `maxnum`) รหัสผ่านชุดเดียวกับระบบ **PLE-CC Quiz**
2. **นำเข้าโค้ด HTML:** กด **`สร้างเรื่องใหม่`** แล้ววางโค้ด HTML (`Ctrl+V`) ในช่อง Editor หรือลากไฟล์ `.html` มาวาง / กด **`Import .html`**
3. **อัปโหลดภาพประกอบ:** กด **`แทรกภาพ`** → ลากไฟล์รูปหรือกด `Ctrl+V` วางภาพ → ระบบจะแปลงเป็น WebP ≤ `1200px` อัปโหลดขึ้น Supabase Storage และแทรกแท็ก `<figure>` ตรงตำแหน่งเคอร์เซอร์อัตโนมัติ
4. **กรอก Metadata Drawer:** ระบุ `Title`, `Slug`, `Top Tag`, `Bank`, `Track` และเลือก `Topic` ให้ตรงกับ **Canonical Blueprint** เป๊ะ
5. **ตรวจสอบและเผยแพร่:** สลับดูตัวอย่างที่ `Desktop`, `iPad 820`, `Mobile 390` → ทดสอบคลิก Interactive Mechanism Explorer, Decision Tree และ Active Recall → กด **`บันทึก Draft`** (`Ctrl+S`) → กด **`Publish ออนไลน์`** → เปิดดูหน้าผู้เรียนจริงและทดสอบ `พิมพ์ A4` (ตรวจว่าทุก panel ของ Interactive คลี่ออกครบ!)
6. **การย้อนเวอร์ชัน (Rollback):** กด **`ประวัติ`** เพื่อดูย้อนหลัง 15 เวอร์ชัน แล้วกด **`ย้อนใช้เวอร์ชันนี้`** ได้ทันที

---

## 8. Pre-Publish Quality Checklist

- [ ] สำหรับสาย **Clinic**: ครบ 5 บท (`01 Pathophysiology`, `02 Pharmacology + Interactive MoA`, `03 Drug Details 5 คอลัมน์ + Active Recall`, `04 Pharmacotherapy ยึด Thai Guideline + เทียบ International + Decision Tree`, `05 จุดสำคัญสรุปรวม`)
- [ ] ใช้ศัพท์เทคนิคภาษาอังกฤษโดยตรง (ไม่ทับศัพท์ไทยแปลก ๆ) และตรวจสอบขนาดยา/ข้อห้ามใช้แล้ว
- [ ] ไม่มี Base64 image ฝังใน HTML (`src="data:image..."` = 0 จุด)
- [ ] `Topic` และ `Track` ตรงกับ Canonical Blueprint ของ Flashcard และ Quiz
- [ ] ทดสอบ Print Preview ขนาด A4 Portrait แล้วทุก Interactive panel คลี่แสดงครบ ไม่โดนตัดตาราง
- [ ] ทดสอบบน `1280px` และ `390px` แล้วไม่เกิด horizontal overflow และอ่านสบายตา
- [ ] ลองกดปุ่ม `ฝึกทำข้อสอบหัวข้อนี้` และ `ทบทวน Flashcard` ยืนยันว่าเปิดถูกหมวด
