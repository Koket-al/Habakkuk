import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import AdmZip from 'adm-zip';
import { CANON_BOOKS, CANON_BY_ID } from '../src/data/canon.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = path.resolve(__dirname, '../..');
const TMP_ZIP = path.join(ROOT_DIR, 'tmp', 'eng-kjv2006_usfm.zip');
const OUT_FILE = path.join(ROOT_DIR, 'server', 'data', 'kjv.json');
const EBIBLE_URL = 'https://ebible.org/Scriptures/eng-kjv2006_usfm.zip';

/**
 * Parse inline USFM markup into plain text and annotated segments.
 * Handles \w, \+w, \add, \+add, \nd, \+nd, \wj, \tl and skips |strong="..." attributes.
 */
function parseUsfmInline(raw) {
  const segments = [];
  const state = {
    italic: 0,
    divineName: 0,
    wordsOfJesus: 0,
    wordDepth: 0,
    inStrongAttr: false
  };

  function pushText(str) {
    if (!str || state.inStrongAttr) return;
    const prev = segments[segments.length - 1];
    const i = state.italic > 0 ? 1 : 0;
    const d = state.divineName > 0 ? 1 : 0;
    const j = state.wordsOfJesus > 0 ? 1 : 0;
    if (prev && (prev.i || 0) === i && (prev.d || 0) === d && (prev.j || 0) === j) {
      prev.t += str;
    } else {
      const seg = { t: str };
      if (i) seg.i = 1;
      if (d) seg.d = 1;
      if (j) seg.j = 1;
      segments.push(seg);
    }
  }

  let idx = 0;
  while (idx < raw.length) {
    const ch = raw[idx];

    if (ch === '\\') {
      const match = raw.slice(idx).match(/^\\(\+?[a-zA-Z0-9_-]+)(\*)?([ \t])?/);
      if (match) {
        const marker = match[1].replace(/^\+/, '');
        const isClosing = Boolean(match[2]);
        const hasSpace = Boolean(match[3]);

        if (marker === 'w') {
          if (isClosing) {
            state.wordDepth = Math.max(0, state.wordDepth - 1);
            state.inStrongAttr = false;
            // After closing \w*, preserve trailing space if present (not consumed on close)
            idx += match[0].length - (hasSpace ? 1 : 0);
            continue;
          } else {
            state.wordDepth += 1;
            idx += match[0].length;
            continue;
          }
        }

        if (marker === 'add') {
          state.italic = Math.max(0, state.italic + (isClosing ? -1 : 1));
          idx += isClosing ? match[0].length - (hasSpace ? 1 : 0) : match[0].length;
          continue;
        }

        if (marker === 'nd') {
          state.divineName = Math.max(0, state.divineName + (isClosing ? -1 : 1));
          idx += isClosing ? match[0].length - (hasSpace ? 1 : 0) : match[0].length;
          continue;
        }

        if (marker === 'wj') {
          state.wordsOfJesus = Math.max(0, state.wordsOfJesus + (isClosing ? -1 : 1));
          idx += isClosing ? match[0].length - (hasSpace ? 1 : 0) : match[0].length;
          continue;
        }

        if (marker === 'tl') {
          idx += isClosing ? match[0].length - (hasSpace ? 1 : 0) : match[0].length;
          continue;
        }
      }
    }

    if (ch === '|' && state.wordDepth > 0 && !state.inStrongAttr) {
      state.inStrongAttr = true;
      idx += 1;
      continue;
    }

    if (state.inStrongAttr) {
      idx += 1;
      continue;
    }

    // Consume plain text until next backslash or pipe
    let nextSpecial = raw.length;
    const nextBackslash = raw.indexOf('\\', idx);
    if (nextBackslash !== -1) nextSpecial = Math.min(nextSpecial, nextBackslash);
    if (state.wordDepth > 0) {
      const nextPipe = raw.indexOf('|', idx);
      if (nextPipe !== -1) nextSpecial = Math.min(nextSpecial, nextPipe);
    }
    pushText(raw.slice(idx, nextSpecial));
    idx = nextSpecial;
  }

  const text = segments.map((s) => s.t).join('').replace(/\s+/g, ' ').trim();
  // Trim leading/trailing spaces on first/last segment to align with clean text
  if (segments.length > 0) {
    segments[0].t = segments[0].t.replace(/^\s+/, '');
    segments[segments.length - 1].t = segments[segments.length - 1].t.replace(/\s+$/, '');
  }
  const cleanSegments = segments
    .map((s) => ({ ...s, t: s.t.replace(/\s+/g, ' ') }))
    .filter((s) => s.t.length > 0);

  return { text, segments: cleanSegments };
}

