// 파라오 싸움 화면 (모양·효과만 — 피해 계산은 전부 서버예요: pharaoh-ai.mjs)
//  · 'phab'   : 서버가 20번/초 보내는 파라오 스냅샷 → 파라오 모델(pharaoh.js)에 넘기고, 체력바·소용돌이를 그려요
//  · 'phadmg' : 체력바 오른쪽 아래에 '누가 체력을 몇 % 깎았나' (7% 이상 = 금색 = 보상 대상)
//  · 'phafx'  : 한 번만 보여주는 연출 (미라 소환 자리에 땅이 갈라지는 모습)
// 파라오가 쓰는 스킬 모션·사막의 가호 오라·죽는 모습은 pharaoh.js 의 setCombat 이 그려요.
import * as THREE from 'three';
import { PHARAOH } from './pharaoh-ai.mjs';

const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
const SKILL_NAME = { 1: PHARAOH.VORTEX.NAME, 2: '사막의 가호', 3: PHARAOH.SUMMON.NAME };

export function createPharaohCombat({ socket, getPyr, getNick }) {
  let snap = [], dmgRows = [];
  let vortGroup = null, floorY = -600;

  // ───────── 체력바 (화면 위, 빨간색) ─────────
  const el = (css, html = '') => { const d = document.createElement('div'); d.style.cssText = 'position:fixed;pointer-events:none;' + css; d.innerHTML = html; document.body.appendChild(d); return d; };
  const bar = el('left:50%;top:70px;transform:translateX(-50%);width:min(560px,72vw);z-index:6;opacity:0;text-align:center;font-family:inherit;',
    `<div data-n style="color:#ffe9c8;font-size:20px;font-weight:700;letter-spacing:2px;text-shadow:0 2px 4px #000,0 0 8px #a02010;margin-bottom:4px"></div>
     <div style="position:relative;height:22px;border:2px solid #1c0e0a;border-radius:5px;background:#2b1410;box-shadow:0 2px 8px rgba(0,0,0,.7);overflow:hidden">
       <div data-lag style="position:absolute;left:0;top:0;bottom:0;width:100%;background:#e8a24a"></div>
       <div data-f style="position:absolute;left:0;top:0;bottom:0;width:100%;background:linear-gradient(#ee4a38,#a8160e)"></div>
       <div data-h style="position:absolute;inset:0;line-height:22px;font-size:13px;font-weight:700;color:#fff;text-shadow:0 1px 2px #000"></div>
     </div>
     <div data-note style="margin-top:3px;font-size:14px;font-weight:700;color:#ffe29a;text-shadow:0 1px 2px #000;height:18px"></div>
     <div data-dmg style="margin-top:3px;text-align:right;font-size:12px;line-height:16px;font-weight:700;text-shadow:0 1px 2px #000,0 0 4px #000"></div>`);
  const barN = bar.querySelector('[data-n]'), barF = bar.querySelector('[data-f]'), barLagEl = bar.querySelector('[data-lag]'), barH = bar.querySelector('[data-h]'), barNote = bar.querySelector('[data-note]'), barDmg = bar.querySelector('[data-dmg]');
  barN.textContent = PHARAOH.NAME + '  Lv.' + PHARAOH.LEVEL;
  let barShow = 0, barLag = 1, noteT = 0, lastCast = -1;
  function renderDmg() {
    barDmg.textContent = '';
    const me = getNick ? getNick() : '';
    for (const r of dmgRows.slice(0, 8)) {
      const pct = Array.isArray(r) ? Number(r[1]) : NaN;
      if (!Number.isFinite(pct)) continue;
      const row = document.createElement('div');
      row.style.color = pct >= 7 ? '#ffd86b' : '#b9b2a6';
      if (r[0] === me) row.style.textDecoration = 'underline';
      row.textContent = String(r[0]) + '  ' + pct.toFixed(1) + '%';
      barDmg.appendChild(row);
    }
  }

  // ───────── 소용돌이 모양 (모래빛 줄무늬가 감겨 올라가는 깔때기 + 맴도는 모래알 + 바닥의 위험 범위) ─────────
  const streakTex = (() => {
    const cv = document.createElement('canvas'); cv.width = 256; cv.height = 256;
    const c = cv.getContext('2d');
    c.clearRect(0, 0, 256, 256);
    for (let i = 0; i < 70; i++) {   // 비스듬한 모래 줄무늬 (돌면 소용돌이처럼 보여요)
      const x = Math.random() * 256, w = 4 + Math.random() * 16, a = 0.12 + Math.random() * 0.4;
      const g = c.createLinearGradient(x, 0, x + 70, 256);
      g.addColorStop(0, 'rgba(236,208,140,0)'); g.addColorStop(0.5, 'rgba(236,208,140,' + a + ')'); g.addColorStop(1, 'rgba(210,170,100,0)');
      c.strokeStyle = g; c.lineWidth = w; c.beginPath(); c.moveTo(x, 0); c.lineTo(x + 70, 256); c.stroke();
      c.beginPath(); c.moveTo(x - 256, 0); c.lineTo(x - 186, 256); c.stroke();
    }
    const t = new THREE.CanvasTexture(cv); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace; return t;
  })();
  const dotTex = (() => {
    const cv = document.createElement('canvas'); cv.width = cv.height = 32; const c = cv.getContext('2d');
    const g = c.createRadialGradient(16, 16, 0, 16, 16, 16); g.addColorStop(0, 'rgba(255,236,170,1)'); g.addColorStop(1, 'rgba(255,220,140,0)');
    c.fillStyle = g; c.fillRect(0, 0, 32, 32); return new THREE.CanvasTexture(cv);
  })();
  const V_H = 10, V_R0 = 0.9, V_R1 = 3.4;   // 높이 · 아래 반지름 · 위 반지름
  function makeVortex() {
    const g = new THREE.Group();
    const layers = [];
    for (let i = 0; i < 3; i++) {
      const geo = new THREE.CylinderGeometry(V_R1 * (1 - i * 0.18), V_R0 * (1 + i * 0.25), V_H, 28, 1, true);
      const tx = streakTex.clone(); tx.needsUpdate = true; tx.repeat.set(2 + i, 1.4);
      const m = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ map: tx, transparent: true, opacity: 0.5 - i * 0.1, depthWrite: false, side: THREE.DoubleSide, color: i === 1 ? 0xf0d28c : 0xe2bd78, fog: false }));
      m.position.y = V_H / 2; m.userData.spin = (i % 2 ? -1 : 1) * (2.4 + i * 0.9); m.userData.scroll = 0.35 + i * 0.15;
      m.renderOrder = 5; m.frustumCulled = false; g.add(m); layers.push(m);
    }
    const N = 60, pos = new Float32Array(N * 3), seed = [];
    for (let i = 0; i < N; i++) seed.push({ a: Math.random() * 6.283, h: Math.random(), s: 0.8 + Math.random() * 1.2 });
    const pg = new THREE.BufferGeometry(); pg.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    const pts = new THREE.Points(pg, new THREE.PointsMaterial({ map: dotTex, size: 0.7, transparent: true, depthWrite: false, color: 0xffe0a0, sizeAttenuation: true, blending: THREE.AdditiveBlending, fog: false }));
    pts.frustumCulled = false; g.add(pts);
    const ring = new THREE.Mesh(new THREE.RingGeometry(PHARAOH.VORTEX.RADIUS - 0.25, PHARAOH.VORTEX.RADIUS, 40), new THREE.MeshBasicMaterial({ color: 0xd8a040, transparent: true, opacity: 0.45, depthWrite: false, side: THREE.DoubleSide, fog: false }));   // 맞는 범위 (밖에 있으면 안전)
    ring.rotation.x = -Math.PI / 2; ring.position.y = 0.08; g.add(ring);
    const disc = new THREE.Mesh(new THREE.CircleGeometry(PHARAOH.VORTEX.RADIUS, 36), new THREE.MeshBasicMaterial({ color: 0x8a5a20, transparent: true, opacity: 0.22, depthWrite: false, side: THREE.DoubleSide, fog: false }));
    disc.rotation.x = -Math.PI / 2; disc.position.y = 0.06; g.add(disc);
    g.userData = { layers, pts, seed, pos, pg, t: Math.random() * 10, k: 0, x: 0, z: 0, init: false };
    g.visible = false;
    return g;
  }
  const vorts = [makeVortex(), makeVortex(), makeVortex()];

  // ───────── 미라 소환 자리: 바닥이 갈라지며 금빛이 새어 나오다가 모래가 솟구쳐요 ─────────
  const crackTex = (() => {
    const cv = document.createElement('canvas'); cv.width = cv.height = 256; const c = cv.getContext('2d');
    const g = c.createRadialGradient(128, 128, 0, 128, 128, 128); g.addColorStop(0, 'rgba(255,200,90,.8)'); g.addColorStop(0.5, 'rgba(180,110,30,.25)'); g.addColorStop(1, 'rgba(0,0,0,0)');
    c.fillStyle = g; c.fillRect(0, 0, 256, 256);
    c.strokeStyle = 'rgba(30,14,4,.95)'; c.lineWidth = 5; c.lineCap = 'round';
    for (let i = 0; i < 9; i++) {   // 가운데에서 뻗어 나가는 금
      const a = (i / 9) * 6.283 + Math.random() * 0.4; let x = 128, y = 128; c.beginPath(); c.moveTo(x, y);
      for (let k = 0; k < 5; k++) { const L = 14 + Math.random() * 14; x += Math.cos(a + (Math.random() - 0.5) * 0.9) * L; y += Math.sin(a + (Math.random() - 0.5) * 0.9) * L; c.lineTo(x, y); }
      c.stroke();
    }
    return new THREE.CanvasTexture(cv);
  })();
  const cracks = [];   // { mesh, t, life, burst: Points|null }
  function addCrack(x, z, sec, rise) {
    const root = getPyr() && getPyr().inner;
    if (!root) return;
    const m = new THREE.Mesh(new THREE.PlaneGeometry(6, 6), new THREE.MeshBasicMaterial({ map: crackTex, transparent: true, depthWrite: false, opacity: 0, fog: false, blending: THREE.NormalBlending }));
    m.rotation.x = -Math.PI / 2; m.position.set(x, floorY + 0.1, z); m.renderOrder = 4; m.frustumCulled = false;
    root.add(m);
    cracks.push({ mesh: m, root, t: 0, life: sec + rise + 0.6, sec, burst: null, bx: x, bz: z });
  }
  function makeBurst(root, x, z) {
    const N = 40, pos = new Float32Array(N * 3), vel = new Float32Array(N * 3);
    for (let i = 0; i < N; i++) { pos[i * 3] = x + (Math.random() - 0.5) * 1.6; pos[i * 3 + 1] = floorY + 0.3; pos[i * 3 + 2] = z + (Math.random() - 0.5) * 1.6; vel[i * 3] = (Math.random() - 0.5) * 4; vel[i * 3 + 1] = 3 + Math.random() * 6; vel[i * 3 + 2] = (Math.random() - 0.5) * 4; }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    const p = new THREE.Points(g, new THREE.PointsMaterial({ map: dotTex, size: 1.1, transparent: true, depthWrite: false, color: 0xe8c888, sizeAttenuation: true, fog: false }));
    p.frustumCulled = false; p.userData = { vel, pos, g, N, t: 0 }; root.add(p); return p;
  }

  // ───────── 서버 메시지 ─────────
  socket.on('phab', (a) => { snap = Array.isArray(a) ? a : []; const p = getPyr(); if (p) p.setPharaohCombat(snap); });
  socket.on('phadmg', (rows) => { dmgRows = Array.isArray(rows) ? rows : []; renderDmg(); });
  socket.on('phafx', (f) => {
    if (!f || f.k !== 'summon' || !Array.isArray(f.pts)) return;
    for (const q of f.pts) if (Array.isArray(q) && Number.isFinite(q[0]) && Number.isFinite(q[1])) addCrack(q[0], q[1], Number(f.sec) || 1.8, Number(f.rise) || 1.6);
  });

  function update(dt) {
    const pyr = getPyr();
    if (pyr && pyr.layout) floorY = pyr.layout.Y;
    if (pyr && snap.length && !pyr.pharaohPlaying) pyr.setPharaohCombat(snap);   // 모델이 나중에 만들어졌어도 마지막 스냅샷을 넘겨줘요

    // 체력바
    const alive = snap.length > 0 && !snap[12] && snap[3] !== 3 && snap[6] === 1;
    barShow += ((alive ? 1 : 0) - barShow) * Math.min(1, dt * 8);
    bar.style.opacity = barShow > 0.02 ? String(Math.min(1, barShow)) : '0';
    if (snap.length) {
      const max = PHARAOH.HP, hp = snap[4], ratio = clamp(hp / max, 0, 1);
      barF.style.width = (ratio * 100).toFixed(1) + '%';
      barF.style.background = snap[9] ? 'linear-gradient(#ffd24a,#c8860a)' : 'linear-gradient(#ee4a38,#a8160e)';   // 사막의 가호 중엔 체력바가 노랗게
      barLag += (ratio - barLag) * Math.min(1, dt * (barLag > ratio ? 1.6 : 12));
      barLagEl.style.width = (clamp(barLag, 0, 1) * 100).toFixed(1) + '%';
      barH.textContent = Math.ceil(hp) + ' / ' + max;
      if (snap[7] !== lastCast) { if (lastCast !== -1 && SKILL_NAME[snap[8]]) { barNote.textContent = '『' + SKILL_NAME[snap[8]] + '』'; noteT = 2.2; } lastCast = snap[7]; }
    } else lastCast = -1;
    if (noteT > 0) { noteT -= dt; if (noteT <= 0) barNote.textContent = ''; }

    // 소용돌이
    const root = pyr && pyr.inner;
    if (root && vorts[0].parent !== root) for (const v of vorts) root.add(v);
    const list = snap.length && Array.isArray(snap[10]) ? snap[10] : [];
    for (let i = 0; i < vorts.length; i++) {
      const v = vorts[i], u = v.userData, tgt = list[i];
      if (tgt) { if (!u.init) { u.x = tgt[0]; u.z = tgt[1]; u.init = true; } else { const k = 1 - Math.exp(-10 * dt); u.x += (tgt[0] - u.x) * k; u.z += (tgt[1] - u.z) * k; } }
      u.k += ((tgt ? 1 : 0) - u.k) * Math.min(1, dt * (tgt ? 3 : 4));   // 서서히 커지며 나타나고, 끝나면 서서히 사라져요
      if (!tgt && u.k < 0.02) { u.init = false; v.visible = false; continue; }
      v.visible = true; u.t += dt;
      v.position.set(u.x, floorY, u.z);
      v.scale.set(0.35 + 0.65 * u.k, 0.5 + 0.5 * u.k, 0.35 + 0.65 * u.k);
      for (const m of u.layers) { m.rotation.y += m.userData.spin * dt; m.material.map.offset.y -= m.userData.scroll * dt; m.material.opacity = (0.5 - 0.1 * u.layers.indexOf(m)) * u.k; }
      for (let j = 0; j < u.seed.length; j++) {   // 모래알이 소용돌이를 타고 올라가요
        const s = u.seed[j]; s.h = (s.h + dt * 0.35 * s.s) % 1; s.a += dt * (2.2 + s.s);
        const r = V_R0 + (V_R1 - V_R0) * s.h + 0.3;
        u.pos[j * 3] = Math.cos(s.a) * r; u.pos[j * 3 + 1] = s.h * V_H; u.pos[j * 3 + 2] = Math.sin(s.a) * r;
      }
      u.pg.attributes.position.needsUpdate = true;
      u.pts.material.opacity = u.k;
    }

    // 갈라진 땅
    for (let i = cracks.length - 1; i >= 0; i--) {
      const c = cracks[i]; c.t += dt;
      const k = clamp(c.t / c.sec, 0, 1);
      c.mesh.material.opacity = c.t < c.sec ? 0.2 + 0.8 * k * (0.75 + 0.25 * Math.sin(c.t * 14)) : clamp(1 - (c.t - c.sec) / 1.6, 0, 1);
      c.mesh.scale.setScalar(0.6 + 0.5 * k);
      if (c.t >= c.sec && !c.burst) c.burst = makeBurst(c.root, c.bx, c.bz);   // 미라가 솟는 순간 모래가 터져요
      if (c.burst) {
        const b = c.burst.userData; b.t += dt;
        for (let j = 0; j < b.N; j++) { b.vel[j * 3 + 1] -= 9 * dt; b.pos[j * 3] += b.vel[j * 3] * dt; b.pos[j * 3 + 1] += b.vel[j * 3 + 1] * dt; b.pos[j * 3 + 2] += b.vel[j * 3 + 2] * dt; }
        b.g.attributes.position.needsUpdate = true; c.burst.material.opacity = clamp(1 - b.t / 1.3, 0, 1);
      }
      if (c.t > c.life) {
        c.root.remove(c.mesh); c.mesh.geometry.dispose(); c.mesh.material.dispose();
        if (c.burst) { c.root.remove(c.burst); c.burst.geometry.dispose(); c.burst.material.dispose(); }
        cracks.splice(i, 1);
      }
    }
  }
  return { update };
}
