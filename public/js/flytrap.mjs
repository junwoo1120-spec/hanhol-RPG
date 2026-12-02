// 파리지옥 (화면에 그리는 부분) — 고퀄 버전
// 디자인 시트처럼: 굵게 휘어진 줄기 4개 끝에 달린 머리(타원형 두 장의 턱: 바깥은 결 있는 초록, 안쪽은 핏줄 있는 붉은색 + 연두 테두리, 가장자리에 길고 뾰족한 흰 가시 18개),
// 길쭉한 잎이 방사형으로 깔린 바닥, 어린 봉오리 덫, 풀·이끼·돌, 땅 그림자.
// 모션: 잠든 봉오리 → 깨어나 사람을 바라봄 → 머리가 번갈아 뒤로 젖혔다 물어뜯기 → 5% 확률로 사람을 입에 물고 들어올렸다 땅에 5번 박기 · 피격 · 시들어 쓰러짐.
//
// - 위치·인식·물기·붙잡기·체력은 서버(server.js + flytrap-ai.mjs)가 정하고, 여기서는 서버가 보낸 목록을 보고 그려요.
//   붙잡힌 플레이어 본인의 화면(몸이 입에 매달려 흔들림)은 main.js 가 flytrap-ai.mjs 의 grabHeight/grabMouth 로 그려요. (이 파일의 머리 모션과 같은 곡선)
// - 크기·체력·사거리·확률 같은 설정값은 flytrap-ai.mjs 맨 위 FLYTRAP 에 있어요.
// - 모델 만드는 도구는 lowpoly-util.mjs 에 있어요. 모델은 전부 코드로 만들어서 이미지·glTF 파일이 필요 없어요.
// - 머리·줄기·가시는 지오메트리와 텍스처 한 장(아틀라스)을 모두 같이 써서, 한 마리가 그리기 약 14번이에요.

import * as THREE from 'three';
import { TAU, clamp, lerp, angDiff, h32, place, bake, grid, spike, merge, shadowBlob, leafGeometry } from './lowpoly-util.mjs';

// 기본 설정값: flytrap-ai.mjs 가 있으면 그 값으로 덮어써요. (그 파일에 문제가 있어도 식물은 이 값으로 보이게)
const R = { HP: 657, SIZE: 1, HEADS: 4, BITE_WINDUP: 0.35, DEATH_FALL: 1.4 };
let grabHeight = (t) => 0;   // 붙잡힌 지 t초 뒤 높이 곡선 (flytrap-ai.mjs 에서 가져옴)
try {
  const m = await import('./flytrap-ai.mjs');
  Object.assign(R, m.FLYTRAP);
  grabHeight = m.grabHeight;
} catch (err) { console.warn('flytrap-ai.mjs 를 못 불러와서 기본 설정으로 그립니다:', err); }

// ================= 치수 (머리 로컬 좌표: 경첩이 원점, 입이 +z 방향, 위턱이 위) =================
const STALK_L = 2.4;                      // 줄기 길이
const LOBE_L = 1.9, LOBE_W = 0.8;         // 턱 한 장의 길이 · 반폭
const BASE_R = 0.55;                      // 줄기가 뿌리내린 자리(중심에서 반지름)

// ================= 텍스처 아틀라스 (한 장에 세 구역: 0 = 턱 바깥 · 1 = 턱 안쪽 · 2 = 무늬 없는 흰색(줄기·가시용)) =================
const ATLAS_W = 768, ATLAS_H = 256;
const atlasUV = (region, a, b) => [(region * 256 + 1 + a * 254) / ATLAS_W, b];
const SWATCH_UV = [(2 * 256 + 128) / ATLAS_W, 0.5];

