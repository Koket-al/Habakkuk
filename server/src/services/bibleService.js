import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { CANON_BOOKS, CANON_BY_ID, resolveBook } from '../data/canon.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const KJV_PATH = path.resolve(__dirname, '../../data/kjv.json');

let kjvCache = null;

export function loadKjvDataset() {
  if (kjvCache) return kjvCache;
  if (!fs.existsSync(KJV_PATH)) {
    throw new Error(`KJV dataset not found at ${KJV_PATH}. Run "npm run build:kjv" in server/.`);
  }
  const raw = JSON.parse(fs.readFileSync(KJV_PATH, 'utf8'));
  const booksById = new Map();
  const chaptersByKey = new Map();
  const versesByKey = new Map();

  for (const book of raw.books) {
    booksById.set(book.id, book);
    for (const ch of book.chapters) {
      chaptersByKey.set(`${book.id}:${ch.chapter}`, ch);
      for (const v of ch.verses) {
        versesByKey.set(`${book.id}:${ch.chapter}:${v.verse}`, v);
      }
    }
  }

  kjvCache = {
    meta: raw.meta,
    books: raw.books,
    booksById,
    chaptersByKey,
    versesByKey
  };
  return kjvCache;
}

export function getBookCatalog() {
  const ds = loadKjvDataset();
  return ds.books.map((b) => ({
    order: b.order,
    id: b.id,
    name: b.name,
    testament: b.testament,
    singleChapter: b.singleChapter,
    chapterCount: b.chapters.length,
    verseCount: b.chapters.reduce((sum, ch) => sum + ch.verses.length, 0),
    title: b.title
  }));
}

