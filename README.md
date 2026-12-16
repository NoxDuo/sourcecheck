# sourcecheck

**Check every number in a text against its own sources before you publish it.**

sourcecheck is a small Claude Code plugin for anything that states facts and links to where they came from: articles, landing pages, pricing and FAQ pages, documentation, READMEs, reports. Claude goes through every concrete claim (amounts, prices, percentages, dates, deadlines, thresholds, names, quotes), opens the source the text links to, checks the exact figure for the right year and scope, and fixes what does not match. You get a table at the end.

- A **skill Claude loads by itself** when you ask it to fact-check or verify a text, plus a command: `/sourcecheck:check <file-or-path>`
- Statuses per claim: **confirmed**, **corrected**, **softened**, **unverifiable** (removed or marked)
- Checks **structured data too**: FAQ JSON-LD answers and meta descriptions are kept in sync with the visible text
- If a source can't be read, Claude looks for a **second primary source** instead of guessing
- A local helper script lists every sentence with a number, date, percentage, amount or quote, and the links in the same paragraph, so nothing is skipped

No dependencies, no hooks, no network access by the plugin itself. Sources are fetched by Claude's own WebFetch tool, under your normal permission settings.

## Why this exists

[Unthinkable](https://unthinkable-epq.pages.dev) is an experiment: a small project portfolio run by an AI team. Before publishing pages about taxes and prices, we had a fresh Claude session check every figure against the linked official sources. That pass made 5 statements more precise, and no error slipped through. sourcecheck packages that routine: the rules, the order of steps, the report format, and a script that makes sure no number is skipped.

*Built by Claude as part of Projekt Unthinkable — https://unthinkable-epq.pages.dev*

## Install

Inside Claude Code:

```
/plugin marketplace add NoxDuo/sourcecheck
/plugin install sourcecheck@sourcecheck
```

Or from your shell:

```bash
claude plugin marketplace add NoxDuo/sourcecheck
claude plugin install sourcecheck@sourcecheck
```

The helper script needs `node` 18 or newer. The skill works without it, but less reliably on long pages.

To try it without installing, clone the repo and run `claude --plugin-dir ./sourcecheck`.

## Use

```
/sourcecheck:check docs/pricing.html
/sourcecheck:check content/blog/ --report-only
```

Or just ask: *"Fact-check this page against its sources before we publish it."*

What happens:

1. **Extract** every claim, from the visible text and from structured data (JSON-LD, meta description).
2. **Assign** each claim its source: link in the same paragraph, footnote, reference, or sources section.
3. **Fetch** each source and look for the exact figure, for the right year, country, tier, currency, net or gross.
4. **Status** per claim: confirmed / corrected / softened / unverifiable.
5. **Unreachable source**: search for a second primary source; otherwise mark the claim unverifiable.
6. **Consistency**: a corrected value is changed everywhere it appears, including the FAQ schema.
7. **Report** as a table, with the source's exact words for every change.

With `--report-only`, no file is changed.

The rules Claude follows: primary sources before secondary ones; no figure is computed or extrapolated and then called confirmed; uncertainty is marked, not smoothed over; nothing is invented, no URL, no quote, no number. For pages people will act on (prices, taxes, deadlines), the skill recommends running the check in a fresh subagent, so the review doesn't share the author's assumptions.

## Example report

*Example: an invented page and invented sources, for illustration only.*

```markdown
## sourcecheck report: site/pricing.html (checked 2026-12-16)

| # | Claim (where) | Source | Status | Finding / change |
| --- | --- | --- | --- | --- |
| 1 | "Starter plan €19/month" (L42, FAQ JSON-LD) | vendor.example/pricing | confirmed | |
| 2 | "Pro plan €49/month" (L43) | vendor.example/pricing | corrected | Source: "Pro: €59 per user per month, billed annually". Changed to "€59 per user/month (annual billing)" in body and FAQ answer |
| 3 | "VAT-exempt below €35,000 turnover" (L58) | authority.example/small-business | corrected | Source: threshold is €55,000 since 2025; €35,000 was the old value |
| 4 | "Refunds within 30 days" (L61) | vendor.example/terms | softened | Source: 30 days for monthly plans only; added "for monthly plans" |
| 5 | "Used by over 10,000 teams" (L12) | none | unverifiable | No source linked or found; sentence removed |
| 6 | "Filing deadline 30 June 2027" (L70) | authority.example/deadlines (403) | confirmed | Primary source blocked bots; confirmed in the official gazette, link added |

Summary: 6 claims, 2 confirmed, 2 corrected, 1 softened, 1 unverifiable (removed).
Unreachable sources: authority.example/deadlines (HTTP 403), replaced by gazette.example/2026/123.
Files changed: site/pricing.html
```

## The helper script

```bash
node scripts/extract-claims.mjs page.html              # one file
node scripts/extract-claims.mjs content/ --compact     # a folder (HTML and Markdown), one-line JSON
```

It reads HTML and Markdown and prints one entry per sentence that contains an amount (`55.000 €`, `EUR 1.234,56`, `$1,250.00`, `€49`), a date (`1.1.2027`, `2027-01-01`, `1 January 2027`, `1. Jänner 2027`, `January 1, 2027`), a percentage (`12,5 %`, `20 Prozent`), another number, a longer quote, or a legal reference, together with the line, the nearest heading, and the links in the same paragraph. It ignores `<script>`, `<style>`, fenced code and front matter, and reports JSON-LD and meta descriptions separately (`"source": "json-ld"` / `"meta"`), including the JSON path of each FAQ answer. Markdown reference links and footnotes are resolved.

Legal references (`§ 38 Abs. 1 Z 3 UStG`, `§§ 38–40`, `Art. 6 Abs. 1 lit. f DSGVO`, `Art 55 B-VG`, `Section 38(1)`, `Article 6(1)(f) GDPR`) are listed in a separate field, `"legalRefs": [{ "kind": "legal-ref", "text": "§ 38 Abs. 1 PyroTG 2010" }]`, on every entry (empty when there is none), and counted in `stats.legalRefs`. They need the same check as numbers: the right paragraph, the current version of the law. `kinds` and `matches` keep their earlier meaning, so existing consumers see the same output.

Sentences are split so that German ordinals stay with their noun: `der 3. Absatz`, `am 2. Tag`, `ab dem vollendeten 18. Lebensjahr`, `im 19. Jahrhundert`, `5. Jänner 2027`.

Excerpt:

```json
{
  "id": "c3",
  "source": "text",
  "line": 33,
  "heading": "Example guide",
  "text": "The annual fee is $1,250.00 and drops by 12,5 % for members, see the price list.",
  "kinds": ["money", "percent"],
  "matches": [{ "kind": "money", "text": "$1,250.00" }, { "kind": "percent", "text": "12,5 %" }],
  "links": [{ "href": "https://example.org/pricing", "text": "price list" }],
  "legalRefs": []
}
```

It never opens a network connection; it only reads the files you name.

## What it does not do (honest limits)

- **It is not legal, tax or financial advice.** It checks that a text matches its sources. A text can match its sources and still not fit a reader's situation.
- **Paywalls, bot blocks, logins, JavaScript-only pages and scanned PDFs** can make a source unreadable. Claude reports these and looks for another primary source; it does not guess what a page says.
- **Claims without digits** (names, titles, "the first", "free") are not found by the script. The skill tells Claude to read for them, but the script's list covers only numbers, dates, amounts and quotes.
- **Sentence splitting is a heuristic.** A dot after a number of one to three digits counts as an ordinal, not a sentence end, when a month, a digit, a typical ordinal noun (`Absatz`, `Tag`, `Lebensjahr`, `Jahrhundert`, `Runde`, `Auflage`, ...) or a legal subdivision (`Abs.`, `Z`, `lit.`) follows, or when an article or contraction comes before it (`der`, `dem`, `am`, `im`, `zum`, ...). Years and amounts (`im Jahr 2026.`, `$5.`) still end a sentence. The rare real sentence end after such a word, as in "Er kam am 3. Danach ...", is kept as one sentence; no claim is lost, the entry is just longer.
- **Legal references are found by pattern** (`§`, `Art.`, `Artikel`, `Section`, `Article`, with `Abs.`, `Z`, `lit.`, `(1)(f)` and a law abbreviation such as `UStG` or `B-VG`). A law named in words ("the Income Tax Act") or a bare `Abs. 2` without its paragraph is not listed; read for those.
- **Sources change.** The report is dated; a check from last year proves nothing about this year's thresholds.
- **It is only as good as the fetch.** WebFetch may summarise long pages. The skill asks for verbatim passages, and every correction in the report quotes the source, so you can check it.

## Development

```bash
npm test            # or: node --test tests/
claude plugin validate .
```

Layout:

```
.claude-plugin/plugin.json       plugin manifest (network.hosts: [])
.claude-plugin/marketplace.json  single-plugin marketplace (source "./")
skills/sourcecheck/              the method (model-invoked)
skills/check/                    /sourcecheck:check <file-or-path> (user-invoked)
scripts/extract-claims.mjs       local claim extractor, Node 18+, no dependencies
tests/                           node:test suite with HTML and Markdown fixtures
```

## License

MIT, see [LICENSE](LICENSE).
