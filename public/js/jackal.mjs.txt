// 자칼 (사막 몬스터): 3D 모델 · 모션 · 서버가 보낸 자칼을 화면에 그리기
// 참고 이미지: 갈색 털, 크림색 가슴·꼬리 끝, 등을 따라 곤두선 뾰족한 털, 노란 눈, 황금 + 비취(초록) 목걸이를 건 늑대 전사.
//
// 모델은 THREE 기본 도형을 한 번만 만들어 뼈대(bone)별로 하나의 지오메트리로 합쳐 두고(정점 색으로 털 색을 입힘),
// 자칼마다 그 지오메트리를 같이 써요. 멀리서는 털 가시·발톱·이빨을 뺀 가벼운 지오메트리로 바꿔요.
// 서버는 [id, x, z, 바라보는 방향, mode, hp, 공격횟수] 만 보내고, 모션(걷기·달리기·하울링·물어뜯기·쓰러짐)은 여기서 계산해요.
//   mode: 0 배회, 1 추적, 2 공격, 3 죽음, 4 울부짖기(하울링)

import * as THREE from 'three';

const JACKAL = { STAND_H: 2.15, HP: 4500, ATTACK_WINDUP: 0.42, DEATH_FALL: 1.1 };   // jackal-ai.mjs 의 JACKAL 과 같게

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

// ================= 색 =================
const COL = {
  dark: 0x3f2a20, brown: 0x6f4630, tan: 0xa8703f, ltan: 0xcf9558, cream: 0xe9d8c0, creamDk: 0xc9b393,
  leg: 0x3a261d, paw: 0x2a1a13, claw: 0x15100d, nose: 0x0b0909, mouth: 0x6e1c24, tongue: 0xb2434f, teeth: 0xf2ece0,
  eye: 0xffd631, brow: 0x24150f,
  gold: 0xe0a91f, gold2: 0xffd34d, green: 0x1f8040, green2: 0x37b55c,
};

// ================= 도형 도우미 =================
const V3 = THREE.Vector3, Q = THREE.Quaternion, M4 = THREE.Matrix4, EU = THREE.Euler;
const _up = new V3(0, 1, 0);

