// Checks the plugin and marketplace manifests, the skill frontmatter, and that
// the plugin ships no hooks and no network code. Run: node --test tests/

import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8');
const json = (p) => JSON.parse(read(p));

function frontmatter(file) {
  const m = /^---\r?\n([\s\S]*?)\r?\n---/.exec(read(file));
  assert.ok(m, `${file} has frontmatter`);
  const out = {};
  for (const line of m[1].split(/\r?\n/)) {
    const kv = /^([\w-]+):\s*(.*)$/.exec(line);
    if (kv) out[kv[1]] = kv[2].replace(/^"(.*)"$/, '$1');
  }
  return out;
}

test('plugin.json is valid and declares no network hosts', () => {
  const p = json('.claude-plugin/plugin.json');
  assert.equal(p.name, 'sourcecheck');
  assert.match(p.version, /^\d+\.\d+\.\d+$/);
  assert.equal(p.license, 'MIT');
  assert.ok(p.description.length > 20);
  assert.deepEqual(p.network, { hosts: [] });
  assert.equal(p.version, json('package.json').version, 'plugin.json and package.json versions match');
  assert.equal(p.version, json('package-lock.json').version, 'package-lock.json version matches');
  assert.equal(p.version, /export const VERSION = '([^']+)'/.exec(read('scripts/extract-claims.mjs'))[1], 'script VERSION matches');
});

test('marketplace.json lists the plugin from ./', () => {
  const m = json('.claude-plugin/marketplace.json');
  assert.equal(m.name, 'sourcecheck');
  assert.ok(m.owner?.name);
  const entry = m.plugins.find((x) => x.name === 'sourcecheck');
  assert.ok(entry);
  assert.equal(entry.source, './');
});

test('skills have name and description frontmatter', () => {
  const dirs = fs.readdirSync(path.join(ROOT, 'skills'));
  assert.deepEqual(dirs.sort(), ['check', 'sourcecheck']);
  for (const d of dirs) {
    const fm = frontmatter(`skills/${d}/SKILL.md`);
    assert.equal(fm.name, d);
    assert.ok(fm.description && fm.description.length > 40, `${d} description`);
  }
  assert.equal(frontmatter('skills/check/SKILL.md')['disable-model-invocation'], 'true', '/sourcecheck:check is user-invoked');
  assert.ok(frontmatter('skills/check/SKILL.md')['argument-hint']);
});

test('no hooks and no network code in the plugin', () => {
  assert.ok(!fs.existsSync(path.join(ROOT, 'hooks')), 'plugin ships no hooks');
  const src = read('scripts/extract-claims.mjs');
  for (const bad of [/from 'node:(?:http|https|net|dns|tls|child_process)'/, /\bfetch\(/, /require\(/]) {
    assert.doesNotMatch(src, bad);
  }
});

test('package.json has no dependencies', () => {
  const p = json('package.json');
  assert.equal(p.dependencies, undefined);
  assert.equal(p.devDependencies, undefined);
});
