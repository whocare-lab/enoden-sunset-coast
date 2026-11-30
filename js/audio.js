// Web Audio 合成：平交道警鈴、列車行駛節奏、海浪。不使用任何音檔。
// 頻率都落在手機喇叭能發聲的範圍（約 400 Hz 以上）；同一組合成函式也用來離線產生錄影的音軌。
import { mulberry32, SEED, clamp, mod } from './util.js';

export function makeNoise(ctx) {
  const rnd = mulberry32(SEED + 99);
  const buf = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
  const d = buf.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = rnd() * 2 - 1;
  return buf;
}

// 平交道「噹」：明亮的方波＋泛音，短促衰減
export function bell(ctx, dest, t, gain) {
  for (const [f, a] of [[760, 1], [1140, 0.5], [1520, 0.25], [2280, 0.12]]) {
    const o = ctx.createOscillator(); o.type = 'square'; o.frequency.value = f;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(0.09 * a * gain, t + 0.004);
    g.gain.exponentialRampToValueAtTime(0.0008, t + 0.36);
    o.connect(g).connect(dest); o.start(t); o.stop(t + 0.4);
  }
}

// 軌道接縫「喀」：中高頻的噪音脈衝＋金屬感短音
export function clack(ctx, dest, noise, t, gain) {
  const s = ctx.createBufferSource(); s.buffer = noise;
  const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 1100; bp.Q.value = 0.9;
  const g = ctx.createGain();
  g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.4 * gain, t + 0.003); g.gain.exponentialRampToValueAtTime(0.001, t + 0.09);
  s.connect(bp).connect(g).connect(dest); s.start(t, (t * 7.3) % 1.5, 0.12);
  const o = ctx.createOscillator(); o.type = 'triangle'; o.frequency.value = 520;
  const g2 = ctx.createGain();
  g2.gain.setValueAtTime(0, t); g2.gain.linearRampToValueAtTime(0.12 * gain, t + 0.002); g2.gain.exponentialRampToValueAtTime(0.001, t + 0.07);
  o.connect(g2).connect(dest); o.start(t); o.stop(t + 0.08);
}

// 海浪：帶通噪音，音量隨浪週期起伏（回傳 gain 節點）
export function seaChain(ctx, dest, noise) {
  const src = ctx.createBufferSource(); src.buffer = noise; src.loop = true;
  const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 2200;
  const hp = ctx.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 250;
  const g = ctx.createGain(); g.gain.value = 0;
  src.connect(hp).connect(lp).connect(g).connect(dest); src.start();
  return g;
}
export const seaLevel = (t, mode) => (mode === 'window' ? 0.5 : 1) * (0.06 + 0.09 * Math.pow(0.5 + 0.5 * Math.sin((t / 9) * Math.PI * 2), 2));

