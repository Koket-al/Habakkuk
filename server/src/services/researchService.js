import fs from 'node:fs';
import dns from 'node:dns';
import net from 'node:net';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { tavily } from '@tavily/core';
import { env } from '../config/env.js';
import { getDatabaseHealth } from '../config/db.js';
import { ResearchCache } from '../models/index.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const TRUSTED_SOURCES_PATH = path.resolve(__dirname, '../../trusted-sources.json');

const memoryCache = new Map();

export function loadTrustedRegistry() {
  const raw = JSON.parse(fs.readFileSync(TRUSTED_SOURCES_PATH, 'utf8'));
  const entries = Array.isArray(raw.domains) ? raw.domains : [];
  return entries.map((d) => ({
    domain: String(d.domain || '').toLowerCase().trim(),
    category: d.category || 'Scholarship',
    notes: d.notes || ''
  })).filter((d) => d.domain);
}

function matchTrustedDomain(urlString, registry) {
  try {
    const host = new URL(urlString).hostname.toLowerCase();
    return registry.find((entry) => host === entry.domain || host.endsWith(`.${entry.domain}`)) || null;
  } catch {
    return null;
  }
}

export function isPrivateOrReservedIp(rawIp) {
  const ip = String(rawIp || '').replace(/^\[|\]$/g, '').toLowerCase();
  if (!ip) return true;
  if (ip === '::' || ip === '::1') return true;
  if (ip.startsWith('::ffff:')) {
    const tail = ip.slice(7);
    if (net.isIPv4(tail)) {
      return isPrivateOrReservedIp(tail);
    }
    const hexMatch = tail.match(/^([0-9a-f]{1,4}):([0-9a-f]{1,4})$/);
    if (hexMatch) {
      const hi = Number.parseInt(hexMatch[1], 16);
      const lo = Number.parseInt(hexMatch[2], 16);
      return isPrivateOrReservedIp(`${(hi >> 8) & 0xff}.${hi & 0xff}.${(lo >> 8) & 0xff}.${lo & 0xff}`);
    }
    return true;
  }
  if (net.isIPv6(ip)) {
    // Block unique local (fc00::/7), link-local (fe80::/10), multicast (ff00::/8)
    const firstWord = Number.parseInt(ip.split(':')[0] || '0', 16);
    if ((firstWord & 0xfe00) === 0xfc00) return true;
    if ((firstWord & 0xffc0) === 0xfe80) return true;
    if ((firstWord & 0xff00) === 0xff00) return true;
    return false;
  }
  if (net.isIPv4(ip)) {
    const octets = ip.split('.').map((n) => Number.parseInt(n, 10));
    if (octets.length !== 4 || octets.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) return true;
    const [a, b] = octets;
    if (a === 0 || a === 10 || a === 127) return true; // current/private/loopback
    if (a === 169 && b === 254) return true; // cloud metadata & link-local
    if (a === 172 && b >= 16 && b <= 31) return true; // private RFC1918
    if (a === 192 && b === 168) return true; // private RFC1918
    if (a === 100 && b >= 64 && b <= 127) return true; // CGNAT RFC6598
    if (a >= 224) return true; // multicast/reserved
    return false;
  }
  return false;
}

export function isSafePublicHttpsUrl(urlString) {
  try {
    const parsed = new URL(urlString);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return false;
    if (parsed.username || parsed.password) return false;
    const h = parsed.hostname.replace(/^\[|\]$/g, '').toLowerCase();
    if (!h || h === 'localhost' || h.endsWith('.localhost') || h.endsWith('.local') || h.endsWith('.internal')) {
      return false;
    }
    if (net.isIP(h) && isPrivateOrReservedIp(h)) {
      return false;
    }
    return true;
  } catch {
    return false;
  }
}

