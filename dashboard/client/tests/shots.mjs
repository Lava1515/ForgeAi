// Takes full-page pictures of every dashboard page (and the pop-ups that only show something) at two sizes.
//
//   node tests/shots.mjs <output-folder> [base-url]        (base-url defaults to http://127.0.0.1:3000)
//
// It is read-only on purpose:
//   - every request that is not a GET is blocked before it leaves the browser, so nothing can be
//     started, stopped, published, scheduled, saved, renamed, deleted or sent;
//   - it only clicks things that open a view (the channel switcher, the log drawer, the mobile menu,
//     the first video card, the "Configure" gear of a channel) and closes them with Escape.
// It uses the Edge or Chrome that is already on the PC (no browser download).
import fs from 'node:fs';
import path from 'node:path';
import { chromium } from '@playwright/test';

const outDir = process.argv[2];
const base = (process.argv[3] || 'http://127.0.0.1:3000').replace(/\/$/, '');
if (!outDir) { console.error('usage: node tests/shots.mjs <output-folder> [base-url]'); process.exit(2); }
fs.mkdirSync(outDir, { recursive: true });

const PAGES = ['newvideo', 'products', 'scheduled', 'channel', 'growth', 'voices', 'speakers'];
const SIZES = [{ name: '1440', width: 1440, height: 900 }, { name: '390', width: 390, height: 844 }];
const skipped = [];
let taken = 0;

async function launch() {
  for (const channel of ['msedge', 'chrome']) {
    try { return await chromium.launch({ channel }); } catch (e) { console.warn(`could not start ${channel}: ${e.message.split('\n')[0]}`); }
  }
  throw new Error('neither Edge nor Chrome could be started');
}

async function settle(page) {
  // The page polls every 4 s and keeps an event stream open, so "network idle" may never come: wait for it, but not for long.
  await page.waitForLoadState('networkidle', { timeout: 8000 }).catch(() => {});
  await page.waitForTimeout(900);
}

async function shot(page, name) {
  await page.screenshot({ path: path.join(outDir, `${name}.png`), fullPage: true });
  taken += 1;
  console.log('saved', name);
}

// Try to open something by clicking; if it is not there, say so and go on.
async function tryOpen(page, label, locator, name, closeKey = 'Escape') {
  try {
    const target = locator.first();
    await target.waitFor({ state: 'visible', timeout: 4000 });
    await target.click({ timeout: 4000 });
    await page.waitForTimeout(600);
    await shot(page, name);
    await page.keyboard.press(closeKey);
    await page.waitForTimeout(300);
    // The channel switcher and the mobile menu do not close on Escape: load the page again so the next view starts clean.
    await page.reload({ waitUntil: 'networkidle', timeout: 8000 }).catch(() => {}); // the log stream keeps the network busy: do not wait long
    await page.waitForTimeout(300);
    return true;
  } catch (e) {
    skipped.push(`${name}: ${label} (${e.message.split('\n')[0]})`);
    console.warn('skipped', name, '-', label);
    return false;
  }
}

const browser = await launch();
try {
  for (const size of SIZES) {
    const context = await browser.newContext({ viewport: { width: size.width, height: size.height }, reducedMotion: 'reduce' });
    // Safety net: nothing but GET (and HEAD/OPTIONS) leaves the browser.
    await context.route('**/*', (route) => {
      const method = route.request().method();
      return method === 'GET' || method === 'HEAD' || method === 'OPTIONS' ? route.continue() : route.abort();
    });
    const page = await context.newPage();
    page.on('dialog', (d) => d.dismiss().catch(() => {}));
    const mobile = size.width < 768;

    for (const id of PAGES) {
      await page.goto(`${base}/?shot=${size.name}-${id}#/${id}`, { waitUntil: 'domcontentloaded' });
      await settle(page);
      await shot(page, `${id}-${size.name}`);

      if (id === 'newvideo') {
        const switcher = page.locator('[data-cy="channel-switcher"]:visible');
        await tryOpen(page, 'channel switcher', switcher, `channel-switcher-${size.name}`);
        if (mobile) await tryOpen(page, 'mobile menu', page.locator('.mobile-menu-button:visible'), `mobile-menu-${size.name}`);
        await tryOpen(page, 'log drawer', page.locator('button[aria-label^="Logs"]:visible'), `log-drawer-${size.name}`);
      }
      if (id === 'products') {
        // First video card -> its detail dialog. Click the title text only (never the delete, flag or copy buttons).
        await tryOpen(page, 'first video detail', page.locator('[data-cy="product-title"]:visible'), `video-detail-${size.name}`);
      }
      if (id === 'channel') {
        // The channel form: open the switcher, then the "Configure ..." gear of the first channel. Closed with Escape, never saved.
        try {
          await page.locator('[data-cy="channel-switcher"]:visible').first().click({ timeout: 4000 });
          await page.waitForTimeout(400);
          await page.locator('button[aria-label^="Configure "]:visible').first().click({ timeout: 4000 });
          await page.waitForTimeout(800);
          await shot(page, `channel-form-${size.name}`);
          await page.keyboard.press('Escape');
          await page.waitForTimeout(300);
        } catch (e) {
          skipped.push(`channel-form-${size.name}: ${e.message.split('\n')[0]}`);
          console.warn('skipped channel form');
        }
      }
    }
    await context.close();
  }
} finally {
  await browser.close();
}
console.log(`\n${taken} pictures in ${outDir}`);
if (skipped.length) console.log(`could not open:\n - ${skipped.join('\n - ')}`);
