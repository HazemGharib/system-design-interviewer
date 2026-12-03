/** v31: overview + step 1280 side-by-sides, and 390 AR initial (step/focus). */
import { chromium } from 'playwright';
import { mkdirSync } from 'fs';
import { join } from 'path';
import sharp from 'sharp';

const artifactsDir = '/opt/cursor/artifacts';
mkdirSync(artifactsDir, { recursive: true });
const base = process.env.SHOT_BASE || 'http://127.0.0.1:43211/system-design-interviewer/';

async function setLang(page, lang) {
  const toggle = page.getByRole('button', { name: /English|عربي/ }).first();
  if (!(await toggle.count())) return;
  for (let i = 0; i < 2; i++) {
    const txt = (await toggle.innerText()).trim();
    const needsClick = lang === 'en' ? /English/i.test(txt) : /عربي/.test(txt);
    if (!needsClick) return;
    await toggle.click();
    await page.waitForTimeout(400);
  }
}

async function openWalkthrough(page, { searchEn, searchAr, lang }) {
  await page.goto(base, { waitUntil: 'domcontentloaded', timeout: 25000 });
  await page.waitForTimeout(600);
  await setLang(page, lang);
  await page.evaluate(() => {
    try {
      localStorage.setItem('sysdesign-walkthrough-view', '3d');
    } catch {}
  });
  const q = lang === 'ar' ? searchAr : searchEn;
  await page.locator('.scenario-picker__search').fill(q);
  await page.waitForTimeout(350);
  await page.getByRole('button', { name: /Start|ابدأ/ }).first().click();
  await page.waitForTimeout(900);
  await page.locator('select').first().selectOption('architecture');
  await page.waitForTimeout(500);
  await page.getByRole('button', { name: /Reveal Strong Answer Points|اكشف نقط الإجابة/ }).first().click();
  await page.waitForTimeout(1600);
  await page.locator('.walkthrough').waitFor({ timeout: 20000 });
  await page.locator('.walkthrough').scrollIntoViewIfNeeded();
  await page.getByRole('button', { name: /^3D$|^ثلاثي$/ }).click().catch(() => {});
  await page.waitForTimeout(400);
  await page.locator('.walkthrough__canvas-wrap--iso').waitFor({ timeout: 15000 });
}

async function sideBySide(leftPath, rightPath, outPath, labels) {
  const lm = await sharp(leftPath).metadata();
  const rm = await sharp(rightPath).metadata();
  const h = Math.min(lm.height || 600, rm.height || 600, 720);
  const lw = Math.round(((lm.width || 800) / (lm.height || 600)) * h);
  const rw = Math.round(((rm.width || 800) / (rm.height || 600)) * h);
  const leftBuf = await sharp(leftPath)
    .resize(lw, h, { fit: 'contain', background: '#f7f3ec' })
    .png()
    .toBuffer();
  const rightBuf = await sharp(rightPath)
    .resize(rw, h, { fit: 'contain', background: '#f7f3ec' })
    .png()
    .toBuffer();
  const gap = 16;
  const labelH = 36;
  const width = lw + rw + gap + 32;
  const height = h + labelH + 24;
  const svg = Buffer.from(`<svg width="${width}" height="${height}">
    <rect width="100%" height="100%" fill="#1a1814"/>
    <text x="16" y="24" fill="#f7f3ec" font-size="15" font-family="sans-serif">${labels[0]}</text>
    <text x="${16 + lw + gap}" y="24" fill="#f7f3ec" font-size="15" font-family="sans-serif">${labels[1]}</text>
  </svg>`);
  await sharp(svg)
    .composite([
      { input: leftBuf, left: 16, top: labelH },
      { input: rightBuf, left: 16 + lw + gap, top: labelH },
    ])
    .png()
    .toFile(outPath);
  console.log('saved', outPath);
}

const browser = await chromium.launch({ headless: true });

