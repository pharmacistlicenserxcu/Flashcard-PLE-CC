// Fire Emblem GBA & Flashcard Cloud Save Backend (Isolated Private Spreadsheet)
// Completely independent from the Flashcard content sheet and from PLE CC Quiz.
// Modeled on PLE CC Quiz/google_apps_script/PokemonCloud.gs

var FE_CLOUD_TTL_MS = 12 * 60 * 60 * 1000;
var FE_CLOUD_CHUNK = 40000;
var FE_CLOUD_CHUNKS = 23;

function handleFECloud_(data) {
  try {
    var action = String((data && data.action) || '');
    if (action === 'feCloudStatus') {
      var hasSheet = !!PropertiesService.getScriptProperties().getProperty('FE_CLOUD_SHEET_ID');
      return { ok: true, version: 1, initialized: hasSheet };
    }
    if (action === 'feCloudLeaderboardGet') {
      return feCloudLeaderboardGet_(data);
    }
    if (action === 'feCloudSignIn' || action === 'feCloudCreate') {
      return feCloudAuth_(data, action === 'feCloudCreate');
    }

    var secret = PropertiesService.getScriptProperties().getProperty('FE_CLOUD_SECRET');
    var owner = feCloudReadToken_(secret, data && data.token);
    if (!owner) return { ok: false, code: 'sign_in' };

    var db = feCloudBook_(false);
    if (!db) return { ok: false, code: 'unavailable' };

    if (action === 'feCloudProgressRead' || action === 'feCloudProgressWrite') {
      return handleFlashcardProgressCloud_(data, owner, db);
    }
    if (action !== 'feCloudRead' && action !== 'feCloudWrite') {
      return { ok: false, code: 'unknown_action' };
    }

    var saves = feCloudEnsureSheet_(db, 'FE Saves', feCloudChunkHeaders_('Save'));
    if (action === 'feCloudRead') {
      return Object.assign({ ok: true }, feCloudLoad_(saves, owner));
    }

    var payload = feCloudEncodeSave_(data.save);
    if (!payload || !Number.isSafeInteger(data.expectedRevision) || data.expectedRevision < 0) {
      return { ok: false, code: 'invalid_save' };
    }

    return feCloudLocked_(function() {
      var current = feCloudLoad_(saves, owner);
      if (current.revision !== data.expectedRevision) {
        if (current.save === data.save) {
          feCloudUpdateLeaderboard_(db, owner, JSON.parse(current.save), current.savedAt, data.displayName);
          return { ok: true, revision: current.revision, savedAt: current.savedAt };
        }
        return Object.assign({ ok: false, code: 'conflict' }, current);
      }
      var revision = current.revision + 1;
      var savedAt = new Date().toISOString();
      var row = feCloudRow_(saves, owner) || (saves.getLastRow() + 1);
      var cells = feCloudSplitChunks_(payload);
      saves.getRange(row, 1, 1, cells.length + 3).setValues([[owner, revision, savedAt].concat(cells)]);
      feCloudUpdateLeaderboard_(db, owner, JSON.parse(data.save), savedAt, data.displayName);
      return { ok: true, revision: revision, savedAt: savedAt };
    });
  } catch (_) {
    // Never leak credentials, session tokens, or save payloads in logs/responses.
    return { ok: false, code: 'unavailable' };
  }
}

function feCloudLocked_(writeFn) {
  var lock = LockService.getScriptLock();
  if (!lock.tryLock(8000)) return { ok: false, code: 'busy' };
  try {
    var result = writeFn();
    SpreadsheetApp.flush();
    return result;
  } finally {
    lock.releaseLock();
  }
}

function feCloudChunkHeaders_(label) {
  var headers = ['Owner ID', 'Revision', 'Saved at'];
  for (var i = 1; i <= FE_CLOUD_CHUNKS; i++) {
    headers.push(label + ' part ' + i);
  }
  return headers;
}

