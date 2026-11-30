import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { G, zc, dzc, yawAt, X_PORTAL, STATIONS, CROSS_X, STREET_HALF } from './config.js';
import { heightAt, streetY, HAZE_GLSL } from './world.js';
import { mulberry32, SEED, clamp, smoothstep, lerp } from './util.js';

const rnd = mulberry32(SEED);
const M4 = new THREE.Matrix4(), Q = new THREE.Quaternion(), S = new THREE.Vector3(), P = new THREE.Vector3(), UP = new THREE.Vector3(0, 1, 0);

// ---------------- 樹（InstancedMesh） ----------------
export function makeTrees() {
  const items = [];
  let guard = 0;
  while (items.length < 750 && guard++ < 20000) {
    const x = lerp(-760, 760, rnd()), d = -lerp(17, 260, Math.pow(rnd(), 0.8));
    if (Math.abs(x - CROSS_X) < 9) continue;
    const z = zc(x) + d, y = heightAt(x, z);
    if (y < G + 1) continue;
    const h = 5 + rnd() * 6;
    items.push({ x, y, z, h, r: h * (0.28 + rnd() * 0.12), c: rnd() });
  }
  // 岬角與海岸邊的松
  for (let i = 0; i < 70; i++) {
    const side = i % 2 ? 1 : -1;
    const x = side * lerp(X_PORTAL + 8, 720, rnd()), d = lerp(-40, 26, rnd());
    const z = zc(x) + d, y = heightAt(x, z);
    if (y < G + 4) continue;
    const h = 6 + rnd() * 5; items.push({ x, y, z, h, r: h * 0.35, c: rnd() });
  }
  const cone = new THREE.ConeGeometry(1, 1, 7, 1); cone.translate(0, 0.5, 0);
  const crown = new THREE.IcosahedronGeometry(1, 0); crown.scale(1, 0.55, 1); crown.translate(0, 0.75, 0);
  const canopy = new THREE.InstancedMesh(crown, new THREE.MeshLambertMaterial({ color: 0xffffff }), items.length);
  const trunkG = new THREE.CylinderGeometry(0.12, 0.18, 1, 4, 1, true); trunkG.translate(0, 0.5, 0);
  const trunk = new THREE.InstancedMesh(trunkG, new THREE.MeshLambertMaterial({ color: 0x4a3a2c }), items.length);
  const cA = new THREE.Color(0x2f4a2a), cB = new THREE.Color(0x4d6436), col = new THREE.Color();
  items.forEach((it, i) => {
    Q.setFromAxisAngle(UP, it.c * 6.28);
    P.set(it.x, it.y + it.h * 0.45, it.z); S.set(it.r, it.h * 0.6, it.r); M4.compose(P, Q, S); canopy.setMatrixAt(i, M4);
    canopy.setColorAt(i, col.copy(cA).lerp(cB, it.c));
    P.set(it.x, it.y - 0.3, it.z); S.set(1, it.h * 0.6, 1); M4.compose(P, Q, S); trunk.setMatrixAt(i, M4);
  });
  const g = new THREE.Group(); g.add(canopy, trunk);
  return g;
}