function atlasTexture() {
  const c = document.createElement('canvas');
  c.width = ATLAS_W; c.height = ATLAS_H;
  const ctx = c.getContext('2d');
  // ---- 구역 0: 턱 바깥 (초록. 뿌리→끝으로 밝아지고, 가장자리는 연두, 가운데 굵은 줄 + 비스듬한 잔줄) ----
  ctx.save(); ctx.beginPath(); ctx.rect(0, 0, 256, 256); ctx.clip();
  let g = ctx.createLinearGradient(0, 256, 0, 0);
  g.addColorStop(0, '#41701d'); g.addColorStop(0.5, '#62932a'); g.addColorStop(1, '#86b23c');
  ctx.fillStyle = g; ctx.fillRect(0, 0, 256, 256);
  g = ctx.createLinearGradient(0, 0, 256, 0);
  g.addColorStop(0, 'rgba(200,220,100,.55)'); g.addColorStop(0.16, 'rgba(200,220,100,0)'); g.addColorStop(0.84, 'rgba(200,220,100,0)'); g.addColorStop(1, 'rgba(200,220,100,.55)');
  ctx.fillStyle = g; ctx.fillRect(0, 0, 256, 256);
  ctx.lineCap = 'round';
  ctx.strokeStyle = 'rgba(28,66,16,.5)'; ctx.lineWidth = 5; ctx.beginPath(); ctx.moveTo(128, 256); ctx.lineTo(128, 6); ctx.stroke();
  ctx.strokeStyle = 'rgba(30,72,18,.32)'; ctx.lineWidth = 2;
  for (let y = 236; y > 20; y -= 22) {
    ctx.beginPath(); ctx.moveTo(128, y); ctx.lineTo(10, y - 52); ctx.moveTo(128, y); ctx.lineTo(246, y - 52); ctx.stroke();
  }
  ctx.restore();
  // ---- 구역 1: 턱 안쪽 (붉은색. 가운데가 더 짙고, 가장자리 연두 띠, 부챗살 핏줄) ----
  ctx.save(); ctx.translate(256, 0); ctx.beginPath(); ctx.rect(0, 0, 256, 256); ctx.clip();
  g = ctx.createLinearGradient(0, 256, 0, 0);
  g.addColorStop(0, '#86150f'); g.addColorStop(0.5, '#b32920'); g.addColorStop(1, '#d04c3b');
  ctx.fillStyle = g; ctx.fillRect(0, 0, 256, 256);
  g = ctx.createRadialGradient(128, 150, 6, 128, 150, 130);
  g.addColorStop(0, 'rgba(70,6,6,.38)'); g.addColorStop(1, 'rgba(70,6,6,0)');
  ctx.fillStyle = g; ctx.fillRect(0, 0, 256, 256);
  ctx.strokeStyle = 'rgba(78,8,8,.42)'; ctx.lineWidth = 2;
  for (let i = 0; i < 13; i++) { const x = 8 + i * 20; ctx.beginPath(); ctx.moveTo(128, 250); ctx.quadraticCurveTo(128 + (x - 128) * 0.35, 130, x, 8); ctx.stroke(); }
  ctx.strokeStyle = 'rgba(70,6,6,.55)'; ctx.lineWidth = 4; ctx.beginPath(); ctx.moveTo(128, 256); ctx.lineTo(128, 8); ctx.stroke();
  g = ctx.createLinearGradient(0, 0, 256, 0);   // 가장자리 연두 띠
  g.addColorStop(0, 'rgba(150,190,70,1)'); g.addColorStop(0.07, 'rgba(150,190,70,.85)'); g.addColorStop(0.17, 'rgba(150,190,70,0)');
  g.addColorStop(0.83, 'rgba(150,190,70,0)'); g.addColorStop(0.93, 'rgba(150,190,70,.85)'); g.addColorStop(1, 'rgba(150,190,70,1)');
  ctx.fillStyle = g; ctx.fillRect(0, 0, 256, 256);
  ctx.fillStyle = 'rgba(240,150,120,.28)';   // 점점이 밝은 얼룩
  for (let i = 0; i < 40; i++) { ctx.beginPath(); ctx.arc(30 + h32(i, 1, 3) * 196, 20 + h32(i, 2, 3) * 216, 1.5 + h32(i, 3, 3) * 3, 0, TAU); ctx.fill(); }
  ctx.restore();
  // ---- 구역 2: 흰색 ----
  ctx.fillStyle = '#ffffff'; ctx.fillRect(512, 0, 256, 256);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 2;
  return t;
}

// ================= 턱 한 장 (바깥 껍질 + 안쪽 면 + 가장자리 가시) =================
const lobeHalfW = (v) => LOBE_W * (0.14 + 0.86 * Math.pow(Math.sqrt(Math.max(0, 1 - Math.pow(2 * v - 1, 2))), 0.8));   // 가운데가 넓은 타원
const lobeDome = (u, v) => 0.46 * Math.pow(Math.max(0, 1 - u * u), 0.75) * (0.3 + 0.7 * Math.sin(Math.PI * (0.1 + 0.8 * v)));   // 바깥 껍질이 볼록한 정도

