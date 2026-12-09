(() => {
  const storageKey = 'ple_paper_pattern_v1';
  const palette = { purple: 'ม่วง', red: 'แดง', green: 'เขียว', blue: 'น้ำเงิน', amber: 'ส้ม' };
  const defaults = { structure: true, keywords: true, colors: Object.keys(palette), rules: [] };
  const tags = new Set('B STRONG I EM U SUB SUP DIV P OL UL LI SPAN BR'.split(' '));
  const className = /^fc-(?:kw-(?:red|green|amber|purple|blue)|lbl-(?:red|green|blue|slate)|ctx-(?:row|tag)|badge-(?:exam|case|ans|tip)|paper-break|li(?:-body)?|para|sub-li|sub-mark|num-pill|dot|arrow|sec-hdr|raw-block)$/;
  const colorCss = /^(?:#[\da-f]{3,8}|rgba?\([\d.,%\s]+\)|[a-z]{3,20})$/i;
  const styles = {
    color: colorCss, 'background-color': colorCss, 'font-weight': /^(?:normal|bold|[1-9]00)$/,
    'font-style': /^(?:normal|italic)$/, 'text-decoration': /^(?:none|underline)$/,
    padding: /^(?:\d(?:\.\d+)?px|0)(?: (?:\d(?:\.\d+)?px|0)){0,3}$/,
    'border-radius': /^(?:\d(?:\.\d+)?px|0)$/
  };
  const histories = new WeakMap();
  const byId = id => document.getElementById(id);
  const math = /(\$\$[\s\S]+?\$\$|\$[^$\n]+?\$|\\\([\s\S]+?\\\)|\\\[[\s\S]+?\\\])/;
  let settingsTarget;

  function readSettings() {
    try {
      const saved = JSON.parse(localStorage.getItem(storageKey));
      if (Array.isArray(saved?.rules) && Array.isArray(saved.colors)) return { ...defaults, ...saved };
    } catch (_) {}
    return defaults;
  }

  function cleanHtml(html) {
    const template = document.createElement('template');
    template.innerHTML = html;
    const output = document.createElement('div');
    function copy(source, target) {
      if (source.nodeType === Node.TEXT_NODE) {
        target.append(source.nodeValue);
        return;
      }
      const tag = source.tagName;
      if (['SCRIPT', 'STYLE', 'IFRAME', 'OBJECT', 'SVG', 'MATH', 'TEMPLATE'].includes(tag)) return;
      let destination = target;
      if (tags.has(tag) || tag === 'FONT') {
        destination = document.createElement(tag === 'FONT' ? 'span' : tag.toLowerCase());
        const approved = [...source.classList].filter(name => className.test(name));
        if (tag === 'BR') approved.push('fc-paper-break');
        if (approved.length) destination.className = [...new Set(approved)].join(' ');
        for (const [name, allowed] of Object.entries(styles)) {
          const css = source.style.getPropertyValue(name).trim() ||
            (tag === 'FONT' && name === 'color' ? source.getAttribute('color') || '' : '');
          if (allowed.test(css)) destination.style.setProperty(name, css);
        }
        target.append(destination);
      }
      for (const child of source.childNodes) copy(child, destination);
    }
    for (const child of template.content.childNodes) copy(child, output);
    return output.innerHTML;
  }

  function textNodes(root) {
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    const nodes = [];
    while (walker.nextNode()) nodes.push(walker.currentNode);
    return nodes;
  }

  function decodeLines(text) {
    return text.split(math).map((part, index) => index % 2 ? part :
      part.replace(/\\r\\n|\\n(?!(?:abla|eg|e|eq|ot|u|ewline|ewcommand|ormalfont)\b)|(?<=\s)\/n(?=\s)/g, '\n')).join('');
  }

  function load(id, content = '') {
    const editor = byId(id);
    if (!histories.has(editor)) initialize(editor);
    const source = String(content);
    const stored = source.match(/^\s*\[RICH\]\s*([\s\S]*)$/i) ||
      source.match(/^<div class="fc-rich-block">([\s\S]*)<\/div>$/);
    const markup = stored ? stored[1] : (/<\/?[a-z][^>]*>/i.test(source) ? source :
      formatPlainTextToHtml(decodeLines(source)));
    editor.innerHTML = cleanHtml(markup);
    for (const node of textNodes(editor)) node.nodeValue = decodeLines(node.nodeValue);
    const state = histories.get(editor);
    state.past = [];
    state.future = [];
    state.current = snapshot(editor);
    state.selection = null;
    buttons(editor);
  }

  function serialize(id) {
    const editor = byId(id);
    if (!editor?.textContent.trim()) return '';
    // The existing Sheets writer strips Markdown stars and bare BR tags.
    return '[RICH]\n' + cleanHtml(editor.innerHTML).replace(/\*/g, '&#42;');
  }

  function point(editor, node, offset) {
    const path = [];
    while (node !== editor) {
      path.unshift(Array.prototype.indexOf.call(node.parentNode.childNodes, node));
      node = node.parentNode;
    }
    return { path, offset };
  }

  function snapshot(editor) {
    const selection = window.getSelection();
    const active = selection.rangeCount && editor.contains(selection.anchorNode) && editor.contains(selection.focusNode);
    return {
      html: editor.innerHTML,
      anchor: active ? point(editor, selection.anchorNode, selection.anchorOffset) : null,
      focus: active ? point(editor, selection.focusNode, selection.focusOffset) : null
    };
  }

  function restoreSelection(editor, saved) {
    const selection = window.getSelection();
    const resolve = path => path.reduce((node, index) => node?.childNodes[index], editor);
    const anchor = saved?.anchor && resolve(saved.anchor.path);
    const focus = saved?.focus && resolve(saved.focus.path);
    if (anchor && focus) {
      const length = node => node.nodeType === Node.TEXT_NODE ? node.length : node.childNodes.length;
      selection.setBaseAndExtent(anchor, Math.min(saved.anchor.offset, length(anchor)),
        focus, Math.min(saved.focus.offset, length(focus)));
    } else {
      selection.selectAllChildren(editor);
      selection.collapseToEnd();
    }
  }

  function buttons(editor) {
    const state = histories.get(editor);
    byId(editor.id + 'Undo').disabled = !state.past.length;
    byId(editor.id + 'Redo').disabled = !state.future.length;
  }

  function record(editor) {
    const state = histories.get(editor);
    const next = snapshot(editor);
    if (next.html !== state.current.html) {
      state.past.push(state.current);
      if (state.past.length > 80) state.past.shift();
      state.future = [];
    }
    state.current = next;
    if (next.anchor) state.selection = next;
    buttons(editor);
    schedulePaperLivePreview();
  }

  function history(id, redo = false) {
    const editor = byId(id);
    const state = histories.get(editor);
    const from = redo ? state.future : state.past;
    const to = redo ? state.past : state.future;
    if (!from.length) return;
    to.push(state.current);
    const previous = from.pop();
    editor.innerHTML = previous.html;
    editor.focus();
    restoreSelection(editor, previous);
    state.current = snapshot(editor);
    state.selection = state.current;
    buttons(editor);
    schedulePaperLivePreview();
  }

  function initialize(editor) {
    const state = { past: [], future: [], selection: null, current: snapshot(editor), composing: false };
    histories.set(editor, state);
    const rememberSelection = () => {
      const current = snapshot(editor);
      if (!current.anchor) return;
      state.selection = current;
      if (state.current.html === current.html) state.current = current;
    };
    document.addEventListener('selectionchange', rememberSelection);
    editor.addEventListener('beforeinput', event => {
      if (event.inputType === 'historyUndo' || event.inputType === 'historyRedo') {
        event.preventDefault();
        history(editor.id, event.inputType === 'historyRedo');
      } else {
        rememberSelection();
      }
    });
    editor.addEventListener('input', () => { if (!state.composing) record(editor); });
    editor.addEventListener('compositionstart', () => { state.composing = true; });
    editor.addEventListener('compositionend', () => { state.composing = false; record(editor); });
    editor.addEventListener('keydown', event => {
      const key = event.key.toLowerCase();
      if (!(event.ctrlKey || event.metaKey) || !['z', 'y'].includes(key)) return;
      event.preventDefault();
      history(editor.id, event.shiftKey || key === 'y');
    });
    editor.addEventListener('paste', event => {
      const text = event.clipboardData?.getData('text/plain');
      const html = event.clipboardData?.getData('text/html');
      if (!text && !html) return;
      event.preventDefault();
      const rich = html ? cleanHtml(html) : '';
      if (rich) document.execCommand('insertHTML', false, rich);
      else document.execCommand('insertText', false, decodeLines(text));
    });
    editor.addEventListener('drop', event => event.preventDefault());
  }

  function edit(id, action) {
    const editor = byId(id);
    const state = histories.get(editor);
    if (document.activeElement !== editor) {
      const saved = state.selection;
      editor.focus();
      restoreSelection(editor, saved);
    }
    state.current = snapshot(editor);
    action(editor);
    record(editor);
  }

  function command(id, name, value = null) {
    edit(id, () => {
      document.execCommand('styleWithCSS', false, true);
      document.execCommand(name, false, value);
    });
  }

  function applyPattern(id, mode) {
    const commands = {
      number: ['insertOrderedList'], bullet: ['insertUnorderedList'],
      arrow: ['insertText', ' → '], subitem: ['insertText', '  ↳ ']
    };
    if (commands[mode]) {
      command(id, ...commands[mode]);
    } else if (mode === 'autosplit') {
      edit(id, editor => formatPattern(editor, { structure: true, keywords: false }, false));
    } else {
      edit(id, editor => {
        const selection = window.getSelection();
        if (mode === 'label' || mode === 'tag') {
          const text = selection.toString().trim() || (mode === 'tag' ? 'บริบท' : 'หัวข้อสำคัญ');
          const label = document.createElement('span');
          label.className = mode === 'tag' ? 'fc-ctx-tag' : 'fc-lbl-slate';
          label.textContent = mode === 'label' ? text.replace(/:$/, '') + ':' : text;
          document.execCommand('insertHTML', false, label.outerHTML + '&nbsp;');
        } else {
          const range = selection.getRangeAt(0);
          if (range.collapsed) range.selectNodeContents(editor);
          const fragment = range.extractContents();
          for (const elem of fragment.querySelectorAll('b,i,u,strong,em,font,span')) elem.replaceWith(...elem.childNodes);
          range.insertNode(fragment);
        }
      });
    }
  }

  function keywordMatcher(options) {
    const terms = new Map();
    for (const { cls, list } of flashcardKeywordGroups()) {
      const name = cls.slice('fc-kw-'.length);
      if (!options.colors.includes(name)) continue;
      for (const word of list) if (!terms.has(word.toLowerCase())) terms.set(word.toLowerCase(), name);
    }
    for (const { word, color } of options.rules) terms.set(word.toLowerCase(), color);
    const alternatives = [...terms.keys()].sort((a, b) => b.length - a.length)
      .map(word => word.replace(/[\\^$.*+?()[\]{}|]/g, '\\$&')).join('|');
    const boundary = '[\\p{L}\\p{N}\\p{M}_]';
    return {
      terms,
      expression: alternatives ? new RegExp('(?<!' + boundary + ')(' + alternatives + ')(?!' + boundary + ')', 'giu') : null
    };
  }

  function formatPattern(root, options, resetKeywords = true) {
    if (resetKeywords) {
      for (const node of root.querySelectorAll('[class*="fc-kw-"]')) {
        for (const cls of [...node.classList]) if (cls.startsWith('fc-kw-')) node.classList.remove(cls);
        if (!node.style.length && !node.classList.length) node.replaceWith(...node.childNodes);
      }
      root.normalize();
    }
    const { terms, expression } = options.keywords ? keywordMatcher(options) : {};
    for (const node of textNodes(root)) {
      if (!node.nodeValue.trim() || node.parentElement.closest('.fc-num-pill,.fc-ctx-tag,.fc-sub-mark')) continue;
      let manualColor = false;
      for (let element = node.parentElement; element && element !== root; element = element.parentElement) {
        if (element.style.color || element.style.backgroundColor || element.getAttribute('color')) manualColor = true;
      }
      let changed = false;
      const fragment = document.createDocumentFragment();
      node.nodeValue.split(math).forEach((text, index) => {
        if (index % 2) {
          fragment.append(text);
          return;
        }
        const formatted = options.structure ? splitInlineListsSafe(decodeLines(text), false).replace(/\s*->\s*/g, ' → ') : text;
        if (formatted !== text) changed = true;
        formatted.split('\n').forEach((line, lineIndex) => {
          if (lineIndex) fragment.append(document.createElement('br'));
          let offset = 0;
          if (expression && !manualColor) {
            for (const match of line.matchAll(expression)) {
              const name = terms.get(match[0].toLowerCase());
              if (!(name in palette)) continue;
              fragment.append(line.slice(offset, match.index));
              const mark = document.createElement('span');
              mark.className = 'fc-kw-' + name;
              mark.textContent = match[0];
              fragment.append(mark);
              offset = match.index + match[0].length;
              changed = true;
            }
          }
          fragment.append(line.slice(offset));
        });
      });
      if (changed) node.replaceWith(fragment);
    }
  }

  function applyAuto(id) {
    edit(id, editor => formatPattern(editor, readSettings()));
  }

  function addRule(word = '', currentColor = 'purple') {
    const row = document.createElement('div');
    row.className = 'paper-pattern-rule';
    const input = document.createElement('input');
    input.className = 'paper-input';
    input.placeholder = 'เช่น MRSA';
    input.setAttribute('aria-label', 'คำหรือวลี');
    input.maxLength = 100;
    input.value = word;
    const select = document.createElement('select');
    select.className = 'paper-input';
    select.setAttribute('aria-label', 'สีของคำ');
    for (const [value, label] of Object.entries({ ...palette, none: 'ไม่ลงสี' })) select.add(new Option(label, value));
    select.value = currentColor;
    const remove = document.createElement('button');
    remove.type = 'button';
    remove.className = 'paper-tool-btn';
    remove.textContent = 'ลบ';
    remove.addEventListener('click', () => { row.remove(); previewSettings(); });
    row.append(input, select, remove);
    byId('paperPatternRules').append(row);
    previewSettings();
    return input;
  }

  function readForm() {
    const rules = new Map();
    for (const row of document.querySelectorAll('.paper-pattern-rule')) {
      const word = row.querySelector('input').value.trim();
      if (word) rules.set(word.toLowerCase(), { word, color: row.querySelector('select').value });
    }
    return {
      structure: byId('paperPatternStructure').checked,
      keywords: byId('paperPatternKeywords').checked,
      colors: [...document.querySelectorAll('#paperPatternColors input:checked')].map(input => input.value),
      rules: [...rules.values()]
    };
  }

  function previewSettings() {
    const preview = byId('paperPatternExample');
    preview.textContent = byId('paperPatternSample').value;
    formatPattern(preview, readForm());
  }

  function openSettings(id) {
    settingsTarget = id;
    const options = readSettings();
    const colors = byId('paperPatternColors');
    byId('paperPatternStructure').checked = options.structure;
    byId('paperPatternKeywords').checked = options.keywords;
    colors.replaceChildren();
    const defaultWords = byId('paperPatternDefaultWords');
    defaultWords.replaceChildren();
    for (const { cls, list } of flashcardKeywordGroups()) {
      const term = document.createElement('dt');
      term.className = cls;
      term.textContent = palette[cls.slice('fc-kw-'.length)];
      const examples = document.createElement('dd');
      examples.textContent = list.join(' · ');
      defaultWords.append(term, examples);
    }
    for (const [name, label] of Object.entries(palette)) {
      const control = document.createElement('label');
      const input = document.createElement('input');
      input.type = 'checkbox';
      input.value = name;
      input.checked = options.colors.includes(name);
      control.append(input, ' ' + label);
      colors.append(control);
    }
    byId('paperPatternRules').replaceChildren();
    options.rules.forEach(rule => addRule(rule.word, rule.color));
    previewSettings();
    byId('paperPatternSettings').showModal();
  }

  function saveSettings(apply) {
    try {
      localStorage.setItem(storageKey, JSON.stringify(readForm()));
    } catch (_) {
      showToast('บันทึกค่าตั้งต้นในเบราว์เซอร์ไม่ได้');
      return;
    }
    byId('paperPatternSettings').close();
    if (apply && settingsTarget) applyAuto(settingsTarget);
  }

  window.FlashcardPaper = {
    cleanHtml, load, serialize, history, command, applyPattern, applyAuto,
    openSettings, previewSettings, addRule, saveSettings
  };
})();
