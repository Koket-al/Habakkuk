import React from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, BookOpen, Languages, ShieldCheck } from 'lucide-react';
import '../styles/landing.css';

export default function LandingPage() {
  return (
    <main className="nb-container">
      {/* Hero section mirroring Neo-Brutalist reference layout with zero forms */}
      <section className="landing-hero" id="golden-rule">
        <div>
          <span className="landing-badge-tilt">Golden Rule · Study First</span>
          <h1 className="landing-h1">
            Study first.
            <br />
            Let Scripture
            <br />
            speak before AI.
          </h1>
          <p className="landing-sub">
            Your personal Inductive Bible Study partner for the standardized 1769 King James Version
            and 66-book Protestant canon. Read independently first, then explore Observation,
            Interpretation, and Application with sourced scholarship.
          </p>
          <Link
            to="/dashboard"
            className="nb-btn nb-btn-primary"
            style={{ fontSize: '1.05rem', padding: '14px 26px' }}
          >
            Start studying
            <ArrowRight size={19} />
          </Link>
        </div>

        <div className="landing-right-panel" id="modes">
          <div className="landing-eyebrow-row">
            <span>Three Separate Modes</span>
            <span style={{ textDecoration: 'underline' }}>Code-enforced boundaries</span>
          </div>

          <div className="landing-mode-box">
            <div style={{ fontWeight: 800, fontSize: '1.05rem', marginBottom: '4px' }}>
              Selecting a book never auto-generates an IBS study
            </div>
            <div style={{ fontSize: '0.88rem', color: 'var(--indigo-deep)' }}>
              Background, Q&amp;A, and Analysis run on separate endpoints with distinct prompts.
            </div>
            <div className="landing-chips-row">
              <span className="landing-chip">
                <strong>A</strong> Book Background
              </span>
              <span className="landing-chip">
                <strong>B</strong> Direct Q&amp;A
              </span>
              <span className="landing-chip">
                <strong>C</strong> Comprehensive IBS
              </span>
            </div>
          </div>

          <div className="landing-green-callout">
            <div>
              <div style={{ fontWeight: 800, fontSize: '1.05rem', marginBottom: '3px' }}>
                66 Books · 1769 KJV Bundled Locally
              </div>
              <div style={{ fontSize: '0.84rem', opacity: 0.95 }}>
                39 OT &amp; 27 NT · Exact wording · Translator italics &amp; LORD/GOD preserved
              </div>
            </div>
            <span
              style={{
                background: 'var(--surface-card)',
                color: 'var(--ink-black)',
                border: '2px solid var(--ink-black)',
                padding: '7px 12px',
                fontWeight: 800,
                fontSize: '0.8rem',
                whiteSpace: 'nowrap'
              }}
            >
              O · I · A
            </span>
          </div>

          <div className="landing-dual-row" id="sources">
            <div className="landing-dual-light">
              <div style={{ display: 'flex', alignItems: 'center', gap: '7px', fontWeight: 800, fontSize: '0.94rem' }}>
                <Languages size={17} />
                STEPBible Lexicons
              </div>
              <div style={{ fontSize: '0.8rem', marginTop: '4px', color: 'var(--indigo-deep)' }}>
                TAHOT, TAGNT (Textus Receptus), TBESH &amp; TBESG
              </div>
            </div>

            <div className="landing-dual-purple">
              <div style={{ display: 'flex', alignItems: 'center', gap: '7px', fontWeight: 800, fontSize: '0.94rem' }}>
                <ShieldCheck size={17} />
                Verified Research
              </div>
              <div style={{ fontSize: '0.8rem', marginTop: '4px', opacity: 0.95 }}>
                Tavily trusted registry · S1–Sn linked citations
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* 3 tilted neo-brutalist cards matching reference image */}
      <section className="landing-stats-row" aria-label="Key guarantees">
        <div className="landing-stat-card tilt-left">
          <div className="landing-stat-big" style={{ color: 'var(--purple-royal)' }}>
            66 books
          </div>
          <div className="landing-stat-dash" />
          <div className="landing-stat-desc">
            1,189 chapters · 31,102 verses exact
          </div>
        </div>

        <div className="landing-stat-card tilt-mid">
          <div className="landing-stat-big" style={{ color: 'var(--green-forest)' }}>
            3 steps
          </div>
          <div className="landing-stat-dash" />
          <div className="landing-stat-desc">
            Observe, Interpret, Apply in order
          </div>
        </div>

        <div className="landing-stat-card tilt-right">
          <div className="landing-stat-big" style={{ color: 'var(--indigo-deep)' }}>
            100%
          </div>
          <div className="landing-stat-dash" />
          <div className="landing-stat-desc">
            Exact passage boundaries &amp; cited claims
          </div>
        </div>
      </section>

      {/* Full-width purple banner + 2-column green/sand split matching reference layout */}
      <section id="method" aria-label="Inductive method and research integrity">
        <div className="landing-banner">
          <span className="landing-banner-tag">OIA Method</span>
          <div style={{ fontWeight: 800, fontSize: '1.35rem', letterSpacing: '-0.02em' }}>
            Every verse counted by code, never guessed by AI
          </div>
          <div style={{ fontSize: '0.92rem', opacity: 0.95, borderLeft: '2px solid rgba(251,245,221,0.35)', paddingLeft: '16px' }}>
            Deterministic word counts, repeated phrases, and Textus Receptus word studies feed the AI—never memory.
          </div>
        </div>

        <div className="landing-split-grid">
          <div className="landing-split-green">
            <div className="landing-split-kicker">1 · Independent Study First</div>
            <h2 className="landing-split-title">
              Your observations stay strictly yours until you ask for analysis or comparison
            </h2>
            <p style={{ margin: 0, fontSize: '0.92rem', opacity: 0.95 }}>
              Open any book for historical background, read KJV passages with autosaved notes, ask
              targeted questions anytime, and trigger a structured Observation–Interpretation–Application
              study only on the exact verses you specify.
            </p>
          </div>

          <div className="landing-split-sand">
            <div className="landing-split-kicker">2 · Verified Sources &amp; Cross-References</div>
            <h2 className="landing-split-title">
              Zero invented URLs, zero misquoted verses, and honest scholarly disagreements
            </h2>
            <p style={{ margin: 0, fontSize: '0.92rem', color: 'var(--indigo-deep)' }}>
              External research runs through your editable trusted-source registry via Tavily, verified
              by ID (S1, S2…) on the server. Bible references are validated against bundled KJV data and
              inserted verbatim.
            </p>
          </div>
        </div>
      </section>

      <footer className="landing-footer-bar">
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px', fontWeight: 700 }}>
          <BookOpen size={16} />
          <span>No accounts or passwords—private random workspace key saved locally and synced to MongoDB Atlas.</span>
        </div>
        <Link to="/history" style={{ fontWeight: 800, textDecoration: 'underline' }}>
          Manage workspace key &amp; export
        </Link>
      </footer>
    </main>
  );
}

