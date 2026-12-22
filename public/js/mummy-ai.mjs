// 미라 두뇌 (서버가 실행하는 부분): 사막 배치 · 배회 · 위협 · 사막의 가호(버프) · 추적 · 할퀴기 · 피격 · 복귀
// THREE 를 쓰지 않는 순수 계산 파일이라 서버(Node)와 브라우저가 같은 설정(MUMMY)을 공유해요.
// 거리·속도의 단위는 게임 좌표 단위(플레이어 걷기 속도 = 7 × 1.05 = 7.35 /초, 달리기 14, 플레이어 키 약 2.4m)예요.
//
// 사막 배치: 사막 땅을 3등분(monster-zones.mjs 의 makeDesertZone)해서 자칼 구역·전갈 구역이 아닌 '남은 부분'에 미라 COUNT 마리가 살아요.
// 행동: 평소엔 느릿느릿 배회 → 사람이 인식거리 안에 들어오면 팔을 벌려 위협(THREAT_SEC 초)
//       → 몸에 모래 회오리를 두르는 '사막의 가호'(BLESS_CAST 초 동안 시전 → BLESS_SEC 초 동안 받는 피해 -50% · 주는 피해 +50%)
//       → 비틀비틀 다가와서 → 앞으로 할퀴어요 (ATTACK_WINDUP 초 뒤에 피해, 그 안에 대쉬로 피할 수 있어요)
// 가호는 BLESS_COOLDOWN 초마다 다시 써요 (지속 8초 + 쉬는 12초).

import { PLAYER_ATK, SKILLS, inSquare, dmgMul, rollHit, h32 } from './goblin-ai.mjs';
import { makeDesertZone } from './monster-zones.mjs';
import { makeKeepOut } from './pyramid-layout.mjs';

export { SKILLS };

export const MUMMY = {
  NAME: '미라',
  LEVEL: 80,
  COUNT: 15,               // 미라 수 (남은 사막 구역에 삼)
  SPACING: 45,             // 미라끼리 최소 간격 (자리가 모자라면 자동으로 조금씩 줄여요)
  STAND_H: 2.6,            // 모델 키(m)
  HIT_RADIUS: 1.3,         // 몸통 반지름 (플레이어 검이 닿는 거리에 더해짐)

  HP: 11500,               // 체력
  DAMAGE: 580,             // 할퀴기 공격력
  AGGRO_DIST: 18,          // 인식거리: 이 안에 사람이 들어오면 위협 자세
  THREAT_SEC: 0.7,         // 인식한 뒤 팔을 벌려 위협하는 시간(초)
  CHASE_SPEED: 7 * 1.05 * 1.15,   // 추적 속도 = 플레이어 걷기 속도의 1.15배 (비틀거리지만 꾸준히 따라와요)
  ATTACK_RANGE: 3.2,       // 공격 사정거리 (미라 중심 ~ 플레이어 중심)
  ATTACK_COOLDOWN: 1.8,    // 공격 간격(초)
  ATTACK_WINDUP: 0.6,      // 팔을 높이 들었다가 내려치는 순간까지(초). 이 안에 대쉬(Q)로 피하면 안 맞아요
  ATTACK_SLACK: 0.8,       // 내려치는 순간엔 사정거리를 이만큼 더 봐줘요

  // ---- 스킬 '사막의 가호': 몸에 모래 회오리를 두르는 버프 ----
  BLESS_CAST: 1.1,         // 시전 모션 시간(초). 이 동안은 제자리에서 팔을 들어 올려요
  BLESS_SEC: 8,            // 버프 지속 시간(초)
  BLESS_COOLDOWN: 20,      // 시전이 끝난 뒤 다시 쓰기까지(초) → 8초 켜짐 + 12초 꺼짐
  BLESS_TAKEN_MUL: 0.5,    // 버프 중 받는 피해 배율 (-50%)
  BLESS_DEALT_MUL: 1.5,    // 버프 중 주는 피해 배율 (+50%)

  LEASH: 14,               // 평소 배회 범위 (집에서 이 거리 안)
  SEGMENT: 26,             // 배회 한 사이클(서 있기 → 걷기 → 서 있기) 길이(초)
  RETURN_DIST: 100,        // 집에서 이만큼 멀어지면 복귀(순간이동) + 어그로 해제 + 체력 회복
  DEATH_FALL: 1.3,         // 죽으면 쓰러지는 데 걸리는 시간(초)
  DEATH_LIE: 4.0,          // 쓰러진 채로 누워 있다가 사라지기까지(초)
  RESPAWN_SEC: 90,         // 죽은 미라가 다시 나타나는 시간(초). 0 이면 다시 안 나와요
  VIEW_DIST: 240,          // 플레이어에게 이 거리 안의 미라만 전송
};

