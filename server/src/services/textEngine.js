/**
 * Deterministic KJV Text-Analysis Engine (Section 7).
 * All counts, locations, phrases, and related-form groupings are computed in code—never by AI.
 */

export const COMMON_STOPWORDS = new Set([
  'the', 'and', 'of', 'to', 'in', 'that', 'is', 'was', 'for', 'it', 'with', 'as', 'his', 'he',
  'be', 'not', 'by', 'are', 'this', 'which', 'or', 'from', 'but', 'they', 'their', 'have', 'had',
  'has', 'hath', 'were', 'been', 'an', 'a', 'at', 'on', 'all', 'we', 'you', 'ye', 'your', 'our',
  'us', 'me', 'my', 'mine', 'thee', 'thou', 'thy', 'thine', 'him', 'her', 'hers', 'them', 'who',
  'whom', 'whose', 'what', 'when', 'where', 'if', 'so', 'no', 'nor', 'than', 'then', 'unto',
  'upon', 'into', 'out', 'up', 'down', 'shall', 'should', 'will', 'would', 'may', 'might', 'can',
  'could', 'do', 'did', 'doth', 'also', 'even', 'there', 'here', 'now', 'such', 'any', 'more',
  'yet', 'own', 'other', 'neither', 'either', 'both', 'because', 'therefore', 'though', 'although'
]);

const IRREGULAR_FAMILIES = {
  am: 'be', is: 'be', are: 'be', was: 'be', were: 'be', be: 'be', been: 'be', being: 'be', art: 'be', wert: 'be',
  have: 'have', hath: 'have', hast: 'have', had: 'have', hadst: 'have', having: 'have', has: 'have',
  do: 'do', doth: 'do', doest: 'do', dost: 'do', did: 'do', didst: 'do', done: 'do', doing: 'do',
  say: 'say', saith: 'say', sayest: 'say', said: 'say', saidst: 'say', saying: 'say', says: 'say',
  go: 'go', goeth: 'go', goest: 'go', went: 'go', gone: 'go', going: 'go', goes: 'go',
  come: 'come', cometh: 'come', comest: 'come', came: 'come', coming: 'come', comes: 'come',
  give: 'give', giveth: 'give', givest: 'give', gave: 'give', given: 'give', giving: 'give', gives: 'give',
  take: 'take', taketh: 'take', takest: 'take', took: 'take', taken: 'take', taking: 'take', takes: 'take',
  know: 'know', knoweth: 'know', knowest: 'know', knew: 'know', known: 'know', knowing: 'know', knows: 'know', knowledge: 'know',
  see: 'see', seeth: 'see', seest: 'see', saw: 'see', seen: 'see', seeing: 'see', sees: 'see',
  speak: 'speak', speaketh: 'speak', speakest: 'speak', spake: 'speak', spoke: 'speak', spoken: 'speak', speaking: 'speak',
  write: 'write', writeth: 'write', wrote: 'write', written: 'write', writing: 'write',
  believe: 'believe', believeth: 'believe', believed: 'believe', believing: 'believe', believes: 'believe', belief: 'believe', unbelief: 'believe',
  curse: 'curse', cursed: 'curse', curseth: 'curse', accursed: 'curse', curses: 'curse',
  faith: 'faith', faithful: 'faith', faithfully: 'faith', faithfulness: 'faith', faithless: 'faith',
  grace: 'grace', gracious: 'grace', graciously: 'grace',
  justify: 'justify', justifieth: 'justify', justified: 'justify', justifying: 'justify', justification: 'justify', just: 'justify',
  righteous: 'righteous', righteously: 'righteous', righteousness: 'righteous', unrighteous: 'righteous', unrighteousness: 'righteous',
  glory: 'glory', glorify: 'glory', glorified: 'glory', glorifieth: 'glory', glorious: 'glory',
  apostle: 'apostle', apostles: 'apostle', apostleship: 'apostle',
  preach: 'preach', preached: 'preach', preacheth: 'preach', preaching: 'preach', preacher: 'preach',
  brother: 'brother', brethren: 'brother', brothers: 'brother',
  man: 'man', men: 'man',
  woman: 'woman', women: 'woman',
  child: 'child', children: 'child',
  live: 'live', liveth: 'live', lived: 'live', living: 'live', life: 'live', lives: 'live',
  die: 'die', dieth: 'die', died: 'die', dying: 'die', death: 'die', dead: 'die',
  save: 'save', saveth: 'save', saved: 'save', saving: 'save', salvation: 'save', saviour: 'save',
  sin: 'sin', sins: 'sin', sinned: 'sin', sinneth: 'sin', sinning: 'sin', sinner: 'sin', sinners: 'sin', sinful: 'sin',
  love: 'love', loveth: 'love', loved: 'love', loving: 'love', loves: 'love',
  serve: 'serve', serveth: 'serve', served: 'serve', serving: 'serve', servant: 'serve', servants: 'serve', service: 'serve',
  call: 'call', calleth: 'call', called: 'call', calling: 'call', calls: 'call',
  receive: 'receive', receiveth: 'receive', received: 'receive', receiving: 'receive',
  send: 'send', sendeth: 'send', sent: 'send', sending: 'send',
  hear: 'hear', heareth: 'hear', heard: 'hear', hearing: 'hear',
  keep: 'keep', keepeth: 'keep', kept: 'keep', keeping: 'keep',
  teach: 'teach', teacheth: 'teach', taught: 'teach', teaching: 'teach', teacher: 'teach',
  seek: 'seek', seeketh: 'seek', sought: 'seek', seeking: 'seek',
  bring: 'bring', bringeth: 'bring', brought: 'bring', bringing: 'bring',
  make: 'make', maketh: 'make', made: 'make', making: 'make',
  find: 'find', findeth: 'find', found: 'find', finding: 'find',
  stand: 'stand', standeth: 'stand', stood: 'stand', standing: 'stand',
  walk: 'walk', walketh: 'walk', walked: 'walk', walking: 'walk', walks: 'walk',
  work: 'work', worketh: 'work', wrought: 'work', worked: 'work', working: 'work', works: 'work'
};

