import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { tavily } from '@tavily/core';
import { env } from '../config/env.js';
import { getDatabaseHealth } from '../config/db.js';
import { DailyQuota, ResearchCache } from '../models/index.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const TRUSTED_SOURCES_PATH = path.resolve(__dirname, '../../trusted-sources.json');

const memoryQuota = new Map();
const memoryCache = new Map();

export function getTodayDateKey() {
  return new Date().toISOString().slice(0, 10);
}

export async function consumeDailyQuota(type) {
  const dateKey = getTodayDateKey();
  const limit = type === 'ai' ? env.dailyAiLimit : env.dailySearchLimit;
  const field = type === 'ai' ? 'aiCalls' : 'searchCalls';

  if (getDatabaseHealth().connected) {
    const doc = await DailyQuota.findOneAndUpdate(
      { dateKey },
      { $inc: { [field]: 1 } },
      { upsert: true, new: true }
    );
    if (doc[field] > limit) {
      await DailyQuota.updateOne({ dateKey }, { $inc: { [field]: -1 } });
      return { allowed: false, used: limit, limit };
    }
    return { allowed: true, used: doc[field], limit };
  }

  const current = memoryQuota.get(dateKey) || { aiCalls: 0, searchCalls: 0 };
  if (current[field] + 1 > limit) {
    return { allowed: false, used: current[field], limit };
  }
  current[field] += 1;
  memoryQuota.set(dateKey, current);
  return { allowed: true, used: current[field], limit };
}

export async function getDailyQuotaUsage() {
  const dateKey = getTodayDateKey();
  if (getDatabaseHealth().connected) {
    const doc = await DailyQuota.findOne({ dateKey }).lean();
    return {
      dateKey,
      aiCalls: doc?.aiCalls || 0,
      aiLimit: env.dailyAiLimit,
      searchCalls: doc?.searchCalls || 0,
      searchLimit: env.dailySearchLimit
    };
  }
  const current = memoryQuota.get(dateKey) || { aiCalls: 0, searchCalls: 0 };
  return {
    dateKey,
    aiCalls: current.aiCalls,
    aiLimit: env.dailyAiLimit,
    searchCalls: current.searchCalls,
    searchLimit: env.dailySearchLimit
  };
}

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

function isSafePublicHttpsUrl(urlString) {
  try {
    const parsed = new URL(urlString);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return false;
    const h = parsed.hostname.toLowerCase();
    if (
      h === 'localhost' ||
      h === '127.0.0.1' ||
      h === '::1' ||
      h.startsWith('10.') ||
      h.startsWith('192.168.') ||
      /^172\.(1[6-9]|2\d|3[01])\./.test(h) ||
      h.endsWith('.local')
    ) {
      return false;
    }
    return true;
  } catch {
    return false;
  }
}

export async function verifyUrlOpens(url) {
  if (!isSafePublicHttpsUrl(url)) {
    return { opens: false, status: 0 };
  }
  try {
    const headRes = await fetch(url, {
      method: 'HEAD',
      redirect: 'follow',
      signal: AbortSignal.timeout(4500),
      headers: { 'User-Agent': 'BereanDesk-IBS-Verifier/1.0' }
    });
    if (headRes.ok || (headRes.status >= 200 && headRes.status < 400)) {
      return { opens: true, status: headRes.status };
    }
    if (headRes.status === 403 || headRes.status === 405) {
      const getRes = await fetch(url, {
        method: 'GET',
        redirect: 'follow',
        signal: AbortSignal.timeout(4500),
        headers: {
          'User-Agent': 'BereanDesk-IBS-Verifier/1.0',
          Range: 'bytes=0-1024'
        }
      });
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

    const quota = await consumeDailyQuota('search');
    if (!quota.allowed) {
      return {
        status: 'rate_limited',
        reason: `Daily search limit (${quota.limit}) reached. External research unavailable until reset.`,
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

