// 라플레시아 (화면에 그리는 부분) — 고퀄 버전
// 디자인 시트처럼: 두툼하게 부풀어 오른 점박이 꽃잎 5장(윗면·아랫면·가장자리 두께, 끝이 살짝 처짐) + 오각형 느낌의 두꺼운 테두리(사마귀 같은 돌기)
// + 어두운 목구멍 안쪽으로 이어지는 이빨 세 겹 + 잎·풀·이끼·돌이 깔린 바닥 + 땅 그림자.
// 모션: 닫힌 봉오리 → 활짝 핌 → 부풀었다가 노란 꽃가루를 뿜기(알갱이 + 구름 + 꽃이 열려 있는 동안 피어오르는 꽃가루) · 피격 · 시들어 쓰러짐.
//
// - 위치·인식·꽃가루 공격·체력은 서버(server.js + rafflesia-ai.mjs)가 정하고, 여기서는 서버가 보낸 목록을 보고 그려요.
//   (중독·멀미는 서버가 'status' 로 알려주고 화면 아이콘·일렁임은 status-ui.js 가 해요)
// - 크기·체력·사거리 같은 설정값은 rafflesia-ai.mjs 맨 위 RAFFLESIA 에 있어요.
// - 모델 만드는 도구는 lowpoly-util.mjs 에 있어요. 모델은 전부 코드로 만들어서 이미지·glTF 파일이 필요 없어요.

import * as THREE from 'three';
import { TAU, clamp, lerp, smooth01, smoothstep, angDiff, h32, place, bake, grid, spike, merge, softDotTexture, shadowBlob, leafGeometry } from './lowpoly-util.mjs';

// 기본 설정값: rafflesia-ai.mjs 가 있으면 그 값으로 덮어써요. (그 파일에 문제가 있어도 꽃은 이 값으로 보이게)
const R = { HP: 1125, SIZE: 0.85, AGGRO_DIST: 15, ATTACK_WINDUP: 0.9, DEATH_FALL: 1.4 };
try { Object.assign(R, (await import('./rafflesia-ai.mjs')).RAFFLESIA); }
catch (err) { console.warn('rafflesia-ai.mjs 를 못 불러와서 기본 설정으로 그립니다:', err); }

// ================= 치수 =================
const PETAL_LEN = 2.35, PETAL_W = 1.15;   // 꽃잎 길이 · 반폭
const HINGE_R = 1.15, HINGE_Y = 0.45;     // 꽃잎이 입 둘레 밑에서 뻗어 나오는 자리(반지름 · 높이)
const OPEN_ANG = 0.1, CLOSED_ANG = 1.62;  // 활짝 폈을 때 / 봉오리일 때 꽃잎이 들린 각도(라디안)

// ================= 꽃잎 =================
const petalHalfW = (v) => PETAL_W * (0.3 + 0.7 * Math.sin(Math.PI * Math.pow(v, 0.72))) * (1 - 0.7 * smoothstep(0.78, 1.0, v));   // 끝으로 가며 뾰족해지는 오각형 느낌 윤곽
const petalThick = (v) => 0.45 + 0.55 * Math.sin(Math.PI * Math.min(1, v * 0.92 + 0.04));                                      // 가운데가 가장 두툼

// 윗면(볼록하게 부풀고 울퉁불퉁) + 아랫면(어둡고 둥글게) 을 합친 두툼한 꽃잎. 뿌리가 원점, 끝이 +z.
function petalGeometry() {
  const NU = 8, NV = 11;
  const droop = (v) => -0.14 * smoothstep(0.55, 1.0, v);   // 끝이 살짝 아래로 처짐
  const top = grid(NU, NV, (a, b) => {
    const u = a * 2 - 1, v = b;
    const bump = (h32(Math.round(a * NU), Math.round(b * NV), 5) - 0.5) * 0.08;   // 살이 울퉁불퉁한 느낌
    const y = 0.5 * petalThick(v) * Math.pow(Math.max(0, 1 - u * u), 0.7) + droop(v) + bump * (1 - Math.abs(u));
    return { p: [u * petalHalfW(v), y, v * PETAL_LEN], t: [a, v] };
  }, 0.045, 3);
  const bottom = grid(NU, NV, (a, b) => {
    const u = a * 2 - 1, v = b;
    const y = -0.22 * petalThick(v) * Math.pow(Math.max(0, 1 - u * u), 0.8) + droop(v);
    return { p: [u * petalHalfW(v), y, v * PETAL_LEN], c: [0.62, 0.55, 0.55], t: [a, v] };
  }, 0.04, 4);
  return merge([top, bottom]);
}

