#!/usr/bin/env node
// sourcecheck: extract checkable claims from HTML or Markdown.
//
// Finds sentences that contain amounts (EUR/USD/..., de and en notation), dates,
// percentages, other numbers, longer quotations and legal references (§, Art., Section),
// and attaches the links that appear in the same paragraph. HTML <script>/<style> content is ignored, except
// JSON-LD (<script type="application/ld+json">), which is reported separately as
// structured data. Output is JSON on stdout.
//
// Local only: reads files, never touches the network. Node 18+, no dependencies.
//
// Usage: node extract-claims.mjs <file-or-directory> [more ...] [--compact]

import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

export const VERSION = '0.2.1';

// ---------------------------------------------------------------- patterns

const NUM = String.raw`(?:\d{1,3}(?:[.,   ]\d{3})+|\d+)(?:[.,]\d+)?(?:,[-–])?`;
const SCALE = String.raw`(?:\s?(?:Mio\.?|Mrd\.?|Millionen|Milliarden|million|billion|thousand|bn|k)(?![A-Za-z]))?`;
const CUR_PREFIX = String.raw`(?:US\$|€|\$|£|EUR|USD|GBP|CHF)`;
const CUR_SUFFIX = String.raw`(?:€|\$|£|EUR|USD|GBP|CHF|Euro|euros?|US-Dollar|Dollar|dollars?|Cent|cents?)(?![A-Za-z])`;

const MONTHS = [
  'January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December',
  'Januar', 'Jänner', 'Jaenner', 'Februar', 'Feber', 'März', 'Maerz', 'Mai', 'Juni', 'Juli', 'Oktober', 'Dezember',
  'Jan', 'Feb', 'Mar', 'Mär', 'Apr', 'Jun', 'Jul', 'Aug', 'Sep', 'Sept', 'Oct', 'Okt', 'Nov', 'Dec', 'Dez',
].sort((a, b) => b.length - a.length).join('|');
const MON = `(?:${MONTHS})\\.?`;

const PATTERNS = [
  // dates first: they win over plain numbers and must not be read as amounts
  ['date', String.raw`\b\d{4}-\d{2}-\d{2}\b`],
  ['date', String.raw`\b\d{1,2}\.\s?\d{1,2}\.\s?(?:\d{4}|\d{2})(?![\d.,]?\d)`],
  ['date', String.raw`\b\d{1,2}/\d{1,2}/(?:\d{4}|\d{2})\b`],
  ['date', String.raw`\b\d{1,2}(?:\.|st|nd|rd|th)?\s+(?:of\s+)?${MON}(?:\s+\d{4})?(?![A-Za-zäöü])`],
  ['date', String.raw`(?<![A-Za-zäöü])${MON}\s+\d{1,2}(?:st|nd|rd|th)?,?\s+\d{4}\b`],
  ['date', String.raw`(?<![A-Za-zäöü])${MON}\s+\d{4}\b`],
  ['money', String.raw`${CUR_PREFIX}\s?${NUM}${SCALE}`],
  ['money', String.raw`${NUM}${SCALE}\s?${CUR_SUFFIX}`],
  ['percent', String.raw`${NUM}\s?(?:%|(?:Prozentpunkte|Prozent|percentage points|per\s?cent)(?![A-Za-z]))`],
  ['quote', String.raw`„[^„“”\n]{12,300}[“”]|“[^„“”\n]{12,300}”|(?<![\w=])"[^"\n]{12,300}"|«[^«»\n]{12,300}»|»[^«»\n]{12,300}«`],
  ['number', String.raw`(?<![\w./-])${NUM}(?![\w/-]|\.\w)`],
];
const COMPILED = PATTERNS.map(([kind, src]) => [kind, new RegExp(src, 'g')]);

