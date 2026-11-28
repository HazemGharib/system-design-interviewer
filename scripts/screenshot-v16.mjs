/**
 * v16 walkthrough: fit/height, RTL nodes, edge pills, bottom padding.
 */
import { chromium } from 'playwright';
import { mkdirSync } from 'fs';
import { join } from 'path';

const artifactsDir = '/opt/cursor/artifacts';
mkdirSync(artifactsDir, { recursive: true });
const base = process.env.SHOT_BASE || 'http://127.0.0.1:41796/system-design-interviewer/';

async function ensureEnglish(page) {
  const toggle = page.getByRole('button', { name: /English|عربي/ }).first();
  if (!(await toggle.count())) return;
  const txt = await toggle.innerText();
  if (/English/i.test(txt)) {
    await toggle.click();
    await page.waitForTimeout(250);
  }
}

async function ensureArabic(page) {
  const toggle = page.getByRole('button', { name: /English|عربي/ }).first();
  if (!(await toggle.count())) return;
  const txt = await toggle.innerText();
  if (/عربي|Arabic/i.test(txt)) {
    await toggle.click();
    await page.waitForTimeout(250);
  }
}

async function startScenario(page, search, { arabic = false } = {}) {
  await page.goto(base, { waitUntil: 'networkidle' });
  await page.waitForTimeout(400);
  // Search matches the active language title — pick language first.
  if (arabic) await ensureArabic(page);
  else await ensureEnglish(page);
  await page.waitForTimeout(200);
  const searchBox = page.locator('.scenario-picker__search');
  if (await searchBox.count()) {
    await searchBox.fill(search);
    await page.waitForTimeout(250);
  }
  const start = page.getByRole('button', { name: /Start|ابدأ/ }).first();
  await start.waitFor({ state: 'visible', timeout: 10000 });
  await start.click();
  await page.waitForTimeout(500);
}

async function goArchitectureAndReveal(page) {
  const select = page.locator('select').first();
  if (await select.count()) {
    await select.selectOption('architecture').catch(async () => {
      for (const opt of await select.locator('option').all()) {
        const v = await opt.getAttribute('value');
        if (v === 'architecture') await select.selectOption(v);
      }
    });
  }
  for (let i = 0; i < 10; i++) {
    if (await page.locator('.drawing-board').count()) break;
    await page.getByRole('button', { name: /Next|اللي بعده/ }).first().click().catch(() => {});
    await page.waitForTimeout(250);
  }
  await page.waitForSelector('.drawing-board', { timeout: 15000 });
  const reveal = page.getByRole('button', { name: /Reveal|اكشف/ });
  if (await reveal.count()) await reveal.first().click();
  await page.waitForTimeout(700);
  await page.locator('.walkthrough').scrollIntoViewIfNeeded();
  await page.waitForTimeout(500);
  // Fit explicitly, then advance so an edge label is visible
  const fitBtn = page.locator('.walkthrough__panel-row--controls .walkthrough__btn').filter({ hasText: /Fit|ملاءمة|ملء|احتو/i });
  if (await fitBtn.count()) {
    await fitBtn.first().click();
    await page.waitForTimeout(300);
  }
  const next = page.locator('.walkthrough__panel-row--controls .walkthrough__btn').nth(2);
  if (await next.count()) {
    await next.click();
    await page.waitForTimeout(200);
    await next.click();
  }
  const play = page.locator('.walkthrough__btn--primary');
  if (await play.count()) await play.click();
  await page.waitForTimeout(900);
}

async function scrollSelectsIntoView(page) {
  const selects = page.locator('.walkthrough__panel-row--selects');
  if (await selects.count()) {
    await selects.scrollIntoViewIfNeeded();
    await page.waitForTimeout(300);
  }
}

async function main() {
  const browser = await chromium.launch({ headless: true });

  // Desktop — Rate Limiter
  {
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 }, colorScheme: 'light' });
    const page = await ctx.newPage();
    await startScenario(page, 'Rate');
    await goArchitectureAndReveal(page);
    console.log('desktop rate walkthrough', await page.locator('.walkthrough').count());
    await page.locator('.walkthrough').screenshot({ path: join(artifactsDir, 'v16-desktop-rate-limiter.png') });
    await ctx.close();
  }

  // Desktop — Image Upload
  {
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 }, colorScheme: 'light' });
    const page = await ctx.newPage();
    await startScenario(page, 'Image');
    await goArchitectureAndReveal(page);
    console.log('desktop image walkthrough', await page.locator('.walkthrough').count());
    await page.locator('.walkthrough').screenshot({ path: join(artifactsDir, 'v16-desktop-image-upload.png') });
    await ctx.close();
  }

  // Mobile dark Arabic — Rate Limiter
  {
    const ctx = await browser.newContext({
      viewport: { width: 390, height: 844 },
      isMobile: true,
      hasTouch: true,
      colorScheme: 'dark',
    });
    const page = await ctx.newPage();
    await startScenario(page, 'Rate', { arabic: true });
    await goArchitectureAndReveal(page);
    await page.screenshot({ path: join(artifactsDir, 'v16-mobile-dark-arabic-rate.png'), fullPage: false });
    await scrollSelectsIntoView(page);
    await page.screenshot({ path: join(artifactsDir, 'v16-mobile-dark-arabic-rate-selects.png'), fullPage: false });
    await ctx.close();
  }

  // Mobile light English — Rate Limiter
  {
    const ctx = await browser.newContext({
      viewport: { width: 390, height: 844 },
      isMobile: true,
      hasTouch: true,
      colorScheme: 'light',
    });
    const page = await ctx.newPage();
    await startScenario(page, 'Rate');
    await goArchitectureAndReveal(page);
    await page.screenshot({ path: join(artifactsDir, 'v16-mobile-english-rate.png'), fullPage: false });
    await ctx.close();
  }

  // Mobile dark Arabic — Image Upload
  {
    const ctx = await browser.newContext({
      viewport: { width: 390, height: 844 },
      isMobile: true,
      hasTouch: true,
      colorScheme: 'dark',
    });
    const page = await ctx.newPage();
    await startScenario(page, 'صور', { arabic: true });
    await goArchitectureAndReveal(page);
    await page.screenshot({ path: join(artifactsDir, 'v16-mobile-dark-arabic-image.png'), fullPage: false });
    await ctx.close();
  }

  // Mobile light English — Image Upload
  {
    const ctx = await browser.newContext({
      viewport: { width: 390, height: 844 },
      isMobile: true,
      hasTouch: true,
      colorScheme: 'light',
    });
    const page = await ctx.newPage();
    await startScenario(page, 'Image');
    await goArchitectureAndReveal(page);
    await page.screenshot({ path: join(artifactsDir, 'v16-mobile-english-image.png'), fullPage: false });
    await ctx.close();
  }

  await browser.close();
  console.log('v16 screenshots saved');
}

main().catch(e => {
  console.error(e);
  process.exit(1);
});
