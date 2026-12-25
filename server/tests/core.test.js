import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { createApp } from '../src/app.js';
import { loadKjvDataset, parseAndLookupPassage, lookupPassageForVersion } from '../src/services/bibleService.js';
import { getBookOrder, isBookIdsAllowedForOrder } from '../src/data/canon.js';
import { analyzePassageText } from '../src/services/textEngine.js';
import { lookupOriginalLanguageForVerses } from '../src/services/stepService.js';
import { lookupCrossReferencesForVerses } from '../src/services/xrefService.js';
import {
  enforceCitationsOnObject,
  isPrivateOrReservedIp,
  isSafePublicHttpsUrl,
  loadTrustedRegistry
} from '../src/services/researchService.js';
import {
  BOOK_BACKGROUND_SYSTEM_PROMPT,
  QA_SYSTEM_PROMPT,
  IBS_ANALYSIS_SYSTEM_PROMPT,
  NOTES_COMPARE_SYSTEM_PROMPT
} from '../src/services/goldenRulePrompts.js';
import { previewAnalysisRequest } from '../src/services/ibsAnalysisService.js';
import { isAllowedOrigin, redactSecrets, sanitizeNoSql } from '../src/middleware/security.js';
import { formatAiErrorMessage } from '../src/services/aiProvider.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const SERVER_ROOT = path.resolve(__dirname, '..');

async function startTestServer() {
  const app = createApp();
  return new Promise((resolve) => {
    const server = http.createServer(app);
    server.listen(0, '127.0.0.1', () => {
      const addr = server.address();
      resolve({
        server,
        baseUrl: `http://127.0.0.1:${addr.port}`
      });
    });
  });
}

test('1. Dataset Integrity: 66 books (39 OT / 27 NT), 1,189 chapters, 31,102 verses & spot checks', () => {
  const kjv = loadKjvDataset();
  assert.equal(kjv.books.length, 66);
  const ot = kjv.books.filter((b) => b.testament === 'OT');
  const nt = kjv.books.filter((b) => b.testament === 'NT');
  assert.equal(ot.length, 39);
  assert.equal(nt.length, 27);
  assert.equal(kjv.books[0].name, 'Genesis');
  assert.equal(kjv.books[38].name, 'Malachi');
  assert.equal(kjv.books[39].name, 'Matthew');
  assert.equal(kjv.books[65].name, 'Revelation');

  let chapters = 0;
  let verses = 0;
  for (const b of kjv.books) {
    chapters += b.chapters.length;
    for (const c of b.chapters) verses += c.verses.length;
  }
  assert.equal(chapters, 1189);
  assert.equal(verses, 31102);

  const gen11 = parseAndLookupPassage('Genesis 1:1');
  assert.equal(gen11.ok, true);
  assert.equal(gen11.verses[0].text, 'In the beginning God created the heaven and the earth.');

  const john316 = parseAndLookupPassage('John 3:16');
  assert.equal(john316.ok, true);
  assert.match(john316.verses[0].text, /^For God so loved the world/);

  const psa231 = parseAndLookupPassage('Psalm 23:1');
  assert.equal(psa231.ok, true);
  assert.equal(psa231.verses[0].text, 'The LORD is my shepherd; I shall not want.');
  assert.ok(psa231.verses[0].segments.some((s) => s.t === 'LORD' && s.d === 1));
  assert.ok(psa231.verses[0].segments.some((s) => s.t === 'is' && s.i === 1));
});

