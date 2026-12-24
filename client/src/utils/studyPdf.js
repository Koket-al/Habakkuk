import { jsPDF } from 'jspdf';

const BACKUP_MARKER_PREFIX = '%HABAKKUK_BACKUP_V1:';
const BACKUP_MARKER_RE = /%HABAKKUK_BACKUP_V1:([A-Za-z0-9+/=]+)/;

const SKIP_REPORT_KEYS = new Set([
  '_id',
  '__v',
  'workspaceKey',
  'raw',
  'schemaVersion',
  'linkVerified',
  'displayId',
  'fallbackUsed',
  'modelUsed',
  'stepWords',
  'allWords',
  'stopWordsExcluded',
  'stopWordCount',
  'chunks'
]);

const FIELD_LABELS = {
  authorAndAuthorship: 'Author & Authorship',
  dateAndHistoricalPeriod: 'Date & Historical Period',
  originalAudience: 'Original Audience',
  purpose: 'Purpose',
  historicalCircumstances: 'Historical Circumstances',
  geography: 'Geography',
  culture: 'Culture',
  religiousEnvironment: 'Religious Environment',
  politicalEnvironment: 'Political Environment',
  importantHistoricalEvents: 'Important Historical Events',
  mainThemes: 'Main Themes',
  literaryGenreAndStructure: 'Literary Genre & Structure',
  outline: 'Book Outline',
  importantPeopleAndPlaces: 'Important People & Places',
  connectionsWithOtherBooks: 'Connections With Other Books',
  otherRelevantBackground: 'Other Background Notes',
  observation: 'Observation',
  observations: 'Observations',
  interpretation: 'Interpretation',
  application: 'Application',
  additionalDiscoveries: 'Additional Discoveries',
  crossReferences: 'Cross-References',
  wordStudies: 'Word Studies',
  sources: 'Sources',
  textAnalysis: 'Text & Word Patterns',
  repeatedWords: 'Repeated Words',
  repeatedPhrases: 'Repeated Phrases',
  relatedForms: 'Related Word Forms',
  synthesis: 'Overall Summary',
  directAnswer: 'Answer',
  scriptureContext: 'Scriptural Context',
  historicalOrLanguageNotes: 'Historical & Language Notes',
  genuineDisagreements: 'Scholarly Perspectives'
};

function uint8ToBase64(bytes) {
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}

function base64ToUint8(base64) {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

function toPdfSafeText(value) {
  if (value === null || value === undefined) return '';
  return String(value)
    .normalize('NFC')
    .replace(/\r\n?/g, '\n')
    .replace(/[\u2014\u2015]/g, '--')
    .replace(/[\u2012\u2013]/g, '-')
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201c\u201d]/g, '"')
    .replace(/\u2026/g, '...')
    .replace(/\u2022/g, '-')
    .replace(/\u00a0/g, ' ')
    // Helvetica standard PDF fonts support printable ASCII and Latin-1 only;
    // original Unicode scripts remain lossless in the embedded restore data.
    .replace(/[^\x09\x0a\x20-\x7e\xa0-\xff]/g, '')
    .replace(/[ \t]{2,}/g, ' ')
    .trim();
}

function humanizeKey(key) {
  if (FIELD_LABELS[key]) return FIELD_LABELS[key];
  return String(key || '')
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .replace(/[_-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/^\w/, (c) => c.toUpperCase());
}

function pluralize(count, singular, plural = `${singular}s`) {
  return `${count} ${count === 1 ? singular : plural}`;
}

function formatReadableDate(isoValue) {
  if (!isoValue) return '';
  const date = new Date(isoValue);
  if (Number.isNaN(date.getTime())) return String(isoValue);
  return date.toLocaleString('en-US', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit'
  });
}

