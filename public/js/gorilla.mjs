// 고릴라 (화면에 그리는 부분): 저폴리 모델(털 뭉치·얼굴·손가락까지) + 모션(대기·네 발 걷기·달리기·드러밍·내려치기·피격·쓰러짐) + 서버 상태 따라가기
//
// - 모델은 전부 코드로 만들어요 (이미지·glTF 파일 없음). 몸 부위(뼈대)마다 지오메트리를 하나로 합쳐서 한 마리가 메시 16개예요.
//   멀리 있을 때는 같은 뼈대에 털 뭉치를 뺀 가벼운 지오메트리로 바꿔서 그려요 (13마리가 있어도 가볍게).
// - 팔은 3차원 IK(관절 두 개짜리 계산, 팔꿈치 방향까지)로 움직여요: 걸을 때 주먹이 땅을 짚고, 드러밍 땐 주먹이 가슴을 번갈아 쳐요.
// - 위치·추적·공격·체력은 서버(server.js + gorilla-ai.mjs)가 정하고, 여기서는 서버가 보낸 목록을 부드럽게 따라가며 그려요.
// - 크기·체력·속도 같은 설정값은 gorilla-ai.mjs 맨 위 GORILLA 에 있어요. (키는 GORILLA.HEIGHT_MUL)

import * as THREE from 'three';

// 기본 설정값: gorilla-ai.mjs 가 있으면 그 값으로 덮어써요. (그 파일이나 거기서 불러오는 파일에 문제가 있어도 고릴라는 이 값으로 보이게)
const GORILLA = { STAND_H: 3.6, HP: 938, ATTACK_WINDUP: 0.5, DEATH_FALL: 1.3 };
try { Object.assign(GORILLA, (await import('./gorilla-ai.mjs')).GORILLA); }
catch (err) { console.warn('gorilla-ai.mjs 를 못 불러와서 기본 설정으로 그립니다:', err); }

// ================= 해시 / 난수 (같은 입력이면 항상 같은 값) =================
function h32(a, b = 0, c = 0) {
  let h = Math.imul(a | 0, 374761393) ^ Math.imul(b | 0, 668265263) ^ Math.imul(c | 0, 2246822519);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}
const TAU = Math.PI * 2;
const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
const sm01 = (x) => { x = clamp(x, 0, 1); return x * x * (3 - 2 * x); };
const lerp = (a, b, t) => a + (b - a) * t;

// ================= 벡터 · 쿼터니언 (THREE 를 쓰지 않는 순수 계산) =================
const vAdd = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const vSub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const vMul = (a, k) => [a[0] * k, a[1] * k, a[2] * k];
const vDot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const vCross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const vLen = (a) => Math.hypot(a[0], a[1], a[2]);
const vNorm = (a) => { const l = vLen(a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
const vLerp = (a, b, t) => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];
const qMul = (a, b) => [
  a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1],
  a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0],
  a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3],
  a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2]];
const qConj = (q) => [-q[0], -q[1], -q[2], q[3]];
const qAxis = (ax, ang) => { const s = Math.sin(ang / 2); return [ax[0] * s, ax[1] * s, ax[2] * s, Math.cos(ang / 2)]; };
const qRot = (q, v) => {
  const x = q[0], y = q[1], z = q[2], w = q[3];
  const tx = 2 * (y * v[2] - z * v[1]), ty = 2 * (z * v[0] - x * v[2]), tz = 2 * (x * v[1] - y * v[0]);
  return [v[0] + w * tx + (y * tz - z * ty), v[1] + w * ty + (z * tx - x * tz), v[2] + w * tz + (x * ty - y * tx)];
};
const qFromTo = (a, b) => {   // 단위벡터 a 를 b 로 돌리는 가장 짧은 회전
  const d = vDot(a, b);
  if (d < -0.999999) { const ax = vNorm(vCross(a, Math.abs(a[0]) < 0.9 ? [1, 0, 0] : [0, 0, 1])); return [ax[0], ax[1], ax[2], 0]; }
  const c = vCross(a, b), l = Math.hypot(c[0], c[1], c[2], 1 + d);
  return [c[0] / l, c[1] / l, c[2] / l, (1 + d) / l];
};
const DOWN = [0, -1, 0];

// ================= 뼈대 치수 (모델 좌표: 발바닥 중앙이 (0,0,0), 앞쪽 +z, 위쪽 +y, 왼쪽 +x) =================
// 두 발로 서면 키 약 3.45 → GORILLA.STAND_H(사람의 1.5배 = 3.6m)에 맞게 통째로 키워요.
const MODEL_H = 3.45;
const HIP_Y = 1.30;          // 골반(몸통이 도는 곳) 높이 (서 있을 때)
const TORSO_L = 1.25;        // 골반 ~ 어깨 높이 차
const SH_X = 0.80;           // 어깨 x
const A1 = 1.0, A2 = 0.85;   // 윗팔 · 아랫팔 길이
const FIST = 0.27;           // 손목 ~ 주먹 바닥
const LEG_X = 0.40, HIP_Z = -0.05;
const L1 = 0.58, L2 = 0.60;  // 허벅지 · 종아리 길이
const ANK = 0.12;            // 발목 높이

// 다리: 앞뒤(옆에서 본) 평면 IK. 각도 φ = 아래쪽 벡터를 x축으로 φ 만큼 돌린 방향 (φ>0 이면 아래-뒤쪽)
function ik2(l1, l2, dy, dz, kneeFwd, out) {
  const D = Math.hypot(dy, dz);
  const Dc = clamp(D, Math.abs(l1 - l2) + 0.003, l1 + l2 - 0.003);
  const ph = Math.atan2(-dz, -dy);
  const a = Math.acos(clamp((l1 * l1 + Dc * Dc - l2 * l2) / (2 * l1 * Dc), -1, 1));
  const b = Math.acos(clamp((l2 * l2 + Dc * Dc - l1 * l1) / (2 * l2 * Dc), -1, 1));
  if (kneeFwd) { out[0] = ph - a; out[1] = ph + b; } else { out[0] = ph + a; out[1] = ph - b; }
  return out;
}
// 팔: 3차원 IK. 어깨 S 에서 손목 T 까지, 팔꿈치는 pole 방향으로 굽혀요. 방향벡터(윗팔 u, 아랫팔 f)와 팔꿈치 위치 E 를 돌려줘요
function ik3(S, T, l1, l2, pole) {
  const d = vSub(T, S), D = vLen(d);
  const Dc = clamp(D, Math.abs(l1 - l2) + 0.01, l1 + l2 - 0.005);
  const dir = D > 1e-6 ? vMul(d, 1 / D) : [0, -1, 0];
  const Tc = vAdd(S, vMul(dir, Dc));
  const a = (l1 * l1 + Dc * Dc - l2 * l2) / (2 * Dc);
  const h = Math.sqrt(Math.max(0, l1 * l1 - a * a));
  let perp = vSub(pole, vMul(dir, vDot(pole, dir)));
  if (vLen(perp) < 1e-4) perp = vCross(dir, [1, 0, 0]);
  perp = vNorm(perp);
  const E = vAdd(vAdd(S, vMul(dir, a)), vMul(perp, h));
  return { E, Tc, u: vNorm(vSub(E, S)), f: vNorm(vSub(Tc, E)) };
}
const TH_Q = 0.85, TH_U = 0.08;   // 네 발일 때 · 일어섰을 때 몸통이 앞으로 기운 각도
const H_Q = 1.12, H_U = 1.26;     // 골반 높이
const WALK_OFF = [0.0, 0.5, 0.25, 0.75];   // 왼뒤·오른뒤·왼앞·오른앞 (걸을 때: 대각선 순서)
const GALLOP_OFF = [0.0, 0.0, 0.5, 0.5];   // 달릴 때: 뒷발 둘이 같이, 앞발 둘이 같이 (깡충)
const DRUM_HZ = 3.3;              // 한 손이 가슴을 치는 횟수(초당). 두 손이 번갈아 치니까 초당 약 6.6번 쿵쿵
const WRIST_OFF = 0.20;           // 가슴을 칠 때 손목이 가슴 겉면에서 떨어진 거리 (주먹이 가슴에 닿도록)

