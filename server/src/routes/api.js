import express from 'express';
import { getIntegrationStatus } from '../config/env.js';
import { getDatabaseHealth, waitForDatabaseReady } from '../config/db.js';
import {
  requireWorkspaceKey,
  workspaceAiRateLimiter,
  workspaceWriteRateLimiter
} from '../middleware/security.js';
import {
  loadKjvDataset,
  getBookCatalog,
  parseAndLookupPassage
} from '../services/bibleService.js';
import { analyzePassageText } from '../services/textEngine.js';
import { lookupOriginalLanguageForVerses } from '../services/stepService.js';
import { lookupCrossReferencesForVerses } from '../services/xrefService.js';
import { loadTrustedRegistry } from '../services/researchService.js';
import {
  getSavedBookBackground,
  generateOrLoadBookBackground,
  deleteBookBackground
} from '../services/bookBackgroundService.js';
import {
  listQaSessions,
  getQaSession,
  askStudyQuestion,
  deleteQaSession
} from '../services/qaService.js';
import {
  previewAnalysisRequest,
  startAnalysisJob,
  getAnalysisJob,
  listAnalysisJobs,
  resumeAnalysisJob,
  deleteAnalysisJob,
  removeAnalysisItem
} from '../services/ibsAnalysisService.js';
import {
  getWorkspaceSummary,
  updateWorkspaceState,
  listStudyNotes,
  upsertStudyNote,
  deleteStudyNote,
  compareUserNotesWithAnalysis,
  getFullHistory,
  exportWorkspaceData,
  importWorkspaceData
} from '../services/studyWorkspaceService.js';

export const apiRouter = express.Router();

function asyncRoute(fn) {
  return (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);
}

apiRouter.get('/health', asyncRoute(async (_req, res) => {
  let dataset = { loaded: false, counts: null };
  try {
    const kjv = loadKjvDataset();
    dataset = { loaded: true, counts: kjv.meta?.counts || null };
  } catch {
    dataset = { loaded: false, counts: null };
  }

  res.json({
    status: 'ok',
    timestamp: new Date().toISOString(),
    integrations: getIntegrationStatus(),
    database: getDatabaseHealth(),
    dataset
  });
}));

apiRouter.get('/books', (_req, res) => {
  res.set('Cache-Control', 'public, max-age=3600');
  const books = getBookCatalog();
  res.json({
    translation: 'King James Version (1769)',
    count: books.length,
    books
  });
});

apiRouter.get('/trusted-sources', (_req, res) => {
  res.set('Cache-Control', 'public, max-age=3600');
  res.json({ domains: loadTrustedRegistry() });
});

apiRouter.get('/passage', (req, res) => {
  const ref = String(req.query.ref || '').trim();
  if (ref.length > 200) {
    return res.status(400).json({ error: 'Reference query must be 200 characters or fewer.' });
  }
  const bookId = req.query.bookId ? String(req.query.bookId).trim().slice(0, 12) : null;
  const includeWords = req.query.includeWords === '1' || req.query.includeWords === 'true';
  const includeXrefs = req.query.includeXrefs === '1' || req.query.includeXrefs === 'true';

  const result = parseAndLookupPassage(ref, bookId);
  if (!result.ok) {
    return res.status(400).json({ error: result.error });
  }

  const payload = { ...result };
  if (includeWords) {
    if (result.verseCount > 80) {
      payload.stepWords = {
        available: false,
        reason: 'Select 80 or fewer verses at once for word-by-word original language display.'
      };
    } else {
      payload.stepWords = lookupOriginalLanguageForVerses(result.verses);
    }
  }
  if (includeXrefs) {
    payload.crossReferences = lookupCrossReferencesForVerses(result.verses.slice(0, 60));
  }

  return res.json(payload);
});

apiRouter.post('/passage/analyze-text', (req, res) => {
  const ref = String(req.body?.ref || '').trim();
  if (ref.length > 200) {
    return res.status(400).json({ error: 'Reference must be 200 characters or fewer.' });
  }
  const bookId = req.body?.bookId ? String(req.body.bookId).trim().slice(0, 12) : null;
  const parsed = parseAndLookupPassage(ref, bookId);
  if (!parsed.ok) {
    return res.status(400).json({ error: parsed.error });
  }
  const analysis = analyzePassageText(parsed.verses);
  return res.json({
    normalizedRef: parsed.normalizedRef,
    verseCount: parsed.verseCount,
    chapterCount: parsed.chapterCount,
    ...analysis
  });
});

// Workspace-scoped routes (require valid UUID v4 X-Workspace-Key header)
apiRouter.use(requireWorkspaceKey);
apiRouter.use((_req, res, next) => {
  res.set('Cache-Control', 'private, no-store');
  waitForDatabaseReady(5000).then(() => next()).catch(next);
});