/**
 * Normalize a single surface token while preserving exact KJV divine-name LORD / GOD distinction.
 */
export function normalizeToken(raw) {
  const cleaned = raw
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/^[^A-Za-z0-9']+|[^A-Za-z0-9']+$/g, '');
  if (!cleaned) return '';

  // Keep divine names LORD and GOD (and possessives) distinct from Lord and God
  if (cleaned === 'LORD' || cleaned === 'GOD') {
    return cleaned;
  }
  if (cleaned === "LORD's" || cleaned === "GOD's") {
    return cleaned;
  }
  return cleaned.toLowerCase();
}

export function getLexicalFamily(normToken) {
  if (normToken === 'LORD' || normToken === "LORD's") return 'LORD (YHWH)';
  if (normToken === 'GOD' || normToken === "GOD's") return 'GOD (YHWH)';
  const lower = normToken.toLowerCase().replace(/'s$/, '');
  if (IRREGULAR_FAMILIES[lower]) return IRREGULAR_FAMILIES[lower];

  // Conservative regular KJV inflection stripping for grouping related forms
  if (lower.length > 4) {
    if (lower.endsWith('ieth')) return `${lower.slice(0, -4)}y`;
    if (lower.endsWith('eth') && lower.length > 5) return lower.slice(0, -3);
    if (lower.endsWith('est') && lower.length > 5) return lower.slice(0, -3);
    if (lower.endsWith('ing') && lower.length > 5) return lower.slice(0, -3);
    if (lower.endsWith('ied') && lower.length > 4) return `${lower.slice(0, -3)}y`;
    if (lower.endsWith('ed') && lower.length > 4) return lower.slice(0, -2);
    if (lower.endsWith('ies') && lower.length > 4) return `${lower.slice(0, -3)}y`;
    if (lower.endsWith('es') && lower.length > 4) return lower.slice(0, -2);
    if (lower.endsWith('s') && !lower.endsWith('ss') && lower.length > 3) return lower.slice(0, -1);
  }
  return lower;
}

/**
 * Split a verse into sentence chunks on . ? ! (phrases never cross . ? !).
 * Returns array of token arrays with verse metadata.
 */
function tokenizeVerseIntoClauses(verseObj) {
  // Split only on sentence-ending punctuation (. ? !) while keeping tokens clean
  const rawClauses = verseObj.text.split(/[.?!]+/);
  const clauses = [];
  for (const rawClause of rawClauses) {
    const rawWords = rawClause.trim().split(/\s+/).filter(Boolean);
    const tokens = [];
    for (const rw of rawWords) {
      const tok = normalizeToken(rw);
      if (tok) tokens.push(tok);
    }
    if (tokens.length > 0) {
      clauses.push(tokens);
    }
  }
  return clauses;
}

function findRepeatedPhrases(verses) {
  // Flatten clauses as discrete non-overlapping segments (never crossing verse sentence boundaries . ? !)
  const clauseRecords = [];
  for (const v of verses) {
    const clauses = tokenizeVerseIntoClauses(v);
    for (const tokens of clauses) {
      clauseRecords.push({
        ref: v.ref,
        key: v.key,
        tokens
      });
    }
  }

  // Collect repeated n-grams from length 2 up to max clause length (until no repeats found)
  const maxClauseLen = clauseRecords.reduce((m, c) => Math.max(m, c.tokens.length), 0);
  const candidates = []; // { phrase, length, count, occurrences: [{ clauseIdx, start, end, ref, key }] }

  for (let len = 2; len <= Math.min(maxClauseLen, 20); len += 1) {
    const map = new Map();
    for (let cIdx = 0; cIdx < clauseRecords.length; cIdx += 1) {
      const { tokens, ref, key } = clauseRecords[cIdx];
      if (tokens.length < len) continue;
      for (let start = 0; start <= tokens.length - len; start += 1) {
        const phrase = tokens.slice(start, start + len).join(' ');
        let entry = map.get(phrase);
        if (!entry) {
          entry = { phrase, length: len, occurrences: [] };
          map.set(phrase, entry);
        }
        entry.occurrences.push({
          clauseIdx: cIdx,
          start,
          end: start + len - 1,
          ref,
          key
        });
      }
    }

    let foundAtLength = 0;
    for (const entry of map.values()) {
      if (entry.occurrences.length >= 2) {
        candidates.push({
          ...entry,
          count: entry.occurrences.length
        });
        foundAtLength += 1;
      }
    }
    if (foundAtLength === 0) break;
  }

  // Keep longest / maximal repeated phrases:
  // A candidate C is subsumed if every single occurrence of C falls inside an occurrence of a longer repeated candidate L
  candidates.sort((a, b) => b.length - a.length || b.count - a.count);
  const maximal = [];

  for (const cand of candidates) {
    const allCovered = cand.occurrences.every((occ) =>
      maximal.some(
        (longer) =>
          longer.length > cand.length &&
          longer.occurrences.some(
            (lOcc) =>
              lOcc.clauseIdx === occ.clauseIdx &&
              lOcc.start <= occ.start &&
              lOcc.end >= occ.end
          )
      )
    );
    if (!allCovered) {
      maximal.push(cand);
    }
  }

  // Format neatly and sort by length & count relevance
  return maximal
    .map((m) => {
      const locMap = new Map();
      for (const occ of m.occurrences) {
        locMap.set(occ.key, {
          ref: occ.ref,
          key: occ.key,
          count: (locMap.get(occ.key)?.count || 0) + 1
        });
      }
      return {
        phrase: m.phrase,
        wordCount: m.length,
        count: m.count,
        locations: Array.from(locMap.values())
      };
    })
    .sort((a, b) => b.count - a.count || b.wordCount - a.wordCount || a.phrase.localeCompare(b.phrase));
}

function analyzeSubset(verses) {
  const wordMap = new Map();
  let totalWords = 0;

  for (const v of verses) {
    const clauses = tokenizeVerseIntoClauses(v);
    for (const tokens of clauses) {
      for (const tok of tokens) {
        totalWords += 1;
        let entry = wordMap.get(tok);
        if (!entry) {
          entry = {
            word: tok,
            count: 0,
            isCommonWord: COMMON_STOPWORDS.has(tok.toLowerCase()),
            locationsMap: new Map()
          };
          wordMap.set(tok, entry);
        }
        entry.count += 1;
        const prevLoc = entry.locationsMap.get(v.key);
        entry.locationsMap.set(v.key, {
          ref: v.ref,
          key: v.key,
          count: (prevLoc?.count || 0) + 1
        });
      }
    }
  }

  const allWords = Array.from(wordMap.values())
    .map((e) => ({
      word: e.word,
      count: e.count,
      isCommonWord: e.isCommonWord,
      locations: Array.from(e.locationsMap.values())
    }))
    .sort((a, b) => b.count - a.count || a.word.localeCompare(b.word));

  const rankedKeywords = allWords.filter((w) => !w.isCommonWord);
  const filteredCommonWords = allWords.filter((w) => w.isCommonWord);

  // Build related-forms families (distinct surface forms sharing a morphological/lexical family)
  const familyMap = new Map();
  for (const w of allWords) {
    if (w.isCommonWord && !['hath', 'have', 'had', 'has'].includes(w.word)) {
      // Allow common function words out of content-word families except classic KJV pairs if multiple forms exist
      continue;
    }
    const family = getLexicalFamily(w.word);
    let fam = familyMap.get(family);
    if (!fam) {
      fam = { family, totalCount: 0, forms: [] };
      familyMap.set(family, fam);
    }
    fam.totalCount += w.count;
    fam.forms.push({
      word: w.word,
      count: w.count,
      locations: w.locations
    });
  }

  const relatedForms = Array.from(familyMap.values())
    .filter((f) => f.forms.length >= 2)
    .sort((a, b) => b.totalCount - a.totalCount || a.family.localeCompare(b.family));

  const repeatedPhrases = findRepeatedPhrases(verses);

  return {
    verseCount: verses.length,
    totalWords,
    uniqueWords: allWords.length,
    rankedKeywords,
    filteredCommonWords,
    allWords,
    repeatedPhrases,
    relatedForms
  };
}

/**
 * Analyze a full parsed KJV passage range plus optional per-chapter breakdown.
 */
export function analyzePassageText(verses) {
  const wholeRange = analyzeSubset(verses);

  // Group verses by (bookId, chapter) in original order for optional per-chapter view
  const chapterGroups = new Map();
  for (const v of verses) {
    const k = `${v.bookId}:${v.chapter}`;
    let g = chapterGroups.get(k);
    if (!g) {
      g = {
        bookId: v.bookId,
        bookName: v.bookName,
        chapter: v.chapter,
        label: `${v.bookName} ${v.chapter}`,
        verses: []
      };
      chapterGroups.set(k, g);
    }
    g.verses.push(v);
  }

  const perChapter = Array.from(chapterGroups.values()).map((g) => ({
    bookId: g.bookId,
    bookName: g.bookName,
    chapter: g.chapter,
    label: g.label,
    ...analyzeSubset(g.verses)
  }));

  return {
    rule: {
      caseFolding: 'Case-insensitive except divine names LORD and GOD are kept distinct from Lord and God.',
      phraseRule: 'Repeated phrases contain 2 or more words, do not cross sentence punctuation (. ? !), and show the longest maximal repeated form.',
      stopwordRule: 'Common English/KJV function words are separated from the ranked keyword list for clarity; all words and exact counts remain accessible in the full list and filtered common-words table.',
      excludedStopwordsSample: Array.from(COMMON_STOPWORDS).sort()
    },
    wholeRange,
    perChapter
  };
}

