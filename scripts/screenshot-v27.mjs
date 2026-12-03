/** v27: Iso walkthrough — url-shortener + enterprise-rag, EN/AR, 1280/390 + offline. */
import { chromium } from 'playwright';
import { mkdirSync, existsSync } from 'fs';
import { join } from 'path';
import sharp from 'sharp';

const artifactsDir = '/opt/cursor/artifacts';
mkdirSync(artifactsDir, { recursive: true });
const base = process.env.SHOT_BASE || 'http://127.0.0.1:43127/system-design-interviewer/';

async function setLang(page, lang) {
  const toggle = page.getByRole('button', { name: /English|عربي/ }).first();
  if (!(await toggle.count())) return;
  for (let i = 0; i < 2; i++) {
    const txt = (await toggle.innerText()).trim();
    // Button shows the language you switch TO
    const isEn = lang === 'en';
    const needsClick = isEn ? /English/i.test(txt) : /عربي/.test(txt);
    if (!needsClick) return;
    await toggle.click({ timeout: 3000 });
    await page.waitForTimeout(500);
  }
}

async function openWalkthrough(page, { searchEn, searchAr, lang }) {
  await page.goto(base, { waitUntil: 'domcontentloaded', timeout: 25000 });
  await page.waitForTimeout(700);
  await setLang(page, lang);
  await page.evaluate(() => {
    try {
      localStorage.setItem('sysdesign-walkthrough-view', '3d');
    } catch {}
  });
  const q = lang === 'ar' ? searchAr : searchEn;
  const searchBox = page.locator('.scenario-picker__search');
  await searchBox.waitFor({ timeout: 10000 });
  await searchBox.fill(q);
  await page.waitForTimeout(400);
  const start = page.getByRole('button', { name: /Start|ابدأ/ }).first();
  await start.waitFor({ timeout: 10000 });
  await start.click();
  await page.waitForTimeout(1000);
  const select = page.locator('select').first();
  await select.waitFor({ timeout: 10000 });
  await select.selectOption('architecture');
  await page.waitForTimeout(700);
  const reveal = page.getByRole('button', { name: /Reveal Strong Answer Points|اكشف نقط الإجابة/ }).first();
  await reveal.click({ timeout: 8000 });
  await page.waitForTimeout(1600);
  await page.locator('.walkthrough').waitFor({ timeout: 20000 });
  await page.locator('.walkthrough').scrollIntoViewIfNeeded();
  const btn3d = page.getByRole('button', { name: /^3D$|^ثلاثي$/ }).first();
  if (await btn3d.count()) await btn3d.click({ timeout: 2000 }).catch(() => {});
  await page.waitForTimeout(1000);
  // Wait for iso canvas
  await page.locator('.walkthrough__canvas-wrap--iso').waitFor({ timeout: 15000 }).catch(() => {});
  const fit = page.getByRole('button', { name: /Fit all|عرض الكل/ }).first();
  if (await fit.count()) await fit.click({ timeout: 3000 }).catch(() => {});
  await page.waitForTimeout(800);
  const play = page.getByRole('button', { name: /Play|تشغيل/ }).first();
  if (await play.count()) await play.click({ timeout: 2000 }).catch(() => {});
  await page.waitForTimeout(1400);
}

