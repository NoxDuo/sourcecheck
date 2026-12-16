// Tests for scripts/extract-claims.mjs. Run: node --test tests/

import { test } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import {
  extractFile, extractFromHtml, extractFromMarkdown, findMatches, splitSentences,
} from '../scripts/extract-claims.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const FIX = (f) => path.join(ROOT, 'tests', 'fixtures', f);
const SCRIPT = path.join(ROOT, 'scripts', 'extract-claims.mjs');

const byMatch = (claims, text) => claims.find((c) => c.matches.some((m) => m.text === text));
const hrefs = (claim) => claim.links.map((l) => l.href);
const kindOf = (text) => findMatches(`x ${text} x`).map((m) => `${m.kind}:${m.text}`);

// ---------- pattern detection

test('amounts in German and English notation', () => {
  assert.deepEqual(kindOf('55.000 €'), ['money:55.000 €']);
  assert.deepEqual(kindOf('EUR 1.234,56'), ['money:EUR 1.234,56']);
  assert.deepEqual(kindOf('1.234,56 €'), ['money:1.234,56 €']);
  assert.deepEqual(kindOf('$1,250.00'), ['money:$1,250.00']);
  assert.deepEqual(kindOf('€55,000'), ['money:€55,000']);
  assert.deepEqual(kindOf('490 EUR'), ['money:490 EUR']);
  assert.deepEqual(kindOf('2,5 Mio. Euro'), ['money:2,5 Mio. Euro']);
  assert.deepEqual(kindOf('USD 3 million'), ['money:USD 3 million']);
});

test('date formats: 1.1.2027, 2027-01-01, 1 January 2027 and relatives', () => {
  assert.deepEqual(kindOf('1.1.2027'), ['date:1.1.2027']);
  assert.deepEqual(kindOf('31.03.27'), ['date:31.03.27']);
  assert.deepEqual(kindOf('2027-01-01'), ['date:2027-01-01']);
  assert.deepEqual(kindOf('1 January 2027'), ['date:1 January 2027']);
  assert.deepEqual(kindOf('1. Jänner 2027'), ['date:1. Jänner 2027']);
  assert.deepEqual(kindOf('January 1, 2027'), ['date:January 1, 2027']);
  assert.deepEqual(kindOf('15. März'), ['date:15. März']);
  assert.deepEqual(kindOf('March 2027'), ['date:March 2027']);
});

test('percentages and plain numbers', () => {
  assert.deepEqual(kindOf('12,5 %'), ['percent:12,5 %']);
  assert.deepEqual(kindOf('20 Prozent'), ['percent:20 Prozent']);
  assert.deepEqual(kindOf('3.5 percent'), ['percent:3.5 percent']);
  assert.deepEqual(kindOf('14 days'), ['number:14']);
});

test('no false date from an invalid day or month', () => {
  assert.deepEqual(kindOf('45.13.2027'), findMatches('x 45.13.2027 x').filter((m) => m.kind !== 'date').map((m) => `${m.kind}:${m.text}`));
});

test('sentence splitting keeps dates, ordinals and abbreviations together', () => {
  assert.deepEqual(splitSentences('Gilt ab 1.1.2027. Danach nicht mehr.'), ['Gilt ab 1.1.2027.', 'Danach nicht mehr.']);
  assert.deepEqual(splitSentences('Frist ist der 5. Jänner 2027, z. B. für Anträge.'), ['Frist ist der 5. Jänner 2027, z. B. für Anträge.']);
  assert.deepEqual(splitSentences('It costs $5. That is cheap.'), ['It costs $5.', 'That is cheap.']);
});

// ---------- HTML fixture

test('HTML: finds every expected claim in the fixture', () => {
  const r = extractFile(FIX('sample.html'));
  assert.equal(r.format, 'html');
  const text = r.claims.filter((c) => c.source === 'text');
  const all = text.flatMap((c) => c.matches.map((m) => `${m.kind}:${m.text}`));
  for (const expected of [
    'money:55.000 €', 'date:1.1.2025', 'money:$1,250.00', 'percent:12,5 %', 'date:2027-01-01',
    'date:1 January 2027', 'percent:20 Prozent', 'money:EUR 1.234,56', 'money:€49', 'money:490 EUR',
  ]) assert.ok(all.includes(expected), `missing ${expected}; got ${all.join(', ')}`);
  assert.equal(text.length, 7, 'seven sentences with claims in the visible text');
  assert.ok(!text.some((c) => /ohne Zahlen/.test(c.text)), 'sentence without numbers is not a claim');
});

