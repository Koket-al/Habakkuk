import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { resolveBook } from '../src/data/canon.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = path.resolve(__dirname, '../..');
const TMP_STEP = path.join(ROOT_DIR, 'tmp', 'stepbible');
const OUT_LEXICON = path.join(ROOT_DIR, 'server', 'data', 'step-lexicon.json');
const OUT_STEP_DIR = path.join(ROOT_DIR, 'server', 'data', 'step');

const STEP_BASE = 'https://raw.githubusercontent.com/STEPBible/STEPBible-Data/master';

const FILES = {
  TBESH: `${STEP_BASE}/Lexicons/TBESH%20-%20Translators%20Brief%20lexicon%20of%20Extended%20Strongs%20for%20Hebrew%20-%20STEPBible.org%20CC%20BY.txt`,
  TBESG: `${STEP_BASE}/Lexicons/TBESG%20-%20Translators%20Brief%20lexicon%20of%20Extended%20Strongs%20for%20Greek%20-%20STEPBible.org%20CC%20BY.txt`,
  TAHOT_1: `${STEP_BASE}/Translators%20Amalgamated%20OT%2BNT/TAHOT%20Gen-Deu%20-%20Translators%20Amalgamated%20Hebrew%20OT%20-%20STEPBible.org%20CC%20BY.txt`,
  TAHOT_2: `${STEP_BASE}/Translators%20Amalgamated%20OT%2BNT/TAHOT%20Jos-Est%20-%20Translators%20Amalgamated%20Hebrew%20OT%20-%20STEPBible.org%20CC%20BY.txt`,
  TAHOT_3: `${STEP_BASE}/Translators%20Amalgamated%20OT%2BNT/TAHOT%20Job-Sng%20-%20Translators%20Amalgamated%20Hebrew%20OT%20-%20STEPBible.org%20CC%20BY.txt`,
  TAHOT_4: `${STEP_BASE}/Translators%20Amalgamated%20OT%2BNT/TAHOT%20Isa-Mal%20-%20Translators%20Amalgamated%20Hebrew%20OT%20-%20STEPBible.org%20CC%20BY.txt`,
  TAGNT_1: `${STEP_BASE}/Translators%20Amalgamated%20OT%2BNT/TAGNT%20Mat-Jhn%20-%20Translators%20Amalgamated%20Greek%20NT%20-%20STEPBible.org%20CC-BY.txt`,
  TAGNT_2: `${STEP_BASE}/Translators%20Amalgamated%20OT%2BNT/TAGNT%20Act-Rev%20-%20Translators%20Amalgamated%20Greek%20NT%20-%20STEPBible.org%20CC-BY.txt`
};

function stripSimpleHtml(str) {
  if (!str) return '';
  return str
    .replace(/<br\s*\/?>/gi, '; ')
    .replace(/<ref=[^>]*>/gi, '')
    .replace(/<\/ref>/gi, '')
    .replace(/<[^>]+>/g, '')
    .replace(/&nbsp;/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 500);
}

