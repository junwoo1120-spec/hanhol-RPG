// 청새치(화면): 몸 전체를 한 덩어리로 만들고 셰이더로 꼬리까지 물결치듯 헤엄쳐요
import * as THREE from 'three';

function buildGeometry() {
  const pos = [], col = [];
  const C = (h) => new THREE.Color(h);
  const navy = C(0x0a1f8f), blue = C(0x1f63e6), glow = C(0x66c8ff), silver = C(0xdfe6f5), dark = C(0x05103f);
  const tri = (a, b, c, ca, cb = ca, cc = ca) => { pos.push(...a, ...b, ...c); for (const k of [ca, cb, cc]) col.push(k.r, k.g, k.b); };
  // 몸통: [z, 반높이, 반폭]  (+z 가 머리)
  const S = [[-2.3, .08, .05], [-1.8, .16, .09], [-1.1, .3, .18], [-.4, .44, .27], [.3, .52, .32], [.9, .48, .3], [1.4, .34, .22], [1.8, .18, .13]];
  const N = 14;
  const pt = (i, j) => { const a = j / N * Math.PI * 2, [z, h, w] = S[i]; return [Math.sin(a) * w, Math.cos(a) * h, z]; };
  const skin = (i, j) => {
    const up = Math.cos(j / N * Math.PI * 2);
    if (up < -0.25) return silver;
    const base = up > 0.6 ? navy : blue;
    return i % 2 === 0 && up < 0.7 ? glow : base;   // 밝은 세로 줄무늬
  };
  for (let i = 0; i < S.length - 1; i++) for (let j = 0; j < N; j++) {
    const a = pt(i, j), b = pt(i + 1, j), c = pt(i + 1, j + 1), d = pt(i, j + 1);
    tri(a, b, c, skin(i, j), skin(i + 1, j), skin(i + 1, j + 1)); tri(a, c, d, skin(i, j), skin(i + 1, j + 1), skin(i, j + 1));
  }
  // 긴 부리 + 벌린 아래턱
  const cone = (y, z, len, r, c1, c2) => { for (let k = 0; k < 6; k++) { const a = k / 6 * 6.283, b = (k + 1) / 6 * 6.283; tri([Math.cos(a) * r, y + Math.sin(a) * r, z], [Math.cos(b) * r, y + Math.sin(b) * r, z], [0, y, z + len], c1, c1, c2); } };
  cone(.05, 1.75, 2.2, .12, navy, glow);
  cone(-.14, 1.6, 1.05, .08, silver, silver);
  // 돛 지느러미 (뾰족뾰족)
  const sail = [.25, .85, 1.15, 1.25, 1.15, .95, .75, .55, .35];
  sail.forEach((h, i) => {
    const z = 1.3 - i * .27, y = .3;
    tri([0, y, z], [0, y + h + .25, z - .2], [0, y + h * .65 + .15, z - .3], blue, glow, navy);
    tri([0, y, z], [0, y + h * .65 + .15, z - .3], [0, y, z - .3], blue, navy, navy);
  });
  // 초승달 꼬리, 가슴·배 지느러미, 작은 뒷지느러미
  for (const s of [1, -1]) {
    tri([0, 0, -2.15], [0, s * 1.15, -3.15], [0, s * .25, -2.55], blue, glow, navy);
    tri([0, 0, -2.15], [0, s * .25, -2.55], [0, 0, -2.45], navy);
    tri([s * .28, -.1, .95], [s * 1.25, -.55, -.15], [s * .3, -.18, .45], blue, glow, navy);
    tri([s * .1, -.45, .5], [s * .35, -1.2, -.35], [s * .08, -.45, .15], navy, glow, dark);
    tri([s * .285, .16, 1.38], [s * .29, .06, 1.48], [s * .29, .06, 1.28], dark);
  }
  tri([0, .2, -1.35], [0, .52, -1.85], [0, .16, -1.75], blue, glow, navy);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.computeVertexNormals();
  return g;
}

