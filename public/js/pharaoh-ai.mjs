// 파라오 두뇌 (서버가 실행하는 부분)
// 피라미드 한가운데 방의 관 속에서 자다가, 누가 깨우면(컷씬이 끝난 뒤부터) 방 안에서 싸워요.
// THREE 를 쓰지 않는 순수 계산 파일이라 서버(Node)와 브라우저가 같은 설정(PHARAOH)을 공유해요.
// 거리·속도의 단위는 게임 좌표 단위(플레이어 걷기 속도 = 7 × 1.05 = 7.35 /초)예요.
//
// ── 능력치 ─────────────────────────────────────────────
//   레벨 90 · 체력 100000 · 평타 1000 · 처치 후 60초 뒤 다시 나타남
// ── 스킬 3개 ───────────────────────────────────────────
//   ① 모래 소용돌이: 소용돌이 3개를 만들어 방 안을 돌아다니게 해요. 10초 동안 유지, 사람이 닿아 있으면
//                    1초에 10번(0.1초마다) 100씩 피해 (닿아 있는 동안만)
//   ② 사막의 가호  : 미라와 같은 버프 (8초 동안 받는 피해 -50% · 주는 피해 +50%, 20초마다)
//   ③ 미라 소환    : 땅에서 미라 5마리가 솟아올라 싸워요 (소환 미라는 경험치·전리품이 없고, 파라오가 쓰러지면 같이 사라져요)
// ── 경험치·전리품 ──────────────────────────────────────
//   경험치는 server.js 의 MOB_EXP_FIXED.pharaoh, 전리품은 items.mjs 의 LOOT.pharaoh 에서 바꿔요.

import { PLAYER_ATK, SKILLS, inSquare, dmgMul, rollHit } from './goblin-ai.mjs';

export const PHARAOH = {
  NAME: '파라오',
  LEVEL: 90,
  HP: 100000,              // 체력
  DAMAGE: 1000,            // 평타 공격력
  RESPAWN_SEC: 60,         // 쓰러진 뒤 다시 나타나기까지(초). 처치한 순간부터 센다
  HIT_RADIUS: 2.6,         // 몸통 반지름 (플레이어 검이 닿는 거리에 더해짐)
  BODY_R: 2.0,             // 걸을 때 기둥·벽에 부딪히는 반지름
  STAND_DZ: 8.4,           // 관 앞으로 걸어 나와 서는 거리 (pharaoh.js 의 WALK_DIST 와 같게)
  WAKE_SEC: 12.2,          // 깨어나는 컷씬 길이 (pharaoh.js 의 PHARAOH_SEQ.DUR 와 같게). 이 시간이 지나야 싸우기 시작해요

  CHASE_SPEED: 6.2,        // 쫓아오는 속도 (플레이어 걷기 7.35 보다 약간 느려요)
  ATTACK_RANGE: 4.8,       // 평타 사정거리 (파라오 중심 ~ 플레이어 중심)
  ATTACK_COOLDOWN: 2.2,    // 평타 간격(초)
  ATTACK_WINDUP: 0.9,      // 팔을 들었다가 내려치는 순간까지(초). 이 안에 대쉬(Q)로 피하면 안 맞아요
  ATTACK_SLACK: 1.2,       // 내려치는 순간엔 사정거리를 이만큼 더 봐줘요
  GIVEUP_SEC: 8,           // 방 안에 싸울 사람이 이 시간(초) 동안 없으면 체력을 다 채우고 제자리로 돌아가요
  ROOM_MARGIN: 3.5,        // 방 벽에서 이만큼 안쪽으로만 다녀요
  DEATH_FALL: 2.4,         // 죽으면 쓰러지는 데 걸리는 시간(초)
  DEATH_LIE: 6.0,          // 쓰러진 채로 누워 있다가 모래가 되어 사라지기까지(초)
  VIEW_DIST: 140,          // 플레이어에게 이 거리 안에 있을 때만 전송
  FIRST_SKILL_DELAY: 4,    // 싸움이 시작되고 처음 스킬을 쓰기까지(초)
  SKILL_GAP: 2.5,          // 스킬 하나를 끝낸 뒤 다음 스킬을 쓰기까지 최소 간격(초)

  // ---- 스킬 '사막의 가호' (사막 미라의 가호와 같은 숫자: mummy-ai.mjs 의 BLESS_*) ----
  BLESS_CAST: 1.1,         // 시전 모션 시간(초)
  BLESS_SEC: 8,            // 버프 지속 시간(초)
  BLESS_COOLDOWN: 20,      // 시전이 끝난 뒤 다시 쓰기까지(초)
  BLESS_TAKEN_MUL: 0.5,    // 버프 중 받는 피해 배율 (-50%)
  BLESS_DEALT_MUL: 1.5,    // 버프 중 평타 피해 배율 (+50%)

  // ---- 스킬 '모래 소용돌이' ----
  VORTEX: {
    NAME: '모래 소용돌이',
    COUNT: 3,              // 한 번에 만드는 소용돌이 수
    CAST: 1.4,             // 시전 모션 시간(초)
    SEC: 10,               // 소용돌이가 돌아다니는 시간(초)
    COOLDOWN: 28,          // 시전이 끝난 뒤 다시 쓰기까지(초)
    TICK: 0.1,             // 피해 간격(초) → 1초에 10번
    TICK_DAMAGE: 100,      // 한 번(1틱)에 들어가는 피해. 소용돌이 안에 서 있는 동안만 들어가요
    RADIUS: 2.8,           // 소용돌이 반지름 (플레이어 중심이 이 안이면 맞아요)
    SPEED: 5.5,            // 돌아다니는 속도 (플레이어 걷기 7.35 보다 느려서 피할 수 있어요)
    HOMING: 0.5,           // 다음 목적지를 사람 근처로 정할 확률 (나머지는 방 안 아무 곳)
  },

  // ---- 스킬 '미라 소환' ----
  SUMMON: {
    NAME: '미라 소환',
    COUNT: 5,              // 소환하는 미라 수
    CAST: 1.8,             // 시전 모션 시간(초). 이 동안 바닥에 갈라진 자국이 보이고, 끝나면 미라가 솟아요
    COOLDOWN: 30,          // 시전이 끝난 뒤 다시 쓰기까지(초)
    RISE: 1.6,             // 미라가 땅에서 올라오는 데 걸리는 시간(초) (이 동안은 공격도 맞지도 않아요)
    MIN_DIST: 5,           // 파라오에게서 최소 이만큼 떨어진 곳에 솟아요
    MAX_ALIVE: 10,         // 소환 미라가 이만큼 살아 있으면 더 소환하지 않아요
  },
};

