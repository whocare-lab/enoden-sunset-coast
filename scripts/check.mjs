// 自我驗收截圖：node scripts/check.mjs <stage> "<name>|<query>" ...
// 每個項目分別以 iPhone（390×844 @2x）與 1080×1920 截圖，存到 checks/
import fs from 'node:fs';
import path from 'node:path';
import { serve, launch, routeThree, ROOT } from './lib.mjs';

const [stage, ...items] = process.argv.slice(2);
const outDir = path.join(ROOT, 'checks', stage);
fs.mkdirSync(outDir, { recursive: true });
const { srv, url } = await serve();
const browser = await launch();
const sizes = [
  { tag: 'iphone', viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 },
  { tag: '1080x1920', viewport: { width: 1080, height: 1920 }, deviceScaleFactor: 1 },
];
const report = [];
for (const sz of sizes) {
  const ctx = await browser.newContext({ viewport: sz.viewport, deviceScaleFactor: sz.deviceScaleFactor });
  const page = await ctx.newPage();
  page.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') console.log(`[${sz.tag}] ${m.type()}: ${m.text()}`); });
  page.on('pageerror', (e) => console.log(`[${sz.tag}] pageerror: ${e.message}`));
  await routeThree(page);
  for (const it of items) {
    const [name, q] = it.split('|');
    const reels = q.includes('reels=1');
    await page.goto(url + 'index.html?' + q + (reels ? '' : '&clean=1'), { waitUntil: 'load' });
    await page.waitForFunction(() => window.__ready === true, null, { timeout: 120000 });
    const info = await page.evaluate(() => (window.__enoden?.debugInfo ? window.__enoden.debugInfo() : {}));
    const f = path.join(outDir, `${name}_${sz.tag}.jpg`);
    await page.screenshot({ path: f, type: 'jpeg', quality: 88 });
    report.push({ name, size: sz.tag, file: path.relative(ROOT, f), ...info });
    console.log('saved', path.relative(ROOT, f), JSON.stringify(info));
  }
  await ctx.close();
}
fs.writeFileSync(path.join(outDir, 'report.json'), JSON.stringify(report, null, 2));
await browser.close(); srv.close();
