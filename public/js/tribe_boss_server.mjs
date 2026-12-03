// tribe_boss_server.mjs  (이 .txt 를 tribe_boss_server.mjs 로 이름만 바꿔서 쓰세요)
// 정글 부족지: 족장 보스 '태양의 후예, 우르카툼바' + 졸병 15마리 (서버 담당)

export const TRIBE_CONFIG = {
  center: { x: 0, z: 0 },          // ★ 정글 한가운데 좌표로 수정
  campRadius: 22,                   // 부족지(흙바닥) 반지름
  minionCount: 15,
  minionHp: 150, minionDmg: 15, minionSpeed: 6.2, minionAtkRange: 2.4, minionAtkCd: 1.2,
  aggroRange: 26,                   // 인식 거리 (졸병/보스 기준)
  leashRange: 90,                   // 이 거리 밖으로 다 벗어나면 초기화
  bossName: '태양의 후예, 우르카툼바',
  bossHp: 3000, bossSpeed: 4.2,
  bossMeleeDmg: 60, bossMeleeRange: 4.2, bossMeleeCd: 2.4,
  seatHeight: 3.0,                  // 재단 위 의자 높이
  pillarCd: 5, pillarWarn: 0.5, pillarRadius: 2.4, pillarDmg: 70,
  novaCd: 15, novaCharge: 1.6, novaRange: 80, novaBlindSec: 5, novaFrontDeg: 80,
  landRadius: 14, landDmg: 45,      // 뛰어내려 착지 충격파 (점프 중이면 회피)
  jumpTime: 1.1,
  deathCharge: 4.5, explodeRange: 90,
  respawnSec: 300,
};

const rand = (a, b) => a + Math.random() * (b - a);
const dist2 = (ax, az, bx, bz) => Math.hypot(ax - bx, az - bz);

/*
 host 어댑터 (게임의 기존 코드에 맞춰 5줄만 연결):
   getPlayers()            -> [{ id, x, y, z, hp, dead }]
   damagePlayer(id, amt, sourceName)
   setPlayerHp1(id)        -> 그 플레이어 HP를 1로
   applyStatus(id, 'blind', sec)   (선택) 기존 상태이상 시스템이 있으면 연결
   getGroundY(x, z)
*/
export class TribeServer {
  constructor(io, host, config = {}) {
    this.io = io; this.host = host;
    this.cfg = { ...TRIBE_CONFIG, ...config };
    this.looks = new Map();          // playerId -> {fx, fz}
    this.pending = [];               // 예약된 빛기둥
    this.acc = 0; this.snapAcc = 0;
    this.reset();
  }

  // ── 소켓 연결 시 호출 ──
  attachSocket(socket) {
    socket.emit('tribe:init', { cfg: this.cfg });
    socket.on('tribe:look', (d) => {
      if (d && Number.isFinite(d.fx) && Number.isFinite(d.fz)) this.looks.set(socket.id, { fx: d.fx, fz: d.fz, t: Date.now() });
    });
    socket.on('disconnect', () => this.looks.delete(socket.id));
  }

  reset() {
    const c = this.cfg;
    this.phase = 'idle';             // idle → minions → drop → ground → dying → dead
    this.engaged = false; this.t = 0; this.deadTimer = 0; this.noPlayerT = 0;
    this.pending.length = 0; this.casting = null;
    this.pillarT = c.pillarCd; this.novaT = c.novaCd;
    const gy = this.host.getGroundY(c.center.x, c.center.z);
    this.boss = {
      x: c.center.x, z: c.center.z, y: gy + c.seatHeight, yaw: 0,
      hp: c.bossHp, max: c.bossHp, anim: 'sit', atkCd: 0, atkT: 0,
      jump: null,
    };
    this.minions = [];
    for (let i = 0; i < c.minionCount; i++) {
      const a = (i / c.minionCount) * Math.PI * 2 + rand(-0.2, 0.2), r = rand(9, 17);
      const hx = c.center.x + Math.cos(a) * r, hz = c.center.z + Math.sin(a) * r;
      this.minions.push({
        id: 'm' + i, hx, hz, x: hx, z: hz, yaw: rand(0, 6.28), hp: c.minionHp, max: c.minionHp,
        anim: 'idle', wanderT: rand(0, 4), wx: hx, wz: hz, atkCd: rand(0, 1), atkT: 0, deadT: 0, aggro: false,
      });
    }
  }

