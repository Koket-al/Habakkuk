import crypto from 'node:crypto';
import mongoose from 'mongoose';
import { z } from 'zod';
import { getDatabaseHealth } from '../config/db.js';
import { CANON_BY_ID, getBookOrder, isBookIdsAllowedForOrder } from '../data/canon.js';
import { AnalysisJob } from '../models/index.js';
import {
  extractReferenceCandidates,
  parseAndLookupPassage,
  resolveVerifiedScriptureRef
} from './bibleService.js';
import { analyzePassageText } from './textEngine.js';
import { lookupOriginalLanguageForVerses } from './stepService.js';
import { lookupCrossReferencesForVerses } from './xrefService.js';
import { searchTrustedSources, enforceCitationsOnObject } from './researchService.js';
import { generateStructuredAi } from './aiProvider.js';
import { IBS_ANALYSIS_SYSTEM_PROMPT } from './goldenRulePrompts.js';

const memoryJobs = new Map();
const activeJobProcessors = new Set();

const ObsItemSchema = z.object({
  point: z.string(),
  verseRefs: z.array(z.string()).default([]),
  basis: z.enum(['Text', 'Inference']).default('Text')
});

const InterpItemSchema = z.object({
  point: z.string(),
  verseRefs: z.array(z.string()).default([]),
  basis: z.enum(['Text', 'Inference']).default('Inference'),
  outsideRangeContext: z.boolean().optional().default(false),
  sourceIds: z.array(z.string()).default([])
});

const AppItemSchema = z.object({
  point: z.string(),
  verseRefs: z.array(z.string()).default([]),
  basis: z.enum(['Text', 'Inference']).default('Inference')
});

const ChunkIbsSchema = z.object({
  observation: z.object({
    repeatedWordsAndPhrasesNotes: z.string(),
    repeatedIdeasAndThemes: z.array(ObsItemSchema).default([]),
    importantWordsUnrepeated: z.array(ObsItemSchema).default([]),
    people: z.array(ObsItemSchema).default([]),
    placesAndGeography: z.array(ObsItemSchema).default([]),
    eventsAndActions: z.array(ObsItemSchema).default([]),
    commandsAndInstructions: z.array(ObsItemSchema).default([]),
    promisesAndWarnings: z.array(ObsItemSchema).default([]),
    comparisonsAndContrasts: z.array(ObsItemSchema).default([]),
    causeAndEffect: z.array(ObsItemSchema).default([]),
    questionsAndAnswers: z.array(ObsItemSchema).default([]),
    timeReferences: z.array(ObsItemSchema).default([]),
    connectingWords: z.array(ObsItemSchema).default([]),
    literaryStructure: z.array(ObsItemSchema).default([]),
    quotationsAndRhetoricalDetails: z.array(ObsItemSchema).default([])
  }),
  interpretation: z.object({
    immediateChapterBookContext: z.array(InterpItemSchema).default([]),
    historicalAndCulturalBackground: z.array(InterpItemSchema).default([]),
    authorIntentionAndAudience: z.array(InterpItemSchema).default([]),
    verseByVerseExposition: z.array(
      z.object({
        ref: z.string(),
        exposition: z.string(),
        basis: z.enum(['Text', 'Inference']).default('Inference'),
        sourceIds: z.array(z.string()).default([])
      })
    ).default([]),
    wordStudies: z.array(
      z.object({
        englishWord: z.string(),
        originalWord: z.string(),
        transliteration: z.string(),
        parsing: z.string(),
        lexiconSource: z.string(),
        contextualMeaning: z.string(),
        verseRefs: z.array(z.string()).default([])
      })
    ).default([]),
    grammarAndSentenceStructure: z.array(InterpItemSchema).default([]),
    crossReferencesAndConnections: z.array(
      z.object({
        targetRef: z.string(),
        connection: z.string(),
        basis: z.enum(['Text', 'Inference']).default('Inference'),
        sourceIds: z.array(z.string()).default([])
      })
    ).default([]),
    theologicalIdeas: z.array(InterpItemSchema).default([]),
    difficultPassagesAndViews: z.array(
      z.object({
        issue: z.string(),
        scholarlyViews: z.string(),
        verseRefs: z.array(z.string()).default([]),
        sourceIds: z.array(z.string()).default([])
      })
    ).default([])
  }),
  application: z.object({
    aboutGodHumanNatureFaith: z.array(AppItemSchema).default([]),
    spiritualPrinciples: z.array(AppItemSchema).default([]),
    commandsToObey: z.array(AppItemSchema).default([]),
    promisesToTrust: z.array(AppItemSchema).default([]),
    warningsToConsider: z.array(AppItemSchema).default([]),
    attitudesAndBehaviours: z.array(AppItemSchema).default([]),
    christianLivingAndDailyDecisions: z.array(AppItemSchema).default([]),
    reflectionQuestions: z.array(z.string()).default([])
  }),
  additionalDiscoveries: z.array(
    z.object({
      category: z.enum(['Biblical Connection', 'Historical Detail', 'Literary Pattern', 'Theological Relationship', 'Textual Detail']),
      finding: z.string(),
      verseRefs: z.array(z.string()).default([]),
      basis: z.enum(['Text', 'Inference']).default('Inference'),
      sourceIds: z.array(z.string()).default([])
    })
  ).default([])
});

