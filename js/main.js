import { travel } from './cabin.js';
import * as THREE from 'three';
import { Route } from './route.js';
import { makeSky, makeSea, makeTerrain, makeEnoshima, makeFuji, makeLights, FOG_NEAR, FOG_FAR } from './world.js';
import { makeTrack } from './track.js';
import { Train } from './train.js';
import { makeStations, Crossing } from './stations.js';
import { makeTrees, makeHouses, makeFoam, makeBoats, makeBirds, Traffic } from './props.js';
import { Director, MODES, MODE_LABEL } from './director.js';
import { Sound, renderOffline, seaLevel, bellGain, AXLES, JOINT } from './audio.js';
import { SUN_DIR, zc, RAIL_Y, G, CROSS_X } from './config.js';

// ---------------- 參數 ----------------
const Q = new URLSearchParams(location.search);
const REELS = Q.get('reels') === '1';
const FIXED_T = Q.has('t') ? parseFloat(Q.get('t')) : null;   // 測試用：凍結在某時間
const FORCE_CAM = Q.get('cam');                                 // 測試用：強制鏡頭
const NO_AUTO = Q.get('noauto') === '1' || REELS || FIXED_T !== null; // 停用自動降級
if (REELS) document.body.classList.add('reels');
if (Q.get('clean') === '1') document.body.classList.add('clean');

const W = () => (REELS ? 1080 : window.innerWidth), H = () => (REELS ? 1920 : window.innerHeight);
const DPR_MAX = Math.min(window.devicePixelRatio || 1, 2);   // pixelRatio 上限 2
const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance', preserveDrawingBuffer: REELS || FIXED_T !== null });
renderer.setPixelRatio(REELS ? 1 : Q.has('dpr') ? Math.min(2, parseFloat(Q.get('dpr'))) : DPR_MAX);
renderer.setSize(W(), H(), !REELS);
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.0;
renderer.shadowMap.enabled = Q.get('shadows') !== '0';
renderer.shadowMap.type = THREE.PCFShadowMap;
renderer.autoClear = false;
renderer.info.autoReset = false;
document.getElementById('app').appendChild(renderer.domElement);

// ---------------- 場景 ----------------
const scene = new THREE.Scene();
scene.fog = new THREE.Fog(0xe2a385, FOG_NEAR, FOG_FAR);
const camera = new THREE.PerspectiveCamera(45, W() / H(), 0.3, 9000);

const route = new Route();
const sky = makeSky(); scene.add(sky);
const sea = makeSea(); scene.add(sea);
scene.add(makeTerrain());
scene.add(makeEnoshima());
scene.add(makeFuji());
const { sun } = makeLights(scene);
scene.add(makeTrack());
const train = new Train(route); scene.add(train.group);
scene.add(makeStations());
const crossing = new Crossing(route); scene.add(crossing.group);
scene.add(makeTrees());
scene.add(makeHouses());
const foam = makeFoam(); scene.add(foam);
const boats = makeBoats(); scene.add(boats);
const birds = makeBirds(); scene.add(birds);
const traffic = new Traffic(route, crossing); scene.add(traffic.group);

const director = new Director(route, { reels: REELS });
const crossingPos = new THREE.Vector3(CROSS_X, RAIL_Y + 2, zc(CROSS_X));

// 淡入淡出：全螢幕黑色四邊形（畫在 canvas 內，錄影截圖也會包含）
const fadeScene = new THREE.Scene();
const fadeCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
const fadeMat = new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0, depthTest: false, depthWrite: false });
fadeScene.add(new THREE.Mesh(new THREE.PlaneGeometry(2, 2), fadeMat));