// ---------------- 民宅（InstancedMesh，部分窗戶亮燈） ----------------
export function makeHouses() {
  const items = [];
  let guard = 0;
  while (items.length < 190 && guard++ < 8000) {
    const x = lerp(-545, 545, rnd()), d = -lerp(16, 85, Math.pow(rnd(), 1.4));
    if (Math.abs(x - CROSS_X) < 11) continue;
    const st = STATIONS.find((s) => s.roof === 'hip');
    if (Math.abs(x - st.x) < 14 && d > -16) continue;
    const z = zc(x) + d, y = heightAt(x, z);
    if (items.some((o) => Math.hypot(o.x - x, o.z - z) < 9)) continue;
    items.push({ x, z, y, w: 6 + rnd() * 4, dep: 5 + rnd() * 3, h: 3 + (rnd() < 0.4 ? 3 : 0), yaw: yawAt(x) + (rnd() - 0.5) * 0.3, c: rnd(), lit: rnd() < 0.55 });
  }
  const body = new THREE.BoxGeometry(1, 1, 1); body.translate(0, 0.5, 0);
  const roof = new THREE.BufferGeometry();
  roof.setAttribute('position', new THREE.Float32BufferAttribute([
    -0.55, 0, -0.55, 0.55, 0, -0.55, 0.55, 0.5, 0, -0.55, 0.5, 0, // 北坡
    -0.55, 0, 0.55, -0.55, 0.5, 0, 0.55, 0.5, 0, 0.55, 0, 0.55, // 南坡
    -0.55, 0, -0.55, -0.55, 0.5, 0, -0.55, 0, 0.55, 0.55, 0, -0.55, 0.55, 0, 0.55, 0.55, 0.5, 0, // 山牆
  ], 3));
  roof.setIndex([0, 2, 1, 0, 3, 2, 4, 6, 5, 4, 7, 6, 8, 10, 9, 11, 12, 13]);
  roof.computeVertexNormals();
  const bm = new THREE.InstancedMesh(body, new THREE.MeshLambertMaterial({ color: 0xffffff }), items.length);
  const rm = new THREE.InstancedMesh(roof, new THREE.MeshLambertMaterial({ color: 0xffffff, side: THREE.DoubleSide }), items.length);
  const lit = items.filter((i) => i.lit);
  const wm = new THREE.InstancedMesh(new THREE.BoxGeometry(1.4, 0.9, 0.05), new THREE.MeshBasicMaterial({ color: 0xf2b060, toneMapped: false }), lit.length);
  const walls = [0xe9e2d4, 0xd8cdb8, 0xc9c6bf, 0xb8c2c6, 0xe2d2bb, 0xa9a49a].map((h) => new THREE.Color(h));
  const roofs = [0x4a5560, 0x5e4a3e, 0x3e4a52, 0x6b5a4c, 0x585c62].map((h) => new THREE.Color(h));
  let k = 0;
  items.forEach((it, i) => {
    Q.setFromAxisAngle(UP, it.yaw);
    P.set(it.x, it.y - 1.2, it.z); S.set(it.w, it.h + 1.2, it.dep); M4.compose(P, Q, S); bm.setMatrixAt(i, M4);
    bm.setColorAt(i, walls[Math.floor(it.c * walls.length)]);
    P.set(it.x, it.y + it.h, it.z); S.set(it.w, 2.6, it.dep); M4.compose(P, Q, S); rm.setMatrixAt(i, M4);
    rm.setColorAt(i, roofs[Math.floor(((it.c * 7.3) % 1) * roofs.length)]);
    if (it.lit) {
      const off = new THREE.Vector3((it.c - 0.5) * it.w * 0.5, 1.5, it.dep / 2 + 0.03).applyQuaternion(Q);
      P.set(it.x + off.x, it.y + off.y, it.z + off.z); S.set(1, 1, 1); M4.compose(P, Q, S); wm.setMatrixAt(k++, M4);
    }
  });
  bm.castShadow = true; bm.receiveShadow = true; rm.receiveShadow = true;
  const g = new THREE.Group(); g.add(bm, rm, wm);
  return g;
}

// ---------------- 浪花（沿岸 shader 條帶） ----------------
export function makeFoam() {
  const pos = [], uv = [], idx = [];
  const xs = []; for (let x = 900; x >= -900; x -= 6) xs.push(x);
  const dsr = []; for (let d = 40; d <= 66; d += 1.5) dsr.push(d);
  xs.forEach((x, i) => dsr.forEach((d, j) => {
    const z = zc(x) + d; const y = Math.max(heightAt(x, z), 0) + 0.04;
    pos.push(x, y, z); uv.push(x, d);
    if (i > 0 && j > 0) { const n = dsr.length, a = (i - 1) * n + (j - 1), b = a + 1, c = i * n + (j - 1), e = c + 1; idx.push(a, b, c, b, e, c); }
  }));
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.setIndex(idx);
  const mat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, fog: false, side: THREE.DoubleSide,
    uniforms: { uTime: { value: 0 }, uCol: { value: new THREE.Color(0xfff0dc) } },
    vertexShader: `varying vec2 vXD; varying vec3 vW; void main(){ vXD = uv; vec4 w = modelMatrix * vec4(position,1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`,
    fragmentShader: `precision highp float; varying vec2 vXD; varying vec3 vW; uniform float uTime; uniform vec3 uCol;
      ${HAZE_GLSL}
      float h1(float n){ return fract(sin(n) * 43758.5453); }
      float n1(float x){ float i = floor(x), f = fract(x); return mix(h1(i), h1(i + 1.0), f * f * (3.0 - 2.0 * f)); }
      void main(){
        float x = vXD.x, d = vXD.y, a = 0.0;
        for (int k = 0; k < 3; k++) {
          float fk = float(k);
          float ph = fract(uTime / 9.0 + fk / 3.0 + n1(x * 0.018 + fk * 7.0) * 0.3);
          float front = 63.0 - ph * 16.5;
          float w = 0.5 + ph * 1.4;
          float band = exp(-pow((d - front) / w, 2.0));
          float lace = smoothstep(0.45, 0.8, n1(x * 0.4 + d * 0.9 + fk * 3.1)) * smoothstep(front, front + 3.0, d) * (1.0 - smoothstep(front + 3.0, front + 9.0, d));
          a += (band * 0.9 + lace * 0.25) * (1.0 - ph * 0.75) * smoothstep(0.0, 0.08, ph) * (0.35 + 0.65 * smoothstep(60.0, 50.0, d));
        }
        a *= 0.75 + 0.5 * n1(x * 0.11 + 3.0);
        a *= smoothstep(40.0, 44.0, d) * (1.0 - smoothstep(62.0, 66.0, d));
        gl_FragColor = vec4(uCol, clamp(a, 0.0, 1.0) * 0.8);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
        vec3 tc = vW - cameraPosition; float dist = length(tc);
        gl_FragColor.rgb = mix(gl_FragColor.rgb, hazeColor(tc / dist), 1.0 - exp(-pow(max(dist - 30.0, 0.0) / 3000.0, 1.35)));
      }`,
  });
  const m = new THREE.Mesh(geo, mat); m.renderOrder = 2;
  return m;
}