// 붉은 바탕에 연분홍 점박이. 뿌리 쪽은 어둡고 끝은 밝고, 가장자리는 짙어요. (점은 각진 모양이라 저폴리 질감과 어울려요)
function petalTexture() {
  const S = 512;
  const c = document.createElement('canvas');
  c.width = c.height = S;
  const ctx = c.getContext('2d');
  const grd = ctx.createLinearGradient(0, S, 0, 0);   // 아래 = 뿌리(어둡게) → 위 = 끝(밝게)
  grd.addColorStop(0, '#6e1310'); grd.addColorStop(0.35, '#a52720'); grd.addColorStop(0.75, '#c03a2c'); grd.addColorStop(1, '#cf4a38');
  ctx.fillStyle = grd; ctx.fillRect(0, 0, S, S);
  const edge = ctx.createLinearGradient(0, 0, S, 0);   // 가장자리가 안쪽보다 짙게
  edge.addColorStop(0, 'rgba(50,5,5,.42)'); edge.addColorStop(0.18, 'rgba(50,5,5,0)'); edge.addColorStop(0.82, 'rgba(50,5,5,0)'); edge.addColorStop(1, 'rgba(50,5,5,.42)');
  ctx.fillStyle = edge; ctx.fillRect(0, 0, S, S);
  ctx.strokeStyle = 'rgba(60,6,6,.22)'; ctx.lineWidth = 3;   // 결: 길이 방향 은은한 줄
  for (let i = 0; i < 9; i++) { const x = S * (0.12 + i * 0.095); ctx.beginPath(); ctx.moveTo(x + (h32(i, 1, 9) - 0.5) * 20, S); ctx.lineTo(S * 0.5 + (x - S * 0.5) * 0.7, 0); ctx.stroke(); }
  const blob = (cx, cy, r, seed) => {   // 각진 점 하나
    ctx.beginPath();
    for (let k = 0; k < 7; k++) {
      const a = (k / 7) * TAU, rr = r * (0.72 + h32(seed, k, 4) * 0.5);
      if (k) ctx.lineTo(cx + Math.cos(a) * rr, cy + Math.sin(a) * rr * 0.85); else ctx.moveTo(cx + Math.cos(a) * rr, cy + Math.sin(a) * rr * 0.85);
    }
    ctx.closePath();
  };
  for (let i = 0; i < 78; i++) {
    const x = (0.06 + h32(i, 1, 5) * 0.88) * S, y = (0.04 + h32(i, 2, 5) * 0.92) * S, r = 8 + Math.pow(h32(i, 3, 5), 1.6) * 22;
    ctx.fillStyle = 'rgba(95,12,10,.28)'; blob(x, y, r * 1.22, i); ctx.fill();   // 점 둘레 어두운 그림자
    ctx.fillStyle = 'rgba(236,142,118,' + (0.7 + h32(i, 4, 5) * 0.25).toFixed(2) + ')'; blob(x, y, r, i + 100); ctx.fill();
    ctx.fillStyle = 'rgba(248,182,160,.55)'; blob(x - r * 0.12, y - r * 0.12, r * 0.55, i + 200); ctx.fill();   // 점 안쪽 하이라이트
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 2;
  return t;
}

// ================= 가운데 입: 두툼한 테두리 + 목구멍 + 이빨 세 겹 =================
// 단면(반지름, 높이)을 한 바퀴 돌려서 만든 그릇 모양: 바깥벽 → 테두리 윗면 → 안쪽벽 → 어두운 목구멍
function mouthGeometry() {
  const prof = [[1.78, 0.0], [1.7, 0.3], [1.44, 0.62], [1.12, 0.72], [0.98, 0.58], [0.9, 0.24], [0.66, -0.16], [0.44, -0.34], [0.001, -0.38]].map(([r, y]) => new THREE.Vector2(r, y));
  const g = new THREE.LatheGeometry(prof, 10).toNonIndexed();
  g.deleteAttribute('uv');
  g.computeVertexNormals();
  const p = g.attributes.position, n = p.count, col = new Float32Array(n * 3);
  const mix = (a, b, t) => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];
  for (let i = 0; i < n; i += 3) {
    let cr = 0, cy = 0;   // 삼각형 중심의 반지름 · 높이로 색을 정해요
    for (let k = 0; k < 3; k++) { cr += Math.hypot(p.getX(i + k), p.getZ(i + k)) / 3; cy += p.getY(i + k) / 3; }
    let c;
    if (cr > 1.3) c = mix([0.42, 0.07, 0.07], [0.62, 0.14, 0.12], clamp(cy / 0.7, 0, 1));              // 바깥벽: 아래 짙게 → 위 밝게
    else if (cy > 0.6) c = [0.7, 0.2, 0.16];                                                              // 테두리 윗면
    else c = mix([0.05, 0.005, 0.01], [0.4, 0.07, 0.08], clamp((cy + 0.38) / 0.9, 0, 1));                 // 안쪽: 깊을수록 시커멓게
    const f = 1 + (h32(i, 3, 41) - 0.5) * 0.14;
    for (let k = 0; k < 3; k++) { col[(i + k) * 3] = c[0] * f; col[(i + k) * 3 + 1] = c[1] * f; col[(i + k) * 3 + 2] = c[2] * f; }
  }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  return g;
}
function mouthDetails() {   // 테두리 사마귀 돌기 + 안쪽으로 모이는 이빨 세 겹
  const list = [];
  for (let i = 0; i < 18; i++) {
    const a = (i / 18) * TAU + (h32(i, 1, 51) - 0.5) * 0.2, r = 1.2 + (h32(i, 2, 51) - 0.5) * 0.2;
    list.push(bake(new THREE.IcosahedronGeometry(0.08 + h32(i, 3, 51) * 0.07, 0), 0xd68a7c, [Math.sin(a) * r, 0.7, Math.cos(a) * r], [0, a, 0], [1, 0.7, 1], 0.1, i));
  }
  const ring = (n, rBase, yBase, rTip, yTip, rad, seed, off) => {
    for (let i = 0; i < n; i++) {
      const a = (i / n) * TAU + off + (h32(i, seed, 61) - 0.5) * 0.18;
      const k = 0.85 + h32(i, seed, 62) * 0.3;   // 이빨마다 길이가 조금씩 달라요
      const B = [Math.sin(a) * rBase, yBase, Math.cos(a) * rBase];
      const T = [Math.sin(a) * lerp(rBase, rTip, k), lerp(yBase, yTip, k), Math.cos(a) * lerp(rBase, rTip, k)];
      list.push(spike(B, T, rad, 0xb59f74, 0xf7f0de));
    }
  };
  ring(18, 0.93, 0.46, 0.6, 1.08, 0.085, 1, 0);
  ring(13, 0.66, 0.02, 0.32, 0.62, 0.072, 2, 0.2);
  ring(8, 0.42, -0.22, 0.16, 0.3, 0.06, 3, 0.4);
  return merge(list);
}

