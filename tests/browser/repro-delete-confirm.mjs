import { createRequire } from 'node:module';
const require = createRequire('/downloads/Elomara/package.json');
const puppeteer = require('puppeteer-core');

const browser = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new', args: ['--no-sandbox','--disable-dev-shm-usage','--lang=ar-EG'] });
const page = await browser.newPage();
await page.setViewport({ width: 390, height: 844, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
const errors = [];
page.on('pageerror', e => errors.push(String(e.message).slice(0, 120)));
await page.evaluateOnNewDocument(() => { const o = window.setTimeout; window.setTimeout = function (f, d, ...a) { return o(f, d > 3000 ? 60 : d, ...a); }; });
await page.goto('http://127.0.0.1:5199/?scenario=platform-admin&tab=more', { waitUntil: 'domcontentloaded' });
await new Promise(r => setTimeout(r, 2500));

const click = (t) => page.evaluate(text => {
  const el = [...document.querySelectorAll('button')].find(b => b.innerText.replace(/\s+/g, ' ').trim() === text);
  if (el) { el.click(); return true; }
  const loose = [...document.querySelectorAll('button')].find(b => b.innerText.includes(text));
  if (loose) { loose.click(); return true; }
  return false;
}, t);

await click('إدارة اشتراكات المنصة');
await new Promise(r => setTimeout(r, 1200));

// The user's first tap: the delete button on the first building row.
const tapped = await click('حذف العقار');
await new Promise(r => setTimeout(r, 600));

const probe = await page.evaluate(() => {
  const confirmBtn = [...document.querySelectorAll('button')].find(b => b.innerText.includes('تأكيد الحذف النهائي'));
  const dialog = document.querySelector('[role="dialog"]');
  const rect = confirmBtn?.getBoundingClientRect();
  return {
    tapWorked: true,
    confirmInDom: Boolean(confirmBtn),
    confirmRect: rect ? { top: Math.round(rect.top), bottom: Math.round(rect.bottom) } : null,
    inViewport: rect ? rect.top >= 0 && rect.bottom <= window.innerHeight : false,
    dialogPresent: Boolean(dialog),
    viewportH: window.innerHeight,
    scrollY: Math.round(window.scrollY),
    docHeight: Math.round(document.body.scrollHeight),
  };
});
await page.screenshot({ path: '/downloads/shots/60-repro-after-tap.png' });
console.log(JSON.stringify({ tapped, ...probe, errors: errors.slice(0, 3) }, null, 1));
await browser.close();