async function sideBySide(leftPath, rightPath, outPath, labels = ['theirs', 'ours']) {
  if (!existsSync(leftPath) || !existsSync(rightPath)) {
    console.warn('skip side-by-side missing', leftPath, rightPath);
    return;
  }
  const lm = await sharp(leftPath).metadata();
  const rm = await sharp(rightPath).metadata();
  const h = Math.min(lm.height || 600, rm.height || 600, 900);
  const lw = Math.round(((lm.width || 800) / (lm.height || 600)) * h);
  const rw = Math.round(((rm.width || 800) / (rm.height || 600)) * h);
  const leftBuf = await sharp(leftPath).resize(lw, h, { fit: 'contain', background: '#f7f3ec' }).png().toBuffer();
  const rightBuf = await sharp(rightPath).resize(rw, h, { fit: 'contain', background: '#f7f3ec' }).png().toBuffer();
  const gap = 16;
  const labelH = 36;
  const width = lw + rw + gap + 32;
  const height = h + labelH + 24;
  const svg = Buffer.from(`<svg width="${width}" height="${height}">
    <rect width="100%" height="100%" fill="#1a1814"/>
    <text x="16" y="24" fill="#f7f3ec" font-size="16" font-family="sans-serif">${labels[0]}</text>
    <text x="${16 + lw + gap}" y="24" fill="#f7f3ec" font-size="16" font-family="sans-serif">${labels[1]}</text>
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

const jobs = [
  { name: 'v27-url-shortener-en-1280.png', searchEn: 'URL Shortener', searchAr: 'اختصار', lang: 'en', width: 1280, height: 900, mobile: false },
  { name: 'v27-url-shortener-en-390.png', searchEn: 'URL Shortener', searchAr: 'اختصار', lang: 'en', width: 390, height: 844, mobile: true },
  { name: 'v27-url-shortener-ar-1280.png', searchEn: 'URL Shortener', searchAr: 'اختصار', lang: 'ar', width: 1280, height: 900, mobile: false },
  { name: 'v27-url-shortener-ar-390.png', searchEn: 'URL Shortener', searchAr: 'اختصار', lang: 'ar', width: 390, height: 844, mobile: true },
  { name: 'v27-enterprise-rag-en-1280.png', searchEn: 'Enterprise RAG', searchAr: 'RAG', lang: 'en', width: 1280, height: 900, mobile: false },
  { name: 'v27-enterprise-rag-en-390.png', searchEn: 'Enterprise RAG', searchAr: 'RAG', lang: 'en', width: 390, height: 844, mobile: true },
  { name: 'v27-enterprise-rag-ar-1280.png', searchEn: 'Enterprise RAG', searchAr: 'RAG', lang: 'ar', width: 1280, height: 900, mobile: false },
  { name: 'v27-enterprise-rag-ar-390.png', searchEn: 'Enterprise RAG', searchAr: 'RAG', lang: 'ar', width: 390, height: 844, mobile: true },
];

for (const shot of jobs) {
  const context = await browser.newContext({
    viewport: { width: shot.width, height: shot.height },
    isMobile: shot.mobile,
    hasTouch: shot.mobile,
  });
  const page = await context.newPage();
  page.setDefaultTimeout(20000);
  try {
    await openWalkthrough(page, shot);
    const target = page.locator('.walkthrough');
    await target.screenshot({ path: join(artifactsDir, shot.name) });
    console.log('saved', shot.name);
  } catch (err) {
    console.error('fail', shot.name, err.message);
    await page.screenshot({ path: join(artifactsDir, shot.name), fullPage: true }).catch(() => {});
  }
  await context.close();
}

// Offline reload check
{
  const context = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  const page = await context.newPage();
  try {
    await page.goto(base, { waitUntil: 'networkidle', timeout: 25000 });
    await page.waitForTimeout(1500);
    await page.evaluate(async () => {
      if (!('serviceWorker' in navigator)) return;
      await navigator.serviceWorker.register(new URL('sw.js', location.href).pathname).catch(() => {});
      await navigator.serviceWorker.ready.catch(() => {});
    });
    await page.waitForTimeout(2500);
    await context.setOffline(true);
    await page.reload({ waitUntil: 'domcontentloaded', timeout: 20000 });
    await page.waitForTimeout(1000);
    const ok = await page.getByText(/Choose a Scenario|اختار السيناريو/).count();
    await page.screenshot({ path: join(artifactsDir, 'v27-offline-reload.png') });
    console.log('offline reload', ok ? 'ok' : 'weak', '→ v27-offline-reload.png');
  } catch (err) {
    console.error('offline fail', err.message);
    await page.screenshot({ path: join(artifactsDir, 'v27-offline-reload.png') }).catch(() => {});
  }
  await context.close();
}

await browser.close();

await sideBySide(
  '/opt/cursor/artifacts/iso-compare/dts-lb-diagram-crop-2x.png',
  join(artifactsDir, 'v27-url-shortener-en-1280.png'),
  join(artifactsDir, 'v27-compare-theirs-vs-ours-url-1280.png'),
  ['designed-to-scale (ref)', 'ours · url-shortener 3D'],
);
await sideBySide(
  '/opt/cursor/artifacts/iso-compare/dts-sharding-diagram-crop-2x.png',
  join(artifactsDir, 'v27-enterprise-rag-en-1280.png'),
  join(artifactsDir, 'v27-compare-theirs-vs-ours-rag-1280.png'),
  ['designed-to-scale (ref)', 'ours · enterprise-rag 3D'],
);
await sideBySide(
  '/opt/cursor/artifacts/iso-compare/dts-lb-step4-390.png',
  join(artifactsDir, 'v27-url-shortener-en-390.png'),
  join(artifactsDir, 'v27-compare-theirs-vs-ours-url-390.png'),
  ['designed-to-scale 390', 'ours 390'],
);

console.log('v27 screenshots done');
