// 활 · 지팡이 · 단검 디자인 (THREE 의존 없음: 부품 목록만 만들어요)
//  - weapon.js 가 이 부품들을 하나로 합쳐서 플레이어가 손에 드는 무기로 쓰고,
//    npc-jobs-spec.mjs 도 같은 부품을 NPC 손에 쥐여 줘서 NPC 와 플레이어 무기가 똑같이 생겼어요.
//
// ■ 좌표(무기 좌표계, 검과 같음): 원점 = 손잡이 한가운데, 위쪽(날·지팡이 머리·활 윗날개) = +Y, 앞면(활의 배 쪽) = +Z, 폭 = X. 단위 미터.
// ■ 부품: { s: 'sphere'|'box'|'cyl'|'torus', a: 크기값, pos, rot|quat, sc, c: 색(0xRRGGBB), glow: true(스스로 빛남) }
//   cyl 의 a.seg = 옆면 개수(보석은 5~6 으로 각지게), a.open = 속 빈 통

const PI = Math.PI;

// ---------- 작은 수학 도우미 ----------
const v3 = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const add3 = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const mul3 = (a, k) => [a[0] * k, a[1] * k, a[2] * k];
const len3 = (a) => Math.hypot(a[0], a[1], a[2]);
const nrm3 = (a) => mul3(a, 1 / (len3(a) || 1));
const mix = (c0, c1, t) => {   // 두 색 섞기
  const r = (c) => [(c >> 16) & 255, (c >> 8) & 255, c & 255];
  const a = r(c0), b = r(c1);
  return (Math.round(a[0] + (b[0] - a[0]) * t) << 16) | (Math.round(a[1] + (b[1] - a[1]) * t) << 8) | Math.round(a[2] + (b[2] - a[2]) * t);
};
export function quatUp(dir) {   // +y 축을 dir 방향으로 돌리는 쿼터니언
  const d = nrm3(dir), r = d[1] + 1;
  if (r < 1e-6) return [1, 0, 0, 0];
  const q = [d[2], 0, -d[0], r], l = Math.hypot(...q);
  return q.map((x) => x / l);
}

function builder() {
  const P = [];
  const part = (o) => { P.push(o); return o; };
  const sph = (c, pos, r, sc, ex = {}) => part({ s: 'sphere', a: { r, ...(ex.a || {}) }, pos, sc: sc || [1, 1, 1], c, rot: ex.rot, quat: ex.quat, glow: !!ex.glow });
  const box = (c, pos, w, h, d, ex = {}) => part({ s: 'box', a: { w, h, d }, pos, c, rot: ex.rot, quat: ex.quat, sc: ex.sc, glow: !!ex.glow });
  const cyl = (c, pos, rt, rb, h, ex = {}) => part({ s: 'cyl', a: { rt, rb, h, open: !!ex.open, seg: ex.seg }, pos, sc: ex.sc, rot: ex.rot, quat: ex.quat, c, glow: !!ex.glow });
  const tor = (c, pos, R, r, arc, ex = {}) => part({ s: 'torus', a: { R, r, arc }, pos, rot: ex.rot, quat: ex.quat, sc: ex.sc, c, glow: !!ex.glow });
  const bone = (c, a, b, r1, r2, ex = {}) => part({ s: 'cyl', a: { rt: r2, rb: r1, h: len3(v3(b, a)), seg: ex.seg }, pos: mul3(add3(a, b), 0.5), quat: quatUp(v3(b, a)), c, glow: !!ex.glow });
  return { P, part, sph, box, cyl, tor, bone };
}

