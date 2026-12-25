import * as THREE from 'three';
import { G, RAIL_Y, zc, SUN_DIR, SUN_AZ_DIR, ENOSHIMA_POS, FUJI_POS, X_PORTAL, CROSS_X } from './config.js';
import { fbm, lerp, smoothstep, clamp, mulberry32, SEED } from './util.js';

// ---- 顯示色空間（sRGB）的霧／地平線色：天空、海面、所有物件共用，色調才會一致 ----
const hex = (h) => new THREE.Vector3(((h >> 16) & 255) / 255, ((h >> 8) & 255) / 255, (h & 255) / 255);
const v3 = (h) => { const v = hex(h); return `vec3(${v.x.toFixed(4)},${v.y.toFixed(4)},${v.z.toFixed(4)})`; };
const f = (n) => n.toFixed(5);
export const HAZE_GLSL = `
const vec3 SUN_DIR = vec3(${f(SUN_DIR.x)},${f(SUN_DIR.y)},${f(SUN_DIR.z)});
const vec3 SUN_AZ = vec3(${f(SUN_AZ_DIR.x)},0.0,${f(SUN_AZ_DIR.z)});
vec3 hazeColor(vec3 d){
  vec3 dxz = normalize(vec3(d.x, 0.0, d.z) + vec3(1e-5));
  float s = dot(dxz, SUN_AZ);
  vec3 base = mix(${v3(0xb998b0)}, ${v3(0xeaa98a)}, smoothstep(-1.0, 0.35, s));
  base = mix(base, ${v3(0xffc27c)}, pow(max(s, 0.0), 4.0));
  float up = clamp(d.y * 4.0, 0.0, 1.0);
  return mix(base, base * vec3(0.86, 0.84, 0.95), up);
}`;

// 覆寫 three 的霧 shader chunk：距離指數霧＋依視線方向的地平線色
THREE.ShaderChunk.fog_pars_vertex = `#ifdef USE_FOG\n varying vec3 vFogDir;\n#endif`;
THREE.ShaderChunk.fog_vertex = `#ifdef USE_FOG\n vFogDir = transpose(mat3(viewMatrix)) * mvPosition.xyz;\n#endif`;
THREE.ShaderChunk.fog_pars_fragment = `#ifdef USE_FOG\n uniform vec3 fogColor; varying vec3 vFogDir; uniform float fogNear; uniform float fogFar;\n ${HAZE_GLSL}\n#endif`;
THREE.ShaderChunk.fog_fragment = `#ifdef USE_FOG
  float fdist = length(vFogDir);
  float fogFactor = 1.0 - exp(-pow(max(fdist - fogNear, 0.0) / fogFar, 1.35));
  gl_FragColor.rgb = mix(gl_FragColor.rgb, hazeColor(vFogDir / max(fdist, 1e-4)), fogFactor);
#endif`;
export const FOG_NEAR = 30, FOG_FAR = 3000;

