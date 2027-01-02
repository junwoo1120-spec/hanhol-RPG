// 청새치(서버): 바다 서쪽 3분의 1에서만 살아요 (해구 제외)
import { PLAYER_ATK, SKILLS, inSquare, dmgMul, rollHit } from './goblin-ai.mjs';
import { TRENCH } from './terrain.js';

export const MARLIN = { COUNT: 12, HP: 120000, DAMAGE: 1200, SPEED: 7 * 1.05 * 2 * 1.5, CRUISE: 6, TURN: 2.6,
  AGGRO: 35, LEASH: 40, RETURN: 110, RANGE: 5, WINDUP: 0.6, COOLDOWN: 2.0, HIT_R: 1.8, RESPAWN: 90, VIEW: 200 };

const inTrench = (x, z) => Math.abs(x - TRENCH.x) < TRENCH.half + 10 &&
  Math.abs(z - (TRENCH.z + 30 * Math.sin(x * 0.014) + 12 * Math.sin(x * 0.037 + 1.3))) < TRENCH.w + 10;
const diff = (a, b) => Math.atan2(Math.sin(b - a), Math.cos(b - a));

export function createMarlinSim({ T, WATER_LEVEL, PLAY_RADIUS }) {
  const ok = (x, z) => Math.hypot(x, z) < PLAY_RADIUS - 10 && !inTrench(x, z) && T.biome(x, z) === 'sea' && WATER_LEVEL - T.height(x, z) > 9;
  const cand = [];
  for (let x = -PLAY_RADIUS; x <= PLAY_RADIUS; x += 20) for (let z = -PLAY_RADIUS; z <= PLAY_RADIUS; z += 20) if (ok(x, z)) cand.push([x, z]);
  cand.sort((a, b) => a[0] - b[0]);
  const zone = cand.slice(0, Math.floor(cand.length / 3));
  const maxX = zone.length ? zone[zone.length - 1][0] : 0;
  const pick = () => zone[Math.floor(Math.random() * zone.length)];
  const marlins = [];
  for (let i = 0; zone.length && i < MARLIN.COUNT; i++) {
    const [x, z] = zone[Math.floor((i + 0.5) * zone.length / MARLIN.COUNT)];
    marlins.push({ id: i, hx: x, hz: z, x, z, y: -8, ry: Math.random() * 6, hp: MARLIN.HP, mode: 0, target: null, wp: null, atkN: 0, atkReady: 0, hitAt: 0, dead: false, deadAt: 0 });
  }
  const swings = [];
  const swimming = (p) => !!p && p.spawned && p.hp > 0 && p.y < WATER_LEVEL - 0.8 && p.y > -150 && T.biome(p.x, p.z) === 'sea';
  const calm = (g) => { g.mode = 0; g.target = null; g.wp = null; g.hitAt = 0; g.hp = MARLIN.HP; };
  const floorAt = (x, z) => Math.min(T.height(x, z) + 2, -2);

  function move(g, tx, ty, tz, speed, dt) {
    const dx = tx - g.x, dz = tz - g.z;
    const turn = diff(g.ry, Math.atan2(dx, dz));
    g.ry += Math.max(-MARLIN.TURN * dt, Math.min(MARLIN.TURN * dt, turn));   // 물고기처럼 둥글게 선회
    const v = speed * Math.max(0.3, Math.cos(turn / 2)) * dt;
    const nx = g.x + Math.sin(g.ry) * v, nz = g.z + Math.cos(g.ry) * v;
    if (WATER_LEVEL - T.height(nx, nz) > 4) { g.x = nx; g.z = nz; } else g.ry += Math.PI * dt;
    g.y += Math.max(-7 * dt, Math.min(7 * dt, ty - g.y));
    g.y = Math.max(floorAt(g.x, g.z), Math.min(-1.5, g.y));
  }

  function update(dtIn, now, players, cb) {
    const dt = Math.min(dtIn, 0.2);
    for (let i = swings.length - 1; i >= 0; i--) {
      const s = swings[i];
      if (now < s.at) continue;
      swings.splice(i, 1);
      const pl = players.get(s.pid);
      if (!pl || !pl.spawned || pl.hp <= 0) continue;
      for (const g of marlins) {
        if (g.dead || Math.abs(g.y - pl.y - 1) > 5) continue;
        const dx = g.x - pl.x, dz = g.z - pl.z, d = Math.hypot(dx, dz);
        if (s.sq) { if (!inSquare(g.x, g.z, s.sq, MARLIN.HIT_R)) continue; }
        else if (d > s.reach + MARLIN.HIT_R || (d > 0.8 + MARLIN.HIT_R && (dx * Math.sin(pl.ry) + dz * Math.cos(pl.ry)) / d < Math.cos(s.arc * Math.PI / 360))) continue;
        const h = rollHit(pl, s.dmg);
        g.hp -= h.dmg;
        if (cb.hit) cb.hit(s.pid, g, h.dmg, h.crit, s.tag);
        if (g.hp <= 0) { g.dead = true; g.deadAt = now; g.target = null; g.hitAt = 0; if (cb.kill) cb.kill(s.pid, g); }
        else if (!g.target) { g.target = s.pid; g.mode = 1; }
      }
    }
    for (const g of marlins) {
      if (g.dead) {
        if (now - g.deadAt > MARLIN.RESPAWN * 1000) { g.dead = false; g.x = g.hx; g.z = g.hz; calm(g); }
        continue;
      }
      if (g.blindUntil > now) { g.ry += 7 * dt; g.hitAt = 0; continue; }
      let pl = g.target && players.get(g.target);
      if (g.target && (!swimming(pl) || Math.hypot(g.x - g.hx, g.z - g.hz) > MARLIN.RETURN)) { calm(g); pl = null; }
      if (!g.target) {
        for (const p of players.values()) if (swimming(p) && Math.hypot(p.x - g.x, p.z - g.z) < MARLIN.AGGRO) { g.target = p.id; pl = p; break; }
      }
      if (!pl) {
        if (!g.wp || Math.hypot(g.wp[0] - g.x, g.wp[1] - g.z) < 6) {
          const near = zone.filter((c) => Math.hypot(c[0] - g.hx, c[1] - g.hz) < MARLIN.LEASH);
          const c = near.length ? near[Math.floor(Math.random() * near.length)] : pick();
          g.wp = [c[0], c[1], Math.max(floorAt(c[0], c[1]), -3 - Math.random() * 14)];
        }
        g.mode = 0;
        move(g, g.wp[0], g.wp[2], g.wp[1], MARLIN.CRUISE, dt);
        continue;
      }
      const d = Math.hypot(pl.x - g.x, pl.z - g.z);
      if (g.hitAt) {   // 뒤로 살짝 빠졌다가 찌르기 (모션은 화면에서)
        if (now >= g.hitAt) { g.hitAt = 0; if (d < MARLIN.RANGE + 2 && Math.abs(pl.y - g.y) < 5 && cb.hurt) cb.hurt(pl.id, MARLIN.DAMAGE, g); }
        continue;
      }
      if (d > MARLIN.RANGE) { g.mode = 1; move(g, pl.x, pl.y, pl.z, MARLIN.SPEED, dt); continue; }
      g.mode = 2;
      g.ry = Math.atan2(pl.x - g.x, pl.z - g.z);
      g.y += (pl.y - g.y) * Math.min(1, dt * 5);
      if (now >= g.atkReady) { g.atkReady = now + MARLIN.COOLDOWN * 1000; g.hitAt = now + MARLIN.WINDUP * 1000; g.atkN = (g.atkN + 1) & 255; }
    }
  }

  const push = (pl, at, o) => swings.push({ tag: pl.skTag, pid: pl.id, at, ...o });
  return {
    marlins, maxX, update,
    playerAttack: (pl, now) => push(pl, now + PLAYER_ATK.DELAY * 1000, { dmg: PLAYER_ATK.DAMAGE * dmgMul(pl), reach: PLAYER_ATK.REACH, arc: PLAYER_ATK.ARC_DEG }),
    playerSquare: (pl, now, sq) => push(pl, now + sq.delay * 1000, { dmg: sq.dmg * dmgMul(pl), sq: { cx: sq.cx, cz: sq.cz, ry: sq.ry, r: sq.r, half: sq.half, halfL: sq.halfL } }),
    playerSkill: (pl, id, now) => { const k = SKILLS[id]; if (k) push(pl, now + k.DELAY * 1000, { dmg: k.DAMAGE * dmgMul(pl), reach: k.REACH, arc: k.ARC_DEG }); },
    dropTarget: (pid) => { for (const g of marlins) if (g.target === pid) calm(g); },
    snapshot: (px, pz) => marlins.filter((g) => !(g.dead && Date.now() - g.deadAt > 4000) && Math.hypot(g.x - px, g.z - pz) < MARLIN.VIEW)
      .map((g) => [g.id, +g.x.toFixed(2), +g.y.toFixed(2), +g.z.toFixed(2), +g.ry.toFixed(2), g.dead ? 3 : g.mode, Math.round(g.hp), g.atkN]),
  };
}