function paint(geo, color, jit = 0.1, seed = 1) {   // 정점마다 살짝 밝기를 달리해서 털 결을 내요
  const g = geo.index ? geo.toNonIndexed() : geo;
  const pos = g.attributes.position, n = pos.count, col = new Float32Array(n * 3);
  const c = new THREE.Color(color);
  for (let i = 0; i < n; i++) {
    const j = 1 + (h32(Math.round(pos.getX(i) * 40), Math.round(pos.getY(i) * 40) + seed, Math.round(pos.getZ(i) * 40)) - 0.5) * 2 * jit;
    col[i * 3] = c.r * j; col[i * 3 + 1] = c.g * j; col[i * 3 + 2] = c.b * j;
  }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  return g;
}
function xf(geo, p = [0, 0, 0], r = [0, 0, 0], s = [1, 1, 1]) {
  const m = new M4().compose(new V3(p[0], p[1], p[2]), new Q().setFromEuler(new EU(r[0], r[1], r[2])), new V3(s[0], s[1], s[2]));
  geo.applyMatrix4(m);
  return geo;
}
const blob = (p, s, color, o = {}) => paint(xf(new THREE.IcosahedronGeometry(1, o.detail ?? 1), p, o.r || [0, 0, 0], s), color, o.jit ?? 0.1, o.seed || 1);
const orient = (a, b) => {   // a → b 를 따라 놓는 회전·길이
  const d = new V3(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
  const len = d.length() || 1e-4;
  return { q: new Q().setFromUnitVectors(_up, d.clone().divideScalar(len)), len, mid: [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2] };
};
function limb(a, b, r0, r1, color, o = {}) {   // a(굵기 r0) → b(굵기 r1) 를 잇는 뿔 모양 기둥
  const { q, len, mid } = orient(a, b);
  const geo = new THREE.CylinderGeometry(r1, r0, len, o.sides || 7, 1, o.cap === false);
  geo.applyMatrix4(new M4().compose(new V3(mid[0], mid[1], mid[2]), q, new V3(o.sx || 1, 1, o.sz || 1)));
  return paint(geo, color, o.jit ?? 0.1, o.seed || 2);
}
function spike(base, dir, len, r, color, sides = 4) {   // 뾰족한 털 한 가닥 (밑동 base 에서 dir 방향으로 len)
  const d = new V3(dir[0], dir[1], dir[2]).normalize();
  const geo = new THREE.ConeGeometry(r, len, sides, 1, true);
  geo.translate(0, len / 2, 0);
  geo.applyMatrix4(new M4().compose(new V3(base[0], base[1], base[2]), new Q().setFromUnitVectors(_up, d), new V3(1, 1, 1)));
  return paint(geo, color, 0.14, 3);
}
const box = (p, s, color, r = [0, 0, 0]) => paint(xf(new THREE.BoxGeometry(1, 1, 1), p, r, s), color, 0.06, 4);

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
// 좌표: +z 가 앞, +y 가 위, 발바닥이 y=0. 어깨 높이 MODEL_H.
const MODEL_H = 1.95;
// 뼈대: 이름 → [부모, 회전 중심(pivot)]. 자식 pivot 은 부모 pivot 에서의 차이로 놓여요.
const BONES = {
  pelvis: [null, [0, 1.62, -0.85]],
  chest: ['pelvis', [0, 1.72, 0.3]],
  neck: ['chest', [0, 1.95, 1.1]],
  head: ['neck', [0, 2.15, 1.62]],
  jaw: ['head', [0, 2.0, 1.98]],
  tail1: ['pelvis', [0, 1.72, -1.5]],
  tail2: ['tail1', [0, 1.42, -2.2]],
  flU: ['chest', [0.4, 1.5, 0.85]], flL: ['flU', [0.4, 0.92, 0.78]],
  frU: ['chest', [-0.4, 1.5, 0.85]], frL: ['frU', [-0.4, 0.92, 0.78]],
  blU: ['pelvis', [0.42, 1.5, -0.85]], blL: ['blU', [0.42, 0.95, -0.55]],
  brU: ['pelvis', [-0.42, 1.5, -0.85]], brL: ['brU', [-0.42, 0.95, -0.55]],
};
const BONE_ORDER = Object.keys(BONES);

// 각 뼈대에 붙는 부품. hi:true 는 가까이서만 그리는 디테일(털 가시·발톱·이빨). mat: 'fur'(정점색) | 'metal'(목걸이) | 'eye'(빛나는 눈)
function buildParts() {
  const P = {};
  for (const k of BONE_ORDER) P[k] = [];
  const add = (bone, geo, o = {}) => P[bone].push({ geo, hi: !!o.hi, mat: o.mat || 'fur' });
  const back = (z) => lerp(2.18, 1.98, clamp((0.95 - z) / 2.2, 0, 1));   // 등 높이 (어깨 z=0.95 → 엉덩이 z=-1.25)

  // ---- 골반(뒷몸통) ----
  add('pelvis', blob([0, 1.6, -0.85], [0.5, 0.5, 0.78], COL.brown, { detail: 2 }));
  add('pelvis', blob([0, 1.42, -0.7], [0.42, 0.34, 0.7], COL.ltan, { detail: 1 }));        // 옆구리~배 (밝은 황갈색)
  add('pelvis', blob([0, 1.78, -0.95], [0.36, 0.2, 0.62], COL.dark, { detail: 1 }));        // 등 어두운 줄
  for (const s of [1, -1]) add('pelvis', blob([s * 0.4, 1.42, -0.9], [0.3, 0.46, 0.46], COL.tan, { detail: 1 }));   // 허벅지 근육
  // 등 뒤쪽 가시털
  for (let i = 0; i < 14; i++) {
    const z = 0.1 - i * 0.12 - h32(i, 1, 7) * 0.05, x = (h32(i, 2, 7) - 0.5) * 0.4;
    add('pelvis', spike([x, back(z) - 0.18, z], [x * 0.5, 0.55, -1], 0.5 + h32(i, 3, 7) * 0.22, 0.12, i % 3 ? COL.dark : COL.tan), { hi: true });
  }
  for (const s of [1, -1]) for (let i = 0; i < 8; i++) {   // 옆구리 털 (뒤로 흩날림)
    const z = -0.2 - i * 0.17, y = 1.5 + h32(i, s + 5, 8) * 0.22;
    add('pelvis', spike([s * (0.48 - i * 0.005), y, z], [s * 0.45, -0.1, -1], 0.4 + h32(i, 4, 8) * 0.2, 0.1, i % 2 ? COL.ltan : COL.tan), { hi: true });
  }

  // ---- 가슴 · 어깨 ----
  add('chest', blob([0, 1.7, 0.6], [0.56, 0.62, 0.82], COL.brown, { detail: 2 }));
  add('chest', blob([0, 1.28, 0.98], [0.34, 0.42, 0.42], COL.cream, { detail: 1 }));        // 크림색 가슴
  add('chest', blob([0, 1.4, 0.35], [0.4, 0.3, 0.55], COL.ltan, { detail: 1 }));
  add('chest', blob([0, 1.98, 0.62], [0.42, 0.24, 0.68], COL.dark, { detail: 1 }));        // 어깨 위 어두운 털
  for (const s of [1, -1]) add('chest', blob([s * 0.42, 1.62, 0.78], [0.26, 0.42, 0.34], COL.tan, { detail: 1 }));   // 어깨 근육
  // 갈기: 목 뒤~어깨 위로 곤두선 털
  for (let i = 0; i < 20; i++) {
    const z = 1.25 - i * 0.12 - h32(i, 6, 9) * 0.04, x = (h32(i, 7, 9) - 0.5) * 0.5;
    const up = 0.9 - i * 0.03;
    add('chest', spike([x, back(z) - 0.12, z], [x * 0.6, up, -0.7 - i * 0.02], 0.55 + h32(i, 8, 9) * 0.3, 0.13, i % 3 ? COL.tan : COL.dark), { hi: true });
  }
  for (let i = 0; i < 12; i++) {   // 가슴 털 (아래·앞으로 삐죽)
    const a = (i / 12) * Math.PI - Math.PI / 2, x = Math.sin(a) * 0.34, z = 1.2 + h32(i, 9, 9) * 0.08;
    add('chest', spike([x, 1.18 + h32(i, 10, 9) * 0.16, z], [x * 0.8, -0.8, 0.7], 0.38, 0.1, COL.cream), { hi: true });
  }
  for (const s of [1, -1]) for (let i = 0; i < 6; i++) {   // 옆구리(어깨) 털
    add('chest', spike([s * 0.5, 1.5 + h32(i, s + 11, 9) * 0.3, 0.3 + i * 0.13], [s * 0.4, 0, -1], 0.42, 0.1, i % 2 ? COL.ltan : COL.tan), { hi: true });
  }

  // ---- 목 + 황금·비취 목걸이 ----
  const nA = [0, 1.92, 1.12], nB = [0, 2.2, 1.56];   // 목 축 (앞위로 기울어짐)
  add('neck', limb(nA, nB, 0.46, 0.34, COL.brown, { sides: 9 }));
  add('neck', blob([0, 2.0, 1.45], [0.4, 0.4, 0.5], COL.cream, { detail: 1 }));            // 목 앞쪽 크림색 털
  const ax = orient(nA, nB), dirN = new V3(nB[0] - nA[0], nB[1] - nA[1], nB[2] - nA[2]).normalize();
  const at = (t) => [nA[0] + (nB[0] - nA[0]) * t, nA[1] + (nB[1] - nA[1]) * t, nA[2] + (nB[2] - nA[2]) * t];
  const ring = (t, h, r, color) => {   // 목 축에 수직인 고리
    const g = new THREE.CylinderGeometry(r, r, h, 20, 1, false);
    const p = at(t);
    g.applyMatrix4(new M4().compose(new V3(p[0], p[1], p[2]), ax.q, new V3(1, 1, 1)));
    return paint(g, color, 0.04, 5);
  };
  add('neck', ring(0.32, 0.07, 0.505, COL.gold), { mat: 'metal' });
  add('neck', ring(0.62, 0.07, 0.465, COL.gold), { mat: 'metal' });
  add('neck', ring(0.47, 0.2, 0.488, COL.green), { mat: 'metal' });   // 비취 띠
  for (let i = 0; i < 10; i++) {   // 비취 띠의 마디(금 테두리 세로 줄)
    const a = (i / 10) * TAU, p = at(0.47);
    const side = new V3(Math.cos(a), 0, Math.sin(a));
    const bar = box([0, 0, 0], [0.025, 0.2, 0.025], COL.gold);
    bar.applyMatrix4(new M4().compose(new V3(p[0] + side.x * 0.49, p[1], p[2] + side.z * 0.49), ax.q, new V3(1, 1, 1)));
    add('neck', bar, { mat: 'metal' });
  }
  add('neck', blob([0, 1.84, 0.98], [0.5, 0.4, 0.4], COL.tan, { detail: 1 }));
  for (let i = 0; i < 10; i++) {   // 목털 (목걸이 위아래로 삐져나옴)
    const a = (i / 10) * Math.PI * 2, x = Math.cos(a) * 0.4, y = 2.0 + Math.sin(a) * 0.3;
    add('neck', spike([x, y, 1.25 + h32(i, 12, 9) * 0.1], [x * 1.2, Math.sin(a) * 0.8 + 0.1, -0.6], 0.34, 0.09, i % 2 ? COL.ltan : COL.cream), { hi: true });
  }

  // ---- 머리 ----
  add('head', blob([0, 2.18, 1.82], [0.34, 0.33, 0.4], COL.brown, { detail: 2 }));      // 두개골
  add('head', blob([0, 2.12, 1.97], [0.24, 0.2, 0.3], COL.tan, { detail: 1 }));          // 이마~콧등
  add('head', limb([0, 2.12, 2.0], [0, 2.02, 2.62], 0.22, 0.12, COL.tan, { sides: 7, sx: 1, sz: 0.95 }));   // 주둥이
  add('head', limb([0, 2.0, 2.0], [0, 1.99, 2.6], 0.2, 0.12, COL.cream, { sides: 7 }));   // 입술 아래 크림색
  add('head', blob([0, 2.02, 2.7], [0.1, 0.075, 0.08], COL.nose, { detail: 1 }));         // 코
  for (const s of [1, -1]) {
    add('head', blob([s * 0.26, 2.08, 1.86], [0.13, 0.2, 0.3], COL.cream, { detail: 1 })); // 볼
    // 귀: 크고 뾰족, 안쪽은 크림색
    add('head', paint(xf(new THREE.ConeGeometry(0.2, 0.9, 5), [s * 0.2, 2.62, 1.66], [-0.15, 0, -s * 0.2]), COL.brown, 0.12, 6));
    add('head', paint(xf(new THREE.ConeGeometry(0.12, 0.7, 5), [s * 0.2, 2.6, 1.72], [-0.15, 0, -s * 0.2]), COL.cream, 0.05, 7));
    add('head', paint(xf(new THREE.ConeGeometry(0.1, 0.34, 4), [s * 0.31, 2.28, 1.62], [0.1, 0, -s * 1.1]), COL.tan, 0.1, 8), { hi: true });
    // 눈: 노랗게 빛나고 눈썹이 사납게 내려옴
    add('head', blob([s * 0.2, 2.22, 2.02], [0.07, 0.055, 0.06], COL.eye, { detail: 1, jit: 0 }), { mat: 'eye' });
    add('head', box([s * 0.2, 2.3, 2.02], [0.2, 0.05, 0.08], COL.brow, [0, 0, s * 0.45]));
    // 볼 털 (뒤로 삐죽)
    for (let i = 0; i < 5; i++) add('head', spike([s * 0.3, 2.04 - i * 0.03, 1.78 - i * 0.05], [s, -0.25 - i * 0.05, -0.9], 0.34 - i * 0.02, 0.07, i % 2 ? COL.ltan : COL.cream), { hi: true });
    // 윗송곳니
    add('head', paint(xf(new THREE.ConeGeometry(0.035, 0.17, 4), [s * 0.1, 1.9, 2.5], [Math.PI, 0, 0]), COL.teeth, 0.04, 9), { hi: true });
  }
  add('head', blob([0, 1.99, 2.2], [0.14, 0.07, 0.34], COL.mouth, { detail: 1 }));        // 입 안쪽 (턱이 벌어질 때 보임)
  for (let i = 0; i < 6; i++) add('head', paint(xf(new THREE.ConeGeometry(0.022, 0.07, 3), [(i - 2.5) * 0.045, 1.93, 2.62], [Math.PI, 0, 0]), COL.teeth, 0.03, 10), { hi: true });   // 앞니
  for (let i = 0; i < 7; i++) {   // 이마·머리 위 털
    add('head', spike([(h32(i, 13, 9) - 0.5) * 0.3, 2.42, 1.68 - i * 0.03], [(h32(i, 14, 9) - 0.5) * 0.6, 0.5, -0.8], 0.3, 0.08, i % 2 ? COL.dark : COL.tan), { hi: true });
  }

  // ---- 아래턱 ----
  add('jaw', limb([0, 1.99, 2.0], [0, 1.93, 2.56], 0.16, 0.09, COL.cream, { sides: 7 }));
  add('jaw', blob([0, 1.95, 2.3], [0.1, 0.045, 0.25], COL.tongue, { detail: 1 }));        // 혀
  for (const s of [1, -1]) add('jaw', paint(xf(new THREE.ConeGeometry(0.03, 0.14, 4), [s * 0.085, 2.0, 2.5], [0, 0, 0]), COL.teeth, 0.04, 11), { hi: true });

  // ---- 꼬리 (끝이 크림색으로 풍성) ----
  add('tail1', limb([0, 1.72, -1.5], [0, 1.42, -2.2], 0.26, 0.24, COL.brown, { sides: 7 }));
  add('tail2', limb([0, 1.42, -2.2], [0, 0.95, -2.85], 0.24, 0.12, COL.tan, { sides: 7 }));
  add('tail2', blob([0, 1.0, -2.8], [0.2, 0.22, 0.6], COL.cream, { detail: 1 }));
  for (let i = 0; i < 9; i++) add('tail1', spike([(h32(i, 15, 9) - 0.5) * 0.3, 1.72 - i * 0.03 - 0.1, -1.5 - i * 0.08], [(h32(i, 16, 9) - 0.5) * 0.6, 0.5, -1], 0.42, 0.1, i % 2 ? COL.dark : COL.tan), { hi: true });
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * TAU;
    add('tail2', spike([Math.cos(a) * 0.14, 1.15 + Math.sin(a) * 0.14, -2.5 - (i % 4) * 0.1], [Math.cos(a) * 0.8, Math.sin(a) * 0.8 - 0.3, -1], 0.45, 0.09, i % 3 ? COL.cream : COL.ltan), { hi: true });
  }

  // ---- 다리 (앞다리 = 곧게, 뒷다리 = 무릎 앞 · 발목 뒤로 꺾임) ----
  for (const [sd, s] of [['l', 1], ['r', -1]]) {
    // 앞다리
    add('f' + sd + 'U', limb([s * 0.4, 1.52, 0.85], [s * 0.4, 0.93, 0.8], 0.2, 0.14, COL.tan, { sides: 7 }));
    add('f' + sd + 'L', limb([s * 0.4, 0.93, 0.8], [s * 0.4, 0.12, 0.92], 0.14, 0.1, COL.leg, { sides: 7 }));
    add('f' + sd + 'L', blob([s * 0.4, 0.07, 1.04], [0.15, 0.085, 0.25], COL.paw, { detail: 1 }));
    for (let i = -1; i <= 1; i++) add('f' + sd + 'L', paint(xf(new THREE.ConeGeometry(0.028, 0.16, 4), [s * 0.4 + i * 0.065, 0.045, 1.3], [Math.PI / 2 + 0.25, 0, 0]), COL.claw, 0.05, 12), { hi: true });
    for (let i = 0; i < 4; i++) add('f' + sd + 'U', spike([s * 0.5, 1.2 - i * 0.14, 0.72], [s * 0.3, -0.3, -1], 0.3, 0.07, COL.dark), { hi: true });   // 팔뒤 털
    for (let i = 0; i < 4; i++) add('f' + sd + 'L', spike([s * 0.4, 0.78 - i * 0.12, 0.74], [0, -0.1, -1], 0.24, 0.06, COL.dark), { hi: true });
    // 뒷다리
    add('b' + sd + 'U', limb([s * 0.42, 1.5, -0.85], [s * 0.42, 0.95, -0.55], 0.28, 0.16, COL.tan, { sides: 8 }));
    add('b' + sd + 'L', limb([s * 0.42, 0.95, -0.55], [s * 0.42, 0.52, -1.0], 0.16, 0.1, COL.leg, { sides: 7 }));
    add('b' + sd + 'L', limb([s * 0.42, 0.52, -1.0], [s * 0.42, 0.1, -0.9], 0.1, 0.085, COL.leg, { sides: 6 }));
    add('b' + sd + 'L', blob([s * 0.42, 0.07, -0.8], [0.14, 0.08, 0.26], COL.paw, { detail: 1 }));
    for (let i = -1; i <= 1; i++) add('b' + sd + 'L', paint(xf(new THREE.ConeGeometry(0.026, 0.15, 4), [s * 0.42 + i * 0.06, 0.045, -0.53], [Math.PI / 2 + 0.25, 0, 0]), COL.claw, 0.05, 13), { hi: true });
    for (let i = 0; i < 4; i++) add('b' + sd + 'U', spike([s * 0.5, 1.3 - i * 0.12, -1.0 - i * 0.02], [s * 0.3, -0.2, -1], 0.34, 0.08, i % 2 ? COL.dark : COL.tan), { hi: true });
  }
  return P;
}

