/**
 * Fire Emblem GBA Save Persistence & Google Apps Script Cloud Sync (fe_save_v1).
 * Mirrors localStorage instantly and debounces compact JSON sync to window.GAS_WEBAPP_URL.
 */
(function () {
  const SAVE_PREFIX = 'ple_fe_save_v1_';
  const ENABLED_KEY = 'ple_fe_enabled_v1';
  const SYNC_DEBOUNCE_MS = 2200;

  let syncTimer = null;
  let syncStatus = 'local'; // 'local' | 'syncing' | 'synced' | 'offline'
  let onStatusChange = null;

  function setStatus(s) {
    syncStatus = s;
    if (typeof onStatusChange === 'function') onStatusChange(s);
  }

  function sanitizeUsername(username) {
    const clean = String(username || 'anonymous').trim().toLowerCase();
    return clean || 'anonymous';
  }

  function storageKey(username) {
    return SAVE_PREFIX + sanitizeUsername(username);
  }

  function canCloudSync(username) {
    const u = sanitizeUsername(username);
    return u !== 'anonymous' && /^https:\/\/script\.google\.com\/macros\/s\/[\w-]+\/exec$/.test(window.GAS_WEBAPP_URL || '');
  }

  async function gasRequest(action, payload) {
    const endpoint = window.GAS_WEBAPP_URL;
    if (!endpoint) return { ok: false, code: 'no_endpoint' };
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 9000);
    try {
      const body = JSON.stringify({ action, ...payload });
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'text/plain;charset=UTF-8' },
        credentials: 'omit',
        cache: 'no-store',
        body,
        signal: controller.signal,
        keepalive: action === 'feCloudWrite' && body.length < 58000,
      });
      if (!res.ok) return { ok: false, code: 'http_' + res.status };
      const json = await res.json();
      return json && typeof json.ok === 'boolean' ? json : { ok: false, code: 'invalid_json' };
    } catch (_) {
      return { ok: false, code: 'network_error' };
    } finally {
      clearTimeout(timer);
    }
  }

  const FECloud = {
    isModeEnabled() {
      try {
        const val = localStorage.getItem(ENABLED_KEY);
        return val === null ? true : val === '1';
      } catch (_) {
        return true;
      }
    },
    setModeEnabled(flag) {
      try {
        localStorage.setItem(ENABLED_KEY, flag ? '1' : '0');
      } catch (_) {}
    },
    getSyncStatus() {
      return syncStatus;
    },
    setStatusListener(fn) {
      onStatusChange = fn;
    },
    loadLocal(username) {
      try {
        const raw = localStorage.getItem(storageKey(username));
        if (!raw) return null;
        const parsed = JSON.parse(raw);
        return parsed && parsed.v === 1 ? parsed : null;
      } catch (_) {
        return null;
      }
    },
    saveLocal(username, state) {
      if (!state) return;
      state.updatedAt = Date.now();
      try {
        localStorage.setItem(storageKey(username), JSON.stringify(state));
      } catch (_) {}
    },
    scheduleCloudSave(username, state) {
      this.saveLocal(username, state);
      if (!canCloudSync(username)) {
        setStatus('local');
        return;
      }
      clearTimeout(syncTimer);
      setStatus('syncing');
      syncTimer = setTimeout(async () => {
        const payloadJson = JSON.stringify(state);
        if (payloadJson.length > 48000) {
          setStatus('local');
          return;
        }
        const res = await gasRequest('feCloudWrite', {
          username: sanitizeUsername(username),
          updatedAt: state.updatedAt,
          saveJson: payloadJson,
        });
        setStatus(res.ok ? 'synced' : 'offline');
      }, SYNC_DEBOUNCE_MS);
    },
    async pullFromCloud(username) {
      const localSave = this.loadLocal(username);
      if (!canCloudSync(username) || !navigator.onLine) {
        setStatus('local');
        return localSave;
      }
      setStatus('syncing');
      const res = await gasRequest('feCloudRead', {
        username: sanitizeUsername(username),
      });
      if (!res.ok) {
        setStatus('offline');
        return localSave;
      }
      setStatus('synced');
      if (!res.saveJson) {
        if (localSave) this.scheduleCloudSave(username, localSave);
        return localSave;
      }
      try {
        const cloudSave = JSON.parse(res.saveJson);
        if (!localSave || (cloudSave.updatedAt || 0) > (localSave.updatedAt || 0)) {
          localStorage.setItem(storageKey(username), res.saveJson);
          return cloudSave;
        }
        if ((localSave.updatedAt || 0) > (cloudSave.updatedAt || 0)) {
          this.scheduleCloudSave(username, localSave);
        }
        return localSave;
      } catch (_) {
        return localSave;
      }
    },
    exportCode(state) {
      const raw = JSON.stringify(state);
      return btoa(unescape(encodeURIComponent(raw)));
    },
    importCode(code) {
      try {
        const raw = decodeURIComponent(escape(atob(code.trim())));
        const obj = JSON.parse(raw);
        if (obj && obj.v === 1 && Array.isArray(obj.units)) return obj;
      } catch (_) {}
      return null;
    },
  };

  window.FECloud = FECloud;
})();
