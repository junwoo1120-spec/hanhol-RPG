// 전직 NPC 4명(전사·궁수·마법사·도적)의 모습 (THREE 의존 없음: 부품 목록만 만들어요. npc-jobs.js 가 읽어서 3D 로 조립)
// 좌표·부품 모양·그룹 규칙은 npc-spec.mjs(이장) 맨 위 설명과 같아요.
//   추가: glow: true 인 부품은 빛나는 재질(조명 영향 없이 밝게)로 그려요.
import { PIVOT, PARENT, GROUP_SCALE } from './npc-spec.mjs';
export { PIVOT, PARENT, GROUP_SCALE };

const PI = Math.PI;
const NOHAIR = true;   // 마네킹이라 머리카락 없음

// ---------- 작은 수학 도우미 ----------
const v3 = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const add3 = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const mul3 = (a, k) => [a[0] * k, a[1] * k, a[2] * k];
const dot3 = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const len3 = (a) => Math.hypot(a[0], a[1], a[2]);
const nrm3 = (a) => mul3(a, 1 / (len3(a) || 1));
function quatUp(dir) {   // +y 축을 dir 방향으로 돌리는 쿼터니언
  const d = nrm3(dir), r = d[1] + 1;
  if (r < 1e-6) return [1, 0, 0, 0];
  const q = [d[2], 0, -d[0], r], l = Math.hypot(...q);
  return q.map((x) => x / l);
}
const qAxis = (ax, ang) => { const s = Math.sin(ang / 2); return [ax[0] * s, ax[1] * s, ax[2] * s, Math.cos(ang / 2)]; };
const qMul = (a, b) => [
  a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1],
  a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0],
  a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3],
  a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2],
];
function elbow(s, h, l1, l2, hint) {   // 두 마디 팔의 팔꿈치 위치
  const dv = v3(h, s), d = Math.min(len3(dv), l1 + l2 - 1e-4), u = nrm3(dv);
  const a = (l1 * l1 - l2 * l2 + d * d) / (2 * d), hh = Math.sqrt(Math.max(0, l1 * l1 - a * a));
  const hp = nrm3(add3(hint, mul3(u, -dot3(hint, u))));
  return add3(add3(s, mul3(u, a)), mul3(hp, hh));
}

// ---------- 직업별 색·체형 ----------
const STYLE = {
  warrior: { skin: 0xc3c3cc, skinDk: 0xa4a4ae, hair: 0x35210f, iris: 0, lip: 0, trousers: 0x2e2a34, boot: 0x46454f, cuff: 0x6b4a2c, tunic: 0xe0d5b6, w: 1.2, sz: 0.8 },
  archer: { skin: 0xc3c3cc, skinDk: 0xa4a4ae, hair: 0x7a4a24, iris: 0, lip: 0, trousers: 0x2f2a2e, boot: 0x5b3b22, cuff: 0x6b4a2c, tunic: 0x5b8a38, w: 0.95, sz: 0.76 },
  mage: { skin: 0xc3c3cc, skinDk: 0xa4a4ae, hair: 0xd2cae8, iris: 0, lip: 0, trousers: 0x4a2b86, boot: 0x4a2b86, cuff: 0xd6a83c, tunic: 0x5b2fa0, w: 1.0, sz: 0.8 },
  rogue: { skin: 0xc3c3cc, skinDk: 0xa4a4ae, hair: 0x16141a, iris: 0, lip: 0, trousers: 0x2a2831, boot: 0x4a3220, cuff: 0x6b4a2c, tunic: 0x3b3a4d, w: 0.9, sz: 0.74 },
};
const C = {
  eyeWhite: 0xf7f2e8, pupil: 0x15100c, blush: 0xe3a68b,
  gold: 0xd6a83c, goldDk: 0x9a7420, steel: 0xb4bcc6, steelDk: 0x7b838e, steelHi: 0xdfe5ec, leather: 0x7c5632, leatherDk: 0x4b3120, wood: 0x79512f, bone: 0xe8dfc8,
};

