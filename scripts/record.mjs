// 24 秒錄影：用 Playwright 開啟 ?reels=1，t = 0 … 24 秒逐格 window.seek(t) 截圖，交給 ffmpeg 合成 MP4。
// 用法：node scripts/record.mjs            （輸出 output/enoden-24s.mp4）
// 需求：Node 18+、Playwright（含 Chromium）、ffmpeg（含 libx264）。
// 若執行環境連不到 jsDelivr，可設定 THREE_LOCAL=/path/to/node_modules/three 讓 three.js 改由本機提供。
import fs from 'node:fs';
import path from 'node:path';
import { spawn, spawnSync } from 'node:child_process';
import { serve, launch, routeThree, ROOT } from './lib.mjs';

const FPS = 30, DURATION = 24, W = 1080, H = 1920;
const out = path.join(ROOT, 'output', 'enoden-24s.mp4');
fs.mkdirSync(path.dirname(out), { recursive: true });

if (spawnSync('ffmpeg', ['-version']).error) {
  console.error('找不到 ffmpeg。請先安裝（macOS: brew install ffmpeg；Ubuntu: sudo apt install ffmpeg）後再執行。');
  process.exit(1);
}

const { srv, url } = await serve();
let browser;
try { browser = await launch(); } catch (e) {
  console.error('無法啟動 Playwright Chromium。請先執行：npm i -D playwright && npx playwright install chromium\n', e.message);
  process.exit(1);
}
const page = await browser.newPage({ viewport: { width: W, height: H }, deviceScaleFactor: 1 });
page.on('pageerror', (e) => console.error('pageerror:', e.message));
await routeThree(page);
await page.goto(url + 'index.html?reels=1', { waitUntil: 'load' });
await page.waitForFunction(() => window.__ready === true && typeof window.seek === 'function', null, { timeout: 120000 });

// 先離線合成 24 秒音軌（警鈴、行駛節奏、海浪；與畫面同一個時間軸）
const audio = await page.evaluate((d) => window.__reelsAudioWav(d), DURATION);
const wavPath = path.join(path.dirname(out), 'enoden-24s.wav');
fs.writeFileSync(wavPath, Buffer.from(audio.b64, 'base64'));
console.log('音軌完成：警鈴', audio.counts.bells, '聲、軌道接縫', audio.counts.clacks, '聲');

const ff = spawn('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'image2pipe', '-framerate', String(FPS), '-c:v', 'png', '-i', '-',
  '-i', wavPath, '-map', '0:v', '-map', '1:a', '-c:a', 'aac', '-b:a', '192k', '-shortest',
  '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '18', '-pix_fmt', 'yuv420p', '-r', String(FPS), '-movflags', '+faststart', out], { stdio: ['pipe', 'inherit', 'inherit'] });

const N = FPS * DURATION;
const t0 = performance.now();
for (let i = 0; i < N; i++) {
  await page.evaluate((t) => window.seek(t), i / FPS);
  const png = await page.screenshot({ type: 'png', clip: { x: 0, y: 0, width: W, height: H } });
  if (!ff.stdin.write(png)) await new Promise((r) => ff.stdin.once('drain', r));
  if (i % 30 === 0) console.log(`frame ${i}/${N}  (${((performance.now() - t0) / 1000).toFixed(0)} s)`);
}
ff.stdin.end();
await new Promise((r) => ff.on('close', r));
await browser.close(); srv.close();
console.log('完成：', path.relative(process.cwd(), out));