// 피라미드 안(땅 밑 미로)에 사는 미라: 사막 미라와 같은 몸·같은 능력치예요. 다른 점은 미로 길을 따라 돌아서 쫓아오는 것(nav)과
// 좁은 미로라서 제자리에서 두리번거리는 것(LEASH 0)뿐이에요. createMummySim({ cfg: MUMMY_TOMB, spawns, nav, eligible }) 로 써요.
export const MUMMY_TOMB = {
  ...MUMMY,
  LEASH: 0,
  RETURN_DIST: 130,
  VIEW_DIST: 150,
  AGGRO_DIST: 16,   // 걸어서 이 거리(벽을 돌아서) 안이면 알아봐요
  RESPAWN_SEC: 90,
};

const TAU = Math.PI * 2;
const TURN = 1.0;
const smooth01 = (t) => { t = Math.min(1, Math.max(0, t)); return t * t * (3 - 2 * t); };
const angDiff = (a, b) => { let d = (b - a) % TAU; if (d > Math.PI) d -= TAU; if (d < -Math.PI) d += TAU; return d; };

// ---------- 배치: 사막 3등분 중 남은 한 구역에 COUNT 마리 ----------
// 반환: { spawns: [{ x, z }], zone } — 사막이 없으면 { spawns: [], zone: null }
export function makeSpawns(T, seed, WATER_LEVEL, PLAY_RADIUS, VILLAGE) {
  const dz = makeDesertZone(T, WATER_LEVEL, PLAY_RADIUS, VILLAGE);
  if (!dz) return { spawns: [], zone: null };
  const zone = dz.mummy;   // 자칼 구역·전갈 구역이 아닌 나머지 사막
  const sd = (Number(seed) | 0) || 1;
  const STEP = 20, R = PLAY_RADIUS;
  const okLand = (x, z) => {
    const h = T.height(x, z);
    if (h < WATER_LEVEL + 2.5) return false;
    const s = Math.max(Math.abs(T.height(x + 5, z) - h), Math.abs(T.height(x, z + 5) - h));
    return s < 3.2;   // 너무 가파른 비탈은 제외
  };
  const keepOut = makeKeepOut(T, sd, WATER_LEVEL, PLAY_RADIUS, VILLAGE);   // 피라미드 둘레엔 안 살아요
  const isHome = (x, z) => T.biome(x, z) === 'desert' && zone.inZone(x, z) && okLand(x, z) && !keepOut(x, z);
  const cand = [];
  for (let x = -R; x <= R; x += STEP) for (let z = -R; z <= R; z += STEP) {
    if (Math.hypot(x, z) > R || !isHome(x, z)) continue;
    let ok = true;   // 배회 범위 사방도 미라 구역이어야 해요
    for (let a = 0; a < 4 && ok; a++) ok = isHome(x + Math.cos(a * Math.PI / 2) * MUMMY.LEASH, z + Math.sin(a * Math.PI / 2) * MUMMY.LEASH);
    if (ok) cand.push([x, z]);
  }
  cand.sort((a, b) => h32(Math.round(a[0]), Math.round(a[1]), sd) - h32(Math.round(b[0]), Math.round(b[1]), sd));
  let picked = [];
  for (let sp = MUMMY.SPACING; sp >= 8; sp -= 4) {   // 자리가 모자라면 간격을 조금씩 줄여서라도 COUNT 마리를 채워요
    picked = [];
    for (const c of cand) { if (picked.length >= MUMMY.COUNT) break; if (picked.every((q) => Math.hypot(q[0] - c[0], q[1] - c[1]) >= sp)) picked.push(c); }
    if (picked.length >= MUMMY.COUNT) break;
  }
  return { spawns: picked.map((p) => ({ x: p[0], z: p[1] })), zone };
}

