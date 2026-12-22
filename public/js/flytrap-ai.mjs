// 파리지옥 두뇌 (서버가 실행하는 부분): 정글 배치 · 머리들이 돌아가며 물어뜯기 · 5% 확률 "입에 넣고 땅에 5번 박기" · 피격 · 쓰러짐 · 리젠
// THREE 를 쓰지 않는 순수 계산 파일이라 서버(Node)와 브라우저가 같은 설정(FLYTRAP)과 같은 "붙잡힌 동안의 높이 곡선"(grabHeight)을 공유해요.
// 거리의 단위는 게임 좌표 단위(플레이어 키 약 2.4m)예요.
//
// 정글 배치: 정글을 3등분(120°씩)한 구역 중 고릴라(210~330°)·라플레시아(330~90°)가 아닌 마지막 3분의 1(90~210°)에 FLYTRAP.COUNT 마리.
// 행동: 움직이지 않는 식물이에요. 평소엔 머리들이 닫혀 있다가, 사람이 인식거리 안에 들어오면 머리들이 깨어나 그쪽을 향해요.
//       물 수 있는 거리(BITE_RANGE) 안이면 ATTACK_INTERVAL(0.9)초마다 "머리 하나"가 물어뜯어요. 머리 4개가 번갈아 한 번씩 물어요.
//       물 때마다 GRAB_CHANCE(5%) 확률로 그냥 무는 대신 사람을 입에 넣고 땅에 SLAMS(5)번 빠르게 박아요 (그동안 움직일 수 없음).

import { PLAYER_ATK, SKILLS, inSquare, dmgMul, rollHit, h32 } from './goblin-ai.mjs';
import { GORILLA } from './gorilla-ai.mjs';

export { SKILLS };

export const FLYTRAP = {
  NAME: '파리지옥',
  LEVEL: 42,               // 몬스터 레벨 = 라플레시아와 같음 (server.js 의 MOB_LV 와 같아야 해요)
  COUNT: 16,               // 파리지옥 수
  ZONE_START_DEG: 90,      // 구역 시작 각도 (정글 중심 기준, 0=북 90=동 180=남 270=서). 90~210° = 정글의 동쪽~남쪽 3분의 1
  ZONE_SPAN_DEG: 120,      // 구역의 각도 크기 (360 ÷ 3)
  CENTER_KEEP: GORILLA.CENTER_KEEP,   // 정글 한가운데 비워 두는 크기 (고릴라와 같음)
  SPACING: 28,             // 파리지옥끼리 최소 간격 (자리가 모자라면 자동으로 조금씩 줄여요)
  SIZE: 1.0,               // 모델 크기 배율
  HEADS: 4,                // 머리 수 (번갈아 물어요)
  HIT_RADIUS: 1.9,         // 몸통(가운데 잎 뭉치) 반지름: 플레이어 검이 닿는 거리에 더해짐

  HP: Math.round(GORILLA.HP * 0.7),   // 체력 = 고릴라의 0.7배
  DAMAGE: GORILLA.DAMAGE * 1.4 * 0.8, // 한 번 물 때 피해 = 고릴라의 1.4배의 0.8배 (= 고릴라의 1.12배 = 67.2)
  AGGRO_DIST: GORILLA.AGGRO_DIST,     // 인식거리 = 고릴라와 같음 (※ 따로 정해 주신 값이 없어서 맞췄어요). 이 안에선 머리들이 사람을 따라 돌아봐요
  BITE_RANGE: 5.0,         // 실제로 물 수 있는 거리 (파리지옥 중심에서) = 목이 닿는 거리 (※ 따로 정해 주신 값이 없어서 정했어요)
  BITE_SLACK: 1.0,         // 무는 순간엔 이만큼 더 봐줘요
  ATTACK_INTERVAL: 0.9,    // 공격 속도: 이 간격(초)마다 머리 하나가 물어요
  BITE_WINDUP: 0.35,       // 머리가 뒤로 젖혔다가 물기까지(초). 이 안에 거리 밖으로 피하면 안 맞아요

  GRAB_CHANCE: 0.05,       // 물 때마다 이 확률로 "입에 넣고 땅에 박기"
  GRAB_SLAMS: 5,           // 땅에 박는 횟수
  GRAB_SLAM_PERIOD: 0.28,  // 한 번 들었다 박는 데 걸리는 시간(초): 짧을수록 빠르게 흔들어요
  GRAB_LIFT: 0.45,         // 처음에 물고 번쩍 들어올리는 데 걸리는 시간(초)
  GRAB_HOLD: 0.3,          // 마지막으로 박은 뒤 뱉어내기까지(초)
  GRAB_MOUTH_DIST: 3.7,    // 땅에 박힐 때 입 위치 (파리지옥 중심에서 사람 쪽으로 이 거리)
  GRAB_MOUTH_UP_DIST: 1.45,   // 높이 들어올렸을 때 입 위치 (중심에서 이 거리, 머리가 안쪽으로 젖혀지니까 가까워져요)
  GRAB_MOUTH_Y0: 0.26,     // 땅에 박힐 때 입의 땅에서 높이
  GRAB_MOUTH_Y1: 2.1,      // 높이 들어올렸을 때 입의 땅에서 높이
  GRAB_DAMAGE_MUL: 0.7,    // 박을 때마다 피해 = 파리지옥 평타 피해의 0.7배 (= 약 47, 5번이면 약 235)

  REGEN_IDLE_SEC: 10,      // 사람이 인식거리 밖에 이 시간(초) 동안 없으면 체력 가득 회복
  DEATH_FALL: 1.4,         // 죽으면 시들어 쓰러지는 데 걸리는 시간(초)
  DEATH_LIE: 4.0,          // 쓰러진 채로 있다가 사라지기까지(초)
  RESPAWN_SEC: 90,         // 죽은 파리지옥이 다시 나타나는 시간(초). 0 이면 다시 안 나와요
  VIEW_DIST: 240,          // 플레이어에게 이 거리 안의 파리지옥만 전송
};

