# Data Provenance & Attribution

All Scripture, original-language morphology/lexicons, and cross-references are bundled locally inside `/server/data/` with zero runtime calls to external Bible APIs.

---

## 1. King James Version (Standardized 1769 Text)
- **Source Dataset:** eBible.org `eng-kjv2006` (66-book edition with Strong's markup)
- **Download URL:** https://ebible.org/Scriptures/eng-kjv2006_usfm.zip
- **Download Date:** 2026-12-24
- **SHA-256 (`eng-kjv2006_usfm.zip`):** `78f16ccdd16a03866285e103a0bb147480efaab6466d345e6de26a6cf0486d92`
- **SHA-256 (`server/data/kjv.json`):** `5fb1f80860b3b42b8ab4fc869b49d52fff150955b4ad552459a8abf58ae33738`
- **License & Legal Notice:** Public Domain (eBible.org / Crosswire Bible Society). In the United Kingdom, printing or importing printed copies is restricted by Crown letters patent held by Cambridge University Press, Oxford University Press, and Collins.
- **Attribution:** Courtesy of Crosswire Bible Society and eBible.org (https://eBible.org).
- **Conversion Steps (`server/scripts/build-kjv.mjs`):**
  1. Parsed all 66 USFM files (`02-GEN` through `96-REV`) in standard biblical order.
  2. Stripped embedded Strong's tags (`\w ...|strong="..."\w*` and nested `\+w ...\+w*`) while retaining exact 1769 surface wording and punctuation.
  3. Rendered `\nd` / `\+nd` divine-name markers as `LORD` / `GOD` (`LORD’s`, `JEHOVAH`, `Jah`) with `d: 1` segment flag so `LORD` and `GOD` remain distinct from `Lord` and `God`.
  4. Flagged translator-supplied italic spans (`\add` / `\+add`) with `i: 1` segment flag and words of Jesus (`\wj`) with `j: 1`.
  5. Extracted Psalm superscriptions (`\d`), section headings (`\s1`), epistle postscripts/colophons, paragraph breaks (`¶`, `\p`), poetry breaks (`\q1`, `\b`), and marginal footnotes (`\f`) separately from verse text.
  6. Verified exact integrity counts: **66 books** (`39` OT, `27` NT), **1,189 chapters**, **31,102 verses**.

---

## 2. Original Languages & Lexicons — STEPBible-Data
- **Source Repository:** https://github.com/STEPBible/STEPBible-Data
- **License:** Creative Commons Attribution 4.0 International (**CC BY 4.0**) — explicitly grants software bundling and sending subsets to AI servers with attribution.
- **Attribution:** Data created by **STEPBible.org** based on work at **Tyndale House Cambridge** (`https://www.stepbible.org`, `https://github.com/STEPBible/STEPBible-Data`).
- **Datasets Included (Compiled `24,837` lexicon entries across `66` per-book files, `31,093` verses indexed; `step-lexicon.json` SHA-256: `574cee3e7917e3b04275267dc84fa4c7ffb9d7a79f3c85a73eaff2e5a0616c84`):**
  - **TAHOT:** Translators Amalgamated Hebrew OT (`Gen-Deu` SHA-256 `7763ef367bb0e6e1c1a95fb9b652e1d611b2481827611433e82abbf229216d70`, `Jos-Est` `b79add01a8c95673e31ec3ab8ad86183d2312cd96421ddf21f3d1f74377526a7`, `Job-Sng` `e0416880bb78f46715bb17ce3526b623c3051da0ef83f7bf83beaad350e6272e8`, `Isa-Mal` `d5a609f5a4b9f7757a2615e55877b07f9f6931a8afccef012c0b4bf662caf540`)
  - **TAGNT:** Translators Amalgamated Greek NT (`Mat-Jhn` SHA-256 `d4c0c820fdf9f2b450c9f96ce6103d6875028affd2e44094d753f1329ca1fd85`, `Act-Rev` `122040eeeaeba50d6abbf67b39cacaff687211bda69b080e5d53927c830d9968`) — prioritizes **Textus Receptus (TR / Scrivener 1894)** readings behind the KJV and explicitly marks NA28 vs. TR differences
  - **TBESH:** Translators Brief Lexicon of Extended Strong's for Hebrew (SHA-256 `848eef2ac16753a43694897dbb9e8f266725e7cc9da4809f367ee5b990f05dbb`)
  - **TBESG:** Translators Brief Lexicon of Extended Strong's for Greek (SHA-256 `734a5b64a1152f67604bf09d32f15c0ba537151961752fcf168087b41b4d93ea`)
- **Conversion Steps (`server/scripts/build-stepbible.mjs`):**
  - Compiled `TBESH` and `TBESG` into `/server/data/step-lexicon.json` and per-book `TAHOT`/`TAGNT` word tables into `/server/data/step/<BOOKID>.json` to keep server memory well within Render's 512 MB free-tier RAM limit.

---

## 3. Cross-References — OpenBible.info
- **Source URL:** https://a.openbible.info/data/cross-references.zip
- **Download Date:** 2026-12-24
- **SHA-256 (`cross-references.zip`):** `eb555c29fd4e27c1c6bde5c8271a20147e834ba9dcdba93101ae8b36aca49192`
- **License:** Creative Commons Attribution 4.0 International (**CC BY 4.0**) — `#www.openbible.info CC-BY 2026-12-21`
- **Conversion Steps (`server/scripts/build-xrefs.mjs`):**
  - Parsed `cross_references.txt`, validated every source and target reference against the 66-book KJV dataset (`341,501` valid cross-reference links kept, `3,298` non-positive/unmatched skipped), sorted by community vote weight, and wrote top 12 cross-references per verse into `/server/data/xrefs/<BOOKID>.json`.

---

## 4. Afaan Oromoo — Biblica® Open New Oromo Contemporary Version™
- **Source Dataset:** eBible.org `gaz` (Latin script)
- **Download URL:** https://ebible.org/Scriptures/gaz_usfm.zip
- **Download Date:** 2026-12-24
- **SHA-256 (`gaz_usfm.zip`):** `4e35ef0bcf228e7731a2ec17ff2bc8390d268df06de5e8e6a9174ee498f7c7f6`
- **SHA-256 (`server/data/gaz.json`):** `245ae07e9b560718f1321ddc48f86268421ab06b833949d2c7d1485ce7c0cc9d`
- **Copyright & License:** Biblica® Open New Oromo Contemporary Version™, © 2022 Biblica, Inc., licensed under Creative Commons Attribution-ShareAlike 4.0 International (**CC BY-SA 4.0**). Available at `www.biblica.com` and `open.bible`.
- **Conversion Steps (`server/scripts/build-translations.mjs`):**
  - Parsed all 66 canonical USFM books (`1,189` chapters, `31,102` verse entries including 1 combined range at Matthew 2:5–6), preserving multi-line poetry/list verse continuations, extracting footnotes separately, and never altering or moving verse numbers.

---

## 5. Amharic Bible (Door43 ULB Old Testament + eBible 1962 New Testament)
- **Old Testament Source Dataset:** Door43 `am_ulb` v7.2 (`https://git.door43.org/Door43-Catalog/am_ulb/archive/v7.2.zip`)
- **Old Testament SHA-256 (`am_ulb.zip`):** `78046cc337c77ef50a9319c621a4875a19efaf7c728ee0ec8a57b62ac355db00`
- **Old Testament License:** Creative Commons Attribution-ShareAlike 4.0 International (**CC BY-SA 4.0**) — Door43 World Missions Community (`Original work available at https://door43.org/.`).
- **New Testament Source Dataset:** eBible.org `amh` (`https://ebible.org/Scriptures/amh_usfm.zip`)
- **New Testament SHA-256 (`amh_usfm.zip`):** `98a18377d4a3ba2d7ef082a9d31f3fc03d0480574e6053c44b948f31dd6dd77c`
- **New Testament Copyright & License:** © 1962, 2003 United Bible Societies, with permission of the Bible Society of Ethiopia. (Non-commercial use only with full copyright statement included.)
- **Download Date:** 2026-12-24
- **SHA-256 (`server/data/amh.json`):** `453eb4b6fafaca8503c59dd32a8be52ea5f5208f00075c7e1901404960598b63`
- **Conversion Steps (`server/scripts/build-translations.mjs`):**
  - Compiled all **66 canonical books** (**1,189 chapters**, **30,506 verse entries**): all **39 Old Testament books** from Door43 `am_ulb` (`7` combined verse ranges preserved verbatim) and all **27 New Testament books** from eBible.org `amh` (`254` combined verse ranges such as John 1:24–26 preserved verbatim and flagged `"incomplete in this copy"`). Each testament displays its respective copyright/license attribution cleanly.