export function jobNpcParts(kind) {
  const S = STYLE[kind];
  if (!S) throw new Error('모르는 직업: ' + kind);
  const P = [];
  const part = (o) => { P.push(o); return o; };
  const sph = (g, c, pos, r, sc, ex = {}) => part({ s: 'sphere', a: { r, ...(ex.a || {}) }, pos, sc: sc || [1, 1, 1], c, g, dbl: !!ex.dbl, rot: ex.rot, quat: ex.quat, glow: !!ex.glow });
  const box = (g, c, pos, w, h, d, rot) => part({ s: 'box', a: { w, h, d }, pos, c, g, rot });
  const cyl = (g, c, pos, rt, rb, h, ex = {}) => part({ s: 'cyl', a: { rt, rb, h, open: !!ex.open }, pos, sc: ex.sc, rot: ex.rot, quat: ex.quat, c, g, dbl: !!ex.open });
  const bone = (g, c, a, b, r1, r2) => part({ s: 'cyl', a: { rt: r2, rb: r1, h: len3(v3(b, a)) }, pos: mul3(add3(a, b), 0.5), quat: quatUp(v3(b, a)), c, g });
  const tor = (g, c, pos, R, r, arc, ex = {}) => part({ s: 'torus', a: { R, r, arc }, pos, rot: ex.rot, quat: ex.quat, sc: ex.sc, c, g, glow: !!ex.glow });

  // ===== 얼굴 표면 높이 =====
  const HC = [0, 1.60, 0.04], HR = 0.113, HSX = 0.92, HSY = 1.12;
  const faceZ = (x, y) => HC[2] + HR * Math.sqrt(Math.max(0, 1 - (x / (HR * HSX)) ** 2 - ((y - HC[1]) / (HR * HSY)) ** 2));

  const isMage = kind === 'mage';
  const female = isMage;
  const SR = [0.212 * S.w * 0.95, 1.335, 0], SL = [-SR[0], 1.335, 0];

  // ===== 신발·바지 (마법사는 로브 아래로 신발 앞코만) =====
  for (const sx of [-1, 1]) {
    const x = sx * 0.105;
    box('body', S.boot, [x, 0.043, 0.05], 0.125, 0.085, 0.27);
    sph('body', S.boot, [x, 0.052, 0.165], 0.062, [1, 0.72, 1.1]);
    if (!isMage) {
      cyl('body', S.boot, [x, 0.185, 0.0], 0.062, 0.068, 0.2);
      cyl('body', S.cuff, [x, 0.292, 0.0], 0.073, 0.073, 0.035);
      cyl('body', S.trousers, [x, 0.6, 0.0], 0.088, 0.07, 0.62);
    }
  }

  // ===== 몸통 (돌려 깎기) =====
  const w = S.w;
  const JACKET = [[0.001, 0.6], [0.2, 0.6], [0.205, 0.68], [0.19, 0.85], [0.172, 0.98], [0.168, 1.05], [0.182, 1.18], [0.198, 1.3], [0.172, 1.38], [0.13, 1.42], [0.001, 1.43]].map(([r, y]) => [r * w, y]);
  const ROBE = [[0.001, 0.012], [0.37, 0.012], [0.36, 0.08], [0.31, 0.3], [0.255, 0.55], [0.205, 0.8], [0.172, 1.0], [0.166, 1.06], [0.18, 1.18], [0.196, 1.3], [0.17, 1.38], [0.13, 1.42], [0.001, 1.43]];
  const PROFILE = isMage ? ROBE : JACKET;
  part({ s: 'lathe', a: { pts: PROFILE }, pos: [0, 0, 0], sc: [1, 1, S.sz], c: S.tunic, g: 'body', dbl: true });
  const prR = (y) => { for (let i = 0; i < PROFILE.length - 1; i++) { const [r0, y0] = PROFILE[i], [r1, y1] = PROFILE[i + 1]; if (y >= y0 && y <= y1) return r0 + (r1 - r0) * ((y - y0) / (y1 - y0)); } return 0.2; };
  cyl('upper', S.skin, [0, 1.47, 0.0], 0.046, 0.05, 0.1);   // 목

  // ===== 팔 도우미 =====
  const arm = (g, S0, hand, hint, col, cuffCol, handCol, thick = 1) => {
    const E = elbow(S0, hand, 0.28, 0.27, hint), dir = nrm3(v3(hand, E)), W = add3(hand, mul3(dir, -0.065));
    sph(g, col, S0, 0.066 * thick);
    bone(g, col, S0, E, 0.062 * thick, 0.056 * thick); sph(g, col, E, 0.057 * thick);
    bone(g, col, E, W, 0.056 * thick, 0.049 * thick);
    bone(g, cuffCol, add3(W, mul3(dir, -0.03)), add3(W, mul3(dir, 0.012)), 0.054 * thick, 0.054 * thick);
    sph(g, handCol, hand, 0.043, [1, 1, 1.05]);
    return { E, W };
  };
  const fingers = (g, col, h) => { for (const dy of [-0.03, -0.01, 0.01, 0.03]) sph(g, col, [h[0] - 0.005, h[1] + dy, h[2] + 0.04], 0.0165, [1.1, 0.9, 1]); sph(g, col, [h[0] - 0.045, h[1] + 0.012, h[2] + 0.02], 0.017, [1, 1.3, 1]); };

  // ===== 얼굴 =====
  sph('head', S.skin, HC, HR, [HSX, HSY * 1.08, 1.0]);
  sph('head', S.skinDk, [0, 1.535, 0.05], 0.066, [1.0, 0.8, 0.9]);   // 턱 (살짝 어두운 면)
  // (얼굴 없는 마네킹이라 눈·코·입·귀는 만들지 않아요)
  const HX = HSX;
  const cap = (c, thetaLen, ex = {}) => (NOHAIR ? null : part({ s: 'sphere', a: { r: ex.r || 0.1235, phiStart: ex.phiStart || 0, phiLen: ex.phiLen === undefined ? 2 * PI : ex.phiLen, thetaStart: ex.thetaStart || 0, thetaLen }, pos: [0, 1.607, 0.03], sc: [1, 1.12, 1.04], c, g: 'head', dbl: true }));

  // =================================================================
  if (kind === 'warrior') {
    // ----- 얼굴 없는 마네킹 머리 (머리카락·머리띠 없음) -----
    const sh = S.w;
    // 갑옷: 흉갑·허리·어깨·팔·다리
    const PL = [[0.001, 0.96], [0.196, 0.96], [0.205, 1.05], [0.222, 1.18], [0.236, 1.3], [0.2, 1.38], [0.14, 1.42], [0.001, 1.43]];
    part({ s: 'lathe', a: { pts: PL }, pos: [0, 0, 0], sc: [1, 1, S.sz + 0.04], c: C.steel, g: 'body', dbl: true });
    box('body', C.steelDk, [0, 1.14, (0.222 * (S.sz + 0.04)) + 0.003], 0.012, 0.36, 0.014);                // 가슴 중앙선
    sph('body', C.steelHi, [0, 1.2, 0.222 * (S.sz + 0.04) + 0.012], 0.03, [1, 1, 0.5]);                          // 가슴 문장
    for (const sx of [-1, 1]) box('body', C.steelHi, [sx * 0.08, 1.2, 0.222 * (S.sz + 0.04) + 0.006], 0.006, 0.12, 0.01, [0, 0, sx * 0.9]);
    cyl('body', C.leatherDk, [0, 1.0, 0], 0.212 * sh, 0.214 * sh, 0.08, { sc: [1, 1, S.sz] });             // 허리띠
    box('body', C.gold, [0, 1.0, 0.212 * sh * S.sz + 0.012], 0.09, 0.07, 0.022);                            // 버클
    part({ s: 'torus', a: { R: 0.15, r: 0.03 }, pos: [0, 1.4, -0.015], rot: [PI / 2, 0, 0], sc: [1, 0.85, 1], c: C.steelDk, g: 'upper' });   // 목 보호대
    // 어깨 보호구
    for (const sx of [-1, 1]) {
      const p = [sx * SR[0], 1.36, 0];
      sph('upper', C.steel, p, 0.092, [1.1, 0.72, 1.05]);
      part({ s: 'torus', a: { R: 0.085, r: 0.012 }, pos: [p[0], 1.345, 0], rot: [PI / 2, 0, 0], sc: [1.1, 1.05, 0.7], c: C.gold, g: 'upper' });
      sph('upper', C.steelHi, [p[0], 1.395, 0], 0.03, [1, 0.6, 1]);
    }
    // 오른팔: 대검을 땅에 짚고 두 손으로 잡은 듯 서 있음
    const SW = [0.33, 0.14];                          // 칼 x,z
    const HRi = [SW[0] - 0.003, 1.1, SW[1] + 0.005];
    arm('upper', SR, HRi, [0.7, -0.1, -0.7], S.tunic, C.leather, 0x4a3322);
    bone('upper', C.steel, [SR[0] + 0.04, 1.3, 0], [HRi[0] - 0.01, 1.2, HRi[2]], 0.058, 0.052);   // 팔 갑옷
    fingers('upper', 0x4a3322, HRi);
    // 대검 (칼끝이 땅에 닿음)
    box('body', C.steelHi, [SW[0], 0.55, SW[1]], 0.075, 1.0, 0.012);
    box('body', C.steelDk, [SW[0], 0.55, SW[1] + 0.0065], 0.016, 0.92, 0.004);                      // 피홈
    cyl('body', C.steelHi, [SW[0], 0.03, SW[1]], 0.0, 0.0375, 0.07, { rot: [PI, 0, 0] });            // 칼끝
    box('body', 0x6b4a2c, [SW[0], 1.06, SW[1]], 0.27, 0.034, 0.05);                                    // 날밑
    for (const sx of [-1, 1]) sph('body', 0x6b4a2c, [SW[0] + sx * 0.135, 1.06, SW[1]], 0.026);
    cyl('body', C.leatherDk, [SW[0], 1.13, SW[1]], 0.019, 0.019, 0.15);                              // 손잡이
    sph('body', 0x6b4a2c, [SW[0], 1.225, SW[1]], 0.032);                                               // 폼멜
    // 왼팔: 자연스럽게 내려뜨림 (가죽 보호대)
    const HLi = [-0.285, 0.96, 0.1];
    arm('armL', SL, HLi, [-0.3, -0.1, -1], S.tunic, C.leather, 0x4a3322);
    // 다리 보호구
    for (const sx of [-1, 1]) {
      const x = sx * 0.105;
      cyl('body', C.steel, [x, 0.4, 0.012], 0.074, 0.066, 0.2);
      sph('body', C.steelDk, [x, 0.5, 0.06], 0.045, [1, 0.8, 0.6]);
      cyl('body', C.steelDk, [x, 0.74, 0.0], 0.094, 0.09, 0.07);
    }
  }

  // =================================================================
  if (kind === 'archer') {
    // ----- 초록 두건(앞이 트임) 쓴 마네킹 -----
    // 두건 (후드)
    part({ s: 'sphere', a: { r: 0.14, phiStart: PI / 2 + 0.85, phiLen: 2 * PI - 1.7, thetaStart: 0.15, thetaLen: 1.95 }, pos: [0, 1.6, 0.02], sc: [1.0, 1.12, 1.08], c: 0x5b8a38, g: 'head', dbl: true });
    cyl('head', 0x5b8a38, [0, 1.76, -0.1], 0.0, 0.05, 0.2, { rot: [-1.1, 0, 0] });                              // 뒤로 뾰족한 끝
    // 망토 + 튜닉 장식
    part({ s: 'sphere', a: { r: 0.21, thetaStart: 0.9, thetaLen: 1.0 }, pos: [0, 1.28, -0.012], sc: [1.05, 0.95, 0.88], c: 0x5b8a38, g: 'upper', dbl: true });   // 어깨 망토
    part({ s: 'torus', a: { R: 0.14, r: 0.03 }, pos: [0, 1.4, -0.012], rot: [PI / 2, 0, 0], sc: [1, 0.85, 1], c: 0x44692b, g: 'upper' });
    box('body', 0x5b8a38, [0, 0.95, -0.2 * S.sz - 0.06], 0.4, 0.85, 0.022, [0.12, 0, 0]);                       // 뒤로 늘어진 망토 자락
    box('body', 0x5b8a38, [0, 0.52, -0.2 * S.sz - 0.13], 0.4, 0.06, 0.018, [0.12, 0, 0]);
    // 가죽 조끼 + 허리띠 + 주머니
    const VP = [[0.001, 0.82], [0.186, 0.82], [0.185, 0.92], [0.175, 1.05], [0.19, 1.2], [0.2, 1.31], [0.17, 1.38], [0.001, 1.39]].map(([r, y]) => [r * 1.02 * S.w, y]);
    part({ s: 'lathe', a: { pts: VP }, pos: [0, 0, 0], sc: [1, 1, S.sz + 0.02], c: C.leather, g: 'body', dbl: true });
    cyl('body', C.leatherDk, [0, 1.0, 0], 0.18 * S.w, 0.182 * S.w, 0.07, { sc: [1, 1, S.sz + 0.02] });
    box('body', C.steelDk, [0, 1.0, 0.182 * S.w * (S.sz + 0.02) + 0.01], 0.06, 0.05, 0.016);
    for (const sx of [-1, 1]) { box('body', C.leather, [sx * 0.19, 0.94, 0.08], 0.075, 0.09, 0.05); box('body', C.leatherDk, [sx * 0.19, 0.985, 0.08], 0.08, 0.025, 0.054); }
    // 가슴을 가로지르는 화살통 끈 + 화살통
    const strapA = [0.18, 1.34, -0.11], strapB = [-0.17, 0.98, 0.07];
    bone('upper', C.leatherDk, [0.17, 1.33, 0.07], [-0.17, 1.02, 0.07], 0.015, 0.015);
    box('upper', C.steelDk, [0.0, 1.175, 0.095], 0.03, 0.03, 0.01, [0, 0, -0.7]);
    const Q0 = [-0.07, 1.15, -0.2 * S.sz - 0.075], Q1 = [0.0, 1.47, -0.225];
    bone('body', 0x5a3b22, Q0, Q1, 0.055, 0.062);
    part({ s: 'torus', a: { R: 0.06, r: 0.01 }, pos: Q1, quat: quatUp(v3(Q1, Q0)), rot: undefined, c: C.gold, g: 'body' });
    for (let i = 0; i < 5; i++) {   // 화살들
      const base = add3(Q1, [(i - 2) * 0.016, 0.0, 0.01 * (i % 2)]), top = add3(base, [(i - 2) * 0.012, 0.19, -0.02 * (i % 3)]);
      bone('body', 0xc9b48a, base, top, 0.006, 0.006);
      box('body', i % 2 ? 0xf3efe6 : 0xc8403a, add3(top, [0, -0.02, 0]), 0.034, 0.07, 0.004, [0, 0.4 + i, 0]);
    }
    // 장갑 낀 오른손: 허리에 손을 얹음
    const HRi = [0.27, 0.97, 0.07];
    arm('upper', SR, HRi, [0.9, 0.0, -0.6], S.tunic, C.leather, 0x6b4a2c);
    // 왼손: 장궁을 쥠
    const GRIP = [-0.3, 1.0, 0.12], HLi = [GRIP[0], GRIP[1], GRIP[2]];
    arm('armL', SL, HLi, [-0.5, -0.2, -0.9], S.tunic, C.leather, 0x6b4a2c);
    cyl('armL', 0x3a2415, [GRIP[0], GRIP[1], GRIP[2] + 0.01], 0.024, 0.024, 0.12);                            // 손잡이 가죽
    const R = 0.55, ARC = PI * 0.68, Cen = [GRIP[0], GRIP[1], GRIP[2] - R];
    const bq = qMul(qAxis([0, 1, 0], -PI / 2), qAxis([0, 0, 1], -ARC / 2));
    tor('armL', 0x7a4a24, Cen, R, 0.022, ARC, { quat: bq });
    tor('armL', 0x9a6a3a, Cen, R, 0.014, ARC, { quat: bq });
    const tipY = R * Math.sin(ARC / 2), tipZ = Cen[2] + R * Math.cos(ARC / 2);
    bone('armL', 0xf1ead8, [GRIP[0], GRIP[1] + tipY, tipZ], [GRIP[0], GRIP[1] - tipY, tipZ], 0.0035, 0.0035);   // 활시위
    for (const sy of [-1, 1]) sph('armL', C.steelDk, [GRIP[0], GRIP[1] + sy * tipY, tipZ], 0.016);
    for (const dy of [-0.12, 0.12]) box('armL', 0xc8403a, [GRIP[0], GRIP[1] + dy, GRIP[2] + 0.012], 0.03, 0.02, 0.03);   // 활 장식 끈
    // 가죽 각반
    for (const sx of [-1, 1]) {
      const x = sx * 0.105;
      cyl('body', C.leather, [x, 0.42, 0.012], 0.073, 0.066, 0.2);
      for (const y of [0.35, 0.42, 0.49]) cyl('body', C.leatherDk, [x, y, 0.012], 0.076, 0.076, 0.012);
    }
  }

  // =================================================================
  if (kind === 'mage') {
    // ----- 보라색 마법사 모자를 쓴 마네킹 (머리카락 없음) -----
    // 모자: 챙 + 원뿔(뒤로 살짝 휨) + 금띠 + 별
    cyl('head', 0x4a2490, [0, 1.705, 0.02], 0.215, 0.215, 0.014, { rot: [0.1, 0, 0] });
    cyl('head', 0x5a2ea6, [0, 1.718, 0.015], 0.125, 0.145, 0.03);
    cyl('head', 0x6a3cc0, [0, 1.84, 0.0], 0.04, 0.115, 0.24, { rot: [-0.12, 0, 0] });
    cyl('head', 0x6a3cc0, [0, 1.98, -0.04], 0.0, 0.045, 0.2, { rot: [-0.45, 0, 0] });
    cyl('head', C.gold, [0, 1.73, 0.015], 0.133, 0.136, 0.022);
    box('head', C.gold, [0, 1.73, 0.15], 0.04, 0.034, 0.012);
    // 로브 장식: 금 밑단, 별무늬, 허리띠(은 + 초승달), 넓은 소매
    cyl('body', C.gold, [0, 0.03, 0], 0.371, 0.372, 0.05, { open: true, sc: [1, 1, S.sz] });
    cyl('body', 0x4a2490, [0, 0.2, 0], 0.325, 0.33, 0.014, { open: true, sc: [1, 1, S.sz] });
    cyl('body', 0xcfd3e6, [0, 1.02, 0], 0.172, 0.174, 0.06, { sc: [1, 1, S.sz] });
    tor('body', C.gold, [0, 1.02, 0.172 * S.sz + 0.012], 0.032, 0.008, PI * 1.6, { rot: [0, 0, PI * 0.7] });   // 초승달
    box('body', 0x4a2490, [0, 0.62, 0.2 * S.sz + 0.02], 0.12, 0.74, 0.012);                                      // 앞으로 내려온 띠
    box('body', C.gold, [0, 0.25, 0.2 * S.sz + 0.024], 0.125, 0.018, 0.01);
    part({ s: 'sphere', a: { r: 0.215, thetaStart: 0.85, thetaLen: 0.95 }, pos: [0, 1.29, -0.008], sc: [1.05, 0.9, 0.86], c: 0x5b2fa0, g: 'upper', dbl: true });   // 어깨 망토
    tor('upper', C.gold, [0, 1.395, -0.012], 0.15, 0.012, undefined, { rot: [PI / 2, 0, 0], sc: [1, 0.85, 1] });
    box('body', 0x5b2fa0, [0, 0.8, -0.2 * S.sz - 0.05], 0.4, 1.2, 0.02, [0.05, 0, 0]);                             // 뒤로 흐르는 망토
    // 오른손: 지팡이를 짚음. 지팡이 위에서 구슬이 떠서 빛남
    const ST = [0.34, 0.12], HRi = [ST[0] - 0.003, 1.02, ST[1] + 0.004];
    const er = arm('upper', SR, HRi, [0.9, -0.2, -0.6], S.tunic, C.gold, S.skin);
    const sl = add3(er.E, [0.0, 0, 0]);   // (팔꿈치 위치는 참고용)
    for (const sx of [1]) cone_sleeve(sx);
    function cone_sleeve(sx) {   // 넓게 퍼진 소매 (손목에서 팔꿈치까지)
      const a = add3(er.W, [0, 0.0, 0]), b = add3(er.E, [0, -0.02, 0]);
      part({ s: 'cyl', a: { rt: 0.062, rb: 0.115, h: len3(v3(b, a)) }, pos: mul3(add3(a, b), 0.5), quat: quatUp(v3(b, a)), c: S.tunic, g: 'upper', dbl: false });
      part({ s: 'cyl', a: { rt: 0.118, rb: 0.118, h: 0.016 }, pos: add3(a, mul3(nrm3(v3(b, a)), 0.003)), quat: quatUp(v3(b, a)), c: C.gold, g: 'upper' });
    }
    fingers('upper', S.skin, HRi);
    bone('body', 0x6a4426, [ST[0], 0.02, ST[1]], [ST[0], 1.88, ST[1]], 0.02, 0.016);                              // 지팡이 몸통
    cyl('body', C.gold, [ST[0], 0.03, ST[1]], 0.024, 0.02, 0.05);
    cyl('body', C.gold, [ST[0], 1.0, ST[1]], 0.022, 0.022, 0.03);
    tor('body', C.gold, [ST[0], 1.93, ST[1]], 0.055, 0.011, undefined, { rot: [0, PI / 2, 0] });                  // 머리 고리
    for (const sx of [-1, 1]) tor('body', C.gold, [ST[0], 1.87, ST[1] + sx * 0.04], 0.065, 0.01, PI * 0.9, { quat: qMul(qAxis([1, 0, 0], PI / 2 * 0), qAxis([0, 1, 0], sx > 0 ? PI / 2 : -PI / 2)) });   // 초승달 뿔
    part({ s: 'oct', a: { r: 0.075 }, pos: [ST[0], 1.97, ST[1]], sc: [0.7, 1.55, 0.7], c: 0x4fc3ff, g: 'body', glow: true });   // 파랗게 빛나는 수정
    // 왼손: 손바닥 위에 마법 구슬이 떠 있음
    const HLi = [-0.255, 1.06, 0.21];
    const el = arm('armL', SL, HLi, [-0.2, -0.3, -1], S.tunic, C.gold, S.skin);
    {
      const a = add3(el.W, [0, 0, 0]), b = add3(el.E, [0, -0.02, 0]);
      part({ s: 'cyl', a: { rt: 0.062, rb: 0.115, h: len3(v3(b, a)) }, pos: mul3(add3(a, b), 0.5), quat: quatUp(v3(b, a)), c: S.tunic, g: 'armL' });
      part({ s: 'cyl', a: { rt: 0.118, rb: 0.118, h: 0.016 }, pos: add3(a, mul3(nrm3(v3(b, a)), 0.003)), quat: quatUp(v3(b, a)), c: C.gold, g: 'armL' });
    }
    for (const fx of [-0.02, 0, 0.02]) sph('armL', S.skin, [HLi[0] + fx, HLi[1] + 0.012, HLi[2] + 0.045], 0.0125, [0.9, 0.9, 2.4]);   // 펼친 손가락
  }

  // =================================================================
  if (kind === 'rogue') {
    // ----- 어두운 두건 + 목도리를 한 마네킹 -----
    // 두건 (올려 씀)
    part({ s: 'sphere', a: { r: 0.14, phiStart: PI / 2 + 0.85, phiLen: 2 * PI - 1.7, thetaStart: 0.15, thetaLen: 1.95 }, pos: [0, 1.6, 0.02], sc: [1.0, 1.12, 1.08], c: 0x2d2b3b, g: 'head', dbl: true });   // 올려 쓴 어두운 두건
    cyl('head', 0x2d2b3b, [0, 1.74, -0.09], 0.0, 0.055, 0.2, { rot: [-1.0, 0, 0] });   // 뒤로 뾰족한 끝
    part({ s: 'torus', a: { R: 0.118, r: 0.012, arc: PI * 1.3 }, pos: [0, 1.655, 0.06], rot: [0, 0, PI * 0.35], c: 0x4a4862, g: 'head' });   // 두건 가장자리
    // 두건: 목 뒤로 내려 뭉쳐 있음 + 목도리 자락
    part({ s: 'sphere', a: { r: 0.21, thetaStart: 0.85, thetaLen: 1.0 }, pos: [0, 1.28, -0.008], sc: [1.0, 0.95, 0.88], c: 0x2d2b3b, g: 'upper', dbl: true });   // 어깨 망토
    box('upper', 0x4a4862, [-0.1, 1.28, 0.17], 0.07, 0.3, 0.016, [0.1, 0, -0.1]);                               // 목도리 자락
    box('upper', 0x3a384c, [-0.1, 1.12, 0.185], 0.07, 0.04, 0.018, [0.1, 0, -0.1]);
    box('body', 0x2d2b3b, [0, 0.88, -0.2 * S.sz - 0.05], 0.38, 1.0, 0.02, [0.1, 0, 0]);                         // 뒤 망토 자락
    part({ s: 'torus', a: { R: 0.15, r: 0.034 }, pos: [0, 1.395, -0.012], rot: [PI / 2, 0, 0], sc: [1, 0.85, 1], c: 0x4a4862, g: 'upper' });   // 목도리
    // 가죽 갑옷: X자 가죽끈 + 넓은 허리띠 + 주머니들 + 투척 단검 띠
    const AP = [[0.001, 0.82], [0.186, 0.82], [0.185, 0.92], [0.175, 1.05], [0.19, 1.2], [0.2, 1.31], [0.17, 1.38], [0.001, 1.39]].map(([r, y]) => [r * 1.02 * S.w, y]);
    part({ s: 'lathe', a: { pts: AP }, pos: [0, 0, 0], sc: [1, 1, S.sz + 0.02], c: 0x403e52, g: 'body', dbl: true });
    for (const sg of [-1, 1]) bone('upper', C.leatherDk, [sg * 0.17, 1.34, 0.083], [-sg * 0.17, 0.98, 0.083], 0.016, 0.016);
    cyl('body', 0x3a281c, [0, 0.98, 0], 0.185 * S.w, 0.19 * S.w, 0.09, { sc: [1, 1, S.sz + 0.02] });
    box('body', C.steelDk, [0, 0.98, 0.19 * S.w * (S.sz + 0.02) + 0.012], 0.07, 0.05, 0.016);
    for (const sx of [-1, 1]) {
      box('body', C.leatherDk, [sx * 0.2, 0.9, 0.04], 0.07, 0.11, 0.06);
      box('body', 0x2b1d14, [sx * 0.2, 0.96, 0.04], 0.074, 0.03, 0.064);
    }
    box('body', C.leatherDk, [0.0, 0.93, -0.2 * S.sz - 0.02], 0.18, 0.1, 0.05);                                  // 뒷허리 주머니
    for (let i = 0; i < 4; i++) {   // 투척 단검 띠
      const t = i / 3, p = [0.14 - t * 0.28, 1.31 - t * 0.28, 0.083 + 0.015];
      box('upper', C.steelHi, [p[0], p[1] + 0.025, p[2] + 0.008], 0.012, 0.05, 0.006, [0, 0, 0.78]);
      box('upper', 0x2b1d14, [p[0] - 0.012, p[1] - 0.012, p[2] + 0.006], 0.014, 0.034, 0.012, [0, 0, 0.78]);
    }
    for (const sg of [-1, 1]) box('body', C.steelHi, [0, 0.98, -0.2 * S.sz - 0.075], 0.04, 0.46, 0.012, [0, 0, sg * 0.9]);   // 등에 교차한 단검 두 자루
    for (const sg of [-1, 1]) box('body', 0x2b1d14, [sg * 0.17, 0.98 + 0.17, -0.2 * S.sz - 0.085], 0.032, 0.1, 0.02, [0, 0, sg * 0.9]);
    // 오른손: 거꾸로 쥔 단검
    const HRi = [0.27, 0.99, 0.13];
    arm('upper', SR, HRi, [0.9, 0.0, -0.5], S.tunic, C.leatherDk, 0x3a281c);
    cyl('upper', 0x2b1d14, [HRi[0], HRi[1] + 0.006, HRi[2]], 0.017, 0.017, 0.12);
    bone('upper', C.steelHi, [HRi[0], HRi[1] - 0.06, HRi[2]], [HRi[0] + 0.01, HRi[1] - 0.3, HRi[2] + 0.07], 0.022, 0.003);
    box('upper', C.steelDk, [HRi[0], HRi[1] - 0.06, HRi[2]], 0.07, 0.014, 0.02);
    // 왼손: 단검을 가볍게 들고 있음
    const HLi = [-0.27, 0.99, 0.13];
    arm('armL', SL, HLi, [-0.9, 0.0, -0.5], S.tunic, C.leatherDk, 0x3a281c);
    cyl('armL', 0x2b1d14, [HLi[0], HLi[1] + 0.006, HLi[2]], 0.017, 0.017, 0.12);
    bone('armL', C.steelHi, [HLi[0], HLi[1] - 0.06, HLi[2]], [HLi[0] - 0.01, HLi[1] - 0.3, HLi[2] + 0.07], 0.022, 0.003);
    box('armL', C.steelDk, [HLi[0], HLi[1] - 0.06, HLi[2]], 0.07, 0.014, 0.02);
    // 발목 감싸기
    for (const sx of [-1, 1]) {
      const x = sx * 0.105;
      cyl('body', 0x2b1d14, [x, 0.4, 0.012], 0.073, 0.066, 0.22);
      for (const y of [0.32, 0.4, 0.48]) cyl('body', 0x4a3a30, [x, y, 0.012], 0.076, 0.076, 0.012);
    }
  }
  return P;
}
