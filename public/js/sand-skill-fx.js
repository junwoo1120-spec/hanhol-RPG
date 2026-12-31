// 플레이어가 쓰는 '모래 소용돌이'·'모래 폭풍' 이펙트 (모양만 — 피해는 서버가 확정)
import * as THREE from 'three';

export function createSandSkillFx(scene, ground, { VORTEX, STORM }) {
  const tex = (size, draw) => { const cv = document.createElement('canvas'); cv.width = cv.height = size; draw(cv.getContext('2d'), size); const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; return t; };
  const puff = tex(64, (c, s) => { const g = c.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s / 2); g.addColorStop(0, 'rgba(255,232,180,1)'); g.addColorStop(1, 'rgba(230,190,120,0)'); c.fillStyle = g; c.fillRect(0, 0, s, s); });
  const streak = tex(256, (c) => {
    for (let i = 0; i < 70; i++) { const x = Math.random() * 256, a = 0.15 + Math.random() * 0.45; c.strokeStyle = 'rgba(240,210,140,' + a + ')'; c.lineWidth = 3 + Math.random() * 12; for (const o of [0, -256]) { c.beginPath(); c.moveTo(x + o, 0); c.lineTo(x + o + 256, 256); c.stroke(); } }
  });
  streak.wrapS = streak.wrapT = THREE.RepeatWrapping;
  const basic = (o) => new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, fog: false, ...o });
  const sprite = (size, color) => { const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: puff, color, transparent: true, depthWrite: false, fog: false })); s.scale.set(size, size * 0.65, 1); return s; };
  const live = [];

  function dispose(o) {
    scene.remove(o);
    o.traverse((c) => { if (c.geometry && !c.isSprite) c.geometry.dispose(); if (c.material) c.material.dispose(); });
  }

  function makeTornado() {
    const g = new THREE.Group(), layers = [], bits = [];
    for (let i = 0; i < 3; i++) {
      const map = streak.clone(); map.needsUpdate = true;
      const m = new THREE.Mesh(new THREE.CylinderGeometry(2.8 - i * 0.5, 0.6 + i * 0.25, 7, 24, 1, true), basic({ map, color: i === 1 ? 0xffe0a0 : 0xe0b870, opacity: 0.55 }));
      m.position.y = 3.5; g.add(m); layers.push(m);
    }
    for (let i = 0; i < 14; i++) {
      const s = sprite(0.5 + Math.random() * 1.6, 0xd8a860); s.userData = { a: Math.random() * 6.283, h: Math.random() }; g.add(s); bits.push(s);
    }
    const ring = new THREE.Mesh(new THREE.RingGeometry(VORTEX.RADIUS - 0.25, VORTEX.RADIUS, 40), basic({ color: 0xffc050, opacity: 0.6 }));
    ring.rotation.x = -Math.PI / 2; ring.position.y = 0.15; g.add(ring);
    return { g, layers, bits, ring };
  }

  function vortex(x, z, ry) {
    for (let i = 0; i < VORTEX.COUNT; i++) {
      const a = ry + (i - (VORTEX.COUNT - 1) / 2) * VORTEX.SPREAD, tor = makeTornado();
      let t = 0;
      const step = (dt) => {
        t += dt;
        const d = VORTEX.START + VORTEX.SPEED * Math.min(t, VORTEX.SEC), px = x + Math.sin(a) * d, pz = z + Math.cos(a) * d;
        const k = Math.max(0, Math.min(1, t / 0.4, (VORTEX.SEC + 0.5 - t) / 0.5));
        tor.g.position.set(px, ground(px, pz), pz); tor.g.scale.setScalar(0.3 + 0.7 * k);
        tor.layers.forEach((m, j) => { m.rotation.y += dt * (j % 2 ? -5 : 7); m.material.map.offset.y -= dt * 0.8; m.material.opacity = (0.6 - j * 0.1) * k; });
        for (const s of tor.bits) { const u = s.userData; u.h = (u.h + dt * 0.5) % 1; u.a += dt * 6; const r = 0.7 + u.h * 2.4; s.position.set(Math.cos(u.a) * r, u.h * 7, Math.sin(u.a) * r); s.material.opacity = 0.8 * k; }
        tor.ring.material.opacity = 0.6 * k;
        return t < VORTEX.SEC + 0.5;
      };
      scene.add(tor.g); step(0);
      live.push({ obj: tor.g, step });
    }
  }

  function storm(x, z) {
    const g = new THREE.Group(), R = STORM.RADIUS, N = 420;
    const pos = new Float32Array(N * 6), seeds = [];
    for (let i = 0; i < N; i++) seeds.push({ a: Math.random() * 6.283, r: 1.5 + Math.random() * (R - 1.5), h: Math.random() ** 1.6 * 9, len: 1 + Math.random() * 2.6 });
    const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    const lines = new THREE.LineSegments(geo, new THREE.LineBasicMaterial({ color: 0xf2cc80, transparent: true, depthWrite: false, fog: false }));
    lines.frustumCulled = false; g.add(lines);
    const clouds = [];
    for (let i = 0; i < 18; i++) { const s = sprite(5 + Math.random() * 4, i % 3 ? 0xd0a060 : 0xa87838); s.userData = { a: i * 0.7, r: R * (0.3 + Math.random() * 0.7), h: 0.8 + Math.random() * 5 }; g.add(s); clouds.push(s); }
    const ring = new THREE.Mesh(new THREE.RingGeometry(R - 0.4, R, 64), basic({ color: 0xffb840, opacity: 0.6 }));
    ring.rotation.x = -Math.PI / 2; ring.position.y = 0.2; g.add(ring);
    g.position.set(x, ground(x, z), z);
    let t = 0;
    const step = (dt) => {
      t += dt;
      const k = Math.max(0, Math.min(1, t / 0.5, (STORM.SEC + 0.6 - t) / 0.6));
      for (let i = 0; i < N; i++) {
        const s = seeds[i]; s.a += dt * 17 / (s.r + 3);
        const tail = s.a - s.len / s.r, y = 0.3 + s.h + Math.sin(t * 4 + i) * 0.3;
        pos.set([Math.cos(s.a) * s.r, y, Math.sin(s.a) * s.r, Math.cos(tail) * s.r, y - 0.25, Math.sin(tail) * s.r], i * 6);
      }
      geo.attributes.position.needsUpdate = true; lines.material.opacity = 0.9 * k;
      for (const c of clouds) { const u = c.userData; u.a += dt * 1.3; c.position.set(Math.cos(u.a) * u.r, u.h, Math.sin(u.a) * u.r); c.material.opacity = 0.35 * k; }
      ring.material.opacity = 0.6 * k;
      return t < STORM.SEC + 0.6;
    };
    scene.add(g); step(0);
    live.push({ obj: g, step });
  }

  return {
    play(skill, x, z, ry) { if (skill === 'sand_vortex') vortex(x, z, ry); else if (skill === 'sandstorm') storm(x, z); },
    update(dt) { for (let i = live.length - 1; i >= 0; i--) if (!live[i].step(dt)) { dispose(live[i].obj); live.splice(i, 1); } },
  };
}
