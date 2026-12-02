/**
 * v21: bigo-bottleneck + clean-code (meaningful-names) on desktop/mobile.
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
  await page.waitForTimeout(200);
}

async function shotItem(page, itemId, outName) {
  await page.goto(`${base}#/pitfalls/${itemId}`, { waitUntil: 'networkidle' });
  await page.waitForTimeout(500);
  await ensureLang(page, false);
  await page.waitForSelector(`#pitfall-${itemId}`, { timeout: 15000 });
  const card = page.locator(`#pitfall-${itemId}`);
  await card.scrollIntoViewIfNeeded();
  await page.waitForTimeout(250);
  await card.screenshot({ path: join(artifactsDir, outName) });
}

const browser = await chromium.launch({ headless: true });

{
  const page = await (await browser.newContext({ viewport: { width: 1280, height: 900 } })).newPage();
  await shotItem(page, 'bigo-bottleneck', 'v21-desktop-bigo-bottleneck.png');
  await shotItem(page, 'meaningful-names', 'v21-desktop-meaningful-names.png');
  await page.close();
}

{
  const page = await (await browser.newContext({
    viewport: { width: 390, height: 844 },
    isMobile: true,
    hasTouch: true,
  })).newPage();
  await shotItem(page, 'bigo-bottleneck', 'v21-mobile-bigo-bottleneck.png');
  await shotItem(page, 'meaningful-names', 'v21-mobile-meaningful-names.png');
  await page.close();
}

await browser.close();
console.log('v21 screenshots saved');
