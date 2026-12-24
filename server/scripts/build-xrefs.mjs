import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import AdmZip from 'adm-zip';
import { resolveBook } from '../src/data/canon.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = path.resolve(__dirname, '../..');
const TMP_ZIP = path.join(ROOT_DIR, 'tmp', 'cross-references.zip');
const KJV_PATH = path.join(ROOT_DIR, 'server', 'data', 'kjv.json');
const OUT_XREF_DIR = path.join(ROOT_DIR, 'server', 'data', 'xrefs');
const OPENBIBLE_URL = 'https://a.openbible.info/data/cross-references.zip';

function parseOpenBibleRef(refStr) {
  const m = refStr.trim().match(/^([1-3]?[A-Za-z]+)\.(\d+)\.(\d+)$/);
  if (!m) return null;
  const book = resolveBook(m[1]);
  if (!book) return null;
  return {
    bookId: book.id,
    bookName: book.name,
    singleChapter: Boolean(book.singleChapter),
    chapter: Number.parseInt(m[2], 10),
    verse: Number.parseInt(m[3], 10)
  };
}

function formatHumanRef(start, end = null) {
  if (!end) {
    return start.singleChapter
      ? `${start.bookName} ${start.verse}`
      : `${start.bookName} ${start.chapter}:${start.verse}`;
  }
  if (start.bookId === end.bookId && start.chapter === end.chapter) {
    return start.singleChapter
      ? `${start.bookName} ${start.verse}–${end.verse}`
      : `${start.bookName} ${start.chapter}:${start.verse}–${end.verse}`;
  }
  return `${start.bookName} ${start.chapter}:${start.verse}–${end.chapter}:${end.verse}`;
}

async function ensureZipExists() {
  if (fs.existsSync(TMP_ZIP)) return;
  fs.mkdirSync(path.dirname(TMP_ZIP), { recursive: true });
  const res = await fetch(OPENBIBLE_URL);
  if (!res.ok) throw new Error(`Failed to fetch OpenBible cross-references: ${res.status}`);
  fs.writeFileSync(TMP_ZIP, Buffer.from(await res.arrayBuffer()));
}

async function main() {
  await ensureZipExists();
  const sha256 = crypto.createHash('sha256').update(fs.readFileSync(TMP_ZIP)).digest('hex');

  const kjv = JSON.parse(fs.readFileSync(KJV_PATH, 'utf8'));
  const validVerses = new Set();
  for (const b of kjv.books) {
    for (const c of b.chapters) {
      for (const v of c.verses) {
        validVerses.add(`${b.id}:${c.chapter}:${v.verse}`);
      }
    }
  }

  const zip = new AdmZip(TMP_ZIP);
  const txtEntry = zip.getEntries().find((e) => e.entryName.endsWith('.txt'));
  if (!txtEntry) throw new Error('No .txt file inside cross-references.zip');

  const lines = txtEntry.getData().toString('utf8').split(/\r?\n/);
  const byBook = {};
  let kept = 0;
  let skipped = 0;

  for (const line of lines) {
    if (!line || line.startsWith('From Verse') || line.startsWith('#')) continue;
    const cols = line.split('\t');
    if (cols.length < 3) continue;

    const votes = Number.parseInt(cols[2], 10);
    if (!Number.isFinite(votes) || votes <= 0) {
      skipped += 1;
      continue;
    }

    const fromParsed = parseOpenBibleRef(cols[0]);
    if (!fromParsed || !validVerses.has(`${fromParsed.bookId}:${fromParsed.chapter}:${fromParsed.verse}`)) {
      skipped += 1;
      continue;
    }

    const toParts = cols[1].split('-');
    const toStart = parseOpenBibleRef(toParts[0]);
    const toEnd = toParts[1] ? parseOpenBibleRef(toParts[1]) : null;
    if (!toStart || !validVerses.has(`${toStart.bookId}:${toStart.chapter}:${toStart.verse}`)) {
      skipped += 1;
      continue;
    }
    if (toParts[1] && (!toEnd || !validVerses.has(`${toEnd.bookId}:${toEnd.chapter}:${toEnd.verse}`))) {
      skipped += 1;
      continue;
    }

    if (!byBook[fromParsed.bookId]) byBook[fromParsed.bookId] = {};
    const cv = `${fromParsed.chapter}:${fromParsed.verse}`;
    if (!byBook[fromParsed.bookId][cv]) byBook[fromParsed.bookId][cv] = [];
    byBook[fromParsed.bookId][cv].push({
      ref: formatHumanRef(toStart, toEnd),
      votes
    });
    kept += 1;
  }

  fs.mkdirSync(OUT_XREF_DIR, { recursive: true });
  let filesWritten = 0;
  for (const [bookId, verseMap] of Object.entries(byBook)) {
    for (const cv of Object.keys(verseMap)) {
      verseMap[cv].sort((a, b) => b.votes - a.votes);
      verseMap[cv] = verseMap[cv].slice(0, 12);
    }
    fs.writeFileSync(path.join(OUT_XREF_DIR, `${bookId}.json`), JSON.stringify(verseMap));
    filesWritten += 1;
  }

  console.log('OpenBible cross-references build succeeded:');
  console.log(`  ZIP SHA-256: ${sha256}`);
  console.log(`  Book files written: ${filesWritten}`);
  console.log(`  Valid cross-reference links kept: ${kept} (skipped: ${skipped})`);
}

main().catch((err) => {
  console.error('Xrefs build failed:', err);
  process.exit(1);
});