const CHUNK_IBS_JSON_SCHEMA = {
  type: 'object',
  required: ['observation', 'interpretation', 'application', 'additionalDiscoveries'],
  properties: {
    observation: {
      type: 'object',
      required: [
        'repeatedWordsAndPhrasesNotes', 'repeatedIdeasAndThemes', 'importantWordsUnrepeated',
        'people', 'placesAndGeography', 'eventsAndActions', 'commandsAndInstructions',
        'promisesAndWarnings', 'comparisonsAndContrasts', 'causeAndEffect',
        'questionsAndAnswers', 'timeReferences', 'connectingWords',
        'literaryStructure', 'quotationsAndRhetoricalDetails'
      ],
      properties: {
        repeatedWordsAndPhrasesNotes: { type: 'string' },
        repeatedIdeasAndThemes: { $ref: '#/$defs/obsArray' },
        importantWordsUnrepeated: { $ref: '#/$defs/obsArray' },
        people: { $ref: '#/$defs/obsArray' },
        placesAndGeography: { $ref: '#/$defs/obsArray' },
        eventsAndActions: { $ref: '#/$defs/obsArray' },
        commandsAndInstructions: { $ref: '#/$defs/obsArray' },
        promisesAndWarnings: { $ref: '#/$defs/obsArray' },
        comparisonsAndContrasts: { $ref: '#/$defs/obsArray' },
        causeAndEffect: { $ref: '#/$defs/obsArray' },
        questionsAndAnswers: { $ref: '#/$defs/obsArray' },
        timeReferences: { $ref: '#/$defs/obsArray' },
        connectingWords: { $ref: '#/$defs/obsArray' },
        literaryStructure: { $ref: '#/$defs/obsArray' },
        quotationsAndRhetoricalDetails: { $ref: '#/$defs/obsArray' }
      }
    },
    interpretation: {
      type: 'object',
      required: [
        'immediateChapterBookContext', 'historicalAndCulturalBackground', 'authorIntentionAndAudience',
        'verseByVerseExposition', 'wordStudies', 'grammarAndSentenceStructure',
        'crossReferencesAndConnections', 'theologicalIdeas', 'difficultPassagesAndViews'
      ],
      properties: {
        immediateChapterBookContext: { $ref: '#/$defs/interpArray' },
        historicalAndCulturalBackground: { $ref: '#/$defs/interpArray' },
        authorIntentionAndAudience: { $ref: '#/$defs/interpArray' },
        verseByVerseExposition: {
          type: 'array',
          items: {
            type: 'object',
            required: ['ref', 'exposition', 'basis', 'sourceIds'],
            properties: {
              ref: { type: 'string' },
              exposition: { type: 'string' },
              basis: { type: 'string', enum: ['Text', 'Inference'] },
              sourceIds: { type: 'array', items: { type: 'string' } }
            }
          }
        },
        wordStudies: {
          type: 'array',
          items: {
            type: 'object',
            required: ['englishWord', 'originalWord', 'transliteration', 'parsing', 'lexiconSource', 'contextualMeaning', 'verseRefs'],
            properties: {
              englishWord: { type: 'string' },
              originalWord: { type: 'string' },
              transliteration: { type: 'string' },
              parsing: { type: 'string' },
              lexiconSource: { type: 'string' },
              contextualMeaning: { type: 'string' },
              verseRefs: { type: 'array', items: { type: 'string' } }
            }
          }
        },
        grammarAndSentenceStructure: { $ref: '#/$defs/interpArray' },
        crossReferencesAndConnections: {
          type: 'array',
          items: {
            type: 'object',
            required: ['targetRef', 'connection', 'basis', 'sourceIds'],
            properties: {
              targetRef: { type: 'string' },
              connection: { type: 'string' },
              basis: { type: 'string', enum: ['Text', 'Inference'] },
              sourceIds: { type: 'array', items: { type: 'string' } }
            }
          }
        },
        theologicalIdeas: { $ref: '#/$defs/interpArray' },
        difficultPassagesAndViews: {
          type: 'array',
          items: {
            type: 'object',
            required: ['issue', 'scholarlyViews', 'verseRefs', 'sourceIds'],
            properties: {
              issue: { type: 'string' },
              scholarlyViews: { type: 'string' },
              verseRefs: { type: 'array', items: { type: 'string' } },
              sourceIds: { type: 'array', items: { type: 'string' } }
            }
          }
        }
      }
    },
    application: {
      type: 'object',
      required: [
        'aboutGodHumanNatureFaith', 'spiritualPrinciples', 'commandsToObey',
        'promisesToTrust', 'warningsToConsider', 'attitudesAndBehaviours',
        'christianLivingAndDailyDecisions', 'reflectionQuestions'
      ],
      properties: {
        aboutGodHumanNatureFaith: { $ref: '#/$defs/appArray' },
        spiritualPrinciples: { $ref: '#/$defs/appArray' },
        commandsToObey: { $ref: '#/$defs/appArray' },
        promisesToTrust: { $ref: '#/$defs/appArray' },
        warningsToConsider: { $ref: '#/$defs/appArray' },
        attitudesAndBehaviours: { $ref: '#/$defs/appArray' },
        christianLivingAndDailyDecisions: { $ref: '#/$defs/appArray' },
        reflectionQuestions: { type: 'array', items: { type: 'string' } }
      }
    },
    additionalDiscoveries: {
      type: 'array',
      items: {
        type: 'object',
        required: ['category', 'finding', 'verseRefs', 'basis', 'sourceIds'],
        properties: {
          category: { type: 'string', enum: ['Biblical Connection', 'Historical Detail', 'Literary Pattern', 'Theological Relationship', 'Textual Detail'] },
          finding: { type: 'string' },
          verseRefs: { type: 'array', items: { type: 'string' } },
          basis: { type: 'string', enum: ['Text', 'Inference'] },
          sourceIds: { type: 'array', items: { type: 'string' } }
        }
      }
    }
  },
  $defs: {
    obsArray: {
      type: 'array',
      items: {
        type: 'object',
        required: ['point', 'verseRefs', 'basis'],
        properties: {
          point: { type: 'string' },
          verseRefs: { type: 'array', items: { type: 'string' } },
          basis: { type: 'string', enum: ['Text', 'Inference'] }
        }
      }
    },
    interpArray: {
      type: 'array',
      items: {
        type: 'object',
        required: ['point', 'verseRefs', 'basis', 'outsideRangeContext', 'sourceIds'],
        properties: {
          point: { type: 'string' },
          verseRefs: { type: 'array', items: { type: 'string' } },
          basis: { type: 'string', enum: ['Text', 'Inference'] },
          outsideRangeContext: { type: 'boolean' },
          sourceIds: { type: 'array', items: { type: 'string' } }
        }
      }
    },
    appArray: {
      type: 'array',
      items: {
        type: 'object',
        required: ['point', 'verseRefs', 'basis'],
        properties: {
          point: { type: 'string' },
          verseRefs: { type: 'array', items: { type: 'string' } },
          basis: { type: 'string', enum: ['Text', 'Inference'] }
        }
      }
    }
  }
};

