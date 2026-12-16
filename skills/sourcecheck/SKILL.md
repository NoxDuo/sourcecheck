---
name: sourcecheck
description: Fact-check a text against its own sources before it is published. Checks every concrete claim (numbers, amounts, prices, percentages, dates, deadlines, thresholds, names, quotes) against the linked source, fixes or softens what the source does not support, keeps visible text and structured data (JSON-LD, FAQ schema, meta descriptions) consistent, and reports a table of confirmed, corrected and unverifiable claims. Use when the user asks to fact-check, verify, source-check or "check the numbers" in an article, blog post, landing page, README, documentation, report or FAQ, or before publishing a page that states prices, fees, tax rules, legal deadlines or statistics with links to sources.
---

# sourcecheck

Goal: after this check, every concrete claim in the text is either backed by a source you actually read, corrected to what that source says, or marked or removed. Nothing gets invented and nothing gets extrapolated.

## Rules

- **Read before you judge.** A claim is "confirmed" only if you fetched the source in this session and found the exact figure or statement there. Not from memory, not because it "sounds right".
- **Primary sources before secondary ones.** Law texts, official authority pages, the vendor's own price page, the original study or press release come before news articles, blogs, aggregators and AI summaries. If the text cites a secondary source, try to confirm the claim at the primary one.
- **No extrapolation.** Do not compute a figure the source does not state (for example a monthly price from an annual one, a 2027 value from a 2026 one, a percentage from two absolute numbers) and then call it confirmed. If the text contains such a derived figure, say how it was derived, or mark it.
- **Right year, right scope.** Check that the source's figure applies to the year, country, product tier, currency, net or gross, and audience the text talks about. Thresholds, tax rates, fees and deadlines change every year. A correct number for the wrong year is wrong.
- **Mark what stays uncertain** instead of smoothing it over ("as of <date>", "according to <source>", "approximately", "planned"). If it cannot be backed at all, remove it or soften it, and say which you did.
- **Never invent** a source, a URL, a quote, a page number or a figure. If you can't find a source, say so.
- **Change only what the check requires.** Keep the author's wording and structure. No rewrites for style.

## Procedure

1. **Extract the claims.** Read the whole text, including structured data: JSON-LD (FAQPage answers, Product/Offer prices, Event dates), `<meta name="description">`, Open Graph tags, tables, image alt text, footnotes. For HTML or Markdown files run the helper so nothing is missed:

   ```
   node "${CLAUDE_PLUGIN_ROOT}/scripts/extract-claims.mjs" <file-or-directory>
   ```

   It prints JSON: one entry per sentence with numbers, dates, percentages, amounts or quotes, with its line, the links in the same paragraph, and a `source` of `text`, `json-ld` or `meta`. Legal references (`§ 38 Abs. 1 UStG`, `Art. 6 DSGVO`, `Section 38(1)`) are listed in `legalRefs`: check them like numbers (right paragraph, current version). It works locally and does not fetch anything. It cannot see claims without digits (names, titles, "the largest", "free", "first"): add those by reading the text yourself.

2. **Assign a source to each claim.** First the link in the same paragraph, then a footnote or reference, then a sources section at the end. If none fits, the claim has no source: plan to find a primary source (step 5) or treat it as unverifiable.

3. **Fetch and check.** Fetch each distinct source once (WebFetch) and ask for the exact passage, not a summary, for example: "Quote verbatim the sentences that state the small-business turnover threshold and the year it applies to." Compare the value, unit, currency, net or gross, date or year, and scope. For quotes, compare word for word.

4. **Give every claim a status:**
   - `confirmed`: source states exactly this, for this scope.
   - `corrected`: source states something else; fix the text to the source's figure or wording.
   - `softened`: source supports only part of it; narrow the claim ("up to", "from 2027", "for EU customers").
   - `unverifiable`: no readable source supports it; remove it or mark it clearly. Never leave it looking confirmed.

5. **Source unreachable** (404, paywall, bot block, login, timeout, empty page): look for a second **primary** source for the same fact (the authority's own page, the official journal, the vendor's docs) with WebSearch, and check there. If you find one, suggest replacing or adding the link. If not, the claim is `unverifiable`, and the report says why.

6. **Keep everything consistent.** A corrected value must be corrected everywhere: body text, headings, tables, FAQ JSON-LD answers, meta description, image alt text, and other pages in the same set if you were given a folder. Run the helper again after editing to see that no old value is left.

7. **Report** as a table, then a short summary. Use this format:

   ```markdown
   ## sourcecheck report: <file> (checked <YYYY-MM-DD>)

   | # | Claim (where) | Source | Status | Finding / change |
   | --- | --- | --- | --- | --- |
   | 1 | "Fee is €49/month" (L12, FAQ JSON-LD) | vendor.example/pricing | corrected | Source: €59/month since 2026-03; changed in body and FAQ |
   | 2 | "Deadline 30 June 2027" (L20) | authority.example/deadlines | confirmed | |
   | 3 | "Used by 40% of teams" (L31) | none (blog link 404) | unverifiable | No primary source found; sentence removed |

   Summary: 14 claims, 10 confirmed, 2 corrected, 1 softened, 1 unverifiable (removed).
   Unreachable sources: ...
   Not checked (and why): ...
   ```

   Quote the source's exact words for every `corrected` or `softened` row. If you changed files, list the files.

## Lessons from real use

These rules come from running this check on about 20 published pages (tax, social insurance, prices, legal rules, customs):

- **Removing a claim is also a factual change.** If you (or an earlier editor) delete or water down a statement because it "looks doubtful", check the source first. A correct requirement (for example a permit an authority demands) that gets deleted makes the text wrong by omission.
- **Read legal texts in full, not summarized.** For laws and official gazettes, download the PDF and extract the text (for example with `pdftotext`) instead of asking a fetch tool for a summary. Cross-references matter: a sentence like "§ X applies accordingly" can change the result (for example a reduced first adjustment for new cases).
- **Label your own calculations.** If the text derives a figure (a new rate times an old base, a sum, a rounding) that no source states, keep it only if it is marked as a calculation ("our calculation: 1,308.39 × 1.033") and the inputs are sourced. Where the law is silent (for example on rounding), say that your rule is an assumption.
- **Don't prove an absence.** "Not yet published" is rarely verifiable. Write what you checked and when: "we found no official publication as of <date>".
- **Check the date you write.** Use the system clock (`date`) for "as of" lines; never estimate.
- **Fix every copy.** Facts are often repeated on other pages (FAQs, translations, overview pages, derived calculators). After a correction, search the whole site for the old wording or value and fix it there too.
- **A tool needs a stricter check than an article.** Building a calculator forces you to read the rule exactly; use that reading to re-check any article that states the same rule.

## Independent review with a fresh subagent

For important pages (prices, taxes, legal deadlines, anything a reader will act on), the check is stronger when it is done by someone who did not write the text. If you can start subagents, give the check to a fresh subagent: pass it the file paths and these rules, not your own opinion of which claims are right. It will read the sources without the author's assumptions. Then apply its corrections and review its table yourself.

## Limits

- This is a source check, not legal, tax or financial advice. A text can match its sources and still be wrong for the reader's case; say so if the topic is legal or tax-related.
- Paywalls, bot protection, JavaScript-only pages and scanned PDFs can make a source unreadable. Report them; never guess what they say.
- Sources change. The report states the date of the check.