async function fetchOrCache(key, url) {
  fs.mkdirSync(TMP_STEP, { recursive: true });
  const localPath = path.join(TMP_STEP, `${key}.txt`);
  if (fs.existsSync(localPath)) {
    return fs.readFileSync(localPath, 'utf8');
  }
  console.log(`Downloading ${key}...`);
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Failed to fetch ${key}: ${res.status}`);
  const text = await res.text();
  fs.writeFileSync(localPath, text, 'utf8');
  return text;
}

function parseLexicon(tsv, lexiconMap, kind) {
  const lines = tsv.split(/\r?\n/);
  const pattern = kind === 'H' ? /^H\d{4}/ : /^G\d{4}/;
  for (const line of lines) {
    if (!line || !pattern.test(line)) continue;
    const cols = line.split('\t');
    if (cols.length < 7) continue;
    const eStrong = cols[0].trim();
    const dStrongRaw = cols[1].trim();
    const dStrong = dStrongRaw.split(/\s+/)[0].trim();
    const lemma = (cols[3] || '').trim();
    const translit = (cols[4] || '').trim();
    const morph = (cols[5] || '').trim();
    const gloss = (cols[6] || '').trim();
    const meaning = stripSimpleHtml(cols[7] || '');

    const entry = {
      strong: dStrong || eStrong,
      baseStrong: eStrong,
      lang: kind === 'H' ? 'Hebrew/Aramaic' : 'Greek',
      lemma,
      translit,
      morph,
      gloss,
      meaning
    };

    if (dStrong && !lexiconMap[dStrong]) {
      lexiconMap[dStrong] = entry;
    }
    if (eStrong && !lexiconMap[eStrong]) {
      lexiconMap[eStrong] = entry;
    }
  }
}

function addWordToBook(booksWords, bookId, ch, v, wordObj) {
  if (!booksWords[bookId]) booksWords[bookId] = {};
  const cv = `${ch}:${v}`;
  if (!booksWords[bookId][cv]) booksWords[bookId][cv] = [];
  booksWords[bookId][cv].push(wordObj);
}

function parseTahot(tsv, booksWords) {
  const lines = tsv.split(/\r?\n/);
  for (const line of lines) {
    if (!line || !line.includes('#')) continue;
    const cols = line.split('\t');
    const col0 = (cols[0] || '').trim();
    const match = col0.match(/^([1-3]?[A-Za-z]+)\.(\d+)\.(\d+)(?:\([^)]*\))?#\d+=(.*)$/);
    if (!match) continue;

    const book = resolveBook(match[1]);
    if (!book) {
      throw new Error(`Unrecognized TAHOT book code: ${match[1]}`);
    }
    const ch = Number.parseInt(match[2], 10);
    const v = Number.parseInt(match[3], 10);
    if (v === 0) continue; // Psalm superscription v.0 handled separately if needed

    const hebrew = (cols[1] || '').replace(/[\/\\]/g, '').trim();
    const translit = (cols[2] || '').replace(/\//g, '').trim();
    const gloss = (cols[3] || '').trim();
    const dStrongsRaw = (cols[4] || '').trim();
    const grammar = (cols[5] || '').trim();

    // Extract root {Hxxxx...} or first H/A Strong code
    const braceMatch = dStrongsRaw.match(/\{([HA]\d{4}[A-Z]?)\}/);
    const anyMatch = dStrongsRaw.match(/([HA]\d{4}[A-Z]?)/);
    const strong = braceMatch ? braceMatch[1] : anyMatch ? anyMatch[1] : '';

    addWordToBook(booksWords, book.id, ch, v, {
      lang: 'Hebrew',
      word: hebrew,
      translit,
      gloss,
      strong,
      grammar
    });
  }
}

function parseTagnt(tsv, booksWords) {
  const lines = tsv.split(/\r?\n/);
  for (const line of lines) {
    if (!line || !line.includes('#')) continue;
    const cols = line.split('\t');
    const col0 = (cols[0] || '').trim();
    const match = col0.match(/^([1-3]?[A-Za-z]+)\.(\d+)\.(\d+)#\d+=(.*)$/);
    if (!match) continue;

    const book = resolveBook(match[1]);
    if (!book) {
      throw new Error(`Unrecognized TAGNT book code: ${match[1]}`);
    }
    const ch = Number.parseInt(match[2], 10);
    const v = Number.parseInt(match[3], 10);
    const textType = match[4].trim();

    const greekWithTranslit = (cols[1] || '').trim();
    const trMatch = greekWithTranslit.match(/^(.+?)\s*\(([^)]+)\)\s*$/);
    const greek = trMatch ? trMatch[1].trim() : greekWithTranslit;
    const translit = trMatch ? trMatch[2].trim() : '';

    const gloss = (cols[2] || '').trim();
    const strongGram = (cols[3] || '').trim();
    const [strongRaw, grammarRaw] = strongGram.split('=').map((s) => s.trim());
    const dictRaw = (cols[4] || '').trim();
    const [dictForm, dictGloss] = dictRaw.split('=').map((s) => s.trim());
    const editions = (cols[5] || '').trim();
    const meaningVariants = (cols[6] || '').trim();
    const spellingVariants = (cols[7] || '').trim();

    const inTR = /\bTR\b/i.test(editions) || /K/i.test(textType);
    const inNA = /\bNA28\b/i.test(editions) || /N/i.test(textType);

    // Extract TR-specific reading override if documented in spelling/meaning variants
    let trVariantNote = null;
    if (!inTR && inNA) {
      trVariantNote = 'Present in critical editions (NA28); not in Textus Receptus (KJV).';
    } else if (inTR && !inNA) {
      trVariantNote = 'Textus Receptus (KJV) reading; omitted in NA28.';
    } else if (/TR:/i.test(spellingVariants) || /TR:/i.test(meaningVariants)) {
      trVariantNote = [spellingVariants, meaningVariants].filter(Boolean).join(' ').trim();
    }

    addWordToBook(booksWords, book.id, ch, v, {
      lang: 'Greek',
      word: greek,
      translit,
      gloss,
      strong: strongRaw || '',
      grammar: grammarRaw || '',
      dictForm: dictForm || '',
      dictGloss: dictGloss || '',
      inTR,
      editions,
      trVariantNote
    });
  }
}

async function main() {
  const checksums = {};
  const texts = {};
  for (const [key, url] of Object.entries(FILES)) {
    const content = await fetchOrCache(key, url);
    texts[key] = content;
    checksums[key] = crypto.createHash('sha256').update(content, 'utf8').digest('hex');
  }

  const lexicon = {};
  parseLexicon(texts.TBESH, lexicon, 'H');
  parseLexicon(texts.TBESG, lexicon, 'G');

  const booksWords = {};
  parseTahot(texts.TAHOT_1, booksWords);
  parseTahot(texts.TAHOT_2, booksWords);
  parseTahot(texts.TAHOT_3, booksWords);
  parseTahot(texts.TAHOT_4, booksWords);
  parseTagnt(texts.TAGNT_1, booksWords);
  parseTagnt(texts.TAGNT_2, booksWords);

  fs.mkdirSync(OUT_STEP_DIR, { recursive: true });
  fs.writeFileSync(
    OUT_LEXICON,
    JSON.stringify({
      meta: {
        attribution: 'STEPBible.org / Tyndale House Cambridge (CC BY 4.0)',
        sourceUrl: 'https://github.com/STEPBible/STEPBible-Data',
        checksums,
        entries: Object.keys(lexicon).length
      },
      entries: lexicon
    })
  );

  let bookFiles = 0;
  let totalVerses = 0;
  for (const [bookId, versesObj] of Object.entries(booksWords)) {
    fs.writeFileSync(path.join(OUT_STEP_DIR, `${bookId}.json`), JSON.stringify(versesObj));
    bookFiles += 1;
    totalVerses += Object.keys(versesObj).length;
  }

  console.log('STEPBible build succeeded:');
  console.log(`  Lexicon entries: ${Object.keys(lexicon).length}`);
  console.log(`  Book files written: ${bookFiles}`);
  console.log(`  Verses indexed: ${totalVerses}`);
}

main().catch((err) => {
  console.error('STEPBible build failed:', err);
  process.exit(1);
});

