// 전직 NPC 4명(전사·궁수·마법사·도적)의 모습 (THREE 의존 없음: 부품 목록만 만들어요. npc-jobs.js 가 읽어서 3D 로 조립)
// 좌표·부품 모양·그룹 규칙은 npc-spec.mjs(이장) 맨 위 설명과 같아요.
//   추가: glow: true 인 부품은 스스로 빛나는 재질, METAL_COLORS 에 있는 색의 부품은 반짝이는 금속 재질로 그려요.
//   활·지팡이·단검은 weapon-designs.mjs 의 부품을 그대로 가져다 쥐여 줘서 플레이어 무기와 똑같이 생겼어요.
import { PIVOT, PARENT, GROUP_SCALE } from './npc-spec.mjs';
import { bowParts, staffParts, daggerParts } from './weapon-designs.mjs';
export { PIVOT, PARENT, GROUP_SCALE };

const PI = Math.PI;

// ---------- 작은 수학 도우미 ----------
const v3 = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const add3 = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const mul3 = (a, k) => [a[0] * k, a[1] * k, a[2] * k];
const dot3 = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const len3 = (a) => Math.hypot(a[0], a[1], a[2]);
const nrm3 = (a) => mul3(a, 1 / (len3(a) || 1));
const mix = (c0, c1, t) => {
  const r = (c) => [(c >> 16) & 255, (c >> 8) & 255, c & 255], a = r(c0), b = r(c1);
  return (Math.round(a[0] + (b[0] - a[0]) * t) << 16) | (Math.round(a[1] + (b[1] - a[1]) * t) << 8) | Math.round(a[2] + (b[2] - a[2]) * t);
};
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
const qEul = (r) => qMul(qMul(qAxis([1, 0, 0], r[0]), qAxis([0, 1, 0], r[1])), qAxis([0, 0, 1], r[2]));   // three.js Euler 'XYZ' 와 같은 순서
const qVec = (q, v) => {   // 벡터를 쿼터니언으로 돌리기
  const [x, y, z, w] = q, [vx, vy, vz] = v;
  const cx = y * vz - z * vy + w * vx, cy = z * vx - x * vz + w * vy, cz = x * vy - y * vx + w * vz;
  return [vx + 2 * (y * cz - z * cy), vy + 2 * (z * cx - x * cz), vz + 2 * (x * cy - y * cx)];
};
function elbow(s, h, l1, l2, hint) {   // 두 마디 팔의 팔꿈치 위치
  const dv = v3(h, s), d = Math.min(len3(dv), l1 + l2 - 1e-4), u = nrm3(dv);
  const a = (l1 * l1 - l2 * l2 + d * d) / (2 * d), hh = Math.sqrt(Math.max(0, l1 * l1 - a * a));
  const hp = nrm3(add3(hint, mul3(u, -dot3(hint, u))));
  return add3(add3(s, mul3(u, a)), mul3(hp, hh));
}
// 무기 디자인(부품 목록)을 NPC 몸 좌표로 옮겨 붙이기: pos = 무기 손잡이 가운데가 놓일 곳, quat = 회전, k = 크기 배율
function placeDesign(P, parts, { pos, quat = [0, 0, 0, 1], k = 1, g = 'body' }) {
  for (const p of parts) {
    const a = { ...p.a };
    for (const key of ['r', 'w', 'h', 'd', 'rt', 'rb', 'R']) if (typeof a[key] === 'number') a[key] *= k;
    const pq = p.quat ? p.quat : p.rot ? qEul(p.rot) : [0, 0, 0, 1];
    P.push({ ...p, a, g, pos: add3(pos, qVec(quat, mul3(p.pos, k))), quat: qMul(quat, pq), rot: undefined });
  }
}

// ---------- 직업별 색·체형 ----------
const STYLE = {
  warrior: { skin: 0xd9a77c, skinDk: 0xbf8a62, skinLt: 0xe6b88f, hair: 0x35210f, iris: 0x3d5a80, lip: 0xa8644f, trousers: 0x363944, boot: 0x2a2220, cuff: 0x4a3a30, tunic: 0x7a2c2c, w: 1.2, sz: 0.8 },
  archer: { skin: 0xe6bd96, skinDk: 0xcba07a, skinLt: 0xf1cba6, hair: 0x7a4a24, iris: 0x3c7a4a, lip: 0xb4705a, trousers: 0x5c4a34, boot: 0x3b2a1a, cuff: 0x6b4a2c, tunic: 0x4f6b3a, w: 0.95, sz: 0.76 },
  mage: { skin: 0xf2d6bc, skinDk: 0xd9b698, skinLt: 0xfbe4cf, hair: 0xd2cae8, iris: 0x8a5cc8, lip: 0xc2607a, trousers: 0x3a2766, boot: 0x2a1c44, cuff: 0xd6a83c, tunic: 0x5a3a8e, w: 1.0, sz: 0.8 },
  rogue: { skin: 0xc89c78, skinDk: 0xad805e, skinLt: 0xd8ac86, hair: 0x16141a, iris: 0x8a3a30, lip: 0x8a4a3a, trousers: 0x26242c, boot: 0x1a1618, cuff: 0x3a3640, tunic: 0x2e2c36, w: 0.9, sz: 0.74 },
};
const C = {
  eyeWhite: 0xf7f2e8, pupil: 0x15100c, blush: 0xe3a68b,
  gold: 0xd6a83c, goldDk: 0x9a7420, steel: 0xb4bcc6, steelDk: 0x7b838e, steelHi: 0xdfe5ec, leather: 0x7c5632, leatherDk: 0x4b3120, wood: 0x79512f, bone: 0xe8dfc8,
};
// 반짝이는 금속 재질로 그릴 색 (npc-jobs.js 가 읽어요)
export const METAL_COLORS = [C.gold, C.goldDk, C.steel, C.steelDk, C.steelHi, 0xe0b24a, 0xa07a22, 0xc9a24a, 0x8a6a22, 0xb6bcc6, 0xdfe8f5, 0x454a58, 0x6a7184, 0xcfd3e6, 0xaab2bc];

