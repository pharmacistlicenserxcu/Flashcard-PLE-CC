# DESIGN.md — PLE-CC Flashcard & Clinical Content Summary Hub

**Scope:** Design system specification for both AI coding agents and the RxCU Pharmacy academic/dev team covering every UI surface in `PLE CC Flashcard` (`index.html`, `infographics.html`, `infographic-studio.html`, and Fire Emblem GBA mode boundaries).

**Version:** 1.0 | **Last updated:** 2026-12-31

---

## 1. Product Direction & Identity

- **Product:** Study platform for Chulalongkorn University 5th-year pharmacy students (RxCU84/85) preparing for PLE-CC1 (MCQ) and PLE-CC2 (OSPE), combining spaced-recall flashcards with long-form clinical summaries.
- **Character:** Calm, clinical, exact, warm-paper. Never glossy, neon, or gamified inside academic chrome.
- **World:** A pharmacy reference desk with warm archival paper (`#F6F5F1`), crisp white cards (`#FFFFFF`), ink typography (`#1C2320`), and restrained clinical teal (`#0E7490`).
- **Signature Details (use consistently):**
  1. Track-tinted monochrome SVG subject icon tiles (`.deck-subject-icon`, from Health Icons CC0 & Tabler MIT).
  2. Minimal catalog cards (icon + quiet `%`, title, count, slim `4px` progress bar — tags stay inside Reader view).
  3. Tabular monospace counters (`IBM Plex Mono` with `font-variant-numeric: tabular-nums`) for `%`, counts, versions, and formulas.
  4. Compact `6px` status dots (`.fe-status-dot`) instead of glowing pills or emoji flags.

---

## 2. Color Tokens (Exact Source Values)

All utility pages (`index.html`, `infographics.html`, `infographic-studio.html`) MUST share this single warm-paper neutral ramp. Do not introduce dark-theme jumps on utility views (only `#htmlCodeEditor` inside Studio uses `#0F172A` as a dedicated code editor surface).

### 2.1 Neutrals & Primary Accent

| Role | Token | Hex | Notes |
| --- | --- | --- | --- |
| Page background | `--bg` | `#F6F5F1` | Warm archival paper canvas |
| Elevated surface / Card | `--surface` / `--card` | `#FFFFFF` | Sticky topbars, cards, modals |
| Hairline border | `--border` | `#E4E2DA` | Default card and divider border (`1px`) |
| Strong border | `--border-dark` | `#D0CCC2` | Hover border and secondary emphasis |
| Primary text | `--ink` | `#1C2320` | Headings, active labels, body ink |
| Secondary text | `--ink-soft` | `#555C54` | Subtitles, metadata, inactive tabs |
| Muted text (Hub/Studio) | `--ink-faint` | `#687066` | AA contrast ≥ 4.5:1 on `#FFFFFF` and `#F6F5F1` |
| Muted text (Flashcard) | `--ink-faint` | `#8E948A` | Legacy value in `index.html`; prefer `#687066` for new UI |
| Primary accent | `--accent` | `#0E7490` | Primary buttons, focus ring, active borders |
| Accent hover | `--accent-hover` | `#0C647D` | Button hover state |
| Accent soft surface | `--accent-soft` | `#ECFEFF` | Active subtle pill or icon tile background |

### 2.2 Track Semantic Colors

| Track | Solid / Bar | Soft Tile Background | Accessible Text / Pill |
| --- | --- | --- | --- |
| Clinic | `#0891B2` | `#ECFEFF` | `#0E7490` |
| Product | `#7C3AED` | `#F3E8FF` | `#6D28D9` |
| SAP | `#D97706` | `#FEF3C7` | `#B45309` |
| CC2 | `#0D9488` | `#CCFBF1` | `#0F766E` |

### 2.3 Feedback Colors

| State | Solid | Soft Background | Border |
| --- | --- | --- | --- |
| Confident / Published | `#16A34A` | `#DCFCE7` | `#86EFAC` |
| Unsure / Error / Danger | `#DC2626` | `#FEE2E2` | `#FECACA` |
| Draft status | `#92400E` | `#FEF3C7` | `#FDE68A` |

---

## 3. Typography, Spacing & Geometry

### 3.1 Font Families
- **UI & Thai prose:** `'Bai Jamjuree', 'Noto Sans Thai', -apple-system, BlinkMacSystemFont, sans-serif`
- **Figures, percentages, timers, slugs, code:** `'IBM Plex Mono', ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace` with `font-variant-numeric: tabular-nums`.
- **Weights:** `400` (body), `500` (controls/meta), `600` (headings/buttons/emphasis). Avoid `700–900` across chrome except tiny badges if needed.
- **Line length:** Cap long-form clinical prose around `65–75ch`. Apply `text-wrap: balance` on headings where helpful.

### 3.2 Spacing & Border Radius
- **Spacing grid:** Multiples of `4px` (`4, 8, 12, 16, 20, 24, 32`).
- **Control height:** `34px`–`36px` in topbars (`32px` on narrow mobile `≤ 520px`); `38px`–`40px` for search/form inputs.
- **Radii (nested radius discipline):**
  - Small pills / inner chips: `6px`
  - Controls / buttons / inputs: `8px`
  - Subject icon tiles: `9px`
  - Cards (`.deck-card`, `.infographic-card`): `12px`
  - Modals / Gate card: `14px`–`20px`
  - Progress bars: `4px` height, `2px` radius