// phase = 가시 위치를 어긋내서 위·아래 턱의 가시가 지퍼처럼 맞물리게
function lobeGeometry(phase, seed) {
  const NU = 8, NV = 9;
  const outer = grid(NU, NV, (a, b) => {
    const u = a * 2 - 1, v = b;
    return { p: [u * lobeHalfW(v), lobeDome(u, v), v * LOBE_L], t: atlasUV(0, a, v) };
  }, 0.05, seed);
  const inner = grid(NU, NV, (a, b) => {
    const u = a * 2 - 1, v = b;
    return { p: [u * lobeHalfW(v), lobeDome(u, v) * 0.72, v * LOBE_L], t: atlasUV(1, a, v) };
  }, 0.04, seed + 1);
  const list = [outer, inner];
  const PER = 9;   // 한쪽에 가시 9개 (양쪽 18개)
  for (const sgn of [-1, 1]) {
    for (let i = 0; i < PER; i++) {
      const v = clamp(0.1 + ((i + phase) / PER) * 0.88, 0.06, 0.98);
      const bx = sgn * lobeHalfW(v) * 0.985, bz = v * LOBE_L;
      const k = 0.85 + h32(i, seed + (sgn > 0 ? 1 : 2), 5) * 0.3;
      const len = 0.62 * k;
      const ox = sgn * 0.5, oz = (v - 0.5) * 0.9, on = Math.hypot(ox, oz);
      const dx = (ox / on) * 0.4, dz = (oz / on) * 0.4, dy = -0.9;   // 바깥 + 아래(반대 턱 쪽)로 휘어 뻗어요
      const dn = Math.hypot(dx, dy, dz);
      const B = [bx, -0.02, bz], T = [bx + (dx / dn) * len - sgn * 0.06, -0.02 + (dy / dn) * len, bz + (dz / dn) * len];
      list.push(spike(B, T, 0.05 + 0.012 * k, 0xb7a67e, 0xf8f1df));
    }
  }
  return merge(list, SWATCH_UV);
}

// 줄기: 가운데가 앞으로 살짝 불룩한 완만한 곡선, 아래는 굵고 위는 가늘게. + 마디 + 작은 곁잎 두 장
function stalkGeometry() {
  const NU = 6, NV = 6;
  const cd = new THREE.Color(0x4a7824), cl = new THREE.Color(0x82b13c);
  const tube = grid(NU, NV, (a, b) => {
    const th = a * TAU, v = b, r = lerp(0.32, 0.15, Math.pow(v, 0.8)) + 0.05 * Math.pow(1 - v, 4);   // 뿌리 쪽은 살짝 퍼짐
    const cz = 0.22 * Math.sin(Math.PI * v);
    return { p: [Math.cos(th) * r, v * STALK_L, cz + Math.sin(th) * r], c: [lerp(cd.r, cl.r, v), lerp(cd.g, cl.g, v), lerp(cd.b, cl.b, v)], t: SWATCH_UV };
  }, 0.06, 7);
  const list = [
    tube,
    bake(new THREE.IcosahedronGeometry(0.3, 0), 0x6f9e32, [0, STALK_L, 0.04], [0, 0, 0], [1, 0.85, 1.1], 0.08, 8),   // 머리와 만나는 마디
    bake(new THREE.IcosahedronGeometry(0.24, 0), 0x45721f, [0, 0.12, 0], [0, 0.4, 0], [1.4, 0.8, 1.4], 0.08, 9),     // 뿌리 쪽 불룩한 부분
  ];
  for (const [yy, yaw, len] of [[0.9, 0.0, 0.75], [1.35, 3.2, 0.6]]) {   // 곁잎
    const lf = leafGeometry(len, 0.17, 0x2f6a24, 0x5ea53f, 11 + len * 10, 0.08, 0.1);
    list.push(place(lf, [0, yy, 0.12], [-0.9, yaw, 0], [1, 1, 1]));
  }
  return merge(list, SWATCH_UV);
}

