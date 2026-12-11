// 전갈 (사막 몬스터): 3D 모델 · 모션 · 서버가 보낸 전갈을 화면에 그리기
// 참고 이미지: 저폴리(각진 면) 사막 전갈 — 황갈색 껍질에 어두운 갈색 마디, 거대한 집게 둘, 위로 말려 올라간 꼬리와 붉은 독침, 붉게 빛나는 눈, 다리 여덟 개.
//
// 모델은 THREE 기본 도형(낮은 분할)을 한 번만 만들어 뼈대(bone)별로 하나의 지오메트리로 합쳐 두고(정점 색), 전갈마다 같이 써요.
// 서버는 [id, x, z, 바라보는 방향, mode, hp, 공격횟수] 만 보내고, 모션(옆걸음·위협·집게 내려치기·쓰러짐)은 여기서 계산해요.
//   mode: 0 배회, 1 추적, 2 공격, 3 죽음, 4 위협(집게·꼬리 치켜들기)

import * as THREE from 'three';

// 크기: 모델에서 가장 긴 쪽(집게 끝 ~ 꼬리 뒤)이 사람 키(2.4m)의 1.7배 = 4.08m 가 되게 맞춰요 (아래 LONG_SIDE 만 바꾸면 크기가 바뀌어요)
const HUMAN_H = 2.4, LONG_SIDE = HUMAN_H * 1.7;
const SCORPION = { HP: 7950, ATTACK_WINDUP: 0.5, DEATH_FALL: 1.2, BAR_H: 3.4 };   // scorpion-ai.mjs 의 SCORPION 과 같게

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

