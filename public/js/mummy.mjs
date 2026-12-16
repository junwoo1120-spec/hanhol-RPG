// 미라 (사막 몬스터): 3D 모델 · 모션 · 서버가 보낸 미라를 화면에 그리기
// 참고 이미지: 저폴리(각진 면) 미라 — 낡은 베이지·회갈색 붕대를 칭칭 감은 몸, 무릎을 굽히고 허리를 숙여 두 팔을 앞으로 벌린 사냥꾼 자세,
//             뭉툭한 손가락 끝을 갈고리처럼 오므린 손, 가슴·허리·무릎·팔에서 길게 늘어진 붕대 끝자락, 붕대로 덮인 얼굴.
//
// 모델은 THREE 기본 도형(낮은 분할)을 한 번만 만들어 뼈대(bone)별로 하나의 지오메트리로 합쳐 두고(정점 색), 미라마다 같이 써요.
// 붕대는 몸 마디마다 비스듬히 기울인 얇은 원통 띠를 겹쳐 감아서 만들어요 (사이사이로 어두운 속살이 보여요).
// 멀리서는 뼈대를 쓰지 않고 한 덩어리 지오메트리 하나로만 그려서 가볍게 해요.
// 서버는 [id, x, z, 바라보는 방향, mode, hp, 공격횟수, 가호켜짐, 가호시전횟수] 만 보내고, 모션(걷기·위협·할퀴기·가호 시전·쓰러짐)은 여기서 계산해요.
//   mode: 0 배회, 1 추적, 2 공격, 3 죽음, 4 위협(팔 벌리기), 5 사막의 가호 시전(팔 들어올리기)
// 사막의 가호가 켜져 있는 동안엔 몸 주위로 모래 회오리와 노란 기운이 돌아요 (sand-aura-fx.js, 플레이어 스킬과 같은 이펙트).

import * as THREE from 'three';
import { createSandAura } from './sand-aura-fx.js';

const MUMMY = { HP: 11500, ATTACK_WINDUP: 0.6, DEATH_FALL: 1.3, BAR_H: 3.4 };   // mummy-ai.mjs 의 MUMMY 와 같게

const TAU = Math.PI * 2;
const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
const lerp = (a, b, t) => a + (b - a) * t;
const sm01 = (x) => { x = clamp(x, 0, 1); return x * x * (3 - 2 * x); };
const angDiff = (a, b) => { let d = (b - a) % TAU; if (d > Math.PI) d -= TAU; if (d < -Math.PI) d += TAU; return d; };
function h32(a, b = 0, c = 0) {
  let h = (a * 374761393 + b * 668265263 + c * 2147483647) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h = (h ^ (h >>> 16)) >>> 0;
  return h / 4294967296;
}

// ================= 색 (참고 이미지: 때 묻은 베이지·회갈색 붕대, 틈새로 보이는 어두운 속살) =================
const COL = { skin: 0x57493c, gap: 0x3e342b, dark: 0x2a221b, eye: 0xffc83a, nail: 0x4b3f33, strip: 0xcdbfa8, stripDk: 0x9d8d78 };
const BAND = [0xb9a893, 0xa89683, 0xcbbca6, 0x9a8a77, 0xd6c9b3, 0xb3a18c, 0xc2b39d, 0xa59380];

// ================= 도형 도우미 =================
const V3 = THREE.Vector3, Q = THREE.Quaternion, M4 = THREE.Matrix4, EU = THREE.Euler;
const _up = new V3(0, 1, 0);