const URL_IN_TEXT = /\bhttps?:\/\/[^\s<>()"']+/g;

/** Find claim markers in one sentence. Earlier patterns win on overlap. */
export function findMatches(sentence) {
  const masked = sentence.replace(URL_IN_TEXT, (m) => ' '.repeat(m.length));
  const taken = [];
  const out = [];
  for (const [kind, re] of COMPILED) {
    re.lastIndex = 0;
    let m;
    while ((m = re.exec(masked))) {
      const start = m.index;
      const end = start + m[0].length;
      if (m[0].length === 0) { re.lastIndex++; continue; }
      if (taken.some(([a, b]) => start < b && end > a)) continue;
      if (kind === 'date' && !plausibleDate(m[0])) continue;
      taken.push([start, end]);
      out.push({ kind, text: sentence.slice(start, end).trim(), index: start });
    }
  }
  return out.sort((a, b) => a.index - b.index).map(({ kind, text }) => ({ kind, text }));
}

// Legal references (kind "legal-ref"): "§ 38 Abs. 1 Z 3 UStG", "§§ 38–40", "Art. 6 Abs. 1 lit. f DSGVO",
// "Art 55 B-VG", "Section 38(1)", "Article 6(1)(f) GDPR". They are reported in their own field
// `legalRefs`, next to `matches`, so that existing consumers see the same `matches` and `kinds`.
const LEGAL_HEAD = String.raw`(?:§§?|(?<![A-Za-zÄÖÜäöüß])(?:Artikel|Artt?\.|Art(?=\s\d+[a-z]?(?![\w,-]|\.\d))|Articles?|Sections?|Secs?\.|Paragra(?:f|ph)(?:en)?))`;
const LEGAL_NUM = String.raw`\d+[a-z]?(?![\w])(?:\((?:\d+[a-z]?|[a-z]{1,4})\))*`;
const LEGAL_REF = new RegExp(
  `${LEGAL_HEAD}\\s?${LEGAL_NUM}` +
  String.raw`(?:\s?(?:[-–]|bis|to)\s?${LEGAL_NUM}|\s?ff?\.)?` + // range: §§ 38–40, § 5 ff.
  String.raw`(?:\s?(?:Abs\.?|Absatz|UAbs\.?)\s?\d+[a-z]?(?![\w]))?` +
  String.raw`(?:\s?(?:Satz|S\.)\s?\d+(?![\w]))?` +
  String.raw`(?:\s?(?:Z\.?|Ziffer|Nr\.?)\s?\d+[a-z]?(?![\w]))?` +
  String.raw`(?:\s?(?:lit\.?|Buchstabe)\s?[a-z](?![\w])\)?)?` +
  // law abbreviation: at least two capitals (UStG, ASVG, GewO, B-VG, DSGVO, GDPR), optional year (TKG 2021)
  String.raw`(?:\s(?:[A-ZÄÖÜ][A-Za-zÄÖÜäöüß]*-)?[A-ZÄÖÜ][a-zäöüß]*[A-ZÄÖÜ][A-Za-zÄÖÜäöüß]*(?![\w-])(?:\s(?:19|20)\d{2}(?!\d))?)?`,
  'g',
);

/** Find legal references (paragraphs, articles, sections) in one sentence. */
export function findLegalRefs(sentence) {
  const masked = sentence.replace(URL_IN_TEXT, (m) => ' '.repeat(m.length));
  const out = [];
  LEGAL_REF.lastIndex = 0;
  let m;
  while ((m = LEGAL_REF.exec(masked))) out.push({ kind: 'legal-ref', text: sentence.slice(m.index, m.index + m[0].length).trim() });
  return out;
}

function plausibleDate(s) {
  const dmy = /^(\d{1,2})\.\s?(\d{1,2})\.\s?(\d{2,4})$/.exec(s);
  if (dmy) return +dmy[1] >= 1 && +dmy[1] <= 31 && +dmy[2] >= 1 && +dmy[2] <= 12;
  const iso = /^\d{4}-(\d{2})-(\d{2})$/.exec(s);
  if (iso) return +iso[1] >= 1 && +iso[1] <= 12 && +iso[2] >= 1 && +iso[2] <= 31;
  const lead = /^(\d{1,2})/.exec(s);
  if (lead && /[A-Za-zä]/.test(s)) return +lead[1] >= 1 && +lead[1] <= 31;
  return true;
}

// ---------------------------------------------------------------- sentences

const ABBREV = /(?:\b(?:z|u|d|o|s|v|i|e|bzw|ca|Nr|Abs|Art|lit|Z|vgl|ggf|inkl|exkl|zzgl|max|min|etc|usw|bzw|Mio|Mrd|Dr|Mag|Prof|Ing|Mr|Mrs|Ms|St|No|approx|incl|vs|al|Fig|Jan|Feb|Mar|Apr|Jun|Jul|Aug|Sep|Sept|Oct|Okt|Nov|Dec|Dez)\.)$/;

const ORDINAL_NEXT = new RegExp(`^(?:\\d|${MON}(?![A-Za-zäöü]))`);

// German ordinals ("der 3. Absatz") look like a sentence end followed by a capitalised noun.
// A dot after a bare number of 1 to 3 digits is read as an ordinal, not a sentence end, when
//   (a) the next word is a month or a digit ("am 5. Jänner", "1. 1. 2027"), or
//   (b) the next word is a typical ordinal noun or legal subdivision ("3. Absatz", "1. Z 3",
//       "18. Lebensjahr", "2. Tag", "1. Runde"), or
//   (c) the word before the number is an article, pronoun or contraction that announces an
//       ordinal ("der 3. …", "am 2. …", "zum 1. …", "seinem 40. …").
// Otherwise the dot ends the sentence ("im Jahr 2026. Danach …", "Es kostet 5. Das …").
// Unavoidable edge case: rule (c) also joins a real sentence end like "Er kam am 3. Danach …";
// such text is rare (the month is normally written out), and a joined sentence still lists
// every claim, while a wrong split would separate a number from its noun.
const ORDINAL_NOUN = /^(?:Abs\.?|Absatz|Absätze|Z\.?|Ziffer|lit\.?|Satz|S\.|Nr\.|UAbs\.?|Unterabsatz|Halbsatz|Hs\.|Tag|Tages|Woche|Monat|Monats|Quartal|Quartals|Halbjahr|Jahr|Jahres|Jahrhundert|Jahrhunderts|Jahrtausend|Lebensjahr|Lebensjahres|Geburtstag|Advent|Adventsonntag|Platz|Rang|Runde|Stufe|Stock|Etage|Klasse|Schulstufe|Kapitel|Abschnitt|Teil|Hauptstück|Auflage|Ausgabe|Bezirk|Gemeindebezirk|Reihe|Liga|Instanz|Lesung)(?![A-Za-zÄÖÜäöüß])/;
const ORDINAL_PREV = new Set(('der die das den dem des am im zum zur vom beim ins ans ein eine einen einem einer eines ' +
  'jeder jede jedes jeden jedem sein seine seinem seinen seiner seines ihr ihre ihrem ihren ihrer ihres ' +
  'unser unsere unserem unseren unserer mein meine meinem meinen meiner dein deine deinem deinen deiner ' +
  'dieser diese dieses diesem diesen').split(' '));

function isOrdinalDot(before, after) {
  if (/(?:^|[^\d$€£])\d{1,2}\.$/.test(before) && ORDINAL_NEXT.test(after)) return true; // (a)
  // only a bare number counts: "$5.", "2,5.", "v1.2." and four-digit years are real sentence ends
  if (!/(?:^|[\s(])\d{1,3}\.$/.test(before)) return false;
  if (ORDINAL_NOUN.test(after)) return true; // (b)
  const prev = /(?:^|\s)([A-Za-zÄÖÜäöüß]+)\s\d{1,3}\.$/.exec(before);
  return !!prev && ORDINAL_PREV.has(prev[1].toLowerCase()); // (c)
}

/** Split a paragraph into sentences without breaking dates, ordinals or abbreviations. */
export function splitSentences(text) {
  const t = text.replace(/\s+/g, ' ').trim();
  if (!t) return [];
  const out = [];
  let start = 0;
  const re = /[.!?]["”“»)]?\s+(?=["„“«(]?[A-ZÄÖÜ\d])/g;
  let m;
  while ((m = re.exec(t))) {
    const before = t.slice(start, m.index + 1);
    if (isOrdinalDot(before, t.slice(re.lastIndex))) continue;
    if (ABBREV.test(before)) continue;
    out.push(t.slice(start, m.index + m[0].trimEnd().length).trim());
    start = re.lastIndex;
  }
  const rest = t.slice(start).trim();
  if (rest) out.push(rest);
  return out;
}

// ---------------------------------------------------------------- HTML

const ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', euro: '€', pound: '£', dollar: '$', ndash: '–', mdash: '—', hellip: '…', bdquo: '„', ldquo: '“', rdquo: '”', lsquo: '‘', rsquo: '’', laquo: '«', raquo: '»', auml: 'ä', ouml: 'ö', uuml: 'ü', Auml: 'Ä', Ouml: 'Ö', Uuml: 'Ü', szlig: 'ß', percnt: '%', thinsp: ' ', shy: '', copy: '©', sect: '§', middot: '·' };

export function decodeEntities(s) {
  return s.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, e) => {
    if (e[0] === '#') {
      const code = e[1] === 'x' || e[1] === 'X' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
      try { return String.fromCodePoint(code); } catch { return m; }
    }
    return Object.prototype.hasOwnProperty.call(ENTITIES, e) ? ENTITIES[e] : m;
  });
}