function feCloudEnsureSheet_(book, name, headers) {
  var sheet = book.getSheetByName(name);
  if (!sheet) {
    sheet = book.insertSheet(name);
    sheet.appendRow(headers);
    sheet.setFrozenRows(1);
  }
  return sheet;
}

function feCloudBook_(create) {
  var props = PropertiesService.getScriptProperties();
  var id = props.getProperty('FE_CLOUD_SHEET_ID');
  if (id) {
    try {
      return SpreadsheetApp.openById(id);
    } catch (_) {
      if (!create) return null;
    }
  }
  if (!create) return null;

  var book = SpreadsheetApp.create('PLE CC Flashcard – Cloud Saves');
  var accounts = book.getSheets()[0];
  accounts.setName('FE Accounts');
  accounts.appendRow(['Username key', 'Owner ID', 'Display Name', 'Salt', 'Password hash', 'Created at', 'Last login']);
  accounts.setFrozenRows(1);

  feCloudEnsureSheet_(book, 'FE Saves', feCloudChunkHeaders_('Save'));
  feCloudEnsureSheet_(book, 'Flashcard Progress', feCloudChunkHeaders_('Progress'));
  feCloudEnsureSheet_(book, 'FE Leaderboard', [
    'Owner ID', 'Display Name', 'Lead Hero ID', 'Lead Class', 'Lead LV',
    'Highest Chapter', 'Tower Floor', 'Total Wins', 'Cards Reviewed', 'Party JSON', 'Updated at'
  ]);

  var newProps = { FE_CLOUD_SHEET_ID: book.getId() };
  if (!props.getProperty('FE_CLOUD_SECRET')) {
    newProps.FE_CLOUD_SECRET = Utilities.getUuid() + Utilities.getUuid();
  }
  props.setProperties(newProps);
  return book;
}

/**
 * Optional helper for Admin: point Cloud Save to a specific existing blank Google Sheet ID.
 */
function setFlashcardCloudSheetId(sheetId) {
  var cleanId = String(sheetId || '').trim();
  if (!cleanId) throw new Error('sheetId is required');
  var book = SpreadsheetApp.openById(cleanId);
  var props = PropertiesService.getScriptProperties();
  var updates = { FE_CLOUD_SHEET_ID: book.getId() };
  if (!props.getProperty('FE_CLOUD_SECRET')) {
    updates.FE_CLOUD_SECRET = Utilities.getUuid() + Utilities.getUuid();
  }
  props.setProperties(updates);
  feCloudEnsureSheet_(book, 'FE Accounts', ['Username key', 'Owner ID', 'Display Name', 'Salt', 'Password hash', 'Created at', 'Last login']);
  feCloudEnsureSheet_(book, 'FE Saves', feCloudChunkHeaders_('Save'));
  feCloudEnsureSheet_(book, 'Flashcard Progress', feCloudChunkHeaders_('Progress'));
  feCloudEnsureSheet_(book, 'FE Leaderboard', [
    'Owner ID', 'Display Name', 'Lead Hero ID', 'Lead Class', 'Lead LV',
    'Highest Chapter', 'Tower Floor', 'Total Wins', 'Cards Reviewed', 'Party JSON', 'Updated at'
  ]);
  SpreadsheetApp.flush();
  return 'Connected FE Cloud Sheet: ' + book.getName() + ' (' + book.getUrl() + ')';
}

function feCloudMac_(secret, value) {
  var mac = Utilities.computeHmacSha256Signature(value, secret, Utilities.Charset.UTF_8);
  return Utilities.base64EncodeWebSafe(mac).replace(/=+$/, '');
}

