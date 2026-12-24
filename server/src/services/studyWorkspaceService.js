import crypto from 'node:crypto';
import mongoose from 'mongoose';
import { z } from 'zod';
import { getDatabaseHealth } from '../config/db.js';
import {
  Workspace,
  BookBackground,
  QaSession,
  AnalysisJob,
  StudyNote
} from '../models/index.js';
import { parseAndLookupPassage } from './bibleService.js';
import { CANON_BY_ID, getBookOrder } from '../data/canon.js';
import { generateStructuredAi } from './aiProvider.js';
import { NOTES_COMPARE_SYSTEM_PROMPT } from './goldenRulePrompts.js';

const memoryWorkspaces = new Map();
const memoryNotes = new Map();

function getOrCreateMemWorkspace(workspaceKey) {
  if (!memoryWorkspaces.has(workspaceKey)) {
    memoryWorkspaces.set(workspaceKey, {
      workspaceKey,
      activeBookId: null,
      studyingBooks: [],
      completedPassages: [],
      unresolvedQuestions: [],
      discoveries: [],
      updatedAt: new Date().toISOString()
    });
  }
  return memoryWorkspaces.get(workspaceKey);
}

export async function getWorkspaceSummary(workspaceKey) {
  if (getDatabaseHealth().connected) {
    let ws = await Workspace.findOne({ workspaceKey }).lean();
    if (!ws) {
      ws = (await Workspace.create({ workspaceKey })).toObject();
    }
    const [backgrounds, notes, analyses, qaCount] = await Promise.all([
      BookBackground.find({ workspaceKey }).select('bookId bookName updatedAt modelUsed').lean(),
      StudyNote.find({ workspaceKey }).sort({ updatedAt: -1 }).lean(),
      AnalysisJob.find({ workspaceKey })
        .sort({ createdAt: -1 })
        .limit(20)
        .select('normalizedRef bookIds verseCount status totalChunks completedChunks modelUsed createdAt updatedAt')
        .lean(),
      QaSession.countDocuments({ workspaceKey })
    ]);

    return {
      workspace: ws,
      savedBooks: backgrounds,
      notes,
      recentAnalyses: analyses,
      qaSessionCount: qaCount
    };
  }

  const ws = getOrCreateMemWorkspace(workspaceKey);
  const notes = Array.from(memoryNotes.values()).filter((n) => n.workspaceKey === workspaceKey);
  return {
    workspace: ws,
    savedBooks: [],
    notes,
    recentAnalyses: [],
    qaSessionCount: 0
  };
}

