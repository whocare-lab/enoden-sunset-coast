import * as THREE from 'three';
import { G, RAIL_Y, PLAT_Y, zc, CROSS_X } from './config.js';
import { mulberry32, SEED, mod, clamp, easeInOut } from './util.js';

export const MODES = ['side', 'crossing', 'platform', 'aerial', 'window'];
export const MODE_LABEL = { side: '側面跟拍', crossing: '平交道低角度', platform: '月台視角', aerial: '空拍俯視', window: '車窗視角' };
const FADE = 0.4; // 淡出 0.4 s + 淡入 0.4 s = 0.8 s
const v = (x, y, z) => new THREE.Vector3(x, y, z);

// 自動電影運鏡：依列車時刻表預先排出一個週期的鏡頭表（決定性），播放時只查表
export class Director {
  constructor(route, { reels = false } = {}) {
    this.route = route;
    this.reels = reels;
    this.taps = [];
    if (reels) {
      this.R0 = route.tCrossFront - 5.5; // 錄影第 5.5 秒車頭通過平交道
      this.shots = [
        { t0: 0, t1: 4, mode: 'aerial' }, { t0: 4, t1: 10, mode: 'crossing' }, { t0: 10, t1: 16, mode: 'platform' },
        { t0: 16, t1: 21, mode: 'window' }, { t0: 21, t1: 24, mode: 'side' },
      ];
    } else this.buildSchedule();
    for (const s of this.shots) s.anchor = this.anchorFor(s);
  }

  worldT(t) { return this.reels ? t + this.R0 : t; }

  hiddenAt(t) {
    const r = this.route, s = r.sAt(t);
    return r.hiddenS(s) && r.hiddenS(s - 25.3);
  }

  buildSchedule() {
    const r = this.route, P = r.P, rnd = mulberry32(SEED + 11);
    // 週期起點 = 列車從東側隧道出來的時刻，隧道時段就落在週期尾端
    let T0 = 0;
    for (let t = 0; t < P; t += 0.1) if (this.hiddenAt(t) && !this.hiddenAt(t + 0.1)) { T0 = t + 0.1; break; }
    this.T0 = T0;
    const T1 = T0 + P;
    const at = (t) => T0 + mod(t - T0, P);
    const tc = at(r.tCrossFront);
    const forced = [
      { t0: tc - 3.5, t1: tc + 4.5, mode: 'crossing' },
      { t0: tc + 4.5, t1: tc + 12, mode: 'platform' },
    ];
    let h0 = null;
    for (let i = 0; ; i++) {
      const t = T0 + 1 + i * 0.1;
      if (t > T1 + 0.2) break;
      const h = this.hiddenAt(t) && t < T1 - 0.05;
      if (h && h0 === null) h0 = t;
      if (!h && h0 !== null) {
        const a = h0 - 1.5, b = T1, n = Math.max(1, Math.round((b - a) / 7));
        for (let k = 0; k < n; k++) forced.push({ t0: a + (k * (b - a)) / n, t1: a + ((k + 1) * (b - a)) / n, mode: 'aerial' });
        h0 = null;
      }
    }
    forced.sort((a, b) => a.t0 - b.t0);
    const shots = [];
    const cycle = ['side', 'window', 'aerial', 'side', 'aerial', 'window'];
    let ci = Math.floor(rnd() * cycle.length);
    const fill = (a, b, nextMode) => {
      const len = b - a;
      if (len < 4 && shots.length) { shots[shots.length - 1].t1 = b; return; }
      let n = Math.max(1, Math.round(len / 7));
      while (n > 1 && len / n < 6) n--;
      for (let k = 0; k < n; k++) {
        const s0 = a + (k * len) / n, s1 = a + ((k + 1) * len) / n;
        let mode;
        do { mode = cycle[ci++ % cycle.length]; } while ((shots.length && mode === shots[shots.length - 1].mode) || (k === n - 1 && mode === nextMode));
        shots.push({ t0: s0, t1: s1, mode });
      }
    };
    let cur = T0;
    for (const f of forced) {
      if (f.t0 > cur + 0.01) fill(cur, f.t0, f.mode);
      shots.push({ ...f }); cur = f.t1;
    }
    if (cur < T1 - 0.01) fill(cur, T1, 'aerial');
    this.shots = shots;
  }

  anchorFor(s) {
    const r = this.route, tw = this.worldT(s.t0);
    const sF = r.sAt(tw), p = r.pointAt(sF - 12.6);
    let ax = p.x;
    if (this.hiddenAt(tw)) {
      let k = 0; while (k < 40 && this.hiddenAt(tw + k)) k += 0.5;
      ax = k < 9 ? 520 : -380; // 快出隧道 → 東口；否則看西邊江ノ島方向
    }
    return clamp(ax + 40, -420, 540);
  }

