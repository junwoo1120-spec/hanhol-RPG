// 피라미드 (서버와 브라우저가 같이 쓰는 순수 계산 파일 — THREE 를 쓰지 않아요)
//
// 흐름
//  1) 사막 한가운데에 거대한 피라미드가 땅 속에 묻혀 있고, 맨 꼭대기(황금 꼭대기돌)만 살짝 튀어나와 있어요.
//  2) 그 앞(시작마을 쪽 = 서쪽 면 앞)에 불 없는 횃불 막대기 12개가 일직선으로 꽂혀 있어요.
//     '미라 머리'를 가진 사람이 막대기에 다가가 E 로 하나씩 올려요 (여러 명이 나눠서 넣어도 돼요).
//  3) 12개가 다 차면 사막이 울리고(RUMBLE_SEC), 피라미드가 드드드 솟아올라요(RISE_SEC).
//  4) 다 솟으면 서쪽 면 아래의 문 앞으로 가서 안으로 들어가요. 안은 땅 밑 따로 떨어진 공간(INT Y)의 미로이고,
//     한가운데에 파라오의 방이 있고, 방 한가운데 세워진 큰 황금 관 속에 파라오가 잠들어 있어요. 미로에는 미라가 살아요.
//  5) 관 가까이(WAKE_DIST) 처음 다가가면 파라오가 깨어나요: 관 뚜껑이 쓰러지고 파라오가 걸어 나오는 컷씬. (싸우는 AI 는 나중에)
//
// 수치(크기·시간·미로 크기 등)는 아래 PYRAMID 에서 바꾸면 서버와 화면이 같이 따라가요.

import { makeDesertZone } from './monster-zones.mjs';
import { h32 } from './goblin-ai.mjs';

export const PYRAMID = {
  SLOTS: 12,                 // 횃불 막대기 수 = 필요한 미라 머리 수
  HEAD_ITEM: 'mummy_head',   // 막대기에 올리는 아이템 (items.mjs)

  // ---- 겉모습 (m) ----
  HALF: 72,                  // 바닥 한 변의 절반 → 한 변 144m
  HEIGHT: 108,               // 높이
  TIP_SHOW: 9,               // 묻혀 있을 때 땅 위로 보이는 꼭대기 높이 (황금 꼭대기돌)
  SOLID_HALF: 69.5,          // 걸을 때 막히는 정사각형 한 변의 절반 (비탈이 땅과 만나는 곳)
  KEEP_OUT: 135,             // 사막 몬스터(미라·자칼·전갈)가 이 반지름 안에는 안 살아요

  // ---- 횃불 막대기 ----
  TORCH_GAP: 6,              // 막대기 사이 간격
  TORCH_OFF: 20,             // 피라미드 서쪽 면에서 이만큼 앞에 일직선으로 세워요
  TORCH_H: 3.4,              // 막대기 높이
  TORCH_REACH: 4.2,          // 이 거리 안에서 E 로 머리를 올려요

  // ---- 문(서쪽 면 아래 돌문) ----
  GATE_HALF_W: 7.5, GATE_DEPTH: 12, GATE_H: 13, DOOR_W: 5.2, DOOR_H: 9, GATE_FRONT: 2,

  // ---- 솟아오르는 연출 (초) ----
  RUMBLE_SEC: 4,             // 12개가 다 차고, 사막이 울리기만 하는 시간
  RISE_SEC: 18,              // 솟아오르는 시간
  SETTLE_SEC: 6,             // 다 솟은 뒤 흔들림이 잦아드는 시간

  // ---- 안쪽 미로 ----
  INT_Y: -600,               // 미로 바닥 높이 (동굴 -250 과 겹치지 않게 아주 깊이)
  TILE: 6,                   // 한 칸 크기(m): 복도 폭 = 한 칸
  GRID: 21,                  // 미로 가로·세로 칸 수 (홀수). 21 → 126m
  ROOM_LO: 7, ROOM_HI: 13,   // 가운데 파라오의 방이 차지하는 칸 범위 (7칸 × 7칸 = 42m)
  WALL_H: 13,                // 복도 천장 높이
  ROOM_H: 24,                // 파라오의 방 천장 높이
  ENEMIES: 12,               // 미로에 사는 미라 수
  GUARDS: 2,                 // 파라오의 방에 서 있는 미라 수
  WAKE_DIST: 16,             // 관에서 이 거리 안으로 들어오면 파라오가 깨어나요
  COFFIN_DZ: -2,             // 관 자리: 방 한가운데에서 북쪽(-z)으로 이만큼
};

