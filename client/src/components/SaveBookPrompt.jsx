import React, { useEffect, useState, useCallback } from 'react';
import { BookmarkCheck, BookmarkPlus, Check, Loader2, Trash2, X } from 'lucide-react';
import { useWorkspace } from '../context/WorkspaceContext.jsx';
import { apiRequest } from '../utils/api.js';

export default function SaveBookPrompt({ bookId, bookName, onWorkspaceChange }) {
  const { workspaceKey, setWakingUp, setWorkspaceMeta } = useWorkspace();
  const [workspace, setWorkspace] = useState(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [dismissedIds, setDismissedIds] = useState({});
  const [statusMsg, setStatusMsg] = useState('');

  const upperId = String(bookId || '').toUpperCase();

  const loadWorkspace = useCallback(async () => {
    if (!upperId) return;
    setLoading(true);
    try {
      const res = await apiRequest('/api/workspace', {}, { onWakeup: setWakingUp });
      const ws = res.workspace || null;
      setWorkspace(ws);
      setWorkspaceMeta({
        activeBookId: ws?.activeBookId || null,
        studyingBooks: ws?.studyingBooks || []
      });
    } catch {
      // Ignore silent load error
    } finally {
      setLoading(false);
    }
  }, [upperId, setWakingUp, setWorkspaceMeta]);

  useEffect(() => {
    setStatusMsg('');
    loadWorkspace();
  }, [workspaceKey, upperId, loadWorkspace]);

  if (!upperId || loading || !workspace) return null;

  const studyingBooks = workspace.studyingBooks || [];
  const isSaved = studyingBooks.includes(upperId);
  const isCurrent = workspace.activeBookId === upperId;
  const label = bookName || upperId;

  async function patchWorkspace(body, message) {
    setSaving(true);
    setStatusMsg('');
    try {
      const res = await apiRequest(
        '/api/workspace',
        { method: 'PATCH', body: JSON.stringify(body) },
        { onWakeup: setWakingUp }
      );
      const ws = res.workspace || null;
      setWorkspace(ws);
      setWorkspaceMeta({
        activeBookId: ws?.activeBookId || null,
        studyingBooks: ws?.studyingBooks || []
      });
      if (message) setStatusMsg(message);
      if (onWorkspaceChange) onWorkspaceChange(ws);
    } catch {
      // Leave prompt available on transient failure
    } finally {
      setSaving(false);
    }
  }

  if (isSaved) {
    return (
      <div
        className="nb-card"
        style={{
          padding: '12px 16px',
          background: 'var(--cream-warm)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: '12px',
          flexWrap: 'wrap'
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
          <span className="nb-pill nb-pill-green">
            <BookmarkCheck size={13} /> Saved in Studying Space
          </span>
          <span style={{ fontSize: '0.9rem', fontWeight: 700 }}>
            {label} {isCurrent ? 'is your current study book.' : 'is saved in your studying space.'}
          </span>
          {statusMsg && (
            <span className="mono" style={{ fontSize: '0.78rem', fontWeight: 700 }}>
              <Check size={12} style={{ verticalAlign: 'middle' }} /> {statusMsg}
            </span>
          )}
        </div>
        <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
          {!isCurrent && (
            <button
              type="button"
              className="nb-btn nb-btn-sm nb-btn-primary"
              disabled={saving}
              onClick={() => patchWorkspace({ activeBookId: upperId }, `${label} set as current book.`)}
            >
              Set as Current Study
            </button>
          )}
          <button
            type="button"
            className="nb-btn nb-btn-sm nb-btn-sand"
            disabled={saving}
            onClick={() =>
              patchWorkspace({ removeStudyingBook: upperId }, `Removed ${label} from studying space.`)
            }
          >
            <Trash2 size={13} /> Remove from Studying Space
          </button>
        </div>
      </div>
    );
  }

  if (dismissedIds[upperId]) {
    return (
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: '10px',
          flexWrap: 'wrap',
          padding: '8px 14px',
          border: '2px dashed var(--ink-black)',
          background: 'var(--bg-sand)',
          fontSize: '0.86rem'
        }}
      >
        <span>
          Reading <strong>{label}</strong> without saving it to your studying space.
        </span>
        <button
          type="button"
          className="nb-btn nb-btn-sm nb-btn-green"
          disabled={saving}
          onClick={() =>
            patchWorkspace({ addStudyingBook: upperId, activeBookId: upperId }, `Saved ${label} to studying space.`)
          }
        >
          <BookmarkPlus size={13} /> Save {label} to Studying Space
        </button>
      </div>
    );
  }

  return (
    <div
      className="nb-card"
      style={{
        padding: '14px 18px',
        background: 'var(--surface-accent-tint)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        gap: '14px',
        flexWrap: 'wrap'
      }}
    >
      <div style={{ display: 'grid', gap: '4px', maxWidth: '660px' }}>
        <div style={{ fontWeight: 800, fontSize: '0.98rem' }}>
          Save {label} to your studying space?
        </div>
        <div style={{ fontSize: '0.86rem', color: 'var(--ink-black)' }}>
          Opening {label} will not save it automatically under what you are studying. Save it only if
          you want to keep it in your active studying space.
        </div>
      </div>
      <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
        <button
          type="button"
          className="nb-btn nb-btn-sm nb-btn-green"
          disabled={saving}
          onClick={() =>
            patchWorkspace({ addStudyingBook: upperId, activeBookId: upperId }, `Saved ${label}.`)
          }
        >
          {saving ? <Loader2 size={14} className="spin-icon" /> : <BookmarkPlus size={14} />}
          Save to Studying Space
        </button>
        <button
          type="button"
          className="nb-btn nb-btn-sm nb-btn-sand"
          disabled={saving}
          onClick={() => setDismissedIds((prev) => ({ ...prev, [upperId]: true }))}
        >
          <X size={14} /> Don&apos;t Save (Just Reading)
        </button>
      </div>
    </div>
  );
}
