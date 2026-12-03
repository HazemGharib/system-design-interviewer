/** Capture 3 step-sequence frames of our iso walkthrough (v30 reveal). */
import { chromium } from 'playwright';
import { mkdirSync } from 'fs';
import { join } from 'path';

const artifactsDir = '/opt/cursor/artifacts';
mkdirSync(artifactsDir, { recursive: true });
const base = process.env.SHOT_BASE || 'http://127.0.0.1:43199/system-design-interviewer/';

const browser = await chromium.launch({ headless: true });
const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
page.setDefaultTimeout(25000);

await page.goto(base, { waitUntil: 'domcontentloaded' });
await page.waitForTimeout(500);
await page.evaluate(() => {
  try {
    localStorage.setItem('sysdesign-walkthrough-view', '3d');
    localStorage.setItem('sysdesign-lang', 'en');
  } catch {}
});
await page.reload({ waitUntil: 'domcontentloaded' });
await page.waitForTimeout(600);
const langBtn = page.getByRole('button', { name: /English|عربي/ }).first();
if (await langBtn.count()) {
  for (let i = 0; i < 2; i++) {
    const txt = (await langBtn.innerText()).trim();
    if (/English/i.test(txt)) break;
    await langBtn.click();
    await page.waitForTimeout(300);
  }
}
await page.locator('.scenario-picker__search').fill('URL Shortener');
await page.waitForTimeout(300);
await page.getByRole('button', { name: /Start|ابدأ/ }).first().click({ force: true });
await page.waitForTimeout(800);
await page.locator('select').first().selectOption('architecture');
await page.waitForTimeout(400);
await page.getByRole('button', { name: /Reveal Strong Answer Points|اكشف نقط الإجابة/ }).first().click();
await page.waitForTimeout(1500);
await page.locator('.walkthrough__canvas-wrap--iso').waitFor({ timeout: 15000 });

const wrap = page.locator('.walkthrough__canvas-wrap--iso');
const nextBtn = page.getByRole('button', { name: /Next|التالي/ }).first();

for (let i = 1; i <= 3; i++) {
  await page.waitForTimeout(900);
  const path = join(artifactsDir, `v30-step-ours-frame-${i}.png`);
  await wrap.screenshot({ path });
  console.log('saved', path);
  if (i < 3) {
    await nextBtn.click();
    await page.waitForTimeout(400);
  }
}

await browser.close();
console.log('v30 step frames done');