// ================= 템플릿 (한 번만 만들어서 공유) =================
let TEMPLATE = null, TEMPLATE_ERR = null, MAT = null, MAT_HIT = null, MAT_METAL = null, MAT_EYE = null;
export let lastJackalError = null;   // 모델 만들기에 실패했을 때 그 오류 (화면에 알려주려고)

function template() {
  if (TEMPLATE) return TEMPLATE;
  const P = buildParts();
  TEMPLATE = {};
  for (const k of BONE_ORDER) {
    const pick = (filter) => { const l = P[k].filter(filter).map((p) => p.geo.clone()); return l.length ? merge(l) : null; };
    TEMPLATE[k] = {
      hi: pick((p) => p.mat === 'fur'), lo: pick((p) => p.mat === 'fur' && !p.hi),
      metal: pick((p) => p.mat === 'metal'), eye: pick((p) => p.mat === 'eye'),
    };
  }
  MAT = new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 0.92, metalness: 0 });
  MAT_HIT = new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 0.92, metalness: 0, color: 0xff7a6a, emissive: 0x661008 });
  MAT_METAL = new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 0.32, metalness: 0.65, emissive: 0x2a1a02 });
  MAT_EYE = new THREE.MeshBasicMaterial({ color: 0xffe14a });
  return TEMPLATE;
}

