import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import crypto from 'node:crypto';
import mongoose from 'mongoose';

import { createApp } from '../src/app.js';
import { Workspace, StudyNote } from '../src/models/index.js';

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
  } finally {
    await StudyNote.deleteMany({ workspaceKey: { $in: [wkA, wkB] } });
    await Workspace.deleteMany({ workspaceKey: { $in: [wkA, wkB] } });
    await new Promise((r) => server.close(r));
    await mongoose.disconnect();
  }
});