// 붙잡힌 지 t초 뒤의 높이(0 = 땅, 1 = 가장 높이 들림). 서버·화면(파리지옥 머리·붙잡힌 플레이어)이 똑같이 써요.
export function grabHeight(t) {
  const F = FLYTRAP;
  if (t <= 0) return 0;
  if (t < F.GRAB_LIFT) { const k = t / F.GRAB_LIFT; return k * k * (3 - 2 * k); }
  const u = (t - F.GRAB_LIFT) / F.GRAB_SLAM_PERIOD;
  if (u >= F.GRAB_SLAMS - 0.5) return 0;                 // 마지막으로 박은 뒤엔 땅에 붙어 있다가 뱉음
  return 0.5 + 0.5 * Math.cos(u * Math.PI * 2);          // u=0 맨 위 → u=0.5 땅에 쾅 → u=1 다시 위 (박는 순간은 (k+0.5) 번째)
}
// 붙잡힌 사람이 있는 자리(입 위치): 높이 곡선 h(0~1) → { dist: 파리지옥 중심에서 사람 쪽으로 얼마나, y: 땅에서 높이 }. 화면(붙잡힌 플레이어)이 써요.
export function grabMouth(h) {
  const F = FLYTRAP;
  return { dist: F.GRAB_MOUTH_DIST + (F.GRAB_MOUTH_UP_DIST - F.GRAB_MOUTH_DIST) * h, y: F.GRAB_MOUTH_Y0 + (F.GRAB_MOUTH_Y1 - F.GRAB_MOUTH_Y0) * h };
}
export const grabSlamTime = (k) => FLYTRAP.GRAB_LIFT + (k + 0.5) * FLYTRAP.GRAB_SLAM_PERIOD;   // k번째(0부터) 땅에 박히는 순간(초)
export const grabTotalTime = () => grabSlamTime(FLYTRAP.GRAB_SLAMS - 1) + FLYTRAP.GRAB_HOLD;     // 붙잡혀 있는 총 시간(초)

