import { z } from 'zod';
import { CANON_BY_ID, getBookOrder, isBookIdsAllowedForOrder } from '../data/canon.js';
import { getDatabaseHealth } from '../config/db.js';
import { BookBackground } from '../models/index.js';
import { parseAndLookupPassage, loadKjvDataset } from './bibleService.js';
import { searchTrustedSources, enforceCitationsOnObject } from './researchService.js';
import { generateStructuredAi } from './aiProvider.js';
import { BOOK_BACKGROUND_SYSTEM_PROMPT } from './goldenRulePrompts.js';

const memoryBackgrounds = new Map();

const SectionWithSourcesSchema = z.object({
  summary: z.string(),
  debatesOrNotes: z.string().optional().default(''),
  sourceIds: z.array(z.string()).default([])
});

const BookBackgroundReportSchema = z.object({
  authorAndAuthorship: SectionWithSourcesSchema,
  dateAndHistoricalPeriod: SectionWithSourcesSchema,
  originalAudience: SectionWithSourcesSchema,
  purpose: SectionWithSourcesSchema,
  historicalCircumstances: SectionWithSourcesSchema,
  geography: SectionWithSourcesSchema,
  culture: SectionWithSourcesSchema,
  religiousEnvironment: SectionWithSourcesSchema,
  politicalEnvironment: SectionWithSourcesSchema,
  importantHistoricalEvents: z.array(
    z.object({
      event: z.string(),
      significance: z.string(),
      sourceIds: z.array(z.string()).default([])
    })
  ).default([]),
  mainThemes: z.array(
    z.object({
      theme: z.string(),
      explanation: z.string(),
      keyRefs: z.array(z.string()).default([]),
      sourceIds: z.array(z.string()).default([])
    })
  ).default([]),
  literaryGenreAndStructure: SectionWithSourcesSchema,
  outline: z.array(
    z.object({
      sectionTitle: z.string(),
      referenceRange: z.string(),
      overview: z.string()
    })
  ).default([]),
  importantPeopleAndPlaces: z.array(
    z.object({
      name: z.string(),
      kind: z.enum(['Person', 'Place', 'Group']),
      context: z.string(),
      sourceIds: z.array(z.string()).default([])
    })
  ).default([]),
  connectionsWithOtherBooks: z.array(
    z.object({
      otherBook: z.string(),
      reference: z.string(),
      connection: z.string(),
      sourceIds: z.array(z.string()).default([])
    })
  ).default([]),
  otherRelevantBackground: SectionWithSourcesSchema,
  independentStudyInvitation: z.string()
});

const BOOK_BACKGROUND_JSON_SCHEMA = {
  type: 'object',
  required: [
    'authorAndAuthorship',
    'dateAndHistoricalPeriod',
    'originalAudience',
    'purpose',
    'historicalCircumstances',
    'geography',
    'culture',
    'religiousEnvironment',
    'politicalEnvironment',
    'importantHistoricalEvents',
    'mainThemes',
    'literaryGenreAndStructure',
    'outline',
    'importantPeopleAndPlaces',
    'connectionsWithOtherBooks',
    'otherRelevantBackground',
    'independentStudyInvitation'
  ],
  properties: {
    authorAndAuthorship: { $ref: '#/$defs/section' },
    dateAndHistoricalPeriod: { $ref: '#/$defs/section' },
    originalAudience: { $ref: '#/$defs/section' },
    purpose: { $ref: '#/$defs/section' },
    historicalCircumstances: { $ref: '#/$defs/section' },
    geography: { $ref: '#/$defs/section' },
    culture: { $ref: '#/$defs/section' },
    religiousEnvironment: { $ref: '#/$defs/section' },
    politicalEnvironment: { $ref: '#/$defs/section' },
    importantHistoricalEvents: {
      type: 'array',
      items: {
        type: 'object',
        required: ['event', 'significance', 'sourceIds'],
        properties: {
          event: { type: 'string' },
          significance: { type: 'string' },
          sourceIds: { type: 'array', items: { type: 'string' } }
        }
      }
    },
    mainThemes: {
      type: 'array',
      items: {
        type: 'object',
        required: ['theme', 'explanation', 'keyRefs', 'sourceIds'],
        properties: {
          theme: { type: 'string' },
          explanation: { type: 'string' },
          keyRefs: { type: 'array', items: { type: 'string' } },
          sourceIds: { type: 'array', items: { type: 'string' } }
        }
      }
    },
    literaryGenreAndStructure: { $ref: '#/$defs/section' },
    outline: {
      type: 'array',
      items: {
        type: 'object',
        required: ['sectionTitle', 'referenceRange', 'overview'],
        properties: {
          sectionTitle: { type: 'string' },
          referenceRange: { type: 'string' },
          overview: { type: 'string' }
        }
      }
    },
    importantPeopleAndPlaces: {
      type: 'array',
      items: {
        type: 'object',
        required: ['name', 'kind', 'context', 'sourceIds'],
        properties: {
          name: { type: 'string' },
          kind: { type: 'string', enum: ['Person', 'Place', 'Group'] },
          context: { type: 'string' },
          sourceIds: { type: 'array', items: { type: 'string' } }
        }
      }
    },
    connectionsWithOtherBooks: {
      type: 'array',
      items: {
        type: 'object',
        required: ['otherBook', 'reference', 'connection', 'sourceIds'],
        properties: {
          otherBook: { type: 'string' },
          reference: { type: 'string' },
          connection: { type: 'string' },
          sourceIds: { type: 'array', items: { type: 'string' } }
        }
      }
    },
    otherRelevantBackground: { $ref: '#/$defs/section' },
    independentStudyInvitation: { type: 'string' }
  },
  $defs: {
    section: {
      type: 'object',
      required: ['summary', 'debatesOrNotes', 'sourceIds'],
      properties: {
        summary: { type: 'string' },
        debatesOrNotes: { type: 'string' },
        sourceIds: { type: 'array', items: { type: 'string' } }
      }
    }
  }
};