// ---------------- 背景音樂（程式合成，24 秒一循環：80 BPM、8 小節、D 大調） ----------------
const BEAT = 0.75, LOOP = 24;
export const MUSIC_LEVEL = 2.6; // 背景音樂比警鈴、海浪大聲
const mf = (m) => 440 * Math.pow(2, (m - 69) / 12);
// 每 2 小節（6 秒）一個和弦：Dmaj7 → Bm7 → Gmaj7 → A(add9)
const CHORDS = [
  { bass: 38, pad: [50, 54, 57, 61], arp: [62, 66, 69, 73, 74] },
  { bass: 35, pad: [47, 50, 54, 57], arp: [59, 62, 66, 69, 71] },
  { bass: 31, pad: [43, 47, 50, 54], arp: [62, 67, 71, 74, 78] },
  { bass: 33, pad: [45, 49, 52, 59], arp: [61, 64, 69, 71, 73] },
];
const ARP = [0, 2, 1, 3, 2, 4, 3, 1];
// 回傳音樂時間 [a, b) 內開始的音符（決定性）
export function musicNotes(a, b) {
  const out = [];
  for (let k = Math.floor(a / LOOP); k * LOOP < b; k++) {
    const base = k * LOOP;
    CHORDS.forEach((c, i) => {
      const t0 = base + i * 6;
      if (t0 >= a && t0 < b) {
        out.push({ t: t0, type: 'bass', m: c.bass, dur: 5.8 });
        c.pad.forEach((m) => out.push({ t: t0, type: 'pad', m, dur: 6.6 }));
      }
      for (let j = 0; j < 16; j++) { // 八分音符琶音
        const t = t0 + j * BEAT / 2;
        if (t >= a && t < b && (j % 4 !== 3)) out.push({ t, type: 'arp', m: c.arp[ARP[j % 8]], dur: 1.2, acc: j % 4 === 0 ? 1 : 0.65 });
      }
    });
  }
  return out;
}
export function makeReverb(ctx) {
  const len = Math.floor(ctx.sampleRate * 2.6), rnd = mulberry32(SEED + 5);
  const ir = ctx.createBuffer(2, len, ctx.sampleRate);
  for (let ch = 0; ch < 2; ch++) { const d = ir.getChannelData(ch); for (let i = 0; i < len; i++) d[i] = (rnd() * 2 - 1) * Math.pow(1 - i / len, 3); }
  const cv = ctx.createConvolver(); cv.buffer = ir; return cv;
}
// 把一個音符排進 ctx（at = ctx 時間）
export function playNote(ctx, dry, wet, n, at) {
  const f = mf(n.m);
  if (n.type === 'pad') {
    for (const det of [-5, 5]) {
      const o = ctx.createOscillator(); o.type = 'triangle'; o.frequency.value = f; o.detune.value = det;
      const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 1400;
      const g = ctx.createGain(); g.gain.setValueAtTime(0, at); g.gain.linearRampToValueAtTime(0.018, at + 1.6); g.gain.setValueAtTime(0.018, at + n.dur - 1.6); g.gain.linearRampToValueAtTime(0, at + n.dur);
      o.connect(lp).connect(g); g.connect(dry); g.connect(wet); o.start(at); o.stop(at + n.dur + 0.05);
    }
  } else if (n.type === 'bass') {
    const o = ctx.createOscillator(); o.type = 'sine'; o.frequency.value = f * 2; // 高一個八度，手機喇叭聽得到
    const g = ctx.createGain(); g.gain.setValueAtTime(0, at); g.gain.linearRampToValueAtTime(0.05, at + 0.08); g.gain.exponentialRampToValueAtTime(0.012, at + n.dur * 0.8); g.gain.linearRampToValueAtTime(0, at + n.dur);
    o.connect(g).connect(dry); o.start(at); o.stop(at + n.dur + 0.05);
  } else {
    const o = ctx.createOscillator(); o.type = 'sine'; o.frequency.value = f;
    const o2 = ctx.createOscillator(); o2.type = 'sine'; o2.frequency.value = f * 2;
    const g = ctx.createGain(); g.gain.setValueAtTime(0, at); g.gain.linearRampToValueAtTime(0.045 * n.acc, at + 0.01); g.gain.exponentialRampToValueAtTime(0.0008, at + n.dur);
    const g2 = ctx.createGain(); g2.gain.value = 0.25;
    o.connect(g); o2.connect(g2).connect(g); g.connect(dry); g.connect(wet);
    o.start(at); o2.start(at); o.stop(at + n.dur + 0.05); o2.stop(at + n.dur + 0.05);
  }
}
function musicBus(ctx, dest) {
  const dry = ctx.createGain(); dry.gain.value = 1;
  const wet = ctx.createGain(); wet.gain.value = 0.35;
  const rv = makeReverb(ctx);
  wet.connect(rv).connect(dest); dry.connect(dest);
  return { dry, wet };
}