// ---------- 평소 배회 (시계로 위치 계산) ----------
function makeWander(T, WATER_LEVEL, C) {
  function wp(g, k) {
    const memo = g.memo || (g.memo = new Map());
    let p = memo.get(k);
    if (p) return p;
    const a = h32(g.id, k, 101 + g.seed) * TAU;
    const rr = Math.sqrt(h32(g.id, k, 202 + g.seed)) * C.LEASH;
    let x = g.hx + Math.cos(a) * rr, z = g.hz + Math.sin(a) * rr;
    if (T.height(x, z) < WATER_LEVEL + 1.2) { x = g.hx; z = g.hz; }
    p = [x, z];
    memo.set(k, p);
    if (memo.size > 8) memo.delete(memo.keys().next().value);
    return p;
  }
  const segDir = (g, k) => {
    const A = wp(g, k), B = wp(g, k + 1);
    const dx = B[0] - A[0], dz = B[1] - A[1];
    return Math.hypot(dx, dz) < 0.4 ? h32(g.id, k, 505) * TAU : Math.atan2(dx, dz);
  };
  return function pose(g, tSec, out) {
    const L = C.SEGMENT;
    const tt = tSec + g.off;
    const k = Math.floor(tt / L), f = tt - k * L;
    const A = wp(g, k), B = wp(g, k + 1);
    const dx = B[0] - A[0], dz = B[1] - A[1], dist = Math.hypot(dx, dz);
    const spd = 0.8 + 0.6 * h32(g.id, k, 303);   // 미라는 느릿느릿 걸어요
    const walkT = Math.min(Math.max(dist / spd, 0.01), L - TURN - 0.5);
    const idleBefore = (L - TURN - walkT) * h32(g.id, k, 404);
    const ts = idleBefore + TURN;
    const prev = segDir(g, k - 1), cur = segDir(g, k);
    out.heading = f < idleBefore ? prev : prev + angDiff(prev, cur) * smooth01((f - idleBefore) / TURN);
    if (f <= ts || dist < 0.05) { out.x = A[0]; out.z = A[1]; return out; }
    const u = Math.min(1, (f - ts) / walkT);
    const e = (1 - Math.cos(Math.PI * u)) / 2;
    out.x = A[0] + dx * e;
    out.z = A[1] + dz * e;
    return out;
  };
}