// =====================================================================
// 활: 숲지기의 장궁 (층층이 붙인 단풍나무 + 호두나무 손잡이, 초록 상감, 금 장식, 깃털 부적)
// =====================================================================
export function bowParts() {
  const { P, sph, box, cyl, tor, bone } = builder();
  const WALNUT = 0x3b2616, MAPLE = 0xc98a4a, ASH = 0xe6cd9a, GREEN = 0x3f7d46, GOLD = 0xe0b24a, GOLDD = 0xa07a22, LEATHER = 0x3a2a1c, CORD = 0x6a4a2c, BONE = 0xece1c6;
  const NU = 16, L = 0.62, Y0 = 0.105;
  const limb = (u) => ({
    y: Y0 + L * u,
    z: -0.17 * Math.pow(u, 1.55) + 0.05 * Math.pow(Math.max(0, (u - 0.8) / 0.2), 2),   // 배는 +Z, 날개 끝은 쏘는 사람 쪽(-Z)으로 휘고 끝은 살짝 되꺾임
    r: 0.027 - 0.0155 * u,
  });
  for (const sg of [1, -1]) {   // 위/아래 날개 (대칭)
    let prev = null;
    for (let i = 0; i <= NU; i++) {
      const u = i / NU, q = limb(u), p = [0, sg * q.y, q.z];
      if (prev) {
        const col = u < 0.5 ? mix(WALNUT, MAPLE, u / 0.5) : mix(MAPLE, ASH, (u - 0.5) / 0.5);
        bone(col, prev.p, p, prev.r, q.r);
        sph(col, p, q.r);
        // 배 쪽(앞) 초록 상감 줄 + 등 쪽 어두운 줄 (층층이 붙인 느낌)
        const off = [0, 0, q.r * 0.72], offB = [0, 0, -q.r * 0.72];
        bone(GREEN, add3(prev.p, mul3(off, prev.r / q.r)), add3(p, off), prev.r * 0.38, q.r * 0.38);
        bone(WALNUT, add3(prev.p, mul3(offB, prev.r / q.r)), add3(p, offB), prev.r * 0.3, q.r * 0.3);
      }
      prev = { p, r: q.r };
    }
    const tip = [0, sg * limb(1).y, limb(1).z], pre = [0, sg * limb(0.9).y, limb(0.9).z];
    cyl(BONE, add3(tip, mul3(nrm3(v3(tip, pre)), 0.012)), 0.004, 0.017, 0.045, { quat: quatUp(v3(tip, pre)) });   // 뿔 끝(줄걸이)
    sph(BONE, add3(tip, mul3(nrm3(v3(tip, pre)), 0.036)), 0.0075);
    const col = add3(pre, mul3(v3(tip, pre), 0.45));
    cyl(GOLD, col, 0.0155, 0.0155, 0.014, { quat: quatUp(v3(tip, pre)) });                                    // 금 고리
    for (const k of [0.2, 0.55]) {   // 날개에 감은 금실
      const pp = limb(0.55 + k * 0.3);
      tor(GOLDD, [0, sg * pp.y, pp.z], 0.0165, 0.0026, undefined, { rot: [PI / 2 + Math.atan2(limb(0.6).z - limb(0.5).z, 0.06) * -1, 0, 0] });
    }
  }
  // 줄 (활시위) + 가운데 감은 부분
  const zt = limb(1).z, ytop = limb(1).y;
  bone(0xefe6cf, [0, -ytop - 0.036, zt], [0, ytop + 0.036, zt], 0.0034, 0.0034);
  cyl(0x7a2a22, [0, 0, zt], 0.0062, 0.0062, 0.12);
  tor(GOLDD, [0, 0.062, zt], 0.0062, 0.0018, undefined, { rot: [PI / 2, 0, 0] });
  // 손잡이 부분(리저): 호두나무 몸통 + 가죽 감김 + 금 상감
  box(WALNUT, [0, 0, -0.004], 0.052, 0.25, 0.058);
  for (const sg of [-1, 1]) {
    sph(WALNUT, [0, sg * 0.125, 0], 0.036, [1, 0.85, 1.1]);                  // 둥근 어깨
    cyl(GOLD, [0, sg * 0.098, 0], 0.0335, 0.0335, 0.012);                    // 금 띠
    tor(GOLD, [0, sg * 0.112, 0.0], 0.034, 0.0032, undefined, { rot: [PI / 2, 0, 0] });
    sph(GOLD, [0, sg * 0.145, 0.034], 0.0085, [1, 1, 0.6]);                  // 금 못
    box(GREEN, [0, sg * 0.068, 0.0295], 0.012, 0.03, 0.004);                 // 초록 상감
  }
  cyl(LEATHER, [0, 0, 0], 0.0295, 0.0295, 0.15);                              // 가죽 손잡이
  for (let i = 0; i < 9; i++) tor(i % 2 ? CORD : 0x5a3c22, [0, -0.064 + i * 0.016, 0], 0.0302, 0.0036, undefined, { rot: [PI / 2 + 0.28, 0, 0] });
  box(0x4a2f1a, [-0.03, 0.058, 0.0], 0.012, 0.04, 0.03);                      // 화살 받침
  box(GOLDD, [-0.037, 0.058, 0.0], 0.004, 0.036, 0.026);
  // 깃털 부적: 끈 + 구슬 + 깃털 두 개
  bone(CORD, [0.026, -0.12, -0.012], [0.034, -0.205, -0.014], 0.0028, 0.0028);
  sph(0x3fb8a6, [0.034, -0.13, -0.012], 0.0085); sph(0xc84a3a, [0.0345, -0.17, -0.013], 0.0085); sph(BONE, [0.034, -0.205, -0.014], 0.0095);
  for (const [dx, col, dy, rz] of [[0.0, 0xf3efe6, -0.265, 0.1], [0.02, 0x3f7d46, -0.25, -0.18]]) {
    box(col, [0.034 + dx, dy, -0.014], 0.026, 0.1, 0.004, { rot: [0, 0, rz] });
    box(mix(col, 0x000000, 0.45), [0.034 + dx, dy, -0.012], 0.003, 0.1, 0.003, { rot: [0, 0, rz] });
  }
  return P;
}

