// 정글 부족지 두뇌 (서버가 실행하는 부분): 졸병 15마리 + 족장 보스 '태양의 후예, 우르카툼바'
// THREE 를 쓰지 않는 순수 계산 파일이라 서버(Node)와 브라우저가 같은 설정(TRIBE)을 공유해요.
// 거리·속도의 단위는 게임 좌표 단위(플레이어 걷기 속도 = 7 × 1.05 = 7.35 /초)예요.
//
// 흐름: 평소엔 졸병이 부족지 안에서 어슬렁 → 누가 인식 거리에 들어오면 졸병 전원이 달려와 창으로 공격
//       (이때 보스는 의자에 앉아 마법만 쓰고 무적) → 졸병을 다 잡으면 보스가 뛰어내려 착지 충격파 한 번
//       → 땅에서 지팡이로 싸움 (마법은 계속) → 죽으면 빛의 구체가 되어 폭발 (무조건 적중, 맞으면 체력 1)
// 마법: 5초마다 플레이어 한 명 위치에 빨간 원(0.5초) 뒤 빛 기둥 / 15초마다 전방위 빛(정면으로 보면 실명 5초, 등지면 무효)

import { PLAYER_ATK, SKILLS, inSquare, dmgMul, rollHit, h32 } from './goblin-ai.mjs';

export const TRIBE = {
  INVINCIBLE: false,         // true 면 보스·졸병 모두 무적 (못 잡음). false = 잡을 수 있음
  NAME: '태양의 후예, 우르카툼바',
  MINION_NAME: '부족 전사',
  MINION_COUNT: 25,
  MINION_HP: 1000,            // 졸병 체력
  MINION_DAMAGE: 50,         // 졸병 창 공격력
  MINION_HIT_RADIUS: 0.9,    // 몸통 반지름
  MINION_AGGRO: 26,          // 인식 거리 (한 명이 걸리면 졸병 전원이 달려옴)
  MINION_SPEED: 6.4,         // 추적 속도 (플레이어 걷기 7.35 보다 약간 느림)
  MINION_ATK_RANGE: 2.6,     // 창 사정거리
  MINION_ATK_COOLDOWN: 1.3,
  MINION_WINDUP: 0.5,        // 창을 뒤로 뺐다가 찌르는 순간까지(초). 이 안에 피하면 안 맞아요
  MINION_SLACK: 0.8,

  BOSS_HP: 7650,
  BOSS_HIT_RADIUS: 2.4,
  BOSS_DAMAGE: 80,           // 지팡이 내려치기
  BOSS_SPEED: 4.6,
  BOSS_ATK_RANGE: 4.6,
  BOSS_ATK_COOLDOWN: 2.4,
  BOSS_WINDUP: 0.9,
  SEAT_H: 3.5,               // 재단 위 의자 높이

  PILLAR_CD: 3, PILLAR_WARN: 0.5, PILLAR_RADIUS: 2.4, PILLAR_DAMAGE: 90, PILLAR_RANGE: 70,   // 빛 기둥: 3초마다(예전 5초), 맞으면 90
  NOVA_CD: 15, NOVA_CHARGE: 1.6, NOVA_RANGE: 80, NOVA_FRONT_DEG: 80, NOVA_BLIND_SEC: 5, NOVA_DAMAGE: 200,   // 전방위 빛: 정면으로 맞으면 실명 + 200 피해
  JUMP_SEC: 1.1, LAND_RADIUS: 14, LAND_DAMAGE: 50, LAND_AIR_H: 1.2,   // 착지 순간 땅에서 1.2m 이상 떠 있으면(점프) 안 맞아요
  DEATH_CHARGE: 4.5,         // 죽은 뒤 빛의 구체가 되어 폭발하기까지(초)
  EXPLODE_RANGE: 100,         // 폭발은 피할 수 없고, 이 안의 플레이어는 체력이 1이 돼요
  WANDER_LEASH: 8,
  LEASH: 130,                 // 부족지에서 이만큼 안에 아무도 없는 채로 RESET_AFTER 초가 지나면 처음 상태로
  RESET_AFTER: 6,
  RESPAWN_SEC: 90,          // 폭발한 뒤 다시 나타나는 시간(초)
  DEATH_LIE: 3.0,            // 졸병이 쓰러진 채 누워 있다가 사라지기까지(초)
  VIEW_DIST: 260,            // 이 거리 안의 플레이어에게만 전송
};