// ================= 색 (참고 이미지: 황갈색 껍질 + 어두운 갈색 마디, 붉은 눈과 독침) =================
const COL = {
  tan: 0xc79a5a, ltan: 0xd9ad6c, brown: 0x7a4a3a, dark: 0x5a3328, claw: 0x6d3f31, leg: 0xb98a50, legTip: 0x6a4030,
  sting: 0xb8402a, stingTip: 0x70180f, eye: 0xff2a1a, fang: 0xe8d8b8,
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
// 좌표: +z 가 앞, +y 가 위, 발바닥이 y=0. (미터 단위, 몸통 길이 약 3m, 집게를 든 폭 약 4m, 꼬리 끝 높이 약 2.8m)
const BONES = {
  body: [null, [0, 0.8, 0.2]],
  t1: ['body', [0, 0.95, -1.5]], t2: ['t1', [0, 1.5, -1.95]], t3: ['t2', [0, 2.15, -1.8]], t4: ['t3', [0, 2.6, -1.25]], t5: ['t4', [0, 2.7, -0.6]],
  caL: ['body', [0.6, 0.72, 1.0]], chL: ['caL', [1.25, 0.72, 1.5]], cfL: ['chL', [1.55, 0.7, 2.3]],
  caR: ['body', [-0.6, 0.72, 1.0]], chR: ['caR', [-1.25, 0.72, 1.5]], cfR: ['chR', [-1.55, 0.7, 2.3]],
};
// 다리 8개: 몸통 옆에서 위로 꺾였다가 아래로 내려오는 모양. 이름 = l0~l3 (왼쪽), r0~r3 (오른쪽), U = 윗다리, L = 아랫다리
const LEGZ = [0.85, 0.45, 0.05, -0.35];
for (const [sd, s] of [['l', 1], ['r', -1]]) for (let i = 0; i < 4; i++) {
  BONES[sd + i + 'U'] = ['body', [s * 0.55, 0.78, LEGZ[i]]];
  BONES[sd + i + 'L'] = [sd + i + 'U', [s * 1.35, 1.15, LEGZ[i] + (i - 1.5) * -0.25]];
}
const BONE_ORDER = Object.keys(BONES);

function buildParts() {
  const P = {};
  for (const k of BONE_ORDER) P[k] = [];
  const add = (bone, geo, o = {}) => P[bone].push({ geo, hi: !!o.hi, mat: o.mat || 'fur' });
  const F = { detail: 0, jit: 0.07 };   // 각진 면이 보이게 분할을 거의 안 해요

  // ---- 몸통: 머리가슴(앞쪽 큰 껍질) + 배 마디 4개 ----
  add('body', blob([0, 0.8, 0.75], [0.78, 0.4, 0.95], COL.tan, F));
  add('body', blob([0, 0.95, 0.95], [0.5, 0.28, 0.6], COL.ltan, F));
  add('body', box([0, 1.0, 1.55], [0.5, 0.24, 0.4], COL.ltan, [0.35, 0, 0]));          // 이마 판
  for (let i = 0; i < 4; i++) {
    const z = -0.15 - i * 0.38, w = 0.74 - i * 0.07;
    add('body', box([0, 0.78, z], [w * 2, 0.5, 0.36], i % 2 ? COL.tan : COL.brown, [0, 0, 0]));
    add('body', box([0, 1.04, z], [w * 1.5, 0.12, 0.34], i % 2 ? COL.ltan : COL.dark));
  }
  add('body', blob([0, 0.7, -1.55], [0.5, 0.36, 0.4], COL.brown, F));
  for (const s of [1, -1]) {
    add('body', blob([s * 0.28, 1.05, 1.42], [0.12, 0.1, 0.12], COL.eye, { detail: 0, jit: 0 }), { mat: 'eye' });   // 붉은 눈
    add('body', box([s * 0.3, 1.16, 1.42], [0.3, 0.05, 0.1], COL.dark, [0, 0, s * 0.4]));                            // 사나운 눈썹
    add('body', blob([s * 0.7, 0.65, 0.95], [0.3, 0.26, 0.5], COL.brown, F));                                        // 옆 껍질
    for (let i = 0; i < 3; i++) add('body', spike([s * (0.18 + i * 0.12), 0.55, 1.62 + i * 0.02], [s * 0.3, -1, 0.5], 0.3, 0.06, COL.fang), { hi: true });   // 아래턱 송곳니
    for (let i = 0; i < 4; i++) add('body', spike([s * (0.15 + i * 0.16), 1.1 - i * 0.02, 0.9 - i * 0.3], [s * 0.3, 1, -0.2], 0.22, 0.07, COL.brown), { hi: true });   // 등 뾰족뿔
  }

  // ---- 꼬리: 마디마다 황갈색 + 관절에 어두운 갈색 고리, 끝은 붉은 독침 ----
  const tp = (k) => BONES[k][1];
  const tailKeys = ['t1', 't2', 't3', 't4', 't5'];
  tailKeys.forEach((k, i) => {
    const A = tp(k), B = i < 4 ? tp(tailKeys[i + 1]) : [0, 2.45, -0.05];
    const r0 = 0.3 - i * 0.03, r1 = 0.27 - i * 0.03;
    add(k, limb(A, B, r0, r1, i % 2 ? COL.ltan : COL.tan, { sides: 6, jit: 0.06 }));
    add(k, blob(A, [r0 * 1.15, r0 * 1.15, r0 * 1.15], COL.brown, F));
  });
  add('t5', blob([0, 2.42, -0.15], [0.3, 0.3, 0.34], COL.sting, F));
  add('t5', limb([0, 2.42, -0.15], [0, 1.95, 0.12], 0.26, 0.015, COL.stingTip, { sides: 5, jit: 0.05 }));   // 휘어 내려온 독침

  // ---- 집게 ----
  for (const [sd, s] of [['L', 1], ['R', -1]]) {
    const caA = BONES['ca' + sd][1], chA = BONES['ch' + sd][1], cfA = BONES['cf' + sd][1];
    add('ca' + sd, limb(caA, chA, 0.22, 0.2, COL.tan, { sides: 6 }));
    add('ca' + sd, blob(chA, [0.24, 0.24, 0.24], COL.brown, F));
    // 손(집게 몸통) + 고정 손가락(안쪽, 갈색으로 휘어 있음)
    add('ch' + sd, blob([s * 1.5, 0.72, 2.0], [0.46, 0.34, 0.7], COL.tan, F));
    add('ch' + sd, blob([s * 1.45, 0.82, 1.85], [0.3, 0.2, 0.5], COL.ltan, F));
    add('ch' + sd, limb([s * 1.4, 0.7, 2.4], [s * 1.0, 0.66, 3.15], 0.3, 0.04, COL.claw, { sides: 5, jit: 0.07 }));
    // 움직이는 손가락(바깥쪽)
    add('cf' + sd, limb([s * 1.6, 0.72, 2.35], [s * 1.9, 0.66, 3.1], 0.26, 0.04, COL.claw, { sides: 5, jit: 0.07 }));
    add('cf' + sd, blob([s * 1.62, 0.74, 2.5], [0.2, 0.18, 0.3], COL.tan, F));
  }

  // ---- 다리 8개 ----
  for (const [sd, s] of [['l', 1], ['r', -1]]) for (let i = 0; i < 4; i++) {
    const uk = sd + i + 'U', lk = sd + i + 'L';
    const sh = BONES[uk][1], kn = BONES[lk][1];
    const foot = [s * 2.0, 0.0, kn[2] + (i - 1.5) * -0.35];
    add(uk, limb(sh, kn, 0.14, 0.12, COL.leg, { sides: 5 }));
    add(uk, blob(kn, [0.17, 0.17, 0.17], COL.brown, F));
    add(lk, limb(kn, foot, 0.12, 0.03, i % 2 ? COL.leg : COL.legTip, { sides: 5 }));
  }
  return P;
}

// ================= 템플릿 (한 번만 만들어서 공유) =================
let TEMPLATE = null, TEMPLATE_ERR = null, MAT = null, MAT_HIT = null, MAT_EYE = null;
export let lastScorpionError = null;   // 모델 만들기에 실패했을 때 그 오류 (화면에 알려주려고)

function template() {
  if (TEMPLATE) return TEMPLATE;
  const P = buildParts();
  TEMPLATE = {};
  for (const k of BONE_ORDER) {
    const pick = (filter) => { const l = P[k].filter(filter).map((p) => p.geo.clone()); return l.length ? merge(l) : null; };
    TEMPLATE[k] = { hi: pick((p) => p.mat === 'fur'), lo: pick((p) => p.mat === 'fur' && !p.hi), eye: pick((p) => p.mat === 'eye') };
  }
  MAT = new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 0.85, metalness: 0.05 });
  MAT_HIT = new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 0.85, metalness: 0.05, color: 0xff7a6a, emissive: 0x661008 });
  MAT_EYE = new THREE.MeshBasicMaterial({ color: 0xff3020 });
  return TEMPLATE;
}

