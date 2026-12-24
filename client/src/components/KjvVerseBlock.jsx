import React, { useState } from 'react';
import { BookText, ChevronDown, ChevronUp } from 'lucide-react';

export default function KjvVerseBlock({ verses = [], normalizedRef = '' }) {
  const [showFootnotes, setShowFootnotes] = useState(false);

  if (!verses || verses.length === 0) {
    return null;
  }

  const allFootnotes = verses.flatMap((v) =>
    (v.footnotes || []).map((f) => ({ verseRef: v.ref, ref: f.ref, text: f.text }))
  );

  return (
    <div
      className="nb-card"
      style={{
        background: 'var(--surface-card)',
        borderLeft: '6px solid var(--orange-flame)',
        padding: '20px 22px'
      }}
    >
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: '12px',
          flexWrap: 'wrap',
          marginBottom: '14px',
          paddingBottom: '10px',
          borderBottom: '2px solid var(--ink-black)'
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
          <span className="nb-pill nb-pill-green">
            <BookText size={13} />
            Scripture · KJV 1769
          </span>
          {normalizedRef && (
            <strong style={{ fontSize: '1.05rem', color: 'var(--indigo-deep)' }}>
              {normalizedRef}
            </strong>
          )}
        </div>
        <span className="mono" style={{ fontSize: '0.78rem', fontWeight: 700 }}>
          {verses.length} {verses.length === 1 ? 'verse' : 'verses'} · Italics = translator-supplied
        </span>
      </div>

      <div style={{ fontSize: '1.03rem', lineHeight: 1.78, color: 'var(--ink-black)' }}>
        {verses.map((v, idx) => (
          <React.Fragment key={v.key || `${v.ref}-${idx}`}>
            {v.titlesBefore && v.titlesBefore.length > 0 && (
              <div
                style={{
                  margin: '12px 0 6px',
                  padding: '6px 10px',
                  background: 'var(--bg-sand)',
                  border: '1.5px solid var(--ink-black)',
                  fontStyle: 'italic',
                  fontWeight: 700,
                  fontSize: '0.92rem'
                }}
              >
                {v.titlesBefore.map((t, ti) => (
                  <div key={ti}>{t.text}</div>
                ))}
              </div>
            )}

            <div
              style={{
                marginTop: v.stanzaBreak ? '14px' : v.paragraphStart && idx > 0 ? '10px' : '4px',
                paddingLeft: v.poetry ? '14px' : 0,
                borderLeft: v.poetry ? '2px solid var(--bg-sand)' : 'none'
              }}
            >
              {v.paragraphStart && (
                <span
                  className="mono"
                  title="Paragraph break in 1769 KJV"
                  style={{
                    color: 'var(--purple-royal)',
                    fontWeight: 700,
                    marginRight: '6px'
                  }}
                >
                  ¶
                </span>
              )}
              <sup
                className="mono"
                style={{
                  fontWeight: 800,
                  color: 'var(--purple-royal)',
                  marginRight: '6px',
                  fontSize: '0.78rem'
                }}
              >
                {v.shortRef}
              </sup>
              <span>
                {(v.segments || [{ t: v.text }]).map((seg, si) => {
                  let node = seg.t;
                  if (seg.d) {
                    node = (
                      <span
                        key={si}
                        style={{
                          fontVariantCaps: 'small-caps',
                          fontWeight: 800,
                          letterSpacing: '0.02em'
                        }}
                      >
                        {seg.t}
                      </span>
                    );
                  } else if (seg.i) {
                    node = <em key={si}>{seg.t}</em>;
                  } else {
                    node = <React.Fragment key={si}>{seg.t}</React.Fragment>;
                  }
                  return node;
                })}
              </span>
            </div>
          </React.Fragment>
        ))}
      </div>

      {allFootnotes.length > 0 && (
        <div style={{ marginTop: '16px', paddingTop: '12px', borderTop: '1.5px dashed var(--ink-black)' }}>
          <button
            type="button"
            className="nb-btn nb-btn-sm nb-btn-sand"
            onClick={() => setShowFootnotes((s) => !s)}
          >
            {showFootnotes ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
            KJV Marginal Notes ({allFootnotes.length})
          </button>
          {showFootnotes && (
            <ul style={{ marginTop: '10px', paddingLeft: '18px', fontSize: '0.88rem' }}>
              {allFootnotes.map((fn, i) => (
                <li key={i} style={{ marginBottom: '4px' }}>
                  <strong className="mono">{fn.verseRef}:</strong> {fn.text}
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}

