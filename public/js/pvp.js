// 플레이어끼리 싸우기 (PK · 콜로세움 결투). 몬스터 sim 과 같은 함수(playerAttack/Skill/Square)를 가져서 모든 공격·스킬이 그대로 적용돼요.
module.exports = function createPvp({ players, COL, ai, onHit, notice, name }) {
  const swings = [], last = new Map();
  let duel = null;   // { a, b, fight, at }
  const inCol = (p) => p.x > 3000;
  const alive = (p) => !!(p && p.spawned && !p.dead && players.get(p.id) === p);
  const inTown = (p) => Math.hypot(p.x, p.z) < 150;   // 프론트 마을(terrain.js VILLAGE.r)에서는 PK 피해 없음
  const duelPair = (a, b) => !!(duel && duel.fight && ((duel.a === a && duel.b === b) || (duel.a === b && duel.b === a)));
  const canHit = (a, b) => a !== b && alive(a) && alive(b) && Math.abs(a.y - b.y) < 6
    && (inCol(a) || inCol(b) ? duelPair(a, b) : !api.pkOff && !!(a.pk && b.pk) && !inTown(a) && !inTown(b));
  const mul = (p) => p.dmgMult || 1;
  const push = (pl, nowMs, delay, dmg, extra) => swings.push({ pid: pl.id, tag: pl.skTag, at: nowMs + delay * 1000, dmg: dmg * mul(pl), ...extra });

  function inShape(b, a, s) {
    if (s.sq) {
      const q = s.sq, dx = b.x - q.cx, dz = b.z - q.cz;
      if (q.r) return Math.hypot(dx, dz) <= q.r + 0.5;
      const sn = Math.sin(q.ry), cs = Math.cos(q.ry), hl = q.halfL === undefined ? q.half : q.halfL;
      return Math.abs(dx * sn + dz * cs) <= hl + 0.5 && Math.abs(dx * cs - dz * sn) <= q.half + 0.5;
    }
    const dx = b.x - a.x, dz = b.z - a.z, d = Math.hypot(dx, dz);
    if (d > s.reach) return false;
    return d < 0.6 || (dx * Math.sin(a.ry) + dz * Math.cos(a.ry)) / d >= Math.cos((s.arc / 2) * Math.PI / 180);
  }

  // PK를 켠 사람이 휘둘렀는데 안 맞으면 이유를 알려줘요
  function why(a, b) {
    if (!alive(a) || !alive(b) || inCol(a) || inCol(b) || !a.pk) return '';
    if (api.pkOff) return '서버 PK가 꺼져 있어요 (개발자 도구)';
    if (!b.pk) return '상대의 PK가 꺼져 있어요';
    if (inTown(a) || inTown(b)) return '프론트 마을 범위(중심에서 150m) 안이라 PK 피해가 없어요';
    return '';
  }
  function tickSwings(now) {
    for (let i = swings.length - 1; i >= 0; i--) {
      const s = swings[i];
      if (now < s.at) continue;
      swings.splice(i, 1);
      const a = players.get(s.pid);
      if (!a) continue;
      let touched = false;
      for (const b of players.values()) {
        if (a === b || !inShape(b, a, s)) continue;
        touched = true;
        if (!canHit(a, b)) {
          const text = why(a, b);
          if (text && now - (a.whyT || 0) > 3000) { a.whyT = now; notice(a, text); }
          continue;
        }
        const key = a.id + b.id;
        if (s.tag === 'phantom' && now - (last.get(key) || 0) < 300) continue;   // 질주 공격이 한 번에 여러 번 겹치지 않게
        last.set(key, now);
        onHit(a, b, s.dmg, duelPair(a, b));
      }
      // 평타가 가까운 플레이어를 못 맞혔으면 거리·방향·높이를 알려줘요 (원인 확인용)
      if (!touched && !s.sq && a.pk && now - (a.whyT || 0) > 3000) {
        let near = null, best = 15;
        for (const b of players.values()) { const d = Math.hypot(b.x - a.x, b.z - a.z); if (b !== a && alive(b) && d < best) { near = b; best = d; } }
        if (near) {
          a.whyT = now;
          const dy = Math.abs(near.y - a.y);
          notice(a, best > s.reach ? '빗나감 · 상대까지 ' + best.toFixed(1) + 'm (사거리 ' + s.reach + 'm)' : dy >= 6 ? '빗나감 · 높이 차이 ' + dy.toFixed(1) + 'm' : '빗나감 · 상대가 정면에 없어요');
        }
      }
    }
  }

  function tickDuel(now, heal) {
    const all = [...players.values()].filter((p) => alive(p) && inCol(p));
    const on = (p, sx) => Math.hypot(p.x - (COL.X + sx * COL.PAD), p.z - COL.Z) <= COL.PAD_R;
    const tell = (list, text) => list.forEach((p) => notice(p, text));
    if (duel && duel.fight) {
      const { a, b } = duel, aIn = alive(a) && inCol(a), bIn = alive(b) && inCol(b);
      if (aIn && bIn && now - duel.at < 1800000) return;
      const winner = aIn && !bIn ? a : bIn && !aIn ? b : null;
      tell(all, winner ? '⚔️ ' + name(winner) + ' 승리!' : '⚔️ 결투가 무승부로 끝났어요');
      for (const p of [a, b]) if (alive(p)) heal(p);
      duel = null;
      return;
    }
    if (duel && !(alive(duel.a) && alive(duel.b) && on(duel.a, -1) && on(duel.b, 1))) { tell([duel.a, duel.b], '결투 준비가 취소됐어요'); duel = null; }
    if (!duel) {
      const a = all.find((p) => on(p, -1)), b = all.find((p) => on(p, 1));
      if (a && b) duel = { a, b, fight: false, at: now + 3000, n: 4 };
      return;
    }
    const left = Math.ceil((duel.at - now) / 1000);
    if (left > 0 && left < duel.n) { duel.n = left; tell([duel.a, duel.b], '⚔️ ' + left); }
    if (now >= duel.at) { duel.fight = true; duel.at = now; heal(duel.a); heal(duel.b); tell(all, '⚔️ ' + name(duel.a) + ' VS ' + name(duel.b) + ' — 전투 시작!'); }
  }

  const api = {
    pkOff: false,
    playerAttack(pl, now) { const k = ai.PLAYER_ATK; push(pl, now, k.DELAY, k.DAMAGE, { reach: k.REACH, arc: k.ARC_DEG }); },
    playerSkill(pl, id, now) { const k = ai.SKILLS[id]; if (k) push(pl, now, k.DELAY, k.DAMAGE, { reach: k.REACH, arc: k.ARC_DEG }); },
    playerSquare(pl, now, sq) { push(pl, now, sq.delay, sq.dmg, { sq: { ...sq } }); },
    fighting: (p) => !!(duel && duel.fight && (duel.a === p || duel.b === p)),
    targets: (a) => [...players.values()].filter((b) => canHit(a, b)),
    update(now, heal) { tickSwings(now); tickDuel(now, heal); },
  };
  return api;
};
