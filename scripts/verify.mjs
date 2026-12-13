import { chromium } from 'playwright';
import { mkdir } from 'node:fs/promises';

const outDir = process.env.SHOT_DIR || '/opt/cursor/artifacts';
await mkdir(outDir, { recursive: true });

const errors = [];
const browser = await chromium.launch({
  executablePath: '/usr/bin/google-chrome-stable',
  headless: true,
  args: [
    '--use-gl=angle',
    '--use-angle=swiftshader',
    '--enable-unsafe-swiftshader',
    '--ignore-gpu-blocklist',
    '--disable-gpu-sandbox',
  ],
});
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
page.on('pageerror', (err) => errors.push(`pageerror: ${err.message}`));
page.on('console', (msg) => {
  if (msg.type() === 'error') errors.push(`console: ${msg.text()}`);
});

await page.goto('http://127.0.0.1:4173/', { waitUntil: 'networkidle' });
await page.waitForFunction(() => window.__MONTE__ && window.__MONTE__.ready);
await page.waitForTimeout(400);
await page.screenshot({ path: `${outDir}/title-screen.png` });

const titleText = await page.textContent('h1');
await page.click('#btn-play');
await page.waitForFunction(() => window.__MONTE__.mode === 'play');
await page.waitForTimeout(600);
await page.screenshot({ path: `${outDir}/gameplay-spawn.png` });

const state = await page.evaluate(() => window.__MONTE__.state());
const pixels = await page.evaluate(() => {
  const c = document.querySelector('#view');
  const gl = c.getContext('webgl2') || c.getContext('webgl');
  const w = c.width;
  const h = c.height;
  const pix = new Uint8Array(4);
  let varied = 0;
  let prev = '';
  const samples = [];
  for (let y = 20; y < h; y += 48) {
    for (let x = 20; x < w; x += 64) {
      gl.readPixels(x, y, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, pix);
      const key = `${pix[0]},${pix[1]},${pix[2]}`;
      samples.push(key);
      if (prev && key !== prev) varied += 1;
      prev = key;
    }
  }
  const hud = {
    health: document.querySelector('#health-label')?.textContent,
    ammo: document.querySelector('#ammo-count')?.textContent,
    weapon: document.querySelector('#ammo-name')?.textContent,
    objective: document.querySelector('#objective')?.textContent,
  };
  return { varied, w, h, hud, sampleCount: samples.length };
});

await page.evaluate(() => window.__MONTE__.hold('KeyW', true));
await page.waitForTimeout(500);
await page.evaluate(() => window.__MONTE__.hold('KeyW', false));
const moved = await page.evaluate(() => window.__MONTE__.state());

await page.evaluate(() => window.__MONTE__.frameBunker());
await page.waitForTimeout(250);
await page.screenshot({ path: `${outDir}/gameplay-bunker.png` });

await page.keyboard.press('Escape');
await page.waitForTimeout(200);
const paused = await page.evaluate(() => window.__MONTE__.mode);

console.log(JSON.stringify({
  titleText,
  state,
  moved,
  paused,
  pixels,
  errors,
}, null, 2));

await browser.close();
if (errors.length) process.exit(1);
if (pixels.varied < 8) process.exit(2);
if (state.weapon !== 'garand' || state.allies < 3 || state.enemies < 8) process.exit(3);