test('HTML: links belong to the paragraph they appear in', () => {
  const { claims } = extractFile(FIX('sample.html'));
  assert.deepEqual(hrefs(byMatch(claims, '55.000 €')), ['https://example.gov/ustg'], 'link later in the same paragraph counts');
  assert.deepEqual(hrefs(byMatch(claims, '1.1.2025')), ['https://example.gov/ustg']);
  assert.deepEqual(hrefs(byMatch(claims, '$1,250.00')), ['https://example.org/pricing']);
  assert.deepEqual(hrefs(byMatch(claims, '2027-01-01')), ['https://example.gov/deadlines']);
  assert.deepEqual(hrefs(byMatch(claims, '1 January 2027')), [], 'next list item does not inherit the link');
  assert.deepEqual(hrefs(byMatch(claims, '€49')), []);
  assert.ok(!claims.some((c) => hrefs(c).includes('https://example.com/other')), 'link from an unrelated paragraph is not attached');
});

test('HTML: ignores script and style, keeps JSON-LD as structured data', () => {
  const r = extractFile(FIX('sample.html'));
  const flat = JSON.stringify(r.claims);
  for (const noise of ['777', '12345', '99 %', '2099']) assert.ok(!flat.includes(noise), `noise "${noise}" leaked`);
  const ld = r.claims.filter((c) => c.source === 'json-ld');
  assert.equal(ld.length, 1);
  assert.equal(ld[0].question, 'Wie hoch ist die Umsatzgrenze?');
  assert.match(ld[0].path, /mainEntity\[0\]\.acceptedAnswer\.text$/);
  assert.deepEqual(ld[0].matches.map((m) => m.text), ['55.000 €']);
  assert.deepEqual(hrefs(ld[0]), ['https://example.gov/ustg']);
  const meta = r.claims.filter((c) => c.source === 'meta');
  assert.equal(meta.length, 1);
  assert.match(meta[0].text, /55\.000 €/);
});

test('HTML: line numbers point at the paragraph', () => {
  const { claims } = extractFile(FIX('sample.html'));
  assert.equal(byMatch(claims, '$1,250.00').line, 33);
});

test('HTML: invalid JSON-LD is reported, not fatal', () => {
  const r = extractFromHtml('<script type="application/ld+json">{ broken</script><p>Costs 5 €.</p>');
  assert.ok(r.claims.some((c) => c.error && /invalid JSON-LD/.test(c.error)));
  assert.ok(r.claims.some((c) => c.text === 'Costs 5 €.'));
});

// ---------- Markdown fixture

test('Markdown: claims, links per paragraph, reference links and footnotes', () => {
  const r = extractFile(FIX('sample.md'));
  assert.equal(r.format, 'markdown');
  const { claims } = r;
  assert.deepEqual(hrefs(byMatch(claims, '€55,000')), ['https://example.gov/guide']);
  assert.deepEqual(hrefs(byMatch(claims, '1 January 2025')), ['https://example.gov/guide']);
  const pct = byMatch(claims, '18,5 %');
  assert.ok(pct.matches.some((m) => m.kind === 'date' && m.text === '31.3.2027'));
  assert.deepEqual(hrefs(pct), ['https://example.gov/merkblatt.pdf'], 'reference link in the same paragraph');
  assert.deepEqual(hrefs(byMatch(claims, '1.234,56 €')), ['https://example.org/fees'], 'footnote link');
  assert.ok(byMatch(claims, '$19.99'), 'table cell');
});

test('Markdown: skips fenced code and front matter', () => {
  const flat = JSON.stringify(extractFile(FIX('sample.md')).claims);
  assert.ok(!flat.includes('999'));
  assert.ok(!flat.includes('2099'));
});

test('Markdown: bare URL and inline HTML links count as sources', () => {
  const r = extractFromMarkdown('Rate is 4 % (https://example.org/rates). Fee <a href="https://example.org/fee">here</a> is 10 €.');
  assert.deepEqual(r.claims[0].links.map((l) => l.href).sort(), ['https://example.org/fee', 'https://example.org/rates']);
  assert.equal(r.claims.length, 2);
});

// ---------- CLI

test('CLI prints JSON for a directory and exits 0', () => {
  const res = spawnSync(process.execPath, [SCRIPT, path.join(ROOT, 'tests', 'fixtures')], { encoding: 'utf8' });
  assert.equal(res.status, 0, res.stderr);
  const out = JSON.parse(res.stdout);
  assert.equal(out.tool, 'sourcecheck/extract-claims');
  assert.equal(out.files.length, 2);
});

test('CLI exits 2 without arguments or for a missing path', () => {
  assert.equal(spawnSync(process.execPath, [SCRIPT], { encoding: 'utf8' }).status, 2);
  assert.equal(spawnSync(process.execPath, [SCRIPT, path.join(ROOT, 'nope.md')], { encoding: 'utf8' }).status, 2);
});

test('quotes pair their own quote marks; numbers inside file names are skipped', () => {
  assert.deepEqual(kindOf('called “Weihnachten” and “Stephanstag” here'), []);
  assert.deepEqual(kindOf('she said „Wir liefern ab morgen“ today'), ['quote:„Wir liefern ab morgen“']);
  assert.deepEqual(kindOf('the file report-2027-final.ics'), []);
});