// 가슴 겉면의 앞쪽 z (몸통 좌표): 가슴 덩어리 + 털 없는 가슴 살갗
function chestZ(x, y) {
  const q1 = 1 - (x / 0.80) ** 2 - ((y - 2.16) / 0.66) ** 2;
  const q2 = 1 - (x / 0.50) ** 2 - ((y - 2.18) / 0.46) ** 2;
  return Math.max(0.06 + 0.60 * Math.sqrt(Math.max(0, q1)), 0.45 + 0.20 * Math.sqrt(Math.max(0, q2)));
}

// P: { t, sp(모델 m/s), w(움직이는 정도 0~1), run(0~1), ph(걸음 위상), up(일어선 정도 0~1), drumW, drumT, atkT(-1=안 함), hitK(0~1) }
// o: 결과 (몸 높이·기울기·머리·턱 + 팔(arm[0]=왼,[1]=오른, 쿼터니언) · 다리(leg) 각도)
export function solveGorilla(P, o) {
  const { t, sp, w, run, ph, up, drumW, drumT, atkT, hitK } = P;
  const idle = 1 - w;
  const sw = Math.sin(TAU * ph);

  // --- 몸통 ---
  let th = lerp(TH_Q, TH_U, up) + 0.07 * run * sw * (1 - up) - 0.25 * hitK;
  let H = lerp(H_Q, H_U, up) - 0.05 * run * (1 - up) + 0.035 * Math.sin(TAU * 2 * ph) * w * (1 - up) + 0.10 * run * Math.max(0, sw) * (1 - up);
  H += 0.012 * Math.sin(t * 1.9) * idle;                       // 숨쉬기
  const bodyZ = -0.12 * hitK;
  let headX = -th * 0.82 + 0.12 + 0.05 * Math.sin(t * 0.7) * idle - 0.22 * run * (1 - up);
  let headY = 0.35 * Math.sin(t * 0.45 + 1.3) * idle * (1 - up);
  let jaw = 0.04 + 0.03 * Math.sin(t * 1.9) * idle + 0.25 * hitK;
  let chest = 1 + 0.012 * Math.sin(t * 1.9) * idle;

  // --- 공격: 일어서서 팔을 번쩍 들었다가 내려찍기 ---
  let atkE = 0, atkS = 0;   // atkE = 팔 드는 정도, atkS = 내려찍는 정도
  if (atkT >= 0) {
    const W = GORILLA.ATTACK_WINDUP;
    const rise = sm01(atkT / (W - 0.11));              // 팔을 번쩍 듦
    const slam = sm01((atkT - (W - 0.11)) / 0.11);      // 내려찍음 → 주먹이 땅에 닿는 순간 = 서버가 피해를 주는 순간(W)
    const back = sm01((atkT - (W + 0.2)) / 0.4);        // 자세를 풂
    atkE = rise * (1 - slam);
    atkS = slam * (1 - back);
    th += 0.45 * atkS - 0.12 * atkE;
    H += 0.05 * atkS;
    jaw += 0.5 * Math.max(atkE, atkS);
    headX += -0.35 * atkE + 0.35 * atkS;
  }
  // --- 드러밍: 가슴을 번갈아 두드리며 포효 ---
  const beat = drumT * DRUM_HZ * TAU;
  if (drumW > 0) {
    th += (-0.04 + 0.018 * Math.cos(beat * 2)) * drumW;   // 뒤로 살짝 젖히고 쿵쿵 울림
    headX += (-0.34 + 0.05 * Math.sin(beat * 2)) * drumW;
    headY += 0.22 * Math.sin(drumT * 3.1) * drumW;
    jaw += (0.62 + 0.08 * Math.sin(beat * 2)) * drumW;
    chest += 0.035 * Math.max(0, Math.cos(beat * 2)) * drumW;
    H += 0.02 * Math.abs(Math.cos(beat)) * drumW;
  }

  // --- 몸통 기준 계산 ---
  const qT = qAxis([1, 0, 0], th);
  const Sy = H + TORSO_L * Math.cos(th), Sz = bodyZ + TORSO_L * Math.sin(th);   // 어깨 높이·앞뒤 (x 는 ±SH_X)
  const toRoot = (p) => { const r = qRot(qT, [p[0], p[1] - HIP_Y, p[2]]); return [r[0], H + r[1], bodyZ + r[2]]; };   // 몸통 좌표 → 몸 기준 좌표

  // --- 걸음 (4발) ---
  const stride = 2.0 + 0.55 * sp;
  const sl = Math.min(1.1, stride * 0.3);
  const duty = 0.62 - 0.14 * run;
  const off = [0, 1, 2, 3].map((i) => lerp(WALK_OFF[i], GALLOP_OFF[i], run));
  const gait = (i, base, slx, liftH) => {
    const u = (((ph + off[i]) % 1) + 1) % 1;
    if (u < duty) return [base + slx * (1 - 2 * (u / duty)), 0];
    const s = (u - duty) / (1 - duty);
    return [base + slx * (-1 + 2 * sm01(s)), Math.sin(Math.PI * s) * liftH];
  };

  const IK = [0, 0];
  // 다리 (0=왼, 1=오른)  ※ gait 번호: 왼뒤 0, 오른뒤 1, 왼앞 2, 오른앞 3
  for (let k = 0; k < 2; k++) {
    const g = gait(k, 0.10, sl * w, 0.20 + 0.12 * run);
    const stand = [0.10 + 0.02 * (k ? -1 : 1), 0];   // 서 있을 때 발 위치
    const fz = lerp(stand[0], g[0], w);
    const fy = ANK + g[1] * w * (1 - up);
    ik2(L1, L2, fy - H, fz - HIP_Z, true, IK);
    const leg = o.leg[k];
    leg.t = IK[0]; leg.s = IK[1] - IK[0]; leg.f = -IK[1] + (g[1] > 0.02 ? -0.35 * (g[1] / 0.3) : 0.0);
  }

  // 팔 (0=왼, 1=오른): 목표(손목 위치·팔꿈치 방향·주먹 방향)를 상황별로 섞어서 3차원 IK
  for (let k = 0; k < 2; k++) {
    const sx = k ? -1 : 1;
    const S = [sx * SH_X, Sy, Sz];
    // (1) 네 발로 짚을 때 / 서서 팔을 내렸을 때
    const g = gait(2 + k, Sz + 0.10, sl * 0.72 * w, 0.26 + 0.14 * run);
    const planted = [sx * 0.84, FIST + g[1] * w, lerp(Sz + 0.10, g[0], w)];
    const hang = [sx * 0.98, Sy - (A1 + A2) * 0.93, Sz + 0.12];
    let T = vLerp(planted, hang, up);
    let pole = vNorm(vLerp([sx * 0.5, 0.35, -0.8], [sx * 0.6, 0.0, -1.0], up));
    let Dw = DOWN, Fw = [0, 0, 1];
    // (2) 드러밍: 주먹이 번갈아 가슴을 침 (왼손 위상 0, 오른손 위상 π). r = 0 이 가슴에 닿는 순간, 1 이 가장 멀리 뗀 순간
    if (drumW > 0) {
      const ph2 = beat + (k ? Math.PI : 0);
      const r = Math.pow((1 - Math.cos(ph2)) / 2, 0.85);
      const cx = sx * 0.30, cy = 2.04;
      const C = [cx, cy, chestZ(cx, cy) + WRIST_OFF], R = [cx + sx * 0.36, cy + 0.46, C[2] + 0.28];   // 때리는 자리 / 가장 멀리 뗀 자리 (위·바깥으로 들었다가 내리침)
      const loc = [lerp(C[0], R[0], r), lerp(C[1], R[1], r) + 0.14 * Math.sin(Math.PI * r), lerp(C[2], R[2], r)];
      T = vLerp(T, toRoot(loc), drumW);
      pole = vNorm(vLerp(pole, qRot(qT, [sx * 1.0, 0.2, -0.3]), drumW));
      Dw = vNorm(vLerp(Dw, [0, -1, -0.15], drumW));               // 주먹은 손목 아래에 매달리고
      Fw = vNorm(vLerp(Fw, [sx * -0.15, 0, -1.0], drumW));        // 주먹 앞면(손가락 마디)이 가슴을 향해서 가슴에 닿아요
    }
    // (3) 공격: 머리 위로 들었다가 앞으로 내려찍음
    if (atkE > 0 || atkS > 0) {
      const U = [sx * 0.55, Sy + 0.95, Sz + 0.05], Dn = [sx * 0.85, FIST + 0.05, Sz + 1.45];
      const aw = Math.max(atkE, atkS);
      T = vLerp(T, vLerp(vLerp(T, U, atkE), Dn, atkS), aw > 0 ? 1 : 0);
      pole = vNorm(vLerp(pole, [sx * 0.8, 0.3, -0.5], aw));
      Dw = vNorm(vLerp(Dw, [0, -1, 0.3], aw)); Fw = vNorm(vLerp(Fw, [0, 0.2, 1], aw * 0.6));
    }
    // (4) 맞았을 때: 팔이 뒤로 휘청
    if (hitK > 0) T = vAdd(T, [0, 0.25 * hitK, -0.5 * hitK]);

    const r = ik3(S, T, A1, A2, pole);
    const arm = o.arm[k];
    // 어깨 뼈(몸통 좌표) → 윗팔 쿼터니언, 팔꿈치 뼈(윗팔 좌표) → 아랫팔 쿼터니언
    const qTinv = qConj(qT);
    const qUp = qFromTo(DOWN, vNorm(qRot(qTinv, r.u)));
    const qFore = qFromTo(DOWN, vNorm(qRot(qConj(qUp), qRot(qTinv, r.f))));
    // 주먹: 아랫팔의 월드 방향에서 원하는 주먹 방향(Dw)과 앞면 방향(Fw)이 되도록 돌림
    const qWF = qMul(qMul(qT, qUp), qFore), qWFinv = qConj(qWF);
    const Df = vNorm(qRot(qWFinv, Dw));
    let qFist = qFromTo(DOWN, Df);
    const z1 = qRot(qFist, [0, 0, 1]);
    const FwP = vSub(Fw, vMul(Dw, vDot(Fw, Dw)));
    if (vLen(FwP) > 1e-4) {
      const Ff = vNorm(qRot(qWFinv, vNorm(FwP)));
      const ang = Math.atan2(vDot(vCross(z1, Ff), Df), vDot(z1, Ff));
      qFist = qMul(qAxis(Df, ang), qFist);
    }
    arm.qu = qUp; arm.qf = qFore; arm.qh = qFist; arm.tgt = r.Tc; arm.elbow = r.E;
  }

  o.H = H; o.bodyZ = bodyZ; o.th = th; o.headX = headX; o.headY = headY; o.jaw = jaw; o.chest = chest;
  return o;
}
export const newPose = () => ({ H: 0, bodyZ: 0, th: 0, headX: 0, headY: 0, jaw: 0, chest: 1, arm: [{ qu: [0, 0, 0, 1], qf: [0, 0, 0, 1], qh: [0, 0, 0, 1] }, { qu: [0, 0, 0, 1], qf: [0, 0, 0, 1], qh: [0, 0, 0, 1] }], leg: [{ t: 0, s: 0, f: 0 }, { t: 0, s: 0, f: 0 }] });

