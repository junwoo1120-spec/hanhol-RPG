import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';

// ============================================================
// 파라오 (디자인 + 관 + 깨어나는 연출 + 싸우는 모습). 관 안에서 자다가, 가까이 오면 깨어나 걸어 나오고, 그 뒤엔 서버(pharaoh-ai.mjs)가 알려주는 대로 걷고·때리고·스킬을 써요 (setCombat).
//
//  모습 (그림 속 '사막 유적의 언데드 파라오'를 둥글둥글한 게임 캐릭터로):
//   · 파랑·금 줄무늬 네메스 두건 + 황금 코브라(우라이오스) + 붕대 감긴 돌 얼굴 + 이글거리는 붉은 눈
//   · 구슬이 줄줄이 달린 황금 목장식(우세크) + 사파이어 가슴 장식, 둥근 황금 어깨 갑옷
//   · 올올이 감긴 붕대 몸·팔·다리, 황금 팔찌·발찌, 황금 허리띠 + 앙크 앞치마, 너덜너덜한 붕대 치마, 금테 두른 검붉은 망토
//   · 큰 돌 주먹(황금 반지), 붉은 보석이 박힌 황금 앙크 지팡이
//  부드러운 곡면(구·캡슐·선반 깎기·둥근 상자)으로 만들고, 금속은 '매트캡'(구슬에 반사된 모습을 입힘)으로 반짝이게 했어요.
//  전체 키 약 6.3m (지팡이는 7.2m).
//
//  관: 방 한가운데 세워진 8.4m 황금 관. 앞쪽(+z) 뚜껑이 쾅 쓰러지고 파라오가 걸어 나와요.
//  시간표(깨어난 순간 = 0초, 컷씬과 같은 시계):
//    0 ~ 4.2   관이 울리고 틈새로 붉은 빛이 새어 나옴 (뚜껑이 점점 심하게 떨림)
//    4.2 ~ 5.1 뚜껑이 앞으로 쓰러짐 → 5.1 쾅! (먼지 · 화면 흔들림), 뚜껑은 곧 모래가 되어 사라짐
//    5.0 ~ 8.8 눈이 타오르고 → 걸어 나옴 (8.4m) → 지팡이를 쿵 짚고 손을 펼침
//    ~ 12.2   얼굴 클로즈업 + 이름 자막 후 끝
// ============================================================

import { createSandAura } from './sand-aura-fx.js';

const TAU = Math.PI * 2;
const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
const lerp = (a, b, t) => a + (b - a) * t;
const sstep = (t) => { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); };
const rnd = (a, b) => { let h = (a * 374761393 + b * 668265263) | 0; h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };

export const PHARAOH_SEQ = {
  SHAKE_FROM: 1.6,     // 뚜껑이 떨리기 시작
  LID_AT: 4.2,         // 뚜껑이 쓰러지기 시작
  LID_DROP: 0.9,       // 쓰러지는 데 걸리는 시간
  EMERGE_AT: 5.0,      // 눈이 타오르며 움직이기 시작
  WALK_FROM: 5.8, WALK_TO: 8.6,   // 걸어 나옴
  WALK_DIST: 8.4,      // 관 앞으로 걸어 나오는 거리 (m)
  TITLE_AT: 9.3,       // 이름 자막
  DUR: 12.2,           // 컷씬 길이
};
const S = PHARAOH_SEQ;

