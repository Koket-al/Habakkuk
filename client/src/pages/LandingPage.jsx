import React from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, BookText, Languages, ShieldCheck } from 'lucide-react';
import '../styles/landing.css';

export default function LandingPage() {
  return (
    <main className="nb-container">
      {/* Hero section */}
      <section className="landing-hero" id="golden-rule">
        <div>
          <span className="landing-badge-tilt">Habakkuk · Bible Study Companion</span>
          <h1 className="landing-h1">
            Read deeply.
            <br />
            Let Scripture
            <br />
            speak first.
          </h1>
          <p className="landing-sub">
            Habakkuk is a peaceful place to read the Bible, explore each book&apos;s historical
            background, record your own study notes, and walk step by step through Observation,
            Interpretation, and Application across all 66 books of Scripture.
          </p>
          <div style={{ display: 'flex', gap: '12px', flexWrap: 'wrap' }}>
            <Link
              to="/dashboard"
              className="nb-btn nb-btn-green"
              style={{ fontSize: '1.05rem', padding: '14px 26px' }}
            >
              Start studying
              <ArrowRight size={19} />
            </Link>
            <Link
              to="/read"
              className="nb-btn nb-btn-sand"
              style={{ fontSize: '1.05rem', padding: '14px 22px' }}
            >
              <BookText size={18} />
              Open the Bible
            </Link>
          </div>
        </div>

        <div className="landing-right-panel" id="modes">
          <div className="landing-eyebrow-row">
            <span>What You Can Do Here</span>
            <span style={{ textDecoration: 'underline' }}>Three guided paths</span>
          </div>

          <div className="landing-mode-box">
            <div style={{ fontWeight: 800, fontSize: '1.05rem', marginBottom: '4px' }}>
              Study at your own pace—never rushed
            </div>
            <div style={{ fontSize: '0.88rem', color: 'var(--indigo-deep)' }}>
              Open any book to read freely, learn its historical setting, ask questions, or request a
              passage study only when you are ready.
            </div>
            <div className="landing-chips-row">
              <span className="landing-chip">
                <strong>A</strong> Book Background
              </span>
              <span className="landing-chip">
                <strong>B</strong> Bible Q&amp;A
              </span>
              <span className="landing-chip">
                <strong>C</strong> Inductive Study
              </span>
            </div>
          </div>

          <div className="landing-green-callout">
            <div>
              <div style={{ fontWeight: 800, fontSize: '1.05rem', marginBottom: '3px' }}>
                All 66 Books · 1769 King James Bible
              </div>
              <div style={{ fontSize: '0.84rem', opacity: 0.95 }}>
                39 Old Testament &amp; 27 New Testament books ready to read and study anytime
              </div>
            </div>
            <span
              style={{
                background: 'var(--yellow-bright)',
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
                Hebrew &amp; Greek Word Studies
              </div>
              <div style={{ fontSize: '0.8rem', marginTop: '4px', color: 'var(--indigo-deep)' }}>
                Original word meanings, grammar notes, and cross-references tied to each verse
              </div>
            </div>

            <div className="landing-dual-purple">
              <div style={{ display: 'flex', alignItems: 'center', gap: '7px', fontWeight: 800, fontSize: '0.94rem' }}>
                <ShieldCheck size={17} />
                Trusted Historical Research
              </div>
              <div style={{ fontSize: '0.8rem', marginTop: '4px', opacity: 0.95 }}>
                Historical context and scholarly sources clearly cited beside Scripture
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* 3 tilted highlights strip */}
      <section className="landing-stats-row" aria-label="Platform highlights">
        <div className="landing-stat-card tilt-left">
          <div className="landing-stat-big" style={{ color: 'var(--crimson-deep)' }}>
            66 books
          </div>
          <div className="landing-stat-dash" />
          <div className="landing-stat-desc">
            Read Old &amp; New Testaments chapter by chapter
          </div>
        </div>

        <div className="landing-stat-card tilt-mid">
          <div className="landing-stat-big" style={{ color: 'var(--orange-flame)' }}>
            3 steps
          </div>
          <div className="landing-stat-dash" />
          <div className="landing-stat-desc">
            Observe, Interpret, Apply in order
          </div>
        </div>

        <div className="landing-stat-card tilt-right">
          <div className="landing-stat-big" style={{ color: 'var(--ink-black)' }}>
            Your pace
          </div>
          <div className="landing-stat-dash" />
          <div className="landing-stat-desc">
            Keep personal notes &amp; discoveries together
          </div>
        </div>
      </section>

      {/* Full-width banner + 2-column split explaining the platform */}
      <section id="method" aria-label="How Habakkuk supports Inductive Bible Study">
        <div className="landing-banner">
          <span className="landing-banner-tag">OIA Method</span>
          <div style={{ fontWeight: 800, fontSize: '1.28rem', letterSpacing: '-0.02em' }}>
            Anchored in Scripture. Built for careful study.
          </div>
          <div style={{ fontSize: '0.88rem', opacity: 0.95, borderLeft: '2px solid rgba(251,245,221,0.35)', paddingLeft: '16px' }}>
            Every word count, cross-reference, and historical note serves the exact passage you choose.
          </div>
        </div>

        <div className="landing-split-grid">
          <div className="landing-split-green">
            <div className="landing-split-kicker">1 · Read &amp; Observe First</div>
            <h2 className="landing-split-title">
              Read the passage and write your own observations first
            </h2>
            <p style={{ margin: 0, fontSize: '0.88rem', opacity: 0.95 }}>
              Notice repeated words, people, contrasts, promises, and book background at your own pace.
            </p>
          </div>

          <div className="landing-split-sand">
            <div className="landing-split-kicker">2 · Interpret &amp; Apply</div>
            <h2 className="landing-split-title">
              Grow deeper in meaning, context, and daily faithfulness
            </h2>
            <p style={{ margin: 0, fontSize: '0.88rem', color: 'var(--indigo-deep)' }}>
              Explore verse-by-verse meaning, honest scholarly perspectives, practical application, and compare with your notes.
            </p>
          </div>
        </div>
      </section>

      <footer className="landing-footer-bar">
        <div style={{ fontWeight: 700 }}>
          &copy; {new Date().getFullYear()} 5Kilo Fellowship. All rights reserved.
        </div>
      </footer>
    </main>
  );
}

