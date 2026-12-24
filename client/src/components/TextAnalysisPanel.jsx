import React, { useState } from 'react';
import { BarChart3, Eye, EyeOff, Trash2 } from 'lucide-react';

export default function TextAnalysisPanel({ analysis, onDeleteItem, deletingKey }) {
  const [chapterIdx, setChapterIdx] = useState(-1); // -1 = whole range
  const [showCommonWords, setShowCommonWords] = useState(false);

  if (!analysis || !analysis.wholeRange) return null;

  const perChapter = analysis.perChapter || [];
  const active = chapterIdx >= 0 && perChapter[chapterIdx] ? perChapter[chapterIdx] : analysis.wholeRange;
  const wordList = showCommonWords ? active.allWords : active.rankedKeywords;

  return (
    <div className="nb-card" style={{ display: 'grid', gap: '16px' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '10px' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
          <span className="nb-pill nb-pill-deep">
            <BarChart3 size={13} /> Code Text Engine
          </span>
          <strong>
            {active.totalWords} total words · {active.uniqueWords} unique forms
          </strong>
        </div>

        {perChapter.length > 1 && (
          <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
            <button
              type="button"
              className={`nb-btn nb-btn-sm ${chapterIdx === -1 ? 'nb-btn-primary' : ''}`}
              onClick={() => setChapterIdx(-1)}
            >
              Whole Range
            </button>
            {perChapter.map((ch, idx) => (
              <button
                key={ch.label}
                type="button"
                className={`nb-btn nb-btn-sm ${chapterIdx === idx ? 'nb-btn-primary' : ''}`}
                onClick={() => setChapterIdx(idx)}
              >
                {ch.label}
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Explicit rule disclosure */}
      <div className="nb-alert nb-alert-info" style={{ fontSize: '0.84rem', padding: '10px 12px', display: 'grid', gap: '4px' }}>
        <div><strong>Counting Rules:</strong> {analysis.rule?.caseFolding}</div>
        <div>{analysis.rule?.phraseRule}</div>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '10px', flexWrap: 'wrap', marginTop: '4px' }}>
          <span>{analysis.rule?.stopwordRule}</span>
          <button
            type="button"
            className="nb-btn nb-btn-sm nb-btn-sand"
            onClick={() => setShowCommonWords((v) => !v)}
          >
            {showCommonWords ? <EyeOff size={13} /> : <Eye size={13} />}
            {showCommonWords ? 'Hide Common Words' : `Show All Words (+${active.filteredCommonWords?.length || 0} common)`}
          </button>
        </div>
      </div>

      {/* Repeated Phrases */}
      <div>
        <h4 style={{ margin: '0 0 8px', fontSize: '1rem', fontWeight: 800 }}>
          Repeated Phrases (Longest Form, ≥ 2 words)
        </h4>
        {active.repeatedPhrases?.length > 0 ? (
          <div style={{ display: 'grid', gap: '8px' }}>
            {active.repeatedPhrases.slice(0, 25).map((p) => (
              <div
                key={p.phrase}
                style={{
                  border: '1.5px solid var(--ink-black)',
                  background: 'var(--cream-warm)',
                  padding: '8px 12px',
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  gap: '12px',
                  flexWrap: 'wrap'
                }}
              >
                <div>
                  <strong>“{p.phrase}”</strong>{' '}
                  <span className="mono" style={{ fontSize: '0.78rem', color: 'var(--purple-royal)', fontWeight: 700 }}>
                    ({p.count}×)
                  </span>
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
                  <div className="mono" style={{ fontSize: '0.76rem' }}>
                    {p.locations.map((l) => `${l.ref}${l.count > 1 ? ` (${l.count}×)` : ''}`).join(' · ')}
                  </div>
                  {onDeleteItem && (
                    <button
                      type="button"
                      className="nb-btn nb-btn-sm"
                      style={{ padding: '4px 7px' }}
                      title={`Delete repeated phrase "${p.phrase}"`}
                      aria-label={`Delete repeated phrase ${p.phrase}`}
                      disabled={deletingKey === `repeatedPhrase:${chapterIdx}:${p.phrase}`}
                      onClick={() => onDeleteItem({ scope: 'repeatedPhrase', chapterIdx, key: p.phrase })}
                    >
                      <Trash2 size={12} />
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        ) : (
          <p style={{ margin: 0, fontSize: '0.88rem' }}>No repeated multi-word phrases in this selection.</p>
        )}
      </div>

      {/* Ranked Keywords / Unfiltered Word List */}
      <div>
        <h4 style={{ margin: '0 0 8px', fontSize: '1rem', fontWeight: 800 }}>
          {showCommonWords ? 'All Words (Unfiltered)' : 'Ranked Keywords (Exact Counts & Verse Locations)'}
        </h4>
        <div style={{ maxHeight: '290px', overflowY: 'auto', border: '2px solid var(--ink-black)', background: '#fff' }}>
          <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.86rem' }}>
            <thead>
              <tr style={{ background: 'var(--bg-sand)', borderBottom: '2px solid var(--ink-black)', textAlign: 'left' }}>
                <th style={{ padding: '7px 10px' }}>Word</th>
                <th style={{ padding: '7px 10px' }}>Count</th>
                <th style={{ padding: '7px 10px' }}>Locations</th>
                {onDeleteItem && <th style={{ padding: '7px 10px', textAlign: 'right' }}>Delete</th>}
              </tr>
            </thead>
            <tbody>
              {(wordList || []).slice(0, 80).map((w) => (
                <tr key={w.word} style={{ borderBottom: '1px solid #ddd' }}>
                  <td style={{ padding: '6px 10px', fontWeight: 700 }}>
                    {w.word}
                    {w.isCommonWord && (
                      <span className="mono" style={{ fontSize: '0.7rem', marginLeft: '6px', color: '#555' }}>
                        [common]
                      </span>
                    )}
                  </td>
                  <td className="mono" style={{ padding: '6px 10px', fontWeight: 700 }}>{w.count}</td>
                  <td className="mono" style={{ padding: '6px 10px', fontSize: '0.76rem' }}>
                    {w.locations.map((l) => `${l.ref}${l.count > 1 ? ` (${l.count})` : ''}`).join(', ')}
                  </td>
                  {onDeleteItem && (
                    <td style={{ padding: '4px 10px', textAlign: 'right' }}>
                      <button
                        type="button"
                        className="nb-btn nb-btn-sm"
                        style={{ padding: '3px 7px' }}
                        title={`Delete keyword "${w.word}"`}
                        aria-label={`Delete keyword ${w.word}`}
                        disabled={deletingKey === `rankedKeyword:${chapterIdx}:${w.word}`}
                        onClick={() => onDeleteItem({ scope: 'rankedKeyword', chapterIdx, key: w.word })}
                      >
                        <Trash2 size={12} />
                      </button>
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Related Word Families */}
      <div>
        <h4 style={{ margin: '0 0 8px', fontSize: '1rem', fontWeight: 800 }}>
          Related Word Forms (Listed Separately from Exact Repetitions)
        </h4>
        {active.relatedForms?.length > 0 ? (
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(250px, 1fr))', gap: '8px' }}>
            {active.relatedForms.slice(0, 24).map((fam) => (
              <div
                key={fam.family}
                style={{
                  border: '1.5px solid var(--ink-black)',
                  background: 'var(--cream-warm)',
                  padding: '8px 10px',
                  fontSize: '0.84rem'
                }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px' }}>
                  <div style={{ fontWeight: 800 }}>
                    {fam.family} <span className="mono">({fam.totalCount}×)</span>
                  </div>
                  {onDeleteItem && (
                    <button
                      type="button"
                      className="nb-btn nb-btn-sm"
                      style={{ padding: '3px 7px' }}
                      title={`Delete related forms "${fam.family}"`}
                      aria-label={`Delete related forms ${fam.family}`}
                      disabled={deletingKey === `relatedForm:${chapterIdx}:${fam.family}`}
                      onClick={() => onDeleteItem({ scope: 'relatedForm', chapterIdx, key: fam.family })}
                    >
                      <Trash2 size={12} />
                    </button>
                  )}
                </div>
                <div className="mono" style={{ fontSize: '0.76rem', color: 'var(--indigo-deep)', marginTop: '3px' }}>
                  {fam.forms.map((f) => `${f.word} (${f.count})`).join(' · ')}
                </div>
              </div>
            ))}
          </div>
        ) : (
          <p style={{ margin: 0, fontSize: '0.88rem' }}>No multi-form families detected in this range.</p>
        )}
      </div>
    </div>
  );
}

