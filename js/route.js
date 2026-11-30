import * as THREE from 'three';
import { RAIL_Y, zc, STATIONS, CROSS_X, TRAIN_LEN, CAR_PITCH, CAR_LEN } from './config.js';
import { mod } from './util.js';

// 封閉路線：海岸段（可見）＋ 山中隧道回程（不可見）
// 列車依弧長前進；時刻表由速度曲線積分而得，因此任何時間 t 都能直接查出位置。
export class Route {
  constructor() {
    const V = (x, z) => new THREE.Vector3(x, RAIL_Y, z);
    const pts = [];
    for (let x = 650; x >= -650; x -= 25) pts.push(V(x, zc(x)));
    pts.push(V(-690, zc(-690) - 15), V(-712, -55), V(-700, -105), V(-650, -135));
    for (let x = -560; x <= 560; x += 140) pts.push(V(x, -145));
    pts.push(V(650, -135), V(700, -105), V(712, -55), V(690, zc(690) - 15));
    this.curve = new THREE.CatmullRomCurve3(pts, true, 'centripetal');
    this.curve.arcLengthDivisions = 8000;
    this.L = this.curve.getLength();

    // 0.25 m 取樣表
    const ds = 0.25;
    const N = Math.round(this.L / ds);
    this.ds = this.L / N; this.N = N;
    const sp = this.curve.getSpacedPoints(N);
    this.px = new Float32Array(N + 1); this.pz = new Float32Array(N + 1);
    for (let i = 0; i <= N; i++) { this.px[i] = sp[i].x; this.pz[i] = sp[i].z; }

    const coastal = (i) => this.pz[i] > -40 && Math.abs(this.px[i]) < 700;
    this.sAtX = (x) => { // 海岸段上最接近 x 的弧長
      let best = 0, bd = 1e9;
      for (let i = 0; i < N; i++) if (coastal(i)) { const d = Math.abs(this.px[i] - x); if (d < bd) { bd = d; best = i; } }
      return best * this.ds;
    };

    // 速度限制：海岸段 12.5 m/s；隧道內（看不見）高速回送，縮短空檔
    const hidden = (i) => !coastal(i) || this.px[i] < -592 || this.px[i] > 566;
    const vlim = new Float32Array(N + 1), acc = new Float32Array(N + 1);
    for (let i = 0; i <= N; i++) { const h = hidden(i); vlim[i] = h ? 160 : 12.5; acc[i] = h ? 300 : 0.85; }
    this.stops = STATIONS.map((st) => {
      const s = this.sAtX(st.x - st.len / 2 + 2); // 車頭停在月台西端前 2 m
      return { st, s, i: Math.round(s / this.ds) };
    });
    const dwell = new Float32Array(N + 1);
    for (const sp of this.stops) { vlim[sp.i] = 0; dwell[sp.i] = 2.0; }
    const v = Float32Array.from(vlim);
    for (let pass = 0; pass < 2; pass++) {
      for (let k = 0; k < N; k++) { const i = k, j = k + 1; v[j] = Math.min(v[j], Math.sqrt(v[i] * v[i] + 2 * acc[j] * this.ds)); }
      v[0] = Math.min(v[0], v[N]);
      for (let k = N - 1; k >= 0; k--) { const i = k, j = k + 1; v[i] = Math.min(v[i], Math.sqrt(v[j] * v[j] + 2 * acc[i] * this.ds)); }
      v[N] = Math.min(v[N], v[0]);
    }
    this.v = v;
    const T = new Float64Array(N + 1); T[0] = 0;
    for (let i = 0; i < N; i++) T[i + 1] = T[i] + dwell[i] + this.ds / Math.max((v[i] + v[i + 1]) / 2, 0.02);
    this.T = T; this.dwell = dwell; this.P = T[N];
    this.hiddenS = (s) => hidden(Math.round(mod(s, this.L) / this.ds) % N);

    // 事件
    this.sCross = this.sAtX(CROSS_X);
    this.kk = this.stops.find((p) => p.st.id === 'kokomae');
    this.tCrossFront = this.timeAtS(this.sCross);               // 車頭到平交道
    this.tCrossClear = this.timeAtS(this.sCross + TRAIN_LEN + 2); // 車尾通過
    this.tWarn = this.timeAtS(this.sCross - 120);               // 警報開始
  }

  // 時間 → 車頭弧長
  sAt(t) {
    const tm = mod(t, this.P), T = this.T;
    let lo = 0, hi = this.N;
    while (hi - lo > 1) { const m = (lo + hi) >> 1; if (T[m] <= tm) lo = m; else hi = m; }
    const u = tm - T[lo], dw = this.dwell[lo];
    if (u < dw) return lo * this.ds;
    const f = (u - dw) / Math.max(T[lo + 1] - T[lo] - dw, 1e-6);
    return (lo + f) * this.ds;
  }
  speedAt(t) { const a = this.sAt(t - 0.05), b = this.sAt(t + 0.05); return Math.max(0, mod(b - a, this.L)) / 0.1; }
  timeAtS(s) {
    const x = mod(s, this.L) / this.ds; const i = Math.floor(x), f = x - i;
    return this.T[i] + this.dwell[i] + f * (this.T[i + 1] - this.T[i] - this.dwell[i]);
  }
  // 弧長 → 位置（查表線性內插）
  pointAt(s, out = new THREE.Vector3()) {
    const x = mod(s, this.L) / this.ds; const i = Math.floor(x) % this.N, f = x - Math.floor(x);
    return out.set(this.px[i] + (this.px[i + 1] - this.px[i]) * f, RAIL_Y, this.pz[i] + (this.pz[i + 1] - this.pz[i]) * f);
  }
  // 各車廂中心與方向
  carPoses(sF) {
    const res = [];
    for (let k = 0; k < 2; k++) {
      const sc = sF - CAR_LEN / 2 - k * CAR_PITCH;
      const a = this.pointAt(sc + 4.4), b = this.pointAt(sc - 4.4);
      const pos = a.clone().add(b).multiplyScalar(0.5);
      const fwd = a.sub(b).normalize();
      res.push({ pos, fwd, s: sc });
    }
    return res;
  }
}