const TAU = Math.PI * 2;
const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
const ease = (t) => { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); };

// ---------- 솟아오르는 시간표 (서버·화면 공통) ----------
// elapsed = 12번째 머리가 올라간 뒤 지난 시간(초). 돌려주는 값: rise 0→1 (솟은 정도), shake 0~1 (흔들림 세기), done (다 끝남)
export function pyramidPhase(elapsed) {
  const P = PYRAMID;
  if (!(elapsed >= 0)) return { rise: 0, shake: 0, dust: 0, done: false, started: false };
  if (elapsed < P.RUMBLE_SEC) {
    const k = elapsed / P.RUMBLE_SEC;
    return { rise: 0, shake: 0.25 + 0.55 * k, dust: 0.2 + 0.5 * k, done: false, started: true };
  }
  const e = elapsed - P.RUMBLE_SEC;
  if (e < P.RISE_SEC) return { rise: ease(e / P.RISE_SEC), shake: 0.95 - 0.1 * (e / P.RISE_SEC), dust: 1, done: false, started: true };
  const s = e - P.RISE_SEC;
  if (s < P.SETTLE_SEC) { const k = 1 - s / P.SETTLE_SEC; return { rise: 1, shake: 0.85 * k * k, dust: 0.9 * k, done: false, started: true }; }
  return { rise: 1, shake: 0, dust: 0, done: true, started: true };
}
export const riseTotalSec = () => PYRAMID.RUMBLE_SEC + PYRAMID.RISE_SEC;   // 이 시간이 지나면 서버가 '다 솟음'으로 바꿔요

// ---------- 위치: 사막 한가운데의 평평한 곳 ----------
// 사막 땅의 무게중심 근처에서, 피라미드 + 횃불 줄이 들어갈 만큼 사막이고 가장 평평한 곳을 골라요.
const SITE_CACHE = new Map();
export function findPyramidSite(T, seed, WATER_LEVEL, PLAY_RADIUS, V = { x: 0, z: 0 }) {
  const key = ((Number(seed) | 0) || 1) + ':' + PLAY_RADIUS;
  if (SITE_CACHE.has(key)) return SITE_CACHE.get(key);
  const P = PYRAMID;
  let site = null;
  const dz = makeDesertZone(T, WATER_LEVEL, PLAY_RADIUS, V);
  if (dz) {
    const B = P.HALF, west = B + P.TORCH_OFF + 8;
    const cands = [{ x: dz.cx, z: dz.cz, pen: 0 }];
    for (let r = 20; r <= 260; r += 20) for (let a = 0; a < 360; a += 20) cands.push({ x: dz.cx + Math.cos(a * Math.PI / 180) * r, z: dz.cz + Math.sin(a * Math.PI / 180) * r, pen: r * 0.03 });
    let best = null;
    for (const c of cands) {
      const cx = Math.round(c.x), cz = Math.round(c.z);
      let lo = 1e9, hi = -1e9, ok = true;
      for (let dx = -west; dx <= B + 6 && ok; dx += 12) for (let dzz = -B - 6; dzz <= B + 6; dzz += 12) {
        const x = cx + dx, z = cz + dzz;
        if (Math.hypot(x, z) > PLAY_RADIUS - 40 || T.biome(x, z) !== 'desert') { ok = false; break; }
        const h = T.height(x, z);
        if (h < WATER_LEVEL + 2.5) { ok = false; break; }
        if (h < lo) lo = h; if (h > hi) hi = h;
      }
      if (!ok) continue;
      const score = (hi - lo) + c.pen;
      if (!best || score < best.score) best = { x: cx, z: cz, lo, hi, score };
    }
    if (best) {
      const baseY = best.lo - 3;
      site = { x: best.x, z: best.z, baseY, apexY: baseY + P.HEIGHT, groundY: T.height(best.x, best.z), flat: best.hi - best.lo };
    }
  }
  SITE_CACHE.set(key, site);
  return site;
}

