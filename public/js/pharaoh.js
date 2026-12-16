import * as THREE from 'three';

// ============================================================
// 파라오 (디자인 + 관 + 깨어나는 연출). 싸우는 AI 는 아직 없어요 — 관 안에서 자다가, 가까이 오면 깨어나 걸어 나와 서 있기만 해요.
//
//  모습 (그림 속 '사막 유적의 언데드 파라오'):
//   · 파랑·금 줄무늬 네메스 두건 + 황금 코브라(우라이오스) + 붕대 감긴 돌 얼굴 + 붉게 타는 눈
//   · 사파이어가 박힌 넓은 황금 목장식, 날카로운 황금 어깨 갑옷, 붕대 감긴 가슴·팔, 황금 팔찌
//   · 황금 허리띠 + 파랑·금 앙크 앞치마, 너덜너덜한 붕대 치마, 검붉은 망토
//   · 큰 돌 주먹, 붉은 보석이 박힌 황금 앙크 지팡이
//  전체 키 약 6.3m (지팡이는 7.2m). 사람(1.8m)보다 3배 넘게 커요.
//
//  관: 방 한가운데 세워진 8.4m 황금 관. 앞쪽(+z) 뚜껑이 쾅 쓰러지고 파라오가 걸어 나와요.
//  시간표(깨어난 순간 = 0초, 컷씬과 같은 시계):
//    0 ~ 4.2   관이 울리고 틈새로 붉은 빛이 새어 나옴 (뚜껑이 점점 심하게 떨림)
//    4.2 ~ 5.1 뚜껑이 앞으로 쓰러짐 → 5.1 쾅! (먼지 · 화면 흔들림), 뚜껑은 곧 모래가 되어 사라짐
//    5.0 ~ 8.8 눈이 타오르고 → 걸어 나옴 (8.4m) → 지팡이를 쿵 짚고 손을 펼침
//    ~ 12.2   얼굴 클로즈업 + 이름 자막 후 끝
// ============================================================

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

// 위가 좁거나 넓은 상자 (아래 폭·깊이 → 위 폭·깊이). 가운데가 원점이에요.
function taperBox(wTop, wBot, h, dTop, dBot) {
  const g = new THREE.BoxGeometry(1, 1, 1);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const t = p.getY(i) + 0.5;
    p.setX(i, p.getX(i) * lerp(wBot, wTop, t)); p.setZ(i, p.getZ(i) * lerp(dBot, dTop, t)); p.setY(i, p.getY(i) * h);
  }
  g.computeVertexNormals();
  return g;
}