// 모델을 못 만들 때를 위한 단순한 자칼 (갈색 상자 몇 개)
let MAT_FALLBACK = null;
function buildFallbackJackal() {
  if (!MAT_FALLBACK) MAT_FALLBACK = new THREE.MeshStandardMaterial({ color: 0x8a5a36, flatShading: true });
  const root = new THREE.Group();
  const body = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.8, 2.2), MAT_FALLBACK); body.position.set(0, 1.5, 0);
  const head = new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.55, 0.9), MAT_FALLBACK); head.position.set(0, 2.1, 1.5);
  root.add(body, head);
  root.userData.rig = { fallback: true, flash: 0, atkT: -1, ht: -1, t: 0, low: false, meshes: [] };
  return root;
}

export function buildJackal() {
  if (TEMPLATE_ERR) return buildFallbackJackal();
  let defs;
  try { defs = template(); }
  catch (err) { TEMPLATE_ERR = err; lastJackalError = err; console.error('자칼 모델 만들기 실패 (단순한 모양으로 대신 보여줘요):', err); return buildFallbackJackal(); }
  const root = new THREE.Group();
  const b = {}, meshes = [], rest = {};
  for (const k of BONE_ORDER) {
    const [par, pv] = BONES[k];
    const g = new THREE.Group();
    const pp = par ? BONES[par][1] : [0, 0, 0];
    g.position.set(pv[0] - pp[0], pv[1] - pp[1], pv[2] - pp[2]);
    rest[k] = [g.position.x, g.position.y, g.position.z];
    // 부품의 좌표는 모델 전체 기준이라, 뼈대 중심만큼 빼서 뼈대 안쪽 좌표로 바꿔 줘요
    const d = TEMPLATE[k];
    const addMesh = (geo, mat, extra) => {
      const gg = geo.clone(); gg.translate(-pv[0], -pv[1], -pv[2]);
      const m = new THREE.Mesh(gg, mat); m.frustumCulled = false; g.add(m);
      if (extra) Object.assign(m.userData, extra);
      return m;
    };
    if (d.hi) {
      const hiGeo = d.hi.clone(); hiGeo.translate(-pv[0], -pv[1], -pv[2]);
      const m = new THREE.Mesh(hiGeo, MAT); m.frustumCulled = false; m.userData.hi = hiGeo;
      if (d.lo) { const loGeo = d.lo.clone(); loGeo.translate(-pv[0], -pv[1], -pv[2]); m.userData.lo = loGeo; } else m.userData.lo = hiGeo;
      meshes.push(m); g.add(m);
    }
    if (d.metal) addMesh(d.metal, MAT_METAL);
    if (d.eye) addMesh(d.eye, MAT_EYE);
    (par ? b[par] : root).add(g);
    b[k] = g;
  }
  root.userData.rig = { b, rest, meshes, t: Math.random() * 30, ph: Math.random() * TAU, w: 0, gal: 0, howl: 0, atkT: -1, ht: -1, flash: 0, low: false, mode: 0, lunge: 0, crouch: 0, hitFlash: false };
  return root;
}

