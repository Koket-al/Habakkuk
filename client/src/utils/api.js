const API_BASE = (import.meta.env?.VITE_API_URL || 'http://localhost:5000').replace(/\/+$/, '');
const STORAGE_KEY = 'habakkuk_workspace_key';
const KEYS_LIST_STORAGE_KEY = 'habakkuk_workspace_keys_v1';
const LEGACY_STORAGE_KEY = 'berean_desk_workspace_key';
const LEGACY_KEYS_LIST_STORAGE_KEY = 'berean_desk_workspace_keys_v1';
export const MAX_WORKSPACE_KEYS = 3;
const UUID_V4_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export function isValidUuid(str) {
  return typeof str === 'string' && UUID_V4_RE.test(str.trim());
}

function sanitizeUsername(raw, fallback) {
  const cleaned = String(raw || '').replace(/\s+/g, ' ').trim().slice(0, 24);
  return cleaned || fallback;
}

function nextDefaultUsername(list) {
  const taken = new Set(list.map((item) => item.username.toLowerCase()));
  for (let i = 1; i <= MAX_WORKSPACE_KEYS + 3; i += 1) {
    const candidate = `User ${i}`;
    if (!taken.has(candidate.toLowerCase())) return candidate;
  }
  return `User ${list.length + 1}`;
}

function readRawSavedList() {
  try {
    let raw = localStorage.getItem(KEYS_LIST_STORAGE_KEY);
    if (!raw) {
      const legacyRaw = localStorage.getItem(LEGACY_KEYS_LIST_STORAGE_KEY);
      if (legacyRaw) {
        raw = legacyRaw;
        localStorage.setItem(KEYS_LIST_STORAGE_KEY, legacyRaw);
      }
    }
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    const seen = new Set();
    const out = [];
    for (const item of parsed) {
      const k = String(item?.key || '').trim().toLowerCase();
      if (!isValidUuid(k) || seen.has(k)) continue;
      seen.add(k);
      out.push({
        key: k,
        username: sanitizeUsername(item?.username, `User ${out.length + 1}`)
      });
      if (out.length >= MAX_WORKSPACE_KEYS) break;
    }
    return out;
  } catch {
    return [];
  }
}

function writeSavedList(list) {
  localStorage.setItem(KEYS_LIST_STORAGE_KEY, JSON.stringify(list.slice(0, MAX_WORKSPACE_KEYS)));
}

export function getOrCreateWorkspaceKey() {
  const saved = readRawSavedList();
  let key = localStorage.getItem(STORAGE_KEY) || localStorage.getItem(LEGACY_STORAGE_KEY);
  if (isValidUuid(key)) {
    key = key.trim().toLowerCase();
    localStorage.setItem(STORAGE_KEY, key);
  } else if (saved.length > 0) {
    key = saved[0].key;
    localStorage.setItem(STORAGE_KEY, key);
  } else {
    key = crypto.randomUUID().toLowerCase();
    localStorage.setItem(STORAGE_KEY, key);
  }

  if (!saved.some((item) => item.key === key)) {
    const nextList = saved.length < MAX_WORKSPACE_KEYS
      ? [...saved, { key, username: nextDefaultUsername(saved) }]
      : saved;
    if (saved.length >= MAX_WORKSPACE_KEYS) {
      // Ensure active key matches a stored slot cleanly
      key = saved[0].key;
      localStorage.setItem(STORAGE_KEY, key);
    } else {
      writeSavedList(nextList);
    }
  } else if (!localStorage.getItem(KEYS_LIST_STORAGE_KEY)) {
    writeSavedList(saved);
  }

  return key;
}

export function getSavedWorkspaceKeys() {
  const activeKey = getOrCreateWorkspaceKey();
  const list = readRawSavedList();
  if (list.length === 0) {
    const initial = [{ key: activeKey, username: 'User 1' }];
    writeSavedList(initial);
    return initial;
  }
  return list;
}

export function setStoredWorkspaceKey(newKey, username = '') {
  const clean = String(newKey || '').trim().toLowerCase();
  if (!isValidUuid(clean)) {
    throw new Error('Workspace key must be a valid UUID v4 (e.g. xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx).');
  }
  const list = getSavedWorkspaceKeys();
  const idx = list.findIndex((item) => item.key === clean);

  if (idx >= 0) {
    if (String(username || '').trim()) {
      list[idx] = { ...list[idx], username: sanitizeUsername(username, list[idx].username) };
      writeSavedList(list);
    }
    localStorage.setItem(STORAGE_KEY, clean);
    return { activeKey: clean, keys: list };
  }

  if (list.length >= MAX_WORKSPACE_KEYS) {
    throw new Error(`You can store up to ${MAX_WORKSPACE_KEYS} workspace keys here. Remove one saved key first before adding another.`);
  }

  const label = sanitizeUsername(username, nextDefaultUsername(list));
  const updated = [...list, { key: clean, username: label }];
  writeSavedList(updated);
  localStorage.setItem(STORAGE_KEY, clean);
  return { activeKey: clean, keys: updated };
}

