// 라플레시아 두뇌 (서버가 실행하는 부분): 정글 배치 · 꽃가루 공격(멀미 + 중독) · 피격 · 쓰러짐 · 리젠
// THREE 를 쓰지 않는 순수 계산 파일이라 서버(Node)와 브라우저가 같은 설정(RAFFLESIA)을 공유해요.
// 거리의 단위는 게임 좌표 단위(플레이어 키 약 2.4m)예요.
//
// 정글 배치: 정글(지형 'forest')의 한가운데는 조금 비워 두고, 정글을 3등분(120°씩)한 뒤
//           고릴라가 사는 구역(210~330°)이 아닌 "나머지 3분의 1"(ZONE_START_DEG ~ +120°)에만 라플레시아 COUNT 마리가 살아요.
//           (나머지 3분의 1 = 330~90°. 그 다음 구역 90~210° 는 나중에 파리지옥 8마리가 살 자리예요)
// 행동: 움직이지 않는 식물이에요. 평소엔 꽃봉오리로 닫혀 있다가, 사람이 인식거리(고릴라와 같음) 안에 들어오면 꽃이 활짝 열리고
//       ATTACK_WINDUP 초 동안 부풀어 올랐다가 노란 꽃가루를 뿜어요 → 그 순간 인식거리 안에 있는 사람에게 중독 + 멀미.
//       한 번 뿜은 뒤 ATTACK_COOLDOWN(5)초가 지나야 또 뿜어요. (뿜기 전에 인식거리 밖으로 도망치면 안 맞아요)

import { PLAYER_ATK, SKILLS, inSquare, dmgMul, rollHit, h32 } from './goblin-ai.mjs';
import { GORILLA } from './gorilla-ai.mjs';

export { SKILLS };

export const RAFFLESIA = {
  NAME: '라플레시아',
  LEVEL: 42,               // 몬스터 레벨 (server.js 의 MOB_LV 와 같아야 해요)
  COUNT: 14,               // 라플레시아 수
  ZONE_START_DEG: 330,     // 구역 시작 각도 (정글 중심 기준, 0=북 90=동 180=남 270=서). 330~450(=90)° = 정글의 북쪽~북동쪽 3분의 1
  ZONE_SPAN_DEG: 120,      // 구역의 각도 크기 (360 ÷ 3)
  CENTER_KEEP: GORILLA.CENTER_KEEP,   // 정글 한가운데 비워 두는 크기 (고릴라와 같음)
  SPACING: 28,             // 라플레시아끼리 최소 간격 (자리가 모자라면 자동으로 조금씩 줄여요)
  SIZE: 0.85,              // 모델 크기 배율 (활짝 열면 지름 약 5m)
  HIT_RADIUS: 2.2,         // 몸통 반지름 (플레이어 검이 닿는 거리에 더해짐)

  HP: Math.round(GORILLA.HP * 1.2),   // 체력 = 고릴라의 1.2배 (※ 따로 정해 주신 값이 없어서 경험치 배율과 같게 잡았어요. 바꾸려면 이 줄만 고치세요)
  AGGRO_DIST: GORILLA.AGGRO_DIST,     // 인식(꽃가루) 사거리 = 고릴라와 같음
  ATTACK_COOLDOWN: 5,      // 꽃가루를 뿜는 간격(초)
  ATTACK_WINDUP: 0.9,      // 꽃이 열리고 부풀다가 꽃가루를 뿜는 순간까지(초). 이 안에 인식거리 밖으로 나가면 안 맞아요
  ATTACK_SLACK: 1.0,       // 뿜는 순간엔 인식거리를 이만큼 더 봐줘요

  POISON_DAMAGE: 7,        // 중독: 한 번에 깎이는 체력
  POISON_TICK: 1,          // 중독: 깎이는 간격(초)
  POISON_TIME: 5,          // 중독 지속 시간(초) → 5초 × 7 = 총 35
  DIZZY_TIME: 5,           // 멀미 지속 시간(초): 이 동안 화면이 일렁거려요 (※ 따로 정해 주신 값이 없어서 중독과 같게 잡았어요)
  BLINK_LAST: 5,           // 상태이상이 끝나기 이 시간(초) 전부터 아이콘이 깜박여요 (5초짜리는 처음부터 끝까지 깜박임)

  REGEN_IDLE_SEC: 10,      // 사람이 인식거리 밖에 이 시간(초) 동안 없으면 체력 가득 회복
  DEATH_FALL: 1.4,         // 죽으면 시들어 쓰러지는 데 걸리는 시간(초)
  DEATH_LIE: 4.0,          // 쓰러진 채로 있다가 사라지기까지(초)
  RESPAWN_SEC: 90,         // 죽은 라플레시아가 다시 나타나는 시간(초). 0 이면 다시 안 나와요
  VIEW_DIST: 240,          // 플레이어에게 이 거리 안의 라플레시아만 전송
};

