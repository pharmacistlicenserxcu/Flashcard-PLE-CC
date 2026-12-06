// Flashcard Study Progress Cloud Sync (Stored in the isolated FE Cloud Spreadsheet)
// Uses timestamp-based per-card merging so reviewing across phone & laptop never loses progress.

function setupFlashcardCloudSheet() {
  var book = feCloudBook_(true);
  var msg = 'PLE CC Flashcard Cloud Sheet Ready!\n' +
    'Name: ' + book.getName() + '\n' +
    'ID: ' + book.getId() + '\n' +
    'URL: ' + book.getUrl();
  Logger.log(msg);
  try { SpreadsheetApp.getUi().alert(msg); } catch (_) {}
  return msg;
}

function fcCloudParseSnapshot_(raw) {
  if (typeof raw !== 'string' || raw.length > 2500000) return null;
  var parsed;
  try { parsed = JSON.parse(raw); } catch (_) { return null; }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return null;
  if (!parsed.p || typeof parsed.p !== 'object' || Array.isArray(parsed.p)) return null;

  var cleanProgress = Object.create(null);
  var entries = Object.entries(parsed.p);
  for (var i = 0; i < entries.length; i++) {
    var cardId = entries[i][0];
    var val = entries[i][1];
    if (!cardId || cardId.length > 240 || !Array.isArray(val) || val.length < 2) continue;
    var status = val[0] === 'c' ? 'c' : (val[0] === 'u' ? 'u' : '');
    var ts = Number(val[1]);
    if (!status || !Number.isFinite(ts) || ts <= 0) continue;
    cleanProgress[cardId] = [status, Math.floor(ts)];
  }

  var last = null;
  if (parsed.last && typeof parsed.last === 'object' && !Array.isArray(parsed.last)) {
    last = {
      cat: String(parsed.last.cat || '').slice(0, 180),
      sub: parsed.last.sub ? String(parsed.last.sub).slice(0, 180) : null,
      idx: Math.max(0, Math.floor(Number(parsed.last.idx) || 0)),
      mode: parsed.last.mode === 'smart' ? 'smart' : 'standard',
      track: String(parsed.last.track || 'clinic').slice(0, 32),
      ts: Math.max(0, Math.floor(Number(parsed.last.ts) || 0))
    };
  }

  return { v: 1, p: cleanProgress, last: last };
}

function fcCloudMergeSnapshots_(previous, incoming) {
  var mergedP = Object.assign(Object.create(null), previous.p || {});
  var entries = Object.entries(incoming.p || {});
  for (var i = 0; i < entries.length; i++) {
    var cardId = entries[i][0];
    var next = entries[i][1];
    var old = mergedP[cardId];
    if (!old || next[1] >= old[1]) {
      mergedP[cardId] = next;
    }
  }

  var prevLast = previous.last || null;
  var nextLast = incoming.last || null;
  var mergedLast = prevLast;
  if (nextLast && (!prevLast || (nextLast.ts || 0) >= (prevLast.ts || 0))) {
    mergedLast = nextLast;
  }

  return { v: 1, p: mergedP, last: mergedLast };
}

function handleFlashcardProgressCloud_(data, owner, book) {
  var action = String(data.action || '');
  return feCloudLocked_(function() {
    var sheet = feCloudEnsureSheet_(book, 'Flashcard Progress', feCloudChunkHeaders_('Progress'));
    var existing = feCloudLoad_(sheet, owner);
    var previous = existing.save
      ? fcCloudParseSnapshot_(existing.save)
      : { v: 1, p: Object.create(null), last: null };
    if (!previous) previous = { v: 1, p: Object.create(null), last: null };

    if (action === 'feCloudProgressRead') {
      return {
        ok: true,
        progress: JSON.stringify(previous),
        revision: existing.revision,
        savedAt: existing.savedAt
      };
    }

    if (action !== 'feCloudProgressWrite') {
      return { ok: false, code: 'unknown_action' };
    }

    var incoming = fcCloudParseSnapshot_(data.progress);
    if (!incoming) return { ok: false, code: 'invalid_save' };

    var merged = fcCloudMergeSnapshots_(previous, incoming);
    var serialized = JSON.stringify(merged);
    if (serialized.length > 2500000) return { ok: false, code: 'invalid_save' };

    if (existing.save === serialized) {
      return {
        ok: true,
        progress: serialized,
        revision: existing.revision,
        savedAt: existing.savedAt
      };
    }

    var payload = feCloudCompress_(serialized);
    if (!payload) return { ok: false, code: 'invalid_save' };

    var revision = existing.revision + 1;
    var savedAt = new Date().toISOString();
    var row = feCloudRow_(sheet, owner) || (sheet.getLastRow() + 1);
    var cells = feCloudSplitChunks_(payload);
    sheet.getRange(row, 1, 1, cells.length + 3).setValues([[owner, revision, savedAt].concat(cells)]);

    return {
      ok: true,
      progress: serialized,
      revision: revision,
      savedAt: savedAt
    };
  });
}
