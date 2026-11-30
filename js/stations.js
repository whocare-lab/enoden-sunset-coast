import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { G, RAIL_Y, PLAT_Y, zc, yawAt, STATIONS, PLAT_EDGE, PLAT_BACK, CROSS_X, STREET_HALF } from './config.js';
import { streetY } from './world.js';
import { glowSprite } from './train.js';

const FONT = '"Hiragino Sans","Hiragino Kaku Gothic ProN","Noto Sans JP","Noto Sans CJK JP","Yu Gothic","Meiryo","IPAGothic","IPAPGothic","WenQuanYi Zen Hei",sans-serif';

// 站名牌：日文漢字＋羅馬拼音（Canvas 即時繪製，不使用圖片檔）
export function signTexture(ja, en) {
  const c = document.createElement('canvas'); c.width = 1024; c.height = 360;
  const x = c.getContext('2d');
  x.fillStyle = '#f7f5ef'; x.fillRect(0, 0, 1024, 360);
  x.fillStyle = '#1f5a3a'; x.fillRect(0, 238, 1024, 14);
  x.fillStyle = '#1a1a1a'; x.textAlign = 'center'; x.textBaseline = 'middle';
  let fs = 150; x.font = `700 ${fs}px ${FONT}`;
  while (x.measureText(ja).width > 900 && fs > 60) { fs -= 6; x.font = `700 ${fs}px ${FONT}`; }
  x.fillText(ja, 512, 128);
  let fe = 56; x.font = `600 ${fe}px ${FONT}`;
  while (x.measureText(en).width > 900 && fe > 24) { fe -= 2; x.font = `600 ${fe}px ${FONT}`; }
  x.fillStyle = '#333'; x.fillText(en, 512, 306);
  x.strokeStyle = '#555'; x.lineWidth = 10; x.strokeRect(5, 5, 1014, 350);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  return t;
}

function stripeTexture(a, b, n = 8, w = 256, h = 32) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  const x = c.getContext('2d');
  for (let i = 0; i < n; i++) { x.fillStyle = i % 2 ? b : a; x.fillRect((i * w) / n, 0, w / n + 1, h); }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

const M = {
  conc: new THREE.MeshLambertMaterial({ color: 0xb9b2a6 }),
  concDark: new THREE.MeshLambertMaterial({ color: 0x8d877d }),
  white: new THREE.MeshLambertMaterial({ color: 0xece8de }),
  yellow: new THREE.MeshLambertMaterial({ color: 0xd9b23a }),
  steel: new THREE.MeshLambertMaterial({ color: 0x6f7377 }),
  roofA: new THREE.MeshLambertMaterial({ color: 0x5d6b78, side: THREE.DoubleSide }),
  roofB: new THREE.MeshLambertMaterial({ color: 0x7a5442, side: THREE.DoubleSide }),
  roofC: new THREE.MeshLambertMaterial({ color: 0x48606a, side: THREE.DoubleSide }),
  wood: new THREE.MeshLambertMaterial({ color: 0x8a6a4c }),
  wall: new THREE.MeshLambertMaterial({ color: 0xe7dcc6 }),
  bulb: new THREE.MeshBasicMaterial({ color: 0xffe0a8, toneMapped: false }),
  win: new THREE.MeshBasicMaterial({ color: 0xf0b264, toneMapped: false }),
};

function add(list, key, geo, x, y, z, rx = 0, ry = 0, rz = 0) {
  if (rx || ry || rz) geo.applyMatrix4(new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(rx, ry, rz)));
  geo.translate(x, y, z); (list[key] ||= []).push(geo);
}
const B = (w, h, d) => new THREE.BoxGeometry(w, h, d);
function build(list, group) {
  for (const [k, g] of Object.entries(list)) {
    const m = new THREE.Mesh(mergeGeometries(g), M[k]);
    m.castShadow = !(M[k] instanceof THREE.MeshBasicMaterial); m.receiveShadow = true;
    group.add(m);
  }
}

function signBoard(group, tex, x, z, rotY, h = PLAT_Y + 1.9) {
  const g = new THREE.Group();
  const mat = new THREE.MeshLambertMaterial({ map: tex, emissive: 0xffffff, emissiveMap: tex, emissiveIntensity: 0.35 });
  for (const s of [1, -1]) {
    const p = new THREE.Mesh(new THREE.PlaneGeometry(2.4, 0.84), mat);
    p.position.z = s * 0.031; if (s < 0) p.rotation.y = Math.PI;
    g.add(p);
  }
  const back = new THREE.Mesh(B(2.5, 0.92, 0.06), M.steel); g.add(back);
  for (const px of [-1.1, 1.1]) { const post = new THREE.Mesh(B(0.07, h - PLAT_Y, 0.07), M.steel); post.position.set(px, -(h - PLAT_Y) / 2, 0); g.add(post); }
  g.position.set(x, h, z); g.rotation.y = rotY;
  g.traverse((o) => { if (o.isMesh) o.castShadow = true; });
  group.add(g);
}