function paint(geo, color, jit = 0.08, seed = 1) {   // 정점마다 살짝 밝기를 달리해서 낡은 천 느낌을 내요
  const g = geo.index ? geo.toNonIndexed() : geo;
  const pos = g.attributes.position, n = pos.count, col = new Float32Array(n * 3);
  const c = new THREE.Color(color);
  for (let i = 0; i < n; i += 3) {   // 삼각형 한 면은 같은 밝기 → 각진 면이 또렷하게 보여요
    const j = 1 + (h32(Math.round(pos.getX(i) * 31), Math.round(pos.getY(i) * 31) + seed, Math.round(pos.getZ(i) * 31)) - 0.5) * 2 * jit;
    for (let k = 0; k < 3; k++) { col[(i + k) * 3] = c.r * j; col[(i + k) * 3 + 1] = c.g * j; col[(i + k) * 3 + 2] = c.b * j; }
  }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  return g;
}
function xf(geo, p = [0, 0, 0], r = [0, 0, 0], s = [1, 1, 1]) {
  geo.applyMatrix4(new M4().compose(new V3(p[0], p[1], p[2]), new Q().setFromEuler(new EU(r[0], r[1], r[2])), new V3(s[0], s[1], s[2])));
  return geo;
}
const blob = (p, s, color, o = {}) => paint(xf(new THREE.IcosahedronGeometry(1, o.detail ?? 0), p, o.r || [0, 0, 0], s), color, o.jit ?? 0.08, o.seed || 1);
const box = (p, s, color, r = [0, 0, 0], seed = 4) => paint(xf(new THREE.BoxGeometry(1, 1, 1), p, r, s), color, 0.07, seed);
const orient = (a, b) => {
  const d = new V3(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
  const len = d.length() || 1e-4;
  return { q: new Q().setFromUnitVectors(_up, d.clone().divideScalar(len)), len, mid: [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2] };
};
function limb(a, b, r0, r1, color, o = {}) {   // a(굵기 r0) → b(굵기 r1) 를 잇는 기둥
  const { q, len, mid } = orient(a, b);
  const geo = new THREE.CylinderGeometry(r1, r0, len, o.sides || 7, 1, o.cap === false);
  geo.applyMatrix4(new M4().compose(new V3(mid[0], mid[1], mid[2]), q, new V3(o.sx || 1, 1, o.sz || 1)));
  return paint(geo, color, o.jit ?? 0.08, o.seed || 2);
}
// 붕대 띠: a → b 를 따라 비스듬히 기울인 얇은 원통 n 개를 겹쳐 감아요 (색은 베이지~회갈색을 번갈아)
function wrap(a, b, r0, r1, n, seed, o = {}) {
  const out = [];
  const d = new V3(b[0] - a[0], b[1] - a[1], b[2] - a[2]), len = d.length() || 1e-4, dir = d.clone().divideScalar(len);
  const q0 = new Q().setFromUnitVectors(_up, dir);
  const tilt = o.tilt ?? 0.5;
  for (let i = 0; i < n; i++) {
    const t = (i + 0.5) / n;
    const rr = (r0 + (r1 - r0) * t) * (1.07 + h32(i, seed, 5) * 0.1);
    const h = (len / n) * (1.55 + h32(i, seed, 6) * 0.9);
    const geo = new THREE.CylinderGeometry(rr * 0.99, rr, h, o.sides || 6, 1, true);
    const ang = (h32(i, seed, 7) - 0.5) * 2 * tilt, ax = h32(i, seed, 8) * TAU;
    const q = q0.clone().multiply(new Q().setFromAxisAngle(new V3(Math.cos(ax), 0, Math.sin(ax)), ang));
    geo.applyMatrix4(new M4().compose(new V3(a[0] + d.x * t, a[1] + d.y * t, a[2] + d.z * t), q, new V3(o.sx || 1, 1, o.sz || 1)));
    out.push(paint(geo, o.colors ? o.colors[(i + seed) % o.colors.length] : BAND[(i * 3 + seed) % BAND.length], 0.09, seed + i));
  }
  return out;
}
// 늘어진 붕대 끝자락 (pivot 에서 아래로 len, 끝은 뾰족하게 찢어짐)
function strip(pivot, len, w, color, yaw = 0, seed = 1) {
  const body = box([0, -len / 2, 0], [w, len, 0.016], color, [0, 0, 0], seed);
  const tip = paint(xf(new THREE.ConeGeometry(w * 0.62, len * 0.22, 3), [0, -len - len * 0.09, 0], [Math.PI, 0, 0], [1, 1, 0.12]), color, 0.08, seed + 3);
  const geo = merge([body, tip]);
  geo.applyMatrix4(new M4().compose(new V3(pivot[0], pivot[1], pivot[2]), new Q().setFromEuler(new EU(0, yaw, 0)), new V3(1, 1, 1)));
  return geo;
}

function merge(list) {   // 지오메트리들을 하나로 (모두 비인덱스 + 위치·법선·색)
  let n = 0;
  const gs = list.map((g) => (g.index ? g.toNonIndexed() : g));
  for (const g of gs) n += g.attributes.position.count;
  const pos = new Float32Array(n * 3), nor = new Float32Array(n * 3), col = new Float32Array(n * 3);
  let o = 0;
  for (const g of gs) {
    if (!g.attributes.normal) g.computeVertexNormals();
    const c = g.attributes.position.count;
    pos.set(g.attributes.position.array, o * 3); nor.set(g.attributes.normal.array, o * 3);
    if (g.attributes.color) col.set(g.attributes.color.array, o * 3); else col.fill(1, o * 3, (o + c) * 3);
    o += c;
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  out.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  out.setAttribute('color', new THREE.BufferAttribute(col, 3));
  return out;
}

// ================= 모델 설계 =================
// 좌표: +z 가 앞, +y 가 위, 발바닥이 y=0, +x 가 모델의 왼쪽(L). 무릎을 굽히고 허리를 숙인 사냥꾼 자세로 짜서 키 약 2.6m.
const BONES = {
  hips: [null, [0, 1.12, -0.05]],
  chest: ['hips', [0, 1.42, 0.0]],
  head: ['chest', [0, 2.15, 0.34]],
  sL: ['chest', [0.5, 2.02, 0.26]], eL: ['sL', [0.82, 1.55, 0.58]], hL: ['eL', [1.0, 1.2, 1.02]],
  sR: ['chest', [-0.5, 2.02, 0.26]], eR: ['sR', [-0.82, 1.55, 0.58]], hR: ['eR', [-1.0, 1.2, 1.02]],
  tL: ['hips', [0.28, 1.1, -0.05]], kL: ['tL', [0.52, 0.66, 0.4]], fL: ['kL', [0.5, 0.12, 0.2]],
  tR: ['hips', [-0.28, 1.1, -0.05]], kR: ['tR', [-0.52, 0.66, 0.4]], fR: ['kR', [-0.5, 0.12, 0.2]],
  // 늘어진 붕대 끝자락 (살랑살랑 흔들려요)
  spC1: ['chest', [0.2, 1.78, 0.32]], spC2: ['chest', [-0.28, 1.72, 0.32]],
  spH1: ['hips', [0.2, 1.12, 0.22]], spH2: ['hips', [-0.12, 1.14, 0.22]],
  spAL: ['eL', [0.92, 1.44, 0.66]], spAR: ['eR', [-0.92, 1.44, 0.66]],
  spKL: ['kL', [0.56, 0.8, 0.52]], spKR: ['kR', [-0.56, 0.8, 0.52]],
};
const BONE_ORDER = Object.keys(BONES);
const STRIPS = ['spC1', 'spC2', 'spH1', 'spH2', 'spAL', 'spAR', 'spKL', 'spKR'];
const bp = (k) => BONES[k][1];

function buildParts() {
  const P = {};
  for (const k of BONE_ORDER) P[k] = [];
  const add = (bone, geo, mat = 'cloth') => P[bone].push({ geo, mat });
  const addAll = (bone, list) => { for (const g of list) add(bone, g); };

  // ---- 골반 + 허리 천 ----
  add('hips', limb([0, 0.95, -0.08], [0, 1.4, -0.02], 0.34, 0.3, COL.skin, { sides: 8, sx: 1.12, sz: 0.9 }));
  addAll('hips', wrap([0, 0.93, -0.08], [0, 1.42, -0.02], 0.34, 0.3, 8, 11, { sides: 8, sx: 1.12, sz: 0.92, tilt: 0.55 }));
  add('hips', box([0, 1.0, 0.2], [0.5, 0.34, 0.09], BAND[2], [0.15, 0, 0], 5));       // 앞으로 늘어진 허리 천
  add('hips', box([0, 0.98, -0.3], [0.46, 0.36, 0.08], BAND[3], [-0.1, 0, 0], 6));    // 뒤쪽 허리 천
  add('hips', box([0, 1.32, 0.0], [0.62, 0.1, 0.46], BAND[4], [0.05, 0.2, 0.04], 7)); // 허리띠처럼 두른 띠

  // ---- 가슴: 숙인 상체 + 어깨 + 비스듬히 두른 붕대 ----
  const wa = [0, 1.36, -0.02], ne = [0, 2.1, 0.28];
  add('chest', limb(wa, ne, 0.3, 0.42, COL.skin, { sides: 8, sx: 1.2, sz: 0.85 }));
  addAll('chest', wrap(wa, ne, 0.31, 0.43, 12, 21, { sides: 8, sx: 1.2, sz: 0.88, tilt: 0.5 }));
  addAll('chest', wrap([-0.1, 1.5, 0.0], [0.1, 2.0, 0.24], 0.34, 0.45, 6, 33, { sides: 8, sx: 1.22, sz: 0.9, tilt: 0.95, colors: [BAND[2], BAND[4], BAND[0]] }));   // 가슴을 가로지르는 사선 붕대
  add('chest', limb([0, 2.0, 0.22], [0, 2.22, 0.34], 0.17, 0.15, COL.skin, { sides: 6 }));    // 목
  addAll('chest', wrap([0, 2.0, 0.22], [0, 2.22, 0.34], 0.17, 0.15, 3, 44, { tilt: 0.6 }));
  for (const s of [1, -1]) add('chest', blob([s * 0.42, 2.03, 0.25], [0.22, 0.17, 0.22], BAND[(s > 0 ? 0 : 5)], { jit: 0.1, seed: 12 }));   // 어깨

  // ---- 머리: 붕대로 둘둘 감은 머리 + 눈 틈새 ----
  const hc = [0, 2.44, 0.47];
  add('head', blob(hc, [0.27, 0.33, 0.3], COL.skin, { detail: 1, jit: 0.05 }));
  for (let i = 0; i < 13; i++) {   // 가로로 감은 띠 (이마 ~ 턱)
    const yy = -0.3 + 0.62 * (i / 12);
    const rr = 0.285 * Math.sqrt(Math.max(0.12, 1 - (yy / 0.37) ** 2)) + 0.025;
    const g = new THREE.CylinderGeometry(rr * 0.97, rr, 0.1, 7, 1, true);
    const ang = (h32(i, 61, 7) - 0.5) * 1.0, ax = h32(i, 61, 8) * TAU;
    g.applyMatrix4(new M4().compose(new V3(hc[0], hc[1] + yy, hc[2]), new Q().setFromAxisAngle(new V3(Math.cos(ax), 0, Math.sin(ax)), ang), new V3(0.98, 1, 1.1)));
    add('head', paint(g, BAND[(i * 3 + 1) % BAND.length], 0.09, 60 + i));
  }
  for (let i = 0; i < 4; i++) {   // 머리를 사선으로 가로지르는 띠
    const g = new THREE.CylinderGeometry(0.3, 0.3, 0.09, 7, 1, true);
    g.applyMatrix4(new M4().compose(new V3(hc[0], hc[1] + (i - 1.5) * 0.12, hc[2] - 0.01), new Q().setFromEuler(new EU(0.45 * (i % 2 ? 1 : -1), 0, 0.5 * (i < 2 ? 1 : -1))), new V3(1.0, 1, 1.12)));
    add('head', paint(g, BAND[(i * 2 + 3) % BAND.length], 0.09, 80 + i));
  }
  add('head', box([0, hc[1] - 0.01, hc[2] + 0.28], [0.4, 0.075, 0.09], COL.dark, [0, 0, 0], 9));   // 눈 틈새(어두운 그림자)
  add('head', box([0, hc[1] - 0.13, hc[2] + 0.27], [0.12, 0.09, 0.07], BAND[3], [0.3, 0, 0], 10));  // 코 자리 불룩
  for (const s of [1, -1]) add('head', blob([s * 0.1, hc[1] - 0.01, hc[2] + 0.315], [0.034, 0.03, 0.03], COL.eye, { jit: 0 }), 'eye');   // 희미한 호박색 눈빛

  // ---- 팔 (붕대 + 늘어진 끝자락 + 갈고리 손가락) ----
  for (const [sd, s] of [['L', 1], ['R', -1]]) {
    const S = bp('s' + sd), E = bp('e' + sd), W = bp('h' + sd);
    const seed = s > 0 ? 71 : 91;
    add('s' + sd, limb(S, E, 0.155, 0.125, COL.skin, { sides: 7 }));
    addAll('s' + sd, wrap(S, E, 0.155, 0.125, 6, seed, { sides: 7, tilt: 0.55 }));
    add('s' + sd, blob(E, [0.14, 0.14, 0.14], BAND[(seed + 2) % BAND.length], { jit: 0.1 }));   // 팔꿈치
    add('e' + sd, limb(E, W, 0.125, 0.1, COL.skin, { sides: 7 }));
    addAll('e' + sd, wrap(E, W, 0.125, 0.1, 6, seed + 9, { sides: 7, tilt: 0.55 }));
    // 손: 뭉툭한 손바닥 + 갈고리처럼 굽은 손가락 네 개 + 엄지
    const ph = [W[0] + s * 0.04, W[1] - 0.07, W[2] + 0.14];
    add('h' + sd, box(ph, [0.23, 0.08, 0.26], BAND[(seed + 4) % BAND.length], [0.35, 0, 0], seed));
    addAll('h' + sd, wrap([W[0], W[1], W[2]], [ph[0] + s * 0.02, ph[1] - 0.04, ph[2] + 0.1], 0.1, 0.12, 3, seed + 20, { sides: 6, sx: 1.2, sz: 0.8, tilt: 0.5 }));
    for (let f = 0; f < 4; f++) {
      const fx = s * (-0.09 + f * 0.07), fl = f === 1 || f === 2 ? 1.0 : 0.88;   // 가운뎃손가락이 가장 길어요
      const b0 = [ph[0] + fx, ph[1] - 0.04, ph[2] + 0.12];
      const b1 = [b0[0] + s * 0.005 * (f - 1.5), b0[1] - 0.04, b0[2] + 0.17 * fl];
      const b2 = [b1[0], b1[1] - 0.12 * fl, b1[2] + 0.1 * fl];
      add('h' + sd, limb(b0, b1, 0.04, 0.036, BAND[(seed + f) % BAND.length], { sides: 5, jit: 0.1 }));
      add('h' + sd, limb(b1, b2, 0.036, 0.03, BAND[(seed + f + 3) % BAND.length], { sides: 5, jit: 0.1 }));
      add('h' + sd, limb(b2, [b2[0], b2[1] - 0.05, b2[2] + 0.015], 0.03, 0.018, COL.nail, { sides: 4, jit: 0.1 }));   // 갈고리 끝
    }
    const t0 = [ph[0] - s * 0.1, ph[1] - 0.02, ph[2] - 0.02], t1 = [t0[0] - s * 0.1, t0[1] - 0.05, t0[2] + 0.12], t2 = [t1[0] - s * 0.03, t1[1] - 0.09, t1[2] + 0.08];
    add('h' + sd, limb(t0, t1, 0.045, 0.036, BAND[(seed + 6) % BAND.length], { sides: 5 }));
    add('h' + sd, limb(t1, t2, 0.036, 0.022, COL.nail, { sides: 4 }));
  }

  // ---- 다리 (무릎에 두툼한 붕대 + 샌들 같은 발) ----
  for (const [sd, s] of [['L', 1], ['R', -1]]) {
    const TH = bp('t' + sd), K = bp('k' + sd), A = bp('f' + sd);
    const seed = s > 0 ? 111 : 131;
    add('t' + sd, limb(TH, K, 0.19, 0.145, COL.skin, { sides: 7 }));
    addAll('t' + sd, wrap(TH, K, 0.19, 0.145, 8, seed, { sides: 7, tilt: 0.55 }));
    add('t' + sd, blob(K, [0.19, 0.17, 0.2], BAND[(seed + 1) % BAND.length], { jit: 0.1, seed: 5 }));   // 무릎 보호대처럼 두꺼운 붕대
    add('k' + sd, limb(K, A, 0.15, 0.1, COL.skin, { sides: 7 }));
    addAll('k' + sd, wrap(K, A, 0.15, 0.1, 8, seed + 7, { sides: 7, tilt: 0.55 }));
    add('k' + sd, blob(K, [0.2, 0.18, 0.21], BAND[(seed + 3) % BAND.length], { jit: 0.1, seed: 6 }));
    const toe = [A[0] + s * 0.02, 0.05, 0.74];
    add('f' + sd, box([A[0] + s * 0.01, 0.1, 0.36], [0.22, 0.13, 0.62], BAND[(seed + 2) % BAND.length], [0.05, 0, 0], seed + 2));   // 발
    addAll('f' + sd, wrap([A[0], 0.12, 0.04], toe, 0.12, 0.09, 6, seed + 12, { sides: 6, sx: 1.05, sz: 0.8, tilt: 0.5 }));
    add('f' + sd, box([A[0] + s * 0.01, 0.045, 0.62], [0.24, 0.05, 0.5], COL.gap, [0, 0, 0], seed + 3));   // 밑창
    add('f' + sd, box([toe[0], 0.1, toe[2] - 0.02], [0.2, 0.1, 0.12], BAND[(seed + 5) % BAND.length], [0.1, 0, 0], seed + 4));   // 발끝
  }

  // ---- 늘어진 붕대 끝자락 ----
  const SP = {
    spC1: [0.62, 0.17, 0.2], spC2: [0.78, 0.18, -0.15], spH1: [0.62, 0.18, 0.25], spH2: [0.8, 0.17, -0.2],
    spAL: [0.55, 0.15, 0.3], spAR: [0.55, 0.15, -0.3], spKL: [0.5, 0.15, 0.4], spKR: [0.5, 0.15, -0.4],
  };
  STRIPS.forEach((k, i) => {
    const [len, w, yaw] = SP[k];
    add(k, strip(bp(k), len, w, i % 2 ? COL.strip : COL.stripDk, yaw, 200 + i * 7));
  });
  return P;
}

// ================= 템플릿 (한 번만 만들어서 공유) =================
let TEMPLATE = null, FULL = null, TEMPLATE_ERR = null, MAT = null, MAT_HIT = null, MAT_EYE = null;
let MAT_E = null, MAT_E_HIT = null, MAT_E_EYE = null;   // 피라미드 안 '강화된 미라' (금빛 붕대 + 붉게 타는 눈)
export let lastMummyError = null;   // 모델 만들기에 실패했을 때 그 오류 (화면에 알려주려고)

function template() {
  if (TEMPLATE) return TEMPLATE;
  const P = buildParts();
  TEMPLATE = {};
  const all = [];
  for (const k of BONE_ORDER) {
    const cloth = P[k].filter((p) => p.mat === 'cloth').map((p) => p.geo.clone());
    const eye = P[k].filter((p) => p.mat === 'eye').map((p) => p.geo.clone());
    TEMPLATE[k] = { cloth: cloth.length ? merge(cloth) : null, eye: eye.length ? merge(eye) : null };
    for (const g of cloth) all.push(g);
  }
  FULL = merge(all);   // 먼 곳에서 쓰는, 뼈대 없이 한 덩어리로 합친 모델
  MAT = new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 0.95, metalness: 0.0, side: THREE.DoubleSide });
  MAT_HIT = new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 0.95, metalness: 0.0, color: 0xff8a70, emissive: 0x5a1208, side: THREE.DoubleSide });
  MAT_EYE = new THREE.MeshBasicMaterial({ color: COL.eye });
  MAT_E = new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 0.8, metalness: 0.15, color: 0xe2b85c, emissive: 0x2a1604, side: THREE.DoubleSide });
  MAT_E_HIT = new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 0.8, metalness: 0.1, color: 0xff8a70, emissive: 0x6a1608, side: THREE.DoubleSide });
  MAT_E_EYE = new THREE.MeshBasicMaterial({ color: 0xff2418 });
  return TEMPLATE;
}

