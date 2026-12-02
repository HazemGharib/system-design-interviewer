/** v22: desktop shot of converted sliding-window (was Python). */
import { chromium } from 'playwright';
import { mkdirSync } from 'fs';
import { join } from 'path';

const artifactsDir = '/opt/cursor/artifacts';
mkdirSync(artifactsDir, { recursive: true });
const base = process.env.SHOT_BASE || 'http://127.0.0.1:41798/system-design-interviewer/';

const browser = await chromium.launch({ headless: true });
const page = await (await browser.newContext({ viewport: { width: 1280, height: 900 } })).newPage();
await page.goto(`${base}#/pitfalls/sliding-window`, { waitUntil: 'networkidle' });
await page.waitForTimeout(400);
const toggle = page.getByRole('button', { name: /English|عربي/ }).first();
if (await toggle.count()) {
  const txt = await toggle.innerText();
  if (/عربي|Arabic/i.test(txt)) await toggle.click();
}
await page.waitForSelector('#pitfall-sliding-window', { timeout: 15000 });
const card = page.locator('#pitfall-sliding-window');
await card.scrollIntoViewIfNeeded();
await page.waitForTimeout(200);
await card.screenshot({ path: join(artifactsDir, 'v22-desktop-sliding-window.png') });
await browser.close();
console.log('saved v22-desktop-sliding-window.png');
