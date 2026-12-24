import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseAndLookupPassage } from './bibleService.js';
import { isBookIdsAllowedForOrder } from '../data/canon.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const XREF_DIR = path.resolve(__dirname, '../../data/xrefs');

const xrefBookCache = new Map();

function loadBookXrefs(bookId) {
  if (xrefBookCache.has(bookId)) return xrefBookCache.get(bookId);
  const filePath = path.join(XREF_DIR, `${bookId}.json`);
  if (!fs.existsSync(filePath)) return null;
  const parsed = JSON.parse(fs.readFileSync(filePath, 'utf8'));
  if (xrefBookCache.size >= 8) {
    const oldest = xrefBookCache.keys().next().value;
    xrefBookCache.delete(oldest);
  }
  xrefBookCache.set(bookId, parsed);
  return parsed;
}

export function lookupCrossReferencesForVerses(verses, limitPerVerse = 6, { maxBookOrder = null } = {}) {
  if (!fs.existsSync(XREF_DIR)) {
    return {
      available: false,
      attribution: 'OpenBible.info Cross-References (CC BY 4.0)',
      byVerse: []
    };
  }

  const byVerse = [];
  for (const v of verses) {
    const bookXrefs = loadBookXrefs(v.bookId);
    const items = bookXrefs?.[`${v.chapter}:${v.verse}`] || [];
    const enriched = [];
    for (const item of items) {
      if (enriched.length >= limitPerVerse) break;
      const lookup = parseAndLookupPassage(item.ref);
      if (!lookup.ok) continue;
      if (maxBookOrder && !isBookIdsAllowedForOrder(lookup.bookIds, maxBookOrder, { allowSameBook: true })) {
        continue;
      }
      enriched.push({
        ref: lookup.normalizedRef,
        votes: item.votes,
        kjvText: lookup.verses.map((tv) => `${tv.shortRef} ${tv.text}`).join(' ').slice(0, 420)
      });
    }
    if (enriched.length > 0) {
      byVerse.push({
        sourceRef: v.ref,
        references: enriched
      });
    }
  }

  return {
    available: true,
    attribution: 'OpenBible.info Cross-References (CC BY 4.0) with KJV Scripture text',
    byVerse
  };
}