// ================= 바닥: 잎 · 풀 · 이끼 · 돌 =================
function baseGeometry() {
  const list = [];
  for (let i = 0; i < 16; i++) {   // 큰 잎: 꽃 둘레로 방사형, 끝이 위로 들렸다 살짝 처짐
    const a = (i / 16) * TAU + (h32(i, 1, 71) - 0.5) * 0.3, rr = 1.7 + h32(i, 2, 71) * 1.8, len = 1.5 + h32(i, 3, 71) * 1.0;
    list.push(place(leafGeometry(len, 0.42 + h32(i, 4, 71) * 0.18, 0x1d4a20, 0x52a444, i), [Math.sin(a) * rr, 0.1 + h32(i, 5, 71) * 0.12, Math.cos(a) * rr], [-0.12 - h32(i, 6, 71) * 0.28, a, 0], [1, 1, 1]));
  }
  for (let i = 0; i < 44; i++) {   // 풀잎
    const a = h32(i, 1, 73) * TAU, rr = 2.2 + h32(i, 2, 73) * 3.4, h = 0.5 + h32(i, 3, 73) * 0.8, lean = (h32(i, 4, 73) - 0.5) * 0.5, la = h32(i, 5, 73) * TAU;
    const bx = Math.sin(a) * rr, bz = Math.cos(a) * rr;
    list.push(spike([bx, 0, bz], [bx + Math.sin(la) * lean, h, bz + Math.cos(la) * lean], 0.06 + h32(i, 6, 73) * 0.03, 0x2c6428, 0x73b84e));
  }
  for (let i = 0; i < 5; i++) {   // 이끼 더미
    const a = h32(i, 1, 75) * TAU, rr = 2.4 + h32(i, 2, 75) * 2.2;
    list.push(bake(new THREE.IcosahedronGeometry(0.55, 0), 0x2f6030, [Math.sin(a) * rr, 0.06, Math.cos(a) * rr], [0, a, 0], [1.3, 0.38, 1.1], 0.12, i + 80));
  }
  list.push(bake(new THREE.IcosahedronGeometry(0.5, 0), 0x7a736c, [-3.2, 0.15, 2.1], [0.3, 0.8, 0.1], [1.25, 0.7, 0.95], 0.1, 90));
  list.push(bake(new THREE.IcosahedronGeometry(0.34, 0), 0x6a645e, [3.5, 0.1, -1.3], [0.1, 0.2, 0.5], [1, 0.7, 1.2], 0.1, 91));
  list.push(bake(new THREE.IcosahedronGeometry(0.26, 0), 0x827a72, [1.2, 0.08, 4.2], [0.4, 0.1, 0.2], [1.1, 0.7, 1], 0.1, 92));
  return merge(list);
}