// 車輪軸位置（距車頭）
// 警鈴音量：依鏡頭與距離；月台視角只留遠處的小聲，警報結束前漸弱
export const bellGain = (mode, dist, fadeOut) => (mode === 'platform' ? 0.1 : clamp(30 / Math.max(dist, 6), 0.15, 1)) * (0.25 + 0.75 * fadeOut);

export const AXLES = [0.9, 2.9, 9.7, 11.7, 13.8, 15.8, 22.6, 24.6];
export const JOINT = 25;

// 無聲的 WAV（程式產生），用來讓 iOS 在靜音開關打開時仍以「播放」類別輸出聲音
function silentWavURL() {
  const n = 4410, b = new ArrayBuffer(44 + n * 2), v = new DataView(b);
  const w = (o, s) => [...s].forEach((c, i) => v.setUint8(o + i, c.charCodeAt(0)));
  w(0, 'RIFF'); v.setUint32(4, 36 + n * 2, true); w(8, 'WAVEfmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
  v.setUint32(24, 44100, true); v.setUint32(28, 88200, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true); w(36, 'data'); v.setUint32(40, n * 2, true);
  return URL.createObjectURL(new Blob([b], { type: 'audio/wav' }));
}

export class Sound {
  constructor() { this.ctx = null; this.on = false; this.lastBell = -1; this.axleIdx = null; }
  start() {
    try { if (navigator.audioSession) navigator.audioSession.type = 'playback'; } catch (e) { /* 舊版 Safari 沒有 */ }
    if (!this.unlock) {
      this.unlock = new Audio(silentWavURL());
      this.unlock.loop = true; this.unlock.setAttribute('playsinline', '');
    }
    this.unlock.play().catch(() => {});
    if (!this.ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      const ctx = (this.ctx = new AC());
      this.master = ctx.createGain(); this.master.gain.value = 1.6;
      const comp = ctx.createDynamicsCompressor(); comp.threshold.value = -12; comp.ratio.value = 3;
      this.master.connect(comp).connect(ctx.destination);
      this.analyser = ctx.createAnalyser(); this.analyser.fftSize = 2048; comp.connect(this.analyser);
      this.noise = makeNoise(ctx);
      this.seaGain = seaChain(ctx, this.master, this.noise);
      this.musicGain = ctx.createGain(); this.musicGain.gain.value = MUSIC_LEVEL; this.musicGain.connect(this.master);
      this.music = musicBus(ctx, this.musicGain);
      this.musicT0 = ctx.currentTime + 0.3; this.musicUntil = 0;
      // 馬達聲：電車特有的「嗡」聲，用中頻
      this.motor = ctx.createOscillator(); this.motor.type = 'sawtooth'; this.motor.frequency.value = 300;
      const mbp = ctx.createBiquadFilter(); mbp.type = 'bandpass'; mbp.frequency.value = 700; mbp.Q.value = 1.5;
      this.motorGain = ctx.createGain(); this.motorGain.gain.value = 0;
      this.motor.connect(mbp).connect(this.motorGain).connect(this.master); this.motor.start();
    }
    this.ctx.resume();
    this.master.gain.setTargetAtTime(1.6, this.ctx.currentTime, 0.05);
    this.on = true;
    bell(this.ctx, this.master, this.ctx.currentTime + 0.05, 0.6); // 開啟時響一聲，確認有聲音
  }
  stop() {
    if (!this.ctx) return;
    this.on = false;
    this.master.gain.setTargetAtTime(0, this.ctx.currentTime, 0.05);
    if (this.unlock) this.unlock.pause();
  }
  level() { // 目前輸出音量（RMS），供測試
    if (!this.analyser) return 0;
    const a = new Float32Array(this.analyser.fftSize); this.analyser.getFloatTimeDomainData(a);
    return Math.sqrt(a.reduce((s, x) => s + x * x, 0) / a.length);
  }

  // 每格呼叫：依畫面狀態觸發聲音（聲音不影響畫面）
  update({ t, camPos, crossingPos, crossingState, train, speed, mode }) {
    if (!this.on || !this.ctx) return;
    if (this.ctx.state !== 'running') this.ctx.resume();
    const now = this.ctx.currentTime;
    this.seaGain.gain.setTargetAtTime(mode === 'window' ? seaLevel(t, '') : 0, now, 0.6); // 海浪只在車窗視角
    // 背景音樂：提前 2 秒排程下一段
    const mt = now - this.musicT0;
    if (mt + 2 > this.musicUntil) {
      const a = Math.max(this.musicUntil, mt), b = mt + 4;
      for (const n of musicNotes(a, b)) playNote(this.ctx, this.music.dry, this.music.wet, n, this.musicT0 + n.t);
      this.musicUntil = b;
    }
    if (crossingState.warn) {
      const k = Math.floor(t / 0.42);
      if (k !== this.lastBell) { this.lastBell = k; this.bell(bellGain(mode, camPos.distanceTo(crossingPos), crossingState.fadeOut)); }
    }
    const near = mode === 'window' ? 1 : clamp(45 / Math.max(camPos.distanceTo(train.poses[0].pos), 6), 0.1, 1);
    this.motor.frequency.setTargetAtTime(250 + speed * 30, now, 0.15);
    this.motorGain.gain.setTargetAtTime(train.hidden ? 0 : clamp(speed / 12, 0, 1) * 0.05 * near, now, 0.2);
    const idx = AXLES.map((o) => Math.floor((train.sF - o) / JOINT));
    if (this.axleIdx && !train.hidden && speed > 0.5) idx.forEach((v, i) => { if (v !== this.axleIdx[i]) clack(this.ctx, this.master, this.noise, now, near * clamp(speed / 10, 0.25, 1)); });
    this.axleIdx = idx;
  }
  bell(g) { bell(this.ctx, this.master, this.ctx.currentTime, g); }
}

// 錄影用：以 OfflineAudioContext 依事件表離線算出 24 秒音軌（決定性）
export async function renderOffline(events, duration, sampleRate = 48000, only = '') {
  const ctx = new OfflineAudioContext(2, Math.ceil(duration * sampleRate), sampleRate);
  const master = ctx.createGain(); master.gain.value = 1.6;
  const comp = ctx.createDynamicsCompressor(); comp.threshold.value = -12; comp.ratio.value = 3;
  master.connect(comp).connect(ctx.destination);
  const noise = makeNoise(ctx);
  const sea = seaChain(ctx, master, noise);
  for (const e of events.sea) sea.gain.setValueAtTime(only === 'music' ? 0 : e.g, e.t);
  const motor = ctx.createOscillator(); motor.type = 'sawtooth';
  const mbp = ctx.createBiquadFilter(); mbp.type = 'bandpass'; mbp.frequency.value = 700; mbp.Q.value = 1.5;
  const mg = ctx.createGain(); mg.gain.value = 0;
  motor.connect(mbp).connect(mg).connect(master); motor.start();
  for (const e of events.motor) { motor.frequency.setValueAtTime(e.f, e.t); mg.gain.setValueAtTime(only === 'music' ? 0 : e.g, e.t); }
  const mg2 = ctx.createGain(); mg2.connect(master);
  const ML = only === 'sfx' ? 0 : MUSIC_LEVEL;
  mg2.gain.setValueAtTime(0, 0); mg2.gain.linearRampToValueAtTime(ML, 0.8); mg2.gain.setValueAtTime(ML, duration - 1.2); mg2.gain.linearRampToValueAtTime(0, duration);
  const bus = musicBus(ctx, mg2);
  for (const n of musicNotes(0, duration)) playNote(ctx, bus.dry, bus.wet, n, n.t);
  if (only !== 'music') {
    for (const e of events.bells) bell(ctx, master, e.t, e.g);
    for (const e of events.clacks) clack(ctx, master, noise, e.t, e.g);
  }
  const buf = await ctx.startRendering();
  return [buf.getChannelData(0), buf.getChannelData(1)];
}