export async function updateWorkspaceState(workspaceKey, patch) {
  const cleanPatch = {};
  if (patch.activeBookId !== undefined) {
    if (patch.activeBookId === null) {
      cleanPatch.activeBookId = null;
    } else {
      const upper = String(patch.activeBookId).toUpperCase();
      if (!CANON_BY_ID.has(upper)) {
        const err = new Error(`Invalid book ID: ${patch.activeBookId}`);
        err.status = 400;
        throw err;
      }
      cleanPatch.activeBookId = upper;
    }
  }

  if (getDatabaseHealth().connected) {
    const update = { $set: cleanPatch, $setOnInsert: { workspaceKey } };
    if (patch.addStudyingBook) {
      const upper = String(patch.addStudyingBook).toUpperCase();
      if (!CANON_BY_ID.has(upper)) {
        const err = new Error(`Invalid book ID: ${patch.addStudyingBook}`);
        err.status = 400;
        throw err;
      }
      update.$addToSet = { studyingBooks: upper };
      if (cleanPatch.activeBookId === undefined) {
        cleanPatch.activeBookId = upper;
      }
    }
    if (patch.removeStudyingBook) {
      const upper = String(patch.removeStudyingBook).toUpperCase();
      const doc = await Workspace.findOne({ workspaceKey });
      if (doc) {
        doc.studyingBooks = (doc.studyingBooks || []).filter((id) => id !== upper);
        if (doc.activeBookId === upper) {
          doc.activeBookId = doc.studyingBooks[0] || null;
        }
        await doc.save();
        return doc.toObject();
      }
    }
    if (patch.deleteQuestionId) {
      return Workspace.findOneAndUpdate(
        { workspaceKey },
        { $pull: { unresolvedQuestions: { id: String(patch.deleteQuestionId).slice(0, 80) } } },
        { returnDocument: 'after' }
      ).lean();
    }
    if (patch.deleteDiscoveryId) {
      return Workspace.findOneAndUpdate(
        { workspaceKey },
        { $pull: { discoveries: { id: String(patch.deleteDiscoveryId).slice(0, 80) } } },
        { returnDocument: 'after' }
      ).lean();
    }
    if (patch.addCompletedPassage) {
      if (typeof patch.addCompletedPassage !== 'string') {
        const err = new Error('Completed passage reference must be a string.');
        err.status = 400;
        throw err;
      }
      const p = parseAndLookupPassage(patch.addCompletedPassage);
      if (p.ok) {
        update.$push = {
          completedPassages: {
            $each: [{
              referenceKey: p.normalizedRef,
              normalizedRef: p.normalizedRef,
              bookId: p.bookIds[0] || ''
            }],
            $slice: -500
          }
        };
      }
    }
    if (patch.addDiscovery) {
      if (typeof patch.addDiscovery !== 'object' || !String(patch.addDiscovery.note || '').trim()) {
        const err = new Error('Discovery note must be a non-empty string.');
        err.status = 400;
        throw err;
      }
      update.$push = {
        ...(update.$push || {}),
        discoveries: {
          $each: [{
            id: crypto.randomUUID(),
            bookId: String(patch.addDiscovery.bookId || '').toUpperCase().slice(0, 10),
            ref: String(patch.addDiscovery.ref || '').slice(0, 80),
            note: String(patch.addDiscovery.note || '').slice(0, 2000),
            createdAt: new Date()
          }],
          $slice: -500
        }
      };
    }
    if (patch.addUnresolvedQuestion) {
      if (typeof patch.addUnresolvedQuestion !== 'object' || !String(patch.addUnresolvedQuestion.question || '').trim()) {
        const err = new Error('Question text must be a non-empty string.');
        err.status = 400;
        throw err;
      }
      update.$push = {
        ...(update.$push || {}),
        unresolvedQuestions: {
          $each: [{
            id: crypto.randomUUID(),
            bookId: String(patch.addUnresolvedQuestion.bookId || '').toUpperCase().slice(0, 10),
            ref: String(patch.addUnresolvedQuestion.ref || '').slice(0, 80),
            question: String(patch.addUnresolvedQuestion.question || '').slice(0, 1000),
            resolved: false,
            createdAt: new Date()
          }],
          $slice: -500
        }
      };
    }
    if (patch.toggleQuestionId) {
      const doc = await Workspace.findOne({ workspaceKey });
      if (doc) {
        const item = doc.unresolvedQuestions.find((q) => q.id === patch.toggleQuestionId);
        if (item) {
          item.resolved = !item.resolved;
          await doc.save();
          return doc.toObject();
        }
      }
    }
    return Workspace.findOneAndUpdate({ workspaceKey }, update, { upsert: true, returnDocument: 'after' }).lean();
  }

  const ws = getOrCreateMemWorkspace(workspaceKey);
  if (cleanPatch.activeBookId !== undefined) ws.activeBookId = cleanPatch.activeBookId;
  if (patch.addStudyingBook) {
    const upper = String(patch.addStudyingBook).toUpperCase();
    if (!ws.studyingBooks.includes(upper)) ws.studyingBooks.push(upper);
    ws.activeBookId = upper;
  }
  if (patch.removeStudyingBook) {
    const upper = String(patch.removeStudyingBook).toUpperCase();
    ws.studyingBooks = ws.studyingBooks.filter((b) => b !== upper);
    if (ws.activeBookId === upper) ws.activeBookId = ws.studyingBooks[0] || null;
  }
  if (patch.deleteQuestionId) {
    ws.unresolvedQuestions = ws.unresolvedQuestions.filter((q) => q.id !== patch.deleteQuestionId);
  }
  if (patch.deleteDiscoveryId) {
    ws.discoveries = ws.discoveries.filter((d) => d.id !== patch.deleteDiscoveryId);
  }
  if (patch.addDiscovery) {
    if (typeof patch.addDiscovery !== 'object' || !String(patch.addDiscovery.note || '').trim()) {
      const err = new Error('Discovery note must be a non-empty string.');
      err.status = 400;
      throw err;
    }
    ws.discoveries.push({
      id: crypto.randomUUID(),
      bookId: String(patch.addDiscovery.bookId || '').toUpperCase().slice(0, 10),
      ref: String(patch.addDiscovery.ref || '').slice(0, 80),
      note: String(patch.addDiscovery.note || '').slice(0, 2000),
      createdAt: new Date().toISOString()
    });
    if (ws.discoveries.length > 500) ws.discoveries = ws.discoveries.slice(-500);
  }
  if (patch.addUnresolvedQuestion) {
    if (typeof patch.addUnresolvedQuestion !== 'object' || !String(patch.addUnresolvedQuestion.question || '').trim()) {
      const err = new Error('Question text must be a non-empty string.');
      err.status = 400;
      throw err;
    }
    ws.unresolvedQuestions.push({
      id: crypto.randomUUID(),
      bookId: String(patch.addUnresolvedQuestion.bookId || '').toUpperCase().slice(0, 10),
      ref: String(patch.addUnresolvedQuestion.ref || '').slice(0, 80),
      question: String(patch.addUnresolvedQuestion.question || '').slice(0, 1000),
      resolved: false,
      createdAt: new Date().toISOString()
    });
    if (ws.unresolvedQuestions.length > 500) ws.unresolvedQuestions = ws.unresolvedQuestions.slice(-500);
  }
  return ws;
}