// ---------- 배치: 정글을 3등분해서 그중 한 구역(고릴라 구역 다음)에만 COUNT 마리 ----------
// 반환: { spawns: [{ x, z }], poly: [[x, z], ...] (구역 테두리), label: [x, z] }. 정글을 못 찾으면 { spawns: [], poly: [], label: null }
export function makeZone(T, seed, WATER_LEVEL, PLAY_RADIUS) {
  const sd = (Number(seed) | 0) || 1;
  const STEP = 20, R = PLAY_RADIUS;
  const okLand = (x, z) => {
    const h = T.height(x, z);
    if (h < WATER_LEVEL + 2.5) return false;
    const s = Math.max(Math.abs(T.height(x + 5, z) - h), Math.abs(T.height(x, z + 5) - h));
    return s < 2.6;   // 너무 가파른 비탈은 제외 (꽃이 넓게 펼쳐지니까 고릴라보다 조금 더 평평한 곳)
  };
  const none = { spawns: [], poly: [], label: null };

  // 1) 정글 땅 훑기 → 무게중심(c) 과 같은 넓이의 원 반지름(Rj)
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
  const hole = Rj * RAFFLESIA.CENTER_KEEP;
  const A0 = RAFFLESIA.ZONE_START_DEG, SPAN = RAFFLESIA.ZONE_SPAN_DEG;
  const bearing = (x, z) => ((Math.atan2(x - cx, -(z - cz)) * 180 / Math.PI) % 360 + 360) % 360;   // 0=북, 90=동
  const inWedge = (x, z) => (((bearing(x, z) - A0) % 360) + 360) % 360 < SPAN;   // 360° 를 넘어가는 구역(330→90)도 맞게
  const pointAt = (deg, r) => [cx + Math.sin(deg * Math.PI / 180) * r, cz - Math.cos(deg * Math.PI / 180) * r];

  // 2) 구역 테두리: 각도마다 가운데 구멍에서 시작해 정글이 끝나는 곳까지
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

  // 3) 구역 안의 후보 땅 → 시드로 섞은 순서대로 간격을 지키며 COUNT 곳 (활짝 핀 꽃 둘레도 정글이어야 해요)
  const isHome = (x, z) => T.biome(x, z) === 'forest' && okLand(x, z);
  const cand = [];
  for (const [x, z] of pts) {
    if (!inWedge(x, z)) continue;
    if (Math.hypot(x - cx, z - cz) < hole + 12) continue;
    if (!isHome(x, z)) continue;
    let ok = true;
    for (let a = 0; a < 4 && ok; a++) ok = T.biome(x + Math.cos(a * Math.PI / 2) * 6, z + Math.sin(a * Math.PI / 2) * 6) === 'forest';
    if (ok) cand.push([x, z]);
  }
  cand.sort((a, b) => h32(Math.round(a[0]), Math.round(a[1]), sd + 7) - h32(Math.round(b[0]), Math.round(b[1]), sd + 7));
  let picked = [];
  for (let sp = RAFFLESIA.SPACING; sp >= 8; sp -= 4) {   // 자리가 모자라면 간격을 조금씩 줄여서라도 COUNT 마리를 채워요
    picked = [];
    for (const c of cand) { if (picked.length >= RAFFLESIA.COUNT) break; if (picked.every((q) => Math.hypot(q[0] - c[0], q[1] - c[1]) >= sp)) picked.push(c); }
    if (picked.length >= RAFFLESIA.COUNT) break;
  }
  return { spawns: picked.map((p) => ({ x: p[0], z: p[1] })), poly, label };
}

