import * as THREE from 'three';

// 座標：+x = 東，-x = 西，+z = 南（海側），-z = 北（山側），單位：公尺
export const G = 2.8;               // 地面／道路高度
export const RAIL_Y = 3.15;         // 軌面高度
export const PLAT_Y = RAIL_Y + 0.92; // 月台面
export const X_PORTAL = 562;        // 兩端隧道口
export const WIRE_H = 5.0;          // 架空線距軌面高

// 海岸線（軌道中心線）的 z 座標
export const zc = (x) => 6 * Math.sin(x / 170 + 0.3);
export const dzc = (x) => (6 / 170) * Math.cos(x / 170 + 0.3);
export const yawAt = (x) => -Math.atan(dzc(x)); // 讓沿 +x 的物件順著海岸線
export const cp = (x, d = 0, y = 0) => new THREE.Vector3(x, y, zc(x) + d);

// 列車尺寸
export const CAR_LEN = 12.4;
export const CAR_PITCH = 12.9;
export const TRAIN_LEN = CAR_PITCH + CAR_LEN; // 25.3

// 車站（由東往西）。side: +1 = 南側（海側）月台，-1 = 北側
export const STATIONS = [
  { id: 'inamuragasaki', ja: '稲村ヶ崎', en: 'INAMURAGASAKI', x: 470, side: -1, len: 34, roof: 'gable' },
  { id: 'shichirigahama', ja: '七里ヶ浜', en: 'SHICHIRIGAHAMA', x: 235, side: 1, len: 40, roof: 'flat' },
  { id: 'kokomae', ja: '鎌倉高校前', en: 'KAMAKURA-KOKOMAE', x: 0, side: 1, len: 30, roof: 'shed' },
  { id: 'koshigoe', ja: '腰越', en: 'KOSHIGOE', x: -240, side: -1, len: 28, roof: 'barrel' },
  { id: 'enoshima', ja: '江ノ島', en: 'ENOSHIMA', x: -470, side: -1, len: 44, roof: 'hip' },
];
export const PLAT_EDGE = 1.55, PLAT_BACK = 4.75;
export const CROSS_X = 21;          // 鎌倉高校前站東側平交道
export const STREET_HALF = 2.75;

// 太陽：西南西低空，正對江ノ島
const SUN_AZ = new THREE.Vector3(-0.89, 0, 0.45).normalize();
const SUN_EL = THREE.MathUtils.degToRad(7.5);
export const SUN_DIR = new THREE.Vector3(SUN_AZ.x * Math.cos(SUN_EL), Math.sin(SUN_EL), SUN_AZ.z * Math.cos(SUN_EL)).normalize();
export const SUN_AZ_DIR = SUN_AZ;
export const ENOSHIMA_POS = SUN_AZ.clone().multiplyScalar(2600);
export const FUJI_POS = new THREE.Vector3(-0.985, 0, 0.17).normalize().multiplyScalar(5800);