let MAT_FALLBACK = null;
function buildFallbackScorpion() {   // 모델을 못 만들 때를 위한 단순한 전갈
  if (!MAT_FALLBACK) MAT_FALLBACK = new THREE.MeshStandardMaterial({ color: 0xb98a50, flatShading: true });
  const root = new THREE.Group();
  const body = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.7, 2.6), MAT_FALLBACK); body.position.set(0, 0.8, 0);
  const tail = new THREE.Mesh(new THREE.BoxGeometry(0.5, 2.0, 0.5), MAT_FALLBACK); tail.position.set(0, 1.8, -1.4);
  root.add(body, tail);
  root.userData.rig = { fallback: true, flash: 0, atkT: -1, ht: -1, t: 0, low: false, meshes: [] };
  return root;
}

export function buildScorpion() {
  if (TEMPLATE_ERR) return buildFallbackScorpion();
  try { template(); }
  catch (err) { TEMPLATE_ERR = err; lastScorpionError = err; console.error('전갈 모델 만들기 실패 (단순한 모양으로 대신 보여줘요):', err); return buildFallbackScorpion(); }
  const root = new THREE.Group();
  const b = {}, meshes = [], rest = {};
  for (const k of BONE_ORDER) {
    const [par, pv] = BONES[k];
    const g = new THREE.Group();
    const pp = par ? BONES[par][1] : [0, 0, 0];
    g.position.set(pv[0] - pp[0], pv[1] - pp[1], pv[2] - pp[2]);
    rest[k] = [g.position.x, g.position.y, g.position.z];
    const d = TEMPLATE[k];
    const shifted = (geo) => { const c = geo.clone(); c.translate(-pv[0], -pv[1], -pv[2]); return c; };   // 부품 좌표(모델 전체 기준)를 뼈대 안쪽 좌표로
    if (d.hi) {
      const hiGeo = shifted(d.hi);
      const m = new THREE.Mesh(hiGeo, MAT); m.frustumCulled = false; m.userData.hi = hiGeo; m.userData.lo = d.lo ? shifted(d.lo) : hiGeo;
      meshes.push(m); g.add(m);
    }
    if (d.eye) { const m = new THREE.Mesh(shifted(d.eye), MAT_EYE); m.frustumCulled = false; g.add(m); }
    (par ? b[par] : root).add(g);
    b[k] = g;
  }
  root.userData.rig = { b, rest, meshes, t: Math.random() * 30, ph: Math.random() * TAU, w: 0, threat: 0, atkT: -1, ht: -1, flash: 0, low: false, lunge: 0, hitFlash: false };
  return root;
}

