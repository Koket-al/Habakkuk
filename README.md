# Berean Desk — Personal Inductive Bible Study (IBS) AI Agent

A full-stack JavaScript Inductive Bible Study partner built around one Golden Rule: **you study Scripture independently first**. Selecting a book or asking a question never triggers a full study. Book Background, Questions & Answers, and Comprehensive IBS Analysis are strictly separated in both endpoints and prompts.

## Features
- **1769 King James Version (Bundled):** 66-book Protestant canon (`39` OT, `27` NT), `1,189` chapters, `31,102` verses converted from eBible.org `eng-kjv2006` USFM. Preserves divine names (`LORD` / `GOD`), translator-added italics, paragraph breaks, titles, and footnotes with zero runtime Bible API calls.
- **Original Languages & Cross-References:** Bundled Tyndale House **STEPBible-Data** (CC BY 4.0) — `TAHOT`, `TAGNT` (prioritizing Textus Receptus readings behind the KJV), `TBESH`, and `TBESG` — plus **OpenBible.info** cross-references (CC BY 4.0).
- **Deterministic Text-Analysis Engine (Code, not AI):** Exact word counts with verse locations, divine-name distinction (`LORD` vs `Lord`), longest maximal repeated phrases (not crossing `. ? !`), separate related-word families, optional per-chapter breakdown, and transparent stopword filtering.
- **Three Enforced Study Modes:**
  1. **Mode A — Book Background:** 17-part historical, cultural, literary, and geographical introduction saved per book (no observations/interpretation/application).
  2. **Mode B — Direct Q&A:** Context-aware answers with server-verified KJV wording, STEPBible language insights, honest scholarly disagreements, and follow-up threads.
  3. **Mode C — Comprehensive IBS Analysis:** Resumable chunked job pipeline (`Observation` with `Text`/`Inference` tags, `Interpretation`, `Application`, `Additional Discoveries`, `Cross-References & Languages`, and `Sources`). Supports natural-language chat confirmation cards and pauses safely on `429` rate limits.
- **Trusted Research & Citations:** Tavily Search restricted (`includeDomainsMode: "restrict"`) to your editable `/server/trusted-sources.json` registry, cached in MongoDB, link-checked, and strictly mapped to `S1..Sn` IDs (AI-written URLs are stripped server-side).
- **Private Workspace Key (No Accounts):** Random UUID v4 key stored in browser `localStorage` and sent via `X-Workspace-Key` header (never in URLs). Autosaved notes, side-by-side compare, JSON export, and validated JSON import.

---

## Project Structure
- `/client` — Vite + React (JavaScript, plain CSS)
- `/server` — Node.js + Express + Mongoose + Gemini (`@google/genai`) + Tavily (`@tavily/core`)
- `/server/data` — Bundled KJV JSON, STEPBible per-book JSON/lexicons, and OpenBible cross-reference JSON
- `/server/trusted-sources.json` — Editable list of approved scholarly domains for Tavily research

---

## Official Websites for Required Keys & Services
1. **MongoDB Atlas (Free M0 Cluster):** https://www.mongodb.com/atlas
2. **Google Gemini API (Google AI Studio):** https://aistudio.google.com/ (check your project's free-tier limits under **Rate Limits**)
3. **Tavily Search API:** https://app.tavily.com/
4. **Render (Backend Web Service):** https://render.com/
5. **Vercel (Frontend Hosting):** https://vercel.com/

---

## Local Setup

### 1. Server
```bash
cd server
npm install
cp .env.example .env
```
Edit `server/.env` with your `MONGODB_URI`, `GEMINI_API_KEY`, `TAVILY_API_KEY`, and review `GEMINI_MODEL_ANALYSIS` / `GEMINI_MODEL_CHAT` against your Google AI Studio Rate Limits.

Optional dataset rebuild commands (bundled datasets are already compiled in `server/data/`):
```bash
npm run build:kjv
npm run build:step
npm run build:xrefs
```

Run tests & start server:
```bash
npm test
npm run dev
```

### 2. Client
```bash
cd client
npm install
cp .env.example .env
npm run dev
```
Open `http://localhost:5173`.

---

## Deployment Guide (MongoDB Atlas + Render + Vercel)

### Step 1: MongoDB Atlas
1. Create a free **M0** cluster and database user in MongoDB Atlas.
2. Under **Network Access**, add Render's outbound IP CIDR ranges (found in your Render service **Connect → Outbound** panel) or temporary access during setup.
3. Copy your `mongodb+srv://...` connection string.

### Step 2: Render (Backend)
1. Create a **New Web Service** connected to your GitHub repo.
2. Configure:
   - **Root Directory:** `server`
   - **Build Command:** `npm install`
   - **Start Command:** `npm start`
   - **Health Check Path:** `/api/health`
3. Add environment variables from `server/.env.example`:
   `MONGODB_URI`, `GEMINI_API_KEY`, `GEMINI_MODEL_ANALYSIS`, `GEMINI_MODEL_CHAT`, `TAVILY_API_KEY`, `DAILY_AI_LIMIT`, `DAILY_SEARCH_LIMIT`, and initially `FRONTEND_ORIGIN=http://localhost:5173`.
4. Note your deployed Render URL (e.g. `https://your-ibs-api.onrender.com`).

### Step 3: Vercel (Frontend)
1. Import the same GitHub repo in Vercel.
2. Configure:
   - **Root Directory:** `client`
   - **Framework Preset:** `Vite`
   - **Environment Variable:** `VITE_API_URL=https://your-ibs-api.onrender.com`
   - `client/vercel.json` is already included to rewrite SPA routes to `/index.html`.
3. Deploy and copy your Vercel URL (e.g. `https://your-ibs-app.vercel.app`).

### Step 4: Final CORS Update
1. Update `FRONTEND_ORIGIN` on Render to your exact Vercel URL (`https://your-ibs-app.vercel.app`).
2. Redeploy Render so CORS permits your live Vercel site.

---

## Verification & Known Limits
- **Free Tier Quotas:** Free Gemini Flash models have small daily/per-minute quotas; large multi-chapter IBS analyses split by chapter and save progress to MongoDB after each chunk so you can resume anytime if a `429` rate limit occurs.
- **Render Free Tier Sleep:** After 15 minutes of inactivity, Render free web services spin down (~30–60s cold start). The client displays *"Waking up the server..."* and retries automatically.
- **Local Disk:** All workspace data, notes, and research caches persist in MongoDB Atlas—nothing is written to Render's ephemeral local disk at runtime.