// ---------------- 天空 ----------------
export function makeSky() {
  const mat = new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false,
    uniforms: { uTime: { value: 0 } },
    vertexShader: `varying vec3 vDir; void main(){ vDir = position; vec4 p = projectionMatrix * modelViewMatrix * vec4(position,1.0); gl_Position = p.xyww; }`,
    fragmentShader: `precision highp float; varying vec3 vDir; uniform float uTime;
      ${HAZE_GLSL}
      float h21(vec2 p){ p = fract(p*vec2(123.34, 456.21)); p += dot(p, p+45.32); return fract(p.x*p.y); }
      float vn(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.0-2.0*f);
        return mix(mix(h21(i),h21(i+vec2(1,0)),f.x), mix(h21(i+vec2(0,1)),h21(i+vec2(1,1)),f.x), f.y); }
      void main(){
        vec3 d = normalize(vDir);
        float h = d.y;
        vec3 col = hazeColor(d);
        col = mix(col, ${v3(0xe59f95)}, smoothstep(0.02, 0.16, h));
        col = mix(col, ${v3(0x7599ae)}, smoothstep(0.12, 0.42, h));
        col = mix(col, ${v3(0x325775)}, smoothstep(0.40, 1.0, h));
        float cs = dot(d, SUN_DIR);
        vec3 glow = ${v3(0xffc880)};
        col += glow * (pow(max(cs,0.0), 10.0) * 0.30 + pow(max(cs,0.0), 120.0) * 0.45);
        // 低空雲條
        float az = atan(d.x, d.z);
        float n = vn(vec2(az * 9.0, h * 70.0)) * 0.6 + vn(vec2(az * 23.0 + 3.0, h * 160.0)) * 0.4;
        float band = smoothstep(0.015, 0.05, h) * (1.0 - smoothstep(0.12, 0.22, h));
        float cl = smoothstep(0.58, 0.82, n) * band;
        vec3 ccol = mix(${v3(0x9a7090)}, ${v3(0xffb27a)}, pow(max(dot(normalize(vec3(d.x,0.0,d.z)), SUN_AZ),0.0), 3.0));
        col = mix(col, ccol, cl * 0.55);
        // 太陽本體
        float disc = smoothstep(0.99962, 0.99975, cs);
        col = mix(min(col,vec3(1.,.85,.68)), ${v3(0xfff1cf)}, disc);
        col = mix(col, hazeColor(d), 1.0 - smoothstep(-0.02, 0.01, h)); // 地平線以下
        gl_FragColor = vec4(min(col, vec3(1.0)), 1.0);
      }`,
  });
  const m = new THREE.Mesh(new THREE.SphereGeometry(8000, 32, 16), mat);
  m.frustumCulled = false; m.renderOrder = -10;
  return m;
}

// ---------------- 海面 shader（波紋＋夕陽金色反光帶，無反射/折射貼圖） ----------------
export function makeSea() {
  const lin = (h) => new THREE.Color(h); // ColorManagement 會轉為線性
  const mat = new THREE.ShaderMaterial({
    fog: false,
    uniforms: {
      uTime: { value: 0 },
      uDeep: { value: lin(0x2b3554) }, uShallow: { value: lin(0x52687e) },
      uSkyLo: { value: lin(0xe9a587) }, uSkyHi: { value: lin(0x8f86c2) },
      uSun: { value: lin(0xffc070) },
    },
    vertexShader: `varying vec3 vW; void main(){ vec4 w = modelMatrix * vec4(position,1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`,
    fragmentShader: `precision highp float;
      varying vec3 vW; uniform float uTime; uniform vec3 uDeep, uShallow, uSkyLo, uSkyHi, uSun;
      ${HAZE_GLSL}
      vec2 wv(vec2 p, vec2 dir, float k, float a, float w){ float ph = dot(p, dir) * k + uTime * w; return dir * (a * k * cos(ph)); }
      void main(){
        vec3 toCam = cameraPosition - vW; float dist = length(toCam); vec3 V = toCam / dist;
        vec2 p = vW.xz;
        float near = 1.0 / (1.0 + dist * 0.006);
        vec2 g = vec2(0.0);
        g += wv(p, normalize(vec2(-0.30, -1.0)), 0.060, 0.30, 0.9);
        g += wv(p, normalize(vec2(0.45, -1.0)), 0.097, 0.17, 1.2);
        g += wv(p, normalize(vec2(-0.7, -0.8)), 0.151, 0.10, 1.5);
        g += wv(p, normalize(vec2(-0.9, -0.4)), 0.230, 0.07 * (0.5 + 0.5 * near), 1.9);
        g += wv(p, normalize(vec2(0.8, -0.6)), 0.47, 0.055 * (0.3 + 0.7 * near), 2.7);
        g += wv(p, normalize(vec2(-0.2, 1.0)), 0.93, 0.026 * near, 3.9);
        g += wv(p, normalize(vec2(0.95, 0.3)), 1.9, 0.012 * near, 5.3);
        vec3 N = normalize(vec3(-g.x, 1.0, -g.y));
        vec3 R = reflect(-V, N);
        float fres = 0.02 + 0.98 * pow(1.0 - max(dot(N, V), 0.0), 5.0);
        vec3 sky = mix(uSkyLo, uSkyHi, clamp(R.y * 2.2, 0.0, 1.0));
        float rs = max(dot(R, SUN_DIR), 0.0);
        sky += uSun * (pow(rs, 12.0) * 0.9);
        float shore = smoothstep(110.0, 40.0, vW.z);
        vec3 water = mix(uDeep, uShallow, shore * 0.6) * (0.55 + 0.45 * max(N.y, 0.0));
        vec3 col = mix(water, sky, clamp(fres, 0.0, 1.0));
        // 夕陽反光帶：寬帶 + 近處閃爍
        col += uSun * (pow(rs, 52.0) * 1.25 + pow(rs, 180.0) * (1.1+.85*sin(p.y*5.6+uTime)) + pow(rs, 900.0) * 6.0 * near);
        float crest=sin(p.y*2.4+p.x*.58+uTime*1.7+sin(p.x*.7+uTime));
        col+=vec3(.55,.46,.31)*smoothstep(.95,1.,crest)*smoothstep(.022,.078,g.y)*near;
        gl_FragColor = vec4(col, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
        float fogF = 1.0 - exp(-pow(max(dist - 30.0, 0.0) / 3000.0, 1.35));
        gl_FragColor.rgb = mix(gl_FragColor.rgb, hazeColor(-V), fogF);
      }`,
  });
  const geo = new THREE.PlaneGeometry(18000, 9000, 1, 1);
  geo.rotateX(-Math.PI / 2);
  geo.translate(0, 0, 4500 + 20);
  const m = new THREE.Mesh(geo, mat);
  m.renderOrder = -5;
  return m;
}