// =====================================================================
// 지팡이: 별빛 수정 지팡이 (꼬인 나무 몸통 + 금 발톱이 감싼 빛나는 수정 + 초승달 + 떠다니는 수정 조각 + 고리)
// =====================================================================
export function staffParts(ext = 0) {   // ext = 아래로 더 늘리는 길이(NPC 가 땅에 짚을 때만 씀. 플레이어 무기는 0)
  const { P, sph, box, cyl, tor, bone } = builder();
  const WOOD = 0x5a3a22, WOODL = 0x8a5e38, WOODD = 0x6a4528, GOLD = 0xe0b24a, GOLDD = 0xa07a22, VIOLET = 0x3c2c4f, CLOTH = 0x6a3fb0, STEEL = 0xb6bcc6;
  // 몸통: 가운데 심 + 꼬인 줄 두 가닥
  bone(WOOD, [0, -0.6 - ext, 0], [0, 0.74, 0], 0.027, 0.021);
  const NS = 34 + Math.round(ext * 26);
  for (let k = 0; k < 2; k++) {
    for (let i = 0; i <= NS; i++) {
      const y = -0.5 - ext + ((1.2 + ext) * i) / NS, a = y * 15 + k * PI, rr = 0.0225 - 0.0035 * ((y + 0.5 + ext) / (1.2 + ext));
      sph(k ? WOODD : WOODL, [Math.cos(a) * rr, y, Math.sin(a) * rr], 0.0105, [1, 1.6, 1]);
    }
  }
  // 아래 쇠 끝 + 금 고리
  cyl(STEEL, [0, -0.655 - ext, 0], 0.0, 0.028, 0.11, { rot: [PI, 0, 0] });
  cyl(GOLD, [0, -0.585 - ext, 0], 0.031, 0.031, 0.022);
  tor(GOLDD, [0, -0.56 - ext, 0], 0.03, 0.004, undefined, { rot: [PI / 2, 0, 0] });
  // 손잡이: 보라 가죽 감김 + 금 띠 + 늘어진 술
  cyl(VIOLET, [0, 0, 0], 0.0315, 0.0315, 0.27);
  for (let i = 0; i < 12; i++) tor(i % 2 ? 0x57406f : 0x2f2240, [0, -0.125 + i * 0.0228, 0], 0.0322, 0.0036, undefined, { rot: [PI / 2 + 0.25, 0, 0] });
  for (const sg of [-1, 1]) { cyl(GOLD, [0, sg * 0.145, 0], 0.0345, 0.0345, 0.018); tor(GOLDD, [0, sg * 0.158, 0], 0.035, 0.0035, undefined, { rot: [PI / 2, 0, 0] }); }
  bone(0xd8d0ea, [0.03, -0.15, 0.005], [0.04, -0.2, 0.012], 0.003, 0.003);
  sph(GOLD, [0.04, -0.205, 0.012], 0.011);
  for (let i = 0; i < 4; i++) box(i % 2 ? CLOTH : 0xb9a0ee, [0.04 + (i - 1.5) * 0.011, -0.275, 0.012], 0.01, 0.13 - (i % 2) * 0.03, 0.003, { rot: [0, 0, (i - 1.5) * 0.06] });   // 비단 술 가닥
  // 윗부분: 금 받침 + 발톱 4개
  cyl(GOLD, [0, 0.4, 0], 0.036, 0.026, 0.05);
  for (const y of [0.52, 0.57]) { cyl(GOLD, [0, y, 0], 0.03, 0.03, 0.016); tor(GOLDD, [0, y + 0.012, 0], 0.031, 0.003, undefined, { rot: [PI / 2, 0, 0] }); }
  cyl(GOLD, [0, 0.665, 0], 0.052, 0.03, 0.09);                                 // 나팔꽃 모양 받침
  tor(GOLDD, [0, 0.712, 0], 0.052, 0.005, undefined, { rot: [PI / 2, 0, 0] });
  const CY = 0.9;   // 수정 중심 높이
  for (let k = 0; k < 4; k++) {   // 수정을 감싸 올라가는 금 발톱
    const a = k * PI / 2 + PI / 4;
    let prev = null;
    for (let i = 0; i <= 10; i++) {
      const t = i / 10, y = 0.71 + 0.4 * t, rho = 0.05 + 0.062 * Math.sin(PI * Math.pow(t, 0.8)) * (1 - 0.15 * t), rad = 0.0125 - 0.0075 * t;
      const p = [Math.cos(a) * rho, y, Math.sin(a) * rho];
      if (prev) { bone(GOLD, prev.p, p, prev.r, rad); sph(GOLD, p, rad); }
      prev = { p, r: rad };
    }
    cyl(GOLD, add3(prev.p, [0, 0.014, 0]), 0.0, 0.0075, 0.035);
    sph(0xfff3c0, [Math.cos(a) * 0.098, CY + 0.03 * (k % 2) - 0.02, Math.sin(a) * 0.098], 0.0075, [1, 1, 1], { glow: true });   // 발톱에 박힌 작은 빛
  }
  // 수정: 육각 뾰족 수정(위·아래) + 속 하얀 심 (스스로 빛남)
  cyl(0x9fe8ff, [0, CY + 0.075, 0], 0.0, 0.058, 0.15, { seg: 6, glow: true });
  cyl(0x7ad4f5, [0, CY - 0.07, 0], 0.0, 0.058, 0.14, { seg: 6, rot: [PI, 0, 0], glow: true });
  cyl(0xffffff, [0, CY + 0.04, 0], 0.0, 0.026, 0.08, { seg: 6, glow: true });
  cyl(0xe8fbff, [0, CY - 0.035, 0], 0.0, 0.026, 0.07, { seg: 6, rot: [PI, 0, 0], glow: true });
  // 초승달 장식 (수정 뒤쪽, 위로 벌어진 모양) + 끝의 별
  tor(GOLD, [0, CY - 0.02, -0.075], 0.15, 0.012, 3.9, { rot: [0, 0, -PI / 2 - 1.95] });
  tor(GOLDD, [0, CY - 0.02, -0.078], 0.15, 0.005, 3.9, { rot: [0, 0, -PI / 2 - 1.95] });
  for (const sg of [-1, 1]) {
    const a = -PI / 2 + sg * 1.95;
    sph(0xfff3c0, [Math.cos(a) * 0.15, CY - 0.02 + Math.sin(a) * 0.15, -0.075], 0.016, [1, 1, 1], { glow: true });
  }
  // 떠다니는 작은 수정 조각 3개 + 빛 고리 2개
  for (let i = 0; i < 3; i++) {
    const a = i * 2.1 + 0.5, rr = 0.15, y = CY + (i - 1) * 0.075;
    cyl(0xc9a5ff, [Math.cos(a) * rr, y, Math.sin(a) * rr], 0.0, 0.016, 0.05, { seg: 5, rot: [0.4 * i, a, 0.3], glow: true });
    cyl(0xb48cf5, [Math.cos(a) * rr, y - 0.034, Math.sin(a) * rr], 0.0, 0.016, 0.04, { seg: 5, rot: [PI + 0.4 * i, a, -0.3], glow: true });
  }
  tor(0xdff7ff, [0, CY, 0], 0.115, 0.0035, undefined, { rot: [PI / 2.3, 0.2, 0], glow: true });
  tor(0xdff7ff, [0, CY, 0], 0.135, 0.0025, undefined, { rot: [PI / 2.6, -0.5, 0.6], glow: true });
  return P;
}