function feCloudSame_(a, b) {
  if (a.length !== b.length) return false;
  var diff = 0;
  for (var i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

function feCloudToken_(secret, owner) {
  var expires = Date.now() + FE_CLOUD_TTL_MS;
  var body = owner + '.' + expires + '.' + Utilities.getUuid();
  return {
    token: body + '.' + feCloudMac_(secret, 'fe-session:' + body),
    owner: owner,
    expires: expires
  };
}

function feCloudReadToken_(secret, token) {
  if (!secret || typeof token !== 'string' || token.length > 160) return null;
  var items = token.split('.');
  if (items.length !== 4 ||
      !/^[a-f0-9-]{36}$/.test(items[0]) ||
      !/^\d{13}$/.test(items[1]) ||
      Number(items[1]) <= Date.now() ||
      !/^[a-f0-9-]{36}$/.test(items[2])) {
    return null;
  }
  var signature = feCloudMac_(secret, 'fe-session:' + items.slice(0, 3).join('.'));
  return feCloudSame_(signature, items[3]) ? items[0] : null;
}

function feCloudCleanText_(value, maxLen) {
  var cleaned = String(value || '').replace(/[\u0000-\u001f\u007f]/g, '').trim();
  var sliced = Array.from(cleaned).slice(0, maxLen || 32).join('');
  return /^[=+@-]/.test(sliced) ? "'" + sliced : sliced;
}

function feCloudAuth_(data, create) {
  var username = typeof data.username === 'string' ? data.username.trim().toLowerCase() : '';
  var verifier = typeof data.verifier === 'string' ? data.verifier : '';
  if (!/^[a-z0-9][a-z0-9_.-]{2,39}$/.test(username) || username === 'anonymous' || !/^[a-f0-9]{64}$/.test(verifier)) {
    return { ok: false, code: 'credentials' };
  }

  var cache = CacheService.getScriptCache();
  return feCloudLocked_(function() {
    var attemptKey = 'fe_login:' + username;
    var attempts = Number(cache.get(attemptKey)) || 0;
    if (attempts >= 8) return { ok: false, code: 'retry_later' };
    cache.put(attemptKey, String(attempts + 1), 600);

    var signupKey = 'fe_signup_rate';
    var signups = Number(cache.get(signupKey)) || 0;
    if (create && signups >= 30) return { ok: false, code: 'retry_later' };

    var book = feCloudBook_(create);
    if (!book) return { ok: false, code: 'account_missing' };
    var secret = PropertiesService.getScriptProperties().getProperty('FE_CLOUD_SECRET');
    if (!secret) return { ok: false, code: 'unavailable' };

    var accounts = feCloudEnsureSheet_(book, 'FE Accounts', [
      'Username key', 'Owner ID', 'Display Name', 'Salt', 'Password hash', 'Created at', 'Last login'
    ]);
    var usernameKey = 'u:' + feCloudMac_(secret, 'fe-user:' + username);
    var row = feCloudRow_(accounts, usernameKey);
    var nowIso = new Date().toISOString();

    if (!row) {
      if (!create) return { ok: false, code: 'account_missing' };
      var owner = Utilities.getUuid();
      var salt = Utilities.getUuid();
      var displayName = feCloudCleanText_(data.displayName || username, 32) || username;
      var hash = 'h:' + feCloudMac_(secret, 'fe-password:' + salt + ':' + verifier);
      accounts.appendRow([usernameKey, owner, displayName, salt, hash, nowIso, nowIso]);
      cache.put(signupKey, String(signups + 1), 3600);
      cache.remove(attemptKey);
      return Object.assign({ ok: true, created: true, displayName: displayName.replace(/^'/, '') }, feCloudToken_(secret, owner));
    }

    var rowVals = accounts.getRange(row, 2, 1, 4).getValues()[0];
    var existingOwner = String(rowVals[0] || '');
    var existingDisplayName = String(rowVals[1] || username).replace(/^'/, '');
    var existingSalt = String(rowVals[2] || '');
    var expectedHash = String(rowVals[3] || '');
    var actualHash = 'h:' + feCloudMac_(secret, 'fe-password:' + existingSalt + ':' + verifier);

    if (!feCloudSame_(expectedHash, actualHash)) {
      return { ok: false, code: 'credentials' };
    }

    cache.remove(attemptKey);
    if (create) return { ok: false, code: 'already_registered' };
    accounts.getRange(row, 7).setValue(nowIso);
    return Object.assign({ ok: true, displayName: existingDisplayName }, feCloudToken_(secret, existingOwner));
  });
}

function feCloudRow_(sheet, key) {
  var count = sheet.getLastRow() - 1;
  if (count < 1) return 0;
  var found = sheet.getRange(2, 1, count, 1).createTextFinder(String(key)).matchEntireCell(true).findNext();
  return found ? found.getRow() : 0;
}

function feCloudSplitChunks_(payload) {
  var cells = [];
  for (var i = 0; i < FE_CLOUD_CHUNKS; i++) {
    var chunk = payload.slice(i * FE_CLOUD_CHUNK, (i + 1) * FE_CLOUD_CHUNK);
    cells.push(chunk ? 'b:' + chunk : '');
  }
  return cells;
}

function feCloudCompress_(rawStr) {
  var payload = Utilities.base64Encode(Utilities.gzip(Utilities.newBlob(rawStr, 'application/json')).getBytes());
  return payload.length <= FE_CLOUD_CHUNK * FE_CLOUD_CHUNKS ? payload : '';
}

function feCloudEncodeSave_(save) {
  if (typeof save !== 'string' || save.length > 2000000) return '';
  var parsed;
  try { parsed = JSON.parse(save); } catch (_) { return ''; }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return '';
  if (parsed.v !== 1) return '';
  if (parsed.party && !Array.isArray(parsed.party)) return '';
  if (parsed.roster && (typeof parsed.roster !== 'object' || Array.isArray(parsed.roster))) return '';
  return feCloudCompress_(save);
}

function feCloudLoad_(sheet, owner) {
  var row = feCloudRow_(sheet, owner);
  if (!row) return { revision: 0, savedAt: null, save: null };
  var vals = sheet.getRange(row, 2, 1, 2 + FE_CLOUD_CHUNKS).getValues()[0];
  var revision = Number(vals[0]) || 0;
  var savedAt = vals[1] ? new Date(vals[1]).toISOString() : null;
  var parts = vals.slice(2);
  var payload = parts.map(function(part) { return String(part || '').slice(2); }).join('');
  if (!payload) return { revision: revision, savedAt: savedAt, save: null };
  var compressed = Utilities.newBlob(Utilities.base64Decode(payload), 'application/gzip');
  var save = Utilities.ungzip(compressed).getDataAsString('UTF-8');
  return { revision: revision, savedAt: savedAt, save: save };
}

function feCloudUpdateLeaderboard_(book, owner, save, savedAt, displayNameHint) {
  try {
    var sheet = feCloudEnsureSheet_(book, 'FE Leaderboard', [
      'Owner ID', 'Display Name', 'Lead Hero ID', 'Lead Class', 'Lead LV',
      'Highest Chapter', 'Tower Floor', 'Total Wins', 'Cards Reviewed', 'Party JSON', 'Updated at'
    ]);
    var row = feCloudRow_(sheet, owner);
    if (!save || !Array.isArray(save.party) || save.party.length === 0) {
      if (row) sheet.deleteRow(row);
      CacheService.getScriptCache().remove('fe_public_leaderboard_v1');
      return true;
    }

    var roster = (save.roster && typeof save.roster === 'object') ? save.roster : {};
    var partySummary = save.party.slice(0, 5).map(function(unitId) {
      var u = roster[unitId] || {};
      return {
        id: String(unitId || '').slice(0, 40),
        cls: String(u.cls || '').slice(0, 40),
        lv: Math.max(1, Math.min(99, Math.floor(Number(u.lv) || 1)))
      };
    });
    var lead = partySummary[0] || { id: '', cls: '', lv: 1 };
    var name = feCloudCleanText_(save.playerName || displayNameHint || 'Tactician', 24) || 'Tactician';
    var fields = [
      owner,
      name,
      lead.id,
      lead.cls,
      lead.lv,
      Math.max(1, Math.min(9999, Math.floor(Number(save.ch) || 1))),
      Math.max(0, Math.min(999, Math.floor(Number(save.towerFloor) || 0))),
      Math.max(0, Math.floor(Number(save.wins) || 0)),
      Math.max(0, Math.floor(Number(save.cards) || 0)),
      JSON.stringify(partySummary),
      savedAt || new Date().toISOString()
    ];

    var targetRow = row || (sheet.getLastRow() + 1);
    sheet.getRange(targetRow, 1, 1, fields.length).setValues([fields]);
    CacheService.getScriptCache().remove('fe_public_leaderboard_v1');
    return true;
  } catch (_) {
    return false;
  }
}

function feCloudLeaderboardGet_(data) {
  try {
    var book = feCloudBook_(false);
    if (!book) return { ok: true, entries: [], myEntry: null };
    var sheet = book.getSheetByName('FE Leaderboard');
    if (!sheet) return { ok: true, entries: [], myEntry: null };

    var cache = CacheService.getScriptCache();
    var cacheKey = 'fe_public_leaderboard_v1';
    var profiles = null;
    var cached = cache.get(cacheKey);
    if (cached) {
      try { profiles = JSON.parse(cached); } catch (_) {}
    }

    if (!profiles) {
      profiles = [];
      var last = sheet.getLastRow();
      if (last > 1) {
        var rows = sheet.getRange(2, 1, last - 1, 11).getValues();
        rows.forEach(function(r) {
          var owner = String(r[0] || '');
          var displayName = String(r[1] || '').replace(/^'/, '').trim().slice(0, 24);
          if (!owner || !displayName) return;
          var party = [];
          try { party = JSON.parse(String(r[9] || '[]')); } catch (_) {}
          profiles.push({
            owner: owner,
            displayName: displayName,
            leadId: String(r[2] || '').slice(0, 40),
            leadClass: String(r[3] || '').slice(0, 40),
            leadLv: Math.max(1, Math.min(99, Math.floor(Number(r[4]) || 1))),
            chapter: Math.max(1, Math.floor(Number(r[5]) || 1)),
            towerFloor: Math.max(0, Math.floor(Number(r[6]) || 0)),
            wins: Math.max(0, Math.floor(Number(r[7]) || 0)),
            cards: Math.max(0, Math.floor(Number(r[8]) || 0)),
            party: Array.isArray(party) ? party.slice(0, 5) : [],
            updatedAt: String(r[10] || '')
          });
        });
      }
      profiles.sort(function(a, b) {
        return (b.chapter - a.chapter) ||
               (b.wins - a.wins) ||
               (b.cards - a.cards) ||
               (b.leadLv - a.leadLv) ||
               String(b.updatedAt).localeCompare(String(a.updatedAt));
      });
      profiles.forEach(function(p, idx) { p.rank = idx + 1; });
      try { cache.put(cacheKey, JSON.stringify(profiles), 60); } catch (_) {}
    }

    var myOwner = null;
    var secret = PropertiesService.getScriptProperties().getProperty('FE_CLOUD_SECRET');
    if (data && data.token && secret) myOwner = feCloudReadToken_(secret, data.token);

    var toPublic = function(p) {
      if (!p) return null;
      return {
        rank: p.rank,
        displayName: p.displayName,
        leadId: p.leadId,
        leadClass: p.leadClass,
        leadLv: p.leadLv,
        chapter: p.chapter,
        towerFloor: p.towerFloor,
        wins: p.wins,
        cards: p.cards,
        party: p.party
      };
    };

    var myProfile = myOwner ? profiles.find(function(p) { return p.owner === myOwner; }) : null;
    return {
      ok: true,
      entries: profiles.slice(0, 50).map(toPublic),
      myEntry: toPublic(myProfile)
    };
  } catch (_) {
    return { ok: false, code: 'unavailable' };
  }
}
