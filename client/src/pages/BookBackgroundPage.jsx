import React, { useEffect, useState, useCallback } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft, BookOpen, Compass, Loader2, RefreshCw, Trash2 } from 'lucide-react';
import { useWorkspace } from '../context/WorkspaceContext.jsx';
import { apiRequest } from '../utils/api.js';
import SourceList from '../components/SourceList.jsx';
import SaveBookPrompt from '../components/SaveBookPrompt.jsx';

const SECTION_LABELS = [
  ['authorAndAuthorship', 'Author & Authorship'],
  ['dateAndHistoricalPeriod', 'Date & Historical Period'],
  ['originalAudience', 'Original Audience'],
  ['purpose', 'Purpose'],
  ['historicalCircumstances', 'Historical Circumstances'],
  ['geography', 'Geography'],
  ['culture', 'Culture'],
  ['religiousEnvironment', 'Religious Environment'],
  ['politicalEnvironment', 'Political Environment'],
  ['literaryGenreAndStructure', 'Literary Genre & Structure'],
  ['otherRelevantBackground', 'Other Relevant Background']
];

export default function BookBackgroundPage() {
  const { bookId } = useParams();
  const navigate = useNavigate();
  const { books, setWakingUp } = useWorkspace();
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [regenerating, setRegenerating] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [error, setError] = useState('');

  const bookInfo = books.find((b) => b.id === String(bookId).toUpperCase());

  const loadBackground = useCallback(async (forceRegenerate = false) => {
    if (!bookId) return;
    setError('');
    if (forceRegenerate) setRegenerating(true);
    else setLoading(true);

    try {
      if (!forceRegenerate) {
        try {
          const cached = await apiRequest(`/api/background/${bookId}`, {}, { onWakeup: setWakingUp });
          setData(cached);
          setLoading(false);
          return;
        } catch (err) {
          if (err.status !== 404) throw err;
        }
      }

      const generated = await apiRequest(
        '/api/background',
        {
          method: 'POST',
          body: JSON.stringify({ bookId, regenerate: forceRegenerate })
        },
        { onWakeup: setWakingUp }
      );
      setData(generated);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
      setRegenerating(false);
    }
  }, [bookId, setWakingUp]);

  useEffect(() => {
    loadBackground(false);
  }, [loadBackground]);

  async function handleDeleteBackground() {
    if (!bookId) return;
    setDeleting(true);
    setError('');
    try {
      await apiRequest(`/api/background/${encodeURIComponent(bookId)}`, { method: 'DELETE' }, { onWakeup: setWakingUp });
      navigate('/dashboard');
    } catch (err) {
      setError(err.message);
      setDeleting(false);
    }
  }

  const r = data?.report;

  return (
    <main className="nb-container" style={{ padding: '28px 24px 60px', display: 'grid', gap: '20px' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '12px' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
          <Link to="/dashboard" className="nb-btn nb-btn-sm">
            <ArrowLeft size={14} /> Dashboard
          </Link>
          <span className="nb-pill nb-pill-purple">Mode A · Book Background Only</span>
          {data?.modelUsed && <span className="nb-pill">Model: {data.modelUsed}</span>}
          {data?.cached && <span className="nb-pill nb-pill-green">Loaded from saved study</span>}
        </div>

        <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap' }}>
          <button
            type="button"
            className="nb-btn nb-btn-sm nb-btn-sand"
            disabled={loading || regenerating || deleting}
            onClick={() => loadBackground(true)}
          >
            <RefreshCw size={14} /> {regenerating ? 'Regenerating...' : 'Regenerate'}
          </button>
          {data && (
            <button
              type="button"
              className="nb-btn nb-btn-sm"
              disabled={loading || regenerating || deleting}
              onClick={handleDeleteBackground}
              title="Delete saved background from this workspace"
            >
              <Trash2 size={14} /> {deleting ? 'Deleting...' : 'Delete'}
            </button>
          )}
          <Link to={`/study/${String(bookId).toUpperCase()}`} className="nb-btn nb-btn-sm nb-btn-green">
            <BookOpen size={14} /> Study {bookInfo?.name || bookId} Independently
          </Link>
        </div>
      </div>

      <div className="nb-alert nb-alert-info">
        <Compass size={19} />
        <div>
          <strong>Study-First Rule:</strong> This page gives historical, geographical, and literary
          introduction only—no chapter observations, interpretation, or IBS analysis—so you can read
          Scripture first.
        </div>
      </div>

      <SaveBookPrompt bookId={bookId} bookName={bookInfo?.name || data?.bookName || bookId} />

      {(loading || regenerating) && (
        <div className="nb-card" style={{ display: 'flex', alignItems: 'center', gap: '12px', padding: '28px' }}>
          <Loader2 size={20} className="spin-icon" />
          <div>
            <strong>{regenerating ? 'Regenerating' : 'Preparing'} Book Background for {bookInfo?.name || bookId}...</strong>
            <div style={{ fontSize: '0.88rem', color: 'var(--indigo-deep)' }}>
              Searching trusted scholarly sources via Tavily and compiling background introduction.
            </div>
          </div>
        </div>
      )}

      {error && (
        <div className="nb-alert nb-alert-error">
          <div>
            <strong>Could not load book background:</strong> {error}
          </div>
        </div>
      )}

      {r && !loading && (
        <div style={{ display: 'grid', gap: '18px' }}>
          <div className="nb-card-purple">
            <div className="mono" style={{ fontSize: '0.78rem', textTransform: 'uppercase', opacity: 0.9 }}>
              Book Introduction · {data.bookName}
            </div>
            <h1 style={{ margin: '6px 0 8px', fontSize: '2.1rem', fontWeight: 800 }}>
              {data.bookName}
            </h1>
            <p style={{ margin: 0, fontSize: '0.98rem', opacity: 0.95 }}>
              {r.independentStudyInvitation}
            </p>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))', gap: '16px' }}>
            {SECTION_LABELS.map(([key, title]) => {
              const sec = r[key];
              if (!sec) return null;
              return (
                <section key={key} className="nb-card">
                  <h2 style={{ margin: '0 0 8px', fontSize: '1.15rem', fontWeight: 800, color: 'var(--purple-royal)' }}>
                    {title}
                  </h2>
                  <p style={{ margin: '0 0 8px', fontSize: '0.94rem' }}>{sec.summary}</p>
                  {sec.debatesOrNotes && (
                    <p style={{ margin: '0 0 8px', fontSize: '0.86rem', color: 'var(--indigo-deep)', background: 'var(--bg-sand)', padding: '8px 10px', border: '1.5px solid var(--ink-black)' }}>
                      <strong>Scholarly note / views:</strong> {sec.debatesOrNotes}
                    </p>
                  )}
                  {sec.sourceIds?.length > 0 && (
                    <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
                      {sec.sourceIds.map((id) => (
                        <span key={id} className="nb-pill nb-pill-deep" style={{ fontSize: '0.7rem' }}>{id}</span>
                      ))}
                    </div>
                  )}
                </section>
              );
            })}
          </div>

          {/* Main Themes & Outline */}
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))', gap: '16px' }}>
            <section className="nb-card">
              <h2 style={{ margin: '0 0 12px', fontSize: '1.2rem', fontWeight: 800 }}>Main Themes</h2>
              <div style={{ display: 'grid', gap: '10px' }}>
                {(r.mainThemes || []).map((t, idx) => (
                  <div key={idx} style={{ borderBottom: '1.5px dashed var(--ink-black)', paddingBottom: '8px' }}>
                    <strong>{t.theme}</strong>
                    <p style={{ margin: '4px 0', fontSize: '0.9rem' }}>{t.explanation}</p>
                    <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
                      {(t.keyRefs || []).map((kr) => (
                        <span key={kr} className="nb-pill nb-pill-green" style={{ boxShadow: 'none', fontSize: '0.7rem' }}>{kr}</span>
                      ))}
                      {(t.sourceIds || []).map((id) => (
                        <span key={id} className="nb-pill nb-pill-deep" style={{ fontSize: '0.7rem' }}>{id}</span>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            </section>

            <section className="nb-card">
              <h2 style={{ margin: '0 0 12px', fontSize: '1.2rem', fontWeight: 800 }}>Structural Outline</h2>
              <div style={{ display: 'grid', gap: '10px' }}>
                {(r.outline || []).map((o, idx) => (
                  <div key={idx} style={{ borderBottom: '1.5px dashed var(--ink-black)', paddingBottom: '8px' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', gap: '8px', flexWrap: 'wrap' }}>
                      <strong>{o.sectionTitle}</strong>
                      <Link
                        to={`/study/${data.bookId}?ref=${encodeURIComponent(o.referenceRange)}`}
                        className="nb-pill nb-pill-green"
                        style={{ boxShadow: 'none', textDecoration: 'none', fontSize: '0.72rem' }}
                      >
                        {o.referenceRange}
                      </Link>
                    </div>
                    <p style={{ margin: '4px 0 0', fontSize: '0.88rem' }}>{o.overview}</p>
                  </div>
                ))}
              </div>
            </section>
          </div>

          {/* Events, People & Places, Connections */}
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))', gap: '16px' }}>
            <section className="nb-card">
              <h2 style={{ margin: '0 0 10px', fontSize: '1.15rem', fontWeight: 800 }}>Important Historical Events</h2>
              {(r.importantHistoricalEvents || []).map((ev, i) => (
                <div key={i} style={{ marginBottom: '10px', fontSize: '0.9rem' }}>
                  <strong>{ev.event}:</strong> {ev.significance}{' '}
                  {(ev.sourceIds || []).map((id) => (
                    <span key={id} className="nb-pill nb-pill-deep" style={{ fontSize: '0.68rem', marginLeft: '4px' }}>{id}</span>
                  ))}
                </div>
              ))}
            </section>

            <section className="nb-card">
              <h2 style={{ margin: '0 0 10px', fontSize: '1.15rem', fontWeight: 800 }}>Important People &amp; Places</h2>
              {(r.importantPeopleAndPlaces || []).map((p, i) => (
                <div key={i} style={{ marginBottom: '10px', fontSize: '0.9rem' }}>
                  <span className="nb-pill" style={{ fontSize: '0.68rem', marginRight: '6px' }}>{p.kind}</span>
                  <strong>{p.name}:</strong> {p.context}
                </div>
              ))}
            </section>

            <section className="nb-card">
              <h2 style={{ margin: '0 0 10px', fontSize: '1.15rem', fontWeight: 800 }}>Connections with Other Books</h2>
              {(r.connectionsWithOtherBooks || []).map((c, i) => (
                <div key={i} style={{ marginBottom: '10px', fontSize: '0.9rem' }}>
                  <span className="nb-pill nb-pill-green" style={{ boxShadow: 'none', fontSize: '0.68rem', marginRight: '6px' }}>
                    {c.reference}
                  </span>
                  <strong>{c.otherBook}:</strong> {c.connection}
                </div>
              ))}
            </section>
          </div>

          <SourceList
            sources={data.sources || []}
            researchStatus={data.researchStatus}
          />
        </div>
      )}
    </main>
  );
}

