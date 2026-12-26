import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  BookOpen,
  BookText,
  ChevronLeft,
  ChevronRight,
  Compass,
  Loader2,
  Search
} from 'lucide-react';
import { useWorkspace } from '../context/WorkspaceContext.jsx';
import { apiRequest } from '../utils/api.js';
import KjvVerseBlock from '../components/KjvVerseBlock.jsx';

export default function BibleReaderPage() {
  const { bookId: routeBookId, chapter: routeChapter } = useParams();
  const navigate = useNavigate();
  const { books, setWakingUp, workspaceMeta } = useWorkspace();
  const studyingSet = new Set(workspaceMeta?.studyingBooks || []);

  const initialBook = String(routeBookId || 'GEN').toUpperCase();
  const initialChap = Math.max(1, Number.parseInt(routeChapter || '1', 10) || 1);

  const [selectedBookId, setSelectedBookId] = useState(initialBook);
  const [selectedChapter, setSelectedChapter] = useState(initialChap);
  const [bibleVersion, setBibleVersion] = useState('kjv');
  const [customRef, setCustomRef] = useState('');
  const [passage, setPassage] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const requestSeqRef = useRef(0);
  const bibleVersionRef = useRef('kjv');
  bibleVersionRef.current = bibleVersion;

  const activeBookIdx = books.findIndex((b) => b.id === selectedBookId);
  const activeBook = activeBookIdx >= 0 ? books[activeBookIdx] : null;

  const loadReference = useCallback(async (refText, bookOverride = null, versionOverride = null) => {
    if (!refText?.trim()) return;
    const reqId = ++requestSeqRef.current;
    setLoading(true);
    setError('');
    try {
      const ver = versionOverride || bibleVersionRef.current || 'kjv';
      const q = new URLSearchParams({ ref: refText.trim(), version: ver });
      if (bookOverride) q.set('bookId', bookOverride);
      const data = await apiRequest(`/api/passage?${q.toString()}`, {}, { onWakeup: setWakingUp });
      if (reqId !== requestSeqRef.current) return;
      setPassage(data);
      if (data.bookIds?.[0]) {
        setSelectedBookId(data.bookIds[0]);
      }
      if (data.verses?.[0]?.chapter) {
        setSelectedChapter(data.verses[0].chapter);
      }
    } catch (err) {
      if (reqId !== requestSeqRef.current) return;
      setError(err.message);
    } finally {
      if (reqId === requestSeqRef.current) {
        setLoading(false);
      }
    }
  }, [setWakingUp]);

  useEffect(() => {
    if (!books.length) return;
    const upper = String(routeBookId || 'GEN').toUpperCase();
    const book = books.find((b) => b.id === upper) || books[0];
    const chapNum = Math.min(
      book.chapterCount,
      Math.max(1, Number.parseInt(routeChapter || '1', 10) || 1)
    );
    setSelectedBookId(book.id);
    setSelectedChapter(chapNum);
    setCustomRef('');
    const targetRef = book.singleChapter ? book.name : `${book.name} ${chapNum}`;
    loadReference(targetRef, book.id);
  }, [routeBookId, routeChapter, books, loadReference]);

  function openBookChapter(book, chap) {
    if (!book) return;
    const cleanChap = Math.min(book.chapterCount, Math.max(1, chap));
    navigate(`/read/${book.id}/${cleanChap}`);
  }

  function handlePrevChapter() {
    if (!activeBook) return;
    if (selectedChapter > 1) {
      openBookChapter(activeBook, selectedChapter - 1);
      return;
    }
    if (activeBookIdx > 0) {
      const prevBook = books[activeBookIdx - 1];
      openBookChapter(prevBook, prevBook.chapterCount);
    }
  }

  function handleNextChapter() {
    if (!activeBook) return;
    if (selectedChapter < activeBook.chapterCount) {
      openBookChapter(activeBook, selectedChapter + 1);
      return;
    }
    if (activeBookIdx >= 0 && activeBookIdx < books.length - 1) {
      const nextBook = books[activeBookIdx + 1];
      openBookChapter(nextBook, 1);
    }
  }

  function handleCustomLookup(e) {
    e.preventDefault();
    if (!customRef.trim()) return;
    loadReference(customRef.trim(), selectedBookId);
  }

  const hasPrev = Boolean(activeBook && (selectedChapter > 1 || activeBookIdx > 0));
  const hasNext = Boolean(
    activeBook && (selectedChapter < activeBook.chapterCount || (activeBookIdx >= 0 && activeBookIdx < books.length - 1))
  );

  const chapterNumbers = activeBook
    ? Array.from({ length: activeBook.chapterCount }, (_, i) => i + 1)
    : [];

  return (
    <main className="nb-container" style={{ padding: '24px 24px 60px', display: 'grid', gap: '18px' }}>
      {/* Top Reader Controls */}
      <section className="nb-card" style={{ background: 'var(--bg-sand)', display: 'grid', gap: '14px' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '10px' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
            <span className="nb-pill nb-pill-green">
              <BookText size={13} /> KJV Bible Reader
            </span>
            <span className="mono" style={{ fontSize: '0.78rem', fontWeight: 700 }}>
              66 Books · Plain reading without auto-saving
            </span>
          </div>

          <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
            {activeBook && (
              <>
                <Link to={`/background/${activeBook.id}`} className="nb-btn nb-btn-sm">
                  <Compass size={14} /> {activeBook.name} Background
                </Link>
                <Link
                  to={`/study/${activeBook.id}?ref=${encodeURIComponent(passage?.normalizedRef || `${activeBook.name} ${selectedChapter}`)}`}
                  className="nb-btn nb-btn-sm nb-btn-green"
                >
                  <BookOpen size={14} /> Study This Passage
                </Link>
              </>
            )}
          </div>
        </div>

        <div style={{ display: 'flex', gap: '12px', flexWrap: 'wrap', alignItems: 'end' }}>
          <div style={{ flex: '1 1 170px', minWidth: 0 }}>
            <label className="nb-label" htmlFor="reader-book-select" style={{ display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap' }}>
              <span>Book</span>
              {workspaceMeta?.activeBookId === selectedBookId ? (
                <span className="nb-pill" style={{ background: 'var(--lime-acid)', padding: '1px 6px', fontSize: '0.64rem' }}>
                  ★ Studying Now
                </span>
              ) : studyingSet.has(selectedBookId) ? (
                <span className="nb-pill" style={{ background: 'var(--peach-warm)', padding: '1px 6px', fontSize: '0.64rem' }}>
                  Studying
                </span>
              ) : null}
            </label>
            <select
              id="reader-book-select"
              className="nb-select"
              style={{
                background: workspaceMeta?.activeBookId === selectedBookId
                  ? 'var(--lime-acid)'
                  : studyingSet.has(selectedBookId)
                    ? 'var(--peach-warm)'
                    : '#ffffff'
              }}
              value={selectedBookId}
              onChange={(e) => {
                const next = books.find((b) => b.id === e.target.value);
                if (next) openBookChapter(next, 1);
              }}
            >
              {books.map((b) => (
                <option key={b.id} value={b.id}>
                  {workspaceMeta?.activeBookId === b.id ? '★ ' : studyingSet.has(b.id) ? '• ' : ''}
                  {b.name} ({b.chapterCount} ch)
                  {studyingSet.has(b.id) ? ' — Studying' : ''}
                </option>
              ))}
            </select>
          </div>

          {activeBook && activeBook.chapterCount > 1 && (
            <div style={{ flex: '1 1 120px', minWidth: 0 }}>
              <label className="nb-label" htmlFor="reader-chapter-select">Chapter</label>
              <select
                id="reader-chapter-select"
                className="nb-select"
                value={selectedChapter}
                onChange={(e) => openBookChapter(activeBook, Number(e.target.value))}
              >
                {chapterNumbers.map((ch) => (
                  <option key={ch} value={ch}>
                    Chapter {ch}
                  </option>
                ))}
              </select>
            </div>
          )}

          <div style={{ flex: '0 1 155px', minWidth: 0 }}>
            <label className="nb-label" htmlFor="reader-bible-select">Bible</label>
            <select
              id="reader-bible-select"
              className="nb-select"
              value={bibleVersion}
              onChange={(e) => {
                const nextVer = e.target.value;
                setBibleVersion(nextVer);
                bibleVersionRef.current = nextVer;
                const currentTarget = customRef.trim()
                  || passage?.normalizedRef
                  || (activeBook?.singleChapter ? activeBook.name : `${activeBook?.name || 'Genesis'} ${selectedChapter}`);
                loadReference(currentTarget, selectedBookId, nextVer);
              }}
            >
              <option value="kjv">KJV</option>
              <option value="amh">Amharic</option>
              <option value="gaz">Afaan Oromoo</option>
            </select>
          </div>

          <form
            onSubmit={handleCustomLookup}
            style={{ flex: '2 1 240px', display: 'flex', gap: '8px', alignItems: 'end', flexWrap: 'wrap', minWidth: 0 }}
          >
            <div style={{ flex: '1 1 180px', minWidth: 0 }}>
              <label className="nb-label" htmlFor="reader-jump-input">
                Go to Any Chapter or Verses (Optional)
              </label>
              <input
                id="reader-jump-input"
                type="text"
                className="nb-input"
                placeholder={
                  activeBook?.singleChapter
                    ? `e.g. ${activeBook.name} 4 or 1–10`
                    : `Any chapter (1–${activeBook?.chapterCount || '?'}) or verses (e.g. ${activeBook?.name || 'Genesis'} 1:1–10)`
                }
                value={customRef}
                onChange={(e) => setCustomRef(e.target.value)}
              />
            </div>
            <button type="submit" className="nb-btn nb-btn-primary">
              <Search size={15} /> Open
            </button>
          </form>
        </div>

        <div style={{ fontSize: '0.84rem', color: 'var(--indigo-deep)' }}>
          Choose any book and chapter number above, click a chapter below, or type any chapter or verse range in the box (for example <code>3</code>, <code>1:1–10</code>, or <code>{activeBook?.name || 'Genesis'} 1</code>).
        </div>

        {/* Chapter quick navigation strip */}
        {chapterNumbers.length > 1 && (
          <div
            className="nb-chapter-grid"
            style={
              chapterNumbers.length > 70
                ? { maxHeight: '165px', overflowY: 'auto', padding: '4px' }
                : undefined
            }
          >
            <span className="mono" style={{ fontSize: '0.74rem', fontWeight: 700, marginRight: '4px' }}>
              Chapters:
            </span>
            {chapterNumbers.map((ch) => (
              <button
                key={ch}
                type="button"
                className={`nb-chapter-btn ${ch === selectedChapter && !customRef ? 'is-active' : ''}`}
                onClick={() => openBookChapter(activeBook, ch)}
              >
                {ch}
              </button>
            ))}
          </div>
        )}
      </section>

      {error && <div className="nb-alert nb-alert-error">{error}</div>}

      {/* Top prev/next bar */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
        <button
          type="button"
          className="nb-btn nb-btn-sm"
          disabled={!hasPrev || loading}
          onClick={handlePrevChapter}
        >
          <ChevronLeft size={15} /> Previous Chapter
        </button>

        {passage?.normalizedRef && (
          <span className="nb-pill nb-pill-purple" style={{ fontSize: '0.82rem', padding: '6px 14px' }}>
            {passage.normalizedRef}
          </span>
        )}

        <button
          type="button"
          className="nb-btn nb-btn-sm"
          disabled={!hasNext || loading}
          onClick={handleNextChapter}
        >
          Next Chapter <ChevronRight size={15} />
        </button>
      </div>

      {loading ? (
        <div className="nb-card" style={{ display: 'flex', alignItems: 'center', gap: '10px', padding: '24px' }}>
          <Loader2 size={18} className="spin-icon" />
          <strong>Opening Scripture...</strong>
        </div>
      ) : (
        passage && (
          <KjvVerseBlock
            verses={passage.verses}
            normalizedRef={passage.normalizedRef}
            version={passage.version || bibleVersion}
            translationLabel={passage.translationLabel}
            copyrightNotice={passage.copyrightNotice}
            unavailableMessage={passage.unavailableMessage}
          />
        )
      )}

      {/* Bottom prev/next bar */}
      {!loading && passage && (
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
          <button
            type="button"
            className="nb-btn nb-btn-sm"
            disabled={!hasPrev}
            onClick={handlePrevChapter}
          >
            <ChevronLeft size={15} /> Previous Chapter
          </button>
          <button
            type="button"
            className="nb-btn nb-btn-sm nb-btn-sand"
            disabled={!hasNext}
            onClick={handleNextChapter}
          >
            Next Chapter <ChevronRight size={15} />
          </button>
        </div>
      )}
    </main>
  );
}