// 사막 몬스터가 피라미드 가까이에 자리 잡지 않게 하는 판정기 (jackal/scorpion/mummy 의 makeSpawns 가 써요)
export function makeKeepOut(T, seed, WATER_LEVEL, PLAY_RADIUS, V) {
  let site = null;
  try { site = findPyramidSite(T, seed, WATER_LEVEL, PLAY_RADIUS, V); } catch (e) { site = null; }
  if (!site) return () => false;
  const r2 = PYRAMID.KEEP_OUT * PYRAMID.KEEP_OUT;
  return (x, z) => (x - site.x) * (x - site.x) + (z - site.z) * (z - site.z) < r2;
}

// ---------- 횃불 막대기 12개: 서쪽 면 앞에 일직선 (z 방향으로 늘어섬) ----------
export function torchPositions(site, T) {
  const P = PYRAMID, out = [];
  const x = site.x - P.HALF - P.TORCH_OFF;
  for (let i = 0; i < P.SLOTS; i++) {
    const z = site.z + (i - (P.SLOTS - 1) / 2) * P.TORCH_GAP;
    out.push({ i, x, z, y: T ? T.height(x, z) : site.groundY });
  }
  return out;
}

// ---------- 문 앞 발판: 여기에 들어서면 안으로 들어가요 ----------
export function gateTrigger(site) {
  const P = PYRAMID;
  return { x: site.x - P.HALF - P.GATE_FRONT - 1.6, z: site.z, r: 2.3 };
}

// ---------- 걸을 때 막힘 (피라미드 몸통 + 문간 건물). 땅 위 플레이어 전용 ----------
function pushRect(x, z, x0, x1, z0, z1, noEast) {
  if (x <= x0 || x >= x1 || z <= z0 || z >= z1) return null;
  const dW = x - x0, dE = x1 - x, dN = z - z0, dS = z1 - z;
  let m = Math.min(dW, noEast ? Infinity : dE, dN, dS);
  if (m === dW) return { x: x0, z };
  if (m === dE) return { x: x1, z };
  if (m === dN) return { x, z: z0 };
  return { x, z: z1 };
}
export function pyramidCollide(site, x, z, r) {
  const P = PYRAMID;
  const S = P.SOLID_HALF + r;
  let p = pushRect(x, z, site.x - S, site.x + S, site.z - S, site.z + S, false);
  if (p) { x = p.x; z = p.z; }
  const gw = P.GATE_HALF_W + r;   // 문간 건물 (서쪽 면에 툭 튀어나온 돌 상자)
  p = pushRect(x, z, site.x - P.HALF - P.GATE_FRONT - r, site.x - P.HALF + P.GATE_DEPTH, site.z - gw, site.z + gw, true);
  if (p) { x = p.x; z = p.z; }
  return { x, z };
}
export const insidePyramidFootprint = (site, x, z, margin = 0) => Math.abs(x - site.x) < PYRAMID.SOLID_HALF + margin && Math.abs(z - site.z) < PYRAMID.SOLID_HALF + margin;
// 솟아오르기 시작할 때 땅 위에 서 있으면 밖으로 내보낼 자리 (가장 가까운 바깥)
export function pyramidEjectPoint(site, x, z) {
  const P = PYRAMID, S = P.SOLID_HALF + 6;
  const dx = x - site.x, dz = z - site.z;
  const a = Math.abs(dx), b = Math.abs(dz);
  if (a > S || b > S) return null;
  if (a >= b) return { x: site.x + Math.sign(dx || -1) * (S + 2), z };
  return { x, z: site.z + Math.sign(dz || -1) * (S + 2) };
}

