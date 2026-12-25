import { cabinMaterials, bench, exteriorGlass } from './cabin.js';
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { RAIL_Y } from './config.js';

// 兩節編組小型電車：深綠＋奶油色，暖色車窗，單臂集電弓。全為基本幾何體合併而成。
const MAT = {
  green: new THREE.MeshLambertMaterial({ color: 0x2b6a47 }),
  cream: new THREE.MeshLambertMaterial({ color: 0xf3e9c8 }),
  roof: new THREE.MeshLambertMaterial({ color: 0x8f8d88 }),
  dark: new THREE.MeshLambertMaterial({ color: 0x262626 }),
  metal: new THREE.MeshLambertMaterial({ color: 0x55575a }),
  frame: new THREE.MeshLambertMaterial({ color: 0x3a3936 }),
  window: exteriorGlass(),
  cabglass: new THREE.MeshBasicMaterial({ color: 0x6a4c2e, toneMapped: false }),
  head: new THREE.MeshBasicMaterial({ color: 0xfff6dc, toneMapped: false }),
  tailOn: new THREE.MeshBasicMaterial({ color: 0xff2a14, toneMapped: false }),
  off: new THREE.MeshBasicMaterial({ color: 0x5a4a44 }),
  // 車廂內裝（自發光，供車窗視角）
  inCeil: new THREE.MeshBasicMaterial({ color: 0xe9dcc0 }),
  inLight: new THREE.MeshBasicMaterial({ color: 0xfff3d8 }),
  inSeatBase: new THREE.MeshPhongMaterial({color:0x837568,shininess:36}),
  ...cabinMaterials(),
};

// 車窗與車門窗開口（x 中心, 寬）：車身外板與內裝共用，確保對位
const DOORS = [-2.9, 2.9];
const OPEN = [
  [-5.25, 0.9], [-4.2, 0.9],
  [-3.17, 0.46], [-2.63, 0.46],
  [-1.65, 0.95], [-0.55, 0.95], [0.55, 0.95], [1.65, 0.95],
  [2.63, 0.46], [3.17, 0.46],
  [4.2, 0.9], [5.25, 0.9],
];
const WIN_Y0 = 2.26, WIN_Y1 = 2.98;
const HALF_W = 1.25, HALF_L = 6.2;

function box(list, key, w, h, d, x, y, z, rx = 0, ry = 0, rz = 0) {
  const g = new THREE.BoxGeometry(w, h, d);
  if (rx || ry || rz) g.applyMatrix4(new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(rx, ry, rz)));
  g.translate(x, y, z);
  (list[key] ||= []).push(g);
}
// 只朝外的平面（車內看出去時會被背面剔除）
function face(list, key, w, h, x, y, z, sz) {
  const g = new THREE.PlaneGeometry(w, h);
  if (sz < 0) g.rotateY(Math.PI);
  g.translate(x, y, z);
  (list[key] ||= []).push(g);
}
function endFace(list, key, w, h, x, y, z, sx) {
  const g = new THREE.PlaneGeometry(w, h);
  g.rotateY(sx > 0 ? Math.PI / 2 : -Math.PI / 2);
  g.translate(x, y, z);
  (list[key] ||= []).push(g);
}
function cyl(list, key, r, h, x, y, z, axis = 'z', seg = 12) {
  const g = new THREE.CylinderGeometry(r, r, h, seg);
  if (axis === 'z') g.rotateX(Math.PI / 2); else if (axis === 'x') g.rotateZ(Math.PI / 2);
  g.translate(x, y, z);
  (list[key] ||= []).push(g);
}
function beam(list, key, a, b, t, z) {
  const dx = b.x - a.x, dy = b.y - a.y, len = Math.hypot(dx, dy);
  const g = new THREE.BoxGeometry(len, t, t);
  g.rotateZ(Math.atan2(dy, dx));
  g.translate((a.x + b.x) / 2, (a.y + b.y) / 2, z);
  (list[key] ||= []).push(g);
}
function build(list, group, { cast = true } = {}) {
  for (const [k, geos] of Object.entries(list)) {
    const m = new THREE.Mesh(mergeGeometries(geos), MAT[k]);
    m.castShadow = cast && !(MAT[k] instanceof THREE.MeshBasicMaterial);
    m.receiveShadow = !(MAT[k] instanceof THREE.MeshBasicMaterial);
    group.add(m);
  }
}