test('2. Reference Parser: single, multi, chapter, cross-chapter, whole book, single-chapter, & invalid ranges', () => {
  assert.equal(parseAndLookupPassage('Galatians 1:1').verseCount, 1);
  assert.equal(parseAndLookupPassage('Galatians 1:11–24').verseCount, 14);
  assert.equal(parseAndLookupPassage('Galatians 1').verseCount, 24);
  assert.equal(parseAndLookupPassage('Galatians 1–3').chapterCount, 3);
  assert.equal(parseAndLookupPassage('Galatians 1:1–2:10').verseCount, 34);
  assert.equal(parseAndLookupPassage('Galatians').chapterCount, 6);
  assert.equal(parseAndLookupPassage('Galatians').verseCount, 149);

  const multi = parseAndLookupPassage('Gal. 1:1–5; 2:11–14');
  assert.equal(multi.ok, true);
  assert.equal(multi.verseCount, 9);

  const jude4 = parseAndLookupPassage('Jude 4');
  assert.equal(jude4.ok, true);
  assert.equal(jude4.verseCount, 1);
  assert.equal(jude4.normalizedRef, 'Jude 4');

  // Invalid references must explain clearly
  const badChap = parseAndLookupPassage('Galatians 7');
  assert.equal(badChap.ok, false);
  assert.match(badChap.error, /6 chapters/);

  const badVerse = parseAndLookupPassage('Galatians 1:99');
  assert.equal(badVerse.ok, false);
  assert.match(badVerse.error, /24 verses/);

  const reversed = parseAndLookupPassage('Galatians 2:10–1:1');
  assert.equal(reversed.ok, false);
  assert.match(reversed.error, /comes after end/);

  const apocrypha = parseAndLookupPassage('2 Maccabees 1:1');
  assert.equal(apocrypha.ok, false);
  assert.match(apocrypha.error, /66-book Bible/);
});

test('3. Text-Analysis Engine: Required Galatians 1:6–9 test, divine names, related forms & per-chapter', () => {
  const gal = parseAndLookupPassage('Galatians 1:6–9');
  assert.equal(gal.ok, true);
  const analysis = analyzePassageText(gal.verses);

  const gospelEntry = analysis.wholeRange.rankedKeywords.find((w) => w.word === 'gospel');
  assert.ok(gospelEntry, '"gospel" must appear in rankedKeywords');
  assert.equal(gospelEntry.count, 4);
  assert.deepEqual(
    gospelEntry.locations.map((l) => l.ref),
    ['Galatians 1:6', 'Galatians 1:7', 'Galatians 1:8', 'Galatians 1:9']
  );

  const accursedPhrase = analysis.wholeRange.repeatedPhrases.find(
    (p) => p.phrase === 'let him be accursed'
  );
  assert.ok(accursedPhrase, '"let him be accursed" phrase must appear');
  assert.equal(accursedPhrase.count, 2);
  assert.deepEqual(
    accursedPhrase.locations.map((l) => l.ref),
    ['Galatians 1:8', 'Galatians 1:9']
  );

  const preachPhrase = analysis.wholeRange.repeatedPhrases.find(
    (p) => p.phrase === 'preach any other gospel unto you than that'
  );
  assert.ok(preachPhrase, '"preach any other gospel unto you than that" longest phrase must appear');
  assert.equal(preachPhrase.count, 2);
  assert.deepEqual(
    preachPhrase.locations.map((l) => l.ref),
    ['Galatians 1:8', 'Galatians 1:9']
  );

  // Divine name distinction: LORD vs Lord
  const ps = parseAndLookupPassage('Psalm 110:1');
  const psText = analyzePassageText(ps.verses);
  assert.ok(psText.wholeRange.allWords.some((w) => w.word === 'LORD'));
  assert.ok(psText.wholeRange.allWords.some((w) => w.word === 'lord'));

  // Per-chapter view on multi-chapter selection
  const multiCh = parseAndLookupPassage('Galatians 1–2');
  const multiAnalysis = analyzePassageText(multiCh.verses);
  assert.equal(multiAnalysis.perChapter.length, 2);
  assert.equal(multiAnalysis.perChapter[0].label, 'Galatians 1');
  assert.equal(multiAnalysis.perChapter[1].label, 'Galatians 2');
});

