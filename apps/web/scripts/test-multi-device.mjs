import puppeteer from 'puppeteer-core';
import path from 'path';

const SCREENSHOT_DIR = 'C:\\Users\\Dhanushka Maduranga\\.gemini\\antigravity-ide\\brain\\0bc24ad0-b726-4f5e-bff3-6e849cfd3046\\demo_shots';

async function run() {
  const browser = await puppeteer.launch({
    executablePath: 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
    headless: 'new',
    args: ['--no-sandbox', '--disable-setuid-sandbox', '--window-size=1280,950'],
    defaultViewport: { width: 1280, height: 950 }
  });

  const page = await browser.newPage();
  await page.goto('http://localhost:3000/repairs', { waitUntil: 'networkidle2' });
  await new Promise(r => setTimeout(r, 800));

  // Find button by locator and click natively
  const [buttonHandle] = await page.$$('xpath///button[contains(., "AI Note Intake")]');
  if (!buttonHandle) throw new Error('Could not find AI Note Intake button');
  await buttonHandle.click();
  await new Promise(r => setTimeout(r, 600));

  await page.waitForSelector('textarea', { timeout: 5000 });
  const noteText = 'ASUS TUF Gaming F15 FX507ZC4 and HP Pavilion 15-eg3000 have heat isuue and HP Pavilion 15-eg3000 this lap have freze isuue';
  await page.type('textarea', noteText, { delay: 5 });
  await new Promise(r => setTimeout(r, 300));

  // Click Extract Diagnostics natively
  const [extractHandle] = await page.$$('xpath///button[contains(., "Extract Diagnostics")]');
  if (!extractHandle) throw new Error('Could not find Extract Diagnostics button');
  await extractHandle.click();

  await page.waitForFunction(() => document.body.innerText.includes('Multi-Device Alert'), { timeout: 15000 });
  await new Promise(r => setTimeout(r, 1200));
  await page.screenshot({ path: path.join(SCREENSHOT_DIR, '11_multi_device_warning.png') });
  console.log('Saved 11_multi_device_warning.png successfully!');

  // Switch to Device 2
  const [dev2Handle] = await page.$$('xpath///button[contains(., "Device 2")]');
  if (dev2Handle) {
    await dev2Handle.click();
    await new Promise(r => setTimeout(r, 800));
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, '12_device2_selected.png') });
    console.log('Saved 12_device2_selected.png successfully!');
  }

  await browser.close();
}

run().catch(err => {
  console.error('Error running test:', err);
  process.exit(1);
});