const BLOCK_TAGS = new Set(['p', 'div', 'li', 'ul', 'ol', 'td', 'th', 'tr', 'table', 'thead', 'tbody', 'tfoot', 'caption', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'blockquote', 'section', 'article', 'header', 'footer', 'main', 'nav', 'aside', 'dd', 'dt', 'dl', 'figure', 'figcaption', 'pre', 'title', 'summary', 'details', 'hr', 'form', 'fieldset', 'legend', 'body', 'html', 'head', 'address']);
const SKIP_TAGS = ['script', 'style', 'noscript', 'template', 'svg', 'iframe', 'object'];

function attr(attrs, name) {
  const m = new RegExp(`(?:^|\\s)${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s>]+))`, 'i').exec(attrs);
  return m ? decodeEntities(m[1] ?? m[2] ?? m[3] ?? '') : null;
}

function lineOf(src) {
  const starts = [0];
  for (let i = 0; i < src.length; i++) if (src[i] === '\n') starts.push(i + 1);
  return (offset) => {
    let lo = 0, hi = starts.length - 1;
    while (lo < hi) { const mid = (lo + hi + 1) >> 1; if (starts[mid] <= offset) lo = mid; else hi = mid - 1; }
    return lo + 1;
  };
}

function usefulHref(href) {
  if (!href) return false;
  const h = href.trim();
  return h && !h.startsWith('#') && !/^(?:javascript|mailto|tel|data):/i.test(h);
}