// 平交道小路的高度剖面（沿 d）
export function streetY(d) {
  if (d < -14) return G + (-14 - d) * 0.12;
  if (d < -5.5) return G + 0.03;
  if (d < -2.4) return lerp(G + 0.03, RAIL_Y - 0.03, (d + 5.5) / 3.1);
  if (d < 2.4) return RAIL_Y - 0.03;
  if (d < 5.2) return lerp(RAIL_Y - 0.03, G + 0.03, (d - 2.4) / 2.8);
  return G + 0.03;
}

// ---------------- 地形高度 ----------------
export function heightAt(x, z) {
  const d = z - zc(x);
  let y;
  if (d > 17.5) {
    if (d < 20) y = lerp(G, 1.3, (d - 17.5) / 2.5);
    else if (d < 52) y = lerp(1.3, -0.15, (d - 20) / 32);
    else y = lerp(-0.15, -4, clamp((d - 52) / 60, 0, 1));
  } else if (d > -14) {
    y = G;
  } else {
    const u = -14 - d;
    const n = fbm(x / 150 + 7.3, z / 150 + 1.1, 4);
    const prof = 1 - Math.exp(-u / 60);
    y = G + smoothstep(0, 6, u) * 1.2 + prof * (28 + 55 * n) + (fbm(x / 35, z / 35, 3) - 0.5) * 6 * smoothstep(5, 30, u);
  }
  // 平交道小路沿線整平
  const sx = Math.abs(x - CROSS_X);
  if (sx < 12 && d < -14) y = lerp(y, streetY(d) - 0.06, 1 - smoothstep(4.5, 12, sx));
  // 兩端岬角（隧道上方的山）
  const ax = Math.abs(x);
  const k = smoothstep(X_PORTAL + 4, X_PORTAL + 30, ax) * (1 - smoothstep(820, 1000, ax));
  if (k > 0) {
    const cliff = 1 - smoothstep(19, 46, d);
    const hh = lerp(-4, G + 24 + 14 * fbm(x / 60, z / 60, 3), cliff);
    y = lerp(y, Math.max(y, hh), k);
  }
  return y;
}

