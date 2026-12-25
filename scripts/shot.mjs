import { chromium } from 'playwright';
const url = process.argv[2] || 'http://127.0.0.1:8080/';
const out = process.argv[3] || '/downloads/shots';
const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox', '--disable-dev-shm-usage', '--allow-file-access-from-files'] });
const page = await browser.newPage({ viewport: { width: 1600, height: 1000 }, deviceScaleFactor: 2 });
const errors = [];
page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
page.on('pageerror', (e) => errors.push('PAGEERROR ' + e.message));
await page.goto(url, { waitUntil: 'networkidle' });
await page.waitForTimeout(5000);
await page.getByTestId('timeline').fill('26');
await page.waitForTimeout(600);
await page.screenshot({ path: `${out}/01-field.png` });
const tabs = ['Site response', 'Building risk', 'Verification'];
const names = ['02-response', '03-risk', '04-verify'];
for (let i = 0; i < tabs.length; i++) {
  await page.locator('.tab').nth(i + 1).click();
  await page.waitForTimeout(i === 2 ? 9000 : 4500);
  await page.screenshot({ path: `${out}/${names[i]}.png` });
}
console.log('ERRORS:', JSON.stringify(errors.slice(0, 10), null, 1));
await browser.close();
