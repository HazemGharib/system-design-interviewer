/** Capture 3 animation frames of our iso walkthrough for parity proof. */
import { chromium } from 'playwright';
import { mkdirSync } from 'fs';
import { join } from 'path';

const artifactsDir = '/opt/cursor/artifacts';
mkdirSync(artifactsDir, { recursive: true });
const base = process.env.SHOT_BASE || 'http://127.0.0.1:43188/system-design-interviewer/';

const browser = await chromium.launch({ headless: true });
const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
page.setDefaultTimeout(25000);

await page.goto(base, { waitUntil: 'domcontentloaded' });
await page.waitForTimeout(500);
await page.evaluate(() => {
  try {
    localStorage.setItem('sysdesign-walkthrough-view', '3d');
  } catch {}
});
await page.locator('.scenario-picker__search').fill('URL Shortener');
await page.waitForTimeout(300);
await page.getByRole('button', { name: /Start|ابدأ/ }).first().click();
await page.waitForTimeout(800);
await page.locator('select').first().selectOption('architecture');
await page.waitForTimeout(400);
await page.getByRole('button', { name: /Reveal Strong Answer Points|اكشف نقط الإجابة/ }).first().click();
await page.waitForTimeout(1500);
await page.locator('.walkthrough__canvas-wrap--iso').waitFor({ timeout: 15000 });
await page.getByRole('button', { name: /Fit all|عرض الكل/ }).click();
await page.waitForTimeout(600);
await page.getByRole('button', { name: /Play|تشغيل/ }).first().click().catch(() => {});

const wrap = page.locator('.walkthrough__canvas-wrap--iso');
for (let i = 1; i <= 3; i++) {
  await page.waitForTimeout(700);
  const path = join(artifactsDir, `v29-anim-ours-frame-${i}.png`);
  await wrap.screenshot({ path });
  console.log('saved', path);
}

await browser.close();
console.log('anim frames done');
