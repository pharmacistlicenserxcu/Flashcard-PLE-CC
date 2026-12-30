(function () {
  'use strict';

  const DEFAULT_BOOK_SVG =
    '<svg aria-hidden="true" viewBox="0 0 24 24"><g fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="1.8"><path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20"/><path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z"/></g></svg>';

  const RED_FLAG_SVG =
    '<svg aria-hidden="true" viewBox="0 0 24 24"><g fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="1.8"><path d="M4 15s1-1 4-1 5 2 8 2 4-1 4-1V3s-1 1-4 1-5-2-8-2-4 1-4 1z"/><line x1="4" y1="22" x2="4" y2="15"/></g></svg>';

  const PREGNANCY_SVG =
    '<svg aria-hidden="true" viewBox="0 0 24 24"><g fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="1.8"><circle cx="12" cy="8" r="4"/><path d="M6 21v-2a4 4 0 0 1 4-4h4a4 4 0 0 1 4 4v2"/><path d="M12 12v3"/></g></svg>';

  const CHILD_AGE_SVG =
    '<svg aria-hidden="true" viewBox="0 0 24 24"><g fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="1.8"><circle cx="12" cy="12" r="9"/><path d="M9 10h.01M15 10h.01"/><path d="M9.5 15a3.5 3.5 0 0 0 5 0"/></g></svg>';

  const LABEL_SVG =
    '<svg aria-hidden="true" viewBox="0 0 24 24"><g fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="1.8"><path d="M20.59 13.41 13.42 20.58a2 2 0 0 1-2.83 0L2 12V2h10l8.59 8.59a2 2 0 0 1 0 2.82z"/><line x1="7" y1="7" x2="7.01" y2="7"/></g></svg>';

  const KEYWORD_RULES = [
    // Exact / normalized Flashcard & Quiz aliases (Clinic)
    { keys: ['musculoskeleton', 'musculoskeletal', 'musculo', 'bone', 'joint', 'gout', 'osteoporosis', 'osteoarthritis', 'rheumatoid'], art: 'musculoskeletal' },
    { keys: ['cardiovascular', 'cardio', 'heart', 'hypertension', 'htn', 'dyslipid', 'acs', 'vte', 'arrhythmia', 'af'], art: 'cardiovascular' },
    { keys: ['dermatologic', 'dermato', 'skin', 'acne', 'eczema', 'psoriasis', 'urticaria'], art: 'dermatologic' },
    { keys: ['endocrine', 'endocrin', 'diabetes', 'thyroid', 'adrenal', 'obesity', 'metabolic'], art: 'endocrine' },
    { keys: ['gastrointestinal', 'gastro', 'gerd', 'pud', 'ibd', 'hepatitis', 'diarrhea', 'constipation', 'stomach', 'bowel'], art: 'gastrointestinal' },
    { keys: ['hematologic', 'hemato', 'anemia', 'blood', 'coag'], art: 'hematologic' },
    { keys: ['immunologic', 'immuno', 'allergy', 'autoimmune', 'transplant', 'sle'], art: 'immunologic' },
    { keys: ['infectious diseases', 'infectious', 'infect', 'hiv', 'aids', 'arv', 'antimicrobial', 'antibiotic', 'tb', 'virus', 'bacteria', 'fungal', 'sepsis'], art: 'infectious diseases' },
    { keys: ['neurologic', 'neuro', 'epilepsy', 'stroke', 'parkinson', 'migraine', 'pain'], art: 'neurologic' },
    { keys: ['psychiatric', 'psych', 'depression', 'bipolar', 'schizo', 'anxiety', 'insomnia'], art: 'psychiatric' },
    { keys: ['pulmonary', 'pulmon', 'respir', 'asthma', 'copd', 'lung', 'pneumonia'], art: 'pulmonary' },
    { keys: ['gynaecologic/genitourinary', 'gynaecologic/gu', 'gynaecologic', 'genitourinary', 'ob-gyn', 'contracep', 'reproduct', 'bph', 'uti', 'gyne'], art: 'gynaecologic/gu' },
    { keys: ['eye disorder', 'eye', 'ophth', 'glaucoma', 'conjunctiv'], art: 'eye disorder' },
    { keys: ['oncologic', 'oncol', 'cancer', 'tumor', 'chemo', 'oncology'], art: 'oncologic' },
    { keys: ['renal', 'kidney', 'nephro', 'ckd', 'aki'], art: 'renal' },
    { keys: ['medicinal chemistry', 'med chem', 'medicinal', 'sar', 'structure'], art: 'medicinal chemistry' },
    { keys: ['clinical nutrition', 'nutrit', 'tpn', 'vitamin', 'diet'], art: 'clinical nutrition' },
    { keys: ['herbal products', 'สมุนไพรผลิตภัณฑ์'], art: 'herbal products' },
    { keys: ['herbal medicine', 'herbal', 'herb', 'extract', 'botanical', 'phytochem', 'สมุนไพร'], art: 'herbal medicine' },
    { keys: ['toxicology & poisoning', 'others & toxic', 'toxic', 'poison', 'overdose', 'antidote', 'snakebite'], art: 'toxicology & poisoning' },

    // Product Topics
    { keys: ['titrations', 'titrat', 'volumetric', 'assay'], art: 'titrations' },
    { keys: ['chromatography', 'chromat', 'hplc', 'gc', 'tlc'], art: 'chromatography' },
    { keys: ['spectroscopy & optics', 'spectro', 'optic', 'nmr', 'uv', 'ir'], art: 'spectroscopy & optics' },
    { keys: ['preformulation & gmp', 'preform', 'gmp', 'manufactur', 'validation', 'excipient'], art: 'preformulation & gmp' },
    { keys: ['pharmaceutical calc', 'calc', 'isotonic', 'alligation', 'ขนาดยา', 'คำนวณ'], art: 'pharmaceutical calc' },
    { keys: ['solid dosage forms', 'solid', 'tablet', 'capsule', 'granul'], art: 'solid dosage forms' },
    { keys: ['liquid & semisolids', 'liquid', 'semisolid', 'cream', 'ointment', 'suspension', 'emulsion', 'compounding', 'เตรียมยา'], art: 'liquid & semisolids' },
    { keys: ['biopharm & drug release', 'biopharm', 'dissolution', 'release', 'bioavail', 'pharmacokinetic'], art: 'biopharm & drug release' },
    { keys: ['sterile & special forms', 'sterile', 'inject', 'parenteral', 'ophthalmic prep', 'inhaler', 'อุปกรณ์'], art: 'sterile & special forms' },
    { keys: ['biotech products', 'biotech', 'biologic', 'antibody', 'protein', 'vaccine', 'วัคซีน'], art: 'biotech products' },
    { keys: ['food products & qa', 'food', 'qa', 'ผลิตภัณฑ์อาหาร'], art: 'food products & qa' },

    // SAP Topics
    { keys: ['law & regulations ethics', 'law ethics', 'pharmacy laws & ethics', 'law', 'legal', 'ethics', 'fda', 'กฎหมาย', 'จรรยาบรรณ'], art: 'law & regulations ethics' },
    { keys: ['health systems & policy', 'pharmacy administration & system', 'health system', 'policy', 'rdu', 'supply chain', 'formulary', 'ระบบสุขภาพ'], art: 'health systems & policy' },
    { keys: ['pharmacoeconomics', 'economic', 'icer', 'qaly', 'cost', 'เศรษฐศาสตร์'], art: 'pharmacoeconomics' },
    { keys: ['research & biostats', 'research', 'biostat', 'stat', 'epidemiol', 'ebm', 'วิจัย', 'สถิติ'], art: 'research & biostats' },
  ];

  function normalizeLookup(value) {
    return String(value || '')
      .trim()
      .toLowerCase()
      .replace(/^product\s*group\s*\d+:?\s*/i, '')
      .replace(/^\d+\.\s*/, '')
      .split(/[:(（]/)[0]
      .trim();
  }

  function getFlashcardSubjectIconSvg(nameOrTopic, track) {
    const artMap = window.quizSubjectArt;
    const raw = String(nameOrTopic || '').trim();
    const cleaned = normalizeLookup(raw);
    const fullLower = raw.toLowerCase();

    // Special CC2 Thai station icons (clean Tabler-style inline SVGs)
    if (cleaned.includes('ฉลากช่วย') || fullLower.includes('ฉลากช่วย') || fullLower.includes('auxiliary label')) {
      return LABEL_SVG;
    }
    if (cleaned.includes('red flag') || fullLower.includes('ส่งต่อแพทย์') || fullLower.includes('red flag')) {
      return RED_FLAG_SVG;
    }
    if (cleaned.includes('ตั้งครรภ์') || fullLower.includes('ให้นมบุตร') || fullLower.includes('pregnan')) {
      return PREGNANCY_SVG;
    }
    if (cleaned.includes('อายุขั้นต่ำ') || fullLower.includes('ข้อจำกัดในเด็ก') || fullLower.includes('pediatric')) {
      return CHILD_AGE_SVG;
    }

    if (artMap && typeof artMap.get === 'function') {
      // 1. Exact cleaned key match
      if (artMap.has(cleaned)) return artMap.get(cleaned);

      // 2. Keyword / alias rules (checked against cleaned first, then raw lower)
      for (let i = 0; i < KEYWORD_RULES.length; i++) {
        const rule = KEYWORD_RULES[i];
        for (let j = 0; j < rule.keys.length; j++) {
          const k = rule.keys[j];
          if (cleaned === k || cleaned.includes(k) || fullLower.includes(k)) {
            if (artMap.has(rule.art)) return artMap.get(rule.art);
          }
        }
      }

      // 3. Fallback by track
      const t = String(track || '').trim().toLowerCase();
      if (t.includes('prod')) return artMap.get('titrations') || DEFAULT_BOOK_SVG;
      if (t.includes('sap')) return artMap.get('law & regulations ethics') || DEFAULT_BOOK_SVG;
      if (t.includes('cc2')) return artMap.get('solid dosage forms') || DEFAULT_BOOK_SVG;
      return artMap.get('infectious diseases') ? DEFAULT_BOOK_SVG : DEFAULT_BOOK_SVG;
    }

    return DEFAULT_BOOK_SVG;
  }

  window.getFlashcardSubjectIconSvg = getFlashcardSubjectIconSvg;
})();