test('4. Golden Rule Prompts, Chat Confirmation Card & Citation Enforcement', () => {
  assert.match(BOOK_BACKGROUND_SYSTEM_PROMPT, /NEVER produce chapter-by-chapter/i);
  assert.match(BOOK_BACKGROUND_SYSTEM_PROMPT, /BEFORE the book being studied/i);
  assert.match(QA_SYSTEM_PROMPT, /NEVER convert a question into a full Inductive Bible Study/i);
  assert.match(QA_SYSTEM_PROMPT, /NEVER go forward/i);
  assert.match(IBS_ANALYSIS_SYSTEM_PROMPT, /context, outside your range/);
  assert.match(IBS_ANALYSIS_SYSTEM_PROMPT, /NO FORWARD BOOKS RULE/i);
  assert.match(NOTES_COMPARE_SYSTEM_PROMPT, /Do not refer forward to later books/i);

  // Canonical order helper checks (studying Habakkuk, book 35 of 66)
  assert.equal(getBookOrder('Habakkuk'), 35);
  assert.equal(isBookIdsAllowedForOrder(['GEN'], 35), true);
  assert.equal(isBookIdsAllowedForOrder(['ISA'], 35), true);
  assert.equal(isBookIdsAllowedForOrder(['HAB'], 35, { allowSameBook: true }), true);
  assert.equal(isBookIdsAllowedForOrder(['HAB'], 35, { allowSameBook: false }), false);
  assert.equal(isBookIdsAllowedForOrder(['ROM'], 35), false);
  assert.equal(isBookIdsAllowedForOrder(['REV'], 35), false);

  const preview = previewAnalysisRequest({
    chatMessage: 'I have finished studying Galatians 1:1–10. Conduct a comprehensive IBS study.'
  });
  assert.equal(preview.ok, true);
  assert.equal(preview.needsConfirmation, true);
  assert.equal(preview.normalizedRef, 'Galatians 1:1–10');
  assert.equal(preview.verseCount, 10);

  const ambiguous = previewAnalysisRequest({
    chatMessage: 'I read some verses today, please analyze them.'
  });
  assert.equal(ambiguous.ok, false);
  assert.equal(ambiguous.needsClarification, true);

  // Citation enforcement strips invented URLs & invalid S99 IDs
  const sourceMap = new Map([
    ['S1', { id: 'S1', title: 'SBL', url: 'https://www.bibleodyssey.org/galatians' }]
  ]);
  const used = new Set();
  const sanitized = enforceCitationsOnObject(
    {
      summary: 'See [blog](https://randomblog.com/bad) and https://evil.example/x [S1].',
      sourceIds: ['S1', 'S99'],
      url: 'https://hallucinated.com'
    },
    sourceMap,
    used
  );
  assert.equal(sanitized.url, undefined);
  assert.doesNotMatch(sanitized.summary, /randomblog\.com/);
  assert.doesNotMatch(sanitized.summary, /evil\.example/);
  assert.deepEqual(sanitized.sourceIds, ['S1']);
  assert.ok(used.has('S1'));

  const registry = loadTrustedRegistry();
  const domains = registry.map((d) => d.domain);
  for (const required of [
    'stepbible.org',
    'tyndalehouse.com',
    'bibleodyssey.org',
    'sbl-site.org',
    'biblicalarchaeology.org',
    'britannica.com',
    'perseus.tufts.edu',
    'pleiades.stoa.org',
    'ccel.org'
  ]) {
    assert.ok(domains.includes(required), `Trusted registry must contain ${required}`);
  }
});

test('5. STEPBible & OpenBible Data Verification (if compiled)', () => {
  const stepDir = path.join(SERVER_ROOT, 'data', 'step');
  if (fs.existsSync(stepDir)) {
    const gal = parseAndLookupPassage('Galatians 1:8–9');
    const step = lookupOriginalLanguageForVerses(gal.verses);
    assert.equal(step.available, true);
    assert.ok(step.keyTerms.length > 0);
  }
  const xrefDir = path.join(SERVER_ROOT, 'data', 'xrefs');
  if (fs.existsSync(xrefDir)) {
    const gen11 = parseAndLookupPassage('Genesis 1:1');
    const xr = lookupCrossReferencesForVerses(gen11.verses);
    assert.equal(xr.available, true);
    assert.ok(xr.byVerse[0].references.length > 0);

    // Progressive revelation cross-reference cap: studying Habakkuk 2:4 (order 35) must NEVER include books after Habakkuk (e.g. Romans 45)
    const hab24 = parseAndLookupPassage('Habakkuk 2:4');
    const xrEarlierOnly = lookupCrossReferencesForVerses(hab24.verses, 6, { maxBookOrder: 35 });
    for (const group of xrEarlierOnly.byVerse) {
      for (const target of group.references) {
        const parsedTarget = parseAndLookupPassage(target.ref);
        assert.equal(parsedTarget.ok, true);
        assert.equal(
          isBookIdsAllowedForOrder(parsedTarget.bookIds, 35, { allowSameBook: true }),
          true,
          `Unexpected forward book in cross-references: ${target.ref}`
        );
      }
    }
  }
});

