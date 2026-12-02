/** v26: Enterprise RAG walkthrough — 1280 / 390 / 500. */
import { chromium } from 'playwright';
import { mkdirSync } from 'fs';
import { join } from 'path';

const artifactsDir = '/opt/cursor/artifacts';
mkdirSync(artifactsDir, { recursive: true });
const base = process.env.SHOT_BASE || 'http://127.0.0.1:41789/system-design-interviewer/';

async function ensureLang(page) {
  const toggle = page.getByRole('button', { name: /English|عربي/ }).first();
  if (await toggle.count()) {
    const txt = await toggle.innerText();
    if (/English/i.test(txt)) await toggle.click({ timeout: 3000 }).catch(() => {});
  }
}

async function openWalkthrough(page) {
  await page.goto(base, { waitUntil: 'domcontentloaded', timeout: 20000 });
  await page.waitForTimeout(800);
  await ensureLang(page);
  const search = page.locator('.scenario-picker__search');
  if (await search.count()) {
    await search.fill('Enterprise RAG');
    await page.waitForTimeout(300);
  }
  await page.getByRole('button', { name: /Start|ابدأ/ }).first().click({ timeout: 10000 });
  await page.waitForTimeout(1200);
  const select = page.locator('select').first();
  if (await select.count()) await select.selectOption('architecture').catch(() => {});
  for (let i = 0; i < 18; i++) {
    if (await page.locator('.walkthrough').count()) break;
    const next = page.getByRole('button', { name: /Next|اللي بعده/ }).first();
    if (await next.count()) await next.click({ timeout: 2000 }).catch(() => {});
    await page.waitForTimeout(200);
  }
  const reveal = page.getByRole('button', { name: /Reveal|اكشف/ }).first();
  if (await reveal.count()) await reveal.click({ timeout: 5000 }).catch(() => {});
  await page.waitForTimeout(1200);
  await page.locator('.walkthrough').waitFor({ timeout: 15000 });
  await page.locator('.walkthrough').scrollIntoViewIfNeeded();
  const fit = page.getByRole('button', { name: /Fit|ملاءمة|ملّي/ }).first();
  if (await fit.count()) await fit.click({ timeout: 3000 }).catch(() => {});
  await page.waitForTimeout(600);
}

const browser = await chromium.launch({ headless: true });
const shots = [
  { name: 'v26-desktop-rag-walkthrough.png', width: 1280, height: 900, mobile: false },
  { name: 'v26-phone390-rag-walkthrough.png', width: 390, height: 844, mobile: true },
  { name: 'v26-phone500-rag-walkthrough.png', width: 500, height: 900, mobile: true },
];

for (const shot of shots) {
  const context = await browser.newContext({
    viewport: { width: shot.width, height: shot.height },
    isMobile: shot.mobile,
    hasTouch: shot.mobile,
  });
  const page = await context.newPage();
  page.setDefaultTimeout(15000);
  try {
    await openWalkthrough(page);
    const wt = page.locator('.walkthrough');
    await wt.screenshot({ path: join(artifactsDir, shot.name) });
    console.log('saved', shot.name);
  } catch (err) {
    console.error('fail', shot.name, err.message);
    await page.screenshot({ path: join(artifactsDir, shot.name), fullPage: true }).catch(() => {});
  }
  await context.close();
}

await browser.close();
console.log('v26 screenshots done');
