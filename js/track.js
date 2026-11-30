import * as THREE from 'three';
import { G, RAIL_Y, WIRE_H, zc, dzc, X_PORTAL, STATIONS, PLAT_EDGE, PLAT_BACK, CROSS_X, STREET_HALF } from './config.js';

const tmpM = new THREE.Matrix4(), tmpQ = new THREE.Quaternion(), tmpS = new THREE.Vector3(), tmpP = new THREE.Vector3();
const UP = new THREE.Vector3(0, 1, 0);

// 沿海岸放置的 InstancedMesh：items = [{x, d, y, len?, yaw?, sy?}]
export function instanced(geo, mat, items, { cast = false, receive = true } = {}) {
  const m = new THREE.InstancedMesh(geo, mat, items.length);
  items.forEach((it, i) => {
    tmpQ.setFromAxisAngle(UP, it.yaw ?? -Math.atan(dzc(it.x)));
    tmpS.set(it.sx ?? 1, it.sy ?? 1, it.sz ?? 1);
    tmpP.set(it.x, it.y, zc(it.x) + it.d);
    tmpM.compose(tmpP, tmpQ, tmpS);
    m.setMatrixAt(i, tmpM);
    if (it.color) m.setColorAt(i, it.color);
  });
  m.castShadow = cast; m.receiveShadow = receive;
  m.instanceMatrix.needsUpdate = true;
  if (m.instanceColor) m.instanceColor.needsUpdate = true;
  return m;
}
// 兩點之間的線段（給沿線長條：鐵軌、電線、護欄橫桿）
export function segItems(x0, x1, step, d, yFn) {
  const out = [];
  for (let x = x0; x > x1 - 1e-6; x -= step) {
    const xa = x, xb = Math.max(x - step, x1);
    if (xa - xb < 0.05) break;
    const za = zc(xa) + d, zb = zc(xb) + d;
    const ya = yFn(xa), yb = yFn(xb);
    const dx = xb - xa, dy = yb - ya, dz = zb - za;
    const len = Math.hypot(dx, dy, dz);
    out.push({ xa, xb, ya, yb, za, zb, len, mx: (xa + xb) / 2, my: (ya + yb) / 2, mz: (za + zb) / 2, dir: new THREE.Vector3(dx, dy, dz).normalize() });
  }
  return out;
}
export function instancedSegs(geo, mat, segs, { cast = false, receive = true, extra = 0.04 } = {}) {
  const m = new THREE.InstancedMesh(geo, mat, segs.length);
  const X = new THREE.Vector3(1, 0, 0);
  segs.forEach((s, i) => {
    tmpQ.setFromUnitVectors(X, s.dir);
    tmpS.set(s.len + extra, 1, 1);
    tmpP.set(s.mx, s.my, s.mz);
    tmpM.compose(tmpP, tmpQ, tmpS);
    m.setMatrixAt(i, tmpM);
  });
  m.castShadow = cast; m.receiveShadow = receive;
  return m;
}

