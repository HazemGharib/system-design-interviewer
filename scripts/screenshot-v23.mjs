/** v23: AWS Dictionary desktop + mobile with AI category filter. */
import { chromium } from 'playwright';
import { mkdirSync } from 'fs';
import { join } from 'path';

const artifactsDir = '/opt/cursor/artifacts';
mkdirSync(artifactsDir, { recursive: true });
const base = process.env.SHOT_BASE || 'http://127.0.0.1:41798/system-design-interviewer/';

async function ensureEnglish(page) {
  const toggle = page.getByRole('button', { name: /English|عربي/ }).first();
  if (!(await toggle.count())) return;
  const txt = await toggle.innerText();
  if (/عربي|Arabic/i.test(txt)) await toggle.click();
  await page.waitForTimeout(200);
}

async function openAiCategory(page) {
  await page.goto(`${base}#/aws`, { waitUntil: 'networkidle' });
  await page.waitForTimeout(500);
  await ensureEnglish(page);
  await page.waitForSelector('.aws-page', { timeout: 20000 });
  const aiChip = page.getByRole('tab', { name: /AI|Machine Learning|الذكاء/i }).first();
  if (await aiChip.count()) {
    await aiChip.click();
  } else {
    // fallback: click button containing AI
    await page.locator('.aws-seg__btn', { hasText: /AI|Machine/i }).first().click();
  }
  await page.waitForTimeout(400);
  await page.waitForSelector('#aws-cat-ai-ml, .aws-section', { timeout: 10000 });
}

const browser = await chromium.launch({ headless: true });

{
  const page = await (await browser.newContext({ viewport: { width: 1280, height: 900 } })).newPage();
  await openAiCategory(page);
  await page.screenshot({ path: join(artifactsDir, 'v23-desktop-aws-ai.png'), fullPage: false });
  // also open a bedrock detail if present
  const bedrock = page.locator('a.aws-card__deeplink', { hasText: /Bedrock/i }).first();
  if (await bedrock.count()) {
    await bedrock.click();
    await page.waitForTimeout(500);
    await page.screenshot({ path: join(artifactsDir, 'v23-desktop-aws-bedrock.png'), fullPage: false });
  }
  await page.close();
}

{
  const page = await (await browser.newContext({
    viewport: { width: 390, height: 844 },
    isMobile: true,
    hasTouch: true,
  })).newPage();
  await openAiCategory(page);
  await page.screenshot({ path: join(artifactsDir, 'v23-mobile-aws-ai.png'), fullPage: false });
  await page.close();
}

await browser.close();
console.log('v23 screenshots saved');