// =====================================================================
// 단검: 그림자 송곳니 (살짝 휜 어두운 강철 날 + 번뜩이는 날 선 + 빛나는 룬 + 송곳니 날밑 + 붉은 보석 + 진홍 끈 감김)
// =====================================================================
export function daggerParts() {
  const { P, sph, box, cyl, tor, bone } = builder();
  const DARK = 0x454a58, EDGE = 0xdfe8f5, SPINE = 0x6a7184, GOLD = 0xc9a24a, GOLDD = 0x8a6a22, LEATHER = 0x1d1a22, CRIMSON = 0x8e1f33;
  // 날: 위로 갈수록 좁아지고 한쪽으로 살짝 휨
  const NB = 14, B0 = 0.082, BL = 0.34;
  const bx = (u) => 0.034 * u * u;                       // 휜 정도 (+X 쪽)
  const hw = (u) => 0.03 * Math.pow(1 - u, 0.75) + 0.0026; // 반폭
  for (let i = 0; i < NB; i++) {
    const u0 = i / NB, u1 = (i + 1) / NB, um = (u0 + u1) / 2;
    const p0 = [bx(u0), B0 + BL * u0, 0], p1 = [bx(u1), B0 + BL * u1, 0], pm = mul3(add3(p0, p1), 0.5);
    const ang = Math.atan2(p1[0] - p0[0], p1[1] - p0[1]) * -1, sl = len3(v3(p1, p0)) * 1.08, w = hw(um);
    const rot = [0, 0, ang];
    box(DARK, pm, w * 2, sl, 0.0105, { rot });                              // 날 몸통
    box(SPINE, add3(pm, [0, 0, 0.0004]), Math.max(0.0035, w * 0.28), sl, 0.0145, { rot });   // 가운데 등선 (도드라짐)
    for (const sg of [-1, 1]) {                                               // 양쪽 날 선 (밝게 번뜩)
      const off = [Math.cos(ang) * sg * (w - 0.0025), -Math.sin(ang) * sg * (w - 0.0025) * -1, 0];
      box(EDGE, add3(pm, [Math.cos(ang) * sg * (w - 0.0028), Math.sin(ang) * sg * (w - 0.0028), 0]), 0.0055, sl, 0.0092, { rot });
    }
  }
  cyl(EDGE, [bx(1), B0 + BL + 0.011, 0], 0.0, 0.0055, 0.03, { rot: [0, 0, -0.18] });   // 뾰족한 끝
  for (const u of [0.16, 0.3, 0.44, 0.58]) {   // 날 가운데 빛나는 룬
    const y = B0 + BL * u;
    box(0xb06bff, [bx(u), y, 0.0072], 0.0055, 0.018, 0.0035, { rot: [0, 0, -0.05], glow: true });
    box(0xb06bff, [bx(u) + 0.0075, y + 0.004, 0.0072], 0.0045, 0.0045, 0.0035, { glow: true });
  }
  // 날밑: 위로 휘어 오른 송곳니 한 쌍 + 가운데 붉은 보석
  box(GOLDD, [0, 0.074, 0], 0.052, 0.022, 0.026);
  for (const sg of [-1, 1]) {
    let prev = [sg * 0.024, 0.074, 0];
    for (let i = 1; i <= 6; i++) {
      const t = i / 6, p = [sg * (0.024 + 0.046 * Math.sin(t * 1.35)), 0.074 + 0.032 * t * t + 0.004 * t, 0];
      bone(GOLD, prev, p, 0.0105 - 0.0045 * (i - 1) / 6, 0.0105 - 0.0045 * i / 6); sph(GOLD, p, 0.0105 - 0.0045 * i / 6); prev = p;
    }
    cyl(GOLD, add3(prev, [sg * 0.002, 0.014, 0]), 0.0, 0.006, 0.032, { rot: [0, 0, -sg * 0.22] });
  }
  sph(0xff4a5a, [0, 0.076, 0.014], 0.0125, [1, 1.3, 0.8], { glow: true });
  tor(GOLD, [0, 0.076, 0.012], 0.0145, 0.0027, undefined, { sc: [1, 1.3, 1] });
  // 손잡이: 검은 가죽 + 진홍 끈 감김 + 금 마디
  cyl(LEATHER, [0, -0.01, 0], 0.0178, 0.0178, 0.15);
  for (let i = 0; i < 10; i++) tor(i % 2 ? CRIMSON : 0x5a1626, [0, -0.077 + i * 0.0148, 0], 0.0183, 0.0032, undefined, { rot: [PI / 2 + 0.3, 0, 0] });
  for (const y of [-0.087, 0.064]) { cyl(GOLD, [0, y, 0], 0.0205, 0.0205, 0.011); tor(GOLDD, [0, y, 0], 0.0206, 0.0028, undefined, { rot: [PI / 2, 0, 0] }); }
  // 둥근 머리 + 늘어진 끈 술
  sph(GOLD, [0, -0.108, 0], 0.0285, [1, 0.85, 1]);
  sph(0xff4a5a, [0, -0.108, 0.02], 0.009, [1, 1, 0.6], { glow: true });
  tor(GOLDD, [0, -0.108, 0], 0.029, 0.0032, undefined, { rot: [PI / 2, 0, 0] });
  bone(CRIMSON, [0.012, -0.125, 0], [0.02, -0.19, 0.004], 0.0035, 0.0035);
  sph(GOLD, [0.02, -0.15, 0.003], 0.0085);
  for (let i = 0; i < 3; i++) cyl(CRIMSON, [0.02 + (i - 1) * 0.005, -0.215, 0.004], 0.0, 0.0075, 0.05, { rot: [PI, 0, (i - 1) * 0.12] });
  return P;
}

export const WEAPON_DESIGNS = { hunter_bow: bowParts, star_staff: staffParts, shadow_dagger: daggerParts };