function canvasTex(w, h, draw, rx = 1, ry = 1) {
  const cv = document.createElement('canvas'); cv.width = w; cv.height = h;
  draw(cv.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(cv);
  t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(rx, ry); t.anisotropy = 4;
  return t;
}

// ---------- 둥근 모양 만들기 도우미 ----------
// 끝이 둥글고 위아래 굵기가 다른 팔다리 (선반으로 깎은 모양). 가운데가 원점, 위가 +y
function limbGeo(rTop, rBot, len, seg = 18) {
  const pts = [], n = 7;
  for (let i = 0; i <= n; i++) { const a = (i / n) * Math.PI / 2; pts.push(new THREE.Vector2(Math.sin(a) * rBot * 0.999 + 0.0001, -len / 2 - Math.cos(a) * rBot)); }
  for (let i = 0; i <= n; i++) { const a = (i / n) * Math.PI / 2; pts.push(new THREE.Vector2(Math.cos(a) * rTop * 0.999 + 0.0001, len / 2 + Math.sin(a) * rTop)); }
  return new THREE.LatheGeometry(pts, seg);
}
// 테두리가 둥근 고리(팔찌·허리띠·발찌)
function bandGeo(r, h, t, seg = 28) {
  const p = [[r, -h / 2], [r + t * 0.55, -h / 2 + t * 0.2], [r + t, -h / 2 + t * 0.7], [r + t, h / 2 - t * 0.7], [r + t * 0.55, h / 2 - t * 0.2], [r, h / 2]];
  return new THREE.LatheGeometry(p.map((q) => new THREE.Vector2(q[0], q[1])), seg);
}
const rbox = (w, h, d, r = 0.08, seg = 3) => new RoundedBoxGeometry(w, h, d, seg, Math.min(r, w / 2 - 0.001, h / 2 - 0.001, d / 2 - 0.001));
// 둥근 모서리 사다리꼴 판 (두건 자락 등): 위 폭 wt, 아래 폭 wb, 높이 h, 두께 d
function slabGeo(wt, wb, h, d, bevel = 0.07) {
  const s = new THREE.Shape(), r = 0.16;
  s.moveTo(-wb / 2 + r, -h / 2); s.lineTo(wb / 2 - r, -h / 2); s.quadraticCurveTo(wb / 2, -h / 2, wb / 2, -h / 2 + r);
  s.lineTo(wt / 2, h / 2 - r); s.quadraticCurveTo(wt / 2, h / 2, wt / 2 - r, h / 2); s.lineTo(-wt / 2 + r, h / 2); s.quadraticCurveTo(-wt / 2, h / 2, -wt / 2, h / 2 - r);
  s.lineTo(-wb / 2, -h / 2 + r); s.quadraticCurveTo(-wb / 2, -h / 2, -wb / 2 + r, -h / 2);
  const g = new THREE.ExtrudeGeometry(s, { depth: d, bevelEnabled: true, bevelSize: bevel, bevelThickness: bevel, bevelSegments: 3, curveSegments: 8 });
  g.translate(0, 0, -d / 2); return g;
}
// 늘어진 천 조각 (살짝 휘어짐)
function ribbonGeo(w, len, curl = 0.25, segs = 6) {
  const g = new THREE.PlaneGeometry(w, len, 2, segs), p = g.attributes.position;
  for (let i = 0; i < p.count; i++) { const t = (p.getY(i) + len / 2) / len, x = p.getX(i) / (w / 2); p.setZ(i, curl * (1 - t) * (1 - t) + (x * x) * 0.03); }
  g.computeVertexNormals(); return g;
}

export function createPharaohSet({ layout }) {
  const cof = layout.coffin;
  const G = new THREE.Group();
  G.position.set(cof.x, layout.Y, cof.z);
  G.userData.keepInCave = true;

  // ---------- 무늬 (캔버스) ----------
  const wrapTex = canvasTex(128, 128, (c, w, h) => {
    c.fillStyle = '#d9caa4'; c.fillRect(0, 0, w, h);
    for (let y = 0; y < h; y += 4) { c.fillStyle = `rgba(90,66,30,${0.1 + rnd(y, 1) * 0.16})`; c.fillRect(0, y, w, 1.4); c.fillStyle = `rgba(255,248,224,${0.1 + rnd(y, 2) * 0.12})`; c.fillRect(0, y + 2, w, 1); }
    for (let i = 0; i < 26; i++) { c.fillStyle = `rgba(110,76,36,${0.04 + rnd(i, 3) * 0.1})`; c.beginPath(); c.ellipse(rnd(i, 4) * w, rnd(i, 5) * h, 6 + rnd(i, 6) * 18, 3 + rnd(i, 7) * 8, 0, 0, TAU); c.fill(); }
  }, 2, 3);
  const wrapBump = canvasTex(64, 64, (c, w, h) => { c.fillStyle = '#808080'; c.fillRect(0, 0, w, h); for (let y = 0; y < h; y += 4) { c.fillStyle = '#cfcfcf'; c.fillRect(0, y, w, 2); c.fillStyle = '#303030'; c.fillRect(0, y + 2, w, 1); } }, 2, 3);
  wrapBump.colorSpace = THREE.NoColorSpace;
  const stoneTex = canvasTex(128, 128, (c, w, h) => {
    c.fillStyle = '#8c7862'; c.fillRect(0, 0, w, h);
    for (let i = 0; i < 160; i++) { c.fillStyle = `rgba(${rnd(i, 1) > 0.5 ? '60,44,28' : '190,160,120'},${0.05 + rnd(i, 2) * 0.12})`; c.beginPath(); c.ellipse(rnd(i, 3) * w, rnd(i, 4) * h, 3 + rnd(i, 5) * 14, 2 + rnd(i, 6) * 8, rnd(i, 7) * 3, 0, TAU); c.fill(); }
    c.strokeStyle = 'rgba(40,28,16,.35)'; c.lineWidth = 1; for (let i = 0; i < 7; i++) { c.beginPath(); c.moveTo(rnd(i, 8) * w, rnd(i, 9) * h); c.lineTo(rnd(i, 10) * w, rnd(i, 11) * h); c.stroke(); }
  });
  // 줄무늬(네메스): 한 칸 = 금/파랑 번갈아 4줄
  const stripeTex = canvasTex(32, 64, (c, w, h) => { for (let i = 0; i < 8; i++) { c.fillStyle = i % 2 ? '#f0c04a' : '#1f3d9e'; c.fillRect(0, i * h / 8, w, h / 8); } c.fillStyle = 'rgba(255,255,255,.12)'; c.fillRect(0, 0, w, 3); });
  // 매트캡: 구슬에 반사된 모양 (금속 느낌을 조명 없이 내요)
  const matcap = (stops, rim) => canvasTex(128, 128, (c, w, h) => {
    const g = c.createRadialGradient(w * 0.36, h * 0.3, 2, w / 2, h / 2, w * 0.52);
    stops.forEach(([p, col]) => g.addColorStop(p, col));
    c.fillStyle = g; c.fillRect(0, 0, w, h);
    const r2 = c.createRadialGradient(w * 0.78, h * 0.82, 2, w * 0.78, h * 0.82, w * 0.3); r2.addColorStop(0, rim); r2.addColorStop(1, 'rgba(0,0,0,0)'); c.fillStyle = r2; c.fillRect(0, 0, w, h);
  });
  const capeTex = canvasTex(128, 256, (c, w, h) => {
    c.fillStyle = '#6e211a'; c.fillRect(0, 0, w, h);
    for (let x = 0; x < w; x++) { const s = Math.sin(x / w * TAU * 5) * 0.5 + 0.5; c.fillStyle = `rgba(0,0,0,${0.08 + s * 0.3})`; c.fillRect(x, 0, 1, h); }
    const gr = c.createLinearGradient(0, 0, 0, h); gr.addColorStop(0, 'rgba(0,0,0,.35)'); gr.addColorStop(0.5, 'rgba(0,0,0,0)'); gr.addColorStop(1, 'rgba(0,0,0,.25)'); c.fillStyle = gr; c.fillRect(0, 0, w, h);
    c.fillStyle = '#e2b13c'; c.fillRect(0, h - 14, w, 6); c.fillStyle = '#1f3d9e'; c.fillRect(0, h - 8, w, 4);   // 아래 금테 + 파란 띠 (v=0 이 아래쪽)
    c.fillStyle = '#e2b13c'; c.fillRect(0, 0, 6, h); c.fillRect(w - 6, 0, 6, h);
  });
  const coffinTex = canvasTex(128, 128, (c, w, h) => {
    c.fillStyle = '#e0ae3e'; c.fillRect(0, 0, w, h);
    for (let i = 0; i < 4; i++) { c.fillStyle = '#1f3d9e'; c.fillRect(0, i * 32 + 8, w, 9); c.fillStyle = '#fbe08a'; c.fillRect(0, i * 32 + 4, w, 3); c.fillRect(0, i * 32 + 17, w, 3); }
    c.fillStyle = 'rgba(90,56,10,.22)'; for (let i = 0; i < 90; i++) c.fillRect(rnd(i, 1) * w, rnd(i, 2) * h, 2 + rnd(i, 3) * 5, 1 + rnd(i, 4) * 3);
  });

  // ---------- 재료 ----------
  const goldCap = new THREE.MeshMatcapMaterial({ matcap: matcap([[0, '#fff0a8'], [0.07, '#ffd34f'], [0.3, '#e1a21c'], [0.62, '#a8640c'], [1, '#3a2004']], 'rgba(255,190,80,.5)') });
  const goldDarkCap = new THREE.MeshMatcapMaterial({ matcap: matcap([[0, '#ffe08a'], [0.12, '#d89a22'], [0.45, '#935a0e'], [1, '#241402']], 'rgba(210,150,60,.4)') });
  const lapisCap = new THREE.MeshMatcapMaterial({ matcap: matcap([[0, '#9dbcff'], [0.05, '#3763d8'], [0.24, '#1a389c'], [0.6, '#0e1f5e'], [1, '#040920']], 'rgba(70,110,220,.4)') });
  const std = (o) => new THREE.MeshStandardMaterial({ roughness: 0.85, metalness: 0.0, ...o });
  const M = {
    gold: goldCap, goldDark: goldDarkCap, lapis: lapisCap,
    stone: std({ map: stoneTex, color: 0xffffff, roughness: 0.9, emissive: 0x4c3825 }),
    stoneDark: std({ map: stoneTex, color: 0xb09a80, roughness: 0.95, emissive: 0x33241a }),
    wrap: std({ map: wrapTex, bumpMap: wrapBump, bumpScale: 1.4, color: 0xf0e2bd, roughness: 0.97, emissive: 0x3a301c, side: THREE.DoubleSide }),
    wrapDark: std({ map: wrapTex, bumpMap: wrapBump, bumpScale: 1.4, color: 0xa89270, roughness: 0.97, emissive: 0x2a2114, side: THREE.DoubleSide }),
    cape: std({ map: capeTex, color: 0xffffff, roughness: 0.9, emissive: 0x2a0a06, side: THREE.DoubleSide }),
    staff: std({ color: 0x2a2528, roughness: 0.5, emissive: 0x0a0809 }),
    gem: new THREE.MeshStandardMaterial({ color: 0xff2a2a, emissive: 0xd01212, roughness: 0.15, flatShading: true }),
    sapphire: new THREE.MeshStandardMaterial({ color: 0x3a6cff, emissive: 0x2048d0, roughness: 0.15, flatShading: true }),
    eye: new THREE.MeshBasicMaterial({ color: 0x2a0606 }),
    inside: std({ color: 0x120a06, roughness: 1, emissive: 0x050202 }),
  };
  const nemes = std({ map: stripeTex, emissiveMap: stripeTex, color: 0xffffff, roughness: 0.55, emissive: 0x8c8c8c });
  const dome = std({ map: stripeTex, emissiveMap: stripeTex, color: 0xffffff, roughness: 0.55, emissive: 0x8c8c8c });
  const coffinMat = std({ map: coffinTex, color: 0xffffff, roughness: 0.4, emissive: 0x4a3006 });
  const seamMat = new THREE.MeshBasicMaterial({ color: 0xff5a2a, transparent: true, opacity: 0 });

  const mesh = (geo, mat, x = 0, y = 0, z = 0, parent = null) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); if (parent) parent.add(m); return m; };
  const grp = (x = 0, y = 0, z = 0, parent = null) => { const g = new THREE.Group(); g.position.set(x, y, z); if (parent) parent.add(g); return g; };
  const sph = (r, mat, sx, sy, sz, x, y, z, parent, ws = 20, hs = 14) => { const m = mesh(new THREE.SphereGeometry(r, ws, hs), mat, x, y, z, parent); m.scale.set(sx, sy, sz); return m; };
  const ring = (R, t, mat, x, y, z, parent, sx = 1, sz = 1, tiltX = 0, tiltZ = 0) => { const m = mesh(new THREE.TorusGeometry(R, t, 9, 36), mat, x, y, z, parent); m.rotation.set(Math.PI / 2 + tiltX, 0, tiltZ); m.scale.set(sx, sz, 1); return m; };
  // 팔다리에 감긴 붕대 줄 (살짝 기울여서 칭칭 감은 느낌)
  const wraps = (parent, y0, y1, n, R0, R1, seed, mat = M.wrapDark, sz = 1) => { for (let k = 0; k < n; k++) { const u = n > 1 ? k / (n - 1) : 0, R = lerp(R0, R1, u) + 0.015; const m = ring(R, 0.038, mat, 0, lerp(y0, y1, u) + (rnd(seed, k) - 0.5) * 0.06, 0, parent, 1, sz, (rnd(seed, k + 9) - 0.5) * 0.22, (rnd(seed, k + 19) - 0.5) * 0.22); m.scale.z = 0.55; } };
  const gemCab = (r, mat, x, y, z, parent, sx = 1, sy = 1.3, sz = 0.55) => sph(r, mat, sx, sy, sz, x, y, z, parent, 14, 10);   // 보석 (볼록한 카보숑)
  const cut = (r, mat, x, y, z, parent, sx = 1, sy = 1.35, sz = 0.6) => { const m = mesh(new THREE.OctahedronGeometry(r), mat, x, y, z, parent); m.scale.set(sx, sy, sz); return m; };   // 보석 (각진 컷)

  // ============================================================
  // 파라오 몸
  // ============================================================
  const root = grp(0, 0.3, 0, G);   // 받침(0.3m) 위에 서 있음
  const body = grp(0, 0, 0, root);

  // --- 다리 ---
  function buildLeg(sx) {
    const hip = grp(sx * 0.66, 2.7, 0, body);
    mesh(limbGeo(0.5, 0.42, 0.9), M.wrap, 0, -0.62, 0, hip);
    wraps(hip, -0.3, -0.95, 3, 0.5, 0.45, sx * 3 + 1);
    const knee = grp(0, -1.3, 0, hip);
    sph(0.44, M.stone, 1, 0.95, 1.05, 0, 0, 0.05, knee);          // 무릎(돌)
    mesh(limbGeo(0.42, 0.34, 0.75), M.wrap, 0, -0.78, 0, knee);
    wraps(knee, -0.5, -1.1, 3, 0.4, 0.35, sx * 3 + 2);
    mesh(bandGeo(0.34, 0.34, 0.12), M.gold, 0, -1.28, 0, knee);   // 황금 발목띠
    ring(0.44, 0.045, M.goldDark, 0, -1.12, 0, knee);
    const foot = grp(0, -1.45, 0, knee);
    mesh(rbox(0.86, 0.42, 1.55, 0.18), M.stone, 0, -0.12, 0.3, foot);
    for (let k = -1; k <= 1; k++) { const t = mesh(limbGeo(0.12, 0.12, 0.1, 10), M.stoneDark, k * 0.27, -0.2, 1.1, foot); t.rotation.x = Math.PI / 2; }
    mesh(rbox(0.7, 0.14, 0.9, 0.06), M.gold, 0, 0.1, 0.1, foot);   // 샌들 끈
    return { hip, knee };
  }
  const legL = buildLeg(1), legR = buildLeg(-1);

  // --- 골반 + 허리띠 + 앞치마 + 너덜너덜한 치마 ---
  sph(1.0, M.wrapDark, 1.06, 0.62, 0.82, 0, 2.8, 0, body);
  wraps(body, 2.6, 2.95, 3, 1.0, 1.04, 31, M.wrap, 0.82);
  const belt = mesh(bandGeo(1.02, 0.46, 0.12), M.gold, 0, 3.12, 0, body); belt.scale.set(1.05, 1, 0.83);
  { const rr = ring(1.1, 0.05, M.goldDark, 0, 3.36, 0, body); rr.scale.set(1.05, 0.83, 1); const r2 = ring(1.1, 0.05, M.goldDark, 0, 2.88, 0, body); r2.scale.set(1.05, 0.83, 1); }
  { const b = mesh(rbox(0.8, 0.62, 0.2, 0.12), M.gold, 0, 3.12, 0.93, body); gemCab(0.25, M.sapphire, 0, 3.12, 1.03, body, 0.95, 1.25, 0.6); }
  for (const sx of [-1, 1]) for (let k = 1; k <= 3; k++) { gemCab(0.085, k % 2 ? M.lapis : M.gem, sx * (0.58 + k * 0.28), 3.12, 0.82 - k * 0.12, body, 1, 1, 0.8); }
  {   // 앙크 앞치마 (금 테두리 + 파란 바탕 + 금 구슬 단)
    const sh = (s) => { const p = new THREE.Shape(); const r = 0.16 * s; p.moveTo(-0.95 * s + r, 0); p.lineTo(0.95 * s - r, 0); p.quadraticCurveTo(0.95 * s, 0, 0.95 * s, -r); p.lineTo(0.95 * s, -1.7 * s); p.quadraticCurveTo(0.9 * s, -2.0 * s, 0.4 * s, -2.45 * s); p.quadraticCurveTo(0, -2.75 * s, -0.4 * s, -2.45 * s); p.quadraticCurveTo(-0.9 * s, -2.0 * s, -0.95 * s, -1.7 * s); p.lineTo(-0.95 * s, -r); p.quadraticCurveTo(-0.95 * s, 0, -0.95 * s + r, 0); return p; };
    const o = { depth: 0.08, bevelEnabled: true, bevelSize: 0.05, bevelThickness: 0.05, bevelSegments: 3, curveSegments: 10 };
    const gold = new THREE.Mesh(new THREE.ExtrudeGeometry(sh(1), o), M.gold); gold.position.set(0, 2.92, 0.8); body.add(gold);
    const blue = new THREE.Mesh(new THREE.ExtrudeGeometry(sh(0.8), { ...o, depth: 0.06 }), M.lapis); blue.position.set(0, 2.78, 0.93); body.add(blue);
    const ank = grp(0, 1.5, 1.07, body);
    const loop = mesh(new THREE.TorusGeometry(0.2, 0.065, 10, 24), M.gold, 0, 0.42, 0, ank); loop.scale.set(0.9, 1.15, 1);
    mesh(rbox(0.11, 0.82, 0.1, 0.05), M.gold, 0, -0.05, 0, ank); mesh(rbox(0.58, 0.11, 0.1, 0.05), M.gold, 0, 0.15, 0, ank);
    for (let k = 0; k < 9; k++) { const x = -0.78 + k * 0.195; gemCab(0.06, k % 2 ? M.lapis : M.gold, x, 2.92 - 1.65 + 0.0, 0.95, body, 1, 1, 1); }   // 앞치마 아래쪽 구슬 줄
  }
  for (let k = 0; k < 12; k++) {   // 너덜너덜 붕대 치마 (휘어진 천 조각)
    const a = (k / 12) * TAU, rr = 1.02, len = 1.0 + rnd(k, 1) * 1.1;
    const g = grp(Math.sin(a) * rr * 1.03, 2.55, Math.cos(a) * rr * 0.8, body); g.rotation.y = a; g.rotation.x = 0.1 + rnd(k, 2) * 0.14;
    const m = mesh(ribbonGeo(0.46, len, 0.12 + rnd(k, 3) * 0.18), k % 3 ? M.wrap : M.wrapDark, 0, -len / 2, 0, g); m.rotation.z = (rnd(k, 3) - 0.5) * 0.3;
  }

  // --- 몸통 (술통처럼 둥근 가슴) ---
  const torso = grp(0, 3.0, 0, body);
  {
    const prof = [[0.001, -0.05], [0.95, 0.0], [1.15, 0.35], [1.36, 0.95], [1.4, 1.35], [1.3, 1.75], [0.95, 2.05], [0.001, 2.1]];
    const chest = mesh(new THREE.LatheGeometry(prof.map((q) => new THREE.Vector2(q[0], q[1])), 28), M.wrap, 0, 0, 0, torso); chest.scale.z = 0.74;
    for (let k = 0; k < 6; k++) {   // 가슴을 칭칭 감은 붕대
      const y = 0.2 + k * 0.3, R = lerp(1.05, 1.4, Math.min(1, y / 1.1)) * (y > 1.4 ? lerp(1, 0.78, (y - 1.4) / 0.6) : 1) + 0.03;
      const m = ring(R, 0.045, k % 2 ? M.wrapDark : M.wrap, 0, y, 0, torso, 1, 0.74, (rnd(k, 5) - 0.5) * 0.18, (rnd(k, 6) - 0.5) * 0.14); m.scale.z = 0.5;
    }
    for (let k = 0; k < 5; k++) {   // 가슴에서 늘어진 찢어진 붕대 끈
      const len = 0.9 + rnd(k, 8) * 0.7, g = grp(-1.0 + k * 0.5, 1.0, 1.0 - Math.abs(k - 2) * 0.1, torso); g.rotation.x = -0.12 - rnd(k, 9) * 0.1; g.rotation.z = (rnd(k, 10) - 0.5) * 0.2;
      mesh(ribbonGeo(0.24, len, 0.16), M.wrap, 0, -len / 2, 0, g);
    }
  }
  // 황금 목장식 (우세크): 둥근 고리 여러 겹 + 구슬 늘어뜨림 + 큰 사파이어 가슴 장식
  {
    const rows = [[1.3, 1.86, M.gold], [1.55, 1.74, M.lapis], [1.8, 1.6, M.gold], [2.05, 1.44, M.lapis], [2.28, 1.26, M.gold]];
    for (const [R, y, mat] of rows) { const m = ring(R, 0.14, mat, 0, y, 0, torso, 1, 0.8, 0.0, 0); m.scale.set(1, 0.84, 1.0); m.rotation.x = Math.PI / 2 + 0.16; }
    for (let k = 0; k < 26; k++) {   // 바깥 줄에 달린 물방울 구슬
      const a = (k / 26) * TAU, R = 2.28; if (Math.cos(a) < -0.55) continue;
      const b = sph(0.1, k % 2 ? M.lapis : M.gold, 0.9, 1.5, 0.9, Math.sin(a) * R, 1.05, Math.cos(a) * R * 0.84 + 0.05, torso, 10, 8);
    }
    const pend = mesh(slabGeo(0.9, 0.46, 1.1, 0.14, 0.07), M.gold, 0, 0.95, 1.86, torso); pend.rotation.x = -0.12;
    gemCab(0.27, M.sapphire, 0, 1.08, 2.03, torso, 0.95, 1.25, 0.6);
    for (const sx of [-1, 1]) { cut(0.09, M.gem, sx * 0.3, 0.74, 2.0, torso); cut(0.08, M.sapphire, sx * 0.62, 1.4, 1.9, torso); }
  }
  // 둥근 황금 어깨 갑옷 (조개처럼 겹친 껍질 + 뿔)
  for (const sx of [-1, 1]) {
    const sg = grp(sx * 1.75, 1.8, 0, torso);
    const shell = (r, y, mat, ph) => { const m = mesh(new THREE.SphereGeometry(r, 24, 14, 0, TAU, 0, Math.PI * 0.5), mat, 0, y, 0, sg); m.scale.set(1.2, 0.62, 1.0); m.rotation.z = -sx * 0.5; return m; };
    shell(1.05, -0.05, M.gold); shell(0.86, 0.14, M.goldDark); shell(0.62, 0.3, M.gold);
    const spike = mesh(new THREE.ConeGeometry(0.34, 1.0, 14), M.gold, sx * 0.52, 0.75, 0, sg); spike.rotation.z = -sx * 0.55;
    gemCab(0.14, M.gem, sx * 0.0, 0.52, 0.62, sg, 1, 1.1, 0.6);
  }

  // 망토 (금테 + 파란 띠, 바람에 살랑살랑)
  const CAPE_W = 3.2, CAPE_H = 4.9;
  const capeGeo = new THREE.PlaneGeometry(CAPE_W, CAPE_H, 16, 20);
  { const p = capeGeo.attributes.position; for (let i = 0; i < p.count; i++) { const f = 1 - (p.getY(i) + CAPE_H / 2) / CAPE_H; p.setX(i, p.getX(i) * (0.72 + f * 0.4)); p.setZ(i, Math.sin(p.getX(i) * 2.4) * 0.06 + f * 0.15); } capeGeo.computeVertexNormals(); }
  const cape = mesh(capeGeo, M.cape, 0, 2.3, -1.0, body);
  const capeBase = capeGeo.attributes.position.array.slice();
  { const cl = mesh(new THREE.TorusGeometry(0.26, 0.07, 8, 20), M.gold, 0, 4.62, -0.68, body); gemCab(0.14, M.gem, 0, 4.62, -0.66, body, 1, 1, 0.7); }

  // --- 머리 ---
  const neck = grp(0, 1.95, 0.05, torso);
  mesh(limbGeo(0.44, 0.5, 0.35), M.stoneDark, 0, 0.1, 0, neck);
  const head = grp(0, 0.32, 0.1, neck); head.scale.setScalar(1.22);   // 머리를 크게 (귀엽고 둥글둥글한 비율)
  sph(0.62, M.stone, 0.88, 1.08, 0.9, 0, 0.66, 0.02, head, 28, 20);                  // 두개골
  sph(0.46, M.stone, 0.92, 0.78, 0.9, 0, 0.28, 0.14, head, 22, 14);                  // 턱
  for (const sx of [-1, 1]) sph(0.17, M.stone, 1.0, 0.8, 0.8, sx * 0.36, 0.55, 0.42, head, 12, 10);   // 광대뼈
  { const br = mesh(rbox(0.98, 0.17, 0.4, 0.08), M.stoneDark, 0, 0.9, 0.38, head); br.rotation.x = 0.18; }   // 찌푸린 눈썹뼈
  { const ns = mesh(new THREE.ConeGeometry(0.12, 0.3, 10), M.stoneDark, 0, 0.62, 0.55, head); ns.rotation.x = Math.PI / 2 + 0.25; }
  const eyeGeo = new THREE.SphereGeometry(0.1, 12, 10);
  for (const sx of [-1, 1]) {
    const so = sph(0.17, M.inside, 1.35, 0.75, 0.6, sx * 0.27, 0.8, 0.5, head, 12, 10); so.rotation.z = sx * 0.28;   // 눈구멍
    const e = mesh(eyeGeo, M.eye, sx * 0.27, 0.8, 0.54, head); e.scale.set(1.5, 0.62, 0.5); e.rotation.z = sx * 0.28;
  }
  for (let k = 0; k < 3; k++) { const b = ring(0.5 - Math.abs(k - 1) * 0.015, 0.045, k % 2 ? M.wrapDark : M.wrap, 0, 0.06 + k * 0.17, 0.05, head, 1.0, 1.0, (k % 2 ? 1 : -1) * 0.1, (k - 1) * 0.05); b.scale.set(1.02, 0.95, 1); }   // 입을 가린 붕대 띠
  ring(0.55, 0.045, M.wrapDark, 0, 0.98, 0.04, head, 1.0, 1.0, -0.1, 0.05);
  // 네메스 두건: 둥근 윗덮개 + 양옆 늘어진 자락 + 뒤꼬리 + 금 이마띠
  { const d = mesh(new THREE.SphereGeometry(0.9, 30, 22, 0, TAU, 0, Math.PI * 0.5), dome, 0, 0.98, -0.06, head); d.scale.set(1.02, 1.02, 1.0); }
  { const fb = mesh(bandGeo(0.78, 0.2, 0.09), M.gold, 0, 1.0, -0.04, head); fb.scale.set(1.02, 1, 1.0); }
  for (const sx of [-1, 1]) {
    const lap = mesh(slabGeo(0.5, 0.86, 1.95, 0.32, 0.09), nemes, sx * 0.93, 0.18, 0.04, head); lap.rotation.z = -sx * 0.1; lap.rotation.y = sx * 0.22;
    const trim = mesh(rbox(0.1, 1.9, 0.12, 0.05), M.gold, sx * 1.12, 0.2, 0.34, head); trim.rotation.z = -sx * 0.1; trim.rotation.y = sx * 0.22;
    gemCab(0.09, M.lapis, sx * 1.22, -0.78, 0.36, head, 1, 1, 0.6);
  }
  { const tail = mesh(slabGeo(0.8, 1.35, 2.3, 0.3, 0.09), nemes, 0, 0.1, -0.86, head); tail.rotation.x = -0.12; }
  // 황금 코브라 (우라이오스): 휘어진 몸통 + 부푼 목 + 머리 + 사파이어
  {
    const cob = grp(0, 1.52, 0.84, head);
    const curve = new THREE.CatmullRomCurve3([new THREE.Vector3(0, -0.12, -0.05), new THREE.Vector3(0, 0.08, 0.14), new THREE.Vector3(0, 0.38, 0.06), new THREE.Vector3(0, 0.62, 0.1)]);
    mesh(new THREE.TubeGeometry(curve, 16, 0.13, 10, false), M.gold, 0, 0, 0, cob);
    const hood = sph(0.3, M.gold, 1.15, 1.45, 0.34, 0, 0.84, 0.12, cob, 20, 14);
    ring(0.28, 0.035, M.goldDark, 0, 0.84, 0.15, cob, 1.1, 1.4, 0, 0).rotation.x = 0;
    sph(0.17, M.gold, 1, 0.9, 1.15, 0, 1.2, 0.17, cob, 14, 10);
    for (const sx of [-1, 1]) cut(0.06, M.gem, sx * 0.08, 1.24, 0.3, cob, 1, 1, 1);
    gemCab(0.1, M.sapphire, 0, 0.86, 0.22, cob, 0.9, 1.4, 0.6);
  }
  // 눈에서 번지는 붉은 빛 (켜졌을 때만 보임)
  const glowTex = canvasTex(64, 64, (c, w, h) => { const g = c.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, w / 2); g.addColorStop(0, 'rgba(255,90,50,.95)'); g.addColorStop(0.35, 'rgba(255,40,20,.45)'); g.addColorStop(1, 'rgba(255,20,10,0)'); c.fillStyle = g; c.fillRect(0, 0, w, h); });
  glowTex.wrapS = glowTex.wrapT = THREE.ClampToEdgeWrapping;
  const eyeGlowMat = new THREE.SpriteMaterial({ map: glowTex, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending });
  const eyeGlowL = new THREE.Sprite(eyeGlowMat), eyeGlowR = new THREE.Sprite(eyeGlowMat);
  eyeGlowL.position.set(0.27, 0.8, 0.66); eyeGlowR.position.set(-0.27, 0.8, 0.66); head.add(eyeGlowL, eyeGlowR);

  // --- 팔 ---
  function buildFingers(wr, n, baseY, spread, len1, len2, r, mat, ringGold) {
    const arr = [];
    for (let k = 0; k < n; k++) {
      const x = (k - (n - 1) / 2) * spread;
      const g1 = grp(x, baseY, 0, wr);
      mesh(limbGeo(r, r * 0.92, len1, 10), mat, 0, -len1 / 2, 0, g1);
      const g2 = grp(0, -len1 - 0.02, 0, g1);
      mesh(limbGeo(r * 0.9, r * 0.78, len2, 10), mat, 0, -len2 / 2, 0, g2);
      sph(r * 0.95, mat, 1, 1, 1, 0, 0, 0, g1, 10, 8);
      if (ringGold && k % 2 === 0) { const rg = ring(r * 1.1, 0.03, M.gold, 0, -len1 * 0.55, 0, g1); rg.scale.z = 1; }
      arr.push({ g1, g2 });
    }
    return arr;
  }
  function buildArm(sx, open) {
    const sh = grp(sx * 1.62, 1.55, 0.0, torso);
    sph(0.52, M.wrap, 1, 1, 1, 0, 0, 0, sh, 16, 12);
    mesh(limbGeo(0.42, 0.36, 0.95), M.wrap, 0, -0.68, 0, sh);
    wraps(sh, -0.35, -0.85, 3, 0.42, 0.38, sx * 5 + 40);
    mesh(bandGeo(0.34, 0.2, 0.1), M.gold, 0, -1.02, 0, sh); mesh(bandGeo(0.34, 0.14, 0.08), M.goldDark, 0, -1.2, 0, sh);   // 황금 팔찌
    const el = grp(0, -1.3, 0, sh);
    sph(0.38, M.stone, 1, 1, 1, 0, 0, 0, el, 16, 12);
    mesh(limbGeo(0.36, 0.4, 0.85), M.wrap, 0, -0.62, 0, el);
    wraps(el, -0.25, -0.6, 2, 0.38, 0.4, sx * 5 + 44);
    mesh(bandGeo(0.42, 0.62, 0.13), M.gold, 0, -0.98, 0, el);       // 황금 손목 보호대
    gemCab(0.09, M.gem, 0, -0.98, 0.58, el, 1, 1, 0.5);
    const wr = grp(0, -1.3, 0, el);
    if (!open) {   // 주먹 (지팡이를 쥠)
      mesh(rbox(0.92, 0.72, 0.9, 0.26), M.stone, 0, -0.36, 0.04, wr);
      wr.userData.fingers = buildFingers(wr, 4, -0.2, 0.22, 0.28, 0.24, 0.12, M.stoneDark, true).map((f, i) => { f.g1.position.z = 0.46; f.g1.position.x = (i - 1.5) * 0.22; f.g1.position.y = -0.14; return f; });
      const th = mesh(limbGeo(0.12, 0.1, 0.3, 10), M.stone, sx * 0.48, -0.32, 0.3, wr); th.rotation.z = sx * 0.5; th.rotation.x = -0.5;
    } else {       // 펼친 손 (손가락 5개, 두 마디씩 구부려져요)
      mesh(rbox(1.0, 0.82, 0.42, 0.2), M.stone, 0, -0.4, 0, wr);
      const fing = buildFingers(wr, 4, -0.8, 0.24, 0.42, 0.38, 0.115, M.stone, true);
      fing.forEach((f, i) => { f.g1.rotation.z = (i - 1.5) * 0.1; });
      wr.userData.fingers = fing;
      const t1 = grp(sx * 0.54, -0.42, 0.04, wr); t1.rotation.z = -sx * 0.75;
      mesh(limbGeo(0.13, 0.115, 0.4, 10), M.stone, 0, -0.22, 0, t1); const t2 = grp(0, -0.46, 0, t1); mesh(limbGeo(0.11, 0.1, 0.32, 10), M.stone, 0, -0.17, 0, t2); t2.rotation.x = -0.25;
    }
    return { sh, el, wr };
  }
  const armL = buildArm(1, true), armR = buildArm(-1, false);

  // --- 앙크 지팡이 (오른손 = -x 쪽, 땅에 짚음) ---
  const staff = grp(-1.78, 0, 0.78, body);
  mesh(new THREE.CylinderGeometry(0.1, 0.125, 6.95, 14), M.staff, 0, 3.47, 0, staff);
  mesh(limbGeo(0.14, 0.14, 0.1, 12), M.goldDark, 0, 0.08, 0, staff);
  for (const y of [1.9, 2.9, 4.6, 5.55]) mesh(bandGeo(0.1, 0.22, 0.07, 18), M.gold, 0, y, 0, staff);
  const ankhTop = grp(0, 6.95, 0, staff);
  mesh(bandGeo(0.1, 0.28, 0.1, 18), M.goldDark, 0, 0.1, 0, ankhTop);
  const aloop = mesh(new THREE.TorusGeometry(0.56, 0.14, 12, 30), M.gold, 0, 1.0, 0, ankhTop); aloop.scale.set(0.84, 1.2, 0.9);
  mesh(rbox(0.32, 1.45, 0.3, 0.13), M.gold, 0, -0.05, 0, ankhTop);
  mesh(rbox(1.75, 0.31, 0.3, 0.13), M.gold, 0, 0.42, 0, ankhTop);
  mesh(rbox(0.46, 0.34, 0.36, 0.14), M.goldDark, 0, 0.42, 0, ankhTop);
  const ankhGem = cut(0.28, M.gem, 0, 0.42, 0.2, ankhTop, 1, 1.4, 0.65);
  for (const sx of [-1, 1]) { gemCab(0.13, M.sapphire, sx * 0.8, 0.42, 0.16, ankhTop, 1, 1, 0.6); mesh(limbGeo(0.12, 0.12, 0.05, 10), M.goldDark, sx * 0.9, 0.42, 0, ankhTop).rotation.z = Math.PI / 2; }

  // 은은한 황금 기운 (몸 뒤)
  const auraTex = canvasTex(64, 64, (c, w, h) => { const g = c.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, w / 2); g.addColorStop(0, 'rgba(255,210,110,.55)'); g.addColorStop(1, 'rgba(255,170,60,0)'); c.fillStyle = g; c.fillRect(0, 0, w, h); });
  auraTex.wrapS = auraTex.wrapT = THREE.ClampToEdgeWrapping;
  const aura = new THREE.Mesh(new THREE.PlaneGeometry(9, 9), new THREE.MeshBasicMaterial({ map: auraTex, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending }));
  aura.position.set(0, 3.7, -1.4); root.add(aura);

  // ============================================================
  // 관 (세워진 황금 관) + 뚜껑
  // ============================================================
  const CW = 5.0, CH = 8.4, CD = 2.7;   // 관 바깥 너비 · 높이 · 깊이
  mesh(rbox(6.6, 0.3, 4.4, 0.1), M.goldDark, 0, 0.15, 0.2, G);
  mesh(rbox(7.4, 0.14, 5.2, 0.06), M.lapis, 0, 0.07, 0.2, G);
  const cb = grp(0, 0.3, 0, G);   // 관 몸통 (앞이 열린 상자)
  mesh(rbox(CW, CH, 0.5, 0.14), coffinMat, 0, CH / 2, -CD / 2 + 0.25, cb);                                  // 뒷판
  for (const sx of [-1, 1]) mesh(rbox(0.5, CH, CD, 0.14), coffinMat, sx * (CW / 2 - 0.25), CH / 2, 0, cb);    // 옆판
  mesh(rbox(CW, 0.5, CD, 0.14), coffinMat, 0, CH - 0.25, 0, cb);                                            // 지붕
  mesh(rbox(CW - 1.0, 0.3, CD - 0.5, 0.06), M.inside, 0, 0.15, 0, cb);                                      // 바닥
  mesh(rbox(CW - 1.0, CH - 0.8, 0.1, 0.04), M.inside, 0, CH / 2 - 0.1, -CD / 2 + 0.55, cb);                  // 안쪽 어둠
  mesh(rbox(CW + 0.5, 0.45, CD + 0.5, 0.2), M.gold, 0, CH + 0.02, 0, cb);                                   // 지붕 장식
  {   // 지붕 위 코브라 + 독수리 날개 장식
    const c2 = grp(0, CH + 0.25, 0.55, cb);
    const cv = new THREE.CatmullRomCurve3([new THREE.Vector3(0, 0, -0.1), new THREE.Vector3(0, 0.4, 0.2), new THREE.Vector3(0, 0.9, 0.1), new THREE.Vector3(0, 1.3, 0.2)]);
    mesh(new THREE.TubeGeometry(cv, 16, 0.22, 10, false), M.gold, 0, 0, 0, c2);
    sph(0.5, M.gold, 1.1, 1.3, 0.3, 0, 1.4, 0.25, c2, 18, 12); sph(0.3, M.gold, 1, 0.9, 1.1, 0, 2.2, 0.3, c2, 14, 10);
    cut(0.17, M.gem, 0, 1.4, 0.55, c2);
  }
  for (const sx of [-1, 1]) mesh(bandGeo(0.3, CH + 0.4, 0.14, 20), M.gold, sx * (CW / 2 + 0.02), CH / 2, CD / 2 - 0.05, cb);   // 앞 모서리 금기둥

  // 뚜껑 (아래 앞쪽 모서리에 경첩 → 앞으로 쾅 쓰러짐)
  const lidHinge = grp(0, 0.3, CD / 2 + 0.05, G);
  const lid = grp(0, CH / 2 - 0.15, 0.15, lidHinge);
  mesh(rbox(CW - 0.7, CH - 0.35, 0.5, 0.16), coffinMat, 0, 0, 0, lid);
  mesh(rbox(CW - 0.4, 0.34, 0.62, 0.14), M.gold, 0, CH / 2 - 0.4, 0.02, lid);
  mesh(rbox(CW - 0.4, 0.34, 0.62, 0.14), M.gold, 0, -CH / 2 + 0.55, 0.02, lid);
  {   // 황금 가면 (둥글게) + 파랑·금 두건 + 수염
    const face = grp(0, CH / 2 - 1.8, 0.32, lid);
    const mask = sph(1.0, M.gold, 0.95, 1.2, 0.5, 0, 0, 0, face, 26, 18);
    sph(0.5, M.gold, 1, 0.78, 0.7, 0, -0.62, 0.3, face, 18, 12);
    mesh(new THREE.SphereGeometry(1.35, 26, 12, 0, TAU, 0, Math.PI * 0.5), dome, 0, 0.55, -0.02, face).scale.set(1.0, 0.9, 0.35);
    for (const sx of [-1, 1]) {
      const lp = mesh(slabGeo(0.5, 0.82, 2.5, 0.26, 0.08), nemes, sx * 1.32, -0.45, -0.04, face); lp.rotation.z = -sx * 0.08;
      const e = sph(0.24, M.lapis, 1.6, 0.6, 0.4, sx * 0.4, 0.2, 0.42, face, 14, 10); e.rotation.z = sx * 0.2;
      sph(0.08, M.inside, 1, 1, 0.8, sx * 0.4, 0.2, 0.5, face, 10, 8);
      const bw = mesh(rbox(0.6, 0.1, 0.1, 0.04), M.goldDark, sx * 0.4, 0.46, 0.44, face); bw.rotation.z = sx * 0.2;
    }
    mesh(new THREE.ConeGeometry(0.15, 0.5, 10), M.goldDark, 0, -0.05, 0.52, face).rotation.x = Math.PI / 2 + 0.2;
    const beard = mesh(limbGeo(0.28, 0.2, 1.0, 14), M.lapis, 0, -1.5, 0.22, face); beard.scale.z = 0.5;
    for (let k = 0; k < 4; k++) ring(0.28 - k * 0.012, 0.025, M.gold, 0, -1.15 - k * 0.28, 0.22, face, 1, 0.5);
  }
  {   // 가슴: 엇갈린 두 팔 + 주먹 + 지팡이·도리깨 + 겹겹이 목장식
    const chest = grp(0, 0.4, 0.3, lid);
    for (const sx of [-1, 1]) {
      const a = mesh(limbGeo(0.46, 0.4, 2.3), M.goldDark, sx * 0.62, -0.15, 0, chest); a.rotation.z = -sx * 0.78; a.scale.z = 0.5;
      sph(0.42, M.gold, 1, 1, 0.55, sx * 1.35, 0.9, 0.05, chest, 14, 10);
      const rod = mesh(limbGeo(0.09, 0.09, 3.0), M.gold, sx * 1.12, 0.45, 0.3, chest); rod.rotation.z = sx * 0.2; rod.scale.z = 0.7;
      sph(0.2, M.lapis, 1, 1, 0.8, sx * 1.62, 2.1, 0.3, chest, 12, 8);
    }
    for (let k = 0; k < 4; k++) { const m = ring(1.1 + k * 0.3, 0.09, k % 2 ? M.lapis : M.gold, 0, 1.5 - k * 0.2, 0.1, chest, 1, 0.14); m.rotation.x = Math.PI / 2 + 0.1; }
  }
  {   // 다리 쪽: 앙크 + 줄무늬
    const legs = grp(0, -CH / 2 + 2.35, 0.3, lid);
    mesh(rbox(2.2, 0.16, 0.24, 0.07), M.lapis, 0, 1.2, 0, legs); mesh(rbox(2.2, 0.16, 0.24, 0.07), M.lapis, 0, 0.5, 0, legs);
    const a = grp(0, -0.55, 0.05, legs); const l = mesh(new THREE.TorusGeometry(0.32, 0.09, 10, 20), M.gold, 0, 0.5, 0, a); l.scale.set(0.9, 1.15, 1); mesh(rbox(0.15, 1.0, 0.13, 0.06), M.gold, 0, -0.1, 0, a); mesh(rbox(0.7, 0.15, 0.13, 0.06), M.gold, 0, 0.12, 0, a);
  }
  // 틈새에서 새어 나오는 붉은 빛 (테두리)
  const seamGeo = new THREE.BoxGeometry(1, 1, 1);
  const seams = [];
  { const L = (w, h, x, y) => { const m = new THREE.Mesh(seamGeo, seamMat); m.scale.set(w, h, 0.12); m.position.set(x, y, 0.32); lid.add(m); seams.push(m); };
    L(CW - 0.5, 0.1, 0, CH / 2 - 0.3); L(CW - 0.5, 0.1, 0, -CH / 2 + 0.25); L(0.1, CH - 0.5, -(CW - 0.7) / 2, 0); L(0.1, CH - 0.5, (CW - 0.7) / 2, 0); }

  // 관 안에서 새어 나오는 붉은 기운 (뚜껑이 열리면 보임)
  const redGlow = new THREE.Mesh(new THREE.PlaneGeometry(CW - 1.0, CH - 0.8), new THREE.MeshBasicMaterial({ color: 0xff3a1a, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending }));
  redGlow.position.set(0, CH / 2 + 0.3, -CD / 2 + 0.7); G.add(redGlow);

  // 빛: 관 앞 따뜻한 빛 + 눈에서 나오는 붉은 빛 (G 가 보일 때만 켜져요)
  const warm = new THREE.PointLight(0xffd29a, 95, 0, 1.6); warm.position.set(0, 5.2, 7.2); G.add(warm);
  const red = new THREE.PointLight(0xff3a1c, 0, 0, 1.8); red.position.set(0, 5.4, 1.4); G.add(red);

  // 먼지 (뚜껑이 쓰러질 때 · 걸어 나올 때)
  const DN = 140, dPos = new Float32Array(DN * 3), dVel = new Float32Array(DN * 3), dLife = new Float32Array(DN);
  const dGeo = new THREE.BufferGeometry(); dGeo.setAttribute('position', new THREE.BufferAttribute(dPos, 3));
  const dTex = canvasTex(32, 32, (c, w, h) => { const g = c.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, w / 2); g.addColorStop(0, 'rgba(255,255,255,.9)'); g.addColorStop(1, 'rgba(255,255,255,0)'); c.fillStyle = g; c.fillRect(0, 0, w, h); });
  dTex.wrapS = dTex.wrapT = THREE.ClampToEdgeWrapping;
  const dust = new THREE.Points(dGeo, new THREE.PointsMaterial({ size: 2.4, map: dTex, transparent: true, opacity: 0.55, depthWrite: false, color: 0xd8c08c, sizeAttenuation: true }));
  dust.frustumCulled = false; G.add(dust);
  for (let i = 0; i < DN; i++) { dLife[i] = 0; dPos[i * 3 + 1] = -999; }
  function puff(x, y, z, n, spread, up) {
    let c = 0;
    for (let i = 0; i < DN && c < n; i++) if (dLife[i] <= 0) {
      dPos[i * 3] = x + (Math.random() - 0.5) * spread; dPos[i * 3 + 1] = y; dPos[i * 3 + 2] = z + (Math.random() - 0.5) * spread * 0.6;
      dVel[i * 3] = (Math.random() - 0.5) * 3.2; dVel[i * 3 + 1] = 0.6 + Math.random() * up; dVel[i * 3 + 2] = 0.6 + Math.random() * 3.4;
      dLife[i] = 1.4 + Math.random() * 1.6; c++;
    }
  }

  // ============================================================
  // 자세
  // ============================================================
  const POSE_KEYS = ['hipL', 'hipR', 'kneeL', 'kneeR', 'torsoX', 'torsoY', 'headX', 'headY', 'shLx', 'shLz', 'elL', 'shRx', 'shRz', 'elR', 'fing'];
  const mk = (o) => { const p = {}; for (const k of POSE_KEYS) p[k] = o[k] || 0; return p; };
  const POSE_COFFIN = mk({ torsoX: 0.02, headX: 0.28, shLx: -0.5, shLz: -0.95, elL: -2.0, shRx: -0.2, shRz: -0.05, elR: -0.45, fing: 0.0 });
  const POSE_STAND = mk({ torsoX: -0.03, headX: -0.06, shLx: -0.95, shLz: 0.42, elL: -0.95, shRx: -0.15, shRz: -0.08, elR: -0.4, fing: 1 });
  const cur = mk({});
  const blendPose = (a, b, k, out) => { for (const key of POSE_KEYS) out[key] = lerp(a[key], b[key], k); return out; };
  function applyPose(P) {
    legL.hip.rotation.x = P.hipL; legR.hip.rotation.x = P.hipR; legL.knee.rotation.x = P.kneeL; legR.knee.rotation.x = P.kneeR;
    torso.rotation.x = P.torsoX; torso.rotation.y = P.torsoY; head.rotation.x = P.headX; head.rotation.y = P.headY;
    armL.sh.rotation.set(P.shLx, 0, P.shLz); armL.el.rotation.x = P.elL; armR.sh.rotation.set(P.shRx, 0, P.shRz); armR.el.rotation.x = P.elR;
    const f = armL.wr.userData.fingers; if (f) f.forEach((fg, i) => { const c = 1 - P.fing; fg.g1.rotation.x = -c * 1.0 - Math.sin(clock * 2 + i) * 0.05 * P.fing; fg.g2.rotation.x = -c * 1.3 - Math.sin(clock * 2 + i + 1) * 0.07 * P.fing; });
    const fr = armR.wr.userData.fingers; if (fr) fr.forEach((fg) => { fg.g1.rotation.x = -1.35; fg.g2.rotation.x = -1.5; });
  }

  // ============================================================
  // 상태 · 시간
  // ============================================================
  let clock = 0, state = 'sleep', seqT = -1, lidGone = false, impacted = false, lookYaw = 0;
  const baseZ = 0;   // 파라오가 관 안에 있을 때 root.z
  let lastPuff = 0;
  const cmb = { on: false, hidden: false, snap: null, x: 0, z: 0, ry: 0, tx: 0, tz: 0, tr: 0, sp: 0, ph: 0, mode: 0, atkN: -1, atkT: -1, castN: -1, castT: -1, castKind: 0, deadT: 0, spawnN: -1, riseT: 0, bless: 0, hp: 0, atkPuff: false, castW: 0, aura: null, inited: false };
  const standZ = S.WALK_DIST;

  function setSleep() {
    state = 'sleep'; seqT = -1; lidGone = false; impacted = false;
    lid.visible = true; lidHinge.rotation.x = 0; lidHinge.position.set(0, 0.3, CD / 2 + 0.05); lid.scale.setScalar(1);
    root.position.set(0, 0.3, baseZ); root.rotation.y = 0; M.eye.color.setHex(0x2a0606); seamMat.opacity = 0; redGlow.material.opacity = 0; red.intensity = 0; aura.material.opacity = 0;
    blendPose(POSE_COFFIN, POSE_COFFIN, 0, cur); applyPose(cur);
    G.userData.awake = false;
    cmb.on = false; cmb.hidden = false; cmb.inited = false; cmb.snap = null; cmb.spawnN = -1; root.visible = true; root.rotation.x = 0;
  }
  function setAwakeNow() {   // 이미 깨어 있는 파라오 (나중에 들어온 사람에게 보이는 모습)
    state = 'awake'; seqT = S.DUR + 1; lidGone = true; impacted = true;
    lid.visible = false; root.position.set(0, 0.3, standZ); root.rotation.y = 0;
    M.eye.color.setRGB(1, 0.03, 0.02); seamMat.opacity = 0; redGlow.material.opacity = 0.35; red.intensity = 22; aura.material.opacity = 0.5;
    blendPose(POSE_STAND, POSE_STAND, 0, cur); applyPose(cur); holdStaff();
    G.userData.awake = true;
  }
  function play() { setSleep(); state = 'waking'; seqT = 0; }
  setSleep();

  const world = new THREE.Vector3();
  function rootWorld(out) { return root.getWorldPosition(out || world); }

  function update(dt, meX, meZ) {
    clock += dt;
    cmb.on = state === 'awake' && !!cmb.snap && !cmb.snap[12];   // 컷씬이 끝나(awake) 서버가 싸움 스냅샷을 보내면 싸우는 모습으로
    if (state === 'sleep') { cmb.hidden = false; root.visible = true; }
    eyeGlowMat.opacity = clamp((M.eye.color.r - 0.2) * 1.15, 0, 1) * (0.85 + 0.15 * Math.sin(clock * 9)); eyeGlowL.scale.setScalar(0.75 + M.eye.color.r * 0.35); eyeGlowR.scale.setScalar(0.75 + M.eye.color.r * 0.35);
    // 망토 살랑
    {
      const arr = capeGeo.attributes.position.array;
      for (let i = 0; i < arr.length; i += 3) {
        const y = capeBase[i + 1], f = 1 - (y + CAPE_H / 2) / CAPE_H;   // 아래로 갈수록 크게 흔들림
        arr[i + 2] = capeBase[i + 2] + Math.sin(clock * 1.7 + capeBase[i] * 1.3 + y * 0.8) * 0.16 * f * f + f * 0.25 + Math.sin(capeBase[i] * 2.2 + clock * 0.9) * 0.05 * f;
        arr[i] = capeBase[i] * (1 + f * 0.1);
      }
      capeGeo.attributes.position.needsUpdate = true; capeGeo.computeVertexNormals();
    }
    // 먼지
    let any = false;
    for (let i = 0; i < DN; i++) if (dLife[i] > 0) {
      dLife[i] -= dt; dPos[i * 3] += dVel[i * 3] * dt; dPos[i * 3 + 1] += dVel[i * 3 + 1] * dt; dPos[i * 3 + 2] += dVel[i * 3 + 2] * dt; dVel[i * 3 + 1] *= 1 - dt * 0.8; any = true;
      if (dLife[i] <= 0) dPos[i * 3 + 1] = -999;
    }
    if (any) dGeo.attributes.position.needsUpdate = true;
    ankhGem.scale.set(1 + 0.08 * Math.sin(clock * 3), 1.4 + 0.1 * Math.sin(clock * 3), 0.7);

    if (state === 'sleep') {
      // 숨죽인 관: 틈새가 아주 약하게 맥박침
      seamMat.opacity = 0.06 + 0.05 * Math.sin(clock * 1.4);
      return;
    }
    if (state === 'waking') {
      seqT += dt; const t = seqT;
      // 뚜껑 떨림 + 틈새 빛
      if (t < S.LID_AT) {
        const k = clamp((t - S.SHAKE_FROM) / (S.LID_AT - S.SHAKE_FROM), 0, 1);
        lidHinge.position.x = (Math.sin(t * 61) + Math.sin(t * 37)) * 0.035 * k * k;
        lidHinge.rotation.z = Math.sin(t * 53) * 0.012 * k; lidHinge.rotation.x = Math.max(0, Math.sin(t * 29)) * 0.018 * k;
        seamMat.opacity = clamp(0.15 + k * 0.85 + Math.sin(t * 17) * 0.1, 0, 1); redGlow.material.opacity = k * 0.25; red.intensity = k * 14;
        M.eye.color.setHex(t > 3.6 ? 0x3a0806 : 0x1a0404);
        if (k > 0.3 && Math.random() < dt * 14) puff((Math.random() - 0.5) * 4, 7.5 + Math.random() * 0.6, -0.4, 1, 0.5, 0.2);
      }
      // 뚜껑 쓰러짐
      if (t >= S.LID_AT && !lidGone) {
        const k = clamp((t - S.LID_AT) / S.LID_DROP, 0, 1);
        const fall = k * k * (Math.PI / 2 + 0.035);
        lidHinge.position.x = 0; lidHinge.rotation.z = 0; lidHinge.rotation.x = fall;
        seamMat.opacity = 1 - k;
        if (k >= 1 && !impacted) {
          impacted = true; puff(0, 0.6, 5, 40, 6, 2.2); puff(0, 0.6, 8, 30, 5, 2); puff(-1.5, 0.6, 3, 20, 3, 2); puff(1.5, 0.6, 3, 20, 3, 2);
        }
        if (impacted) {   // 쾅! 하고 살짝 튕긴 뒤 모래가 되어 사라짐
          const u = t - (S.LID_AT + S.LID_DROP);
          lidHinge.rotation.x = Math.PI / 2 + 0.035 - Math.max(0, Math.sin(u * 14)) * 0.06 * Math.exp(-u * 5);
          if (u > 1.0) { const sc = clamp(1 - (u - 1.0) / 0.9, 0, 1); lid.scale.set(1, sc, 1); lid.position.y = (CH / 2 - 0.15) * sc; if (Math.random() < dt * 40) puff((Math.random() - 0.5) * 3, 0.5, 2 + Math.random() * 6, 2, 1.5, 1.5); if (sc <= 0) { lid.visible = false; lidGone = true; } }
        }
      }
      // 눈 · 붉은 빛
      if (t >= S.EMERGE_AT) {
        const k = sstep((t - S.EMERGE_AT) / 0.7), flick = 1 + Math.sin(t * 40) * 0.06;
        M.eye.color.setRGB(1.0 * k * flick + 0.18, 0.025 * k, 0.015 * k); red.intensity = lerp(14, 26, k); redGlow.material.opacity = lerp(0.25, 0.4, k); aura.material.opacity = k * 0.5;
      }
      // 몸 움직임
      const te = t - S.EMERGE_AT;
      if (te < 0) { blendPose(POSE_COFFIN, POSE_COFFIN, 0, cur); cur.headX = POSE_COFFIN.headX + Math.sin(t * 2) * 0.01; }
      else {
        const k1 = sstep(te / 0.9);   // 눈을 뜨고 머리를 들며 팔을 풂
        blendPose(POSE_COFFIN, POSE_STAND, k1, cur);
        const w = clamp((t - S.WALK_FROM) / (S.WALK_TO - S.WALK_FROM), 0, 1), walking = t > S.WALK_FROM && t < S.WALK_TO;
        const ph = (t - S.WALK_FROM) * 2.6 * Math.PI * 0.62;
        if (walking) {
          const amp = Math.sin(w * Math.PI) ** 0.5 * 0.55;
          cur.hipL = Math.sin(ph) * -amp; cur.hipR = Math.sin(ph) * amp; cur.kneeL = Math.max(0, Math.sin(ph + 1.2)) * 0.8 * (amp / 0.55); cur.kneeR = Math.max(0, -Math.sin(ph + 1.2)) * 0.8 * (amp / 0.55);
          cur.torsoY = Math.sin(ph) * 0.12; cur.shLx += Math.sin(ph) * 0.12; cur.headX -= 0.03;
          root.position.y = 0.3 + Math.abs(Math.sin(ph)) * 0.1;
          if (Math.sin(ph) * Math.sin(ph - 0.2) < 0 && t - lastPuff > 0.4) { lastPuff = t; puff(0, 0.4, root.position.z + 1, 8, 2.5, 0.8); }   // 발걸음마다 먼지
        } else root.position.y = 0.3;
        root.position.z = baseZ + standZ * sstep(w);
        if (t >= S.WALK_TO) {   // 지팡이를 쿵 짚고 손을 펼침
          const u = t - S.WALK_TO; cur.shLx = lerp(POSE_STAND.shLx, POSE_STAND.shLx - 0.35, sstep(u / 0.6)); cur.shLz = POSE_STAND.shLz + 0.15 * sstep(u / 0.6);
          root.position.y = 0.3 - Math.max(0, Math.sin(u * 9)) * 0.1 * Math.exp(-u * 3); cur.torsoX = -0.03 - 0.05 * sstep(u / 0.5); cur.headX = -0.1 * sstep(u / 0.5);
          if (u < 0.05 && t - lastPuff > 0.3) { lastPuff = t; puff(-1.8, 0.4, root.position.z + 0.8, 14, 3, 1.2); }
        }
      }
      applyPose(cur); holdStaff();
      if (t >= S.DUR) { state = 'awake'; G.userData.awake = true; }
      return;
    }
    if (cmb.on) { updateCombat(dt); return; }   // 싸우는 중: 서버가 알려준 위치·행동대로 움직여요
    if (cmb.hidden) { root.visible = false; return; }   // 죽어서 모래가 된 뒤 다시 나타나기 전
    // awake (선 채로 숨쉬기 · 눈 깜빡이는 붉은 빛 · 가까이 온 사람 쪽을 서서히 바라봄)
    const b = Math.sin(clock * 1.5);
    blendPose(POSE_STAND, POSE_STAND, 0, cur);
    cur.torsoX += b * 0.012; cur.headX += Math.sin(clock * 0.9) * 0.015; cur.shLx += b * 0.025; cur.fing = 1;
    if (meX !== undefined) {
      const wx = G.position.x + 0, wz = G.position.z + root.position.z;
      const want = Math.atan2(meX - wx, meZ - wz), dy = Math.atan2(Math.sin(want - lookYaw), Math.cos(want - lookYaw));
      lookYaw += clamp(dy, -1, 1) * Math.min(1, dt * 1.2); root.rotation.y = lookYaw * 0.8;
    }
    root.position.y = 0.3 + b * 0.012;
    M.eye.color.setRGB(1, 0.03 + 0.02 * Math.sin(clock * 5), 0.02);
    red.intensity = 22 + Math.sin(clock * 3) * 3; aura.material.opacity = 0.42 + 0.08 * Math.sin(clock * 2);
    applyPose(cur); holdStaff();
  }

  // ============================================================
  // 싸우는 모습 (pharaoh-combat.js 가 서버 스냅샷을 setCombat 으로 넘겨줘요)
  //   스냅샷: [x, z, 방향, mode(0 대기·1 이동·2 평타·3 죽음·4 스킬), hp, 평타횟수, 전투중, 시전횟수, 시전종류(1 소용돌이·2 가호·3 소환), 가호켜짐, 소용돌이, 되살아난횟수, 사라짐]
  // ============================================================
  const CAST_SEC = { 1: 1.4, 2: 1.1, 3: 1.8 };
  const angD = (a, b) => { let d = (b - a) % TAU; if (d > Math.PI) d -= TAU; if (d < -Math.PI) d += TAU; return d; };
  function setCombat(a) {   // a = 서버 스냅샷 (빈 배열 = 싸움 없음)
    cmb.snap = a && a.length ? a : null;
    if (!cmb.snap) { cmb.on = false; if (cmb.hidden === false && cmb.inited) { cmb.inited = false; root.rotation.x = 0; root.visible = true; } return; }
    if (cmb.snap[12]) { cmb.on = false; cmb.hidden = true; return; }   // 모래가 되어 사라진 상태
    cmb.hidden = false;
  }
  function enterCombat() {   // 처음(또는 다시 나타날 때) 서버 위치로 바로 옮기고 모습을 정리
    const a = cmb.snap;
    cmb.x = cmb.tx = a[0]; cmb.z = cmb.tz = a[1]; cmb.ry = cmb.tr = a[2]; cmb.sp = 0; cmb.ph = 0;
    cmb.atkN = a[5]; cmb.castN = a[7]; cmb.atkT = -1; cmb.castT = -1; cmb.castW = 0; cmb.deadT = 0; cmb.mode = a[3]; cmb.hp = a[4];
    root.rotation.order = 'YXZ'; root.rotation.x = 0; root.visible = true;
    lookYaw = a[2]; cmb.inited = true;
    M.eye.color.setRGB(1, 0.03, 0.02); red.intensity = 22; redGlow.material.opacity = 0.35; aura.material.opacity = 0.45;
  }
  function combatPos() { return cmb.on || (cmb.inited && cmb.snap) ? { x: cmb.x, z: cmb.z, dead: cmb.mode === 3, hidden: cmb.hidden } : null; }
  const stk = (a, b, t) => lerp(a, b, sstep(t));
  function updateCombat(dt) {
    const a = cmb.snap;
    if (!a) { cmb.on = false; return; }
    if (!cmb.inited || (a[11] !== cmb.spawnN && a[3] !== 3)) {   // 처음이거나 되살아남: 모래 속에서 솟아올라요
      const respawn = cmb.inited || cmb.spawnN >= 0;
      enterCombat();
      if (respawn && a[11] !== cmb.spawnN) { cmb.riseT = 1.8; for (let k = 0; k < 5; k++) puff(cmb.x - cof.x, 0.5, cmb.z - cof.z, 10, 5, 1.8); }
      cmb.spawnN = a[11];
    }
    cmb.tx = a[0]; cmb.tz = a[1]; cmb.tr = a[2];
    const k = 1 - Math.exp(-12 * dt), kr = 1 - Math.exp(-9 * dt);
    const ox = cmb.x, oz = cmb.z;
    if (Math.hypot(cmb.tx - cmb.x, cmb.tz - cmb.z) > 10) { cmb.x = cmb.tx; cmb.z = cmb.tz; } else { cmb.x += (cmb.tx - cmb.x) * k; cmb.z += (cmb.tz - cmb.z) * k; }
    cmb.ry += angD(cmb.ry, cmb.tr) * kr;
    const spd = dt > 0 ? Math.hypot(cmb.x - ox, cmb.z - oz) / dt : 0;
    cmb.sp += (Math.min(spd, 12) - cmb.sp) * (1 - Math.exp(-8 * dt));
    const mode = a[3]; cmb.mode = mode; cmb.hp = a[4]; cmb.bless = a[9];
    if (a[5] !== cmb.atkN) { cmb.atkN = a[5]; cmb.atkT = 0; cmb.atkPuff = false; }
    if (a[7] !== cmb.castN) { cmb.castN = a[7]; cmb.castT = 0; cmb.castKind = a[8]; cmb.castPuff = false; }
    if (cmb.atkT >= 0) { cmb.atkT += dt; if (cmb.atkT > 1.9) cmb.atkT = -1; }
    if (cmb.castT >= 0) { cmb.castT += dt; if (cmb.castT > (CAST_SEC[cmb.castKind] || 1.5) + 0.5) cmb.castT = -1; }

    root.position.x = cmb.x - cof.x; root.position.z = cmb.z - cof.z;
    root.rotation.y = cmb.ry;

    // ---- 사막의 가호 오라 (가호 시전 중 · 켜져 있는 동안 몸을 도는 모래 회오리) ----
    const wantAura = mode !== 3 && (cmb.bless === 1 || (cmb.castKind === 2 && cmb.castT >= 0 && cmb.castT < 1.6));
    if (wantAura && !cmb.aura) { cmb.aura = createSandAura({ height: 6.6, radius: 2.7, particles: 90 }); root.add(cmb.aura.group); }
    if (cmb.aura) { cmb.aura.setOn(wantAura); cmb.aura.update(dt); if (!wantAura && cmb.aura.level === 0) { root.remove(cmb.aura.group); cmb.aura.dispose(); cmb.aura = null; } }

    const fx = Math.sin(cmb.ry), fz = Math.cos(cmb.ry), rx = root.position.x, rz = root.position.z;
    blendPose(POSE_STAND, POSE_STAND, 0, cur);
    let by = 0.3;

    if (mode === 3) {   // 죽음: 뒤로 쓰러져 누워 있다가 모래 속으로 가라앉음
      cmb.deadT += dt;
      const f = clamp(cmb.deadT / 2.4, 0, 1), e = f * f * (3 - 2 * f);
      cur.torsoX = -0.03 - 0.2 * e; cur.headX = -0.4 * e; cur.shLx = lerp(POSE_STAND.shLx, -0.2, e); cur.shLz = lerp(POSE_STAND.shLz, 1.2, e); cur.elL = lerp(POSE_STAND.elL, -0.3, e);
      cur.shRx = lerp(POSE_STAND.shRx, 0.2, e); cur.shRz = lerp(POSE_STAND.shRz, -1.1, e); cur.hipL = 0.1 * e; cur.hipR = -0.15 * e; cur.kneeL = 0.2 * e; cur.kneeR = 0.1 * e;
      root.rotation.x = -(Math.PI / 2 - 0.05) * e * e;
      by = 0.3 + 0.9 * e;
      if (cmb.deadT > 2.2 && cmb.deadT < 2.5 && Math.random() < 0.5) puff(rx, 0.5, rz, 12, 5, 1.5);   // 쿵! 먼지
      const sink = clamp((cmb.deadT - 5.5) / 2.8, 0, 1);   // 마지막에 모래가 되어 가라앉음
      by -= 8 * sink * sink;
      if (sink > 0 && Math.random() < dt * 25) puff(rx + (Math.random() - 0.5) * 6, 0.4, rz + (Math.random() - 0.5) * 6, 2, 2, 1.2);
      M.eye.color.setRGB(Math.max(0.15, 1 - e * 0.85), 0.02, 0.01); red.intensity = lerp(22, 2, e); aura.material.opacity = 0.45 * (1 - e);
      applyPose(cur); root.position.y = by; holdStaff();
      return;
    }
    root.rotation.x = 0;
    if (cmb.riseT > 0) { cmb.riseT -= dt; const u = 1 - clamp(cmb.riseT / 1.8, 0, 1); by -= 8 * (1 - sstep(u)); if (Math.random() < dt * 20) puff(rx + (Math.random() - 0.5) * 4, 0.4, rz + (Math.random() - 0.5) * 4, 2, 2, 1.2); }

    // ---- 걷기 ----
    cmb.ph += dt * cmb.sp * 1.15;
    const walk = clamp(cmb.sp / 3, 0, 1);
    if (walk > 0.02) {
      const sw = Math.sin(cmb.ph), amp = 0.55 * walk;
      cur.hipL = -sw * amp; cur.hipR = sw * amp; cur.kneeL = Math.max(0, Math.sin(cmb.ph + 1.2)) * 0.8 * walk; cur.kneeR = Math.max(0, -Math.sin(cmb.ph + 1.2)) * 0.8 * walk;
      cur.torsoY = sw * 0.12 * walk; cur.shLx += sw * 0.12 * walk; cur.headX -= 0.03 * walk;
      by += Math.abs(sw) * 0.1 * walk;
      if (Math.sin(cmb.ph) * Math.sin(cmb.ph - 0.25) < 0 && clock - lastPuff > 0.35) { lastPuff = clock; puff(rx - fx * 0.5, 0.4, rz - fz * 0.5, 6, 2.2, 0.8); }   // 발걸음 먼지
    }
    // ---- 숨쉬기 ----
    const b = Math.sin(clock * 1.5);
    cur.torsoX += b * 0.012; cur.headX += Math.sin(clock * 0.9) * 0.015; cur.fing = 1;

    // ---- 평타: 팔과 지팡이를 높이 들었다가 쾅 내리침 (서버 ATTACK_WINDUP 0.9초) ----
    if (cmb.atkT >= 0) {
      const t = cmb.atkT;
      if (t < 0.9) { const u = sstep(t / 0.9); cur.shRx = lerp(POSE_STAND.shRx, -2.75, u); cur.elR = lerp(POSE_STAND.elR, -0.9, u); cur.shLx = lerp(POSE_STAND.shLx, -2.3, u); cur.shLz = lerp(POSE_STAND.shLz, 0.2, u); cur.torsoX = lerp(-0.03, -0.38, u); cur.headX = lerp(-0.06, -0.2, u); }
      else {
        const u = sstep((t - 0.9) / 0.18), v = sstep((t - 1.15) / 0.6);
        cur.shRx = lerp(lerp(POSE_STAND.shRx, -2.75, 1), 0.15, u) * (1 - v) + POSE_STAND.shRx * v; cur.elR = lerp(-0.9, -0.2, u) * (1 - v) + POSE_STAND.elR * v;
        cur.shLx = lerp(-2.3, -0.2, u) * (1 - v) + POSE_STAND.shLx * v; cur.shLz = lerp(0.2, POSE_STAND.shLz, v);
        cur.torsoX = lerp(-0.38, 0.45, u) * (1 - v) + -0.03 * v; cur.headX = lerp(-0.2, 0.2, u) * (1 - v) - 0.06 * v;
        by -= 0.25 * u * (1 - v);
        if (!cmb.atkPuff && u > 0.5) { cmb.atkPuff = true; puff(rx + fx * 3.6, 0.4, rz + fz * 3.6, 18, 3.5, 1.4); puff(rx + fx * 2.6, 0.4, rz + fz * 2.6, 10, 2.5, 1.2); }
      }
    }
    // ---- 스킬 시전 모션 ----
    if (cmb.castT >= 0) {
      const t = cmb.castT, dur = CAST_SEC[cmb.castKind] || 1.5, u = sstep(Math.min(1, t / 0.45)), out = t > dur ? sstep((t - dur) / 0.4) : 0, w = u * (1 - out);
      const pose = mk({ ...cur });
      if (cmb.castKind === 1) {   // 모래 소용돌이: 두 팔을 활짝 벌리고 몸을 휘휘 돌림
        pose.shLx = -1.3; pose.shLz = 1.5; pose.shRx = -1.3; pose.shRz = -1.5; pose.elL = -0.2; pose.elR = -0.2; pose.torsoY = Math.sin(t * 9) * 0.55; pose.headX = -0.2;
        if (!cmb.castPuff && t > 0.5) { cmb.castPuff = true; for (let q = 0; q < 6; q++) puff(rx + Math.cos(q) * 3, 0.4, rz + Math.sin(q) * 3, 8, 4, 1.8); }
      } else if (cmb.castKind === 2) {   // 사막의 가호: 두 팔을 하늘로
        pose.shLx = -2.7; pose.shLz = 0.5; pose.shRx = -2.7; pose.shRz = -0.5; pose.elL = -0.3; pose.elR = -0.3; pose.torsoX = -0.25; pose.headX = -0.45; pose.fing = 1;
      } else {   // 미라 소환: 지팡이 든 팔을 들었다가 마지막에 땅을 쿵 찍음
        const up = sstep(t / (dur - 0.35)), hit = t > dur - 0.3;
        pose.shRx = hit ? 0.2 : lerp(POSE_STAND.shRx, -2.7, up); pose.elR = hit ? -0.2 : -0.9; pose.shLx = hit ? -0.3 : -2.0; pose.shLz = 0.4; pose.torsoX = hit ? 0.4 : -0.3; pose.headX = hit ? 0.2 : -0.2;
        if (hit && !cmb.castPuff) { cmb.castPuff = true; for (let q = 0; q < 4; q++) puff(rx + fx * 3, 0.4, rz + fz * 3, 14, 6, 1.6); }
      }
      blendPose(cur, pose, cmb.castKind === 3 ? (t > dur - 0.3 ? 1 : u) : w, cur);
      if (cmb.castKind === 3 && t > dur - 0.3 && t < dur + 0.1) by -= 0.2;
    }
    // 눈·오라 불빛
    M.eye.color.setRGB(1, 0.03 + 0.02 * Math.sin(clock * 5), 0.02);
    red.intensity = 22 + Math.sin(clock * 3) * 3 + (cmb.castT >= 0 ? 8 : 0); aura.material.opacity = 0.42 + 0.08 * Math.sin(clock * 2);
    applyPose(cur); root.position.y = by; holdStaff();
  }

  // ============================================================
  // 컷씬 카메라: 깨어난 순간부터 시각 t(초). cam = { pos, look, shake }
  // 모든 위치는 관 밑바닥(G) 기준, +z 가 관의 앞이에요.
  // ============================================================
  const tmpV = new THREE.Vector3(), fistV = new THREE.Vector3();
  function holdStaff() {   // 지팡이는 늘 똑바로 서 있고, 오른손 주먹이 있는 자리를 지나가요
    root.updateMatrixWorld(true);
    fistV.set(0, -0.42, 0.04); armR.wr.localToWorld(fistV); body.worldToLocal(fistV);
    staff.position.set(fistV.x, 0, fistV.z);
  }
  const shots = [
    // [시작, 끝, 카메라 시작, 카메라 끝, 바라보는 곳 시작, 바라보는 곳 끝, 흔들림]
    [0, 2.8, [13, 3.4, 16.5], [9.5, 3.0, 12.5], [0, 4.6, 0], [0, 4.8, 0], 0.03],
    [2.8, 4.9, [5.4, 3.2, 7.4], [3.7, 3.9, 5.5], [0, 5.3, 0.3], [0, 5.4, 0.3], 0.1],
    [4.9, 7.0, [-5.6, 0.9, 9.0], [-4.0, 1.2, 8.1], [0.4, 3.0, 1.8], [0.2, 3.6, 3.5], 0.18],
    [7.0, 9.4, [2.8, 1.6, 15.2], [2.2, 3.0, 13.6], null, null, 0.1],     // 파라오 따라가기 (look = 파라오 가슴)
    [9.4, S.DUR, [2.6, 6.2, 8.4 + 7.0], [1.3, 6.35, 8.4 + 4.8], null, null, 0.03],    // 얼굴 클로즈업 (파라오는 관 앞 8.4m 지점에 서 있어요. look = 파라오 얼굴)
  ];
  function evalShot(sh, t, cam, rw) {
    const u = sstep((t - sh[0]) / (sh[1] - sh[0]));
    const pm = (a) => { cam.pos.set(G.position.x + a[0], G.position.y + a[1], G.position.z + a[2]); return cam.pos; };
    const a = sh[2], b = sh[3];
    cam.pos.set(G.position.x + lerp(a[0], b[0], u), G.position.y + lerp(a[1], b[1], u), G.position.z + lerp(a[2], b[2], u));
    if (sh[4]) cam.look.set(G.position.x + lerp(sh[4][0], sh[5][0], u), G.position.y + lerp(sh[4][1], sh[5][1], u), G.position.z + lerp(sh[4][2], sh[5][2], u));
    else if (sh === shots[3]) cam.look.set(rw.x, rw.y + 4.2, rw.z);
    else cam.look.set(rw.x, rw.y + 6.1, rw.z + 0.3);
    cam.shake = sh[6];
  }
  const _a = { pos: new THREE.Vector3(), look: new THREE.Vector3(), shake: 0 };
  function cutShot(t, cam) {
    const rw = rootWorld(tmpV).clone();
    let i = shots.findIndex((s) => t < s[1]); if (i < 0) i = shots.length - 1;
    evalShot(shots[i], t, cam, rw);
    const toEnd = shots[i][1] - t;   // 샷이 바뀔 때 0.35초 동안 부드럽게 이어 붙임
    if (toEnd < 0.35 && i < shots.length - 1) {
      evalShot(shots[i + 1], t, _a, rw);
      const k = sstep(1 - toEnd / 0.35);
      cam.pos.lerp(_a.pos, k); cam.look.lerp(_a.look, k); cam.shake = lerp(cam.shake, _a.shake, k);
    }
    // 쾅! 하는 순간 흔들림
    const imp = t - (S.LID_AT + S.LID_DROP);
    if (imp > 0 && imp < 1.3) cam.shake += 0.9 * Math.exp(-imp * 3.2);
    if (t >= S.WALK_FROM && t < S.WALK_TO) cam.shake += 0.08 * Math.abs(Math.sin((t - S.WALK_FROM) * 2.6 * Math.PI * 0.62));
    if (t >= S.WALK_TO && t < S.WALK_TO + 0.5) cam.shake += 0.5 * Math.exp(-(t - S.WALK_TO) * 5);
    return cam;
  }

  // 관 가까이 왔는지 (깨우기 범위)
  const coffinPos = { x: cof.x, z: cof.z };

  return {
    group: G, root, update, play, setSleep, setAwakeNow, cutShot, rootWorld, coffinPos, setCombat, combatPos,
    get inCombat() { return cmb.on; }, get combatHp() { return cmb.hp; },
    get state() { return state; }, get seqT() { return seqT; },
    get awake() { return state !== 'sleep'; },
    standPos: () => ({ x: cof.x, z: cof.z + standZ }),
  };
}