// ---------- 미라 시뮬레이션 ----------
// mode: 0 = 배회, 1 = 추적(이동 중), 2 = 공격(사정거리 안), 4 = 위협, 5 = 사막의 가호 시전, (스냅샷에서만) 3 = 죽어서 쓰러짐
export function createMummySim({ T, seed, WATER_LEVEL, PLAY_RADIUS, VILLAGE, cfg, spawns: customSpawns, nav, eligible: eligibleFn }) {
  const C = cfg || MUMMY;   // 사막 미라는 MUMMY, 피라미드 안(땅 밑 미로) 미라는 MUMMY_TOMB (+ spawns · nav · eligible)
  const sd = (Number(seed) | 0) || 1;
  const pose = makeWander(T, WATER_LEVEL, C);
  const info = customSpawns ? { spawns: customSpawns, zone: null } : makeSpawns(T, sd, WATER_LEVEL, PLAY_RADIUS, VILLAGE || { x: 0, z: 0 });
  const mummies = info.spawns.map((c, id) => ({
    id, seed: sd, hx: c.x, hz: c.z, off: h32(id, sd, 61) * C.SEGMENT * 9,
    x: c.x, z: c.z, ry: h32(id, sd, 71) * TAU, hp: C.HP, mode: 0, target: null,
    threatUntil: 0, atkReady: 0, atkN: 0, winding: false, hitAt: 0,
    blessUntil: 0, blessReady: 0, castUntil: 0, castN: 0,   // 사막의 가호: 켜져 있는 시간 끝 · 다시 쓸 수 있는 시각 · 시전 끝 · 시전 횟수(화면이 모션 시작에 써요)
    dead: false, respawnAt: 0, deadAt: 0, wp: { x: c.x, z: c.z, heading: 0 },
  }));
  const swings = [];   // 플레이어가 휘두른 검 (맞는 순간 대기 중)
  let lastNow = 0;
  let nextId = mummies.length;   // 소환 미라(파라오의 '미라 소환')에 붙여 줄 번호

  const eligible = eligibleFn || ((pl) => !!pl && pl.spawned && pl.hp > 0 && pl.y >= -100);   // 땅 위에 있는 살아 있는 플레이어
  const clearBless = (g) => { g.blessUntil = 0; g.blessReady = 0; g.castUntil = 0; };
  const returnHome = (g) => { g.mode = 0; g.target = null; g.winding = false; g.hp = C.HP; g.x = g.wp.x; g.z = g.wp.z; clearBless(g); };
  const startThreat = (g, pid, nowMs) => {   // 팔을 활짝 벌려 위협 → THREAT_SEC 뒤에 (가호를 두르고) 다가옴
    g.mode = 4; g.target = pid; g.winding = false;
    g.threatUntil = nowMs + C.THREAT_SEC * 1000;
    g.atkReady = Math.max(g.atkReady, g.threatUntil + 200);
  };
  const startCast = (g, nowMs) => {   // 사막의 가호 시전 시작: 제자리에서 팔을 들어 올리고, 끝나는 순간 버프가 켜져요
    g.mode = 5; g.winding = false;
    g.castUntil = nowMs + C.BLESS_CAST * 1000;
    g.castN = (g.castN + 1) & 255;
  };
  const blessed = (g, nowMs) => g.blessUntil > nowMs;

  function update(dtIn, nowMs, players, cb) {
    const dt = Math.min(dtIn, 0.2);
    lastNow = nowMs;
    const tSec = nowMs / 1000;
    const A2 = C.AGGRO_DIST * C.AGGRO_DIST;

    // 1) 플레이어 검이 맞는 순간 처리
    for (let i = swings.length - 1; i >= 0; i--) {
      const s = swings[i];
      if (nowMs < s.at) continue;
      swings.splice(i, 1);
      const pl = players.get(s.pid);
      if (!eligible(pl)) continue;
      const fx = Math.sin(pl.ry), fz = Math.cos(pl.ry), cosArc = Math.cos((s.arc / 2) * Math.PI / 180);
      for (const g of mummies) {
        if (g.dead || g.riseUntil > nowMs) continue;   // 땅에서 올라오는 중인 소환 미라는 안 맞아요
        const dx = g.x - pl.x, dz = g.z - pl.z, d = Math.hypot(dx, dz);
        if (s.sq) { if (!inSquare(g.x, g.z, s.sq, C.HIT_RADIUS)) continue; }
        else {
          if (d > s.reach + C.HIT_RADIUS) continue;
          if (d > 0.8 + C.HIT_RADIUS && (dx * fx + dz * fz) / d < cosArc) continue;
        }
        const h = rollHit(pl, s.dmg);   // 치명타 판정 (몬스터마다 따로)
        const dealt = blessed(g, nowMs) ? h.dmg * C.BLESS_TAKEN_MUL : h.dmg;   // 사막의 가호 중이면 받는 피해 -50%
        g.hp -= dealt;
        if (cb.hit) cb.hit(s.pid, g, dealt, h.crit, s.tag);
        if (g.hp <= 0) {
          g.dead = true; g.mode = 0; g.target = null; g.winding = false; g.deadAt = nowMs; clearBless(g);
          g.respawnAt = C.RESPAWN_SEC > 0 ? nowMs + C.RESPAWN_SEC * 1000 : Infinity;
          if (cb.kill) cb.kill(s.pid, g);
        } else if (g.mode === 0) startThreat(g, s.pid, nowMs);   // 맞으면 때린 사람을 보고 위협한 뒤 달려듦
      }
    }

    // 2) 미라 행동
    for (const g of mummies) {
      if (g.dead) {
        if (g.temp) continue;   // 소환 미라는 다시 살아나지 않아요 (아래에서 누워 있다가 목록에서 빠져요)
        if (nowMs >= g.respawnAt) { g.dead = false; g.hp = C.HP; g.mode = 0; g.target = null; g.winding = false; g.x = g.hx; g.z = g.hz; clearBless(g); }
        continue;
      }
      if (g.riseUntil > nowMs) continue;   // 땅에서 올라오는 중 (소환 미라): 다 올라올 때까지 가만히
      if (g.blindUntil > nowMs) { g.ry = (nowMs / 1000 * 7) % 6.2832; g.hitAt = 0; g.winding = false; continue; }   // 광휘에 실명: 공격 못 하고 제자리에서 빙글빙글 (마법사 광휘 스킬)
      if (g.mode === 0) {
        const p = pose(g, tSec, g.wp);
        g.x = p.x; g.z = p.z; g.ry = p.heading;
        let best = null, bd = A2;
        for (const pl of players.values()) {
          if (!eligible(pl)) continue;
          const d2 = (pl.x - g.x) ** 2 + (pl.z - g.z) ** 2;
          if (nav && !nav.near(g.x, g.z, pl.x, pl.z, C.AGGRO_DIST, nowMs)) continue;   // 미로: 벽 너머는 못 알아봐요
          if (d2 <= bd) { bd = d2; best = pl; }
        }
        if (best) startThreat(g, best.id, nowMs);
        continue;
      }
      const pl = players.get(g.target);
      if (!eligible(pl)) { returnHome(g); continue; }
      if (Math.hypot(g.x - g.hx, g.z - g.hz) > C.RETURN_DIST) { returnHome(g); continue; }   // 너무 멀리 끌려옴 → 복귀
      const dx = pl.x - g.x, dz = pl.z - g.z, d = Math.hypot(dx, dz);

      if (g.mode === 4) {   // 위협: 제자리에서 상대 쪽을 보며 팔을 벌림. 끝나면 가호가 준비돼 있으면 먼저 두르고 다가와요
        if (d > 0.01) g.ry += angDiff(g.ry, Math.atan2(dx, dz)) * Math.min(1, dt * 6);
        if (nowMs >= g.threatUntil) { if (nowMs >= g.blessReady) startCast(g, nowMs); else g.mode = 1; }
        continue;
      }
      if (g.mode === 5) {   // 사막의 가호 시전: 제자리에서 팔을 들어 올림 → 끝나면 버프 시작
        if (d > 0.01) g.ry += angDiff(g.ry, Math.atan2(dx, dz)) * Math.min(1, dt * 4);
        if (nowMs >= g.castUntil) {
          g.blessUntil = nowMs + C.BLESS_SEC * 1000;
          g.blessReady = nowMs + C.BLESS_COOLDOWN * 1000;
          g.mode = 1;
        }
        continue;
      }

      // 할퀴는 중(팔을 들었다가 내려치는 순간까지): 제자리에서 상대를 향함. 내려치는 순간 사정거리 안이면 피해
      if (g.winding) {
        if (d > 0.01 && nowMs < g.hitAt - 100) g.ry += angDiff(g.ry, Math.atan2(dx, dz)) * Math.min(1, dt * 12);
        if (nowMs >= g.hitAt) {
          g.winding = false;
          if (d <= C.ATTACK_RANGE + C.ATTACK_SLACK && cb.hurt) cb.hurt(pl.id, C.DAMAGE * (blessed(g, nowMs) ? C.BLESS_DEALT_MUL : 1), g);   // 가호 중이면 주는 피해 +50%
        }
        continue;
      }

      // 싸우는 중에 가호가 준비되면 다시 둘러요 (공격 모션 중에는 안 끊어요)
      if (nowMs >= g.blessReady && d <= C.AGGRO_DIST * 1.6) { startCast(g, nowMs); continue; }

      if (d > 0.01) g.ry = Math.atan2(dx, dz);
      if (d > C.ATTACK_RANGE) {
        g.mode = 1;
        if (nav) { const m = nav.chase(g, pl.x, pl.z, C.CHASE_SPEED * dt, nowMs); g.x = m.x; g.z = m.z; g.ry = m.ry; }   // 미로: 길을 따라 돌아서
        else {
          const step = Math.min(d - C.ATTACK_RANGE * 0.8, C.CHASE_SPEED * dt);
          g.x += (dx / d) * step; g.z += (dz / d) * step;
        }
      } else {
        g.mode = 2;
        if (nowMs >= g.atkReady) {
          g.atkReady = nowMs + C.ATTACK_COOLDOWN * 1000;
          g.atkN = (g.atkN + 1) & 255;      // 화면이 이 숫자가 바뀌는 걸 보고 할퀴는 모션을 시작해요
          g.winding = true;
          g.hitAt = nowMs + C.ATTACK_WINDUP * 1000;
        }
      }
    }

    // 죽어서 다 누운 소환 미라는 목록에서 빼요
    for (let i = mummies.length - 1; i >= 0; i--) {
      const g = mummies[i];
      if (g.temp && g.dead && nowMs - g.deadAt > (C.DEATH_FALL + C.DEATH_LIE) * 1000) mummies.splice(i, 1);
    }

    // 3) 미라끼리 겹치지 않게 살짝 밀어내기
    for (let i = 0; i < mummies.length && !nav; i++) {
      const a = mummies[i];
      if (a.dead || a.mode === 0) continue;
      for (let j = i + 1; j < mummies.length; j++) {
        const b = mummies[j];
        if (b.dead || b.mode === 0) continue;
        const dx = b.x - a.x, dz = b.z - a.z, d = Math.hypot(dx, dz), m = C.HIT_RADIUS * 2;
        if (d < m) {
          const push = d > 0.001 ? (m - d) / 2 / d : 0.4;
          const ux = d > 0.001 ? dx : 1, uz = d > 0.001 ? dz : 0;
          a.x -= ux * push; a.z -= uz * push; b.x += ux * push; b.z += uz * push;
        }
      }
    }
  }

  // 플레이어가 평타를 시작했을 때 (실제 타격은 DELAY 뒤에 판정)
  function playerAttack(pl, nowMs) {
    swings.push({ tag: pl.skTag, pid: pl.id, at: nowMs + PLAYER_ATK.DELAY * 1000, dmg: PLAYER_ATK.DAMAGE * dmgMul(pl), reach: PLAYER_ATK.REACH, arc: PLAYER_ATK.ARC_DEG });
  }
  function playerSquare(pl, nowMs, sq) {
    swings.push({ tag: pl.skTag, pid: pl.id, at: nowMs + sq.delay * 1000, dmg: sq.dmg * dmgMul(pl), sq: { cx: sq.cx, cz: sq.cz, ry: sq.ry, r: sq.r, half: sq.half, halfL: sq.halfL } });   // halfL = 앞뒤 길이 (화살·마나 구체처럼 길쭉한 직사각형일 때만)
  }
  function playerSkill(pl, id, nowMs) {
    const k = SKILLS[id];
    if (!k) return;
    swings.push({ tag: pl.skTag, pid: pl.id, at: nowMs + k.DELAY * 1000, dmg: k.DAMAGE * dmgMul(pl), reach: k.REACH, arc: k.ARC_DEG });
  }
  // 파라오의 '미라 소환': (x, z) 땅에서 riseSec 초 동안 올라온 뒤 targetPid(없으면 가까이 온 사람)를 쫓아요.
  // 소환 미라(temp)는 다시 살아나지 않고, 경험치·전리품도 없어요 (server.js 의 kill 에서 g.temp 로 구분).
  function spawnTemp(x, z, nowMs, riseSec, targetPid) {
    const id = nextId++;
    const g = {
      id, seed: sd, hx: x, hz: z, off: h32(id, sd, 61) * C.SEGMENT * 9,
      x, z, ry: h32(id, sd, 71) * TAU, hp: C.HP, mode: 0, target: null,
      threatUntil: 0, atkReady: 0, atkN: 0, winding: false, hitAt: 0,
      blessUntil: 0, blessReady: 0, castUntil: 0, castN: 0,
      dead: false, respawnAt: 0, deadAt: 0, wp: { x, z, heading: 0 },
      temp: true, riseUntil: nowMs + riseSec * 1000,
    };
    mummies.push(g);
    if (targetPid) startThreat(g, targetPid, g.riseUntil);   // 다 올라오면 위협 자세 → 달려듦
    return g;
  }
  function clearTemp(nowMs) {   // 소환 미라 전부 쓰러뜨림 (파라오가 죽거나 처음으로 돌아갈 때)
    for (const g of mummies) {
      if (!g.temp || g.dead) continue;
      g.dead = true; g.mode = 0; g.target = null; g.winding = false; g.deadAt = nowMs; g.respawnAt = Infinity; clearBless(g);
    }
  }
  const aliveTemp = () => mummies.reduce((n, g) => n + (g.temp && !g.dead ? 1 : 0), 0);

  // 그 플레이어를 쫓던 미라들의 어그로 해제 (플레이어가 죽거나 마을로 되살아날 때)
  function dropTarget(pid) {
    for (const g of mummies) if (g.target === pid) returnHome(g);
  }

  // 플레이어 주변 미라 목록: [id, x, z, 바라보는 방향, mode(3 = 죽어서 쓰러짐), hp, 공격횟수, 가호 켜짐(0/1), 가호 시전 횟수, 땅에서 올라오는 데 남은 시간(초, 소환 미라만)]
  function snapshot(px, pz) {
    const v2 = C.VIEW_DIST * C.VIEW_DIST, out = [];
    const linger = (C.DEATH_FALL + C.DEATH_LIE) * 1000;
    for (const g of mummies) {
      if (g.dead && lastNow - g.deadAt > linger) continue;   // 누워 있는 동안만 계속 보내고, 그 뒤엔 목록에서 빠져 사라져요
      if ((g.x - px) ** 2 + (g.z - pz) ** 2 > v2) continue;
      out.push([g.id, Math.round(g.x * 100) / 100, Math.round(g.z * 100) / 100, Math.round(g.ry * 100) / 100, g.dead ? 3 : g.mode, Math.round(g.hp), g.atkN, !g.dead && g.blessUntil > lastNow ? 1 : 0, g.castN, g.riseUntil > lastNow ? Math.round((g.riseUntil - lastNow) / 10) / 100 : 0]);
    }
    return out;
  }

  return { mummies, zone: info.zone, update, playerAttack, playerSkill, playerSquare, dropTarget, snapshot, spawnTemp, clearTemp, aliveTemp };
}