function setScorpionLod(g, low) {
  const r = g.userData.rig;
  if (r.fallback || r.low === low) return;
  r.low = low;
  for (const m of r.meshes) m.geometry = low ? m.userData.lo : m.userData.hi;
}

// ================= 모션 =================
// speed: 지금 이동 속도(m/s). mode: 서버가 알려준 상태 (0 배회, 1 추적, 2 공격, 4 위협)
export function animateScorpion(g, dt, speed, mode, scale) {
  const r = g.userData.rig;
  if (r.fallback) { r.t += dt; return; }
  const b = r.b, rest = r.rest;
  r.t += dt;
  const sp = speed / scale, moving = sp > 0.3, fast = mode === 1 && sp > 4;
  if (moving) r.ph += dt * (1.2 + sp * 0.62) * TAU * 0.5;   // 속도에 비례해서 다리가 빨라져요
  r.w += ((moving ? 1 : 0) - r.w) * (1 - Math.exp(-9 * dt));
  r.threat += ((mode === 4 ? 1 : 0) - r.threat) * (1 - Math.exp(-8 * dt));
  if (r.atkT >= 0) { r.atkT += dt; if (r.atkT > 1.1) r.atkT = -1; }
  if (r.ht >= 0) { r.ht += dt; if (r.ht > 0.35) r.ht = -1; }

  // ---- 공격 곡선: 집게를 높이 들고 벌림 → 내려치며 오므림 → 복귀 ----
  const W = SCORPION.ATTACK_WINDUP;
  let raise = 0, open = 0, slam = 0;
  if (r.atkT >= 0) {
    const t = r.atkT;
    if (t < W) { raise = sm01(t / W); open = raise; }
    else if (t < W + 0.14) { const k = sm01((t - W) / 0.14); raise = 1 - k; open = 1 - k; slam = k; }
    else { slam = 1 - sm01((t - W - 0.14) / 0.45); }
  }
  r.lunge += (slam - r.lunge) * (1 - Math.exp(-24 * dt));

  // ---- 다리: 두 조로 번갈아 움직이는 옆걸음 ----
  const w = r.w, A = (fast ? 0.55 : 0.4) * w;
  for (const [sd, s] of [['l', 1], ['r', -1]]) for (let i = 0; i < 4; i++) {
    const phi = r.ph + (((i + (s > 0 ? 0 : 1)) % 2) * 0.5) * TAU;
    b[sd + i + 'U'].rotation.y = s * A * Math.sin(phi) + (i - 1.5) * 0.05 * r.threat;
    b[sd + i + 'U'].rotation.z = s * (Math.max(0, Math.cos(phi)) * 0.45 * w + 0.12 * r.threat);
    b[sd + i + 'L'].rotation.z = -s * Math.max(0, Math.cos(phi)) * 0.25 * w;
  }

  // ---- 몸 ----
  const body = b.body;
  body.position.set(rest.body[0], rest.body[1] + Math.sin(r.ph * 2) * 0.03 * w - 0.12 * raise + 0.05 * r.threat, rest.body[2] + 0.8 * r.lunge);
  body.rotation.x = -0.16 * r.threat - 0.12 * raise + 0.1 * slam;
  body.rotation.z = Math.sin(r.ph) * 0.03 * w;
  body.scale.y = 1 + Math.sin(r.t * 2.4) * 0.012;

  // ---- 집게: 평소엔 앞에 낮게 늘어뜨려 살짝 벌렸다 오므리고, 위협·공격 땐 번쩍 들고 쫙 벌려요 ----
  const idle = Math.sin(r.t * 1.4) * 0.08, lift = Math.max(r.threat, raise);
  for (const [sd, s] of [['L', 1], ['R', -1]]) {
    const ph2 = sd === 'L' ? 0 : 1.7;
    b['ca' + sd].rotation.x = -0.75 * lift + 0.5 * slam + 0.12 * Math.sin(r.ph + ph2) * w + idle * 0.4;
    b['ca' + sd].rotation.y = s * (-0.25 * lift + 0.08 * Math.sin(r.t * 1.1 + ph2));
    b['ch' + sd].rotation.x = -0.25 * lift + 0.25 * slam;
    b['cf' + sd].rotation.y = s * (0.6 * Math.max(r.threat, open) + 0.12 + idle - 0.75 * slam - 0.1);   // 벌림 → 콱 오므림
  }
  // ---- 꼬리: 느릿느릿 흔들리고, 위협할 땐 더 높이 치켜들어요 ----
  const tl = ['t1', 't2', 't3', 't4', 't5'];
  tl.forEach((k, i) => {
    b[k].rotation.x = Math.sin(r.t * 1.7 - i * 0.55) * 0.06 + (-0.07 * r.threat) - 0.05 * raise + 0.08 * slam;
    b[k].rotation.y = Math.sin(r.t * 1.1 - i * 0.4) * 0.05 * (1 - r.threat);
  });

  // ---- 피격: 움찔 + 붉게 ----
  if (r.ht >= 0) {
    const k = Math.sin(clamp(r.ht / 0.35, 0, 1) * Math.PI);
    body.rotation.x += -0.14 * k; body.position.z -= 0.25 * k;
  }
  const wantHit = r.flash > 0;
  if (wantHit !== r.hitFlash) { r.hitFlash = wantHit; for (const m of r.meshes) m.material = wantHit ? MAT_HIT : MAT; }
  if (r.flash > 0) r.flash = Math.max(0, r.flash - dt);
}