// ---------------- render(t)：所有畫面狀態只由 t 決定 ----------------
let lastT = 0, lastShot = null, lastCam = null;
const stats = { tris: 0, calls: 0 };
function render(t) {
  lastT = t;
  const tw = director.worldT(t);              // 錄影模式：錄影時間 → 世界時間
  const sF = route.sAt(tw);
  train.update(sF);
  travel.value=sF;
  if(!REELS && stationButtons.length){
    // Each station is a node on a schematic, not a linear distance scale.
    const index=route.stops.findIndex(stop=>sF<stop.s);
    const segment=index<0?route.stops.length-1:Math.max(0,index-1);
    const from=route.stops[segment],to=route.stops[segment+1];
    const fraction=to?Math.max(0,Math.min(1,(sF-from.s)/(to.s-from.s))):0;
    stationBar.style.setProperty('--distance',(segment+fraction)/(route.stops.length-1));
    stationBar.classList.toggle('offroute',route.hiddenS(sF));
    const stop=route.stops.findIndex(item=>Math.abs(item.s-sF)<1);
    if(activeStop!==stop){
      stationButtons[activeStop]?.removeAttribute('aria-current');
      stationButtons[stop]?.setAttribute('aria-current','location');
      activeStop=stop;
    }
  }
  sea.material.uniforms.uTime.value = tw;
  foam.material.uniforms.uTime.value = tw;
  const cs = crossing.update(tw);
  boats.userData.update(tw);
  birds.userData.update(tw);
  traffic.update(tw);

  const aspect = W() / H();
  let shot = director.shotAt(t);
  if (FORCE_CAM || stillMode) shot = { ...shot, mode: FORCE_CAM || stillMode };
  const cam = director.camera(shot, t, train, aspect, tw);
  train.setInterior(shot.mode === 'window');
  camera.position.copy(cam.pos); camera.lookAt(cam.look);
  camera.fov = cam.fov; camera.near = cam.near; camera.aspect = aspect;
  if (REELS) camera.setViewOffset(1080, 2070, 0, 150, 1080, 1920); // 主體略偏上，避開下方 400 px 介面
  camera.updateProjectionMatrix();
  sky.position.copy(camera.position);
  sun.target.position.copy(cam.focus);
  sun.position.copy(cam.focus).addScaledVector(SUN_DIR, 400);

  renderer.info.reset();
  renderer.clear();
  renderer.render(scene, camera);
  const sceneTris = renderer.info.render.triangles, sceneCalls = renderer.info.render.calls;
  const a = FORCE_CAM || (!REELS && paused) ? 0 : director.fadeAlpha(t);
  if (a > 0.001) { fadeMat.opacity = a; renderer.render(fadeScene, fadeCam); }
  lastShot = shot; lastCam = cam; stats.tris = sceneTris; stats.calls = sceneCalls;
  return { shot, cs, tw };
}

// 列車在畫面上的範圍（自我驗收：檢查錄影安全區）
function trainScreenBox() {
  if (train.hidden) return null;
  const pts = [];
  for (const c of train.cars) {
    for (const x of [-6.2, 6.2]) for (const y of [0.2, 3.9]) for (const z of [-1.25, 1.25]) pts.push(new THREE.Vector3(x, y, z).applyMatrix4(c.matrix));
  }
  let minY = 1e9, maxY = -1e9, minX = 1e9, maxX = -1e9, inFront = 0;
  for (const p of pts) {
    const q = p.clone().project(camera);
    if (q.z > 1 || q.z < -1) continue; inFront++;
    const sx = (q.x * 0.5 + 0.5) * W(), sy = (1 - (q.y * 0.5 + 0.5)) * H();
    minX = Math.min(minX, sx); maxX = Math.max(maxX, sx); minY = Math.min(minY, sy); maxY = Math.max(maxY, sy);
  }
  if (!inFront || maxX < 0 || minX > W() || maxY < 0 || minY > H()) return null;
  return { top: Math.round(Math.max(minY, 0)), bottom: Math.round(Math.min(maxY, H())), left: Math.round(minX), right: Math.round(maxX) };
}

// ---------------- 時間來源 ----------------
const START_T = route.timeAtS(route.sAtX(330));
let clockT0 = null, seekBase = FIXED_T ?? (REELS ? 0 : START_T), curT = seekBase;
let reelsExternal = false; // 錄影腳本呼叫 seek 後，由外部逐格控制
window.seek = (t) => { cancelAnimationFrame(frameId); reelsExternal = REELS; paused=true; if(sound.on) sound.ctx.suspend(); play.textContent="播放"; reelsCap?.remove(); seekBase = t; clockT0 = null; curT = t; render(t); return t; };
window.__enoden = {
  route, train, camera, renderer, scene, render, traffic, crossing, director,
  debugInfo: () => ({
    t: +lastT.toFixed(2), mode: lastShot?.mode, gateUp: +crossing.s.up.toFixed(2), warn: crossing.s.warn, lamp: crossing.s.phase,
    frontX: +route.pointAt(train.sF).x.toFixed(1), hidden: train.hidden, trainBox: trainScreenBox(),
    tris: stats.tris, calls: stats.calls, fade: +director.fadeAlpha(lastT).toFixed(2),
  }),
};

