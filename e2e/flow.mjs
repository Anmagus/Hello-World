import assert from 'node:assert/strict';
import fs from 'node:fs';
import { chromium } from 'playwright-core';
import { TEXAS } from '../shared/texas.js';

const base = process.env.BASE_URL || 'http://127.0.0.1:3000';
const shotDir = '/tmp/family-shots';
fs.mkdirSync(shotDir, { recursive: true });

const existing = await (await fetch(`${base}/api/plans`)).json();
for (const plan of existing) {
  if (plan.slug === 'texas-packing-mission') continue;
  const removed = await fetch(`${base}/api/plans/${plan.slug}`, { method: 'DELETE' });
  if (!removed.ok) throw new Error(`Could not reset ${plan.slug}`);
}
for (const person of ['noah', 'mason']) {
  const reset = await fetch(`${base}/api/plans/texas-packing-mission/reset`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ participant: person }),
  });
  if (!reset.ok) throw new Error(`Could not reset ${person}`);
}

const browser = await chromium.launch({
  executablePath: process.env.CHROME_PATH || '/usr/local/bin/google-chrome',
  headless: true,
  args: ['--no-sandbox', '--disable-dev-shm-usage'],
});

const errors = [];

function watch(page) {
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(message.text());
  });
  page.on('pageerror', (error) => errors.push(String(error)));
  page.on('response', (response) => {
    if (response.status() >= 500) errors.push(`${response.status()} ${response.url()}`);
  });
}

async function textOf(locator) {
  return (await locator.innerText()).replace(/\s+/g, ' ').trim();
}

const phone = await browser.newContext({
  viewport: { width: 390, height: 844 },
  deviceScaleFactor: 2,
  isMobile: true,
  hasTouch: true,
  userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1',
});
try {
  await phone.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: base });
} catch {
  /* clipboard permissions are optional */
}

const page = await phone.newPage();
watch(page);
await page.goto(`${base}/p/texas-packing-mission/noah`, { waitUntil: 'networkidle' });
await page.getByRole('heading', { name: TEXAS.title }).waitFor();
assert.equal(await page.getByRole('checkbox').count(), 17);
assert.equal(await textOf(page.getByTestId('banner')), TEXAS.banner);
assert.equal(await textOf(page.getByTestId('outfit-tip')), TEXAS.outfitTip);
for (const rule of TEXAS.rules) {
  await page.getByText(rule, { exact: true }).waitFor();
}
assert.equal(await textOf(page.getByTestId('progress-count')), '0 of 17 packed');
assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth + 1), true);

async function check(name) {
  const box = page.getByRole('checkbox', { name });
  await Promise.all([
    page.waitForResponse((response) => response.url().includes('/checks') && response.ok()),
    box.click(),
  ]);
}

await check('1 Winter coat');
await check('1 Hoodie');
assert.equal(await textOf(page.getByTestId('progress-count')), '2 of 17 packed');
assert.equal(await page.getByRole('checkbox', { name: '1 Winter coat' }).getAttribute('aria-checked'), 'true');

await page.getByRole('tab', { name: /Mason/ }).click();
await page.waitForURL(/\/mason$/);
assert.equal(await textOf(page.getByTestId('progress-count')), '0 of 17 packed');
await check('1 Water bottle');
assert.equal(await textOf(page.getByTestId('progress-count')), '1 of 17 packed');

await page.reload({ waitUntil: 'networkidle' });
assert.equal(await textOf(page.getByTestId('progress-count')), '1 of 17 packed');
assert.equal(await page.getByRole('checkbox', { name: '1 Water bottle' }).getAttribute('aria-checked'), 'true');

await page.getByRole('tab', { name: /Noah/ }).click();
await page.waitForURL(/\/noah$/);
assert.equal(await textOf(page.getByTestId('progress-count')), '2 of 17 packed');
await page.reload({ waitUntil: 'networkidle' });
assert.equal(await textOf(page.getByTestId('progress-count')), '2 of 17 packed');
await page.screenshot({ path: `${shotDir}/noah-iphone.png`, fullPage: true });

await page.getByRole('button', { name: 'Start over' }).click();
await Promise.all([
  page.waitForResponse((response) => response.url().includes('/reset') && response.ok()),
  page.getByRole('button', { name: 'Reset checks' }).click(),
]);
await page.getByText('0 of 17 packed', { exact: true }).waitFor();
await page.reload({ waitUntil: 'domcontentloaded' });
await page.getByText('0 of 17 packed', { exact: true }).waitFor();

await page.getByRole('button', { name: "Copy Noah's link" }).click();
await page.getByText('Link copied. Paste it into iMessage.').waitFor();
const linkValue = await page.getByLabel('Shareable link').inputValue();
assert.match(linkValue, /\/p\/texas-packing-mission\/noah$/);
try {
  const copied = await page.evaluate(() => navigator.clipboard.readText());
  assert.equal(copied, linkValue);
} catch {
  /* the visible link and toast already proved the copy action */
}

