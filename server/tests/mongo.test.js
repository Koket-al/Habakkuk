import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import crypto from 'node:crypto';
import mongoose from 'mongoose';

import { createApp } from '../src/app.js';
import {
  AnalysisJob,
  BookBackground,
  QaSession,
  StudyNote,
  Workspace
} from '../src/models/index.js';

const MONGO_URI = process.env.TEST_MONGODB_URI || 'mongodb://127.0.0.1:27017/ibs_bible_study_test';

async function startServer() {
  const app = createApp();
  return new Promise((resolve) => {
    const server = http.createServer(app);
    server.listen(0, '127.0.0.1', () => {
      const addr = server.address();
      resolve({ server, baseUrl: `http://127.0.0.1:${addr.port}` });
    });
  });
}

test('MongoDB Persistence & Workspace Isolation End-to-End', async () => {
  await mongoose.connect(MONGO_URI, { serverSelectionTimeoutMS: 5000 });
  const wkA = crypto.randomUUID();
  const wkB = crypto.randomUUID();
  const { server, baseUrl } = await startServer();

  try {
    // Verify health reports connected database
    const healthRes = await fetch(`${baseUrl}/api/health`);
    const health = await healthRes.json();
    assert.equal(health.database.connected, true);
    assert.equal(health.database.state, 'connected');

    // Save note in Workspace A
    const putRes = await fetch(`${baseUrl}/api/notes`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', 'X-Workspace-Key': wkA },
      body: JSON.stringify({
        reference: 'Galatians 1:1-10',
        bookId: 'GAL',
        userObservations: 'Repeated gospel 4 times in vv. 6-9.',
        status: 'studying'
      })
    });
    assert.equal(putRes.status, 200);

    // Update workspace active book + discovery + unresolved question
    const patchRes = await fetch(`${baseUrl}/api/workspace`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', 'X-Workspace-Key': wkA },
      body: JSON.stringify({
        activeBookId: 'GAL',
        addDiscovery: { bookId: 'GAL', ref: 'Galatians 1:6', note: 'Called into grace of Christ.' },
        addUnresolvedQuestion: { bookId: 'GAL', ref: 'Galatians 1:17', question: 'Why Arabia before Damascus?' }
      })
    });
    assert.equal(patchRes.status, 200);

    // Verify stored in MongoDB and isolated from Workspace B
    const wkARead = await fetch(`${baseUrl}/api/history`, {
      headers: { 'X-Workspace-Key': wkA }
    });
    const histA = await wkARead.json();
    assert.equal(histA.notes.length, 1);
    assert.equal(histA.workspace.activeBookId, 'GAL');
    assert.equal(histA.workspace.discoveries.length, 1);
    assert.equal(histA.workspace.unresolvedQuestions.length, 1);

    const wkBRead = await fetch(`${baseUrl}/api/history`, {
      headers: { 'X-Workspace-Key': wkB }
    });
    const histB = await wkBRead.json();
    assert.equal(histB.notes.length, 0);
    assert.equal(histB.workspace.activeBookId, null);

    // Non-ObjectId UUID analysis / Q&A IDs must return 404 cleanly (never 500 Cast to ObjectId failed)
    const uuidAnalysisRes = await fetch(`${baseUrl}/api/analyses/${crypto.randomUUID()}`, {
      headers: { 'X-Workspace-Key': wkA }
    });
    assert.equal(uuidAnalysisRes.status, 404);

    const uuidQaRes = await fetch(`${baseUrl}/api/ask/${crypto.randomUUID()}`, {
      headers: { 'X-Workspace-Key': wkA }
    });
    assert.equal(uuidQaRes.status, 404);

    // Seed BookBackground, QaSession, and AnalysisJob for delete & granular remove-item tests
    await BookBackground.create({
      workspaceKey: wkA,
      bookId: 'GAL',
      bookName: 'Galatians',
      report: { purpose: 'Test' },
      sources: []
    });
    const qaDoc = await QaSession.create({
      workspaceKey: wkA,
      bookId: 'GAL',
      title: 'Test Thread',
      messages: [{ role: 'user', content: 'Who wrote Galatians?' }]
    });
    const jobDoc = await AnalysisJob.create({
      workspaceKey: wkA,
      referenceInput: 'Galatians 1:6-9',
      normalizedRef: 'Galatians 1:6–9',
      bookIds: ['GAL'],
      verseCount: 4,
      status: 'completed',
      totalChunks: 1,
      completedChunks: 1,
      chunks: [
        {
          index: 0,
          label: 'Galatians 1:6–9',
          aiResult: {
            observation: {
              repeatedWordsAndPhrasesNotes: 'Notice accursed and gospel.',
              repeatedIdeasAndThemes: [{ basis: 'Text', point: 'Single gospel', verseRefs: ['Galatians 1:6'] }]
            },
            interpretation: {
              immediateChapterBookContext: [{ basis: 'Inference', point: 'Rebuke context', verseRefs: ['Galatians 1:6'] }],
              verseByVerseExposition: [{ ref: 'Galatians 1:6', basis: 'Text', exposition: 'Marveling' }]
            },
            application: {
              commandsToObey: [{ basis: 'Text', point: 'Hold fast', verseRefs: ['Galatians 1:8'] }],
              reflectionQuestions: ['What competes with grace?']
            },
            additionalDiscoveries: [{ category: 'Rhetoric', basis: 'Text', finding: 'Double curse', verseRefs: ['Galatians 1:8–9'] }]
          }
        }
      ],
      finalReport: {
        synthesis: { overallSummary: 'Hold fast to grace.' },
        textAnalysis: {
          wholeRange: {
            repeatedPhrases: [{ phrase: 'let him be accursed', count: 2, locations: [] }],
            rankedKeywords: [{ word: 'gospel', count: 4, locations: [] }],
            allWords: [{ word: 'gospel', count: 4, locations: [] }],
            relatedForms: [{ family: 'preach', totalCount: 3, forms: [] }]
          },
          perChapter: []
        },
        stepTerms: [{ strong: 'G2098', lemma: 'εὐαγγέλιον', translit: 'euaggelion', gloss: 'gospel', occurrences: ['Galatians 1:6'] }],
        crossReferences: [{ sourceRef: 'Galatians 1:8', references: [{ ref: '1 Corinthians 16:22', kjvText: 'Anathema' }] }],
        sections: [
          {
            index: 0,
            label: 'Galatians 1:6–9',
            aiResult: {
              observation: {
                repeatedWordsAndPhrasesNotes: 'Notice accursed and gospel.',
                repeatedIdeasAndThemes: [{ basis: 'Text', point: 'Single gospel', verseRefs: ['Galatians 1:6'] }]
              },
              interpretation: {
                immediateChapterBookContext: [{ basis: 'Inference', point: 'Rebuke context', verseRefs: ['Galatians 1:6'] }],
                verseByVerseExposition: [{ ref: 'Galatians 1:6', basis: 'Text', exposition: 'Marveling' }]
              },
              application: {
                commandsToObey: [{ basis: 'Text', point: 'Hold fast', verseRefs: ['Galatians 1:8'] }],
                reflectionQuestions: ['What competes with grace?']
              },
              additionalDiscoveries: [{ category: 'Rhetoric', basis: 'Text', finding: 'Double curse', verseRefs: ['Galatians 1:8–9'] }]
            }
          }
        ]
      }
    });

    // Cross-workspace delete/remove-item must fail cleanly with 404
    const crossBgDel = await fetch(`${baseUrl}/api/background/GAL`, {
      method: 'DELETE',
      headers: { 'X-Workspace-Key': wkB }
    });
    assert.equal(crossBgDel.status, 404);

    // Granular remove-item checks across scopes
    const scopesToRemove = [
      { scope: 'observation', sectionIndex: 0, field: 'repeatedIdeasAndThemes', itemIndex: 0 },
      { scope: 'observationNotes', sectionIndex: 0 },
      { scope: 'interpretation', sectionIndex: 0, field: 'immediateChapterBookContext', itemIndex: 0 },
      { scope: 'interpretation', sectionIndex: 0, field: 'verseByVerseExposition', itemIndex: 0 },
      { scope: 'application', sectionIndex: 0, field: 'commandsToObey', itemIndex: 0 },
      { scope: 'application', sectionIndex: 0, field: 'reflectionQuestions', itemIndex: 0 },
      { scope: 'discovery', sectionIndex: 0, itemIndex: 0 },
      { scope: 'synthesis' },
      { scope: 'repeatedPhrase', sectionIndex: -1, key: 'let him be accursed' },
      { scope: 'rankedKeyword', sectionIndex: -1, key: 'gospel' },
      { scope: 'relatedForm', sectionIndex: -1, key: 'preach' },
      { scope: 'stepTerm', key: 'G2098' },
      { scope: 'crossReference', field: 'Galatians 1:8', key: '1 Corinthians 16:22' }
    ];

    let latestReport;
    for (const payload of scopesToRemove) {
      const rmRes = await fetch(`${baseUrl}/api/analyses/${jobDoc._id}/remove-item`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', 'X-Workspace-Key': wkA },
        body: JSON.stringify(payload)
      });
      assert.equal(rmRes.status, 200, `Failed removing ${payload.scope}`);
      const rmBody = await rmRes.json();
      latestReport = rmBody.analysis.finalReport;
    }

    assert.equal(latestReport.sections[0].aiResult.observation.repeatedIdeasAndThemes.length, 0);
    assert.equal(latestReport.sections[0].aiResult.observation.repeatedWordsAndPhrasesNotes, '');
    assert.equal(latestReport.sections[0].aiResult.interpretation.verseByVerseExposition.length, 0);
    assert.equal(latestReport.sections[0].aiResult.application.reflectionQuestions.length, 0);
    assert.equal(latestReport.sections[0].aiResult.additionalDiscoveries.length, 0);
    assert.equal(latestReport.synthesis, null);
    assert.equal(latestReport.textAnalysis.wholeRange.repeatedPhrases.length, 0);
    assert.equal(latestReport.textAnalysis.wholeRange.rankedKeywords.length, 0);
    assert.equal(latestReport.textAnalysis.wholeRange.relatedForms.length, 0);
    assert.equal(latestReport.stepTerms.length, 0);
    assert.equal(latestReport.crossReferences.length, 0);

    // Whole-record deletes
    assert.equal((await fetch(`${baseUrl}/api/background/GAL`, { method: 'DELETE', headers: { 'X-Workspace-Key': wkA } })).status, 200);
    assert.equal((await fetch(`${baseUrl}/api/ask/${qaDoc._id}`, { method: 'DELETE', headers: { 'X-Workspace-Key': wkA } })).status, 200);
    assert.equal((await fetch(`${baseUrl}/api/analyses/${jobDoc._id}`, { method: 'DELETE', headers: { 'X-Workspace-Key': wkA } })).status, 200);
  } finally {
    await AnalysisJob.deleteMany({ workspaceKey: { $in: [wkA, wkB] } });
    await QaSession.deleteMany({ workspaceKey: { $in: [wkA, wkB] } });
    await BookBackground.deleteMany({ workspaceKey: { $in: [wkA, wkB] } });
    await StudyNote.deleteMany({ workspaceKey: { $in: [wkA, wkB] } });
    await Workspace.deleteMany({ workspaceKey: { $in: [wkA, wkB] } });
    await new Promise((r) => server.close(r));
    await mongoose.disconnect();
  }
});