// ---------------- 錄影音軌：依 t 逐步取樣狀態，產生事件表後離線合成（決定性） ----------------
window.__reelsAudioWav = async (duration = 24, only = '') => {
  const ev = { sea: [], motor: [], bells: [], clacks: [] };
  const dt = 1 / 240, aspect = W() / H();
  let lastBell = null, lastIdx = null;
  for (let t = 0; t < duration; t += dt) {
    const tw = director.worldT(t);
    train.update(route.sAt(tw));
    const shot = director.shotAt(t);
    const cam = director.camera(shot, t, train, aspect, tw);
    const cs = crossing.state(tw);
    const speed = route.speedAt(tw);
    if (Math.round(t / dt) % 24 === 0) {
      // 海浪只在 16–20 秒（車窗段），前後 0.8 秒淡入淡出
      const env = Math.min(Math.max((t - 16) / 0.8, 0), 1) * Math.min(Math.max((20 - t) / 0.8, 0), 1);
      ev.sea.push({ t, g: seaLevel(tw, '') * env });
      const near = shot.mode === 'window' ? 1 : Math.min(1, Math.max(0.1, 45 / Math.max(cam.pos.distanceTo(train.poses[0].pos), 6)));
      ev.motor.push({ t, f: 250 + speed * 30, g: train.hidden ? 0 : Math.min(1, speed / 12) * 0.05 * near });
    }
    if (cs.warn && t >= 3) { // 0–3 秒只有背景音樂
      const k = Math.floor(tw / 0.42);
      if (k !== lastBell) { lastBell = k; ev.bells.push({ t, g: bellGain(shot.mode, cam.pos.distanceTo(crossingPos), cs.fadeOut) * Math.min(1, (t - 3) / 1) }); }
    }
    const idx = AXLES.map((o) => Math.floor((train.sF - o) / JOINT));
    const near = shot.mode === 'window' ? 1 : Math.min(1, Math.max(0.1, 45 / Math.max(cam.pos.distanceTo(train.poses[0].pos), 6)));
    if (lastIdx && !train.hidden && speed > 0.5) idx.forEach((v, i) => { if (v !== lastIdx[i]) ev.clacks.push({ t, g: near * Math.min(1, Math.max(0.25, speed / 10)) }); });
    lastIdx = idx;
  }
  const [L, R] = await renderOffline(ev, duration, 48000, only);
  // 16-bit PCM WAV → base64
  const n = L.length, buf = new ArrayBuffer(44 + n * 4), v = new DataView(buf);
  const w = (o, str) => [...str].forEach((c, i) => v.setUint8(o + i, c.charCodeAt(0)));
  w(0, 'RIFF'); v.setUint32(4, 36 + n * 4, true); w(8, 'WAVEfmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 2, true);
  v.setUint32(24, 48000, true); v.setUint32(28, 48000 * 4, true); v.setUint16(32, 4, true); v.setUint16(34, 16, true); w(36, 'data'); v.setUint32(40, n * 4, true);
  for (let i = 0; i < n; i++) { v.setInt16(44 + i * 4, Math.max(-1, Math.min(1, L[i])) * 32767, true); v.setInt16(46 + i * 4, Math.max(-1, Math.min(1, R[i])) * 32767, true); }
  const bytes = new Uint8Array(buf); let bin = '';
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
  return { b64: btoa(bin), counts: { bells: ev.bells.length, clacks: ev.clacks.length } };
};

// ---------------- UI：fps、聲音、點擊切換鏡頭 ----------------
const fpsEl = document.getElementById('fps');
const debug=Q.get('debug')==='1';
fpsEl.hidden=!debug;
const reduced=matchMedia('(prefers-reduced-motion: reduce)');
let paused=reduced.matches || FIXED_T!==null, frameId, stillMode=null;
const play=document.getElementById('play'), next=document.getElementById('next');
next.hidden=!!FORCE_CAM;
const stationBar=document.getElementById('stations');
let activeStop=-1;
const stationButtons=REELS?[]:route.stops.map(({st,i})=>{
  const button=document.createElement('button');
  button.textContent=st.ja;
  button.title='前往 '+st.ja+' 並暫停';
  button.onclick=()=>{
    director.taps.length=0;
    stillMode=FORCE_CAM || (st.id==='kokomae'?'platform':'side');
    window.seek(route.T[i]+route.dwell[i]/2);

  };
  stationBar.append(button);
  return button;
});
play.textContent=paused?'播放':'暫停';
const sound = new Sound();
const btn = document.getElementById('sound');
btn.addEventListener('click', (e) => {
  e.stopPropagation();
  if (sound.on) { sound.stop(); btn.textContent = '開啟聲音'; }
  else { sound.start(); if(paused) sound.ctx.suspend(); btn.textContent = '關閉聲音'; }
});
fpsEl.addEventListener('click', (e) => { e.stopPropagation(); fpsEl.classList.toggle('min'); });
function switchView(){
  if(REELS || FORCE_CAM) return;
  if(paused){
    stillMode=MODES[(MODES.indexOf(lastShot.mode)+1)%MODES.length];
    render(curT);
  } else director.tap(curT);
}
function sync(){
  cancelAnimationFrame(frameId);
  seekBase=curT;
  clockT0=prevTs=null;
  play.textContent=paused?'播放':'暫停';
  if(sound.on){
    if(paused || document.hidden) sound.ctx.suspend();
    else sound.ctx.resume();
  }
  if(!paused && !document.hidden && !reelsExternal){
    stillMode=null;
    frameId=requestAnimationFrame(REELS?reelsPreview:frame);
  }
}
play.onclick=()=>{paused=!paused;sync()};
next.onclick=switchView;
renderer.domElement.addEventListener('click',switchView);
addEventListener('keydown',e=>{
  if(e.target.closest('button,a')) return;
  if(debug && e.key==='f') fpsEl.classList.toggle('min');
  if(e.key===' ' || e.key==='ArrowRight') switchView();
});
document.addEventListener('visibilitychange',()=>{

  sync();
});
reduced.addEventListener('change',()=>{paused=reduced.matches;sync()});

// 效能監測與自動降級：連續 3 秒低於 30 fps → 關閉陰影、降低 pixelRatio
const perf = { frames: 0, acc: 0, fps: 60, lowFor: 0, level: 0 };
function degrade() {
  perf.level++;
  if (perf.level === 1) {
    renderer.shadowMap.enabled = false; sun.castShadow = false;
    scene.traverse((o) => { if (o.material) (Array.isArray(o.material) ? o.material : [o.material]).forEach((m) => (m.needsUpdate = true)); });
    renderer.setPixelRatio(Math.min(DPR_MAX, 1.25));
  } else if (perf.level === 2) {
    renderer.setPixelRatio(1);
  }
  renderer.setSize(W(), H());
  perf.lowFor = 0;
}
function updatePerf(dt) {
  perf.frames++; perf.acc += dt;
  if (perf.acc >= 0.5) {
    perf.fps = perf.frames / perf.acc;
    if (!NO_AUTO && perf.level < 2) { perf.lowFor = perf.fps < 30 ? perf.lowFor + perf.acc : 0; if (perf.lowFor >= 3) degrade(); }
    const info = { triangles: stats.tris, calls: stats.calls };
    if(debug) fpsEl.innerHTML = `${perf.fps.toFixed(0)} fps<span> · ${(info.triangles / 1000).toFixed(0)}k tris · ${info.calls} calls · DPR ${renderer.getPixelRatio().toFixed(2)}${perf.level ? ' · 降級' + perf.level : ''}\n${MODE_LABEL[lastShot?.mode] || ''}</span>`;
    perf.frames = 0; perf.acc = 0;
  }
}
window.__perf = perf;
window.__sound = sound;

let prevTs = null;
function frame(ts) {
  if (clockT0 === null) clockT0 = ts;
  curT = seekBase + (ts - clockT0) / 1000;
  const r = render(curT);
  if (prevTs !== null) updatePerf((ts - prevTs) / 1000);
  prevTs = ts;
  sound.update({ t: r.tw, camPos: camera.position, crossingPos, crossingState: r.cs, train, speed: route.speedAt(r.tw), mode: r.shot.mode });
  frameId=requestAnimationFrame(frame);
}

// 錄影模式在一般瀏覽器開啟時：直式畫面等比縮放置中，並循環預覽 24 秒腳本
let reelsCap = null;
function fitReels() {
  const sc = Math.min(innerWidth / 1080, innerHeight / 1920);
  const app = document.getElementById('app');
  app.style.transformOrigin = '0 0';
  app.style.transform = `translate(${(innerWidth - 1080 * sc) / 2}px, ${(innerHeight - 1920 * sc) / 2}px) scale(${sc})`;
  if (reelsCap) reelsCap.hidden = sc > 0.999;
}
function reelsPreview(ts) {
  if (reelsExternal) return;
  if (clockT0 === null) clockT0 = ts;
  const t = (seekBase+(ts - clockT0) / 1000) % 24;
  curT = t; render(t);
  if (reelsCap) reelsCap.textContent = `24 秒直式短片腳本・循環預覽　0:${String(Math.floor(t)).padStart(2, '0')} / 0:24`;
  frameId=requestAnimationFrame(reelsPreview);
}

const ld = document.getElementById('loading');
if (REELS && FIXED_T === null) {
  ld.style.display = 'none';
  reelsCap = document.createElement('div'); reelsCap.id = 'reelscap'; document.body.appendChild(reelsCap);
  fitReels(); addEventListener('resize', fitReels);
  render(0); sync();
} else if (REELS || FIXED_T !== null) { ld.style.display = 'none'; render(seekBase); }
else { ld.style.opacity = 0; setTimeout(() => (ld.style.display = 'none'), 900); render(curT); sync(); }
window.__ready = true;
addEventListener('resize', () => { if (!REELS) { renderer.setSize(W(), H()); if(paused) render(curT); } });
