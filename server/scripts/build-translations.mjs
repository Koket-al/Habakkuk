import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import AdmZip from 'adm-zip';
import { CANON_BOOKS, CANON_BY_ID } from '../src/data/canon.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = path.resolve(__dirname, '../..');
const TMP_DIR = path.join(ROOT_DIR, 'tmp');
const DATA_DIR = path.join(ROOT_DIR, 'server', 'data');

const DATASETS = [
  {
    id: 'gaz',
    zipName: 'gaz_usfm.zip',
    outName: 'gaz.json',
    url: 'https://ebible.org/Scriptures/gaz_usfm.zip',
    translation: 'Biblica® Open New Oromo Contemporary Version™ (Afaan Oromoo)',
    sourceId: 'gaz',
    copyright: 'Biblica® Open New Oromo Contemporary Version™, © 2022 Biblica, Inc., licensed under CC BY-SA 4.0 (www.biblica.com · open.bible).',
    license: 'Creative Commons Attribution-ShareAlike 4.0 International (CC BY-SA 4.0)',
    attribution: 'Biblica, Inc. via eBible.org (gaz)',
    testaments: ['OT', 'NT']
  },
  {
    id: 'amh',
    zipName: 'amh_usfm.zip',
    otZipName: 'am_ulb.zip',
    otUrl: 'https://git.door43.org/Door43-Catalog/am_ulb/archive/v7.2.zip',
    outName: 'amh.json',
    url: 'https://ebible.org/Scriptures/amh_usfm.zip',
    translation: 'Amharic Bible (ULB OT · 1962 NT)',
    sourceId: 'amh',
    copyright: '© 1962, 2003 United Bible Societies, with permission of the Bible Society of Ethiopia.',
    otCopyright: 'Old Testament: Amharic Unlocked Literal Bible (CC BY-SA 4.0 · Original work available at https://door43.org/).',
    license: 'OT: CC BY-SA 4.0 (Door43); NT: Non-commercial use with full UBS/BSE copyright statement',
    attribution: 'OT: Door43 World Missions Community (am_ulb v7.2); NT: United Bible Societies / Bible Society of Ethiopia via eBible.org (amh)',
    testaments: ['OT', 'NT']
  }
];

function parseInlineText(raw) {
  let out = raw;
  // Strip character-level USFM tags cleanly while preserving exact text inside them
  out = out.replace(/\\(\+?(?:nd|wj|tl|it|rq|xt|bk|k|qt|sig|sls|add|em|bd|bdit|no|sc|sup))\*([ \t])?/g, (_m, _t, sp) => sp || '');
  out = out.replace(/\\(\+?(?:nd|wj|tl|it|rq|xt|bk|k|qt|sig|sls|add|em|bd|bdit|no|sc|sup))(?:\s+|(?=\\))/g, '');
  return out.replace(/\s+/g, ' ').trim();
}

function extractFootnotes(rawLine) {
  const footnotes = [];
  const cleaned = rawLine.replace(/\\f\s+\+\s*([\s\S]*?)\\f\*/g, (_full, inner) => {
    const frMatch = inner.match(/\\fr\s+([^\\]+?)\s*(?=\\f[qaet]|$)/);
    const ftMatch = inner.match(/\\ft\s+([\s\S]*)$/);
    const fqMatch = inner.match(/\\fq\s+([^\\]+?)\s*(?=\\f[qat]|$)/);
    const fqaMatch = inner.match(/\\fqa\s+([^\\]+?)\s*(?=\\ft|$)/);
    const ref = frMatch ? frMatch[1].trim() : '';
    const parts = [];
    if (fqMatch?.[1]) parts.push(parseInlineText(fqMatch[1]));
    if (fqaMatch?.[1]) parts.push(parseInlineText(fqaMatch[1]));
    if (ftMatch?.[1]) parts.push(parseInlineText(ftMatch[1]));
    const text = parts.join(' — ').replace(/\\f[a-z]+\s*/g, '').replace(/\s+/g, ' ').trim();
    if (text) {
      footnotes.push({ ref, text });
    }
    return '';
  });
  return { cleaned, footnotes };
}