apiRouter.get('/workspace', asyncRoute(async (req, res) => {
  const summary = await getWorkspaceSummary(req.workspaceKey);
  res.json(summary);
}));

apiRouter.patch('/workspace', workspaceWriteRateLimiter, asyncRoute(async (req, res) => {
  if (!req.body || typeof req.body !== 'object' || Array.isArray(req.body)) {
    return res.status(400).json({ error: 'Workspace update payload must be a JSON object.' });
  }
  const updated = await updateWorkspaceState(req.workspaceKey, req.body);
  return res.json({ workspace: updated });
}));

// Mode A: Book Background ONLY
apiRouter.get('/background/:bookId', asyncRoute(async (req, res) => {
  const bookId = String(req.params.bookId || '').trim();
  if (!/^[A-Za-z0-9]{2,10}$/.test(bookId)) {
    return res.status(400).json({ error: 'Invalid book ID format.' });
  }
  const saved = await getSavedBookBackground(req.workspaceKey, bookId);
  if (!saved) {
    return res.status(404).json({ error: 'Book background has not been generated yet.' });
  }
  return res.json({ ...saved, cached: true });
}));

apiRouter.post('/background', workspaceAiRateLimiter, asyncRoute(async (req, res) => {
  const bookId = typeof req.body?.bookId === 'string' ? req.body.bookId.trim() : '';
  if (!bookId || !/^[A-Za-z0-9]{2,10}$/.test(bookId)) {
    return res.status(400).json({ error: 'Valid bookId is required.' });
  }
  const regenerate = Boolean(req.body?.regenerate);
  const result = await generateOrLoadBookBackground(req.workspaceKey, bookId, { regenerate });
  res.json(result);
}));

apiRouter.delete('/background/:bookId', workspaceWriteRateLimiter, asyncRoute(async (req, res) => {
  const bookId = String(req.params.bookId || '').trim();
  if (!/^[A-Za-z0-9]{2,10}$/.test(bookId)) {
    return res.status(400).json({ error: 'Invalid book ID format.' });
  }
  const deleted = await deleteBookBackground(req.workspaceKey, bookId);
  if (!deleted) return res.status(404).json({ error: 'Book background not found.' });
  return res.json({ ok: true });
}));

// Mode B: Questions & Answers ONLY
apiRouter.get('/ask/history', asyncRoute(async (req, res) => {
  const sessions = await listQaSessions(req.workspaceKey);
  res.json({ sessions });
}));

apiRouter.get('/ask/:sessionId', asyncRoute(async (req, res) => {
  const session = await getQaSession(req.workspaceKey, req.params.sessionId);
  if (!session) {
    return res.status(404).json({ error: 'Q&A session not found.' });
  }
  return res.json({ session });
}));

apiRouter.delete('/ask/:sessionId', workspaceWriteRateLimiter, asyncRoute(async (req, res) => {
  const deleted = await deleteQaSession(req.workspaceKey, req.params.sessionId);
  if (!deleted) return res.status(404).json({ error: 'Q&A session not found.' });
  return res.json({ ok: true });
}));

apiRouter.post('/ask', workspaceAiRateLimiter, asyncRoute(async (req, res) => {
  const { sessionId, bookId, passageRef, question } = req.body || {};
  if (typeof question !== 'string' || !question.trim() || question.length > 2000) {
    return res.status(400).json({ error: 'Question must be a non-empty string of 2,000 characters or fewer.' });
  }
  if (passageRef !== undefined && passageRef !== null && (typeof passageRef !== 'string' || passageRef.length > 200)) {
    return res.status(400).json({ error: 'Passage reference must be 200 characters or fewer.' });
  }
  if (sessionId !== undefined && sessionId !== null && (typeof sessionId !== 'string' || sessionId.length > 80)) {
    return res.status(400).json({ error: 'Invalid sessionId.' });
  }
  const session = await askStudyQuestion(req.workspaceKey, {
    sessionId,
    bookId: typeof bookId === 'string' ? bookId : null,
    passageRef,
    question
  });
  res.json({ session });
}));

// Mode C: Comprehensive IBS Analysis ONLY
apiRouter.post('/analyses/preview', (req, res) => {
  const { referenceInput, chatMessage, defaultBookId } = req.body || {};
  if (String(referenceInput || '').length > 200 || String(chatMessage || '').length > 1000) {
    return res.status(400).json({ error: 'Input exceeds maximum length.' });
  }
  const preview = previewAnalysisRequest({ referenceInput, chatMessage, defaultBookId });
  if (!preview.ok) {
    return res.status(preview.needsClarification ? 200 : 400).json(preview);
  }
  return res.json(preview);
});