// ---------- 배치: 정글을 3등분해서 그중 마지막 구역에만 COUNT 마리 ----------
// 반환: { spawns: [{ x, z }], poly: [[x, z], ...] (구역 테두리), label: [x, z] }. 정글을 못 찾으면 { spawns: [], poly: [], label: null }
export function makeZone(T, seed, WATER_LEVEL, PLAY_RADIUS) {
  const sd = (Number(seed) | 0) || 1;
  const STEP = 20, R = PLAY_RADIUS;
  const okLand = (x, z) => {
    const h = T.height(x, z);
    if (h < WATER_LEVEL + 2.5) return false;
    const s = Math.max(Math.abs(T.height(x + 5, z) - h), Math.abs(T.height(x, z + 5) - h));
    return s < 2.6;
  };
  const none = { spawns: [], poly: [], label: null };

  const pts = [];
  for (let x = -R; x <= R; x += STEP) for (let z = -R; z <= R; z += STEP) {
    if (Math.hypot(x, z) > R) continue;
    if (T.biome(x, z) === 'forest' && T.height(x, z) > WATER_LEVEL + 1) pts.push([x, z]);
  }
  if (pts.length < 40) return none;
  let cx = 0, cz = 0;
  for (const p of pts) { cx += p[0]; cz += p[1]; }
  cx /= pts.length; cz /= pts.length;
  const Rj = Math.sqrt(pts.length * STEP * STEP / Math.PI);
  const hole = Rj * FLYTRAP.CENTER_KEEP;
  const A0 = FLYTRAP.ZONE_START_DEG, SPAN = FLYTRAP.ZONE_SPAN_DEG;
  const bearing = (x, z) => ((Math.atan2(x - cx, -(z - cz)) * 180 / Math.PI) % 360 + 360) % 360;
  const inWedge = (x, z) => (((bearing(x, z) - A0) % 360) + 360) % 360 < SPAN;
  const pointAt = (deg, r) => [cx + Math.sin(deg * Math.PI / 180) * r, cz - Math.cos(deg * Math.PI / 180) * r];

  const outer = [], inner = [];
  for (let d = A0; d <= A0 + SPAN + 0.01; d += 6) {
    let rEnd = hole, gap = 0;
    for (let r = hole; r <= 700; r += 10) {
      const [x, z] = pointAt(d, r);
      if (T.biome(x, z) === 'forest') { rEnd = r; gap = 0; } else if (++gap > 4) break;
    }
    outer.push(pointAt(d, rEnd).map(Math.round)); inner.push(pointAt(d, hole).map(Math.round));
  }
  const poly = outer.concat(inner.reverse());
  const mid = A0 + SPAN / 2;
  const mo = outer[Math.floor(outer.length / 2)];
  const label = pointAt(mid, (hole + Math.hypot(mo[0] - cx, mo[1] - cz)) / 2).map(Math.round);

  const cand = [];
  for (const [x, z] of pts) {
    if (!inWedge(x, z)) continue;
    if (Math.hypot(x - cx, z - cz) < hole + 12) continue;
    if (!okLand(x, z)) continue;
    let ok = true;
    for (let a = 0; a < 4 && ok; a++) ok = T.biome(x + Math.cos(a * Math.PI / 2) * 6, z + Math.sin(a * Math.PI / 2) * 6) === 'forest';
    if (ok) cand.push([x, z]);
  }
  cand.sort((a, b) => h32(Math.round(a[0]), Math.round(a[1]), sd + 13) - h32(Math.round(b[0]), Math.round(b[1]), sd + 13));
  let picked = [];
  for (let sp = FLYTRAP.SPACING; sp >= 8; sp -= 4) {
    picked = [];
    for (const c of cand) { if (picked.length >= FLYTRAP.COUNT) break; if (picked.every((q) => Math.hypot(q[0] - c[0], q[1] - c[1]) >= sp)) picked.push(c); }
    if (picked.length >= FLYTRAP.COUNT) break;
  }
  return { spawns: picked.map((p) => ({ x: p[0], z: p[1] })), poly, label };
}

