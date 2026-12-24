import crypto from 'node:crypto';
import mongoose from 'mongoose';
import { z } from 'zod';
import { CANON_BY_ID, getBookOrder, isBookIdsAllowedForOrder } from '../data/canon.js';
import { getDatabaseHealth } from '../config/db.js';
import { QaSession } from '../models/index.js';
import {
  extractReferenceCandidates,
  parseAndLookupPassage,
  resolveVerifiedScriptureRef
} from './bibleService.js';
import { lookupOriginalLanguageForVerses } from './stepService.js';
import { searchTrustedSources, enforceCitationsOnObject } from './researchService.js';
import { generateStructuredAi } from './aiProvider.js';
import { QA_SYSTEM_PROMPT } from './goldenRulePrompts.js';

const memoryQaSessions = new Map();

const QaResponseSchema = z.object({
  directAnswer: z.string(),
  historicalAndContextNotes: z.string().default(''),
  languageInsights: z.array(
    z.object({
      originalWord: z.string(),
      transliteration: z.string(),
      parsing: z.string(),
      lexiconMeaning: z.string(),
      reference: z.string()
    })
  ).default([]),
  scriptureRefs: z.array(
    z.object({
      ref: z.string(),
      relevance: z.string()
    })
  ).default([]),
  scholarlyDisagreements: z.array(
    z.object({
      topic: z.string(),
      perspectives: z.string(),
      sourceIds: z.array(z.string()).default([])
    })
  ).default([]),
  sourceIds: z.array(z.string()).default([]),
  followUpSuggestions: z.array(z.string()).default([])
});

const QA_JSON_SCHEMA = {
  type: 'object',
  required: [
    'directAnswer',
    'historicalAndContextNotes',
    'languageInsights',
    'scriptureRefs',
    'scholarlyDisagreements',
    'sourceIds',
    'followUpSuggestions'
  ],
  properties: {
    directAnswer: { type: 'string' },
    historicalAndContextNotes: { type: 'string' },
    languageInsights: {
      type: 'array',
      items: {
        type: 'object',
        required: ['originalWord', 'transliteration', 'parsing', 'lexiconMeaning', 'reference'],
        properties: {
          originalWord: { type: 'string' },
          transliteration: { type: 'string' },
          parsing: { type: 'string' },
          lexiconMeaning: { type: 'string' },
          reference: { type: 'string' }
        }
      }
    },
    scriptureRefs: {
      type: 'array',
      items: {
        type: 'object',
        required: ['ref', 'relevance'],
        properties: {
          ref: { type: 'string' },
          relevance: { type: 'string' }
        }
      }
    },
    scholarlyDisagreements: {
      type: 'array',
      items: {
        type: 'object',
        required: ['topic', 'perspectives', 'sourceIds'],
        properties: {
          topic: { type: 'string' },
          perspectives: { type: 'string' },
          sourceIds: { type: 'array', items: { type: 'string' } }
        }
      }
    },
    sourceIds: { type: 'array', items: { type: 'string' } },
    followUpSuggestions: { type: 'array', items: { type: 'string' } }
  }
};

export async function listQaSessions(workspaceKey) {
  if (getDatabaseHealth().connected) {
    return QaSession.find({ workspaceKey })
      .sort({ updatedAt: -1 })
      .limit(30)
      .lean();
  }
  return Array.from(memoryQaSessions.values())
    .filter((s) => s.workspaceKey === workspaceKey)
    .sort((a, b) => new Date(b.updatedAt) - new Date(a.updatedAt));
}

export async function getQaSession(workspaceKey, sessionId) {
  if (memoryQaSessions.has(sessionId)) {
    const found = memoryQaSessions.get(sessionId);
    return found.workspaceKey === workspaceKey ? found : null;
  }
  if (getDatabaseHealth().connected && mongoose.isValidObjectId(sessionId)) {
    return QaSession.findOne({ _id: sessionId, workspaceKey }).lean();
  }
  return null;
}