export function createAdditionalWorkspaceKey(username = '') {
  const list = getSavedWorkspaceKeys();
  if (list.length >= MAX_WORKSPACE_KEYS) {
    throw new Error(`You can create up to ${MAX_WORKSPACE_KEYS} saved workspace keys. Remove one slot or switch keys instead.`);
  }
  const fresh = crypto.randomUUID().toLowerCase();
  const label = sanitizeUsername(username, nextDefaultUsername(list));
  const updated = [...list, { key: fresh, username: label }];
  writeSavedList(updated);
  localStorage.setItem(STORAGE_KEY, fresh);
  return { activeKey: fresh, username: label, keys: updated };
}

export function renameSavedWorkspaceKey(targetKey, nextUsername) {
  const cleanKey = String(targetKey || '').trim().toLowerCase();
  const label = sanitizeUsername(nextUsername, '');
  if (!label) {
    throw new Error('Please enter a username (up to 24 characters).');
  }
  const list = getSavedWorkspaceKeys();
  const idx = list.findIndex((item) => item.key === cleanKey);
  if (idx < 0) {
    throw new Error('Workspace key not found in saved list.');
  }
  const updated = list.map((item, i) => (i === idx ? { ...item, username: label } : item));
  writeSavedList(updated);
  return updated;
}

export function removeSavedWorkspaceKey(targetKey) {
  const cleanKey = String(targetKey || '').trim().toLowerCase();
  const list = getSavedWorkspaceKeys();
  if (list.length <= 1) {
    throw new Error('At least 1 workspace key must stay active on this device.');
  }
  const updated = list.filter((item) => item.key !== cleanKey);
  if (updated.length === list.length) {
    return { activeKey: getOrCreateWorkspaceKey(), keys: list };
  }
  writeSavedList(updated);
  const currentActive = getOrCreateWorkspaceKey();
  const nextActive = updated.some((item) => item.key === currentActive) ? currentActive : updated[0].key;
  localStorage.setItem(STORAGE_KEY, nextActive);
  return { activeKey: nextActive, keys: updated };
}

/**
 * Fetch wrapper supporting Render free-tier cold start retry & waking-up status callback.
 */
export async function apiRequest(path, options = {}, { onWakeup = null } = {}) {
  const workspaceKey = getOrCreateWorkspaceKey();
  const headers = {
    'Content-Type': 'application/json',
    'X-Workspace-Key': workspaceKey,
    ...(options.headers || {})
  };

  const url = `${API_BASE}${path}`;
  const maxAttempts = options.retryWakeup === false ? 1 : 3;

  for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
    const controller = new AbortController();
    const slowTimer = setTimeout(() => {
      if (onWakeup) onWakeup(true);
    }, 2800);
    const timeoutTimer = setTimeout(() => {
      controller.abort();
    }, 35000);

    try {
      const res = await fetch(url, {
        ...options,
        headers,
        signal: controller.signal
      });
      clearTimeout(slowTimer);
      clearTimeout(timeoutTimer);
      if (onWakeup) onWakeup(false);

      // Render 502/503/504 during cold boot: wait and retry cleanly
      if ((res.status === 502 || res.status === 503 || res.status === 504) && attempt < maxAttempts) {
        if (onWakeup) onWakeup(true);
        await new Promise((r) => setTimeout(r, 4000 * attempt));
        continue;
      }

      const contentType = res.headers.get('content-type') || '';
      const data = contentType.includes('application/json') ? await res.json() : await res.text();
      if (!res.ok) {
        const err = new Error(data?.error || `Request failed (${res.status})`);
        err.status = res.status;
        err.payload = data;
        throw err;
      }
      return data;
    } catch (err) {
      clearTimeout(slowTimer);
      clearTimeout(timeoutTimer);
      if ((err.name === 'TypeError' || err.name === 'AbortError') && attempt < maxAttempts) {
        if (onWakeup) onWakeup(true);
        await new Promise((r) => setTimeout(r, 3500 * attempt));
        continue;
      }
      if (onWakeup) onWakeup(false);
      throw err;
    }
  }
}

