import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const LEXICON_PATH = path.resolve(__dirname, '../../data/step-lexicon.json');
const STEP_DIR = path.resolve(__dirname, '../../data/step');

let lexiconCache = null;
const bookWordCache = new Map();

function loadLexicon() {
  if (lexiconCache) return lexiconCache;
  if (!fs.existsSync(LEXICON_PATH)) {
    return null;
  }
  lexiconCache = JSON.parse(fs.readFileSync(LEXICON_PATH, 'utf8'));
  return lexiconCache;
}

function loadBookStepWords(bookId) {
  if (bookWordCache.has(bookId)) return bookWordCache.get(bookId);
  const filePath = path.join(STEP_DIR, `${bookId}.json`);
  if (!fs.existsSync(filePath)) return null;
  const parsed = JSON.parse(fs.readFileSync(filePath, 'utf8'));
  if (bookWordCache.size >= 8) {
    const oldest = bookWordCache.keys().next().value;
    bookWordCache.delete(oldest);
  }
  bookWordCache.set(bookId, parsed);
  return parsed;
}

export function lookupLexiconEntry(strongCode) {
  const lex = loadLexicon();
  if (!lex || !strongCode) return null;
  const clean = strongCode.trim();
  if (lex.entries[clean]) return lex.entries[clean];
  // Fallback to base Strong's (e.g. G4102G -> G4102)
  const base = clean.replace(/[A-Z]+$/, '');
  return lex.entries[base] || null;
}

/**
 * Look up STEPBible Hebrew/Greek words for an array of KJV verses.
 * For NT, prioritizes Textus Receptus readings behind the KJV and explicitly marks differences.
 */
export function lookupOriginalLanguageForVerses(verses) {
  const lex = loadLexicon();
  if (!lex) {
    return {
      available: false,
      attribution: 'STEPBible-Data (Tyndale House Cambridge, CC BY 4.0)',
      reason: 'STEPBible data has not been compiled yet. Original-language word studies are unavailable.',
      verses: [],
      keyTerms: []
    };
  }

  const verseResults = [];
  const uniqueTermMap = new Map();
  let missingVerses = 0;

  for (const v of verses) {
    const bookData = loadBookStepWords(v.bookId);
    const cv = `${v.chapter}:${v.verse}`;
    const rawWords = bookData?.[cv] || null;

    if (!rawWords) {
      missingVerses += 1;
      verseResults.push({
        ref: v.ref,
        available: false,
        words: []
      });
      continue;
    }

    // For Greek NT, prefer Textus Receptus (KJV) reading; mark non-TR critical-text-only words clearly
    const words = rawWords.map((w) => {
      const lexEntry = w.strong ? lookupLexiconEntry(w.strong) : null;
      const enriched = {
        lang: w.lang,
        word: w.word,
        translit: w.translit || lexEntry?.translit || '',
        gloss: w.gloss || lexEntry?.gloss || '',
        strong: w.strong || '',
        grammar: w.grammar || '',
        dictForm: w.dictForm || lexEntry?.lemma || '',
        lexiconGloss: lexEntry?.gloss || '',
        lexiconMeaning: lexEntry?.meaning || '',
        inTR: w.lang === 'Greek' ? Boolean(w.inTR) : true,
        trVariantNote: w.trVariantNote || null
      };

      // Collect substantive lexical terms (skip pure punctuation / particles if strong exists)
      const isSubstantive = enriched.strong && !/^H9\d{3}$/.test(enriched.strong);
      if (isSubstantive && (w.lang === 'Hebrew' || enriched.inTR)) {
        const key = enriched.strong;
        let term = uniqueTermMap.get(key);
        if (!term) {
          term = {
            strong: enriched.strong,
            lang: enriched.lang,
            lemma: enriched.dictForm || enriched.word,
            translit: enriched.translit,
            gloss: enriched.lexiconGloss || enriched.gloss,
            meaning: enriched.lexiconMeaning,
            grammarSamples: new Set(),
            occurrences: []
          };
          uniqueTermMap.set(key, term);
        }
        if (enriched.grammar) term.grammarSamples.add(enriched.grammar);
        if (!term.occurrences.includes(v.ref)) term.occurrences.push(v.ref);
      }

      return enriched;
    });

    verseResults.push({
      ref: v.ref,
      available: true,
      words: words.filter((w) => w.lang === 'Hebrew' || w.inTR || w.trVariantNote)
    });
  }

  const keyTerms = Array.from(uniqueTermMap.values())
    .map((t) => ({
      strong: t.strong,
      lang: t.lang,
      lemma: t.lemma,
      translit: t.translit,
      gloss: t.gloss,
      meaning: t.meaning,
      grammarSamples: Array.from(t.grammarSamples).slice(0, 4),
      occurrences: t.occurrences
    }))
    .sort((a, b) => b.occurrences.length - a.occurrences.length);

  return {
    available: missingVerses < verses.length,
    partialMissing: missingVerses > 0,
    attribution: 'STEPBible-Data (Tyndale House Cambridge, CC BY 4.0) — TAHOT, TAGNT (Textus Receptus reading prioritized for KJV), TBESH & TBESG',
    verses: verseResults,
    keyTerms
  };
}