export async function askStudyQuestion(
  workspaceKey,
  { sessionId = null, bookId = null, passageRef = '', question }
) {
  const cleanQuestion = String(question || '').trim();
  if (!cleanQuestion) {
    const err = new Error('Please enter a study question.');
    err.status = 400;
    throw err;
  }

  const activeBook = bookId ? CANON_BY_ID.get(String(bookId).toUpperCase()) || null : null;

  // Load or initialize session
  let session = sessionId ? await getQaSession(workspaceKey, sessionId) : null;
  const historyTurns = session ? session.messages.slice(-6) : [];

  // Resolve any passage explicitly attached or referenced in the question
  const refCandidates = [];
  if (passageRef) {
    const p = parseAndLookupPassage(passageRef, activeBook?.id || null);
    if (p.ok) refCandidates.push(p);
  }
  const detected = extractReferenceCandidates(cleanQuestion, activeBook?.id || null);
  for (const d of detected) {
    if (!refCandidates.some((c) => c.normalizedRef === d.normalizedRef)) {
      refCandidates.push(d);
    }
  }

  // Gather exact KJV verses and STEPBible original-language rows for short referenced passages (up to 15 verses)
  const referencedVerses = refCandidates.flatMap((c) => c.verses).slice(0, 15);
  const candidateMaxOrder = referencedVerses.length > 0
    ? Math.max(...referencedVerses.map((v) => getBookOrder(v.bookId) || 66))
    : null;
  const maxBookOrder = activeBook ? activeBook.order : candidateMaxOrder;
  const stepData = referencedVerses.length > 0
    ? lookupOriginalLanguageForVerses(referencedVerses)
    : null;

  const kjvContextBlock = referencedVerses.length > 0
    ? referencedVerses.map((v) => `${v.ref}: "${v.text}"`).join('\n')
    : 'No specific verse range attached.';

  const stepContextBlock = stepData?.available
    ? stepData.verses
        .map((vr) => {
          if (!vr.available) return `${vr.ref}: STEPBible data unavailable`;
          const wordsStr = vr.words
            .map(
              (w) =>
                `${w.word} (${w.translit}) [${w.strong}, ${w.grammar}] = "${w.lexiconGloss || w.gloss}"${w.trVariantNote ? ` {Note: ${w.trVariantNote}}` : ''}`
            )
            .join(' | ');
          return `${vr.ref}: ${wordsStr}`;
        })
        .join('\n')
    : 'No STEPBible word data supplied for this question (do NOT guess Hebrew or Greek words from memory).';

  // Run Tavily search restricted to trusted scholarly domains
  const searchQuery = activeBook
    ? `${activeBook.name} ${cleanQuestion}`.slice(0, 220)
    : cleanQuestion.slice(0, 220);
  const research = await searchTrustedSources(searchQuery, { maxResults: 5 });
  const sourceMap = new Map((research.sources || []).map((s) => [s.id, s]));

  const sourcesContext = research.sources.length > 0
    ? research.sources
        .map((s) => `${s.id} | ${s.title} (${s.institution}) | LinkVerified: ${s.linkVerified}\nExcerpt: ${s.excerpt}`)
        .join('\n\n')
    : `EXTERNAL RESEARCH UNAVAILABLE (${research.reason}). Disclose this if external historical claims are needed.`;

  const historyText = historyTurns.length > 0
    ? historyTurns.map((m) => `${m.role.toUpperCase()}: ${m.content}`).join('\n')
    : 'None';

  const orderRuleLine = maxBookOrder
    ? `CANONICAL ORDER RULE: You may cite ONLY ${activeBook ? activeBook.name : 'the studied book'} and books BEFORE it (Canonical Books 1–${maxBookOrder}). NEVER refer forward to books after Book ${maxBookOrder}.`
    : 'CANONICAL ORDER RULE: Keep cross-references faithful to progressive biblical revelation.';

  const userPrompt = `Active Study Book: ${activeBook ? `${activeBook.name} (Book ${activeBook.order} of 66)` : 'General Bible Study (66-book Bible)'}
${orderRuleLine}
Previous Conversation Turns:
${historyText}

Student Question: ${cleanQuestion}

Exact KJV Text of Referenced Verses:
${kjvContextBlock}

STEPBible Original-Language Data (Tyndale House CC BY 4.0):
${stepContextBlock}

Verified Trusted Research Excerpts (cite ONLY by ID S1..Sn):
${sourcesContext}

Answer directly and thoroughly (Mode B Q&A only; NEVER turn this into a full IBS analysis report).`;

  const aiRes = await generateStructuredAi({
    systemPrompt: QA_SYSTEM_PROMPT,
    userPrompt,
    jsonSchema: QA_JSON_SCHEMA,
    zodSchema: QaResponseSchema,
    preferAnalysisModel: false
  });

  const usedIds = new Set();
  const sanitized = enforceCitationsOnObject(aiRes.data, sourceMap, usedIds);

  // Server-side Scripture verification & exact KJV wording injection
  const verifiedScripture = [];
  const keptScriptureRefs = [];
  for (const item of sanitized.scriptureRefs || []) {
    const resolved = resolveVerifiedScriptureRef(item.ref, activeBook?.id || null);
    if (resolved) {
      if (maxBookOrder && !isBookIdsAllowedForOrder(resolved.verses.map((v) => v.bookId), maxBookOrder, { allowSameBook: true })) {
        continue;
      }
      keptScriptureRefs.push(item);
      verifiedScripture.push({
        ref: resolved.ref,
        relevance: item.relevance,
        verses: resolved.verses
      });
    }
  }
  sanitized.scriptureRefs = keptScriptureRefs;

  const finalSources = research.sources.filter((s) => usedIds.has(s.id));
  const userMessage = {
    role: 'user',
    content: cleanQuestion,
    createdAt: new Date()
  };
  const assistantMessage = {
    role: 'assistant',
    content: sanitized.directAnswer,
    structuredAnswer: sanitized,
    verifiedScripture,
    sources: finalSources.length > 0 ? finalSources : research.sources,
    researchStatus: research.status,
    modelUsed: aiRes.modelUsed,
    createdAt: new Date()
  };

  if (getDatabaseHealth().connected) {
    if (session) {
      const updated = await QaSession.findOneAndUpdate(
        { _id: session._id, workspaceKey },
        { $push: { messages: { $each: [userMessage, assistantMessage] } } },
        { returnDocument: 'after' }
      ).lean();
      return updated;
    }
    const created = await QaSession.create({
      workspaceKey,
      bookId: activeBook?.id || null,
      title: cleanQuestion.slice(0, 80),
      messages: [userMessage, assistantMessage]
    });
    return created.toObject();
  }

  const id = session?._id || crypto.randomUUID();
  const nextSession = session
    ? { ...session, updatedAt: new Date().toISOString(), messages: [...session.messages, userMessage, assistantMessage] }
    : {
        _id: id,
        workspaceKey,
        bookId: activeBook?.id || null,
        title: cleanQuestion.slice(0, 80),
        messages: [userMessage, assistantMessage],
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString()
      };
  memoryQaSessions.set(id, nextSession);
  return nextSession;
}

export async function deleteQaSession(workspaceKey, sessionId) {
  if (memoryQaSessions.has(sessionId)) {
    const found = memoryQaSessions.get(sessionId);
    if (found.workspaceKey !== workspaceKey) return false;
    return memoryQaSessions.delete(sessionId);
  }
  if (getDatabaseHealth().connected && mongoose.isValidObjectId(sessionId)) {
    const res = await QaSession.deleteOne({ _id: sessionId, workspaceKey });
    return res.deletedCount > 0;
  }
  return false;
}

