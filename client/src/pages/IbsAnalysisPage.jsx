import React, { useEffect, useState, useCallback } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowLeft,
  BookOpen,
  GitCompare,
  Loader2,
  Play,
  Sparkles,
  Trash2
} from 'lucide-react';
import { useWorkspace } from '../context/WorkspaceContext.jsx';
import { apiRequest } from '../utils/api.js';
import KjvVerseBlock from '../components/KjvVerseBlock.jsx';
import TextAnalysisPanel from '../components/TextAnalysisPanel.jsx';
import SourceList from '../components/SourceList.jsx';

const OBS_CATEGORIES = [
  ['repeatedIdeasAndThemes', 'Repeated Ideas & Themes'],
  ['importantWordsUnrepeated', 'Important Unrepeated Words'],
  ['people', 'People, Speakers & Addressees'],
  ['placesAndGeography', 'Places & Geography'],
  ['eventsAndActions', 'Events, Actions & Sequence'],
  ['commandsAndInstructions', 'Commands & Instructions'],
  ['promisesAndWarnings', 'Promises & Warnings'],
  ['comparisonsAndContrasts', 'Comparisons & Contrasts'],
  ['causeAndEffect', 'Cause & Effect'],
  ['questionsAndAnswers', 'Questions & Answers'],
  ['timeReferences', 'Past, Present & Future Time Expressions'],
  ['connectingWords', 'Connecting Words (therefore, because, but, for, then)'],
  ['literaryStructure', 'Literary Structure & Transitions'],
  ['quotationsAndRhetoricalDetails', 'Quotations, Rhetorical Devices & Textual Details']
];

const APP_CATEGORIES = [
  ['aboutGodHumanNatureFaith', 'What It Teaches About God, Human Nature & Faith'],
  ['spiritualPrinciples', 'Spiritual Principles'],
  ['commandsToObey', 'Commands to Obey'],
  ['promisesToTrust', 'Promises to Trust'],
  ['warningsToConsider', 'Warnings to Consider'],
  ['attitudesAndBehaviours', 'Attitudes or Behaviours to Change'],
  ['christianLivingAndDailyDecisions', 'Christian Living & Daily Decisions']
];

function ItemList({ items = [], scope, sectionIndex, field, onDeleteItem, deleting }) {
  if (!items || items.length === 0) {
    return <p style={{ margin: 0, fontSize: '0.88rem', color: '#555' }}>None in this passage.</p>;
  }
  return (
    <div style={{ display: 'grid', gap: '8px' }}>
      {items.map((item, idx) => (
        <div
          key={idx}
          style={{
            borderLeft: `4px solid ${item.basis === 'Text' ? 'var(--green-forest)' : 'var(--purple-royal)'}`,
            paddingLeft: '10px',
            fontSize: '0.92rem',
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'flex-start',
            gap: '8px'
          }}
        >
          <div style={{ flex: 1 }}>
            <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap', marginBottom: '3px' }}>
              <span
                className={`nb-pill ${item.basis === 'Text' ? 'nb-pill-green' : 'nb-pill-purple'}`}
                style={{ boxShadow: 'none', fontSize: '0.66rem', padding: '2px 7px' }}
              >
                {item.basis || 'Text'}
              </span>
              {item.outsideRangeContext && (
                <span className="nb-pill" style={{ fontSize: '0.66rem', padding: '2px 7px' }}>
                  Context, outside your range
                </span>
              )}
              {(item.verseRefs || []).map((vr) => (
                <span key={vr} className="nb-pill" style={{ fontSize: '0.66rem', padding: '2px 7px' }}>
                  {vr}
                </span>
              ))}
              {(item.sourceIds || []).map((sid) => (
                <span key={sid} className="nb-pill nb-pill-deep" style={{ fontSize: '0.66rem', padding: '2px 7px' }}>
                  {sid}
                </span>
              ))}
            </div>
            <div>{item.point}</div>
          </div>
          {onDeleteItem && scope && field && (
            <button
              type="button"
              className="nb-btn nb-btn-sm"
              style={{ padding: '3px 7px', flexShrink: 0 }}
              title={`Delete ${scope} point`}
              aria-label={`Delete ${scope} point`}
              disabled={deleting}
              onClick={() => onDeleteItem({ scope, sectionIndex, field, itemIndex: idx })}
            >
              <Trash2 size={12} />
            </button>
          )}
        </div>
      ))}
    </div>
  );
}