// 쓰러짐: f = 0 → 1. 다리가 오그라들며 몸이 내려앉고, 꼬리는 뒤로 축 처지고 집게는 벌어진 채 떨어져요
function deathPose(g, f, side) {
  const r = g.userData.rig;
  if (r.fallback) return;
  const b = r.b, rest = r.rest;
  b.body.position.set(rest.body[0], rest.body[1] - 0.38 * f, rest.body[2]);
  b.body.rotation.set(0.12 * f, 0, 0.1 * f * side); b.body.scale.y = 1;
  for (const [sd, s] of [['l', 1], ['r', -1]]) for (let i = 0; i < 4; i++) {
    b[sd + i + 'U'].rotation.set(0, s * 0.35 * f * (i % 2 ? 1 : -1), s * 0.55 * f);
    b[sd + i + 'L'].rotation.z = -s * 0.5 * f;
  }
  ['t1', 't2', 't3', 't4', 't5'].forEach((k, i) => { b[k].rotation.set(i === 0 ? -1.05 * f : -0.32 * f, 0, 0); });
  for (const [sd, s] of [['L', 1], ['R', -1]]) {
    b['ca' + sd].rotation.set(0.45 * f, -s * 0.3 * f, 0); b['ch' + sd].rotation.set(0.2 * f, 0, 0); b['cf' + sd].rotation.y = s * 0.7 * f;
  }
}
const fallCurve = (k) => k >= 1 ? 1 : k < 0.8 ? (k / 0.8) ** 2 : 1 - 0.04 * Math.sin(Math.PI * (k - 0.8) / 0.2);

// ================= 서버가 보낸 전갈을 화면에 그리기 =================
const ANIM_DIST = 140, LOD_NEAR = 55, LOD_FAR = 70, CULL_DIST = 230;

