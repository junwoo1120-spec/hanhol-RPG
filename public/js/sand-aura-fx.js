// 사막의 가호 이펙트: 몸을 감싸고 도는 모래 회오리 + 몸 주변을 맴도는 모래알·노란 기운
// 미라(mummy.mjs)가 가호를 두를 때와, 플레이어가 '사막의 가호' 스킬을 쓸 때(main.js) 같이 써요.
//
// 사용:  const aura = createSandAura({ height: 2.6, radius: 1.2 });
//        target.add(aura.group);          // 발밑(y=0)이 기준이에요
//        aura.setOn(true);                // 서서히 나타남 / setOn(false) 면 서서히 사라짐
//        매 프레임 aura.update(dt);       // aura.level 이 0 이 되면 다 사라진 거예요
//        끝나면 target.remove(aura.group); aura.dispose();

import * as THREE from 'three';

const TAU = Math.PI * 2;
const clamp01 = (x) => Math.min(1, Math.max(0, x));

// ---------- 텍스처 (코드로 한 번만) ----------
let TEX = null;
function tex() {
  if (TEX) return TEX;
  const mk = (w, h, draw) => {
    const c = document.createElement('canvas');
    c.width = w; c.height = h;
    draw(c.getContext('2d'), w, h);
    const t = new THREE.CanvasTexture(c);
    t.wrapS = THREE.RepeatWrapping;
    return t;
  };
  TEX = {
    // 부드러운 동그라미 (모래알 · 노란 기운)
    dot: mk(64, 64, (g, w, h) => {
      const r = g.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, w / 2);
      r.addColorStop(0, 'rgba(255,255,255,1)'); r.addColorStop(0.4, 'rgba(255,255,255,.55)'); r.addColorStop(1, 'rgba(255,255,255,0)');
      g.fillStyle = r; g.fillRect(0, 0, w, h);
    }),
    // 회오리 줄무늬: 비스듬한 모래 줄기 (가로로 이어붙여도 끊기지 않게 x 가장자리에서 한 바퀴 돌아와요)
    swirl: mk(256, 128, (g, w, h) => {
      g.clearRect(0, 0, w, h);
      let seed = 7;
      const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
      for (let i = 0; i < 70; i++) {
        const x0 = rnd() * w, y0 = rnd() * h, len = 40 + rnd() * 110, slope = 0.25 + rnd() * 0.5, th = 1 + rnd() * 3.4;
        g.strokeStyle = 'rgba(255,' + (205 + Math.floor(rnd() * 40)) + ',' + (110 + Math.floor(rnd() * 70)) + ',' + (0.25 + rnd() * 0.6).toFixed(2) + ')';
        g.lineWidth = th; g.lineCap = 'round';
        for (const ox of [-w, 0, w]) { g.beginPath(); g.moveTo(x0 + ox, y0); g.lineTo(x0 + ox + len, y0 + len * slope); g.stroke(); }
      }
      // 위아래 끝은 부드럽게 사라지도록
      const fade = g.createLinearGradient(0, 0, 0, h);
      fade.addColorStop(0, 'rgba(0,0,0,0)'); fade.addColorStop(0.18, 'rgba(0,0,0,1)'); fade.addColorStop(0.82, 'rgba(0,0,0,1)'); fade.addColorStop(1, 'rgba(0,0,0,0)');
      g.globalCompositeOperation = 'destination-in'; g.fillStyle = fade; g.fillRect(0, 0, w, h);
      g.globalCompositeOperation = 'source-over';
    }),
    // 발밑 모래 고리 (가운데는 비고, 바깥으로 갈수록 흩어짐)
    ring: mk(128, 128, (g, w, h) => {
      const c = w / 2;
      const r = g.createRadialGradient(c, c, c * 0.25, c, c, c);
      r.addColorStop(0, 'rgba(255,214,110,0)'); r.addColorStop(0.45, 'rgba(255,214,110,.55)'); r.addColorStop(0.75, 'rgba(230,170,70,.28)'); r.addColorStop(1, 'rgba(230,170,70,0)');
      g.fillStyle = r; g.fillRect(0, 0, w, h);
      let seed = 11; const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
      for (let i = 0; i < 90; i++) {   // 흩어진 모래알
        const a = rnd() * TAU, d = c * (0.35 + rnd() * 0.6);
        g.fillStyle = 'rgba(255,225,150,' + (0.25 + rnd() * 0.5).toFixed(2) + ')';
        g.fillRect(c + Math.cos(a) * d, c + Math.sin(a) * d, 1.6, 1.6);
      }
    }),
  };
  return TEX;
}

