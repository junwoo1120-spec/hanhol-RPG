// 전갈 두뇌 (서버가 실행하는 부분): 사막 배치 · 배회 · 위협(꼬리와 집게를 치켜듦) · 추적 · 집게 공격 + 독 · 피격 · 복귀
// THREE 를 쓰지 않는 순수 계산 파일이라 서버(Node)와 브라우저가 같은 설정(SCORPION)을 공유해요.
// 거리·속도의 단위는 게임 좌표 단위(플레이어 걷기 속도 = 7 × 1.05 = 7.35 /초, 달리기 14, 플레이어 키 약 2.4m)예요.
//
// 사막 배치: 사막 땅을 3등분(monster-zones.mjs 의 makeDesertZone)해서 자칼 구역이 아닌 다른 한 구역에 전갈 COUNT 마리가 살아요.
// 행동: 평소엔 천천히 배회 → 사람이 인식거리 안에 들어오면 집게와 꼬리를 번쩍 치켜들어 위협(THREAT_SEC 초)
//       → 옆걸음으로 재빠르게 다가와서 → 집게로 내려쳐요 (ATTACK_WINDUP 초 뒤에 피해, 그 안에 대쉬로 피할 수 있어요)
//       → 집게에 맞으면 POISON_CHANCE 확률로 중독 (POISON_TIME 초 동안 POISON_TICK 초마다 POISON_DAMAGE)

import { PLAYER_ATK, SKILLS, inSquare, dmgMul, rollHit, h32 } from './goblin-ai.mjs';
import { makeDesertZone } from './monster-zones.mjs';
import { makeKeepOut } from './pyramid-layout.mjs';

export { SKILLS };

export const SCORPION = {
  NAME: '전갈',
  LEVEL: 70,
  COUNT: 15,               // 전갈 수 (전갈 구역 한 곳에만 삼)
  SPACING: 45,             // 전갈끼리 최소 간격 (자리가 모자라면 자동으로 조금씩 줄여요)
  STAND_H: 1.5,            // 몸통 높이(m)에 해당하는 모델 크기 기준 (집게를 든 폭은 이보다 훨씬 커요)
  HIT_RADIUS: 1.5,         // 몸통 반지름 (플레이어 검이 닿는 거리에 더해짐)

  HP: 8950,                // 체력
  DAMAGE: 450,             // 집게 공격력
  AGGRO_DIST: 20,          // 인식거리: 이 안에 사람이 들어오면 위협 자세
  THREAT_SEC: 1.1,         // 인식한 뒤 위협하는 시간(초). 끝나면 달려와요
  CHASE_SPEED: 7 * 1.05 * 1.4,   // 추적 속도 = 플레이어 걷기 속도의 1.4배
  ATTACK_RANGE: 3.7,       // 공격 사정거리 (전갈 중심 ~ 플레이어 중심) — 집게가 길어요
  ATTACK_COOLDOWN: 1.5,    // 공격 간격(초)
  ATTACK_WINDUP: 0.5,      // 집게를 높이 들었다가 내려치는 순간까지(초). 이 안에 대쉬(Q)로 피하면 안 맞아요
  ATTACK_SLACK: 0.9,       // 내려치는 순간엔 사정거리를 이만큼 더 봐줘요
  POISON_CHANCE: 0.3,      // 집게에 맞았을 때 중독될 확률 (30%)
  POISON_TIME: 10,         // 중독 지속 시간(초)
  POISON_TICK: 1,          // 중독 피해 간격(초)
  POISON_DAMAGE: 12.5,     // 중독으로 한 번에 깎이는 체력 (1초에 12.5 → 10초 동안 총 125)
  LEASH: 14,               // 평소 배회 범위 (집에서 이 거리 안)
  SEGMENT: 24,             // 배회 한 사이클(서 있기 → 걷기 → 서 있기) 길이(초)
  RETURN_DIST: 100,        // 집에서 이만큼 멀어지면 복귀(순간이동) + 어그로 해제 + 체력 회복
  DEATH_FALL: 1.2,         // 죽으면 쓰러지는 데 걸리는 시간(초)
  DEATH_LIE: 4.0,          // 쓰러진 채로 누워 있다가 사라지기까지(초)
  RESPAWN_SEC: 90,         // 죽은 전갈이 다시 나타나는 시간(초). 0 이면 다시 안 나와요
  VIEW_DIST: 240,          // 플레이어에게 이 거리 안의 전갈만 전송
};