apiRouter.post('/analyses', workspaceAiRateLimiter, asyncRoute(async (req, res) => {
  const { referenceInput, defaultBookId } = req.body || {};
  if (String(referenceInput || '').length > 200) {
    return res.status(400).json({ error: 'Passage reference must be 200 characters or fewer.' });
  }
  const job = await startAnalysisJob(req.workspaceKey, { referenceInput, defaultBookId });
  res.status(202).json({
    jobId: job._id,
    status: job.status,
    normalizedRef: job.normalizedRef,
    verseCount: job.verseCount,
    totalChunks: job.totalChunks,
    completedChunks: job.completedChunks
  });
}));

apiRouter.get('/analyses', asyncRoute(async (req, res) => {
  const jobs = await listAnalysisJobs(req.workspaceKey);
  res.json({ analyses: jobs });
}));

apiRouter.get('/analyses/:id', asyncRoute(async (req, res) => {
  const job = await getAnalysisJob(req.workspaceKey, req.params.id);
  if (!job) {
    return res.status(404).json({ error: 'Analysis report not found.' });
  }
  return res.json({ analysis: job });
}));

apiRouter.post('/analyses/:id/resume', workspaceAiRateLimiter, asyncRoute(async (req, res) => {
  const job = await resumeAnalysisJob(req.workspaceKey, req.params.id);
  res.json({ analysis: job });
}));

apiRouter.delete('/analyses/:id', workspaceWriteRateLimiter, asyncRoute(async (req, res) => {
  const deleted = await deleteAnalysisJob(req.workspaceKey, req.params.id);
  if (!deleted) return res.status(404).json({ error: 'Analysis report not found.' });
  return res.json({ ok: true });
}));

apiRouter.patch('/analyses/:id/remove-item', workspaceWriteRateLimiter, asyncRoute(async (req, res) => {
  const body = req.body;
  if (!body || typeof body !== 'object' || Array.isArray(body) || typeof body.scope !== 'string') {
    return res.status(400).json({ error: 'Invalid item removal payload.' });
  }
  const updated = await removeAnalysisItem(req.workspaceKey, req.params.id, body);
  return res.json({ analysis: updated });
}));

// Study Notes, Compare, History, Export, Import
apiRouter.get('/notes', asyncRoute(async (req, res) => {
  const bookId = typeof req.query.bookId === 'string' && /^[A-Za-z0-9]{2,10}$/.test(req.query.bookId.trim())
    ? req.query.bookId.trim()
    : null;
  const notes = await listStudyNotes(req.workspaceKey, bookId);
  res.json({ notes });
}));

apiRouter.put('/notes', workspaceWriteRateLimiter, asyncRoute(async (req, res) => {
  if (!req.body || typeof req.body !== 'object' || Array.isArray(req.body)) {
    return res.status(400).json({ error: 'Study note payload must be a JSON object.' });
  }
  const note = await upsertStudyNote(req.workspaceKey, req.body);
  res.json({ note });
}));

apiRouter.delete('/notes', workspaceWriteRateLimiter, asyncRoute(async (req, res) => {
  const rawKey = typeof req.query.referenceKey === 'string'
    ? req.query.referenceKey
    : typeof req.body?.referenceKey === 'string'
      ? req.body.referenceKey
      : '';
  const referenceKey = rawKey.trim();
  if (!referenceKey || referenceKey.length > 200) {
    return res.status(400).json({ error: 'Valid referenceKey is required.' });
  }
  const deleted = await deleteStudyNote(req.workspaceKey, referenceKey);
  if (!deleted) return res.status(404).json({ error: 'Study note not found.' });
  return res.json({ ok: true });
}));

apiRouter.post('/notes/compare', workspaceAiRateLimiter, asyncRoute(async (req, res) => {
  const { referenceKey, analysisId } = req.body || {};
  const comparison = await compareUserNotesWithAnalysis(req.workspaceKey, { referenceKey, analysisId });
  res.json({ comparison });
}));

apiRouter.get('/history', asyncRoute(async (req, res) => {
  const history = await getFullHistory(req.workspaceKey);
  res.json(history);
}));

apiRouter.get('/export', asyncRoute(async (req, res) => {
  const bundle = await exportWorkspaceData(req.workspaceKey);
  res.json(bundle);
}));

apiRouter.post('/import', workspaceWriteRateLimiter, express.json({ limit: '2mb' }), asyncRoute(async (req, res) => {
  const result = await importWorkspaceData(req.workspaceKey, req.body);
  res.json({ ok: true, ...result });
}));