  // ── 외부(기존 전투 코드)에서 호출하는 데미지 API ──
  damageEntity(attackerId, entityId, dmg) {
    if (entityId === 'boss') {
      if (this.phase !== 'ground') return false;       // 의자에 앉아있는 동안은 무적
      this.boss.hp = Math.max(0, this.boss.hp - dmg);
      if (this.boss.hp <= 0) this._startDying();
      return true;
    }
    const m = this.minions.find(q => q.id === entityId);
    if (!m || m.anim === 'dead') return false;
    m.hp -= dmg; m.aggro = true;
    if (m.hp <= 0) { m.hp = 0; m.anim = 'dead'; m.deadT = 0; }
    return true;
  }
  // 평타/스킬 판정용: 점 (x,z) 기준 range 안의 모든 대상에게 데미지. 맞은 수 반환
  damageNear(attackerId, x, z, range, dmg, maxTargets = Infinity) {
    let n = 0;
    for (const m of this.minions) {
      if (n >= maxTargets) break;
      if (m.anim !== 'dead' && dist2(m.x, m.z, x, z) <= range + 0.6) { this.damageEntity(attackerId, m.id, dmg); n++; }
    }
    if (n < maxTargets && this.phase === 'ground' && dist2(this.boss.x, this.boss.z, x, z) <= range + 1.8) {
      this.damageEntity(attackerId, 'boss', dmg); n++;
    }
    return n;
  }
  // 몬스터 레벨/경험치 시스템용: 이 id 가 죽으면 호출할 콜백 연결 지점은 onKill 로 처리
  // (기존 보상 코드에서 minion/보스 사망을 알고 싶으면 this.onKill = (id, type) => {...})

  _alive() { return this.host.getPlayers().filter(p => !p.dead); }
  _fx(o) { this.io.emit('tribe:fx', o); }

  // ── 메인 틱 (setInterval 50ms 로 tick(0.05) 호출) ──
  tick(dt) {
    const c = this.cfg, b = this.boss, players = this._alive();
    this.t += dt;

    if (this.phase === 'dead') {
      this.deadTimer += dt;
      if (this.deadTimer >= c.respawnSec) this.reset();
      this._snap(dt); return;
    }

    // 인식 → 전투 시작
    if (this.phase === 'idle') {
      for (const p of players) {
        if (dist2(p.x, p.z, c.center.x, c.center.z) <= c.aggroRange + 8 ||
            this.minions.some(m => dist2(p.x, p.z, m.x, m.z) <= c.aggroRange)) {
          this.phase = 'minions'; this.engaged = true;
          for (const m of this.minions) m.aggro = true;      // 한 명이 걸리면 졸병 전원 돌진
          break;
        }
      }
    }

    // 졸병
    for (const m of this.minions) this._tickMinion(m, dt, players);

    // 리쉬 (전부 멀어지거나 전멸 → 초기화)
    if (this.engaged && this.phase !== 'dying') {
      const near = players.some(p => dist2(p.x, p.z, c.center.x, c.center.z) <= c.leashRange);
      this.noPlayerT = near ? 0 : this.noPlayerT + dt;
      if (this.noPlayerT > 6) { this.reset(); this._fx({ t: 'reset' }); this._snap(dt, true); return; }
    }

    // 졸병 전멸 → 보스 강하
    if (this.phase === 'minions' && this.minions.every(m => m.anim === 'dead')) {
      const target = this._nearest(players, b.x, b.z);
      const ang = target ? Math.atan2(target.x - c.center.x, target.z - c.center.z) : 0;
      const lx = c.center.x + Math.sin(ang) * 9, lz = c.center.z + Math.cos(ang) * 9;
      b.jump = { t: 0, sx: b.x, sy: b.y, sz: b.z, ex: lx, ez: lz, ey: this.host.getGroundY(lx, lz) };
      b.yaw = ang; this.phase = 'drop'; this.casting = null; b.anim = 'jump';
      this._fx({ t: 'jump', ex: lx, ez: lz });
    }

    if (this.phase === 'drop') this._tickDrop(dt, players);
    else if (this.phase === 'minions' || this.phase === 'ground') this._tickBoss(dt, players);
    else if (this.phase === 'dying') this._tickDying(dt, players);

    this._tickPending(dt, players);
    this._snap(dt);
  }

  _nearest(players, x, z) {
    let best = null, bd = 1e9;
    for (const p of players) { const d = dist2(p.x, p.z, x, z); if (d < bd) { bd = d; best = p; } }
    return best;
  }