export function jobNpcParts(kind) {
  const S = STYLE[kind];
  if (!S) throw new Error('모르는 직업: ' + kind);
  const P = [];
  const part = (o) => { P.push(o); return o; };
  const sph = (g, c, pos, r, sc, ex = {}) => part({ s: 'sphere', a: { r, ...(ex.a || {}) }, pos, sc: sc || [1, 1, 1], c, g, dbl: !!ex.dbl, rot: ex.rot, quat: ex.quat, glow: !!ex.glow });
  const box = (g, c, pos, w, h, d, rot) => part({ s: 'box', a: { w, h, d }, pos, c, g, rot });
  const cyl = (g, c, pos, rt, rb, h, ex = {}) => part({ s: 'cyl', a: { rt, rb, h, open: !!ex.open, seg: ex.seg }, pos, sc: ex.sc, rot: ex.rot, quat: ex.quat, c, g, dbl: !!ex.open, glow: !!ex.glow });
  const bone = (g, c, a, b, r1, r2) => part({ s: 'cyl', a: { rt: r2, rb: r1, h: len3(v3(b, a)) }, pos: mul3(add3(a, b), 0.5), quat: quatUp(v3(b, a)), c, g });
  const tor = (g, c, pos, R, r, arc, ex = {}) => part({ s: 'torus', a: { R, r, arc }, pos, rot: ex.rot, quat: ex.quat, sc: ex.sc, c, g, glow: !!ex.glow });

  // ===== 얼굴 표면 높이 =====
  const HC = [0, 1.60, 0.04], HR = 0.113, HSX = 0.92, HSY = 1.12;
  const faceZ = (x, y) => HC[2] + HR * Math.sqrt(Math.max(0, 1 - (x / (HR * HSX)) ** 2 - ((y - HC[1]) / (HR * HSY)) ** 2));

  const isMage = kind === 'mage', female = isMage;
  const SR = [0.212 * S.w * 0.95, 1.335, 0], SL = [-SR[0], 1.335, 0];
  const w = S.w;

  // ===== 신발·바지 =====
  for (const sx of [-1, 1]) {
    const x = sx * 0.105;
    box('body', S.boot, [x, 0.043, 0.05], 0.125, 0.085, 0.27);
    sph('body', S.boot, [x, 0.052, 0.165], 0.062, [1, 0.72, 1.1]);
    box('body', mix(S.boot, 0x000000, 0.4), [x, 0.012, 0.06], 0.13, 0.024, 0.285);   // 밑창
    if (!isMage) {
      cyl('body', S.boot, [x, 0.185, 0.0], 0.062, 0.068, 0.2);
      cyl('body', S.cuff, [x, 0.292, 0.0], 0.073, 0.073, 0.035);
      cyl('body', S.trousers, [x, 0.6, 0.0], 0.088, 0.07, 0.62);
      for (let i = 0; i < 4; i++) box('body', mix(S.boot, 0xffffff, 0.15), [x, 0.12 + i * 0.045, 0.062], 0.034, 0.006, 0.01, [0, 0, 0.35 * (i % 2 ? 1 : -1)]);   // 신발끈
      for (let i = 0; i < 3; i++) bone('body', mix(S.trousers, 0x000000, 0.28), [x + 0.02 * (i - 1), 0.88, 0.065], [x + 0.026 * (i - 1), 0.5, 0.066], 0.004, 0.003);   // 바지 주름
    }
  }

  // ===== 몸통 (돌려 깎기) =====
  const JACKET = [[0.001, 0.6], [0.2, 0.6], [0.205, 0.68], [0.19, 0.85], [0.172, 0.98], [0.168, 1.05], [0.182, 1.18], [0.198, 1.3], [0.172, 1.38], [0.13, 1.42], [0.001, 1.43]].map(([r, y]) => [r * w, y]);
  const ROBE = [[0.001, 0.012], [0.37, 0.012], [0.36, 0.08], [0.31, 0.3], [0.255, 0.55], [0.205, 0.8], [0.172, 1.0], [0.166, 1.06], [0.18, 1.18], [0.196, 1.3], [0.17, 1.38], [0.13, 1.42], [0.001, 1.43]];
  const PROFILE = isMage ? ROBE : JACKET;
  part({ s: 'lathe', a: { pts: PROFILE }, pos: [0, 0, 0], sc: [1, 1, S.sz], c: S.tunic, g: 'body', dbl: true });
  const prR = (y) => { for (let i = 0; i < PROFILE.length - 1; i++) { const [r0, y0] = PROFILE[i], [r1, y1] = PROFILE[i + 1]; if (y >= y0 && y <= y1) return r0 + (r1 - r0) * ((y - y0) / (y1 - y0)); } return 0.2; };
  // 옷 주름: 몸통 표면을 따라 살짝 굽이치는 가는 능선
  const folds = (g, col, y0, y1, n, a0, a1, rad = 0.0075, sz = S.sz) => {
    for (let i = 0; i < n; i++) {
      const a = a0 + (a1 - a0) * (n === 1 ? 0.5 : i / (n - 1));
      const at = (y, wob) => { const r = prR(y) + 0.004; return [Math.sin(a) * r + wob, y, Math.cos(a) * r * sz]; };
      let prev = at(y0, 0);
      for (let k = 1; k <= 4; k++) {
        const y = y0 + (y1 - y0) * k / 4, q = at(y, Math.sin((k + i * 2.3) * 1.7) * 0.004);
        bone(g, col, prev, q, rad * (1 - 0.12 * (k - 1)), rad * (1 - 0.12 * k)); prev = q;
      }
    }
  };
  cyl('upper', S.skin, [0, 1.47, 0.0], 0.046, 0.05, 0.1);                                   // 목
  sph('upper', S.skinDk, [0, 1.435, 0.03], 0.046, [1, 0.5, 0.7]);                          // 턱 아래 그늘
  if (!female) sph('upper', S.skinDk, [0, 1.478, 0.044], 0.0095, [1, 1.1, 0.8]);           // 목젖

  // ===== 팔·손 도우미 =====
  const arm = (g, S0, hand, hint, col, cuffCol, handCol, thick = 1) => {
    const E = elbow(S0, hand, 0.28, 0.27, hint), dir = nrm3(v3(hand, E)), W = add3(hand, mul3(dir, -0.065));
    sph(g, col, S0, 0.066 * thick);
    bone(g, col, S0, E, 0.062 * thick, 0.056 * thick); sph(g, col, E, 0.057 * thick);
    bone(g, col, E, W, 0.056 * thick, 0.049 * thick);
    bone(g, cuffCol, add3(W, mul3(dir, -0.03)), add3(W, mul3(dir, 0.012)), 0.054 * thick, 0.054 * thick);
    return { E, W };
  };
  // 손잡이(세로 막대)를 감싸 쥔 주먹: 손바닥 + 손등 + 손가락 네 개(손잡이를 휘감음) + 엄지. (gx, gz) = 손잡이 축, gr = 손잡이 반지름, side: 오른손 +1 / 왼손 -1
  const fist = (g, col, h, gx, gz, gr, side = 1) => {
    sph(g, col, [h[0] + side * 0.012, h[1], h[2] - 0.004], 0.042, [0.9, 1.1, 1.0]);          // 손바닥·손등
    const rr = gr + 0.011;
    for (let i = 0; i < 4; i++) {
      const y = h[1] - 0.034 + i * 0.0225, rg = i === 0 || i === 3 ? 0.0118 : 0.0126;
      tor(g, col, [gx, y, gz], rr, rg, PI * 0.98, { rot: [PI / 2, 0, 0] });
      sph(g, col, [gx + side * rr, y, gz], rg * 1.12);                                        // 손가락 마디(주먹 쥔 모양)
      sph(g, mix(col, 0x000000, 0.08), [gx - side * rr, y, gz + 0.001], rg * 0.95);           // 손가락 끝
    }
    bone(g, col, [gx + side * 0.034, h[1] + 0.036, gz - 0.012], [gx - side * 0.002, h[1] + 0.03, gz + rr + 0.004], 0.0155, 0.0115);   // 엄지가 손잡이 위로 걸침
    sph(g, col, [gx - side * 0.002, h[1] + 0.03, gz + rr + 0.004], 0.0118);
  };
  const openHand = (g, col, h, side = 1) => {   // 자연스럽게 펼쳐 내린 손
    sph(g, col, h, 0.043, [1, 1.05, 0.7]);
    for (let i = -2; i <= 1; i++) {
      const x = h[0] + (i + 0.5) * 0.0165, len = 0.03 + (i === -1 || i === 0 ? 0.008 : 0);
      bone(g, col, [x, h[1] - 0.03, h[2]], [x + side * 0.002 * i, h[1] - 0.03 - len, h[2] + 0.006], 0.0118, 0.0102);
      bone(g, col, [x + side * 0.002 * i, h[1] - 0.03 - len, h[2] + 0.006], [x + side * 0.004 * i, h[1] - 0.03 - len * 1.85, h[2] + 0.014], 0.0102, 0.0085);
    }
    bone(g, col, [h[0] + side * 0.03, h[1] + 0.012, h[2] + 0.004], [h[0] + side * 0.052, h[1] - 0.03, h[2] + 0.02], 0.0145, 0.0105);
  };

  // ===== 얼굴 =====
  sph('head', S.skin, HC, HR, [HSX, HSY, 1.0]);
  sph('head', S.skin, [0, 1.545, 0.055], 0.072, [1.0, 0.8, 0.92]);
  sph('head', S.skinLt, [0, 1.568, faceZ(0, 1.568) - 0.004], 0.034, [1.5, 1.0, 0.45]);     // 이마·광대 쪽 밝은 면
  for (const sx of [-1, 1]) {
    sph('head', S.skin, [sx * 0.105, 1.598, 0.04], 0.027, [0.45, 1.0, 0.8]);               // 귀
    sph('head', S.skinDk, [sx * 0.108, 1.592, 0.043], 0.014, [0.4, 0.8, 0.7]);             // 귓속
    sph('head', S.skinDk, [sx * 0.108, 1.585, 0.04], 0.012, [0.5, 1, 0.8]);
    sph('head', S.skinLt, [sx * 0.074, 1.588, faceZ(sx * 0.074, 1.588) - 0.003], 0.022, [1, 0.8, 0.4]);   // 광대뼈
  }
  const eyeSy = { warrior: 0.8, archer: 0.92, mage: 1.14, rogue: 0.72 }[kind];
  const lash = mix(S.hair, 0x000000, 0.4);
  for (const sx of [-1, 1]) {
    const x = sx * 0.04, g = sx < 0 ? 'eyeL' : 'eyeR';
    sph(g, C.eyeWhite, [x, 1.618, faceZ(x, 1.618) - 0.003], 0.0168, [1, 0.85 * eyeSy, 0.55]);
    sph(g, mix(S.iris, 0x000000, 0.55), [x, 1.617, faceZ(x, 1.617) + 0.0026], 0.0128, [1, eyeSy, 0.5]);   // 홍채 테두리
    sph(g, S.iris, [x, 1.617, faceZ(x, 1.617) + 0.0034], 0.0108, [1, eyeSy, 0.5]);
    sph(g, mix(S.iris, 0xffffff, 0.35), [x, 1.612, faceZ(x, 1.612) + 0.0042], 0.0066, [1, 0.8 * eyeSy, 0.4]);   // 홍채 아래쪽 밝은 빛
    sph(g, C.pupil, [x, 1.617, faceZ(x, 1.617) + 0.0066], 0.0052, [1, eyeSy, 0.5]);
    sph(g, 0xffffff, [x + 0.0045, 1.6215, faceZ(x, 1.6215) + 0.0088], 0.0029, [1, 1, 0.5]);                // 반사광 큰 것
    sph(g, 0xffffff, [x - 0.0035, 1.6125, faceZ(x, 1.6125) + 0.0085], 0.0014, [1, 1, 0.5]);                // 작은 것
    sph('head', S.skin, [x, 1.6285, faceZ(x, 1.6285) - 0.0005], 0.0188, [1.05, 0.5, 0.62]);                // 윗눈꺼풀
    sph('head', S.skinDk, [x, 1.6065, faceZ(x, 1.6065) - 0.002], 0.0165, [1.0, 0.3, 0.5]);                  // 아랫눈꺼풀
    const slant = kind === 'rogue' ? sx * 0.22 : kind === 'warrior' ? -sx * 0.06 : female ? sx * 0.12 : 0;
    box('head', lash, [x, 1.6318, faceZ(x, 1.6318) + 0.0012], 0.039, kind === 'rogue' ? 0.0062 : female ? 0.0052 : 0.0042, 0.005, [0, 0, slant]);   // 윗속눈썹 선
    if (female) {
      box('head', lash, [sx * 0.0575, 1.6305, faceZ(sx * 0.0575, 1.6305) + 0.003], 0.02, 0.0045, 0.005, [0, 0, sx * 0.55]);   // 꼬리 올라간 속눈썹
      for (let k = 0; k < 3; k++) box('head', lash, [x + sx * (0.012 + k * 0.01), 1.636, faceZ(x, 1.636) + 0.004], 0.0022, 0.01, 0.003, [0, 0, -sx * (0.5 + k * 0.25)]);
    }
    if (kind === 'rogue') box('head', 0x1c1417, [x, 1.6055, faceZ(x, 1.6055) + 0.0015], 0.04, 0.0055, 0.004, [0, 0, -slant * 0.6]);   // 아이라인
    // 눈썹 (안쪽은 굵고 바깥쪽은 가늘게 두 토막)
    const by = 1.646 + (kind === 'warrior' ? -0.003 : 0), btilt = kind === 'warrior' ? sx * 0.1 : kind === 'rogue' ? -sx * 0.3 : female ? sx * -0.1 : sx * 0.0;
    const bh = kind === 'warrior' ? 0.019 : female ? 0.0075 : 0.0125;
    box('head', S.hair, [sx * 0.034, by - 0.001, faceZ(sx * 0.034, by) - 0.003], 0.034, bh, 0.02, [0, 0, btilt]);
    box('head', S.hair, [sx * 0.06, by + (female ? 0.003 : 0.002) - (kind === 'rogue' ? 0.002 : 0), faceZ(sx * 0.06, by) - 0.003], 0.03, bh * 0.7, 0.018, [0, 0, btilt - sx * 0.25]);
    sph('head', C.blush, [sx * 0.066, 1.574, faceZ(sx * 0.066, 1.574) - 0.002], 0.016, [1, 0.8, 0.35]);
  }
  box('head', S.skin, [0, 1.603, faceZ(0, 1.603) - 0.002], female ? 0.015 : 0.019, 0.054, 0.022);   // 콧대
  sph('head', S.skinDk, [0, 1.578, faceZ(0, 1.578) + 0.007], female ? 0.018 : 0.022, [1, 0.9, 1.05]);   // 코끝
  for (const sx of [-1, 1]) {
    sph('head', S.skinDk, [sx * 0.0135, 1.5725, faceZ(0, 1.5725) + 0.0005], 0.0105, [1, 0.9, 0.9]);        // 콧방울
    sph('head', 0x3a2018, [sx * 0.0072, 1.5695, faceZ(0, 1.5695) + 0.0095], 0.0032, [1, 0.7, 0.6]);        // 콧구멍
  }
  sph('head', S.skinDk, [0, 1.563, faceZ(0, 1.563) - 0.002], 0.012, [1.3, 0.4, 0.5]);                       // 인중
  if (kind !== 'rogue') {   // 입: 윗입술·아랫입술 (도적은 복면)
    const lipC = S.lip, lipD = mix(S.lip, 0x000000, 0.35);
    box('head', lipD, [0, 1.531, faceZ(0, 1.531) + 0.0018], female ? 0.036 : 0.042, 0.0045, 0.005);       // 입 선
    box('head', lipC, [0, 1.5365, faceZ(0, 1.5365) + 0.002], female ? 0.034 : 0.038, female ? 0.0095 : 0.0075, 0.007);   // 윗입술
    sph('head', mix(lipC, 0xffffff, 0.12), [0, 1.5245, faceZ(0, 1.5245) + 0.003], 0.0185, [1.2, 0.36, 0.55]);   // 아랫입술
    for (const sx of [-1, 1]) box('head', lipD, [sx * 0.0225, 1.5335, faceZ(sx * 0.0225, 1.5335)], 0.012, 0.0045, 0.006, [0, 0, sx * (kind === 'warrior' ? -0.12 : 0.45)]);
    sph('head', S.skin, [0, 1.508, faceZ(0, 1.508) + 0.0035], 0.017, [1, 0.7, 0.6]);                          // 턱끝
    if (kind === 'warrior') box('head', S.skinDk, [0, 1.507, faceZ(0, 1.507) + 0.0065], 0.0032, 0.014, 0.003);   // 턱 갈라짐
  }

  // 머리카락 도우미: 정수리에서 흘러내리는 머리카락 다발
  const cap = (c, thetaLen, ex = {}) => part({ s: 'sphere', a: { r: ex.r || 0.1235, phiStart: ex.phiStart || 0, phiLen: ex.phiLen === undefined ? 2 * PI : ex.phiLen, thetaStart: ex.thetaStart || 0, thetaLen }, pos: [0, 1.607, 0.03], sc: [1, 1.12, 1.04], c, g: 'head', dbl: true });
  // a0~a1: 정면(0)에서 시계 방향으로 도는 각도(라디안), n: 다발 수, top/tipY: 시작·끝 높이, rad: 머리에서 떨어진 정도
  const strands = (c0, c1, n, a0, a1, top, tipY, rad, th = 0.012, flick = 0.0) => {
    for (let i = 0; i < n; i++) {
      const a = a0 + (a1 - a0) * (n === 1 ? 0.5 : i / (n - 1)), j = Math.sin(i * 12.9898) * 0.5;
      const rr = rad * (1 + j * 0.06), ty = tipY + j * 0.015;
      const p0 = [Math.sin(a) * 0.02, top, 0.03 + Math.cos(a) * 0.02];
      const p1 = [Math.sin(a) * rr * 0.78, (top + ty) * 0.5 + 0.03, 0.03 + Math.cos(a) * rr * 0.72];
      const p2 = [Math.sin(a) * rr * 0.95 + flick * Math.sin(i * 3), ty, 0.03 + Math.cos(a) * rr * 0.88];
      const c = i % 2 ? c0 : c1;
      bone('head', c, p0, p1, th, th * 0.9); bone('head', c, p1, p2, th * 0.9, th * 0.35);
    }
  };

  // =================================================================
  if (kind === 'warrior') {
    cap(S.hair, 0.86);
    part({ s: 'sphere', a: { r: 0.123, phiStart: PI / 2 + 0.95, phiLen: 2 * PI - 1.9, thetaStart: 0.5, thetaLen: 1.2 }, pos: [0, 1.607, 0.026], sc: [1, 1.12, 1.04], c: S.hair, g: 'head', dbl: true });
    for (let i = -4; i <= 4; i++) cyl('head', i % 2 ? S.hair : mix(S.hair, 0xffffff, 0.12), [i * 0.026, 1.716, 0.083 - Math.abs(i) * 0.007], 0, 0.02, 0.075, { rot: [0.5, 0, -i * 0.11] });   // 앞머리 뾰족뾰족
    strands(S.hair, mix(S.hair, 0xffffff, 0.1), 9, 1.25, 5.0, 1.72, 1.55, 0.118, 0.011);
    for (const sx of [-1, 1]) { box('head', S.hair, [sx * 0.098, 1.57, 0.03], 0.012, 0.075, 0.03); box('head', S.hair, [sx * 0.101, 1.535, 0.026], 0.008, 0.05, 0.022, [0, 0, sx * 0.1]); }
    sph('head', S.skinDk, [0, 1.512, faceZ(0, 1.52) - 0.012], 0.06, [1.0, 0.7, 0.7]);                                           // 턱수염자국
    sph('head', mix(S.skinDk, 0x000000, 0.15), [0, 1.55, faceZ(0, 1.55) - 0.008], 0.045, [1.5, 0.45, 0.5]);                       // 콧수염자국
    box('head', 0x8a4a3a, [0.052, 1.585, faceZ(0.052, 1.585) + 0.002], 0.004, 0.036, 0.004, [0, 0, 0.3]);                          // 뺨 흉터
    box('head', 0xc3412f, [0, 1.676, faceZ(0, 1.676) + 0.0], 0.222, 0.026, 0.01);                                                  // 붉은 머리띠
    part({ s: 'torus', a: { R: 0.117, r: 0.014 }, pos: [0, 1.676, 0.04], rot: [PI / 2, 0, 0], sc: [HSX, 1.0, 1.0], c: 0xc3412f, g: 'head' });
    box('head', 0xa02a20, [0.135, 1.655, -0.07], 0.02, 0.1, 0.012, [0.2, 0.4, 0.15]);                                              // 머리띠 매듭 자락
    box('head', 0xa02a20, [0.115, 1.6, -0.08], 0.018, 0.09, 0.012, [0.3, 0.3, -0.1]);
    const sz2 = S.sz + 0.04;
    // 흉갑(근육 모양 굴곡) + 금 테두리
    const PL = [[0.001, 0.96], [0.196, 0.96], [0.205, 1.05], [0.222, 1.18], [0.236, 1.3], [0.2, 1.38], [0.14, 1.42], [0.001, 1.43]];
    part({ s: 'lathe', a: { pts: PL }, pos: [0, 0, 0], sc: [1, 1, sz2], c: C.steel, g: 'body', dbl: true });
    for (const sx of [-1, 1]) {
      sph('body', C.steelHi, [sx * 0.092, 1.22, 0.222 * sz2 + 0.004], 0.075, [1.0, 0.75, 0.35]);          // 가슴판 광택면
      bone('body', C.steelDk, [sx * 0.04, 1.08, 0.205 * sz2 + 0.004], [sx * 0.12, 1.02, 0.198 * sz2 + 0.002], 0.006, 0.006);   // 복근 구분선
    }
    bone('body', C.steelDk, [0, 1.35, 0.222 * sz2 + 0.006], [0, 0.98, 0.196 * sz2 + 0.004], 0.0065, 0.0065);                       // 가슴 중앙선
    for (const y of [1.04, 1.12]) bone('body', C.steelDk, [-0.14, y, 0.19 * sz2], [0.14, y, 0.19 * sz2], 0.0045, 0.0045);
    tor('body', C.gold, [0, 1.405, 0.015], 0.138, 0.007, undefined, { rot: [PI / 2, 0, 0], sc: [1.0, 0.9 * sz2 / 0.9, 1.0] });   // 목 둘레 금 테두리
    sph('body', C.gold, [0, 1.21, 0.222 * sz2 + 0.012], 0.034, [1, 1, 0.5]);                                                        // 가슴 문장(태양)
    for (let i = 0; i < 8; i++) { const a = i * PI / 4; box('body', C.gold, [Math.cos(a) * 0.05, 1.21 + Math.sin(a) * 0.05, 0.222 * sz2 + 0.012], 0.006, 0.026, 0.006, [0, 0, a - PI / 2]); }
    for (let i = 0; i < 5; i++) sph('body', C.steelHi, [-0.158 + i * 0.079, 0.99, 0.195 * sz2 + 0.012], 0.0085, [1, 1, 0.6]);   // 허리 리벳
    // 허리띠와 장식 천(타바드), 허리 옆 천, 철판 스커트
    cyl('body', C.leatherDk, [0, 1.0, 0], 0.212 * w, 0.214 * w, 0.08, { sc: [1, 1, S.sz] });
    box('body', C.gold, [0, 1.0, 0.212 * w * S.sz + 0.012], 0.095, 0.075, 0.022);
    sph('body', C.steelHi, [0, 1.0, 0.212 * w * S.sz + 0.026], 0.018, [1, 1, 0.4]);
    box('body', 0xa83232, [0, 0.78, 0.2 * w * S.sz + 0.02], 0.26, 0.5, 0.02);
    box('body', C.gold, [0, 0.545, 0.2 * w * S.sz + 0.024], 0.27, 0.025, 0.012);
    for (const sx of [-1, 1]) bone('body', 0x7a1f1f, [sx * 0.07, 0.99, 0.2 * w * S.sz + 0.032], [sx * 0.07, 0.56, 0.2 * w * S.sz + 0.032], 0.006, 0.005);   // 타바드 주름
    sph('body', C.gold, [0, 0.82, 0.2 * w * S.sz + 0.03], 0.034, [1, 1, 0.3]);
    for (const sx of [-1, 1]) box('body', 0x8c2626, [sx * 0.12, 0.62, 0.2 * w * S.sz + 0.016], 0.12, 0.22, 0.014);
    for (let i = 0; i < 6; i++) box('body', C.steelDk, [-0.178 + i * 0.071, 0.935, 0.2 * w * S.sz - 0.005], 0.064, 0.09, 0.012);   // 철판 스커트
    // 붉은 망토 (뒤) + 주름
    box('body', 0x8c2626, [0, 0.92, -0.2 * S.sz - 0.05], 0.44, 0.96, 0.025, [0.07, 0, 0]);
    for (let i = -2; i <= 2; i++) box('body', 0x6e1c1c, [i * 0.08, 0.9, -0.2 * S.sz - 0.066], 0.012, 0.9, 0.012, [0.07, 0, 0]);
    box('body', C.gold, [0, 0.45, -0.2 * S.sz - 0.075], 0.45, 0.022, 0.012, [0.07, 0, 0]);
    part({ s: 'torus', a: { R: 0.15, r: 0.03 }, pos: [0, 1.4, -0.015], rot: [PI / 2, 0, 0], sc: [1, 0.85, 1], c: C.steelDk, g: 'upper' });
    for (const sx of [-1, 1]) {   // 어깨 보호구: 층층이 덮는 3겹 + 금 테두리 + 뿔 모양 돌기
      const p = [sx * SR[0], 1.36, 0];
      sph('upper', C.steel, p, 0.094, [1.12, 0.72, 1.06]);
      sph('upper', C.steelDk, add3(p, [sx * 0.018, -0.03, 0]), 0.088, [1.12, 0.5, 1.02]);
      sph('upper', C.steel, add3(p, [sx * 0.03, -0.062, 0]), 0.078, [1.1, 0.45, 1.0]);
      part({ s: 'torus', a: { R: 0.088, r: 0.0125 }, pos: [p[0], 1.345, 0], rot: [PI / 2, 0, 0], sc: [1.12, 1.06, 0.7], c: C.gold, g: 'upper' });
      cyl('upper', C.steelHi, [p[0] + sx * 0.02, 1.43, 0], 0, 0.026, 0.07, { rot: [0, 0, -sx * 0.5] });
    }
    // 오른팔: 대검을 땅에 짚음
    const SW = [0.33, 0.14], HRi = [SW[0], 1.12, SW[1]];
    arm('upper', SR, HRi, [0.7, -0.1, -0.7], S.tunic, C.steel, C.steelDk);
    for (const y of [1.24, 1.17]) tor('upper', C.steel, [SR[0] + 0.045 - (1.335 - y) * 0.2, y, 0.0], 0.06, 0.012, undefined, { rot: [PI / 2, 0, 0] });   // 팔 보호대 띠
    bone('upper', C.steel, [HRi[0] - 0.03, 1.2, HRi[2] - 0.01], [HRi[0] - 0.012, 1.145, HRi[2]], 0.056, 0.05);
    fist('upper', C.steelDk, HRi, SW[0], SW[1], 0.019, 1);
    // 대검 (칼끝이 땅에 닿음): 날 몸통 + 양쪽 날 선 + 가운데 등선 + 피홈 + 뾰족한 끝
    box('body', 0xaab2bc, [SW[0], 0.56, SW[1]], 0.078, 0.97, 0.012);
    for (const sx of [-1, 1]) box('body', C.steelHi, [SW[0] + sx * 0.0355, 0.56, SW[1]], 0.007, 0.97, 0.0135);
    box('body', C.steelDk, [SW[0], 0.58, SW[1] + 0.0066], 0.014, 0.82, 0.004);
    box('body', C.steelHi, [SW[0], 0.56, SW[1] - 0.0066], 0.006, 0.96, 0.004);
    cyl('body', C.steelHi, [SW[0], 0.036, SW[1]], 0.0, 0.0395, 0.08, { rot: [PI, 0, 0] });
    box('body', C.gold, [SW[0], 1.07, SW[1]], 0.3, 0.036, 0.052);
    for (const sx of [-1, 1]) { cyl('body', C.gold, [SW[0] + sx * 0.15, 1.085, SW[1]], 0, 0.026, 0.07, { rot: [0, 0, -sx * 0.4] }); sph('body', C.gold, [SW[0] + sx * 0.152, 1.065, SW[1]], 0.022); }
    sph('body', 0xd0283c, [SW[0], 1.07, SW[1] + 0.028], 0.016, [1, 1, 0.5]);
    cyl('body', C.leatherDk, [SW[0], 1.14, SW[1]], 0.019, 0.019, 0.15);
    for (let i = 0; i < 6; i++) tor('body', 0x2a1c12, [SW[0], 1.075 + i * 0.026, SW[1]], 0.0195, 0.0026, undefined, { rot: [PI / 2 + 0.3, 0, 0] });
    sph('body', C.gold, [SW[0], 1.232, SW[1]], 0.034);
    // 왼팔: 둥근 방패 (리벳·태양 문양·금 테두리)
    const HLi = [-0.285, 0.96, 0.1];
    arm('armL', SL, HLi, [-0.3, -0.1, -1], S.tunic, C.steel, C.steelDk);
    for (const y of [1.2, 1.12]) tor('armL', C.steel, [SL[0] - 0.045 + (1.335 - y) * 0.1, y, 0.0], 0.06, 0.012, undefined, { rot: [PI / 2, 0, 0] });
    sph('armL', C.steelDk, [HLi[0], HLi[1], HLi[2]], 0.046, [1, 1.1, 1]);
    cyl('armL', 0x6b4a2c, [-0.335, 0.98, 0.07], 0.215, 0.215, 0.034, { rot: [0, 0, PI / 2] });
    cyl('armL', 0xa83232, [-0.352, 0.98, 0.07], 0.19, 0.19, 0.01, { rot: [0, 0, PI / 2] });
    part({ s: 'torus', a: { R: 0.215, r: 0.018 }, pos: [-0.355, 0.98, 0.07], rot: [0, PI / 2, 0], c: C.steel, g: 'armL' });
    part({ s: 'torus', a: { R: 0.14, r: 0.009 }, pos: [-0.358, 0.98, 0.07], rot: [0, PI / 2, 0], c: C.gold, g: 'armL' });
    sph('armL', C.gold, [-0.366, 0.98, 0.07], 0.052, [0.4, 1, 1]);
    for (let i = 0; i < 8; i++) { const a = i * PI / 4; box('armL', C.gold, [-0.36, 0.98 + Math.sin(a) * 0.1, 0.07 + Math.cos(a) * 0.1], 0.006, 0.05, 0.012, [a + PI / 2, 0, 0]); }   // 태양 광선
    for (let i = 0; i < 10; i++) { const a = i * PI / 5; sph('armL', C.steelHi, [-0.358, 0.98 + Math.sin(a) * 0.185, 0.07 + Math.cos(a) * 0.185], 0.0125, [0.5, 1, 1]); }
    // 다리 보호구
    for (const sx of [-1, 1]) {
      const x = sx * 0.105;
      cyl('body', C.steel, [x, 0.4, 0.012], 0.074, 0.066, 0.2);
      sph('body', C.steelDk, [x, 0.5, 0.06], 0.047, [1, 0.8, 0.6]);
      sph('body', C.steelHi, [x, 0.4, 0.07], 0.022, [0.8, 2.4, 0.4]);
      cyl('body', C.steelDk, [x, 0.74, 0.0], 0.094, 0.09, 0.07);
      tor('body', C.gold, [x, 0.3, 0.0], 0.073, 0.005, undefined, { rot: [PI / 2, 0, 0] });
    }
  }

  // =================================================================
  if (kind === 'archer') {
    cap(S.hair, 0.84);
    part({ s: 'sphere', a: { r: 0.123, phiStart: PI / 2 + 0.9, phiLen: 2 * PI - 1.8, thetaStart: 0.5, thetaLen: 1.4 }, pos: [0, 1.607, 0.026], sc: [1, 1.12, 1.04], c: S.hair, g: 'head', dbl: true });
    for (const sx of [-1, 1]) { cyl('head', S.hair, [sx * 0.05, 1.655, 0.12], 0.0, 0.03, 0.11, { rot: [-0.9, 0, sx * 0.45] }); cyl('head', mix(S.hair, 0xffffff, 0.15), [sx * 0.085, 1.62, 0.1], 0.0, 0.016, 0.1, { rot: [-0.1, 0, sx * 0.1] }); }
    strands(S.hair, mix(S.hair, 0xffffff, 0.14), 8, 2.1, 4.2, 1.7, 1.46, 0.125, 0.011, 0.01);
    sph('head', 0xa6c08a, [0, 1.575, -0.1], 0.026, [1, 1, 0.8]);                     // 머리끈
    cyl('head', S.hair, [0, 1.52, -0.14], 0.016, 0.034, 0.17, { rot: [0.35, 0, 0] });
    sph('head', S.hair, [0, 1.44, -0.165], 0.036, [0.9, 1.5, 0.8]);
    for (let i = -2; i <= 2; i++) bone('head', i % 2 ? S.hair : mix(S.hair, 0xffffff, 0.14), [i * 0.008, 1.5, -0.15], [i * 0.016, 1.37, -0.17], 0.013, 0.004);   // 포니테일 가닥
    // 두건
    part({ s: 'sphere', a: { r: 0.14, phiStart: PI / 2 + 0.85, phiLen: 2 * PI - 1.7, thetaStart: 0.15, thetaLen: 1.95 }, pos: [0, 1.6, 0.02], sc: [1.0, 1.12, 1.08], c: 0x35552e, g: 'head', dbl: true });
    cyl('head', 0x35552e, [0, 1.76, -0.1], 0.0, 0.05, 0.2, { rot: [-1.1, 0, 0] });
    part({ s: 'torus', a: { R: 0.112, r: 0.012, arc: PI * 1.25 }, pos: [0, 1.665, 0.07], rot: [0, 0, PI * 0.38], c: 0xd6c27a, g: 'head' });
    for (let i = 0; i < 5; i++) bone('head', 0x2a4425, [-0.1 + i * 0.05, 1.7 + Math.sin(i * 0.6) * 0.02, 0.0], [-0.11 + i * 0.055, 1.62, -0.02], 0.006, 0.003);   // 두건 주름
    box('head', 0xf3efe6, [0.105, 1.69, -0.02], 0.012, 0.15, 0.03, [0.2, 0, 0.4]);
    box('head', 0xc8403a, [0.11, 1.72, -0.035], 0.01, 0.07, 0.026, [0.2, 0, 0.4]);
    box('head', 0x8a8a80, [0.105, 1.69, -0.02], 0.002, 0.15, 0.03, [0.2, 0, 0.4]);
    part({ s: 'sphere', a: { r: 0.21, thetaStart: 0.9, thetaLen: 1.0 }, pos: [0, 1.28, -0.012], sc: [1.05, 0.95, 0.88], c: 0x35552e, g: 'upper', dbl: true });
    part({ s: 'torus', a: { R: 0.14, r: 0.03 }, pos: [0, 1.4, -0.012], rot: [PI / 2, 0, 0], sc: [1, 0.85, 1], c: 0x2a4425, g: 'upper' });
    box('body', 0x35552e, [0, 0.95, -0.2 * S.sz - 0.06], 0.4, 0.85, 0.022, [0.12, 0, 0]);
    for (let i = -2; i <= 2; i++) box('body', 0x28421f, [i * 0.07, 0.93, -0.2 * S.sz - 0.074], 0.012, 0.8, 0.012, [0.12, 0, 0]);
    for (let i = 0; i < 6; i++) cyl('body', 0x35552e, [-0.17 + i * 0.068, 0.5, -0.2 * S.sz - 0.13], 0, 0.034, 0.08, { rot: [PI + 0.12, 0, (i - 2.5) * 0.06] });   // 망토 끝 톱니
    const VP = [[0.001, 0.82], [0.186, 0.82], [0.185, 0.92], [0.175, 1.05], [0.19, 1.2], [0.2, 1.31], [0.17, 1.38], [0.001, 1.39]].map(([r, y]) => [r * 1.02 * w, y]);
    part({ s: 'lathe', a: { pts: VP }, pos: [0, 0, 0], sc: [1, 1, S.sz + 0.02], c: C.leather, g: 'body', dbl: true });
    for (const sx of [-1, 1]) for (let i = 0; i < 5; i++) sph('body', C.gold, [sx * (0.03 + i * 0.002), 1.28 - i * 0.07, 0.19 * w * (S.sz + 0.02) + 0.008], 0.0085, [1, 1, 0.5]);   // 조끼 단추(양쪽 줄)
    bone('body', C.leatherDk, [0, 1.37, 0.17 * (S.sz + 0.02) + 0.01], [0, 0.84, 0.186 * w * (S.sz + 0.02) + 0.004], 0.005, 0.005);   // 조끼 앞트임 선
    cyl('body', C.leatherDk, [0, 1.0, 0], 0.18 * w, 0.182 * w, 0.07, { sc: [1, 1, S.sz + 0.02] });
    box('body', C.gold, [0, 1.0, 0.182 * w * (S.sz + 0.02) + 0.01], 0.06, 0.05, 0.016);
    for (const sx of [-1, 1]) { box('body', C.leather, [sx * 0.19, 0.94, 0.08], 0.075, 0.09, 0.05); box('body', C.leatherDk, [sx * 0.19, 0.985, 0.08], 0.08, 0.025, 0.054); sph('body', C.gold, [sx * 0.19, 0.975, 0.108], 0.007); }
    bone('upper', C.leatherDk, [0.17, 1.33, 0.07], [-0.17, 1.02, 0.07], 0.015, 0.015);
    box('upper', C.gold, [0.0, 1.175, 0.095], 0.03, 0.03, 0.01, [0, 0, -0.7]);
    // 화살통 + 화살 + 깃
    const Q0 = [-0.07, 1.15, -0.2 * S.sz - 0.075], Q1 = [0.0, 1.47, -0.225];
    bone('body', 0x5a3b22, Q0, Q1, 0.055, 0.062);
    for (const t of [0.25, 0.6]) { const q = add3(Q0, mul3(v3(Q1, Q0), t)); part({ s: 'torus', a: { R: 0.06, r: 0.008 }, pos: q, quat: quatUp(v3(Q1, Q0)), c: C.gold, g: 'body' }); }
    part({ s: 'torus', a: { R: 0.06, r: 0.01 }, pos: Q1, quat: quatUp(v3(Q1, Q0)), c: C.gold, g: 'body' });
    for (let i = 0; i < 6; i++) {
      const base = add3(Q1, [(i - 2.5) * 0.014, 0.0, 0.012 * (i % 2)]), top = add3(base, [(i - 2.5) * 0.012, 0.2, -0.02 * (i % 3)]);
      bone('body', 0xc9b48a, base, top, 0.006, 0.006);
      box('body', i % 2 ? 0xf3efe6 : 0xc8403a, add3(top, [0, -0.02, 0]), 0.034, 0.075, 0.004, [0, 0.4 + i, 0]);
      box('body', i % 2 ? 0xc8403a : 0xf3efe6, add3(top, [0, -0.07, 0]), 0.034, 0.05, 0.004, [0, 0.4 + i, 0]);
    }
    // 오른손: 허리에 얹음 (손가락이 펴진 손) + 팔 보호대
    const HRi = [0.27, 0.97, 0.07];
    arm('upper', SR, HRi, [0.9, 0.0, -0.6], S.tunic, C.leather, 0x6b4a2c);
    openHand('upper', 0x6b4a2c, HRi, 1);
    for (const y of [1.2, 1.12, 1.04]) tor('upper', C.leather, [SR[0] + 0.03 + (1.335 - y) * 0.24, y, 0.0], 0.058, 0.006, undefined, { rot: [PI / 2, 0, 0] });
    // 왼손: 장궁(활 디자인)을 쥠. 활의 배는 앞(+z), 줄은 몸 쪽
    const GRIP = [-0.3, 1.0, 0.12];
    arm('armL', SL, GRIP, [-0.5, -0.2, -0.9], S.tunic, C.leather, 0x6b4a2c);
    placeDesign(P, bowParts(), { pos: [GRIP[0], GRIP[1], GRIP[2] - 0.03], k: 0.95, g: 'armL' });
    fist('armL', 0x6b4a2c, GRIP, GRIP[0], GRIP[2] - 0.03, 0.0295 * 0.95, -1);
    for (const y of [1.2, 1.12, 1.04]) tor('armL', C.leather, [SL[0] - 0.03 - (1.335 - y) * 0.2, y, 0.0], 0.058, 0.006, undefined, { rot: [PI / 2, 0, 0] });
    for (const sx of [-1, 1]) {   // 가죽 각반
      const x = sx * 0.105;
      cyl('body', C.leather, [x, 0.42, 0.012], 0.073, 0.066, 0.2);
      for (const y of [0.35, 0.42, 0.49]) cyl('body', C.leatherDk, [x, y, 0.012], 0.076, 0.076, 0.012);
      for (const y of [0.37, 0.45]) sph('body', C.gold, [x, y, 0.074], 0.0075, [1, 1, 0.5]);
    }
  }

  // =================================================================
  if (kind === 'mage') {
    cap(S.hair, 0.84);
    part({ s: 'sphere', a: { r: 0.123, phiStart: PI / 2 + 0.8, phiLen: 2 * PI - 1.6, thetaStart: 0.5, thetaLen: 1.5 }, pos: [0, 1.607, 0.026], sc: [1, 1.12, 1.04], c: S.hair, g: 'head', dbl: true });
    sph('head', S.hair, [0, 1.5, -0.105], 0.1, [1.15, 2.2, 0.62]);
    sph('head', S.hair, [0, 1.36, -0.12], 0.08, [1.1, 2.0, 0.6]);
    sph('head', 0xbdb2dd, [0, 1.25, -0.125], 0.056, [1.0, 1.7, 0.55]);
    for (let i = 0; i < 9; i++) bone('head', i % 2 ? 0xe6e0f5 : 0xbdb2dd, [(i - 4) * 0.022, 1.6, -0.1], [(i - 4) * 0.028, 1.2 - (i % 3) * 0.03, -0.14], 0.012, 0.004);   // 긴 머리카락 가닥
    strands(S.hair, 0xe6e0f5, 7, 2.2, 4.1, 1.7, 1.45, 0.128, 0.011);
    for (const sx of [-1, 1]) {
      cyl('head', S.hair, [sx * 0.104, 1.52, 0.05], 0.012, 0.022, 0.2, { rot: [0.0, 0, sx * -0.04] });
      cyl('head', 0xe6e0f5, [sx * 0.11, 1.5, 0.056], 0.006, 0.012, 0.18, { rot: [0.0, 0, sx * -0.05] });
      sph('head', S.hair, [sx * 0.105, 1.415, 0.05], 0.022, [0.8, 1.4, 0.8]);
    }
    sph('head', S.hair, [0, 1.683, 0.104], 0.05, [1.3, 0.55, 0.5], { rot: [0.3, 0, 0] });
    // 모자
    cyl('head', 0x2f1f55, [0, 1.705, 0.02], 0.215, 0.215, 0.014, { rot: [0.1, 0, 0] });
    part({ s: 'torus', a: { R: 0.214, r: 0.0075 }, pos: [0, 1.705, 0.02], rot: [PI / 2 + 0.1, 0, 0], c: C.gold, g: 'head' });
    cyl('head', 0x3a2766, [0, 1.718, 0.015], 0.125, 0.145, 0.03);
    cyl('head', 0x4a2f80, [0, 1.84, 0.0], 0.04, 0.115, 0.24, { rot: [-0.12, 0, 0] });
    cyl('head', 0x4a2f80, [0, 1.98, -0.04], 0.0, 0.045, 0.2, { rot: [-0.45, 0, 0] });
    for (let i = 0; i < 4; i++) bone('head', 0x3a2766, [Math.sin(i * 1.6) * 0.08, 1.74, Math.cos(i * 1.6) * 0.09 + 0.01], [Math.sin(i * 1.6) * 0.03, 1.94, Math.cos(i * 1.6) * 0.03 - 0.03], 0.006, 0.003);   // 모자 주름
    cyl('head', C.gold, [0, 1.73, 0.015], 0.133, 0.136, 0.022);
    box('head', C.gold, [0, 1.73, 0.15], 0.044, 0.038, 0.012);
    sph('head', 0x9fe8ff, [0, 1.73, 0.158], 0.011, [1, 1, 0.5], { glow: true });
    for (const [x, y, z, r] of [[0.03, 1.87, 0.1, 0.017], [-0.04, 1.82, 0.09, 0.012], [0.0, 1.93, 0.04, 0.011]]) sph('head', C.gold, [x, y, z], r, [1, 1, 0.5], { glow: true });
    // 로브 장식
    cyl('body', C.gold, [0, 0.03, 0], 0.371, 0.372, 0.05, { open: true, sc: [1, 1, S.sz] });
    cyl('body', 0x2f1f55, [0, 0.2, 0], 0.325, 0.33, 0.014, { open: true, sc: [1, 1, S.sz] });
    folds('body', mix(S.tunic, 0x000000, 0.3), 0.05, 0.92, 15, -1.45, 1.45, 0.0105);
    folds('body', mix(S.tunic, 0xffffff, 0.12), 0.07, 0.8, 8, -1.3, 1.3, 0.006);
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * PI - PI / 2 + 0.1, y = 0.1 + (i % 4) * 0.12, r = prR(y) * S.sz;
      sph('body', C.gold, [Math.sin(a) * prR(y) * 0.97, y, Math.cos(a) * r + 0.006], 0.0125, [1, 1, 0.5], { glow: true });
    }
    cyl('body', 0xcfd3e6, [0, 1.02, 0], 0.172, 0.174, 0.06, { sc: [1, 1, S.sz] });
    tor('body', C.gold, [0, 1.02, 0.172 * S.sz + 0.012], 0.032, 0.008, PI * 1.6, { rot: [0, 0, PI * 0.7] });
    for (const sx of [-1, 1]) sph('body', 0x9fe8ff, [sx * 0.085, 1.02, 0.172 * S.sz + 0.012], 0.01, [1, 1, 0.6], { glow: true });
    box('body', 0x2f1f55, [0, 0.62, 0.2 * S.sz + 0.02], 0.12, 0.74, 0.012);
    box('body', C.gold, [0, 0.25, 0.2 * S.sz + 0.024], 0.125, 0.018, 0.01);
    for (let i = 0; i < 3; i++) sph('body', C.gold, [0, 0.8 - i * 0.2, 0.2 * S.sz + 0.03], 0.0125, [1, 1, 0.5], { glow: true });
    part({ s: 'sphere', a: { r: 0.215, thetaStart: 0.85, thetaLen: 0.95 }, pos: [0, 1.29, -0.008], sc: [1.05, 0.9, 0.86], c: 0x3a2766, g: 'upper', dbl: true });
    tor('upper', C.gold, [0, 1.395, -0.012], 0.15, 0.012, undefined, { rot: [PI / 2, 0, 0], sc: [1, 0.85, 1] });
    for (const sx of [-1, 1]) { sph('upper', C.gold, [sx * 0.15, 1.36, 0.06], 0.016, [1, 1, 0.6]); sph('upper', 0x9fe8ff, [sx * 0.15, 1.36, 0.072], 0.0085, [1, 1, 0.5], { glow: true }); }
    box('body', 0x3a2766, [0, 0.8, -0.2 * S.sz - 0.05], 0.4, 1.2, 0.02, [0.05, 0, 0]);
    for (let i = -2; i <= 2; i++) box('body', 0x2c1c52, [i * 0.07, 0.78, -0.2 * S.sz - 0.063], 0.012, 1.1, 0.012, [0.05, 0, 0]);
    // 오른손: 별빛 수정 지팡이 (땅에 짚음)
    const ST = [0.34, 0.12], HRi = [ST[0], 1.08, ST[1]];
    const er = arm('upper', SR, HRi, [0.9, -0.2, -0.6], S.tunic, C.gold, S.skin);
    const bell = (g, E0, W0) => {   // 넓게 퍼진 소매
      const a = W0, b = add3(E0, [0, -0.02, 0]);
      part({ s: 'cyl', a: { rt: 0.062, rb: 0.115, h: len3(v3(b, a)) }, pos: mul3(add3(a, b), 0.5), quat: quatUp(v3(b, a)), c: S.tunic, g });
      part({ s: 'cyl', a: { rt: 0.118, rb: 0.118, h: 0.016 }, pos: add3(a, mul3(nrm3(v3(b, a)), 0.003)), quat: quatUp(v3(b, a)), c: C.gold, g });
      part({ s: 'cyl', a: { rt: 0.112, rb: 0.112, h: 0.01 }, pos: add3(a, mul3(nrm3(v3(b, a)), 0.032)), quat: quatUp(v3(b, a)), c: 0x2f1f55, g });
    };
    bell('upper', er.E, er.W);
    placeDesign(P, staffParts(0.42), { pos: [ST[0], HRi[1], ST[1]], k: 1.0, g: 'body' });
    fist('upper', S.skin, HRi, ST[0], ST[1], 0.0315, 1);
    // 왼손: 손바닥 위에 마법 구슬이 떠 있음
    const HLi = [-0.255, 1.06, 0.21];
    const el = arm('armL', SL, HLi, [-0.2, -0.3, -1], S.tunic, C.gold, S.skin);
    bell('armL', el.E, el.W);
    sph('armL', S.skin, HLi, 0.043, [1, 0.7, 1.15]);
    for (const fx of [-0.021, -0.007, 0.007, 0.021]) { bone('armL', S.skin, [HLi[0] + fx, HLi[1] + 0.004, HLi[2] + 0.03], [HLi[0] + fx * 1.15, HLi[1] + 0.016, HLi[2] + 0.075], 0.0108, 0.0092); bone('armL', S.skin, [HLi[0] + fx * 1.15, HLi[1] + 0.016, HLi[2] + 0.075], [HLi[0] + fx * 1.3, HLi[1] + 0.034, HLi[2] + 0.1], 0.0092, 0.0075); }
    bone('armL', S.skin, [HLi[0] + 0.034, HLi[1] - 0.004, HLi[2] + 0.01], [HLi[0] + 0.06, HLi[1] + 0.022, HLi[2] + 0.05], 0.014, 0.01);
    const OB = [HLi[0], HLi[1] + 0.15, HLi[2] + 0.06];
    sph('armL', 0xb58cff, OB, 0.058, [1, 1, 1], { glow: true });
    sph('armL', 0xffffff, OB, 0.03, [1, 1, 1], { glow: true });
    tor('armL', 0xe3cdff, OB, 0.088, 0.0045, undefined, { rot: [PI / 2.4, 0.3, 0], glow: true });
    tor('armL', 0xe3cdff, OB, 0.105, 0.003, undefined, { rot: [PI / 2.4, -0.5, 0.4], glow: true });
    for (let i = 0; i < 3; i++) { const a = i * 2.1; sph('armL', 0xd9c2ff, [OB[0] + Math.cos(a) * 0.1, OB[1] + Math.sin(a * 1.7) * 0.03, OB[2] + Math.sin(a) * 0.1], 0.0095, [1, 1, 1], { glow: true }); }
  }

  // =================================================================
  if (kind === 'rogue') {
    cap(S.hair, 0.88);
    part({ s: 'sphere', a: { r: 0.123, phiStart: PI / 2 + 0.85, phiLen: 2 * PI - 1.7, thetaStart: 0.5, thetaLen: 1.3 }, pos: [0, 1.607, 0.026], sc: [1, 1.12, 1.04], c: S.hair, g: 'head', dbl: true });
    for (let i = -3; i <= 3; i++) cyl('head', i % 2 ? S.hair : mix(S.hair, 0xffffff, 0.1), [i * 0.032, 1.705, 0.07 - Math.abs(i) * 0.01], 0, 0.02, 0.09, { rot: [0.9 - Math.abs(i) * 0.05, 0, -i * 0.2] });
    for (let i = 0; i < 5; i++) cyl('head', S.hair, [(i - 2) * 0.045, 1.68, -0.08], 0, 0.024, 0.13, { rot: [-1.0, 0, (i - 2) * 0.32] });
    strands(S.hair, mix(S.hair, 0xffffff, 0.12), 8, 1.4, 4.9, 1.7, 1.5, 0.122, 0.011, 0.012);
    box('head', S.hair, [0.053, 1.576, faceZ(0.053, 1.576) + 0.003], 0.004, 0.05, 0.004, [0, 0, 0.12]);
    box('head', mix(S.skin, 0xffffff, 0.35), [0.053, 1.576, faceZ(0.053, 1.576) + 0.0035], 0.0026, 0.046, 0.003, [0, 0, 0.12]);   // 눈 밑 흉터(흰 선)
    part({ s: 'sphere', a: { r: 0.118, thetaStart: 1.72, thetaLen: 0.72 }, pos: [0, 1.6, 0.04], sc: [HSX, HSY, 1.02], c: 0x8e1f2f, g: 'head', dbl: true });
    box('head', 0x8e1f2f, [0, 1.566, faceZ(0, 1.566) + 0.004], 0.1, 0.03, 0.012, [0.35, 0, 0]);
    for (const sx of [-1, 1]) bone('head', 0x6e1522, [sx * 0.02, 1.57, faceZ(sx * 0.02, 1.57) + 0.012], [sx * 0.05, 1.525, faceZ(sx * 0.05, 1.525) + 0.006], 0.003, 0.003);   // 복면 주름
    box('head', 0x6e1522, [0, 1.532, faceZ(0, 1.532) + 0.012], 0.006, 0.05, 0.004);
    sph('upper', 0x1c1a22, [0, 1.435, -0.095], 0.1, [1.3, 0.9, 0.8]);
    part({ s: 'sphere', a: { r: 0.21, thetaStart: 0.85, thetaLen: 1.0 }, pos: [0, 1.28, -0.008], sc: [1.0, 0.95, 0.88], c: 0x1c1a22, g: 'upper', dbl: true });
    box('upper', 0x8e1f2f, [-0.1, 1.28, 0.17], 0.07, 0.3, 0.016, [0.1, 0, -0.1]);
    box('upper', 0x6e1522, [-0.1, 1.12, 0.185], 0.07, 0.04, 0.018, [0.1, 0, -0.1]);
    for (let i = 0; i < 3; i++) cyl('upper', 0x8e1f2f, [-0.1 + (i - 1) * 0.022, 1.09, 0.19], 0, 0.014, 0.05, { rot: [PI, 0, (i - 1) * 0.1] });   // 목도리 술
    box('body', 0x1c1a22, [0, 0.88, -0.2 * S.sz - 0.05], 0.38, 1.0, 0.02, [0.1, 0, 0]);
    for (let i = -2; i <= 2; i++) box('body', 0x131217, [i * 0.07, 0.86, -0.2 * S.sz - 0.063], 0.012, 0.92, 0.012, [0.1, 0, 0]);
    for (let i = 0; i < 7; i++) cyl('body', 0x1c1a22, [-0.165 + i * 0.055, 0.36, -0.2 * S.sz - 0.12], 0, 0.03 + (i % 2) * 0.012, 0.1 + (i % 3) * 0.03, { rot: [PI + 0.1, 0, (i - 3) * 0.05] });   // 해진 망토 끝
    part({ s: 'torus', a: { R: 0.15, r: 0.034 }, pos: [0, 1.395, -0.012], rot: [PI / 2, 0, 0], sc: [1, 0.85, 1], c: 0x8e1f2f, g: 'upper' });
    const AP = [[0.001, 0.82], [0.186, 0.82], [0.185, 0.92], [0.175, 1.05], [0.19, 1.2], [0.2, 1.31], [0.17, 1.38], [0.001, 1.39]].map(([r, y]) => [r * 1.02 * w, y]);
    part({ s: 'lathe', a: { pts: AP }, pos: [0, 0, 0], sc: [1, 1, S.sz + 0.02], c: 0x3b3640, g: 'body', dbl: true });
    folds('body', 0x2a2630, 0.84, 1.3, 7, -1.2, 1.2, 0.006, S.sz + 0.02);
    for (const sg of [-1, 1]) { bone('upper', C.leatherDk, [sg * 0.17, 1.34, 0.083], [-sg * 0.17, 0.98, 0.083], 0.016, 0.016); for (let i = 0; i < 4; i++) sph('upper', C.steelDk, [sg * (0.12 - i * 0.07), 1.29 - i * 0.09, 0.098], 0.0065, [1, 1, 0.5]); }   // 가죽끈 리벳
    cyl('body', 0x3a281c, [0, 0.98, 0], 0.185 * w, 0.19 * w, 0.09, { sc: [1, 1, S.sz + 0.02] });
    box('body', C.steelDk, [0, 0.98, 0.19 * w * (S.sz + 0.02) + 0.012], 0.07, 0.05, 0.016);
    for (const sx of [-1, 1]) {
      box('body', C.leatherDk, [sx * 0.2, 0.9, 0.04], 0.07, 0.11, 0.06);
      box('body', 0x2b1d14, [sx * 0.2, 0.96, 0.04], 0.074, 0.03, 0.064);
      sph('body', C.steelDk, [sx * 0.2, 0.955, 0.073], 0.007);
    }
    box('body', C.leatherDk, [0.0, 0.93, -0.2 * S.sz - 0.02], 0.18, 0.1, 0.05);
    for (let i = 0; i < 4; i++) {   // 투척 단검 띠
      const t = i / 3, p = [0.14 - t * 0.28, 1.31 - t * 0.28, 0.083 + 0.015];
      box('upper', C.steelHi, [p[0], p[1] + 0.025, p[2] + 0.008], 0.012, 0.05, 0.006, [0, 0, 0.78]);
      box('upper', 0x2b1d14, [p[0] - 0.012, p[1] - 0.012, p[2] + 0.006], 0.014, 0.034, 0.012, [0, 0, 0.78]);
      sph('upper', C.gold, [p[0] - 0.02, p[1] - 0.026, p[2] + 0.008], 0.0065);
    }
    for (const sg of [-1, 1]) box('body', C.steelHi, [0, 0.98, -0.2 * S.sz - 0.075], 0.04, 0.46, 0.012, [0, 0, sg * 0.9]);   // 등에 교차한 단검 두 자루
    for (const sg of [-1, 1]) { box('body', 0x2b1d14, [sg * 0.17, 0.98 + 0.17, -0.2 * S.sz - 0.085], 0.032, 0.1, 0.02, [0, 0, sg * 0.9]); sph('body', C.gold, [sg * 0.205, 0.98 + 0.215, -0.2 * S.sz - 0.085], 0.014); }
    // 양손: 그림자 송곳니 단검을 거꾸로(칼날이 아래로) 쥠
    const HRi = [0.27, 0.99, 0.13];
    arm('upper', SR, HRi, [0.9, 0.0, -0.5], S.tunic, C.leatherDk, 0x3a281c);
    placeDesign(P, daggerParts(), { pos: HRi, quat: qAxis([1, 0, 0], PI - 0.25), k: 1.15, g: 'upper' });
    fist('upper', 0x3a281c, HRi, HRi[0], HRi[2], 0.0178 * 1.15, 1);
    const HLi = [-0.27, 0.99, 0.13];
    arm('armL', SL, HLi, [-0.9, 0.0, -0.5], S.tunic, C.leatherDk, 0x3a281c);
    placeDesign(P, daggerParts(), { pos: HLi, quat: qMul(qAxis([1, 0, 0], PI - 0.25), qAxis([0, 1, 0], PI)), k: 1.15, g: 'armL' });
    fist('armL', 0x3a281c, HLi, HLi[0], HLi[2], 0.0178 * 1.15, -1);
    for (const sx of [-1, 1]) {
      const x = sx * 0.105;
      cyl('body', 0x2b1d14, [x, 0.4, 0.012], 0.073, 0.066, 0.22);
      for (const y of [0.32, 0.4, 0.48]) cyl('body', 0x4a3a30, [x, y, 0.012], 0.076, 0.076, 0.012);
      box('body', C.steelDk, [x, 0.44, 0.078], 0.03, 0.012, 0.01);
    }
  }
  return P;
}