// ---------- 라플레시아 시뮬레이션 ----------
// mode: 0 = 닫힘(잠자는 중), 1 = 열림(사람을 인식함), (스냅샷에서만) 3 = 죽어서 쓰러짐
export function createRafflesiaSim({ T, seed, WATER_LEVEL, PLAY_RADIUS }) {
  const sd = (Number(seed) | 0) || 1;
  const zoneInfo = makeZone(T, sd, WATER_LEVEL, PLAY_RADIUS);
  const plants = zoneInfo.spawns.map((c, id) => ({
    id, x: c.x, z: c.z, ry: h32(id, sd, 91) * Math.PI * 2, hp: RAFFLESIA.HP, mode: 0,
    awakeUntil: 0, calmSince: 0, atkReady: 0, atkN: 0, winding: false, hitAt: 0,
    dead: false, respawnAt: 0, deadAt: 0,
  }));
  const swings = [];   // 플레이어가 휘두른 검 (맞는 순간 대기 중)
  let lastNow = 0;

  const eligible = (pl) => !!pl && pl.spawned && pl.hp > 0 && pl.y >= -100;   // 땅 위에 있는 살아 있는 플레이어
  const A2 = RAFFLESIA.AGGRO_DIST * RAFFLESIA.AGGRO_DIST;

  // cb.poison(pid, plant) : 꽃가루를 맞은 사람마다 한 번씩 불려요 (서버가 중독 + 멀미를 걸어요)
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
        if (s.sq) { if (!inSquare(g.x, g.z, s.sq, RAFFLESIA.HIT_RADIUS)) continue; }
        else {
          if (d > s.reach + RAFFLESIA.HIT_RADIUS) continue;
          if (d > 0.8 + RAFFLESIA.HIT_RADIUS && (dx * fx + dz * fz) / d < cosArc) continue;
        }
        const h = rollHit(pl, s.dmg);   // 치명타 판정
        g.hp -= h.dmg;
        if (cb.hit) cb.hit(s.pid, g, h.dmg, h.crit, s.tag);
        if (g.hp <= 0) {
          g.dead = true; g.mode = 0; g.winding = false; g.deadAt = nowMs;
          g.respawnAt = RAFFLESIA.RESPAWN_SEC > 0 ? nowMs + RAFFLESIA.RESPAWN_SEC * 1000 : Infinity;
          if (cb.kill) cb.kill(s.pid, g);
        }
      }
    }

    // 2) 라플레시아 행동
    for (const g of plants) {
      if (g.dead) {
        if (nowMs >= g.respawnAt) { g.dead = false; g.hp = RAFFLESIA.HP; g.mode = 0; g.winding = false; g.atkReady = 0; g.awakeUntil = 0; g.calmSince = nowMs; }
        continue;
      }
      if (g.blindUntil > nowMs) { g.ry = (nowMs / 1000 * 7) % 6.2832; g.hitAt = 0; g.winding = false; continue; }   // 광휘에 실명: 공격 못 하고 제자리에서 빙글빙글 (마법사 광휘 스킬)
      // 인식거리 안의 사람 찾기
      let near = false;
      for (const pl of players.values()) {
        if (!eligible(pl)) continue;
        if ((pl.x - g.x) ** 2 + (pl.z - g.z) ** 2 <= A2) { near = true; break; }
      }
      if (near) {
        if (g.mode === 0) { g.mode = 1; g.atkReady = Math.max(g.atkReady, nowMs + 300); }   // 잠에서 깸: 꽃이 열린 뒤 곧 뿜기 시작
        g.awakeUntil = nowMs + 2500;   // 사람이 나가도 잠깐은 열려 있어요 (깜빡이지 않게)
        g.calmSince = 0;
      } else {
        if (g.mode === 1 && !g.winding && nowMs >= g.awakeUntil) g.mode = 0;
        if (!g.calmSince) g.calmSince = nowMs;
        else if (g.hp < RAFFLESIA.HP && nowMs - g.calmSince >= RAFFLESIA.REGEN_IDLE_SEC * 1000) g.hp = RAFFLESIA.HP;
      }

      // 꽃가루 공격: 5초에 한 번. 뿜는 순간 인식거리 안에 있는 사람 전부에게
      if (g.winding) {
        if (nowMs >= g.hitAt) {
          g.winding = false;
          const R2 = (RAFFLESIA.AGGRO_DIST + RAFFLESIA.ATTACK_SLACK) ** 2;
          for (const pl of players.values()) {
            if (!eligible(pl)) continue;
            if ((pl.x - g.x) ** 2 + (pl.z - g.z) ** 2 <= R2 && cb.poison) cb.poison(pl.id, g);
          }
        }
      } else if (near && nowMs >= g.atkReady) {
        g.atkReady = nowMs + RAFFLESIA.ATTACK_COOLDOWN * 1000;
        g.atkN = (g.atkN + 1) & 255;   // 화면이 이 숫자가 바뀌는 걸 보고 부풀었다가 꽃가루를 뿜는 모션을 시작해요
        g.winding = true;
        g.hitAt = nowMs + RAFFLESIA.ATTACK_WINDUP * 1000;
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
  function dropTarget() { /* 라플레시아는 특정 사람을 쫓지 않아서 할 일이 없어요 (다른 몬스터와 같은 모양으로 맞춰 둔 함수) */ }

  // 플레이어 주변 라플레시아 목록: [id, x, z, 방향, mode(3 = 죽어서 쓰러짐), hp, 공격횟수]
  function snapshot(px, pz) {
    const v2 = RAFFLESIA.VIEW_DIST * RAFFLESIA.VIEW_DIST, out = [];
    const linger = (RAFFLESIA.DEATH_FALL + RAFFLESIA.DEATH_LIE) * 1000;
    for (const g of plants) {
      if (g.dead && lastNow - g.deadAt > linger) continue;   // 누워 있는 동안만 계속 보내고, 그 뒤엔 목록에서 빠져 사라져요
      if ((g.x - px) ** 2 + (g.z - pz) ** 2 > v2) continue;
      out.push([g.id, Math.round(g.x * 100) / 100, Math.round(g.z * 100) / 100, Math.round(g.ry * 100) / 100, g.dead ? 3 : g.mode, Math.round(g.hp), g.atkN]);
    }
    return out;
  }

  return { plants, zone: { poly: zoneInfo.poly, label: zoneInfo.label }, update, playerAttack, playerSkill, playerSquare, dropTarget, snapshot };
}