export function makeStations() {
  const root = new THREE.Group();
  for (const st of STATIONS) {
    const g = new THREE.Group();
    const L = {};
    const s = st.side, len = st.len;
    const zm = s * (PLAT_EDGE + PLAT_BACK) / 2, wid = PLAT_BACK - PLAT_EDGE;
    // 月台本體
    add(L, 'conc', B(len, PLAT_Y - G, wid), 0, (PLAT_Y + G) / 2, zm);
    add(L, 'concDark', B(len, 0.06, 0.25), 0, PLAT_Y - 0.02, s * (PLAT_EDGE + 0.12));
    add(L, 'white', B(len, 0.012, 0.1), 0, PLAT_Y + 0.006, s * (PLAT_EDGE + 0.3));
    add(L, 'yellow', B(len - 0.6, 0.014, 0.3), 0, PLAT_Y + 0.007, s * (PLAT_EDGE + 0.85));
    // 斜坡（月台兩端）
    for (const e of [-1, 1]) { const r = B(3, 0.1, wid - 0.4); add(L, 'conc', r, e * (len / 2 + 1.4), (PLAT_Y + G) / 2 - 0.05, zm, 0, 0, e * Math.atan((PLAT_Y - G) / 3)); }
    // 欄杆
    for (let x = -len / 2 + 0.3; x <= len / 2; x += 2) add(L, 'steel', B(0.05, 1.1, 0.05), x, PLAT_Y + 0.55, s * (PLAT_BACK - 0.06));
    add(L, 'steel', B(len, 0.05, 0.05), 0, PLAT_Y + 1.1, s * (PLAT_BACK - 0.06));
    add(L, 'steel', B(len, 0.03, 0.03), 0, PLAT_Y + 0.6, s * (PLAT_BACK - 0.06));
    // 候車棚（每站造型不同）
    const shLen = st.roof === 'hip' ? 16 : st.roof === 'flat' ? 14 : st.roof === 'barrel' ? 7 : 9;
    const shX = st.roof === 'shed' ? -4 : 0;
    const zf = s * (PLAT_EDGE + 1.2), zb = s * (PLAT_BACK - 0.45);
    for (let x = shX - shLen / 2 + 0.4; x <= shX + shLen / 2 - 0.3; x += shLen / Math.max(2, Math.round(shLen / 4))) {
      add(L, 'steel', B(0.1, 2.6, 0.1), x, PLAT_Y + 1.3, zb);
      if (st.roof !== 'shed') add(L, 'steel', B(0.1, 2.6, 0.1), x, PLAT_Y + 1.3, zf);
    }
    const rh = PLAT_Y + 2.65, rw = wid + 0.4;
    if (st.roof === 'gable') {
      for (const e of [-1, 1]) add(L, 'roofB', B(shLen + 0.6, 0.06, rw / 2 + 0.2), shX, rh + 0.25, zm + e * rw / 4, e * s * -0.28, 0, 0);
    } else if (st.roof === 'flat') {
      add(L, 'roofA', B(shLen + 0.6, 0.14, rw), shX, rh, zm);
    } else if (st.roof === 'shed') {
      add(L, 'roofC', B(shLen + 0.6, 0.07, rw + 0.6), shX, rh + 0.1, zm + s * 0.3, s * 0.12, 0, 0);
      add(L, 'steel', B(shLen, 0.12, 0.12), shX, rh - 0.05, zb);
    } else if (st.roof === 'barrel') {
      const cg = new THREE.CylinderGeometry(rw / 2, rw / 2, shLen + 0.6, 14, 1, true, -Math.PI / 2, Math.PI);
      cg.rotateZ(Math.PI / 2); cg.scale(1, 0.45, 1);
      add(L, 'roofB', cg, shX, rh - 0.1, zm);
    } else if (st.roof === 'hip') {
      add(L, 'roofA', B(shLen + 0.6, 0.12, rw), shX, rh, zm);
      // 站舍
      const bz = s * (PLAT_BACK + 3.2);
      add(L, 'wall', B(12, 3.4, 5), 4, G + 1.7, bz);
      const cone = new THREE.ConeGeometry(1, 1, 4, 1); cone.rotateY(Math.PI / 4); cone.scale(9.2, 2.2, 4.4);
      add(L, 'roofA', cone, 4, G + 3.4 + 1.1, bz);
      for (const wx of [0, 2.6, 5.2, 7.8]) add(L, 'win', B(1.3, 1.1, 0.04), wx, G + 1.9, bz - s * 2.52);
    }
    // 長椅
    add(L, 'wood', B(3, 0.08, 0.45), shX, PLAT_Y + 0.45, zb - s * 0.5);
    for (const bx of [-1.3, 1.3]) add(L, 'steel', B(0.06, 0.45, 0.4), shX + bx, PLAT_Y + 0.22, zb - s * 0.5);
    // 月台燈
    for (const lx of (st.roof === 'shed' ? [-len / 2 + 3, -1] : [-len / 2 + 3, len / 2 - 3])) {
      add(L, 'steel', B(0.08, 3.4, 0.08), lx, PLAT_Y + 1.7, zb);
      add(L, 'steel', B(0.08, 0.06, 0.8), lx, PLAT_Y + 3.4, zb - s * 0.35);
      add(L, 'bulb', B(0.35, 0.08, 0.14), lx, PLAT_Y + 3.35, zb - s * 0.7);
    }
    build(L, g);
    // 站名牌：一面平行軌道（給列車與側拍），一面垂直（給月台視角）
    const tex = signTexture(st.ja, st.en);
    const sx = st.roof === 'shed' ? -11 : -len / 2 + 7;
    signBoard(g, tex, sx, s * (PLAT_BACK - 0.35), s > 0 ? Math.PI : 0);
    signBoard(g, tex, (st.roof === 'shed' ? 3 : len / 2 - 6), st.roof === 'shed' ? s * (PLAT_BACK - 0.5) : zm + s * 0.4, Math.PI / 2 * (s > 0 ? 1 : 1));
    g.position.set(st.x, 0, zc(st.x));
    g.rotation.y = yawAt(st.x);
    g.userData.station = st;
    root.add(g);
  }
  return root;
}