const SynthesisSchema = z.object({
  overallSummary: z.string(),
  structuralProgression: z.string(),
  centralTheologicalMessage: z.string(),
  unifiedApplicationSummary: z.string()
});

const SYNTHESIS_JSON_SCHEMA = {
  type: 'object',
  required: ['overallSummary', 'structuralProgression', 'centralTheologicalMessage', 'unifiedApplicationSummary'],
  properties: {
    overallSummary: { type: 'string' },
    structuralProgression: { type: 'string' },
    centralTheologicalMessage: { type: 'string' },
    unifiedApplicationSummary: { type: 'string' }
  }
};

function splitVersesIntoChunks(verses) {
  if (verses.length <= 45) {
    return [verses];
  }
  const byChapter = new Map();
  for (const v of verses) {
    const key = `${v.bookId}:${v.chapter}`;
    if (!byChapter.has(key)) byChapter.set(key, []);
    byChapter.get(key).push(v);
  }
  const chunks = [];
  for (const chVerses of byChapter.values()) {
    if (chVerses.length <= 50) {
      chunks.push(chVerses);
    } else {
      for (let i = 0; i < chVerses.length; i += 40) {
        chunks.push(chVerses.slice(i, i + 40));
      }
    }
  }
  return chunks;
}

function formatChunkLabel(verses) {
  if (!verses || verses.length === 0) return '';
  const first = verses[0];
  const last = verses[verses.length - 1];
  if (first.ref === last.ref) return first.ref;
  if (first.bookId === last.bookId && first.chapter === last.chapter) {
    return first.bookId === 'OBA' || first.bookId === 'PHM' || first.bookId === '2JN' || first.bookId === '3JN' || first.bookId === 'JUD'
      ? `${first.bookName} ${first.verse}–${last.verse}`
      : `${first.bookName} ${first.chapter}:${first.verse}–${last.verse}`;
  }
  return `${first.ref} – ${last.ref}`;
}

