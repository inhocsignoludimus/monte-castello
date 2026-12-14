import { chromium } from 'playwright';
import { mkdir } from 'node:fs/promises';

const outDir = process.env.SHOT_DIR || '/opt/cursor/artifacts';
await mkdir(outDir, { recursive: true });
const errors = [];
const browser = await chromium.launch({
  executablePath: '/usr/bin/google-chrome-stable',
  headless: true,
  args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'],
});
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
page.on('pageerror', (err) => errors.push(`pageerror: ${err.message}`));
page.on('console', (msg) => {
  if (msg.type() === 'error') errors.push(`console: ${msg.text()}`);
});
await page.goto('http://127.0.0.1:4173/', { waitUntil: 'networkidle' });
await page.waitForFunction(() => window.__MONTE__ && window.__MONTE__.ready, null, { timeout: 20000 });
await page.waitForTimeout(300);
await page.screenshot({ path: `${outDir}/title-screen.png` });
await page.click('#btn-play');
await page.waitForFunction(() => window.__MONTE__.mode === 'play');
await page.waitForTimeout(500);
await page.screenshot({ path: `${outDir}/gameplay-spawn.png` });
await page.evaluate(() => window.__MONTE__.frameAt('combat'));
await page.waitForTimeout(400);
await page.screenshot({ path: `${outDir}/gameplay-combat.png` });
await page.evaluate(() => window.__MONTE__.frameAt('bunker'));
await page.waitForTimeout(400);
await page.screenshot({ path: `${outDir}/gameplay-bunker.png` });
await page.evaluate(() => window.__MONTE__.frameAt('victory'));
await page.waitForTimeout(300);
await page.screenshot({ path: `${outDir}/gameplay-victory.png` });
const state = await page.evaluate(() => window.__MONTE__.state());
console.log(JSON.stringify({ state, errors }, null, 2));
await browser.close();
if (errors.length) process.exit(1);