// 非均勻格點地形（海岸附近較密）
export function makeTerrain() {
  const xs = [];
  for (let x = -1800; x < -660; x += 30) xs.push(x);
  for (let x = -660; x <= 660; x += 6) xs.push(x);
  for (let x = 690; x <= 1800; x += 30) xs.push(x);
  const zs = [];
  for (let z = 150; z > 44; z -= 6) zs.push(z);
  for (let z = 44; z > 16; z -= 1.5) zs.push(z);
  for (let z = 16; z > -14; z -= 3) zs.push(z);
  for (let z = -14; z > -130; z -= 5) zs.push(z);
  for (let z = -130; z >= -1000; z -= 20) zs.push(z);
  const nx = xs.length, nz = zs.length;
  const pos = new Float32Array(nx * nz * 3), col = new Float32Array(nx * nz * 3);
  const c = new THREE.Color();
  const C = {
    gravel: new THREE.Color(0x8f8676), wall: new THREE.Color(0xa59e94), sand: new THREE.Color(0xd9bd90),
    wet: new THREE.Color(0x9d8668), under: new THREE.Color(0x5d5f58), grass: new THREE.Color(0x5d7340),
    forest: new THREE.Color(0x34492b), lowgreen: new THREE.Color(0x6f7a4c), rock: new THREE.Color(0x6e6150),
  };
  let p = 0;
  for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
    const x = xs[i], z = zs[j], y = heightAt(x, z);
    pos[p] = x; pos[p + 1] = y; pos[p + 2] = z;
    const d = z - zc(x);
    const n = fbm(x / 40, z / 40, 3);
    if (y > G + 1.5 || (Math.abs(x) > X_PORTAL + 6 && d < 19)) {
      c.copy(C.lowgreen).lerp(C.grass, smoothstep(G + 2, G + 15, y));
      c.lerp(C.forest, smoothstep(0.42, 0.62, n) * smoothstep(G + 5, G + 20, y));
      if (Math.abs(x) > X_PORTAL && d > 12) c.lerp(C.rock, smoothstep(12, 30, d) * 0.8);
    } else if (d > 17.5) {
      if (d < 20.2) c.copy(C.wall);
      else if (d < 44) c.copy(C.sand).lerp(C.wet, 0.15 * n);
      else if (d < 52) c.copy(C.sand).lerp(C.wet, smoothstep(44, 50, d));
      else c.copy(C.wet).lerp(C.under, smoothstep(52, 70, d));
    } else {
      c.copy(C.gravel).multiplyScalar(0.85 + 0.3 * n);
      if (d < -3.6) c.lerp(C.lowgreen, 0.75);
      if (d < -9) c.lerp(C.lowgreen, smoothstep(-9, -14, d));
    }
    col[p] = c.r; col[p + 1] = c.g; col[p + 2] = c.b;
    p += 3;
  }
  const idx = [];
  for (let j = 0; j < nz - 1; j++) for (let i = 0; i < nx - 1; i++) {
    const a = j * nx + i, b = a + 1, cc = a + nx, dd = cc + 1;
    idx.push(a, b, cc, b, dd, cc);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  const m = new THREE.Mesh(geo, new THREE.MeshLambertMaterial({ vertexColors: true }));
  m.receiveShadow = true;
  return m;
}