test('6. Security, Workspace Isolation, Health, & Notes HTTP Tests', async () => {
  assert.equal(isAllowedOrigin('http://localhost:5173'), true);
  assert.equal(isAllowedOrigin('https://attacker-site.example'), false);

  const cleaned = sanitizeNoSql(
    JSON.parse('{"$ne":1,"__proto__":{"polluted":true},"constructor":1,"ok":"yes","nested":{"a.b":2,"prototype":3,"safe":"ok"}}')
  );
  assert.deepEqual(cleaned, { ok: 'yes', nested: { safe: 'ok' } });
  assert.equal({}.polluted, undefined);

  const { server, baseUrl } = await startTestServer();
  try {
    // Health endpoint reports yes/no without leaking secrets
    const healthRes = await fetch(`${baseUrl}/api/health`);
    assert.equal(healthRes.status, 200);
    const health = await healthRes.json();
    assert.equal(health.status, 'ok');
    assert.ok(['yes', 'no'].includes(health.integrations.gemini));
    assert.ok(['yes', 'no'].includes(health.integrations.tavily));
    assert.ok(['yes', 'no'].includes(health.integrations.mongodb));
    assert.equal(health.quota, undefined);

    // Reject missing workspace key
    const noKeyRes = await fetch(`${baseUrl}/api/notes`);
    assert.equal(noKeyRes.status, 401);

    // Reject workspace key in URL query
    const urlKeyRes = await fetch(`${baseUrl}/api/notes?workspaceKey=${crypto.randomUUID()}`);
    assert.equal(urlKeyRes.status, 400);

    // Workspace isolation & notes CRUD
    const wkA = crypto.randomUUID();
    const wkB = crypto.randomUUID();

    const saveRes = await fetch(`${baseUrl}/api/notes`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', 'X-Workspace-Key': wkA },
      body: JSON.stringify({
        reference: 'Galatians 1:1-10',
        bookId: 'GAL',
        userObservations: 'Paul asserts apostleship not of men.',
        status: 'studying'
      })
    });
    assert.equal(saveRes.status, 200);

    const listA = await fetch(`${baseUrl}/api/notes`, {
      headers: { 'X-Workspace-Key': wkA }
    });
    const notesA = await listA.json();
    assert.equal(notesA.notes.length, 1);
    assert.equal(notesA.notes[0].userObservations, 'Paul asserts apostleship not of men.');

    const listB = await fetch(`${baseUrl}/api/notes`, {
      headers: { 'X-Workspace-Key': wkB }
    });
    const notesB = await listB.json();
    assert.equal(notesB.notes.length, 0, 'Workspace B must never see Workspace A notes');

    // Removed export/import routes return 404
    const expRes = await fetch(`${baseUrl}/api/export`, {
      headers: { 'X-Workspace-Key': wkA }
    });
    assert.equal(expRes.status, 404);

    const impRes = await fetch(`${baseUrl}/api/import`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Workspace-Key': wkB },
      body: JSON.stringify({})
    });
    assert.equal(impRes.status, 404);

    // CORS blocks disallowed origin
    const corsBlock = await fetch(`${baseUrl}/api/health`, {
      headers: { Origin: 'https://evil-untrusted-origin.example' }
    });
    assert.equal(corsBlock.status, 403);

    // Unknown UUID job ID returns 404 cleanly
    const missingJob = await fetch(`${baseUrl}/api/analyses/${crypto.randomUUID()}`, {
      headers: { 'X-Workspace-Key': wkA }
    });
    assert.equal(missingJob.status, 404);

    // Format Google JSON 503 error cleanly & redact query/bearer secrets
    const formatted503 = formatAiErrorMessage(
      new Error('{"error":{"code":503,"message":"This model is currently experiencing high demand.","status":"UNAVAILABLE"}}'),
      'gemini-3.8-flash'
    );
    assert.match(formatted503, /gemini-3\.8-flash · HTTP 503/);
    assert.match(formatted503, /high demand/);

    const redacted = formatAiErrorMessage(new Error('Failed calling https://x.test?key=SECRET123 Bearer TOPSECRET'));
    assert.doesNotMatch(redacted, /SECRET123|TOPSECRET/);

    // Reject oversized inputs on AI/passage routes

    const longAsk = await fetch(`${baseUrl}/api/ask`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Workspace-Key': wkA },
      body: JSON.stringify({ question: 'x'.repeat(2100) })
    });
    assert.equal(longAsk.status, 400);

    const longRef = await fetch(`${baseUrl}/api/passage?ref=${'a'.repeat(210)}`);
    assert.equal(longRef.status, 400);
  } finally {
    await new Promise((r) => server.close(r));
  }
});