// ================= 모델 =================
const COL = {
  fur: 0x4a403a, furDark: 0x322c28, furLight: 0x6a5e54,
  silver: 0xb9b6b0, silverDark: 0x908d87,
  skin: 0x2a2320, skinLight: 0x433731, brow: 0x17120f,
  teeth: 0xece4cc, sclera: 0xd9ccaa, eye: 0x7a420f, pupil: 0x030303, gum: 0x5c1f26, tongue: 0x9c4452, nail: 0x16110e,
};
let LOW = false;   // true 이면 멀리서 볼 가벼운 모델을 만들어요 (털 뭉치 없음 · 덜 둥글게)

const V3 = THREE.Vector3, Q = THREE.Quaternion, M4 = THREE.Matrix4, EU = THREE.Euler;
function place(geo, p = [0, 0, 0], r = [0, 0, 0], s = [1, 1, 1]) {
  geo.applyMatrix4(new M4().compose(new V3(...p), new Q().setFromEuler(new EU(...r)), new V3(...s)));
  return geo;
}
const blob = (p, s, detail = 2, r) => place(new THREE.IcosahedronGeometry(1, LOW ? Math.max(0, detail - 1) : detail), p, r, s);
// a -> b 를 잇는 원기둥 (r0 = a쪽 반지름, r1 = b쪽 반지름)
function limb(a, b, r0, r1, sides = 8) {
  const A = new V3(...a), B = new V3(...b);
  const geo = new THREE.CylinderGeometry(r1, r0, A.distanceTo(B), LOW ? 5 : sides, 1);   // 위쪽(+y)이 b 쪽으로 돌아가요 → 위쪽 반지름 = r1
  const q = new Q().setFromUnitVectors(new V3(0, 1, 0), B.clone().sub(A).normalize());
  geo.applyMatrix4(new M4().compose(A.clone().add(B).multiplyScalar(0.5), q, new V3(1, 1, 1)));
  return geo;
}
// base 에서 dir 방향으로 뻗는 뿔 (이빨·발톱·털 뭉치)
function spike(base, dir, len, r, sides = 5) {
  const d = new V3(...dir).normalize();
  const geo = new THREE.ConeGeometry(r, len, sides);
  const q = new Q().setFromUnitVectors(new V3(0, 1, 0), d);
  geo.applyMatrix4(new M4().compose(new V3(...base).addScaledVector(d, len / 2), q, new V3(1, 1, 1)));
  return geo;
}
// 타원체 겉면에 털 뭉치를 촘촘히 심기: c = 중심, rad = 반지름, n = 개수, bias = 털이 쏠리는 방향(아래·뒤로 늘어지게), skip(d) = true 면 그 방향엔 안 심음
function fur(bone, c, rad, n, len, r, color, bias = [0, 0, 0], opt = {}) {
  if (LOW) return;
  const seed = opt.seed || 0, tone = opt.tone == null ? 0.16 : opt.tone;
  for (let i = 0; i < n; i++) {
    const y = 1 - 2 * (i + 0.5) / n, rr = Math.sqrt(1 - y * y), a = i * 2.399963 + seed * 1.7;
    const d = [Math.cos(a) * rr, y, Math.sin(a) * rr];
    if (opt.skip && opt.skip(d)) continue;
    const nr = vNorm([d[0] / rad[0], d[1] / rad[1], d[2] / rad[2]]);
    const p = [c[0] + d[0] * rad[0] - nr[0] * 0.04, c[1] + d[1] * rad[1] - nr[1] * 0.04, c[2] + d[2] * rad[2] - nr[2] * 0.04];
    const dir = [nr[0] * 0.35 + bias[0] * 1.3, nr[1] * 0.35 + bias[1] * 1.3, nr[2] * 0.35 + bias[2] * 1.3];   // 몸에 붙어서 아래·뒤로 늘어지는 털
    bone.add(spike(p, dir, len * 0.62 * (0.75 + 0.5 * h32(i, seed, 91)), r * 0.78 * (0.85 + 0.3 * h32(i, seed, 92)), 4), color, 0.006, tone);
  }
}

