// tribe_boss_client.mjs  (이 .txt 를 public/js/tribe_boss_client.mjs 로 이름만 바꿔서 쓰세요)
// 부족지(천막 마을) + 재단 + 족장 '태양의 후예, 우르카툼바' + 졸병 15마리 (렌더링/이펙트/체력바 담당)
//
// main.js 에서:  tribe = createTribeClient({ THREE, scene, camera, socket, T, getLocalPlayerPos: () => me });
//               렌더 루프 안에서  tribe.update(dt)
// 서버(server.js)가 부족지 근처 플레이어에게 'tribe'(상태) · 'tribefx'(이펙트) · 'tribedmg'(보스 체력을 깎은 %) 를 보내줘요.
// 실명(흰 화면)은 기존 상태이상(status-ui.js)이 처리해요.
// 보스 체력바(빨간색)는 이 전투에 참여한 사람(공격했거나 공격당한 사람)에게만 떠요.

import { TRIBE } from './tribe-ai.mjs';

export function createTribeClient(host) {
  const { THREE, scene, camera, socket, T } = host;
  if (!T || !T.camp) return null;   // 정글에 부족지 자리가 없으면 아무것도 안 만듦
  const gY = (x, z) => T.height(x, z);
  const cfg = { ...TRIBE, center: { x: T.camp.x, z: T.camp.z }, campRadius: T.camp.r, bossName: TRIBE.NAME, seatHeight: TRIBE.SEAT_H, deathCharge: TRIBE.DEATH_CHARGE };
  const BOSS_SCALE = 1.5, MINION_SCALE = 0.95;
  let camp = null, t = 0, state = null;
  const ents = new Map();         // 졸병 id -> entity
  let boss = null;
  const fxList = [];

  // ───────── 색 / 재료 / 공용 도구 ─────────
  const COL = {
    skin: 0xb98166, skinD: 0x9a6a52, fur: 0x4d3d3b, furD: 0x2c2224, furL: 0x6a5753, bone: 0xe4dac6, boneD: 0xbfb298,
    red: 0xa22a3b, redD: 0x7a1a28, grey: 0xdad3d8, greyD: 0x6c5e63, wood: 0x7b5336, woodD: 0x553a26, woodL: 0x9a6c44,
    stone: 0x77716f, stoneD: 0x4a4443, leather: 0x2e2224, hide: 0x8a6a4a, hideL: 0xa88660, dark: 0x120b0d, ember: 0xff9a30,
  };
  const M = (c, o = {}) => new THREE.MeshStandardMaterial({ color: c, flatShading: true, roughness: 0.92, metalness: 0, ...o });
  const ADD = (c, op = 1, map = null) => new THREE.MeshBasicMaterial({ color: c, map, transparent: true, opacity: op, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide });
  const mesh = (g, m, x = 0, y = 0, z = 0) => { const o = new THREE.Mesh(g, m); o.position.set(x, y, z); return o; };
  const rnd = (() => { let s = ((cfg.center.x * 73856093) ^ (cfg.center.z * 19349663) ^ 0x9e3779b9) >>> 0 || 1; return () => { s = (s ^ (s << 13)) >>> 0; s = (s ^ (s >>> 17)) >>> 0; s = (s ^ (s << 5)) >>> 0; return s / 4294967296; }; })();

  const canvasTex = (w, h, draw) => { const cv = document.createElement('canvas'); cv.width = w; cv.height = h; draw(cv.getContext('2d'), w, h); return new THREE.CanvasTexture(cv); };
  const glowTex = canvasTex(128, 128, (x) => {
    const g = x.createRadialGradient(64, 64, 0, 64, 64, 64);
    g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(0.35, 'rgba(255,240,180,0.7)'); g.addColorStop(1, 'rgba(255,200,80,0)');
    x.fillStyle = g; x.fillRect(0, 0, 128, 128);
  });
  const starTex = canvasTex(256, 256, (x) => {   // 4갈래 빛 번쩍임
    const draw = (rot) => {
      x.save(); x.translate(128, 128); x.rotate(rot); x.scale(1, 0.05);
      const g = x.createRadialGradient(0, 0, 0, 0, 0, 128);
      g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(0.3, 'rgba(255,244,200,0.75)'); g.addColorStop(1, 'rgba(255,220,120,0)');
      x.fillStyle = g; x.beginPath(); x.arc(0, 0, 128, 0, 6.2832); x.fill(); x.restore();
    };
    draw(0); draw(Math.PI / 2);
    const c = x.createRadialGradient(128, 128, 0, 128, 128, 54);
    c.addColorStop(0, 'rgba(255,255,255,1)'); c.addColorStop(0.5, 'rgba(255,240,180,0.45)'); c.addColorStop(1, 'rgba(255,220,120,0)');
    x.fillStyle = c; x.fillRect(0, 0, 256, 256);
  });
  const ringTex = canvasTex(256, 256, (x) => {   // 부드러운 고리
    const g = x.createRadialGradient(128, 128, 0, 128, 128, 128);
    g.addColorStop(0, 'rgba(255,255,255,0)'); g.addColorStop(0.68, 'rgba(255,255,255,0)'); g.addColorStop(0.86, 'rgba(255,255,255,1)'); g.addColorStop(0.93, 'rgba(255,255,255,0.45)'); g.addColorStop(1, 'rgba(255,255,255,0)');
    x.fillStyle = g; x.fillRect(0, 0, 256, 256);
  });
  const beamTex = canvasTex(64, 256, (x, w, h) => {   // 빛줄기 (가운데 밝고 가장자리 흐림, 위쪽은 하늘로 사라짐)
    const g = x.createLinearGradient(0, 0, w, 0);
    g.addColorStop(0, 'rgba(255,255,255,0)'); g.addColorStop(0.3, 'rgba(255,255,255,0.5)'); g.addColorStop(0.5, 'rgba(255,255,255,1)'); g.addColorStop(0.7, 'rgba(255,255,255,0.5)'); g.addColorStop(1, 'rgba(255,255,255,0)');
    x.fillStyle = g; x.fillRect(0, 0, w, h);
    x.globalCompositeOperation = 'destination-in';
    const v = x.createLinearGradient(0, 0, 0, h);
    v.addColorStop(0, 'rgba(0,0,0,0)'); v.addColorStop(0.22, 'rgba(0,0,0,1)'); v.addColorStop(1, 'rgba(0,0,0,1)');
    x.fillStyle = v; x.fillRect(0, 0, w, h);
  });
  const glow = (color = 0xffffff, size = 1, op = 1, map = glowTex) => {
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map, color, transparent: true, opacity: op, blending: THREE.AdditiveBlending, depthWrite: false }));
    s.scale.setScalar(size); return s;
  };
  const el = (css, html = '') => { const d = document.createElement('div'); d.style.cssText = 'position:fixed;pointer-events:none;' + css; d.innerHTML = html; document.body.appendChild(d); return d; };
  const lerpAng = (a, b, k) => { const d = ((b - a + Math.PI) % (Math.PI * 2) + Math.PI * 2) % (Math.PI * 2) - Math.PI; return a + d * k; };
  const shake = (p, s) => { if (host.cameraShake) host.cameraShake(p, s); };
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

  // ───────── 도형 합치기 (한 덩어리로 합쳐서 가볍게) ─────────
  const G = {
    box: new THREE.BoxGeometry(1, 1, 1), cone4: new THREE.ConeGeometry(1, 1, 4), cone5: new THREE.ConeGeometry(1, 1, 5),
    ico0: new THREE.IcosahedronGeometry(1, 0), ico1: new THREE.IcosahedronGeometry(1, 1), cyl8: new THREE.CylinderGeometry(1, 1, 1, 8),
  };
  const featherGeo = (() => {   // 깃털: 마름모 잎 모양을 얇게 입체로
    const sh = new THREE.Shape();
    sh.moveTo(0, 0); sh.lineTo(0.5, 0.22); sh.lineTo(0.58, 0.55); sh.lineTo(0.36, 0.84); sh.lineTo(0, 1); sh.lineTo(-0.36, 0.84); sh.lineTo(-0.58, 0.55); sh.lineTo(-0.5, 0.22); sh.closePath();
    const g = new THREE.ExtrudeGeometry(sh, { depth: 0.07, bevelEnabled: false }); g.translate(0, 0, -0.035); return g;
  })();
  const clothGeo = (() => {   // 늘어진 찢어진 천: 아래로 갈수록 뾰족
    const sh = new THREE.Shape();
    sh.moveTo(-0.5, 0); sh.lineTo(0.5, 0); sh.lineTo(0.42, -0.5); sh.lineTo(0.2, -0.38); sh.lineTo(0.05, -1); sh.lineTo(-0.15, -0.55); sh.lineTo(-0.5, -0.8); sh.closePath();
    const g = new THREE.ExtrudeGeometry(sh, { depth: 0.03, bevelEnabled: false }); g.translate(0, 0, -0.015); return g;
  })();

  class Builder {
    constructor() { this.pos = []; this.col = []; this.base = new THREE.Matrix4(); this.stack = []; this.m = new THREE.Matrix4(); this.q = new THREE.Quaternion(); this.e = new THREE.Euler(); this.v = new THREE.Vector3(); this.s = new THREE.Vector3(); this.c = new THREE.Color(); }
    push(x, y, z, rx = 0, ry = 0, rz = 0, sc = 1, order = 'XYZ') {
      this.stack.push(this.base.clone());
      this.e.set(rx, ry, rz, order); this.q.setFromEuler(this.e); this.v.set(x, y, z); this.s.set(sc, sc, sc);
      this.m.compose(this.v, this.q, this.s); this.base.multiply(this.m); return this;
    }
    pop() { this.base.copy(this.stack.pop()); return this; }
    _emit(geo, color) {
      const g = geo.index ? geo.toNonIndexed() : geo.clone();
      g.applyMatrix4(this.m);
      const p = g.attributes.position.array; this.c.set(color);
      for (let i = 0; i < p.length; i++) this.pos.push(p[i]);
      for (let i = 0; i < p.length / 3; i++) this.col.push(this.c.r, this.c.g, this.c.b);
      g.dispose();
    }
    add(geo, color, x = 0, y = 0, z = 0, sx = 1, sy = sx, sz = sx, rx = 0, ry = 0, rz = 0, order = 'XYZ') {
      this.e.set(rx, ry, rz, order); this.q.setFromEuler(this.e); this.v.set(x, y, z); this.s.set(sx, sy, sz);
      this.m.compose(this.v, this.q, this.s); this.m.premultiply(this.base); this._emit(geo, color); return this;
    }
    bar(p0, p1, r0, r1, color, seg = 5) {   // 두 점 사이를 잇는 굵기가 변하는 막대
      const a = new THREE.Vector3(p0[0], p0[1], p0[2]), b = new THREE.Vector3(p1[0], p1[1], p1[2]), d = b.clone().sub(a), len = d.length();
      if (len < 1e-4) return this;
      const geo = new THREE.CylinderGeometry(r1, r0, len, seg);
      this.q.setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize()); this.v.copy(a).add(b).multiplyScalar(0.5); this.s.set(1, 1, 1);
      this.m.compose(this.v, this.q, this.s); this.m.premultiply(this.base); this._emit(geo, color); geo.dispose(); return this;
    }
    build() {
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(this.pos), 3));
      g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(this.col), 3));
      g.computeVertexNormals();
      return new THREE.Mesh(g, new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 0.92, metalness: 0, side: THREE.DoubleSide }));
    }
  }

  // ───────── 부품: 해골 / 해골 가면 / 깃털 머리장식 / 털 ─────────
  function addSkull(b, x, y, z, s, ry = 0, rx = 0, color = COL.bone) {   // 원숭이 같은 해골 (송곳니 달림)
    b.push(x, y, z, rx, ry, 0, s);
    b.add(G.ico1, color, 0, 0, 0, 0.5, 0.45, 0.55);
    b.add(G.box, color, 0, -0.26, 0.34, 0.34, 0.24, 0.5);
    b.add(G.box, COL.boneD, 0, -0.5, 0.3, 0.28, 0.1, 0.42);
    b.add(G.ico0, color, 0, 0.12, 0.38, 0.4, 0.14, 0.2);   // 이마뼈
    for (const sx of [-1, 1]) {
      b.add(G.ico0, COL.dark, sx * 0.2, 0.04, 0.42, 0.14, 0.15, 0.1);
      b.add(G.cone4, color, sx * 0.13, -0.52, 0.52, 0.045, 0.3, 0.045, Math.PI, 0, 0);
      b.add(G.cone4, color, sx * 0.4, -0.04, 0.05, 0.1, 0.18, 0.1, 0, 0, sx * -1.2);   // 광대
    }
    b.add(G.cone4, COL.dark, 0, -0.14, 0.6, 0.05, 0.12, 0.03, Math.PI, 0, 0);
    return b.pop();
  }
  function addMask(b, k, color = COL.bone) {   // 사진처럼 네모난 해골 가면 + 가운데 붉은 줄
    const bone = color, shade = COL.boneD;
    b.add(G.box, bone, 0, 0, 0, 0.58 * k, 0.7 * k, 0.16 * k);
    b.add(G.box, bone, 0, 0.3 * k, 0.02 * k, 0.62 * k, 0.13 * k, 0.2 * k);                 // 이마 두둑
    b.add(G.box, shade, 0, 0.12 * k, 0.09 * k, 0.5 * k, 0.07 * k, 0.1 * k);                // 눈썹뼈
    for (const sx of [-1, 1]) {
      b.add(G.cyl8, COL.dark, sx * 0.15 * k, 0.04 * k, 0.085 * k, 0.12 * k, 0.04 * k, 0.12 * k, Math.PI / 2, 0, 0);   // 눈구멍
      b.add(G.box, shade, sx * 0.3 * k, -0.05 * k, 0.03 * k, 0.1 * k, 0.5 * k, 0.12 * k);   // 광대 옆판
    }
    b.add(G.cone4, COL.dark, 0, -0.14 * k, 0.09 * k, 0.07 * k, 0.16 * k, 0.04 * k, Math.PI, 0, 0);   // 코 구멍
    b.add(G.box, shade, 0, -0.36 * k, 0.06 * k, 0.4 * k, 0.16 * k, 0.12 * k);              // 턱
    for (let i = 0; i < 5; i++) b.add(G.box, bone, (i - 2) * 0.075 * k, -0.36 * k, 0.13 * k, 0.045 * k, 0.12 * k, 0.04 * k);   // 이빨
    b.add(G.box, COL.red, 0, 0.0, 0.092 * k, 0.07 * k, 0.74 * k, 0.03 * k);                // 붉은 줄
    b.add(G.box, COL.redD, 0.14 * k, -0.02 * k, 0.094 * k, 0.025 * k, 0.4 * k, 0.02 * k, 0, 0, 0.25);   // 얼룩
  }
  function addHeaddress(b, sc, big) {   // 깃털 부채 (흰·회색·붉은 깃털 여러 줄)
    const rows = big ? 4 : 2, per = big ? [9, 11, 11, 9] : [5, 7];
    for (let r = 0; r < rows; r++) {
      const n = per[r], tilt = 0.18 + r * 0.26, baseLen = (1.05 - r * 0.09) * sc, wd = (0.36 - r * 0.02) * sc;
      for (let i = 0; i < n; i++) {
        const k = n === 1 ? 0 : i / (n - 1) * 2 - 1, mid = Math.abs(k) < 0.12, ang = k * (big ? 1.5 : 1.25);
        const len = baseLen * (1 - Math.abs(k) * 0.32) * (mid ? 1.18 : 1) * (0.92 + rnd() * 0.16);
        const colr = mid ? COL.red : ((i + r) % 4 === 0 ? COL.redD : ((i + r) % 2 ? COL.grey : COL.greyD));
        b.add(featherGeo, colr, Math.sin(ang) * 0.06 * sc, 0.2 * sc, -0.08 * sc - r * 0.07 * sc, wd, len, 1, -tilt, 0, -ang, 'ZYX');
        b.add(G.box, COL.furD, Math.sin(ang) * 0.06 * sc, 0.2 * sc, -0.08 * sc - r * 0.07 * sc, 0.02 * sc, len * 0.92, 0.02 * sc, -tilt, 0, -ang, 'ZYX');   // 깃털 중심대
      }
    }
    for (const sx of [-1, 1]) for (let i = 0; i < (big ? 5 : 3); i++) {   // 옆으로 늘어진 짧은 깃털
      const a = 1.6 + i * 0.22;
      b.add(featherGeo, i % 2 ? COL.greyD : COL.fur, sx * 0.3 * sc, 0.1 * sc - i * 0.05 * sc, -0.05 * sc, 0.2 * sc, 0.55 * sc, 1, -0.3, 0, -sx * a, 'ZYX');
    }
  }
  function addFurRing(b, y, rx, rz, n, len, wd, tilt, cols, jitter = 0.3) {   // 뾰족한 털 다발 둘레
    for (let i = 0; i < n; i++) {
      const a = i / n * Math.PI * 2 + (rnd() - 0.5) * jitter, c = cols[i % cols.length], L = len * (0.8 + rnd() * 0.45);
      b.add(G.cone4, c, Math.sin(a) * rx, y - L * 0.3, Math.cos(a) * rz, wd, L, wd * 0.45, Math.PI + Math.cos(a) * tilt, 0, -Math.sin(a) * tilt, 'ZYX');
    }
  }
  function addWrap(b, y, r, h, color, x = 0, z = 0) { b.add(G.cyl8, color, x, y, z, r, h, r); }

  // ───────── 무기: 졸병 창 / 족장 해골 지팡이 (사진: 뿔 달린 해골 + 붉은 천 + 송곳니 장식) ─────────
  function buildSpear() {
    const g = new THREE.Group(), b = new Builder();
    b.bar([0, -0.9, 0], [0, 1.65, 0], 0.045, 0.036, COL.wood, 6);
    b.add(G.cone4, 0xc9c2c8, 0, 1.95, 0, 0.13, 0.62, 0.05);                   // 돌 창날
    b.add(G.cone4, 0xa59ea4, 0, 1.72, 0, 0.12, 0.2, 0.045, Math.PI, 0, 0);
    for (const y of [1.55, 1.45, 1.36]) addWrap(b, y, 0.062, 0.05, COL.hide);
    addWrap(b, 1.62, 0.065, 0.06, COL.red);
    for (let i = 0; i < 3; i++) b.add(clothGeo, COL.red, 0.05, 1.6, (i - 1) * 0.04, 0.08, 0.34 + i * 0.08, 1, 0, 0, (i - 1) * 0.15);
    b.add(featherGeo, COL.grey, 0.06, 1.5, 0, 0.1, 0.34, 1, 0, 0, -0.5);
    b.add(featherGeo, COL.greyD, -0.06, 1.5, 0, 0.1, 0.3, 1, 0, 0, 0.5);
    addWrap(b, -0.2, 0.06, 0.1, COL.leather);
    b.add(G.cone4, COL.wood, 0, -0.95, 0, 0.05, 0.14, 0.05, Math.PI, 0, 0);
    g.add(b.build()); return g;
  }
  function buildSkullStaff() {
    const g = new THREE.Group(), b = new Builder();
    // 구불구불한 나무 몸통 (조각들을 살짝씩 어긋나게 이어 붙임)
    const pts = [[0, -1.15, 0], [0.05, -0.2, 0.03], [-0.04, 0.6, -0.03], [0.06, 1.35, 0.02], [0, 2.0, 0], [0, 2.35, 0]];
    for (let i = 0; i < pts.length - 1; i++) {
      b.bar(pts[i], pts[i + 1], 0.09 - i * 0.008, 0.085 - i * 0.008, i % 2 ? COL.wood : COL.woodL, 6);
      b.add(G.ico0, COL.woodD, pts[i][0], pts[i][1], pts[i][2], 0.1, 0.07, 0.1);   // 옹이
    }
    b.add(G.cone4, COL.woodD, 0, -1.25, 0, 0.09, 0.28, 0.09, Math.PI, 0, 0);       // 뾰족한 끝
    for (let i = 0; i < 7; i++) {                                                  // 가시 + 뼈 송곳니
      const y = -0.7 + i * 0.5, a = i * 2.3;
      b.add(G.cone4, i % 2 ? COL.bone : COL.woodD, Math.sin(a) * 0.1, y, Math.cos(a) * 0.1, 0.035, 0.3, 0.035, Math.cos(a) * 1.25, 0, -Math.sin(a) * 1.25, 'ZYX');
    }
    for (const [y, c] of [[-0.55, 0xb8aea0], [-0.2, COL.red], [0.35, 0xb8aea0], [0.7, COL.red], [1.15, COL.red], [1.5, 0xb8aea0]]) { addWrap(b, y, 0.115, 0.17, c); b.add(G.cyl8, COL.furD, 0, y + 0.09, 0, 0.12, 0.012, 0.12); }
    for (const [y, x, h] of [[-0.2, 0.1, 1.0], [0.7, -0.1, 0.9], [1.15, 0.12, 1.2], [-0.55, -0.1, 0.5]]) {                 // 늘어진 붉은 천
      b.add(clothGeo, COL.red, x, y, 0.08, 0.2, h, 1, 0, 0.3, (x > 0 ? -1 : 1) * 0.08);
      b.add(clothGeo, COL.redD, -x * 0.7, y - 0.05, -0.08, 0.16, h * 0.75, 1, 0, -0.3, 0.05);
    }
    // 위쪽: 갈라진 나뭇가지 + 해골 + 뿔
    b.bar([0, 2.1, 0], [-0.55, 2.55, 0], 0.07, 0.04, COL.wood, 5); b.bar([0, 2.1, 0], [0.62, 2.62, 0], 0.07, 0.04, COL.wood, 5);
    b.bar([-0.1, 2.2, 0], [-0.78, 2.5, 0.0], 0.04, 0.02, COL.woodL, 4); b.bar([0.1, 2.25, 0], [0.82, 2.55, 0.0], 0.04, 0.02, COL.woodL, 4);
    addSkull(b, 0, 2.72, 0.04, 0.62, 0, -0.1);
    for (const sx of [-1, 1]) {   // 크게 굽은 뿔
      const hp = [[0.28, 2.74, 0], [0.55, 2.78, 0], [0.82, 2.95, 0], [1.02, 3.22, 0], [1.12, 3.52, 0]].map((p) => [p[0] * sx, p[1], p[2]]);
      for (let i = 0; i < hp.length - 1; i++) b.bar(hp[i], hp[i + 1], 0.12 - i * 0.026, 0.1 - i * 0.026, i % 2 ? COL.woodL : 0xa88a62, 5);
      b.add(G.cone4, 0xcdbd9a, hp[4][0], hp[4][1] + 0.12, 0, 0.05, 0.3, 0.05, 0, 0, -sx * 0.15);
      addWrap(b, 2.76, 0.14, 0.14, COL.red, sx * 0.32, 0);                     // 뿔 밑동의 붉은 천
      b.add(clothGeo, COL.red, sx * 0.34, 2.76, 0.12, 0.2, 0.55, 1, 0, 0, sx * 0.1);
    }
    for (const [x, y, len] of [[-0.62, 2.45, 0.55], [0.7, 2.5, 0.8], [-0.4, 2.2, 0.45], [0.46, 2.2, 0.5], [0.84, 2.4, 0.38]]) {   // 줄에 매단 송곳니
      b.bar([x, y, 0], [x, y - 0.18, 0], 0.012, 0.012, COL.hide, 3);
      b.add(G.cone4, COL.bone, x, y - 0.18 - len * 0.22, 0, 0.055, len * 0.5, 0.045, Math.PI, 0, 0);
      b.add(G.cone4, COL.boneD, x, y - 0.17, 0, 0.065, 0.1, 0.05, 0, 0, 0);
    }
    b.add(G.cone4, COL.bone, 0, 3.95, 0, 0.07, 0.4, 0.05);                         // 정수리 뼈 가시
    g.add(b.build());
    const eyes = [];
    for (const sx of [-1, 1]) { const e = glow(0xfff0a0, 0.28, 0.7); e.position.set(sx * 0.12, 2.76, 0.28); g.add(e); eyes.push(e); }
    const halo = glow(0xffe9a0, 0.01, 0, starTex); halo.position.set(0, 2.8, 0.25); g.add(halo); g.userData.halo = halo;
    g.userData.eyes = eyes;
    return g;
  }

  // ───────── 부족 전사 / 족장 몸 ─────────
  function buildTribal({ fat, boss }) {
    const root = new THREE.Group(), body = new THREE.Group(); root.add(body);
    const lw = fat ? 0.42 : 0.2, ll = fat ? 0.72 : 0.82, ty = fat ? 0.78 : 0.44;
    const skin = COL.skin, skinD = COL.skinD;

    const leg = (sx) => {
      const p = new THREE.Group(); p.position.set(sx * (fat ? 0.42 : 0.2), ll, 0);
      const b = new Builder();
      b.bar([0, 0, 0], [0, -ll * 0.52, 0.02], lw * 0.62, lw * 0.5, skin, 6);
      b.bar([0, -ll * 0.5, 0.02], [0, -ll + 0.12, 0], lw * 0.5, lw * 0.42, skinD, 6);
      b.add(G.cyl8, COL.leather, 0, -ll * 0.5, 0.02, lw * 0.62, 0.16, lw * 0.62);               // 무릎 가죽띠
      b.add(G.cyl8, COL.leather, 0, -ll + 0.2, 0, lw * 0.56, 0.24, lw * 0.56);                 // 발목 가죽 각반
      b.add(G.cyl8, COL.furD, 0, -ll + 0.34, 0, lw * 0.6, 0.06, lw * 0.6);
      b.add(G.box, skin, 0, -ll + 0.05, lw * 0.4, lw * 1.0, 0.13, lw * 1.9);                   // 발
      for (let i = -1; i <= 1; i++) b.add(G.cone4, COL.boneD, i * lw * 0.3, -ll + 0.05, lw * 1.4, lw * 0.14, lw * 0.3, lw * 0.14, Math.PI / 2, 0, 0);   // 발톱 같은 발가락
      if (fat) for (let i = 0; i < 6; i++) { const a = i / 6 * 6.28; b.add(G.cone4, COL.fur, Math.sin(a) * lw * 0.7, -ll * 0.1, Math.cos(a) * lw * 0.7, 0.09, 0.4, 0.05, Math.PI, 0, 0); }
      p.add(b.build()); body.add(p); return p;
    };
    const legL = leg(-1), legR = leg(1);

    const torso = new THREE.Group(); torso.position.y = ll; body.add(torso);
    {
      const b = new Builder();
      if (fat) {
        b.add(G.ico1, skin, 0, ty, 0.04, 0.8, 0.78, 0.74);                                       // 불룩한 배
        b.add(G.ico1, skinD, 0, ty - 0.05, 0.5, 0.55, 0.48, 0.34);                               // 배 앞면 살집
        b.add(G.ico0, skinD, 0, ty + 0.05, 0.78, 0.07, 0.06, 0.03);                              // 배꼽
        b.add(G.ico1, COL.fur, 0, ty + 0.62, -0.04, 1.35, 0.7, 1.1);                             // 어깨 털망토 덩어리
        b.add(G.ico1, COL.furD, 0, ty + 0.5, -0.45, 1.2, 0.8, 0.7);
        for (let r = 0; r < 4; r++) addFurRing(b, ty + 1.0 - r * 0.28, 0.85 + r * 0.2, 0.74 + r * 0.17, 26 + r * 4, 0.62 + r * 0.06, 0.16, 0.5, r % 2 ? [COL.fur, COL.furD, COL.furL] : [COL.furD, COL.fur, COL.furL], 0.25);   // 겹겹이 뾰족한 털
        for (let i = 0; i < 12; i++) { const a = Math.PI + (i / 11 - 0.5) * 2.4; b.add(G.cone4, i % 3 === 0 ? COL.redD : COL.furD, Math.sin(a) * 1.0, ty + 0.2 + (i % 3) * 0.15, Math.cos(a) * 0.9 - 0.2, 0.2, 0.9, 0.1, Math.PI * 0.5 + 0.3, a, 0); }   // 등 털 가시
        for (let i = 0; i < 5; i++) b.add(clothGeo, COL.red, (i - 2) * 0.22, ty + 0.55, 0.6 + (i % 2) * 0.05, 0.16, 0.55, 1, 0.2, 0, 0);   // 가슴 붉은 천 조각
      } else {
        b.add(G.box, skin, 0, ty, 0, 0.62, 0.7, 0.34);                                           // 가슴
        for (const sx of [-1, 1]) {
          b.add(G.ico0, skinD, sx * 0.17, ty + 0.2, 0.16, 0.17, 0.13, 0.1);                      // 가슴 근육
          for (let i = 0; i < 3; i++) b.add(G.box, skinD, sx * 0.09, ty - 0.02 - i * 0.14, 0.17, 0.12, 0.09, 0.05);   // 복근
          b.add(G.ico0, COL.fur, sx * 0.37, ty + 0.4, 0, 0.2, 0.14, 0.24);                       // 어깨 털
        }
        addFurRing(b, ty + 0.46, 0.34, 0.26, 12, 0.4, 0.1, 0.55, [COL.fur, COL.furD, COL.furL], 0.2);   // 털 목깃
        b.add(G.cone4, COL.red, 0, ty + 0.18, 0.2, 0.05, 0.3, 0.02, Math.PI, 0, 0);               // 가슴 붉은 줄
      }
      // 허리띠 + 털 치마 + 앞 해골/엄니 장식
      const sr = fat ? 0.88 : 0.36, nS = fat ? 26 : 12;
      b.add(G.cyl8, COL.leather, 0, 0.3, 0, sr * 0.92, 0.15, sr * 0.82);
      for (let i = 0; i < nS; i++) {
        const a = i / nS * 6.2832, red = fat ? i % 5 === 0 : i % 6 === 0;
        b.add(G.cone4, red ? COL.red : (i % 2 ? COL.fur : COL.furD), Math.sin(a) * sr, 0.1, Math.cos(a) * sr * 0.88, fat ? 0.24 : 0.12, fat ? 0.85 : 0.52, fat ? 0.12 : 0.07, Math.PI + Math.cos(a) * 0.28, 0, -Math.sin(a) * 0.28, 'ZYX');
      }
      for (let i = 0; i < (fat ? 8 : 5); i++) { const a = (i / ((fat ? 8 : 5) - 1) - 0.5) * 1.5; b.add(G.cone4, COL.bone, Math.sin(a) * sr * 1.0, 0.0, Math.cos(a) * sr * 0.92, fat ? 0.09 : 0.05, fat ? 0.42 : 0.24, 0.04, Math.PI + 0.2, a, 0); }   // 엄니 장식
      addSkull(b, 0, 0.3, sr * 0.84, fat ? 0.34 : 0.15, 0, 0.2, 0xcfc8c4);
      b.push(0, 0.3, sr * 0.84, 0.2, 0, 0, fat ? 0.34 : 0.15);
      b.add(G.cone4, COL.boneD, -0.5, 0.42, 0.1, 0.12, 0.6, 0.1, 0, 0, 0.55); b.add(G.cone4, COL.boneD, 0.5, 0.42, 0.1, 0.12, 0.6, 0.1, 0, 0, -0.55);   // 벨트 해골의 작은 뿔
      b.pop();
      if (fat) {                                                                                  // 송곳니 목걸이
        b.bar([-0.95, ty + 0.78, 0.6], [0, ty + 0.5, 0.95], 0.02, 0.02, COL.hide, 3); b.bar([0, ty + 0.5, 0.95], [0.95, ty + 0.78, 0.6], 0.02, 0.02, COL.hide, 3);
        for (let i = 0; i < 9; i++) {
          const k = i / 8 * 2 - 1, a = k * 1.15, fx = Math.sin(a) * 1.0, fz = Math.cos(a) * 0.82 + 0.1, L = 0.62 - Math.abs(k) * 0.28;
          b.add(G.cone4, COL.bone, fx * 0.98, ty + 0.65 - Math.abs(k) * 0.12 - L * 0.5 + 0.15, fz, 0.13, L, 0.1, Math.PI + 0.45, a, 0);
          b.add(G.ico0, COL.hide, fx * 0.98, ty + 0.72 - Math.abs(k) * 0.12, fz, 0.07, 0.07, 0.07);
        }
      }
      torso.add(b.build());
    }

    const arm = (sx) => {
      const p = new THREE.Group(), aw = fat ? 0.34 : 0.17, al = fat ? 0.95 : 0.62;
      p.position.set(sx * (fat ? 1.18 : 0.44), ty + (fat ? 0.74 : 0.34), 0);
      const b = new Builder();
      b.bar([0, 0, 0], [0, -al * 0.5, 0.03], aw * 0.62, aw * 0.5, skin, 6);
      b.bar([0, -al * 0.48, 0.03], [0, -al + 0.1, 0.02], aw * 0.5, aw * 0.42, skinD, 6);
      b.add(G.cyl8, COL.leather, 0, -al + 0.2, 0.02, aw * 0.62, fat ? 0.26 : 0.2, aw * 0.62);   // 손목 가죽 보호대
      b.add(G.cyl8, COL.furD, 0, -al + 0.33, 0.02, aw * 0.66, 0.05, aw * 0.66);
      b.add(G.cyl8, COL.leather, 0, -al * 0.35, 0.03, aw * 0.6, 0.1, aw * 0.6);                 // 팔뚝 띠
      if (fat) addFurRing(b, 0.1, 0.34, 0.34, 10, 0.5, 0.14, 0.5, [COL.fur, COL.furD], 0.2);
      p.add(b.build());
      const hand = new THREE.Group(); hand.position.y = -al; p.add(hand);
      const hb = new Builder(); hb.add(G.ico0, skin, 0, 0, 0, aw * 0.8, aw * 0.78, aw * 0.8);
      for (let i = 0; i < 4; i++) hb.add(G.box, skinD, (i - 1.5) * aw * 0.3, -aw * 0.15, aw * 0.5, aw * 0.26, aw * 0.3, aw * 0.3);   // 주먹 손가락
      hand.add(hb.build());
      torso.add(p); p.userData.hand = hand; return p;
    };
    const armL = arm(-1), armR = arm(1);

    const head = new THREE.Group(); head.position.y = ty + (fat ? 1.28 : 0.84); torso.add(head);
    {
      const hk = fat ? 1.3 : 1, b = new Builder();
      b.add(G.ico1, skin, 0, 0, 0, 0.3 * hk, 0.3 * hk, 0.3 * hk);
      b.add(G.ico1, COL.fur, 0, 0.05 * hk, -0.14 * hk, 0.36 * hk, 0.34 * hk, 0.3 * hk);                  // 뒷머리 털
      addFurRing(b, 0.0, 0.34 * hk, 0.32 * hk, fat ? 18 : 12, 0.34 * hk, 0.09 * hk, 0.9, [COL.furD, COL.fur, COL.furL], 0.3);   // 머리 둘레 털
      b.add(G.cyl8, COL.red, 0, 0.2 * hk, 0, 0.34 * hk, 0.06 * hk, 0.32 * hk);                          // 이마 붉은 띠
      for (let i = 0; i < 9; i++) { const a = (i / 8 - 0.5) * 2.7; b.add(G.ico0, COL.bone, Math.sin(a) * 0.34 * hk, 0.2 * hk, Math.cos(a) * 0.32 * hk, 0.035 * hk, 0.035 * hk, 0.035 * hk); }   // 뼈 구슬
      b.push(0, -0.01 * hk, 0.3 * hk, 0, 0, 0, hk); addMask(b, 1); b.pop();
      b.push(0, 0.2 * hk, -0.06 * hk, 0, 0, 0, 1); addHeaddress(b, boss ? 2.1 : 0.95, !!boss); b.pop();
      head.add(b.build());
    }

    const weapon = boss ? buildSkullStaff() : buildSpear();
    if (boss) weapon.scale.setScalar(0.82);
    armR.userData.hand.add(weapon);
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
      const casting = anim === 'cast' || anim === 'orb', ev = m.weapon.userData.eyes, halo = m.weapon.userData.halo;
      for (const e of ev) { const s = casting ? 0.9 + Math.sin(tt * 20) * 0.2 : 0.28; e.scale.setScalar(s); e.material.opacity = casting ? 1 : 0.6; }
      if (halo) { halo.scale.setScalar(casting ? 3.2 + Math.sin(tt * 16) * 0.5 : 0.01); halo.material.opacity = casting ? 0.9 : 0; halo.material.rotation = tt * 1.5; }
    }
  }

  // ───────── 부족지: 재단 + 천막 마을 + 모닥불 + 토템 + 뼈 울타리 ─────────
  const fires = [];   // 모닥불 불꽃 (매 프레임 깜박임)
  function addTent(b, x, y, z, yaw, sc, chief) {   // 원주민 천막 (가죽을 덧댄 원뿔형 + 꼭대기 기둥 + 붉은 띠 + 해골 장식)
    b.push(x, y, z, 0, yaw, 0, sc);
    const H = chief ? 6.6 : 5.4, R = chief ? 3.7 : 3.0;
    b.add(new THREE.CylinderGeometry(R * 0.62, R, H * 0.45, 9, 1), COL.hide, 0, H * 0.225 - 0.2, 0);
    b.add(new THREE.CylinderGeometry(R * 0.34, R * 0.62, H * 0.3, 9, 1), COL.hideL, 0, H * 0.45 + H * 0.15 - 0.25, 0);
    b.add(new THREE.CylinderGeometry(R * 0.04, R * 0.34, H * 0.3, 9, 1), COL.hide, 0, H * 0.75 + H * 0.15 - 0.3, 0);
    b.add(G.cyl8, COL.red, 0, H * 0.4, 0, R * 0.68, 0.34, R * 0.68);                    // 붉은 띠
    b.add(G.cyl8, COL.redD, 0, H * 0.4 + 0.3, 0, R * 0.64, 0.1, R * 0.64);
    for (let i = 0; i < 9; i++) {                                                          // 가죽 덧댐 무늬 / 줄
      const a = i / 9 * 6.28 + 0.3;
      b.bar([Math.sin(a) * R * 0.97, 0.1, Math.cos(a) * R * 0.97], [Math.sin(a) * R * 0.1, H * 0.92, Math.cos(a) * R * 0.1], 0.05, 0.03, COL.woodD, 4);
      if (i % 3 === 0) b.add(G.ico0, COL.furD, Math.sin(a + 0.35) * R * 0.62, H * 0.3, Math.cos(a + 0.35) * R * 0.62, 0.5, 0.4, 0.12, 0, a + 0.35, 0);
    }
    for (let i = 0; i < 9; i++) {                                                          // 꼭대기로 삐져나온 기둥들
      const a = i / 9 * 6.28, tilt = 0.28 + (i % 3) * 0.06;
      b.bar([Math.sin(a) * 0.1, H - 0.7, Math.cos(a) * 0.1], [Math.sin(a) * (0.1 + tilt * 2.2), H + 1.5 + (i % 2) * 0.4, Math.cos(a) * (0.1 + tilt * 2.2)], 0.07, 0.04, i % 2 ? COL.wood : COL.woodL, 5);
    }
    b.add(G.cone4, COL.red, 0, H + 0.5, 0, 0.3, 1.1, 0.04, Math.PI, 0.3, 0);
    for (let i = 0; i < 3; i++) b.add(featherGeo, i ? COL.grey : COL.red, (i - 1) * 0.15, H + 0.4, 0, 0.3, 1.0, 1, -0.2, 0, (i - 1) * 0.5, 'ZYX');
    // 입구 (+z 방향): 어두운 삼각 문 + 양옆 가죽 문짝
    const dw = R * 0.34, dh = H * 0.42;
    b.add(G.cone4, COL.dark, 0, dh * 0.5, R * 0.9 - 0.15, dw, dh, 0.05, 0, Math.PI / 4, 0);
    b.add(G.box, COL.hideL, -dw * 0.95, dh * 0.45, R * 0.9 - 0.05, 0.12, dh * 0.95, 0.5, 0, 0, 0.22);
    b.add(G.box, COL.hideL, dw * 0.95, dh * 0.45, R * 0.9 - 0.05, 0.12, dh * 0.95, 0.5, 0, 0, -0.22);
    addSkull(b, 0, dh + 0.55, R * 0.8, 0.5, 0, 0.1);                                      // 문 위 해골
    for (const sx of [-1, 1]) { b.bar([sx * (dw + 0.6), 0, R * 0.95], [sx * (dw + 0.6), 2.3, R * 0.95], 0.07, 0.06, COL.wood, 5); addSkull(b, sx * (dw + 0.6), 2.55, R * 0.95, 0.3, 0, 0, COL.boneD); }
    b.pop();
  }
  function addRack(b, x, y, z, yaw) {   // 가죽 말리는 나무틀
    b.push(x, y, z, 0, yaw, 0, 1);
    for (const sx of [-1, 1]) { b.bar([sx * 1.5, 0, -0.5], [sx * 1.1, 2.6, 0], 0.08, 0.07, COL.wood, 5); b.bar([sx * 1.5, 0, 0.5], [sx * 1.1, 2.6, 0], 0.08, 0.07, COL.wood, 5); }
    b.bar([-1.25, 2.5, 0], [1.25, 2.5, 0], 0.07, 0.07, COL.woodL, 5);
    b.add(G.box, COL.hideL, -0.5, 1.7, 0.04, 0.9, 1.5, 0.06, 0, 0, 0.04); b.add(G.box, COL.hide, 0.55, 1.75, -0.04, 0.8, 1.4, 0.06, 0, 0, -0.05);
    b.pop();
  }
  function addTotem(b, x, y, z, yaw, h) {   // 얼굴을 쌓은 토템 기둥
    b.push(x, y, z, 0, yaw, 0, 1);
    b.add(G.cyl8, COL.woodD, 0, h / 2, 0, 0.55, h, 0.55);
    for (let i = 0; i < 3; i++) {
      const yy = 1.3 + i * 1.5;
      b.add(G.box, i === 1 ? COL.redD : COL.woodL, 0, yy, 0.45, 0.95, 1.0, 0.35);
      b.add(G.box, COL.dark, -0.22, yy + 0.15, 0.64, 0.2, 0.18, 0.05); b.add(G.box, COL.dark, 0.22, yy + 0.15, 0.64, 0.2, 0.18, 0.05);
      b.add(G.cone4, COL.bone, 0, yy - 0.25, 0.66, 0.2, 0.28, 0.08, Math.PI, 0, 0);
    }
    for (const sx of [-1, 1]) for (let i = 0; i < 4; i++) b.add(featherGeo, i % 2 ? COL.red : COL.grey, sx * 0.55, h - 0.9 - i * 0.35, 0, 0.5, 1.5 - i * 0.25, 1, 0, 0, -sx * (1.0 + i * 0.12), 'ZYX');
    addSkull(b, 0, h + 0.35, 0.05, 0.7, 0, 0);
    b.add(G.cone4, COL.bone, 0, h + 1.2, 0, 0.14, 0.9, 0.1);
    b.pop();
  }
  function buildCamp() {
    const c = cfg, R = c.campRadius, g = new THREE.Group(); g.position.set(c.center.x, gY(c.center.x, c.center.z), c.center.z);
    const gy0 = g.position.y, rel = (x, z) => gY(c.center.x + x, c.center.z + z) - gy0;   // 비탈이면 물건들이 땅을 따라가요
    const B = new Builder();

    // 재단 3단 + 의자(왕좌)
    [[7.6, 0x6a6462], [6.2, 0x777170], [4.7, 0x827c7a]].forEach(([r, col], i) => B.add(new THREE.CylinderGeometry(r, r + 0.5, 0.8, 10), col, 0, 0.4 + i * 0.8, 0));
    for (let i = 0; i < 10; i++) { const a = i / 10 * 6.28; B.add(G.cone4, COL.bone, Math.sin(a) * 7.7, 0.85, Math.cos(a) * 7.7, 0.22, 1.4, 0.22, Math.sin(a) * 0.3, 0, Math.cos(a) * 0.3); }   // 재단 가장자리 뼈 가시
    const stone = 0x5d5755, dkStone = 0x3b3534;
    B.add(G.box, stone, 0, 2.7, 0, 2.6, 0.6, 2.3);
    B.add(G.box, dkStone, 0, 4.5, -1.15, 3, 3.6, 0.5);
    B.add(G.box, stone, 0, 6.5, -1.15, 2.2, 0.5, 0.5);
    for (const sx of [-1, 1]) {
      B.add(G.box, stone, sx * 1.55, 3.2, 0, 0.5, 0.7, 2);
      addSkull(B, sx * 1.55, 3.85, 0.85, 0.4, 0, 0);
      B.add(G.cone5, COL.bone, sx * 1.7, 6.2, -1.15, 0.28, 3, 0.28, 0, 0, -sx * 0.35);
      B.add(G.cone5, COL.boneD, sx * 2.2, 5.4, -1.15, 0.2, 2.2, 0.2, 0, 0, -sx * 0.7);
    }
    addSkull(B, 0, 6.9, -1.0, 0.75, 0, 0);
    B.add(G.box, COL.red, 0, 4.4, -0.85, 2.4, 3, 0.04);
    for (let i = 0; i < 5; i++) B.add(clothGeo, i % 2 ? COL.red : COL.redD, -1.2 + i * 0.6, 6.2, -0.8, 0.5, 1.4 + (i % 2) * 0.5, 1);
    // 큰 족장 천막 (왕좌 뒤)
    addTent(B, 0, rel(0, -R * 0.42), -R * 0.42, 0, 1.55, true);
    // 천막 마을: 고리 모양으로 (입구는 가운데를 향해요)
    const nT = 9, ringR = R * 0.64;
    for (let i = 0; i < nT; i++) {
      const a = (i + 0.5) / nT * 6.28 + (rnd() - 0.5) * 0.18, r = ringR * (0.92 + rnd() * 0.2), x = Math.sin(a) * r, z = Math.cos(a) * r;
      if (Math.abs(z + R * 0.42) < 9 && Math.abs(x) < 10) continue;   // 족장 천막 자리는 비워요
      addTent(B, x, rel(x, z) - 0.15, z, Math.atan2(-x, -z), 0.85 + rnd() * 0.45, false);
    }
    // 가죽틀 / 토템 / 뼈 울타리 / 입구 문
    for (let i = 0; i < 5; i++) { const a = (i / 5) * 6.28 + 0.6, r = R * 0.5, x = Math.sin(a) * r, z = Math.cos(a) * r; addRack(B, x, rel(x, z), z, a); }
    for (let i = 0; i < 4; i++) { const a = i / 4 * 6.28 + Math.PI / 4, r = R * 0.3, x = Math.sin(a) * r, z = Math.cos(a) * r; addTotem(B, x, rel(x, z), z, a + Math.PI, 7 + (i % 2) * 1.5); }
    const nF = 46, RF = R - 5;
    for (let i = 0; i < nF; i++) {
      const a = i / nF * 6.28, q = (a / (Math.PI / 2)) % 1;
      if (q < 0.07 || q > 0.93) continue;   // 동서남북 네 곳은 입구
      const x = Math.sin(a) * RF, z = Math.cos(a) * RF, y0 = rel(x, z), L = 2.8 + rnd() * 1.4;
      B.add(G.cone5, COL.bone, x, y0 + L * 0.46, z, 0.24, L, 0.24, Math.sin(a) * 0.1, 0, Math.cos(a) * 0.1);
      B.add(G.cone4, COL.boneD, x + Math.cos(a) * 0.5, y0 + 0.8, z - Math.sin(a) * 0.5, 0.14, 1.5, 0.14, 0, 0, 0.2);
      if (i % 3 === 0) addSkull(B, x, y0 + L + 0.15, z, 0.34, a + Math.PI, 0);
      if (i % 5 === 2) B.add(clothGeo, COL.red, x, y0 + L * 0.8, z, 0.34, 1.2, 1, 0, a, 0);
    }
    for (let k = 0; k < 4; k++) {   // 입구 문 (기둥 2개 + 가로대 + 해골 + 붉은 천)
      const a = k * Math.PI / 2, gx = Math.sin(a) * RF, gz = Math.cos(a) * RF, y0 = rel(gx, gz);
      B.push(gx, y0, gz, 0, a, 0, 1);
      for (const sx of [-1, 1]) { B.bar([sx * 3.4, 0, 0], [sx * 3.4, 6.6, 0], 0.35, 0.28, COL.woodD, 6); B.add(G.cone4, COL.bone, sx * 3.4, 7.2, 0, 0.3, 1.2, 0.3); addSkull(B, sx * 3.4, 5.4, 0.35, 0.5, 0, 0); B.add(clothGeo, COL.red, sx * 3.4, 6.2, 0.3, 0.7, 2.2, 1); }
      B.bar([-3.4, 6.1, 0], [3.4, 6.1, 0], 0.22, 0.22, COL.woodL, 6);
      addSkull(B, 0, 6.7, 0.1, 0.9, 0, 0);
      for (const sx of [-1, 1]) B.add(G.cone4, COL.bone, sx * 1.3, 6.5, 0.05, 0.18, 1.5, 0.12, 0, 0, -sx * 1.15);
      B.pop();
    }
    for (let i = 0; i < 60; i++) {   // 흩어진 뼈·해골
      const a = rnd() * 6.28, r = (0.2 + rnd() * 0.75) * R, x = Math.sin(a) * r, z = Math.cos(a) * r, y0 = rel(x, z);
      if (rnd() < 0.35) addSkull(B, x, y0 + 0.15, z, 0.22 + rnd() * 0.12, rnd() * 6.28, -0.3 + rnd() * 0.6, rnd() < 0.5 ? COL.bone : COL.boneD);
      else B.add(G.cone4, COL.boneD, x, y0 + 0.1, z, 0.08, 0.7 + rnd() * 0.5, 0.08, Math.PI / 2, rnd() * 6.28, 0);
    }
    g.add(B.build());

    // 모닥불 3개 (불꽃은 움직여요) + 솥
    const fireSpots = [[0.34, 0.55], [0.34, 2.65], [0.34, 4.7]];
    fireSpots.forEach(([fr, fa], idx) => {
      const x = Math.sin(fa) * R * fr * 1.1, z = Math.cos(fa) * R * fr * 1.1, y0 = rel(x, z), fb = new Builder();
      for (let i = 0; i < 9; i++) { const a = i / 9 * 6.28; fb.add(G.ico0, COL.stone, Math.sin(a) * 1.15, 0.2, Math.cos(a) * 1.15, 0.4, 0.3, 0.4, 0, a, 0); }
      for (let i = 0; i < 5; i++) { const a = i / 5 * 6.28; fb.bar([Math.sin(a) * 0.9, 0.1, Math.cos(a) * 0.9], [Math.sin(a + 3.14) * 0.2, 0.6, Math.cos(a + 3.14) * 0.2], 0.12, 0.1, i % 2 ? COL.woodD : COL.wood, 5); }
      if (idx === 0) {   // 솥
        fb.bar([-1.2, 0, -0.2], [-0.2, 1.7, 0], 0.07, 0.06, COL.wood, 5); fb.bar([1.2, 0, -0.2], [0.2, 1.7, 0], 0.07, 0.06, COL.wood, 5); fb.bar([-0.3, 1.7, 0], [0.3, 1.7, 0], 0.06, 0.06, COL.woodL, 5);
        fb.add(G.ico1, 0x2a2a2e, 0, 1.0, 0, 0.65, 0.5, 0.65);
      }
      const fg = new THREE.Group(); fg.position.set(x, y0, z); fg.add(fb.build());
      const f1 = glow(0xff7a20, 3.4, 0.85), f2 = glow(0xffd060, 1.9, 0.95), f3 = glow(0xff3a10, 5.5, 0.28);
      f1.position.y = 1.0; f2.position.y = 0.8; f3.position.y = 1.2; fg.add(f1, f2, f3);
      const sp = glow(0xffe8a0, 0.7, 0.9, starTex); sp.position.y = 1.6; fg.add(sp);
      fires.push({ f1, f2, f3, sp, ph: idx * 2.1 }); g.add(fg);
    });

    // 횃불 (재단 둘레)
    const flames = [];
    for (let i = 0; i < 4; i++) {
      const a = Math.PI / 4 + i * Math.PI / 2, x = Math.sin(a) * 8.4, z = Math.cos(a) * 8.4, ry0 = rel(x, z);
      const tb = new Builder(); tb.bar([0, 0, 0], [0, 2.8, 0], 0.14, 0.1, COL.wood, 6); tb.add(G.cone4, COL.woodD, 0, 3.0, 0, 0.26, 0.5, 0.26, Math.PI, 0, 0);
      const tg = new THREE.Group(); tg.position.set(x, ry0, z); tg.add(tb.build());
      const f = glow(0xff9a30, 2.6, 0.9); f.position.y = 3.4; tg.add(f); flames.push(f);
      const f2 = glow(0xfff0b0, 1.1, 0.9); f2.position.y = 3.25; tg.add(f2);
      g.add(tg);
    }
    g.userData.flames = flames; scene.add(g); return g;
  }

  // ───────── 상태 수신 ─────────
  function makeMinion(id) {
    const m = buildTribal({ fat: false, boss: false }); m.root.scale.setScalar(MINION_SCALE);
    m.id = id; m.tx = 0; m.tz = 0; m.ty = 0; m.tyaw = 0; m.anim = 'idle'; m.animT = 0; m.deadT = 0; m.init = false; m.atkN = -1; m.atkUntil = 0;
    scene.add(m.root); return m;
  }
  function makeBoss() {
    const m = buildTribal({ fat: true, boss: true }); m.root.scale.setScalar(BOSS_SCALE);
    m.tx = cfg.center.x; m.tz = cfg.center.z; m.ty = gY(m.tx, m.tz) + cfg.seatHeight; m.tyaw = 0; m.anim = 'sit'; m.animT = 0; m.init = false;
    m.label = (() => {
      const cv = document.createElement('canvas'); cv.width = 1024; cv.height = 160; const x = cv.getContext('2d');
      x.font = 'bold 84px sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.lineWidth = 14; x.strokeStyle = '#2a0a0a'; x.strokeText(cfg.bossName, 512, 80);
      const gr = x.createLinearGradient(0, 30, 0, 130); gr.addColorStop(0, '#fff3b0'); gr.addColorStop(1, '#f0a020'); x.fillStyle = gr; x.fillText(cfg.bossName, 512, 80);
      const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(cv), transparent: true, depthTest: false }));
      sp.scale.set(11, 1.72, 1); sp.renderOrder = 10; return sp;
    })();
    m.orb = glow(0xfff4c0, 0.01, 0); m.rays = glow(0xffffff, 0.01, 0, starTex); scene.add(m.orb); scene.add(m.rays); scene.add(m.label); scene.add(m.root);
    const N = 110, pos = new Float32Array(N * 3), seed = [];   // 폭발 직전 빨려드는 빛 입자
    for (let i = 0; i < N; i++) seed.push({ a: Math.random() * 6.28, e: Math.random() * 3.14 - 1.57, p: Math.random() });
    const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    m.parts = new THREE.Points(geo, new THREE.PointsMaterial({ map: glowTex, color: 0xfff0a8, size: 0.6, transparent: true, opacity: 0.95, blending: THREE.AdditiveBlending, depthWrite: false }));
    m.parts.frustumCulled = false; m.parts.visible = false; m.partSeed = seed; scene.add(m.parts);
    return m;
  }

  // 서버가 보내는 상태: { p: 단계, e: 전투중, i: 내가 참여자, b: [x, y, z, 방향, 체력, 최대체력, 동작], m: [[번호, x, z, 방향, mode(0 대기·1 이동·2 공격자세·3 쓰러짐), 체력, 공격횟수], ...] }
  function onState(s) {
    if (!s) {   // 멀어짐: 화면에서 지움
      state = null;
      if (boss) { boss.root.visible = false; boss.label.visible = false; boss.orb.material.opacity = 0; boss.rays.material.opacity = 0; boss.parts.visible = false; boss.init = false; }
      for (const m of ents.values()) scene.remove(m.root);
      ents.clear(); return;
    }
    state = { phase: s.p, engaged: !!s.e, mine: !!s.i };
    if (!boss) boss = makeBoss();
    const [bx, by, bz, bry, bhp, bmax, banim] = s.b;
    boss.tx = bx; boss.ty = by; boss.tz = bz; boss.tyaw = bry; boss.hp = bhp; boss.max = bmax;
    if (banim !== boss.anim) { boss.anim = banim; boss.animT = 0; }
    if (!boss.init) { boss.init = true; boss.root.position.set(bx, by, bz); boss.root.rotation.y = bry; }
    const seen = new Set();
    for (const [id, x, z, yaw, mode, hp, atkN] of s.m) {
      seen.add(id);
      let m = ents.get(id); if (!m) { m = makeMinion(id); ents.set(id, m); }
      m.tx = x; m.tz = z; m.tyaw = yaw;
      if (m.atkN !== atkN) { if (m.atkN !== -1) { m.anim = 'atk'; m.animT = 0; m.atkUntil = t + 0.6; } m.atkN = atkN; }
      if (mode === 3) { if (m.anim !== 'dead') { m.anim = 'dead'; m.animT = 0; m.deadT = 0; } }
      else if (!(m.anim === 'atk' && t < m.atkUntil)) { const a = mode === 1 ? 'walk' : 'idle'; if (m.anim !== a) { m.anim = a; m.animT = 0; } }
      if (!m.init) { m.init = true; m.ty = gY(x, z); m.root.position.set(x, m.ty, z); m.root.rotation.y = yaw; }
    }
    for (const [id, m] of ents) if (!seen.has(id)) { scene.remove(m.root); ents.delete(id); }
  }

  // ───────── UI (DOM): 빨간 보스 체력바 (전투 참여자에게만) ─────────
  let barShow = 0, barLag = 1, dmgRows = [], dmgMe = '';
  const bar = el('left:50%;top:70px;transform:translateX(-50%);width:min(560px,72vw);z-index:6;opacity:0;text-align:center;font-family:inherit;',
    `<div data-n style="color:#ffe9c8;font-size:20px;font-weight:700;letter-spacing:2px;text-shadow:0 2px 4px #000,0 0 8px #a02010;margin-bottom:4px"></div>
     <div style="position:relative;height:22px;border:2px solid #1c0e0a;border-radius:5px;background:#2b1410;box-shadow:0 2px 8px rgba(0,0,0,.7);overflow:hidden">
       <div data-lag style="position:absolute;left:0;top:0;bottom:0;width:100%;background:#e8a24a"></div>
       <div data-f style="position:absolute;left:0;top:0;bottom:0;width:100%;background:linear-gradient(#ee4a38,#a8160e)"></div>
       <div data-h style="position:absolute;inset:0;line-height:22px;font-size:13px;font-weight:700;color:#fff;text-shadow:0 1px 2px #000"></div>
     </div>
     <div data-note style="margin-top:3px;font-size:12px;font-weight:700;color:#ffe29a;text-shadow:0 1px 2px #000"></div>
     <div data-dmg style="margin-top:3px;text-align:right;font-size:12px;line-height:16px;font-weight:700;text-shadow:0 1px 2px #000,0 0 4px #000"></div>`);
  const barN = bar.querySelector('[data-n]'), barF = bar.querySelector('[data-f]'), barLagEl = bar.querySelector('[data-lag]'), barH = bar.querySelector('[data-h]'), barNote = bar.querySelector('[data-note]'), barDmg = bar.querySelector('[data-dmg]');
  barN.textContent = cfg.bossName;
  function renderDmg() {   // 체력바 오른쪽 아래: 닉네임 + 보스 체력을 몇 % 깎았는지 (7% 이상 = 금색 = 보상 대상)
    barDmg.textContent = '';
    for (const r of dmgRows.slice(0, 8)) {
      const pct = Array.isArray(r) ? Number(r[1]) : NaN;
      if (!Number.isFinite(pct)) continue;
      const row = document.createElement('div');
      row.style.color = pct >= 7 ? '#ffd86b' : '#b9b2a6';
      if (r[0] === dmgMe) row.style.textDecoration = 'underline';
      row.textContent = String(r[0]) + '  ' + pct.toFixed(1) + '%';
      barDmg.appendChild(row);
    }
  }
  function updateBar(dt) {
    const lp = host.getLocalPlayerPos && host.getLocalPlayerPos();
    const near = !!(lp && boss && Math.hypot(lp.x - boss.root.position.x, lp.z - boss.root.position.z) < 170);
    const want = !!(state && boss && state.mine && near && state.phase !== 'dead' && (state.phase !== 'dying' || boss.animT < 2.2));
    barShow += ((want ? 1 : 0) - barShow) * Math.min(1, dt * 8);
    bar.style.opacity = barShow > 0.02 ? String(Math.min(1, barShow)) : '0';
    if (!boss || !state) return;
    const max = boss.max || cfg.BOSS_HP, ratio = clamp(boss.hp / max, 0, 1);
    barF.style.width = (ratio * 100).toFixed(1) + '%';
    barLag += (ratio - barLag) * Math.min(1, dt * (barLag > ratio ? 1.6 : 12));   // 줄어든 만큼 주황색이 천천히 따라옴
    barLagEl.style.width = (clamp(barLag, 0, 1) * 100).toFixed(1) + '%';
    barH.textContent = Math.ceil(boss.hp) + ' / ' + max;
    const seated = state.phase === 'minions' || state.phase === 'drop' || state.phase === 'idle';
    barNote.textContent = seated ? '졸병들을 먼저 처치하면 족장이 내려와요!' : '';
  }
  socket.on('tribedmg', (d) => { dmgRows = d && Array.isArray(d.rows) ? d.rows : []; dmgMe = d && d.me ? d.me : ''; renderDmg(); });

  const warn = el('top:22%;left:50%;transform:translateX(-50%);display:none;z-index:60;font:bold 28px sans-serif;color:#fff2a0;text-shadow:0 0 10px #ff9a00,0 0 4px #000,0 2px 2px #000;text-align:center;', '⚠ 빛을 직시하지 마세요!<br><span style="font-size:20px;color:#fff">등을 돌려 피하세요</span>');
  const flashOv = el('inset:0;background:#fff;opacity:0;z-index:90;');
  const toast = el('top:90px;left:50%;transform:translateX(-50%);display:none;z-index:70;font:bold 22px sans-serif;color:#d9a8ff;text-shadow:0 0 6px #000,0 2px 2px #000;');
  let warnLeft = 0, flashT = 0, flashMax = 1, flashA = 1, toastT = 0;
  const flash = (sec, a = 1) => { flashT = sec; flashMax = sec; flashA = a; flashOv.style.opacity = String(a); };

  // ───────── 이펙트 ─────────
  const push = (o) => fxList.push(o);
  const FLAT = (map, color, op = 1) => new THREE.MeshBasicMaterial({ map, color, transparent: true, opacity: op, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 });
  const disc = (r, color, op) => { const m = mesh(new THREE.CircleGeometry(r, 36), new THREE.MeshBasicMaterial({ color, transparent: true, opacity: op, depthWrite: false, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 })); m.rotation.x = -Math.PI / 2; return m; };
  const ring = (r0, r1, color, op) => { const m = mesh(new THREE.RingGeometry(r0, r1, 48), new THREE.MeshBasicMaterial({ color, transparent: true, opacity: op, depthWrite: false, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 })); m.rotation.x = -Math.PI / 2; return m; };
  const wave = (color, op = 1) => { const m = mesh(new THREE.PlaneGeometry(2, 2), FLAT(ringTex, color, op)); m.rotation.x = -Math.PI / 2; return m; };   // 부드러운 충격파 고리 (반지름 1)
  const beam = (w, h, color, op) => {   // 십자로 교차한 빛줄기 판
    const g = new THREE.Group();
    for (let i = 0; i < 3; i++) { const p = mesh(new THREE.PlaneGeometry(w, h), ADD(color, op, beamTex)); p.rotation.y = i * Math.PI / 3; p.position.y = h / 2; g.add(p); }
    return g;
  };
  const setOp = (g, op) => g.children.forEach((c) => { c.material.opacity = op; });
  function burst({ x, y, z, n = 30, speed = 6, up = 4, life = 0.8, size = 0.5, color = 0xffe08a, grav = 9, flat = false, tex = glowTex }) {   // 튀어오르는 빛 알갱이
    const pos = new Float32Array(n * 3), vel = [];
    for (let i = 0; i < n; i++) {
      const a = Math.random() * 6.28, s = speed * (0.35 + Math.random() * 0.8);
      vel.push([Math.sin(a) * s, flat ? Math.random() * 1.5 : up * (0.4 + Math.random()), Math.cos(a) * s]);
      pos[i * 3] = x; pos[i * 3 + 1] = y; pos[i * 3 + 2] = z;
    }
    const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    const mat = new THREE.PointsMaterial({ map: tex, color, size, transparent: true, opacity: 1, blending: THREE.AdditiveBlending, depthWrite: false });
    const pts = new THREE.Points(geo, mat); pts.frustumCulled = false; scene.add(pts); let a = 0;
    push({ u(dt) { a += dt; const arr = geo.attributes.position.array;
      for (let i = 0; i < n; i++) { const v = vel[i]; v[1] -= grav * dt; arr[i * 3] += v[0] * dt; arr[i * 3 + 1] += v[1] * dt; arr[i * 3 + 2] += v[2] * dt; }
      geo.attributes.position.needsUpdate = true; mat.opacity = Math.max(0, 1 - (a / life) * (a / life)); return a < life; }, end() { scene.remove(pts); geo.dispose(); mat.dispose(); } });
  }
  function debris(x, y, z, n, speed, life = 1.3) {   // 튀어오르는 바위 조각
    const g = new THREE.Group(), items = [];
    for (let i = 0; i < n; i++) {
      const m = mesh(new THREE.IcosahedronGeometry(0.2 + Math.random() * 0.35, 0), M(i % 2 ? COL.stone : COL.stoneD), x, y, z), a = Math.random() * 6.28, s = speed * (0.4 + Math.random() * 0.7);
      items.push({ m, v: [Math.sin(a) * s, 4 + Math.random() * 6, Math.cos(a) * s], r: [Math.random() * 8, Math.random() * 8] }); g.add(m);
    }
    scene.add(g); let a = 0;
    push({ u(dt) { a += dt; for (const it of items) { it.v[1] -= 22 * dt; it.m.position.x += it.v[0] * dt; it.m.position.y += it.v[1] * dt; it.m.position.z += it.v[2] * dt; it.m.rotation.x += it.r[0] * dt; it.m.rotation.y += it.r[1] * dt; it.m.scale.setScalar(Math.max(0.01, 1 - Math.max(0, a - life * 0.6) / (life * 0.4))); }
      return a < life; }, end() { scene.remove(g); g.children.forEach((c) => { c.geometry.dispose(); c.material.dispose(); }); } });
  }

  function fxPillarWarn({ x, z, r, dur }) {                      // 빨간 히트박스 (오크 스타일)
    const g = new THREE.Group(), y = gY(x, z) + 0.12; g.position.set(x, y, z);
    const fill = disc(r, 0xff2020, 0.35), edge = ring(r * 0.93, r, 0xff3030, 0.95); g.add(fill, edge); scene.add(g);
    let a = 0; push({ u(dt) { a += dt; const k = Math.min(1, a / dur); fill.scale.setScalar(0.2 + 0.8 * k); fill.material.opacity = 0.25 + 0.25 * Math.sin(a * 30); return a < dur + 0.05; }, end() { scene.remove(g); } });
  }
  function fxPillar({ x, z, r }) {                               // 하늘에서 순식간에 내리꽂히는 빛 기둥 + 충격파 + 불꽃
    const gy = gY(x, z), g = new THREE.Group(); g.position.set(x, gy, z);
    const outer = beam(r * 3.0, 90, 0xffd870, 0.75), mid = beam(r * 1.8, 90, 0xfff2b8, 0.9), core = beam(r * 0.8, 90, 0xffffff, 1);
    const base = glow(0xfff0b0, r * 5, 1); base.position.y = 0.7;
    const star = glow(0xffffff, r * 6, 1, starTex); star.position.y = 1.2;
    const w1 = wave(0xffe9a0, 0.95), w2 = wave(0xffffff, 0.8), flr = mesh(new THREE.PlaneGeometry(2, 2), FLAT(glowTex, 0xfff0b0, 0.9)); flr.rotation.x = -Math.PI / 2;
    w1.position.y = w2.position.y = flr.position.y = 0.16;
    g.add(outer, mid, core, base, star, w1, w2, flr); scene.add(g);
    burst({ x, y: gy + 0.4, z, n: 46, speed: 5, up: 11, life: 0.75, size: 0.55, color: 0xfff0b0, grav: 16 });
    burst({ x, y: gy + 0.3, z, n: 26, speed: 9, up: 2, life: 0.45, size: 0.8, color: 0xffd060, flat: true, grav: 0 });
    let a = 0; const L = 0.62, beams = [outer, mid, core];
    push({ u(dt) { a += dt; const k = a / L, drop = Math.max(0, 1 - a / 0.07), fade = Math.max(0, 1 - Math.max(0, (k - 0.25) / 0.75));
      const sc = a < 0.07 ? 0.5 + a / 0.07 * 0.5 : 1 - Math.max(0, (k - 0.3) / 0.7) * 0.85;
      beams.forEach((b) => { b.position.y = drop * 70; b.scale.set(Math.max(0.05, sc), 1, Math.max(0.05, sc)); b.rotation.y = a * 2; });
      setOp(outer, 0.75 * fade); setOp(mid, 0.9 * fade); setOp(core, fade);
      base.material.opacity = Math.max(0, 1 - k * k); base.scale.setScalar(r * (5 + k * 4));
      star.material.opacity = Math.max(0, 1 - k * 1.6); star.scale.setScalar(r * (6 + k * 6)); star.material.rotation = a * 3;
      w1.scale.setScalar(Math.max(0.1, r * (0.6 + k * 3.4))); w1.material.opacity = 0.95 * (1 - k);
      w2.scale.setScalar(Math.max(0.1, r * (0.3 + k * 2.2))); w2.material.opacity = Math.max(0, 0.8 * (1 - k * 1.2));
      flr.scale.setScalar(r * 2.4); flr.material.opacity = 0.9 * Math.max(0, 1 - k * 2.2);
      return a < L; }, end() { scene.remove(g); } });
    const lp = host.getLocalPlayerPos && host.getLocalPlayerPos();
    if (lp && Math.hypot(lp.x - x, lp.z - z) < 30) shake(0.3, 0.25);
  }
  function fxNovaCharge({ dur }) {                               // 전방위 빛 모으기: 빛 알갱이가 빨려들며 구체가 커져요
    if (!boss) return;
    const grp = new THREE.Group(), s = glow(0xfff2b0, 1, 0.9), st = glow(0xffffff, 1, 0.9, starTex); grp.add(s, st);
    const N = 70, pos = new Float32Array(N * 3), seed = [];
    for (let i = 0; i < N; i++) seed.push({ a: Math.random() * 6.28, e: Math.random() * 3.14 - 1.57, p: Math.random() });
    const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    const pts = new THREE.Points(geo, new THREE.PointsMaterial({ map: glowTex, color: 0xfff0a8, size: 0.7, transparent: true, opacity: 0.95, blending: THREE.AdditiveBlending, depthWrite: false })); pts.frustumCulled = false;
    scene.add(grp); scene.add(pts); let a = 0;
    warnLeft = dur + 0.3; warn.style.display = 'block';
    push({ u(dt) { a += dt; const k = Math.min(1, a / dur), p = boss.root.position, cy = p.y + 6.2;
      grp.position.set(p.x, cy, p.z); s.scale.setScalar(2 + k * 13 + Math.sin(a * 40) * 0.8); s.material.opacity = 0.4 + k * 0.6;
      st.scale.setScalar(5 + k * 22); st.material.rotation = a * 4; st.material.opacity = 0.3 + k * 0.7;
      const arr = geo.attributes.position.array;
      seed.forEach((q, i) => { const ph = (q.p + a * 1.4) % 1, rr = (1 - ph) * 15 + 1; arr[i * 3] = p.x + Math.cos(q.a) * Math.cos(q.e) * rr; arr[i * 3 + 1] = cy + Math.sin(q.e) * rr; arr[i * 3 + 2] = p.z + Math.sin(q.a) * Math.cos(q.e) * rr; });
      geo.attributes.position.needsUpdate = true; return a < dur; }, end() { scene.remove(grp); scene.remove(pts); geo.dispose(); } });
  }
  function fxNova({ x, y, z, range }) {                          // 전방위 빛: 구체 + 빛살 + 충격파 고리
    const g = new THREE.Group(); g.position.set(x, y + 5, z);
    const sph = mesh(new THREE.SphereGeometry(1, 28, 16), ADD(0xfff2b8, 0.6)), sph2 = mesh(new THREE.SphereGeometry(1, 20, 12), ADD(0xffffff, 0.8)), core = glow(0xffffff, 12, 1), star = glow(0xffffff, 30, 1, starTex);
    g.add(sph, sph2, core, star);
    const rays = [], N = 56;
    for (let i = 0; i < N; i++) {
      const r = mesh(new THREE.ConeGeometry(0.5, 1, 4), ADD(i % 3 === 0 ? 0xffffff : (i % 2 ? 0xfff0b8 : 0xffd060), 0.95)); r.rotation.x = Math.PI / 2; r.position.z = 0.5;
      const h = new THREE.Group(); h.rotation.y = i / N * Math.PI * 2 + (rnd() - 0.5) * 0.05; h.rotation.x = (rnd() - 0.5) * 0.7; h.add(r); g.add(h); rays.push({ r, len: 0.7 + rnd() * 0.5 });
    }
    const wv = [wave(0xfff2b8, 0.9), wave(0xffffff, 0.8)]; wv.forEach((w) => { w.position.y = -4.8; g.add(w); });
    const wvV = wave(0xfff6d0, 0.6); wvV.rotation.x = 0; g.add(wvV);   // 세로 충격파
    scene.add(g); let a = 0; const L = 1.25;
    burst({ x, y: y + 5, z, n: 60, speed: 22, up: 0, life: 1.0, size: 1.0, color: 0xfff0b0, grav: 0, flat: true });
    push({ u(dt) { a += dt; const k = Math.min(1, a / L), e = 1 - (1 - k) * (1 - k);
      sph.scale.setScalar(2 + e * range); sph.material.opacity = 0.6 * (1 - k); sph2.scale.setScalar(2 + e * range * 0.45); sph2.material.opacity = Math.max(0, 0.8 * (1 - k * 1.3));
      core.scale.setScalar(12 + e * 30); core.material.opacity = Math.max(0, 1 - k * 1.2); star.scale.setScalar(30 + e * 60); star.material.opacity = Math.max(0, 1 - k * 1.5); star.material.rotation = a * 2;
      for (const q of rays) { q.r.scale.set(1 - k * 0.7, e * range * q.len, 1 - k * 0.7); q.r.position.z = e * range * q.len / 2; q.r.material.opacity = 0.95 * (1 - k * k); }
      wv[0].scale.setScalar(Math.max(0.1, e * range)); wv[0].material.opacity = 0.9 * (1 - k); wv[1].scale.setScalar(Math.max(0.1, e * range * 0.7)); wv[1].material.opacity = Math.max(0, 0.8 * (1 - k * 1.2));
      wvV.scale.setScalar(Math.max(0.1, e * range * 0.9)); wvV.material.opacity = 0.6 * (1 - k);
      return a < L; }, end() { scene.remove(g); } });
    shake(0.6, 0.4);
    const lp = host.getLocalPlayerPos && host.getLocalPlayerPos();   // 가까이 있으면 화면이 번쩍해요 (실제 실명은 정면에서 맞은 사람만 — 상태이상이 처리)
    if (lp && Math.hypot(lp.x - x, lp.z - z) < range) flash(0.5, 0.35);
  }
  function fxLand({ x, y, z, r }) {                              // 착지 충격파: 고리 + 먼지 + 바위 조각
    const g = new THREE.Group(); g.position.set(x, y + 0.2, z);
    const w1 = wave(0xffe9a8, 0.95), w2 = wave(0xffffff, 0.8), rg = ring(0.88, 1, 0xffe9a8, 0.9), dust = glow(0xc9b79a, 6, 0.7), st = glow(0xfff2c0, 8, 0.9, starTex); dust.position.y = 1; st.position.y = 1.5;
    g.add(w1, w2, rg, dust, st); scene.add(g); let a = 0; const L = 0.8;
    burst({ x, y: y + 0.5, z, n: 40, speed: 12, up: 3, life: 0.9, size: 1.4, color: 0xc9b79a, flat: true, grav: -1 });
    burst({ x, y: y + 0.5, z, n: 30, speed: 6, up: 9, life: 0.8, size: 0.6, color: 0xfff0b0, grav: 14 });
    debris(x, y + 0.5, z, 16, 11);
    push({ u(dt) { a += dt; const k = a / L, e = 1 - (1 - k) * (1 - k);
      w1.scale.setScalar(Math.max(0.1, e * r)); w1.material.opacity = 0.95 * (1 - k); w2.scale.setScalar(Math.max(0.1, e * r * 0.7)); w2.material.opacity = Math.max(0, 0.8 * (1 - k * 1.2));
      rg.scale.setScalar(Math.max(0.1, e * r)); rg.material.opacity = 0.9 * (1 - k);
      dust.scale.setScalar(6 + e * 18); dust.material.opacity = 0.7 * (1 - k); st.scale.setScalar(8 + e * 14); st.material.opacity = Math.max(0, 0.9 - k * 2); st.material.rotation = a * 2; return a < L; }, end() { scene.remove(g); } });
    shake(1, 0.5);
  }
  function fxExplode({ x, y, z, range }) {                       // 최후의 빛 폭발
    const g = new THREE.Group(); g.position.set(x, y + 3, z);
    const sph = mesh(new THREE.SphereGeometry(1, 28, 16), ADD(0xffffff, 1)), sph2 = mesh(new THREE.SphereGeometry(1, 20, 12), ADD(0xffd860, 0.7)), core = glow(0xffffff, 10, 1), star = glow(0xffffff, 40, 1, starTex);
    const wv = wave(0xfff2b8, 0.9); wv.position.y = -2.8; const wv2 = wave(0xffffff, 0.7); wv2.rotation.x = 0;
    g.add(sph, sph2, core, star, wv, wv2); scene.add(g); let a = 0; const L = 2.0;
    burst({ x, y: y + 3, z, n: 90, speed: 30, up: 0, life: 1.6, size: 1.4, color: 0xfff0b0, grav: 0, flat: true });
    burst({ x, y: y + 3, z, n: 70, speed: 10, up: 22, life: 1.8, size: 1.0, color: 0xffd860, grav: 9 });
    push({ u(dt) { a += dt; const k = Math.min(1, a / L), e = 1 - (1 - k) * (1 - k) * (1 - k);
      sph.scale.setScalar(1 + e * range); sph2.scale.setScalar(1 + e * range * 0.7); sph.material.opacity = 1 - k; sph2.material.opacity = 0.7 * (1 - k);
      core.scale.setScalar(10 + e * 90); core.material.opacity = 1 - k; star.scale.setScalar(40 + e * 140); star.material.opacity = Math.max(0, 1 - k * 1.2); star.material.rotation = a;
      wv.scale.setScalar(Math.max(0.1, e * range)); wv.material.opacity = 0.9 * (1 - k); wv2.scale.setScalar(Math.max(0.1, e * range * 0.9)); wv2.material.opacity = 0.7 * (1 - k);
      return a < L; }, end() { scene.remove(g); } });
    flash(2.2, 1); shake(1.6, 1.2);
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
      case 'reset': if (boss) boss.init = false; dmgRows = []; renderDmg(); break;
    }
  }

  // ───────── 소켓 ─────────
  camp = buildCamp();
  socket.on('tribe', onState);
  socket.on('tribefx', onFx);

  // ───────── 매 프레임 ─────────
  function update(dt) {
    dt = Math.min(dt, 0.1); t += dt;

    const fk = 1 - Math.exp(-12 * dt);
    for (const f of camp.userData.flames) f.material.opacity = 0.75 + Math.sin(t * 13 + f.position.x) * 0.2;
    for (const f of fires) {   // 모닥불 일렁임
      const q = t * 9 + f.ph;
      f.f1.scale.setScalar(3.2 + Math.sin(q) * 0.5 + Math.sin(q * 2.3) * 0.3); f.f1.material.opacity = 0.75 + Math.sin(q * 1.7) * 0.15;
      f.f2.scale.setScalar(1.8 + Math.sin(q * 1.3 + 1) * 0.3); f.f2.position.y = 0.8 + Math.sin(q * 1.9) * 0.12;
      f.f3.material.opacity = 0.24 + Math.sin(q * 0.8) * 0.06; f.sp.material.rotation = t * 0.8; f.sp.material.opacity = 0.5 + Math.sin(q * 2.1) * 0.4;
    }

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

    if (boss && state) {
      boss.animT += dt;
      const p = boss.root.position, jumping = boss.anim === 'jump';
      if (jumping) { p.set(boss.tx, boss.ty, boss.tz); } else { p.x += (boss.tx - p.x) * fk; p.z += (boss.tz - p.z) * fk; p.y += (boss.ty - p.y) * fk; }
      boss.root.rotation.y = lerpAng(boss.root.rotation.y, boss.tyaw, fk);
      boss.label.position.set(p.x, p.y + 8.2, p.z); boss.label.visible = boss.anim !== 'orb' && boss.anim !== 'dead';
      if (boss.anim === 'orb') {                                        // 빛의 구체로 변하는 중
        const k = Math.min(1, boss.animT / cfg.deathCharge), body = Math.max(0, 1 - boss.animT / 1.6);
        boss.root.scale.setScalar(BOSS_SCALE * Math.max(0.001, body)); boss.root.visible = body > 0.01;
        const pulse = 1 + Math.sin(boss.animT * (6 + k * 30)) * 0.12;
        boss.orb.position.set(p.x, p.y + 3.5, p.z); boss.orb.material.opacity = Math.min(1, 0.3 + k); boss.orb.scale.setScalar((2 + k * 9) * pulse);
        boss.rays.position.copy(boss.orb.position); boss.rays.material.opacity = Math.min(1, 0.2 + k); boss.rays.scale.setScalar((6 + k * 26) * pulse); boss.rays.material.rotation = boss.animT * (1 + k * 4);
        boss.parts.visible = true; const arr = boss.parts.geometry.attributes.position.array;
        boss.partSeed.forEach((s, i) => { const ph = (s.p + boss.animT * (0.6 + k)) % 1, rr = (1 - ph) * (14 - k * 6);
          arr[i * 3] = p.x + Math.cos(s.a) * Math.cos(s.e) * rr; arr[i * 3 + 1] = p.y + 3.5 + Math.sin(s.e) * rr; arr[i * 3 + 2] = p.z + Math.sin(s.a) * Math.cos(s.e) * rr; });
        boss.parts.geometry.attributes.position.needsUpdate = true;
      } else if (boss.anim === 'dead') {
        boss.root.visible = false; boss.orb.material.opacity = 0; boss.rays.material.opacity = 0; boss.parts.visible = false;
      } else {
        boss.root.visible = true; boss.root.scale.setScalar(BOSS_SCALE); boss.orb.material.opacity = 0; boss.rays.material.opacity = 0; boss.parts.visible = false;
        applyPose(boss, boss.anim, t, boss.animT, dt);
      }
    }
    updateBar(dt);

    for (let i = fxList.length - 1; i >= 0; i--) if (!fxList[i].u(dt)) { fxList[i].end(); fxList.splice(i, 1); }

    // DOM 타이머
    if (warnLeft > 0) { warnLeft -= dt; if (warnLeft <= 0) warn.style.display = 'none'; }
    if (flashT > 0) { flashT -= dt; flashOv.style.opacity = String(Math.max(0, Math.min(1, flashT / (flashMax * 0.75))) * flashA); }
    if (toastT > 0) { toastT -= dt; if (toastT <= 0) toast.style.display = 'none'; }
  }

  return { update };
}