  _tickMinion(m, dt, players) {
    const c = this.cfg, host = this.host;
    if (m.anim === 'dead') { m.deadT += dt; return; }
    m.atkCd -= dt;
    if (m.atkT > 0) { m.atkT -= dt; m.anim = 'atk'; return; }
    const tgt = m.aggro ? this._nearest(players, m.x, m.z) : null;
    let mx = 0, mz = 0, spd = 0;
    if (tgt) {
      const d = dist2(tgt.x, tgt.z, m.x, m.z);
      m.yaw = Math.atan2(tgt.x - m.x, tgt.z - m.z);
      if (d <= c.minionAtkRange) {
        if (m.atkCd <= 0) {
          m.atkCd = c.minionAtkCd; m.atkT = 0.55; m.anim = 'atk';
          setTimeout(() => {                                    // 창 찌르기 타격 시점
            if (m.anim === 'dead') return;
            const p = this.host.getPlayers().find(q => q.id === tgt.id && !q.dead);
            if (p && dist2(p.x, p.z, m.x, m.z) <= c.minionAtkRange + 0.8) host.damagePlayer(p.id, c.minionDmg, '부족 전사');
          }, 280);
        } else m.anim = 'idle';
      } else { mx = Math.sin(m.yaw); mz = Math.cos(m.yaw); spd = c.minionSpeed; m.anim = 'walk'; }
    } else {
      m.wanderT -= dt;
      if (m.wanderT <= 0) { m.wanderT = rand(2, 5); const a = rand(0, 6.28), r = rand(0, 5); m.wx = m.hx + Math.cos(a) * r; m.wz = m.hz + Math.sin(a) * r; }
      const d = dist2(m.wx, m.wz, m.x, m.z);
      if (d > 0.6) { m.yaw = Math.atan2(m.wx - m.x, m.wz - m.z); mx = Math.sin(m.yaw); mz = Math.cos(m.yaw); spd = 1.6; m.anim = 'walk'; }
      else m.anim = 'idle';
    }
    // 서로 겹치지 않게 밀어내기
    for (const o of this.minions) {
      if (o === m || o.anim === 'dead') continue;
      const dx = m.x - o.x, dz = m.z - o.z, dd = Math.hypot(dx, dz);
      if (dd > 0 && dd < 1.1) { mx += (dx / dd) * 0.6; mz += (dz / dd) * 0.6; if (!spd) spd = 1; }
    }
    m.x += mx * spd * dt; m.z += mz * spd * dt;
  }

  _tickBoss(dt, players) {
    const c = this.cfg, b = this.boss;
    const engagedNow = this.phase !== 'idle';
    if (!engagedNow) return;
    const tgt = this._nearest(players, b.x, b.z);
    if (this.phase === 'ground' && tgt && !this.casting) {
      const d = dist2(tgt.x, tgt.z, b.x, b.z);
      b.yaw = Math.atan2(tgt.x - b.x, tgt.z - b.z);
      b.atkCd -= dt;
      if (b.atkT > 0) { b.atkT -= dt; b.anim = 'swing'; if (b.atkT <= 0) b.anim = 'stand'; }
      else if (d > c.bossMeleeRange) {
        b.x += Math.sin(b.yaw) * c.bossSpeed * dt; b.z += Math.cos(b.yaw) * c.bossSpeed * dt;
        b.y = this.host.getGroundY(b.x, b.z); b.anim = 'walk';
      } else if (b.atkCd <= 0) {
        b.atkCd = c.bossMeleeCd; b.atkT = 0.9; b.anim = 'swing';
        setTimeout(() => {
          if (this.phase !== 'ground') return;
          for (const p of this._alive()) if (dist2(p.x, p.z, b.x, b.z) <= c.bossMeleeRange + 1) this.host.damagePlayer(p.id, c.bossMeleeDmg, c.bossName);
        }, 500);
      } else b.anim = 'stand';
    } else if (this.phase === 'minions') b.anim = this.casting ? 'cast' : 'sit';

    // 마법 (앉아서든 내려와서든 계속)
    if (this.casting) {
      this.casting.t += dt;
      b.anim = 'cast';
      if (this.casting.t >= this.casting.dur) { this._novaRelease(players); this.casting = null; b.anim = this.phase === 'ground' ? 'stand' : 'sit'; }
      return;
    }
    this.pillarT -= dt; this.novaT -= dt;
    if (this.novaT <= 0) {
      this.novaT = c.novaCd; this.casting = { type: 'nova', t: 0, dur: c.novaCharge };
      this._fx({ t: 'novaCharge', dur: c.novaCharge });
    } else if (this.pillarT <= 0 && players.length) {
      this.pillarT = c.pillarCd;
      const p = players[Math.floor(Math.random() * players.length)];
      if (dist2(p.x, p.z, b.x, b.z) <= c.novaRange) {
        this.pending.push({ t: c.pillarWarn, x: p.x, z: p.z });
        this._fx({ t: 'pillarWarn', x: p.x, z: p.z, r: c.pillarRadius, dur: c.pillarWarn });
      }
    }
  }