const HEADER_ONLY_MARKERS = new Set(['id', 'ide', 'h', 'toc1', 'toc2', 'toc3', 'mt', 'mt1', 'mt2', 'mt3', 'cl', 's5']);
const TITLE_MARKERS = new Set(['s1', 's2', 's3', 'ms1', 'mr', 'd', 'r', 'sp', 'qa']);
const CONTINUATION_PARAGRAPH_MARKERS = new Set([
  'p',
  'po',
  'm',
  'mi',
  'nb',
  'pc',
  'pi1',
  'pm',
  'pmc',
  'pmo',
  'pr',
  'q1',
  'q2',
  'q3',
  'qc',
  'qm1',
  'qm2',
  'qr',
  'li1',
  'li2',
  'li3',
  'lh',
  'lf',
  'b'
]);

function parseBookUsfm(content, datasetId) {
  const lines = content.split(/\r?\n/);
  let bookId = null;
  let toc1 = '';
  let toc2 = '';
  let mt1 = '';
  let currentChapter = null;
  let currentVerse = null;
  const chapters = [];
  let pendingBreaks = [];
  let pendingTitles = [];

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line) continue;

    const tagMatch = line.match(/^\\([a-zA-Z0-9_-]+)(?:\s+([\s\S]*))?$/);
    if (!tagMatch) {
      // Plain continuation line immediately after an empty \v marker (e.g., am_ulb OT);
      // ignore any duplicate numbered paste line if currentVerse already has text.
      if (currentVerse && !currentVerse.text && line) {
        const { cleaned, footnotes } = extractFootnotes(line);
        const addTxt = parseInlineText(cleaned);
        if (addTxt) {
          currentVerse.text = addTxt;
        }
        if (footnotes.length) {
          currentVerse.footnotes = [...(currentVerse.footnotes || []), ...footnotes];
        }
      }
      continue;
    }

    const tag = tagMatch[1];
    const arg = (tagMatch[2] || '').trim();

    if (tag === 'id') {
      bookId = arg.split(/\s+/)[0].toUpperCase();
      continue;
    }
    if (tag === 'toc1') {
      toc1 = arg;
      continue;
    }
    if (tag === 'toc2') {
      toc2 = arg;
      continue;
    }
    if (tag === 'mt1') {
      mt1 = arg;
      continue;
    }
    if (HEADER_ONLY_MARKERS.has(tag)) {
      if (tag === 'cl') {
        currentVerse = null;
      }
      continue;
    }

    if (tag === 'c') {
      const chapNum = Number.parseInt(arg, 10);
      currentChapter = {
        chapter: chapNum,
        titles: [],
        verses: []
      };
      chapters.push(currentChapter);
      currentVerse = null;
      pendingBreaks = [];
      pendingTitles = [];
      continue;
    }

    if (TITLE_MARKERS.has(tag)) {
      currentVerse = null;
      const { cleaned } = extractFootnotes(arg);
      const titleText = parseInlineText(cleaned);
      if (titleText && (tag === 's1' || tag === 's2' || tag === 'd' || tag === 'sp' || tag === 'qa')) {
        pendingTitles.push({
          type: tag === 'd' ? 'superscription' : 'section',
          text: titleText
        });
      }
      continue;
    }

    if (tag === 'v') {
      if (!currentChapter) {
        throw new Error(`Verse encountered before chapter in ${datasetId} ${bookId}`);
      }
      const vMatch = arg.match(/^(\d+)(?:-(\d+))?(?:\s+([\s\S]*))?$/);
      if (!vMatch) {
        throw new Error(`Malformed verse marker in ${datasetId} ${bookId}: ${line}`);
      }
      const startVerse = Number.parseInt(vMatch[1], 10);
      const endVerse = vMatch[2] ? Number.parseInt(vMatch[2], 10) : startVerse;
      const rest = (vMatch[3] || '').trim();
      const { cleaned, footnotes } = extractFootnotes(rest);
      const text = parseInlineText(cleaned);

      for (const t of pendingTitles) {
        currentChapter.titles.push({
          beforeVerse: startVerse,
          type: t.type,
          text: t.text
        });
      }
      pendingTitles = [];

      const verseObj = {
        verse: startVerse,
        endVerse,
        ...(endVerse > startVerse ? { isRange: true } : {}),
        text
      };
      if (pendingBreaks.includes('p') || pendingBreaks.includes('m') || pendingBreaks.includes('po')) {
        verseObj.paragraphStart = true;
      }
      if (pendingBreaks.some((b) => b.startsWith('q'))) {
        verseObj.poetry = true;
      }
      if (pendingBreaks.includes('b')) {
        verseObj.stanzaBreak = true;
      }
      if (footnotes.length > 0) {
        verseObj.footnotes = footnotes;
      }
      pendingBreaks = [];
      currentChapter.verses.push(verseObj);
      currentVerse = verseObj;
      continue;
    }

    if (tag === 'f') {
      const { footnotes } = extractFootnotes(line);
      if (currentVerse && footnotes.length > 0) {
        currentVerse.footnotes = [...(currentVerse.footnotes || []), ...footnotes];
      }
      continue;
    }

    if (CONTINUATION_PARAGRAPH_MARKERS.has(tag)) {
      if (!currentChapter) continue;
      if (!arg) {
        pendingBreaks.push(tag);
        if (tag === 'p' || tag === 'b') {
          // A bare paragraph/stanza break before next verse ends current verse block formatting cleanly
          currentVerse = null;
        }
        continue;
      }
      // Continuation text belonging to the active verse
      if (currentVerse) {
        const { cleaned, footnotes } = extractFootnotes(arg);
        const addTxt = parseInlineText(cleaned);
        if (addTxt) {
          currentVerse.text = currentVerse.text ? `${currentVerse.text} ${addTxt}` : addTxt;
        }
        if (footnotes.length > 0) {
          currentVerse.footnotes = [...(currentVerse.footnotes || []), ...footnotes];
        }
      } else {
        pendingBreaks.push(tag);
      }
      continue;
    }

    throw new Error(`Unhandled USFM marker \\${tag} in ${datasetId} ${bookId}: ${line}`);
  }

  return { bookId, toc1, toc2, mt1, chapters };
}

