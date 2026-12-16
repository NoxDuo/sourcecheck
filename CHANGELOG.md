# Changelog

All notable changes to this project are documented here. The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and versions follow [Semantic Versioning](https://semver.org/).

## [0.2.0] - 2026-12-16

### Added
- Section "Lessons from real use" in the `sourcecheck` skill, learned from checking about 20 published pages: deletions are factual changes too; read legal texts in full (PDF text, cross-references); label your own calculations and assumptions; don't claim an absence, state what you checked and when; use the system clock for dates; fix every copy of a corrected fact across the site; re-check articles when a calculator reveals a rule more precisely.

## [0.1.0] - 2026-12-16

### Added
- Skill `sourcecheck` (model-invoked): the fact-check method. Extract claims, assign sources, fetch and compare for the right year and scope, status per claim (confirmed / corrected / softened / unverifiable), second primary source for unreachable links, consistency between visible text and structured data, report table. Recommends a fresh subagent for an independent pass.
- Skill `/sourcecheck:check <file-or-path> [--report-only]` (user-invoked).
- `scripts/extract-claims.mjs`: local, dependency-free extractor for HTML and Markdown. Finds sentences with amounts (de and en notation), dates, percentages, numbers and quotes, attaches the links of the same paragraph, ignores script/style/code, reports JSON-LD (FAQ answers with JSON path) and meta descriptions separately, resolves Markdown reference links and footnotes.
- Single-plugin marketplace manifest, `network.hosts: []`, and a `node:test` suite with HTML and Markdown fixtures.
