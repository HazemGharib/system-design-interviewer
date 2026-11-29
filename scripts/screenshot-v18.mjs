/**
 * v18 pre-release polish evidence screenshots.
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
  await page.waitForTimeout(300);
  await ensureLang(page, false);
  const searchBox = page.locator('.scenario-picker__search');
  if (await searchBox.count()) {
    await searchBox.fill(search);
    await page.waitForTimeout(200);
  }
  await page.getByRole('button', { name: /Start|ابدأ/ }).first().click();
  await page.waitForTimeout(500);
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
  await page.waitForTimeout(700);
  await page.locator('.walkthrough').scrollIntoViewIfNeeded().catch(() => {});
  await page.waitForTimeout(400);
}

const browser = await chromium.launch({ headless: true });

// Desktop: image-upload capacity
{
  const page = await (await browser.newContext({ viewport: { width: 1280, height: 900 } })).newPage();
  await startScenario(page, 'Image');
  await selectStage(page, 'clarify');
  for (let i = 0; i < 6; i++) {
    if (await page.locator('.capacity-calculator, [class*="capacity"]').count()) break;
    await page.getByRole('button', { name: /Next|اللي بعده/ }).first().click().catch(() => {});
    await page.waitForTimeout(200);
  }
  // Fill defaults button if any, else just screenshot calculator area
  const calc = page.locator('.capacity, .capacity-calculator, [class*="Capacity"]').first();
  if (await page.locator('text=API servers').count()) {
    await page.locator('text=API servers').first().scrollIntoViewIfNeeded();
  }
  await page.screenshot({ path: join(artifactsDir, 'v18-desktop-image-upload-capacity.png'), fullPage: false });
  await page.close();
}

// Mobile AR: difficulty badges Easy
{
  const page = await (await browser.newContext({
    viewport: { width: 390, height: 844 },
    isMobile: true,
    hasTouch: true,
  })).newPage();
  await page.goto(base, { waitUntil: 'networkidle' });
  await ensureLang(page, true);
  await page.waitForTimeout(300);
  // Easy filter
  const easy = page.getByRole('button', { name: /سهل|Easy/ }).first();
  if (await easy.count()) await easy.click();
  await page.waitForTimeout(300);
  await page.screenshot({ path: join(artifactsDir, 'v18-mobile-difficulty-easy-ar.png'), fullPage: false });
  await page.close();
}

// Dark home CTAs
{
  const page = await (await browser.newContext({
    viewport: { width: 390, height: 844 },
    isMobile: true,
    hasTouch: true,
    colorScheme: 'dark',
  })).newPage();
  await page.goto(base, { waitUntil: 'networkidle' });
  await ensureLang(page, false);
  await page.screenshot({ path: join(artifactsDir, 'v18-mobile-dark-home-buttons.png'), fullPage: false });
  await page.close();
}

// Desktop chat walkthrough
{
  const page = await (await browser.newContext({ viewport: { width: 1280, height: 900 } })).newPage();
  await startScenario(page, 'Chat');
  await goWalkthrough(page);
  if (await page.locator('.walkthrough').count()) {
    await page.locator('.walkthrough').screenshot({ path: join(artifactsDir, 'v18-desktop-chat-walkthrough.png') });
  } else {
    await page.screenshot({ path: join(artifactsDir, 'v18-desktop-chat-walkthrough.png'), fullPage: false });
  }
  await page.close();
}

// Desktop ride-sharing walkthrough
{
  const page = await (await browser.newContext({ viewport: { width: 1280, height: 900 } })).newPage();
  await startScenario(page, 'Ride');
  await goWalkthrough(page);
  if (await page.locator('.walkthrough').count()) {
    await page.locator('.walkthrough').screenshot({ path: join(artifactsDir, 'v18-desktop-ride-walkthrough.png') });
  } else {
    await page.screenshot({ path: join(artifactsDir, 'v18-desktop-ride-walkthrough.png'), fullPage: false });
  }
  await page.close();
}

// Mobile drawing board (no duplicate nav)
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
  await page.locator('.drawing-board').scrollIntoViewIfNeeded();
  await page.waitForTimeout(300);
  await page.screenshot({ path: join(artifactsDir, 'v18-mobile-drawing-board.png'), fullPage: false });
  await page.close();
}

await browser.close();
console.log('v18 screenshots saved');