test('8. Explicit Studying-Space Opt-In & Workspace/Note Delete Endpoints', async () => {
  const { server, baseUrl } = await startTestServer();
  const wk = crypto.randomUUID();

  try {
    // Reading a passage must NOT auto-save any book under activeBookId or studyingBooks
    const passRes = await fetch(`${baseUrl}/api/passage?ref=${encodeURIComponent('Galatians 1:1-5')}`);
    assert.equal(passRes.status, 200);

    const initialWsRes = await fetch(`${baseUrl}/api/workspace`, {
      headers: { 'X-Workspace-Key': wk }
    });
    assert.equal(initialWsRes.status, 200);
    const initialWs = await initialWsRes.json();
    assert.equal(initialWs.workspace.activeBookId, null);
    assert.deepEqual(initialWs.workspace.studyingBooks || [], []);

    // Explicitly opt-in to studying Galatians, then Romans, then remove Galatians
    const addGal = await fetch(`${baseUrl}/api/workspace`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', 'X-Workspace-Key': wk },
      body: JSON.stringify({ addStudyingBook: 'GAL' })
    });
    assert.equal(addGal.status, 200);
    const galBody = await addGal.json();
    assert.equal(galBody.workspace.activeBookId, 'GAL');
    assert.deepEqual(galBody.workspace.studyingBooks, ['GAL']);

    const addRom = await fetch(`${baseUrl}/api/workspace`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', 'X-Workspace-Key': wk },
      body: JSON.stringify({ addStudyingBook: 'ROM' })
    });
    assert.equal(addRom.status, 200);
    const romBody = await addRom.json();
    assert.equal(romBody.workspace.activeBookId, 'ROM');
    assert.deepEqual(romBody.workspace.studyingBooks, ['GAL', 'ROM']);

    const removeRom = await fetch(`${baseUrl}/api/workspace`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', 'X-Workspace-Key': wk },
      body: JSON.stringify({ removeStudyingBook: 'ROM' })
    });
    assert.equal(removeRom.status, 200);
    const afterRemoveRom = await removeRom.json();
    assert.equal(afterRemoveRom.workspace.activeBookId, 'GAL');
    assert.deepEqual(afterRemoveRom.workspace.studyingBooks, ['GAL']);

    // Add and delete unresolved question & personal discovery
    const addItems = await fetch(`${baseUrl}/api/workspace`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', 'X-Workspace-Key': wk },
      body: JSON.stringify({
        addUnresolvedQuestion: { bookId: 'GAL', ref: 'Galatians 1:1', question: 'Test Q?' },
        addDiscovery: { bookId: 'GAL', ref: 'Galatians 1:4', note: 'Test Discovery' }
      })
    });
    const added = await addItems.json();
    const qId = added.workspace.unresolvedQuestions[0].id;
    const dId = added.workspace.discoveries[0].id;

    const delItems = await fetch(`${baseUrl}/api/workspace`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', 'X-Workspace-Key': wk },
      body: JSON.stringify({ deleteQuestionId: qId, deleteDiscoveryId: dId })
    });
    const afterDelItems = await delItems.json();
    assert.equal(afterDelItems.workspace.unresolvedQuestions.length, 0);
    assert.equal(afterDelItems.workspace.discoveries.length, 0);

    // Save & delete study note
    const putNote = await fetch(`${baseUrl}/api/notes`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', 'X-Workspace-Key': wk },
      body: JSON.stringify({
        reference: 'Galatians 1:1-5',
        bookId: 'GAL',
        userObservations: 'Note to be deleted.'
      })
    });
    assert.equal(putNote.status, 200);

    const delNote = await fetch(`${baseUrl}/api/notes?referenceKey=${encodeURIComponent('Galatians 1:1–5')}`, {
      method: 'DELETE',
      headers: { 'X-Workspace-Key': wk }
    });
    assert.equal(delNote.status, 200);

    const delAgain = await fetch(`${baseUrl}/api/notes?referenceKey=${encodeURIComponent('Galatians 1:1–5')}`, {
      method: 'DELETE',
      headers: { 'X-Workspace-Key': wk }
    });
    assert.equal(delAgain.status, 404);
  } finally {
    await new Promise((r) => server.close(r));
  }
});

