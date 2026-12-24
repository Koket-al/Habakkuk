import React, { useEffect, useState, useCallback } from 'react';
import { Link } from 'react-router-dom';
import {
  Check,
  Cloud,
  Copy,
  Download,
  KeyRound,
  Plus,
  Save,
  Trash2,
  Upload,
  UserCheck
} from 'lucide-react';
import { useWorkspace } from '../context/WorkspaceContext.jsx';
import { apiRequest, isValidUuid } from '../utils/api.js';

export default function HistorySettingsPage() {
  const {
    workspaceKey,
    savedKeys,
    maxSavedKeys,
    activeWorkspaceProfile,
    books,
    switchWorkspaceKey,
    rotateWorkspaceKey,
    renameWorkspaceProfile,
    removeWorkspaceKey,
    setWakingUp
  } = useWorkspace();
  const [history, setHistory] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [statusMsg, setStatusMsg] = useState('');
  const [copiedKey, setCopiedKey] = useState('');
  const [renameInput, setRenameInput] = useState(activeWorkspaceProfile?.username || '');
  const [newKeyNameInput, setNewKeyNameInput] = useState('');
  const [existingKeyInput, setExistingKeyInput] = useState('');
  const [existingKeyNameInput, setExistingKeyNameInput] = useState('');
  const [newQuestion, setNewQuestion] = useState('');
  const [newDiscovery, setNewDiscovery] = useState('');

  useEffect(() => {
    setRenameInput(activeWorkspaceProfile?.username || '');
  }, [activeWorkspaceProfile?.key, activeWorkspaceProfile?.username]);

  const loadHistory = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const data = await apiRequest('/api/history', {}, { onWakeup: setWakingUp });
      setHistory(data);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, [setWakingUp]);

  useEffect(() => {
    loadHistory();
  }, [workspaceKey, loadHistory]);

  function handleCopyKey(targetKey = workspaceKey) {
    navigator.clipboard.writeText(targetKey);
    setCopiedKey(targetKey);
    setTimeout(() => setCopiedKey(''), 2000);
  }

  function handleSaveUsername(e) {
    e.preventDefault();
    setError('');
    try {
      renameWorkspaceProfile(workspaceKey, renameInput);
      setStatusMsg('Updated workspace username.');
    } catch (err) {
      setError(err.message);
    }
  }

  function handleCreateNewKey(e) {
    e.preventDefault();
    setError('');
    try {
      const res = rotateWorkspaceKey(newKeyNameInput);
      setNewKeyNameInput('');
      setStatusMsg(`Created new workspace "${res.username}". Previous keys remain saved below.`);
    } catch (err) {
      setError(err.message);
    }
  }

  function handleUseExistingKey(e) {
    e.preventDefault();
    setError('');
    try {
      switchWorkspaceKey(existingKeyInput, existingKeyNameInput);
      setExistingKeyInput('');
      setExistingKeyNameInput('');
      setStatusMsg('Switched to your existing workspace key.');
    } catch (err) {
      setError(err.message);
    }
  }

  function handleRemoveSavedKey(key) {
    setError('');
    try {
      removeWorkspaceKey(key);
      setStatusMsg('Removed saved key from this browser (cloud data remains under its UUID).');
    } catch (err) {
      setError(err.message);
    }
  }

  async function handleExport() {
    setError('');
    try {
      const bundle = await apiRequest('/api/export', {}, { onWakeup: setWakingUp });
      const blob = new Blob([JSON.stringify(bundle, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `berean-desk-backup-${new Date().toISOString().slice(0, 10)}.json`;
      a.click();
      URL.revokeObjectURL(url);
      setStatusMsg('Exported JSON study backup.');
    } catch (err) {
      setError(err.message);
    }
  }

  async function handleImportFile(e) {
    const file = e.target.files?.[0];
    if (!file) return;
    setError('');
    try {
      const text = await file.text();
      const parsed = JSON.parse(text);
      const res = await apiRequest(
        '/api/import',
        { method: 'POST', body: JSON.stringify(parsed) },
        { onWakeup: setWakingUp }
      );
      setStatusMsg(
        `Imported backup cleanly (${res.imported?.notes || 0} notes, ${res.imported?.backgrounds || 0} book backgrounds).`
      );
      await loadHistory();
    } catch (err) {
      setError(`Import failed: ${err.message}`);
    } finally {
      e.target.value = '';
    }
  }

  async function handleAddUnresolvedQuestion(e) {
    e.preventDefault();
    if (!newQuestion.trim()) return;
    await apiRequest(
      '/api/workspace',
      {
        method: 'PATCH',
        body: JSON.stringify({
          addUnresolvedQuestion: {
            bookId: history?.workspace?.activeBookId || '',
            ref: '',
            question: newQuestion.trim()
          }
        })
      },
      { onWakeup: setWakingUp }
    );
    setNewQuestion('');
    await loadHistory();
  }

  async function handleToggleQuestion(id) {
    await apiRequest(
      '/api/workspace',
      {
        method: 'PATCH',
        body: JSON.stringify({ toggleQuestionId: id })
      },
      { onWakeup: setWakingUp }
    );
    await loadHistory();
  }

  async function handleAddDiscovery(e) {
    e.preventDefault();
    if (!newDiscovery.trim()) return;
    await apiRequest(
      '/api/workspace',
      {
        method: 'PATCH',
        body: JSON.stringify({
          addDiscovery: {
            bookId: history?.workspace?.activeBookId || '',
            ref: '',
            note: newDiscovery.trim()
          }
        })
      },
      { onWakeup: setWakingUp }
    );
    setNewDiscovery('');
    await loadHistory();
  }

  async function handleRemoveStudyingBook(bookId) {
    setError('');
    try {
      await apiRequest(
        '/api/workspace',
        { method: 'PATCH', body: JSON.stringify({ removeStudyingBook: bookId }) },
        { onWakeup: setWakingUp }
      );
      await loadHistory();
    } catch (err) {
      setError(err.message);
    }
  }

  async function handleDeleteBackground(bookId) {
    setError('');
    try {
      await apiRequest(`/api/background/${encodeURIComponent(bookId)}`, { method: 'DELETE' }, { onWakeup: setWakingUp });
      await loadHistory();
    } catch (err) {
      setError(err.message);
    }
  }

  async function handleDeleteAnalysis(id) {
    setError('');
    try {
      await apiRequest(`/api/analyses/${encodeURIComponent(id)}`, { method: 'DELETE' }, { onWakeup: setWakingUp });
      await loadHistory();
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
      await loadHistory();
    } catch (err) {
      setError(err.message);
    }
  }

  async function handleDeleteQuestion(id) {
    setError('');
    try {
      await apiRequest(
        '/api/workspace',
        { method: 'PATCH', body: JSON.stringify({ deleteQuestionId: id }) },
        { onWakeup: setWakingUp }
      );
      await loadHistory();
    } catch (err) {
      setError(err.message);
    }
  }

  async function handleDeleteDiscovery(id) {
    setError('');
    try {
      await apiRequest(
        '/api/workspace',
        { method: 'PATCH', body: JSON.stringify({ deleteDiscoveryId: id }) },
        { onWakeup: setWakingUp }
      );
      await loadHistory();
    } catch (err) {
      setError(err.message);
    }
  }

  return (
    <main className="nb-container" style={{ padding: '28px 24px 60px', display: 'grid', gap: '22px' }}>
      <div>
        <span className="nb-pill nb-pill-purple" style={{ marginBottom: '8px' }}>
          Study History, Backup &amp; Workspace Key
        </span>
        <h1 style={{ margin: 0, fontSize: '1.9rem', fontWeight: 800 }}>
          Workspace Key &amp; Study Archive
        </h1>
      </div>

      <div className="nb-alert nb-alert-info">
        <Cloud size={20} />
        <div>
          <strong>Cloud Storage Notice:</strong> Your study notes, book backgrounds, Q&amp;A threads,
          and IBS analyses are stored in MongoDB Atlas under your private random workspace key. There
          are no accounts or passwords—<strong>losing this key without a JSON export means losing access to your saved study data.</strong>
        </div>
      </div>

      {error && <div className="nb-alert nb-alert-error">{error}</div>}
      {statusMsg && <div className="nb-alert nb-alert-success">{statusMsg}</div>}

      {/* Workspace Key & Export/Import */}
      <section style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(310px, 1fr))', gap: '18px' }}>
        <div className="nb-card" style={{ display: 'grid', gap: '14px' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '8px' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px', fontWeight: 800 }}>
              <KeyRound size={18} /> Active Workspace Key ({activeWorkspaceProfile.username})
            </div>
            <span className="nb-pill nb-pill-green">
              {savedKeys.length}/{maxSavedKeys} Saved Keys
            </span>
          </div>

          <form onSubmit={handleSaveUsername} style={{ display: 'flex', gap: '8px', alignItems: 'center', flexWrap: 'wrap' }}>
            <input
              type="text"
              className="nb-input"
              style={{ flex: 1, minWidth: '160px', padding: '7px 10px' }}
              maxLength={24}
              placeholder="Workspace username..."
              value={renameInput}
              onChange={(e) => setRenameInput(e.target.value)}
            />
            <button type="submit" className="nb-btn nb-btn-sm">
              <Save size={13} /> Save Username
            </button>
          </form>

          <div
            className="mono"
            style={{
              background: 'var(--bg-sand)',
              border: '2px solid var(--ink-black)',
              padding: '10px 12px',
              wordBreak: 'break-all',
              fontSize: '0.88rem',
              fontWeight: 700
            }}
          >
            {workspaceKey}
          </div>

          <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
            <button type="button" className="nb-btn nb-btn-sm nb-btn-green" onClick={() => handleCopyKey(workspaceKey)}>
              {copiedKey === workspaceKey ? <Check size={14} /> : <Copy size={14} />}
              {copiedKey === workspaceKey ? 'Copied!' : 'Copy Active Key'}
            </button>
          </div>

          {/* Saved key profiles list */}
          <div style={{ borderTop: '2px solid var(--ink-black)', paddingTop: '12px', display: 'grid', gap: '8px' }}>
            <div className="nb-label" style={{ margin: 0 }}>
              Saved Keys on This Device (Click Username to Switch)
            </div>
            {savedKeys.map((item) => {
              const isActive = item.key === workspaceKey;
              return (
                <div key={item.key} style={{ display: 'flex', gap: '6px', alignItems: 'stretch' }}>
                  <button
                    type="button"
                    className={`nb-btn nb-btn-sm ${isActive ? 'nb-btn-primary' : ''}`}
                    style={{ flex: 1, justifyContent: 'space-between' }}
                    onClick={() => switchWorkspaceKey(item.key)}
                  >
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
                      <UserCheck size={14} /> {item.username}
                    </span>
                    <span className="mono" style={{ fontSize: '0.74rem' }}>
                      {item.key.slice(0, 8)}… {isActive ? '(Active)' : 'Switch'}
                    </span>
                  </button>
                  <button
                    type="button"
                    className="nb-btn nb-btn-sm"
                    title={`Copy ${item.username} key`}
                    onClick={() => handleCopyKey(item.key)}
                  >
                    {copiedKey === item.key ? <Check size={13} /> : <Copy size={13} />}
                  </button>
                  {savedKeys.length > 1 && (
                    <button
                      type="button"
                      className="nb-btn nb-btn-sm"
                      title={`Remove ${item.username} from browser list`}
                      onClick={() => handleRemoveSavedKey(item.key)}
                    >
                      <Trash2 size={13} />
                    </button>
                  )}
                </div>
              );
            })}
          </div>

          {/* Create new key without losing old ones */}
          <form onSubmit={handleCreateNewKey} style={{ borderTop: '2px solid var(--ink-black)', paddingTop: '12px', display: 'grid', gap: '8px' }}>
            <label className="nb-label" htmlFor="new-key-name-input" style={{ margin: 0 }}>
              Create New Empty Workspace Key (Max {maxSavedKeys} · Keeps Previous Keys)
            </label>
            <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
              <input
                id="new-key-name-input"
                type="text"
                className="nb-input"
                style={{ flex: 1, minWidth: '170px' }}
                maxLength={24}
                placeholder={`Username (e.g. User ${savedKeys.length + 1})`}
                value={newKeyNameInput}
                onChange={(e) => setNewKeyNameInput(e.target.value)}
                disabled={savedKeys.length >= maxSavedKeys}
              />
              <button
                type="submit"
                className="nb-btn nb-btn-sm nb-btn-sand"
                disabled={savedKeys.length >= maxSavedKeys}
              >
                <Plus size={14} /> New Workspace Key
              </button>
            </div>
            {savedKeys.length >= maxSavedKeys && (
              <div style={{ fontSize: '0.8rem', color: 'var(--crimson-deep)', fontWeight: 700 }}>
                Maximum of {maxSavedKeys} keys reached. Remove a key above first if you want to create another.
              </div>
            )}
          </form>

          {/* Paste existing key from another device */}
          <form onSubmit={handleUseExistingKey} style={{ borderTop: '2px solid var(--ink-black)', paddingTop: '12px', display: 'grid', gap: '8px' }}>
            <label className="nb-label" htmlFor="existing-key-input" style={{ margin: 0 }}>
              Use an Existing Key (Paste Key From Another Device)
            </label>
            <input
              type="text"
              className="nb-input"
              maxLength={24}
              placeholder="Optional username for this device key..."
              value={existingKeyNameInput}
              onChange={(e) => setExistingKeyNameInput(e.target.value)}
            />
            <div style={{ display: 'flex', gap: '8px' }}>
              <input
                id="existing-key-input"
                type="text"
                className="nb-input mono"
                placeholder="Paste UUID workspace key..."
                value={existingKeyInput}
                onChange={(e) => setExistingKeyInput(e.target.value)}
              />
              <button
                type="submit"
                className="nb-btn nb-btn-sm nb-btn-primary"
                disabled={!isValidUuid(existingKeyInput)}
              >
                Switch
              </button>
            </div>
          </form>
        </div>

        <div className="nb-card">
          <h2 style={{ margin: '0 0 10px', fontSize: '1.15rem', fontWeight: 800 }}>
            JSON Export &amp; Validated Import
          </h2>
          <p style={{ margin: '0 0 14px', fontSize: '0.9rem', color: 'var(--indigo-deep)' }}>
            Download a complete portable JSON backup of your notes, book backgrounds, discoveries,
            Q&amp;As, and IBS reports, or import a backup into this workspace.
          </p>
          <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap' }}>
            <button type="button" className="nb-btn nb-btn-primary" onClick={handleExport}>
              <Download size={16} /> Export JSON Backup
            </button>
            <label className="nb-btn nb-btn-sand" style={{ cursor: 'pointer' }}>
              <Upload size={16} /> Import JSON
              <input
                type="file"
                accept="application/json,.json"
                onChange={handleImportFile}
                style={{ display: 'none' }}
              />
            </label>
          </div>
        </div>
      </section>

      {/* Study History Lists */}
      {!loading && history && (
        <section style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(300px, 1fr))', gap: '18px' }}>
          <div className="nb-card">
            <h2 style={{ margin: '0 0 12px', fontSize: '1.15rem', fontWeight: 800 }}>
              Studying Space ({history.workspace?.studyingBooks?.length || 0}) &amp; Backgrounds ({history.backgrounds?.length || 0})
            </h2>
            {(history.workspace?.studyingBooks?.length || 0) > 0 && (
              <div style={{ display: 'grid', gap: '6px', marginBottom: '12px' }}>
                <div className="nb-label">Books Saved in Studying Space</div>
                {history.workspace.studyingBooks.map((bId) => {
                  const bk = books.find((b) => b.id === bId);
                  return (
                    <div key={bId} style={{ display: 'flex', gap: '6px', alignItems: 'stretch' }}>
                      <Link to={`/study/${bId}`} className="nb-btn nb-btn-sm nb-btn-green" style={{ flex: 1, justifyContent: 'space-between' }}>
                        <span>{bk?.name || bId}</span>
                        <span className="mono" style={{ fontSize: '0.72rem' }}>Studying</span>
                      </Link>
                      <button
                        type="button"
                        className="nb-btn nb-btn-sm"
                        title={`Remove ${bk?.name || bId} from studying space`}
                        aria-label={`Remove ${bk?.name || bId} from studying space`}
                        onClick={() => handleRemoveStudyingBook(bId)}
                      >
                        <Trash2 size={13} />
                      </button>
                    </div>
                  );
                })}
              </div>
            )}
            {(history.backgrounds?.length || 0) > 0 ? (
              <div style={{ display: 'grid', gap: '6px' }}>
                <div className="nb-label">Saved Book Backgrounds</div>
                {history.backgrounds.map((bg) => (
                  <div key={bg.bookId} style={{ display: 'flex', gap: '6px', alignItems: 'stretch' }}>
                    <Link to={`/background/${bg.bookId}`} className="nb-btn nb-btn-sm" style={{ flex: 1, justifyContent: 'space-between' }}>
                      <span>{bg.bookName}</span>
                      <span className="mono" style={{ fontSize: '0.72rem' }}>Background</span>
                    </Link>
                    <button
                      type="button"
                      className="nb-btn nb-btn-sm"
                      title={`Delete saved background for ${bg.bookName}`}
                      aria-label={`Delete saved background for ${bg.bookName}`}
                      onClick={() => handleDeleteBackground(bg.bookId)}
                    >
                      <Trash2 size={13} />
                    </button>
                  </div>
                ))}
              </div>
            ) : (
              (history.workspace?.studyingBooks?.length || 0) === 0 && (
                <p style={{ margin: 0, fontSize: '0.88rem' }}>No books or backgrounds saved yet.</p>
              )
            )}
          </div>

          <div className="nb-card">
            <h2 style={{ margin: '0 0 12px', fontSize: '1.15rem', fontWeight: 800 }}>
              IBS Analysis Reports ({history.analyses?.length || 0})
            </h2>
            {history.analyses?.length > 0 ? (
              <div style={{ display: 'grid', gap: '8px' }}>
                {history.analyses.map((a) => (
                  <div key={a._id} style={{ display: 'flex', gap: '6px', alignItems: 'stretch' }}>
                    <Link
                      to={`/analysis/${a._id}`}
                      className="nb-btn nb-btn-sm"
                      style={{ flex: 1, justifyContent: 'space-between' }}
                    >
                      <span>{a.normalizedRef}</span>
                      <span className="mono" style={{ fontSize: '0.72rem' }}>
                        {a.status} ({a.completedChunks}/{a.totalChunks})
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
              <p style={{ margin: 0, fontSize: '0.88rem' }}>No IBS reports saved yet.</p>
            )}
          </div>

          <div className="nb-card">
            <h2 style={{ margin: '0 0 12px', fontSize: '1.15rem', fontWeight: 800 }}>
              Study Notes ({history.notes?.length || 0})
            </h2>
            {history.notes?.length > 0 ? (
              <div style={{ display: 'grid', gap: '8px' }}>
                {history.notes.map((n) => (
                  <div key={n.referenceKey} style={{ display: 'flex', gap: '6px', alignItems: 'stretch' }}>
                    <Link
                      to={`/study/${n.bookId}?ref=${encodeURIComponent(n.normalizedRef)}`}
                      className="nb-btn nb-btn-sm nb-btn-sand"
                      style={{ flex: 1, justifyContent: 'space-between' }}
                    >
                      <span>{n.normalizedRef}</span>
                      <span className="mono" style={{ fontSize: '0.72rem' }}>{n.status}</span>
                    </Link>
                    <button
                      type="button"
                      className="nb-btn nb-btn-sm"
                      title={`Delete study note ${n.normalizedRef}`}
                      aria-label={`Delete study note ${n.normalizedRef}`}
                      onClick={() => handleDeleteNote(n.referenceKey)}
                    >
                      <Trash2 size={13} />
                    </button>
                  </div>
                ))}
              </div>
            ) : (
              <p style={{ margin: 0, fontSize: '0.88rem' }}>No passage notes saved yet.</p>
            )}
          </div>

          <div className="nb-card">
            <h2 style={{ margin: '0 0 12px', fontSize: '1.15rem', fontWeight: 800 }}>
              Unresolved Questions ({history.workspace?.unresolvedQuestions?.length || 0})
            </h2>
            <form onSubmit={handleAddUnresolvedQuestion} style={{ display: 'flex', gap: '6px', marginBottom: '10px' }}>
              <input
                type="text"
                className="nb-input"
                placeholder="Add unresolved question..."
                value={newQuestion}
                onChange={(e) => setNewQuestion(e.target.value)}
              />
              <button type="submit" className="nb-btn nb-btn-sm nb-btn-primary">
                <Plus size={14} />
              </button>
            </form>
            <div style={{ display: 'grid', gap: '6px' }}>
              {(history.workspace?.unresolvedQuestions || []).map((q) => (
                <div key={q.id} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '8px' }}>
                  <label
                    style={{
                      display: 'flex',
                      alignItems: 'flex-start',
                      gap: '8px',
                      fontSize: '0.88rem',
                      textDecoration: q.resolved ? 'line-through' : 'none',
                      cursor: 'pointer',
                      flex: 1
                    }}
                  >
                    <input
                      type="checkbox"
                      checked={Boolean(q.resolved)}
                      onChange={() => handleToggleQuestion(q.id)}
                    />
                    <span>{q.question}</span>
                  </label>
                  <button
                    type="button"
                    className="nb-btn nb-btn-sm"
                    style={{ padding: '3px 7px' }}
                    title="Delete unresolved question"
                    aria-label="Delete unresolved question"
                    onClick={() => handleDeleteQuestion(q.id)}
                  >
                    <Trash2 size={12} />
                  </button>
                </div>
              ))}
            </div>
          </div>

          <div className="nb-card">
            <h2 style={{ margin: '0 0 12px', fontSize: '1.15rem', fontWeight: 800 }}>
              Personal Discoveries ({history.workspace?.discoveries?.length || 0})
            </h2>
            <form onSubmit={handleAddDiscovery} style={{ display: 'flex', gap: '6px', marginBottom: '10px' }}>
              <input
                type="text"
                className="nb-input"
                placeholder="Log a Scripture discovery..."
                value={newDiscovery}
                onChange={(e) => setNewDiscovery(e.target.value)}
              />
              <button type="submit" className="nb-btn nb-btn-sm nb-btn-green">
                <Plus size={14} />
              </button>
            </form>
            <div style={{ display: 'grid', gap: '6px' }}>
              {(history.workspace?.discoveries || []).map((d) => (
                <div key={d.id} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '8px', fontSize: '0.88rem' }}>
                  <span>• {d.note}</span>
                  <button
                    type="button"
                    className="nb-btn nb-btn-sm"
                    style={{ padding: '3px 7px' }}
                    title="Delete personal discovery"
                    aria-label="Delete personal discovery"
                    onClick={() => handleDeleteDiscovery(d.id)}
                  >
                    <Trash2 size={12} />
                  </button>
                </div>
              ))}
            </div>
          </div>
        </section>
      )}
    </main>
  );
}

