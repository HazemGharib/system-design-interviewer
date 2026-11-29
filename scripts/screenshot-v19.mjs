/**
 * v19 polish evidence: chat walkthrough edges + mobile drawing board palette clearance.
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

async function startScenario(page, search) {
  await page.goto(base, { waitUntil: 'networkidle' });
  await page.waitForTimeout(400);
  await ensureLang(page, false);
  const searchBox = page.locator('.scenario-picker__search');
  if (await searchBox.count()) {
    await searchBox.fill(search);
    await page.waitForTimeout(200);
  }
  await page.getByRole('button', { name: /Start|ابدأ/ }).first().click();
  await page.waitForTimeout(800);
}

async function selectStage(page, stage) {
  const select = page.locator('select').first();
  if (await select.count()) await select.selectOption(stage).catch(() => {});
  await page.waitForTimeout(300);
}

async function goWalkthrough(page) {
  await selectStage(page, 'architecture');
  for (let i = 0; i < 12; i++) {
    if (await page.locator('.drawing-board').count()) break;
    await page.getByRole('button', { name: /Next|اللي بعده/ }).first().click().catch(() => {});
    await page.waitForTimeout(180);
  }
  await page.waitForSelector('.drawing-board', { timeout: 15000 });
  const reveal = page.getByRole('button', { name: /Reveal|اكشف/ });
  if (await reveal.count()) await reveal.first().click();
  await page.waitForTimeout(900);
  await page.locator('.walkthrough').scrollIntoViewIfNeeded().catch(() => {});
  await page.waitForTimeout(500);
  const fit = page.getByRole('button', { name: /Fit|ملاءمة|ملّي/ });
  if (await fit.count()) await fit.first().click().catch(() => {});
  await page.waitForTimeout(400);
}

const browser = await chromium.launch({ headless: true });

// Desktop chat walkthrough — edges must not cross nodes; no stray connect pill
{
  const page = await (await browser.newContext({ viewport: { width: 1280, height: 900 } })).newPage();
  await startScenario(page, 'Chat');
  await goWalkthrough(page);
  if (await page.locator('.walkthrough').count()) {
    await page.locator('.walkthrough').screenshot({ path: join(artifactsDir, 'v19-desktop-chat-walkthrough.png') });
  } else {
    await page.screenshot({ path: join(artifactsDir, 'v19-desktop-chat-walkthrough.png'), fullPage: false });
  }
  await page.close();
}

// Mobile drawing board — scroll to palette/toolbar so FloatingBar clearance is visible
{
  const page = await (await browser.newContext({
    viewport: { width: 390, height: 844 },
    isMobile: true,
    hasTouch: true,
  })).newPage();
  await startScenario(page, 'Rate');
  await selectStage(page, 'architecture');
  for (let i = 0; i < 12; i++) {
    if (await page.locator('.drawing-board').count()) break;
    await page.getByRole('button', { name: /Next|اللي بعده/ }).first().click().catch(() => {});
    await page.waitForTimeout(180);
  }
  await page.waitForSelector('.drawing-board', { timeout: 15000 });
  const toolbar = page.locator('.drawing-toolbar');
  if (await toolbar.count()) {
    await toolbar.scrollIntoViewIfNeeded();
  } else {
    await page.locator('.drawing-palette-strip').scrollIntoViewIfNeeded().catch(() => {});
  }
  await page.waitForTimeout(400);
  await page.screenshot({ path: join(artifactsDir, 'v19-mobile-drawing-board.png'), fullPage: false });
  await page.close();
}

await browser.close();
console.log('v19 screenshots saved');