test('9. Backend Security Hardening: SSRF, Secret Redaction, Headers, HPP & Malformed Inputs', async () => {
  // SSRF / Private IP checks
  assert.equal(isSafePublicHttpsUrl('http://127.0.0.1:8080/'), false);
  assert.equal(isSafePublicHttpsUrl('http://169.254.169.254/latest/meta-data/'), false);
  assert.equal(isSafePublicHttpsUrl('http://[::ffff:127.0.0.1]/'), false);
  assert.equal(isSafePublicHttpsUrl('https://user:pass@tyndalehouse.com/'), false);
  assert.equal(isSafePublicHttpsUrl('https://metadata.google.internal/'), false);
  assert.equal(isSafePublicHttpsUrl('https://www.stepbible.org/'), true);
  assert.equal(isPrivateOrReservedIp('100.64.0.1'), true);
  assert.equal(isPrivateOrReservedIp('fe80::1'), true);
  assert.equal(isPrivateOrReservedIp('8.8.8.8'), false);

  // Secret redaction
  const leaked = redactSecrets(
    'URI mongodb+srv://admin:SuperSecretPass@cluster0.example.mongodb.net/ibs AIzaSyFakeGoogleKey1234567890 tvly-devSecretKey9988'
  );
  assert.doesNotMatch(leaked, /SuperSecretPass|AIzaSyFakeGoogleKey|tvly-devSecretKey/);

  const { server, baseUrl } = await startTestServer();
  const wk = crypto.randomUUID();
  try {
    // Hardened HTTP security headers
    const hRes = await fetch(`${baseUrl}/api/health`);
    assert.equal(hRes.headers.get('x-powered-by'), null);
    assert.equal(hRes.headers.get('x-frame-options'), 'DENY');
    assert.equal(hRes.headers.get('x-content-type-options'), 'nosniff');
    assert.equal(hRes.headers.get('referrer-policy'), 'no-referrer');

    // HTTP Parameter Pollution normalized to single string
    const hppRes = await fetch(`${baseUrl}/api/passage?ref=${encodeURIComponent('Genesis 1:1')}&ref=${encodeURIComponent('Revelation 1:1')}`);
    assert.equal(hppRes.status, 200);
    const hppData = await hppRes.json();
    assert.equal(hppData.normalizedRef, 'Genesis 1:1');

    // Malformed JSON returns clean 400
    const badJson = await fetch(`${baseUrl}/api/workspace`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', 'X-Workspace-Key': wk },
      body: '{"badJson": '
    });
    assert.equal(badJson.status, 400);
    const badJsonBody = await badJson.json();
    assert.equal(badJsonBody.error, 'Malformed JSON request body.');

    // Reject invalid :bookId param & non-string note reference
    assert.equal((await fetch(`${baseUrl}/api/background/bad$id`, { headers: { 'X-Workspace-Key': wk } })).status, 400);
    assert.equal(
      (await fetch(`${baseUrl}/api/notes`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', 'X-Workspace-Key': wk },
        body: JSON.stringify({ reference: { invalid: true }, userObservations: 'x' })
      })).status,
      400
    );
  } finally {
    await new Promise((r) => server.close(r));
  }
});