// ================= 바닥: 길쭉한 잎 · 어린 덫 · 풀 · 이끼 · 돌 =================
function baseGeometry() {
  const list = [];
  for (let i = 0; i < 13; i++) {   // 길쭉한 창 모양 잎: 중심 둘레로 방사형, 끝이 위로 들렸다 아래로 처짐
    const a = (i / 13) * TAU + (h32(i, 1, 21) - 0.5) * 0.35, rr = 0.9 + h32(i, 2, 21) * 1.0, len = 2.2 + h32(i, 3, 21) * 1.3;
    list.push(place(leafGeometry(len, 0.5 + h32(i, 4, 21) * 0.2, 0x1e4c21, 0x56a746, i + 3, 0.2, 0.5), [Math.sin(a) * rr, 0.12 + h32(i, 5, 21) * 0.1, Math.cos(a) * rr], [-0.16 - h32(i, 6, 21) * 0.26, a, 0], [1, 1, 1]));
  }
  for (const [ang, rr, h] of [[0.9, 3.2, 1.1], [3.9, 3.6, 0.9]]) {   // 어린 덫: 가는 줄기 끝에 닫힌 작은 봉오리 (붉은 틈 + 가시)
    const bx = Math.sin(ang) * rr, bz = Math.cos(ang) * rr, tx = bx + Math.sin(ang) * 0.3, tz = bz + Math.cos(ang) * 0.3;
    list.push(spike([bx, 0, bz], [tx, h, tz], 0.1, 0x3f6d22, 0x6c9b30));
    list.push(bake(new THREE.IcosahedronGeometry(0.38, 0), 0x6a9a2c, [tx, h + 0.15, tz], [0, ang, 0], [0.62, 0.5, 1.0], 0.08, 30));
    list.push(bake(new THREE.IcosahedronGeometry(0.2, 0), 0xa82a22, [tx + Math.sin(ang) * 0.05, h + 0.2, tz + Math.cos(ang) * 0.05], [0, ang, 0], [0.5, 0.25, 0.9], 0.08, 31));
    for (let k = 0; k < 5; k++) {
      const z0 = (k - 2) * 0.17;
      list.push(spike([tx + Math.cos(ang) * 0.2 + Math.sin(ang) * z0, h + 0.2, tz - Math.sin(ang) * 0.2 + Math.cos(ang) * z0], [tx + Math.cos(ang) * 0.24 + Math.sin(ang) * z0, h + 0.5, tz - Math.sin(ang) * 0.24 + Math.cos(ang) * z0], 0.025, 0xc4b48a, 0xf5eddb));
    }
  }
  for (let i = 0; i < 46; i++) {   // 풀잎
    const a = h32(i, 1, 23) * TAU, rr = 2.0 + h32(i, 2, 23) * 3.6, h = 0.5 + h32(i, 3, 23) * 0.9, lean = (h32(i, 4, 23) - 0.5) * 0.5, la = h32(i, 5, 23) * TAU;
    const bx = Math.sin(a) * rr, bz = Math.cos(a) * rr;
    list.push(spike([bx, 0, bz], [bx + Math.sin(la) * lean, h, bz + Math.cos(la) * lean], 0.06 + h32(i, 6, 23) * 0.03, 0x2c6428, 0x73b84e));
  }
  for (let i = 0; i < 5; i++) {   // 이끼 더미
    const a = h32(i, 1, 25) * TAU, rr = 2.4 + h32(i, 2, 25) * 2.4;
    list.push(bake(new THREE.IcosahedronGeometry(0.55, 0), 0x2f6030, [Math.sin(a) * rr, 0.06, Math.cos(a) * rr], [0, a, 0], [1.3, 0.38, 1.1], 0.12, i + 80));
  }
  list.push(bake(new THREE.IcosahedronGeometry(0.5, 0), 0x7a736c, [-3.0, 0.15, 2.0], [0.3, 0.8, 0.1], [1.25, 0.7, 0.95], 0.1, 90));
  list.push(bake(new THREE.IcosahedronGeometry(0.34, 0), 0x6a645e, [3.2, 0.1, -1.4], [0.1, 0.2, 0.5], [1, 0.7, 1.2], 0.1, 91));
  list.push(bake(new THREE.IcosahedronGeometry(0.26, 0), 0x827a72, [-1.4, 0.08, -4.0], [0.4, 0.1, 0.2], [1.1, 0.7, 1], 0.1, 92));
  return merge(list);
}