async function assertPublicRoutableHost(urlString) {
  if (!isSafePublicHttpsUrl(urlString)) return false;
  const hostname = new URL(urlString).hostname.replace(/^\[|\]$/g, '');
  if (net.isIP(hostname)) {
    return !isPrivateOrReservedIp(hostname);
  }
  try {
    const resolved = await dns.promises.lookup(hostname, { all: true });
    if (!resolved || resolved.length === 0) return false;
    return resolved.every((entry) => !isPrivateOrReservedIp(entry.address));
  } catch {
    return false;
  }
}

async function safeFetchPublicUrl(initialUrl, method) {
  let currentUrl = initialUrl;
  for (let hop = 0; hop <= 2; hop += 1) {
    if (!(await assertPublicRoutableHost(currentUrl))) {
      return null;
    }
    const res = await fetch(currentUrl, {
      method,
      redirect: 'manual',
      signal: AbortSignal.timeout(4500),
      headers: {
        'User-Agent': 'BereanDesk-IBS-Verifier/1.0',
        ...(method === 'GET' ? { Range: 'bytes=0-1024' } : {})
      }
    });
    if (res.status >= 300 && res.status < 400) {
      const location = res.headers.get('location');
      if (!location) return res;
      currentUrl = new URL(location, currentUrl).toString();
      continue;
    }
    return res;
  }
  return null;
}

export async function verifyUrlOpens(url) {
  if (!isSafePublicHttpsUrl(url)) {
    return { opens: false, status: 0 };
  }
  try {
    const headRes = await safeFetchPublicUrl(url, 'HEAD');
    if (!headRes) return { opens: false, status: 0 };
    if (headRes.ok || (headRes.status >= 200 && headRes.status < 400)) {
      return { opens: true, status: headRes.status };
    }
    if (headRes.status === 403 || headRes.status === 405) {
      const getRes = await safeFetchPublicUrl(url, 'GET');
      if (!getRes) return { opens: false, status: 0 };
      return { opens: getRes.ok || (getRes.status >= 200 && getRes.status < 400), status: getRes.status };
    }
    return { opens: false, status: headRes.status };
  } catch {
    return { opens: false, status: 0 };
  }
}

function extractPageNumbersIfPresent(text) {
  if (!text) return null;
  const match = text.match(/\bpp?\.\s*\d+(?:\s*[-–]\s*\d+)?/i);
  return match ? match[0] : null;
}

/**
 * Search trusted scholarly domains via Tavily, cache results in MongoDB, verify links, and assign S1..Sn IDs.
 */