export function createMarlinWorld({ scene }) {
  const geo = buildGeometry(), map = new Map();
  const make = () => {
    const u = { uPh: { value: Math.random() * 6 }, uAmp: { value: .18 }, uTurn: { value: 0 } };
    const mat = new THREE.MeshStandardMaterial({ vertexColors: true, side: THREE.DoubleSide, roughness: .35, metalness: .25, emissive: 0x06163f });
    mat.onBeforeCompile = (sh) => {
      Object.assign(sh.uniforms, u);
      sh.vertexShader = 'uniform float uPh,uAmp,uTurn;\n' + sh.vertexShader.replace('#include <begin_vertex>',
        `#include <begin_vertex>
         float tw = clamp((1.6 - position.z) / 4.6, 0.0, 1.2);
         transformed.x += sin(uPh + position.z * 1.5) * uAmp * (0.08 + tw * tw) * 2.0 + uTurn * tw * tw;`);
    };
    const mesh = new THREE.Mesh(geo, mat), root = new THREE.Group();
    mesh.scale.setScalar(1.25); mesh.frustumCulled = false; root.add(mesh); root.rotation.order = 'YXZ'; scene.add(root);
    return { root, mesh, u, atkN: null, atkT: 9, roll: 0, pitch: 0, fresh: true, t: null };
  };
  return {
    onSnapshot(list) {
      const seen = new Set();
      for (const [id, x, y, z, ry, mode, hp, atkN] of list) {
        seen.add(id);
        let m = map.get(id);
        if (!m) map.set(id, (m = make()));
        if (m.atkN !== null && atkN !== m.atkN) m.atkT = 0;
        m.atkN = atkN; m.t = { x, y, z, ry, mode, hp };
      }
      for (const [id, m] of map) if (!seen.has(id)) { scene.remove(m.root); m.mesh.material.dispose(); map.delete(id); }
    },
    update(dt) {
      const k = 1 - Math.exp(-10 * dt);
      for (const m of map.values()) {
        const p = m.root.position, t = m.t;
        if (m.fresh) { p.set(t.x, t.y, t.z); m.root.rotation.y = t.ry; m.fresh = false; }
        const ox = p.x, oy = p.y, oz = p.z, or = m.root.rotation.y;
        p.x += (t.x - p.x) * k; p.y += (t.y - p.y) * k; p.z += (t.z - p.z) * k;
        const dr = Math.atan2(Math.sin(t.ry - or), Math.cos(t.ry - or)) * k;
        m.root.rotation.y = or + dr;
        const hs = Math.hypot(p.x - ox, p.z - oz) / Math.max(dt, 1e-3), vy = (p.y - oy) / Math.max(dt, 1e-3), rate = dr / Math.max(dt, 1e-3);
        m.pitch += (-Math.atan2(vy, Math.max(hs, 4)) - m.pitch) * k * .6;
        m.roll += ((t.mode === 3 ? Math.PI : Math.max(-.6, Math.min(.6, -rate * .3))) - m.roll) * k * .4;   // 선회할 때 몸을 기울임
        m.root.rotation.x = m.pitch; m.root.rotation.z = m.roll;
        m.u.uPh.value += dt * (t.mode === 3 ? 0 : 3.5 + Math.min(hs, 22) * .55);
        m.u.uAmp.value += ((t.mode === 3 ? 0 : .11 + Math.min(hs, 22) * .005) - m.u.uAmp.value) * k;
        m.u.uTurn.value += (Math.max(-.5, Math.min(.5, rate * .22)) - m.u.uTurn.value) * k;
        // 공격: 0~0.45초 뒤로 → 0.6초까지 앞으로 찌르기 → 제자리
        m.atkT += dt;
        const a = m.atkT, e = (x) => x * x * (3 - 2 * x);
        m.mesh.position.z = a < .45 ? -2 * e(a / .45) : a < .62 ? -2 + 5.5 * e((a - .45) / .17) : a < 1 ? 3.5 * (1 - e((a - .62) / .38)) : 0;
      }
    },
  };
}