export function previewAnalysisRequest({ referenceInput = '', chatMessage = '', defaultBookId = null }) {
  if (referenceInput && referenceInput.trim()) {
    const parsed = parseAndLookupPassage(referenceInput, defaultBookId);
    if (!parsed.ok) {
      return { ok: false, error: parsed.error };
    }
    const verseChunks = splitVersesIntoChunks(parsed.verses);
    const estimatedAiCalls = verseChunks.length + (verseChunks.length > 1 ? 1 : 0);
    return {
      ok: true,
      needsConfirmation: false,
      normalizedRef: parsed.normalizedRef,
      bookIds: parsed.bookIds,
      verseCount: parsed.verseCount,
      chapterCount: parsed.chapterCount,
      chunkCount: verseChunks.length,
      estimatedAiCalls,
      chunkLabels: verseChunks.map(formatChunkLabel),
      highQuotaWarning: estimatedAiCalls > 2
        ? `This passage splits into ${verseChunks.length} study sections plus 1 synthesis (${estimatedAiCalls} AI calls total). Progress saves after each section.`
        : null
    };
  }

  // Natural-language chat extraction
  const candidates = extractReferenceCandidates(chatMessage, defaultBookId);
  if (candidates.length === 0) {
    return {
      ok: false,
      needsClarification: true,
      error: 'I could not identify an exact Bible reference in your message. Please specify the book and verses (for example: "Galatians 1:1–10" or "Jude 4").'
    };
  }
  if (candidates.length > 1) {
    return {
      ok: false,
      needsClarification: true,
      candidates: candidates.map((c) => c.normalizedRef),
      error: `I detected multiple possible references (${candidates.map((c) => c.normalizedRef).join(', ')}). Which exact range would you like analyzed?`
    };
  }

  const parsed = candidates[0];
  const verseChunks = splitVersesIntoChunks(parsed.verses);
  const estimatedAiCalls = verseChunks.length + (verseChunks.length > 1 ? 1 : 0);

  return {
    ok: true,
    needsConfirmation: true,
    normalizedRef: parsed.normalizedRef,
    bookIds: parsed.bookIds,
    verseCount: parsed.verseCount,
    chapterCount: parsed.chapterCount,
    chunkCount: verseChunks.length,
    estimatedAiCalls,
    chunkLabels: verseChunks.map(formatChunkLabel),
    highQuotaWarning: estimatedAiCalls > 2
      ? `This large range splits into ${verseChunks.length} sections (${estimatedAiCalls} AI calls total). Each section saves as it completes.`
      : null
  };
}

async function saveJobDoc(jobDoc) {
  if (getDatabaseHealth().connected && mongoose.isValidObjectId(jobDoc._id)) {
    await AnalysisJob.updateOne({ _id: jobDoc._id }, { $set: jobDoc });
  } else {
    memoryJobs.set(String(jobDoc._id), jobDoc);
  }
}

async function getJobDoc(workspaceKey, jobId) {
  const idStr = String(jobId || '');
  if (memoryJobs.has(idStr)) {
    const found = memoryJobs.get(idStr);
    if (workspaceKey && found.workspaceKey !== workspaceKey) return null;
    return found;
  }
  if (getDatabaseHealth().connected) {
    if (!mongoose.isValidObjectId(idStr)) return null;
    const query = workspaceKey ? { _id: idStr, workspaceKey } : { _id: idStr };
    return AnalysisJob.findOne(query).lean();
  }
  return null;
}

export async function listAnalysisJobs(workspaceKey) {
  const memList = Array.from(memoryJobs.values()).filter((j) => j.workspaceKey === workspaceKey);
  if (getDatabaseHealth().connected) {
    const dbList = await AnalysisJob.find({ workspaceKey })
      .sort({ createdAt: -1 })
      .limit(30)
      .select('-chunks.stepWords -chunks.textAnalysis')
      .lean();
    return [...memList, ...dbList].sort(
      (a, b) => new Date(b.createdAt) - new Date(a.createdAt)
    );
  }
  return memList.sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
}

export async function getAnalysisJob(workspaceKey, jobId) {
  return getJobDoc(workspaceKey, jobId);
}

function mergeFinalReport(job) {
  const fullParsed = parseAndLookupPassage(job.normalizedRef);
  const fullTextAnalysis = fullParsed.ok ? analyzePassageText(fullParsed.verses) : null;

  const allSourcesMap = new Map();
  const mergedStepTerms = new Map();
  const mergedXrefs = [];

  for (const ch of job.chunks) {
    for (const s of ch.sources || []) {
      if (!allSourcesMap.has(s.url)) {
        allSourcesMap.set(s.url, s);
      }
    }
    for (const term of ch.stepWords?.keyTerms || []) {
      if (!mergedStepTerms.has(term.strong)) {
        mergedStepTerms.set(term.strong, term);
      }
    }
    for (const xr of ch.crossRefs?.byVerse || []) {
      mergedXrefs.push(xr);
    }
  }

  return {
    normalizedRef: job.normalizedRef,
    verseCount: job.verseCount,
    verses: fullParsed.ok ? fullParsed.verses : [],
    textAnalysis: fullTextAnalysis,
    stepAttribution: 'STEPBible-Data (Tyndale House Cambridge, CC BY 4.0) — TAHOT, TAGNT (Textus Receptus prioritized for KJV), TBESH & TBESG',
    stepTerms: Array.from(mergedStepTerms.values()),
    crossReferences: mergedXrefs,
    sections: job.chunks.map((c) => ({
      index: c.index,
      label: c.label,
      verseCount: c.verseCount,
      modelUsed: c.modelUsed,
      fallbackUsed: c.fallbackUsed,
      researchStatus: c.researchStatus,
      aiResult: c.aiResult,
      stepVerses: c.stepWords?.verses || []
    })),
    synthesis: job.synthesis,
    sources: Array.from(allSourcesMap.values()).map((s, idx) => ({ ...s, displayId: `S${idx + 1}` })),
    modelUsed: job.modelUsed,
    fallbackUsed: job.fallbackUsed
  };
}