/** Parse HTML into text blocks (with their links) plus JSON-LD and meta descriptions. */
export function htmlBlocks(html) {
  const line = lineOf(html);
  const structured = [];
  // Blank out skipped elements but keep offsets (and therefore line numbers) intact.
  let src = html.replace(/<!--[\s\S]*?-->/g, (m) => m.replace(/[^\n]/g, ' '));
  const skipRe = new RegExp(`<(${SKIP_TAGS.join('|')})\\b([^>]*)>([\\s\\S]*?)<\\/\\1\\s*>`, 'gi');
  src = src.replace(skipRe, (m, tag, attrs, body, offset) => {
    if (tag.toLowerCase() === 'script' && /application\/ld\+json/i.test(attr(attrs, 'type') || '')) {
      structured.push({ json: body, line: line(offset) });
    }
    return m.replace(/[^\n]/g, ' ');
  });

  const meta = [];
  const metaRe = /<meta\b([^>]*)>/gi;
  let mm;
  while ((mm = metaRe.exec(src))) {
    const key = (attr(mm[1], 'name') || attr(mm[1], 'property') || '').toLowerCase();
    if (['description', 'og:description', 'twitter:description', 'og:title'].includes(key)) {
      const content = attr(mm[1], 'content');
      if (content) meta.push({ key, text: content, line: line(mm.index) });
    }
  }

  const blocks = [];
  let cur = { text: '', links: [], line: 1, tag: null };
  let heading = null;
  let anchor = null; // { href, text } while inside <a>
  const flush = () => {
    const text = decodeEntities(cur.text).replace(/\s+/g, ' ').trim();
    if (text) blocks.push({ text, links: cur.links, line: cur.line, heading, isHeading: /^h[1-6]$/.test(cur.tag || '') });
    if (text && /^h[1-6]$/.test(cur.tag || '')) heading = text;
    cur = { text: '', links: [], line: cur.line, tag: null };
  };
  const tokenRe = /<(\/?)([a-zA-Z][\w:-]*)([^>]*)>|([^<]+)|</g;
  let t;
  while ((t = tokenRe.exec(src))) {
    if (t[4] !== undefined || t[0] === '<') {
      const txt = t[4] ?? '<';
      if (!cur.text.trim() && txt.trim()) cur.line = line(t.index + (txt.length - txt.trimStart().length));
      cur.text += txt;
      if (anchor) anchor.text += txt;
      continue;
    }
    const closing = t[1] === '/';
    const tag = t[2].toLowerCase();
    if (tag === 'br') { cur.text += ' '; continue; }
    if (tag === 'a') {
      if (!closing) {
        const href = attr(t[3], 'href');
        anchor = usefulHref(href) ? { href: href.trim(), text: '' } : null;
      } else if (anchor) {
        anchor.text = decodeEntities(anchor.text).replace(/\s+/g, ' ').trim();
        if (!cur.links.some((l) => l.href === anchor.href)) cur.links.push(anchor);
        anchor = null;
      }
      continue;
    }
    if (BLOCK_TAGS.has(tag)) {
      flush();
      if (!closing) { cur.tag = tag; cur.line = line(t.index); }
      continue;
    }
    // inline tags: separate words where markup would otherwise glue them
    if (['span', 'strong', 'em', 'b', 'i', 'code', 'small', 'sup', 'sub', 'abbr', 'time', 'mark', 'cite', 'q', 'label', 'button', 'img'].includes(tag)) continue;
    cur.text += ' ';
  }
  flush();
  return { blocks, structured, meta };
}

