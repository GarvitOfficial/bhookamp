import { chromium } from 'playwright';
import fs from 'node:fs';

const OUT = '/downloads/video';
fs.mkdirSync(OUT, { recursive: true });
const browser = await chromium.launch({
  executablePath: '/usr/bin/google-chrome',
  args: ['--no-sandbox', '--disable-dev-shm-usage', '--allow-file-access-from-files'],
});
const context = await browser.newContext({
  viewport: { width: 1440, height: 900 },
  deviceScaleFactor: 1,
  recordVideo: { dir: OUT, size: { width: 1440, height: 900 } },
});
const page = await context.newPage();
const sleep = (ms) => page.waitForTimeout(ms);
const waitIdle = async (limit = 25000) => {
  const t0 = Date.now();
  while (Date.now() - t0 < limit) {
    const busy = await page.locator('text=solving 2D field').count();
    if (busy === 0) return;
    await page.waitForTimeout(250);
  }
};

await page.goto('file:///workspace/bhookamp/dist/index.html', { waitUntil: 'networkidle' });
await page.waitForTimeout(3000);
await waitIdle();

await page.evaluate(() => {
  const d = document.createElement('div');
  d.id = 'cap';
  d.style.cssText = 'position:fixed;left:50%;bottom:64px;transform:translateX(-50%);padding:9px 18px;border:1px solid rgba(255,176,58,0.45);background:rgba(8,9,12,0.92);color:#e9e7e2;font-family:"JetBrains Mono",monospace;font-size:14px;letter-spacing:0.06em;border-radius:3px;z-index:9999;opacity:0;transition:opacity 320ms ease';
  document.body.appendChild(d);
  // @ts-ignore
  window.__cap = (t) => { const el = document.getElementById('cap'); if (!el) return; el.textContent = t; el.style.opacity = t ? '1' : '0'; };
});
const cap = (t) => page.evaluate((x) => window.__cap(x), t);


await cap('Bhookamp — a seismic site-response laboratory');
await sleep(4200);
await cap('2D SH wavefield through 120 m of alluvium');
await sleep(5000);
await cap('the wavefront slows down as it enters soft soil');
await sleep(4200);
await page.getByTestId('timeline').fill('64');
await sleep(2400);
await cap('');
await page.locator('.preset').nth(1).click();
await sleep(1200);
await waitIdle();
await cap('a sedimentary basin traps and focuses the energy');
await sleep(9000);
await cap('');
await page.locator('.preset').nth(0).click();
await sleep(1200);
await waitIdle();
await page.locator('.tab').nth(1).click();
await sleep(1200);
await cap('the site transfer function: amplification vs frequency');
await sleep(5000);
await page.getByTestId('stories').fill('13');
await sleep(2600);
await cap('a 13-storey building lands on the site resonance');
await sleep(3600);
await cap('');
await page.locator('.tab').nth(2).click();
await sleep(1800);
await cap('Monte Carlo fragility: which heights exceed the drift limit');
await sleep(6500);
await cap('');
await page.locator('.tab').nth(3).click();
await sleep(1500);
await cap('verified against the exact solution: 3.9% mean error');
await sleep(5500);
await cap('');
await page.locator('.tab').nth(0).click();
await sleep(4000);

const video = page.video();
await context.close();
await browser.close();
const path = await video.path();
console.log('VIDEO', path);