async function runJobProcessor(jobId) {
  const idStr = String(jobId);
  if (activeJobProcessors.has(idStr)) return;
  activeJobProcessors.add(idStr);

  try {
    let job = await getJobDoc(null, jobId);
    if (!job) return;

    job.status = 'running';
    job.errorMessage = null;
    await saveJobDoc(job);

    const parsedAll = parseAndLookupPassage(job.normalizedRef);
    if (!parsedAll.ok) {
      job.status = 'failed';
      job.errorMessage = parsedAll.error;
      await saveJobDoc(job);
      return;
    }

    const verseGroups = splitVersesIntoChunks(parsedAll.verses);

    for (let i = 0; i < job.chunks.length; i += 1) {
      const chunk = job.chunks[i];
      if (chunk.status === 'completed') continue;

      const chunkVerses = verseGroups[i];
      const maxBookOrder = Math.max(...chunkVerses.map((v) => getBookOrder(v.bookId) || 66));
      const chunkBookNames = Array.from(new Set(chunkVerses.map((v) => CANON_BY_ID.get(v.bookId)?.name || v.bookId))).join(', ');
      const textStats = analyzePassageText(chunkVerses);
      const stepData = lookupOriginalLanguageForVerses(chunkVerses);
      const xrefData = lookupCrossReferencesForVerses(chunkVerses, 5, { maxBookOrder });

      const research = await searchTrustedSources(
        `${chunk.label} biblical commentary historical context exegesis`,
        { maxResults: 5 }
      );
      const sourceMap = new Map((research.sources || []).map((s) => [s.id, s]));

      const kjvTextBlock = chunkVerses.map((v) => `${v.ref}: "${v.text}"`).join('\n');
      const topKeywords = textStats.wholeRange.rankedKeywords
        .slice(0, 18)
        .map((w) => `"${w.word}" (${w.count}x: ${w.locations.map((l) => l.ref).join(', ')})`)
        .join('; ');
      const topPhrases = textStats.wholeRange.repeatedPhrases
        .slice(0, 12)
        .map((p) => `"${p.phrase}" (${p.count}x: ${p.locations.map((l) => l.ref).join(', ')})`)
        .join('; ');
      const topRelated = textStats.wholeRange.relatedForms
        .slice(0, 12)
        .map((f) => `${f.family} (${f.totalCount}x: ${f.forms.map((sf) => `${sf.word}[${sf.count}]`).join(', ')})`)
        .join('; ');

      const stepSummary = stepData.available
        ? stepData.keyTerms
            .slice(0, 20)
            .map(
              (t) =>
                `${t.lemma} (${t.translit}) [${t.strong}, ${t.grammarSamples.join('/')}] gloss="${t.gloss}" meaning="${t.meaning.slice(0, 180)}" at ${t.occurrences.join(', ')}`
            )
            .join('\n')
        : 'Original-language STEPBible data unavailable for this chunk.';

      const xrefSummary = xrefData.byVerse
        .slice(0, 12)
        .map((x) => `${x.sourceRef} -> ${x.references.map((r) => `${r.ref} ("${r.kjvText.slice(0, 110)}")`).join('; ')}`)
        .join('\n');

      const sourcesSummary = research.sources.length > 0
        ? research.sources
            .map((s) => `${s.id} | ${s.title} (${s.institution}) | LinkVerified: ${s.linkVerified}\nExcerpt: ${s.excerpt}`)
            .join('\n\n')
        : `EXTERNAL RESEARCH UNAVAILABLE (${research.reason}). Say "external research unavailable" and rely strictly on Scripture and supplied STEPBible/cross-reference data.`;

      const userPrompt = `PASSAGE RANGE (EXACT BOUNDARIES — DO NOT EXPAND OR SHRINK): ${chunk.label} (${chunkVerses.length} verses)
CANONICAL ORDER RULE: You are analyzing ${chunkBookNames} (Book ${maxBookOrder} of 66). You may refer ONLY to ${chunkBookNames} and books BEFORE it (Books 1–${maxBookOrder}). NEVER jump forward to cite books after Book ${maxBookOrder} (Books ${maxBookOrder + 1}–66).

EXACT KJV TEXT (1769):
${kjvTextBlock}

DETERMINISTIC TEXT-ANALYSIS ENGINE RESULTS (CODE-COMPUTED — DO NOT RECOUNT):
- Ranked Keywords: ${topKeywords || 'None'}
- Repeated Phrases: ${topPhrases || 'None'}
- Related Word Families: ${topRelated || 'None'}

STEPBIBLE ORIGINAL-LANGUAGE DATA (Tyndale House CC BY 4.0 — Textus Receptus prioritized for NT):
${stepSummary}

OPENBIBLE CROSS-REFERENCES (CC BY 4.0, KJV verified):
${xrefSummary || 'None retrieved'}

VERIFIED TRUSTED RESEARCH SOURCES (cite ONLY by ID S1..Sn):
${sourcesSummary}

Produce a complete, rigorous Mode C Inductive Bible Study analysis (Observation, Interpretation, Application, Additional Discoveries) for ${chunk.label}.`;

      try {
        const aiRes = await generateStructuredAi({
          systemPrompt: IBS_ANALYSIS_SYSTEM_PROMPT,
          userPrompt,
          jsonSchema: CHUNK_IBS_JSON_SCHEMA,
          zodSchema: ChunkIbsSchema,
          preferAnalysisModel: true
        });

        const usedIds = new Set();
        const sanitized = enforceCitationsOnObject(aiRes.data, sourceMap, usedIds);

        // Verify cross-reference targets against KJV, enforce canonical order <= maxBookOrder, and inject exact KJV text server-side
        sanitized.interpretation.crossReferencesAndConnections = (
          sanitized.interpretation.crossReferencesAndConnections || []
        )
          .map((item) => {
            const verified = resolveVerifiedScriptureRef(item.targetRef);
            if (verified) {
              const targetIds = verified.verses.map((v) => v.bookId);
              if (!isBookIdsAllowedForOrder(targetIds, maxBookOrder, { allowSameBook: true })) {
                return null;
              }
              return {
                ...item,
                targetRef: verified.ref,
                verifiedKjvText: verified.verses.map((v) => `${v.shortRef} ${v.text}`).join(' ')
              };
            }
            const parsedTarget = parseAndLookupPassage(item.targetRef);
            if (parsedTarget.ok && !isBookIdsAllowedForOrder(parsedTarget.bookIds, maxBookOrder, { allowSameBook: true })) {
              return null;
            }
            const namedOrder = getBookOrder(String(item.targetRef || '').split(/\s+\d/)[0]);
            if (namedOrder && namedOrder > maxBookOrder) {
              return null;
            }
            return {
              ...item,
              verifiedKjvText: null
            };
          })
          .filter(Boolean);

        chunk.status = 'completed';
        chunk.textAnalysis = textStats;
        chunk.stepWords = stepData;
        chunk.crossRefs = xrefData;
        chunk.aiResult = sanitized;
        chunk.sources = research.sources;
        chunk.researchStatus = research.status;
        chunk.modelUsed = aiRes.modelUsed;
        chunk.fallbackUsed = aiRes.fallbackUsed;
        chunk.error = null;

        job.completedChunks = job.chunks.filter((c) => c.status === 'completed').length;
        job.modelUsed = aiRes.modelUsed;
        job.fallbackUsed = Boolean(job.fallbackUsed || aiRes.fallbackUsed);
        await saveJobDoc(job);
      } catch (err) {
        chunk.error = err.message;
        if (err.status === 429 || err.retryable) {
          job.status = 'paused_rate_limit';
          job.errorMessage = err.message;
        } else {
          job.status = 'failed';
          job.errorMessage = err.message;
        }
        await saveJobDoc(job);
        return;
      }
    }

    // Multi-chunk synthesis if needed
    if (job.chunks.length > 1 && !job.synthesis) {
      const chunkDigests = job.chunks
        .map(
          (c) =>
            `Section ${c.label}: Themes=${(c.aiResult?.observation?.repeatedIdeasAndThemes || []).map((t) => t.point).slice(0, 3).join('; ')}; Theology=${(c.aiResult?.interpretation?.theologicalIdeas || []).map((t) => t.point).slice(0, 3).join('; ')}`
        )
        .join('\n');

      const overallMaxOrder = Math.max(...parsedAll.bookIds.map((id) => getBookOrder(id) || 66));
      try {
        const synRes = await generateStructuredAi({
          systemPrompt: IBS_ANALYSIS_SYSTEM_PROMPT,
          userPrompt: `Synthesize the completed sections for ${job.normalizedRef} concisely (CANONICAL ORDER RULE: refer only to books 1–${overallMaxOrder}; never jump ahead to later books):\n${chunkDigests}`,
          jsonSchema: SYNTHESIS_JSON_SCHEMA,
          zodSchema: SynthesisSchema,
          preferAnalysisModel: true
        });
        job.synthesis = synRes.data;
      } catch (err) {
        if (err.status === 429 || err.retryable) {
          job.status = 'paused_rate_limit';
          job.errorMessage = err.message;
          await saveJobDoc(job);
          return;
        }
        job.synthesis = {
          overallSummary: `Completed section-by-section IBS study for ${job.normalizedRef}.`,
          structuralProgression: 'See section-by-section structural observations.',
          centralTheologicalMessage: 'See section-by-section theological notes.',
          unifiedApplicationSummary: 'See section-by-section application points.'
        };
      }
    }

    job.finalReport = mergeFinalReport(job);
    job.status = 'completed';
    job.errorMessage = null;
    await saveJobDoc(job);
  } finally {
    activeJobProcessors.delete(idStr);
  }
}