let SHARED = null;
function shared() {
  if (SHARED) return SHARED;
  const upper = lobeGeometry(0, 1);
  const lower = lobeGeometry(0.5, 50);
  lower.applyMatrix4(new THREE.Matrix4().makeRotationZ(Math.PI));   // 뒤집어서 아래턱 (가시는 위로)
  SHARED = {
    upperGeo: upper, lowerGeo: lower, stalkGeo: stalkGeometry(), baseGeo: baseGeometry(),
    atlas: atlasTexture(),
    vcMat: new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide }),
    barGeo: new THREE.PlaneGeometry(1, 1),
    barBgMat: new THREE.MeshBasicMaterial({ color: 0x120404, transparent: true, opacity: 0.9, depthTest: false, fog: false }),
    barFgMat: new THREE.MeshBasicMaterial({ color: 0xff1111, depthTest: false, fog: false }),
  };
  return SHARED;
}

// 한 마리 만들기. rig = 모션에 쓰는 부품 모음
function buildPlant(id) {
  const S = shared();
  const root = new THREE.Group();
  const body = new THREE.Group();
  body.scale.setScalar(R.SIZE);
  root.add(body);
  body.add(shadowBlob(5.6, 0.5));
  const base = new THREE.Mesh(S.baseGeo, S.vcMat);
  body.add(base);

  const mat = new THREE.MeshLambertMaterial({ map: S.atlas, vertexColors: true, side: THREE.DoubleSide });   // 머리·줄기용은 마리마다 따로(맞을 때 번쩍임 · 시들 때 색)
  const heads = [];
  const a0 = (h32(id, 1, 2) - 0.5) * 0.4;
  for (let i = 0; i < R.HEADS; i++) {
    const a = (i / R.HEADS) * TAU + a0;
    const pivot = new THREE.Group();   // 줄기 뿌리: 좌우로 돌고(yaw) 앞으로 기울어요(lean)
    pivot.position.set(Math.sin(a) * BASE_R, 0.1, Math.cos(a) * BASE_R);
    pivot.rotation.order = 'YXZ';
    pivot.add(new THREE.Mesh(S.stalkGeo, mat));
    const headG = new THREE.Group();   // 줄기 끝에서 고개를 숙이고 드는 머리
    headG.position.y = STALK_L;
    const up = new THREE.Group(), low = new THREE.Group();   // 경첩에서 열리는 위턱 · 아래턱
    up.add(new THREE.Mesh(S.upperGeo, mat));
    low.add(new THREE.Mesh(S.lowerGeo, mat));
    headG.add(up, low);
    pivot.add(headG);
    body.add(pivot);
    headG.scale.setScalar(0.92 + h32(id, i, 6) * 0.16);
    // yaw/lean/down/open = 지금 값 (목표 값으로 부드럽게 따라가요)
    heads.push({ pivot, headG, up, low, base: a, yaw: a, lean: 0.15, down: -1.1, open: 0.02, phase: h32(id, i, 8) * 20 });
  }
  root.userData.rig = { body, heads, mat, flash: 0, t: h32(id, 7, 7) * 20 };
  return root;
}

// ================= 서버가 보낸 파리지옥을 화면에 그리기 =================
const ANIM_DIST = 140;    // 이 거리(m)보다 멀면 모션 계산을 건너뛰어요
const CULL_DIST = 230;    // 이보다 멀면 그리지 않아요
const BAR_W = 2.0, BAR_H = 0.15, BAR_Y = 4.0;
const fallCurve = (k) => k >= 1 ? 1 : k * k * (3 - 2 * k);
const BITE_STRIKE = 0.14, BITE_HOLD = 0.1, BITE_RECOVER = 0.4;   // 무는 순간 · 문 채로 · 되돌아가기(초)