  baseShot(t) {
    if (this.reels) {
      const tt = clamp(t, 0, 23.999);
      return this.shots.find((s) => tt >= s.t0 && tt < s.t1);
    }
    const P = this.route.P, tm = this.T0 + mod(t - this.T0, P);
    const s = this.shots.find((x) => tm >= x.t0 && tm < x.t1) || this.shots[this.shots.length - 1];
    return { ...s, abs0: t - (tm - s.t0), abs1: t - (tm - s.t1) };
  }

  // 點擊切換：記錄覆寫（下一個鏡頭），直到下一個排程切點
  tap(t) {
    const cur = this.shotAt(t);
    const next = MODES[(MODES.indexOf(cur.mode) + 1) % MODES.length];
    this.taps.push({ t: t + FADE, mode: next });
    if (this.taps.length > 20) this.taps.shift();
  }

  shotAt(t) {
    const b = this.baseShot(t);
    if (this.reels) return { ...b, start: b.t0 };
    let o = null;
    for (const tp of this.taps) if (tp.t <= t && tp.t >= b.abs0) o = tp;
    if (o) return { ...b, mode: o.mode, start: o.t, anchor: this.anchorFor({ t0: o.t }), manual: true };
    return { ...b, start: b.abs0 };
  }

  fadeAlpha(t) {
    let bounds;
    if (this.reels) bounds = this.shots.slice(1).map((s) => s.t0);
    else {
      const b = this.baseShot(t);
      bounds = [b.abs0, b.abs1, ...this.taps.map((x) => x.t)];
    }
    let a = 0;
    for (const x of bounds) a = Math.max(a, 1 - Math.abs(t - x) / FADE);
    return clamp(a, 0, 1);
  }

  // 依鏡頭計算攝影機
  camera(shot, tShot, train, aspect, t = tShot) {
    const portrait = aspect < 1;
    const c1 = train.poses[0], c2 = train.poses[1];
    const fwd = c1.fwd.clone();
    const mid = c1.pos.clone().lerp(c2.pos, 0.5);
    const south = v(fwd.z, 0, -fwd.x); // 行進方向左側（海側）
    const u = clamp((tShot - shot.start) / Math.max(shot.t1 - shot.t0, 1), 0, 1);
    switch (shot.mode) {
      case 'side': {
        const pos = mid.clone().addScaledVector(south, -13).addScaledVector(fwd, portrait ? -2 : -7);
        pos.y = RAIL_Y + 4.2;
        const look = mid.clone().addScaledVector(fwd, portrait ? 5 : 9).addScaledVector(south, 3); look.y = RAIL_Y + (portrait ? 1.0 : 1.7);
        return { pos, look, fov: portrait ? 58 : 40, focus: mid, near: 0.3 };
      }
      case 'crossing': {
        const z0 = zc(CROSS_X);
        const pos = v(CROSS_X + 11.5, G + 0.85, z0 - 9.5);
        const look = v(CROSS_X - 6, RAIL_Y + (portrait ? 3.6 : 2.4), z0 + 4);
        pos.x += Math.sin(u * Math.PI) * 0.3;
        return { pos, look, fov: portrait ? 62 : 44, focus: v(CROSS_X - 5, RAIL_Y, z0), near: 0.3 };
      }
      case 'platform': {
        const pos = v(13.5, PLAT_Y + 1.55, zc(13.5) + 3.2);
        const look = v(-30, RAIL_Y + 2.4, zc(-30) + (portrait ? 4.5 : 6.5));
        return { pos, look, fov: portrait ? 64 : 48, focus: v(-2, RAIL_Y, zc(-2)), near: 0.3 };
      }
      case 'aerial': {
        const ax = shot.anchor ?? 300, e = easeInOut(u);
        const pos = v(ax + (portrait ? 45 + 25 * e : 30 - 40 * e), 32 + (portrait ? 45 : 60) * e, zc(ax) + (portrait ? 3 + 14 * e : 8 + 18 * e));
        const dir = v(-0.985, portrait ? -0.36 - 0.1 * e : -0.22 - 0.08 * e, portrait ? 0.07 : 0.16).normalize();
        let look = pos.clone().addScaledVector(dir, 100);
        // 直式畫面：讓列車留在安全區內（瞄準列車與遠方海岸之間）
        if (portrait && !train.hidden && mid.distanceTo(pos) < 260) look = mid.clone().lerp(pos.clone().addScaledVector(v(-0.985, -0.1, 0.07).normalize(), 400), 0.38);
        return { pos, look, fov: portrait ? 64 : 50, focus: v(ax - 60, RAIL_Y, zc(ax - 60)), near: 1 };
      }
      case 'window': {
        // 車廂內（第一節），往海側（-z 區域）看，窗框入鏡
        const m = train.cars[0].matrix;
        const sway = Math.sin(t * 6.3) * 0.006 + Math.sin(t * 2.1) * 0.004;
        const pos = v(1.0, 2.75 + sway, 1.0).applyMatrix4(m);
        const look = v(-0.6, 2.2 + sway, -1.25).applyMatrix4(m);
        return { pos, look, fov: portrait ? 72 : 58, focus: c1.pos.clone().addScaledVector(south, 20), near: 0.05 };
      }
    }
  }
}