export default function IbsAnalysisPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { setWakingUp } = useWorkspace();
  const [job, setJob] = useState(null);
  const [userNote, setUserNote] = useState(null);
  const [activeTab, setActiveTab] = useState('observation');
  const [sideBySide, setSideBySide] = useState(false);
  const [error, setError] = useState('');
  const [resuming, setResuming] = useState(false);
  const [deletingKey, setDeletingKey] = useState('');
  const [pollingStopped, setPollingStopped] = useState(false);

  const fetchJob = useCallback(async () => {
    try {
      const res = await apiRequest(`/api/analyses/${id}`, {}, { onWakeup: setWakingUp });
      setJob(res.analysis);
      setError('');
      if (res.analysis?.normalizedRef) {
        const notesRes = await apiRequest('/api/notes', {}, { onWakeup: setWakingUp });
        const matched = (notesRes.notes || []).find(
          (n) => n.referenceKey === res.analysis.normalizedRef
        );
        if (matched) setUserNote(matched);
      }
    } catch (err) {
      setError(err.message);
      if (err.status === 400 || err.status === 404 || err.status === 500) {
        setPollingStopped(true);
      }
    }
  }, [id, setWakingUp]);

  useEffect(() => {
    setPollingStopped(false);
    fetchJob();
  }, [fetchJob]);

  useEffect(() => {
    if (pollingStopped || !job || (job.status !== 'queued' && job.status !== 'running')) return undefined;
    const timer = setInterval(fetchJob, 2500);
    return () => clearInterval(timer);
  }, [job, pollingStopped, fetchJob]);

  async function handleResume() {
    setResuming(true);
    setError('');
    try {
      const res = await apiRequest(
        `/api/analyses/${id}/resume`,
        { method: 'POST' },
        { onWakeup: setWakingUp }
      );
      setJob(res.analysis);
      setTimeout(fetchJob, 1500);
    } catch (err) {
      setError(err.message);
    } finally {
      setResuming(false);
    }
  }

  async function handleDeleteReport() {
    setDeletingKey('report');
    setError('');
    try {
      await apiRequest(`/api/analyses/${id}`, { method: 'DELETE' }, { onWakeup: setWakingUp });
      navigate('/dashboard');
    } catch (err) {
      setError(err.message);
      setDeletingKey('');
    }
  }

  async function handleRemoveItem({ scope, sectionIndex, field, itemIndex, key }) {
    const opKey = `${scope}:${sectionIndex ?? ''}:${key ?? `${field ?? ''}:${itemIndex ?? ''}`}`;
    setDeletingKey(opKey);
    setError('');
    try {
      const res = await apiRequest(
        `/api/analyses/${id}/remove-item`,
        {
          method: 'PATCH',
          body: JSON.stringify({ scope, sectionIndex, field, itemIndex, key })
        },
        { onWakeup: setWakingUp }
      );
      setJob(res.analysis);
    } catch (err) {
      setError(err.message);
    } finally {
      setDeletingKey('');
    }
  }

  const report = job?.finalReport;
  const sections = report?.sections || [];

  return (
    <main className="nb-container" style={{ padding: '26px 24px 60px', display: 'grid', gap: '20px' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '10px' }}>
        <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', alignItems: 'center' }}>
          <Link to="/study" className="nb-btn nb-btn-sm">
            <ArrowLeft size={14} /> Study Workspace
          </Link>
          <span className="nb-pill nb-pill-purple">Mode C · Comprehensive IBS Analysis</span>
          {job?.modelUsed && (
            <span className="nb-pill">
              Model: {job.modelUsed} {job.fallbackUsed ? '(Fallback)' : ''}
            </span>
          )}
        </div>

        <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
          {job && (job.status === 'paused_rate_limit' || job.status === 'failed') && (
            <button type="button" className="nb-btn nb-btn-sm nb-btn-green" disabled={resuming || Boolean(deletingKey)} onClick={handleResume}>
              <Play size={14} /> {resuming ? 'Resuming...' : 'Resume Analysis'}
            </button>
          )}
          {job && (
            <button
              type="button"
              className="nb-btn nb-btn-sm"
              disabled={Boolean(deletingKey)}
              onClick={handleDeleteReport}
              title="Delete this entire IBS report"
            >
              <Trash2 size={14} /> {deletingKey === 'report' ? 'Deleting...' : 'Delete Report'}
            </button>
          )}
        </div>
      </div>

      {error && <div className="nb-alert nb-alert-error">{error}</div>}

      {job && (
        <section className="nb-card-purple">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '12px' }}>
            <div>
              <div className="mono" style={{ fontSize: '0.78rem', opacity: 0.9 }}>
                EXACT REQUESTED RANGE · {job.verseCount} VERSES
              </div>
              <h1 style={{ margin: '4px 0 0', fontSize: '2rem', fontWeight: 800 }}>
                {job.normalizedRef}
              </h1>
            </div>
            <div className="mono" style={{ fontSize: '0.88rem', fontWeight: 700 }}>
              Status: {job.status === 'paused_rate_limit' ? 'PAUSED (LIMIT / DEMAND)' : job.status.toUpperCase()} ({job.completedChunks}/{job.totalChunks} sections)
            </div>
          </div>
        </section>
      )}

      {job && (job.status === 'queued' || job.status === 'running') && (
        <div className="nb-card" style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
          <Loader2 size={22} className="spin-icon" />
          <div>
            <strong>Running Inductive Analysis ({job.completedChunks} of {job.totalChunks} sections complete)...</strong>
            <div style={{ fontSize: '0.86rem', color: 'var(--indigo-deep)' }}>
              Progress saves to MongoDB after each section. Refreshing or navigating away will not lose completed work.
            </div>
          </div>
        </div>
      )}

      {job && (job.status === 'paused_rate_limit' || job.status === 'failed') && (
        <div className="nb-alert nb-alert-error">
          <AlertTriangle size={20} />
          <div>
            <strong>{job.status === 'paused_rate_limit' ? 'Analysis paused:' : 'Analysis paused (error):'}</strong> {job.errorMessage}
            <div style={{ marginTop: '6px', fontSize: '0.85rem' }}>
              {job.completedChunks} of {job.totalChunks} sections are safely saved. Click <strong>Resume Analysis</strong> above to continue from the next unfinished section.
            </div>
          </div>
        </div>
      )}

      {report && (
        <>
          {report.verses?.length > 0 && (
            <KjvVerseBlock verses={report.verses} normalizedRef={report.normalizedRef} />
          )}

          {/* 6 Section 11 Tabs */}
          <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
            {[
              ['observation', '1. Observation'],
              ['interpretation', '2. Interpretation'],
              ['application', '3. Application'],
              ['discoveries', '4. Additional Discoveries'],
              ['xrefs', '5. Cross-References & Languages'],
              ['sources', `6. Sources (${report.sources?.length || 0})`]
            ].map(([key, label]) => (
              <button
                key={key}
                type="button"
                className={`nb-btn nb-btn-sm ${activeTab === key ? 'nb-btn-primary' : ''}`}
                onClick={() => setActiveTab(key)}
              >
                {label}
              </button>
            ))}
          </div>

          {/* TAB 1: OBSERVATION */}
          {activeTab === 'observation' && (
            <div style={{ display: 'grid', gap: '18px' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '10px' }}>
                <span className="nb-pill nb-pill-green">Text = Directly Stated · Inference = Reasoned</span>
                <button
                  type="button"
                  className="nb-btn nb-btn-sm nb-btn-sand"
                  onClick={() => setSideBySide((s) => !s)}
                >
                  <GitCompare size={14} /> {sideBySide ? 'Hide' : 'Side-by-Side Compare with'} My Observations
                </button>
              </div>

              {sideBySide && (
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(290px, 1fr))', gap: '16px' }}>
                  <div className="nb-card" style={{ background: 'var(--surface-accent-tint)' }}>
                    <h3 style={{ margin: '0 0 8px', fontSize: '1.05rem', fontWeight: 800 }}>
                      My Independent Observations
                    </h3>
                    {userNote?.userObservations ? (
                      <p style={{ margin: 0, whiteSpace: 'pre-wrap', fontSize: '0.92rem' }}>
                        {userNote.userObservations}
                      </p>
                    ) : (
                      <p style={{ margin: 0, fontSize: '0.88rem' }}>
                        No saved personal observations for {job.normalizedRef} yet. Write yours in the Study Workspace!
                      </p>
                    )}
                  </div>
                  <div className="nb-card">
                    <h3 style={{ margin: '0 0 8px', fontSize: '1.05rem', fontWeight: 800 }}>
                      AI Key Repeated Ideas &amp; Text Summary
                    </h3>
                    <p style={{ margin: '0 0 8px', fontSize: '0.9rem' }}>
                      {sections[0]?.aiResult?.observation?.repeatedWordsAndPhrasesNotes}
                    </p>
                    <ItemList items={sections[0]?.aiResult?.observation?.repeatedIdeasAndThemes} />
                  </div>
                </div>
              )}

              {report.textAnalysis && (
                <TextAnalysisPanel
                  analysis={report.textAnalysis}
                  deletingKey={deletingKey}
                  onDeleteItem={({ scope, chapterIdx, key }) =>
                    handleRemoveItem({ scope, sectionIndex: chapterIdx, key })
                  }
                />
              )}

              {sections.map((sec) => (
                <div key={sec.index} className="nb-card" style={{ display: 'grid', gap: '16px' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: '8px', borderBottom: '2px solid var(--ink-black)', paddingBottom: '8px' }}>
                    <h2 style={{ margin: 0, fontSize: '1.25rem', fontWeight: 800 }}>
                      Observation — {sec.label}
                    </h2>
                    <span className="mono" style={{ fontSize: '0.76rem' }}>Model: {sec.modelUsed}</span>
                  </div>

                  {sec.aiResult?.observation?.repeatedWordsAndPhrasesNotes && (
                    <div className="nb-alert nb-alert-info" style={{ fontSize: '0.9rem', display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '10px' }}>
                      <div>
                        <strong>Pattern &amp; Repetition Significance:</strong>{' '}
                        {sec.aiResult.observation.repeatedWordsAndPhrasesNotes}
                      </div>
                      <button
                        type="button"
                        className="nb-btn nb-btn-sm"
                        style={{ padding: '3px 7px', flexShrink: 0 }}
                        title="Delete repetition notes"
                        aria-label="Delete repetition notes"
                        disabled={Boolean(deletingKey)}
                        onClick={() => handleRemoveItem({ scope: 'observationNotes', sectionIndex: sec.index })}
                      >
                        <Trash2 size={12} />
                      </button>
                    </div>
                  )}

                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(300px, 1fr))', gap: '16px' }}>
                    {OBS_CATEGORIES.map(([field, label]) => (
                      <div key={field} style={{ border: '1.5px solid var(--ink-black)', padding: '12px 14px', background: 'var(--cream-warm)' }}>
                        <h3 style={{ margin: '0 0 8px', fontSize: '0.98rem', fontWeight: 800 }}>{label}</h3>
                        <ItemList
                          items={sec.aiResult?.observation?.[field]}
                          scope="observation"
                          sectionIndex={sec.index}
                          field={field}
                          onDeleteItem={handleRemoveItem}
                          deleting={Boolean(deletingKey)}
                        />
                      </div>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          )}

          {/* TAB 2: INTERPRETATION */}
          {activeTab === 'interpretation' && (
            <div style={{ display: 'grid', gap: '18px' }}>
              {sections.map((sec) => {
                const interp = sec.aiResult?.interpretation || {};
                return (
                  <div key={sec.index} className="nb-card" style={{ display: 'grid', gap: '16px' }}>
                    <h2 style={{ margin: 0, fontSize: '1.25rem', fontWeight: 800, borderBottom: '2px solid var(--ink-black)', paddingBottom: '8px' }}>
                      Interpretation — {sec.label}
                    </h2>

                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(300px, 1fr))', gap: '16px' }}>
                      <div style={{ border: '1.5px solid var(--ink-black)', padding: '12px 14px' }}>
                        <h3 style={{ margin: '0 0 8px', fontSize: '1rem', fontWeight: 800 }}>Immediate, Chapter &amp; Book Context</h3>
                        <ItemList items={interp.immediateChapterBookContext} scope="interpretation" sectionIndex={sec.index} field="immediateChapterBookContext" onDeleteItem={handleRemoveItem} deleting={Boolean(deletingKey)} />
                      </div>
                      <div style={{ border: '1.5px solid var(--ink-black)', padding: '12px 14px' }}>
                        <h3 style={{ margin: '0 0 8px', fontSize: '1rem', fontWeight: 800 }}>Historical &amp; Cultural Background</h3>
                        <ItemList items={interp.historicalAndCulturalBackground} scope="interpretation" sectionIndex={sec.index} field="historicalAndCulturalBackground" onDeleteItem={handleRemoveItem} deleting={Boolean(deletingKey)} />
                      </div>
                      <div style={{ border: '1.5px solid var(--ink-black)', padding: '12px 14px' }}>
                        <h3 style={{ margin: '0 0 8px', fontSize: '1rem', fontWeight: 800 }}>Author Intention &amp; Original Audience</h3>
                        <ItemList items={interp.authorIntentionAndAudience} scope="interpretation" sectionIndex={sec.index} field="authorIntentionAndAudience" onDeleteItem={handleRemoveItem} deleting={Boolean(deletingKey)} />
                      </div>
                      <div style={{ border: '1.5px solid var(--ink-black)', padding: '12px 14px' }}>
                        <h3 style={{ margin: '0 0 8px', fontSize: '1rem', fontWeight: 800 }}>Grammar &amp; Sentence Structure</h3>
                        <ItemList items={interp.grammarAndSentenceStructure} scope="interpretation" sectionIndex={sec.index} field="grammarAndSentenceStructure" onDeleteItem={handleRemoveItem} deleting={Boolean(deletingKey)} />
                      </div>
                      <div style={{ border: '1.5px solid var(--ink-black)', padding: '12px 14px' }}>
                        <h3 style={{ margin: '0 0 8px', fontSize: '1rem', fontWeight: 800 }}>Theological Ideas</h3>
                        <ItemList items={interp.theologicalIdeas} scope="interpretation" sectionIndex={sec.index} field="theologicalIdeas" onDeleteItem={handleRemoveItem} deleting={Boolean(deletingKey)} />
                      </div>
                    </div>

                    {/* Verse-by-verse */}
                    <div>
                      <h3 style={{ margin: '0 0 8px', fontSize: '1.08rem', fontWeight: 800 }}>Verse-by-Verse Exposition</h3>
                      <div style={{ display: 'grid', gap: '8px' }}>
                        {(interp.verseByVerseExposition || []).map((ve, i) => (
                          <div key={i} style={{ border: '1.5px solid var(--ink-black)', padding: '10px 12px', background: 'var(--cream-warm)' }}>
                            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '6px', marginBottom: '4px', flexWrap: 'wrap' }}>
                              <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
                                <span className="nb-pill nb-pill-green" style={{ boxShadow: 'none', fontSize: '0.68rem' }}>{ve.ref}</span>
                                <span className="nb-pill" style={{ fontSize: '0.68rem' }}>{ve.basis}</span>
                                {(ve.sourceIds || []).map((s) => (
                                  <span key={s} className="nb-pill nb-pill-deep" style={{ fontSize: '0.68rem' }}>{s}</span>
                                ))}
                              </div>
                              <button
                                type="button"
                                className="nb-btn nb-btn-sm"
                                style={{ padding: '3px 7px' }}
                                title={`Delete verse exposition ${ve.ref}`}
                                aria-label={`Delete verse exposition ${ve.ref}`}
                                disabled={Boolean(deletingKey)}
                                onClick={() => handleRemoveItem({ scope: 'interpretation', sectionIndex: sec.index, field: 'verseByVerseExposition', itemIndex: i })}
                              >
                                <Trash2 size={12} />
                              </button>
                            </div>
                            <div>{ve.exposition}</div>
                          </div>
                        ))}
                      </div>
                    </div>

                    {/* STEPBible Word Studies */}
                    <div>
                      <h3 style={{ margin: '0 0 8px', fontSize: '1.08rem', fontWeight: 800 }}>
                        Hebrew &amp; Greek Word Studies (STEPBible-Data)
                      </h3>
                      {interp.wordStudies?.length > 0 ? (
                        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))', gap: '10px' }}>
                          {interp.wordStudies.map((ws, i) => (
                            <div key={i} style={{ border: '2px solid var(--ink-black)', padding: '10px 12px', background: 'var(--surface-card)' }}>
                              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '6px' }}>
                                <div style={{ fontWeight: 800, fontSize: '1rem' }}>
                                  {ws.englishWord} — {ws.originalWord} ({ws.transliteration})
                                </div>
                                <button
                                  type="button"
                                  className="nb-btn nb-btn-sm"
                                  style={{ padding: '3px 7px' }}
                                  title={`Delete word study ${ws.englishWord}`}
                                  aria-label={`Delete word study ${ws.englishWord}`}
                                  disabled={Boolean(deletingKey)}
                                  onClick={() => handleRemoveItem({ scope: 'interpretation', sectionIndex: sec.index, field: 'wordStudies', itemIndex: i })}
                                >
                                  <Trash2 size={12} />
                                </button>
                              </div>
                              <div className="mono" style={{ fontSize: '0.76rem', color: 'var(--purple-royal)', margin: '3px 0' }}>
                                {ws.parsing} · Source: {ws.lexiconSource}
                              </div>
                              <p style={{ margin: '4px 0', fontSize: '0.88rem' }}>{ws.contextualMeaning}</p>
                              <div className="mono" style={{ fontSize: '0.72rem' }}>Refs: {(ws.verseRefs || []).join(', ')}</div>
                            </div>
                          ))}
                        </div>
                      ) : (
                        <p style={{ margin: 0 }}>Word studies unavailable for this section.</p>
                      )}
                    </div>

                    {/* Cross-refs & Difficult Passages */}
                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(300px, 1fr))', gap: '16px' }}>
                      <div>
                        <h3 style={{ margin: '0 0 8px', fontSize: '1.05rem', fontWeight: 800 }}>Cross-References &amp; Book Connections</h3>
                        {(interp.crossReferencesAndConnections || []).map((cr, i) => (
                          <div key={i} style={{ marginBottom: '10px', borderLeft: '4px solid var(--green-forest)', paddingLeft: '10px', fontSize: '0.9rem', display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '8px' }}>
                            <div>
                              <strong className="mono">{cr.targetRef}</strong>: {cr.connection}
                              {cr.verifiedKjvText && (
                                <div style={{ fontSize: '0.82rem', color: 'var(--indigo-deep)', marginTop: '3px' }}>
                                  KJV: “{cr.verifiedKjvText}”
                                </div>
                              )}
                            </div>
                            <button
                              type="button"
                              className="nb-btn nb-btn-sm"
                              style={{ padding: '3px 7px', flexShrink: 0 }}
                              title={`Delete cross-reference ${cr.targetRef}`}
                              aria-label={`Delete cross-reference ${cr.targetRef}`}
                              disabled={Boolean(deletingKey)}
                              onClick={() => handleRemoveItem({ scope: 'interpretation', sectionIndex: sec.index, field: 'crossReferencesAndConnections', itemIndex: i })}
                            >
                              <Trash2 size={12} />
                            </button>
                          </div>
                        ))}
                      </div>

                      <div>
                        <h3 style={{ margin: '0 0 8px', fontSize: '1.05rem', fontWeight: 800 }}>Difficult Passages &amp; Scholarly Views</h3>
                        {(interp.difficultPassagesAndViews || []).map((dp, i) => (
                          <div key={i} style={{ marginBottom: '10px', background: 'var(--bg-sand)', padding: '10px', border: '1.5px solid var(--ink-black)', fontSize: '0.9rem', display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '8px' }}>
                            <div>
                              <strong>{dp.issue}:</strong> {dp.scholarlyViews}
                            </div>
                            <button
                              type="button"
                              className="nb-btn nb-btn-sm"
                              style={{ padding: '3px 7px', flexShrink: 0 }}
                              title="Delete difficult passage view"
                              aria-label="Delete difficult passage view"
                              disabled={Boolean(deletingKey)}
                              onClick={() => handleRemoveItem({ scope: 'interpretation', sectionIndex: sec.index, field: 'difficultPassagesAndViews', itemIndex: i })}
                            >
                              <Trash2 size={12} />
                            </button>
                          </div>
                        ))}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {/* TAB 3: APPLICATION */}
          {activeTab === 'application' && (
            <div style={{ display: 'grid', gap: '18px' }}>
              {sections.map((sec) => (
                <div key={sec.index} className="nb-card" style={{ display: 'grid', gap: '16px' }}>
                  <h2 style={{ margin: 0, fontSize: '1.25rem', fontWeight: 800 }}>
                    Application — {sec.label}
                  </h2>
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(290px, 1fr))', gap: '14px' }}>
                    {APP_CATEGORIES.map(([field, label]) => (
                      <div key={field} style={{ border: '1.5px solid var(--ink-black)', padding: '12px 14px', background: 'var(--cream-warm)' }}>
                        <h3 style={{ margin: '0 0 8px', fontSize: '0.98rem', fontWeight: 800 }}>{label}</h3>
                        <ItemList
                          items={sec.aiResult?.application?.[field]}
                          scope="application"
                          sectionIndex={sec.index}
                          field={field}
                          onDeleteItem={handleRemoveItem}
                          deleting={Boolean(deletingKey)}
                        />
                      </div>
                    ))}
                  </div>
                  <div style={{ border: '2px solid var(--ink-black)', padding: '14px', background: 'var(--surface-accent-tint)' }}>
                    <h3 style={{ margin: '0 0 8px', fontSize: '1rem', fontWeight: 800 }}>
                      Questions for Personal Reflection
                    </h3>
                    <div style={{ display: 'grid', gap: '6px' }}>
                      {(sec.aiResult?.application?.reflectionQuestions || []).map((q, i) => (
                        <div key={i} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px' }}>
                          <span>• {q}</span>
                          <button
                            type="button"
                            className="nb-btn nb-btn-sm"
                            style={{ padding: '3px 7px', flexShrink: 0 }}
                            title="Delete reflection question"
                            aria-label="Delete reflection question"
                            disabled={Boolean(deletingKey)}
                            onClick={() => handleRemoveItem({ scope: 'application', sectionIndex: sec.index, field: 'reflectionQuestions', itemIndex: i })}
                          >
                            <Trash2 size={12} />
                          </button>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}

          {/* TAB 4: ADDITIONAL DISCOVERIES */}
          {activeTab === 'discoveries' && (
            <div style={{ display: 'grid', gap: '16px' }}>
              {report.synthesis && (
                <div className="nb-card-sand" style={{ display: 'grid', gap: '10px' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '10px' }}>
                    <h2 style={{ margin: 0, fontSize: '1.25rem', fontWeight: 800 }}>
                      <Sparkles size={18} style={{ verticalAlign: 'middle', marginRight: '6px' }} />
                      Multi-Section Synthesis
                    </h2>
                    <button
                      type="button"
                      className="nb-btn nb-btn-sm"
                      disabled={Boolean(deletingKey)}
                      onClick={() => handleRemoveItem({ scope: 'synthesis' })}
                    >
                      <Trash2 size={12} /> Delete Synthesis
                    </button>
                  </div>
                  <p style={{ margin: 0 }}><strong>Overall Summary:</strong> {report.synthesis.overallSummary}</p>
                  <p style={{ margin: 0 }}><strong>Structural Progression:</strong> {report.synthesis.structuralProgression}</p>
                  <p style={{ margin: 0 }}><strong>Central Theological Message:</strong> {report.synthesis.centralTheologicalMessage}</p>
                  <p style={{ margin: 0 }}><strong>Unified Application:</strong> {report.synthesis.unifiedApplicationSummary}</p>
                </div>
              )}

              {sections.map((sec) => (
                <div key={sec.index} className="nb-card" style={{ display: 'grid', gap: '10px' }}>
                  <h2 style={{ margin: 0, fontSize: '1.15rem', fontWeight: 800 }}>
                    Additional Discoveries — {sec.label}
                  </h2>
                  {(sec.aiResult?.additionalDiscoveries || []).length > 0 ? (
                    (sec.aiResult?.additionalDiscoveries || []).map((d, i) => (
                      <div key={i} style={{ borderLeft: '4px solid var(--purple-royal)', paddingLeft: '10px', display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '8px' }}>
                        <div>
                          <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap', marginBottom: '3px' }}>
                            <span className="nb-pill nb-pill-purple" style={{ boxShadow: 'none', fontSize: '0.68rem' }}>{d.category}</span>
                            <span className="nb-pill" style={{ fontSize: '0.68rem' }}>{d.basis}</span>
                            {(d.verseRefs || []).map((vr) => (
                              <span key={vr} className="nb-pill" style={{ fontSize: '0.68rem' }}>{vr}</span>
                            ))}
                          </div>
                          <div>{d.finding}</div>
                        </div>
                        <button
                          type="button"
                          className="nb-btn nb-btn-sm"
                          style={{ padding: '3px 7px', flexShrink: 0 }}
                          title="Delete discovery"
                          aria-label="Delete discovery"
                          disabled={Boolean(deletingKey)}
                          onClick={() => handleRemoveItem({ scope: 'discovery', sectionIndex: sec.index, itemIndex: i })}
                        >
                          <Trash2 size={12} />
                        </button>
                      </div>
                    ))
                  ) : (
                    <p style={{ margin: 0, fontSize: '0.88rem', color: '#555' }}>No additional discoveries in this section.</p>
                  )}
                </div>
              ))}
            </div>
          )}

          {/* TAB 5: CROSS-REFERENCES & ORIGINAL LANGUAGES */}
          {activeTab === 'xrefs' && (
            <div style={{ display: 'grid', gap: '18px' }}>
              <div className="nb-card">
                <h2 style={{ margin: '0 0 8px', fontSize: '1.2rem', fontWeight: 800 }}>
                  STEPBible Lexicon Terms ({report.stepTerms?.length || 0})
                </h2>
                <p className="mono" style={{ fontSize: '0.76rem', margin: '0 0 12px' }}>
                  {report.stepAttribution}
                </p>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(260px, 1fr))', gap: '10px' }}>
                  {(report.stepTerms || []).slice(0, 45).map((t) => (
                    <div key={t.strong} style={{ border: '1.5px solid var(--ink-black)', padding: '10px', background: 'var(--cream-warm)', fontSize: '0.86rem' }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '6px' }}>
                        <div>
                          <strong>{t.lemma}</strong> ({t.translit}) <span className="mono">[{t.strong}]</span>
                        </div>
                        <button
                          type="button"
                          className="nb-btn nb-btn-sm"
                          style={{ padding: '3px 7px' }}
                          title={`Delete lexicon term ${t.strong}`}
                          aria-label={`Delete lexicon term ${t.strong}`}
                          disabled={Boolean(deletingKey)}
                          onClick={() => handleRemoveItem({ scope: 'stepTerm', key: t.strong })}
                        >
                          <Trash2 size={12} />
                        </button>
                      </div>
                      <div style={{ fontWeight: 700, color: 'var(--purple-royal)', marginTop: '3px' }}>Gloss: {t.gloss}</div>
                      {t.meaning && <div style={{ fontSize: '0.8rem', marginTop: '4px' }}>{t.meaning}</div>}
                      <div className="mono" style={{ fontSize: '0.72rem', marginTop: '4px' }}>
                        Occurrences: {t.occurrences.join(', ')}
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              <div className="nb-card">
                <h2 style={{ margin: '0 0 12px', fontSize: '1.2rem', fontWeight: 800 }}>
                  <BookOpen size={17} style={{ verticalAlign: 'middle', marginRight: '6px' }} />
                  OpenBible.info Cross-References (KJV Text Verified)
                </h2>
                <div style={{ display: 'grid', gap: '10px' }}>
                  {(report.crossReferences || []).map((xr) => (
                    <div key={xr.sourceRef} style={{ borderBottom: '1.5px dashed var(--ink-black)', paddingBottom: '8px' }}>
                      <strong className="mono">{xr.sourceRef}</strong>
                      <div style={{ display: 'grid', gap: '4px', marginTop: '4px' }}>
                        {xr.references.map((r) => (
                          <div key={r.ref} style={{ fontSize: '0.86rem', display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '8px' }}>
                            <div>
                              <span className="nb-pill nb-pill-green" style={{ boxShadow: 'none', fontSize: '0.68rem', marginRight: '6px' }}>
                                {r.ref}
                              </span>
                              {r.kjvText}
                            </div>
                            <button
                              type="button"
                              className="nb-btn nb-btn-sm"
                              style={{ padding: '2px 6px', flexShrink: 0 }}
                              title={`Delete cross-reference ${r.ref}`}
                              aria-label={`Delete cross-reference ${r.ref}`}
                              disabled={Boolean(deletingKey)}
                              onClick={() => handleRemoveItem({ scope: 'crossReference', field: xr.sourceRef, key: r.ref })}
                            >
                              <Trash2 size={12} />
                            </button>
                          </div>
                        ))}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}

          {/* TAB 6: SOURCES */}
          {activeTab === 'sources' && (
            <SourceList
              sources={report.sources || []}
              researchStatus={sections[0]?.researchStatus || 'ok'}
            />
          )}
        </>
      )}
    </main>
  );
}