function mergeDeduplicatedSources(lists) {
  const seen = new Set();
  const merged = [];
  for (const list of lists) {
    for (const item of list) {
      if (seen.has(item.url)) continue;
      seen.add(item.url);
      merged.push(item);
      if (merged.length >= 8) break;
    }
    if (merged.length >= 8) break;
  }
  return merged.map((s, idx) => ({ ...s, id: `S${idx + 1}` }));
}

export async function getSavedBookBackground(workspaceKey, bookId) {
  const cleanId = String(bookId || '').toUpperCase();
  if (getDatabaseHealth().connected) {
    return BookBackground.findOne({ workspaceKey, bookId: cleanId }).lean();
  }
  return memoryBackgrounds.get(`${workspaceKey}:${cleanId}`) || null;
}

export async function deleteBookBackground(workspaceKey, bookId) {
  const cleanId = String(bookId || '').toUpperCase();
  if (getDatabaseHealth().connected) {
    const res = await BookBackground.deleteOne({ workspaceKey, bookId: cleanId });
    return res.deletedCount > 0;
  }
  return memoryBackgrounds.delete(`${workspaceKey}:${cleanId}`);
}

export async function generateOrLoadBookBackground(workspaceKey, bookId, { regenerate = false } = {}) {
  const cleanId = String(bookId || '').toUpperCase();
  const bookMeta = CANON_BY_ID.get(cleanId);
  if (!bookMeta) {
    const err = new Error(`Book "${bookId}" is not in the 66-book Bible.`);
    err.status = 400;
    throw err;
  }

  if (!regenerate) {
    const existing = await getSavedBookBackground(workspaceKey, cleanId);
    if (existing) {
      return { ...existing, cached: true };
    }
  }

  // Load KJV structural metadata (chapters, colophon)
  const kjv = loadKjvDataset();
  const kjvBook = kjv.booksById.get(cleanId);
  const colophonNote = kjvBook?.colophons?.map((c) => c.text).join(' ') || 'None';

  // Run Tavily research on trusted scholarly domains
  const [res1, res2] = await Promise.all([
    searchTrustedSources(`${bookMeta.name} Bible book authorship date historical background audience purpose`),
    searchTrustedSources(`${bookMeta.name} biblical geography culture religious political environment literary structure`)
  ]);

  const combinedSources = mergeDeduplicatedSources([res1.sources || [], res2.sources || []]);
  const researchStatus = combinedSources.length > 0 ? 'ok' : (res1.status === 'unavailable' ? 'unavailable' : 'empty');
  const sourceMap = new Map(combinedSources.map((s) => [s.id, s]));

  const sourcesContext = combinedSources.length > 0
    ? combinedSources
        .map(
          (s) =>
            `${s.id} | Title: ${s.title} | Domain: ${s.institution} | LinkVerified: ${s.linkVerified} | Note: ${s.excerptNote}${s.pageNumbers ? ` | Pages in excerpt: ${s.pageNumbers}` : ''}\nExcerpt: ${s.excerpt}`
        )
        .join('\n\n')
    : 'EXTERNAL RESEARCH UNAVAILABLE: No external sources were retrieved. Disclose "external research unavailable" and rely strictly on internal biblical facts without inventing external citations.';

  const userPrompt = `Book Selected for Independent Study: ${bookMeta.name} (Canonical Book ${bookMeta.order} of 66, ${bookMeta.testament}, ${bookMeta.chapters} chapters).
CANONICAL ORDER RULE: You may connect or refer ONLY to books BEFORE ${bookMeta.name} (Books 1–${bookMeta.order - 1}). Do NOT refer forward to any book after ${bookMeta.name} (Books ${bookMeta.order + 1}–66).${bookMeta.order === 1 ? ' Because Genesis is Book 1, keep connectionsWithOtherBooks empty.' : ''}
Traditional KJV 1769 colophon (note: postscript from scribes, not Scripture text): ${colophonNote}

VERIFIED TRUSTED RESEARCH EXCERPTS (cite ONLY by ID e.g. "S1", "S2"):
${sourcesContext}

Produce a thorough, readable, well-organized Book Background introduction ONLY (Mode A).
Remember: NO verse-by-verse observations, NO passage interpretation, NO personal application, NO IBS report, and NO references to books after ${bookMeta.name}.`;

  const aiRes = await generateStructuredAi({
    systemPrompt: BOOK_BACKGROUND_SYSTEM_PROMPT,
    userPrompt,
    jsonSchema: BOOK_BACKGROUND_JSON_SCHEMA,
    zodSchema: BookBackgroundReportSchema,
    preferAnalysisModel: true
  });

  const usedIds = new Set();
  const sanitizedReport = enforceCitationsOnObject(aiRes.data, sourceMap, usedIds);

  // Validate outline and theme Scripture references against kjv.json
  sanitizedReport.outline = sanitizedReport.outline.map((item) => {
    const check = parseAndLookupPassage(item.referenceRange, cleanId);
    return {
      ...item,
      referenceRange: check.ok ? check.normalizedRef : item.referenceRange,
      referenceVerified: check.ok
    };
  });

  sanitizedReport.mainThemes = sanitizedReport.mainThemes.map((t) => ({
    ...t,
    keyRefs: (t.keyRefs || []).filter((r) => parseAndLookupPassage(r, cleanId).ok)
  }));

  sanitizedReport.connectionsWithOtherBooks = sanitizedReport.connectionsWithOtherBooks
    .map((c) => {
      const check = parseAndLookupPassage(c.reference);
      const namedOrder = getBookOrder(c.otherBook);
      const refAllowed = check.ok
        ? isBookIdsAllowedForOrder(check.bookIds, bookMeta.order, { allowSameBook: false })
        : (!namedOrder || namedOrder < bookMeta.order);
      const nameAllowed = !namedOrder || namedOrder < bookMeta.order;
      if (!refAllowed || !nameAllowed) return null;
      return {
        ...c,
        reference: check.ok ? check.normalizedRef : c.reference,
        referenceVerified: check.ok
      };
    })
    .filter(Boolean);

  const citedSources = combinedSources.filter((s) => usedIds.has(s.id));
  const finalSources = citedSources.length > 0 ? citedSources : combinedSources;

  const docData = {
    workspaceKey,
    bookId: cleanId,
    bookName: bookMeta.name,
    report: sanitizedReport,
    sources: finalSources,
    researchStatus,
    modelUsed: aiRes.modelUsed,
    fallbackUsed: aiRes.fallbackUsed,
    updatedAt: new Date().toISOString()
  };

  if (getDatabaseHealth().connected) {
    await BookBackground.findOneAndUpdate(
      { workspaceKey, bookId: cleanId },
      { $set: docData },
      { upsert: true, returnDocument: 'after' }
    );
  } else {
    memoryBackgrounds.set(`${workspaceKey}:${cleanId}`, docData);
  }

  return { ...docData, cached: false };
}