// 멀리 있으면 털 가시·발톱·이빨을 뺀 가벼운 지오메트리로 바꿔요
function setJackalLod(g, low) {
  const r = g.userData.rig;
  if (r.fallback || r.low === low) return;
  r.low = low;
  for (const m of r.meshes) m.geometry = low ? m.userData.lo : m.userData.hi;
}

// ================= 모션 =================
// speed: 지금 이동 속도(m/s). mode: 서버가 알려준 상태 (0 배회, 1 추적, 2 공격, 4 울부짖기)
export function animateJackal(g, dt, speed, mode, scale) {
  const r = g.userData.rig;
  if (r.fallback) { r.t += dt; return; }
  const b = r.b, rest = r.rest;
  r.t += dt;
  const sp = speed / scale;   // 모델 크기 기준 속도
  const moving = sp > 0.35;
  const gallop = mode === 1 && sp > 4.5;
  // 보폭: 빠를수록 길어요 → 걸음 수(Hz) = 속도 / 보폭
  const stride = 1.7 + 0.22 * Math.min(sp, 14);
  if (moving) r.ph += dt * (sp / stride) * TAU;
  const kw = 1 - Math.exp(-9 * dt);
  r.w += ((moving ? 1 : 0) - r.w) * kw;
  r.gal += ((gallop ? 1 : 0) - r.gal) * (1 - Math.exp(-6 * dt));
  r.howl += ((mode === 4 ? 1 : 0) - r.howl) * (1 - Math.exp(-7 * dt));
  if (r.atkT >= 0) { r.atkT += dt; if (r.atkT > 1.0) r.atkT = -1; }
  if (r.ht >= 0) { r.ht += dt; if (r.ht > 0.35) r.ht = -1; }

  // ---- 공격 곡선: 웅크림 → 몸을 날려 물기 → 복귀 ----
  const W = JACKAL.ATTACK_WINDUP;
  let crouch = 0, lunge = 0, bite = 0, jawOpen = 0;
  if (r.atkT >= 0) {
    const t = r.atkT;
    if (t < W) { const k = sm01(t / W); crouch = k; jawOpen = 0.35 + 0.35 * k; }             // 몸을 낮추고 입을 벌려요
    else if (t < W + 0.16) { const k = sm01((t - W) / 0.16); crouch = 1 - k; lunge = k; bite = k; jawOpen = 0.7 * (1 - k); }   // 몸을 날리며 콱!
    else { const k = sm01((t - W - 0.16) / 0.42); lunge = 1 - k; bite = 1 - k; }
  }
  r.crouch += (crouch - r.crouch) * (1 - Math.exp(-22 * dt));
  r.lunge += (lunge - r.lunge) * (1 - Math.exp(-26 * dt));

  // ---- 다리 걷기·달리기 ----
  const w = r.w, gal = r.gal;
  const OFF_T = { fl: 0, fr: 0.5, bl: 0.5, br: 0 }, OFF_G = { fl: 0, fr: 0.09, bl: 0.52, br: 0.6 };
  const A = lerp(0.5, 0.95, gal) * w;
  for (const k of ['fl', 'fr', 'bl', 'br']) {
    const front = k[0] === 'f', off = lerp(OFF_T[k], OFF_G[k], gal);
    const phi = r.ph + off * TAU;
    const amp = A * (front ? 1 : 0.92);
    let up = -amp * Math.sin(phi);
    const fold = Math.max(0, Math.cos(phi)) * (front ? 1.05 : 0.9) * lerp(0.55, 1.0, gal) * w;   // 앞으로 나올 때 다리를 접어요
    let lo = fold;
    // 공격: 앞다리를 앞으로 뻗어 덮쳐요
    if (front) { up += -1.05 * r.lunge - 0.2 * r.crouch; lo += -0.1 * r.lunge; }
    else { up += 0.35 * r.crouch + 0.25 * r.lunge; }
    // 하울링: 앞다리를 곧게 버티고 뒷다리는 약간 굽혀요
    up += (front ? 0.12 : -0.1) * r.howl;
    b[k + 'U'].rotation.x = up;
    b[k + 'L'].rotation.x = lo;
  }

  // ---- 몸 ----
  const bob = Math.sin(r.ph * 2) * (0.05 * w + 0.07 * gal * w);
  const breathe = Math.sin(r.t * 2.3) * 0.012;
  const pelvis = b.pelvis, chest = b.chest, neck = b.neck, head = b.head, jaw = b.jaw;
  pelvis.position.set(rest.pelvis[0], rest.pelvis[1] + bob - 0.3 * r.crouch - 0.08 * r.howl, rest.pelvis[2] + 1.15 * r.lunge);
  pelvis.rotation.x = 0.13 * Math.sin(r.ph) * gal + 0.22 * r.crouch * 0 - 0.1 * r.lunge;
  pelvis.rotation.z = Math.sin(r.ph) * 0.03 * w;
  chest.rotation.x = -0.13 * Math.sin(r.ph) * gal + 0.2 * r.crouch - 0.28 * r.howl + 0.1 * r.lunge;
  chest.rotation.y = Math.sin(r.ph) * 0.05 * w;
  chest.scale.y = 1 + breathe;
  // 머리·목: 평소엔 두리번, 하울링은 하늘을 향해 쭉, 물 땐 아래로 콱
  const look = Math.sin(r.t * 0.7) * 0.22 * (1 - r.howl) * (1 - w * 0.6);
  neck.rotation.x = 0.1 * Math.sin(r.ph * 2) * w - 1.0 * r.howl + 0.18 * r.crouch - 0.12 * gal + 0.55 * bite;
  neck.rotation.y = look * 0.6;
  head.rotation.x = -0.5 * r.howl + 0.1 * bite - 0.12 * r.crouch;
  head.rotation.y = look * 0.5;
  // 입: 하울링 = 길게 벌어졌다가 떨림 / 추적 = 살짝 벌리고 으르렁 / 공격 = 쩍 벌렸다 콱 닫음
  const growl = (mode === 1 || mode === 2) ? 0.2 + 0.05 * Math.sin(r.t * 18) : 0;
  jaw.rotation.x = Math.max(growl, jawOpen) + 0.58 * r.howl * (0.75 + 0.25 * Math.sin(r.t * 4.5)) * 1.0;
  // 꼬리: 가만히 있을 땐 느긋하게 흔들, 달릴 땐 뒤로 쭉, 하울링 땐 아래로 늘어짐
  b.tail1.rotation.y = Math.sin(r.t * 2.2) * 0.28 * (1 - gal) + Math.sin(r.ph) * 0.1 * w;
  b.tail1.rotation.x = -0.1 + 0.55 * gal * 0 - 0.28 * gal + 0.3 * r.howl - 0.2 * r.crouch;
  b.tail2.rotation.y = Math.sin(r.t * 2.2 - 0.9) * 0.35 * (1 - gal);
  b.tail2.rotation.x = -0.05 + 0.12 * Math.sin(r.t * 2.2 - 0.5) - 0.1 * gal;

  // ---- 피격: 움찔 + 붉게 ----
  if (r.ht >= 0) {
    const k = Math.sin(clamp(r.ht / 0.35, 0, 1) * Math.PI);
    chest.rotation.x += -0.22 * k; neck.rotation.x += -0.25 * k; pelvis.position.z -= 0.2 * k;
  }
  const wantHit = r.flash > 0;
  if (wantHit !== r.hitFlash) { r.hitFlash = wantHit; for (const m of r.meshes) m.material = wantHit ? MAT_HIT : MAT; }
  if (r.flash > 0) r.flash = Math.max(0, r.flash - dt);
}