### 3.3 Motion & Z-Index
- **Easing:** `--ease: cubic-bezier(0.22, 1, 0.36, 1)`
- **Durations:** `120–150ms` hover/press, `200ms` state transitions. Never use `transition: all`.
- **Allowed animated properties:** `color`, `background-color`, `border-color`, `opacity`, `transform`. Never animate `width`, `height`, `top`, `left`, or large blurs.
- **Mandatory reduced motion:** Every stylesheet must include:
  ```css
  @media (prefers-reduced-motion: reduce) {
    *, *::before, *::after {
      transition-duration: 0.01ms !important;
      animation-duration: 0.01ms !important;
    }
  }
  ```
- **Semantic z-index scale:** sticky topbar `40` → toast `60` → modal backdrop `800–900` → lightbox `1000`.

---

## 4. Iconography Standards (`/unslop`)

1. **Zero emojis in UI chrome.** Never put emojis in buttons, topbars, tabs, section headings, toast messages, or status badges.
2. **Action / navigation icons:** Monochrome inline SVG (`14–16px`, `viewBox="0 0 24 24"`, `fill="none"`, `stroke="currentColor"`, `stroke-width="1.75"`, `stroke-linecap="round"`, `stroke-linejoin="round"`).
3. **Subject icons (shared from `PLE CC Quiz`):**
   - Source files: `assets/lobby-art/subjects.js` (`window.quizSubjectArt`, Health Icons CC0 + Tabler MIT) and `assets/lobby-art/LICENSE-Tabler.txt`.
   - Resolver: `assets/lobby-art/subject-icon-helper.js` exposing `window.getFlashcardSubjectIconSvg(nameOrTopic, track)`.
   - Handles Clinic/Product/SAP aliases (e.g., `Musculoskeleton` → `musculoskeletal`, `Law Ethics` → `law & regulations ethics`) plus Thai CC2 station icons (`ฉลากช่วย`, `Red Flags`, `หญิงตั้งครรภ์`, `อายุขั้นต่ำ`).
   - Container geometry (`.deck-subject-icon`): `36×36px` desktop (`38×38px` in Hub CSS or `36px` parity), `32×32px` mobile (`≤ 640px`), `padding: 6px` (`5px` mobile), `border-radius: 9px`, track-tinted background and pill color.
   - Never animate `<img>` or `.deck-subject-icon svg` on hover.

---

## 5. Surface Specifications (4 Surfaces)

### Surface 1: Flashcard Lobby (`index.html` `#lobbyView`)
- **Max width:** `1160px`, centered, padding `20px 22px 24px` (`14px` on `≤ 640px`).
- **Header right action group:** compact `สรุปเนื้อหา` link button (`.lobby-summary-nav-btn` → `infographics.html`), user pill, and `34×34px` `.icon-btn` actions.
- **Track Switcher (`.track-tabs-bar`):** 5-column segmented bar (`Clinic`, `Product`, `SAP`, `CC2`, `ทั้งหมด`).
- **Quick Tools (`.lobby-quick-tools`):** Equal-height `8px`-radius buttons including `คลังสรุปเนื้อหา` linking to `infographics.html`.
- **Deck Cards (`.deck-grid` / `.deck-card`):**
  - Desktop: `repeat(auto-fill, minmax(180px, 1fr))`, `gap: 12px`. Mobile (`≤ 640px`): 2 columns, `gap: 8px`.
  - Anatomy (strictly minimal):
    1. Top row: `.deck-subject-icon` (left) + quiet mono `.deck-pct-badge` (right, no pill fill).
    2. Title: `.deck-name` (max 2 lines, `overflow-wrap: anywhere`, insert `<wbr>` after `/` so long terms like `Gynaecologic/Genitourinary` wrap cleanly).
    3. Footer: `.deck-count` + `4px` `.deck-bar` tinted by track.
  - Hover: shift border color to the card's track solid color. No `transform: translateY` or `scale`.

### Surface 2: Study View, Browse View & Admin Paper Editor (`index.html`)
- **Study Topbar:** `Lobby` back button (left), deck title/subtitle (center), right controls including `#feTopbarToggleBtn` and `#btnToggleFlipAnim` (`34px` height, switches 3D flip vs `body.no-anim` instant flip via `localStorage['pharmacu_fc_no_anim_v1']`).
- **KaTeX Math:** Rendered via local offline `vendor/katex/` (no external CDN dependency).
- **Admin Paper Editor:** Uses `assets/flashcard-paper-editor.js` and pattern toolbar / `[RAW]` toggle. Restricted to `ALLOWED_ADMIN_USERS`.