export async function listStudyNotes(workspaceKey, bookId = null) {
  const filter = { workspaceKey };
  if (bookId) filter.bookId = String(bookId).toUpperCase();
  if (getDatabaseHealth().connected) {
    return StudyNote.find(filter).sort({ updatedAt: -1 }).lean();
  }
  return Array.from(memoryNotes.values())
    .filter((n) => n.workspaceKey === workspaceKey && (!bookId || n.bookId === filter.bookId))
    .sort((a, b) => new Date(b.updatedAt) - new Date(a.updatedAt));
}

export async function upsertStudyNote(workspaceKey, payload) {
  if (!payload || typeof payload.reference !== 'string') {
    const err = new Error('Passage reference must be a string.');
    err.status = 400;
    throw err;
  }
  const parsed = parseAndLookupPassage(payload.reference, typeof payload.bookId === 'string' ? payload.bookId : null);
  if (!parsed.ok) {
    const err = new Error(parsed.error);
    err.status = 400;
    throw err;
  }

  const data = {
    workspaceKey,
    bookId: parsed.bookIds[0] || String(payload.bookId || '').toUpperCase(),
    referenceKey: parsed.normalizedRef,
    normalizedRef: parsed.normalizedRef,
    userObservations: String(payload.userObservations || '').slice(0, 20000),
    userInterpretation: String(payload.userInterpretation || '').slice(0, 20000),
    userApplication: String(payload.userApplication || '').slice(0, 20000),
    userNotes: String(payload.userNotes || '').slice(0, 20000),
    status: payload.status === 'completed' ? 'completed' : 'studying'
  };

  if (getDatabaseHealth().connected) {
    return StudyNote.findOneAndUpdate(
      { workspaceKey, referenceKey: data.referenceKey },
      { $set: data },
      { upsert: true, returnDocument: 'after' }
    ).lean();
  }

  const key = `${workspaceKey}:${data.referenceKey}`;
  const doc = { ...data, updatedAt: new Date().toISOString() };
  memoryNotes.set(key, doc);
  return doc;
}

export async function deleteStudyNote(workspaceKey, referenceKey) {
  const cleanRef = String(referenceKey || '').trim();
  if (!cleanRef) return false;
  const parsed = parseAndLookupPassage(cleanRef);
  const targetKey = parsed.ok ? parsed.normalizedRef : cleanRef;

  if (getDatabaseHealth().connected) {
    const res = await StudyNote.deleteOne({ workspaceKey, referenceKey: targetKey });
    return res.deletedCount > 0;
  }
  return memoryNotes.delete(`${workspaceKey}:${targetKey}`);
}

const CompareSchema = z.object({
  affirmedObservations: z.array(z.string()).default([]),
  missedDetails: z.array(
    z.object({
      detail: z.string(),
      verseRef: z.string()
    })
  ).default([]),
  interpretationCheck: z.string(),
  encouragingNextStep: z.string()
});

const COMPARE_JSON_SCHEMA = {
  type: 'object',
  required: ['affirmedObservations', 'missedDetails', 'interpretationCheck', 'encouragingNextStep'],
  properties: {
    affirmedObservations: { type: 'array', items: { type: 'string' } },
    missedDetails: {
      type: 'array',
      items: {
        type: 'object',
        required: ['detail', 'verseRef'],
        properties: {
          detail: { type: 'string' },
          verseRef: { type: 'string' }
        }
      }
    },
    interpretationCheck: { type: 'string' },
    encouragingNextStep: { type: 'string' }
  }
};

