/** v35: every rate-limiter step @1280, RAG step, image-upload step, 390 mobile. */
import { chromium } from 'playwright';
import { mkdirSync } from 'fs';
import { join } from 'path';

const artifactsDir = '/opt/cursor/artifacts';
mkdirSync(artifactsDir, { recursive: true });
const base = process.env.SHOT_BASE || 'http://127.0.0.1:43211/system-design-interviewer/';

async function setLang(page, lang) {
  const toggle = page.getByRole('button', { name: /English|عربي/ }).first();
  if (!(await toggle.count())) return;
  const txt = (await toggle.innerText()).trim();
  const wantAr = lang === 'ar';
  if (wantAr && /عربي/.test(txt)) {
    await toggle.click();
    await page.waitForTimeout(350);
  } else if (!wantAr && /English/i.test(txt)) {
    await toggle.click();
    await page.waitForTimeout(350);
  }
}

async function openArchitecture(page, { search, lang }) {
  await page.goto(base, { waitUntil: 'domcontentloaded', timeout: 25000 });
  await page.waitForTimeout(400);
  await page.evaluate(() => {
    try {
      localStorage.setItem('sysdesign-walkthrough-view', '3d');
      localStorage.setItem('sysdesign-lang', 'en');
    } catch {}
  });
  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(400);
  await setLang(page, lang);
  await page.locator('.scenario-picker__search').fill(search);
  await page.waitForTimeout(350);
  await page.getByRole('button', { name: /Start|ابدأ/ }).first().click();
  await page.waitForTimeout(800);
  await page.locator('select').first().selectOption('architecture');
  await page.waitForTimeout(350);
  await page
    .getByRole('button', { name: /Reveal Strong Answer Points|اكشف نقط الإجابة/ })
    .first()
    .click();
  await page.waitForTimeout(1400);
  await page.locator('.walkthrough').scrollIntoViewIfNeeded();
  await page.getByRole('button', { name: /^3D$|^ثلاثي$/ }).click().catch(() => {});
  await page.waitForTimeout(400);
  await page.locator('.walkthrough__canvas-wrap--iso').waitFor({ timeout: 15000 });
}

async function advance(page, n) {
  const next = page.getByRole('button', { name: /Next|التالي/ }).first();
  for (let i = 0; i < n; i++) {
    await next.click();
    await page.waitForTimeout(1100);
  }
}

async function shotMeta(page) {
  return page.evaluate(() => {
    const wrap = document.querySelector('.walkthrough__canvas-wrap--iso');
    const svg = wrap?.querySelector('svg');
    const texts = [...(wrap?.querySelectorAll('text') || [])]
      .map(t => (t.textContent || '').trim())
      .filter(Boolean);
    return {
      viewBox: svg?.getAttribute('viewBox'),
      wrap: wrap ? { w: wrap.clientWidth, h: wrap.clientHeight } : null,
      texts,
    };
  });
}

const browser = await chromium.launch({ headless: true });

async function shot(name, search, lang, width, height, mobile, steps) {
  const context = await browser.newContext({
    viewport: { width, height },
    isMobile: mobile,
    hasTouch: mobile,
  });
  const page = await context.newPage();
  page.setDefaultTimeout(25000);
  try {
    await openArchitecture(page, { search, lang });
    if (steps > 0) await advance(page, steps);
    await page.waitForTimeout(400);
    const meta = await shotMeta(page);
    console.log(name, JSON.stringify(meta));
    const path = join(artifactsDir, name);
    await page.locator('.walkthrough__canvas-wrap--iso').screenshot({ path });
    console.log('ok', name);
  } catch (err) {
    console.error('fail', name, err.message);
  }
  await context.close();
}

// Rate limiter: every step (0..4)
for (let s = 0; s <= 4; s++) {
  await shot(`v35-canvas-rate-step-${s}-1280.png`, 'Rate Limiter', 'en', 1280, 900, false, s);
}
await shot('v35-canvas-rag-step-1280.png', 'Enterprise RAG', 'en', 1280, 900, false, 1);
await shot('v35-canvas-upload-step-1280.png', 'Image Upload', 'en', 1280, 900, false, 2);
await shot('v35-canvas-rate-ar-390.png', 'Rate', 'ar', 390, 844, true, 4);

await browser.close();
console.log('v35 shots done');
