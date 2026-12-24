import React, { useEffect, useState, useCallback } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  BookOpen,
  Compass,
  FileText,
  Layers,
  Play,
  RefreshCw,
  Search,
  ShieldCheck,
  Trash2
} from 'lucide-react';
import { useWorkspace } from '../context/WorkspaceContext.jsx';
import { apiRequest } from '../utils/api.js';

export default function DashboardPage() {
  const { health, books, setWakingUp, workspaceKey, refreshHealthAndBooks } = useWorkspace();
  const [summary, setSummary] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [testamentFilter, setTestamentFilter] = useState('ALL');
  const [searchTerm, setSearchTerm] = useState('');
  const navigate = useNavigate();

  const loadSummary = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const data = await apiRequest('/api/workspace', {}, { onWakeup: setWakingUp });
      setSummary(data);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, [setWakingUp]);

  useEffect(() => {
    loadSummary();
  }, [workspaceKey, loadSummary]);

  const studyingBookIds = summary?.workspace?.studyingBooks || [];
  const activeBookId = summary?.workspace?.activeBookId;
  const activeBook = books.find((b) => b.id === activeBookId) || null;
  const studyingBookList = studyingBookIds
    .map((id) => books.find((b) => b.id === id))
    .filter(Boolean);

  const filteredBooks = books.filter((b) => {
    if (testamentFilter !== 'ALL' && b.testament !== testamentFilter) return false;
    if (searchTerm.trim()) {
      const q = searchTerm.trim().toLowerCase();
      return b.name.toLowerCase().includes(q) || b.id.toLowerCase().includes(q);
    }
    return true;
  });

  function handleSelectBook(book, destination) {
    if (destination === 'background') {
      navigate(`/background/${book.id}`);
    } else {
      navigate(`/study/${book.id}`);
    }
  }

  async function handleRemoveStudyingBook(bookId) {
    setError('');
    try {
      await apiRequest(
        '/api/workspace',
        { method: 'PATCH', body: JSON.stringify({ removeStudyingBook: bookId }) },
        { onWakeup: setWakingUp }
      );
      await loadSummary();
    } catch (err) {
      setError(err.message);
    }
  }

  async function handleDeleteBackground(bookId) {
    setError('');
    try {
      await apiRequest(`/api/background/${encodeURIComponent(bookId)}`, { method: 'DELETE' }, { onWakeup: setWakingUp });
      await loadSummary();
    } catch (err) {
      setError(err.message);
    }
  }

  async function handleDeleteAnalysis(id) {
    setError('');
    try {
      await apiRequest(`/api/analyses/${encodeURIComponent(id)}`, { method: 'DELETE' }, { onWakeup: setWakingUp });
      await loadSummary();
    } catch (err) {
      setError(err.message);
    }
  }

  async function handleDeleteNote(referenceKey) {
    setError('');
    try {
      await apiRequest(
        `/api/notes?referenceKey=${encodeURIComponent(referenceKey)}`,
        { method: 'DELETE' },
        { onWakeup: setWakingUp }
      );
      await loadSummary();
    } catch (err) {
      setError(err.message);
    }
  }

  return (
    <main className="nb-container" style={{ padding: '30px 24px 60px', display: 'grid', gap: '24px' }}>
      {/* Top welcome & Golden Rule status */}
      <section
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(290px, 1fr))',
          gap: '20px'
        }}
      >
        <div className="nb-card" style={{ background: 'var(--bg-sand)' }}>
          <span className="nb-pill nb-pill-green" style={{ marginBottom: '10px' }}>
            Golden Rule Active
          </span>
          <h1 style={{ margin: '0 0 8px', fontSize: '1.85rem', fontWeight: 800, letterSpacing: '-0.03em' }}>
            Your Inductive Study Desk
          </h1>
          <p style={{ margin: '0 0 16px', fontSize: '0.94rem', color: 'var(--indigo-deep)' }}>
            Choose a book to read its historical background, study the 1769 KJV independently with
            autosaved notes, ask targeted questions, and run comprehensive IBS analysis only on the
            exact verses you select.
          </p>
          <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap', marginBottom: '14px' }}>
            {activeBook ? (
              <>
                <Link to={`/study/${activeBook.id}`} className="nb-btn nb-btn-primary">
                  <Play size={16} /> Continue {activeBook.name}
                </Link>
                <Link to={`/background/${activeBook.id}`} className="nb-btn">
                  <Compass size={16} /> {activeBook.name} Background
                </Link>
              </>
            ) : (
              <Link to="/study" className="nb-btn nb-btn-primary">
                <BookOpen size={16} /> Open Study Workspace
              </Link>
            )}
          </div>

          <div style={{ borderTop: '2px solid var(--ink-black)', paddingTop: '12px' }}>
            <div className="nb-label" style={{ marginBottom: '6px' }}>Saved in Your Studying Space</div>
            {studyingBookList.length > 0 ? (
              <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
                {studyingBookList.map((sb) => (
                  <div key={sb.id} style={{ display: 'inline-flex', alignItems: 'center' }}>
                    <Link
                      to={`/study/${sb.id}`}
                      className={`nb-btn nb-btn-sm ${activeBookId === sb.id ? 'nb-btn-green' : ''}`}
                    >
                      {sb.name}
                    </Link>
                    <button
                      type="button"
                      className="nb-btn nb-btn-sm"
                      style={{ marginLeft: '-2px', padding: '5px 8px' }}
                      title={`Remove ${sb.name} from studying space`}
                      aria-label={`Remove ${sb.name} from studying space`}
                      onClick={() => handleRemoveStudyingBook(sb.id)}
                    >
                      <Trash2 size={13} />
                    </button>
                  </div>
                ))}
              </div>
            ) : (
              <p style={{ margin: 0, fontSize: '0.84rem', color: 'var(--indigo-deep)' }}>
                No books saved to your studying space yet. Open any book below and choose Save when prompted.
              </p>
            )}
          </div>
        </div>

        {/* System Health & Integrations Box */}
        <div className="nb-card">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '12px' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px', fontWeight: 800 }}>
              <ShieldCheck size={18} />
              System &amp; Integrations
            </div>
            <button
              type="button"
              className="nb-btn nb-btn-sm"
              onClick={refreshHealthAndBooks}
              title="Refresh health check"
            >
              <RefreshCw size={13} /> Check
            </button>
          </div>

          {health ? (
            <div style={{ display: 'grid', gap: '10px', fontSize: '0.88rem' }}>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px' }}>
                <span className={`nb-pill ${health.integrations?.mongodb === 'yes' && health.database?.connected ? 'nb-pill-green' : ''}`}>
                  MongoDB: {health.integrations?.mongodb} ({health.database?.state})
                </span>
                <span className={`nb-pill ${health.integrations?.gemini === 'yes' ? 'nb-pill-purple' : ''}`}>
                  Gemini AI: {health.integrations?.gemini}
                </span>
                <span className={`nb-pill ${health.integrations?.tavily === 'yes' ? 'nb-pill-green' : ''}`}>
                  Tavily Search: {health.integrations?.tavily}
                </span>
              </div>
              {health.dataset?.counts && (
                <div className="mono" style={{ fontSize: '0.8rem', color: 'var(--indigo-deep)' }}>
                  KJV Bundled: {health.dataset.counts.books} books · {health.dataset.counts.chapters} chapters ·{' '}
                  {health.dataset.counts.verses} verses
                </div>
              )}
              {health.quota && (
                <div className="mono" style={{ fontSize: '0.78rem' }}>
                  Daily Cap Today ({health.quota.dateKey}): AI {health.quota.aiCalls}/{health.quota.aiLimit} ·
                  Search {health.quota.searchCalls}/{health.quota.searchLimit}
                </div>
              )}
              {(health.integrations?.gemini === 'no' || health.integrations?.tavily === 'no') && (
                <div className="nb-alert nb-alert-info" style={{ fontSize: '0.82rem', padding: '8px 12px' }}>
                  Configure missing API keys in <code>server/.env</code> (or Render env vars) to enable AI &amp; Tavily research. KJV lookup &amp; code text analysis work offline!
                </div>
              )}
            </div>
          ) : (
            <p className="mono" style={{ fontSize: '0.85rem' }}>Checking server health...</p>
          )}
        </div>
      </section>

      {error && (
        <div className="nb-alert nb-alert-error">
          <div>{error}</div>
        </div>
      )}

      {/* Progress & Recent Sessions */}
      {!loading && summary && (
        <section
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))',
            gap: '18px'
          }}
        >
          <div className="nb-card">
            <div className="nb-label">Saved Book Backgrounds</div>
            <div style={{ fontSize: '1.8rem', fontWeight: 800, marginBottom: '10px' }}>
              {summary.savedBooks?.length || 0}
            </div>
            {summary.savedBooks?.length > 0 ? (
              <div style={{ display: 'grid', gap: '6px' }}>
                {summary.savedBooks.slice(0, 5).map((b) => (
                  <div key={b.bookId} style={{ display: 'flex', gap: '6px', alignItems: 'stretch' }}>
                    <Link
                      to={`/background/${b.bookId}`}
                      className="nb-btn nb-btn-sm"
                      style={{ flex: 1, justifyContent: 'space-between' }}
                    >
                      <span>{b.bookName}</span>
                      <span className="mono" style={{ fontSize: '0.74rem' }}>Read intro →</span>
                    </Link>
                    <button
                      type="button"
                      className="nb-btn nb-btn-sm"
                      title={`Delete saved background for ${b.bookName}`}
                      aria-label={`Delete saved background for ${b.bookName}`}
                      onClick={() => handleDeleteBackground(b.bookId)}
                    >
                      <Trash2 size={13} />
                    </button>
                  </div>
                ))}
              </div>
            ) : (
              <p style={{ margin: 0, fontSize: '0.86rem', color: 'var(--indigo-deep)' }}>
                Pick a book below to generate its historical introduction first.
              </p>
            )}
          </div>

          <div className="nb-card">
            <div className="nb-label">Recent IBS Analyses</div>
            <div style={{ fontSize: '1.8rem', fontWeight: 800, marginBottom: '10px' }}>
              {summary.recentAnalyses?.length || 0}
            </div>
            {summary.recentAnalyses?.length > 0 ? (
              <div style={{ display: 'grid', gap: '6px' }}>
                {summary.recentAnalyses.slice(0, 5).map((a) => (
                  <div key={a._id} style={{ display: 'flex', gap: '6px', alignItems: 'stretch' }}>
                    <Link
                      to={`/analysis/${a._id}`}
                      className="nb-btn nb-btn-sm"
                      style={{ flex: 1, justifyContent: 'space-between' }}
                    >
                      <span>{a.normalizedRef}</span>
                      <span className="nb-pill" style={{ fontSize: '0.68rem' }}>
                        {a.status}
                      </span>
                    </Link>
                    <button
                      type="button"
                      className="nb-btn nb-btn-sm"
                      title={`Delete IBS report ${a.normalizedRef}`}
                      aria-label={`Delete IBS report ${a.normalizedRef}`}
                      onClick={() => handleDeleteAnalysis(a._id)}
                    >
                      <Trash2 size={13} />
                    </button>
                  </div>
                ))}
              </div>
            ) : (
              <p style={{ margin: 0, fontSize: '0.86rem', color: 'var(--indigo-deep)' }}>
                No IBS reports yet. Study a passage first, then request an analysis.
              </p>
            )}
          </div>

          <div className="nb-card">
            <div className="nb-label">Saved Study Notes &amp; Q&amp;A</div>
            <div style={{ fontSize: '1.8rem', fontWeight: 800, marginBottom: '10px' }}>
              {(summary.notes?.length || 0)} notes · {summary.qaSessionCount || 0} Q&amp;As
            </div>
            {summary.notes?.length > 0 ? (
              <div style={{ display: 'grid', gap: '6px' }}>
                {summary.notes.slice(0, 4).map((n) => (
                  <div key={n.referenceKey} style={{ display: 'flex', gap: '6px', alignItems: 'stretch' }}>
                    <Link
                      to={`/study/${n.bookId}?ref=${encodeURIComponent(n.normalizedRef)}`}
                      className="nb-btn nb-btn-sm nb-btn-sand"
                      style={{ flex: 1, justifyContent: 'space-between' }}
                    >
                      <span>{n.normalizedRef}</span>
                      <FileText size={14} />
                    </Link>
                    <button
                      type="button"
                      className="nb-btn nb-btn-sm"
                      title={`Delete study note for ${n.normalizedRef}`}
                      aria-label={`Delete study note for ${n.normalizedRef}`}
                      onClick={() => handleDeleteNote(n.referenceKey)}
                    >
                      <Trash2 size={13} />
                    </button>
                  </div>
                ))}
              </div>
            ) : (
              <p style={{ margin: 0, fontSize: '0.86rem', color: 'var(--indigo-deep)' }}>
                Notes autosave to MongoDB Atlas as you study passages in the workspace.
              </p>
            )}
          </div>
        </section>
      )}

      {/* 66-Book Canonical Selector */}
      <section className="nb-card">
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: '14px',
            flexWrap: 'wrap',
            marginBottom: '18px'
          }}
        >
          <div>
            <span className="nb-pill nb-pill-purple" style={{ marginBottom: '6px' }}>
              <Layers size={13} /> 66 Books of the Bible
            </span>
            <h2 style={{ margin: 0, fontSize: '1.45rem', fontWeight: 800 }}>
              Choose a Book to Study
            </h2>
          </div>

          <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', alignItems: 'center' }}>
            {['ALL', 'OT', 'NT'].map((t) => (
              <button
                key={t}
                type="button"
                className={`nb-btn nb-btn-sm ${testamentFilter === t ? 'nb-btn-primary' : ''}`}
                onClick={() => setTestamentFilter(t)}
              >
                {t === 'ALL' ? 'All (66)' : t === 'OT' ? 'Old Testament (39)' : 'New Testament (27)'}
              </button>
            ))}
            <div style={{ position: 'relative', minWidth: '210px' }}>
              <Search size={15} style={{ position: 'absolute', left: '10px', top: '11px' }} />
              <input
                type="text"
                className="nb-input"
                placeholder="Filter books..."
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                style={{ paddingLeft: '32px', paddingTop: '7px', paddingBottom: '7px' }}
              />
            </div>
          </div>
        </div>

        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fill, minmax(225px, 1fr))',
            gap: '12px'
          }}
        >
          {filteredBooks.map((book) => (
            <div
              key={book.id}
              style={{
                border: '2px solid var(--ink-black)',
                background: studyingBookIds.includes(book.id) || activeBookId === book.id
                  ? 'var(--peach-warm)'
                  : 'var(--cream-warm)',
                padding: '12px 14px',
                display: 'grid',
                gap: '10px'
              }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', gap: '8px' }}>
                <strong style={{ fontSize: '1rem' }}>
                  {book.order}. {book.name}
                </strong>
                <span className="mono" style={{ fontSize: '0.74rem', fontWeight: 700 }}>
                  {book.testament} · {book.chapterCount}ch
                </span>
              </div>

              <div style={{ display: 'flex', gap: '8px' }}>
                <button
                  type="button"
                  className="nb-btn nb-btn-sm"
                  style={{ flex: 1 }}
                  onClick={() => handleSelectBook(book, 'background')}
                >
                  Background
                </button>
                <button
                  type="button"
                  className="nb-btn nb-btn-sm nb-btn-green"
                  style={{ flex: 1 }}
                  onClick={() => handleSelectBook(book, 'study')}
                >
                  Study
                </button>
              </div>
            </div>
          ))}
        </div>
      </section>
    </main>
  );
}