export async function startAnalysisJob(workspaceKey, { referenceInput, defaultBookId = null }) {
  if (typeof referenceInput !== 'string' || !referenceInput.trim()) {
    const err = new Error('Please provide a Scripture reference range.');
    err.status = 400;
    throw err;
  }
  const parsed = parseAndLookupPassage(referenceInput, defaultBookId);
  if (!parsed.ok) {
    const err = new Error(parsed.error);
    err.status = 400;
    throw err;
  }

  // Prevent flooding one workspace with unbounded concurrent background jobs
  let activeCount = Array.from(memoryJobs.values()).filter(
    (j) => j.workspaceKey === workspaceKey && (j.status === 'queued' || j.status === 'running')
  ).length;
  if (getDatabaseHealth().connected) {
    activeCount += await AnalysisJob.countDocuments({
      workspaceKey,
      status: { $in: ['queued', 'running'] }
    });
  }
  if (activeCount >= 2) {
    const err = new Error('Up to 2 IBS analyses can run simultaneously in a workspace. Please wait for a running analysis to finish.');
    err.status = 429;
    throw err;
  }

  const verseGroups = splitVersesIntoChunks(parsed.verses);
  const chunks = verseGroups.map((vg, idx) => ({
    index: idx,
    label: formatChunkLabel(vg),
    verseCount: vg.length,
    status: 'pending',
    textAnalysis: null,
    stepWords: null,
    crossRefs: null,
    aiResult: null,
    sources: [],
    researchStatus: 'pending',
    modelUsed: '',
    fallbackUsed: false,
    error: null
  }));

  // Wait briefly if Mongoose is actively connecting/reconnecting so jobs persist cleanly to MongoDB
  if (mongoose.connection.readyState === 2) {
    await new Promise((resolve) => {
      const timer = setTimeout(resolve, 4000);
      const done = () => {
        clearTimeout(timer);
        resolve();
      };
      mongoose.connection.once('connected', done);
      mongoose.connection.once('error', done);
    });
  }

  let jobDoc;
  if (getDatabaseHealth().connected) {
    const created = await AnalysisJob.create({
      workspaceKey,
      referenceInput: String(referenceInput).trim(),
      normalizedRef: parsed.normalizedRef,
      bookIds: parsed.bookIds,
      verseCount: parsed.verseCount,
      status: 'queued',
      totalChunks: chunks.length,
      completedChunks: 0,
      chunks
    });
    jobDoc = created.toObject();
  } else {
    const id = crypto.randomUUID();
    jobDoc = {
      _id: id,
      workspaceKey,
      referenceInput: String(referenceInput).trim(),
      normalizedRef: parsed.normalizedRef,
      bookIds: parsed.bookIds,
      verseCount: parsed.verseCount,
      status: 'queued',
      totalChunks: chunks.length,
      completedChunks: 0,
      chunks,
      synthesis: null,
      finalReport: null,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString()
    };
    memoryJobs.set(id, jobDoc);
  }

  // Launch background execution without blocking HTTP POST response
  setImmediate(() => {
    runJobProcessor(jobDoc._id).catch((err) => {
      console.error('[analysisJob] background processor error:', err.message);
    });
  });

  return jobDoc;
}