// 부품들을 한 덩어리 지오메트리로 직접 합침 (모두 인덱스 없는 position·normal·color). 라이브러리 합치기 함수는 빈 목록이면 오류가 나서 직접 이어 붙여요
function mergeSimple(list) {
  let n = 0;
  for (const g of list) n += g.attributes.position.count;
  const pos = new Float32Array(n * 3), nor = new Float32Array(n * 3), col = new Float32Array(n * 3);
  let o = 0;
  for (const g of list) {
    pos.set(g.attributes.position.array, o * 3);
    nor.set(g.attributes.normal.array, o * 3);
    col.set(g.attributes.color.array, o * 3);
    o += g.attributes.position.count;
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  out.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  out.setAttribute('color', new THREE.BufferAttribute(col, 3));
  if (n > 0) out.computeBoundingSphere();
  return out;
}

class BoneDef {
  constructor(name, parent, pivot) { this.name = name; this.parent = parent; this.pivot = pivot; this.parts = []; this.geo = null; }
  add(geo, color, jit = 0.012, tone = 0.10) { this.parts.push({ geo, color, jit, tone }); return this; }
  bake() {
    const list = [];
    this.parts.forEach(({ geo, color, jit, tone }, idx) => {
     try {
      const g = geo.index ? geo.toNonIndexed() : geo;
      const p = g.attributes.position;
      if (jit > 0) {
        const q = (n) => Math.round(n * 600);
        for (let i = 0; i < p.count; i++) {
          const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
          const kx = q(x), ky = q(y), kz = q(z);
          p.setXYZ(i, x + (h32(kx, ky, kz) - 0.5) * 2 * jit, y + (h32(ky, kz, kx + 7) - 0.5) * 2 * jit, z + (h32(kz, kx, ky + 13) - 0.5) * 2 * jit);
        }
      }
      g.translate(-this.pivot[0], -this.pivot[1], -this.pivot[2]);
      g.computeVertexNormals();
      const c = new THREE.Color(color), n = p.count, arr = new Float32Array(n * 3);
      for (let i = 0; i < n; i += 3) {   // 삼각형마다 밝기를 조금씩 다르게 → 털이 뭉친 듯한 질감
        let f = 1;
        if (tone > 0) {
          const cx = (p.getX(i) + p.getX(i + 1) + p.getX(i + 2)) / 3, cy = (p.getY(i) + p.getY(i + 1) + p.getY(i + 2)) / 3, cz = (p.getZ(i) + p.getZ(i + 1) + p.getZ(i + 2)) / 3;
          f = 1 + tone * (2 * h32(Math.round(cx * 400), Math.round(cy * 400), Math.round(cz * 400) + 3) - 1);
        }
        for (let k = 0; k < 3; k++) { arr[(i + k) * 3] = clamp(c.r * f, 0, 1); arr[(i + k) * 3 + 1] = clamp(c.g * f, 0, 1); arr[(i + k) * 3 + 2] = clamp(c.b * f, 0, 1); }
      }
      g.setAttribute('color', new THREE.BufferAttribute(arr, 3));
      g.deleteAttribute('uv');
      list.push(g);
     } catch (err) { throw new Error('부위 ' + this.name + ' 의 ' + idx + '번 부품: ' + (err && err.message)); }
    });
    this.geo = mergeSimple(list);
    return this;
  }
}

let TEMPLATE = null, TEMPLATE_LO = null, MAT = null, MAT_HIT = null, TEMPLATE_ERR = null;
export let lastGorillaError = null;   // 모델 만들기에 실패했을 때 그 오류 (화면에 알려주려고)

function buildDefs() {
  const defs = [];
  const bone = (name, parent, pivot) => { const b = new BoneDef(name, parent, pivot); defs.push(b); return b; };
  bone('body', null, [0, HIP_Y, 0]);                              // 골반 (위아래로 움직임. 부품 없음)
  const torso = bone('torso', 'body', [0, HIP_Y, 0]);             // 몸통 (앞뒤로 기움)
  const head = bone('head', 'torso', [0, 2.72, 0.18]);
  const jaw = bone('jaw', 'head', [0, 2.80, 0.46]);

  // ---------- 몸통: 술통 같은 가슴 + 두꺼운 목·어깨 근육, 등은 은빛(실버백), 털은 아래·뒤로 늘어짐 ----------
  torso
    .add(blob([0, 1.60, 0.06], [0.64, 0.56, 0.56]), COL.fur)                  // 배
    .add(blob([0, 1.40, -0.12], [0.60, 0.42, 0.50]), COL.fur)                 // 엉덩이
    .add(blob([0, 2.16, 0.06], [0.80, 0.66, 0.60]), COL.fur)                  // 가슴
    .add(blob([0, 2.18, 0.45], [0.50, 0.46, 0.20]), COL.skinLight, 0.008, 0.05)   // 털 없는 가슴 살갗
    .add(blob([0, 2.68, -0.10], [0.62, 0.34, 0.46]), COL.fur)                 // 승모근 (목 뒤 불룩한 곳)
    .add(blob([0, 2.78, 0.12], [0.40, 0.30, 0.36]), COL.furDark)              // 목
    .add(blob([0, 2.30, -0.32], [0.70, 0.60, 0.30]), COL.silver)              // 등 (은빛)
    .add(blob([0, 1.95, -0.36], [0.60, 0.42, 0.28]), COL.silverDark)
    .add(blob([0, 1.50, -0.40], [0.55, 0.38, 0.30]), COL.silverDark);         // 엉덩이 쪽 은빛
  for (const sx of [1, -1]) torso.add(blob([sx * 0.74, 2.58, -0.02], [0.36, 0.30, 0.36]), COL.fur);   // 어깨 근육
  fur(torso, [0, 2.16, 0.06], [0.80, 0.66, 0.60], 80, 0.30, 0.075, COL.furLight, [0, -0.35, -0.40], { seed: 1, skip: (d) => d[2] > 0.30 && Math.abs(d[0]) < 0.65 });   // 가슴 앞 맨살은 빼고
  fur(torso, [0, 2.30, -0.32], [0.70, 0.60, 0.30], 80, 0.32, 0.08, COL.silver, [0, -0.20, -0.90], { seed: 2, skip: (d) => d[2] > -0.1 });
  fur(torso, [0, 1.95, -0.36], [0.60, 0.42, 0.28], 44, 0.30, 0.075, COL.silverDark, [0, -0.50, -0.80], { seed: 3, skip: (d) => d[2] > -0.1 });
  fur(torso, [0, 1.60, 0.06], [0.64, 0.56, 0.56], 44, 0.26, 0.07, COL.furLight, [0, -0.75, -0.15], { seed: 4 });
  fur(torso, [0, 1.40, -0.12], [0.60, 0.42, 0.50], 40, 0.26, 0.07, COL.furLight, [0, -0.85, -0.35], { seed: 5 });
  fur(torso, [0, 2.68, -0.10], [0.62, 0.34, 0.46], 44, 0.30, 0.08, COL.fur, [0, 0.10, -0.60], { seed: 6 });
  for (const sx of [1, -1]) fur(torso, [sx * 0.74, 2.58, -0.02], [0.36, 0.30, 0.36], 22, 0.24, 0.07, COL.furLight, [sx * 0.2, -0.3, -0.5], { seed: 7 + sx });

  // ---------- 머리: 튀어나온 이마 능선, 정수리 볏, 깊게 파인 눈, 넓적한 코, 큰 송곳니 ----------
  head
    .add(blob([0, 3.0, 0.26], [0.40, 0.38, 0.44]), COL.furDark)               // 머리통
    .add(blob([0, 3.26, 0.06], [0.11, 0.15, 0.32]), COL.furDark)              // 정수리 볏
    .add(blob([0, 3.03, 0.58], [0.31, 0.07, 0.13]), COL.brow, 0.006, 0.04)    // 이마 능선 (튀어나온 눈썹뼈)
    .add(blob([0, 2.92, 0.52], [0.29, 0.27, 0.23]), COL.skin, 0.006, 0.05)    // 얼굴
    .add(blob([0, 2.82, 0.68], [0.29, 0.22, 0.24]), COL.skinLight, 0.006, 0.05)   // 주둥이
    .add(blob([0, 2.95, 0.78], [0.11, 0.10, 0.10], 1), COL.skin, 0.004, 0.04)     // 콧대
    .add(blob([0, 2.74, 0.52], [0.30, 0.10, 0.22]), COL.furDark);             // 턱수염 쪽
  for (const sx of [-1, 1]) {
    head
      .add(blob([sx * 0.31, 2.82, 0.38], [0.13, 0.18, 0.18]), COL.furDark)                         // 구레나룻
      .add(blob([sx * 0.41, 2.97, 0.16], [0.05, 0.10, 0.075], 1), COL.skin, 0.004, 0.03)           // 귀
      .add(blob([sx * 0.14, 3.0, 0.63], [0.07, 0.05, 0.05], 1), COL.brow, 0.003, 0.03)             // 눈구멍
      .add(blob([sx * 0.14, 2.995, 0.668], [0.04, 0.03, 0.022], 1), COL.sclera, 0, 0)               // 눈 흰자
      .add(blob([sx * 0.14, 2.995, 0.682], [0.027, 0.025, 0.013], 1), COL.eye, 0, 0)                // 홍채 (호박색)
      .add(blob([sx * 0.14, 2.995, 0.690], [0.013, 0.013, 0.008], 0), COL.pupil, 0, 0)              // 눈동자
      .add(blob([sx * 0.07, 2.86, 0.885], [0.05, 0.035, 0.03], 1), COL.brow, 0.002, 0.03)          // 콧구멍
      .add(spike([sx * 0.11, 2.80, 0.84], [0, -1, 0.15], 0.12, 0.026, 5), COL.teeth, 0, 0);        // 위 송곳니
  }
  for (let k = 0; k < 4; k++) head.add(spike([(k - 1.5) * 0.055, 2.79, 0.88], [0, -1, 0.1], 0.05, 0.015, 4), COL.teeth, 0, 0);   // 앞니
  fur(head, [0, 3.0, 0.26], [0.40, 0.38, 0.44], 34, 0.22, 0.06, COL.furDark, [0, 0.1, -0.7], { seed: 11, skip: (d) => d[2] > 0.15 && d[1] < 0.7 });   // 머리털 (얼굴 쪽은 맨살)
  fur(head, [0, 3.26, 0.06], [0.11, 0.15, 0.32], 14, 0.18, 0.05, COL.fur, [0, 0.5, -0.4], { seed: 12 });   // 볏 위 털
  fur(head, [0, 2.74, 0.52], [0.30, 0.10, 0.22], 12, 0.18, 0.05, COL.furDark, [0, -0.8, -0.2], { seed: 13, skip: (d) => d[1] > 0.2 });   // 턱수염
  jaw
    .add(blob([0, 2.735, 0.68], [0.20, 0.075, 0.21]), COL.skinLight, 0.005, 0.04)   // 아래턱
    .add(blob([0, 2.775, 0.70], [0.14, 0.03, 0.15], 1), COL.gum, 0, 0)                // 입 안
    .add(blob([0, 2.785, 0.70], [0.085, 0.022, 0.10], 1), COL.tongue, 0, 0)           // 혀
    .add(spike([-0.09, 2.78, 0.83], [0, 1, 0.1], 0.10, 0.021, 5), COL.teeth, 0, 0)    // 아래 송곳니
    .add(spike([0.09, 2.78, 0.83], [0, 1, 0.1], 0.10, 0.021, 5), COL.teeth, 0, 0);

  // ---------- 팔 (왼 +x / 오른 -x): 어깨 → 팔꿈치 → 손목(주먹). 아래로 늘어지는 긴 털 ----------
  for (const sx of [1, -1]) {
    const nm = sx > 0 ? 'L' : 'R';
    const S = [sx * SH_X, 2.55, 0], E = [sx * SH_X, 1.55, 0], Wr = [sx * SH_X, 0.70, 0];
    const up = bone('up' + nm, 'torso', S);
    up
      .add(blob([S[0], S[1], S[2]], [0.36, 0.36, 0.36]), COL.fur)
      .add(limb(S, E, 0.30, 0.24), COL.fur, 0.008)
      .add(blob([S[0] + sx * 0.03, 2.15, 0.06], [0.30, 0.32, 0.29]), COL.fur)        // 이두
      .add(blob([S[0] + sx * 0.02, 2.12, -0.10], [0.26, 0.30, 0.24]), COL.furDark);  // 삼두
    fur(up, [S[0] + sx * 0.02, 2.05, 0.0], [0.30, 0.50, 0.30], 40, 0.30, 0.07, COL.furLight, [sx * 0.15, -0.9, -0.45], { seed: 20 + sx });
    const fore = bone('fore' + nm, 'up' + nm, E);
    fore
      .add(blob([E[0], E[1], E[2]], [0.25, 0.25, 0.25]), COL.fur)
      .add(limb(E, Wr, 0.25, 0.19), COL.fur, 0.008)
      .add(blob([E[0], 1.15, 0.0], [0.26, 0.34, 0.25]), COL.fur);                    // 팔뚝 근육
    fur(fore, [E[0], 1.12, 0.0], [0.24, 0.46, 0.24], 36, 0.30, 0.065, COL.furLight, [sx * 0.1, -0.95, -0.40], { seed: 30 + sx });
    const fist = bone('fist' + nm, 'fore' + nm, Wr);
    fist
      .add(blob([Wr[0], 0.70, 0], [0.16, 0.14, 0.16]), COL.furDark)                                // 손목
      .add(blob([Wr[0], 0.58, 0.04], [0.20, 0.16, 0.22]), COL.skinLight, 0.006, 0.04)               // 손등·손바닥
      .add(blob([Wr[0] - sx * 0.15, 0.56, 0.12], [0.05, 0.065, 0.10], 1), COL.skinLight, 0.003, 0.04);   // 엄지
    for (let k = 0; k < 4; k++) {   // 말아 쥔 손가락 네 개 + 손가락 마디
      const fx = Wr[0] + (k - 1.5) * 0.075;
      fist.add(blob([fx, 0.51, 0.16], [0.04, 0.05, 0.075], 1), COL.skin, 0.002, 0.04)
        .add(blob([fx, 0.54, 0.24], [0.04, 0.045, 0.045], 1), COL.skin, 0.002, 0.04)
        .add(spike([fx, 0.47, 0.25], [0, -0.4, 1], 0.045, 0.014, 4), COL.nail, 0, 0);               // 손톱
    }
    fur(fist, [Wr[0], 0.62, -0.02], [0.18, 0.12, 0.16], 8, 0.14, 0.04, COL.furDark, [0, 0.2, -0.5], { seed: 40 + sx, skip: (d) => d[2] > 0.2 });
  }

  // ---------- 다리 (짧고 굵음): 엉덩이 → 무릎 → 발목, 큰 발과 발가락 ----------
  for (const sx of [1, -1]) {
    const nm = sx > 0 ? 'L' : 'R';
    const Hp = [sx * LEG_X, HIP_Y, HIP_Z], K = [sx * LEG_X, 0.72, HIP_Z], An = [sx * LEG_X, ANK, HIP_Z];
    const th = bone('th' + nm, 'body', Hp);
    th
      .add(blob([Hp[0] + sx * 0.02, 1.05, HIP_Z + 0.02], [0.32, 0.38, 0.34]), COL.fur)
      .add(limb(Hp, K, 0.31, 0.24), COL.fur, 0.008);
    fur(th, [Hp[0] + sx * 0.02, 1.02, HIP_Z + 0.02], [0.32, 0.38, 0.34], 24, 0.26, 0.07, COL.furLight, [0, -0.8, -0.35], { seed: 50 + sx });
    const sh = bone('sh' + nm, 'th' + nm, K);
    sh
      .add(blob([K[0], K[1], HIP_Z + 0.05], [0.23, 0.23, 0.23]), COL.fur)
      .add(limb(K, An, 0.23, 0.16), COL.fur, 0.008)
      .add(blob([K[0], 0.50, HIP_Z - 0.02], [0.21, 0.26, 0.22]), COL.fur);
    fur(sh, [K[0], 0.48, HIP_Z - 0.02], [0.21, 0.30, 0.22], 18, 0.22, 0.06, COL.furLight, [0, -0.9, -0.3], { seed: 60 + sx });
    const ft = bone('ft' + nm, 'sh' + nm, An);
    ft
      .add(blob([An[0], 0.075, HIP_Z + 0.12], [0.18, 0.075, 0.28]), COL.skinLight, 0.005, 0.04)
      .add(blob([An[0], 0.09, HIP_Z - 0.10], [0.13, 0.075, 0.11]), COL.skinLight, 0.004, 0.04);
    for (let k = 0; k < 4; k++) ft.add(blob([An[0] + (k - 1.5) * 0.075, 0.06, HIP_Z + 0.38], [0.04, 0.045, 0.075], 1), COL.skin, 0.002, 0.04);
  }
  defs.forEach((d) => d.bake());
  return defs;
}

function template() {
  if (TEMPLATE) return TEMPLATE;
  LOW = false;
  const hi = buildDefs();
  LOW = true;
  let lo;
  try { lo = buildDefs(); } finally { LOW = false; }   // 멀리서 볼 가벼운 모델 (같은 뼈대, 털 뭉치 없음)
  TEMPLATE_LO = lo;
  TEMPLATE = hi;
  MAT = new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true, side: THREE.DoubleSide, emissive: 0x2a241d });
  MAT_HIT = new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true, side: THREE.DoubleSide, emissive: 0xff2a14, emissiveIntensity: 0.9 });
  return TEMPLATE;
}

