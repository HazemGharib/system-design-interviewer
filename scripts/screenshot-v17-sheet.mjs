/**
 * v17 template sheet: stacking above nav, scroll to bottom with forced list.
 */
import { chromium } from 'playwright';
import { mkdirSync } from 'fs';
import { join } from 'path';

const artifactsDir = '/opt/cursor/artifacts';
mkdirSync(artifactsDir, { recursive: true });
const base = process.env.SHOT_BASE || 'http://127.0.0.1:41797/system-design-interviewer/';

async function ensureEnglish(page) {
  const toggle = page.getByRole('button', { name: /English|عربي/ }).first();
  if (!(await toggle.count())) return;
  if (/English/i.test(await toggle.innerText())) {
    await toggle.click();
    await page.waitForTimeout(250);
  }
}

async function openTemplateSheet(page) {
  await page.goto(base, { waitUntil: 'networkidle' });
  await page.waitForTimeout(400);
  await ensureEnglish(page);
  await page.locator('.scenario-picker__search').fill('Rate');
  await page.getByRole('button', { name: /Start|ابدأ/ }).first().click();
  await page.waitForTimeout(400);
  await page.locator('select').first().selectOption('architecture').catch(() => {});
  for (let i = 0; i < 12; i++) {
    if (await page.locator('.drawing-board').count()) break;
    await page.getByRole('button', { name: /Next|اللي بعده/ }).first().click().catch(() => {});
    await page.waitForTimeout(180);
  }
  await page.waitForSelector('.drawing-board', { timeout: 15000 });
  await page.locator('.drawing-board').scrollIntoViewIfNeeded();
  await page.locator('button').filter({ hasText: /template|قالب|Start from/i }).first().click();
  await page.waitForSelector('.template-picker', { timeout: 8000 });
  await page.waitForTimeout(300);
}

async function forceLongList(page) {
  await page.evaluate(() => {
    const list = document.querySelector('.template-picker__list');
    if (!list) return;
    for (let i = 0; i < 14; i++) {
      const li = document.createElement('li');
      li.innerHTML = `<button type="button" class="template-picker__item"><span class="template-picker__item-title">Extra Template ${i + 1}</span><span class="template-picker__item-desc">Forced overflow item for scroll verification</span></button>`;
      list.appendChild(li);
    }
  });
  await page.waitForTimeout(100);
}

async function probe(page, label) {
  return page.evaluate((label) => {
    const backdrop = document.querySelector('.template-picker-backdrop');
    const picker = document.querySelector('.template-picker');
    const body = document.querySelector('.template-picker__body');
    const bar = document.querySelector('.floating-bar');
    const last = [...document.querySelectorAll('.template-picker__item')].at(-1);
    const br = body.getBoundingClientRect();
    const lr = last.getBoundingClientRect();
    const barR = bar?.getBoundingClientRect();
    return {
      label,
      backdropZ: getComputedStyle(backdrop).zIndex,
      barZ: bar ? getComputedStyle(bar).zIndex : null,
      barHidden: bar ? getComputedStyle(bar).visibility === 'hidden' : null,
      sheetOpenClass: document.body.classList.contains('sheet-open'),
      bodyOverflow: document.body.style.overflow,
      canOverflow: body.scrollHeight > body.clientHeight + 1,
      scrollTop: body.scrollTop,
      maxScroll: body.scrollHeight - body.clientHeight,
      lastFullyInBody: lr.bottom <= br.bottom + 2 && lr.top >= br.top - 2,
      lastAboveBar: !barR || lr.bottom <= barR.top + 1 || getComputedStyle(bar).visibility === 'hidden',
      lastTitle: last.querySelector('.template-picker__item-title')?.textContent,
      pageY: window.scrollY,
    };
  }, label);
}

async function runViewport(vp, name) {
  const browser = await chromium.launch({ headless: true });
  const page = await (await browser.newContext({
    viewport: vp,
    isMobile: true,
    hasTouch: true,
    colorScheme: 'light',
  })).newPage();

  await openTemplateSheet(page);
  await forceLongList(page);

  const top = await probe(page, `${name}-top`);
  console.log(JSON.stringify(top));
  await page.screenshot({ path: join(artifactsDir, `v17-sheet-${name}-top.png`), fullPage: false });

  const pageY0 = await page.evaluate(() => window.scrollY);
  // CDP touch swipe up on body
  const box = await page.locator('.template-picker__body').boundingBox();
  const client = await page.context().newCDPSession(page);
  const sx = box.x + box.width / 2;
  const sy = box.y + Math.min(box.height * 0.8, box.height - 12);
  await client.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: sx, y: sy }] });
  for (let i = 1; i <= 28; i++) {
    await client.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: sx, y: sy - i * 18 }] });
    await page.waitForTimeout(10);
  }
  await client.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await page.waitForTimeout(350);

  // Also ensure we reach absolute bottom
  await page.evaluate(() => {
    const body = document.querySelector('.template-picker__body');
    body.scrollTop = body.scrollHeight;
  });
  await page.waitForTimeout(200);

  const bottom = await probe(page, `${name}-bottom`);
  bottom.pageDelta = bottom.pageY - pageY0;
  console.log(JSON.stringify(bottom));
  await page.screenshot({ path: join(artifactsDir, `v17-sheet-${name}-bottom.png`), fullPage: false });

  await browser.close();
  return { top, bottom };
}

const a = await runViewport({ width: 390, height: 844 }, '390');
const b = await runViewport({ width: 375, height: 667 }, '375');

const ok =
  a.top.canOverflow && a.bottom.lastFullyInBody && a.bottom.lastAboveBar &&
  Number(a.top.backdropZ) > Number(a.top.barZ) &&
  a.top.sheetOpenClass &&
  a.bottom.pageDelta === 0 &&
  b.top.canOverflow && b.bottom.lastFullyInBody && b.bottom.lastAboveBar &&
  b.bottom.pageDelta === 0;

console.log('PASS', ok);
if (!ok) process.exit(1);
