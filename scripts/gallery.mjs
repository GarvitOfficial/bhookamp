import { chromium } from 'playwright';
const out = process.argv[2] || 'docs/screenshots';
const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox', '--disable-dev-shm-usage', '--allow-file-access-from-files'] });
const page = await browser.newPage({ viewport: { width: 1500, height: 1000 }, deviceScaleFactor: 2 });
const errors = [];
page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
page.on('pageerror', (e) => errors.push('PAGEERROR ' + e.message));
await page.goto('file:///workspace/bhookamp/dist/index.html', { waitUntil: 'networkidle' });
await page.waitForTimeout(6000);
await page.getByTestId('timeline').fill('26');
await page.waitForTimeout(700);
await page.screenshot({ path: `${out}/01-wavefield-alluvium.png` });

// basin preset
await page.locator('.preset').nth(1).click();
await page.waitForTimeout(9000);
await page.getByTestId('timeline').fill('40');
await page.waitForTimeout(700);
await page.screenshot({ path: `${out}/02-wavefield-basin.png` });

// back to alluvium, response tab
await page.locator('.preset').nth(0).click();
await page.waitForTimeout(2500);
await page.locator('.tab').nth(1).click();
await page.waitForTimeout(2500);
await page.screenshot({ path: `${out}/03-site-response.png` });

await page.locator('.tab').nth(2).click();
await page.waitForTimeout(6000);
await page.screenshot({ path: `${out}/04-building-risk.png` });

await page.locator('.tab').nth(3).click();
await page.waitForTimeout(9000);
await page.screenshot({ path: `${out}/05-verification.png` });

console.log('ERRORS', JSON.stringify(errors.slice(0, 5)));
await browser.close();