// 모델을 못 만들었을 때 보여줄 단순한 고릴라 (구·상자 몇 개). 움직임 없이 서 있어요
let MAT_FALLBACK = null;
function buildFallbackGorilla() {
  if (!MAT_FALLBACK) MAT_FALLBACK = new THREE.MeshLambertMaterial({ color: 0x5d534b, emissive: 0x241f19 });
  const root = new THREE.Group(), meshes = [];
  const add = (geo, x, y, z) => { const m = new THREE.Mesh(geo, MAT_FALLBACK); m.position.set(x, y, z); root.add(m); meshes.push(m); };
  const ball = (r, sx, sy, sz) => { const g = new THREE.SphereGeometry(r, 10, 8); g.scale(sx, sy, sz); return g; };
  add(ball(1, 0.8, 0.95, 0.7), 0, 1.9, 0);          // 몸통
  add(ball(0.42, 1, 0.95, 1.05), 0, 2.85, 0.35);    // 머리
  add(new THREE.BoxGeometry(0.55, 1.9, 0.55), 0.95, 1.4, 0.1);    // 팔
  add(new THREE.BoxGeometry(0.55, 1.9, 0.55), -0.95, 1.4, 0.1);
  add(new THREE.BoxGeometry(0.6, 1.0, 0.6), 0.4, 0.5, 0);         // 다리
  add(new THREE.BoxGeometry(0.6, 1.0, 0.6), -0.4, 0.5, 0);
  root.userData.rig = { fallback: true, meshes, t: 0, atkT: -1, ht: -1, flash: 0, hit: false, mode: 0 };
  return root;
}

