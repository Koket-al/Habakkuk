import React, { useEffect, useState, useRef, useCallback } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import {
  BarChart3,
  BookOpen,
  BookText,
  CheckCircle2,
  ChevronDown,
  Compass,
  FileText,
  GitCompare,
  History,
  Languages,
  Loader2,
  MessageSquare,
  Play,
  Save,
  Sparkles,
  Trash2
} from 'lucide-react';
import { useWorkspace } from '../context/WorkspaceContext.jsx';
import { apiRequest } from '../utils/api.js';
import KjvVerseBlock from '../components/KjvVerseBlock.jsx';
import TextAnalysisPanel from '../components/TextAnalysisPanel.jsx';
import SourceList from '../components/SourceList.jsx';
import SaveBookPrompt from '../components/SaveBookPrompt.jsx';

export default function StudyWorkspacePage() {
  const { bookId: paramBookId } = useParams();
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const { books, setWakingUp, workspaceKey, workspaceMeta } = useWorkspace();
  const studyingSet = new Set(workspaceMeta?.studyingBooks || []);

  const [selectedBookId, setSelectedBookId] = useState(paramBookId?.toUpperCase() || 'GEN');
  const [refInput, setRefInput] = useState(searchParams.get('ref') || '');
  const [bibleVersion, setBibleVersion] = useState('kjv');
  const [activeTab, setActiveTab] = useState('read'); // 'read' | 'qa' | 'ibs'

  // Passage state
  const [passage, setPassage] = useState(null);
  const [passageError, setPassageError] = useState('');
  const [loadingPassage, setLoadingPassage] = useState(false);

  // Tools below KJV reader
  const [showTextEngine, setShowTextEngine] = useState(false);
  const [textAnalysis, setTextAnalysis] = useState(null);
  const [showLanguages, setShowLanguages] = useState(false);
  const [showXrefs, setShowXrefs] = useState(false);

  // Notes & autosave state
  const [noteFields, setNoteFields] = useState({
    userObservations: '',
    userInterpretation: '',
    userApplication: '',
    userNotes: '',
    status: 'studying'
  });
  const [saveState, setSaveState] = useState('idle'); // idle | saving | saved | error
  const [compareResult, setCompareResult] = useState(null);
  const [comparing, setComparing] = useState(false);
  const autosaveTimer = useRef(null);
  const skipNextAutosave = useRef(true);

  // Q&A state (Mode B)
  const [qaSessions, setQaSessions] = useState([]);
  const [currentSession, setCurrentSession] = useState(null);
  const [questionInput, setQuestionInput] = useState('');
  const [asking, setAsking] = useState(false);
  const [qaError, setQaError] = useState('');
  const [chatIbsConfirm, setChatIbsConfirm] = useState(null);

  // IBS Analysis launch & polling state (Mode C)
  const [ibsPreview, setIbsPreview] = useState(null);
  const [ibsJob, setIbsJob] = useState(null);
  const [ibsLoading, setIbsLoading] = useState(false);
  const [ibsError, setIbsError] = useState('');
  const [pastAnalyses, setPastAnalyses] = useState([]);
  const [reportsMenuOpen, setReportsMenuOpen] = useState(false);
  const reportsMenuRef = useRef(null);

  useEffect(() => {
    if (!reportsMenuOpen) return undefined;
    function onDocClick(e) {
      if (reportsMenuRef.current && !reportsMenuRef.current.contains(e.target)) {
        setReportsMenuOpen(false);
      }
    }
    function onKeyDown(e) {
      if (e.key === 'Escape') setReportsMenuOpen(false);
    }
    document.addEventListener('mousedown', onDocClick);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onDocClick);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [reportsMenuOpen]);

  const activeBook = books.find((b) => b.id === selectedBookId) || null;
  const explicitUrlRef = searchParams.get('ref') || '';

  const loadSavedNoteForRef = useCallback(async (normalizedRef, bId) => {
    skipNextAutosave.current = true;
    try {
      const res = await apiRequest(`/api/notes?bookId=${encodeURIComponent(bId)}`, {}, { onWakeup: setWakingUp });
      const match = (res.notes || []).find((n) => n.referenceKey === normalizedRef);
      skipNextAutosave.current = true;
      if (match) {
        setNoteFields({
          userObservations: match.userObservations || '',
          userInterpretation: match.userInterpretation || '',
          userApplication: match.userApplication || '',
          userNotes: match.userNotes || '',
          status: match.status || 'studying'
        });
        setCompareResult(match.compareResult || null);
      } else {
        setNoteFields({
          userObservations: '',
          userInterpretation: '',
          userApplication: '',
          userNotes: '',
          status: 'studying'
        });
        setCompareResult(null);
      }
    } catch {
      // Ignore transient load error
    }
  }, [setWakingUp]);

  const lookupPassage = useCallback(async (targetRef, bookOverride = selectedBookId, versionOverride = bibleVersion) => {
    if (!targetRef?.trim()) return;
    setLoadingPassage(true);
    setPassageError('');
    setTextAnalysis(null);

    try {
      const q = new URLSearchParams({
        ref: targetRef.trim(),
        bookId: bookOverride || '',
        version: versionOverride || 'kjv',
        includeWords: '1',
        includeXrefs: '1'
      });
      const data = await apiRequest(`/api/passage?${q.toString()}`, {}, { onWakeup: setWakingUp });
      setPassage(data);
      if (data.bookIds?.[0]) {
        setSelectedBookId(data.bookIds[0]);
      }
      await loadSavedNoteForRef(data.normalizedRef, data.bookIds?.[0] || bookOverride);
    } catch (err) {
      setPassageError(err.message);
    } finally {
      setLoadingPassage(false);
    }
  }, [selectedBookId, bibleVersion, setWakingUp, loadSavedNoteForRef]);

  useEffect(() => {
    if (!books.length) return;
    const targetBookId = paramBookId ? paramBookId.toUpperCase() : 'GEN';
    setSelectedBookId(targetBookId);
    if (explicitUrlRef) {
      setRefInput(explicitUrlRef);
      lookupPassage(explicitUrlRef, targetBookId);
      return;
    }
    setRefInput('');
    const b = books.find((bk) => bk.id === targetBookId) || books[0];
    if (b) {
      lookupPassage(b.singleChapter ? b.name : `${b.name} 1`, b.id);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [paramBookId, explicitUrlRef, workspaceKey, books]);

  // Load Q&A & Analysis history
  const refreshQaAndAnalyses = useCallback(async () => {
    try {
      const [qaRes, anRes] = await Promise.all([
        apiRequest('/api/ask/history', {}, { onWakeup: setWakingUp }),
        apiRequest('/api/analyses', {}, { onWakeup: setWakingUp })
      ]);
      setQaSessions(qaRes.sessions || []);
      setPastAnalyses(anRes.analyses || []);
    } catch {
      // ignore if offline
    }
  }, [setWakingUp]);

  useEffect(() => {
    refreshQaAndAnalyses();
  }, [refreshQaAndAnalyses, workspaceKey]);

  // Autosave notes debounced 900ms
  useEffect(() => {
    if (skipNextAutosave.current) {
      skipNextAutosave.current = false;
      return;
    }
    if (!passage?.normalizedRef) return;

    setSaveState('saving');
    if (autosaveTimer.current) clearTimeout(autosaveTimer.current);
    autosaveTimer.current = setTimeout(async () => {
      try {
        await apiRequest(
          '/api/notes',
          {
            method: 'PUT',
            body: JSON.stringify({
              reference: passage.normalizedRef,
              bookId: passage.bookIds?.[0] || selectedBookId,
              ...noteFields
            })
          },
          { onWakeup: setWakingUp }
        );
        setSaveState('saved');
      } catch {
        setSaveState('error');
      }
    }, 900);

    return () => {
      if (autosaveTimer.current) clearTimeout(autosaveTimer.current);
    };
  }, [noteFields, passage?.normalizedRef, passage?.bookIds, selectedBookId, setWakingUp]);

  async function handleRunTextAnalysis() {
    if (!passage?.normalizedRef) return;
    setShowTextEngine((s) => !s);
    if (!textAnalysis) {
      const data = await apiRequest(
        '/api/passage/analyze-text',
        {
          method: 'POST',
          body: JSON.stringify({ ref: passage.normalizedRef, bookId: selectedBookId })
        },
        { onWakeup: setWakingUp }
      );
      setTextAnalysis(data);
    }
  }

  async function handleCompareNotes() {
    if (!passage?.normalizedRef) return;
    setComparing(true);
    try {
      // Save latest edits first
      await apiRequest('/api/notes', {
        method: 'PUT',
        body: JSON.stringify({
          reference: passage.normalizedRef,
          bookId: passage.bookIds?.[0] || selectedBookId,
          ...noteFields
        })
      });
      const res = await apiRequest(
        '/api/notes/compare',
        {
          method: 'POST',
          body: JSON.stringify({ referenceKey: passage.normalizedRef })
        },
        { onWakeup: setWakingUp }
      );
      setCompareResult(res.comparison);
    } catch (err) {
      setPassageError(err.message);
    } finally {
      setComparing(false);
    }
  }

  async function handleAskSubmit(e) {
    e.preventDefault();
    const q = questionInput.trim();
    if (!q) return;
    setQaError('');
    setChatIbsConfirm(null);

    // Check if natural-language chat message is requesting a Mode C IBS analysis
    if (/\b(conduct|run|generate|do|start)\b.*\b(ibs|inductive|comprehensive\s+study|analysis)\b|\b(ibs\s+study|inductive\s+study)\b/i.test(q)) {
      try {
        const preview = await apiRequest(
          '/api/analyses/preview',
          {
            method: 'POST',
            body: JSON.stringify({ chatMessage: q, defaultBookId: selectedBookId })
          },
          { onWakeup: setWakingUp }
        );
        setChatIbsConfirm(preview);
        return;
      } catch (err) {
        setQaError(err.message);
        return;
      }
    }

    setAsking(true);
    try {
      const res = await apiRequest(
        '/api/ask',
        {
          method: 'POST',
          body: JSON.stringify({
            sessionId: currentSession?._id || null,
            bookId: selectedBookId,
            passageRef: passage?.normalizedRef || '',
            question: q
          })
        },
        { onWakeup: setWakingUp }
      );
      setCurrentSession(res.session);
      setQuestionInput('');
      refreshQaAndAnalyses();
    } catch (err) {
      setQaError(err.message);
    } finally {
      setAsking(false);
    }
  }

  function handleDeleteTextAnalysisItem({ scope, chapterIdx, key }) {
    setTextAnalysis((prev) => {
      if (!prev) return prev;
      const next = structuredClone(prev);
      const targetSubset = chapterIdx >= 0 && next.perChapter?.[chapterIdx]
        ? next.perChapter[chapterIdx]
        : next.wholeRange;
      if (!targetSubset) return prev;
      if (scope === 'repeatedPhrase') {
        targetSubset.repeatedPhrases = (targetSubset.repeatedPhrases || []).filter((p) => p.phrase !== key);
      } else if (scope === 'rankedKeyword') {
        targetSubset.rankedKeywords = (targetSubset.rankedKeywords || []).filter((w) => w.word !== key);
        targetSubset.allWords = (targetSubset.allWords || []).filter((w) => w.word !== key);
      } else if (scope === 'relatedForm') {
        targetSubset.relatedForms = (targetSubset.relatedForms || []).filter((f) => f.family !== key);
      }
      return next;
    });
  }

  async function handleDeleteCurrentNote() {
    if (!passage?.normalizedRef) return;
    if (autosaveTimer.current) clearTimeout(autosaveTimer.current);
    skipNextAutosave.current = true;
    try {
      await apiRequest(
        `/api/notes?referenceKey=${encodeURIComponent(passage.normalizedRef)}`,
        { method: 'DELETE' },
        { onWakeup: setWakingUp }
      );
    } catch (err) {
      if (err.status !== 404) {
        setPassageError(err.message);
        return;
      }
    }
    setNoteFields({
      userObservations: '',
      userInterpretation: '',
      userApplication: '',
      userNotes: '',
      status: 'studying'
    });
    setCompareResult(null);
    setSaveState('idle');
  }

  async function handleDeleteQaSession(sessionId) {
    setQaError('');
    try {
      await apiRequest(`/api/ask/${encodeURIComponent(sessionId)}`, { method: 'DELETE' }, { onWakeup: setWakingUp });
      if (currentSession?._id === sessionId) setCurrentSession(null);
      await refreshQaAndAnalyses();
    } catch (err) {
      setQaError(err.message);
    }
  }

  async function handleDeleteAnalysisJob(jobId) {
    setIbsError('');
    try {
      await apiRequest(`/api/analyses/${encodeURIComponent(jobId)}`, { method: 'DELETE' }, { onWakeup: setWakingUp });
      if (ibsJob?.jobId === jobId || ibsJob?._id === jobId) setIbsJob(null);
      await refreshQaAndAnalyses();
    } catch (err) {
      setIbsError(err.message);
    }
  }

  async function handlePreviewIbs() {
    setIbsError('');
    setIbsPreview(null);
    const target = refInput.trim() || passage?.normalizedRef;
    try {
      const prev = await apiRequest(
        '/api/analyses/preview',
        {
          method: 'POST',
          body: JSON.stringify({ referenceInput: target, defaultBookId: selectedBookId })
        },
        { onWakeup: setWakingUp }
      );
      setIbsPreview(prev);
    } catch (err) {
      setIbsError(err.message);
    }
  }

  async function handleStartIbs(targetRef) {
    setIbsError('');
    setIbsLoading(true);
    try {
      const job = await apiRequest(
        '/api/analyses',
        {
          method: 'POST',
          body: JSON.stringify({ referenceInput: targetRef, defaultBookId: selectedBookId })
        },
        { onWakeup: setWakingUp }
      );
      setChatIbsConfirm(null);
      setActiveTab('ibs');
      setIbsJob(job);
      if (job?.jobId) {
        navigate(`/analysis/${job.jobId}`);
      } else {
        setIbsError('Server did not return an analysis job ID.');
      }
    } catch (err) {
      setIbsError(err.message);
    } finally {
      setIbsLoading(false);
    }
  }

  const chapterButtons = activeBook
    ? Array.from({ length: activeBook.chapterCount }, (_, i) => i + 1)
    : [];
  const activeStudyChapter = passage?.verses?.[0]?.chapter || null;

  return (
    <main className="nb-container" style={{ padding: '24px 24px 60px', display: 'grid', gap: '20px' }}>
      {/* Top Book & Passage Control Bar */}
      <section className="nb-card" style={{ background: 'var(--bg-sand)', display: 'grid', gap: '14px' }}>
        <div style={{ display: 'flex', gap: '12px', flexWrap: 'wrap', alignItems: 'end' }}>
          <div style={{ flex: '1 1 180px', minWidth: 0 }}>
            <label className="nb-label" htmlFor="book-select" style={{ display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap' }}>
              <span>Book (66 Books of the Bible)</span>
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
              id="book-select"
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
                const nextId = e.target.value;
                setSelectedBookId(nextId);
                setRefInput('');
                const b = books.find((bk) => bk.id === nextId);
                if (b) {
                  lookupPassage(b.singleChapter ? b.name : `${b.name} 1`, nextId);
                }
              }}
            >
              {books.map((b) => (
                <option key={b.id} value={b.id}>
                  {workspaceMeta?.activeBookId === b.id ? '★ ' : studyingSet.has(b.id) ? '• ' : ''}
                  {b.name} ({b.chapterCount}ch)
                  {studyingSet.has(b.id) ? ' — Studying' : ''}
                </option>
              ))}
            </select>
          </div>

          <div style={{ flex: '0 1 165px', minWidth: 0 }}>
            <label className="nb-label" htmlFor="bible-version-select">Bible</label>
            <select
              id="bible-version-select"
              className="nb-select"
              value={bibleVersion}
              onChange={(e) => {
                const nextVer = e.target.value;
                setBibleVersion(nextVer);
                const target = refInput.trim()
                  || passage?.normalizedRef
                  || (activeBook?.singleChapter ? activeBook.name : `${activeBook?.name || 'Genesis'} 1`);
                lookupPassage(target, selectedBookId, nextVer);
              }}
            >
              <option value="kjv">KJV</option>
              <option value="amh">Amharic</option>
              <option value="gaz">Afaan Oromoo</option>
            </select>
          </div>

          <form
            style={{ flex: '2 1 250px', display: 'flex', gap: '10px', alignItems: 'end', flexWrap: 'wrap', minWidth: 0 }}
            onSubmit={(e) => {
              e.preventDefault();
              const target = refInput.trim()
                || passage?.normalizedRef
                || (activeBook?.singleChapter ? activeBook.name : `${activeBook?.name || 'Genesis'} 1`);
              lookupPassage(target, selectedBookId, bibleVersion);
            }}
          >
            <div style={{ flex: '1 1 180px', minWidth: 0 }}>
              <label className="nb-label" htmlFor="ref-input">
                Choose Any Chapter or Verses
              </label>
              <input
                id="ref-input"
                type="text"
                className="nb-input"
                value={refInput}
                onChange={(e) => setRefInput(e.target.value)}
                placeholder={
                  activeBook?.singleChapter
                    ? `e.g. ${activeBook.name} 1–10 or 4`
                    : `e.g. ${activeBook?.name || 'Genesis'} 1:1–10 or 1`
                }
              />
            </div>
            <button type="submit" className="nb-btn nb-btn-primary" disabled={loadingPassage}>
              {loadingPassage ? <Loader2 size={16} className="spin-icon" /> : <BookOpen size={16} />}
              Look up
            </button>
          </form>
        </div>

        <div style={{ fontSize: '0.84rem', color: 'var(--indigo-deep)' }}>
          {activeBook?.singleChapter ? (
            <>
              Tip: You can enter <strong>any verse or range</strong> in {activeBook.name} (for example{' '}
              <code>4</code>, <code>1–10</code>, or <code>{activeBook.name}</code> for the whole book).
            </>
          ) : (
            <>
              Tip: You can choose <strong>any chapter (1–{activeBook?.chapterCount || 'any'})</strong> or{' '}
              <strong>any verse numbers</strong> in {activeBook?.name || 'the selected book'} (for example{' '}
              <code>2</code> for a full chapter, <code>1:5</code> for one verse, <code>1:1–10</code> for a range, or{' '}
              <code>1–3</code> for multiple chapters).
            </>
          )}
        </div>

        {/* Direct Page Navigation Buttons (History, Background, IBS Analysis Reports) */}
        <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap', alignItems: 'center' }}>
          <Link to={`/background/${selectedBookId}`} className="nb-btn nb-btn-sm nb-btn-sand">
            <Compass size={15} /> Book Background (Mode A)
          </Link>

          <Link to={`/read/${selectedBookId}`} className="nb-btn nb-btn-sm">
            <BookText size={15} /> Open in Bible Reader
          </Link>

          <Link to="/history" className="nb-btn nb-btn-sm">
            <History size={15} /> Study History
          </Link>

          {pastAnalyses.length === 1 ? (
            <Link
              to={`/analysis/${pastAnalyses[0]._id}`}
              className="nb-btn nb-btn-sm nb-btn-primary"
              title={`Open IBS report for ${pastAnalyses[0].normalizedRef}`}
            >
              <FileText size={15} /> IBS Analysis Reports (1)
            </Link>
          ) : pastAnalyses.length > 1 ? (
            <div ref={reportsMenuRef} style={{ position: 'relative' }}>
              <button
                type="button"
                className="nb-btn nb-btn-sm nb-btn-primary"
                onClick={() => setReportsMenuOpen((v) => !v)}
                aria-expanded={reportsMenuOpen}
              >
                <FileText size={15} /> IBS Analysis Reports ({pastAnalyses.length}) <ChevronDown size={13} />
              </button>

              {reportsMenuOpen && (
                <div className="nb-card nb-inline-dropdown">
                  <div className="nb-label" style={{ margin: 0 }}>
                    Open IBS Report Page
                  </div>
                  <div style={{ display: 'grid', gap: '6px', maxHeight: '240px', overflowY: 'auto' }}>
                    {pastAnalyses.map((a) => (
                      <Link
                        key={a._id}
                        to={`/analysis/${a._id}`}
                        className="nb-btn nb-btn-sm"
                        style={{ justifyContent: 'space-between' }}
                        onClick={() => setReportsMenuOpen(false)}
                      >
                        <span>{a.normalizedRef}</span>
                        <span className="mono" style={{ fontSize: '0.7rem' }}>
                          {a.status} →
                        </span>
                      </Link>
                    ))}
                  </div>
                  <Link
                    to="/history#ibs-reports"
                    className="mono"
                    style={{ fontSize: '0.74rem', fontWeight: 700, paddingTop: '4px', borderTop: '1.5px solid var(--ink-black)' }}
                    onClick={() => setReportsMenuOpen(false)}
                  >
                    Manage all in History →
                  </Link>
                </div>
              )}
            </div>
          ) : (
            <Link to="/history#ibs-reports" className="nb-btn nb-btn-sm">
              <FileText size={15} /> IBS Analysis Reports (0)
            </Link>
          )}
        </div>

        {chapterButtons.length > 1 && (
          <div
            className="nb-chapter-grid"
            style={
              chapterButtons.length > 70
                ? { maxHeight: '165px', overflowY: 'auto', padding: '4px' }
                : undefined
            }
          >
            <span className="mono" style={{ fontSize: '0.74rem', fontWeight: 700, marginRight: '4px' }}>
              Chapters:
            </span>
            {chapterButtons.map((ch) => (
              <button
                key={ch}
                type="button"
                className={`nb-chapter-btn ${activeStudyChapter === ch ? 'is-active' : ''}`}
                onClick={() => {
                  const r = `${activeBook.name} ${ch}`;
                  setRefInput('');
                  lookupPassage(r, selectedBookId);
                }}
              >
                {ch}
              </button>
            ))}
          </div>
        )}
      </section>

      {passageError && (
        <div className="nb-alert nb-alert-error">
          <div>{passageError}</div>
        </div>
      )}

      <SaveBookPrompt bookId={selectedBookId} bookName={activeBook?.name || selectedBookId} />

      {/* Mode Switcher Tabs */}
      <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap' }}>
        <button
          type="button"
          className={`nb-btn ${activeTab === 'read' ? 'nb-btn-green' : ''}`}
          onClick={() => setActiveTab('read')}
        >
          <BookOpen size={16} /> 1. Read KJV &amp; My Notes
        </button>
        <button
          type="button"
          className={`nb-btn ${activeTab === 'qa' ? 'nb-btn-primary' : ''}`}
          onClick={() => setActiveTab('qa')}
        >
          <MessageSquare size={16} /> 2. Ask Questions (Mode B)
        </button>
        <button
          type="button"
          className={`nb-btn ${activeTab === 'ibs' ? 'nb-btn-primary' : ''}`}
          onClick={() => {
            setActiveTab('ibs');
            handlePreviewIbs();
          }}
        >
          <Sparkles size={16} /> 3. Comprehensive IBS Analysis (Mode C)
        </button>
      </div>

      {/* TAB 1: Read KJV & Autosaved Independent Notes */}
      {activeTab === 'read' && (
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 340px), 1fr))',
            gap: '22px',
            alignItems: 'start'
          }}
        >
          <div style={{ display: 'grid', gap: '16px' }}>
            {passage && (
              <KjvVerseBlock
                verses={passage.verses}
                normalizedRef={passage.normalizedRef}
                version={passage.version || bibleVersion}
                translationLabel={passage.translationLabel}
                copyrightNotice={passage.copyrightNotice}
                unavailableMessage={passage.unavailableMessage}
              />
            )}

            {passage && (
              <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap' }}>
                <button type="button" className="nb-btn nb-btn-sm" onClick={handleRunTextAnalysis}>
                  <BarChart3 size={14} /> {showTextEngine ? 'Hide' : 'Show'} Word &amp; Phrase Engine
                </button>
                <button type="button" className="nb-btn nb-btn-sm" onClick={() => setShowLanguages((s) => !s)}>
                  <Languages size={14} /> {showLanguages ? 'Hide' : 'Show'} STEPBible Hebrew/Greek
                </button>
                <button type="button" className="nb-btn nb-btn-sm" onClick={() => setShowXrefs((s) => !s)}>
                  <BookOpen size={14} /> {showXrefs ? 'Hide' : 'Show'} Cross-References
                </button>
              </div>
            )}

            {showTextEngine && textAnalysis && (
              <TextAnalysisPanel analysis={textAnalysis} onDeleteItem={handleDeleteTextAnalysisItem} />
            )}

            {showLanguages && passage?.stepWords && (
              <div className="nb-card">
                <div style={{ display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: '8px', marginBottom: '10px' }}>
                  <strong>Original Languages (STEPBible · Tyndale House CC BY 4.0)</strong>
                  <span className="mono" style={{ fontSize: '0.74rem' }}>Textus Receptus prioritized for KJV</span>
                </div>
                {!passage.stepWords.available ? (
                  <p style={{ margin: 0 }}>{passage.stepWords.reason || 'Original-language data unavailable.'}</p>
                ) : (
                  <div style={{ display: 'grid', gap: '10px', maxHeight: '360px', overflowY: 'auto' }}>
                    {passage.stepWords.verses.map((vr) => (
                      <div key={vr.ref} style={{ borderBottom: '1.5px dashed var(--ink-black)', paddingBottom: '8px' }}>
                        <div className="mono" style={{ fontWeight: 800, marginBottom: '4px' }}>{vr.ref}</div>
                        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px' }}>
                          {vr.words.map((w, wi) => (
                            <span
                              key={wi}
                              style={{
                                border: '1.5px solid var(--ink-black)',
                                background: w.trVariantNote ? 'var(--peach-warm)' : 'var(--cream-warm)',
                                padding: '4px 8px',
                                fontSize: '0.78rem'
                              }}
                              title={w.lexiconMeaning || w.gloss}
                            >
                              <strong>{w.word}</strong> ({w.translit}) ·{' '}
                              <span className="mono">{w.grammar}</span> · “{w.gloss}”
                              {w.trVariantNote && <em style={{ display: 'block', fontSize: '0.7rem' }}>{w.trVariantNote}</em>}
                            </span>
                          ))}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            {showXrefs && passage?.crossReferences && (
              <div className="nb-card">
                <strong style={{ display: 'block', marginBottom: '10px' }}>
                  Cross-References (OpenBible.info CC BY 4.0 · KJV Text)
                </strong>
                {passage.crossReferences.byVerse?.length > 0 ? (
                  <div style={{ display: 'grid', gap: '10px', maxHeight: '340px', overflowY: 'auto' }}>
                    {passage.crossReferences.byVerse.map((item) => (
                      <div key={item.sourceRef} style={{ borderBottom: '1px dashed #aaa', paddingBottom: '8px' }}>
                        <div className="mono" style={{ fontWeight: 800, marginBottom: '4px' }}>{item.sourceRef}</div>
                        {item.references.map((r) => (
                          <div key={r.ref} style={{ fontSize: '0.84rem', marginBottom: '4px' }}>
                            <span className="nb-pill nb-pill-green" style={{ boxShadow: 'none', fontSize: '0.68rem', marginRight: '6px' }}>
                              {r.ref}
                            </span>
                            {r.kjvText}
                          </div>
                        ))}
                      </div>
                    ))}
                  </div>
                ) : (
                  <p style={{ margin: 0, fontSize: '0.88rem' }}>No cross-references indexed for this selection.</p>
                )}
              </div>
            )}
          </div>

          {/* Right Column: Independent Study Notes (Autosaved) */}
          <div className="nb-card" style={{ display: 'grid', gap: '14px' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '8px' }}>
              <div>
                <span className="nb-pill nb-pill-green" style={{ marginBottom: '4px' }}>
                  Independent Study First
                </span>
                <h2 style={{ margin: 0, fontSize: '1.25rem', fontWeight: 800 }}>
                  My Study Notes {passage?.normalizedRef ? `— ${passage.normalizedRef}` : ''}
                </h2>
              </div>
              <span className="mono" style={{ fontSize: '0.76rem', fontWeight: 700 }}>
                {saveState === 'saving' && 'Saving...'}
                {saveState === 'saved' && '✓ Saved to cloud'}
                {saveState === 'error' && 'Save error'}
              </span>
            </div>

            <div style={{ fontSize: '0.82rem', color: 'var(--indigo-deep)', background: 'var(--bg-sand)', padding: '8px 10px', border: '1.5px solid var(--ink-black)' }}>
              Privacy notice: Your personal notes stay in your private workspace and are never sent to
              Gemini AI unless you explicitly click “Compare My Notes” below.
            </div>

            <div>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '4px' }}>
                <label className="nb-label" style={{ margin: 0 }} htmlFor="obs-notes">1. My Observations (What does the text say?)</label>
                {noteFields.userObservations && (
                  <button
                    type="button"
                    className="nb-btn nb-btn-sm"
                    style={{ padding: '2px 7px', fontSize: '0.72rem' }}
                    onClick={() => setNoteFields((f) => ({ ...f, userObservations: '' }))}
                  >
                    <Trash2 size={11} /> Clear
                  </button>
                )}
              </div>
              <textarea
                id="obs-notes"
                className="nb-textarea"
                rows={4}
                value={noteFields.userObservations}
                onChange={(e) => setNoteFields((f) => ({ ...f, userObservations: e.target.value }))}
                placeholder="Repeated words, contrasts, commands, questions, connectors..."
              />
            </div>

            <div>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '4px' }}>
                <label className="nb-label" style={{ margin: 0 }} htmlFor="interp-notes">2. My Interpretation (What did it mean?)</label>
                {noteFields.userInterpretation && (
                  <button
                    type="button"
                    className="nb-btn nb-btn-sm"
                    style={{ padding: '2px 7px', fontSize: '0.72rem' }}
                    onClick={() => setNoteFields((f) => ({ ...f, userInterpretation: '' }))}
                  >
                    <Trash2 size={11} /> Clear
                  </button>
                )}
              </div>
              <textarea
                id="interp-notes"
                className="nb-textarea"
                rows={3}
                value={noteFields.userInterpretation}
                onChange={(e) => setNoteFields((f) => ({ ...f, userInterpretation: e.target.value }))}
                placeholder="Main point in context, questions to verify..."
              />
            </div>

            <div>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '4px' }}>
                <label className="nb-label" style={{ margin: 0 }} htmlFor="app-notes">3. My Application (How does it apply?)</label>
                {noteFields.userApplication && (
                  <button
                    type="button"
                    className="nb-btn nb-btn-sm"
                    style={{ padding: '2px 7px', fontSize: '0.72rem' }}
                    onClick={() => setNoteFields((f) => ({ ...f, userApplication: '' }))}
                  >
                    <Trash2 size={11} /> Clear
                  </button>
                )}
              </div>
              <textarea
                id="app-notes"
                className="nb-textarea"
                rows={3}
                value={noteFields.userApplication}
                onChange={(e) => setNoteFields((f) => ({ ...f, userApplication: e.target.value }))}
                placeholder="Truth to believe, attitude to adjust, obedience step..."
              />
            </div>

            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '10px' }}>
              <label style={{ display: 'inline-flex', alignItems: 'center', gap: '8px', fontWeight: 700, fontSize: '0.88rem', cursor: 'pointer' }}>
                <input
                  type="checkbox"
                  checked={noteFields.status === 'completed'}
                  onChange={(e) =>
                    setNoteFields((f) => ({ ...f, status: e.target.checked ? 'completed' : 'studying' }))
                  }
                />
                Mark passage completed
              </label>

              <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
                {passage?.normalizedRef && (
                  <button
                    type="button"
                    className="nb-btn nb-btn-sm"
                    onClick={handleDeleteCurrentNote}
                    title="Delete saved notes for this passage"
                  >
                    <Trash2 size={14} /> Delete Note
                  </button>
                )}
                <button
                  type="button"
                  className="nb-btn nb-btn-sm"
                  onClick={handleCompareNotes}
                  disabled={comparing}
                >
                  <GitCompare size={14} /> {comparing ? 'Comparing...' : 'Compare My Notes'}
                </button>
                <button
                  type="button"
                  className="nb-btn nb-btn-sm nb-btn-primary"
                  onClick={() => {
                    setActiveTab('ibs');
                    handlePreviewIbs();
                  }}
                >
                  <Sparkles size={14} /> Ready for IBS Analysis →
                </button>
              </div>
            </div>

            {compareResult && (
              <div style={{ border: '2px solid var(--ink-black)', background: 'var(--surface-accent-tint)', padding: '14px' }}>
                <div style={{ fontWeight: 800, marginBottom: '8px' }}>
                  Comparison Coach
                </div>
                {compareResult.affirmedObservations?.length > 0 && (
                  <div style={{ marginBottom: '8px', fontSize: '0.88rem' }}>
                    <strong>What you observed faithfully:</strong>
                    <ul style={{ margin: '4px 0', paddingLeft: '18px' }}>
                      {compareResult.affirmedObservations.map((a, i) => <li key={i}>{a}</li>)}
                    </ul>
                  </div>
                )}
                {compareResult.missedDetails?.length > 0 && (
                  <div style={{ marginBottom: '8px', fontSize: '0.88rem' }}>
                    <strong>Details to revisit in the text:</strong>
                    <ul style={{ margin: '4px 0', paddingLeft: '18px' }}>
                      {compareResult.missedDetails.map((m, i) => (
                        <li key={i}><strong className="mono">{m.verseRef}:</strong> {m.detail}</li>
                      ))}
                    </ul>
                  </div>
                )}
                <p style={{ margin: '0 0 6px', fontSize: '0.88rem' }}>{compareResult.interpretationCheck}</p>
                <p style={{ margin: 0, fontSize: '0.86rem', fontWeight: 700 }}>{compareResult.encouragingNextStep}</p>
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 2: Questions & Answers (Mode B ONLY) */}
      {activeTab === 'qa' && (
        <section className="qa-grid-layout">
          <div className="nb-card" style={{ display: 'grid', gap: '10px' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <strong>Q&amp;A Threads</strong>
              <button
                type="button"
                className="nb-btn nb-btn-sm nb-btn-sand"
                onClick={() => setCurrentSession(null)}
              >
                + New
              </button>
            </div>
            {qaSessions.length > 0 ? (
              <div style={{ display: 'grid', gap: '6px' }}>
                {qaSessions.map((s) => (
                  <div key={s._id} style={{ display: 'flex', gap: '4px', alignItems: 'stretch' }}>
                    <button
                      type="button"
                      className={`nb-btn nb-btn-sm ${currentSession?._id === s._id ? 'nb-btn-primary' : ''}`}
                      style={{ flex: 1, minWidth: 0, justifyContent: 'flex-start', textAlign: 'left' }}
                      onClick={() => setCurrentSession(s)}
                    >
                      <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                        {s.title}
                      </span>
                    </button>
                    <button
                      type="button"
                      className="nb-btn nb-btn-sm"
                      style={{ padding: '4px 7px' }}
                      title={`Delete Q&A thread "${s.title}"`}
                      aria-label={`Delete Q&A thread ${s.title}`}
                      onClick={() => handleDeleteQaSession(s._id)}
                    >
                      <Trash2 size={12} />
                    </button>
                  </div>
                ))}
              </div>
            ) : (
              <p style={{ margin: 0, fontSize: '0.84rem' }}>No saved Q&amp;A threads yet.</p>
            )}
          </div>

          <div className="nb-card" style={{ display: 'grid', gap: '16px' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: '8px' }}>
              <span className="nb-pill nb-pill-purple">Mode B · Direct Questions &amp; Answers</span>
              <span className="mono" style={{ fontSize: '0.78rem' }}>
                Context: {activeBook?.name || 'General'} {passage?.normalizedRef ? `(${passage.normalizedRef})` : ''}
              </span>
            </div>

            {qaError && <div className="nb-alert nb-alert-error">{qaError}</div>}

            {chatIbsConfirm && (
              <div className="nb-card-sand" style={{ display: 'grid', gap: '10px' }}>
                <strong>
                  {chatIbsConfirm.needsClarification
                    ? 'Clarify Scripture Reference'
                    : 'Confirm Comprehensive IBS Analysis'}
                </strong>
                {chatIbsConfirm.needsClarification ? (
                  <p style={{ margin: 0 }}>{chatIbsConfirm.error}</p>
                ) : (
                  <>
                    <p style={{ margin: 0 }}>
                      Understood exact passage: <strong>{chatIbsConfirm.normalizedRef}</strong> ({chatIbsConfirm.verseCount}{' '}
                      verses across {chatIbsConfirm.chapterCount} chapter(s), ~{chatIbsConfirm.estimatedAiCalls} AI call(s)).
                    </p>
                    {chatIbsConfirm.highQuotaWarning && (
                      <div className="nb-alert nb-alert-info" style={{ fontSize: '0.84rem' }}>
                        {chatIbsConfirm.highQuotaWarning}
                      </div>
                    )}
                    <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap' }}>
                      <button
                        type="button"
                        className="nb-btn nb-btn-sm nb-btn-green"
                        disabled={ibsLoading}
                        onClick={() => handleStartIbs(chatIbsConfirm.normalizedRef)}
                      >
                        <Play size={14} /> Confirm &amp; Run IBS Analysis
                      </button>
                      <button
                        type="button"
                        className="nb-btn nb-btn-sm"
                        onClick={() => setChatIbsConfirm(null)}
                      >
                        Cancel
                      </button>
                    </div>
                  </>
                )}
              </div>
            )}

            {/* Thread Messages */}
            <div style={{ display: 'grid', gap: '14px' }}>
              {(currentSession?.messages || []).map((msg, idx) => (
                <div
                  key={idx}
                  style={{
                    border: '2px solid var(--ink-black)',
                    background: msg.role === 'user' ? 'var(--peach-warm)' : 'var(--surface-card)',
                    padding: '14px 16px'
                  }}
                >
                  <div className="mono" style={{ fontSize: '0.74rem', fontWeight: 800, marginBottom: '6px' }}>
                    {msg.role === 'user' ? 'YOU ASKED' : 'ANSWER'}
                  </div>
                  <p style={{ margin: '0 0 10px', whiteSpace: 'pre-wrap' }}>{msg.content}</p>

                  {msg.structuredAnswer?.historicalAndContextNotes && (
                    <p style={{ margin: '0 0 10px', fontSize: '0.9rem', color: 'var(--indigo-deep)' }}>
                      <strong>Context &amp; History:</strong> {msg.structuredAnswer.historicalAndContextNotes}
                    </p>
                  )}

                  {msg.verifiedScripture?.length > 0 && (
                    <div style={{ display: 'grid', gap: '8px', marginBottom: '10px' }}>
                      {msg.verifiedScripture.map((vs, vi) => (
                        <div key={vi} style={{ borderLeft: '4px solid var(--green-forest)', paddingLeft: '10px', fontSize: '0.88rem' }}>
                          <span className="nb-pill nb-pill-green" style={{ boxShadow: 'none', fontSize: '0.68rem', marginRight: '6px' }}>
                            {vs.ref}
                          </span>
                          <span>{vs.verses.map((v) => `${v.ref}: "${v.text}"`).join(' ')}</span>
                        </div>
                      ))}
                    </div>
                  )}

                  {msg.structuredAnswer?.languageInsights?.length > 0 && (
                    <div style={{ marginBottom: '10px', fontSize: '0.86rem' }}>
                      <strong>Original Language Notes:</strong>
                      <ul style={{ margin: '4px 0', paddingLeft: '18px' }}>
                        {msg.structuredAnswer.languageInsights.map((li, i) => (
                          <li key={i}>
                            <strong>{li.originalWord}</strong> ({li.transliteration}, <span className="mono">{li.parsing}</span>) — {li.lexiconMeaning} ({li.reference})
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}

                  {msg.structuredAnswer?.scholarlyDisagreements?.length > 0 && (
                    <div style={{ marginBottom: '10px', fontSize: '0.86rem', background: 'var(--bg-sand)', padding: '8px 10px', border: '1.5px solid var(--ink-black)' }}>
                      <strong>Scholarly Perspectives:</strong>
                      {msg.structuredAnswer.scholarlyDisagreements.map((sd, i) => (
                        <div key={i}><strong>{sd.topic}:</strong> {sd.perspectives}</div>
                      ))}
                    </div>
                  )}

                  {msg.role === 'assistant' && (
                    <SourceList sources={msg.sources || []} researchStatus={msg.researchStatus} />
                  )}

                  {msg.structuredAnswer?.followUpSuggestions?.length > 0 && (
                    <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap', marginTop: '10px' }}>
                      {msg.structuredAnswer.followUpSuggestions.map((fu, i) => (
                        <button
                          key={i}
                          type="button"
                          className="nb-btn nb-btn-sm"
                          onClick={() => setQuestionInput(fu)}
                        >
                          {fu}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              ))}
            </div>

            <form onSubmit={handleAskSubmit} style={{ display: 'grid', gap: '10px' }}>
              <textarea
                className="nb-textarea"
                rows={3}
                value={questionInput}
                onChange={(e) => setQuestionInput(e.target.value)}
                placeholder={
                  activeBook?.singleChapter
                    ? `Ask a question about ${activeBook.name} (e.g., "What is the main message here?" or "What does verse 4 mean in context?") or say "I have finished studying ${activeBook.name} 1–10. Conduct a comprehensive IBS study."`
                    : `Ask a question about ${activeBook?.name || 'this book'} (e.g., "What is the main message here?" or "What does this verse or word mean?") or say "I have finished studying ${activeBook?.name || 'Genesis'} 1:1–10. Conduct a comprehensive IBS study."`
                }
              />
              <div>
                <button type="submit" className="nb-btn nb-btn-primary" disabled={asking}>
                  {asking ? <Loader2 size={16} className="spin-icon" /> : <MessageSquare size={16} />}
                  {asking ? 'Researching & Answering...' : 'Ask Question'}
                </button>
              </div>
            </form>
          </div>
        </section>
      )}

      {/* TAB 3: Comprehensive IBS Analysis (Mode C ONLY) */}
      {activeTab === 'ibs' && (
        <section className="nb-card" style={{ display: 'grid', gap: '16px' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '10px' }}>
            <div>
              <span className="nb-pill nb-pill-purple" style={{ marginBottom: '6px' }}>
                Mode C · Comprehensive IBS Analysis
              </span>
              <h2 style={{ margin: 0, fontSize: '1.35rem', fontWeight: 800 }}>
                Analyze Exact Passage Range
              </h2>
            </div>
            <button type="button" className="nb-btn nb-btn-sm" onClick={handlePreviewIbs}>
              Refresh Range Preview
            </button>
          </div>

          {ibsError && <div className="nb-alert nb-alert-error">{ibsError}</div>}

          {ibsPreview?.ok && (
            <div className="nb-card-sand" style={{ display: 'grid', gap: '12px' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: '10px' }}>
                <div>
                  <div className="mono" style={{ fontSize: '0.76rem', fontWeight: 700 }}>VALIDATED EXACT PASSAGE</div>
                  <div style={{ fontSize: '1.35rem', fontWeight: 800 }}>{ibsPreview.normalizedRef}</div>
                </div>
                <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', alignItems: 'center' }}>
                  <span className="nb-pill">{ibsPreview.verseCount} verses</span>
                  <span className="nb-pill">{ibsPreview.chunkCount} section(s)</span>
                  <span className="nb-pill nb-pill-purple">~{ibsPreview.estimatedAiCalls} AI call(s)</span>
                </div>
              </div>

              {ibsPreview.highQuotaWarning && (
                <div className="nb-alert nb-alert-info">
                  <div>{ibsPreview.highQuotaWarning}</div>
                </div>
              )}

              <div>
                <button
                  type="button"
                  className="nb-btn nb-btn-green"
                  disabled={ibsLoading}
                  onClick={() => handleStartIbs(ibsPreview.normalizedRef)}
                >
                  {ibsLoading ? <Loader2 size={16} className="spin-icon" /> : <Play size={16} />}
                  {ibsLoading ? 'Starting Job...' : `Start Comprehensive IBS Study (${ibsPreview.normalizedRef})`}
                </button>
              </div>
            </div>
          )}

          {ibsJob && (
            <div className="nb-alert nb-alert-success">
              <CheckCircle2 size={18} />
              <div>
                Started job for <strong>{ibsJob.normalizedRef}</strong>.{' '}
                <Link to={`/analysis/${ibsJob.jobId}`} style={{ fontWeight: 800 }}>
                  Open IBS Report View →
                </Link>
              </div>
            </div>
          )}

          <div>
            <h3 style={{ margin: '8px 0', fontSize: '1.05rem', fontWeight: 800 }}>
              Saved IBS Reports in This Workspace
            </h3>
            {pastAnalyses.length > 0 ? (
              <div style={{ display: 'grid', gap: '8px' }}>
                {pastAnalyses.map((a) => (
                  <div key={a._id} style={{ display: 'flex', gap: '6px', alignItems: 'stretch' }}>
                    <Link
                      to={`/analysis/${a._id}`}
                      className="nb-btn nb-btn-sm"
                      style={{ flex: 1, minWidth: 0, justifyContent: 'space-between', flexWrap: 'wrap' }}
                    >
                      <span>{a.normalizedRef} ({a.verseCount} vv)</span>
                      <span className="mono" style={{ fontSize: '0.74rem' }}>
                        {a.status} · {a.completedChunks}/{a.totalChunks}
                      </span>
                    </Link>
                    <button
                      type="button"
                      className="nb-btn nb-btn-sm"
                      title={`Delete IBS report ${a.normalizedRef}`}
                      aria-label={`Delete IBS report ${a.normalizedRef}`}
                      onClick={() => handleDeleteAnalysisJob(a._id)}
                    >
                      <Trash2 size={13} />
                    </button>
                  </div>
                ))}
              </div>
            ) : (
              <p style={{ margin: 0, fontSize: '0.88rem' }}>No IBS reports generated yet.</p>
            )}
          </div>
        </section>
      )}
    </main>
  );
}
