import React, { useEffect, useRef, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import {
  BookOpen,
  BookText,
  Check,
  ChevronDown,
  Copy,
  History,
  KeyRound,
  LayoutDashboard,
  Loader2,
  Plus,
  Trash2,
  UserCheck
} from 'lucide-react';
import { useWorkspace } from '../context/WorkspaceContext.jsx';
import { isValidUuid } from '../utils/api.js';

export default function Navbar() {
  const { pathname } = useLocation();
  const {
    wakingUp,
    workspaceKey,
    savedKeys,
    maxSavedKeys,
    activeWorkspaceProfile,
    switchWorkspaceKey,
    rotateWorkspaceKey,
    removeWorkspaceKey
  } = useWorkspace();
  const isLanding = pathname === '/';

  const [menuOpen, setMenuOpen] = useState(false);
  const [newKeyName, setNewKeyName] = useState('');
  const [pasteKey, setPasteKey] = useState('');
  const [copiedKey, setCopiedKey] = useState('');
  const [menuError, setMenuError] = useState('');
  const [menuStatus, setMenuStatus] = useState('');
  const menuWrapRef = useRef(null);

  useEffect(() => {
    setMenuOpen(false);
    setMenuError('');
    setMenuStatus('');
  }, [pathname]);

  useEffect(() => {
    if (!menuOpen) return undefined;
    function onDocClick(e) {
      if (menuWrapRef.current && !menuWrapRef.current.contains(e.target)) {
        setMenuOpen(false);
      }
    }
    function onKeyDown(e) {
      if (e.key === 'Escape') setMenuOpen(false);
    }
    document.addEventListener('mousedown', onDocClick);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onDocClick);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [menuOpen]);

  function handleCopyProfile(key) {
    navigator.clipboard.writeText(key);
    setCopiedKey(key);
    setTimeout(() => setCopiedKey(''), 1800);
  }

  function handleCreateKey(e) {
    e.preventDefault();
    setMenuError('');
    setMenuStatus('');
    try {
      const res = rotateWorkspaceKey(newKeyName);
      setNewKeyName('');
      setMenuStatus(`Created ${res.username}. Previous keys are kept below.`);
    } catch (err) {
      setMenuError(err.message);
    }
  }

  function handlePasteSwitch(e) {
    e.preventDefault();
    setMenuError('');
    setMenuStatus('');
    try {
      switchWorkspaceKey(pasteKey);
      setPasteKey('');
      setMenuStatus('Switched to pasted device key.');
    } catch (err) {
      setMenuError(err.message);
    }
  }

  function handleRemoveSlot(key) {
    setMenuError('');
    setMenuStatus('');
    try {
      removeWorkspaceKey(key);
      setMenuStatus('Removed key from this browser.');
    } catch (err) {
      setMenuError(err.message);
    }
  }

  return (
    <>
      {wakingUp && (
          <div
            style={{
              background: 'var(--crimson-deep)',
              color: 'var(--cream-warm)',
              borderBottom: 'var(--border-ink)',
              padding: '10px 20px',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: '10px',
              fontWeight: 700,
              fontSize: '0.9rem'
            }}
          >
          <Loader2 size={16} className="spin-icon" />
          <span>Waking up the server... Free Render instance may take up to a minute on first request.</span>
        </div>
      )}

      <header
        style={{
          background: 'var(--surface-page)',
          borderBottom: 'var(--border-ink)',
          position: 'sticky',
          top: 0,
          zIndex: 40
        }}
      >
        <div
          className="nb-container"
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            minHeight: '72px',
            gap: '16px',
            flexWrap: 'wrap',
            paddingTop: '10px',
            paddingBottom: '10px'
          }}
        >
          <Link
            to="/"
            style={{
              textDecoration: 'none',
              display: 'inline-flex',
              alignItems: 'center',
              gap: '10px',
              fontWeight: 800,
              fontSize: '1.35rem',
              letterSpacing: '-0.03em'
            }}
          >
            <img
              src="/habakkuk-logo.png"
              alt="Habakkuk Bible logo"
              style={{
                height: '32px',
                width: 'auto',
                background: '#ffffff',
                border: '2px solid var(--ink-black)',
                boxShadow: '2px 2px 0 var(--ink-black)',
                padding: '3px 5px',
                display: 'block'
              }}
            />
            <span style={{ color: 'var(--cream-warm)' }}>Habakkuk</span>
            <span
              className="nb-pill"
              style={{
                background: 'var(--yellow-bright)',
                color: 'var(--ink-black)',
                fontSize: '0.68rem',
                padding: '2px 7px'
              }}
            >
              IBS
            </span>
          </Link>

          {isLanding ? (
            <nav
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: '24px',
                flexWrap: 'wrap',
                fontWeight: 700,
                fontSize: '0.95rem',
                color: 'var(--cream-warm)'
              }}
            >
              <a href="#golden-rule" style={{ textDecoration: 'none' }}>Study-first rule</a>
              <a href="#modes" style={{ textDecoration: 'none' }}>Three modes</a>
              <a href="#method" style={{ textDecoration: 'none' }}>OIA method</a>
              <a href="#sources" style={{ textDecoration: 'none' }}>KJV &amp; sources</a>
              <Link
                to="/dashboard"
                className="nb-btn nb-btn-sand nb-btn-sm"
                style={{
                  transform: 'rotate(-1.5deg)',
                  background: 'var(--yellow-bright)',
                  color: 'var(--ink-black)',
                  padding: '9px 18px',
                  fontSize: '0.92rem'
                }}
              >
                Start studying
              </Link>
            </nav>
          ) : (
            <nav
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: '12px',
                flexWrap: 'wrap'
              }}
            >
              <Link
                to="/dashboard"
                className={`nb-btn nb-btn-sm ${pathname === '/dashboard' ? 'nb-btn-primary' : ''}`}
              >
                <LayoutDashboard size={15} />
                Dashboard
              </Link>
              <Link
                to="/read"
                className={`nb-btn nb-btn-sm ${pathname.startsWith('/read') ? 'nb-btn-sand' : ''}`}
              >
                <BookText size={15} />
                Read Bible
              </Link>
              <Link
                to="/study"
                className={`nb-btn nb-btn-sm ${pathname.startsWith('/study') ? 'nb-btn-green' : ''}`}
              >
                <BookOpen size={15} />
                Study Workspace
              </Link>
              <Link
                to="/history"
                className={`nb-btn nb-btn-sm ${pathname === '/history' ? 'nb-btn-primary' : ''}`}
              >
                <History size={15} />
                History &amp; Keys
              </Link>
              <div ref={menuWrapRef} style={{ position: 'relative' }}>
                <button
                  type="button"
                  className={`nb-btn nb-btn-sm ${menuOpen ? 'nb-btn-sand' : ''}`}
                  onClick={() => setMenuOpen((v) => !v)}
                  title={`Active Key (${activeWorkspaceProfile.username}): ${workspaceKey}`}
                  aria-expanded={menuOpen}
                  style={{ background: menuOpen ? 'var(--yellow-bright)' : 'var(--surface-card)', color: 'var(--ink-black)' }}
                >
                  <KeyRound size={13} />
                  <span>{activeWorkspaceProfile.username}</span>
                  <span className="mono" style={{ fontSize: '0.72rem', opacity: 0.8 }}>
                    ({workspaceKey.slice(0, 6)}…)
                  </span>
                  <ChevronDown size={13} />
                </button>

                {menuOpen && (
                  <div
                    className="nb-card"
                    style={{
                      position: 'absolute',
                      right: 0,
                      top: 'calc(100% + 8px)',
                      width: '360px',
                      maxWidth: 'calc(100vw - 24px)',
                      zIndex: 60,
                      padding: '14px',
                      display: 'grid',
                      gap: '12px'
                    }}
                  >
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                      <span className="nb-label" style={{ margin: 0 }}>
                        Saved Key Users ({savedKeys.length}/{maxSavedKeys})
                      </span>
                      <Link
                        to="/history"
                        className="mono"
                        style={{ fontSize: '0.72rem', fontWeight: 700 }}
                        onClick={() => setMenuOpen(false)}
                      >
                        Manage &amp; Backup →
                      </Link>
                    </div>

                    {menuError && (
                      <div className="nb-alert nb-alert-error" style={{ padding: '7px 10px', fontSize: '0.8rem' }}>
                        {menuError}
                      </div>
                    )}
                    {menuStatus && (
                      <div className="nb-alert nb-alert-success" style={{ padding: '7px 10px', fontSize: '0.8rem' }}>
                        {menuStatus}
                      </div>
                    )}

                    {/* Stored profiles list */}
                    <div style={{ display: 'grid', gap: '6px' }}>
                      {savedKeys.map((item) => {
                        const isActive = item.key === workspaceKey;
                        return (
                          <div key={item.key} style={{ display: 'flex', gap: '5px', alignItems: 'stretch' }}>
                            <button
                              type="button"
                              className={`nb-btn nb-btn-sm ${isActive ? 'nb-btn-green' : ''}`}
                              style={{ flex: 1, justifyContent: 'space-between', padding: '6px 10px' }}
                              onClick={() => {
                                switchWorkspaceKey(item.key);
                                setMenuStatus(`Switched to ${item.username}.`);
                                setMenuError('');
                              }}
                            >
                              <span style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
                                <UserCheck size={13} />
                                <strong>{item.username}</strong>
                              </span>
                              <span className="mono" style={{ fontSize: '0.7rem' }}>
                                {item.key.slice(0, 8)}… {isActive ? '★' : ''}
                              </span>
                            </button>
                            <button
                              type="button"
                              className="nb-btn nb-btn-sm"
                              style={{ padding: '5px 8px' }}
                              title={`Copy ${item.username} key`}
                              onClick={() => handleCopyProfile(item.key)}
                            >
                              {copiedKey === item.key ? <Check size={12} /> : <Copy size={12} />}
                            </button>
                            {savedKeys.length > 1 && (
                              <button
                                type="button"
                                className="nb-btn nb-btn-sm"
                                style={{ padding: '5px 8px' }}
                                title={`Remove ${item.username} from browser list`}
                                onClick={() => handleRemoveSlot(item.key)}
                              >
                                <Trash2 size={12} />
                              </button>
                            )}
                          </div>
                        );
                      })}
                    </div>

                    {/* Create additional key (up to 3) */}
                    <form onSubmit={handleCreateKey} style={{ borderTop: '2px solid var(--ink-black)', paddingTop: '10px', display: 'grid', gap: '6px' }}>
                      <label className="nb-label" style={{ margin: 0 }}>
                        Create New Key (Keeps Previous · Max {maxSavedKeys})
                      </label>
                      <div style={{ display: 'flex', gap: '6px' }}>
                        <input
                          type="text"
                          className="nb-input"
                          style={{ padding: '6px 9px', fontSize: '0.82rem' }}
                          maxLength={24}
                          placeholder={`Username (e.g. User ${savedKeys.length + 1})`}
                          value={newKeyName}
                          onChange={(e) => setNewKeyName(e.target.value)}
                          disabled={savedKeys.length >= maxSavedKeys}
                        />
                        <button
                          type="submit"
                          className="nb-btn nb-btn-sm nb-btn-primary"
                          disabled={savedKeys.length >= maxSavedKeys}
                        >
                          <Plus size={13} /> New
                        </button>
                      </div>
                      {savedKeys.length >= maxSavedKeys && (
                        <span style={{ fontSize: '0.75rem', color: 'var(--crimson-deep)', fontWeight: 700 }}>
                          3/3 keys saved. Remove a slot above to create another.
                        </span>
                      )}
                    </form>

                    {/* Paste key from another device */}
                    <form onSubmit={handlePasteSwitch} style={{ borderTop: '2px solid var(--ink-black)', paddingTop: '10px', display: 'grid', gap: '6px' }}>
                      <label className="nb-label" style={{ margin: 0 }}>
                        Paste Key From Another Device
                      </label>
                      <div style={{ display: 'flex', gap: '6px' }}>
                        <input
                          type="text"
                          className="nb-input mono"
                          style={{ padding: '6px 9px', fontSize: '0.78rem' }}
                          placeholder="Paste UUID workspace key..."
                          value={pasteKey}
                          onChange={(e) => setPasteKey(e.target.value)}
                        />
                        <button
                          type="submit"
                          className="nb-btn nb-btn-sm nb-btn-sand"
                          disabled={!isValidUuid(pasteKey)}
                        >
                          Switch
                        </button>
                      </div>
                    </form>
                  </div>
                )}
              </div>
            </nav>
          )}
        </div>
      </header>
    </>
  );
}

