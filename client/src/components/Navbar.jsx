import React from 'react';
import { Link, useLocation } from 'react-router-dom';
import { BookOpen, History, LayoutDashboard, Loader2, Sparkles } from 'lucide-react';
import { useWorkspace } from '../context/WorkspaceContext.jsx';

export default function Navbar() {
  const { pathname } = useLocation();
  const { wakingUp, workspaceKey } = useWorkspace();
  const isLanding = pathname === '/';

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
              gap: '8px',
              fontWeight: 800,
              fontSize: '1.35rem',
              letterSpacing: '-0.03em'
            }}
          >
            <span style={{ color: 'var(--cream-warm)' }}>Berean</span>
            <span style={{ color: 'var(--orange-flame)' }}>Desk</span>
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
              <span
                className="nb-pill"
                title={`Workspace Key: ${workspaceKey}`}
                style={{ background: 'var(--surface-card)', color: 'var(--ink-black)' }}
              >
                <Sparkles size={12} />
                Key: {workspaceKey.slice(0, 8)}…
              </span>
            </nav>
          )}
        </div>
      </header>
    </>
  );
}

