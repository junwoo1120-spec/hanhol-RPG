// 몬스터 상태이상 표시 + 마법사 '광휘' 스킬 연출
//  · 나약함(해골 지팡이): 몬스터 몸에 검은 기운(연기)이 감돌아요
//  · 실명(광휘): 몬스터 눈이 노란 빛에 가려져요 (공격 못 하고 제자리에서 빙글빙글 도는 건 서버가 처리)
//  · 광휘 스킬: 빛을 모았다가 사방으로 터뜨리는 노란 연출 (보스의 전방위 빛과 같은 모양, 노란색)
// 서버(server.js)가 0.2초마다 'mfx' { w: [[x, z, 몸집, 남은초]...], b: [...] } 를 보내줘요. main.js 가 불러 써요.
import * as THREE from 'three';

export function createMobStatusFx(scene, T, socket, opt = {}) {
  const CHARGE = opt.charge || 1.0, RANGE = opt.range || 30;
  const tex = (w, h, draw) => { const cv = document.createElement('canvas'); cv.width = w; cv.height = h; draw(cv.getContext('2d'), w, h); return new THREE.CanvasTexture(cv); };
  const glowTex = tex(128, 128, (x) => { const g = x.createRadialGradient(64, 64, 0, 64, 64, 64); g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(0.35, 'rgba(255,240,170,0.7)'); g.addColorStop(1, 'rgba(255,210,80,0)'); x.fillStyle = g; x.fillRect(0, 0, 128, 128); });
  const smokeTex = tex(128, 128, (x) => { const g = x.createRadialGradient(64, 64, 0, 64, 64, 64); g.addColorStop(0, 'rgba(12,4,24,0.85)'); g.addColorStop(0.55, 'rgba(18,6,34,0.45)'); g.addColorStop(1, 'rgba(18,6,34,0)'); x.fillStyle = g; x.fillRect(0, 0, 128, 128); });
  const starTex = tex(256, 256, (x) => {
    const ray = (rot) => { x.save(); x.translate(128, 128); x.rotate(rot); x.scale(1, 0.05); const g = x.createRadialGradient(0, 0, 0, 0, 0, 128); g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(0.3, 'rgba(255,244,190,0.75)'); g.addColorStop(1, 'rgba(255,220,120,0)'); x.fillStyle = g; x.beginPath(); x.arc(0, 0, 128, 0, 6.2832); x.fill(); x.restore(); };
    ray(0); ray(Math.PI / 2);
    const c = x.createRadialGradient(128, 128, 0, 128, 128, 54); c.addColorStop(0, 'rgba(255,255,255,1)'); c.addColorStop(0.5, 'rgba(255,240,170,0.45)'); c.addColorStop(1, 'rgba(255,220,120,0)'); x.fillStyle = c; x.fillRect(0, 0, 256, 256);
  });
  const ringTex = tex(256, 256, (x) => { const g = x.createRadialGradient(128, 128, 0, 128, 128, 128); g.addColorStop(0, 'rgba(255,255,255,0)'); g.addColorStop(0.68, 'rgba(255,255,255,0)'); g.addColorStop(0.86, 'rgba(255,255,255,1)'); g.addColorStop(0.93, 'rgba(255,255,255,0.45)'); g.addColorStop(1, 'rgba(255,255,255,0)'); x.fillStyle = g; x.fillRect(0, 0, 256, 256); });
  const sprite = (map, color, size, op, additive) => {
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map, color, transparent: true, opacity: op, depthWrite: false, blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending }));
    s.scale.setScalar(size); return s;
  };

  // ---------- 나약함(검은 기운) / 실명(노란 빛) : 몬스터마다 하나씩 풀에서 꺼내 써요 ----------
  const weakPool = [], blindPool = [];
  let weakRows = [], blindRows = [];
  const weakObj = () => { const g = new THREE.Group(); g.userData.puffs = []; for (let i = 0; i < 5; i++) { const p = sprite(smokeTex, 0xffffff, 1, 0.8, false); p.renderOrder = 5; g.add(p); g.userData.puffs.push(p); } g.visible = false; scene.add(g); return g; };
  const blindObj = () => { const g = new THREE.Group(); const a = sprite(glowTex, 0xffe45a, 1, 0.95, true), b = sprite(starTex, 0xfff2a0, 1, 0.9, true); g.add(a, b); g.userData.a = a; g.userData.b = b; g.visible = false; scene.add(g); return g; };
  socket.on('mfx', (d) => { weakRows = (d && d.w) || []; blindRows = (d && d.b) || []; });

  // ---------- 광휘 스킬 연출 ----------
  //  ① 모으는 동안: 발밑에 노란 마법진이 펼쳐지며 돌고 · 하늘로 빛기둥이 솟고 · 빛 알갱이가 소용돌이치며 몸으로 빨려들어요
  //  ② 터지는 순간: 눈부신 빛 폭발 + 사방으로 뻗는 빛살 + 땅·세로 충격파 고리 + 사방으로 튀는 불꽃, 마법진은 번쩍이다 사라져요
  const beamTex = tex(64, 256, (x, w, h) => {
    const g = x.createLinearGradient(0, 0, w, 0);
    g.addColorStop(0, 'rgba(255,255,255,0)'); g.addColorStop(0.3, 'rgba(255,255,255,0.5)'); g.addColorStop(0.5, 'rgba(255,255,255,1)'); g.addColorStop(0.7, 'rgba(255,255,255,0.5)'); g.addColorStop(1, 'rgba(255,255,255,0)');
    x.fillStyle = g; x.fillRect(0, 0, w, h);
    x.globalCompositeOperation = 'destination-in';
    const v = x.createLinearGradient(0, 0, 0, h); v.addColorStop(0, 'rgba(0,0,0,0)'); v.addColorStop(0.25, 'rgba(0,0,0,1)'); v.addColorStop(1, 'rgba(0,0,0,1)');
    x.fillStyle = v; x.fillRect(0, 0, w, h);
  });
  const circleTex = tex(512, 512, (x) => {   // 마법진: 겹친 고리 + 육망성 + 눈금 + 룬 모양 획
    x.translate(256, 256); x.strokeStyle = '#fff'; x.lineCap = 'round';
    const ring = (r, w, a = 1) => { x.globalAlpha = a; x.lineWidth = w; x.beginPath(); x.arc(0, 0, r, 0, 6.2832); x.stroke(); };
    ring(246, 5); ring(232, 2); ring(176, 3); ring(168, 1.5, 0.8); ring(100, 2, 0.9);
    x.globalAlpha = 1; x.lineWidth = 4;
    for (const off of [0, Math.PI]) { x.beginPath(); for (let i = 0; i < 3; i++) { const a = off - Math.PI / 2 + i * 2.0944; x.lineTo(Math.cos(a) * 176, Math.sin(a) * 176); } x.closePath(); x.stroke(); }   // 육망성
    x.lineWidth = 3;
    for (let i = 0; i < 72; i++) { const a = i / 72 * 6.2832, L = i % 6 === 0 ? 14 : 6; x.beginPath(); x.moveTo(Math.cos(a) * 232, Math.sin(a) * 232); x.lineTo(Math.cos(a) * (232 - L), Math.sin(a) * (232 - L)); x.stroke(); }
    x.lineWidth = 3.5;
    for (let i = 0; i < 12; i++) {   // 고리 사이 룬 (작은 선 조합)
      x.save(); x.rotate(i / 12 * 6.2832); x.translate(0, -204);
      x.beginPath(); x.moveTo(-9, 10); x.lineTo(0, -12); x.lineTo(9, 10); x.moveTo(-6, 2); x.lineTo(6, 2); if (i % 2) { x.moveTo(0, -12); x.lineTo(0, 14); }
      x.stroke(); x.restore();
    }
    for (let i = 0; i < 6; i++) { const a = i / 6 * 6.2832; x.beginPath(); x.arc(Math.cos(a) * 176, Math.sin(a) * 176, 9, 0, 6.2832); x.stroke(); }
    const g = x.createRadialGradient(0, 0, 0, 0, 0, 100); g.addColorStop(0, 'rgba(255,255,255,0.55)'); g.addColorStop(1, 'rgba(255,255,255,0)'); x.globalAlpha = 1; x.fillStyle = g; x.beginPath(); x.arc(0, 0, 100, 0, 6.2832); x.fill();
  });
  const list = [];
  function radiance(x, y, z) {
    const flat = (map, color, op) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.MeshBasicMaterial({ map, color, transparent: true, opacity: op, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 })); m.rotation.x = -Math.PI / 2; return m; };
    const beams = (w, h, color, op) => { const b = new THREE.Group(); for (let i = 0; i < 3; i++) { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map: beamTex, color, transparent: true, opacity: op, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide })); m.rotation.y = i * Math.PI / 3; m.position.y = h / 2; b.add(m); } return b; };
    const setOp = (b, op) => b.children.forEach((c) => { c.material.opacity = op; });
    const root = new THREE.Group(); root.position.set(x, y, z); scene.add(root);
    const circ1 = flat(circleTex, 0xffd84a, 0), circ2 = flat(circleTex, 0xfff4b0, 0);   // 마법진 두 장이 반대로 돌아요
    circ1.position.y = 0.12; circ2.position.y = 0.15; circ2.scale.setScalar(0.01);
    const col1 = beams(5, 16, 0xffd84a, 0), col2 = beams(2.4, 16, 0xffffff, 0);
    const core = sprite(glowTex, 0xfff0a0, 1, 0.9, true), star = sprite(starTex, 0xffffff, 1, 0.9, true); core.position.y = star.position.y = 1.3;
    const base = sprite(glowTex, 0xffe266, 1, 0.8, true); base.position.y = 0.4;
    root.add(circ1, circ2, col1, col2, core, star, base);
    const N = 90, seed = [], pos = new Float32Array(N * 3), pg = new THREE.BufferGeometry();
    for (let i = 0; i < N; i++) seed.push({ a: Math.random() * 6.2832, e: Math.random() * 3.14 - 1.57, p: Math.random(), r: 2 + Math.random() * 4, sp: 0.6 + Math.random() * 0.8, up: i % 3 === 0 });
    pg.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    const pts = new THREE.Points(pg, new THREE.PointsMaterial({ map: glowTex, color: 0xffe880, size: 0.55, transparent: true, opacity: 0.95, blending: THREE.AdditiveBlending, depthWrite: false })); pts.frustumCulled = false; scene.add(pts);
    let a = 0, B = null;
    const mkBurst = () => {
      const b = new THREE.Group(); b.position.set(x, y + 1.3, z);
      const sph = new THREE.Mesh(new THREE.SphereGeometry(1, 24, 14), new THREE.MeshBasicMaterial({ color: 0xfff2a8, transparent: true, opacity: 0.55, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }));
      const w1 = flat(ringTex, 0xffe566, 0.95), w2 = flat(ringTex, 0xffffff, 0.8); w1.position.y = w2.position.y = -1.15;
      const v1 = flat(ringTex, 0xfff0a0, 0.7), v2 = flat(ringTex, 0xffffff, 0.5); v1.rotation.x = 0; v2.rotation.set(0.9, 0.5, 0);   // 비스듬한 세로 고리 둘
      const bc = sprite(glowTex, 0xffffff, 1, 1, true), bs = sprite(starTex, 0xffffff, 1, 1, true);
      const rays = [];
      for (let i = 0; i < 44; i++) {
        const r = new THREE.Mesh(new THREE.ConeGeometry(0.4, 1, 4), new THREE.MeshBasicMaterial({ color: i % 3 === 0 ? 0xffffff : 0xffe066, transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending, depthWrite: false })); r.rotation.x = Math.PI / 2; r.position.z = 0.5;
        const h = new THREE.Group(); h.rotation.y = i / 44 * 6.2832; h.rotation.x = (Math.random() - 0.5) * 0.8; h.add(r); b.add(h); rays.push({ r, len: 0.6 + Math.random() * 0.6 });
      }
      b.add(sph, w1, w2, v1, v2, bc, bs); scene.add(b);
      const M = 70, mp = new Float32Array(M * 3), mv = []; for (let i = 0; i < M; i++) { const an = Math.random() * 6.2832, up = (Math.random() - 0.3) * 1.2, sp = 14 + Math.random() * 18; mv.push([Math.cos(an) * sp, up * sp * 0.5, Math.sin(an) * sp]); mp[i * 3] = x; mp[i * 3 + 1] = y + 1.3; mp[i * 3 + 2] = z; }
      const sg = new THREE.BufferGeometry(); sg.setAttribute('position', new THREE.BufferAttribute(mp, 3));
      const sparks = new THREE.Points(sg, new THREE.PointsMaterial({ map: glowTex, color: 0xfff0a0, size: 0.8, transparent: true, opacity: 1, blending: THREE.AdditiveBlending, depthWrite: false })); sparks.frustumCulled = false; scene.add(sparks);
      return { b, sph, w1, w2, v1, v2, bc, bs, rays, sparks, sg, mv, t: 0 };
    };
    const finish = () => { scene.remove(root); scene.remove(pts); pg.dispose(); if (B) { scene.remove(B.b); scene.remove(B.sparks); B.sg.dispose(); } };
    list.push({
      u(dt) {
        a += dt;
        const k = Math.min(1, a / CHARGE), ease = 1 - (1 - k) * (1 - k);
        // 마법진·빛기둥: 모으는 동안 커지고, 터진 뒤엔 번쩍이다 사라져요
        const after = Math.max(0, a - CHARGE), fade = B ? Math.max(0, 1 - after / 0.9) : 1;
        circ1.scale.setScalar(Math.max(0.01, (1.5 + ease * 5.5 + after * 6))); circ1.rotation.z = a * 1.1; circ1.material.opacity = (0.15 + ease * 0.85) * fade;
        circ2.scale.setScalar(Math.max(0.01, (0.8 + ease * 3.6 + after * 4))); circ2.rotation.z = -a * 1.7; circ2.material.opacity = (0.1 + ease * 0.7) * fade;
        const colK = (0.15 + ease * 0.85) * fade + (B ? Math.max(0, 1 - after / 0.25) * 0.6 : 0);
        col1.rotation.y = a * 1.5; col2.rotation.y = -a * 2.2; setOp(col1, Math.min(1, colK) * 0.7); setOp(col2, Math.min(1, colK)); col1.scale.set(1 + (B ? after * 4 : 0), 1, 1 + (B ? after * 4 : 0)); col2.scale.set(1 + ease * 0.6, 1, 1 + ease * 0.6);
        base.scale.setScalar((2 + ease * 5) * fade + 0.01); base.material.opacity = 0.8 * fade;
        if (!B) {
          core.scale.setScalar(0.8 + ease * 3.4 + Math.sin(a * 40) * 0.2); star.scale.setScalar(1.5 + ease * 8); star.material.rotation = a * 4;
        } else { core.material.opacity = star.material.opacity = Math.max(0, 1 - after / 0.2); }
        const arr = pg.attributes.position.array;   // 알갱이: 위로 피어오르다 몸으로 소용돌이쳐 빨려들어요
        seed.forEach((q, i) => {
          const ph = (q.p + a * q.sp) % 1;
          if (q.up) { const ang = q.a + a * 2.2, rr = q.r * (1 - ph * 0.55); arr[i * 3] = x + Math.cos(ang) * rr; arr[i * 3 + 1] = y + 0.2 + ph * 9; arr[i * 3 + 2] = z + Math.sin(ang) * rr; }
          else { const rr = (1 - ph) * 6.5 + 0.3, ang = q.a + a * 3 * (1 - ph); arr[i * 3] = x + Math.cos(ang) * Math.cos(q.e) * rr; arr[i * 3 + 1] = y + 1.3 + Math.sin(q.e) * rr; arr[i * 3 + 2] = z + Math.sin(ang) * Math.cos(q.e) * rr; }
        });
        pg.attributes.position.needsUpdate = true; pts.material.opacity = B ? Math.max(0, 1 - after / 0.4) : 0.95;
        if (a < CHARGE) return true;
        if (!B) { B = mkBurst(); }
        B.t += dt; const L = 1.15, kk = Math.min(1, B.t / L), e = 1 - (1 - kk) * (1 - kk);
        B.sph.scale.setScalar(1 + e * RANGE); B.sph.material.opacity = 0.55 * (1 - kk);
        B.w1.scale.setScalar(Math.max(0.1, e * RANGE)); B.w1.material.opacity = 0.95 * (1 - kk); B.w2.scale.setScalar(Math.max(0.1, e * RANGE * 0.7)); B.w2.material.opacity = Math.max(0, 0.8 * (1 - kk * 1.2));
        B.v1.scale.setScalar(Math.max(0.1, e * RANGE * 0.8)); B.v1.material.opacity = 0.7 * (1 - kk); B.v2.scale.setScalar(Math.max(0.1, e * RANGE * 0.6)); B.v2.material.opacity = Math.max(0, 0.5 * (1 - kk * 1.3));
        B.bc.scale.setScalar(6 + e * 16); B.bc.material.opacity = Math.max(0, 1 - kk * 1.3); B.bs.scale.setScalar(14 + e * 34); B.bs.material.opacity = Math.max(0, 1 - kk * 1.6); B.bs.material.rotation = B.t * 2;
        for (const q of B.rays) { q.r.scale.set(1 - kk * 0.7, e * RANGE * q.len, 1 - kk * 0.7); q.r.position.z = e * RANGE * q.len / 2; q.r.material.opacity = 0.9 * (1 - kk * kk); }
        const sp = B.sg.attributes.position.array; for (let i = 0; i < B.mv.length; i++) { const v = B.mv[i]; v[1] -= 9 * dt; sp[i * 3] += v[0] * dt; sp[i * 3 + 1] += v[1] * dt; sp[i * 3 + 2] += v[2] * dt; }
        B.sg.attributes.position.needsUpdate = true; B.sparks.material.opacity = Math.max(0, 1 - kk * kk);
        if (kk >= 1) { finish(); return false; }
        return true;
      },
    });
  }

  let t = 0;
  function update(dt) {
    t += dt; dt = Math.min(dt, 0.1);
    // 나약함: 검은 연기 조각들이 몸 둘레에서 피어올라요
    while (weakPool.length < weakRows.length) weakPool.push(weakObj());
    weakPool.forEach((g, i) => {
      const r = weakRows[i];
      if (!r) { g.visible = false; g.userData.init = false; return; }
      const [x, z, sc] = r; g.visible = true;
      const k = 1 - Math.exp(-14 * dt);
      if (!g.userData.init) { g.position.set(x, T.height(x, z), z); g.userData.init = true; }
      g.position.x += (x - g.position.x) * k; g.position.z += (z - g.position.z) * k; g.position.y += (T.height(x, z) - g.position.y) * k;
      g.userData.puffs.forEach((p, j) => {
        const ph = ((t * 0.7 + j / 5) % 1), ang = j * 1.3 + t * 0.8;
        p.position.set(Math.cos(ang) * 0.6 * sc, (0.3 + ph * 1.9) * sc, Math.sin(ang) * 0.6 * sc);
        p.scale.setScalar((1.2 + ph * 1.3) * sc); p.material.opacity = 0.85 * (1 - ph * ph);
      });
    });
    // 실명: 눈 높이에 노란 빛
    while (blindPool.length < blindRows.length) blindPool.push(blindObj());
    blindPool.forEach((g, i) => {
      const r = blindRows[i];
      if (!r) { g.visible = false; g.userData.init = false; return; }
      const [x, z, sc] = r; g.visible = true;
      const k = 1 - Math.exp(-14 * dt), y = T.height(x, z) + 1.6 * sc;
      if (!g.userData.init) { g.position.set(x, y, z); g.userData.init = true; }
      g.position.x += (x - g.position.x) * k; g.position.z += (z - g.position.z) * k; g.position.y += (y - g.position.y) * k;
      const pulse = 1 + Math.sin(t * 14 + i) * 0.12;
      g.userData.a.scale.setScalar(1.7 * sc * pulse); g.userData.b.scale.setScalar(2.6 * sc * pulse); g.userData.b.material.rotation = t * 3;
    });
    for (let i = list.length - 1; i >= 0; i--) if (!list[i].u(dt)) list.splice(i, 1);
  }
  return { update, radiance };
}