let glowTex = null;
export function glowTexture() {
  if (glowTex) return glowTex;
  const c = document.createElement('canvas'); c.width = c.height = 64;
  const x = c.getContext('2d');
  const gr = x.createRadialGradient(32, 32, 0, 32, 32, 32);
  gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.25, 'rgba(255,255,255,0.55)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
  x.fillStyle = gr; x.fillRect(0, 0, 64, 64);
  glowTex = new THREE.CanvasTexture(c);
  return glowTex;
}
export function glowSprite(color, size) {
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTexture(), color, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, fog: true }));
  s.scale.set(size, size, 1);
  return s;
}

function makeCar({ front, rear, panto }) {
  const g = new THREE.Group();
  const L = {};
  // 台車與車輪
  for (const bx of [-4.4, 4.4]) {
    box(L, 'dark', 2.3, 0.34, 1.9, bx, 0.58, 0);
    for (const ax of [-0.95, 0.95]) for (const z of [-0.6, 0.6]) cyl(L, 'metal', 0.36, 0.12, bx + ax, 0.36, z, 'z', 14);
  }
  // 床下機器與台枠
  box(L, 'dark', 11.6, 0.42, 2.2, 0, 0.92, 0);
  for (const ex of [-1.6, 1.3]) box(L, 'frame', 1.8, 0.42, 1.7, ex, 0.62, 0);
  // 車身：側板以朝外平面組成並留出窗洞（車窗視角才看得出去）
  const sorted = [...OPEN].sort((a, b) => a[0] - b[0]);
  for (const sz of [-1, 1]) {
    const z = sz * HALF_W;
    face(L, 'green', 12.4, 1.05, 0, 1.6, z, sz);
    face(L, 'cream', 12.4, WIN_Y0 - 2.125, 0, (2.125 + WIN_Y0) / 2, z, sz);
    face(L, 'cream', 12.4, 3.575 - WIN_Y1, 0, (WIN_Y1 + 3.575) / 2, z, sz);
    let prev = -HALF_L;
    for (const [ox, w] of sorted) { const a = ox - w / 2; if (a - prev > 0.005) face(L, 'cream', a - prev, WIN_Y1 - WIN_Y0, (a + prev) / 2, (WIN_Y0 + WIN_Y1) / 2, z, sz); prev = ox + w / 2; }
    face(L, 'cream', HALF_L - prev, WIN_Y1 - WIN_Y0, (HALF_L + prev) / 2, (WIN_Y0 + WIN_Y1) / 2, z, sz);
    face(L, 'green', 12.42, 0.07, 0, 2.17, sz * (HALF_W + 0.004), sz);
  }
  for (const sx of [-1, 1]) {
    endFace(L, 'green', 2.5, 1.05, sx * HALF_L, 1.6, 0, sx);
    endFace(L, 'cream', 2.5, 1.45, sx * HALF_L, 2.85, 0, sx);
  }
  // 屋頂（階梯狀近似圓弧）
  box(L, 'roof', 12.3, 0.16, 2.38, 0, 3.64, 0);
  box(L, 'roof', 12.1, 0.12, 1.9, 0, 3.76, 0);
  box(L, 'roof', 11.7, 0.08, 1.2, 0, 3.85, 0);
  box(L, 'roof', 2.0, 0.3, 1.3, panto ? 3.0 : -1.5, 4.0, 0); // 屋頂冷氣
  // 側窗與車門（兩側）
  for (const sz of [-1, 1]) {
    const z = sz * (HALF_W + 0.006);
    for (const [ox, w] of OPEN) {
      for (const [fw, fh, fx, fy] of [[w + 0.08, 0.04, ox, WIN_Y0 - 0.02], [w + 0.08, 0.04, ox, WIN_Y1 + 0.02], [0.04, WIN_Y1 - WIN_Y0, ox - w / 2 - 0.02, (WIN_Y0 + WIN_Y1) / 2], [0.04, WIN_Y1 - WIN_Y0, ox + w / 2 + 0.02, (WIN_Y0 + WIN_Y1) / 2]])
        face(L, 'frame', fw, fh, fx, fy, sz * (HALF_W + 0.003), sz);
      face(L, 'window', w, WIN_Y1 - WIN_Y0, ox, (WIN_Y0 + WIN_Y1) / 2, z, sz);
    }
    for (const dx of DOORS) {
      for (const [fw, fh, fx, fy] of [[0.035, 1.9, dx - 0.57, 2.07], [0.035, 1.9, dx + 0.57, 2.07], [0.035, 1.9, dx, 2.07], [1.17, 0.035, dx, 3.02]])
        face(L, 'frame', fw, fh, fx, fy, sz * (HALF_W + 0.005), sz);
    }
  }
  // 車端
  const cabEnd = (ex, lit) => {
    const s = Math.sign(ex), x = ex + s * 0.005;
    box(L, 'frame', 0.012, 0.88, 2.0, x, 2.62, 0);
    box(L, 'cabglass', 0.014, 0.78, 0.86, x + s * 0.003, 2.62, 0);
    for (const z of [-0.68, 0.68]) box(L, 'cabglass', 0.014, 0.78, 0.48, x + s * 0.003, 2.62, z);
    box(L, 'frame', 0.03, 0.22, 0.9, x, 3.22, 0); // 行先表示器（無字）
    box(L, 'dark', 0.3, 0.24, 2.3, ex + s * 0.15, 1.0, 0); // 排障器
    box(L, 'metal', 0.5, 0.16, 0.3, ex + s * 0.25, 0.86, 0); // 連結器
    for (const z of [-0.78, 0.78]) {
      cyl(L, lit === 'head' ? 'head' : 'off', 0.13, 0.06, x + s * 0.02, 1.68, z, 'x', 14);
      cyl(L, lit === 'tail' ? 'tailOn' : 'off', 0.07, 0.06, x + s * 0.02, 1.68, z + (z > 0 ? -0.3 : 0.3), 'x', 10);
    }
  };
  if (front) cabEnd(HALF_L, 'head');
  if (rear) cabEnd(-HALF_L, 'tail');
  // 連接部（幌）
  if (!front) box(L, 'frame', 0.5, 2.3, 1.3, HALF_L + 0.25, 2.2, 0);
  // 集電弓（單臂）
  if (panto) {
    const x0 = -3.2;
    box(L, 'metal', 1.3, 0.1, 1.0, x0, 3.97, 0);
    for (const z of [-0.4, 0.4]) for (const xx of [-0.5, 0.5]) cyl(L, 'cream', 0.06, 0.12, x0 + xx, 3.93, z, 'y', 6);
    const A = { x: x0 + 0.55, y: 4.04 }, B = { x: x0 - 0.75, y: 4.55 }, C = { x: x0 + 0.25, y: RAIL_Y * 0 + 4.97 };
    for (const z of [-0.22, 0.22]) beam(L, 'metal', A, B, 0.06, z);
    beam(L, 'metal', B, C, 0.045, 0);
    box(L, 'metal', 0.12, 0.05, 1.6, C.x, C.y, 0);
    box(L, 'metal', 0.1, 0.04, 0.3, C.x, C.y - 0.05, 0.92, 0.5, 0, 0);
    box(L, 'metal', 0.1, 0.04, 0.3, C.x, C.y - 0.05, -0.92, -0.5, 0, 0);
  }
  build(L, g);

  // 燈光光暈
  const glows = [];
  if (front) for (const z of [-0.78, 0.78]) { const s = glowSprite(0xfff0c8, 2.6); s.position.set(HALF_L + 0.3, 1.68, z); g.add(s); glows.push(s); }
  if (rear) for (const z of [-0.48, 0.48]) { const s = glowSprite(0xff3018, 0.9); s.position.set(-HALF_L - 0.2, 1.68, z); g.add(s); glows.push(s); }

  // 內裝（只在車窗視角顯示）
  const interior = new THREE.Group();
  if (front) {
    const I = {};
    const zi = HALF_W - 0.06;
    for (const sz of [-1, 1]) {
      box(I, 'inWall', 12.2, WIN_Y0 - 1.12, 0.02, 0, (1.12 + WIN_Y0) / 2, sz * zi);
      box(I, 'inWall', 12.2, 3.46 - WIN_Y1, 0.02, 0, (WIN_Y1 + 3.46) / 2, sz * zi);
      // 窗間柱
      const edges = [[-6.1, -6.1]];
      const sorted = [...OPEN].sort((a, b) => a[0] - b[0]);
      let prev = -6.1;
      for (const [ox, w] of sorted) { const a = ox - w / 2; if (a - prev > 0.01) box(I, 'inWall', a - prev, WIN_Y1 - WIN_Y0, 0.02, (a + prev) / 2, (WIN_Y0 + WIN_Y1) / 2, sz * zi); prev = ox + w / 2; }
      if (6.1 - prev > 0.01) box(I, 'inWall', 6.1 - prev, WIN_Y1 - WIN_Y0, 0.02, (6.1 + prev) / 2, (WIN_Y0 + WIN_Y1) / 2, sz * zi);
      for (const [ox, w] of OPEN) {
        // Inset rubber seals and paired vertical jambs.
        for(const edge of [-1,1]){
          box(I,'inSeal',.029,.74,.035,ox+edge*(w/2-.014),2.62,sz*(zi-.012));
          box(I,'inAlu',.023,.77,.047,ox+edge*(w/2+.013),2.62,sz*(zi-.019));
        }
        face(I,'inGlass',w,.72,ox,2.62,sz*zi,-sz);
        box(I, 'inAlu', w + 0.06, 0.05, 0.06, ox, WIN_Y0, sz * (zi - 0.02));
        box(I, 'inAlu', w + 0.06, 0.035, 0.04, ox, WIN_Y1, sz * (zi - 0.02));
        box(I, 'inAlu', 0.03, 0.72, 0.04, ox, (WIN_Y0 + WIN_Y1) / 2, sz * (zi - 0.02));
      }
      // Door leaves, bottom plates, upper tracks and recessed handles.
      for(const door of DOORS){
        for(const side of [-1,1]){
          const x=door+side*.286;
          box(I,'inPanel',.562,1.09,.023,x,1.691,sz*(zi-.024));
          box(I,'inAlu',.562,.12,.03,x,1.213,sz*(zi-.038));
          box(I,'inSeal',.042,.19,.04,x-side*.155,2.0,sz*(zi-.05));
          cyl(I,'inAlu',.014,.145,x-side*.155,2.,sz*(zi-.078),'y');
        }
        for(const edge of [-1,0,1]) box(I,'inSeal',.018,1.87,.048,door+.576*edge,2.08,sz*(zi-.039));
        box(I,'inAlu',1.21,.054,.072,door,3.022,sz*(zi-.035));
      }
      box(I,'inPanel',12.18,.095,.05,0,3.31,sz*(zi-.04));
      box(I,'inAlu',12.18,.016,.055,0,3.26,sz*(zi-.04));
      // 長椅
      for (const [a, b] of [[-5.9, -3.6], [-2.2, 2.2], [3.6, 5.9]]) {
        const cx = (a + b) / 2, L = b - a;
        box(I, 'inSeatBase', L, 0.42, 0.04, cx, 1.33, sz * (zi - 0.5));          // 椅下護板
        bench(I,a,b,sz,zi);
        for(const ex of [a,b]){
          cyl(I,'inAlu',.022,2.3,ex,2.3,sz*(zi-.52),'y',20);
          cyl(I,'inAlu',.021,.45,ex,1.92,sz*(zi-.3));
        }
      }
      cyl(I,'inAlu',.018,11.6,0,3.18,sz*.72,'x');
      for(let x=-5.2;x<=5.2;x+=.8){
        box(I,'inAlu',.026,.16,.014,x,3.1,sz*.72);
        const ring=new THREE.TorusGeometry(.068,.012,8,24);
        ring.translate(x,2.956,sz*.72);
        I.inAlu.push(ring);
      }
    }
    box(I, 'inFloor', 12.2, 0.04, 2.4, 0, 1.12, 0);
    box(I, 'inCeil', 12.2, 0.03, 2.4, 0, 3.47, 0);
    for (const z of [-0.45, 0.45]) box(I, 'inLight', 11.0, 0.03, 0.14, 0, 3.445, z);
    // End door
    box(I,'inSeal',.04,2.12,1.01,-6.10,2.2,0);
    box(I,'inPanel',.05,2.075,.96,-6.08,2.2,0);
    box(I,'inSeal',.055,.79,.74,-6.05,2.61,0);
    box(I,'inAlu',.068,.034,.22,-6.02,2.03,.28);
    box(I, 'inWall', 0.03, 2.4, 2.4, -6.15, 2.3, 0);
    box(I, 'inWall', 0.03, 2.4, 2.4, 6.15, 2.3, 0);
    build(I, interior, { cast: false });
    interior.visible = false;
    g.add(interior);
  }
  g.userData = { glows, interior };
  return g;
}

export class Train {
  constructor(route) {
    this.route = route;
    this.group = new THREE.Group();
    this.cars = [makeCar({ front: true, panto: true }), makeCar({ rear: true })];
    this.cars.forEach((c) => this.group.add(c));
    this._m = new THREE.Matrix4();
  }
  update(sF) {
    this.sF = sF;
    const poses = this.route.carPoses(sF);
    const up = new THREE.Vector3(0, 1, 0);
    poses.forEach((p, k) => {
      const X = p.fwd, Z = new THREE.Vector3().crossVectors(X, up).normalize(), Y = new THREE.Vector3().crossVectors(Z, X);
      this._m.makeBasis(X, Y, Z).setPosition(p.pos);
      const c = this.cars[k];
      c.matrixAutoUpdate = false; c.matrix.copy(this._m); c.matrixWorldNeedsUpdate = true;
      c.userData.pose = p;
    });
    this.poses = poses;
    this.hidden = this.route.hiddenS(sF) && this.route.hiddenS(sF - 25.3);
    this.group.visible = !this.hidden;
  }
  setInterior(v) { this.cars[0].userData.interior.visible = v; }
}