function splitBookAndSpec(segment, fallbackBook) {
  const trimmed = segment.trim();
  // Match optional leading book name before digits (supporting "1 Corinthians", "2 John", "Song of Solomon")
  const match = trimmed.match(/^((?:[1-3]\s+|I{1,3}\s+|1st\s+|2nd\s+|3rd\s+)?[A-Za-z][A-Za-z\s.']*?)(?:\s+(\d.*))?$/i);
  if (!match) {
    return { book: fallbackBook, spec: trimmed, explicitBookName: null };
  }

  const candidateName = match[1].trim();
  const restSpec = (match[2] || '').trim();
  const resolved = resolveBook(candidateName);
  if (resolved) {
    return { book: resolved, spec: restSpec, explicitBookName: candidateName };
  }

  // If the entire string begins with digits and has no book letters (e.g. "1:1-10" or "2:11-14"), use fallbackBook
  if (/^\d/.test(trimmed) && !/[A-Za-z]/.test(trimmed)) {
    return { book: fallbackBook, spec: trimmed, explicitBookName: null };
  }

  return { book: null, spec: restSpec, explicitBookName: candidateName };
}

function parseEndpoint(rawPart, book, defaultChapter = null) {
  const part = rawPart.trim();
  if (!part) return { error: 'Empty reference endpoint.' };

  if (part.includes(':')) {
    const pieces = part.split(':');
    if (pieces.length !== 2 || !/^\d+$/.test(pieces[0].trim()) || !/^\d+$/.test(pieces[1].trim())) {
      return { error: `Invalid chapter:verse format "${part}".` };
    }
    return {
      chapter: Number.parseInt(pieces[0].trim(), 10),
      verse: Number.parseInt(pieces[1].trim(), 10),
      explicitVerse: true
    };
  }

  if (!/^\d+$/.test(part)) {
    return { error: `Invalid reference component "${part}".` };
  }

  const num = Number.parseInt(part, 10);
  if (book.singleChapter && defaultChapter === null) {
    return { chapter: 1, verse: num, explicitVerse: true };
  }
  if (defaultChapter !== null) {
    return { chapter: defaultChapter, verse: num, explicitVerse: true };
  }
  return { chapter: num, verse: null, explicitVerse: false };
}

function validateAndExpandRange(ds, book, spec, inheritedChapter = null) {
  const kjvBook = ds.booksById.get(book.id);
  if (!kjvBook) {
    return { error: `Book "${book.name}" is missing from the bundled KJV dataset.` };
  }

  // Whole book
  if (!spec) {
    const lastCh = kjvBook.chapters[kjvBook.chapters.length - 1];
    const lastV = lastCh.verses[lastCh.verses.length - 1];
    return {
      range: {
        bookId: book.id,
        bookName: book.name,
        startChapter: 1,
        startVerse: 1,
        endChapter: lastCh.chapter,
        endVerse: lastV.verse,
        isWholeBook: true,
        label: book.name
      }
    };
  }

  const normalizedSpec = spec.replace(/[\u2012\u2013\u2014\u2015]/g, '-').trim();
  const dashParts = normalizedSpec.split('-');
  if (dashParts.length > 2) {
    return { error: `Invalid range syntax "${spec}". Use a single dash between start and end.` };
  }

  const startParsed = parseEndpoint(dashParts[0], book, inheritedChapter);
  if (startParsed.error) return startParsed;

  const startChapterObj = ds.chaptersByKey.get(`${book.id}:${startParsed.chapter}`);
  if (!startChapterObj) {
    return {
      error: `${book.name} has ${kjvBook.chapters.length} chapter${kjvBook.chapters.length === 1 ? '' : 's'}; chapter ${startParsed.chapter} does not exist.`
    };
  }

  // Single endpoint (e.g. "Galatians 1" or "Galatians 1:5" or "Jude 4")
  if (dashParts.length === 1) {
    if (startParsed.verse === null) {
      const lastV = startChapterObj.verses[startChapterObj.verses.length - 1].verse;
      return {
        range: {
          bookId: book.id,
          bookName: book.name,
          startChapter: startParsed.chapter,
          startVerse: 1,
          endChapter: startParsed.chapter,
          endVerse: lastV,
          label: `${book.name} ${startParsed.chapter}`
        }
      };
    }

    const vObj = ds.versesByKey.get(`${book.id}:${startParsed.chapter}:${startParsed.verse}`);
    if (!vObj) {
      return {
        error: `${book.name} ${startParsed.chapter} has ${startChapterObj.verses.length} verses; verse ${startParsed.verse} does not exist.`
      };
    }

    return {
      range: {
        bookId: book.id,
        bookName: book.name,
        startChapter: startParsed.chapter,
        startVerse: startParsed.verse,
        endChapter: startParsed.chapter,
        endVerse: startParsed.verse,
        label: book.singleChapter
          ? `${book.name} ${startParsed.verse}`
          : `${book.name} ${startParsed.chapter}:${startParsed.verse}`
      }
    };
  }

  // Range endpoint (e.g. "1:1-10", "1:1-2:10", "1-3", "4-10" in Jude)
  const endDefaultChap = startParsed.explicitVerse ? startParsed.chapter : null;
  const endParsed = parseEndpoint(dashParts[1], book, endDefaultChap);
  if (endParsed.error) return endParsed;

  const endChapterObj = ds.chaptersByKey.get(`${book.id}:${endParsed.chapter}`);
  if (!endChapterObj) {
    return {
      error: `${book.name} has ${kjvBook.chapters.length} chapter${kjvBook.chapters.length === 1 ? '' : 's'}; chapter ${endParsed.chapter} does not exist.`
    };
  }

  const startVerse = startParsed.verse ?? 1;
  const endVerse = endParsed.verse ?? endChapterObj.verses[endChapterObj.verses.length - 1].verse;

  if (!ds.versesByKey.get(`${book.id}:${startParsed.chapter}:${startVerse}`)) {
    return {
      error: `${book.name} ${startParsed.chapter} has ${startChapterObj.verses.length} verses; verse ${startVerse} does not exist.`
    };
  }
  if (!ds.versesByKey.get(`${book.id}:${endParsed.chapter}:${endVerse}`)) {
    return {
      error: `${book.name} ${endParsed.chapter} has ${endChapterObj.verses.length} verses; verse ${endVerse} does not exist.`
    };
  }

  if (
    startParsed.chapter > endParsed.chapter ||
    (startParsed.chapter === endParsed.chapter && startVerse > endVerse)
  ) {
    return {
      error: `Invalid range in ${book.name}: start (${startParsed.chapter}:${startVerse}) comes after end (${endParsed.chapter}:${endVerse}).`
    };
  }

  let label;
  if (book.singleChapter) {
    label = startVerse === endVerse
      ? `${book.name} ${startVerse}`
      : `${book.name} ${startVerse}–${endVerse}`;
  } else if (startParsed.verse === null && endParsed.verse === null) {
    label = startParsed.chapter === endParsed.chapter
      ? `${book.name} ${startParsed.chapter}`
      : `${book.name} ${startParsed.chapter}–${endParsed.chapter}`;
  } else if (startParsed.chapter === endParsed.chapter) {
    label = `${book.name} ${startParsed.chapter}:${startVerse}–${endVerse}`;
  } else {
    label = `${book.name} ${startParsed.chapter}:${startVerse}–${endParsed.chapter}:${endVerse}`;
  }

  return {
    range: {
      bookId: book.id,
      bookName: book.name,
      startChapter: startParsed.chapter,
      startVerse,
      endChapter: endParsed.chapter,
      endVerse,
      label
    }
  };
}

/**
 * Parse one or more Scripture references cleanly and return exact KJV verses without altering boundaries.
 */
export function parseAndLookupPassage(input, defaultBookId = null) {
  const ds = loadKjvDataset();
  if (!input || typeof input !== 'string' || !input.trim()) {
    return { ok: false, error: 'Please enter a Scripture reference (for example, "Galatians 1:1–10").' };
  }

  const defaultBook = defaultBookId ? CANON_BY_ID.get(defaultBookId.toUpperCase()) || null : null;
  const semiSegments = input
    .split(';')
    .map((s) => s.trim())
    .filter(Boolean);

  if (semiSegments.length === 0) {
    return { ok: false, error: 'Please provide a valid Scripture reference.' };
  }

  let currentBook = defaultBook;
  const parsedRanges = [];

  for (const semiSeg of semiSegments) {
    const commaParts = semiSeg
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);

    let inheritedChapter = null;
    for (const part of commaParts) {
      const { book, spec, explicitBookName } = splitBookAndSpec(part, currentBook);
      if (!book) {
        if (explicitBookName) {
          return {
            ok: false,
            error: `"${explicitBookName}" is not a recognized book in the 66-book Protestant canon.`
          };
        }
        return {
          ok: false,
          error: `Please include a Bible book name before "${part}".`
        };
      }

      if (explicitBookName && book.id !== currentBook?.id) {
        inheritedChapter = null;
      }
      currentBook = book;

      const expanded = validateAndExpandRange(ds, book, spec, inheritedChapter);
      if (expanded.error) {
        return { ok: false, error: expanded.error };
      }
      parsedRanges.push(expanded.range);
      inheritedChapter = expanded.range.endChapter;
    }
  }

  // Materialize exact verses in order, deduplicating exact overlapping verse IDs if repeated
  const seenVerseKeys = new Set();
  const verses = [];
  const bookIds = new Set();
  const chapterKeys = new Set();
  const chaptersInfo = [];

  for (const r of parsedRanges) {
    const kjvBook = ds.booksById.get(r.bookId);
    bookIds.add(r.bookId);

    for (let chNum = r.startChapter; chNum <= r.endChapter; chNum += 1) {
      const chObj = ds.chaptersByKey.get(`${r.bookId}:${chNum}`);
      if (!chObj) continue;

      const chKey = `${r.bookId}:${chNum}`;
      if (!chapterKeys.has(chKey)) {
        chapterKeys.add(chKey);
        chaptersInfo.push({
          bookId: r.bookId,
          bookName: r.bookName,
          chapter: chNum,
          titles: chObj.titles || []
        });
      }

      const vMin = chNum === r.startChapter ? r.startVerse : 1;
      const vMax = chNum === r.endChapter
        ? r.endVerse
        : chObj.verses[chObj.verses.length - 1].verse;

      for (const v of chObj.verses) {
        if (v.verse < vMin || v.verse > vMax) continue;
        const vKey = `${r.bookId}:${chNum}:${v.verse}`;
        if (seenVerseKeys.has(vKey)) continue;
        seenVerseKeys.add(vKey);

        const titlesBefore = (chObj.titles || []).filter((t) => t.beforeVerse === v.verse);
        verses.push({
          key: vKey,
          ref: kjvBook.singleChapter ? `${r.bookName} ${v.verse}` : `${r.bookName} ${chNum}:${v.verse}`,
          shortRef: kjvBook.singleChapter ? `${v.verse}` : `${chNum}:${v.verse}`,
          bookId: r.bookId,
          bookName: r.bookName,
          chapter: chNum,
          verse: v.verse,
          text: v.text,
          segments: v.segments || [{ t: v.text }],
          paragraphStart: Boolean(v.paragraphStart),
          poetry: Boolean(v.poetry),
          stanzaBreak: Boolean(v.stanzaBreak),
          footnotes: v.footnotes || [],
          titlesBefore
        });
      }
    }
  }

  return {
    ok: true,
    normalizedRef: parsedRanges.map((r) => r.label).join('; '),
    ranges: parsedRanges,
    bookIds: Array.from(bookIds),
    chapters: chaptersInfo,
    verseCount: verses.length,
    chapterCount: chaptersInfo.length,
    verses
  };
}

/**
 * Validate an arbitrary reference string and inject official KJV wording for AI grounding.
 */
export function resolveVerifiedScriptureRef(refString, defaultBookId = null) {
  const parsed = parseAndLookupPassage(refString, defaultBookId);
  if (!parsed.ok) return null;
  return {
    ref: parsed.normalizedRef,
    verseCount: parsed.verseCount,
    verses: parsed.verses.map((v) => ({
      ref: v.ref,
      text: v.text
    }))
  };
}

/**
 * Extract Bible reference candidates from natural-language user messages (chat).
 */
export function extractReferenceCandidates(text, defaultBookId = null) {
  if (!text || typeof text !== 'string') return [];

  const bookPattern = CANON_BOOKS
    .flatMap((b) => [b.name, ...b.aliases])
    .sort((a, b) => b.length - a.length)
    .map((s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))
    .join('|');

  const multiRangeRegex = new RegExp(
    `(?:\\b(?:${bookPattern})\\.?\\s+\\d+(?::\\d+)?(?:\\s*[-–—]\\s*\\d+(?::\\d+)?)?(?:\\s*[;,]\\s*(?:(?:${bookPattern})\\.?\\s+)?\\d+(?::\\d+)?(?:\\s*[-–—]\\s*\\d+(?::\\d+)?)?)*|\\b(?:${bookPattern})\\b)`,
    'gi'
  );

  const candidates = [];
  const matches = text.match(multiRangeRegex) || [];
  for (const rawMatch of matches) {
    const res = parseAndLookupPassage(rawMatch, defaultBookId);
    if (res.ok) {
      candidates.push(res);
    }
  }

  // Also check bare chapter:verse ranges when defaultBookId is active
  if (candidates.length === 0 && defaultBookId) {
    const bareMatches = text.match(/\b\d+:\d+(?:\s*[-–—]\s*\d+(?::\d+)?)?(?:\s*[;,]\s*\d+:\d+(?:\s*[-–—]\s*\d+(?::\d+)?)?)*/g) || [];
    for (const rawMatch of bareMatches) {
      const res = parseAndLookupPassage(rawMatch, defaultBookId);
      if (res.ok) {
        candidates.push(res);
      }
    }
  }

  return candidates;
}