// ============================================================
// 안쪽 미로 (땅 밑 따로 떨어진 공간)
//  - GRID × GRID 칸. 짝수 칸 = 벽 자리, 홀수 칸 = 복도 자리. 가운데 7×7 칸은 파라오의 방.
//  - 같은 지형 시드면 서버와 브라우저가 항상 같은 미로를 얻어요.
// ============================================================
export function makeInterior(site, seed) {
  const P = PYRAMID, G = P.GRID, TILE = P.TILE, H = (G - 1) / 2;
  const sd = (Number(seed) | 0) || 1;
  let st = (Math.imul(sd, 2654435761) + 12345) >>> 0;
  const rnd = () => { st = (st + 0x6D2B79F5) | 0; let t = Math.imul(st ^ (st >>> 15), 1 | st); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  const ox = site.x, oz = site.z, Y = P.INT_Y;

  const open = Array.from({ length: G }, () => new Uint8Array(G));
  const inRoomT = (i, j) => i >= P.ROOM_LO && i <= P.ROOM_HI && j >= P.ROOM_LO && j <= P.ROOM_HI;
  for (let i = 0; i < G; i++) for (let j = 0; j < G; j++) if (inRoomT(i, j)) open[i][j] = 1;

  // 미로 파기 (깊이 우선): 파라오의 방 칸은 건드리지 않고 바깥 둘레의 복도 칸만 이어요
  const seen = Array.from({ length: G }, () => new Uint8Array(G));
  for (let i = 0; i < G; i++) for (let j = 0; j < G; j++) if (inRoomT(i, j)) seen[i][j] = 1;
  const DIRS = [[2, 0], [-2, 0], [0, 2], [0, -2]];
  const stack = [[1, 1]]; seen[1][1] = 1; open[1][1] = 1;
  while (stack.length) {
    const [ci, cj] = stack[stack.length - 1];
    const nb = [];
    for (const [di, dj] of DIRS) { const ni = ci + di, nj = cj + dj; if (ni >= 1 && ni <= G - 2 && nj >= 1 && nj <= G - 2 && !seen[ni][nj]) nb.push([di, dj]); }
    if (!nb.length) { stack.pop(); continue; }
    const [di, dj] = nb[Math.floor(rnd() * nb.length) % nb.length];
    open[ci + di / 2][cj + dj / 2] = 1; open[ci + di][cj + dj] = 1; seen[ci + di][cj + dj] = 1;
    stack.push([ci + di, cj + dj]);
  }
  // 샛길 조금 (막다른 길만 있으면 지루하니까 벽을 몇 군데 터요). 파라오의 방 둘레 벽은 건드리지 않아요
  const nearRoom = (i, j) => i >= P.ROOM_LO - 1 && i <= P.ROOM_HI + 1 && j >= P.ROOM_LO - 1 && j <= P.ROOM_HI + 1;
  for (let i = 1; i < G - 1; i++) for (let j = 1; j < G - 1; j++) {
    if (open[i][j] || nearRoom(i, j)) continue;
    const horiz = (i % 2 === 0 && j % 2 === 1) && open[i - 1][j] && open[i + 1][j];
    const vert = (i % 2 === 1 && j % 2 === 0) && open[i][j - 1] && open[i][j + 1];
    if ((horiz || vert) && rnd() < 0.13) open[i][j] = 1;
  }
  // 파라오의 방 문: 동쪽(입구 반대편)에 큰 문 하나, 북쪽 또는 남쪽에 작은 문 하나
  const odd = [7, 9, 11, 13];
  const eastJ = odd[Math.floor(rnd() * 4) % 4];
  open[P.ROOM_HI + 1][eastJ] = 1;
  const side = rnd() < 0.5 ? P.ROOM_LO - 1 : P.ROOM_HI + 1, sideI = odd[Math.floor(rnd() * 4) % 4];
  open[sideI][side] = 1;
  const doors = [{ i: P.ROOM_HI + 1, j: eastJ }, { i: sideI, j: side }];

  const isOpenT = (i, j) => i >= 0 && j >= 0 && i < G && j < G && open[i][j] === 1;
  const tileCx = (i) => ox + (i - H) * TILE, tileCz = (j) => oz + (j - H) * TILE;
  const tileOf = (x, z) => [Math.floor((x - ox) / TILE + H + 0.5), Math.floor((z - oz) / TILE + H + 0.5)];
  const isOpen = (x, z) => { const [i, j] = tileOf(x, z); return isOpenT(i, j); };
  const isRoomAt = (x, z) => { const [i, j] = tileOf(x, z); return inRoomT(i, j); };

  // ---- 입구(= 출구) ----
  const EI = 1, EJ = 9;   // 서쪽 가운데 (바깥 문이 서쪽 면이라서)
  const entry = { x: tileCx(EI) + 0.8, y: Y, z: tileCz(EJ), yaw: Math.atan2(-1, 0) };   // yaw: 동쪽(+x)을 바라봄 (main.js teleportTo 가 yaw+π 로 몸을 돌려요)
  entry.yaw = Math.PI / 2;
  const exit = { x: tileCx(EI) - 2.0, y: Y, z: tileCz(EJ), reach: 3.8 };

  // ---- 칸 사이 거리 (입구에서) ----
  function bfs(si, sj) {
    const d = new Int16Array(G * G).fill(-1);
    const q = [[si, sj]]; d[si * G + sj] = 0;
    for (let k = 0; k < q.length; k++) {
      const [ci, cj] = q[k];
      for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const ni = ci + di, nj = cj + dj;
        if (!isOpenT(ni, nj) || d[ni * G + nj] >= 0) continue;
        d[ni * G + nj] = d[ci * G + cj] + 1; q.push([ni, nj]);
      }
    }
    return d;
  }
  const fromEntry = bfs(EI, EJ);

  // ---- 방 안 장식물 (걸을 때 부딪히는 원) ----
  const pillars = [];
  const rc = { x: ox, z: oz };
  for (const [px, pz] of [[-13, -13], [13, -13], [-13, 13], [13, 13], [-13, 0], [13, 0]]) pillars.push({ x: rc.x + px, z: rc.z + pz, r: 1.35, kind: 'column' });
  for (const [px, pz] of [[-8, -8], [8, -8], [-8, 8], [8, 8]]) pillars.push({ x: rc.x + px, z: rc.z + pz, r: 0.9, kind: 'brazier' });
  pillars.push({ x: rc.x, z: rc.z - 17.5, r: 2.3, kind: 'throne' });      // 북쪽 벽 앞 황금 왕좌 (파라오가 앉을 자리)
  const coffin = { x: rc.x, z: rc.z + P.COFFIN_DZ };                       // 파라오가 잠든 큰 황금 관 (세워져 있고 앞(+z)이 열려요)
  pillars.push({ x: coffin.x, z: coffin.z, r: 3.4, kind: 'coffin' });

  // ---- 빛 (벽 횃불 + 방의 화로 + 석관) ----
  const lights = [], wallTorches = [];
  for (let i = 1; i < G; i += 2) for (let j = 1; j < G; j += 2) {
    if (!open[i][j] || inRoomT(i, j)) continue;
    if (h32(i, j, sd + 77) > 0.34 && !(i === EI && j === EJ)) continue;
    const dirs = [[1, 0], [-1, 0], [0, 1], [0, -1]].filter(([di, dj]) => !isOpenT(i + di, j + dj));
    if (!dirs.length) continue;
    const [di, dj] = dirs[Math.floor(h32(i, j, sd + 78) * dirs.length) % dirs.length];
    const x = tileCx(i) + di * (TILE / 2 - 0.4), z = tileCz(j) + dj * (TILE / 2 - 0.4);
    wallTorches.push({ x, y: Y + 4.4, z, di, dj });
    lights.push({ x: x - di * 0.8, y: Y + 4.6, z: z - dj * 0.8, color: 0xffa040, rad: 11, k: 1.5, ti: i, tj: j });
  }
  for (const p of pillars) if (p.kind === 'brazier') lights.push({ x: p.x, y: Y + 2.4, z: p.z, color: 0x5fe6ff, rad: 15, k: 1.4, ti: P.ROOM_LO + 3, tj: P.ROOM_LO + 3, room: true });
  lights.push({ x: coffin.x, y: Y + 5, z: coffin.z + 3, color: 0xffd25a, rad: 22, k: 1.7, ti: 10, tj: 10, room: true });
  lights.push({ x: rc.x, y: Y + 6, z: rc.z - 17.5, color: 0xffb040, rad: 16, k: 1.2, ti: 10, tj: 7, room: true });

  // ---- 미라 시작 위치 ----
  const spawns = [];
  const cells = [];
  for (let i = 1; i < G; i += 2) for (let j = 1; j < G; j += 2) {
    if (!open[i][j] || inRoomT(i, j)) continue;
    if (fromEntry[i * G + j] < 7) continue;   // 입구 근처에는 안 둬요
    cells.push([i, j, h32(i, j, sd + 88)]);
  }
  cells.sort((a, b) => a[2] - b[2]);
  for (let gap = 3.2; gap >= 1.2 && spawns.length < P.ENEMIES; gap -= 0.4) {
    for (const [i, j] of cells) {
      if (spawns.length >= P.ENEMIES) break;
      const x = tileCx(i), z = tileCz(j);
      if (spawns.every((s) => Math.hypot(s.x - x, s.z - z) >= gap * TILE) && !spawns.some((s) => s.i === i && s.j === j)) spawns.push({ x, z, i, j });
    }
  }
  for (let k = 0; k < P.GUARDS; k++) spawns.push({ x: rc.x + (k ? 6 : -6), z: rc.z + 14, i: 10, j: 12, guard: true });   // 파라오의 방 남쪽에 서 있는 미라

  // ---- 충돌 ----
  const wallAt = (i, j) => !isOpenT(i, j);
  function collide(x, z, pr) {
    for (let it = 0; it < 4; it++) {
      const [ti, tj] = tileOf(x, z);
      for (let di = -1; di <= 1; di++) for (let dj = -1; dj <= 1; dj++) {
        const i = ti + di, j = tj + dj;
        if (!wallAt(i, j)) continue;
        const x0 = tileCx(i) - TILE / 2, x1 = x0 + TILE, z0 = tileCz(j) - TILE / 2, z1 = z0 + TILE;
        const qx = clamp(x, x0, x1), qz = clamp(z, z0, z1);
        const dx = x - qx, dz = z - qz, d = Math.hypot(dx, dz);
        if (d >= pr) continue;
        if (d > 1e-6) { x = qx + dx / d * pr; z = qz + dz / d * pr; }
        else { const m = Math.min(x - x0, x1 - x, z - z0, z1 - z); if (m === x - x0) x = x0 - pr; else if (m === x1 - x) x = x1 + pr; else if (m === z - z0) z = z0 - pr; else z = z1 + pr; }
      }
      for (const p of pillars) {
        const dx = x - p.x, dz = z - p.z, d = Math.hypot(dx, dz), m = p.r + pr;
        if (d < m) { const u = d > 1e-4 ? 1 / d : 0; x = p.x + (u ? dx * u : 1) * m; z = p.z + (u ? dz * u : 0) * m; }
      }
    }
    return { x, z };
  }
  const floorAt = () => Y;
  const ceilAt = (x, z) => Y + (isRoomAt(x, z) ? P.ROOM_H : P.WALL_H);
  function clampCamera(x, y, z) {
    const c = collide(x, z, 0.8);
    return { x: c.x, y: Math.min(ceilAt(c.x, c.z) - 0.6, Math.max(Y + 0.5, y)), z: c.z };
  }

  // ---- 길찾기 (미라가 벽을 돌아서 쫓아오게) ----
  const distCache = new Map();   // 목표 칸 → { t, d }
  function distFrom(bi, bj, now) {
    const key = bi * G + bj, c = distCache.get(key);
    if (c && now - c.t < 350) return c.d;
    const d = bfs(bi, bj);
    distCache.set(key, { t: now, d });
    if (distCache.size > 24) distCache.delete(distCache.keys().next().value);
    return d;
  }
  const nav = {
    // 두 점 사이 걸어서 가는 거리가 maxDist 안인가 (벽 너머로는 못 알아봐요)
    near(ax, az, bx, bz, maxDist, now = 0) {
      const [ai, aj] = tileOf(ax, az), [bi, bj] = tileOf(bx, bz);
      if (!isOpenT(ai, aj) || !isOpenT(bi, bj)) return false;
      const d = distFrom(bi, bj, now)[ai * G + aj];
      return d >= 0 && d * TILE <= maxDist * 1.7;
    },
    // 목표 쪽으로 step 만큼 한 걸음: 길을 따라 다음 칸 중심으로 가요. { x, z, ry } 를 돌려줘요
    chase(g, tx, tz, step, now = 0) {
      const [ai, aj] = tileOf(g.x, g.z), [bi, bj] = tileOf(tx, tz);
      let gx = tx, gz = tz;
      if (isOpenT(ai, aj) && isOpenT(bi, bj) && (ai !== bi || aj !== bj)) {
        const d = distFrom(bi, bj, now), cur = d[ai * G + aj];
        if (cur > 0) {
          let best = null, bd = cur;
          for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
            const ni = ai + di, nj = aj + dj;
            if (!isOpenT(ni, nj)) continue;
            const v = d[ni * G + nj];
            if (v >= 0 && v < bd) { bd = v; best = [ni, nj]; }
          }
          if (best) { gx = tileCx(best[0]); gz = tileCz(best[1]); }
        }
      }
      const dx = gx - g.x, dz = gz - g.z, dl = Math.hypot(dx, dz) || 1;
      const s = Math.min(step, dl);
      let x = g.x + dx / dl * s, z = g.z + dz / dl * s;
      const c = collide(x, z, 0.9);
      return { x: c.x, z: c.z, ry: Math.atan2(dx, dz) };
    },
  };

  return {
    Y, G, TILE, H, origin: { x: ox, z: oz }, open, isOpenT, isOpen, isRoomAt, inRoomT, tileOf, tileCx, tileCz,
    entry, exit, doors, coffin, pillars, lights, wallTorches, spawns, collide, floorAt, ceilAt, clampCamera, nav, seed: sd,
    room: { x: rc.x, z: rc.z, half: (P.ROOM_HI - P.ROOM_LO + 1) * TILE / 2 },
    bounds: { x0: ox - (H + 1) * TILE, x1: ox + (H + 1) * TILE, z0: oz - (H + 1) * TILE, z1: oz + (H + 1) * TILE },
    inside: (x, z) => Math.abs(x - ox) < (H + 1) * TILE && Math.abs(z - oz) < (H + 1) * TILE,
  };
}