export async function resumeAnalysisJob(workspaceKey, jobId) {
  const job = await getJobDoc(workspaceKey, jobId);
  if (!job) {
    const err = new Error('Analysis job not found in this workspace.');
    err.status = 404;
    throw err;
  }
  if (job.status === 'completed') {
    return job;
  }
  setImmediate(() => {
    runJobProcessor(job._id).catch((err) => {
      console.error('[analysisJob] resume error:', err.message);
    });
  });
  return { ...job, status: 'running' };
}

export async function resumeIncompleteJobsOnBoot() {
  if (!getDatabaseHealth().connected) return;
  const incomplete = await AnalysisJob.find({
    status: { $in: ['queued', 'running'] }
  }).select('_id').lean();
  for (const j of incomplete) {
    setImmediate(() => {
      runJobProcessor(j._id).catch((err) => {
        console.error('[analysisJob] boot resume error:', err.message);
      });
    });
  }
}

export async function deleteAnalysisJob(workspaceKey, jobId) {
  const idStr = String(jobId || '');
  if (memoryJobs.has(idStr)) {
    const found = memoryJobs.get(idStr);
    if (found.workspaceKey !== workspaceKey) return false;
    return memoryJobs.delete(idStr);
  }
  if (getDatabaseHealth().connected && mongoose.isValidObjectId(idStr)) {
    const res = await AnalysisJob.deleteOne({ _id: idStr, workspaceKey });
    return res.deletedCount > 0;
  }
  return false;
}