export function createPharaohSet({ layout }) {
  const cof = layout.coffin;
  const G = new THREE.Group();
  G.position.set(cof.x, layout.Y, cof.z);
  G.userData.keepInCave = true;

  // ---------- 재료 ----------
  const std = (o) => new THREE.MeshStandardMaterial({ flatShading: true, roughness: 0.8, metalness: 0.05, ...o });
  const M = {
    gold: std({ color: 0xf2c24a, roughness: 0.34, metalness: 0.35, emissive: 0x6a4608 }),
    goldDark: std({ color: 0xc8962a, roughness: 0.45, metalness: 0.3, emissive: 0x3e2804 }),
    lapis: std({ color: 0x2547a8, roughness: 0.5, emissive: 0x0c1c58 }),
    stone: std({ color: 0x86735c, roughness: 0.92, emissive: 0x241a10 }),
    stoneDark: std({ color: 0x4a3c30, roughness: 0.95, emissive: 0x0c0806 }),
    wrap: std({ color: 0xd9caa6, roughness: 0.96, emissive: 0x4a3f28 }),
    wrapDark: std({ color: 0xa8967a, roughness: 0.96, emissive: 0x33291a }),
    cape: std({ color: 0x66201a, roughness: 0.95, emissive: 0x1a0504, side: THREE.DoubleSide }),
    staff: std({ color: 0x242022, roughness: 0.6, emissive: 0x070606 }),
    gem: std({ color: 0xff2a2a, emissive: 0xc01010, roughness: 0.2 }),
    sapphire: std({ color: 0x3a6cff, emissive: 0x1c40c8, roughness: 0.2 }),
    eye: new THREE.MeshBasicMaterial({ color: 0x2a0606 }),
    inside: std({ color: 0x120a06, roughness: 1, emissive: 0x050202 }),
  };
  const stripeTex = canvasTex(32, 64, (c, w, h) => { for (let i = 0; i < 8; i++) { c.fillStyle = i % 2 ? '#e9b941' : '#1f3b9a'; c.fillRect(0, i * h / 8, w, h / 8); } c.fillStyle = 'rgba(0,0,0,.22)'; c.fillRect(w - 3, 0, 3, h); });
  const nemes = std({ map: stripeTex, color: 0xffffff, roughness: 0.55, emissive: 0x1a1408 });
  const coffinTex = canvasTex(128, 128, (c, w, h) => {
    c.fillStyle = '#d9a93a'; c.fillRect(0, 0, w, h);
    for (let i = 0; i < 4; i++) { c.fillStyle = '#1f3b9a'; c.fillRect(0, i * 32 + 6, w, 9); c.fillStyle = '#f6d36a'; c.fillRect(0, i * 32 + 3, w, 3); c.fillRect(0, i * 32 + 15, w, 3); }
    c.fillStyle = 'rgba(80,50,10,.25)'; for (let i = 0; i < 90; i++) c.fillRect(rnd(i, 1) * w, rnd(i, 2) * h, 2 + rnd(i, 3) * 5, 1 + rnd(i, 4) * 3);
  });
  const coffinMat = std({ map: coffinTex, color: 0xffffff, roughness: 0.4, metalness: 0.2, emissive: 0x3a2604 });
  const seamMat = new THREE.MeshBasicMaterial({ color: 0xff5a2a, transparent: true, opacity: 0 });

  const mesh = (geo, mat, x = 0, y = 0, z = 0, parent = null) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); if (parent) parent.add(m); return m; };
  const grp = (x = 0, y = 0, z = 0, parent = null) => { const g = new THREE.Group(); g.position.set(x, y, z); if (parent) parent.add(g); return g; };

  // ============================================================
  // 파라오 몸
  // ============================================================
  const root = grp(0, 0.3, 0, G);   // 받침(0.3m) 위에 서 있음
  const body = grp(0, 0, 0, root);

  // --- 다리 ---
  function buildLeg(sx) {
    const hip = grp(sx * 0.66, 2.7, 0, body);
    mesh(taperBox(0.86, 1.0, 1.35, 0.86, 1.0), M.wrap, 0, -0.62, 0, hip);
    for (const y of [-0.3, -0.85]) mesh(new THREE.BoxGeometry(1.02, 0.1, 1.02), M.wrapDark, 0, y, 0, hip);
    const knee = grp(0, -1.3, 0, hip);
    mesh(new THREE.BoxGeometry(0.62, 0.5, 0.62), M.stone, 0, 0, 0.04, knee).rotation.y = 0.3;
    mesh(taperBox(0.8, 0.86, 1.2, 0.8, 0.86), M.wrap, 0, -0.62, 0, knee);
    for (const y of [-0.35, -0.8]) mesh(new THREE.BoxGeometry(0.92, 0.1, 0.92), M.wrapDark, 0, y, 0, knee);
    const ring = mesh(new THREE.CylinderGeometry(0.5, 0.55, 0.3, 8), M.gold, 0, -1.12, 0, knee);   // 황금 발목띠
    const foot = grp(0, -1.3, 0, knee);
    mesh(taperBox(0.8, 1.0, 0.36, 1.5, 1.7), M.stone, 0, -0.12, 0.28, foot);
    for (let k = -1; k <= 1; k++) mesh(new THREE.BoxGeometry(0.22, 0.2, 0.3), M.stone, k * 0.27, -0.12, 1.1, foot);
    return { hip, knee };
  }
  const legL = buildLeg(1), legR = buildLeg(-1);

  // --- 골반 + 허리띠 + 앞치마 + 너덜너덜한 치마 ---
  mesh(taperBox(1.9, 2.1, 0.7, 1.4, 1.5), M.wrapDark, 0, 2.78, 0, body);
  const belt = mesh(taperBox(2.05, 2.1, 0.42, 1.55, 1.6), M.gold, 0, 3.12, 0, body);
  mesh(taperBox(2.0, 2.05, 0.2, 1.5, 1.55), M.lapis, 0, 2.82, 0.0, body);
  const buckle = mesh(new THREE.OctahedronGeometry(0.34), M.sapphire, 0, 3.12, 0.8, body); buckle.scale.set(1, 1.35, 0.6);
  for (let k = -3; k <= 3; k++) { if (!k) continue; const d = mesh(new THREE.OctahedronGeometry(0.15), M.gold, k * 0.27, 3.12, 0.78 - Math.abs(k) * 0.02, body); d.scale.set(1, 1.3, 0.6); }
  {   // 앙크 앞치마 (금 테두리 + 파란 바탕)
    const sh = (s) => { const p = new THREE.Shape(); p.moveTo(-0.95 * s, 0); p.lineTo(0.95 * s, 0); p.lineTo(0.95 * s, -1.75 * s); p.lineTo(0, -2.6 * s); p.lineTo(-0.95 * s, -1.75 * s); p.closePath(); return p; };
    const gold = new THREE.Mesh(new THREE.ExtrudeGeometry(sh(1), { depth: 0.1, bevelEnabled: false }), M.gold); gold.position.set(0, 2.9, 0.78); body.add(gold);
    const blue = new THREE.Mesh(new THREE.ExtrudeGeometry(sh(0.82), { depth: 0.1, bevelEnabled: false }), M.lapis); blue.position.set(0, 2.82, 0.88); body.add(blue);
    const ank = grp(0, 1.55, 0.99, body);
    const loop = mesh(new THREE.TorusGeometry(0.2, 0.065, 5, 10), M.gold, 0, 0.42, 0, ank); loop.scale.set(0.9, 1.15, 1);
    mesh(new THREE.BoxGeometry(0.1, 0.8, 0.08), M.gold, 0, -0.05, 0, ank); mesh(new THREE.BoxGeometry(0.55, 0.1, 0.08), M.gold, 0, 0.15, 0, ank);
  }
  for (let k = 0; k < 11; k++) {   // 너덜너덜 붕대 조각 (치마 둘레)
    const a = (k / 11) * TAU, rr = 1.05, len = 0.9 + rnd(k, 1) * 1.1;
    const g = grp(Math.sin(a) * rr, 2.55, Math.cos(a) * rr * 0.78, body); g.rotation.y = a; g.rotation.x = 0.12 + rnd(k, 2) * 0.12;
    const m = mesh(taperBox(0.34, 0.2, len, 0.04, 0.04), k % 3 ? M.wrap : M.wrapDark, 0, -len / 2, 0, g); m.rotation.z = (rnd(k, 3) - 0.5) * 0.3;
  }

  // --- 몸통 ---
  const torso = grp(0, 3.0, 0, body);
  mesh(taperBox(2.5, 1.9, 1.9, 1.7, 1.45), M.wrap, 0, 0.95, 0, torso);
  for (let k = 0; k < 13; k++) {   // 붕대 감은 띠
    const y = 0.15 + k * 0.14, wv = lerp(1.95, 2.55, (y - 0.0) / 1.9), dp = lerp(1.5, 1.74, y / 1.9);
    const b = mesh(new THREE.BoxGeometry(wv + 0.08, 0.1, dp + 0.08), k % 2 ? M.wrapDark : M.wrap, 0, y, 0, torso); b.rotation.z = (rnd(k, 5) - 0.5) * 0.14; b.rotation.y = (rnd(k, 6) - 0.5) * 0.1;
  }
  for (let k = 0; k < 6; k++) {   // 가슴에서 늘어진 붕대 끈
    const len = 1.1 + rnd(k, 8) * 0.9, g = grp(-0.9 + k * 0.36, 1.5, 0.86, torso); g.rotation.x = -0.1 - rnd(k, 9) * 0.12; g.rotation.z = (rnd(k, 10) - 0.5) * 0.2;
    mesh(taperBox(0.22, 0.2, len, 0.03, 0.03), M.wrap, 0, -len / 2, 0, g);
  }
  // 황금 목장식 (우세크) + 앞쪽 뾰족한 장식 + 사파이어
  const collar = new THREE.Mesh(new THREE.CylinderGeometry(1.0, 1.95, 0.7, 14, 1, true), std({ map: stripeTex, color: 0xffffff, side: THREE.DoubleSide, emissive: 0x201808, roughness: 0.5 }));
  collar.position.y = 1.78; collar.scale.z = 0.8; torso.add(collar); { const cm = stripeTex.clone(); cm.repeat.set(12, 1); cm.center.set(0.5, 0.5); cm.rotation = Math.PI / 2; cm.needsUpdate = true; collar.material.map = cm; }
  const rim = mesh(new THREE.TorusGeometry(1.95, 0.09, 5, 20), M.gold, 0, 1.43, 0, torso); rim.rotation.x = Math.PI / 2; rim.scale.y = 0.8;
  const rim2 = mesh(new THREE.TorusGeometry(1.02, 0.09, 5, 16), M.gold, 0, 2.12, 0, torso); rim2.rotation.x = Math.PI / 2; rim2.scale.y = 0.8;
  const pend = mesh(new THREE.ConeGeometry(0.62, 1.2, 4), M.gold, 0, 1.02, 1.5, torso); pend.rotation.set(Math.PI, Math.PI / 4, 0); pend.scale.z = 0.35;
  const gem = mesh(new THREE.OctahedronGeometry(0.3), M.sapphire, 0, 1.55, 1.55, torso); gem.scale.set(0.9, 1.3, 0.6);
  for (const sx of [-1, 1]) for (let k = 0; k < 2; k++) { const d = mesh(new THREE.OctahedronGeometry(0.15), M.sapphire, sx * (0.65 + k * 0.5), 1.65 - k * 0.12, 1.3 - k * 0.12, torso); d.scale.set(1, 1.3, 0.6); }

  // 날카로운 황금 어깨 갑옷
  for (const sx of [-1, 1]) {
    const sg = grp(sx * 1.72, 1.78, 0, torso);
    const plate = mesh(taperBox(1.5, 2.0, 0.34, 1.2, 1.5), M.gold, 0, 0.1, 0, sg); plate.rotation.z = -sx * 0.4;
    const spike = mesh(new THREE.ConeGeometry(0.42, 1.0, 4), M.gold, sx * 0.55, 0.62, 0, sg); spike.rotation.z = -sx * 0.55; spike.rotation.y = Math.PI / 4;
    const edge = mesh(new THREE.BoxGeometry(1.6, 0.1, 1.3), M.goldDark, sx * 0.1, -0.12, 0, sg); edge.rotation.z = -sx * 0.4;
  }

  // 망토 (바람에 살랑살랑)
  const capeGeo = new THREE.PlaneGeometry(3.0, 4.6, 8, 10);
  const cape = mesh(capeGeo, M.cape, 0, 4.55 - 2.3 + 0.1, -0.95, body);
  cape.position.y = 2.35; const capeBase = capeGeo.attributes.position.array.slice();
  const clasp = mesh(new THREE.OctahedronGeometry(0.26), M.gold, 0, 4.55, -0.6, body); clasp.scale.set(1, 1.2, 0.5);

  // --- 머리 ---
  const neck = grp(0, 1.95, 0.05, torso);
  mesh(new THREE.CylinderGeometry(0.42, 0.52, 0.5, 7), M.stoneDark, 0, 0.1, 0, neck);
  const head = grp(0, 0.35, 0.08, neck);
  mesh(taperBox(1.0, 1.0, 1.25, 0.95, 1.0), M.stone, 0, 0.62, 0.02, head);                       // 얼굴
  for (let k = 0; k < 4; k++) { const b = mesh(new THREE.BoxGeometry(1.06, 0.1, 1.04), k % 2 ? M.wrapDark : M.wrap, 0, 0.12 + k * 0.13, 0.04, head); b.rotation.z = (k % 2 ? -1 : 1) * 0.07; b.rotation.y = (k - 1.5) * 0.04; }   // 입을 가린 붕대 띠
  mesh(new THREE.BoxGeometry(1.08, 0.12, 1.04), M.wrapDark, 0, 0.98, 0.04, head).rotation.z = -0.08;   // 이마 붕대
  mesh(new THREE.BoxGeometry(0.2, 0.34, 0.2), M.stoneDark, 0, 0.62, 0.5, head);                       // 코
  const eyeGeo = new THREE.BoxGeometry(0.3, 0.1, 0.08);
  const eyes = [];
  for (const sx of [-1, 1]) {
    mesh(new THREE.BoxGeometry(0.4, 0.2, 0.1), M.inside, sx * 0.26, 0.84, 0.49, head).rotation.z = sx * 0.22;   // 눈구멍
    const e = mesh(eyeGeo, M.eye, sx * 0.26, 0.84, 0.545, head); e.rotation.z = sx * 0.22; eyes.push(e);
  }
  // 네메스 (파랑·금 줄무늬 두건): 윗덮개 + 양옆 늘어진 자락 + 뒤꼬리 + 금 이마띠
  const cap = mesh(taperBox(1.5, 1.7, 0.95, 1.4, 1.6), nemes, 0, 1.5, -0.05, head);
  const capTop = mesh(taperBox(1.0, 1.5, 0.45, 1.0, 1.4), nemes, 0, 2.1, -0.07, head);
  mesh(new THREE.BoxGeometry(1.72, 0.2, 1.62), M.gold, 0, 1.12, -0.05, head);
  for (const sx of [-1, 1]) {
    const lap = mesh(taperBox(0.52, 0.82, 1.9, 0.9, 1.0), nemes, sx * 0.98, 0.32, 0.02, head); lap.rotation.z = -sx * 0.12;
    mesh(new THREE.BoxGeometry(0.09, 1.9, 0.07), M.gold, sx * 1.28, 0.28, 0.5, head).rotation.z = -sx * 0.12;
    mesh(new THREE.BoxGeometry(0.88, 0.12, 0.98), M.gold, sx * 1.08, -0.62, 0.02, head).rotation.z = -sx * 0.12;
  }
  mesh(taperBox(0.9, 1.5, 2.2, 0.4, 0.6), nemes, 0, 0.2, -0.82, head);
  // 황금 코브라 (우라이오스)
  const cobra = grp(0, 1.58, 0.82, head);
  mesh(new THREE.SphereGeometry(0.2, 8, 6), M.gold, 0, 0.0, 0, cobra).scale.set(1, 1, 1);
  mesh(new THREE.SphereGeometry(0.17, 8, 6), M.gold, 0, 0.3, 0.02, cobra);
  const hood = mesh(new THREE.SphereGeometry(0.3, 8, 6), M.gold, 0, 0.62, 0, cobra); hood.scale.set(1.2, 1.35, 0.32);
  mesh(new THREE.SphereGeometry(0.16, 8, 6), M.gold, 0, 0.98, 0.05, cobra);
  mesh(new THREE.OctahedronGeometry(0.1), M.sapphire, 0, 0.62, 0.12, cobra).scale.set(1, 1.4, 0.6);
  for (const sx of [-1, 1]) mesh(new THREE.OctahedronGeometry(0.07), M.gem, sx * 0.075, 1.0, 0.2, cobra);

  // --- 팔 ---
  function buildArm(sx, open) {
    const sh = grp(sx * 1.62, 1.55, 0.0, torso);
    mesh(taperBox(0.72, 0.9, 1.3, 0.72, 0.9), M.wrap, 0, -0.62, 0, sh);
    for (const y of [-0.35, -0.85]) mesh(new THREE.BoxGeometry(0.98, 0.1, 0.98), M.wrapDark, 0, y, 0, sh);
    for (let k = 0; k < 3; k++) { const b = mesh(new THREE.CylinderGeometry(0.5 + k * 0.01, 0.5 + k * 0.01, 0.1, 8), M.gold, 0, -1.05 - k * 0.14, 0, sh); }   // 황금 팔찌 (윗팔)
    const el = grp(0, -1.3, 0, sh);
    mesh(new THREE.BoxGeometry(0.6, 0.5, 0.6), M.stone, 0, 0, 0, el);
    mesh(taperBox(0.78, 0.66, 1.25, 0.78, 0.66), M.wrap, 0, -0.62, 0, el);
    mesh(taperBox(1.1, 0.95, 0.62, 1.1, 0.95), M.gold, 0, -0.93, 0, el);   // 황금 손목 보호대
    mesh(new THREE.BoxGeometry(1.2, 0.1, 1.2), M.goldDark, 0, -0.62, 0, el);
    const wr = grp(0, -1.28, 0, el);
    if (!open) {   // 주먹 (지팡이를 쥠)
      mesh(new THREE.BoxGeometry(0.92, 0.82, 0.92), M.stone, 0, -0.38, 0.04, wr);
      for (let k = 0; k < 4; k++) mesh(new THREE.BoxGeometry(0.2, 0.18, 0.22), M.stoneDark, -0.33 + k * 0.22, -0.52, 0.52, wr);
      mesh(new THREE.BoxGeometry(0.3, 0.52, 0.3), M.stone, sx * 0.5, -0.3, 0.2, wr);
    } else {   // 펼친 손 (손가락 5개, 위로)
      mesh(new THREE.BoxGeometry(1.0, 0.9, 0.5), M.stone, 0, -0.45, 0, wr);
      const fingers = [];
      for (let k = 0; k < 4; k++) { const f = grp(-0.36 + k * 0.24, -0.88, 0, wr); mesh(new THREE.BoxGeometry(0.2, 0.78, 0.24), M.stone, 0, -0.38, 0, f); f.rotation.z = (k - 1.5) * 0.09; fingers.push(f); }
      const th = grp(sx * 0.55, -0.4, 0, wr); mesh(new THREE.BoxGeometry(0.22, 0.7, 0.26), M.stone, sx * 0.1, -0.3, 0.05, th); th.rotation.z = -sx * 0.7;
      wr.userData.fingers = fingers;
    }
    return { sh, el, wr };
  }
  const armL = buildArm(1, true), armR = buildArm(-1, false);

  // --- 앙크 지팡이 (오른손 = -x 쪽, 땅에 짚음) ---
  const staff = grp(-1.78, 0, 0.78, body);
  mesh(new THREE.CylinderGeometry(0.1, 0.12, 6.9, 7), M.staff, 0, 3.45, 0, staff);
  for (const y of [1.9, 2.9, 4.6, 5.55]) mesh(new THREE.CylinderGeometry(0.15, 0.15, 0.22, 8), M.gold, 0, y, 0, staff);
  const ankhTop = grp(0, 6.95, 0, staff);
  const aloop = mesh(new THREE.TorusGeometry(0.58, 0.14, 5, 8), M.gold, 0, 0.98, 0, ankhTop); aloop.scale.set(0.86, 1.18, 0.9);
  mesh(new THREE.BoxGeometry(0.32, 1.4, 0.3), M.gold, 0, -0.1, 0, ankhTop);
  mesh(new THREE.BoxGeometry(1.7, 0.3, 0.3), M.gold, 0, 0.42, 0, ankhTop);
  mesh(new THREE.BoxGeometry(0.4, 0.3, 0.34), M.goldDark, 0, 0.42, 0, ankhTop);
  const ankhGem = mesh(new THREE.OctahedronGeometry(0.28), M.gem, 0, 0.42, 0.18, ankhTop); ankhGem.scale.set(1, 1.4, 0.6);
  for (const sx of [-1, 1]) mesh(new THREE.BoxGeometry(0.34, 0.34, 0.32), M.gold, sx * 0.85, 0.42, 0, ankhTop).rotation.z = 0.2;

  // 은은한 황금 기운 (몸 뒤)
  const auraTex = canvasTex(64, 64, (c, w, h) => { const g = c.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, w / 2); g.addColorStop(0, 'rgba(255,210,110,.55)'); g.addColorStop(1, 'rgba(255,170,60,0)'); c.fillStyle = g; c.fillRect(0, 0, w, h); });
  auraTex.wrapS = auraTex.wrapT = THREE.ClampToEdgeWrapping;
  const aura = new THREE.Mesh(new THREE.PlaneGeometry(9, 9), new THREE.MeshBasicMaterial({ map: auraTex, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending }));
  aura.position.set(0, 3.7, -1.4); root.add(aura);

  // ============================================================
  // 관 (세워진 황금 관) + 뚜껑
  // ============================================================
  const CW = 5.0, CH = 8.4, CD = 2.7;   // 관 바깥 너비 · 높이 · 깊이
  const plinth = mesh(new THREE.BoxGeometry(6.6, 0.3, 4.4), M.goldDark, 0, 0.15, 0.2, G);
  mesh(new THREE.BoxGeometry(7.4, 0.14, 5.2), M.lapis, 0, 0.07, 0.2, G);
  const cb = grp(0, 0.3, 0, G);   // 관 몸통 (앞이 열린 상자)
  mesh(new THREE.BoxGeometry(CW, CH, 0.5), coffinMat, 0, CH / 2, -CD / 2 + 0.25, cb);                     // 뒷판
  for (const sx of [-1, 1]) mesh(new THREE.BoxGeometry(0.5, CH, CD), coffinMat, sx * (CW / 2 - 0.25), CH / 2, 0, cb);   // 옆판
  mesh(new THREE.BoxGeometry(CW, 0.5, CD), coffinMat, 0, CH - 0.25, 0, cb);                               // 지붕
  mesh(new THREE.BoxGeometry(CW - 1.0, 0.3, CD - 0.5), M.inside, 0, 0.15, 0, cb);                         // 바닥
  mesh(new THREE.BoxGeometry(CW - 1.0, CH - 0.8, 0.1), M.inside, 0, CH / 2 - 0.1, -CD / 2 + 0.55, cb);   // 안쪽 어둠
  const crest = mesh(new THREE.BoxGeometry(CW + 0.5, 0.45, CD + 0.5), M.gold, 0, CH + 0.02, 0, cb);       // 지붕 장식
  const cobra2 = mesh(new THREE.ConeGeometry(0.55, 1.3, 5), M.gold, 0, CH + 0.8, 0.5, cb);
  mesh(new THREE.OctahedronGeometry(0.22), M.gem, 0, CH + 0.9, 0.78, cb).scale.set(1, 1.4, 0.6);
  for (const sx of [-1, 1]) { mesh(new THREE.BoxGeometry(0.6, CH + 0.4, 0.5), M.gold, sx * (CW / 2 + 0.02), CH / 2, CD / 2 - 0.05, cb); }   // 앞 모서리 금기둥

  // 뚜껑 (아래 앞쪽 모서리에 경첩 → 앞으로 쾅 쓰러짐)
  const lidHinge = grp(0, 0.3, CD / 2 + 0.05, G);
  const lid = grp(0, CH / 2 - 0.15, 0.15, lidHinge);
  mesh(new THREE.BoxGeometry(CW - 0.7, CH - 0.35, 0.5), coffinMat, 0, 0, 0, lid);
  mesh(new THREE.BoxGeometry(CW - 0.4, 0.3, 0.6), M.gold, 0, CH / 2 - 0.4, 0.02, lid);
  mesh(new THREE.BoxGeometry(CW - 0.4, 0.3, 0.6), M.gold, 0, -CH / 2 + 0.55, 0.02, lid);
  // 황금 가면 + 두건 + 수염
  const face = grp(0, CH / 2 - 1.75, 0.3, lid);
  mesh(taperBox(1.7, 1.95, 2.0, 0.5, 0.6), M.gold, 0, 0, 0, face);
  const lap = [-1, 1].map((sx) => mesh(taperBox(0.62, 0.98, 2.4, 0.5, 0.6), nemes, sx * 1.22, -0.4, -0.02, face));
  mesh(new THREE.BoxGeometry(2.4, 0.4, 0.55), nemes, 0, 1.08, -0.02, face);
  for (const sx of [-1, 1]) { const e = mesh(new THREE.BoxGeometry(0.5, 0.2, 0.12), M.lapis, sx * 0.42, 0.18, 0.3, face); e.rotation.z = sx * 0.2; mesh(new THREE.BoxGeometry(0.2, 0.12, 0.14), M.inside, sx * 0.42, 0.18, 0.33, face); }
  mesh(new THREE.BoxGeometry(0.3, 0.6, 0.3), M.goldDark, 0, -0.2, 0.34, face);
  mesh(taperBox(0.4, 0.64, 1.3, 0.25, 0.3), M.lapis, 0, -1.5, 0.12, face);   // 수염
  // 가슴: 엇갈린 두 팔 + 지팡이·도리깨 + 황금 목장식
  const chest = grp(0, 0.3, 0.3, lid);
  for (const sx of [-1, 1]) {   // 가슴 앞에서 엇갈린 두 팔 + 주먹 + 지팡이·도리깨
    const a = mesh(taperBox(0.95, 1.15, 2.7, 0.34, 0.34), M.goldDark, sx * 0.62, -0.15, 0, chest); a.rotation.z = -sx * 0.78;
    mesh(new THREE.BoxGeometry(0.78, 0.7, 0.4), M.gold, sx * 1.18, 0.85, 0.05, chest);
    const rod = mesh(new THREE.BoxGeometry(0.2, 3.0, 0.16), M.gold, sx * 1.05, 0.55, 0.28, chest); rod.rotation.z = sx * 0.2;
    mesh(new THREE.BoxGeometry(0.7, 0.2, 0.18), M.lapis, sx * 1.35, 2.0, 0.28, chest).rotation.z = sx * 0.5;
  }
  const bib = mesh(new THREE.CylinderGeometry(1.2, 1.9, 0.8, 4, 1, true, Math.PI / 4), M.lapis, 0, 1.5, 0.15, chest); bib.scale.z = 0.16; bib.rotation.x = 0;
  for (let k = 0; k < 3; k++) mesh(new THREE.BoxGeometry(2.4 - k * 0.35, 0.12, 0.34), M.gold, 0, 1.2 - k * 0.5, 0.2, chest);
  // 다리 쪽 무늬 (앙크 + 줄무늬)
  const legs = grp(0, -CH / 2 + 2.35, 0.3, lid);
  mesh(new THREE.BoxGeometry(2.2, 0.16, 0.3), M.lapis, 0, 1.2, 0, legs); mesh(new THREE.BoxGeometry(2.2, 0.16, 0.3), M.lapis, 0, 0.5, 0, legs);
  { const a = grp(0, -0.55, 0.05, legs); const l = mesh(new THREE.TorusGeometry(0.32, 0.09, 5, 8), M.gold, 0, 0.5, 0, a); l.scale.set(0.9, 1.15, 1); mesh(new THREE.BoxGeometry(0.14, 1.0, 0.12), M.gold, 0, -0.1, 0, a); mesh(new THREE.BoxGeometry(0.7, 0.14, 0.12), M.gold, 0, 0.12, 0, a); }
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
    const f = armL.wr.userData.fingers; if (f) f.forEach((fg, i) => { fg.rotation.x = -(1 - P.fing) * 1.1 - Math.sin(clock * 2 + i) * 0.05 * P.fing; });
  }

  // ============================================================
  // 상태 · 시간
  // ============================================================
  let clock = 0, state = 'sleep', seqT = -1, lidGone = false, impacted = false, lookYaw = 0;
  const baseZ = 0;   // 파라오가 관 안에 있을 때 root.z
  let lastPuff = 0;
  const standZ = S.WALK_DIST;

  function setSleep() {
    state = 'sleep'; seqT = -1; lidGone = false; impacted = false;
    lid.visible = true; lidHinge.rotation.x = 0; lidHinge.position.set(0, 0.3, CD / 2 + 0.05); lid.scale.setScalar(1);
    root.position.set(0, 0.3, baseZ); root.rotation.y = 0; M.eye.color.setHex(0x2a0606); seamMat.opacity = 0; redGlow.material.opacity = 0; red.intensity = 0; aura.material.opacity = 0;
    blendPose(POSE_COFFIN, POSE_COFFIN, 0, cur); applyPose(cur);
    G.userData.awake = false;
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
    // 망토 살랑
    {
      const arr = capeGeo.attributes.position.array;
      for (let i = 0; i < arr.length; i += 3) {
        const y = capeBase[i + 1], f = 1 - (y + 2.3) / 4.6;   // 아래로 갈수록 크게 흔들림
        arr[i + 2] = capeBase[i + 2] + Math.sin(clock * 1.7 + capeBase[i] * 1.3 + y * 0.8) * 0.16 * f * f + f * 0.25;
        arr[i] = capeBase[i] * (1 + f * 0.12);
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
    ankhGem.scale.setScalar(1 + 0.08 * Math.sin(clock * 3));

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
    [7.0, 9.4, [2.6, 1.3, 14.2], [2.0, 2.4, 12.6], null, null, 0.1],     // 파라오 따라가기 (look = 파라오 가슴)
    [9.4, S.DUR, [2.3, 5.2, 8.4 + 6.4], [1.2, 5.3, 8.4 + 4.3], null, null, 0.03],    // 얼굴 클로즈업 (파라오는 관 앞 8.4m 지점에 서 있어요. look = 파라오 얼굴)
  ];
  function evalShot(sh, t, cam, rw) {
    const u = sstep((t - sh[0]) / (sh[1] - sh[0]));
    const pm = (a) => { cam.pos.set(G.position.x + a[0], G.position.y + a[1], G.position.z + a[2]); return cam.pos; };
    const a = sh[2], b = sh[3];
    cam.pos.set(G.position.x + lerp(a[0], b[0], u), G.position.y + lerp(a[1], b[1], u), G.position.z + lerp(a[2], b[2], u));
    if (sh[4]) cam.look.set(G.position.x + lerp(sh[4][0], sh[5][0], u), G.position.y + lerp(sh[4][1], sh[5][1], u), G.position.z + lerp(sh[4][2], sh[5][2], u));
    else if (sh === shots[3]) cam.look.set(rw.x, rw.y + 3.3, rw.z);
    else cam.look.set(rw.x, rw.y + 5.45, rw.z + 0.3);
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
    group: G, root, update, play, setSleep, setAwakeNow, cutShot, rootWorld, coffinPos,
    get state() { return state; }, get seqT() { return seqT; },
    get awake() { return state !== 'sleep'; },
    standPos: () => ({ x: cof.x, z: cof.z + standZ }),
  };
}