// ---------------- 江ノ島剪影＋燈塔、富士山剪影 ----------------
export function makeEnoshima() {
  const g = new THREE.Group();
  const rnd = mulberry32(SEED + 7);
  const geo = new THREE.SphereGeometry(1, 40, 12, 0, Math.PI * 2, 0, Math.PI / 2);
  const pa = geo.attributes.position;
  for (let i = 0; i < pa.count; i++) {
    const x = pa.getX(i), y = pa.getY(i), z = pa.getZ(i);
    const n = fbm(x * 2 + 5, z * 2 + 9, 3);
    const s = 0.85 + 0.35 * n;
    pa.setXYZ(i, x * 380 * (x < 0 ? 1.15 : 1), Math.pow(Math.max(y, 0), 0.7) * 58 * s, z * 170);
  }
  geo.computeVertexNormals();
  const mat = new THREE.MeshLambertMaterial({ color: 0x2f3b33 });
  const island = new THREE.Mesh(geo, mat);
  g.add(island);
  // 長堤（低矮的橋）
  const bridge = new THREE.Mesh(new THREE.BoxGeometry(900, 3, 8), new THREE.MeshLambertMaterial({ color: 0x4a4640 }));
  bridge.position.set(500, 2, -250); bridge.rotation.y = -0.5; g.add(bridge);
  // 細長燈塔
  const tm = new THREE.MeshLambertMaterial({ color: 0x5a5560 });
  const shaft = new THREE.Mesh(new THREE.CylinderGeometry(3.2, 4.5, 52, 8), tm); shaft.position.set(-40, 55 + 26, 10);
  const deck = new THREE.Mesh(new THREE.CylinderGeometry(8, 6, 6, 10), tm); deck.position.set(-40, 55 + 54, 10);
  const top = new THREE.Mesh(new THREE.CylinderGeometry(2.2, 3, 10, 8), tm); top.position.set(-40, 55 + 62, 10);
  g.add(shaft, deck, top);
  const lamp = new THREE.Mesh(new THREE.SphereGeometry(3.2, 8, 6), new THREE.MeshBasicMaterial({ color: 0xffe2a8 }));
  lamp.position.set(-40, 55 + 66, 10); g.add(lamp);
  // 小樹叢起伏
  for (let i = 0; i < 18; i++) {
    const b = new THREE.Mesh(new THREE.SphereGeometry(1, 8, 5), mat);
    const a = rnd() * Math.PI * 2, r = rnd() * 0.6;
    b.position.set(Math.cos(a) * r * 330, 42 + rnd() * 10, Math.sin(a) * r * 140);
    b.scale.set(50 + rnd() * 50, 14 + rnd() * 8, 40 + rnd() * 30);
    g.add(b);
  }
  g.position.copy(ENOSHIMA_POS);
  g.rotation.y = 0.35;
  g.userData.lamp = lamp;
  return g;
}

export function makeFuji() {
  const pts = [];
  for (let i = 0; i <= 24; i++) {
    const u = i / 24; // 0 = 山頂
    const r = 60 + Math.pow(u, 1.8) * 1700;
    const y = 280 * (1 - u) - 20 * u;
    pts.push(new THREE.Vector2(r, y));
  }
  pts.unshift(new THREE.Vector2(0, 284));
  const geo = new THREE.LatheGeometry(pts, 36);
  const mat = new THREE.MeshLambertMaterial({ color: 0xa08ea0 });
  const m = new THREE.Mesh(geo, mat);
  m.position.copy(FUJI_POS);
  // 遠方低山
  const hills = new THREE.Group();
  hills.add(m);
  const rnd = mulberry32(SEED + 3);
  for (let i = 0; i < 6; i++) {
    const hgeo = new THREE.SphereGeometry(1, 16, 6, 0, Math.PI * 2, 0, Math.PI / 2);
    const h = new THREE.Mesh(hgeo, new THREE.MeshLambertMaterial({ color: 0x5d5a70 }));
    const a = 0.08 + i * 0.11;
    h.position.set(-Math.cos(a) * 4600, -5, -Math.sin(a) * 4600);
    h.scale.set(900 + rnd() * 600, 90 + rnd() * 80, 500);
    hills.add(h);
  }
  return hills;
}

export function makeLights(scene) {
  const hemi = new THREE.HemisphereLight(0xa99be0, 0xc48a60, 1.15);
  scene.add(hemi);
  scene.add(new THREE.AmbientLight(0xffc9a0, 0.3));
  const fill = new THREE.DirectionalLight(0x9a90d0, 0.55); // 天空散射補光（東北方）
  fill.position.set(300, 400, -300); scene.add(fill);
  const sun = new THREE.DirectionalLight(0xffb070, 3.4);
  sun.castShadow = true;
  sun.shadow.mapSize.set(1024, 1024);
  const sc = sun.shadow.camera;
  sc.left = -70; sc.right = 70; sc.top = 70; sc.bottom = -70; sc.near = 1; sc.far = 900;
  sun.shadow.bias = -0.0006; sun.shadow.normalBias = 0.6;
  scene.add(sun, sun.target);
  return { hemi, sun };
}
