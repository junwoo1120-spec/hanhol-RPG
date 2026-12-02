// 저폴리 모델 도우미 (라플레시아 · 파리지옥 화면 코드가 같이 써요. 서버는 이 파일을 쓰지 않아요)
//  - grid : 격자로 꽃잎·잎·턱 같은 "휘어진 면"을 만들어요 (면마다 평평하게 음영 → 저폴리 느낌)
//  - spike: 가시·이빨·풀잎 하나(세 면짜리 뾰족한 모양)
//  - bake : 기본 도형(구·원뿔 등)을 옮기고 돌리고 늘려서 색을 입혀요
//  - merge: 여러 조각을 지오메트리 하나로 합쳐요 (그리는 횟수를 줄여서 가볍게)

import * as THREE from 'three';

export const TAU = Math.PI * 2;
export const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
export const lerp = (a, b, t) => a + (b - a) * t;
export const smooth01 = (t) => { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); };
export const smoothstep = (a, b, x) => smooth01((x - a) / (b - a));
export const angDiff = (a, b) => { let d = (b - a) % TAU; if (d > Math.PI) d -= TAU; if (d < -Math.PI) d += TAU; return d; };
export function h32(a, b = 0, c = 0) {   // 같은 입력이면 항상 같은 0~1 값
  let h = (Math.imul(a | 0, 374761393) + Math.imul(b | 0, 668265263) + Math.imul(c | 0, 2147483647)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}

const V3 = THREE.Vector3, Q = THREE.Quaternion, M4 = THREE.Matrix4, EU = THREE.Euler;
const colorOf = (c) => { const k = new THREE.Color(c); return [k.r, k.g, k.b]; };

// 지오메트리를 옮기고(p) 돌리고(r, 라디안) 늘린다(s). 색·UV 는 그대로 두고 면 방향(법선)만 다시 계산해요.
export function place(geo, p = [0, 0, 0], r = [0, 0, 0], s = [1, 1, 1]) {
  geo.applyMatrix4(new M4().compose(new V3(...p), new Q().setFromEuler(new EU(r[0], r[1], r[2], 'YXZ')), new V3(...s)));   // 회전 순서: 먼저 앞뒤로 기울이고(x) 그다음 좌우로 돌려요(y)
  geo.computeVertexNormals();
  return geo;
}

// 기본 도형(구·원뿔·원기둥 …)에 한 가지 색을 입혀요. 면마다 밝기를 살짝 다르게(jit) 해서 깎은 듯한 느낌을 내요.
export function bake(geo, color, p = [0, 0, 0], r = [0, 0, 0], s = [1, 1, 1], jit = 0.07, seed = 1) {
  const g = geo.index ? geo.toNonIndexed() : geo.clone();
  if (g.attributes.uv) g.deleteAttribute('uv');
  place(g, p, r, s);
  const n = g.attributes.position.count, col = new Float32Array(n * 3), c = colorOf(color);
  for (let i = 0; i < n; i += 3) {
    const f = 1 + (h32(i, seed, 17) - 0.5) * 2 * jit;
    for (let k = 0; k < 3; k++) { col[(i + k) * 3] = clamp(c[0] * f, 0, 1); col[(i + k) * 3 + 1] = clamp(c[1] * f, 0, 1); col[(i + k) * 3 + 2] = clamp(c[2] * f, 0, 1); }
  }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  return g;
}

// 격자 면 만들기. fn(u, v) (u, v 는 0~1) 이 { p: [x,y,z], c: [r,g,b] (없으면 흰색), t: [tu,tv] (없으면 u,v) } 를 돌려줘요.
// 면마다 평평하게 음영되고(저폴리), jit 만큼 면마다 밝기가 달라요. 앞뒤 어느 쪽에서 봐도 보이게 하려면 재질을 DoubleSide 로.
export function grid(nu, nv, fn, jit = 0.05, seed = 1) {
  const cache = new Map();
  const at = (i, j) => { const k = i * (nv + 1) + j; let v = cache.get(k); if (!v) { v = fn(i / nu, j / nv); cache.set(k, v); } return v; };
  const pos = [], col = [], uv = [];
  const push = (a, f) => {
    pos.push(a.p[0], a.p[1], a.p[2]);
    const c = a.c || [1, 1, 1];
    col.push(clamp(c[0] * f, 0, 1), clamp(c[1] * f, 0, 1), clamp(c[2] * f, 0, 1));
    uv.push(a.t ? a.t[0] : 0, a.t ? a.t[1] : 0);
  };
  let face = 0;
  for (let i = 0; i < nu; i++) for (let j = 0; j < nv; j++) {
    const a = at(i, j), b = at(i + 1, j), c = at(i + 1, j + 1), d = at(i, j + 1);
    const f1 = 1 + (h32(face++, seed, 31) - 0.5) * 2 * jit, f2 = 1 + (h32(face++, seed, 31) - 0.5) * 2 * jit;
    push(a, f1); push(b, f1); push(c, f1);
    push(a, f2); push(c, f2); push(d, f2);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(pos), 3));
  g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(col), 3));
  g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(uv), 2));
  g.computeVertexNormals();
  return g;
}