// 고릴라 한 마리 만들기 (원점 = 발바닥, 앞쪽 = +z). 크기는 GORILLA.STAND_H 에 맞춰요
export function buildGorilla() {
  if (TEMPLATE_ERR) return buildFallbackGorilla();
  let defs;
  try { defs = template(); }
  catch (err) { TEMPLATE_ERR = err; lastGorillaError = err; console.error('고릴라 모델 만들기 실패 (단순한 모양으로 대신 보여줘요):', err); return buildFallbackGorilla(); }
  const root = new THREE.Group();
  const bones = {}, meshes = [];
  defs.forEach((d, i) => {
    const g = new THREE.Group();
    const par = d.parent ? defs.find((x) => x.name === d.parent) : null;
    const pp = par ? par.pivot : [0, 0, 0];
    g.position.set(d.pivot[0] - pp[0], d.pivot[1] - pp[1], d.pivot[2] - pp[2]);
    if (d.geo.attributes.position.count > 0) {   // 부품이 없는 뼈대(골반)는 메시를 만들지 않아요
      const m = new THREE.Mesh(d.geo, MAT);
      m.userData.hi = d.geo; m.userData.lo = TEMPLATE_LO[i].geo;
      meshes.push(m);
      g.add(m);
    }
    (d.parent ? bones[d.parent] : root).add(g);
    bones[d.name] = g;
  });
  root.userData.rig = {
    b: bones, meshes, t: Math.random() * 30, ph: 0, w: 0, rb: 0, up: 0, drumW: 0, drumT: 0,
    atkT: -1, ht: -1, flash: 0, hit: false, pose: newPose(), mode: 0, low: false,
  };
  return root;
}
// 멀리 있으면 털 뭉치를 뺀 가벼운 지오메트리로 바꿔요 (13마리가 한꺼번에 보여도 가볍게)
function setGorillaLod(g, low) {
  const r = g.userData.rig;
  if (r.fallback || r.low === low) return;
  r.low = low;
  for (const m of r.meshes) m.geometry = low ? m.userData.lo : m.userData.hi;
}