### Surface 3: คลังสรุปเนื้อหา Hub, Reader & Studio
- **Official Naming Rule:** Always use **`คลังสรุปเนื้อหา`** (compact nav button: **`สรุปเนื้อหา`**). Never use `"คลังสรุปภาพ"`.
- **Catalog Hub (`infographics.html`, `assets/infographic-hub.css`, `assets/infographic-hub.js`):**
  - Sticky white topbar with `หน้าหลัก` (`index.html`) and `จัดการเนื้อหา` (shown when admin session or `fc_admin_flag_v1 === '1'`).
  - Filter bar: TopTag pills (`ทั้งหมด`, `CC1`, `IP1`, `PC1`, `RxCU POI`), Track pills (`ทุกสาย`, `Clinic`, `Product`, `SAP`), search box, mono count summary.
  - Card anatomy (`.infographic-card`): matches Flashcard `.deck-card` 1:1 — SVG icon (left) + quiet mono `%` (right), title only, compact footer (`N บท` + status only when reading/completed), `4px` track-tinted bar. **Do NOT display `CC1`/`Clinic` tags, topic/subtopic lines, or `Interactive` badges on the catalog card.**
- **Isolated Reader (`infographics.html?slug=<slug>`):**
  - Topbar displays `คลังสรุป`, `#readerTopTagBadge` (`CC1`/`IP1`/`PC1`/`RxCU POI`), `#readerTrackBadge` (`Clinic`/`Product`/`SAP`), document title, Read-complete checklist button, `พิมพ์ A4`, `#btnPracticeFlashcard` (`ทบทวน Flashcard` → `index.html?topic=...&track=...`), `#btnPracticeTopic` (`ฝึกทำข้อสอบหัวข้อนี้` → `https://rxcumcq.pharmacistlicense-rxcu.workers.dev/?topic=...&track=...`, opens new tab), and Admin `แก้ไข`.
  - Document renders inside `<iframe id="infographicFrame" sandbox="allow-scripts allow-modals allow-popups allow-same-origin">` via `srcdoc` with runtime enhancer injected by `infographic-hub.js`.
- **Paste-First Studio (`infographic-studio.html`, `assets/infographic-studio.css`, `assets/infographic-studio.js`):**
  - Light-theme Access Guard Gate (`#F6F5F1` backdrop, `#FFFFFF` card) containing the inline **Cloud Admin Sign-In** form (`admin` / `maxnum`, PBKDF2-SHA256 600,000 iterations → `localStorage['ple_pokemon_cloud_login_v1']`).
  - Light-theme topbar, snippet toolbar, metadata drawer, and preview stage. Only `#htmlCodeEditor` uses dark `#0F172A` background.
  - No emojis in toolbar buttons, status pills, or dropdown options.

### Surface 4: Fire Emblem GBA Gamification Mode (`assets/fe/*`)
Clear boundary separates **Game Arena** from **Application Chrome**:
- **Inside `#feBattleArena` & FE modals (`Hero Compendium`, `Bag & Convoy`, `Anna's Armory`, `Map`):**
  - Authentic GBA pixel-art sprites, battleframes, icons (`assets/fe/ui/icons/*.png` with `image-rendering: pixelated`), navy HUD, and gold frame borders are intentional.
  - Weapon/item trait pills (`.fe-cond-pill`) and `Atk x2` readouts MUST remain emoji-free plain text.
- **Outside `#feBattleArena` (Flashcard shell toggle controls):**
  - `#feLobbyToggleBtn` (`.fe-lobby-toggle`): Flat white button matching `.lobby-tool-btn` (`border-radius: 8px`, `1px` border, zero navy gradient, zero gold glow, zero drop shadow, `15px` inline SVG crossed swords + label + `6px` `.fe-status-dot`).
  - `#feTopbarToggleBtn` (`.fe-topbar-toggle`): `34px` height desktop (`32px` on `≤ 520px`), `8px` radius, `IBM Plex Mono`, `15px` inline SVG + `FE ON`/`FE OFF` + `6px` `.fe-status-dot`. In FE dark topbar mode (`body.fe-theme-active`), uses quiet `rgba(255, 255, 255, 0.08)` background with hairline border `rgba(255, 255, 255, 0.2)`.

---

## 6. Hard Bans & Pre-Ship Checklist

Before committing any UI change in `PLE CC Flashcard`, verify every item below:

- [ ] No emojis in UI chrome, buttons, tabs, badges, or toast messages
- [ ] No `border-left` / `border-right` greater than `1px` as colored card/toast accent stripes
- [ ] No gradient text (`background-clip: text`) or hue-to-hue surface gradients
- [ ] No `<img>` hover transforms or card `hover:scale`
- [ ] No `transition: all` — list explicit properties only
- [ ] No dark-theme jump on utility pages (`infographics.html`, `infographic-studio.html` gate/topbar)
- [ ] `tabular-nums` applied on `%`, counts, timers, and numeric badges
- [ ] `@media (prefers-reduced-motion: reduce)` respected
- [ ] Desktop (`1280×800`) and Mobile (`390×844`) tested with `scrollWidth <= innerWidth`
- [ ] Zero page errors and zero unexpected console errors in Chrome Playwright check
- [ ] Service Worker `CACHE_NAME` bumped in `sw.js` whenever cached JS/CSS/HTML changes