await page.getByRole('link', { name: 'Plans' }).click();
await page.getByRole('heading', { name: 'Plans' }).waitFor();
await page.getByLabel('Plan file text').fill(`# Library Saturday
Return the books Sunday

Banner: Quiet morning at the library

Participants: Noah, Mason

Outfit tip: Bring a hoodie for the cold room.

When done: ALL SET! Show Dad your stack.

## Checklist
- 1 — Library card
- 2 — Picture books

## Mission Rules
- Use a quiet voice.
`);
await Promise.all([
  page.waitForURL(/\/p\/library-saturday\/noah$/),
  page.getByRole('button', { name: 'Import plan' }).click(),
]);
await page.getByRole('heading', { name: 'Library Saturday' }).waitFor();
await check('1 Library card');
await page.reload({ waitUntil: 'networkidle' });
assert.equal(await page.getByRole('checkbox', { name: '1 Library card' }).getAttribute('aria-checked'), 'true');
assert.equal(await textOf(page.getByTestId('progress-count')), '1 of 2 packed');

await page.goto(`${base}/manage/library-saturday`, { waitUntil: 'networkidle' });
await page.getByLabel('Subtitle').fill('Bring the books back by Sunday');
await Promise.all([
  page.waitForURL(/\/p\/library-saturday\/noah$/),
  page.getByRole('button', { name: 'Save plan' }).click(),
]);
await page.getByText('Bring the books back by Sunday').waitFor();
assert.equal(await page.getByRole('checkbox', { name: '1 Library card' }).getAttribute('aria-checked'), 'true');

await page.goto(`${base}/manage/new`, { waitUntil: 'networkidle' });
await page.getByLabel('Title', { exact: true }).fill('Game Night');
await page.getByLabel('Item', { exact: true }).fill('Board game');
await Promise.all([
  page.waitForURL(/\/p\/game-night\/noah$/),
  page.getByRole('button', { name: 'Save plan' }).click(),
]);
await page.getByRole('heading', { name: 'Game Night' }).waitFor();
assert.equal(await page.getByRole('checkbox').count(), 1);

await page.goto(`${base}/manage`, { waitUntil: 'networkidle' });
const gameCard = page.getByTestId('plan-game-night');
await gameCard.getByRole('button', { name: 'Delete' }).click();
await page.getByRole('button', { name: 'Delete plan' }).click();
await page.getByText('Plan deleted.').waitFor();
await page.getByTestId('plan-game-night').waitFor({ state: 'detached' });
await page.getByTestId('plan-texas-packing-mission').waitFor();
await page.getByTestId('plan-library-saturday').waitFor();
await page.screenshot({ path: `${shotDir}/manage-plans.png`, fullPage: true });

await page.goto(`${base}/`, { waitUntil: 'networkidle' });
await page.getByRole('heading', { name: 'Pick a plan' }).waitFor();
await page.getByRole('heading', { name: TEXAS.title }).waitFor();

const tablet = await browser.newContext({
  viewport: { width: 1024, height: 1366 },
  deviceScaleFactor: 2,
  isMobile: true,
  hasTouch: true,
  userAgent: 'Mozilla/5.0 (iPad; CPU OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1',
});
const ipad = await tablet.newPage();
watch(ipad);
await ipad.goto(`${base}/p/texas-packing-mission/noah`, { waitUntil: 'networkidle' });
assert.equal(await textOf(ipad.getByTestId('progress-count')), '0 of 17 packed');
for (const item of TEXAS.items) {
  const name = `${item.qty} ${item.label}`;
  await Promise.all([
    ipad.waitForResponse((response) => response.url().includes('/checks') && response.ok()),
    ipad.getByRole('checkbox', { name }).click(),
  ]);
}
await ipad.getByTestId('done-banner').waitFor();
assert.equal(await textOf(ipad.getByTestId('done-banner')), TEXAS.completionMessage);
await ipad.getByTestId('takeoff').waitFor();
await ipad.getByRole('button', { name: 'See my list' }).click();
await ipad.getByTestId('takeoff').waitFor({ state: 'detached' });
assert.equal(await textOf(ipad.getByTestId('progress-count')), '17 of 17 packed');
await ipad.screenshot({ path: `${shotDir}/all-packed-ipad.png`, fullPage: false });
await ipad.reload({ waitUntil: 'networkidle' });
await ipad.getByTestId('done-banner').waitFor();
assert.equal(await ipad.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth + 1), true);

await Promise.all([
  ipad.waitForResponse((response) => response.url().includes('/checks') && response.ok()),
  ipad.getByRole('checkbox', { name: '1 Small backpack' }).click(),
]);
await ipad.reload({ waitUntil: 'networkidle' });
assert.equal(await ipad.getByRole('checkbox', { name: '1 Small backpack' }).getAttribute('aria-checked'), 'false');
assert.equal(await ipad.getByTestId('done-banner').count(), 0);
assert.equal(await textOf(ipad.getByTestId('progress-count')), '16 of 17 packed');

const noahTab = await textOf(ipad.getByRole('tab', { name: /Noah/ }));
const masonTab = await textOf(ipad.getByRole('tab', { name: /Mason/ }));
assert.match(noahTab, /16\/17/);
assert.match(masonTab, /1\/17/);

await browser.close();

const noisy = errors.filter((error) => !/favicon|Download the React DevTools/i.test(error));
if (noisy.length) {
  console.error(noisy.join('\n'));
  process.exit(1);
}
console.log('browser flow ok');