const TAU = Math.PI * 2;
const TURN = 1.0;
const smooth01 = (t) => { t = Math.min(1, Math.max(0, t)); return t * t * (3 - 2 * t); };
const angDiff = (a, b) => { let d = (b - a) % TAU; if (d > Math.PI) d -= TAU; if (d < -Math.PI) d += TAU; return d; };

// ---------- 배치: 사막 3등분 중 한 구역에 COUNT 마리 ----------
// 반환: { spawns: [{ x, z }], zone } — 사막이 없으면 { spawns: [], zone: null }
export function makeSpawns(T, seed, WATER_LEVEL, PLAY_RADIUS, VILLAGE) {
  const dz = makeDesertZone(T, WATER_LEVEL, PLAY_RADIUS, VILLAGE);
  if (!dz) return { spawns: [], zone: null };
  const zone = dz.scorpion;   // 자칼 구역이 아닌 다른 3분의 1
  const sd = (Number(seed) | 0) || 1;
  const STEP = 20, R = PLAY_RADIUS;
  const okLand = (x, z) => {
    const h = T.height(x, z);
    if (h < WATER_LEVEL + 2.5) return false;
    const s = Math.max(Math.abs(T.height(x + 5, z) - h), Math.abs(T.height(x, z + 5) - h));
    return s < 3.2;   // 너무 가파른 비탈은 제외
  };
  const keepOut = makeKeepOut(T, seed, WATER_LEVEL, PLAY_RADIUS, VILLAGE);   // 피라미드 둘레엔 안 살아요
  const isHome = (x, z) => T.biome(x, z) === 'desert' && zone.inZone(x, z) && okLand(x, z) && !keepOut(x, z);
  const cand = [];
  for (let x = -R; x <= R; x += STEP) for (let z = -R; z <= R; z += STEP) {
    if (Math.hypot(x, z) > R || !isHome(x, z)) continue;
    let ok = true;   // 배회 범위 사방도 전갈 구역이어야 해요
    for (let a = 0; a < 4 && ok; a++) ok = isHome(x + Math.cos(a * Math.PI / 2) * SCORPION.LEASH, z + Math.sin(a * Math.PI / 2) * SCORPION.LEASH);
    if (ok) cand.push([x, z]);
  }
  cand.sort((a, b) => h32(Math.round(a[0]), Math.round(a[1]), sd) - h32(Math.round(b[0]), Math.round(b[1]), sd));
  let picked = [];
  for (let sp = SCORPION.SPACING; sp >= 8; sp -= 4) {   // 자리가 모자라면 간격을 조금씩 줄여서라도 COUNT 마리를 채워요
    picked = [];
    for (const c of cand) { if (picked.length >= SCORPION.COUNT) break; if (picked.every((q) => Math.hypot(q[0] - c[0], q[1] - c[1]) >= sp)) picked.push(c); }
    if (picked.length >= SCORPION.COUNT) break;
  }
  return { spawns: picked.map((p) => ({ x: p[0], z: p[1] })), zone };
}

