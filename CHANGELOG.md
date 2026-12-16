# Changelog

All notable changes to this project are documented here. The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and versions follow [Semantic Versioning](https://semver.org/).

## [0.2.1] - 2026-12-16

### Fixed
- `extract-claims.mjs`: a German ordinal before a noun no longer ends the sentence ("im 3. Absatz", "am 2. Tag", "die 1. Runde", "ab dem 18. Tag", "im 19. Jahrhundert", "§ 38 Abs. 1. Z 3"). A dot after a bare 1- to 3-digit number is an ordinal when a month, digit, typical ordinal noun or legal subdivision follows, or when an article or contraction precedes it. Years and amounts ("im Jahr 2026.", "$5.") still end a sentence; the remaining edge case ("Er kam am 3. Danach ...") is documented and tested. On 15 real guide pages this joined 19 sentences that 0.2.0 had split after an ordinal.
- The script reported version 0.1.0; it now reports 0.2.1, and a test keeps it equal to package.json.

### Added
- Legal references as their own claim kind `legal-ref` (`§ 38 Abs. 1 Z 3 UStG`, `§§ 38–40`, `Art. 6 Abs. 1 lit. f DSGVO`, `Art 55 B-VG`, `Section 38(1)`, `Article 6(1)(f) GDPR`), in a new per-claim field `legalRefs` and in `stats.legalRefs`. Existing fields (`kinds`, `matches`, `links`, ...) are unchanged. A sentence whose only claim is a legal reference is now listed.
- Tests: ordinal and legal-reference fixtures (German HTML, English Markdown), the documented edge case, and a regression test that compares the 0.2.0 fixtures with their 0.2.0 output (`tests/golden/v0.2.0.json`).

## [0.2.0] - 2026-12-16

### Added
- Section "Lessons from real use" in the `sourcecheck` skill, learned from checking about 20 published pages: deletions are factual changes too; read legal texts in full (PDF text, cross-references); label your own calculations and assumptions; don't claim an absence, state what you checked and when; use the system clock for dates; fix every copy of a corrected fact across the site; re-check articles when a calculator reveals a rule more precisely.

## [0.1.0] - 2026-12-16

### Added
- Skill `sourcecheck` (model-invoked): the fact-check method. Extract claims, assign sources, fetch and compare for the right year and scope, status per claim (confirmed / corrected / softened / unverifiable), second primary source for unreachable links, consistency between visible text and structured data, report table. Recommends a fresh subagent for an independent pass.
- Skill `/sourcecheck:check <file-or-path> [--report-only]` (user-invoked).
- `scripts/extract-claims.mjs`: local, dependency-free extractor for HTML and Markdown. Finds sentences with amounts (de and en notation), dates, percentages, numbers and quotes, attaches the links of the same paragraph, ignores script/style/code, reports JSON-LD (FAQ answers with JSON path) and meta descriptions separately, resolves Markdown reference links and footnotes.
- Single-plugin marketplace manifest, `network.hosts: []`, and a `node:test` suite with HTML and Markdown fixtures.
