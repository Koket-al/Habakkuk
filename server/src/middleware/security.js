import rateLimit from 'express-rate-limit';
import { env } from '../config/env.js';

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export function isAllowedOrigin(origin) {
  if (!origin) return true;
  const clean = origin.replace(/\/+$/, '');
  if (env.frontendOrigins.includes(clean)) return true;
  if (/^http:\/\/localhost:\d+$/.test(clean) || /^http:\/\/127\.0\.0\.1:\d+$/.test(clean)) {
    return env.nodeEnv !== 'production' || env.frontendOrigins.includes(clean);
  }
  return false;
}

export function corsOptions() {
  return {
    origin(origin, callback) {
      if (isAllowedOrigin(origin)) {
        return callback(null, true);
      }
      const err = new Error('Origin not allowed by CORS');
      err.status = 403;
      return callback(err, false);
    },
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'X-Workspace-Key'],
    credentials: false,
    maxAge: 86400
  };
}

/**
 * Recursively strip MongoDB query operator keys (`$...`) and dotted keys from untrusted payloads.
 */
export function sanitizeNoSql(value) {
  if (Array.isArray(value)) {
    return value.map(sanitizeNoSql);
  }
  if (value && typeof value === 'object' && !(value instanceof Date)) {
    const clean = {};
    for (const [key, val] of Object.entries(value)) {
      if (
        key.startsWith('$') ||
        key.includes('.') ||
        key === '__proto__' ||
        key === 'constructor' ||
        key === 'prototype'
      ) {
        continue;
      }
      clean[key] = sanitizeNoSql(val);
    }
    return clean;
  }
  return value;
}

function normalizeFlatQuery(queryObj) {
  const clean = sanitizeNoSql(queryObj);
  if (!clean || typeof clean !== 'object') return clean;
  for (const [k, v] of Object.entries(clean)) {
    // Prevent HTTP parameter pollution (`?ref=a&ref=b` becoming an array)
    if (Array.isArray(v)) {
      clean[k] = typeof v[0] === 'string' ? v[0] : '';
    }
  }
  return clean;
}

export function noSqlSanitizeMiddleware(req, _res, next) {
  if (req.body && typeof req.body === 'object') {
    req.body = sanitizeNoSql(req.body);
  }
  if (req.query && typeof req.query === 'object') {
    req.query = normalizeFlatQuery(req.query);
  }
  if (req.params && typeof req.params === 'object') {
    req.params = sanitizeNoSql(req.params);
  }
  next();
}

export function isValidWorkspaceKey(key) {
  return typeof key === 'string' && UUID_REGEX.test(key.trim());
}

/**
 * Enforce workspace key solely via X-Workspace-Key header (never accepted from query/URL).
 */
export function requireWorkspaceKey(req, res, next) {
  if (req.query.workspaceKey || req.query.key) {
    return res.status(400).json({
      error: 'Workspace key must be provided in the X-Workspace-Key header, never in the URL.'
    });
  }
  const key = req.get('X-Workspace-Key');
  if (!isValidWorkspaceKey(key)) {
    return res.status(401).json({
      error: 'Valid X-Workspace-Key (UUID v4) header is required.'
    });
  }
  req.workspaceKey = key.trim().toLowerCase();
  next();
}

export const apiIpRateLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 240,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many requests from this IP. Please slow down and try again shortly.' }
});

export const workspaceAiRateLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 12,
  standardHeaders: true,
  legacyHeaders: false,
  keyGenerator(req) {
    const wk = req.get('X-Workspace-Key');
    return `${req.ip}:${isValidWorkspaceKey(wk) ? wk.toLowerCase() : 'anon'}`;
  },
  message: {
    error: 'Workspace AI/research rate limit reached for this minute. Wait a moment and retry.'
  }
});

export const workspaceWriteRateLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 120,
  standardHeaders: true,
  legacyHeaders: false,
  keyGenerator(req) {
    const wk = req.get('X-Workspace-Key');
    return `${req.ip}:${isValidWorkspaceKey(wk) ? wk.toLowerCase() : 'anon'}`;
  },
  message: {
    error: 'Too many write requests for this workspace. Please slow down.'
  }
});

export function redactSecrets(text) {
  return String(text || '')
    .replace(/([?&](?:key|apiKey|token|password|secret)=)[^&\s]+/gi, '$1[REDACTED]')
    .replace(/(Bearer\s+)[A-Za-z0-9._-]+/gi, '$1[REDACTED]')
    .replace(/mongodb(?:\+srv)?:\/\/[^\s"'`]+/gi, 'mongodb://[REDACTED]')
    .replace(/\bAIza[A-Za-z0-9_-]{16,}\b/g, '[REDACTED_GEMINI_KEY]')
    .replace(/\btvly-[A-Za-z0-9_-]{8,}\b/gi, '[REDACTED_TAVILY_KEY]');
}

export function errorHandler(err, _req, res, _next) {
  if (err?.type === 'entity.parse.failed') {
    return res.status(400).json({ error: 'Malformed JSON request body.' });
  }
  if (err?.type === 'entity.too.large') {
    return res.status(413).json({ error: 'Request payload exceeds size limit.' });
  }
  const status = err.status || err.statusCode || 500;
  if (status >= 500) {
    console.error('[server error]', redactSecrets(err.message));
  }
  return res.status(status).json({
    error: status === 403 && err.message?.includes('CORS')
      ? 'Origin not allowed by CORS'
      : status >= 500
        ? 'Internal server error'
        : redactSecrets(err.message) || 'Request failed'
  });
}