// ---------------- 帆船 ----------------
export function makeBoats() {
  const g = new THREE.Group();
  const hullM = new THREE.MeshLambertMaterial({ color: 0xe8e2d6 }), sailM = new THREE.MeshLambertMaterial({ color: 0xf6efe2, side: THREE.DoubleSide });
  const mastM = new THREE.MeshLambertMaterial({ color: 0x4a4440 });
  const boats = [];
  const spots = [[-180, 260], [120, 420], [-420, 520], [330, 310], [-60, 760], [-700, 380], [520, 640]];
  spots.forEach(([x, dz], i) => {
    const b = new THREE.Group();
    const hull = new THREE.Mesh(new THREE.BoxGeometry(6, 0.9, 2), hullM); hull.position.y = 0.3; b.add(hull);
    const bow = new THREE.Mesh(new THREE.ConeGeometry(1, 2, 4), hullM); bow.rotation.z = -Math.PI / 2; bow.rotation.x = Math.PI / 4; bow.scale.set(0.7, 1, 0.45); bow.position.set(3.9, 0.3, 0); b.add(bow);
    const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.08, 9, 5), mastM); mast.position.set(0.6, 5, 0); b.add(mast);
    const sg = new THREE.BufferGeometry();
    sg.setAttribute('position', new THREE.Float32BufferAttribute([0.7, 1.2, 0, 0.7, 9.2, 0, -2.6, 1.3, 0, 0.5, 8.4, 0, 0.5, 1.4, 0, 3.6, 1.4, 0], 3));
    sg.computeVertexNormals();
    const sail = new THREE.Mesh(sg, sailM); b.add(sail);
    b.position.set(x, 0, zc(x) + dz);
    b.rotation.y = (i * 1.7) % 6.28;
    b.scale.setScalar(1 + (i % 3) * 0.15);
    b.traverse((o) => { if (o.isMesh) o.castShadow = false; });
    g.add(b); boats.push({ b, x, dz, i });
  });
  g.userData.update = (t) => {
    for (const o of boats) {
      o.b.position.x = o.x + Math.sin(t / 37 + o.i) * 10;
      o.b.position.y = Math.sin(t * 0.9 + o.i * 1.3) * 0.12;
      o.b.rotation.z = Math.sin(t * 0.7 + o.i) * 0.05;
      o.b.rotation.x = Math.sin(t * 0.53 + o.i * 2.1) * 0.04;
    }
  };
  return g;
}