/**
 * Only called when the user explicitly clicks "Compare my notes with AI analysis".
 * Section 13: User notes are NEVER sent to Gemini unless explicitly requested for comparison.
 */
export async function compareUserNotesWithAnalysis(workspaceKey, { referenceKey, analysisId }) {
  const parsed = parseAndLookupPassage(referenceKey);
  if (!parsed.ok) {
    const err = new Error(parsed.error);
    err.status = 400;
    throw err;
  }

  let note = null;
  let analysis = null;
  if (getDatabaseHealth().connected) {
    note = await StudyNote.findOne({ workspaceKey, referenceKey: parsed.normalizedRef }).lean();
    if (analysisId && mongoose.isValidObjectId(analysisId)) {
      analysis = await AnalysisJob.findOne({ _id: analysisId, workspaceKey, status: 'completed' }).lean();
    } else {
      analysis = await AnalysisJob.findOne({
        workspaceKey,
        normalizedRef: parsed.normalizedRef,
        status: 'completed'
      }).sort({ createdAt: -1 }).lean();
    }
  } else {
    note = memoryNotes.get(`${workspaceKey}:${parsed.normalizedRef}`) || null;
  }

  if (!note || (!note.userObservations && !note.userNotes && !note.userInterpretation)) {
    const err = new Error('Write your own observations or notes first before requesting a comparison.');
    err.status = 400;
    throw err;
  }

  const versesBlock = parsed.verses.map((v) => `${v.ref}: "${v.text}"`).join('\n');
  const aiSummary = analysis?.finalReport?.sections?.[0]?.aiResult
    ? JSON.stringify(analysis.finalReport.sections[0].aiResult.observation).slice(0, 3000)
    : 'No completed IBS report attached; compare directly against the KJV passage text.';

  const maxBookOrder = Math.max(...parsed.bookIds.map((id) => getBookOrder(id) || 66));
  const userPrompt = `Passage: ${parsed.normalizedRef}
CANONICAL ORDER RULE: Cite only this book and books BEFORE it (Books 1–${maxBookOrder}). Never refer forward to books after Book ${maxBookOrder}.
KJV Verses:
${versesBlock}

Student's Own Observations:
${note.userObservations || '(empty)'}

Student's Own Interpretation/Application/Notes:
${[note.userInterpretation, note.userApplication, note.userNotes].filter(Boolean).join('\n') || '(empty)'}

Reference AI Observations Summary:
${aiSummary}

Compare the student's notes gently and accurately against the passage text.`;

  const aiRes = await generateStructuredAi({
    systemPrompt: NOTES_COMPARE_SYSTEM_PROMPT,
    userPrompt,
    jsonSchema: COMPARE_JSON_SCHEMA,
    zodSchema: CompareSchema,
    preferAnalysisModel: false
  });

  const result = {
    ...aiRes.data,
    modelUsed: aiRes.modelUsed,
    comparedAt: new Date().toISOString()
  };

  if (getDatabaseHealth().connected && note._id) {
    await StudyNote.updateOne({ _id: note._id }, { $set: { compareResult: result } });
  }

  return result;
}

export async function getFullHistory(workspaceKey) {
  if (!getDatabaseHealth().connected) {
    return {
      workspace: getOrCreateMemWorkspace(workspaceKey),
      backgrounds: [],
      notes: Array.from(memoryNotes.values()).filter((n) => n.workspaceKey === workspaceKey),
      analyses: [],
      qaSessions: []
    };
  }
  const [workspace, backgrounds, notes, analyses, qaSessions] = await Promise.all([
    Workspace.findOne({ workspaceKey }).lean(),
    BookBackground.find({ workspaceKey }).sort({ updatedAt: -1 }).lean(),
    StudyNote.find({ workspaceKey }).sort({ updatedAt: -1 }).lean(),
    AnalysisJob.find({ workspaceKey }).sort({ createdAt: -1 }).lean(),
    QaSession.find({ workspaceKey }).sort({ updatedAt: -1 }).lean()
  ]);

  return {
    workspace: workspace || { workspaceKey, activeBookId: null, completedPassages: [], unresolvedQuestions: [], discoveries: [] },
    backgrounds,
    notes,
    analyses,
    qaSessions
  };
}

