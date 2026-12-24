import dns from 'node:dns';
import { GoogleGenAI } from '@google/genai';
import { env } from '../config/env.js';
import { consumeDailyQuota } from './researchService.js';

dns.setDefaultResultOrder('ipv4first');

let genaiClient = null;

function getClient() {
  if (!env.geminiApiKey) {
    const err = new Error('GEMINI_API_KEY is not configured on the server.');
    err.status = 503;
    err.code = 'AI_NOT_CONFIGURED';
    throw err;
  }
  if (!genaiClient) {
    genaiClient = new GoogleGenAI({ apiKey: env.geminiApiKey });
  }
  return genaiClient;
}

function isRateLimitOrQuotaError(err) {
  const status = err?.status || err?.statusCode || err?.code;
  const msg = String(err?.message || '').toLowerCase();
  return (
    status === 429 ||
    msg.includes('429') ||
    msg.includes('resource_exhausted') ||
    msg.includes('quota') ||
    msg.includes('rate limit')
  );
}

function isModelUnavailableError(err) {
  const status = err?.status || err?.statusCode;
  const msg = String(err?.message || '').toLowerCase();
  return (
    status === 404 ||
    status === 503 ||
    msg.includes('503') ||
    msg.includes('not found') ||
    msg.includes('high demand') ||
    msg.includes('overloaded') ||
    msg.includes('unavailable')
  );
}

function isTransientNetworkError(err) {
  const msg = String(err?.message || '').toLowerCase();
  const code = String(err?.cause?.code || err?.code || '').toUpperCase();
  return (
    msg.includes('fetch failed') ||
    msg.includes('network') ||
    code === 'ETIMEDOUT' ||
    code === 'ECONNRESET' ||
    code === 'EAI_AGAIN'
  );
}

export function formatAiErrorMessage(err, modelName = '') {
  const raw = String(err?.message || 'AI generation failed')
    .replace(/([?&](?:key|apiKey|token)=)[^&\s]+/gi, '$1[REDACTED]')
    .replace(/(Bearer\s+)[A-Za-z0-9._-]+/gi, '$1[REDACTED]');
  try {
    const parsed = JSON.parse(raw);
    if (parsed?.error?.message) {
      const code = parsed.error.code || err?.status || '';
      return `Gemini API (${modelName || 'model'}${code ? ` · HTTP ${code}` : ''}): ${parsed.error.message}`;
    }
  } catch {
    // Non-JSON error message
  }
  return raw;
}

async function callGeminiOnce({ model, systemPrompt, userPrompt, jsonSchema }) {
  const ai = getClient();
  for (let attempt = 1; attempt <= 2; attempt += 1) {
    try {
      const response = await ai.models.generateContent({
        model,
        contents: userPrompt,
        config: {
          systemInstruction: systemPrompt,
          responseMimeType: 'application/json',
          responseJsonSchema: jsonSchema,
          temperature: 0.2
        }
      });
      return response.text || '';
    } catch (err) {
      if ((isTransientNetworkError(err) || isModelUnavailableError(err)) && attempt < 2) {
        await new Promise((r) => setTimeout(r, 2000));
        continue;
      }
      if (isTransientNetworkError(err) || isModelUnavailableError(err)) {
        err.retryable = true;
      }
      throw err;
    }
  }
  return '';
}

function extractJsonText(raw) {
  const trimmed = String(raw || '').trim();
  if (trimmed.startsWith('```')) {
    return trimmed.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '').trim();
  }
  return trimmed;
}

/**
 * Generate and Zod-validate structured JSON from Gemini with model fallback and single repair retry.
 */
export async function generateStructuredAi({
  systemPrompt,
  userPrompt,
  jsonSchema,
  zodSchema,
  preferAnalysisModel = false
}) {
  const primaryModel = preferAnalysisModel ? env.geminiModelAnalysis : env.geminiModelChat;
  const rawChain = [
    primaryModel,
    env.geminiModelChat,
    'gemini-3.5-flash-lite',
    'gemini-3.6-flash',
    'gemini-3.1-flash-lite'
  ].filter(Boolean);
  const modelsToTry = Array.from(new Set(rawChain));

  let lastErr = null;
  for (let mIdx = 0; mIdx < modelsToTry.length; mIdx += 1) {
    const model = modelsToTry[mIdx];
    const fallbackUsed = model !== primaryModel;

    // Check daily quota right before calling Gemini
    const quota = await consumeDailyQuota('ai');
    if (!quota.allowed) {
      const qErr = new Error(
        `Daily server AI cap (${quota.limit} calls) has been reached. Saved progress is preserved and can resume tomorrow or when limits reset.`
      );
      qErr.status = 429;
      qErr.code = 'DAILY_AI_LIMIT';
      qErr.retryable = true;
      throw qErr;
    }

    try {
      let rawText = await callGeminiOnce({ model, systemPrompt, userPrompt, jsonSchema });
      let parsed = null;
      let validation = null;

      try {
        parsed = JSON.parse(extractJsonText(rawText));
        validation = zodSchema.safeParse(parsed);
      } catch (parseErr) {
        validation = { success: false, error: parseErr };
      }

      if (validation.success) {
        return {
          data: validation.data,
          modelUsed: model,
          fallbackUsed
        };
      }

      // Retry once if JSON or schema validation failed
      const retryQuota = await consumeDailyQuota('ai');
      if (!retryQuota.allowed) {
        const qErr = new Error(
          `Daily server AI cap (${retryQuota.limit} calls) reached during schema retry.`
        );
        qErr.status = 429;
        qErr.code = 'DAILY_AI_LIMIT';
        qErr.retryable = true;
        throw qErr;
      }

      const errSummary = validation.error?.issues
        ? validation.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; ')
        : String(validation.error?.message || 'Invalid JSON');

      const repairPrompt = `${userPrompt}\n\nIMPORTANT CORRECTION: Your previous response did not satisfy the required JSON schema (${errSummary}). Return strictly valid JSON matching the exact schema.`;
      rawText = await callGeminiOnce({ model, systemPrompt, userPrompt: repairPrompt, jsonSchema });
      parsed = JSON.parse(extractJsonText(rawText));
      const retryValidation = zodSchema.safeParse(parsed);
      if (!retryValidation.success) {
        const vErr = new Error('AI response failed structured schema validation after retry.');
        vErr.status = 502;
        throw vErr;
      }

      return {
        data: retryValidation.data,
        modelUsed: model,
        fallbackUsed
      };
    } catch (err) {
      lastErr = err;
      if ((isRateLimitOrQuotaError(err) || isModelUnavailableError(err) || isTransientNetworkError(err)) && mIdx < modelsToTry.length - 1) {
        continue;
      }
      if (isRateLimitOrQuotaError(err)) {
        const rErr = new Error(
          `Gemini free-tier rate limit (429) reached on ${model}. Saved progress is safe—wait briefly and click Resume.`
        );
        rErr.status = 429;
        rErr.code = 'GEMINI_RATE_LIMIT';
        rErr.retryable = true;
        throw rErr;
      }
      if (isModelUnavailableError(err)) {
        const uErr = new Error(
          `${formatAiErrorMessage(err, model)} Saved progress is safe—wait a moment and click Resume.`
        );
        uErr.status = 503;
        uErr.code = 'GEMINI_UNAVAILABLE';
        uErr.retryable = true;
        throw uErr;
      }
      throw err;
    }
  }

  throw lastErr || new Error('AI generation failed.');
}

