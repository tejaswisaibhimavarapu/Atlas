import { chromium } from '@playwright/test';
import readline from 'node:readline/promises';
import { stdin, stdout } from 'node:process';

const rl = readline.createInterface({ input: stdin, output: stdout });
const baseURL = process.env.ATLAS_URL || 'http://localhost:5173';
const out = 'assets/screenshots';
const browser = await chromium.launch({ headless: false });
const page = await browser.newPage({ viewport: { width: 1440, height: 1000 }, deviceScaleFactor: 1 });
try {
  await page.goto(baseURL, { waitUntil: 'domcontentloaded' });
  console.log('\nAtlas screenshot capture helper');
  console.log('Use the opened browser to register/login, load the synthetic demo dataset and navigate to the target screen.');
  await rl.question('\nWhen the main overview is ready, press Enter here to capture 01-overview.png...');
  await page.screenshot({ path: `${out}/01-overview.png`, fullPage: true });
  await rl.question('Navigate to data-quality/profile view. Press Enter to capture 02-data-quality.png...');
  await page.screenshot({ path: `${out}/02-data-quality.png`, fullPage: true });
  await rl.question('Navigate to scenario planner / charts view. Press Enter to capture 03-analysis.png...');
  await page.screenshot({ path: `${out}/03-analysis.png`, fullPage: true });
  console.log(`\nCaptured screenshots in ${out}. Review and redact any personal data before publishing.`);
} finally { await browser.close(); rl.close(); }