function createPdfWriter() {
  const doc = new jsPDF({ unit: 'pt', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const marginX = 46;
  const topY = 50;
  const bottomY = pageHeight - 54;
  const contentWidth = pageWidth - marginX * 2;
  let y = topY;

  function ensureSpace(heightNeeded) {
    if (y + heightNeeded > bottomY) {
      doc.addPage();
      y = topY;
    }
  }

  function addGap(points = 8) {
    y += points;
  }

  function drawDivider(color = [212, 204, 186]) {
    ensureSpace(12);
    doc.setDrawColor(color[0], color[1], color[2]);
    doc.setLineWidth(0.75);
    doc.line(marginX, y, pageWidth - marginX, y);
    y += 10;
  }

  function writeLines(text, options = {}) {
    const safe = toPdfSafeText(text);
    if (!safe) return;

    const {
      indent = 0,
      fontSize = 10,
      fontStyle = 'normal',
      color = [30, 30, 30],
      lineHeight = fontSize * 1.42,
      spacingAfter = 4
    } = options;

    doc.setFont('helvetica', fontStyle);
    doc.setFontSize(fontSize);
    doc.setTextColor(color[0], color[1], color[2]);

    const maxLineWidth = Math.max(contentWidth - indent, 120);
    const paragraphs = safe.split('\n');

    for (const para of paragraphs) {
      const trimmed = para.trim();
      if (!trimmed) {
        y += lineHeight * 0.55;
        continue;
      }
      const wrapped = doc.splitTextToSize(trimmed, maxLineWidth);
      for (const line of wrapped) {
        ensureSpace(lineHeight + 2);
        doc.text(line, marginX + indent, y);
        y += lineHeight;
      }
    }
    y += spacingAfter;
  }

  function writeSectionBanner(title, subtitle = '') {
    if (y > topY + 16) {
      y += 10;
    }
    ensureSpace(44);
    y += 6;
    doc.setFillColor(38, 57, 1); // #263901 olive accent
    doc.rect(marginX, y - 13, 4, 18, 'F');
    writeLines(title, {
      indent: 12,
      fontSize: 13.5,
      fontStyle: 'bold',
      color: [38, 57, 1],
      spacingAfter: subtitle ? 2 : 6
    });
    if (subtitle) {
      writeLines(subtitle, {
        indent: 12,
        fontSize: 9.2,
        color: [95, 95, 95],
        spacingAfter: 6
      });
    }
    drawDivider([180, 185, 168]);
  }

  function writeSubheading(title, badge = '') {
    ensureSpace(26);
    const label = badge ? `${title}  (${badge})` : title;
    writeLines(label, {
      fontSize: 11.2,
      fontStyle: 'bold',
      color: [140, 22, 16], // crimson accent
      spacingAfter: 3
    });
  }

  function writeStructuredValue(value, indent = 0, depth = 0) {
    if (value === null || value === undefined || depth > 5) return;

    if (typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean') {
      const text = toPdfSafeText(value);
      if (text) {
        writeLines(text, { indent, fontSize: 9.8, spacingAfter: 3 });
      }
      return;
    }

    if (Array.isArray(value)) {
      if (value.length === 0) return;
      for (const item of value) {
        if (item === null || item === undefined) continue;
        if (typeof item === 'string' || typeof item === 'number') {
          const text = toPdfSafeText(item);
          if (text) {
            writeLines(`- ${text}`, { indent: indent + 6, fontSize: 9.6, spacingAfter: 2 });
          }
          continue;
        }
        if (typeof item === 'object') {
          // Format common scholarly list items cleanly (points, word studies, sources, counts)
          if (item.point) {
            const meta = [item.basis, Array.isArray(item.references) ? item.references.join(', ') : item.reference]
              .filter(Boolean)
              .join(' | ');
            const line = meta ? `- [${meta}] ${item.point}` : `- ${item.point}`;
            writeLines(line, { indent: indent + 6, fontSize: 9.6, spacingAfter: 3 });
            continue;
          }
          if (item.word && item.count !== undefined) {
            const locs = Array.isArray(item.locations) ? ` (${item.locations.slice(0, 12).join(', ')})` : '';
            writeLines(`- "${item.word}": ${item.count}x${locs}`, {
              indent: indent + 6,
              fontSize: 9.4,
              spacingAfter: 2
            });
            continue;
          }
          if (item.phrase && item.count !== undefined) {
            writeLines(`- "${item.phrase}": ${item.count}x`, {
              indent: indent + 6,
              fontSize: 9.4,
              spacingAfter: 2
            });
            continue;
          }
          if (item.title && item.url) {
            const inst = item.institution ? ` (${item.institution})` : '';
            writeLines(`- ${item.title}${inst}\n  ${item.url}`, {
              indent: indent + 6,
              fontSize: 9.2,
              color: [55, 65, 81],
              spacingAfter: 3
            });
            if (item.excerpt) {
              writeLines(`"${item.excerpt}"`, {
                indent: indent + 16,
                fontSize: 8.8,
                color: [90, 90, 90],
                spacingAfter: 4
              });
            }
            continue;
          }
          if (item.transliteration || item.gloss || item.strongs) {
            const parts = [
              item.transliteration || item.englishWord || item.word,
              item.strongs ? `(${item.strongs})` : '',
              item.gloss ? `-- ${item.gloss}` : '',
              item.parsing ? `[${item.parsing}]` : ''
            ].filter(Boolean);
            if (parts.length > 0) {
              writeLines(`- ${parts.join(' ')}`, {
                indent: indent + 6,
                fontSize: 9.5,
                fontStyle: 'bold',
                spacingAfter: 2
              });
            }
            if (item.meaningInContext || item.explanation) {
              writeLines(item.meaningInContext || item.explanation, {
                indent: indent + 16,
                fontSize: 9.4,
                spacingAfter: 4
              });
            }
            continue;
          }
          writeStructuredValue(item, indent + 6, depth + 1);
          addGap(3);
        }
      }
      return;
    }

    if (typeof value === 'object') {
      for (const [key, val] of Object.entries(value)) {
        if (SKIP_REPORT_KEYS.has(key) || val === null || val === undefined) continue;
        if (Array.isArray(val) && val.length === 0) continue;
        if (typeof val === 'string' && !val.trim()) continue;

        if (typeof val === 'string' || typeof val === 'number') {
          const text = toPdfSafeText(val);
          if (!text) continue;
          if (text.length < 75 && !text.includes('\n')) {
            writeLines(`${humanizeKey(key)}: ${text}`, {
              indent,
              fontSize: 9.6,
              spacingAfter: 3
            });
          } else {
            writeLines(humanizeKey(key), {
              indent,
              fontSize: 9.8,
              fontStyle: 'bold',
              color: [50, 50, 50],
              spacingAfter: 2
            });
            writeLines(text, {
              indent: indent + 8,
              fontSize: 9.6,
              spacingAfter: 4
            });
          }
        } else {
          writeLines(humanizeKey(key), {
            indent,
            fontSize: 10,
            fontStyle: 'bold',
            color: [45, 58, 22],
            spacingAfter: 2
          });
          writeStructuredValue(val, indent + 8, depth + 1);
        }
      }
    }
  }

  return {
    doc,
    pageWidth,
    pageHeight,
    marginX,
    writeLines,
    writeSectionBanner,
    writeSubheading,
    writeStructuredValue,
    drawDivider,
    addGap
  };
}

export function buildStudyBackupPdfBytes(bundle) {
  const data = bundle?.data || {};
  const notes = Array.isArray(data.notes) ? data.notes : [];
  const backgrounds = Array.isArray(data.backgrounds) ? data.backgrounds : [];
  const analyses = Array.isArray(data.analyses) ? data.analyses : [];
  const qaSessions = Array.isArray(data.qaSessions) ? data.qaSessions : [];
  const discoveries = Array.isArray(data.discoveries) ? data.discoveries : [];
  const unresolvedQuestions = Array.isArray(data.unresolvedQuestions) ? data.unresolvedQuestions : [];
  const completedPassages = Array.isArray(data.completedPassages) ? data.completedPassages : [];
  const studyingBooks = Array.isArray(data.studyingBooks) ? data.studyingBooks : [];

  const bookNameById = new Map();
  for (const bg of backgrounds) {
    if (bg.bookId && bg.bookName) {
      bookNameById.set(String(bg.bookId).toUpperCase(), bg.bookName);
    }
  }
  const formatBook = (id) => bookNameById.get(String(id || '').toUpperCase()) || String(id || '').toUpperCase();

  const w = createPdfWriter();

  // Header
  w.writeLines('HABAKKUK', {
    fontSize: 20,
    fontStyle: 'bold',
    color: [38, 57, 1],
    spacingAfter: 2
  });
  w.writeLines('Personal Bible Study Record & Backup', {
    fontSize: 12,
    fontStyle: 'bold',
    color: [140, 22, 16],
    spacingAfter: 6
  });
  w.writeLines(`Downloaded: ${formatReadableDate(bundle?.exportedAt || new Date().toISOString())}`, {
    fontSize: 9.5,
    color: [90, 90, 90],
    spacingAfter: 2
  });
  w.writeLines(
    `Summary: ${pluralize(notes.length, 'study note')}, ${pluralize(backgrounds.length, 'book introduction')}, ${pluralize(analyses.length, 'study report')}, ${pluralize(qaSessions.length, 'Q&A conversation')}, ${pluralize(discoveries.length, 'discovery note')}.`,
    {
      fontSize: 9.5,
      color: [60, 60, 60],
      spacingAfter: 8
    }
  );
  w.drawDivider([38, 57, 1]);

  if (studyingBooks.length > 0 || completedPassages.length > 0) {
    w.writeSectionBanner('Study Progress');
    if (studyingBooks.length > 0) {
      w.writeLines(`Books in Your Studying Space: ${studyingBooks.map(formatBook).join(', ')}`, {
        fontSize: 10,
        spacingAfter: 4
      });
    }
    if (completedPassages.length > 0) {
      w.writeLines(
        `Completed Passages (${completedPassages.length}): ${completedPassages
          .map((p) => p.normalizedRef || p.referenceKey)
          .filter(Boolean)
          .join(', ')}`,
        { fontSize: 10, spacingAfter: 4 }
      );
    }
  }

  if (notes.length > 0) {
    w.writeSectionBanner('Personal Study Notes', pluralize(notes.length, 'passage'));
    for (const note of notes) {
      w.writeSubheading(
        note.normalizedRef || note.referenceKey || formatBook(note.bookId),
        note.status === 'completed' ? 'Completed' : 'In Progress'
      );
      if (note.userObservations?.trim()) {
        w.writeLines('My Observations', { indent: 6, fontSize: 9.8, fontStyle: 'bold', spacingAfter: 2 });
        w.writeLines(note.userObservations, { indent: 12, fontSize: 9.8, spacingAfter: 4 });
      }
      if (note.userInterpretation?.trim()) {
        w.writeLines('My Interpretation', { indent: 6, fontSize: 9.8, fontStyle: 'bold', spacingAfter: 2 });
        w.writeLines(note.userInterpretation, { indent: 12, fontSize: 9.8, spacingAfter: 4 });
      }
      if (note.userApplication?.trim()) {
        w.writeLines('My Application', { indent: 6, fontSize: 9.8, fontStyle: 'bold', spacingAfter: 2 });
        w.writeLines(note.userApplication, { indent: 12, fontSize: 9.8, spacingAfter: 4 });
      }
      if (note.userNotes?.trim()) {
        w.writeLines('Additional Notes', { indent: 6, fontSize: 9.8, fontStyle: 'bold', spacingAfter: 2 });
        w.writeLines(note.userNotes, { indent: 12, fontSize: 9.8, spacingAfter: 4 });
      }
      w.addGap(6);
    }
  }

  if (discoveries.length > 0 || unresolvedQuestions.length > 0) {
    w.writeSectionBanner('Discoveries & Open Questions');
    if (discoveries.length > 0) {
      w.writeSubheading(`Personal Discoveries (${discoveries.length})`);
      for (const d of discoveries) {
        const refLabel = d.ref || (d.bookId ? formatBook(d.bookId) : 'General');
        w.writeLines(`- [${refLabel}] ${d.note || ''}`, { indent: 8, fontSize: 9.8, spacingAfter: 3 });
      }
      w.addGap(4);
    }
    if (unresolvedQuestions.length > 0) {
      w.writeSubheading(`Questions List (${unresolvedQuestions.length})`);
      for (const q of unresolvedQuestions) {
        const status = q.resolved ? 'Answered' : 'Open';
        const refLabel = q.ref || (q.bookId ? formatBook(q.bookId) : 'General');
        w.writeLines(`- [${status} | ${refLabel}] ${q.question || ''}`, {
          indent: 8,
          fontSize: 9.8,
          spacingAfter: 3
        });
      }
      w.addGap(4);
    }
  }

  if (backgrounds.length > 0) {
    w.writeSectionBanner('Book Introductions', pluralize(backgrounds.length, 'book'));
    for (const bg of backgrounds) {
      w.writeSubheading(bg.bookName || formatBook(bg.bookId));
      w.writeStructuredValue(bg.report || {}, 6);
      if (Array.isArray(bg.sources) && bg.sources.length > 0) {
        w.writeLines('Sources', { indent: 6, fontSize: 9.8, fontStyle: 'bold', spacingAfter: 2 });
        w.writeStructuredValue(bg.sources, 8);
      }
      w.addGap(8);
    }
  }

  if (analyses.length > 0) {
    w.writeSectionBanner('Saved Study Reports (IBS)', pluralize(analyses.length, 'report'));
    for (const analysis of analyses) {
      w.writeSubheading(
        analysis.normalizedRef || analysis.referenceInput || 'Passage Study',
        analysis.status === 'completed' ? `${analysis.verseCount || 0} verses` : analysis.status
      );
      if (analysis.finalReport) {
        w.writeStructuredValue(analysis.finalReport, 6);
      } else if (analysis.synthesis) {
        w.writeStructuredValue(analysis.synthesis, 6);
      } else if (Array.isArray(analysis.chunks) && analysis.chunks.length > 0) {
        w.writeStructuredValue(analysis.chunks, 6);
      }
      w.addGap(8);
    }
  }

  if (qaSessions.length > 0) {
    w.writeSectionBanner('Questions & Answers History', pluralize(qaSessions.length, 'conversation'));
    for (const session of qaSessions) {
      const bookLabel = session.bookId ? formatBook(session.bookId) : '';
      w.writeSubheading(session.title || 'Bible Q&A', bookLabel);
      const msgs = Array.isArray(session.messages) ? session.messages : [];
      for (const msg of msgs) {
        const speaker = msg.role === 'user' ? 'Question' : 'Answer';
        w.writeLines(`${speaker}:`, { indent: 6, fontSize: 9.8, fontStyle: 'bold', spacingAfter: 2 });
        w.writeLines(msg.content || '', { indent: 12, fontSize: 9.6, spacingAfter: 4 });
        if (Array.isArray(msg.sources) && msg.sources.length > 0) {
          w.writeStructuredValue(msg.sources, 12);
        }
      }
      w.addGap(8);
    }
  }

  if (
    notes.length === 0 &&
    backgrounds.length === 0 &&
    analyses.length === 0 &&
    qaSessions.length === 0 &&
    discoveries.length === 0 &&
    unresolvedQuestions.length === 0
  ) {
    w.writeLines('No saved study entries were in this study space yet when this file was downloaded.', {
      fontSize: 10.5,
      color: [90, 90, 90],
      spacingAfter: 10
    });
  }

  w.addGap(10);
  w.drawDivider([200, 195, 180]);
  w.writeLines(
    'Keep this PDF to read or print anytime. You can also upload this exact PDF back into Habakkuk under "Restore from File" to bring back all your saved studies.',
    { fontSize: 8.8, color: [100, 100, 100], spacingAfter: 4 }
  );

  // Add clean footer on every page
  const totalPages = w.doc.getNumberOfPages();
  for (let pageNum = 1; pageNum <= totalPages; pageNum += 1) {
    w.doc.setPage(pageNum);
    w.doc.setFont('helvetica', 'normal');
    w.doc.setFontSize(8.5);
    w.doc.setTextColor(120, 120, 120);
    w.doc.text(`Habakkuk Bible Study  |  Page ${pageNum} of ${totalPages}`, w.marginX, w.pageHeight - 26);
  }

  // Embed full UTF-8 backup payload as a proper PDF indirect stream object so
  // xref byte offsets and %%EOF remain valid in every PDF viewer.
  const utf8Json = new TextEncoder().encode(JSON.stringify(bundle));
  const payloadLine = `${BACKUP_MARKER_PREFIX}${uint8ToBase64(utf8Json)}`;

  w.doc.internal.events.subscribe('postPutResources', () => {
    w.doc.internal.newObject();
    w.doc.internal.write(`<< /Length ${payloadLine.length} >>`);
    w.doc.internal.write('stream');
    w.doc.internal.write(payloadLine);
    w.doc.internal.write('endstream');
    w.doc.internal.write('endobj');
  });

  return new Uint8Array(w.doc.output('arraybuffer'));
}

export function buildStudyBackupPdfBlob(bundle) {
  const bytes = buildStudyBackupPdfBytes(bundle);
  return new Blob([bytes], { type: 'application/pdf' });
}

export function extractBackupFromArrayBuffer(arrayBuffer, fileName = '') {
  const bytes = arrayBuffer instanceof Uint8Array ? arrayBuffer : new Uint8Array(arrayBuffer);
  const header = new TextDecoder('latin1').decode(bytes.subarray(0, 8));
  const looksLikePdf = header.startsWith('%PDF-') || String(fileName).toLowerCase().endsWith('.pdf');

  if (looksLikePdf) {
    const rawLatin1 = new TextDecoder('latin1').decode(bytes);
    const match = BACKUP_MARKER_RE.exec(rawLatin1);
    if (!match) {
      throw new Error(
        'This PDF does not contain saved Habakkuk restore data. Please upload a study PDF or backup file downloaded from Habakkuk.'
      );
    }
    try {
      const jsonBytes = base64ToUint8(match[1]);
      const jsonText = new TextDecoder('utf-8').decode(jsonBytes);
      return JSON.parse(jsonText);
    } catch {
      throw new Error(
        'Could not read the saved study backup inside this PDF. The file may have been altered or re-saved by another PDF program.'
      );
    }
  }

  try {
    const text = new TextDecoder('utf-8').decode(bytes);
    return JSON.parse(text);
  } catch {
    throw new Error(
      'Could not read this file. Please choose a study PDF or backup file downloaded from Habakkuk.'
    );
  }
}

export async function extractBackupFromUploadedFile(file) {
  if (!file) {
    throw new Error('Please choose a study PDF or backup file.');
  }
  const buffer = await file.arrayBuffer();
  return extractBackupFromArrayBuffer(buffer, file.name);
}
