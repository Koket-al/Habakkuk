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
import { CANON_BY_ID } from '../data/canon.js';
import { generateStructuredAi } from './aiProvider.js';
import { NOTES_COMPARE_SYSTEM_PROMPT } from './goldenRulePrompts.js';

const memoryWorkspaces = new Map();
const memoryNotes = new Map();

function getOrCreateMemWorkspace(workspaceKey) {
  if (!memoryWorkspaces.has(workspaceKey)) {
    memoryWorkspaces.set(workspaceKey, {
      workspaceKey,
      activeBookId: null,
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
    if (patch.addCompletedPassage) {
      const p = parseAndLookupPassage(patch.addCompletedPassage);
      if (p.ok) {
        update.$push = {
          completedPassages: {
            referenceKey: p.normalizedRef,
            normalizedRef: p.normalizedRef,
            bookId: p.bookIds[0] || ''
          }
        };
      }
    }
    if (patch.addDiscovery) {
      update.$push = {
        ...(update.$push || {}),
        discoveries: {
          id: crypto.randomUUID(),
          bookId: String(patch.addDiscovery.bookId || '').toUpperCase(),
          ref: String(patch.addDiscovery.ref || '').slice(0, 80),
          note: String(patch.addDiscovery.note || '').slice(0, 2000),
          createdAt: new Date()
        }
      };
    }
    if (patch.addUnresolvedQuestion) {
      update.$push = {
        ...(update.$push || {}),
        unresolvedQuestions: {
          id: crypto.randomUUID(),
          bookId: String(patch.addUnresolvedQuestion.bookId || '').toUpperCase(),
          ref: String(patch.addUnresolvedQuestion.ref || '').slice(0, 80),
          question: String(patch.addUnresolvedQuestion.question || '').slice(0, 1000),
          resolved: false,
          createdAt: new Date()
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
    return Workspace.findOneAndUpdate({ workspaceKey }, update, { upsert: true, new: true }).lean();
  }

  const ws = getOrCreateMemWorkspace(workspaceKey);
  if (cleanPatch.activeBookId !== undefined) ws.activeBookId = cleanPatch.activeBookId;
  if (patch.addDiscovery) {
    ws.discoveries.push({ id: crypto.randomUUID(), ...patch.addDiscovery, createdAt: new Date().toISOString() });
  }
  if (patch.addUnresolvedQuestion) {
    ws.unresolvedQuestions.push({ id: crypto.randomUUID(), ...patch.addUnresolvedQuestion, resolved: false, createdAt: new Date().toISOString() });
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
  const parsed = parseAndLookupPassage(payload.reference, payload.bookId || null);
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
      { upsert: true, new: true }
    ).lean();
  }

  const key = `${workspaceKey}:${data.referenceKey}`;
  const doc = { ...data, updatedAt: new Date().toISOString() };
  memoryNotes.set(key, doc);
  return doc;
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

  const userPrompt = `Passage: ${parsed.normalizedRef}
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

export async function exportWorkspaceData(workspaceKey) {
  const history = await getFullHistory(workspaceKey);
  return {
    schemaVersion: '1.0',
    exportedAt: new Date().toISOString(),
    app: 'Berean Desk IBS Agent',
    data: {
      activeBookId: history.workspace?.activeBookId || null,
      completedPassages: history.workspace?.completedPassages || [],
      unresolvedQuestions: history.workspace?.unresolvedQuestions || [],
      discoveries: history.workspace?.discoveries || [],
      backgrounds: history.backgrounds.map(({ _id, __v, workspaceKey: _wk, ...rest }) => rest),
      notes: history.notes.map(({ _id, __v, workspaceKey: _wk, ...rest }) => rest),
      analyses: history.analyses.map(({ _id, __v, workspaceKey: _wk, ...rest }) => rest),
      qaSessions: history.qaSessions.map(({ _id, __v, workspaceKey: _wk, ...rest }) => rest)
    }
  };
}

const ImportPayloadSchema = z.object({
  schemaVersion: z.string(),
  data: z.object({
    activeBookId: z.string().nullable().optional(),
    completedPassages: z.array(z.any()).max(1000).optional().default([]),
    unresolvedQuestions: z.array(z.any()).max(1000).optional().default([]),
    discoveries: z.array(z.any()).max(1000).optional().default([]),
    backgrounds: z.array(z.object({
      bookId: z.string(),
      bookName: z.string(),
      report: z.any(),
      sources: z.array(z.any()).optional().default([]),
      researchStatus: z.string().optional().default('ok'),
      modelUsed: z.string().optional().default('')
    })).max(66).optional().default([]),
    notes: z.array(z.object({
      bookId: z.string(),
      referenceKey: z.string(),
      normalizedRef: z.string(),
      userObservations: z.string().optional().default(''),
      userInterpretation: z.string().optional().default(''),
      userApplication: z.string().optional().default(''),
      userNotes: z.string().optional().default(''),
      status: z.enum(['studying', 'completed']).optional().default('studying')
    })).max(2000).optional().default([]),
    analyses: z.array(z.any()).max(500).optional().default([]),
    qaSessions: z.array(z.any()).max(500).optional().default([])
  })
});

export async function importWorkspaceData(workspaceKey, rawJson) {
  const parsed = ImportPayloadSchema.safeParse(rawJson);
  if (!parsed.success) {
    const err = new Error(`Invalid import JSON structure: ${parsed.error.issues[0]?.message || 'Schema mismatch'}`);
    err.status = 400;
    throw err;
  }

  const d = parsed.data.data;
  if (d.activeBookId && !CANON_BY_ID.has(d.activeBookId.toUpperCase())) {
    const err = new Error(`Invalid activeBookId in import: ${d.activeBookId}`);
    err.status = 400;
    throw err;
  }

  if (!getDatabaseHealth().connected) {
    const ws = getOrCreateMemWorkspace(workspaceKey);
    ws.activeBookId = d.activeBookId || null;
    ws.completedPassages = d.completedPassages;
    ws.unresolvedQuestions = d.unresolvedQuestions;
    ws.discoveries = d.discoveries;
    for (const n of d.notes) {
      memoryNotes.set(`${workspaceKey}:${n.referenceKey}`, { ...n, workspaceKey, updatedAt: new Date().toISOString() });
    }
    return { imported: { notes: d.notes.length, backgrounds: d.backgrounds.length } };
  }

  await Workspace.findOneAndUpdate(
    { workspaceKey },
    {
      $set: {
        activeBookId: d.activeBookId || null,
        completedPassages: d.completedPassages,
        unresolvedQuestions: d.unresolvedQuestions,
        discoveries: d.discoveries
      }
    },
    { upsert: true }
  );

  for (const bg of d.backgrounds) {
    if (!CANON_BY_ID.has(bg.bookId.toUpperCase())) continue;
    await BookBackground.findOneAndUpdate(
      { workspaceKey, bookId: bg.bookId.toUpperCase() },
      { $set: { ...bg, workspaceKey, bookId: bg.bookId.toUpperCase() } },
      { upsert: true }
    );
  }

  for (const n of d.notes) {
    await StudyNote.findOneAndUpdate(
      { workspaceKey, referenceKey: n.referenceKey },
      { $set: { ...n, workspaceKey } },
      { upsert: true }
    );
  }

  for (const a of d.analyses) {
    if (!a.normalizedRef || !a.referenceInput) continue;
    await AnalysisJob.create({
      ...a,
      _id: undefined,
      workspaceKey
    });
  }

  for (const q of d.qaSessions) {
    if (!Array.isArray(q.messages)) continue;
    await QaSession.create({
      ...q,
      _id: undefined,
      workspaceKey
    });
  }

  return {
    imported: {
      backgrounds: d.backgrounds.length,
      notes: d.notes.length,
      analyses: d.analyses.length,
      qaSessions: d.qaSessions.length
    }
  };
}

