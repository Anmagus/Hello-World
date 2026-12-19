import assert from 'node:assert/strict';
import fs from 'node:fs';
import { chromium } from 'playwright-core';
import { TEXAS } from '../shared/texas.js';

const base = process.env.BASE_URL || 'http://127.0.0.1:3000';
const shotDir = process.env.SHOT_DIR || '/tmp/family-shots';
fs.mkdirSync(shotDir, { recursive: true });

for (const person of ['noah', 'mason']) {
  const reset = await fetch(`${base}/api/plans/texas-packing-mission/reset`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ participant: person }),
  });
  if (!reset.ok) throw new Error(`Could not reset ${person}`);
}

const home = await fetch(`${base}/p/texas-packing-mission/noah`);
const html = await home.text();
assert.match(html, /apple-mobile-web-app-capable/);
assert.match(html, /apple-mobile-web-app-title/);
assert.match(html, /apple-touch-icon\.png/);
assert.match(html, /manifest\.webmanifest/);

const manifest = await fetch(`${base}/manifest.webmanifest`);
assert.equal(manifest.ok, true);
assert.match(manifest.headers.get('content-type') || '', /manifest\+json|json/);
const manifestBody = await manifest.json();
assert.equal(manifestBody.display, 'standalone');
assert.ok(manifestBody.icons.some((icon) => icon.src === '/icon-192.png'));

const touch = await fetch(`${base}/apple-touch-icon.png`);
assert.equal(touch.ok, true);
assert.match(touch.headers.get('content-type') || '', /image\/png/);
const touchBytes = Buffer.from(await touch.arrayBuffer());
assert.equal(touchBytes.subarray(0, 8).toString('hex'), '89504e470d0a1a0a');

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

const ipad = await browser.newContext({
  viewport: { width: 1024, height: 1366 },
  deviceScaleFactor: 2,
  isMobile: true,
  hasTouch: true,
  userAgent: 'Mozilla/5.0 (iPad; CPU OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1',
});
const page = await ipad.newPage();
watch(page);
await page.goto(`${base}/p/texas-packing-mission/noah`, { waitUntil: 'networkidle' });
assert.equal(await page.getByTestId('takeoff').count(), 0);

for (const item of TEXAS.items) {
  const name = `${item.qty} ${item.label}`;
  await Promise.all([
    page.waitForResponse((response) => response.url().includes('/checks') && response.ok()),
    page.getByRole('checkbox', { name }).click(),
  ]);
}

const celebration = page.getByTestId('takeoff');
await celebration.waitFor();
await page.getByRole('heading', { name: 'Cleared for Takeoff, Noah!' }).waitFor();
await page.getByText('Next Stop: Temple, TX!').waitFor();
await page.waitForFunction(() => {
  const node = document.querySelector('[data-testid="takeoff"]');
  return node && node.getAttribute('data-phase') !== 'ready';
});

const plane = page.getByTestId('takeoff-plane');
const start = await plane.boundingBox();
await page.waitForTimeout(900);
const moved = await plane.boundingBox();
assert.ok(start && moved, 'plane should be on screen');
assert.ok(start.x >= 0 && start.x + start.width <= 1024, 'plane should start fully on the portrait screen');
assert.ok(Math.abs(moved.x - start.x) > 8 || Math.abs(moved.y - start.y) > 8, 'plane should move during takeoff');

await page.waitForFunction(() => document.querySelector('[data-testid="takeoff"]')?.getAttribute('data-phase') === 'flying');
await page.getByTestId('takeoff').locator('.takeoff-stage').click({ position: { x: 180, y: 220 } });
await page.locator('.burst').first().waitFor();
await page.screenshot({ path: `${shotDir}/noah-takeoff-ipad-portrait.png`, fullPage: false });

await page.waitForFunction(() => document.querySelector('[data-testid="takeoff"]')?.getAttribute('data-phase') === 'arrived', null, { timeout: 12000 });
await page.getByText('You made it. Replay the takeoff or head back to your list.').waitFor();
await page.screenshot({ path: `${shotDir}/noah-takeoff-arrived-ipad.png`, fullPage: false });

await page.getByRole('button', { name: 'See my list' }).click();
await celebration.waitFor({ state: 'detached' });
await page.getByTestId('done-banner').waitFor();
assert.equal(await page.getByTestId('progress-count').innerText(), '17 of 17 packed');
await page.getByTestId('replay-takeoff').waitFor();

await page.reload({ waitUntil: 'networkidle' });
await page.getByTestId('done-banner').waitFor();
assert.equal(await page.getByTestId('takeoff').count(), 0);
await page.getByTestId('replay-takeoff').click();
await celebration.waitFor();
await page.getByRole('heading', { name: 'Cleared for Takeoff, Noah!' }).waitFor();

await page.setViewportSize({ width: 1366, height: 1024 });
await page.waitForFunction(() => document.querySelector('[data-testid="takeoff"]')?.getAttribute('data-phase') === 'flying');
const landscapeBox = await celebration.boundingBox();
const landscapePlane = await plane.boundingBox();
assert.ok(landscapePlane && landscapePlane.x >= 0, 'plane should stay on the landscape screen');
assert.ok(landscapeBox && landscapeBox.width > 1000 && landscapeBox.height > 700, 'celebration should fill the landscape iPad');
await page.screenshot({ path: `${shotDir}/noah-takeoff-ipad-landscape.png`, fullPage: false });
assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth + 1), true);

await page.getByRole('button', { name: 'See my list' }).click();
await celebration.waitFor({ state: 'detached' });

await page.setViewportSize({ width: 1024, height: 1366 });
await page.goto(`${base}/p/texas-packing-mission/mason`, { waitUntil: 'networkidle' });
assert.equal(await page.getByTestId('progress-count').innerText(), '0 of 17 packed');
assert.equal(await page.getByTestId('takeoff').count(), 0);
assert.equal(await page.getByTestId('replay-takeoff').count(), 0);

const masonPlan = await (await fetch(`${base}/api/plans/texas-packing-mission`)).json();
for (const item of masonPlan.items.slice(0, -1)) {
  const checked = await fetch(`${base}/api/plans/texas-packing-mission/checks`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ participant: 'mason', itemId: item.id, checked: true }),
  });
  if (!checked.ok) throw new Error('Could not pack Mason item');
}
await page.reload({ waitUntil: 'networkidle' });
assert.equal(await page.getByTestId('progress-count').innerText(), '16 of 17 packed');
const last = masonPlan.items[masonPlan.items.length - 1];
await Promise.all([
  page.waitForResponse((response) => response.url().includes('/checks') && response.ok()),
  page.getByRole('checkbox', { name: `${last.qty} ${last.label}` }).click(),
]);
await page.getByRole('heading', { name: 'Cleared for Takeoff, Mason!' }).waitFor();
await page.getByText('Next Stop: Temple, TX!').waitFor();
await page.getByRole('button', { name: 'See my list' }).click();
await page.getByTestId('takeoff').waitFor({ state: 'detached' });
await page.getByTestId('replay-takeoff').waitFor();

await browser.close();

const noisy = errors.filter((error) => !/favicon|Download the React DevTools/i.test(error));
if (noisy.length) {
  console.error(noisy.join('\n'));
  process.exit(1);
}
console.log('takeoff and home-screen checks ok');