async function shot(name, searchEn, searchAr, lang, width, height, mobile, mode) {
  const context = await browser.newContext({
    viewport: { width, height },
    isMobile: mobile,
    hasTouch: mobile,
  });
  const page = await context.newPage();
  page.setDefaultTimeout(20000);
  try {
    await openWalkthrough(page, { searchEn, searchAr, lang });
    if (mode === 'overview') {
      await page.getByRole('button', { name: /Fit all|عرض الكل/ }).click();
      await page.waitForTimeout(1100);
    } else if (mode === 'step') {
      // Advance to a mid step (LB → API) for a focused frame like v30 frame 2
      const next = page.getByRole('button', { name: /Next|التالي/ }).first();
      await next.click();
      await page.waitForTimeout(900);
    } else {
      // initial — phone should already be step/focus
      await page.waitForTimeout(700);
    }
    const path = join(artifactsDir, name);
    await page.locator('.walkthrough__canvas-wrap--iso').screenshot({ path });
    const metrics = await page.evaluate(() => {
      const svg = document.querySelector('.walkthrough__svg--iso');
      const vb = (svg?.getAttribute('viewBox') || '').split(/\s+/).map(Number);
      const nodes = [...document.querySelectorAll('.iso-node')].map(n => {
        const bb = n.getBBox();
        return { id: n.getAttribute('data-node-id'), w: Math.round(bb.width), h: Math.round(bb.height) };
      });
      const sample = nodes.find(n => n.id === 'lb' || n.id === 'api') || nodes[0];
      return {
        vb,
        nodeCount: nodes.length,
        sample,
        frac: sample && vb[2] ? +(sample.w / vb[2]).toFixed(3) : null,
      };
    });
    console.log(name, JSON.stringify(metrics));
  } catch (err) {
    console.error('fail', name, err.message);
  }
  await context.close();
}

// 1280 overview
await shot('v31-canvas-url-overview-1280.png', 'URL Shortener', 'اختصار', 'en', 1280, 900, false, 'overview');
await shot('v31-canvas-rag-overview-1280.png', 'Enterprise RAG', 'RAG', 'en', 1280, 900, false, 'overview');
// 1280 step
await shot('v31-canvas-url-step-1280.png', 'URL Shortener', 'اختصار', 'en', 1280, 900, false, 'step');
await shot('v31-canvas-rag-step-1280.png', 'Enterprise RAG', 'RAG', 'en', 1280, 900, false, 'step');
// 390 AR initial (step/focus)
await shot('v31-canvas-url-ar-390.png', 'URL Shortener', 'اختصار', 'ar', 390, 844, true, 'initial');
await shot('v31-canvas-rag-ar-390.png', 'Enterprise RAG', 'RAG', 'ar', 390, 844, true, 'initial');

await browser.close();

const refUrl = '/opt/cursor/artifacts/iso-compare/dts-lb-diagram-crop-2x.png';
const refRag = '/opt/cursor/artifacts/iso-compare/dts-sharding-diagram-crop-2x.png';
try {
  await sideBySide(
    refUrl,
    join(artifactsDir, 'v31-canvas-url-overview-1280.png'),
    join(artifactsDir, 'v31-compare-url-overview-1280.png'),
    ['designed-to-scale (ref)', 'ours · url overview v31'],
  );
  await sideBySide(
    refRag,
    join(artifactsDir, 'v31-canvas-rag-overview-1280.png'),
    join(artifactsDir, 'v31-compare-rag-overview-1280.png'),
    ['designed-to-scale (ref)', 'ours · rag overview v31'],
  );
  await sideBySide(
    refUrl,
    join(artifactsDir, 'v31-canvas-url-step-1280.png'),
    join(artifactsDir, 'v31-compare-url-step-1280.png'),
    ['designed-to-scale (ref)', 'ours · url step v31'],
  );
  await sideBySide(
    refRag,
    join(artifactsDir, 'v31-canvas-rag-step-1280.png'),
    join(artifactsDir, 'v31-compare-rag-step-1280.png'),
    ['designed-to-scale (ref)', 'ours · rag step v31'],
  );
} catch (e) {
  console.warn('compare skipped', e.message);
}

console.log('v31 canvas shots done');