let SHARED = null;
function shared() {
  if (SHARED) return SHARED;
  SHARED = {
    petalGeo: petalGeometry(),
    petalTex: petalTexture(),
    mouthGeo: mouthGeometry(),
    detailGeo: mouthDetails(),
    baseGeo: baseGeometry(),
    glowGeo: new THREE.CircleGeometry(1, 14).rotateX(-Math.PI / 2),
    vcMat: new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide }),
    dot: softDotTexture(64),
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
  body.add(shadowBlob(5.2, 0.5));
  body.add(new THREE.Mesh(S.baseGeo, S.vcMat));

  const core = new THREE.Group();   // 입 부분(부풀 때 커져요)
  core.position.y = HINGE_Y;
  core.add(new THREE.Mesh(S.mouthGeo, S.vcMat), new THREE.Mesh(S.detailGeo, S.vcMat));
  const glowMat = new THREE.MeshBasicMaterial({ color: 0xffe14a, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, fog: false });
  const glow = new THREE.Mesh(S.glowGeo, glowMat);
  glow.position.y = 0.78; glow.scale.setScalar(1.0);
  core.add(glow);
  body.add(core);

  const petalMat = new THREE.MeshLambertMaterial({ map: S.petalTex, vertexColors: true, side: THREE.DoubleSide });   // 마리마다 따로(시들 때 색 · 맞을 때 번쩍임)
  const petals = [];
  const a0 = (h32(id, 1, 2) - 0.5) * 0.3;
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * TAU + a0;
    const pivot = new THREE.Group();
    pivot.position.set(Math.sin(a) * HINGE_R, HINGE_Y, Math.cos(a) * HINGE_R);
    pivot.rotation.order = 'YXZ';
    pivot.rotation.y = a;
    const m = new THREE.Mesh(S.petalGeo, petalMat);
    m.scale.set(0.95 + h32(id, i, 4) * 0.12, 0.95 + h32(id, i, 7) * 0.12, 0.95 + h32(id, i, 5) * 0.1);
    pivot.add(m);
    body.add(pivot);
    petals.push(pivot);
  }
  root.userData.rig = { body, core, petals, petalMat, glowMat, glow, open: 0, atkT: -1, burst: true, flash: 0, t: h32(id, 7, 7) * 20 };
  return root;
}

