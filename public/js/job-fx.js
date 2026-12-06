import * as THREE from 'three';
import { JOBS } from './jobs.mjs';

// ============================================================
// 직업 스킬 이펙트 (T 칸): 전사 '분노의 일격' · 궁수 '화살 비' · 마법사 '유성 낙하' · 도적 '그림자 연타'
//  - 모양만 그려요. 실제 피해·범위·쿨타임은 서버(server.js 'jobskill' + goblin-ai.mjs SKILLS + jobs.mjs)가 정해요.
//  - 범위 스킬(화살 비·유성)은 바닥에 네모가 먼저 뜨고 delay 초 뒤에 떨어져요.
// 사용: const fx = createJobFx(scene, T);  fx.play(스킬id, x, y, z, ry);  매 프레임 fx.update(dt)
// ============================================================

const TAU = Math.PI * 2;
const SKILL_BY_ID = {};
for (const j of Object.values(JOBS)) SKILL_BY_ID[j.skill.id] = j.skill;

export function createJobFx(scene, T) {
  const items = [];   // { u(dt) → 계속 true / 끝 false, end() }
  const glowTex = (() => {
    const c = document.createElement('canvas'); c.width = c.height = 64;
    const g = c.getContext('2d'), gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.4, 'rgba(255,255,255,0.55)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = gr; g.fillRect(0, 0, 64, 64);
    return new THREE.CanvasTexture(c);
  })();
  const addMat = (color, op = 1) => new THREE.MeshBasicMaterial({ color, transparent: true, opacity: op, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide });
  const flatMat = (color, op) => new THREE.MeshBasicMaterial({ color, transparent: true, opacity: op, depthWrite: false, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 });
  const sprite = (color, size, op = 1, additive = true) => {
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, color, transparent: true, opacity: op, blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending, depthWrite: false }));
    s.scale.setScalar(size); return s;
  };
  const disposeObj = (o) => { o.traverse((c) => { if (c.geometry) c.geometry.dispose(); if (c.material) c.material.dispose(); }); };
  const add = (obj, u) => { obj.userData.keepInCave = true; scene.add(obj); items.push({ u, end() { scene.remove(obj); disposeObj(obj); } }); };
  const gY = (x, z) => T.height(x, z);
  const rnd = (a, b) => a + Math.random() * (b - a);

  // 바닥 네모 (= 실제 피해 범위). 안쪽 네모가 커져서 가득 차는 순간 떨어져요
  function telegraph(cx, cz, ry, size, dur, color) {
    const g = new THREE.Group(), N = 8, half = size / 2;
    const mk = (n) => {
      const geo = new THREE.BufferGeometry(), idx = [];
      geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array((n + 1) * (n + 1) * 3), 3));
      for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const a = j * (n + 1) + i; idx.push(a, a + n + 1, a + 1, a + 1, a + n + 1, a + n + 2); }
      geo.setIndex(idx); return geo;
    };
    const sn = Math.sin(ry), cs = Math.cos(ry);
    const fill = (geo, h, yOff) => {
      const p = geo.attributes.position;
      for (let j = 0; j <= N; j++) for (let i = 0; i <= N; i++) {
        const u = (i / N * 2 - 1) * h, v = (j / N * 2 - 1) * h, x = cx + u * cs + v * sn, z = cz - u * sn + v * cs;
        p.setXYZ(j * (N + 1) + i, x, gY(x, z) + yOff, z);
      }
      p.needsUpdate = true;
    };
    const base = new THREE.Mesh(mk(N), flatMat(color, 0.2)), inner = new THREE.Mesh(mk(N), flatMat(color, 0.38));
    const edge = new THREE.LineLoop(new THREE.BufferGeometry(), new THREE.LineBasicMaterial({ color, transparent: true, opacity: 0.95, depthWrite: false }));
    const ep = [];
    for (let k = 0; k < 4 * N; k++) {
      const e = Math.floor(k / N), f = (k % N) / N, a = -half + f * size;
      const uv = e === 0 ? [a, -half] : e === 1 ? [half, a] : e === 2 ? [-a, half] : [-half, -a];
      const x = cx + uv[0] * cs + uv[1] * sn, z = cz - uv[0] * sn + uv[1] * cs;
      ep.push(x, gY(x, z) + 0.35, z);
    }
    edge.geometry.setAttribute('position', new THREE.Float32BufferAttribute(ep, 3));
    base.frustumCulled = inner.frustumCulled = edge.frustumCulled = false;
    fill(base.geometry, half, 0.3);
    g.add(base, inner, edge);
    g.userData.keepInCave = true; scene.add(g);
    let a = 0;
    items.push({
      u(dt) { a += dt; const k = Math.min(1, a / dur); fill(inner.geometry, Math.max(0.05, half * k), 0.33); inner.material.opacity = 0.25 + 0.3 * k; return a < dur; },
      end() { scene.remove(g); disposeObj(g); },
    });
  }

  // ---------- 전사: 분노의 일격 (넓은 부채꼴 베기) ----------
  function rage(x, y, z, ry) {
    const ARC = 170 * Math.PI / 180, thc = ry - Math.PI / 2;
    const g = new THREE.Group(); g.position.set(x, y + 0.12, z);
    const fan = new THREE.Mesh(new THREE.RingGeometry(0.9, 5.8, 44, 1, thc - ARC / 2, ARC), addMat(0xff8a2a, 0.55));
    fan.rotation.x = -Math.PI / 2;
    const fan2 = new THREE.Mesh(new THREE.RingGeometry(4.4, 5.8, 44, 1, thc - ARC / 2, ARC), addMat(0xffe6a0, 0.7));
    fan2.rotation.x = -Math.PI / 2; fan2.position.y = 0.02;
    g.add(fan, fan2);
    const sw = new THREE.Group(); sw.position.y = 0.95;   // 칼날 초승달 (옆으로 휙 쓸어 지나감)
    const flat = new THREE.Group(); flat.rotation.x = -Math.PI / 2;
    const ARC2 = 2.5, cres = new THREE.Mesh(new THREE.TorusGeometry(3.6, 0.13, 8, 36, ARC2), addMat(0xfff0c0, 1));
    cres.rotation.z = -ARC2 / 2;
    const cres2 = new THREE.Mesh(new THREE.TorusGeometry(3.6, 0.3, 8, 36, ARC2), addMat(0xff7a1a, 0.5));
    cres2.rotation.z = -ARC2 / 2;
    flat.add(cres, cres2); sw.add(flat); g.add(sw);
    const sparks = [];
    for (let i = 0; i < 18; i++) {
      const m = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.1, 0.5), addMat(i % 2 ? 0xffd070 : 0xff6a20, 1));
      const a = thc + rnd(-ARC / 2, ARC / 2), sp = rnd(5, 11);
      m.position.set(Math.cos(a) * 2, 1 + rnd(-0.3, 0.5), -Math.sin(a) * 2);
      m.rotation.y = a; sparks.push({ m, vx: Math.cos(a) * sp, vz: -Math.sin(a) * sp, vy: rnd(1, 4) }); g.add(m);
    }
    let t = 0; const L = 0.55;
    add(g, (dt) => {
      t += dt; const k = t / L, e = 1 - (1 - Math.min(1, t / 0.2)) ** 2;
      sw.rotation.y = thc - 1.25 + 2.5 * e;
      fan.scale.setScalar(0.6 + 0.4 * e); fan.material.opacity = 0.55 * (1 - k); fan2.material.opacity = 0.7 * (1 - k * k);
      cres.material.opacity = Math.max(0, 1 - k * 1.2); cres2.material.opacity = 0.5 * Math.max(0, 1 - k * 1.4);
      for (const s of sparks) { s.vy -= 14 * dt; s.m.position.x += s.vx * dt; s.m.position.z += s.vz * dt; s.m.position.y += s.vy * dt; s.m.material.opacity = Math.max(0, 1 - k); }
      return t < L;
    });
  }

  // ---------- 도적: 그림자 연타 (번쩍이는 세 번의 베기) ----------
  function shadow(x, y, z, ry, hits = 3, gap = 0.16) {
    const angs = [-0.7, 0.55, -0.15, 0.8, -0.5];
    for (let i = 0; i < hits; i++) {
      const delay = i * gap, ang = angs[i % angs.length];
      let started = false, t = 0, g = null;
      items.push({
        u(dt) {
          t += dt;
          if (!started) {
            if (t < delay) return true;
            started = true; t = 0;
            g = new THREE.Group(); g.position.set(x + Math.sin(ry) * 1.9, y + 1.15, z + Math.cos(ry) * 1.9); g.rotation.y = ry;
            const a = new THREE.Mesh(new THREE.PlaneGeometry(4.0, 0.34), addMat(0x7a3aff, 0.85)), b = new THREE.Mesh(new THREE.PlaneGeometry(4.0, 0.1), addMat(0xffffff, 1));
            a.rotation.z = b.rotation.z = ang; g.add(a, b);
            for (let k = 0; k < 5; k++) { const s = sprite(0x1a1020, rnd(0.8, 1.5), 0.6, false); s.position.set(rnd(-1.6, 1.6) * Math.cos(ang), rnd(-1.6, 1.6) * Math.sin(ang), rnd(-0.2, 0.2)); g.add(s); }
            g.userData = { a, b };
            g.userData.keepInCave = true; scene.add(g);
          }
          const k = t / 0.28, e = Math.min(1, t / 0.07);
          g.userData.a.scale.set(0.2 + 0.8 * e, 1 - k * 0.6, 1); g.userData.b.scale.set(0.2 + 0.8 * e, 1, 1);
          g.userData.a.material.opacity = 0.85 * Math.max(0, 1 - k); g.userData.b.material.opacity = Math.max(0, 1 - k * 1.3);
          g.children.forEach((c) => { if (c.isSprite) { c.material.opacity = 0.6 * Math.max(0, 1 - k); c.position.y += dt * 0.5; } });
          return t < 0.28;
        },
        end() { if (g) { scene.remove(g); disposeObj(g); } },
      });
    }
  }

  // ---------- 궁수: 화살 비 ----------
  function arrowrain(cx, cz, ry, size, delay) {
    telegraph(cx, cz, ry, size, delay, 0x6dff7a);
    const g = new THREE.Group(), half = size / 2, sn = Math.sin(ry), cs = Math.cos(ry), N = 44, FALL = 0.42, H = 26;
    const shaft = new THREE.CylinderGeometry(0.035, 0.035, 1.5, 5), tip = new THREE.ConeGeometry(0.09, 0.28, 5), fth = new THREE.BoxGeometry(0.2, 0.28, 0.01);
    const wood = new THREE.MeshBasicMaterial({ color: 0xcfb68a }), steel = new THREE.MeshBasicMaterial({ color: 0xe8edf2 }), red = new THREE.MeshBasicMaterial({ color: 0xc8403a, side: THREE.DoubleSide });
    const arrows = [];
    for (let i = 0; i < N; i++) {
      const u = rnd(-half, half), v = rnd(-half, half), x = cx + u * cs + v * sn, z = cz - u * sn + v * cs, land = delay * 0.5 + (i / N) * (delay * 0.5 + 0.25) + rnd(-0.05, 0.05);
      const a = new THREE.Group();
      const s = new THREE.Mesh(shaft, wood), t2 = new THREE.Mesh(tip, steel), f = new THREE.Mesh(fth, red);
      t2.rotation.x = Math.PI; t2.position.y = -0.85; f.position.y = 0.6; s.position.y = 0;
      a.add(s, t2, f); a.visible = false; g.add(a);
      arrows.push({ a, x, z, gy: gY(x, z), land, tx: rnd(-0.15, 0.15), tz: rnd(-0.15, 0.15), dust: false });
    }
    const dusts = [];
    g.userData.keepInCave = true; scene.add(g);
    let t = 0; const END = delay + 0.25 + 0.9;
    items.push({
      u(dt) {
        t += dt;
        for (const r of arrows) {
          const k = (t - (r.land - FALL)) / FALL;
          if (k < 0) continue;
          r.a.visible = true;
          const kk = Math.min(1, k);
          r.a.position.set(r.x + r.tx * (1 - kk) * 3, r.gy + 0.55 + (1 - kk) * H, r.z + r.tz * (1 - kk) * 3);
          r.a.rotation.set(r.tz * 0.8 * (1 - kk) + (kk >= 1 ? 0.12 : 0), 0, -r.tx * 0.8 * (1 - kk) + (kk >= 1 ? -0.1 : 0));
          if (k >= 1 && !r.dust) {
            r.dust = true;
            const d = sprite(0xd9cfa6, 1.0, 0.7, false); d.position.set(r.x, r.gy + 0.4, r.z); g.add(d); dusts.push({ d, t: 0 });
          }
          if (t > r.land + 0.55) r.a.visible = t < r.land + 0.55 + 0.2 ? Math.floor(t * 40) % 2 === 0 : false;
        }
        for (const d of dusts) { d.t += dt; d.d.scale.setScalar(1.0 + d.t * 3.2); d.d.material.opacity = Math.max(0, 0.7 - d.t * 1.6); d.d.position.y += dt * 0.6; }
        return t < END;
      },
      end() { scene.remove(g); disposeObj(g); shaft.dispose(); tip.dispose(); fth.dispose(); wood.dispose(); steel.dispose(); red.dispose(); },
    });
  }

  // ---------- 마법사: 유성 낙하 ----------
  function meteor(cx, cz, ry, size, delay) {
    telegraph(cx, cz, ry, size, delay, 0xff6a3a);
    const gy = gY(cx, cz), g = new THREE.Group(), startX = cx + 15, startY = gy + 48, startZ = cz - 8;
    const rock = new THREE.Mesh(new THREE.IcosahedronGeometry(1.5, 1), new THREE.MeshBasicMaterial({ color: 0xff7a2a }));
    const core = sprite(0xffd890, 9, 1), halo = sprite(0xff5a1a, 15, 0.7);
    const trail = [];
    for (let i = 0; i < 10; i++) { const s = sprite(i < 5 ? 0xff8a3a : 0xff5018, 7 - i * 0.5, 0.55 - i * 0.04); trail.push(s); g.add(s); }
    g.add(rock, core, halo);
    g.userData.keepInCave = true; scene.add(g);
    // 폭발
    const boom = new THREE.Group(); boom.position.set(cx, gy + 0.2, cz); boom.visible = false;
    const ball = new THREE.Mesh(new THREE.SphereGeometry(1, 20, 14), addMat(0xff7a2a, 0.9)), ball2 = new THREE.Mesh(new THREE.SphereGeometry(1, 16, 10), addMat(0xffe6a0, 0.9));
    const ring = new THREE.Mesh(new THREE.RingGeometry(0.85, 1, 48), addMat(0xffc070, 0.95)); ring.rotation.x = -Math.PI / 2;
    const scorch = new THREE.Mesh(new THREE.CircleGeometry(size * 0.42, 28), flatMat(0x1a0a05, 0.65)); scorch.rotation.x = -Math.PI / 2; scorch.position.y = 0.06;
    const embers = [];
    for (let i = 0; i < 28; i++) {
      const m = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.16, 0.16), addMat(i % 2 ? 0xffb050 : 0xff4a1a, 1)), a = rnd(0, TAU), sp = rnd(3, 11);
      embers.push({ m, vx: Math.cos(a) * sp, vz: Math.sin(a) * sp, vy: rnd(6, 16) }); boom.add(m);
    }
    boom.add(ball, ball2, ring, scorch);
    boom.userData.keepInCave = true; scene.add(boom);
    let t = 0, hit = false, bt = 0; const BL = 2.6;
    items.push({
      u(dt) {
        t += dt;
        if (t < delay) {   // 떨어지는 중
          const k = t / delay, e = k * k;
          g.position.set(startX + (cx - startX) * e, startY + (gy + 1 - startY) * e, startZ + (cz - startZ) * e);
          rock.rotation.x += dt * 5; rock.rotation.y += dt * 3;
          trail.forEach((s, i) => { s.position.set((startX - cx) * 0.045 * (i + 1) * (1 - e * 0.4), (startY - gy) * 0.035 * (i + 1), (startZ - cz) * 0.045 * (i + 1) * (1 - e * 0.4)); });
          halo.material.opacity = 0.5 + 0.3 * Math.sin(t * 30);
          return true;
        }
        if (!hit) { hit = true; g.visible = false; boom.visible = true; }
        bt += dt; const k = bt / BL, e = 1 - (1 - Math.min(1, bt / 0.45)) ** 3;
        ball.scale.setScalar(0.4 + e * size * 0.62); ball.material.opacity = 0.9 * Math.max(0, 1 - bt / 0.7);
        ball2.scale.setScalar(0.3 + e * size * 0.4); ball2.material.opacity = 0.9 * Math.max(0, 1 - bt / 0.45);
        ring.scale.setScalar(0.5 + e * size * 0.85); ring.material.opacity = 0.95 * Math.max(0, 1 - bt / 0.8);
        for (const m of embers) { m.vy -= 22 * dt; m.m.position.x += m.vx * dt; m.m.position.z += m.vz * dt; m.m.position.y = Math.max(0, m.m.position.y + m.vy * dt); m.m.material.opacity = Math.max(0, 1 - bt / 1.4); }
        scorch.material.opacity = 0.65 * Math.max(0, 1 - Math.max(0, k - 0.45) / 0.55);
        return bt < BL;
      },
      end() { scene.remove(g); disposeObj(g); scene.remove(boom); disposeObj(boom); },
    });
  }

  // x,y,z = 쓴 사람 발 위치, ry = 바라보는 방향. 범위 스킬은 서버와 같은 규칙(내 앞 ahead m)으로 중심을 잡아요
  function play(id, x, y, z, ry) {
    const sk = SKILL_BY_ID[id];
    if (!sk) return;
    const cx = x + Math.sin(ry) * (sk.ahead || 0), cz = z + Math.cos(ry) * (sk.ahead || 0);
    if (id === 'rage') rage(x, y, z, ry);
    else if (id === 'shadow') shadow(x, y, z, ry, sk.hits, sk.gap);
    else if (id === 'arrowrain') arrowrain(cx, cz, ry, sk.size, sk.delay);
    else if (id === 'meteor') meteor(cx, cz, ry, sk.size, sk.delay);
  }

  function update(dt) {
    dt = Math.min(dt, 0.1);
    for (let i = items.length - 1; i >= 0; i--) if (!items[i].u(dt)) { items[i].end(); items.splice(i, 1); }
  }
  return { play, update };
}