export function createFlytrapWorld({ scene, camera, T, WATER_LEVEL }) {
  const S = shared();
  const map = new Map();   // id -> { obj, bar, x, z, ry, hp, biteN, mode, tgtAng, dying, dd, first, biteT, biteHead, grabT }
  const groundAt = (x, z) => Math.max(T.height(x, z), WATER_LEVEL - 0.8);

  function makeBar() {
    const g = new THREE.Group();
    const bg = new THREE.Mesh(S.barGeo, S.barBgMat); bg.scale.set(BAR_W + 0.06, BAR_H + 0.06, 1); bg.renderOrder = 998;
    const fg = new THREE.Mesh(S.barGeo, S.barFgMat); fg.scale.set(BAR_W, BAR_H, 1); fg.position.z = 0.001; fg.renderOrder = 999;
    g.add(bg, fg);
    g.userData.fg = fg;
    g.visible = false;
    return g;
  }
  function dispose(e) {
    scene.remove(e.obj, e.bar);
    e.obj.userData.rig.mat.dispose();   // 마리마다 따로 만든 재질만 치워요 (나머지는 공유)
  }

  // 서버가 보낸 목록: [id, x, z, 방향, mode, hp, 물기횟수, 무는 머리 번호, 머리들이 바라볼 방향]
  function onSnapshot(list) {
    const seen = new Set();
    for (const [id, x, z, ry, mode, hp, biteN, headIdx, tgtAng] of list) {
      seen.add(id);
      let e = map.get(id);
      if (!e) {
        const obj = buildPlant(id);
        obj.position.set(x, groundAt(x, z) - 0.05, z);
        obj.rotation.y = ry;
        const bar = makeBar();
        scene.add(obj, bar);
        e = { obj, bar, x, z, ry, hp, biteN, mode, tgtAng, dying: false, dd: 0, first: true, biteT: -1, biteHead: 0, grabT: -1 };
        map.set(id, e);
        if (mode === 3) { e.dying = true; e.dd = R.DEATH_FALL; }   // 이미 죽어 있는 걸 늦게 봤을 때는 곧바로 쓰러진 모습
      }
      const rig = e.obj.userData.rig;
      e.x = x; e.z = z; e.ry = ry; e.tgtAng = tgtAng;
      if (mode === 3) { if (!e.dying) { e.dying = true; e.dd = 0; e.biteT = -1; e.grabT = -1; } }
      else if (e.dying) {   // 다시 살아남(리스폰): 자세 되돌리기
        e.dying = false; e.dd = 0; rig.mat.color.setRGB(1, 1, 1);
        rig.body.scale.setScalar(R.SIZE); e.obj.position.y = groundAt(x, z) - 0.05;
        for (const h of rig.heads) { h.lean = 0.15; h.down = -1.1; h.open = 0.02; }
      }
      if (hp < e.hp) rig.flash = 0.18;   // 맞음 → 붉게 번쩍
      if (biteN !== e.biteN) { e.biteT = 0; e.biteHead = headIdx % rig.heads.length; e.biteN = biteN; }   // 머리 하나가 물어뜯는 모션 시작
      if (mode === 2 && e.mode !== 2) { e.grabT = 0; e.biteHead = headIdx % rig.heads.length; }   // 사람을 입에 물고 땅에 박기 시작
      if (mode !== 2) e.grabT = -1;
      e.mode = mode;
      e.hp = hp;
    }
    for (const [id, e] of map) {
      if (seen.has(id)) continue;
      dispose(e);   // 죽었거나 멀어짐
      map.delete(id);
    }
  }

  // 머리 하나의 목표 자세를 정해요 (yaw = 식물 기준 바라보는 방향, lean = 줄기 기울기, down = 입이 아래로 향한 각도, open = 턱 벌어진 정도(한 장당 라디안), k = 따라가는 속도)
  function headTarget(e, i, h, t) {
    const awake = e.mode >= 1 && !e.dying;
    const sway = Math.sin(t * 1.4 + h.phase);
    const tgtYaw = e.tgtAng - e.ry;   // 식물 로컬에서 목표를 향하는 방향
    const spread = (i - (R.HEADS - 1) / 2) * 0.3;
    const out = { yaw: h.base, lean: 0.15 + 0.03 * sway, down: -1.1, open: 0.02, k: 4 };   // 잠든 모습: 줄기가 곧게, 턱은 위를 보고 닫힌 봉오리
    if (e.dying) return out;
    if (awake) { out.yaw = tgtYaw + spread; out.lean = 0.7 + 0.08 * sway; out.down = 0.1 + 0.06 * sway; out.open = 0.55 + 0.05 * Math.sin(t * 2 + h.phase); out.k = 6; }

    if (e.mode === 2 && e.grabT >= 0 && i === e.biteHead) {   // 입에 사람을 물고: 번쩍 들었다가 땅에 쾅쾅쾅
      const g = grabHeight(e.grabT);
      return { yaw: tgtYaw, lean: lerp(1.25, 0.05, g), down: lerp(0.55, 0.3, g), open: 0.1, k: 60 };
    }
    if (e.biteT >= 0 && i === e.biteHead && !e.dying) {   // 물어뜯기: 젖히기(WINDUP) → 덮치며 닫기(STRIKE) → 잠깐 문 채로 → 되돌아가기
      const W = R.BITE_WINDUP;
      if (e.biteT < W) return { yaw: tgtYaw, lean: 0.2, down: -0.55, open: 1.0, k: 14 };
      if (e.biteT < W + BITE_STRIKE) return { yaw: tgtYaw, lean: 1.15, down: 0.45, open: 0.02, k: 55 };
      if (e.biteT < W + BITE_STRIKE + BITE_HOLD) return { yaw: tgtYaw, lean: 1.15, down: 0.45, open: 0.02, k: 30 };
      out.k = 8;   // 되돌아갈 땐 위 awake 값으로
    }
    return out;
  }

  function update(dt) {
    for (const e of map.values()) {
      const rig = e.obj.userData.rig;
      const cx = e.x - camera.position.x, cz = e.z - camera.position.z, d2 = cx * cx + cz * cz;
      e.obj.visible = d2 < CULL_DIST * CULL_DIST;
      if (!e.obj.visible) { e.bar.visible = false; continue; }
      const near = d2 < ANIM_DIST * ANIM_DIST;
      if (!near && !e.first && !e.dying) { e.bar.visible = false; continue; }
      rig.t += dt;
      e.obj.rotation.y += angDiff(e.obj.rotation.y, e.ry) * Math.min(1, dt * 8);

      // ---- 물기 / 붙잡기 타이머 ----
      if (e.biteT >= 0) { e.biteT += dt; if (e.biteT > R.BITE_WINDUP + BITE_STRIKE + BITE_HOLD + BITE_RECOVER) e.biteT = -1; }
      if (e.grabT >= 0) e.grabT += dt;
      let fall = 0;
      if (e.dying) { e.dd += dt; fall = fallCurve(e.dd / R.DEATH_FALL); }

      // ---- 머리마다 목표 자세로 부드럽게 ----
      for (let i = 0; i < rig.heads.length; i++) {
        const h = rig.heads[i];
        const tg = headTarget(e, i, h, rig.t);
        if (e.first) { tg.k = 1e3; }
        const f = 1 - Math.exp(-tg.k * dt);
        h.yaw += angDiff(h.yaw, tg.yaw) * f;
        h.lean += (tg.lean - h.lean) * f;
        h.down += (tg.down - h.down) * f;
        h.open += (tg.open - h.open) * f;
        let lean = h.lean, down = h.down, open = h.open;
        if (e.dying) { lean = lerp(lean, 1.5, fall); down = lerp(down, 1.1, fall); open = lerp(open, 0.35, fall); }   // 시들어 축 처짐
        h.pivot.rotation.y = h.yaw;
        h.pivot.rotation.x = lean;
        h.headG.rotation.x = down - lean;   // 머리가 땅에 대해 "down" 만큼 숙이게 (줄기 기울기를 빼 줌)
        h.up.rotation.x = -open;
        h.low.rotation.x = open;
      }
      if (e.first) e.first = false;

      // ---- 색: 맞으면 붉게 번쩍, 죽으면 갈색으로 시듦 ----
      if (rig.flash > 0) rig.flash -= dt;
      const fl = rig.flash > 0 ? rig.flash / 0.18 : 0;
      rig.mat.emissive.setRGB(0.55 * fl, 0.05 * fl, 0.02 * fl);
      if (e.dying) {
        const c = lerp(1, 0.32, fall);
        rig.mat.color.setRGB(c, c * 0.93, c * 0.8);
        rig.body.scale.set(R.SIZE, R.SIZE * (1 - 0.3 * fall), R.SIZE);
        e.bar.visible = false;
        continue;
      }

      // ---- 체력바: 맞아서 체력이 줄었을 때만 머리 위에 표시 (카메라를 향함) ----
      const show = e.hp < R.HP;
      e.bar.visible = show;
      if (show) {
        const ratio = clamp(e.hp / R.HP, 0, 1);
        e.bar.position.set(e.x, e.obj.position.y + BAR_Y * R.SIZE, e.z);
        e.bar.quaternion.copy(camera.quaternion);
        const fg = e.bar.userData.fg;
        fg.scale.x = Math.max(0.001, BAR_W * ratio);
        fg.position.x = -BAR_W / 2 + (BAR_W * ratio) / 2;
      }
    }
  }

  return { onSnapshot, update };
}