export async function searchTrustedSources(query, { maxResults = 5, verifyLinks = true } = {}) {
  const registry = loadTrustedRegistry();
  const domains = registry.map((r) => r.domain);
  const domainsHash = crypto.createHash('sha256').update(domains.slice().sort().join(',')).digest('hex').slice(0, 12);
  const normalizedQuery = query.trim().replace(/\s+/g, ' ');
  const cacheKey = crypto.createHash('sha256').update(`${normalizedQuery}::${domainsHash}`).digest('hex');

  // 1. Check cache (MongoDB or memory fallback)
  let rawResults = null;
  if (getDatabaseHealth().connected) {
    const cached = await ResearchCache.findOne({
      cacheKey,
      expiresAt: { $gt: new Date() }
    }).lean();
    if (cached) {
      rawResults = cached.results;
    }
  } else if (memoryCache.has(cacheKey)) {
    rawResults = memoryCache.get(cacheKey);
  }

  // 2. Hit Tavily if not cached
  if (!rawResults) {
    if (!env.tavilyApiKey) {
      return {
        status: 'unavailable',
        reason: 'Tavily API key is not configured. External research unavailable.',
        sources: []
      };
    }

    try {
      const client = tavily({ apiKey: env.tavilyApiKey });
      const res = await client.search(normalizedQuery, {
        searchDepth: 'basic',
        includeDomains: domains,
        maxResults,
        includeAnswer: false
      });

      const candidates = Array.isArray(res?.results) ? res.results : [];
      const filtered = [];
      for (const item of candidates) {
        const matched = matchTrustedDomain(item.url, registry);
        if (!matched) continue;
        const snippet = String(item.content || '').replace(/\s+/g, ' ').trim().slice(0, 700);
        if (!snippet) continue;
        const check = verifyLinks ? await verifyUrlOpens(item.url) : { opens: true, status: 200 };
        filtered.push({
          title: String(item.title || matched.domain).trim(),
          url: item.url,
          institution: matched.domain,
          category: matched.category,
          excerpt: snippet,
          excerptNote: 'Retrieved excerpt/snippet via Tavily search (not full book text unless opened directly).',
          pageNumbers: extractPageNumbersIfPresent(snippet),
          linkVerified: check.opens,
          httpStatus: check.status
        });
      }

      rawResults = filtered;
      if (getDatabaseHealth().connected) {
        const expiresAt = new Date(Date.now() + 14 * 24 * 60 * 60 * 1000);
        await ResearchCache.findOneAndUpdate(
          { cacheKey },
          { cacheKey, query: normalizedQuery, domainsHash, results: rawResults, expiresAt },
          { upsert: true }
        );
      } else {
        memoryCache.set(cacheKey, rawResults);
      }
    } catch (err) {
      const rawMsg = String(err?.message || 'Tavily request failed');
      const cleanMsg = /<html|cloudfront|403/i.test(rawMsg)
        ? 'Tavily search blocked/unavailable from this network (HTTP 403)'
        : rawMsg.slice(0, 160);
      return {
        status: 'unavailable',
        reason: `External research unavailable (${cleanMsg}).`,
        sources: []
      };
    }
  }

  if (!rawResults || rawResults.length === 0) {
    return {
      status: 'empty',
      reason: 'No trustworthy sources matched this query in the trusted-source registry. External research unavailable.',
      sources: []
    };
  }

  const numbered = rawResults.map((r, idx) => ({
    id: `S${idx + 1}`,
    ...r
  }));

  return {
    status: 'ok',
    reason: null,
    sources: numbered
  };
}

/**
 * Strip any URL or raw link written by the AI itself so only server-resolved S1..Sn citations survive.
 */
export function stripUnapprovedUrls(text) {
  if (typeof text !== 'string') return '';
  return text
    .replace(/\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/gi, '$1 [external URL removed]')
    .replace(/https?:\/\/[^\s<>"')\]]+/gi, '[external URL removed]');
}

/**
 * Recursively sanitize an arbitrary structured AI JSON response:
 * - Strips any URL written directly by the AI
 * - Filters `sourceIds` arrays to only valid IDs present in `sourceMap`
 */
export function enforceCitationsOnObject(node, validSourceMap, usedSourceIds = new Set()) {
  if (typeof node === 'string') {
    // Also detect inline [S1] tags so we include them in the bibliography
    const matches = node.match(/\bS\d+\b/g) || [];
    for (const m of matches) {
      if (validSourceMap.has(m)) usedSourceIds.add(m);
    }
    return stripUnapprovedUrls(node);
  }
  if (Array.isArray(node)) {
    return node.map((item) => enforceCitationsOnObject(item, validSourceMap, usedSourceIds));
  }
  if (node && typeof node === 'object') {
    const out = {};
    for (const [k, v] of Object.entries(node)) {
      if (k === 'sourceIds' && Array.isArray(v)) {
        const cleanIds = [];
        for (const rawId of v) {
          const id = String(rawId || '').trim();
          if (validSourceMap.has(id) && !cleanIds.includes(id)) {
            cleanIds.push(id);
            usedSourceIds.add(id);
          }
        }
        out[k] = cleanIds;
      } else if (k === 'url' || k === 'urls' || k === 'externalLinks') {
        // Never allow AI to supply raw URL fields directly
        continue;
      } else {
        out[k] = enforceCitationsOnObject(v, validSourceMap, usedSourceIds);
      }
    }
    return out;
  }
  return node;
}