const clamp01 = (x) => Math.max(0, Math.min(1, x));

// ---------------- 平交道 ----------------
export class Crossing {
  constructor(route) {
    this.route = route;
    this.group = new THREE.Group();
    const g = this.group;
    // 道路（含越過軌道的坡）
    const pos = [], idx = [];
    const ds = [];
    for (let d = -70; d < -14; d += 4) ds.push(d);
    ds.push(-14, -10, -5.5, -4, -2.4, 0, 2.4, 3.8, 5.2, 7.6);
    ds.forEach((d, i) => {
      const y = streetY(d) + (d < -14 ? 0.08 : 0);
      for (const sx of [-STREET_HALF, STREET_HALF]) pos.push(CROSS_X + sx, y + 0.01, zc(CROSS_X) + d);
      if (i > 0) { const a = (i - 1) * 2; idx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3); }
    });
    const sg = new THREE.BufferGeometry(); sg.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); sg.setIndex(idx); sg.computeVertexNormals();
    if (sg.attributes.normal.getY(0) < 0) { for (let i = 0; i < idx.length; i += 3) { const t = idx[i + 1]; idx[i + 1] = idx[i + 2]; idx[i + 2] = t; } sg.setIndex(idx); sg.computeVertexNormals(); }
    const street = new THREE.Mesh(sg, new THREE.MeshLambertMaterial({ color: 0x55534f })); street.receiveShadow = true; g.add(street);
    // 平交道踏板與停止線
    const deck = new THREE.Mesh(new THREE.BoxGeometry(STREET_HALF * 2 + 0.4, 0.25, 4.8), new THREE.MeshLambertMaterial({ color: 0x5b5955 }));
    deck.position.set(CROSS_X, RAIL_Y - 0.03 - 0.125, zc(CROSS_X)); deck.receiveShadow = true; g.add(deck);
    const lineM = new THREE.MeshLambertMaterial({ color: 0xe8e4da });
    for (const d of [-6.6, 6.0]) { const l = new THREE.Mesh(new THREE.BoxGeometry(STREET_HALF * 2, 0.01, 0.3), lineM); l.position.set(CROSS_X, G + 0.05, zc(CROSS_X) + d); g.add(l); }
    // 兩座警報機＋遮斷機
    this.lampOn = new THREE.MeshBasicMaterial({ color: 0xff2410, toneMapped: false });
    this.lampOff = new THREE.MeshBasicMaterial({ color: 0x3a0e0a });
    this.units = [this.makeUnit(+1), this.makeUnit(-1)];
    this.units.forEach((u) => g.add(u.group));
  }

  makeUnit(side) {
    // side +1: 北側（東角），遮斷桿往 -x；side -1: 南側（西角），往 +x
    const g = new THREE.Group();
    const px = CROSS_X + side * (STREET_HALF + 0.65), d = -side * 3.9;
    g.position.set(px, G, zc(CROSS_X) + d);
    g.rotation.y = yawAt(CROSS_X);
    const black = new THREE.MeshLambertMaterial({ color: 0x1c1c1c });
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, 3.9, 8), new THREE.MeshLambertMaterial({ color: 0xd8d4c8 }));
    pole.position.y = 1.95; g.add(pole);
    const band = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.075, 0.9, 8), black); band.position.y = 0.45; g.add(band);
    // X 形警示標誌（黃黑斜紋）
    const xt = stripeTexture('#e8c228', '#161616', 10);
    const xm = new THREE.MeshLambertMaterial({ map: xt, side: THREE.DoubleSide });
    for (const r of [Math.PI / 4, -Math.PI / 4]) { const b = new THREE.Mesh(new THREE.BoxGeometry(1.25, 0.2, 0.03), xm); b.position.set(0, 3.55, 0); b.rotation.z = r; g.add(b); }
    // 紅燈兩顆（雙面）
    const lamps = [];
    const arm = new THREE.Mesh(new THREE.BoxGeometry(1.0, 0.08, 0.08), black); arm.position.set(0, 2.85, 0); g.add(arm);
    for (const lx of [-0.42, 0.42]) {
      const back = new THREE.Mesh(new THREE.CylinderGeometry(0.27, 0.27, 0.06, 18), black); back.rotation.x = Math.PI / 2; back.position.set(lx, 2.85, 0); g.add(back);
      const lens = [];
      for (const fz of [1, -1]) {
        const l = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.15, 0.03, 16), this.lampOff); l.rotation.x = Math.PI / 2; l.position.set(lx, 2.85, fz * 0.045); g.add(l); lens.push(l);
        const hood = new THREE.Mesh(new THREE.CylinderGeometry(0.19, 0.19, 0.18, 16, 1, true, 0, Math.PI), black); hood.rotation.x = Math.PI / 2; hood.rotation.y = 0; hood.position.set(lx, 2.87, fz * 0.13); g.add(hood);
        const glow = glowSprite(0xff3a20, 1.6); glow.position.set(lx, 2.85, fz * 0.2); glow.visible = false; g.add(glow); lens.push(glow);
      }
      lamps.push(lens);
    }
    // 遮斷機
    const boxM = new THREE.Mesh(new THREE.BoxGeometry(0.45, 1.0, 0.35), new THREE.MeshLambertMaterial({ color: 0xcfc9bb })); boxM.position.set(side * 0.35, 0.5, 0); g.add(boxM);
    const pivot = new THREE.Group(); pivot.position.set(side * 0.35, 0.95, side * 0.25); g.add(pivot);
    const red = new THREE.MeshLambertMaterial({ color: 0xc8261c }), wht = new THREE.MeshLambertMaterial({ color: 0xf0ede4 });
    const n = 9, Lm = 5.4;
    for (let i = 0; i < n; i++) {
      const seg = new THREE.Mesh(new THREE.BoxGeometry(Lm / n + 0.002, 0.09, 0.09), i % 2 ? wht : red);
      seg.position.x = -side * (0.15 + (i + 0.5) * Lm / n); seg.castShadow = true; pivot.add(seg);
    }
    g.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
    return { group: g, lamps, pivot, side };
  }

  // 依時間計算狀態：警報、遮斷桿角度（0 = 放下, 1 = 升起）
  state(t) {
    const r = this.route, P = r.P;
    const tm = ((t % P) + P) % P;
    const a = r.tWarn, c = r.tCrossClear;
    let up;
    if (tm < a + 3) up = 1;
    else if (tm < a + 7) up = 1 - (tm - a - 3) / 4;
    else if (tm < c + 0.5) up = 0;
    else if (tm < c + 4.5) up = (tm - c - 0.5) / 4;
    else up = 1;
    const warn = tm >= a && tm < c + 0.5; // 車尾通過、遮斷桿開始升起時停止警報
    const fadeOut = clamp01((c + 0.5 - tm) / 1.5); // 結束前 1.5 秒漸弱
    const phase = warn ? Math.floor((tm - a) * 2) % 2 : -1; // 每 0.5 秒交互
    return { up, warn, phase, tm, fadeOut };
  }

  update(t) {
    const s = this.state(t);
    for (const u of this.units) {
      u.pivot.rotation.z = -u.side * (Math.PI / 2) * (s.up * s.up * (3 - 2 * s.up));
      u.lamps.forEach((lens, k) => {
        const on = s.warn && s.phase === k;
        for (const o of lens) { if (o.isSprite) o.visible = on; else o.material = on ? this.lampOn : this.lampOff; }
      });
    }
    this.s = s;
    return s;
  }
}