let MAT_FALLBACK = null;
function buildFallbackMummy() {   // 모델을 못 만들 때를 위한 단순한 미라
  if (!MAT_FALLBACK) MAT_FALLBACK = new THREE.MeshStandardMaterial({ color: 0xb9a893, flatShading: true });
  const root = new THREE.Group();
  const body = new THREE.Mesh(new THREE.BoxGeometry(0.9, 1.6, 0.6), MAT_FALLBACK); body.position.set(0, 1.4, 0);
  const head = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.6, 0.55), MAT_FALLBACK); head.position.set(0, 2.4, 0.15);
  root.add(body, head);
  root.userData.rig = { fallback: true, flash: 0, atkT: -1, ht: -1, t: 0, low: false, meshes: [] };
  return root;
}

export function buildMummy(variant) {
  const elite = variant === 'elite';
  if (TEMPLATE_ERR) return buildFallbackMummy();
  try { template(); }
  catch (err) { TEMPLATE_ERR = err; lastMummyError = err; console.error('미라 모델 만들기 실패 (단순한 모양으로 대신 보여줘요):', err); return buildFallbackMummy(); }
  const root = new THREE.Group();
  const b = {}, meshes = [], rest = {}, bone = new THREE.Group();   // bone: 뼈대 전체를 담는 묶음 (먼 곳에서는 통째로 숨겨요)
  root.add(bone);
  for (const k of BONE_ORDER) {
    const [par, pv] = BONES[k];
    const g = new THREE.Group();
    const pp = par ? BONES[par][1] : [0, 0, 0];
    g.position.set(pv[0] - pp[0], pv[1] - pp[1], pv[2] - pp[2]);
    rest[k] = [g.position.x, g.position.y, g.position.z];
    const d = TEMPLATE[k];
    const shifted = (geo) => { const c = geo.clone(); c.translate(-pv[0], -pv[1], -pv[2]); return c; };   // 부품 좌표(모델 전체 기준)를 뼈대 안쪽 좌표로
    if (d.cloth) { const m = new THREE.Mesh(shifted(d.cloth), elite ? MAT_E : MAT); m.frustumCulled = false; meshes.push(m); g.add(m); }
    if (d.eye) { const m = new THREE.Mesh(shifted(d.eye), elite ? MAT_E_EYE : MAT_EYE); m.frustumCulled = false; g.add(m); }
    (par ? b[par] : bone).add(g);
    b[k] = g;
  }
  const far = new THREE.Mesh(FULL, elite ? MAT_E : MAT); far.frustumCulled = false; far.visible = false; root.add(far);
  root.userData.rig = { b, rest, meshes, bone, far, t: Math.random() * 30, ph: Math.random() * TAU, w: 0, chase: 0, threat: 0, cast: 0, atkT: -1, atkSide: 0, ht: -1, flash: 0, low: false, hitFlash: false, elite };
  return root;
}