// ---------------------------------------------------------------- JSON-LD

function stripTags(s) {
  return decodeEntities(String(s).replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').replace(/\(\s+/g, '(').replace(/\s+([).,;:!?])/g, '$1').trim();
}

function hrefsIn(s) {
  const out = [];
  const re = /<a\b([^>]*)>([\s\S]*?)<\/a>/gi;
  let m;
  while ((m = re.exec(String(s)))) {
    const href = attr(m[1], 'href');
    if (usefulHref(href)) out.push({ href: href.trim(), text: stripTags(m[2]) });
  }
  for (const u of String(s).match(URL_IN_TEXT) || []) if (!out.some((l) => l.href === u)) out.push({ href: u, text: '' });
  return out;
}

const typeOf = (node) => [].concat(node?.['@type'] || []).map(String);

/** Turn JSON-LD into blocks: FAQ question+answer pairs, and other string values that contain digits. */
export function jsonLdBlocks(entries) {
  const blocks = [];
  for (const { json, line } of entries) {
    let data;
    try { data = JSON.parse(json); } catch (e) {
      blocks.push({ text: '', links: [], line, path: '(json-ld)', error: `invalid JSON-LD: ${e.message}` });
      continue;
    }
    const walk = (node, p) => {
      if (Array.isArray(node)) { node.forEach((n, i) => walk(n, `${p}[${i}]`)); return; }
      if (!node || typeof node !== 'object') return;
      if (typeOf(node).includes('Question')) {
        const q = stripTags(node.name || '');
        const answers = [].concat(node.acceptedAnswer || [], node.suggestedAnswer || []);
        answers.forEach((a, i) => {
          const raw = a && typeof a === 'object' ? a.text || '' : String(a);
          blocks.push({ text: stripTags(raw), question: q, links: hrefsIn(raw), line, path: `${p}.acceptedAnswer${answers.length > 1 ? `[${i}]` : ''}.text` });
        });
        if (/\d/.test(q)) blocks.push({ text: q, links: [], line, path: `${p}.name` });
        return;
      }
      for (const [k, v] of Object.entries(node)) {
        if (k.startsWith('@')) continue;
        if (typeof v === 'string' && /\d/.test(v) && !/^https?:\/\//.test(v)) {
          blocks.push({ text: stripTags(v), links: hrefsIn(v), line, path: `${p}.${k}` });
        } else if (typeof v === 'number') {
          blocks.push({ text: `${k}: ${v}`, links: [], line, path: `${p}.${k}` });
        } else if (v && typeof v === 'object') {
          walk(v, `${p}.${k}`);
        }
      }
    };
    walk(data, '$');
  }
  return blocks;
}

// ---------------------------------------------------------------- Markdown

/** Parse Markdown into text blocks with their links. Fenced code and front matter are skipped. */
export function markdownBlocks(md) {
  const lines = md.replace(/\r\n?/g, '\n').split('\n');
  const refs = new Map();
  const footnotes = new Map();
  for (const l of lines) {
    const r = /^\s{0,3}\[([^\]^][^\]]*)\]:\s*<?(\S+?)>?(?:\s+["'(].*)?$/.exec(l);
    if (r) refs.set(r[1].toLowerCase(), r[2]);
  }
  // footnote definitions: [^id]: text with links
  for (const l of lines) {
    const f = /^\s{0,3}\[\^([^\]]+)\]:\s*(.*)$/.exec(l);
    if (f) footnotes.set(f[1], inlineMd(f[2], refs, new Map()).links);
  }

  const blocks = [];
  let buf = [];
  let bufLine = 0;
  let heading = null;
  const flush = (isHeading = false) => {
    if (!buf.length) return;
    const { text, links } = inlineMd(buf.join(' '), refs, footnotes);
    if (text) blocks.push({ text, links, line: bufLine, heading, isHeading });
    if (isHeading && text) heading = text;
    buf = [];
  };

  let fence = null;
  let i = 0;
  if (lines[0] && /^---\s*$/.test(lines[0])) {
    const end = lines.findIndex((l, k) => k > 0 && /^(?:---|\.\.\.)\s*$/.test(l));
    if (end > 0) i = end + 1;
  }
  let inComment = false;
  for (; i < lines.length; i++) {
    const raw = lines[i];
    const n = i + 1;
    if (fence) { if (raw.trim().startsWith(fence)) fence = null; continue; }
    const f = /^\s{0,3}(`{3,}|~{3,})/.exec(raw);
    if (f) { flush(); fence = f[1]; continue; }
    if (inComment) { if (raw.includes('-->')) inComment = false; continue; }
    if (/^\s*<!--/.test(raw) && !raw.includes('-->')) { flush(); inComment = true; continue; }
    if (/^\s{0,3}\[[^\]]+\]:\s*\S/.test(raw) && !/^\s{0,3}\[\^/.test(raw)) continue; // link reference definition
    if (/^\s*<\/?(script|style)\b/i.test(raw)) { flush(); continue; }
    if (!raw.trim() || /^\s*(?:[-*_]\s*){3,}$/.test(raw) || /^\s*\|?\s*:?-{3,}/.test(raw)) { flush(); continue; }
    const h = /^\s{0,3}#{1,6}\s+(.*?)\s*#*\s*$/.exec(raw);
    if (h) { flush(); buf = [h[1]]; bufLine = n; flush(true); continue; }
    const li = /^\s*(?:[-*+]|\d{1,3}[.)])\s+(.*)$/.exec(raw);
    if (li) { flush(); buf = [li[1]]; bufLine = n; continue; }
    if (/^\s*\|/.test(raw)) { flush(); buf = [raw.replace(/\|/g, ' ; ').replace(/^\s*;\s*|\s*;\s*$/g, '')]; bufLine = n; flush(); continue; }
    const content = raw.replace(/^\s*>\s?/, '');
    if (!buf.length) bufLine = n;
    buf.push(content.trim());
  }
  flush();
  return blocks;
}

function inlineMd(s, refs, footnotes) {
  const links = [];
  const add = (href, text) => {
    if (usefulHref(href) && !links.some((l) => l.href === href)) links.push({ href, text: text.trim() });
  };
  let t = s;
  // inline HTML links and tags
  t = t.replace(/<a\b([^>]*)>([\s\S]*?)<\/a>/gi, (m, a, txt) => { add(attr(a, 'href'), stripTags(txt)); return txt; });
  t = t.replace(/!\[([^\]]*)\]\([^)]*\)/g, '$1'); // images: keep alt text, the image is not a source
  t = t.replace(/\[([^\]]+)\]\(\s*<?([^)\s>]+)>?(?:\s+["'][^)]*["'])?\s*\)/g, (m, txt, href) => { add(href, txt); return txt; });
  t = t.replace(/\[([^\]]+)\]\[([^\]]*)\]/g, (m, txt, ref) => {
    const href = refs.get((ref || txt).toLowerCase());
    if (href) add(href, txt);
    return txt;
  });
  t = t.replace(/\[\^([^\]]+)\]/g, (m, id) => {
    for (const l of footnotes.get(id) || []) add(l.href, l.text);
    return '';
  });
  t = t.replace(/(?<!\]\()\[([^\]]+)\](?!\()/g, (m, txt) => {
    const href = refs.get(txt.toLowerCase());
    if (href) { add(href, txt); return txt; }
    return m;
  });
  t = t.replace(/<(https?:\/\/[^>\s]+)>/g, (m, u) => { add(u, ''); return u; });
  for (const u of t.match(URL_IN_TEXT) || []) add(u.replace(/[.,;:]+$/, ''), '');
  t = t.replace(/<[^>]+>/g, ' ');
  t = t.replace(/(\*\*|__|\*|_|`|~~)(?=\S)([^*_`~]+?)(?<=\S)\1/g, '$2');
  t = decodeEntities(t).replace(/\s+/g, ' ').trim();
  return { text: t, links };
}

// ---------------------------------------------------------------- claims

function claimsFrom(blocks, source, startId) {
  const claims = [];
  let id = startId;
  blocks.forEach((b, blockIndex) => {
    if (b.error) {
      claims.push({ id: `c${++id}`, source, line: b.line, path: b.path, error: b.error, text: '', kinds: [], matches: [], links: [], legalRefs: [] });
      return;
    }
    for (const sentence of splitSentences(b.text)) {
      const matches = findMatches(sentence);
      const legalRefs = findLegalRefs(sentence);
      if (!matches.length && !legalRefs.length) continue;
      const claim = {
        id: `c${++id}`,
        source,
        line: b.line,
        block: blockIndex,
        ...(b.path ? { path: b.path } : {}),
        ...(b.question ? { question: b.question } : {}),
        ...(b.heading && !b.isHeading ? { heading: b.heading } : {}),
        text: sentence,
        kinds: [...new Set(matches.map((m) => m.kind))],
        matches,
        links: b.links,
        legalRefs, // added in 0.2.1; kind "legal-ref"
      };
      claims.push(claim);
    }
  });
  return claims;
}

function allLinks(blockLists) {
  const out = [];
  for (const list of blockLists) for (const b of list) for (const l of b.links || []) if (!out.some((o) => o.href === l.href)) out.push(l);
  return out;
}

const countRefs = (claims) => claims.reduce((n, c) => n + c.legalRefs.length, 0);

export function extractFromHtml(html) {
  const { blocks, structured, meta } = htmlBlocks(html);
  const ld = jsonLdBlocks(structured);
  const metaBlocks = meta.map((m) => ({ text: m.text, links: [], line: m.line, path: `meta[${m.key}]` }));
  const text = claimsFrom(blocks, 'text', 0);
  const structuredClaims = claimsFrom(ld, 'json-ld', text.length);
  const metaClaims = claimsFrom(metaBlocks, 'meta', text.length + structuredClaims.length);
  return {
    format: 'html',
    claims: [...text, ...structuredClaims, ...metaClaims],
    links: allLinks([blocks, ld]),
    stats: { blocks: blocks.length, jsonLdBlocks: ld.length, claims: text.length + structuredClaims.length + metaClaims.length, legalRefs: countRefs([...text, ...structuredClaims, ...metaClaims]) },
  };
}

export function extractFromMarkdown(md) {
  const blocks = markdownBlocks(md);
  const claims = claimsFrom(blocks, 'text', 0);
  return { format: 'markdown', claims, links: allLinks([blocks]), stats: { blocks: blocks.length, claims: claims.length, legalRefs: countRefs(claims) } };
}

const HTML_EXT = new Set(['.html', '.htm', '.xhtml']);
const MD_EXT = new Set(['.md', '.markdown', '.mdx', '.txt']);

export function extractFile(file) {
  const src = fs.readFileSync(file, 'utf8').replace(/^﻿/, '');
  const ext = path.extname(file).toLowerCase();
  const isHtml = HTML_EXT.has(ext) || (!MD_EXT.has(ext) && /^\s*(?:<!doctype html|<html)/i.test(src));
  return { file, ...(isHtml ? extractFromHtml(src) : extractFromMarkdown(src)) };
}

function collect(target, out) {
  const st = fs.statSync(target);
  if (st.isFile()) { out.push(target); return; }
  for (const e of fs.readdirSync(target, { withFileTypes: true })) {
    if (e.name.startsWith('.') || e.name === 'node_modules') continue;
    const p = path.join(target, e.name);
    if (e.isDirectory()) collect(p, out);
    else if (HTML_EXT.has(path.extname(e.name).toLowerCase()) || MD_EXT.has(path.extname(e.name).toLowerCase())) out.push(p);
  }
}

function main(argv) {
  const args = argv.filter((a) => !a.startsWith('--'));
  const compact = argv.includes('--compact');
  if (!args.length || argv.includes('--help')) {
    process.stderr.write('Usage: node extract-claims.mjs <file-or-directory> [more ...] [--compact]\n');
    return argv.includes('--help') ? 0 : 2;
  }
  const files = [];
  for (const a of args) {
    if (!fs.existsSync(a)) { process.stderr.write(`not found: ${a}\n`); return 2; }
    collect(a, files);
  }
  const result = { tool: 'sourcecheck/extract-claims', version: VERSION, files: files.map(extractFile) };
  process.stdout.write(JSON.stringify(result, null, compact ? 0 : 2) + '\n');
  return 0;
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  process.exitCode = main(process.argv.slice(2));
}
