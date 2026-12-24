const API_BASE = (import.meta.env.VITE_API_URL || 'http://localhost:5000').replace(/\/+$/, '');
const STORAGE_KEY = 'berean_desk_workspace_key';
const UUID_V4_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export function isValidUuid(str) {
  return typeof str === 'string' && UUID_V4_RE.test(str.trim());
}

export function getOrCreateWorkspaceKey() {
  let key = localStorage.getItem(STORAGE_KEY);
  if (!isValidUuid(key)) {
    key = crypto.randomUUID();
    localStorage.setItem(STORAGE_KEY, key);
  }
  return key;
}

export function setStoredWorkspaceKey(newKey) {
  const clean = String(newKey || '').trim().toLowerCase();
  if (!isValidUuid(clean)) {
    throw new Error('Workspace key must be a valid UUID v4 (e.g. xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx).');
  }
  localStorage.setItem(STORAGE_KEY, clean);
  return clean;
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

