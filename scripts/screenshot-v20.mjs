/**
 * v20 Pitfalls & Tips evidence: desktop/mobile × light/dark with Do/Don't visible.
 */
import { chromium } from 'playwright';
import { mkdirSync } from 'fs';
import { join } from 'path';

const artifactsDir = '/opt/cursor/artifacts';
mkdirSync(artifactsDir, { recursive: true });
const base = process.env.SHOT_BASE || 'http://127.0.0.1:41798/system-design-interviewer/';

async function ensureLang(page, arabic) {
  const toggle = page.getByRole('button', { name: /English|عربي/ }).first();
  if (!(await toggle.count())) return;
  const txt = await toggle.innerText();
  if (arabic && /عربي|Arabic/i.test(txt)) await toggle.click();
  if (!arabic && /English/i.test(txt)) await toggle.click();
  await page.waitForTimeout(250);
}

async function openPitfalls(page) {
  await page.goto(`${base}#/pitfalls`, { waitUntil: 'networkidle' });
  await page.waitForTimeout(500);
  await ensureLang(page, false);
  await page.waitForSelector('.pitfall-card, .pitfalls-page', { timeout: 15000 });
  // Prefer an algorithm item so complexity + Do/Don't are both visible
  const algo = page.getByRole('tab', { name: /Algorithm|الخوارزم/ }).first();
  if (await algo.count()) await algo.click();
  await page.waitForTimeout(300);
  const card = page.locator('.pitfall-card').first();
  await card.waitFor({ timeout: 10000 });
  await card.scrollIntoViewIfNeeded();
  await page.waitForTimeout(300);
  return card;
}

const browser = await chromium.launch({ headless: true });

const shots = [
  { name: 'v20-desktop-light-pitfalls.png', viewport: { width: 1280, height: 900 }, colorScheme: 'light' },
  { name: 'v20-desktop-dark-pitfalls.png', viewport: { width: 1280, height: 900 }, colorScheme: 'dark' },
  { name: 'v20-mobile-light-pitfalls.png', viewport: { width: 390, height: 844 }, colorScheme: 'light', mobile: true },
  { name: 'v20-mobile-dark-pitfalls.png', viewport: { width: 390, height: 844 }, colorScheme: 'dark', mobile: true },
];

for (const shot of shots) {
  const context = await browser.newContext({
    viewport: shot.viewport,
    colorScheme: shot.colorScheme,
    isMobile: !!shot.mobile,
    hasTouch: !!shot.mobile,
  });
  const page = await context.newPage();
  const card = await openPitfalls(page);
  // Capture card (Do/Don't) when possible; else full viewport
  if (await card.count()) {
    await card.screenshot({ path: join(artifactsDir, shot.name) });
  } else {
    await page.screenshot({ path: join(artifactsDir, shot.name), fullPage: false });
  }
  await context.close();
}

await browser.close();
console.log('v20 screenshots saved');