test('10. Afaan Oromoo (gaz) & Amharic (am_ulb) Passage Lookup: Romans 1, Galatians 1, John 1 & OT', async () => {
  const { server, baseUrl } = await startTestServer();
  try {
    // Open Romans 1, Galatians 1, and John 1 in all three Bibles (KJV default, Amharic, Afaan Oromoo)
    for (const ref of ['Romans 1', 'Galatians 1', 'John 1']) {
      for (const ver of ['kjv', 'amh', 'gaz']) {
        const res = await fetch(`${baseUrl}/api/passage?ref=${encodeURIComponent(ref)}&version=${ver}`);
        assert.equal(res.status, 200, `${ref} (${ver}) must succeed`);
        const body = await res.json();
        assert.equal(body.version, ver);
        assert.ok(body.verses.length > 0, `${ref} (${ver}) must return verses`);
      }
    }

    // Amharic Romans 1, Galatians 1, and John 1 have complete verses (no damaged 1-5/24-26 omissions)
    const amhRom1 = await (await fetch(`${baseUrl}/api/passage?ref=${encodeURIComponent('Romans 1')}&version=amh`)).json();
    assert.equal(amhRom1.verses.length, 32);
    assert.equal(amhRom1.verses[0].shortRef, '1:1');
    assert.equal(amhRom1.verses[0].incompleteInCopy, false);

    const amhJhn1 = await (await fetch(`${baseUrl}/api/passage?ref=${encodeURIComponent('John 1')}&version=amh`)).json();
    assert.equal(amhJhn1.verses.length, 51);
    assert.match(amhJhn1.copyrightNotice, /CC BY-SA 4\.0/);
    assert.match(amhJhn1.copyrightNotice, /door43\.org/);
    for (const vNum of [24, 25, 26]) {
      const vObj = amhJhn1.verses.find((v) => v.verse === vNum && v.endVerse === vNum);
      assert.ok(vObj, `Amharic John 1:${vNum} must be complete as an individual verse`);
      assert.equal(vObj.incompleteInCopy, false);
    }

    // Romans 16:24 omitted in critical-text ULB is flagged honestly without shifting 16:25-27
    const amhRom16 = lookupPassageForVersion('Romans 16:23-27', 'ROM', 'amh');
    assert.equal(amhRom16.ok, true);
    const r24 = amhRom16.verses.find((v) => v.verse === 24);
    assert.equal(r24?.missingInEdition, true);

    // Amharic Old Testament uses Door43 am_ulb (CC BY-SA 4.0) across all 39 OT books
    const amhOtRes = await fetch(`${baseUrl}/api/passage?ref=${encodeURIComponent('Genesis 1:1')}&version=amh`);
    assert.equal(amhOtRes.status, 200);
    const amhOt = await amhOtRes.json();
    assert.equal(amhOt.unavailableMessage, '');
    assert.equal(amhOt.verses.length, 1);
    assert.match(amhOt.verses[0].text, /እግዚአብሔር/);
    assert.match(amhOt.copyrightNotice, /CC BY-SA 4\.0/);

    const amhPsa23 = lookupPassageForVersion('Psalm 23:1', 'PSA', 'amh');
    assert.equal(amhPsa23.ok, true);
    assert.match(amhPsa23.verses[0].text, /እረኛዬ/);

    // Afaan Oromoo (gaz) includes full Biblica CC BY-SA 4.0 copyright notice and all 66 books
    const gazGen1Res = await fetch(`${baseUrl}/api/passage?ref=${encodeURIComponent('Genesis 1:1')}&version=gaz`);
    assert.equal(gazGen1Res.status, 200);
    const gazGen1 = await gazGen1Res.json();
    assert.match(gazGen1.copyrightNotice, /Biblica/);
    assert.match(gazGen1.copyrightNotice, /CC BY-SA 4\.0/);
    assert.match(gazGen1.verses[0].text, /Jalqabatti Waaqni/);

    // Invalid version rejected cleanly
    const badVerRes = await fetch(`${baseUrl}/api/passage?ref=${encodeURIComponent('John 1:1')}&version=invalid`);
    assert.equal(badVerRes.status, 400);
  } finally {
    await new Promise((r) => server.close(r));
  }
});

