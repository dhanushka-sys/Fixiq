import puppeteer from 'puppeteer-core';
import path from 'path';

const SCREENSHOT_DIR = 'C:\\Users\\Dhanushka Maduranga\\.gemini\\antigravity-ide\\brain\\0bc24ad0-b726-4f5e-bff3-6e849cfd3046\\demo_shots';

async function run() {
  console.log('Launching Chrome via puppeteer-core...');
  const browser = await puppeteer.launch({
    executablePath: 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
    headless: 'new',
    args: ['--no-sandbox', '--disable-setuid-sandbox', '--window-size=1280,850'],
    defaultViewport: { width: 1280, height: 850 }
  });

  const page = await browser.newPage();

  console.log('Step 1: Navigating to http://localhost:3000/repairs...');
  await page.goto('http://localhost:3000/repairs', { waitUntil: 'networkidle2' });
  await new Promise(r => setTimeout(r, 1000));
  await page.screenshot({ path: path.join(SCREENSHOT_DIR, '01_repairs_queue.png') });
  console.log('Saved 01_repairs_queue.png');

  console.log('Step 2: Clicking AI Note Intake button...');
  // Find button containing text "AI Note Intake"
  const aiButton = await page.waitForSelector('button ::-p-text(AI Note Intake)');
  await aiButton.click();
  await new Promise(r => setTimeout(r, 800));
  await page.screenshot({ path: path.join(SCREENSHOT_DIR, '02_ai_intake_modal.png') });
  console.log('Saved 02_ai_intake_modal.png');

  console.log('Step 3: Typing Lenovo note into textarea...');
  const textarea = await page.waitForSelector('textarea');
  await textarea.click();
  const noteText = 'Lenovo ThinkPad T14 Gen 2 board NM-D351 SN:PF38Z49 customer Sarah Silva reporting no sound from speakers, audio codec error in device manager.';
  await textarea.type(noteText, { delay: 10 });
  await new Promise(r => setTimeout(r, 600));
  await page.screenshot({ path: path.join(SCREENSHOT_DIR, '03_typing_note.png') });
  console.log('Saved 03_typing_note.png');

  console.log('Step 4: Clicking Extract Diagnostics...');
  const extractButton = await page.waitForSelector('button ::-p-text(Extract Diagnostics)');
  await extractButton.click();
  
  // Wait for extraction preview card
  await page.waitForSelector('::-p-text(Extraction Completed)', { timeout: 10000 });
  await new Promise(r => setTimeout(r, 1000));
  await page.screenshot({ path: path.join(SCREENSHOT_DIR, '04_analyzed_results.png') });
  console.log('Saved 04_analyzed_results.png');

  console.log('Step 5: Applying to Diagnostic Workbench...');
  const applyButton = await page.waitForSelector('button ::-p-text(Create Ticket & Open Bench)');
  await applyButton.click();

  // Wait for workbench navigation
  await page.waitForSelector('::-p-text(Diagnostic Workbench)', { timeout: 10000 });
  await new Promise(r => setTimeout(r, 1500));
  await page.screenshot({ path: path.join(SCREENSHOT_DIR, '05_workbench_loaded.png') });
  console.log('Saved 05_workbench_loaded.png');

  console.log('Step 6: Clicking Confirm & Log Fix...');
  // Find the green "Confirm & Log Fix" button
  const confirmButton = await page.waitForSelector('button ::-p-text(Confirm & Log Fix)');
  await confirmButton.click();

  // Wait for state machine notification and CONFIRMED ROOT CAUSE
  await page.waitForSelector('::-p-text(CONFIRMED ROOT CAUSE)', { timeout: 5000 });
  await new Promise(r => setTimeout(r, 1000));
  await page.screenshot({ path: path.join(SCREENSHOT_DIR, '06_confirmed_root_cause.png') });
  console.log('Saved 06_confirmed_root_cause.png');

  console.log('Step 7: Going back to Repair Jobs list...');
  await page.goto('http://localhost:3000/repairs', { waitUntil: 'networkidle2' });
  await new Promise(r => setTimeout(r, 1000));
  await page.screenshot({ path: path.join(SCREENSHOT_DIR, '07_completed_queue.png') });
  console.log('Saved 07_completed_queue.png');

  await browser.close();
  console.log('Live demo run completed successfully!');
}

run().catch(err => {
  console.error('Error running live demo:', err);
  process.exit(1);
});