/**
 * Remove a specific saved observation, interpretation, application, discovery,
 * repeated phrase/keyword/form, cross-reference, or lexicon term from a completed IBS report.
 */
export async function removeAnalysisItem(workspaceKey, jobId, payload = {}) {
  const job = await getJobDoc(workspaceKey, jobId);
  if (!job || !job.finalReport) {
    const err = new Error('Analysis report not found.');
    err.status = 404;
    throw err;
  }

  const { scope, sectionIndex, field, itemIndex, key } = payload;
  const report = structuredClone(job.finalReport);
  const chunks = structuredClone(job.chunks || []);

  if (scope === 'observation' || scope === 'interpretation' || scope === 'application') {
    const sIdx = Number(sectionIndex);
    const iIdx = Number(itemIndex);
    const sec = report.sections?.[sIdx];
    const arr = sec?.aiResult?.[scope]?.[field];
    if (!Array.isArray(arr) || !Number.isInteger(iIdx) || iIdx < 0 || iIdx >= arr.length) {
      const err = new Error('Item not found in report.');
      err.status = 400;
      throw err;
    }
    arr.splice(iIdx, 1);
    if (Array.isArray(chunks[sIdx]?.aiResult?.[scope]?.[field])) {
      chunks[sIdx].aiResult[scope][field].splice(iIdx, 1);
    }
  } else if (scope === 'observationNotes') {
    const sIdx = Number(sectionIndex);
    if (report.sections?.[sIdx]?.aiResult?.observation) {
      report.sections[sIdx].aiResult.observation.repeatedWordsAndPhrasesNotes = '';
    }
    if (chunks[sIdx]?.aiResult?.observation) {
      chunks[sIdx].aiResult.observation.repeatedWordsAndPhrasesNotes = '';
    }
  } else if (scope === 'discovery') {
    const sIdx = Number(sectionIndex);
    const iIdx = Number(itemIndex);
    const arr = report.sections?.[sIdx]?.aiResult?.additionalDiscoveries;
    if (!Array.isArray(arr) || !Number.isInteger(iIdx) || iIdx < 0 || iIdx >= arr.length) {
      const err = new Error('Discovery item not found.');
      err.status = 400;
      throw err;
    }
    arr.splice(iIdx, 1);
    if (Array.isArray(chunks[sIdx]?.aiResult?.additionalDiscoveries)) {
      chunks[sIdx].aiResult.additionalDiscoveries.splice(iIdx, 1);
    }
  } else if (scope === 'synthesis') {
    report.synthesis = null;
  } else if (scope === 'repeatedPhrase' || scope === 'rankedKeyword' || scope === 'relatedForm') {
    const ta = report.textAnalysis;
    if (!ta) {
      const err = new Error('Text analysis data unavailable.');
      err.status = 400;
      throw err;
    }
    const chIdx = Number.isInteger(Number(sectionIndex)) ? Number(sectionIndex) : -1;
    const targetSubset = chIdx >= 0 && ta.perChapter?.[chIdx] ? ta.perChapter[chIdx] : ta.wholeRange;
    if (scope === 'repeatedPhrase') {
      targetSubset.repeatedPhrases = (targetSubset.repeatedPhrases || []).filter((p) => p.phrase !== key);
    } else if (scope === 'rankedKeyword') {
      targetSubset.rankedKeywords = (targetSubset.rankedKeywords || []).filter((w) => w.word !== key);
      targetSubset.allWords = (targetSubset.allWords || []).filter((w) => w.word !== key);
    } else if (scope === 'relatedForm') {
      targetSubset.relatedForms = (targetSubset.relatedForms || []).filter((f) => f.family !== key);
    }
  } else if (scope === 'stepTerm') {
    report.stepTerms = (report.stepTerms || []).filter((t) => t.strong !== key);
  } else if (scope === 'crossReference') {
    report.crossReferences = (report.crossReferences || [])
      .map((xr) => (xr.sourceRef === field
        ? { ...xr, references: xr.references.filter((r) => r.ref !== key) }
        : xr))
      .filter((xr) => xr.references.length > 0);
  } else {
    const err = new Error('Unsupported item scope.');
    err.status = 400;
    throw err;
  }

  job.finalReport = report;
  job.chunks = chunks;
  if (getDatabaseHealth().connected && mongoose.isValidObjectId(job._id)) {
    await AnalysisJob.updateOne(
      { _id: job._id, workspaceKey },
      { $set: { finalReport: report, chunks } }
    );
  } else {
    memoryJobs.set(String(job._id), job);
  }
  return job;
}