async function ensureZip(zipName, url) {
  const zipPath = path.join(TMP_DIR, zipName);
  if (fs.existsSync(zipPath)) return zipPath;
  fs.mkdirSync(TMP_DIR, { recursive: true });
  console.log(`Downloading ${url}...`);
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Failed downloading ${url}: HTTP ${res.status}`);
  const buf = Buffer.from(await res.arrayBuffer());
  fs.writeFileSync(zipPath, buf);
  return zipPath;
}

async function buildDataset(dataset) {
  const zipPath = await ensureZip(dataset.zipName, dataset.url);
  const zipBytes = fs.readFileSync(zipPath);
  const zipSha256 = crypto.createHash('sha256').update(zipBytes).digest('hex');

  const parsedById = new Map();

  let otZipSha256 = null;
  if (dataset.otZipName && dataset.otUrl) {
    const otZipPath = await ensureZip(dataset.otZipName, dataset.otUrl);
    const otZipBytes = fs.readFileSync(otZipPath);
    otZipSha256 = crypto.createHash('sha256').update(otZipBytes).digest('hex');
    const otZip = new AdmZip(otZipPath);
    for (const entry of otZip.getEntries().filter((e) => e.entryName.endsWith('.usfm'))) {
      const parsed = parseBookUsfm(entry.getData().toString('utf8'), `${dataset.id}-ot`);
      const meta = CANON_BY_ID.get(parsed.bookId);
      if (meta?.testament === 'OT') {
        parsedById.set(parsed.bookId, { ...parsed, sourceDataset: 'am_ulb' });
      }
    }
  }

  const zip = new AdmZip(zipPath);
  const entries = zip.getEntries().filter((e) => e.entryName.endsWith('.usfm'));
  for (const entry of entries) {
    const parsed = parseBookUsfm(entry.getData().toString('utf8'), dataset.id);
    if (!CANON_BY_ID.has(parsed.bookId)) {
      throw new Error(`Unexpected book outside 66-book canon in ${dataset.id}: ${parsed.bookId}`);
    }
    parsedById.set(parsed.bookId, { ...parsed, sourceDataset: dataset.sourceId });
  }

  const books = [];
  let totalChapters = 0;
  let totalVerses = 0;
  let rangeEntries = 0;

  for (const meta of CANON_BOOKS) {
    if (!dataset.testaments.includes(meta.testament)) continue;
    const parsed = parsedById.get(meta.id);
    if (!parsed) {
      throw new Error(`Missing canonical book ${meta.id} in ${dataset.id}`);
    }
    if (parsed.chapters.length !== meta.chapters) {
      throw new Error(`Chapter mismatch in ${dataset.id} ${meta.id}: got ${parsed.chapters.length}, expected ${meta.chapters}`);
    }
    totalChapters += parsed.chapters.length;
    for (const ch of parsed.chapters) {
      totalVerses += ch.verses.length;
      for (const v of ch.verses) {
        if (v.isRange) rangeEntries += 1;
      }
    }

    books.push({
      order: meta.order,
      id: meta.id,
      name: meta.name,
      testament: meta.testament,
      singleChapter: Boolean(meta.singleChapter),
      sourceDataset: parsed.sourceDataset,
      localTitle: parsed.toc1 || parsed.mt1 || meta.name,
      chapters: parsed.chapters
    });
  }

  const output = {
    meta: {
      id: dataset.id,
      translation: dataset.translation,
      sourceId: dataset.sourceId,
      sourceUrl: dataset.url,
      zipSha256,
      ...(otZipSha256 ? { otSourceId: 'am_ulb', otSourceUrl: dataset.otUrl, otZipSha256 } : {}),
      copyright: dataset.copyright,
      ...(dataset.otCopyright ? { otCopyright: dataset.otCopyright } : {}),
      license: dataset.license,
      attribution: dataset.attribution,
      testaments: dataset.testaments,
      generatedAt: new Date().toISOString(),
      counts: {
        books: books.length,
        chapters: totalChapters,
        verseEntries: totalVerses,
        combinedRangeEntries: rangeEntries
      }
    },
    books
  };

  const outPath = path.join(DATA_DIR, dataset.outName);
  fs.writeFileSync(outPath, JSON.stringify(output));
  const jsonSha256 = crypto.createHash('sha256').update(fs.readFileSync(outPath)).digest('hex');

  console.log(`Built ${dataset.id} -> ${outPath}`);
  console.log(`  Books: ${books.length}, Chapters: ${totalChapters}, Entries: ${totalVerses}, Ranges: ${rangeEntries}`);
  console.log(`  ZIP SHA-256:    ${zipSha256}`);
  if (otZipSha256) console.log(`  OT ZIP SHA-256: ${otZipSha256}`);
  console.log(`  JSON SHA-256:   ${jsonSha256}`);
  console.log(`  Size: ${(fs.statSync(outPath).size / (1024 * 1024)).toFixed(2)} MB`);
}

async function main() {
  fs.mkdirSync(DATA_DIR, { recursive: true });
  for (const ds of DATASETS) {
    await buildDataset(ds);
  }
}

main().catch((err) => {
  console.error('Translation build failed:', err);
  process.exit(1);
});