// 平坦帶狀網格（道路、白線）
export function ribbon(x0, x1, step, d0, d1, y) {
  const pos = [], idx = [];
  let n = 0;
  for (let x = x0; x >= x1 - 1e-6; x -= step) {
    pos.push(x, y, zc(x) + d0, x, y, zc(x) + d1);
    if (n > 0) { const a = (n - 1) * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
    n++;
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx); g.computeVertexNormals();
  // 確保法線朝上
  const nrm = g.attributes.normal; let flip = nrm.getY(0) < 0;
  if (flip) { for (let i = 0; i < idx.length; i += 3) { const t = idx[i + 1]; idx[i + 1] = idx[i + 2]; idx[i + 2] = t; } g.setIndex(idx); g.computeVertexNormals(); }
  return g;
}

const northPlatform = (x) => STATIONS.some((s) => s.side < 0 && Math.abs(x - s.x) < s.len / 2 + 1.5);
const nearCrossing = (x, w = 0) => Math.abs(x - CROSS_X) < STREET_HALF + 0.6 + w;

export function makeTrack() {
  const g = new THREE.Group();
  const XE = X_PORTAL + 40, XW = -X_PORTAL - 40;
  // 道床（碎石）
  const ballastMat = new THREE.MeshLambertMaterial({ color: 0x8a8378 });
  const bgeo = new THREE.BoxGeometry(1, 0.36, 3.4); bgeo.translate(0, -0.18, 0);
  const bsegs = segItems(XE, XW, 8, 0, () => RAIL_Y - 0.22);
  g.add(instancedSegs(bgeo, ballastMat, bsegs, { receive: true }));
  const sgeo = new THREE.BoxGeometry(1, 0.6, 4.6); sgeo.translate(0, -0.3 - 0.3, 0);
  g.add(instancedSegs(sgeo, new THREE.MeshLambertMaterial({ color: 0x766e62 }), bsegs, { receive: true }));
  // 枕木
  const sleepers = [];
  for (let x = XE; x > XW; x -= 0.62) if (!nearCrossing(x, -0.4)) sleepers.push({ x, d: 0, y: RAIL_Y - 0.21 });
  g.add(instanced(new THREE.BoxGeometry(0.22, 0.13, 2.0), new THREE.MeshLambertMaterial({ color: 0x5b5048 }), sleepers, { receive: true }));
  // 鐵軌（1067 mm 軌距）
  const railMat = new THREE.MeshLambertMaterial({ color: 0x9a8f86 });
  const rgeo = new THREE.BoxGeometry(1, 0.15, 0.07); rgeo.translate(0, -0.075, 0);
  for (const s of [-0.5335, 0.5335]) g.add(instancedSegs(rgeo, railMat, segItems(XE, XW, 6, s, () => RAIL_Y), { receive: true, extra: 0.02 }));

  // 電線桿與架空線
  const poleMat = new THREE.MeshLambertMaterial({ color: 0x8e8a84 });
  const wireMat = new THREE.MeshBasicMaterial({ color: 0x2b2420 });
  const poles = [], arms = [];
  const SPAN = 32;
  const poleXs = [];
  for (let x = X_PORTAL - 8; x > -X_PORTAL + 8; x -= SPAN) poleXs.push(x);
  for (const x of poleXs) {
    if (nearCrossing(x, 3)) continue;
    const d = northPlatform(x) ? -(PLAT_BACK + 0.45) : -2.75;
    poles.push({ x, d, y: G });
    arms.push({ x, d: d / 2, y: RAIL_Y + WIRE_H + 0.75, sz: -d + 0.3 });
  }
  const pgeo = new THREE.CylinderGeometry(0.13, 0.17, 7.9, 8); pgeo.translate(0, 7.9 / 2, 0);
  g.add(instanced(pgeo, poleMat, poles, { cast: true }));
  g.add(instanced(new THREE.BoxGeometry(0.1, 0.1, 1), poleMat, arms, { cast: true }));
  // 吊線（懸垂曲線）與接觸線
  const wy = RAIL_Y + WIRE_H;
  const wgeo = new THREE.BoxGeometry(1, 0.022, 0.022);
  g.add(instancedSegs(wgeo, wireMat, segItems(XE - 30, XW + 30, 8, 0, () => wy), { receive: false }));
  const x0 = poleXs[0];
  const messY = (x) => { const u = (((x0 - x) % SPAN) + SPAN) % SPAN / SPAN; return wy + 0.85 - 0.5 * (1 - Math.pow(2 * u - 1, 2)); };
  g.add(instancedSegs(new THREE.BoxGeometry(1, 0.02, 0.02), wireMat, segItems(x0, poleXs[poleXs.length - 1], 2, 0, messY), { receive: false }));
  const drop = [];
  for (let x = x0 - 4; x > poleXs[poleXs.length - 1]; x -= 8) { const h = messY(x) - wy; drop.push({ x, d: 0, y: wy + h / 2, sy: h }); }
  g.add(instanced(new THREE.BoxGeometry(0.015, 1, 0.015), wireMat, drop, { receive: false }));

  // 北側鐵道圍欄（側面跟拍的前景）
  const fenceMat = new THREE.MeshLambertMaterial({ color: 0x9b9890 });
  const fposts = [];
  for (let x = X_PORTAL - 4; x > -X_PORTAL + 4; x -= 2.5) if (!northPlatform(x) && !nearCrossing(x, 1)) fposts.push({ x, d: -4.6, y: G });
  const fpg = new THREE.BoxGeometry(0.07, 1.15, 0.07); fpg.translate(0, 0.575, 0);
  g.add(instanced(fpg, fenceMat, fposts, { cast: true }));
  const fsegs = [];
  for (const hgt of [0.55, 1.1]) {
    const all = segItems(X_PORTAL - 4, -X_PORTAL + 4, 2.5, -4.6, () => G + hgt);
    for (const s of all) if (!northPlatform(s.mx) && !nearCrossing(s.mx, 1)) fsegs.push(s);
  }
  g.add(instancedSegs(new THREE.BoxGeometry(1, 0.04, 0.04), fenceMat, fsegs, { cast: true }));

  // 國道（雙向兩車道）
  const roadMat = new THREE.MeshLambertMaterial({ color: 0x47464a });
  const road = new THREE.Mesh(ribbon(X_PORTAL + 40, -X_PORTAL - 40, 4, 7.5, 16.5, G + 0.03), roadMat);
  road.receiveShadow = true; g.add(road);
  const lineMat = new THREE.MeshLambertMaterial({ color: 0xdedbd2 });
  for (const d of [7.85, 16.15]) { const l = new THREE.Mesh(ribbon(X_PORTAL + 2, -X_PORTAL - 2, 4, d - 0.08, d + 0.08, G + 0.045), lineMat); l.receiveShadow = true; g.add(l); }
  const dash = [];
  for (let x = X_PORTAL; x > -X_PORTAL; x -= 9) dash.push({ x, d: 12, y: G + 0.045 });
  g.add(instanced(new THREE.BoxGeometry(4, 0.01, 0.14), lineMat, dash));
  // 人行道緣石
  const curb = new THREE.MeshLambertMaterial({ color: 0xb3aea4 });
  const cgeo = new THREE.BoxGeometry(1, 0.18, 1.0); cgeo.translate(0, 0.09, 0);
  g.add(instancedSegs(cgeo, curb, segItems(X_PORTAL + 30, -X_PORTAL - 30, 6, 17.0, () => G), { receive: true }));

  // 海側矮護欄
  const grMat = new THREE.MeshLambertMaterial({ color: 0xe6e3da });
  const gposts = [];
  for (let x = X_PORTAL; x > -X_PORTAL; x -= 3) gposts.push({ x, d: 17.25, y: G + 0.18 });
  const gpg = new THREE.BoxGeometry(0.09, 0.8, 0.09); gpg.translate(0, 0.4, 0);
  g.add(instanced(gpg, grMat, gposts, { cast: true }));
  const beam = new THREE.BoxGeometry(1, 0.28, 0.05);
  g.add(instancedSegs(beam, grMat, segItems(X_PORTAL, -X_PORTAL, 6, 17.18, () => G + 0.18 + 0.62), { cast: true }));

  // 隧道口
  for (const side of [1, -1]) g.add(makePortal(side));
  return g;
}

function makePortal(side) {
  const g = new THREE.Group();
  const x = side * X_PORTAL;
  const mat = new THREE.MeshLambertMaterial({ color: 0x8c857a });
  const T = 1.4;
  const box = (d0, d1, y0, y1) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(T, y1 - y0, d1 - d0), mat);
    m.position.set(x + side * T / 2, (y0 + y1) / 2, zc(x) + (d0 + d1) / 2);
    m.castShadow = true; m.receiveShadow = true; g.add(m);
  };
  const H = G + 14;
  box(-9, -2.5, G - 1, H); box(2.5, 7.4, G - 1, H); box(16.6, 21, G - 1, H);
  box(-2.5, 2.5, G + 6.4, H); box(7.4, 16.6, G + 5.0, H);
  // 坑口上緣
  const cap = new THREE.Mesh(new THREE.BoxGeometry(T + 0.6, 0.6, 30.6), mat);
  cap.position.set(x + side * T / 2, H + 0.3, zc(x) + 6); g.add(cap);
  // 隧道內的黑暗
  const dark = new THREE.Mesh(new THREE.PlaneGeometry(25, 9), new THREE.MeshBasicMaterial({ color: 0x050403 }));
  dark.position.set(x + side * 3.6, G + 3.5, zc(x) + 7);
  dark.rotation.y = side > 0 ? -Math.PI / 2 : Math.PI / 2;
  g.add(dark);
  return g;
}