// ---------- 평소 배회 (시계로 위치 계산, 고릴라와 같은 방식) ----------
function makeWander(T, WATER_LEVEL) {
  function wp(g, k) {
    const memo = g.memo || (g.memo = new Map());
    let p = memo.get(k);
    if (p) return p;
    const a = h32(g.id, k, 101 + g.seed) * TAU;
    const rr = Math.sqrt(h32(g.id, k, 202 + g.seed)) * SCORPION.LEASH;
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
    const L = SCORPION.SEGMENT;
    const tt = tSec + g.off;
    const k = Math.floor(tt / L), f = tt - k * L;
    const A = wp(g, k), B = wp(g, k + 1);
    const dx = B[0] - A[0], dz = B[1] - A[1], dist = Math.hypot(dx, dz);
    const spd = 1.2 + 0.8 * h32(g.id, k, 303);   // 어슬렁거리는 속도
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

// ---------- 전갈 시뮬레이션 ----------
// mode: 0 = 배회, 1 = 추적(이동 중), 2 = 공격(사정거리 안), 4 = 위협(위협), (스냅샷에서만) 3 = 죽어서 쓰러짐
export function createScorpionSim({ T, seed, WATER_LEVEL, PLAY_RADIUS, VILLAGE }) {
  const sd = (Number(seed) | 0) || 1;
  const pose = makeWander(T, WATER_LEVEL);
  const info = makeSpawns(T, sd, WATER_LEVEL, PLAY_RADIUS, VILLAGE || { x: 0, z: 0 });
  const scorpions = info.spawns.map((c, id) => ({
    id, seed: sd, hx: c.x, hz: c.z, off: h32(id, sd, 61) * SCORPION.SEGMENT * 9,
    x: c.x, z: c.z, ry: h32(id, sd, 71) * TAU, hp: SCORPION.HP, mode: 0, target: null,
    threatUntil: 0, atkReady: 0, atkN: 0, winding: false, hitAt: 0,
    dead: false, respawnAt: 0, deadAt: 0, wp: { x: c.x, z: c.z, heading: 0 },
  }));
  const swings = [];   // 플레이어가 휘두른 검 (맞는 순간 대기 중)
  let lastNow = 0;

  const eligible = (pl) => !!pl && pl.spawned && pl.hp > 0 && pl.y >= -100;   // 땅 위에 있는 살아 있는 플레이어
  const returnHome = (g) => { g.mode = 0; g.target = null; g.winding = false; g.hp = SCORPION.HP; g.x = g.wp.x; g.z = g.wp.z; };
  const startThreat = (g, pid, nowMs) => {   // 집게와 꼬리를 치켜들어 위협 → THREAT_SEC 뒤에 달려옴
    g.mode = 4; g.target = pid; g.winding = false;
    g.threatUntil = nowMs + SCORPION.THREAT_SEC * 1000;
    g.atkReady = Math.max(g.atkReady, g.threatUntil + 200);
  };

  function update(dtIn, nowMs, players, cb) {
    const dt = Math.min(dtIn, 0.2);
    lastNow = nowMs;
    const tSec = nowMs / 1000;
    const A2 = SCORPION.AGGRO_DIST * SCORPION.AGGRO_DIST;

    // 1) 플레이어 검이 맞는 순간 처리
    for (let i = swings.length - 1; i >= 0; i--) {
      const s = swings[i];
      if (nowMs < s.at) continue;
      swings.splice(i, 1);
      const pl = players.get(s.pid);
      if (!pl || !pl.spawned || pl.hp <= 0 || pl.y < -100) continue;
      const fx = Math.sin(pl.ry), fz = Math.cos(pl.ry), cosArc = Math.cos((s.arc / 2) * Math.PI / 180);
      for (const g of scorpions) {
        if (g.dead) continue;
        const dx = g.x - pl.x, dz = g.z - pl.z, d = Math.hypot(dx, dz);
        if (s.sq) { if (!inSquare(g.x, g.z, s.sq, SCORPION.HIT_RADIUS)) continue; }
        else {
          if (d > s.reach + SCORPION.HIT_RADIUS) continue;
          if (d > 0.8 + SCORPION.HIT_RADIUS && (dx * fx + dz * fz) / d < cosArc) continue;
        }
        const h = rollHit(pl, s.dmg);   // 치명타 판정 (몬스터마다 따로)
        g.hp -= h.dmg;
        if (cb.hit) cb.hit(s.pid, g, h.dmg, h.crit, s.tag);
        if (g.hp <= 0) {
          g.dead = true; g.mode = 0; g.target = null; g.winding = false; g.deadAt = nowMs;
          g.respawnAt = SCORPION.RESPAWN_SEC > 0 ? nowMs + SCORPION.RESPAWN_SEC * 1000 : Infinity;
          if (cb.kill) cb.kill(s.pid, g);
        } else if (g.mode === 0) startThreat(g, s.pid, nowMs);   // 맞으면 때린 사람을 보고 위협한 뒤 달려듦
      }
    }

    // 2) 전갈 행동
    for (const g of scorpions) {
      if (g.dead) {
        if (nowMs >= g.respawnAt) { g.dead = false; g.hp = SCORPION.HP; g.mode = 0; g.target = null; g.winding = false; g.x = g.hx; g.z = g.hz; }
        continue;
      }
      if (g.blindUntil > nowMs) { g.ry = (nowMs / 1000 * 7) % 6.2832; g.hitAt = 0; g.winding = false; continue; }   // 광휘에 실명: 공격 못 하고 제자리에서 빙글빙글 (마법사 광휘 스킬)
      if (g.mode === 0) {
        const p = pose(g, tSec, g.wp);
        g.x = p.x; g.z = p.z; g.ry = p.heading;
        let best = null, bd = A2;
        for (const pl of players.values()) {
          if (!eligible(pl)) continue;
          const d2 = (pl.x - g.x) ** 2 + (pl.z - g.z) ** 2;
          if (d2 <= bd) { bd = d2; best = pl; }
        }
        if (best) { startThreat(g, best.id, nowMs); }
        continue;
      }
      const pl = players.get(g.target);
      if (!eligible(pl)) { returnHome(g); continue; }
      if (Math.hypot(g.x - g.hx, g.z - g.hz) > SCORPION.RETURN_DIST) { returnHome(g); continue; }   // 너무 멀리 끌려옴 → 복귀
      const dx = pl.x - g.x, dz = pl.z - g.z, d = Math.hypot(dx, dz);

      if (g.mode === 4) {   // 위협: 제자리에서 상대 쪽을 보며 집게를 치켜듦
        if (d > 0.01) g.ry += angDiff(g.ry, Math.atan2(dx, dz)) * Math.min(1, dt * 6);
        if (nowMs >= g.threatUntil) g.mode = 1;
        continue;
      }

      // 물어뜯는 중(몸을 웅크렸다가 무는 순간까지): 제자리에서 상대를 향함. 무는 순간 사정거리 안이면 피해
      if (g.winding) {
        if (d > 0.01 && nowMs < g.hitAt - 100) g.ry += angDiff(g.ry, Math.atan2(dx, dz)) * Math.min(1, dt * 12);
        if (nowMs >= g.hitAt) {
          g.winding = false;
          if (d <= SCORPION.ATTACK_RANGE + SCORPION.ATTACK_SLACK && cb.hurt) {
            cb.hurt(pl.id, SCORPION.DAMAGE, g);
            if (cb.poison && Math.random() < SCORPION.POISON_CHANCE) cb.poison(pl.id, g);   // 집게에 맞으면 30% 확률로 중독
          }
        }
        continue;
      }

      if (d > 0.01) g.ry = Math.atan2(dx, dz);
      if (d > SCORPION.ATTACK_RANGE) {
        g.mode = 1;
        const step = Math.min(d - SCORPION.ATTACK_RANGE * 0.8, SCORPION.CHASE_SPEED * dt);
        g.x += (dx / d) * step; g.z += (dz / d) * step;
      } else {
        g.mode = 2;
        if (nowMs >= g.atkReady) {
          g.atkReady = nowMs + SCORPION.ATTACK_COOLDOWN * 1000;
          g.atkN = (g.atkN + 1) & 255;      // 화면이 이 숫자가 바뀌는 걸 보고 물어뜯는 모션을 시작해요
          g.winding = true;
          g.hitAt = nowMs + SCORPION.ATTACK_WINDUP * 1000;
        }
      }
    }

    // 3) 전갈끼리 겹치지 않게 살짝 밀어내기
    for (let i = 0; i < scorpions.length; i++) {
      const a = scorpions[i];
      if (a.dead || a.mode === 0) continue;
      for (let j = i + 1; j < scorpions.length; j++) {
        const b = scorpions[j];
        if (b.dead || b.mode === 0) continue;
        const dx = b.x - a.x, dz = b.z - a.z, d = Math.hypot(dx, dz), m = SCORPION.HIT_RADIUS * 2;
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
  // 그 플레이어를 쫓던 전갈들의 어그로 해제 (플레이어가 죽거나 마을로 되살아날 때)
  function dropTarget(pid) {
    for (const g of scorpions) if (g.target === pid) returnHome(g);
  }

  // 플레이어 주변 전갈 목록: [id, x, z, 바라보는 방향, mode(3 = 죽어서 쓰러짐), hp, 공격횟수]
  function snapshot(px, pz) {
    const v2 = SCORPION.VIEW_DIST * SCORPION.VIEW_DIST, out = [];
    const linger = (SCORPION.DEATH_FALL + SCORPION.DEATH_LIE) * 1000;
    for (const g of scorpions) {
      if (g.dead && lastNow - g.deadAt > linger) continue;   // 누워 있는 동안만 계속 보내고, 그 뒤엔 목록에서 빠져 사라져요
      if ((g.x - px) ** 2 + (g.z - pz) ** 2 > v2) continue;
      out.push([g.id, Math.round(g.x * 100) / 100, Math.round(g.z * 100) / 100, Math.round(g.ry * 100) / 100, g.dead ? 3 : g.mode, Math.round(g.hp), g.atkN]);
    }
    return out;
  }

  return { scorpions, zone: info.zone, update, playerAttack, playerSkill, playerSquare, dropTarget, snapshot };
}
