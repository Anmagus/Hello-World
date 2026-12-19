import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { namesOf, normalizePlan, parsePlanText, slugify, toMarkdown } from '../shared/plan.js';
import { TEXAS } from '../shared/texas.js';

const here = path.dirname(fileURLToPath(import.meta.url));

function comparable(plan) {
  return {
    title: plan.title,
    subtitle: plan.subtitle,
    banner: plan.banner,
    outfitTip: plan.outfitTip,
    completionMessage: plan.completionMessage,
    participants: namesOf(plan),
    items: plan.items.map((item) => ({ qty: item.qty, label: item.label })),
    rules: plan.rules.map((rule) => (typeof rule === 'string' ? rule : rule.text)),
  };
}

test('markdown round-trips the Texas packing list', () => {
  const parsed = parsePlanText(toMarkdown(TEXAS));
  assert.deepEqual(comparable(parsed), comparable(normalizePlan(TEXAS)));
  assert.equal(parsed.items.length, 17);
  assert.equal(parsed.items[2].qty, 4);
  assert.equal(parsed.items[2].label, 'Shirts');
  assert.equal(parsed.items[7].qty, 2);
  assert.equal(parsed.banner, TEXAS.banner);
  assert.equal(parsed.outfitTip, TEXAS.outfitTip);
  assert.equal(parsed.completionMessage, TEXAS.completionMessage);
});

test('checkbox markdown defaults quantity to 1', () => {
  const parsed = parsePlanText(`
# Campout
Bring a flashlight

Participants: Noah, Mason

## Checklist
- [ ] Flashlight
- [ ] 3 — Trail snacks

## Mission Rules
- Stay where Dad can see you.
`);
  assert.equal(parsed.title, 'Campout');
  assert.equal(parsed.subtitle, 'Bring a flashlight');
  assert.deepEqual(parsed.items, [
    { qty: 1, label: 'Flashlight' },
    { qty: 3, label: 'Trail snacks' },
  ]);
  assert.deepEqual(parsed.rules, ['Stay where Dad can see you.']);
});

test('JSON sample file imports', () => {
  const file = fs.readFileSync(path.join(here, '../examples/plan.sample.json'), 'utf8');
  const parsed = parsePlanText(file);
  assert.equal(parsed.title, 'Movie Night');
  assert.equal(parsed.items[1].qty, 2);
  assert.deepEqual(namesOf(parsed), ['Noah', 'Mason']);
});

test('slugify keeps truncated slugs reachable', () => {
  const long = `${'a'.repeat(59)} extra words`;
  const slug = slugify(long);
  assert.equal(slug.endsWith('-'), false);
  assert.match(slug, /^[a-z0-9]+(?:-[a-z0-9]+)*$/);
  assert.ok(slug.length <= 60);
});

test('empty and broken files explain what to fix', () => {
  assert.throws(() => parsePlanText('   '), /empty/);
  assert.throws(() => parsePlanText('{'), /JSON/);
  assert.throws(() => parsePlanText('[]'), /object/);
  assert.throws(() => parsePlanText('# \n\n- Socks'), /title/);
});