// ================= 모션 =================
// speed: 지금 이동 속도(m/s). mode: 서버가 알려준 상태 (0 배회, 1 추적, 2 공격, 4 드러밍)
export function animateGorilla(g, dt, speed, mode, scale) {
  const r = g.userData.rig, b = r.b, o = r.pose;
  if (r.fallback) { r.t += dt; return; }   // 단순 모양은 움직이지 않아요
  r.t += dt;
  const sp = speed / scale;
  r.w += (Math.min(1, sp / 0.6) - r.w) * (1 - Math.exp(-9 * dt));            // 움직이는 중인 정도
  r.rb += (sm01((sp - 3.2) / 4.5) - r.rb) * (1 - Math.exp(-7 * dt));         // 달리는 중인 정도
  const stride = 2.0 + 0.55 * sp;
  r.ph = (r.ph + dt * sp / stride) % 1;
  r.mode = mode;

  // 드러밍이면 일어서고, 공격 중엔 반쯤 일어섬, 아니면 네 발
  const attacking = r.atkT >= 0;
  const upT = mode === 4 ? 1 : attacking ? 0.7 : 0;
  r.up += (upT - r.up) * (1 - Math.exp(-(upT > r.up ? 7 : 9) * dt));
  r.drumW += ((mode === 4 ? 1 : 0) - r.drumW) * (1 - Math.exp(-14 * dt));
  r.drumT = mode === 4 ? r.drumT + dt : 0;
  if (attacking) { r.atkT += dt; if (r.atkT > GORILLA.ATTACK_WINDUP + 0.75) r.atkT = -1; }
  let hitK = 0;
  if (r.ht >= 0) {
    r.ht += dt;
    const u = r.ht / 0.4;
    if (u >= 1) r.ht = -1; else hitK = u < 0.25 ? u / 0.25 : 1 - sm01((u - 0.25) / 0.75);
  }

  solveGorilla({ t: r.t, sp, w: r.w * (1 - r.drumW), run: r.rb, ph: r.ph, up: r.up, drumW: r.drumW, drumT: r.drumT, atkT: r.atkT, hitK }, o);
  applyPose(b, o);

  if (r.flash > 0) {   // 맞았을 때 잠깐 붉게
    r.flash -= dt;
    if (!r.hit) { r.hit = true; for (const m of r.meshes) m.material = MAT_HIT; }
    if (r.flash <= 0) { r.hit = false; for (const m of r.meshes) m.material = MAT; }
  }
}
function applyPose(b, o) {
  b.body.position.y = o.H;
  b.body.position.z = o.bodyZ;
  b.torso.rotation.x = o.th;
  b.torso.scale.set(1, o.chest, 1);
  b.head.rotation.x = o.headX;
  b.head.rotation.y = o.headY;
  b.jaw.rotation.x = o.jaw;
  for (let k = 0; k < 2; k++) {
    const nm = k ? 'R' : 'L', a = o.arm[k], l = o.leg[k];
    b['up' + nm].quaternion.set(a.qu[0], a.qu[1], a.qu[2], a.qu[3]);
    b['fore' + nm].quaternion.set(a.qf[0], a.qf[1], a.qf[2], a.qf[3]);
    b['fist' + nm].quaternion.set(a.qh[0], a.qh[1], a.qh[2], a.qh[3]);
    b['th' + nm].rotation.x = l.t;
    b['sh' + nm].rotation.x = l.s;
    b['ft' + nm].rotation.x = l.f;
  }
}

