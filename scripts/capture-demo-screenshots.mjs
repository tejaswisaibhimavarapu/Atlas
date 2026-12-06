/**
 * Screenshot helper starter. It captures a real running application only.
 * Run after dependencies and Playwright browser are installed and the app is up.
 * Set ATLAS_URL (defaults to localhost:5173). This script does not log in or
 * fabricate screens; take screenshots after completing the demo workflow manually.
 */
import { chromium } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
const baseURL = process.env.ATLAS_URL || 'http://localhost:5173';
const outDir = path.resolve('assets/screenshots');
fs.mkdirSync(outDir, { recursive: true });
const browser = await chromium.launch({ headless: false });
const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 });
await page.goto(baseURL, { waitUntil: 'domcontentloaded' });
console.log('Complete the demo login and dataset upload in this browser.');
console.log('Then use the browser UI and save screenshots to assets/screenshots per docs/SCREENSHOT_GUIDE.md.');
await page.pause();
await browser.close();