function setMummyLod(g, low) {
  const r = g.userData.rig;
  if (r.fallback || r.low === low) return;
  r.low = low;
  r.bone.visible = !low;
  r.far.visible = low;
}

// ================= 모션 =================
// speed: 지금 이동 속도(m/s). mode: 서버가 알려준 상태 (0 배회, 1 추적, 2 공격, 4 위협, 5 가호 시전)
export function animateMummy(g, dt, speed, mode) {
  const r = g.userData.rig;
  if (r.fallback) { r.t += dt; return; }
  const b = r.b, rest = r.rest;
  r.t += dt;
  const moving = speed > 0.25;
  const chasing = mode === 1 && speed > 2;
  if (moving) r.ph += dt * TAU * (0.8 + Math.min(speed, 9) * 0.13);   // 빨리 움직일수록 걸음이 빨라져요
  const ks = (v) => 1 - Math.exp(-v * dt);
  r.w += ((moving ? 1 : 0) - r.w) * ks(9);
  r.chase += ((chasing ? 1 : 0) - r.chase) * ks(6);
  r.threat += ((mode === 4 ? 1 : 0) - r.threat) * ks(9);
  r.cast += ((mode === 5 ? 1 : 0) - r.cast) * ks(7);
  if (r.atkT >= 0) { r.atkT += dt; if (r.atkT > 1.3) r.atkT = -1; }
  if (r.ht >= 0) { r.ht += dt; if (r.ht > 0.35) r.ht = -1; }

  // ---- 공격 곡선: 한쪽 팔을 머리 위로 번쩍 들었다가 → 앞으로 내리찍으며 할퀴고 → 천천히 거둠 ----
  const W = MUMMY.ATTACK_WINDUP;
  let raise = 0, slam = 0;
  if (r.atkT >= 0) {
    const t = r.atkT;
    if (t < W) raise = sm01(t / W);
    else if (t < W + 0.14) { const k = sm01((t - W) / 0.14); raise = 1 - k; slam = k; }
    else slam = 1 - sm01((t - W - 0.14) / 0.5);
  }
  const w = r.w, run = r.chase, th = r.threat, ca = r.cast;
  const sw = Math.sin(r.ph), cw = Math.cos(r.ph);

  // ---- 다리: 무릎을 굽힌 채 비틀비틀 번갈아 내딛어요 ----
  for (const [sd, s, ph0] of [['L', 1, 0], ['R', -1, Math.PI]]) {
    const a = r.ph + ph0, sn = Math.sin(a), cs = Math.cos(a);
    const A = (0.34 + 0.2 * run) * w;
    b['t' + sd].rotation.x = -A * sn - 0.02;
    b['t' + sd].rotation.z = s * 0.03 * w;
    b['k' + sd].rotation.x = (0.1 + w * (0.55 + 0.35 * run) * Math.max(0, cs)) * (1 - 0.85 * ca) + 0.35 * slam * (s > 0 ? 1 : 0.6);
    b['f' + sd].rotation.x = -0.3 * b['k' + sd].rotation.x + 0.14 * sn * w;
  }
  // ---- 몸통 ----
  const hips = b.hips, chest = b.chest, head = b.head;
  hips.position.set(rest.hips[0], rest.hips[1] + Math.abs(sw) * 0.06 * w - 0.03 * w + Math.sin(r.t * 1.6) * 0.012 + 0.12 * ca - 0.07 * run, rest.hips[2] + 0.34 * slam);
  hips.rotation.set(0.12 * run - 0.1 * ca, sw * 0.1 * w, sw * 0.045 * w);
  chest.rotation.set(
    0.06 * Math.sin(r.t * 1.3) + 0.1 * run - 0.3 * th - 0.4 * ca - 0.3 * raise + 0.5 * slam,
    -sw * 0.15 * w + (r.atkSide ? -1 : 1) * (0.42 * raise - 0.38 * slam),
    cw * 0.04 * w
  );
  head.rotation.set(-0.32 * th - 0.5 * ca - 0.1 * raise + 0.12 * run + 0.04 * Math.sin(r.t * 1.1), -chest.rotation.y * 0.6 + 0.12 * Math.sin(r.t * 0.8), 0.06 * Math.sin(r.t * 0.9));

  // ---- 팔: 평소엔 앞으로 축 늘어뜨려 흔들거리고, 쫓을 땐 좀비처럼 앞으로 뻗고, 위협·시전 땐 번쩍 들어요 ----
  for (const [sd, s] of [['L', 1], ['R', -1]]) {
    const att = (r.atkSide === (s > 0 ? 0 : 1)) && r.atkT >= 0;   // 지금 이 팔로 할퀴는 중인지
    const swing = 0.32 * w * (s > 0 ? sw : -sw);
    let sx = swing - 0.5 * run + 0.04 * Math.sin(r.t * 1.4 + s) - 0.85 * th - 2.35 * ca;
    let sz = s * (0.04 * Math.sin(r.t * 1.1) + 0.5 * th + 0.5 * ca);
    let ex = -0.12 - 0.22 * run - 0.28 * th - 0.35 * ca;
    let hx = 0.15 * Math.sin(r.t * 2.2 + s) - 0.1 * run - 0.35 * th - 0.5 * ca;
    if (att) { sx = -2.3 * raise + 0.1 * slam; ex = -0.55 * raise + 0.25 * slam; sz = s * 0.2 * raise; hx = -0.5 * raise + 0.8 * slam; }
    else if (r.atkT >= 0) { sx += 0.4 * raise; }   // 안 쓰는 팔은 살짝 뒤로 젖혀요
    sx += Math.sin(r.t * 38) * 0.03 * ca;   // 시전할 땐 부르르 떨어요
    b['s' + sd].rotation.set(sx, 0, sz);
    b['e' + sd].rotation.set(ex, 0, 0);
    b['h' + sd].rotation.set(hx, 0, 0);
  }
  // ---- 늘어진 붕대 끝자락: 살랑살랑, 달리면 뒤로 휘날려요 ----
  STRIPS.forEach((k, i) => {
    b[k].rotation.set(Math.sin(r.t * 2.1 + i * 1.3) * 0.13 + 0.4 * run + 0.12 * w + 0.35 * ca, 0, Math.sin(r.t * 1.7 + i * 0.9) * 0.12);
  });

  // ---- 피격: 움찔 + 붉게 ----
  if (r.ht >= 0) {
    const k = Math.sin(clamp(r.ht / 0.35, 0, 1) * Math.PI);
    chest.rotation.x += -0.22 * k; head.rotation.x += 0.2 * k; hips.position.z -= 0.18 * k;
  }
  const wantHit = r.flash > 0;
  if (wantHit !== r.hitFlash) { r.hitFlash = wantHit; for (const m of r.meshes) m.material = wantHit ? (r.elite ? MAT_E_HIT : MAT_HIT) : (r.elite ? MAT_E : MAT); }
  if (r.flash > 0) r.flash = Math.max(0, r.flash - dt);
}