export function createScorpionWorld({ scene, camera, T, WATER_LEVEL }) {
  // 모델의 실제 크기를 한 번 재서, 가장 긴 변이 LONG_SIDE 가 되도록 배율을 구해요
  let SCALE = 0.76;
  try {
    const probe = buildScorpion(); probe.updateMatrixWorld(true);
    const sz = new THREE.Box3().setFromObject(probe).getSize(new THREE.Vector3());
    const longest = Math.max(sz.x, sz.y, sz.z);
    if (longest > 0.1) SCALE = LONG_SIDE / longest;
  } catch (err) { console.error('전갈 크기 재기 실패 (기본 배율 사용):', err); }
  const map = new Map();   // 전갈 id -> { obj, bar, x, z, ry, tx, tz, tr, hp, atkN, mode, sp, dying, dd, side }
  const barGeo = new THREE.PlaneGeometry(1, 1);
  const barBgMat = new THREE.MeshBasicMaterial({ color: 0x120404, transparent: true, opacity: 0.9, depthTest: false, fog: false });
  const barFgMat = new THREE.MeshBasicMaterial({ color: 0xff1111, depthTest: false, fog: false });
  const BAR_W = 1.6, BAR_H = 0.15;
  function makeBar() {
    const g = new THREE.Group();
    const bg = new THREE.Mesh(barGeo, barBgMat); bg.scale.set(BAR_W + 0.06, BAR_H + 0.06, 1); bg.renderOrder = 998;
    const fg = new THREE.Mesh(barGeo, barFgMat); fg.scale.set(BAR_W, BAR_H, 1); fg.position.z = 0.001; fg.renderOrder = 999;
    g.add(bg, fg); g.userData.fg = fg; g.visible = false;
    return g;
  }

  // 서버가 보낸 목록: [id, x, z, 바라보는 방향, mode, hp, 공격횟수]
  function onSnapshot(list) {
    const seen = new Set();
    for (const [id, x, z, ry, mode, hp, atkN] of list) {
      seen.add(id);
      let e = map.get(id);
      if (!e) {
        const obj = buildScorpion();
        obj.scale.setScalar(SCALE);
        obj.rotation.order = 'YXZ';
        const bar = makeBar();
        scene.add(obj, bar);
        e = { obj, bar, x, z, ry, tx: x, tz: z, tr: ry, hp, atkN, mode, sp: 0, dying: false, dd: 0, side: 1, first: true };
        map.set(id, e);
      }
      const rig = e.obj.userData.rig;
      e.tx = x; e.tz = z; e.tr = ry;
      if (mode === 3) { if (!e.dying) { e.dying = true; e.dd = 0; e.side = Math.random() < 0.5 ? -1 : 1; rig.atkT = -1; } }
      else if (e.dying) { e.dying = false; e.obj.rotation.z = 0; }
      if (hp < e.hp) { rig.flash = 0.18; if (mode !== 3 && rig.ht < 0) rig.ht = 0; }
      if (atkN !== e.atkN) { rig.atkT = 0; e.atkN = atkN; }
      e.mode = mode; e.hp = hp;
    }
    for (const [id, e] of map) {
      if (seen.has(id)) continue;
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

      const y = Math.max(T.height(e.x, e.z), WATER_LEVEL - 0.8);
      e.obj.position.set(e.x, y, e.z);
      e.obj.rotation.y = e.ry;
      const cx = e.x - camera.position.x, cz = e.z - camera.position.z, d2 = cx * cx + cz * cz;
      e.obj.visible = d2 < CULL_DIST * CULL_DIST;
      if (!e.obj.visible) { e.bar.visible = false; continue; }
      const near = d2 < ANIM_DIST * ANIM_DIST;
      const rig = e.obj.userData.rig;
      setScorpionLod(e.obj, rig.low ? d2 > LOD_NEAR * LOD_NEAR : d2 > LOD_FAR * LOD_FAR);
      if (e.dying) {
        e.dd += dt;
        const f = fallCurve(e.dd / SCORPION.DEATH_FALL);
        if (near || e.first) deathPose(e.obj, f, e.side);
        e.bar.visible = false; e.first = false;
        continue;
      }
      if (near || e.first) animateScorpion(e.obj, e.first ? 0.016 : dt, e.sp, e.mode, SCALE);
      e.first = false;

      const show = e.hp < SCORPION.HP;   // 체력바: 맞아서 체력이 줄었을 때만 머리 위에 표시
      e.bar.visible = show;
      if (show) {
        const ratio = clamp(e.hp / SCORPION.HP, 0, 1);
        e.bar.position.set(e.x, y + SCORPION.BAR_H * SCALE, e.z);
        e.bar.quaternion.copy(camera.quaternion);
        const fg = e.bar.userData.fg;
        fg.scale.x = Math.max(0.001, BAR_W * ratio);
        fg.position.x = -BAR_W / 2 + (BAR_W * ratio) / 2;
      }
    }
  }
  return { onSnapshot, update };
}

export const _template = () => { template(); return TEMPLATE; };