  _tickPending(dt) {
    const c = this.cfg;
    for (const q of this.pending) {
      q.t -= dt;
      if (q.t <= 0) {
        q.done = true;
        this._fx({ t: 'pillar', x: q.x, z: q.z, r: c.pillarRadius });
        for (const p of this._alive()) if (dist2(p.x, p.z, q.x, q.z) <= c.pillarRadius) this.host.damagePlayer(p.id, c.pillarDmg, c.bossName);
      }
    }
    this.pending = this.pending.filter(q => !q.done);
  }

  // 전방위 빛: 정면으로 보고 있으면 실명, 등 돌리면 무효
  _novaRelease(players) {
    const c = this.cfg, b = this.boss, cosLim = Math.cos(c.novaFrontDeg * Math.PI / 180);
    this._fx({ t: 'nova', x: b.x, y: b.y, z: b.z, range: c.novaRange });
    for (const p of players) {
      const dx = b.x - p.x, dz = b.z - p.z, d = Math.hypot(dx, dz);
      if (d > c.novaRange || d < 0.01) continue;
      const L = this.looks.get(p.id);
      let facing = true;
      if (L) { const ll = Math.hypot(L.fx, L.fz) || 1; facing = ((L.fx / ll) * (dx / d) + (L.fz / ll) * (dz / d)) > cosLim; }
      if (facing) {
        if (this.host.applyStatus) this.host.applyStatus(p.id, 'blind', c.novaBlindSec);
        this.io.to(p.id).emit('tribe:blind', { sec: c.novaBlindSec });
      }
    }
  }

  _tickDrop(dt, players) {
    const c = this.cfg, b = this.boss, j = b.jump;
    j.t += dt;
    const k = Math.min(1, j.t / c.jumpTime);
    b.x = j.sx + (j.ex - j.sx) * k; b.z = j.sz + (j.ez - j.sz) * k;
    b.y = j.sy + (j.ey - j.sy) * k + Math.sin(k * Math.PI) * 7;
    b.anim = 'jump';
    if (k >= 1) {
      b.y = j.ey; b.anim = 'land'; this.phase = 'ground'; b.atkCd = 1.5; b.jump = null;
      this._fx({ t: 'land', x: b.x, y: b.y, z: b.z, r: c.landRadius });
      for (const p of players) {
        const airborne = (p.y - this.host.getGroundY(p.x, p.z)) > 1.2;     // 점프로 회피 가능
        if (!airborne && dist2(p.x, p.z, b.x, b.z) <= c.landRadius) this.host.damagePlayer(p.id, c.landDmg, c.bossName);
      }
      this.pillarT = Math.max(this.pillarT, 2); this.novaT = Math.max(this.novaT, 4);
    }
  }

  _startDying() {
    this.phase = 'dying'; this.casting = null; this.pending.length = 0; this.deadT = 0;
    this.boss.anim = 'orb';
    for (const m of this.minions) if (m.anim !== 'dead') { m.anim = 'dead'; m.deadT = 0; }
    this._fx({ t: 'dying', dur: this.cfg.deathCharge });
  }

  // 빛의 구체가 되었다가 폭발 — 무조건 적중, 피가 1 남음
  _tickDying(dt) {
    const c = this.cfg, b = this.boss;
    this.deadT += dt;
    b.y += dt * 0.8;
    if (this.deadT >= c.deathCharge) {
      this._fx({ t: 'explode', x: b.x, y: b.y, z: b.z, range: c.explodeRange });
      for (const p of this._alive()) if (dist2(p.x, p.z, b.x, b.z) <= c.explodeRange) this.host.setPlayerHp1(p.id);
      this.phase = 'dead'; this.deadTimer = 0; b.anim = 'dead'; b.hp = 0;
      if (this.onKill) this.onKill('boss', 'tribe_chief');
    }
  }

  _snap(dt, force) {
    this.snapAcc += dt;
    if (!force && this.snapAcc < 0.1) return;
    this.snapAcc = 0;
    const b = this.boss, r = (n) => Math.round(n * 100) / 100;
    this.io.emit('tribe:state', {
      phase: this.phase, engaged: this.engaged,
      boss: { x: r(b.x), y: r(b.y), z: r(b.z), yaw: r(b.yaw), hp: Math.ceil(b.hp), max: b.max, anim: b.anim },
      m: this.minions.filter(m => !(m.anim === 'dead' && m.deadT > 2.5)).map(m => [m.id, r(m.x), r(m.z), r(m.yaw), m.anim, m.hp]),
    });
  }
}