export function createSandAura({ height = 2.6, radius = 1.2, particles = 120 } = {}) {
  const T = tex();
  const group = new THREE.Group();
  const mats = [], geos = [];
  const reg = (m) => { mats.push(m); return m; };
  const regG = (g) => { geos.push(g); return g; };
  let t = Math.random() * 10, level = 0, on = false;

  // 1) 회오리 껍질 두 겹 (아래는 좁고 위로 갈수록 넓어지는 깔때기, 서로 반대로 돌아요)
  const shellDefs = [
    { rb: radius * 0.55, rt: radius * 1.18, h: height * 1.12, color: 0xd6a04a, op: 0.5, spin: 3.2, y: 0 },
    { rb: radius * 0.7, rt: radius * 1.38, h: height * 1.2, color: 0xffd877, op: 0.32, spin: -2.2, y: -0.05 },
  ];
  const shells = shellDefs.map((d) => {
    const m = new THREE.Mesh(
      regG(new THREE.CylinderGeometry(d.rt, d.rb, d.h, 22, 1, true)),
      reg(new THREE.MeshBasicMaterial({ map: T.swirl, color: d.color, transparent: true, opacity: 0, depthWrite: false, side: THREE.DoubleSide, fog: true }))
    );
    m.position.y = d.h / 2 + d.y;
    m.frustumCulled = false;
    group.add(m);
    return { m, d };
  });

  // 2) 맴도는 모래알 (소용돌이를 그리며 올라가요)
  const N = particles;
  const base = [];
  const pos = new Float32Array(N * 3), col = new Float32Array(N * 3);
  const cA = new THREE.Color(0xffe08a), cB = new THREE.Color(0xe9a94a), cC = new THREE.Color(0xfff3c4);
  for (let i = 0; i < N; i++) {
    base.push({ a: Math.random() * TAU, sp: 1.6 + Math.random() * 2.4, rise: 0.12 + Math.random() * 0.28, off: Math.random(), rr: 0.75 + Math.random() * 0.5 });
    const c = (i % 3 === 0 ? cC : i % 3 === 1 ? cA : cB);
    col[i * 3] = c.r; col[i * 3 + 1] = c.g; col[i * 3 + 2] = c.b;
  }
  const pGeo = regG(new THREE.BufferGeometry());
  pGeo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  pGeo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  const pMat = reg(new THREE.PointsMaterial({ size: 0.11, map: T.dot, vertexColors: true, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending, sizeAttenuation: true }));
  const points = new THREE.Points(pGeo, pMat);
  points.frustumCulled = false;
  group.add(points);

  // 3) 몸을 감싸는 노란 기운 (뒤에서 은은하게 빛남)
  const glow = new THREE.Sprite(reg(new THREE.SpriteMaterial({ map: T.dot, color: 0xffcf4a, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending })));
  glow.position.y = height * 0.52;
  glow.scale.set(radius * 3.4, height * 1.35, 1);
  group.add(glow);

  // 4) 발밑 모래 고리
  const ring = new THREE.Mesh(
    regG(new THREE.PlaneGeometry(radius * 3.4, radius * 3.4).rotateX(-Math.PI / 2)),
    reg(new THREE.MeshBasicMaterial({ map: T.ring, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide }))
  );
  ring.position.y = 0.08;
  ring.frustumCulled = false;
  group.add(ring);

  function update(dt) {
    t += dt;
    level += ((on ? 1 : 0) - level) * (1 - Math.exp(-(on ? 3.2 : 5.5) * dt));
    if (!on && level < 0.01) level = 0;
    group.visible = level > 0.003;
    if (!group.visible) return;
    const L = level;
    for (const { m, d } of shells) {
      m.rotation.y += dt * d.spin * (0.5 + 0.5 * L);
      m.material.opacity = d.op * L * (0.85 + 0.15 * Math.sin(t * 5 + d.spin));
      m.scale.setScalar(0.55 + 0.45 * L);   // 커지면서 나타나요
    }
    for (let i = 0; i < N; i++) {
      const b = base[i];
      const u = (b.off + t * b.rise) % 1;            // 0(발) → 1(머리 위)
      const h = u * height * 1.08;
      const r = radius * (0.55 + 0.6 * u) * b.rr * (0.6 + 0.4 * L);
      const a = b.a + t * b.sp * (1 + 0.5 * (1 - u));
      pos[i * 3] = Math.cos(a) * r; pos[i * 3 + 1] = h; pos[i * 3 + 2] = Math.sin(a) * r;
    }
    pGeo.attributes.position.needsUpdate = true;
    pMat.opacity = 0.95 * L;
    glow.material.opacity = (0.34 + 0.1 * Math.sin(t * 6)) * L;
    ring.material.opacity = 0.85 * L;
    ring.rotation.y += dt * 1.6;
    ring.scale.setScalar(0.7 + 0.3 * L);
  }

  function dispose() {
    for (const g of geos) g.dispose();
    for (const m of mats) m.dispose();   // 텍스처(TEX)는 모두가 같이 쓰니까 지우지 않아요
  }

  return {
    group, update, dispose,
    setOn(v) { on = !!v; },
    get level() { return level; },
    get on() { return on; },
  };
}
