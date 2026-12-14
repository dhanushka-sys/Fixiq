import puppeteer from 'puppeteer-core';
import path from 'path';

const SCREENSHOT_DIR = 'C:\\Users\\Dhanushka Maduranga\\.gemini\\antigravity-ide\\brain\\0bc24ad0-b726-4f5e-bff3-6e849cfd3046\\demo_shots';

async function run() {
  const browser = await puppeteer.launch({
    executablePath: 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
    headless: 'new',
    args: ['--no-sandbox', '--disable-setuid-sandbox', '--window-size=1280,850'],
    defaultViewport: { width: 1280, height: 850 }
  });

  const page = await browser.newPage();
  await page.goto('http://localhost:3000/repairs', { waitUntil: 'networkidle2' });
  await new Promise(r => setTimeout(r, 600));

  // Open modal
  const aiButton = await page.waitForSelector('button ::-p-text(AI Note Intake)');
  await aiButton.click();
  await new Promise(r => setTimeout(r, 600));

  // Type user's exact phrase
  const textarea = await page.waitForSelector('textarea');
  await textarea.click();
  const noteText = 'Lenovo LOQ 15IRX9 has speaker isuue left speaker donest hear';
  await textarea.type(noteText, { delay: 10 });
  await new Promise(r => setTimeout(r, 400));

  // Extract
  const extractButton = await page.waitForSelector('button ::-p-text(Extract Diagnostics)');
  await extractButton.click();

  // Wait for extraction
  await page.waitForSelector('::-p-text(Extraction Completed)', { timeout: 10000 });
  await new Promise(r => setTimeout(r, 800));
  await page.screenshot({ path: path.join(SCREENSHOT_DIR, '08_loq_fixed_extraction.png') });

  // Click Apply / Open bench
  const applyButton = await page.waitForSelector('button ::-p-text(Create Ticket & Open Bench)');
  await applyButton.click();

  await page.waitForSelector('::-p-text(Diagnostic Workbench)', { timeout: 10000 });
  await new Promise(r => setTimeout(r, 1200));
  await page.screenshot({ path: path.join(SCREENSHOT_DIR, '09_loq_workbench_view.png') });

  // Click Confirm & Log Fix
  const confirmButton = await page.waitForSelector('button ::-p-text(Confirm & Log Fix)');
  await confirmButton.click();

  await page.waitForSelector('::-p-text(CONFIRMED ROOT CAUSE)', { timeout: 5000 });
  await new Promise(r => setTimeout(r, 800));
  await page.screenshot({ path: path.join(SCREENSHOT_DIR, '10_loq_confirmed_fix.png') });
  console.log('Saved 10_loq_confirmed_fix.png');

  await browser.close();
}

run().catch(err => {
  console.error('Error running test:', err);
  process.exit(1);
});