// 쓰러짐: f = 0 → 1. 무릎이 꺾이고 상체가 숙여지며 팔이 축 늘어져요 (몸 전체가 앞으로 엎어지는 건 world 가 해요)
function deathPose(g, f, side) {
  const r = g.userData.rig;
  if (r.fallback) return;
  const b = r.b, rest = r.rest;
  b.hips.position.set(rest.hips[0], rest.hips[1] - 0.5 * f, rest.hips[2] + 0.12 * f);
  b.hips.rotation.set(0.1 * f, 0, 0.12 * f * side);
  b.chest.rotation.set(0.75 * f, 0.2 * f * side, 0);
  b.head.rotation.set(0.35 * f, 0.3 * f * side, 0);
  for (const [sd, s] of [['L', 1], ['R', -1]]) {
    b['t' + sd].rotation.set(-1.15 * f, 0, s * 0.1 * f);
    b['k' + sd].rotation.set(1.5 * f, 0, 0);
    b['f' + sd].rotation.set(-0.4 * f, 0, 0);
    b['s' + sd].rotation.set(0.5 * f, 0, s * 0.5 * f);
    b['e' + sd].rotation.set(-0.25 * f, 0, 0);
    b['h' + sd].rotation.set(0.3 * f, 0, 0);
  }
  STRIPS.forEach((k, i) => { b[k].rotation.set(0.2 * f + Math.sin(i) * 0.1, 0, 0); });
}
const fallCurve = (k) => k >= 1 ? 1 : k < 0.8 ? (k / 0.8) ** 2 : 1 - 0.04 * Math.sin(Math.PI * (k - 0.8) / 0.2);