// 쓰러짐: f = 0 → 1 (서서 있다가 옆으로 눕는 정도). 다리는 뻗고, 꼬리와 고개는 축 늘어져요
function deathPose(g, f, side) {
  const r = g.userData.rig;
  if (r.fallback) return;
  const b = r.b, rest = r.rest;
  b.pelvis.position.set(rest.pelvis[0], rest.pelvis[1] - 0.15 * f, rest.pelvis[2]);
  b.pelvis.rotation.set(0, 0, 0); b.chest.rotation.set(0.1 * f, 0, 0); b.chest.scale.y = 1;
  b.neck.rotation.set(0.35 * f, 0.2 * f * side, 0); b.head.rotation.set(0.2 * f, 0, 0);
  b.jaw.rotation.x = 0.45 * f;
  for (const k of ['fl', 'fr', 'bl', 'br']) {
    const front = k[0] === 'f', s = k[1] === 'l' ? 1 : -1;
    b[k + 'U'].rotation.x = (front ? -0.55 : 0.5) * f * (0.8 + 0.2 * s);
    b[k + 'L'].rotation.x = (front ? 0.5 : -0.2) * f;
  }
  b.tail1.rotation.set(0.35 * f, 0, 0); b.tail2.rotation.set(0.25 * f, 0, 0);
}
const fallCurve = (k) => k >= 1 ? 1 : k < 0.8 ? (k / 0.8) ** 2 : 1 - 0.05 * Math.sin(Math.PI * (k - 0.8) / 0.2);