function extractFootnotes(rawLine) {
  const footnotes = [];
  const cleaned = rawLine.replace(/\\f\s+\+\s*(.*?)\\f\*/g, (_full, inner) => {
    const frMatch = inner.match(/\\fr\s+([^\\]+?)\s*(?=\\ft|$)/);
    const ftMatch = inner.match(/\\ft\s+([\s\S]*)$/);
    const ref = frMatch ? frMatch[1].trim() : '';
    const noteRaw = ftMatch ? ftMatch[1] : inner;
    const { text } = parseUsfmInline(noteRaw);
    footnotes.push({ ref, text });
    return '';
  });
  return { cleaned, footnotes };
}

function parseBookUsfm(content) {
  const lines = content.split(/\r?\n/);
  let bookId = null;
  let toc1 = '';
  let toc2 = '';
  let mt1 = '';
  let currentChapter = null;
  const chapters = [];
  let pendingBreaks = [];
  let pendingTitles = [];
  let colophons = [];

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line) continue;

    if (line.startsWith('\\id ')) {
      bookId = line.slice(4).trim().split(/\s+/)[0].toUpperCase();
      continue;
    }
    if (line.startsWith('\\toc1 ')) {
      toc1 = line.slice(6).trim();
      continue;
    }
    if (line.startsWith('\\toc2 ')) {
      toc2 = line.slice(6).trim();
      continue;
    }
    if (line.startsWith('\\mt1 ')) {
      mt1 = line.slice(5).trim();
      continue;
    }
    if (line.startsWith('\\h ') || line.startsWith('\\toc3 ') || line.startsWith('\\mt2 ')) {
      continue;
    }
    if (line.startsWith('\\c ')) {
      const chapNum = Number.parseInt(line.slice(3).trim(), 10);
      currentChapter = {
        chapter: chapNum,
        titles: [],
        verses: []
      };
      chapters.push(currentChapter);
      pendingBreaks = [];
      pendingTitles = [];
      continue;
    }
    if (line === '\\p' || line === '\\q1' || line === '\\b') {
      pendingBreaks.push(line.slice(1));
      continue;
    }
    if (line.startsWith('\\d ') || line.startsWith('\\s1 ')) {
      const type = line.startsWith('\\d ') ? 'superscription' : 'section';
      const rawTitle = line.replace(/^\\(d|s1)\s+/, '');
      const { text } = parseUsfmInline(rawTitle);
      if (currentChapter && currentChapter.verses.length > 0 && type === 'section') {
        // Subscription / postscript after the last verse of an epistle (e.g. "Written to the Galatians...")
        if (!text.match(/^[א-ת]\s+[A-Z]+\.$/)) {
          colophons.push({ chapter: currentChapter.chapter, text });
          continue;
        }
      }
      pendingTitles.push({ type, text });
      continue;
    }
    if (line.startsWith('\\v ')) {
      if (!currentChapter) {
        throw new Error(`Verse encountered before chapter in ${bookId}`);
      }
      const vMatch = line.match(/^\\v\s+(\d+)\s+([\s\S]*)$/);
      if (!vMatch) {
        throw new Error(`Malformed verse line in ${bookId}: ${line}`);
      }
      const verseNum = Number.parseInt(vMatch[1], 10);
      let rest = vMatch[2];
      let pilcrow = false;
      if (rest.includes('¶')) {
        pilcrow = true;
        rest = rest.replace(/¶\s*/g, '');
      }
      const { cleaned, footnotes } = extractFootnotes(rest);
      const { text, segments } = parseUsfmInline(cleaned);

      for (const t of pendingTitles) {
        currentChapter.titles.push({
          beforeVerse: verseNum,
          type: t.type,
          text: t.text
        });
      }
      pendingTitles = [];

      const verseObj = {
        verse: verseNum,
        text
      };
      const hasAnnotatedSegment = segments.some((s) => s.i || s.d || s.j);
      if (hasAnnotatedSegment) {
        verseObj.segments = segments;
      }
      if (pilcrow || pendingBreaks.includes('p')) {
        verseObj.paragraphStart = true;
      }
      if (pendingBreaks.includes('q1')) {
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
      continue;
    }

    throw new Error(`Unhandled USFM line in ${bookId}: ${line}`);
  }

  return { bookId, toc1, toc2, mt1, chapters, colophons };
}