const TAU = Math.PI * 2;
const dist = (ax, az, bx, bz) => Math.hypot(ax - bx, az - bz);

// T.camp = { x, z, r } (terrain.js 가 정글 한가운데 평평한 곳에 정해 둠). 없으면 null
export function createTribeSim({ T, seed }) {
  const C = T.camp;
  if (!C) return null;
  const sd = (Number(seed) | 0) || 1;
  const gY = (x, z) => T.height(x, z);

  let phase = 'idle';   // idle → minions → drop → ground → dying → dead
  let engaged = false, lastNow = 0, noPlayerMs = 0, deadAt = 0, dyingAt = 0;
  const involved = new Set();   // 이 전투에 참여한 사람(공격했거나 공격당함) id — 보스 체력바는 이 사람들에게만 떠요
  const swings = [];
  const pending = [];   // 예약된 빛 기둥 { at, x, z }
  let fxCb = null;
  const fx = (o) => { if (fxCb) fxCb(o); };

  const boss = {
    x: C.x, z: C.z, y: gY(C.x, C.z) + TRIBE.SEAT_H, ry: 0, hp: TRIBE.BOSS_HP, anim: 'sit',
    hitters: new Map(), atkReady: 0, hitAt: 0, castUntil: 0, castKind: '',
    pillarAt: 0, novaAt: 0, jump: null, landUntil: 0, atkN: 0,
  };
  const minions = [];
  function buildMinions() {
    minions.length = 0;
    for (let i = 0; i < TRIBE.MINION_COUNT; i++) {
      const a = (i / TRIBE.MINION_COUNT) * TAU + (h32(sd, i, 1) - 0.5) * 0.4;
      const r = C.r * 0.38 + h32(sd, i, 2) * C.r * 0.34;   // 부족지가 넓어진 만큼 졸병도 넓게 퍼져 있어요
      const hx = C.x + Math.sin(a) * r, hz = C.z + Math.cos(a) * r;
      minions.push({
        id: i, hx, hz, x: hx, z: hz, ry: h32(sd, i, 3) * TAU, hp: TRIBE.MINION_HP, mode: 0, target: null,
        atkReady: 0, hitAt: 0, atkN: 0, wanderAt: 0, wx: hx, wz: hz, deadAt: 0,
      });
    }
  }
  buildMinions();

  const eligible = (pl) => !!pl && pl.spawned && pl.hp > 0 && pl.y >= -100;
  const nearest = (players, x, z, maxD = Infinity) => {
    let best = null, bd = maxD;
    for (const pl of players.values()) {
      if (!eligible(pl)) continue;
      const d = dist(pl.x, pl.z, x, z);
      if (d < bd) { bd = d; best = pl; }
    }
    return best;
  };

  function reset() {
    phase = 'idle'; engaged = false; noPlayerMs = 0; swings.length = 0; pending.length = 0; involved.clear();
    Object.assign(boss, {
      x: C.x, z: C.z, y: gY(C.x, C.z) + TRIBE.SEAT_H, ry: 0, hp: TRIBE.BOSS_HP, anim: 'sit', atkReady: 0, hitAt: 0,
      castUntil: 0, castKind: '', pillarAt: 0, novaAt: 0, jump: null, landUntil: 0,
    });
    boss.hitters.clear();
    buildMinions();
  }

  function startFight(now) {
    if (phase !== 'idle') return;
    phase = 'minions'; engaged = true;
    for (const m of minions) if (m.mode !== 3) m.mode = 1;
    boss.pillarAt = now + TRIBE.PILLAR_CD * 1000;
    boss.novaAt = now + TRIBE.NOVA_CD * 1000;
  }

  function killBoss(pid, now, cb) {
    phase = 'dying'; dyingAt = now; boss.anim = 'orb'; boss.hitAt = 0; boss.castUntil = 0; pending.length = 0;
    for (const m of minions) if (m.mode !== 3) { m.mode = 3; m.deadAt = now; }
    fx({ t: 'dying', dur: TRIBE.DEATH_CHARGE });
    if (cb.kill) cb.kill(pid, 'boss', [...boss.hitters.keys()], new Map(boss.hitters));
  }

  function applySwing(s, now, players, cb) {
    const pl = players.get(s.pid);
    if (!eligible(pl)) return;
    if (TRIBE.INVINCIBLE) return;   // 지금은 부족 보스·졸병을 못 잡게 막아둠
    const fx0 = Math.sin(pl.ry), fz0 = Math.cos(pl.ry), cosArc = s.arc ? Math.cos((s.arc / 2) * Math.PI / 180) : 1;
    const inRange = (e, rad) => {
      if (s.sq) return inSquare(e.x, e.z, s.sq, rad);
      const dx = e.x - pl.x, dz = e.z - pl.z, d = Math.hypot(dx, dz);
      if (d - rad > s.reach) return false;
      return !(d > 2.0 && (dx * fx0 + dz * fz0) / d < cosArc);
    };
    for (const m of minions) {
      if (m.mode === 3 || !inRange(m, TRIBE.MINION_HIT_RADIUS)) continue;
      involved.add(s.pid);
      const h = rollHit(pl, s.dmg);
      m.hp -= h.dmg;
      if (cb.hit) cb.hit(s.pid, m, h.dmg, h.crit, s.tag);
      if (phase === 'idle') startFight(now);
      if (m.hp <= 0) { m.hp = 0; m.mode = 3; m.deadAt = now; m.hitAt = 0; if (cb.kill) cb.kill(s.pid, 'minion', [s.pid], null); }
    }
    if (phase === 'ground' && boss.hp > 0 && inRange(boss, TRIBE.BOSS_HIT_RADIUS)) {   // 의자에 앉아 있는 동안은 무적
      involved.add(s.pid);
      const h = rollHit(pl, s.dmg);
      const eff = Math.min(h.dmg, Math.max(0, boss.hp));
      boss.hp -= h.dmg;
      if (cb.hit) cb.hit(s.pid, boss, h.dmg, h.crit, s.tag);
      boss.hitters.set(s.pid, (boss.hitters.get(s.pid) || 0) + eff);
      if (boss.hp <= 0) { boss.hp = 0; killBoss(s.pid, now, cb); }
    }
  }

  function tickMinion(m, dt, now, players, cb) {
    if (m.mode === 3) return;
    if (m.blindUntil > now) { m.ry = (now / 1000 * 7) % 6.2832; m.hitAt = 0; return; }   // 광휘에 실명: 공격 못 하고 제자리에서 빙글빙글
    if (m.hitAt && now >= m.hitAt) {   // 창이 찌르는 순간: 아직 사정거리 안이면 피해
      m.hitAt = 0;
      const t = players.get(m.target);
      if (eligible(t) && dist(t.x, t.z, m.x, m.z) <= TRIBE.MINION_ATK_RANGE + TRIBE.MINION_SLACK && cb.hurt) cb.hurt(t.id, TRIBE.MINION_DAMAGE, m);
    }
    if (phase === 'idle') {   // 어슬렁
      m.mode = 0;
      if (now >= m.wanderAt) {
        m.wanderAt = now + (2 + h32(sd, m.id, (now / 1000) | 0) * 3) * 1000;
        const a = h32(sd, m.id, ((now / 1000) | 0) + 7) * TAU, r = h32(sd, m.id, ((now / 1000) | 0) + 13) * TRIBE.WANDER_LEASH;
        m.wx = m.hx + Math.sin(a) * r; m.wz = m.hz + Math.cos(a) * r;
      }
      const d = dist(m.wx, m.wz, m.x, m.z);
      if (d > 0.6) {
        m.ry = Math.atan2(m.wx - m.x, m.wz - m.z); m.mode = 1;
        const step = Math.min(d, 1.7 * dt); m.x += Math.sin(m.ry) * step; m.z += Math.cos(m.ry) * step;
      }
      return;
    }
    const t = nearest(players, m.x, m.z);
    if (!t) { m.mode = 0; return; }
    m.target = t.id;
    const dx = t.x - m.x, dz = t.z - m.z, d = Math.hypot(dx, dz);
    if (m.hitAt) { m.mode = 2; return; }   // 찌르는 중엔 제자리
    if (d > 0.01) m.ry = Math.atan2(dx, dz);
    if (d > TRIBE.MINION_ATK_RANGE) {
      m.mode = 1;
      const step = Math.min(d - TRIBE.MINION_ATK_RANGE * 0.8, TRIBE.MINION_SPEED * dt);
      m.x += (dx / d) * step; m.z += (dz / d) * step;
      for (const o of minions) {   // 겹치지 않게 살짝 밀어내기
        if (o === m || o.mode === 3) continue;
        const ox = m.x - o.x, oz = m.z - o.z, od = Math.hypot(ox, oz);
        if (od > 0 && od < 1.1) { m.x += (ox / od) * 0.6 * dt * 3; m.z += (oz / od) * 0.6 * dt * 3; }
      }
    } else {
      m.mode = 2;
      if (now >= m.atkReady) { m.atkReady = now + TRIBE.MINION_ATK_COOLDOWN * 1000; m.atkN = (m.atkN + 1) & 255; m.hitAt = now + TRIBE.MINION_WINDUP * 1000; }
    }
  }

  function castMagic(now, players) {
    if (boss.castUntil && now < boss.castUntil) return;
    if (boss.castKind === 'nova' && boss.castUntil) {   // 충전이 끝나는 순간 전방위 빛 발사
      boss.castKind = ''; boss.castUntil = 0;
      fx({ t: 'nova', x: boss.x, y: boss.y, z: boss.z, range: TRIBE.NOVA_RANGE });
      const cosLim = Math.cos(TRIBE.NOVA_FRONT_DEG * Math.PI / 180);
      for (const pl of players.values()) {
        if (!eligible(pl)) continue;
        const dx = boss.x - pl.x, dz = boss.z - pl.z, d = Math.hypot(dx, dz);
        if (d > TRIBE.NOVA_RANGE || d < 0.01) continue;
        const facing = (Math.sin(pl.ry) * dx + Math.cos(pl.ry) * dz) / d > cosLim;   // 보스 쪽을 보고 있으면 실명
        if (facing) {   // 정면으로 맞음: 실명 + 큰 피해 (등지면 무효)
          involved.add(pl.id);
          if (cb0.blind) cb0.blind(pl.id, TRIBE.NOVA_BLIND_SEC);
          if (cb0.hurt) cb0.hurt(pl.id, TRIBE.NOVA_DAMAGE, boss);
        }
      }
      return;
    }
    if (now >= boss.novaAt) {
      boss.novaAt = now + TRIBE.NOVA_CD * 1000;
      boss.castKind = 'nova'; boss.castUntil = now + TRIBE.NOVA_CHARGE * 1000;
      fx({ t: 'novaCharge', dur: TRIBE.NOVA_CHARGE });
      return;
    }
    if (now >= boss.pillarAt) {
      boss.pillarAt = now + TRIBE.PILLAR_CD * 1000;
      const cand = [];
      for (const pl of players.values()) if (eligible(pl) && dist(pl.x, pl.z, boss.x, boss.z) <= TRIBE.PILLAR_RANGE) cand.push(pl);
      if (!cand.length) return;
      const pl = cand[Math.floor(Math.random() * cand.length)];
      pending.push({ at: now + TRIBE.PILLAR_WARN * 1000, x: pl.x, z: pl.z });
      fx({ t: 'pillarWarn', x: pl.x, z: pl.z, r: TRIBE.PILLAR_RADIUS, dur: TRIBE.PILLAR_WARN });
    }
  }
  let cb0 = {};

  function update(dtIn, now, players, cb) {
    const dt = Math.min(dtIn, 0.2);
    const rawHurt = cb.hurt;
    cb = { ...cb, hurt: (id, d, src) => { involved.add(id); return rawHurt && rawHurt(id, d, src); } };   // 맞은 사람도 전투 참여자
    lastNow = now; cb0 = cb; fxCb = cb.fx || null;

    for (let i = swings.length - 1; i >= 0; i--) {   // 플레이어 공격이 맞는 순간
      const s = swings[i];
      if (now < s.at) continue;
      swings.splice(i, 1);
      if (phase !== 'dead' && phase !== 'dying') applySwing(s, now, players, cb);
    }

    if (phase === 'dead') { if (now - deadAt >= TRIBE.RESPAWN_SEC * 1000) { reset(); fx({ t: 'reset' }); } return; }

    if (phase === 'idle') {   // 인식: 부족지 근처이거나 졸병 인식 거리 안
      for (const pl of players.values()) {
        if (!eligible(pl)) continue;
        if (dist(pl.x, pl.z, C.x, C.z) <= C.r + 4 || minions.some((m) => m.mode !== 3 && dist(pl.x, pl.z, m.x, m.z) <= TRIBE.MINION_AGGRO)) { startFight(now); break; }
      }
    }

    for (const m of minions) tickMinion(m, dt, now, players, cb);

    // 리쉬: 부족지 근처에 아무도 없으면(전멸 포함) 처음 상태로
    if (engaged && phase !== 'dying') {
      let near = false;
      for (const pl of players.values()) if (eligible(pl) && dist(pl.x, pl.z, C.x, C.z) <= TRIBE.LEASH) { near = true; break; }
      noPlayerMs = near ? 0 : noPlayerMs + dt * 1000;
      if (noPlayerMs > TRIBE.RESET_AFTER * 1000) { reset(); fx({ t: 'reset' }); return; }
    }

    // 졸병 전멸 → 보스가 내려옴
    if (phase === 'minions' && minions.every((m) => m.mode === 3)) {
      const t = nearest(players, boss.x, boss.z);
      const ang = t ? Math.atan2(t.x - C.x, t.z - C.z) : 0;
      const ex = C.x + Math.sin(ang) * 9, ez = C.z + Math.cos(ang) * 9;
      boss.jump = { at: now, sx: boss.x, sy: boss.y, sz: boss.z, ex, ez, ey: gY(ex, ez) };
      boss.ry = ang; boss.anim = 'jump'; boss.castKind = ''; boss.castUntil = 0; phase = 'drop';
      fx({ t: 'jump', ex, ez });
    }

    if (phase === 'drop') {
      const j = boss.jump, k = Math.min(1, (now - j.at) / (TRIBE.JUMP_SEC * 1000));
      boss.x = j.sx + (j.ex - j.sx) * k; boss.z = j.sz + (j.ez - j.sz) * k;
      boss.y = j.sy + (j.ey - j.sy) * k + Math.sin(k * Math.PI) * 7;
      if (k >= 1) {   // 착지: 충격파 한 번 (점프하고 있으면 피함)
        boss.y = j.ey; boss.jump = null; phase = 'ground'; boss.anim = 'land'; boss.landUntil = now + 600; boss.atkReady = now + 1500;
        fx({ t: 'land', x: boss.x, y: boss.y, z: boss.z, r: TRIBE.LAND_RADIUS });
        for (const pl of players.values()) {
          if (!eligible(pl) || dist(pl.x, pl.z, boss.x, boss.z) > TRIBE.LAND_RADIUS) continue;
          if (pl.y - gY(pl.x, pl.z) > TRIBE.LAND_AIR_H) continue;
          if (cb.hurt) cb.hurt(pl.id, TRIBE.LAND_DAMAGE, boss);
        }
        boss.pillarAt = Math.max(boss.pillarAt, now + 2000); boss.novaAt = Math.max(boss.novaAt, now + 4000);
      }
    }

    if (phase === 'minions' || phase === 'ground') {
      // 빛 기둥이 떨어지는 순간
      for (let i = pending.length - 1; i >= 0; i--) {
        const q = pending[i];
        if (now < q.at) continue;
        pending.splice(i, 1);
        fx({ t: 'pillar', x: q.x, z: q.z, r: TRIBE.PILLAR_RADIUS });
        for (const pl of players.values()) if (eligible(pl) && dist(pl.x, pl.z, q.x, q.z) <= TRIBE.PILLAR_RADIUS && cb.hurt) cb.hurt(pl.id, TRIBE.PILLAR_DAMAGE, boss);
      }
      castMagic(now, players);
      const casting = boss.castUntil && now < boss.castUntil;

      if (phase === 'minions') boss.anim = casting ? 'cast' : 'sit';
      else {   // 땅에서: 쫓아가서 지팡이 내려치기
        if (boss.hitAt && now >= boss.hitAt) {
          boss.hitAt = 0;
          for (const pl of players.values()) if (eligible(pl) && dist(pl.x, pl.z, boss.x, boss.z) <= TRIBE.BOSS_ATK_RANGE + 1 && cb.hurt) cb.hurt(pl.id, TRIBE.BOSS_DAMAGE, boss);
        }
        const t = nearest(players, boss.x, boss.z);
        if (casting) boss.anim = 'cast';
        else if (boss.hitAt) boss.anim = 'swing';
        else if (now < boss.landUntil) boss.anim = 'land';
        else if (!t) boss.anim = 'stand';
        else {
          const dx = t.x - boss.x, dz = t.z - boss.z, d = Math.hypot(dx, dz);
          if (d > 0.01) boss.ry = Math.atan2(dx, dz);
          if (d > TRIBE.BOSS_ATK_RANGE) {
            const step = Math.min(d - TRIBE.BOSS_ATK_RANGE * 0.8, TRIBE.BOSS_SPEED * dt);
            boss.x += (dx / d) * step; boss.z += (dz / d) * step; boss.y = gY(boss.x, boss.z); boss.anim = 'walk';
          } else if (now >= boss.atkReady) {
            boss.atkReady = now + TRIBE.BOSS_ATK_COOLDOWN * 1000; boss.hitAt = now + TRIBE.BOSS_WINDUP * 1000; boss.anim = 'swing';
          } else boss.anim = 'stand';
        }
      }
    }

    if (phase === 'dying') {   // 빛의 구체로 변하는 중 → 폭발
      boss.y += 0.8 * dt;
      if (now - dyingAt >= TRIBE.DEATH_CHARGE * 1000) {
        fx({ t: 'explode', x: boss.x, y: boss.y, z: boss.z, range: TRIBE.EXPLODE_RANGE });
        for (const pl of players.values()) if (eligible(pl) && dist(pl.x, pl.z, boss.x, boss.z) <= TRIBE.EXPLODE_RANGE && cb.setHp1) cb.setHp1(pl.id);
        phase = 'dead'; deadAt = now; boss.anim = 'dead'; engaged = false; involved.clear();
      }
    }
  }

  function playerAttack(pl, now) {
    swings.push({ tag: pl.skTag, pid: pl.id, at: now + PLAYER_ATK.DELAY * 1000, dmg: PLAYER_ATK.DAMAGE * dmgMul(pl), reach: PLAYER_ATK.REACH, arc: PLAYER_ATK.ARC_DEG });
  }
  function playerSkill(pl, id, now) {
    const k = SKILLS[id];
    if (!k) return;
    swings.push({ tag: pl.skTag, pid: pl.id, at: now + k.DELAY * 1000, dmg: k.DAMAGE * dmgMul(pl), reach: k.REACH, arc: k.ARC_DEG });
  }
  function playerSquare(pl, now, sq) {
    swings.push({ tag: pl.skTag, pid: pl.id, at: now + sq.delay * 1000, dmg: sq.dmg * dmgMul(pl), sq: { cx: sq.cx, cz: sq.cz, ry: sq.ry, r: sq.r, half: sq.half, halfL: sq.halfL } });   // halfL = 앞뒤 길이 (화살·마나 구체처럼 길쭉한 직사각형일 때만)
  }
  function dropTarget(pid) { for (const m of minions) if (m.target === pid) { m.target = null; m.hitAt = 0; } }

  // 부족지 근처 플레이어에게 보낼 상태. 멀면 null
  // { p: 단계, e: 전투중(0/1), i: 내가 참여자(0/1), b: [x, y, z, 방향, 체력, 최대체력, 동작], m: [[번호, x, z, 방향, mode(3=쓰러짐), 체력, 공격횟수], ...] }
  const r2 = (n) => Math.round(n * 100) / 100;
  function snapshot(px, pz, pid) {
    if (dist(px, pz, C.x, C.z) > TRIBE.VIEW_DIST) return null;
    return {
      p: phase, e: engaged ? 1 : 0, i: involved.has(pid) ? 1 : 0,   // i = 이 사람이 전투 참여자인가 (체력바 표시용)
      b: [r2(boss.x), r2(boss.y), r2(boss.z), r2(boss.ry), Math.ceil(boss.hp), TRIBE.BOSS_HP, boss.anim],
      m: minions.filter((m) => !(m.mode === 3 && lastNow - m.deadAt > TRIBE.DEATH_LIE * 1000)).map((m) => [m.id, r2(m.x), r2(m.z), r2(m.ry), m.mode, Math.ceil(m.hp), m.atkN]),
    };
  }

  function damageRows(nameOf) {   // 보스 체력바 오른쪽 아래: [[닉네임, 보스 체력을 깎은 %], ...] 많이 깎은 순 최대 8명
    return [...boss.hitters.entries()].map(([hid, d]) => { const n = nameOf(hid); return n ? [n, Math.round(d / TRIBE.BOSS_HP * 1000) / 10] : null; }).filter(Boolean).sort((a, b) => b[1] - a[1]).slice(0, 8);
  }

  return { camp: C, hpMax: TRIBE.BOSS_HP, damageRows, boss, minions, update, playerAttack, playerSkill, playerSquare, dropTarget, snapshot, get engaged() { return engaged; }, get phase() { return phase; } };
}