// 가시·이빨·풀잎 하나: 밑(B)에서 끝(T)으로 뻗는 세 면짜리 뾰족한 모양. 밑은 colorBase, 끝은 colorTip 으로 번져요.
export function spike(B, T, radius, colorBase, colorTip) {
  const n = new V3(T[0] - B[0], T[1] - B[1], T[2] - B[2]).normalize();
  const ref = Math.abs(n.y) < 0.9 ? new V3(0, 1, 0) : new V3(1, 0, 0);
  const u = new V3().crossVectors(n, ref).normalize(), w = new V3().crossVectors(n, u).normalize();
  const base = [];
  for (let k = 0; k < 3; k++) {
    const a = (k / 3) * TAU;
    base.push([B[0] + (u.x * Math.cos(a) + w.x * Math.sin(a)) * radius, B[1] + (u.y * Math.cos(a) + w.y * Math.sin(a)) * radius, B[2] + (u.z * Math.cos(a) + w.z * Math.sin(a)) * radius]);
  }
  const cb = colorOf(colorBase), ct = colorOf(colorTip);
  const pos = [], col = [];
  for (let k = 0; k < 3; k++) {
    const a = base[k], b = base[(k + 1) % 3];
    pos.push(...a, ...b, ...T);
    col.push(...cb, ...cb, ...ct);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(pos), 3));
  g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(col), 3));
  g.computeVertexNormals();
  return g;
}

// 여러 조각을 하나로. UV 가 없는 조각은 uvDefault 한 점으로 채워요 (텍스처 한 장을 같이 쓰는 모델에서 "무늬 없는 색칠 부분"을 가리킬 때 써요)
export function merge(list, uvDefault = [0.5, 0.5]) {
  let total = 0;
  for (const g of list) total += g.attributes.position.count;
  const pos = new Float32Array(total * 3), nor = new Float32Array(total * 3), col = new Float32Array(total * 3), uv = new Float32Array(total * 2);
  let o = 0;
  for (const g of list) {
    const n = g.attributes.position.count;
    pos.set(g.attributes.position.array, o * 3);
    nor.set(g.attributes.normal.array, o * 3);
    if (g.attributes.color) col.set(g.attributes.color.array, o * 3); else col.fill(1, o * 3, (o + n) * 3);
    if (g.attributes.uv) uv.set(g.attributes.uv.array, o * 2);
    else for (let i = 0; i < n; i++) { uv[(o + i) * 2] = uvDefault[0]; uv[(o + i) * 2 + 1] = uvDefault[1]; }
    o += n;
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  out.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  out.setAttribute('color', new THREE.BufferAttribute(col, 3));
  out.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  out.computeBoundingSphere();
  return out;
}

// 부드러운 동그라미 텍스처 (꽃가루 알갱이 · 땅에 깔리는 그림자)
export function softDotTexture(size = 64) {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const ctx = c.getContext('2d');
  const h = size / 2, g = ctx.createRadialGradient(h, h, 0, h, h, h);
  g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(0.45, 'rgba(255,255,255,.7)'); g.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = g; ctx.fillRect(0, 0, size, size);
  return new THREE.CanvasTexture(c);
}

// 바닥 그림자: 식물 밑에 깔리는 둥글고 부드러운 어두운 얼룩 (땅에서 붕 떠 보이지 않게)
export function shadowBlob(radius, opacity = 0.5) {
  const m = new THREE.Mesh(
    new THREE.CircleGeometry(radius, 20).rotateX(-Math.PI / 2),
    new THREE.MeshBasicMaterial({ map: softDotTexture(64), color: 0x000000, transparent: true, opacity, depthWrite: false, fog: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 })
  );
  m.position.y = 0.12;   // 비탈에서도 땅에 덜 묻히게 살짝 띄우고 깊이 보정
  m.renderOrder = -1;
  return m;
}

// 길쭉한 잎 하나(가운데가 접힌 모양 · 끝이 아래로 살짝 휘어짐). 뿌리가 원점, 끝이 +z. 색은 밑(어둡게)→가장자리(밝게)로 번져요.
export function leafGeometry(len, halfW, colorDark, colorLight, seed = 1, fold = 0.16, droop = 0.35) {
  const cd = colorOf(colorDark), cl = colorOf(colorLight);
  return grid(4, 6, (a, b) => {
    const u = a * 2 - 1, v = b;
    const w = halfW * Math.pow(Math.sin(Math.PI * Math.pow(Math.min(v * 0.95 + 0.04, 1), 0.78)), 0.85);
    const x = u * w;
    const y = fold * (1 - Math.abs(u)) * Math.sin(Math.PI * Math.min(1, v * 1.1)) + droop * (v * v) * -0.6 + 0.35 * v * (1 - v) * len * 0.35 + (h32((a * 4) | 0, (b * 6) | 0, seed) - 0.5) * 0.03;
    const t = clamp(Math.abs(u) * 0.7 + v * 0.3, 0, 1);
    return { p: [x, y, v * len], c: [lerp(cd[0], cl[0], t), lerp(cd[1], cl[1], t), lerp(cd[2], cl[2], t)] };
  }, 0.08, seed);
}