// ---------- 파리지옥 시뮬레이션 ----------
// mode: 0 = 닫힘(잠자는 중), 1 = 깨어남(사람을 보고 있음), 2 = 사람을 입에 물고 땅에 박는 중, (스냅샷에서만) 3 = 죽어서 쓰러짐
export function createFlytrapSim({ T, seed, WATER_LEVEL, PLAY_RADIUS }) {
  const sd = (Number(seed) | 0) || 1;
  const zoneInfo = makeZone(T, sd, WATER_LEVEL, PLAY_RADIUS);
  const F = FLYTRAP;
  const plants = zoneInfo.spawns.map((c, id) => ({
    id, x: c.x, z: c.z, ry: h32(id, sd, 191) * Math.PI * 2, hp: F.HP, mode: 0,
    tgt: null, tgtAng: 0, biteN: 0, headIdx: 0,
    awakeUntil: 0, calmSince: 0, atkReady: 0, winding: false, hitAt: 0, biteTarget: null, grabbing: false,
    grabPid: null, grabStart: 0, grabAng: 0, mouthX: 0, mouthZ: 0, slamsDone: 0,
    dead: false, respawnAt: 0, deadAt: 0,
  }));
  const swings = [];
  let lastNow = 0;

  const eligible = (pl) => !!pl && pl.spawned && pl.hp > 0 && pl.y >= -100;
  const A2 = F.AGGRO_DIST * F.AGGRO_DIST;

  // 붙잡기 끝 (뱉어냄 / 파리지옥이 죽음 / 사람이 쓰러짐): cb.release 로 서버가 붙잡힘 상태를 풀어요
  function endGrab(g, nowMs, cb) {
    const pid = g.grabPid;
    g.grabPid = null; g.mode = 1; g.winding = false; g.atkReady = nowMs + F.ATTACK_INTERVAL * 1000;
    if (pid && cb && cb.release) cb.release(pid, g, g.mouthX, g.mouthZ);
  }

  // cb.hurt(pid, dmg, g)               : 물렸을 때
  // cb.grab(pid, g, {x,z,ang})         : 입에 물려 붙잡히기 시작 (x,z = 박히는 자리)
  // cb.slam(pid, dmg, g)               : 땅에 박힐 때마다
  // cb.release(pid, g, x, z)           : 붙잡힘이 끝남
  function update(dtIn, nowMs, players, cb) {
    lastNow = nowMs;

    // 1) 플레이어 검이 맞는 순간 처리
    for (let i = swings.length - 1; i >= 0; i--) {
      const s = swings[i];
      if (nowMs < s.at) continue;
      swings.splice(i, 1);
      const pl = players.get(s.pid);
      if (!pl || !pl.spawned || pl.hp <= 0 || pl.y < -100) continue;
      const fx = Math.sin(pl.ry), fz = Math.cos(pl.ry), cosArc = Math.cos((s.arc / 2) * Math.PI / 180);
      for (const g of plants) {
        if (g.dead) continue;
        const dx = g.x - pl.x, dz = g.z - pl.z, d = Math.hypot(dx, dz);
        if (s.sq) { if (!inSquare(g.x, g.z, s.sq, F.HIT_RADIUS)) continue; }
        else {
          if (d > s.reach + F.HIT_RADIUS) continue;
          if (d > 0.8 + F.HIT_RADIUS && (dx * fx + dz * fz) / d < cosArc) continue;
        }
        const h = rollHit(pl, s.dmg);
        g.hp -= h.dmg;
        if (cb.hit) cb.hit(s.pid, g, h.dmg, h.crit, s.tag);
        if (g.hp <= 0) {
          if (g.mode === 2) endGrab(g, nowMs, cb);   // 붙잡고 있던 사람을 놓아줘요
          g.dead = true; g.mode = 0; g.winding = false; g.deadAt = nowMs;
          g.respawnAt = F.RESPAWN_SEC > 0 ? nowMs + F.RESPAWN_SEC * 1000 : Infinity;
          if (cb.kill) cb.kill(s.pid, g);
        }
      }
    }

    // 2) 파리지옥 행동
    for (const g of plants) {
      if (g.dead) {
        if (nowMs >= g.respawnAt) { g.dead = false; g.hp = F.HP; g.mode = 0; g.winding = false; g.atkReady = 0; g.awakeUntil = 0; g.grabPid = null; g.calmSince = nowMs; }
        continue;
      }
      if (g.blindUntil > nowMs) { g.ry = (nowMs / 1000 * 7) % 6.2832; g.hitAt = 0; g.winding = false; continue; }   // 광휘에 실명: 공격 못 하고 제자리에서 빙글빙글 (마법사 광휘 스킬)

      // ---- 사람을 입에 물고 땅에 박는 중 ----
      if (g.mode === 2) {
        const pl = players.get(g.grabPid);
        const el = (nowMs - g.grabStart) / 1000;
        if (!eligible(pl)) { endGrab(g, nowMs, cb); continue; }   // 그 사이 쓰러지거나 나감
        pl.x = g.mouthX; pl.z = g.mouthZ;   // 입이 있는 자리에 붙잡아 둠
        while (g.slamsDone < F.GRAB_SLAMS && el >= grabSlamTime(g.slamsDone)) {
          g.slamsDone++;
          if (cb.slam) cb.slam(pl.id, F.DAMAGE * F.GRAB_DAMAGE_MUL, g);
          if (!eligible(pl)) break;
        }
        if (!eligible(pl) || el >= grabTotalTime()) endGrab(g, nowMs, cb);
        continue;
      }

      // ---- 목표 고르기: 인식거리 안에서 가장 가까운 사람 ----
      let best = null, bd = Infinity;
      for (const pl of players.values()) {
        if (!eligible(pl)) continue;
        const d2 = (pl.x - g.x) ** 2 + (pl.z - g.z) ** 2;
        if (d2 <= A2 && d2 < bd) { bd = d2; best = pl; }
      }
      if (best) {
        if (g.mode === 0) { g.mode = 1; g.atkReady = Math.max(g.atkReady, nowMs + 400); }   // 잠에서 깸: 머리가 열린 뒤 곧 물기 시작
        g.awakeUntil = nowMs + 2500;
        g.calmSince = 0;
        g.tgt = best.id;
        g.tgtAng = Math.atan2(best.x - g.x, best.z - g.z);   // 머리들이 돌아볼 방향 (0 = +z, 시계 방향이 +)
      } else {
        g.tgt = null;
        if (g.mode === 1 && !g.winding && nowMs >= g.awakeUntil) g.mode = 0;
        if (!g.calmSince) g.calmSince = nowMs;
        else if (g.hp < F.HP && nowMs - g.calmSince >= F.REGEN_IDLE_SEC * 1000) g.hp = F.HP;
      }

      // ---- 물어뜯기: 0.9초마다 머리 하나 ----
      if (g.winding) {
        if (nowMs >= g.hitAt) {
          g.winding = false;
          const pl = players.get(g.biteTarget);
          if (eligible(pl)) {
            const d = Math.hypot(pl.x - g.x, pl.z - g.z);
            if (d <= F.BITE_RANGE + F.BITE_SLACK) {   // 젖히는 사이 멀리 피했으면 허탕
              if (g.grabbing) {   // 5%: 입에 넣고 땅에 박기
                g.mode = 2; g.grabPid = pl.id; g.grabStart = nowMs; g.slamsDone = 0;
                g.grabAng = Math.atan2(pl.x - g.x, pl.z - g.z);
                g.tgtAng = g.grabAng;
                g.mouthX = g.x + Math.sin(g.grabAng) * F.GRAB_MOUTH_DIST;
                g.mouthZ = g.z + Math.cos(g.grabAng) * F.GRAB_MOUTH_DIST;
                pl.x = g.mouthX; pl.z = g.mouthZ;
                if (cb.grab) cb.grab(pl.id, g, { x: g.mouthX, z: g.mouthZ, ang: g.grabAng });
              } else if (cb.hurt) cb.hurt(pl.id, F.DAMAGE, g);
            }
          }
        }
      } else if (best && nowMs >= g.atkReady) {
        const d = Math.sqrt(bd);
        if (d <= F.BITE_RANGE) {
          g.atkReady = nowMs + F.ATTACK_INTERVAL * 1000;
          g.biteN = (g.biteN + 1) & 255;                  // 화면이 이 숫자가 바뀌는 걸 보고 물어뜯는 모션을 시작해요
          g.headIdx = (g.headIdx + 1) % F.HEADS;          // 머리가 번갈아 한 번씩
          g.winding = true; g.hitAt = nowMs + F.BITE_WINDUP * 1000;
          g.biteTarget = best.id;
          g.grabbing = Math.random() < F.GRAB_CHANCE;
        }
      }
    }
  }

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
  // 어떤 플레이어가 쓰러지거나 나갔을 때: 그 사람을 붙잡고 있었거나 물려던 중이면 포기
  function dropTarget(pid) {
    for (const g of plants) {
      if (g.grabPid === pid) { g.grabPid = null; g.mode = 1; g.winding = false; g.atkReady = lastNow + F.ATTACK_INTERVAL * 1000; }
      if (g.biteTarget === pid) g.winding = false;
      if (g.tgt === pid) g.tgt = null;
    }
  }

  // 플레이어 주변 파리지옥 목록: [id, x, z, 방향, mode(3 = 죽어서 쓰러짐), hp, 물기횟수, 지금 무는 머리 번호, 머리들이 바라볼 방향]
  function snapshot(px, pz) {
    const v2 = F.VIEW_DIST * F.VIEW_DIST, out = [];
    const linger = (F.DEATH_FALL + F.DEATH_LIE) * 1000;
    for (const g of plants) {
      if (g.dead && lastNow - g.deadAt > linger) continue;
      if ((g.x - px) ** 2 + (g.z - pz) ** 2 > v2) continue;
      out.push([g.id, Math.round(g.x * 100) / 100, Math.round(g.z * 100) / 100, Math.round(g.ry * 100) / 100, g.dead ? 3 : g.mode, Math.round(g.hp), g.biteN, g.headIdx, Math.round(g.tgtAng * 100) / 100]);
    }
    return out;
  }

  return { plants, zone: { poly: zoneInfo.poly, label: zoneInfo.label }, update, playerAttack, playerSkill, playerSquare, dropTarget, snapshot };
}