// ---------------- 海鳥 ----------------
export function makeBirds() {
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute([0.25, 0, 0, -0.3, 0.5, -1, -0.1, 0, 0, -0.1, 0, 0, -0.3, 0.5, 1, 0.25, 0, 0], 3));
  geo.computeVertexNormals();
  const N = 16;
  const m = new THREE.InstancedMesh(geo, new THREE.MeshBasicMaterial({ color: 0x2a2228, side: THREE.DoubleSide }), N);
  m.frustumCulled = false;
  const birds = [];
  for (let i = 0; i < N; i++) {
    const grp = Math.floor(i / 4);
    birds.push({ cx: [-80, 140, -300, 30][grp] + rnd() * 30, cz: [80, 120, 60, 200][grp] + rnd() * 20, y: 18 + rnd() * 18, r: 25 + rnd() * 30, w: (0.12 + rnd() * 0.08) * (rnd() < 0.5 ? 1 : -1), ph: rnd() * 6.28, fl: 5 + rnd() * 2 });
  }
  const tgt = new THREE.Vector3();
  m.userData.update = (t) => {
    birds.forEach((b, i) => {
      const a = b.ph + t * b.w;
      const x = b.cx + Math.cos(a) * b.r, z = zc(b.cx) + b.cz + Math.sin(a) * b.r * 0.6;
      const y = b.y + Math.sin(t * 0.4 + i) * 2;
      const dx = -Math.sin(a) * b.w, dz = Math.cos(a) * b.w * 0.6;
      Q.setFromAxisAngle(UP, Math.atan2(-dz, dx));
      const flap = Math.sin(t * b.fl + i);
      // 機翼上下：用 y 縮放模擬
      P.set(x, y, z); S.set(1.1, flap, 1.1); M4.compose(P, Q, S);
      m.setMatrixAt(i, M4);
    });
    m.instanceMatrix.needsUpdate = true;
  };
  return m;
}

// ---------------- 汽車 ----------------
function makeCarMesh(color) {
  const g = new THREE.Group();
  const bodyM = new THREE.MeshLambertMaterial({ color });
  const L = { body: [], glass: [], tire: [], head: [], tail: [] };
  const b = (k, w, h, d, x, y, z) => { const geo = new THREE.BoxGeometry(w, h, d); geo.translate(x, y, z); L[k].push(geo); };
  b('body', 4.2, 0.75, 1.7, 0, 0.62, 0);
  b('body', 2.3, 0.62, 1.52, -0.25, 1.3, 0);
  b('glass', 2.2, 0.48, 1.54, -0.25, 1.32, 0);
  b('glass', 0.05, 0.46, 1.4, 0.92, 1.3, 0);
  for (const x of [-1.35, 1.35]) for (const z of [-0.78, 0.78]) { const c = new THREE.CylinderGeometry(0.32, 0.32, 0.22, 10); c.rotateX(Math.PI / 2); c.translate(x, 0.32, z); L.tire.push(c); }
  for (const z of [-0.6, 0.6]) { b('head', 0.05, 0.14, 0.32, 2.11, 0.75, z); b('tail', 0.05, 0.12, 0.3, -2.11, 0.78, z); }
  const mats = { body: bodyM, glass: new THREE.MeshLambertMaterial({ color: 0x2a2a33 }), tire: new THREE.MeshLambertMaterial({ color: 0x1a1a1a }),
    head: new THREE.MeshBasicMaterial({ color: 0xfff1d0, toneMapped: false }), tail: new THREE.MeshBasicMaterial({ color: 0xd8200f, toneMapped: false }) };
  for (const [k, geos] of Object.entries(L)) { const m = new THREE.Mesh(mergeGeometries(geos), mats[k]); m.castShadow = k === 'body'; g.add(m); }
  return g;
}

export class Traffic {
  constructor(route, crossing) {
    this.route = route; this.crossing = crossing;
    this.group = new THREE.Group();
    const colors = [0xf0efe9, 0x9a2a2a, 0x2c3e5a, 0xc8c0a8, 0x3a3a3a, 0xe0e0e0];
    // 國道車輛：東行走北車道、西行走南車道（日本靠左行駛）
    this.road = [
      { dir: 1, d: 9.6, v: 13, off: 0 }, { dir: 1, d: 9.6, v: 12, off: 640 },
      { dir: -1, d: 14.4, v: 14, off: 200 }, { dir: -1, d: 14.4, v: 12.5, off: 900 },
    ].map((c, i) => ({ ...c, mesh: makeCarMesh(colors[i]) }));
    this.road.forEach((c) => this.group.add(c.mesh));
    // 小路：由北往南下坡、經過平交道後左轉進國道（東行）
    const cx = CROSS_X + 1.35, z0 = zc(CROSS_X);
    const pts = [new THREE.Vector3(cx, 0, z0 - 70), new THREE.Vector3(cx, 0, z0 - 20), new THREE.Vector3(cx, 0, z0 - 6), new THREE.Vector3(cx, 0, z0 + 4),
      new THREE.Vector3(cx + 2.5, 0, z0 + 8.2), new THREE.Vector3(cx + 9, 0, zc(cx + 9) + 9.6), new THREE.Vector3(cx + 40, 0, zc(cx + 40) + 9.6), new THREE.Vector3(cx + 600, 0, zc(cx + 600) + 9.6)];
    this.path = new THREE.CatmullRomCurve3(pts, false, 'centripetal');
    this.pathLen = this.path.getLength();
    // 停止線位置（車頭停在 d = -6.9）
    let sStop = 0; for (let i = 0; i <= 2000; i++) { const p = this.path.getPointAt(i / 2000); if (p.z - z0 > -6.9 - 2.1) sStop = (i / 2000) * this.pathLen; else continue; break; }
    this.sStop = sStop;
    this.side = [0, 1].map((i) => ({ mesh: makeCarMesh([0xd8d2c0, 0x40566e][i]) }));
    this.side.forEach((c) => this.group.add(c.mesh));
    this.simulate();
  }