// ================= 서버가 보낸 미라를 화면에 그리기 =================
const ANIM_DIST = 120, LOD_NEAR = 50, LOD_FAR = 65, CULL_DIST = 200;

export function createMummyWorld({ scene, camera, T, WATER_LEVEL, opts = {} }) {
  // opts: { variant: 'elite', scale, hpMax, barH, floorY(x, z) → 바닥 높이, keepInCave } — 피라미드 안 강화된 미라가 써요
  const HPMAX = opts.hpMax || MUMMY.HP, BARH = opts.barH || MUMMY.BAR_H, SCALE = opts.scale || 1;
  const map = new Map();   // 미라 id -> { obj, bar, x, z, ry, tx, tz, tr, hp, atkN, mode, sp, buff, aura, dying, dd, side }
  const barGeo = new THREE.PlaneGeometry(1, 1);
  const barBgMat = new THREE.MeshBasicMaterial({ color: 0x120804, transparent: true, opacity: 0.9, depthTest: false, fog: false });
  const barFgMat = new THREE.MeshBasicMaterial({ color: 0xff1111, depthTest: false, fog: false });
  const barBuffMat = new THREE.MeshBasicMaterial({ color: 0xffc938, depthTest: false, fog: false });   // 사막의 가호 중엔 체력바가 노랗게
  const BAR_W = 1.7, BAR_H = 0.15;
  function makeBar() {
    const g = new THREE.Group();
    const bg = new THREE.Mesh(barGeo, barBgMat); bg.scale.set(BAR_W + 0.06, BAR_H + 0.06, 1); bg.renderOrder = 998;
    const fg = new THREE.Mesh(barGeo, barFgMat); fg.scale.set(BAR_W, BAR_H, 1); fg.position.z = 0.001; fg.renderOrder = 999;
    g.add(bg, fg); g.userData.fg = fg; g.visible = false;
    return g;
  }
  function dropAura(e) {
    if (!e.aura) return;
    e.obj.remove(e.aura.group);
    e.aura.dispose();
    e.aura = null;
  }

  // 서버가 보낸 목록: [id, x, z, 바라보는 방향, mode, hp, 공격횟수, 가호켜짐, 가호시전횟수]
  function onSnapshot(list) {
    const seen = new Set();
    for (const [id, x, z, ry, mode, hp, atkN, buff] of list) {
      seen.add(id);
      let e = map.get(id);
      if (!e) {
        const obj = buildMummy(opts.variant);
        obj.rotation.order = 'YXZ';
        if (SCALE !== 1) obj.scale.setScalar(SCALE);
        if (opts.keepInCave) obj.userData.keepInCave = true;
        const bar = makeBar();
        if (opts.keepInCave) bar.userData.keepInCave = true;
        scene.add(obj, bar);
        e = { obj, bar, x, z, ry, tx: x, tz: z, tr: ry, hp, atkN, mode, sp: 0, buff: 0, aura: null, dying: false, dd: 0, side: 1, first: true };
        map.set(id, e);
      }
      const rig = e.obj.userData.rig;
      e.tx = x; e.tz = z; e.tr = ry;
      if (mode === 3) { if (!e.dying) { e.dying = true; e.dd = 0; e.side = Math.random() < 0.5 ? -1 : 1; rig.atkT = -1; } }
      else if (e.dying) { e.dying = false; e.obj.rotation.x = 0; e.obj.rotation.z = 0; }
      if (hp < e.hp) { rig.flash = 0.18; if (mode !== 3 && rig.ht < 0) rig.ht = 0; }
      if (atkN !== e.atkN) { rig.atkT = 0; rig.atkSide = atkN & 1; e.atkN = atkN; }
      e.mode = mode; e.hp = hp; e.buff = buff ? 1 : 0;
    }
    for (const [id, e] of map) {
      if (seen.has(id)) continue;
      dropAura(e);
      scene.remove(e.obj, e.bar);
      map.delete(id);
    }
  }

  function update(dt) {
    const k = 1 - Math.exp(-14 * dt), kr = 1 - Math.exp(-10 * dt), ks = 1 - Math.exp(-8 * dt);
    for (const e of map.values()) {
      const ox = e.x, oz = e.z;
      if (Math.hypot(e.tx - e.x, e.tz - e.z) > 8) { e.x = e.tx; e.z = e.tz; }
      else { e.x += (e.tx - e.x) * k; e.z += (e.tz - e.z) * k; }
      e.ry += angDiff(e.ry, e.tr) * kr;
      const sp = dt > 0 ? Math.hypot(e.x - ox, e.z - oz) / dt : 0;
      e.sp += (Math.min(sp, 20) - e.sp) * ks;

      const y = opts.floorY ? opts.floorY(e.x, e.z) : Math.max(T.height(e.x, e.z), WATER_LEVEL - 0.8);
      e.obj.position.set(e.x, y, e.z);
      e.obj.rotation.y = e.ry;
      const cx = e.x - camera.position.x, cz = e.z - camera.position.z, d2 = cx * cx + cz * cz;
      e.obj.visible = d2 < CULL_DIST * CULL_DIST;
      if (!e.obj.visible) { e.bar.visible = false; if (e.aura) e.aura.group.visible = false; continue; }
      const near = d2 < ANIM_DIST * ANIM_DIST;
      const rig = e.obj.userData.rig;
      setMummyLod(e.obj, rig.low ? d2 > LOD_NEAR * LOD_NEAR : d2 > LOD_FAR * LOD_FAR);

      // 사막의 가호: 시전을 시작하면 모래가 모이기 시작하고, 버프가 켜져 있는 동안 몸 주위를 돌아요
      const wantAura = !e.dying && (e.mode === 5 || e.buff === 1);
      if (wantAura && !e.aura) { e.aura = createSandAura({ height: 2.7, radius: 1.25, particles: 60 }); e.obj.add(e.aura.group); }
      if (e.aura) {
        e.aura.setOn(wantAura);
        e.aura.update(dt);
        if (!wantAura && e.aura.level === 0) dropAura(e);
      }

      if (e.dying) {
        e.dd += dt;
        const f = fallCurve(e.dd / MUMMY.DEATH_FALL);
        if (near || e.first) deathPose(e.obj, f, e.side);
        const late = sm01((f - 0.3) / 0.7);
        e.obj.rotation.x = 1.45 * late;          // 무릎이 꺾인 뒤 앞으로 엎어져요
        e.obj.position.y = y + 0.42 * late;      // 엎드린 몸이 땅에 박히지 않게 살짝 올려요
        e.bar.visible = false; e.first = false;
        continue;
      }
      if (near || e.first) animateMummy(e.obj, e.first ? 0.016 : dt, e.sp, e.mode);
      e.first = false;

      const show = e.hp < HPMAX;   // 체력바: 맞아서 체력이 줄었을 때만 머리 위에 표시
      e.bar.visible = show;
      if (show) {
        const ratio = clamp(e.hp / HPMAX, 0, 1);
        e.bar.position.set(e.x, y + BARH, e.z);
        e.bar.quaternion.copy(camera.quaternion);
        const fg = e.bar.userData.fg;
        fg.material = e.buff ? barBuffMat : barFgMat;
        fg.scale.x = Math.max(0.001, BAR_W * ratio);
        fg.position.x = -BAR_W / 2 + (BAR_W * ratio) / 2;
      }
    }
  }
  return { onSnapshot, update };
}

export const _template = () => { template(); return { TEMPLATE, FULL }; };
