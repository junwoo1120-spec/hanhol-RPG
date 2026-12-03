// tribe_boss_client.mjs  (이 .txt 를 public/js/tribe_boss_client.mjs 로 이름만 바꿔서 쓰세요)
// 부족지 + 재단 + 족장 '태양의 후예, 우르카툼바' + 졸병 15마리 (렌더링/이펙트 담당)
//
// 사용:
//   import { createTribeClient } from './tribe_boss_client.mjs';
//   const tribe = createTribeClient({ THREE, scene, camera, socket,
//        getGroundY: (x,z)=>..., 
//        // 선택: notify(msg), addStatusIcon(key, imgUrl, sec, label), cameraShake(power, sec)
//   });
//   // 렌더 루프 안에서:  tribe.update(dt);

export function createTribeClient(host) {
  const { THREE, scene, camera, socket } = host;
  const gY = (x, z) => (host.getGroundY ? host.getGroundY(x, z) : 0);
  let cfg = null, camp = null, t = 0, lookT = 0, state = null;
  const ents = new Map();         // 졸병 id -> entity
  let boss = null;
  const fxList = [];
  const tmpV = new THREE.Vector3();

  // ───────── 재료 / 공용 도구 ─────────
  const COL = { skin: 0xb98a6a, fur: 0x4a3a36, furD: 0x2b211f, bone: 0xe6dcc8, red: 0xa02838, grey: 0xd9d1d5, wood: 0x7a5436, stone: 0x77716f, dark: 0x140d0f };
  const M = (c, o = {}) => new THREE.MeshStandardMaterial({ color: c, flatShading: true, roughness: 0.92, metalness: 0, ...o });
  const ADD = (c, op = 1) => new THREE.MeshBasicMaterial({ color: c, transparent: true, opacity: op, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide });
  const mesh = (g, m, x = 0, y = 0, z = 0) => { const o = new THREE.Mesh(g, m); o.position.set(x, y, z); return o; };

  const glowTex = (() => {
    const cv = document.createElement('canvas'); cv.width = cv.height = 128;
    const x = cv.getContext('2d'), g = x.createRadialGradient(64, 64, 0, 64, 64, 64);
    g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(0.35, 'rgba(255,240,180,0.7)'); g.addColorStop(1, 'rgba(255,200,80,0)');
    x.fillStyle = g; x.fillRect(0, 0, 128, 128);
    return new THREE.CanvasTexture(cv);
  })();
  const glow = (color = 0xffffff, size = 1, op = 1) => {
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, color, transparent: true, opacity: op, blending: THREE.AdditiveBlending, depthWrite: false }));
    s.scale.setScalar(size); return s;
  };
  const el = (css, html = '') => { const d = document.createElement('div'); d.style.cssText = 'position:fixed;pointer-events:none;' + css; d.innerHTML = html; document.body.appendChild(d); return d; };
  const lerpAng = (a, b, k) => { let d = ((b - a + Math.PI) % (Math.PI * 2) + Math.PI * 2) % (Math.PI * 2) - Math.PI; return a + d * k; };
  const shake = (p, s) => { if (host.cameraShake) host.cameraShake(p, s); };

  // ───────── 모델: 해골 / 가면 / 깃털 ─────────
  function buildSkull(s = 1) {
    const g = new THREE.Group(), bone = M(COL.bone), dk = M(COL.dark);
    const cr = mesh(new THREE.IcosahedronGeometry(0.5 * s, 1), bone); cr.scale.set(1, 0.9, 1.1); g.add(cr);
    g.add(mesh(new THREE.BoxGeometry(0.36 * s, 0.26 * s, 0.5 * s), bone, 0, -0.28 * s, 0.34 * s));      // 주둥이
    g.add(mesh(new THREE.BoxGeometry(0.3 * s, 0.1 * s, 0.42 * s), bone, 0, -0.5 * s, 0.3 * s));        // 턱
    for (const sx of [-1, 1]) {
      g.add(mesh(new THREE.IcosahedronGeometry(0.13 * s, 0), dk, sx * 0.2 * s, 0.02 * s, 0.4 * s));    // 눈구멍
      const f = mesh(new THREE.ConeGeometry(0.045 * s, 0.3 * s, 4), bone, sx * 0.13 * s, -0.5 * s, 0.5 * s); f.rotation.x = Math.PI; g.add(f); // 송곳니
    }
    return g;
  }
  function skullMask(k) {
    const g = new THREE.Group();
    g.add(mesh(new THREE.BoxGeometry(0.52 * k, 0.62 * k, 0.2 * k), M(COL.bone)));
    g.add(mesh(new THREE.BoxGeometry(0.3 * k, 0.14 * k, 0.16 * k), M(COL.bone), 0, -0.36 * k, 0));
    for (const sx of [-1, 1]) { const e = mesh(new THREE.CylinderGeometry(0.1 * k, 0.1 * k, 0.06 * k, 6), M(COL.dark), sx * 0.14 * k, 0.08 * k, 0.1 * k); e.rotation.x = Math.PI / 2; g.add(e); }
    g.add(mesh(new THREE.BoxGeometry(0.07 * k, 0.66 * k, 0.04 * k), M(COL.red), 0, 0, 0.11 * k));       // 붉은 줄
    return g;
  }
  function crest(size) {
    const g = new THREE.Group(), n = 7;
    for (let layer = 0; layer < 2; layer++) for (let i = 0; i < n; i++) {
      const k = i / (n - 1) * 2 - 1, mid = i === (n >> 1);
      const f = mesh(new THREE.ConeGeometry(0.1 * size, 0.7 * size * (1 - Math.abs(k) * 0.25), 4), M(mid ? COL.red : (i % 2 ? COL.grey : 0x54474a)), k * 0.3 * size, 0.32 * size + layer * 0.06, -layer * 0.12 * size);
      f.scale.z = 0.3; f.rotation.z = -k * 0.95; f.rotation.x = -0.3 - layer * 0.25; g.add(f);
    }
    return g;
  }

  // ───────── 모델: 창 / 해골 지팡이 ─────────
  function buildSpear() {
    const g = new THREE.Group();
    g.add(mesh(new THREE.CylinderGeometry(0.035, 0.04, 2.3, 6), M(COL.wood), 0, 0.45, 0));
    const head = mesh(new THREE.ConeGeometry(0.1, 0.5, 4), M(0xbdb6bd), 0, 1.85, 0); head.scale.z = 0.5; g.add(head);
    g.add(mesh(new THREE.TorusGeometry(0.05, 0.02, 4, 8), M(0x8a6a4a), 0, 1.6, 0));
    return g;
  }
  function buildSkullStaff() {
    const g = new THREE.Group(), wood = M(COL.wood), red = M(COL.red, { side: THREE.DoubleSide }), bone = M(COL.bone);
    g.add(mesh(new THREE.CylinderGeometry(0.05, 0.075, 2.9, 6), wood, 0, 0.55, 0));
    for (let i = 0; i < 5; i++) { const th = mesh(new THREE.ConeGeometry(0.03, 0.2, 4), bone, 0.06, -0.2 + i * 0.4, 0); th.rotation.z = -1.3; g.add(th); }
    for (const [y, c] of [[0.2, COL.red], [0.6, 0xb8aea0], [1.15, COL.red], [1.6, 0xb8aea0]]) g.add(mesh(new THREE.CylinderGeometry(0.085, 0.085, 0.14, 6), M(c), 0, y, 0));
    const sk = buildSkull(0.45); sk.position.set(0, 2.15, 0); g.add(sk);
    for (const sx of [-1, 1]) {                                                          // 뿔
      const h = mesh(new THREE.TorusGeometry(0.4, 0.07, 5, 8, Math.PI * 0.8), M(0x8a7658), sx * 0.12, 2.12, 0);
      h.rotation.z = sx > 0 ? -0.2 : Math.PI + 0.2; h.rotation.y = 0; g.add(h);
      for (let i = 0; i < 3; i++) {                                                      // 늘어진 송곳니 장식
        g.add(mesh(new THREE.CylinderGeometry(0.008, 0.008, 0.25 + i * 0.05, 3), M(0x8a6a4a), sx * (0.34 + i * 0.1), 1.95 - i * 0.12, 0));
        const f = mesh(new THREE.ConeGeometry(0.045, 0.2, 4), bone, sx * (0.34 + i * 0.1), 1.78 - i * 0.14, 0); f.rotation.x = Math.PI; g.add(f);
      }
    }
    for (let i = 0; i < 3; i++) { const c = mesh(new THREE.PlaneGeometry(0.16, 0.5 + i * 0.2), red, (i - 1) * 0.12, 1.5 - i * 0.1, 0.05); g.add(c); }  // 붉은 천
    const eyes = [];
    for (const sx of [-1, 1]) { const e = glow(0xfff0a0, 0.28, 0.7); e.position.set(sx * 0.09, 2.17, 0.2); g.add(e); eyes.push(e); }
    g.userData.eyes = eyes;
    return g;
  }

  // ───────── 모델: 부족 전사 / 족장 ─────────
  function buildTribal({ fat, boss }) {
    const root = new THREE.Group(), body = new THREE.Group(); root.add(body);
    const skin = M(COL.skin), fur = M(COL.fur), furD = M(COL.furD), leather = M(0x2b2022), red = M(COL.red, { side: THREE.DoubleSide });
    const lw = fat ? 0.36 : 0.2, ll = 0.8;
    const leg = (sx) => {
      const p = new THREE.Group(); p.position.set(sx * (fat ? 0.38 : 0.2), ll, 0);
      p.add(mesh(new THREE.BoxGeometry(lw, ll, lw), skin, 0, -ll / 2, 0));
      p.add(mesh(new THREE.BoxGeometry(lw * 1.2, 0.22, lw * 1.2), leather, 0, -ll + 0.2, 0));
      p.add(mesh(new THREE.BoxGeometry(lw * 1.1, 0.12, lw * 1.7), skin, 0, -ll + 0.05, lw * 0.35));
      body.add(p); return p;
    };
    const legL = leg(-1), legR = leg(1);
    const torso = new THREE.Group(); torso.position.y = ll; body.add(torso);
    const ty = fat ? 0.72 : 0.42;
    if (fat) {
      const belly = mesh(new THREE.IcosahedronGeometry(0.62, 1), skin, 0, ty, 0.05); belly.scale.set(1.35, 1.1, 1.2); torso.add(belly);
      const mantle = mesh(new THREE.IcosahedronGeometry(0.74, 1), fur, 0, ty + 0.52, -0.05); mantle.scale.set(1.6, 0.8, 1.45); torso.add(mantle);
      for (let i = 0; i < 5; i++) { const a = mesh(new THREE.ConeGeometry(0.2, 0.9, 4), i % 2 ? fur : furD, (i - 2) * 0.32, ty + 0.1, -0.85); a.rotation.x = Math.PI + 0.5; torso.add(a); }   // 등 털
    } else {
      torso.add(mesh(new THREE.BoxGeometry(0.62, 0.72, 0.36), skin, 0, ty, 0));
      torso.add(mesh(new THREE.BoxGeometry(0.8, 0.22, 0.48), fur, 0, ty + 0.4, 0));
    }
    const nS = fat ? 18 : 10, sr = fat ? 0.8 : 0.36;
    for (let i = 0; i < nS; i++) {                                                    // 털 치마
      const a = i / nS * Math.PI * 2;
      const c = mesh(new THREE.ConeGeometry(fat ? 0.22 : 0.12, fat ? 0.75 : 0.5, 4), fat && i % 4 === 0 ? red : (i % 2 ? fur : furD), Math.sin(a) * sr, 0.04, Math.cos(a) * sr * 0.9);
      c.rotation.x = Math.PI + Math.cos(a) * 0.25; c.rotation.z = -Math.sin(a) * 0.25; torso.add(c);
    }
    torso.add(mesh(new THREE.CylinderGeometry(sr * 0.9, sr * 0.9, 0.13, 12), leather, 0, 0.26, 0));
    const buckle = buildSkull(fat ? 0.2 : 0.1); buckle.position.set(0, 0.26, sr * 0.9); buckle.rotation.x = 0.2; torso.add(buckle);
    if (fat) for (let i = 0; i < 9; i++) {                                              // 송곳니 목걸이
      const a = (i / 8 - 0.5) * 2.4, f = mesh(new THREE.ConeGeometry(0.1, 0.42 - Math.abs(i - 4) * 0.03, 4), M(COL.bone), Math.sin(a) * 0.9, ty + 0.78 - Math.cos(a * 1.2) * 0.1, Math.cos(a) * 0.72);
      f.rotation.x = Math.PI + 0.3; f.rotation.z = -a * 0.5; torso.add(f);
    }
    const arm = (sx) => {
      const p = new THREE.Group(), aw = fat ? 0.3 : 0.17, al = fat ? 0.9 : 0.62;
      p.position.set(sx * (fat ? 1.0 : 0.44), ty + (fat ? 0.62 : 0.34), 0);
      p.add(mesh(new THREE.BoxGeometry(aw, al, aw), skin, 0, -al / 2, 0));
      p.add(mesh(new THREE.BoxGeometry(aw * 1.25, 0.2, aw * 1.25), leather, 0, -al + 0.2, 0));
      const hand = new THREE.Group(); hand.position.y = -al; p.add(hand);
      hand.add(mesh(new THREE.IcosahedronGeometry(aw * 0.78, 0), skin));
      torso.add(p); p.userData.hand = hand; return p;
    };
    const armL = arm(-1), armR = arm(1);
    const head = new THREE.Group(); head.position.y = ty + (fat ? 1.12 : 0.82); torso.add(head);
    const hk = fat ? 1.25 : 1;
    head.add(mesh(new THREE.IcosahedronGeometry(0.3 * hk, 0), skin));
    head.add(mesh(new THREE.IcosahedronGeometry(0.34 * hk, 0), fur, 0, 0.05 * hk, -0.12 * hk));
    const mask = skullMask(hk); mask.position.z = 0.26 * hk; head.add(mask);
    const cr = crest(boss ? 2.3 : 1); cr.position.set(0, 0.28 * hk, -0.05); head.add(cr);
    const weapon = boss ? buildSkullStaff() : buildSpear();
    if (boss) weapon.scale.setScalar(0.85);
    armR.userData.hand.add(weapon);
    if (boss) root.add(glow(0xffe9a0, 0.01, 0));
    return { root, body, legL, legR, armL, armR, weapon, head, boss, cur: { lL: 0, lR: 0, aL: 0, aR: 0, wX: 0, by: 0, bx: 0, bz: 0 } };
  }

  // 애니메이션 목표 자세
  function targets(boss, anim, tt, aT) {
    const T = { lL: 0, lR: 0, aL: 0, aR: 0, wX: 0, by: 0, bx: 0, bz: 0 };
    const w = Math.sin(tt * (boss ? 5 : 9)), br = Math.sin(tt * 2) * 0.02;
    switch (anim) {
      case 'walk': T.lL = w * 0.7; T.lR = -w * 0.7; T.aL = -w * 0.5; T.aR = w * 0.25; T.by = Math.abs(w) * (boss ? 0.1 : 0.06); break;
      case 'atk': { const k = Math.min(1, aT / 0.55), th = k < 0.45 ? k / 0.45 : 1 - (k - 0.45) / 0.55 * 0.6; T.aR = -1.45; T.aL = 0.4; T.wX = Math.PI; T.bz = th * 0.55; T.lL = 0.5; T.lR = -0.4; break; }
      case 'sit': T.by = -0.55; T.lL = T.lR = -1.45; T.aL = -0.5; T.aR = 0; T.by += br; break;
      case 'cast': T.by = -0.55 + Math.sin(tt * 18) * 0.02; T.lL = T.lR = -1.45; T.aL = -2.4; T.aR = -2.7; T.wX = Math.PI; break;
      case 'jump': T.lL = -0.9; T.lR = -0.6; T.aL = -2.8; T.aR = -2.8; T.wX = Math.PI; break;
      case 'land': T.by = -0.5; T.lL = T.lR = -0.6; T.aL = -0.3; T.aR = -0.5; break;
      case 'swing': { const k = Math.min(1, aT / 0.9); if (k < 0.5) { T.aR = -2.9; T.aL = -1; T.bx = -0.1; } else { T.aR = -1.2; T.aL = -0.4; T.bx = 0.25; } T.wX = Math.PI; break; }
      case 'orb': T.aL = T.aR = -2.8; T.wX = Math.PI; break;
      default: T.by = br; T.aL = 0.05;
    }
    return T;
  }
  function applyPose(m, anim, tt, aT, dt) {
    const T = targets(m.boss, anim, tt, aT), c = m.cur, k = Math.min(1, dt * 14);
    for (const key in T) c[key] += (T[key] - c[key]) * k;
    m.legL.rotation.x = c.lL; m.legR.rotation.x = c.lR; m.armL.rotation.x = c.aL; m.armR.rotation.x = c.aR;
    m.weapon.rotation.x = c.wX; m.body.position.y = c.by; m.body.position.z = c.bz; m.body.rotation.x = c.bx;
    if (m.boss) {
      const casting = anim === 'cast' || anim === 'orb', ev = m.weapon.userData.eyes;
      for (const e of ev) { const s = casting ? 0.9 + Math.sin(tt * 20) * 0.2 : 0.28; e.scale.setScalar(s); e.material.opacity = casting ? 1 : 0.6; }
    }
  }

  // ───────── 부족지 + 재단 ─────────
  function buildCamp() {
    const c = cfg, g = new THREE.Group(); g.position.set(c.center.x, gY(c.center.x, c.center.z), c.center.z);
    const dirt = mesh(new THREE.CircleGeometry(c.campRadius, 40), new THREE.MeshStandardMaterial({ color: 0x3a2a20, roughness: 1, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }));
    dirt.rotation.x = -Math.PI / 2; dirt.position.y = 0.05; g.add(dirt);
    [[7.2, 0x6a6462], [5.8, 0x777170], [4.4, 0x827c7a]].forEach(([r, col], i) => {           // 재단 3단
      g.add(mesh(new THREE.CylinderGeometry(r, r + 0.5, 0.8, 9), M(col), 0, 0.4 + i * 0.8, 0));
    });
    const stone = M(0x5d5755), dkStone = M(0x3b3534);
    g.add(mesh(new THREE.BoxGeometry(2.6, 0.6, 2.3), stone, 0, 2.7, 0));                    // 의자 (윗면 높이 3.0)
    g.add(mesh(new THREE.BoxGeometry(3, 3.6, 0.5), dkStone, 0, 4.5, -1.15));                // 등받이
    for (const sx of [-1, 1]) {
      g.add(mesh(new THREE.BoxGeometry(0.5, 0.7, 2), stone, sx * 1.55, 3.2, 0));            // 팔걸이
      const sk = buildSkull(0.4); sk.position.set(sx * 1.55, 3.85, 0.85); g.add(sk);
      const tusk = mesh(new THREE.ConeGeometry(0.28, 3, 5), M(COL.bone), sx * 1.7, 6.2, -1.15); tusk.rotation.z = -sx * 0.35; g.add(tusk);  // 상아
    }
    const topSk = buildSkull(0.7); topSk.position.set(0, 6.6, -1.0); g.add(topSk);
    g.add(mesh(new THREE.PlaneGeometry(2.4, 3), M(COL.red, { side: THREE.DoubleSide }), 0, 4.4, -0.85));   // 붉은 천
    const flames = [];
    for (let i = 0; i < 4; i++) {                                                          // 횃불
      const a = Math.PI / 4 + i * Math.PI / 2, x = Math.sin(a) * 7.8, z = Math.cos(a) * 7.8;
      g.add(mesh(new THREE.CylinderGeometry(0.1, 0.14, 2.6, 6), M(COL.wood), x, 1.3, z));
      const f = glow(0xff9a30, 2.2, 0.9); f.position.set(x, 2.9, z); g.add(f); flames.push(f);
    }
    const n = 18, R = c.campRadius - 1.5;                                                  // 뼈 말뚝 울타리
    for (let i = 0; i < n; i++) {
      const a = i / n * Math.PI * 2, x = Math.sin(a) * R, z = Math.cos(a) * R;
      const st = mesh(new THREE.ConeGeometry(0.22, 2.8, 5), M(COL.bone), x, 1.3, z); st.rotation.set(Math.sin(a) * 0.12, 0, Math.cos(a) * 0.12); g.add(st);
      if (i % 3 === 0) { const s = buildSkull(0.32); s.position.set(x, 2.9, z); s.rotation.y = a; g.add(s); }
    }
    g.userData.flames = flames; scene.add(g); return g;
  }

  // ───────── 상태 수신 ─────────
  function makeMinion(id) {
    const m = buildTribal({ fat: false, boss: false }); m.root.scale.setScalar(0.95);
    m.id = id; m.tx = 0; m.tz = 0; m.ty = 0; m.tyaw = 0; m.anim = 'idle'; m.animT = 0; m.deadT = 0; m.init = false;
    scene.add(m.root); return m;
  }
  function makeBoss() {
    const m = buildTribal({ fat: true, boss: true }); m.root.scale.setScalar(1.9);
    m.tx = cfg.center.x; m.tz = cfg.center.z; m.ty = gY(m.tx, m.tz) + cfg.seatHeight; m.tyaw = 0; m.anim = 'sit'; m.animT = 0; m.init = false;
    m.label = (() => {
      const cv = document.createElement('canvas'); cv.width = 1024; cv.height = 160; const x = cv.getContext('2d');
      x.font = 'bold 84px sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.lineWidth = 14; x.strokeStyle = '#2a0a0a'; x.strokeText(cfg.bossName, 512, 80);
      const gr = x.createLinearGradient(0, 30, 0, 130); gr.addColorStop(0, '#fff3b0'); gr.addColorStop(1, '#f0a020'); x.fillStyle = gr; x.fillText(cfg.bossName, 512, 80);
      const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(cv), transparent: true, depthTest: false }));
      sp.scale.set(11, 1.72, 1); sp.renderOrder = 10; return sp;
    })();
    m.orb = glow(0xfff4c0, 0.01, 0); scene.add(m.orb); scene.add(m.label); scene.add(m.root);
    // 폭발 직전 빨려드는 빛 입자
    const N = 90, pos = new Float32Array(N * 3), seed = [];
    for (let i = 0; i < N; i++) seed.push({ a: Math.random() * 6.28, e: Math.random() * 3.14 - 1.57, p: Math.random() });
    const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    m.parts = new THREE.Points(geo, new THREE.PointsMaterial({ color: 0xfff0a8, size: 0.35, transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending, depthWrite: false }));
    m.parts.frustumCulled = false; m.parts.visible = false; m.partSeed = seed; scene.add(m.parts);
    return m;
  }

  function onState(s) {
    state = s;
    if (!cfg) return;
    if (!boss) boss = makeBoss();
    const b = s.boss;
    boss.tx = b.x; boss.ty = b.y; boss.tz = b.z; boss.tyaw = b.yaw; boss.hp = b.hp; boss.max = b.max;
    if (b.anim !== boss.anim) { boss.anim = b.anim; boss.animT = 0; }
    if (!boss.init) { boss.init = true; boss.root.position.set(b.x, b.y, b.z); boss.root.rotation.y = b.yaw; }
    const seen = new Set();
    for (const [id, x, z, yaw, anim, hp] of s.m) {
      seen.add(id);
      let m = ents.get(id); if (!m) { m = makeMinion(id); ents.set(id, m); }
      m.tx = x; m.tz = z; m.tyaw = yaw;
      if (anim !== m.anim) { m.anim = anim; m.animT = 0; }
      if (!m.init) { m.init = true; m.ty = gY(x, z); m.root.position.set(x, m.ty, z); m.root.rotation.y = yaw; }
    }
    for (const [id, m] of ents) if (!seen.has(id)) { scene.remove(m.root); ents.delete(id); }
    updateBar();
  }

  // ───────── UI (DOM) ─────────
  const bar = el('top:14px;left:50%;transform:translateX(-50%);width:min(520px,70vw);display:none;z-index:50;text-align:center;font-family:sans-serif;',
    `<div style="color:#ffe9a0;font-weight:bold;font-size:18px;text-shadow:0 0 6px #000,0 2px 2px #000;margin-bottom:3px" data-n></div>
     <div style="height:16px;background:#1a0f12;border:2px solid #6b4a2a;border-radius:3px;overflow:hidden"><div data-f style="height:100%;width:100%;background:linear-gradient(#ffd45a,#d9830e)"></div></div>
     <div data-h style="color:#fff;font-size:12px;text-shadow:0 0 4px #000;margin-top:2px"></div>`);
  function updateBar() {
    if (!state || !cfg) return;
    const show = state.engaged && state.phase !== 'dead';
    bar.style.display = show ? 'block' : 'none';
    if (!show) return;
    bar.querySelector('[data-n]').textContent = cfg.bossName;
    const seated = state.phase === 'minions' || state.phase === 'drop';
    bar.querySelector('[data-f]').style.width = (boss.hp / boss.max * 100) + '%';
    bar.querySelector('[data-h]').textContent = seated ? '졸병들을 먼저 처치하세요!' : `${boss.hp} / ${boss.max}`;
  }
  const warn = el('top:22%;left:50%;transform:translateX(-50%);display:none;z-index:60;font:bold 28px sans-serif;color:#fff2a0;text-shadow:0 0 10px #ff9a00,0 0 4px #000,0 2px 2px #000;text-align:center;', '⚠ 빛을 직시하지 마세요!<br><span style="font-size:20px;color:#fff">등을 돌려 피하세요</span>');
  const blindOv = el('inset:0;background:#000;opacity:0;transition:opacity .18s;z-index:80;');
  const flashOv = el('inset:0;background:#fff;opacity:0;z-index:90;');
  const toast = el('top:90px;left:50%;transform:translateX(-50%);display:none;z-index:70;font:bold 22px sans-serif;color:#d9a8ff;text-shadow:0 0 6px #000,0 2px 2px #000;');
  const icon = el('top:70px;left:14px;display:none;z-index:70;width:48px;text-align:center;font:bold 12px sans-serif;color:#fff;text-shadow:0 0 3px #000;', '<img src="/ui/status_blind.png" style="width:48px;height:48px;border-radius:6px;display:block"><span data-s></span>');
  let blindLeft = 0, warnLeft = 0, flashT = 0, toastT = 0;

  function blind(sec) {
    blindLeft = sec; blindOv.style.opacity = '0.97';
    const msg = '상태이상 실명에 걸렸습니다!';
    if (host.notify) host.notify(msg); else { toast.textContent = msg; toast.style.display = 'block'; toastT = 2.5; }
    if (host.addStatusIcon) host.addStatusIcon('blind', '/ui/status_blind.png', sec, '실명'); else icon.style.display = 'block';
  }

  // ───────── 이펙트 ─────────
  const push = (o) => fxList.push(o);
  const disc = (r, color, op) => { const m = mesh(new THREE.CircleGeometry(r, 36), new THREE.MeshBasicMaterial({ color, transparent: true, opacity: op, depthWrite: false, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 })); m.rotation.x = -Math.PI / 2; return m; };
  const ring = (r0, r1, color, op) => { const m = mesh(new THREE.RingGeometry(r0, r1, 48), new THREE.MeshBasicMaterial({ color, transparent: true, opacity: op, depthWrite: false, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 })); m.rotation.x = -Math.PI / 2; return m; };

  function fxPillarWarn({ x, z, r, dur }) {                      // 빨간 히트박스 (오크 스타일)
    const g = new THREE.Group(), y = gY(x, z) + 0.12; g.position.set(x, y, z);
    const fill = disc(r, 0xff2020, 0.35), edge = ring(r * 0.93, r, 0xff3030, 0.95); g.add(fill, edge); scene.add(g);
    let a = 0; push({ u(dt) { a += dt; const k = Math.min(1, a / dur); fill.scale.setScalar(0.2 + 0.8 * k); fill.material.opacity = 0.25 + 0.25 * Math.sin(a * 30); return a < dur + 0.05; }, end() { scene.remove(g); } });
  }
  function fxPillar({ x, z, r }) {                               // 하늘에서 떨어지는 빛 기둥
    const g = new THREE.Group(), gy = gY(x, z); g.position.set(x, gy, z);
    const outer = mesh(new THREE.CylinderGeometry(r * 0.9, r * 0.9, 70, 20, 1, true), ADD(0xffe9a0, 0.8), 0, 35, 0);
    const core = mesh(new THREE.CylinderGeometry(r * 0.4, r * 0.4, 70, 12, 1, true), ADD(0xffffff, 1), 0, 35, 0);
    const base = glow(0xfff0b0, r * 4, 1); base.position.y = 0.6; const rg = ring(r * 0.5, r, 0xfff6c0, 0.9); rg.position.y = 0.15;
    g.add(outer, core, base, rg); scene.add(g);
    let a = 0; const L = 0.55;
    push({ u(dt) { a += dt; const k = a / L, sc = a < 0.1 ? a / 0.1 : 1 - Math.max(0, (k - 0.3) / 0.7) * 0.9;
      outer.scale.set(Math.max(0.05, sc), 1, Math.max(0.05, sc)); core.scale.copy(outer.scale);
      outer.material.opacity = 0.8 * (1 - k * k); core.material.opacity = 1 - k; base.material.opacity = 1 - k; rg.scale.setScalar(1 + k * 1.5); rg.material.opacity = 0.9 * (1 - k);
      return a < L; }, end() { scene.remove(g); } });
    const lp = host.getLocalPlayerPos && host.getLocalPlayerPos();
    if (lp && Math.hypot(lp.x - x, lp.z - z) < 25) shake(0.25, 0.25);
  }
  function fxNovaCharge({ dur }) {
    if (!boss) return;
    const s = glow(0xfff2b0, 1, 0.9); scene.add(s); let a = 0;
    warnLeft = dur + 0.3; warn.style.display = 'block';
    push({ u(dt) { a += dt; const k = a / dur; s.position.set(boss.root.position.x, boss.root.position.y + 6.5 * 1.0, boss.root.position.z);
      s.scale.setScalar(2 + k * 12 + Math.sin(a * 40) * 0.8); s.material.opacity = 0.4 + k * 0.6; return a < dur; }, end() { scene.remove(s); } });
  }
  function fxNova({ x, y, z, range }) {                          // 전방위 빛
    const g = new THREE.Group(); g.position.set(x, y + 5, z);
    const sph = mesh(new THREE.SphereGeometry(1, 24, 14), ADD(0xfff2b8, 0.55)); g.add(sph);
    const rays = [], N = 36;
    for (let i = 0; i < N; i++) {
      const r = mesh(new THREE.BoxGeometry(0.35, 0.35, 1), ADD(i % 2 ? 0xfff6d0 : 0xffd870, 0.9), 0, 0, 0.5);
      const h = new THREE.Group(); h.rotation.y = i / N * Math.PI * 2; h.rotation.x = (i % 3 - 1) * 0.04; h.add(r); g.add(h); rays.push(r);
    }
    scene.add(g); let a = 0; const L = 1.1;
    push({ u(dt) { a += dt; const k = Math.min(1, a / L), e = 1 - (1 - k) * (1 - k);
      sph.scale.setScalar(2 + e * range); sph.material.opacity = 0.55 * (1 - k);
      for (const r of rays) { r.scale.set(1 - k * 0.7, 1 - k * 0.7, e * range); r.position.z = e * range / 2; r.material.opacity = 0.9 * (1 - k * k); }
      return a < L; }, end() { scene.remove(g); } });
    shake(0.5, 0.35);
  }
  function fxLand({ x, y, z, r }) {                              // 착지 충격파
    const g = new THREE.Group(); g.position.set(x, y + 0.2, z);
    const rg = ring(0.85, 1, 0xffe9a8, 0.95), rg2 = ring(0.7, 0.8, 0xffffff, 0.8), dust = glow(0xc9b79a, 6, 0.7); dust.position.y = 1;
    g.add(rg, rg2, dust); scene.add(g); let a = 0; const L = 0.7;
    push({ u(dt) { a += dt; const k = a / L, e = 1 - (1 - k) * (1 - k); rg.scale.setScalar(Math.max(0.1, e * r)); rg2.scale.setScalar(Math.max(0.1, e * r * 0.75));
      rg.material.opacity = 0.95 * (1 - k); rg2.material.opacity = 0.8 * (1 - k); dust.scale.setScalar(6 + e * 16); dust.material.opacity = 0.7 * (1 - k); return a < L; }, end() { scene.remove(g); } });
    shake(1, 0.5);
  }
  function fxExplode({ x, y, z, range }) {                       // 최후의 빛 폭발
    const g = new THREE.Group(); g.position.set(x, y + 3, z);
    const sph = mesh(new THREE.SphereGeometry(1, 28, 16), ADD(0xffffff, 1)), sph2 = mesh(new THREE.SphereGeometry(1, 20, 12), ADD(0xffd860, 0.7)), core = glow(0xffffff, 10, 1);
    g.add(sph, sph2, core); scene.add(g); let a = 0; const L = 1.8;
    push({ u(dt) { a += dt; const k = Math.min(1, a / L), e = 1 - (1 - k) * (1 - k) * (1 - k);
      sph.scale.setScalar(1 + e * range); sph2.scale.setScalar(1 + e * range * 0.7); sph.material.opacity = 1 - k; sph2.material.opacity = 0.7 * (1 - k);
      core.scale.setScalar(10 + e * 80); core.material.opacity = 1 - k; return a < L; }, end() { scene.remove(g); } });
    flashT = 2.2; flashOv.style.opacity = '1'; shake(1.6, 1.2);
    const lp = host.getLocalPlayerPos && host.getLocalPlayerPos();
    if (lp && Math.hypot(lp.x - x, lp.z - z) < range) { toast.style.color = '#fff3b0'; toast.textContent = '빛의 폭발에 휩쓸렸습니다!'; toast.style.display = 'block'; toastT = 3; }
  }
  function onFx(f) {
    switch (f.t) {
      case 'pillarWarn': fxPillarWarn(f); break;
      case 'pillar': fxPillar(f); break;
      case 'novaCharge': fxNovaCharge(f); break;
      case 'nova': fxNova(f); break;
      case 'land': fxLand(f); break;
      case 'explode': fxExplode(f); break;
      case 'jump': break;
      case 'reset': if (boss) boss.init = false; break;
    }
  }

  // ───────── 소켓 ─────────
  socket.on('tribe:init', (d) => { if (cfg) return; cfg = d.cfg; camp = buildCamp(); if (state) onState(state); });
  socket.on('tribe:state', onState);
  socket.on('tribe:fx', onFx);
  socket.on('tribe:blind', (d) => blind(d.sec || 5));

  // ───────── 매 프레임 ─────────
  function update(dt) {
    dt = Math.min(dt, 0.1); t += dt;
    if (!cfg) return;
    // 내 시선 방향을 서버에 전송 (전방위 빛의 정면/뒤 판정용)
    lookT += dt;
    if (lookT > 0.1 && state && state.engaged) { lookT = 0; camera.getWorldDirection(tmpV); socket.emit('tribe:look', { fx: tmpV.x, fz: tmpV.z }); }

    const fk = 1 - Math.exp(-12 * dt);
    for (const f of camp.userData.flames) f.material.opacity = 0.75 + Math.sin(t * 13 + f.position.x) * 0.2;

    for (const m of ents.values()) {
      m.animT += dt;
      m.root.position.x += (m.tx - m.root.position.x) * fk; m.root.position.z += (m.tz - m.root.position.z) * fk;
      m.root.position.y = gY(m.root.position.x, m.root.position.z);
      m.root.rotation.y = lerpAng(m.root.rotation.y, m.tyaw, fk);
      if (m.anim === 'dead') {                                         // 쓰러지는 모션
        m.deadT += dt; const k = Math.min(1, m.deadT / 0.5);
        m.root.rotation.x = -1.45 * k; m.root.position.y += -0.15 * k; m.weapon.rotation.x = 0.4 * k;
      } else { m.root.rotation.x = 0; applyPose(m, m.anim, t + m.tx, m.animT, dt); }
    }

    if (boss) {
      boss.animT += dt;
      const p = boss.root.position, jumping = boss.anim === 'jump';
      if (jumping) { p.set(boss.tx, boss.ty, boss.tz); } else { p.x += (boss.tx - p.x) * fk; p.z += (boss.tz - p.z) * fk; p.y += (boss.ty - p.y) * fk; }
      boss.root.rotation.y = lerpAng(boss.root.rotation.y, boss.tyaw, fk);
      boss.label.position.set(p.x, p.y + 7.2, p.z); boss.label.visible = boss.anim !== 'orb' && boss.anim !== 'dead';
      if (boss.anim === 'orb') {                                        // 빛의 구체로 변하는 중
        const k = Math.min(1, boss.animT / cfg.deathCharge), body = Math.max(0, 1 - boss.animT / 1.6);
        boss.root.scale.setScalar(1.9 * Math.max(0.001, body)); boss.root.visible = body > 0.01;
        const pulse = 1 + Math.sin(boss.animT * (6 + k * 30)) * 0.12;
        boss.orb.position.set(p.x, p.y + 3.5, p.z); boss.orb.material.opacity = Math.min(1, 0.3 + k); boss.orb.scale.setScalar((2 + k * 9) * pulse);
        boss.parts.visible = true; const arr = boss.parts.geometry.attributes.position.array;
        boss.partSeed.forEach((s, i) => { const ph = (s.p + boss.animT * (0.6 + k)) % 1, rr = (1 - ph) * (14 - k * 6);
          arr[i * 3] = p.x + Math.cos(s.a) * Math.cos(s.e) * rr; arr[i * 3 + 1] = p.y + 3.5 + Math.sin(s.e) * rr; arr[i * 3 + 2] = p.z + Math.sin(s.a) * Math.cos(s.e) * rr; });
        boss.parts.geometry.attributes.position.needsUpdate = true;
      } else if (boss.anim === 'dead') {
        boss.root.visible = false; boss.orb.material.opacity = 0; boss.parts.visible = false;
      } else {
        boss.root.visible = true; boss.root.scale.setScalar(1.9); boss.orb.material.opacity = 0; boss.parts.visible = false;
        applyPose(boss, boss.anim, t, boss.animT, dt);
      }
    }

    for (let i = fxList.length - 1; i >= 0; i--) if (!fxList[i].u(dt)) { fxList[i].end(); fxList.splice(i, 1); }

    // DOM 타이머
    if (warnLeft > 0) { warnLeft -= dt; if (warnLeft <= 0) warn.style.display = 'none'; }
    if (blindLeft > 0) {
      blindLeft -= dt; const sp = icon.querySelector('[data-s]'); if (sp) sp.textContent = Math.ceil(Math.max(0, blindLeft)) + 's';
      if (blindLeft <= 0.5) blindOv.style.opacity = '0';
      if (blindLeft <= 0) icon.style.display = 'none';
    }
    if (flashT > 0) { flashT -= dt; flashOv.style.opacity = String(Math.max(0, Math.min(1, flashT / 1.6))); }
    if (toastT > 0) { toastT -= dt; if (toastT <= 0) toast.style.display = 'none'; }
  }

  return { update };
}
