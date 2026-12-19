import assert from 'node:assert/strict';
import { TEXAS, TEXAS_SLUG } from '../shared/texas.js';

const base = process.env.BASE_URL || 'http://127.0.0.1:3000';
const phase = process.argv[2] || 'seed';

async function getPlan() {
  const response = await fetch(`${base}/api/plans/${TEXAS_SLUG}`);
  assert.equal(response.status, 200);
  return response.json();
}

const plan = await getPlan();
const lists = await (await fetch(`${base}/api/plans`)).json();
assert.equal(lists.filter((item) => item.slug === TEXAS_SLUG).length, 1);
assert.equal(plan.title, TEXAS.title);
assert.equal(plan.subtitle, TEXAS.subtitle);
assert.equal(plan.banner, TEXAS.banner);
assert.equal(plan.outfitTip, TEXAS.outfitTip);
assert.equal(plan.completionMessage, TEXAS.completionMessage);
assert.deepEqual(plan.participants.map((person) => person.name), ['Noah', 'Mason']);
assert.deepEqual(plan.participants.map((person) => person.slug), ['noah', 'mason']);
assert.equal(plan.items.length, 17);
assert.deepEqual(
  plan.items.map((item) => [item.qty, item.label]),
  TEXAS.items.map((item) => [item.qty, item.label]),
);
assert.deepEqual(plan.rules.map((rule) => rule.text), TEXAS.rules);

const coat = plan.items.find((item) => item.label === 'Winter coat');

if (phase === 'seed') {
  const saved = await fetch(`${base}/api/plans/${TEXAS_SLUG}/checks`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ participant: 'noah', itemId: coat.id, checked: true }),
  });
  assert.equal(saved.status, 200);
  const again = await getPlan();
  assert.ok(again.checks.noah.includes(coat.id));
  assert.ok(!again.checks.mason.includes(coat.id));
  console.log('seed ok');
} else if (phase === 'persist') {
  assert.ok(plan.checks.noah.includes(coat.id), 'Noah\'s coat check survived the restart');
  assert.ok(!plan.checks.mason.includes(coat.id));
  for (const person of ['noah', 'mason']) {
    const reset = await fetch(`${base}/api/plans/${TEXAS_SLUG}/reset`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ participant: person }),
    });
    assert.equal(reset.status, 200);
  }
  const clean = await getPlan();
  assert.deepEqual(clean.checks.noah, []);
  assert.deepEqual(clean.checks.mason, []);
  console.log('persist ok');
} else {
  throw new Error(`Unknown phase ${phase}`);
}