async function ensureZipExists() {
  if (fs.existsSync(TMP_ZIP)) return;
  fs.mkdirSync(path.dirname(TMP_ZIP), { recursive: true });
  console.log(`Downloading ${EBIBLE_URL}...`);
  const res = await fetch(EBIBLE_URL);
  if (!res.ok) throw new Error(`Download failed: ${res.status}`);
  const buf = Buffer.from(await res.arrayBuffer());
  fs.writeFileSync(TMP_ZIP, buf);
}

async function main() {
  await ensureZipExists();
  const zipBytes = fs.readFileSync(TMP_ZIP);
  const sha256 = crypto.createHash('sha256').update(zipBytes).digest('hex');

  const zip = new AdmZip(TMP_ZIP);
  const entries = zip.getEntries().filter((e) => e.entryName.endsWith('.usfm'));
  if (entries.length !== 66) {
    throw new Error(`Expected 66 USFM files, found ${entries.length}`);
  }

  const parsedById = new Map();
  for (const entry of entries) {
    const content = entry.getData().toString('utf8');
    const parsed = parseBookUsfm(content);
    if (!CANON_BY_ID.has(parsed.bookId)) {
      throw new Error(`Unexpected book outside 66-book Protestant canon: ${parsed.bookId}`);
    }
    parsedById.set(parsed.bookId, parsed);
  }

  const books = [];
  let totalChapters = 0;
  let totalVerses = 0;
  let otCount = 0;
  let ntCount = 0;

  for (const meta of CANON_BOOKS) {
    const parsed = parsedById.get(meta.id);
    if (!parsed) {
      throw new Error(`Missing canonical book in USFM dataset: ${meta.id}`);
    }
    if (parsed.chapters.length !== meta.chapters) {
      throw new Error(`Chapter count mismatch in ${meta.id}: got ${parsed.chapters.length}, expected ${meta.chapters}`);
    }
    if (meta.testament === 'OT') otCount += 1;
    if (meta.testament === 'NT') ntCount += 1;

    totalChapters += parsed.chapters.length;
    for (const ch of parsed.chapters) {
      totalVerses += ch.verses.length;
    }

    books.push({
      order: meta.order,
      id: meta.id,
      name: meta.name,
      testament: meta.testament,
      singleChapter: Boolean(meta.singleChapter),
      title: parsed.toc1 || parsed.mt1 || meta.name,
      colophons: parsed.colophons.length ? parsed.colophons : undefined,
      chapters: parsed.chapters
    });
  }

  if (books.length !== 66 || otCount !== 39 || ntCount !== 27) {
    throw new Error(`Canon count mismatch: books=${books.length}, OT=${otCount}, NT=${ntCount}`);
  }
  if (totalChapters !== 1189) {
    throw new Error(`Chapter count mismatch: got ${totalChapters}, expected 1189`);
  }
  if (totalVerses !== 31102) {
    throw new Error(`Verse count mismatch: got ${totalVerses}, expected 31102`);
  }

  const output = {
    meta: {
      translation: 'King James Version (1769 standardized text)',
      sourceId: 'eng-kjv2006',
      sourceUrl: EBIBLE_URL,
      zipSha256: sha256,
      license: 'Public Domain (printing restricted in the UK by Crown letters patent)',
      attribution: 'Courtesy of Crosswire Bible Society and eBible.org',
      generatedAt: new Date().toISOString(),
      counts: {
        books: books.length,
        otBooks: otCount,
        ntBooks: ntCount,
        chapters: totalChapters,
        verses: totalVerses
      }
    },
    books
  };

  fs.mkdirSync(path.dirname(OUT_FILE), { recursive: true });
  fs.writeFileSync(OUT_FILE, JSON.stringify(output));
  const outSha256 = crypto.createHash('sha256').update(fs.readFileSync(OUT_FILE)).digest('hex');

  console.log('KJV build succeeded:');
  console.log(`  Books: ${books.length} (OT ${otCount}, NT ${ntCount})`);
  console.log(`  Chapters: ${totalChapters}`);
  console.log(`  Verses: ${totalVerses}`);
  console.log(`  ZIP SHA-256: ${sha256}`);
  console.log(`  JSON SHA-256: ${outSha256}`);
  console.log(`  JSON Size: ${(fs.statSync(OUT_FILE).size / (1024 * 1024)).toFixed(2)} MB`);
}

main().catch((err) => {
  console.error('KJV build failed:', err);
  process.exit(1);
});