// 죽는 모션: 옆으로 털썩 쓰러져 눕고 팔다리는 축 늘어짐. f = 쓰러진 정도 (0 = 서 있음, 1 = 완전히 누움)
function deathPose(g, f, side) {
  const r = g.userData.rig, b = r.b;
  if (r.fallback) return;
  r.atkT = -1; r.ht = -1;
  b.body.position.set(0, lerp(1.12, 1.0, f), 0);
  b.torso.rotation.set(lerp(0.85, 0.35, f), 0, 0);
  b.torso.scale.set(1, 1, 1);
  b.head.rotation.set(lerp(-0.6, 0.25, f), 0.3 * side * f, 0);
  b.jaw.rotation.x = 0.5 * f;
  for (let k = 0; k < 2; k++) {
    const nm = k ? 'R' : 'L', sx = k ? -1 : 1;
    b['up' + nm].rotation.set(-0.5 * f + (k ? 0.3 : -0.1) * f, 0, sx * 0.35 * f);
    b['fore' + nm].rotation.set(0.4 * f * (k ? 1.3 : 0.8), 0, 0);
    b['fist' + nm].rotation.set(0.2 * f, 0, 0);
    b['th' + nm].rotation.x = (k ? -0.9 : -0.5) * f;
    b['sh' + nm].rotation.x = (k ? 1.3 : 0.9) * f;
    b['ft' + nm].rotation.x = 0.3 * f;
  }
}
const fallCurve = (k) => k >= 1 ? 1 : k < 0.8 ? (k / 0.8) ** 2 : 1 - 0.05 * Math.sin(Math.PI * (k - 0.8) / 0.2);

// ================= 서버가 보낸 고릴라를 화면에 그리기 =================
const angDiff = (a, b) => { let d = (b - a) % TAU; if (d > Math.PI) d -= TAU; if (d < -Math.PI) d += TAU; return d; };
const ANIM_DIST = 140;            // 이 거리(m)보다 멀면 모션 계산을 건너뛰어요 (마지막 자세로 서 있음)
const LOD_NEAR = 50, LOD_FAR = 62;   // 이 거리보다 멀면 털 뭉치를 뺀 가벼운 모델 (경계에서 깜빡이지 않게 두 값)
const CULL_DIST = 230;            // 이보다 멀면 그리지 않아요

export function createGorillaWorld({ scene, camera, T, WATER_LEVEL }) {
  const map = new Map();   // 고릴라 id -> { obj, bar, x, z, ry, tx, tz, tr, hp, atkN, mode, sp, dying, dd, side }
  const SCALE = GORILLA.STAND_H / MODEL_H;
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
        const obj = buildGorilla();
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
      if (hp < e.hp) { rig.flash = 0.18; if (mode !== 3 && rig.ht < 0) rig.ht = 0; }      // 맞음 → 붉게 + 휘청
      if (atkN !== e.atkN) { rig.atkT = 0; e.atkN = atkN; }                               // 내려치는 모션 시작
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
    const k = 1 - Math.exp(-12 * dt), kr = 1 - Math.exp(-10 * dt), ks = 1 - Math.exp(-8 * dt);
    for (const e of map.values()) {
      const ox = e.x, oz = e.z;
      if (Math.hypot(e.tx - e.x, e.tz - e.z) > 8) { e.x = e.tx; e.z = e.tz; }   // 순간이동(복귀)은 바로 이동
      else { e.x += (e.tx - e.x) * k; e.z += (e.tz - e.z) * k; }
      e.ry += angDiff(e.ry, e.tr) * kr;
      const sp = dt > 0 ? Math.hypot(e.x - ox, e.z - oz) / dt : 0;
      e.sp += (Math.min(sp, 16) - e.sp) * ks;

      const y = Math.max(T.height(e.x, e.z), WATER_LEVEL - 0.8);
      e.obj.position.set(e.x, y, e.z);
      e.obj.rotation.y = e.ry;
      const cx = e.x - camera.position.x, cz = e.z - camera.position.z, d2 = cx * cx + cz * cz;
      e.obj.visible = d2 < CULL_DIST * CULL_DIST;
      if (!e.obj.visible) { e.bar.visible = false; continue; }
      const near = d2 < ANIM_DIST * ANIM_DIST;
      const rig = e.obj.userData.rig;
      setGorillaLod(e.obj, rig.low ? d2 > LOD_NEAR * LOD_NEAR : d2 > LOD_FAR * LOD_FAR);
      if (e.dying) {
        e.dd += dt;
        const f = fallCurve(e.dd / GORILLA.DEATH_FALL);
        if (near || e.first) deathPose(e.obj, f, e.side);
        e.obj.rotation.z = e.side * (Math.PI / 2) * 0.96 * f;
        e.obj.position.y = y + 0.45 * SCALE * f;
        e.bar.visible = false;
        e.first = false;
        continue;
      }
      if (near || e.first) animateGorilla(e.obj, e.first ? 0.016 : dt, e.sp, e.mode, SCALE);
      e.first = false;

      // 체력바: 맞아서 체력이 줄었을 때만 머리 위에 표시 (카메라를 향함)
      const show = e.hp < GORILLA.HP;
      e.bar.visible = show;
      if (show) {
        const ratio = clamp(e.hp / GORILLA.HP, 0, 1);
        e.bar.position.set(e.x, y + GORILLA.STAND_H + 0.55, e.z);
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
export const _templateLow = () => { template(); return TEMPLATE_LO; };