// ================= 꽃가루 이펙트 =================
// 세 겹: (1) 알갱이 — 뿜을 때 사방으로 퍼져 나가요 (2) 구름 — 크고 흐릿한 노란 덩어리들이 부풀며 번져요 (3) 꽃이 열려 있는 동안 입에서 피어오르는 작은 꽃가루
const FX_N = 150, PUFF_N = 16, AMB_N = 28, FX_LIFE = 1.8;
function makeFx(scene) {
  const S = shared();
  const mk = (n, size, opacity, color) => {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 3), 3));
    const mat = new THREE.PointsMaterial({ map: S.dot, color, size, sizeAttenuation: true, transparent: true, opacity: 0, depthWrite: false });
    const pts = new THREE.Points(geo, mat);
    pts.frustumCulled = false; pts.visible = false;
    scene.add(pts);
    return { pts, geo, mat, base: opacity };
  };
  return {
    motes: mk(FX_N, 2.6, 0.62, 0xf3d426), puffs: mk(PUFF_N, 9.5, 0.2, 0xf0d23a), amb: mk(AMB_N, 1.5, 0.55, 0xf7e04a),
    t: -1, ox: 0, oy: 0, oz: 0, amb_level: 0,
    dir: new Float32Array(FX_N * 3), dist: new Float32Array(FX_N), delay: new Float32Array(FX_N), up: new Float32Array(FX_N),
    pdir: new Float32Array(PUFF_N * 2), pdist: new Float32Array(PUFF_N), pup: new Float32Array(PUFF_N),
  };
}
function emitFx(fx, ox, oy, oz) {
  fx.t = 0; fx.ox = ox; fx.oy = oy; fx.oz = oz;
  for (let i = 0; i < FX_N; i++) {
    const a = Math.random() * TAU;
    fx.dir[i * 3] = Math.sin(a); fx.dir[i * 3 + 2] = Math.cos(a);
    fx.dist[i] = R.AGGRO_DIST * (0.5 + Math.random() * 0.5);   // 퍼지는 거리 = 꽃가루 맞는 범위(인식거리)
    fx.delay[i] = Math.random() * 0.25;
    fx.up[i] = 0.15 + Math.random() * 0.6;
  }
  for (let i = 0; i < PUFF_N; i++) {
    const a = ((i + Math.random() * 0.8) / PUFF_N) * TAU;
    fx.pdir[i * 2] = Math.sin(a); fx.pdir[i * 2 + 1] = Math.cos(a);
    fx.pdist[i] = R.AGGRO_DIST * (0.35 + Math.random() * 0.5);
    fx.pup[i] = 0.5 + Math.random() * 1.6;
  }
  fx.motes.pts.visible = true; fx.puffs.pts.visible = true;
}
function updateFx(fx, dt, groundAt) {
  if (fx.t < 0) return;
  fx.t += dt;
  if (fx.t >= FX_LIFE) { fx.t = -1; for (const o of [fx.motes, fx.puffs]) { o.pts.visible = false; o.mat.opacity = 0; } return; }
  const k = fx.t / FX_LIFE, env = k < 0.12 ? k / 0.12 : 1 - (k - 0.12) / 0.88;
  fx.motes.mat.opacity = env * fx.motes.base;
  fx.puffs.mat.opacity = env * fx.puffs.base;
  const p = fx.motes.geo.attributes.position.array;
  for (let i = 0; i < FX_N; i++) {
    const tt = clamp((fx.t - fx.delay[i]) / (FX_LIFE - 0.3), 0, 1), e = 1 - (1 - tt) * (1 - tt);
    p[i * 3] = fx.ox + fx.dir[i * 3] * fx.dist[i] * e;
    p[i * 3 + 2] = fx.oz + fx.dir[i * 3 + 2] * fx.dist[i] * e;
    const gy = groundAt ? groundAt(p[i * 3], p[i * 3 + 2]) : fx.oy - 1;
    p[i * 3 + 1] = Math.max(gy + 0.6, fx.oy) + fx.up[i] * e * fx.dist[i] * 0.12 + 0.9 * tt;
  }
  fx.motes.geo.attributes.position.needsUpdate = true;
  const q = fx.puffs.geo.attributes.position.array, ee = 1 - (1 - clamp(k * 1.15, 0, 1)) * (1 - clamp(k * 1.15, 0, 1));
  for (let i = 0; i < PUFF_N; i++) {
    q[i * 3] = fx.ox + fx.pdir[i * 2] * fx.pdist[i] * ee;
    q[i * 3 + 2] = fx.oz + fx.pdir[i * 2 + 1] * fx.pdist[i] * ee;
    const gy = groundAt ? groundAt(q[i * 3], q[i * 3 + 2]) : fx.oy - 1;
    q[i * 3 + 1] = Math.max(gy + 1.3, fx.oy) + fx.pup[i] * ee + 0.8 * k;
  }
  fx.puffs.geo.attributes.position.needsUpdate = true;
}
function updateAmbient(fx, t, level, ox, oy, oz) {   // 꽃이 열려 있는 동안 입에서 천천히 피어오르는 꽃가루 (level = 0~1)
  const on = level > 0.02;
  fx.amb.pts.visible = on;
  if (!on) return;
  fx.amb.mat.opacity = level * fx.amb.base;
  const p = fx.amb.geo.attributes.position.array;
  for (let i = 0; i < AMB_N; i++) {
    const ph = (t * 0.28 + i / AMB_N) % 1, a = i * 2.4 + t * 0.6, r = 0.25 + ph * 1.5;
    p[i * 3] = ox + Math.sin(a) * r; p[i * 3 + 1] = oy + ph * 3.0; p[i * 3 + 2] = oz + Math.cos(a) * r;
  }
  fx.amb.geo.attributes.position.needsUpdate = true;
}