  // 以固定步長在一個週期內模擬小路車輛（遇遮斷桿未升起即停在線外、後車排隊），結果查表，畫面仍只由 t 決定
  simulate() {
    const r = this.route, cr = this.crossing, dt = 1 / 30;
    const spawns = [r.tWarn - 6.5, r.tWarn - 2.5, r.tCrossClear + 26];
    this.tracks = spawns.map(() => ({ t0: 0, s: [] }));
    const cars = spawns.map((t0, i) => ({ t0, s: -1, v: 0, done: false, i }));
    const tEnd = Math.max(...spawns) + 90;
    for (let t = Math.min(...spawns); t < tEnd; t += dt) {
      const st = cr.state(t);
      const gateClosed = st.warn || st.up < 1;
      cars.forEach((c, k) => {
        if (t < c.t0) return;
        if (c.s < 0) { c.s = 0; c.v = 7; this.tracks[k].t0 = t; }
        let vmax = 8;
        if (c.s > this.sStop + 12) vmax = 12;
        if (gateClosed && c.s <= this.sStop + 0.05) vmax = Math.min(vmax, Math.sqrt(2 * 3.5 * Math.max(0, this.sStop - c.s)));
        const lead = cars.find((o, j) => j < k && o.s > c.s && o.s >= 0 && !o.done);
        if (lead) vmax = Math.min(vmax, Math.sqrt(2 * 3.5 * Math.max(0, lead.s - 6.8 - c.s)));
        c.v = c.v < vmax ? Math.min(vmax, c.v + 2.5 * dt) : Math.max(vmax, c.v - 5 * dt);
        c.s += c.v * dt;
        if (c.s > this.pathLen - 1) c.done = true;
        this.tracks[k].s.push(Math.min(c.s, this.pathLen - 1));
      });
    }
    this.dt = dt;
  }

  update(t) {
    const r = this.route, P = r.P, tm = ((t % P) + P) % P;
    for (const c of this.road) {
      const span = 2 * (X_PORTAL + 20);
      const u = (((c.off + c.v * t) % span) + span) % span;
      const x = c.dir > 0 ? -(X_PORTAL + 20) + u : (X_PORTAL + 20) - u;
      c.mesh.position.set(x, G + 0.03, zc(x) + c.d);
      c.mesh.rotation.y = yawAt(x) + (c.dir > 0 ? 0 : Math.PI);
    }
    // 小路車（只用前兩條軌跡，第三台車重用第一個模型）
    this.side.forEach((c) => (c.mesh.visible = false));
    this.tracks.forEach((tr, k) => {
      const mesh = this.side[k % 2].mesh;
      const i = (tm - tr.t0) / this.dt;
      if (i < 0 || i >= tr.s.length - 1 || mesh.visible) return;
      const s = tr.s[Math.floor(i)] + (tr.s[Math.floor(i) + 1] - tr.s[Math.floor(i)]) * (i % 1);
      const u = s / this.pathLen;
      const p = this.path.getPointAt(u), tg = this.path.getTangentAt(u);
      const d = p.z - zc(p.x);
      const y = Math.abs(d) < 8 && Math.abs(p.x - CROSS_X) < 4 ? streetY(d) : d < -14 ? streetY(d) + 0.08 : G + 0.03;
      mesh.position.set(p.x, y, p.z);
      mesh.rotation.y = Math.atan2(-tg.z, tg.x);
      mesh.visible = true;
    });
  }
}