// ================= 서버가 보낸 자칼을 화면에 그리기 =================
const ANIM_DIST = 140;            // 이 거리(m)보다 멀면 모션 계산을 건너뛰어요 (마지막 자세로 서 있음)
const LOD_NEAR = 55, LOD_FAR = 70;   // 이 거리보다 멀면 털 가시를 뺀 가벼운 모델 (경계에서 깜빡이지 않게 두 값)
const CULL_DIST = 230;            // 이보다 멀면 그리지 않아요

export function createJackalWorld({ scene, camera, T, WATER_LEVEL }) {
  const map = new Map();   // 자칼 id -> { obj, bar, x, z, ry, tx, tz, tr, hp, atkN, mode, sp, dying, dd, side }
  const SCALE = JACKAL.STAND_H / MODEL_H;
  const barGeo = new THREE.PlaneGeometry(1, 1);
  const barBgMat = new THREE.MeshBasicMaterial({ color: 0x120404, transparent: true, opacity: 0.9, depthTest: false, fog: false });
  const barFgMat = new THREE.MeshBasicMaterial({ color: 0xff1111, depthTest: false, fog: false });
  const BAR_W = 1.5, BAR_H = 0.14;

  function makeBar() {
    const g = new THREE.Group();
    const bg = new THREE.Mesh(barGeo, barBgMat); bg.scale.set(BAR_W + 0.06, BAR_H + 0.06, 1); bg.renderOrder = 998;
    const fg = new THREE.Mesh(barGeo, barFgMat); fg.scale.set(BAR_W, BAR_H, 1); fg.position.z = 0.001; fg.renderOrder = 999;
    g.add(bg, fg);
    g.userData.fg = fg;
    g.visible = false;
    return g;
  }

  // 서버가 보낸 목록: [id, x, z, 바라보는 방향, mode, hp, 공격횟수]
  function onSnapshot(list) {
    const seen = new Set();
    for (const [id, x, z, ry, mode, hp, atkN] of list) {
      seen.add(id);
      let e = map.get(id);
      if (!e) {
        const obj = buildJackal();
        obj.scale.setScalar(SCALE);
        obj.rotation.order = 'YXZ';   // 방향(y)을 돌린 뒤 쓰러지는 기울기(z)를 적용
        const bar = makeBar();
        scene.add(obj, bar);
        e = { obj, bar, x, z, ry, tx: x, tz: z, tr: ry, hp, atkN, mode, sp: 0, dying: false, dd: 0, side: 1, first: true };
        map.set(id, e);
      }
      const rig = e.obj.userData.rig;
      e.tx = x; e.tz = z; e.tr = ry;
      if (mode === 3) {   // 죽음: 쓰러지는 모션 시작 (누워 있는 동안 서버가 계속 보내줌)
        if (!e.dying) { e.dying = true; e.dd = 0; e.side = Math.random() < 0.5 ? -1 : 1; rig.atkT = -1; }
      } else if (e.dying) {   // 다시 살아남(리스폰): 자세 되돌리기
        e.dying = false; e.obj.rotation.z = 0;
      }
      if (hp < e.hp) { rig.flash = 0.18; if (mode !== 3 && rig.ht < 0) rig.ht = 0; }      // 맞음 → 붉게 + 움찔
      if (atkN !== e.atkN) { rig.atkT = 0; e.atkN = atkN; }                               // 물어뜯는 모션 시작
      e.mode = mode;
      e.hp = hp;
    }
    for (const [id, e] of map) {
      if (seen.has(id)) continue;
      scene.remove(e.obj, e.bar);   // 죽었거나 멀어짐 (지오메트리·재질은 공유라 지우지 않음)
      map.delete(id);
    }
  }

  function update(dt) {
    const k = 1 - Math.exp(-14 * dt), kr = 1 - Math.exp(-12 * dt), ks = 1 - Math.exp(-8 * dt);
    for (const e of map.values()) {
      const ox = e.x, oz = e.z;
      if (Math.hypot(e.tx - e.x, e.tz - e.z) > 8) { e.x = e.tx; e.z = e.tz; }   // 순간이동(복귀)은 바로 이동
      else { e.x += (e.tx - e.x) * k; e.z += (e.tz - e.z) * k; }
      e.ry += angDiff(e.ry, e.tr) * kr;
      const sp = dt > 0 ? Math.hypot(e.x - ox, e.z - oz) / dt : 0;
      e.sp += (Math.min(sp, 20) - e.sp) * ks;

      const y = Math.max(T.height(e.x, e.z), WATER_LEVEL - 0.8);
      e.obj.position.set(e.x, y, e.z);
      e.obj.rotation.y = e.ry;
      const cx = e.x - camera.position.x, cz = e.z - camera.position.z, d2 = cx * cx + cz * cz;
      e.obj.visible = d2 < CULL_DIST * CULL_DIST;
      if (!e.obj.visible) { e.bar.visible = false; continue; }
      const near = d2 < ANIM_DIST * ANIM_DIST;
      const rig = e.obj.userData.rig;
      setJackalLod(e.obj, rig.low ? d2 > LOD_NEAR * LOD_NEAR : d2 > LOD_FAR * LOD_FAR);
      if (e.dying) {
        e.dd += dt;
        const f = fallCurve(e.dd / JACKAL.DEATH_FALL);
        if (near || e.first) deathPose(e.obj, f, e.side);
        e.obj.rotation.z = e.side * (Math.PI / 2) * 0.96 * f;
        e.obj.position.y = y + 0.5 * SCALE * f;
        e.bar.visible = false;
        e.first = false;
        continue;
      }
      if (near || e.first) animateJackal(e.obj, e.first ? 0.016 : dt, e.sp, e.mode, SCALE);
      e.first = false;

      // 체력바: 맞아서 체력이 줄었을 때만 머리 위에 표시 (카메라를 향함)
      const show = e.hp < JACKAL.HP;
      e.bar.visible = show;
      if (show) {
        const ratio = clamp(e.hp / JACKAL.HP, 0, 1);
        e.bar.position.set(e.x, y + JACKAL.STAND_H * 1.45 + 0.4, e.z);
        e.bar.quaternion.copy(camera.quaternion);
        const fg = e.bar.userData.fg;
        fg.scale.x = Math.max(0.001, BAR_W * ratio);
        fg.position.x = -BAR_W / 2 + (BAR_W * ratio) / 2;
      }
    }
  }

  return { onSnapshot, update };
}

// 개발·점검용 (모델 부품 목록 보기)
export const _template = () => { template(); return TEMPLATE; };
