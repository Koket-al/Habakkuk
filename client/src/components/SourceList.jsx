import React from 'react';
import { ExternalLink, AlertTriangle, CheckCircle2, HelpCircle } from 'lucide-react';

export default function SourceList({ sources = [], researchStatus = 'ok', researchReason = '' }) {
  return (
    <div className="nb-card" style={{ background: 'var(--surface-card)' }}>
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
          <span className="nb-pill nb-pill-purple">External Research Citations</span>
          <strong style={{ fontSize: '0.95rem', color: 'var(--indigo-deep)' }}>
            Supporting evidence only (Scripture remains primary authority)
          </strong>
        </div>
        <span className="mono" style={{ fontSize: '0.78rem', fontWeight: 700 }}>
          {sources.length} {sources.length === 1 ? 'source' : 'sources'}
        </span>
      </div>

      {researchStatus !== 'ok' && sources.length === 0 && (
        <div className="nb-alert nb-alert-info">
          <AlertTriangle size={18} />
          <div>
            <strong>External research unavailable.</strong>{' '}
            {researchReason || 'No trusted sources were retrieved for this request. Claims below rely strictly on Scripture and bundled datasets.'}
          </div>
        </div>
      )}

      {sources.length > 0 && (
        <div style={{ display: 'grid', gap: '12px' }}>
          {sources.map((src, idx) => {
            const idLabel = src.displayId || src.id || `S${idx + 1}`;
            return (
              <article
                key={src.url || idLabel}
                style={{
                  border: '2px solid var(--ink-black)',
                  background: 'var(--cream-warm)',
                  padding: '14px 16px'
                }}
              >
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: '10px',
                    flexWrap: 'wrap',
                    marginBottom: '8px'
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                    <span className="nb-pill nb-pill-deep">{idLabel}</span>
                    <span className="nb-pill">{src.institution || 'Trusted Domain'}</span>
                    {src.category && <span className="mono" style={{ fontSize: '0.75rem' }}>{src.category}</span>}
                  </div>
                  {src.linkVerified ? (
                    <span className="nb-pill nb-pill-green" style={{ boxShadow: 'none', fontSize: '0.7rem' }}>
                      <CheckCircle2 size={12} /> Link verified
                    </span>
                  ) : (
                    <span className="nb-pill" style={{ fontSize: '0.7rem' }}>
                      <HelpCircle size={12} /> Check link directly
                    </span>
                  )}
                </div>

                <h4 style={{ margin: '0 0 6px', fontSize: '1rem', fontWeight: 800 }}>
                  {/^https?:\/\//i.test(String(src.url || '')) ? (
                    <a
                      href={src.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      style={{
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: '6px',
                        flexWrap: 'wrap',
                        color: 'var(--purple-royal)',
                        textDecoration: 'underline'
                      }}
                    >
                      {src.title}
                      <ExternalLink size={14} />
                    </a>
                  ) : (
                    <span>{src.title}</span>
                  )}
                </h4>

                <p style={{ margin: '0 0 6px', fontSize: '0.9rem', lineHeight: 1.55 }}>
                  “{src.excerpt}”
                </p>

                <div className="mono" style={{ fontSize: '0.74rem', color: 'var(--indigo-deep)' }}>
                  {src.excerptNote || 'Retrieved excerpt via Tavily search.'}
                  {src.pageNumbers ? ` · Pages in excerpt: ${src.pageNumbers}` : ''}
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}