// ================= 서버가 보낸 라플레시아를 화면에 그리기 =================
const ANIM_DIST = 140;    // 이 거리(m)보다 멀면 모션 계산을 건너뛰어요
const CULL_DIST = 230;    // 이보다 멀면 그리지 않아요
const BAR_W = 1.9, BAR_H = 0.15, BAR_Y = 3.4;
const fallCurve = (k) => k >= 1 ? 1 : k * k * (3 - 2 * k);

export function createRafflesiaWorld({ scene, camera, T, WATER_LEVEL }) {
  const S = shared();
  const map = new Map();   // id -> { obj, bar, fx, x, z, ry, hp, atkN, mode, dying, dd, first }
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
    scene.remove(e.obj, e.bar, e.fx.motes.pts, e.fx.puffs.pts, e.fx.amb.pts);
    const rig = e.obj.userData.rig;
    rig.petalMat.dispose(); rig.glowMat.dispose();   // 마리마다 따로 만든 재질만 치워요 (나머지는 공유)
    for (const o of [e.fx.motes, e.fx.puffs, e.fx.amb]) { o.geo.dispose(); o.mat.dispose(); }
  }

  // 서버가 보낸 목록: [id, x, z, 방향, mode, hp, 공격횟수]
  function onSnapshot(list) {
    const seen = new Set();
    for (const [id, x, z, ry, mode, hp, atkN] of list) {
      seen.add(id);
      let e = map.get(id);
      if (!e) {
        const obj = buildPlant(id);
        obj.position.set(x, groundAt(x, z) - 0.05, z);
        obj.rotation.y = ry;
        const bar = makeBar();
        const fx = makeFx(scene);
        scene.add(obj, bar);
        e = { obj, bar, fx, x, z, ry, hp, atkN, mode, dying: false, dd: 0, first: true };
        map.set(id, e);
        if (mode === 3) { e.dying = true; e.dd = R.DEATH_FALL; }   // 이미 죽어 있는 걸 늦게 봤을 때는 곧바로 쓰러진 모습
      }
      const rig = e.obj.userData.rig;
      e.x = x; e.z = z; e.ry = ry;
      if (mode === 3) { if (!e.dying) { e.dying = true; e.dd = 0; rig.atkT = -1; } }
      else if (e.dying) {   // 다시 살아남(리스폰): 자세 되돌리기
        e.dying = false; e.dd = 0; rig.open = 0; rig.petalMat.color.setRGB(1, 1, 1);
        rig.body.scale.setScalar(R.SIZE); e.obj.position.y = groundAt(x, z) - 0.05;
      }
      if (hp < e.hp) rig.flash = 0.18;   // 맞음 → 붉게 번쩍
      if (atkN !== e.atkN) { rig.atkT = 0; rig.burst = false; e.atkN = atkN; }   // 부풀었다가 꽃가루를 뿜는 모션 시작
      e.mode = mode;
      e.hp = hp;
    }
    for (const [id, e] of map) {
      if (seen.has(id)) continue;
      dispose(e);   // 죽었거나 멀어짐
      map.delete(id);
    }
  }

  function update(dt) {
    for (const e of map.values()) {
      const rig = e.obj.userData.rig;
      updateFx(e.fx, dt, groundAt);   // 꽃가루는 꽃이 안 보여도 끝까지 날려요
      const cx = e.x - camera.position.x, cz = e.z - camera.position.z, d2 = cx * cx + cz * cz;
      e.obj.visible = d2 < CULL_DIST * CULL_DIST;
      if (!e.obj.visible) { e.bar.visible = false; e.fx.amb.pts.visible = false; continue; }
      const near = d2 < ANIM_DIST * ANIM_DIST;
      if (!near && !e.first && !e.dying) { e.bar.visible = false; e.fx.amb.pts.visible = false; continue; }
      rig.t += dt;
      e.obj.rotation.y += angDiff(e.obj.rotation.y, e.ry) * Math.min(1, dt * 8);

      // ---- 열림 정도: 사람을 인식하면(mode 1) 활짝, 아니면 봉오리 ----
      const target = (e.mode === 1 && !e.dying) ? 1 : 0;
      rig.open += (target - rig.open) * (1 - Math.exp(-(target ? 3.2 : 1.6) * dt));
      if (e.first) { rig.open = target; e.first = false; }

      // ---- 꽃가루 모션: 부풀기(WINDUP) → 뿜기 → 가라앉기 ----
      const mouthY = e.obj.position.y + (HINGE_Y + 0.7) * R.SIZE;
      let swell = 0, glow = 0;
      if (rig.atkT >= 0 && !e.dying) {
        rig.atkT += dt;
        const W = R.ATTACK_WINDUP;
        if (rig.atkT < W) swell = smooth01(rig.atkT / W);
        else {
          if (!rig.burst) {   // 뿜는 순간 (서버가 중독·멀미를 거는 때와 같아요)
            rig.burst = true;
            emitFx(e.fx, e.x, mouthY, e.z);
          }
          const r = (rig.atkT - W) / 0.55;
          swell = Math.max(0, 1 - r) * 0.85;
          glow = Math.max(0, 1 - (rig.atkT - W) / 0.6);
          if (r >= 1) rig.atkT = -1;
        }
      }
      updateAmbient(e.fx, rig.t, e.dying ? 0 : smoothstep(0.55, 1, rig.open), e.x, mouthY, e.z);

      // ---- 꽃잎 각도 ----
      let fall = 0;
      if (e.dying) { e.dd += dt; fall = fallCurve(e.dd / R.DEATH_FALL); }
      for (let i = 0; i < 5; i++) {
        const oi = smooth01(clamp(rig.open * 1.3 - i * 0.06, 0, 1));
        let ang = lerp(CLOSED_ANG, OPEN_ANG, oi);
        ang += 0.3 * swell;   // 부풀 때 꽃잎이 위로 휘어요
        ang += (rig.open > 0.5 ? 0.035 : 0.02) * Math.sin(rig.t * 1.6 + i * 1.3);   // 살랑살랑 / 봉오리는 숨쉬듯
        if (e.dying) ang = lerp(ang, -0.1, fall);   // 시들어 축 처짐
        rig.petals[i].rotation.x = -ang;
      }
      // ---- 입 부분 ----
      const cs = 1 + 0.32 * swell;
      rig.core.scale.set(cs, 1 + 0.12 * swell - 0.4 * fall, cs);
      rig.glowMat.opacity = glow * 0.85;
      rig.glow.scale.setScalar(1.0 + 0.6 * glow);

      // ---- 색: 맞으면 붉게 번쩍, 죽으면 갈색으로 시듦 ----
      if (rig.flash > 0) rig.flash -= dt;
      const fl = rig.flash > 0 ? rig.flash / 0.18 : 0;
      rig.petalMat.emissive.setRGB(0.55 * fl, 0.05 * fl, 0.02 * fl);
      if (e.dying) {
        const c = lerp(1, 0.3, fall);
        rig.petalMat.color.setRGB(c, c * 0.92, c * 0.85);
        rig.body.scale.set(R.SIZE, R.SIZE * (1 - 0.35 * fall), R.SIZE);
        e.bar.visible = false;
        continue;
      }

      // ---- 체력바: 맞아서 체력이 줄었을 때만 머리 위에 표시 (카메라를 향함) ----
      const show = e.hp < R.HP;
      e.bar.visible = show;
      if (show) {
        const ratio = clamp(e.hp / R.HP, 0, 1);
        e.bar.position.set(e.x, e.obj.position.y + BAR_Y * (R.SIZE / 0.85), e.z);
        e.bar.quaternion.copy(camera.quaternion);
        const fg = e.bar.userData.fg;
        fg.scale.x = Math.max(0.001, BAR_W * ratio);
        fg.position.x = -BAR_W / 2 + (BAR_W * ratio) / 2;
      }
    }
  }

  return { onSnapshot, update };
}