// mode: 0 = 대기, 1 = 이동, 2 = 평타(사정거리 안), 3 = 죽어서 쓰러짐, 4 = 스킬 시전 중 (castKind: 1 소용돌이 · 2 가호 · 3 소환)
export const PH_MODE = { IDLE: 0, MOVE: 1, ATTACK: 2, DEAD: 3, CAST: 4 };

const TAU = Math.PI * 2;
const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
const r2 = (v) => Math.round(v * 100) / 100;
const r1 = (v) => Math.round(v * 10) / 10;

// room = { x, z, half } (파라오의 방), coffin = { x, z }, collide(x, z, r) → { x, z } (기둥·벽 충돌),
// eligible(pl) → 싸울 수 있는 플레이어인지 (살아 있고 피라미드 안에 있음), summonAlive() → 지금 살아 있는 소환 미라 수
export function createPharaohSim({ room, coffin, collide, eligible: eligibleFn, summonAlive }) {
  const C = PHARAOH, V = C.VORTEX, S = C.SUMMON;
  const homeX = coffin.x, homeZ = coffin.z + C.STAND_DZ;
  const lim = Math.max(4, room.half - C.ROOM_MARGIN);
  const inRoom = (pl) => Math.abs(pl.x - room.x) <= room.half + 3 && Math.abs(pl.z - room.z) <= room.half + 3;
  const ok = (pl) => !!pl && !!eligibleFn(pl) && inRoom(pl);

  const ph = {
    x: homeX, z: homeZ, ry: 0, hp: C.HP, mode: PH_MODE.IDLE, target: null, engaged: false,
    active: false, wakeAt: 0, dead: false, deadAt: 0, respawnAt: 0,
    atkReady: 0, atkN: 0, hitAt: 0,
    castKind: 0, castUntil: 0, castN: 0, nextSkillAt: 0, vortReady: 0, summonReady: 0, blessReady: 0, blessUntil: 0,
    spawnN: 0, idleSince: 0,
    hitters: new Map(),   // 피해를 준 사람 id → 누적 피해량 (체력 7% 이상 깎은 사람만 보상)
  };
  let started = false;
  let vortices = [], vortAcc = 0, pendingSummon = null;
  const swings = [];
  let lastNow = 0;

  const blessed = (now) => ph.blessUntil > now;
  const angDiff = (a, b) => { let d = (b - a) % TAU; if (d > Math.PI) d -= TAU; if (d < -Math.PI) d += TAU; return d; };

  function resetCombat() {   // 싸움 상태만 처음으로 (체력 가득 · 제자리 · 스킬 쿨타임 초기화)
    ph.x = homeX; ph.z = homeZ; ph.ry = 0; ph.hp = C.HP; ph.mode = PH_MODE.IDLE; ph.target = null; ph.engaged = false;
    ph.atkReady = 0; ph.hitAt = 0; ph.castKind = 0; ph.castUntil = 0; ph.nextSkillAt = 0;
    ph.vortReady = 0; ph.summonReady = 0; ph.blessReady = 0; ph.blessUntil = 0; ph.idleSince = 0;
    ph.hitters.clear(); vortices = []; vortAcc = 0; pendingSummon = null; swings.length = 0;
  }
  // 관 속에서 다시 자는 상태로 (피라미드가 사라지거나 개발자가 처음으로 돌릴 때)
  function reset() {
    resetCombat();
    ph.active = false; ph.wakeAt = 0; ph.dead = false; ph.deadAt = 0; ph.respawnAt = 0; started = false;
  }
  // 누가 파라오를 깨웠어요: WAKE_SEC 뒤부터 싸워요 (그 사이는 컷씬)
  function start(nowMs) {
    reset();
    started = true;
    ph.wakeAt = nowMs + C.WAKE_SEC * 1000;
  }

  function pickWay(v, players) {   // 소용돌이의 다음 목적지: 사람 근처 또는 방 안 아무 곳
    let tx, tz;
    if (Math.random() < V.HOMING) {
      const list = [];
      for (const pl of players.values()) if (ok(pl)) list.push(pl);
      if (list.length) { const p = list[Math.floor(Math.random() * list.length)]; tx = p.x + (Math.random() - 0.5) * 8; tz = p.z + (Math.random() - 0.5) * 8; }
    }
    if (tx === undefined) { tx = room.x + (Math.random() * 2 - 1) * lim; tz = room.z + (Math.random() * 2 - 1) * lim; }
    v.tx = clamp(tx, room.x - lim, room.x + lim); v.tz = clamp(tz, room.z - lim, room.z + lim);
  }

  function summonPoints() {   // 미라가 솟을 자리 5곳: 파라오에게서 멀고, 서로 떨어져 있고, 기둥 안이 아닌 곳
    const pts = [];
    for (let tries = 0; tries < 80 && pts.length < S.COUNT; tries++) {
      const x = room.x + (Math.random() * 2 - 1) * lim, z = room.z + (Math.random() * 2 - 1) * lim;
      const c = collide ? collide(x, z, 1.6) : { x, z };
      if (Math.hypot(c.x - x, c.z - z) > 0.05) continue;                     // 기둥·관에 걸치는 자리는 버림
      if (Math.hypot(x - ph.x, z - ph.z) < S.MIN_DIST) continue;
      if (pts.some((q) => Math.hypot(q.x - x, q.z - z) < 4)) continue;
      pts.push({ x: r2(x), z: r2(z) });
    }
    while (pts.length < S.COUNT) {                                            // 자리가 모자라면 파라오 둘레에 억지로
      const a = (pts.length / S.COUNT) * TAU;
      pts.push({ x: r2(clamp(ph.x + Math.cos(a) * 8, room.x - lim, room.x + lim)), z: r2(clamp(ph.z + Math.sin(a) * 8, room.z - lim, room.z + lim)) });
    }
    return pts;
  }

  function startCast(kind, nowMs, cb) {
    const sec = kind === 1 ? V.CAST : kind === 2 ? C.BLESS_CAST : S.CAST;
    ph.castKind = kind; ph.castN = (ph.castN + 1) & 255;
    ph.castUntil = nowMs + sec * 1000;
    ph.nextSkillAt = ph.castUntil + C.SKILL_GAP * 1000;
    ph.atkReady = Math.max(ph.atkReady, ph.castUntil + 400);
    ph.hitAt = 0; ph.mode = PH_MODE.CAST; ph.engaged = true;
    if (kind === 3) {
      pendingSummon = summonPoints();
      if (cb.fx) cb.fx({ k: 'summon', pts: pendingSummon.map((p) => [p.x, p.z]), sec: S.CAST, rise: S.RISE });   // 바닥에 갈라진 자국 (시전 동안)
    }
  }
  function finishCast(nowMs, players, cb) {
    const kind = ph.castKind;
    ph.castUntil = 0;
    if (kind === 1) {   // 소용돌이 3개: 파라오 둘레에서 시작해 방 안을 돌아다녀요
      vortices = [];
      const a0 = Math.random() * TAU;
      for (let i = 0; i < V.COUNT; i++) {
        const a = a0 + (i / V.COUNT) * TAU;
        const v = { id: i, x: clamp(ph.x + Math.cos(a) * 4, room.x - lim, room.x + lim), z: clamp(ph.z + Math.sin(a) * 4, room.z - lim, room.z + lim), tx: 0, tz: 0, until: nowMs + V.SEC * 1000 };
        pickWay(v, players); vortices.push(v);
      }
      vortAcc = 0;
      ph.vortReady = nowMs + V.COOLDOWN * 1000;
    } else if (kind === 2) {   // 사막의 가호
      ph.blessUntil = nowMs + C.BLESS_SEC * 1000;
      ph.blessReady = nowMs + C.BLESS_COOLDOWN * 1000;
    } else if (kind === 3) {   // 미라 소환
      ph.summonReady = nowMs + S.COOLDOWN * 1000;
      if (pendingSummon && cb.summon) cb.summon(pendingSummon, ph.target);
      pendingSummon = null;
    }
  }
  function pickSkill(nowMs) {   // 쓸 수 있는 스킬 중 하나를 골라요 (없으면 0)
    const opts = [];
    if (nowMs >= ph.vortReady && !vortices.length) opts.push(1);
    if (nowMs >= ph.blessReady && !blessed(nowMs)) opts.push(2);
    if (nowMs >= ph.summonReady && (!summonAlive || summonAlive() < S.MAX_ALIVE)) opts.push(3);
    return opts.length ? opts[Math.floor(Math.random() * opts.length)] : 0;
  }

  function returnHome(cb) {   // 싸울 사람이 없어서 포기: 체력 가득 + 제자리 + 소환 미라 정리
    resetCombat();
    if (cb.home) cb.home();
  }

  function update(dtIn, nowMs, players, cb) {
    const dt = Math.min(dtIn, 0.2);
    lastNow = nowMs;
    if (!started) return;
    if (!ph.active) {   // 깨어나는 컷씬 동안은 가만히 (맞지도 않아요)
      if (nowMs < ph.wakeAt) return;
      ph.active = true; ph.atkReady = nowMs + 1500; ph.nextSkillAt = nowMs + C.FIRST_SKILL_DELAY * 1000;
    }

    // 1) 플레이어 공격이 맞는 순간 처리
    for (let i = swings.length - 1; i >= 0; i--) {
      const s = swings[i];
      if (nowMs < s.at) continue;
      swings.splice(i, 1);
      const pl = players.get(s.pid);
      if (!ok(pl) || ph.dead) continue;
      const fx = Math.sin(pl.ry), fz = Math.cos(pl.ry), cosArc = Math.cos((s.arc / 2) * Math.PI / 180);
      const dx = ph.x - pl.x, dz = ph.z - pl.z, d = Math.hypot(dx, dz);
      if (s.sq) { if (!inSquare(ph.x, ph.z, s.sq, C.HIT_RADIUS)) continue; }
      else {
        if (d - C.HIT_RADIUS > s.reach) continue;
        if (d > 2.0 && (dx * fx + dz * fz) / d < cosArc) continue;
      }
      const h = rollHit(pl, s.dmg);                                           // 치명타 판정
      const dealt = blessed(nowMs) ? h.dmg * C.BLESS_TAKEN_MUL : h.dmg;       // 사막의 가호 중이면 받는 피해 -50%
      const eff = Math.min(dealt, Math.max(0, ph.hp));                        // 남은 체력보다 세게 때려도 실제로 깎은 만큼만 기여로 쳐요
      ph.hp -= dealt;
      if (cb.hit) cb.hit(s.pid, ph, dealt, h.crit, s.tag);
      ph.hitters.set(s.pid, (ph.hitters.get(s.pid) || 0) + eff);
      ph.engaged = true;
      if (ph.hp <= 0) {
        ph.hp = 0; ph.dead = true; ph.mode = PH_MODE.DEAD; ph.target = null; ph.hitAt = 0; ph.castUntil = 0; ph.blessUntil = 0; ph.engaged = false;
        ph.deadAt = nowMs; ph.respawnAt = C.RESPAWN_SEC > 0 ? nowMs + C.RESPAWN_SEC * 1000 : Infinity;
        vortices = []; pendingSummon = null;
        if (cb.kill) cb.kill(s.pid, ph, [...ph.hitters.keys()], new Map(ph.hitters));
        if (cb.died) cb.died();
        break;
      }
    }

    // 2) 죽어 있는 동안: 시간이 되면 관 앞에서 다시 나타남 (깨어나는 컷씬 없이 바로)
    if (ph.dead) {
      if (nowMs >= ph.respawnAt) {
        resetCombat();
        ph.dead = false; ph.spawnN = (ph.spawnN + 1) & 255;
        ph.atkReady = nowMs + 1500; ph.nextSkillAt = nowMs + C.FIRST_SKILL_DELAY * 1000;
      }
      return;
    }

    // 3) 모래 소용돌이: 돌아다니다가 사람이 닿아 있으면 0.1초마다 피해
    if (vortices.length) {
      for (let i = vortices.length - 1; i >= 0; i--) {
        const v = vortices[i];
        if (nowMs >= v.until) { vortices.splice(i, 1); continue; }
        const dx = v.tx - v.x, dz = v.tz - v.z, d = Math.hypot(dx, dz);
        if (d < 1) pickWay(v, players);
        else { const st = Math.min(d, V.SPEED * dt); v.x += dx / d * st; v.z += dz / d * st; }
      }
      vortAcc += dt;
      while (vortAcc >= V.TICK) {
        vortAcc -= V.TICK;
        for (const pl of players.values()) {
          if (!ok(pl)) continue;
          if (vortices.some((v) => Math.hypot(pl.x - v.x, pl.z - v.z) <= V.RADIUS) && cb.hurt) cb.hurt(pl.id, V.TICK_DAMAGE, ph);   // 여러 개가 겹쳐도 한 틱에 한 번만
        }
      }
    }

    // 4) 평타 마무리: 팔이 내려오는 순간 아직 사정거리 안이면 피해 (그 전에 피하면 안 맞음)
    if (ph.hitAt && nowMs >= ph.hitAt) {
      ph.hitAt = 0;
      const t = players.get(ph.target);
      if (ok(t) && Math.hypot(t.x - ph.x, t.z - ph.z) <= C.ATTACK_RANGE + C.ATTACK_SLACK && cb.hurt) cb.hurt(t.id, C.DAMAGE * (blessed(nowMs) ? C.BLESS_DEALT_MUL : 1), ph);
    }
    if (ph.castUntil && nowMs >= ph.castUntil) finishCast(nowMs, players, cb);

    // 5) 대상 고르기: 방 안에서 가장 가까운 사람
    let tgt = players.get(ph.target);
    if (!ok(tgt)) {
      tgt = null; let bd = Infinity;
      for (const pl of players.values()) {
        if (!ok(pl)) continue;
        const d = Math.hypot(pl.x - ph.x, pl.z - ph.z);
        if (d < bd) { bd = d; tgt = pl; }
      }
      ph.target = tgt ? tgt.id : null;
    }
    if (!tgt) {   // 싸울 사람이 없음: 잠깐 기다렸다가 포기하고 회복
      if (ph.mode !== PH_MODE.CAST) ph.mode = PH_MODE.IDLE;
      if (!ph.idleSince) ph.idleSince = nowMs;
      if ((ph.engaged || ph.hp < C.HP) && nowMs - ph.idleSince > C.GIVEUP_SEC * 1000) returnHome(cb);
      return;
    }
    ph.idleSince = 0;
    if (!ph.engaged) { ph.engaged = true; }

    const dx = tgt.x - ph.x, dz = tgt.z - ph.z, d = Math.hypot(dx, dz);
    const casting = nowMs < ph.castUntil;
    if (d > 0.01 && !(ph.hitAt && nowMs > ph.hitAt - 200)) ph.ry += angDiff(ph.ry, Math.atan2(dx, dz)) * Math.min(1, dt * (casting ? 4 : 8));
    if (casting) { ph.mode = PH_MODE.CAST; return; }
    if (ph.hitAt) { ph.mode = PH_MODE.ATTACK; return; }   // 팔을 내려치는 중에는 제자리

    if (nowMs >= ph.nextSkillAt) {   // 스킬
      const k = pickSkill(nowMs);
      if (k) { startCast(k, nowMs, cb); return; }
      ph.nextSkillAt = nowMs + 1000;   // 쓸 스킬이 없으면 1초 뒤에 다시 봐요
    }
    if (d > C.ATTACK_RANGE) {   // 쫓아가기 (방 안 · 기둥은 피해서)
      ph.mode = PH_MODE.MOVE;
      const step = Math.min(d - C.ATTACK_RANGE * 0.8, C.CHASE_SPEED * dt);
      let nx = ph.x + (dx / d) * step, nz = ph.z + (dz / d) * step;
      nx = clamp(nx, room.x - lim, room.x + lim); nz = clamp(nz, room.z - lim, room.z + lim);
      if (collide) { const c = collide(nx, nz, C.BODY_R); nx = c.x; nz = c.z; }
      ph.x = nx; ph.z = nz;
    } else {
      ph.mode = PH_MODE.ATTACK;
      if (nowMs >= ph.atkReady) {
        ph.atkReady = nowMs + C.ATTACK_COOLDOWN * 1000;
        ph.atkN = (ph.atkN + 1) & 255;                    // 화면에서 팔 드는 모션 시작
        ph.hitAt = nowMs + C.ATTACK_WINDUP * 1000;        // 이 시각에 피해 확정
      }
    }
  }

  // ---- 플레이어 공격 (실제 타격은 DELAY 뒤에 위 update 가 판정) ----
  function playerAttack(pl, nowMs) {
    swings.push({ tag: pl.skTag, pid: pl.id, at: nowMs + PLAYER_ATK.DELAY * 1000, dmg: PLAYER_ATK.DAMAGE * dmgMul(pl), reach: PLAYER_ATK.REACH, arc: PLAYER_ATK.ARC_DEG });
  }
  function playerSquare(pl, nowMs, sq) {
    swings.push({ tag: pl.skTag, pid: pl.id, at: nowMs + sq.delay * 1000, dmg: sq.dmg * dmgMul(pl), sq: { cx: sq.cx, cz: sq.cz, ry: sq.ry, r: sq.r, half: sq.half, halfL: sq.halfL } });
  }
  function playerSkill(pl, id, nowMs) {
    const k = SKILLS[id];
    if (!k) return;
    swings.push({ tag: pl.skTag, pid: pl.id, at: nowMs + k.DELAY * 1000, dmg: k.DAMAGE * dmgMul(pl), reach: k.REACH, arc: k.ARC_DEG });
  }
  function dropTarget(pid) { if (ph.target === pid) ph.target = null; }

  // 플레이어 주변이면
  // [x, z, 바라보는 방향, mode(3 = 죽어서 쓰러짐), hp, 평타횟수, 전투중(0/1), 시전횟수, 시전종류(1 소용돌이·2 가호·3 소환), 가호켜짐(0/1), 소용돌이 [[x, z], ...], 되살아난 횟수, 사라짐(0/1)]
  // 아직 깨어나는 중이거나 멀면 []
  function snapshot(px, pz) {
    if (!started || !ph.active) return [];
    if (ph.dead && lastNow - ph.deadAt > (C.DEATH_FALL + C.DEATH_LIE) * 1000) return [r2(ph.x), r2(ph.z), 0, PH_MODE.DEAD, 0, ph.atkN, 0, ph.castN, 0, 0, [], ph.spawnN, 1];   // 누워 있다가 모래가 되어 사라진 뒤(다시 나타나기 전): 마지막 값 1 = 사라짐
    if ((ph.x - px) ** 2 + (ph.z - pz) ** 2 > C.VIEW_DIST * C.VIEW_DIST) return [];
    return [r2(ph.x), r2(ph.z), r2(ph.ry), ph.dead ? PH_MODE.DEAD : ph.mode, Math.round(ph.hp), ph.atkN, ph.engaged ? 1 : 0, ph.castN, ph.castKind, !ph.dead && blessed(lastNow) ? 1 : 0, vortices.map((v) => [r1(v.x), r1(v.z)]), ph.spawnN, 0];
  }

  return { boss: ph, hpMax: C.HP, home: { x: homeX, z: homeZ }, update, start, reset, playerAttack, playerSkill, playerSquare, dropTarget, snapshot, isActive: () => ph.active };
}