// 구워 넣을 빛 (동굴 bakeLight 와 같은 방식, 가까운 칸의 횃불만 계산해서 벽 너머로 새지 않게)
export function bakeInteriorLight(layout, x, y, z, nx, ny, nz, out) {
  let r = 0.13, g = 0.10, b = 0.075;   // 아주 어두운 따뜻한 기본 밝기
  const [ti, tj] = layout.tileOf(x, z);
  for (const L of layout.lights) {
    if (!L.room && (Math.abs(L.ti - ti) > 2 || Math.abs(L.tj - tj) > 2)) continue;
    if (L.room && !layout.inRoomT(ti, tj) && (Math.abs(ti - 10) > 4 || Math.abs(tj - 10) > 4)) continue;
    const dx = L.x - x, dy = L.y - y, dz = L.z - z, d = Math.hypot(dx, dy, dz);
    if (d > L.rad * 2.4) continue;
    const f = 1 / (1 + (d / L.rad) * (d / L.rad)), a = f * f * L.k;
    const dot = d > 1e-4 ? (nx * dx + ny * dy + nz * dz) / d : 1;
    const lam = 0.35 + 0.65 * Math.max(0, dot);
    const cr = ((L.color >> 16) & 255) / 255, cg = ((L.color >> 8) & 255) / 255, cb = (L.color & 255) / 255;
    r += cr * a * lam; g += cg * a * lam; b += cb * a * lam;
  }
  out[0] = Math.min(1.6, r); out[1] = Math.min(1.6, g); out[2] = Math.min(1.6, b);
  return out;
}
