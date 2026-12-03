import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { VILLAGE } from './terrain.js';
import { PLAZA, PADS, ROADS, TORCHES } from './village-paths.js';

// 마을 길(돌길) + 광장/포탈 앞 돌바닥 + 횃불
//  - 길·돌바닥은 땅 바로 위에 얇게 깔고, 전부 합쳐서 그림 (드로우콜 3개)
//  - 횃불 기둥은 재질별로 합치고, 불꽃/빛무리는 인스턴스 1개씩 (셰이더로 흔들림 → CPU 부담 없음)
//  - 낮만 있는 게임이라 진짜 광원(PointLight)은 안 씀: 불꽃 + 은은한 빛무리 + 바닥 빛 웅덩이로 표현

const Y = VILLAGE.h;

function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6D2B79F5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
function canvasTex(w, h, draw, repeat = true) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

// ---------- 텍스처 ----------
// 오래된 크롬북에서도 되게: roundRect 가 없으면 그냥 네모
function rrect(g, x, y, w, h, r) { if (g.roundRect) g.roundRect(x, y, w, h, r); else g.rect(x, y, w, h); }
const STONE = ['#8d877a', '#7d786c', '#9a9386', '#716c61', '#a39b8a', '#85807a'];
function stoneFill(g, r, x, y, w, h, rad = 5) {
  const col = STONE[Math.floor(r() * STONE.length)];
  g.fillStyle = col;
  g.beginPath(); rrect(g, x + 1.5, y + 1.5, w - 3, h - 3, rad); g.fill();
  g.fillStyle = `rgba(255,255,255,${0.05 + r() * 0.1})`;   // 윗면 살짝 밝게
  g.beginPath(); rrect(g, x + 3, y + 3, w - 8, (h - 6) * 0.45, rad); g.fill();
  g.fillStyle = `rgba(0,0,0,${0.08 + r() * 0.12})`;        // 아랫면 그늘
  g.beginPath(); rrect(g, x + 3, y + h * 0.62, w - 6, h * 0.3, rad); g.fill();
}

// 돌길: 가로로 이어 붙은 자갈돌 (세로로 반복). 한 장이 3.2칸.
function roadTex() {
  return canvasTex(256, 256, (g, S) => {
    const r = rng(9137);
    g.fillStyle = '#4d463b'; g.fillRect(0, 0, S, S);
    const rows = 9, rh = S / rows;
    for (let row = 0; row < rows; row++) {
      const n = 5 + Math.floor(r() * 2), ws = Array.from({ length: n }, () => 0.7 + r() * 0.7), sum = ws.reduce((a, b) => a + b, 0);
      let x = -r() * 20;
      for (let i = 0; i < n; i++) {
        const w = (ws[i] / sum) * S, y = row * rh + (r() - 0.5) * 2;
        for (const ox of [-S, 0, S]) stoneFill(g, r, x + ox, y, w, rh);
        x += w;
      }
    }
    for (let i = 0; i < 260; i++) {   // 흙·이끼 얼룩
      g.fillStyle = r() < 0.7 ? `rgba(80,66,44,${r() * 0.12})` : `rgba(60,90,50,${r() * 0.08})`;
      g.beginPath(); g.arc(r() * S, r() * S, 2 + r() * 9, 0, 6.2832); g.fill();
    }
  });
}

// 광장/포탈 앞 돌바닥: 한가운데부터 동심원으로 돌이 깔림. star=true 면 가운데에 나침반 문양.
function discTex({ star, cold }) {
  return canvasTex(512, 512, (g, S) => {
    const r = rng(star ? 4421 : 8123), C = S / 2, R = S / 2;
    g.fillStyle = cold ? '#3f4348' : '#4d463b'; g.fillRect(0, 0, S, S);
    const pal = cold ? ['#7b8088', '#6c727b', '#8a9099', '#5f656d', '#757b84'] : STONE;
    const ring = (r0, r1, stoneLen) => {
      const rm = (r0 + r1) / 2, n = Math.max(6, Math.round((6.2832 * rm * R) / stoneLen));
      let a = r() * 6.28;
      for (let i = 0; i < n; i++) {
        const a1 = a + (6.2832 / n) * (0.85 + r() * 0.3), gap = 0.012;
        g.fillStyle = pal[Math.floor(r() * pal.length)];
        g.beginPath(); g.arc(C, C, r1 * R - 1.5, a + gap, a1 - gap); g.arc(C, C, r0 * R + 1.5, a1 - gap, a + gap, true); g.closePath(); g.fill();
        g.fillStyle = `rgba(255,255,255,${0.04 + r() * 0.08})`;
        g.beginPath(); g.arc(C, C, r1 * R - 3, a + gap + 0.02, a1 - gap - 0.02); g.arc(C, C, (r0 + (r1 - r0) * 0.55) * R, a1 - gap - 0.02, a + gap + 0.02, true); g.closePath(); g.fill();
        a = a1;
      }
    };
    const inner = star ? 0.2 : 0.0;
    let rr = inner;
    while (rr < 0.88) { const w = 0.055 + r() * 0.02; ring(rr, Math.min(rr + w, 0.88), 30); rr += w; }
    ring(0.88, 0.97, 44);   // 가장자리 큰 돌 테두리
    if (star) {
      g.fillStyle = '#5a554b'; g.beginPath(); g.arc(C, C, inner * R, 0, 6.2832); g.fill();
      g.strokeStyle = '#2e2a24'; g.lineWidth = 5; g.beginPath(); g.arc(C, C, inner * R - 2, 0, 6.2832); g.stroke();
      g.fillStyle = '#c4bba2';
      g.beginPath();
      for (let i = 0; i < 16; i++) {   // 8방위 별
        const a = (i / 16) * 6.2832 - 1.5708, rad = (i % 2 ? 0.07 : (i % 4 === 0 ? 0.185 : 0.13)) * R;
        g.lineTo(C + Math.cos(a) * rad, C + Math.sin(a) * rad);
      }
      g.closePath(); g.fill();
      g.fillStyle = '#6b6357'; g.beginPath(); g.arc(C, C, 0.04 * R, 0, 6.2832); g.fill();
    }
    for (let i = 0; i < 220; i++) {   // 흙 얼룩
      const a = r() * 6.28, d = Math.sqrt(r()) * 0.95 * R;
      g.fillStyle = `rgba(80,66,44,${r() * 0.1})`;
      g.beginPath(); g.arc(C + Math.cos(a) * d, C + Math.sin(a) * d, 3 + r() * 9, 0, 6.2832); g.fill();
    }
    // 가장자리는 서서히 흙바닥으로 사라지게
    g.globalCompositeOperation = 'destination-in';
    const gr = g.createRadialGradient(C, C, R * 0.93, C, C, R * 0.999);
    gr.addColorStop(0, 'rgba(0,0,0,1)'); gr.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = gr; g.fillRect(0, 0, S, S);
  }, false);
}

// 둥글고 부드러운 빛 (빛무리·바닥 웅덩이용)
function glowTex() {
  return canvasTex(128, 128, (g, S) => {
    const gr = g.createRadialGradient(S / 2, S / 2, 0, S / 2, S / 2, S / 2);
    gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.35, 'rgba(255,255,255,0.4)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = gr; g.fillRect(0, 0, S, S);
  }, false);
}

// ---------- 길 (띠 모양 메쉬) ----------
// 포장도로: 불투명한 돌바닥 + 양옆에 어두운 연석(가장자리 돌). 연석을 먼저 깔고 그 위에 도로를 깔아서 교차로에서도 깔끔함.
function ribbon(widthOf, offA, offB, y, shade, tile = 3.2) {
  const pos = [], uv = [], col = [], idx = [];
  for (const road of ROADS) {
    const pts = road.pts, hw = road.w / 2, o = [offA(hw), offB(hw)];
    const base = pos.length / 3;
    let dist = 0;
    for (let i = 0; i < pts.length; i++) {
      const a = pts[Math.max(0, i - 1)], b = pts[Math.min(pts.length - 1, i + 1)];
      let tx = b[0] - a[0], tz = b[1] - a[1];
      const L = Math.hypot(tx, tz) || 1; tx /= L; tz /= L;
      if (i > 0) dist += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
      for (let k = 0; k < 2; k++) {
        pos.push(pts[i][0] - tz * o[k], y, pts[i][1] + tx * o[k]);
        uv.push(o[k] / tile + 0.5, dist / tile);
        col.push(shade, shade, shade);
      }
      if (i > 0) { const p = base + (i - 1) * 2, q = base + i * 2; idx.push(p, q, p + 1, p + 1, q, q + 1); }
    }
  }
  return { pos, uv, col, idx };
}
function toGeo({ pos, uv, col, idx }) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setIndex(idx);
  return g;
}
function mergeRibbons(list) {
  const out = { pos: [], uv: [], col: [], idx: [] };
  for (const r of list) { const off = out.pos.length / 3; out.pos.push(...r.pos); out.uv.push(...r.uv); out.col.push(...r.col); out.idx.push(...r.idx.map(i => i + off)); }
  return out;
}
function buildRoadGeometries() {
  const CURB = 0.38;
  const road = ribbon(null, hw => -hw, hw => hw, Y + 0.12, 1.0);
  const curbL = ribbon(null, hw => -hw - CURB, hw => -hw, Y + 0.11, 0.55);
  const curbR = ribbon(null, hw => hw, hw => hw + CURB, Y + 0.11, 0.55);
  return { road: toGeo(road), curb: toGeo(mergeRibbons([curbL, curbR])) };
}

// ---------- 횃불 ----------
const FLAME_VS = `
attribute float aPhase;
attribute float aBlue;
uniform float uTime;
varying vec2 vUv; varying float vBlue; varying float vPh; varying float vDepth;
void main() {
  vUv = uv; vBlue = aBlue; vPh = aPhase;
  vec3 p = position;
  float t = uTime * 7.0 + aPhase * 6.2831;
  float h = uv.y;
  p.y *= 1.0 + 0.13 * sin(t) + 0.08 * sin(t * 2.3 + 1.7);
  p.x += sin(t * 1.3 + h * 3.0) * 0.07 * h * h;
  p.z += cos(t * 1.1 + h * 2.5) * 0.07 * h * h;
  vec4 mv = modelViewMatrix * instanceMatrix * vec4(p, 1.0);
  vDepth = -mv.z;
  gl_Position = projectionMatrix * mv;
}`;
const FLAME_FS = `
uniform float uTime; uniform float uFogNear; uniform float uFogFar;
varying vec2 vUv; varying float vBlue; varying float vPh; varying float vDepth;
void main() {
  vec2 q = vec2((vUv.x - 0.5) * 2.0, vUv.y);
  float t = uTime * 3.0 + vPh * 10.0;
  float w = (1.0 - pow(q.y, 1.6)) * (0.35 + 0.65 * smoothstep(0.0, 0.25, q.y));
  float wob = 0.06 * sin(q.y * 9.0 - t * 2.0 + vPh * 5.0);
  float d = abs(q.x + wob) / max(w, 0.001);
  float body = smoothstep(1.0, 0.25, d) * (1.0 - smoothstep(0.82, 1.0, q.y));
  float core = smoothstep(0.55, 0.0, d) * (1.0 - smoothstep(0.0, 0.6, q.y));
  vec3 cOr = mix(vec3(1.0, 0.45, 0.08), vec3(0.12, 0.42, 1.0), vBlue);
  vec3 cYe = mix(vec3(1.0, 0.85, 0.25), vec3(0.50, 0.88, 1.0), vBlue);
  vec3 cWh = mix(vec3(1.0, 0.97, 0.78), vec3(0.92, 1.0, 1.0), vBlue);
  vec3 col = mix(cOr, cYe, smoothstep(0.7, 0.2, q.y));
  col = mix(col, cWh, core);
  float fog = 1.0 - smoothstep(uFogNear, uFogFar, vDepth);
  gl_FragColor = vec4(col, body * fog);
}`;
const HALO_VS = `
attribute float aPhase;
attribute float aBlue;
uniform float uTime;
varying vec2 vUv; varying float vBlue; varying float vDepth;
void main() {
  vUv = uv; vBlue = aBlue;
  vec4 c = modelViewMatrix * instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0);
  float size = length(vec3(instanceMatrix[0]));
  float fl = 1.0 + 0.08 * sin(uTime * 6.0 + aPhase * 6.283) + 0.05 * sin(uTime * 9.1 + aPhase * 3.0);
  vDepth = -c.z;
  gl_Position = projectionMatrix * vec4(c.xyz + vec3(position.xy * size * fl, 0.0), 1.0);
}`;
const HALO_FS = `
uniform float uFogNear; uniform float uFogFar;
varying vec2 vUv; varying float vBlue; varying float vDepth;
void main() {
  float r = length((vUv - 0.5) * 2.0);
  float a = pow(clamp(1.0 - r, 0.0, 1.0), 2.2) * 0.34;
  vec3 col = mix(vec3(1.0, 0.62, 0.22), vec3(0.3, 0.65, 1.0), vBlue);
  float fog = 1.0 - smoothstep(uFogNear, uFogFar, vDepth);
  gl_FragColor = vec4(col, a * fog);
}`;

function buildTorches(group) {
  const n = TORCHES.length;
  if (!n) return () => {};
  const r = rng(777);
  const lamb = (c) => new THREE.MeshLambertMaterial({ color: c });
  const mWood = lamb(0x5b3d24), mStone = lamb(0x7d786c), mIron = lamb(0x2c2a2e), mEmber = new THREE.MeshBasicMaterial({ color: 0xff6a1f }), mEmberB = new THREE.MeshBasicMaterial({ color: 0x4aa8ff });

  // 부품 만들기: 높이 0 이 땅. 반환 = [재질 키, 지오메트리 배열]
  const parts = { wood: [], stone: [], iron: [], ember: [], emberB: [] };
  const T = (g, x, y, z, ry, s) => {
    g = g.clone();
    g.applyMatrix4(new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), ry), new THREE.Vector3(s, s, s)));
    return g;
  };
  const gBase = new THREE.BoxGeometry(0.5, 0.24, 0.5).translate(0, 0.12, 0);
  const gBase2 = new THREE.BoxGeometry(0.34, 0.14, 0.34).translate(0, 0.31, 0);
  const gPole = new THREE.CylinderGeometry(0.07, 0.1, 2.3, 8).translate(0, 1.45, 0);
  const gBand = new THREE.CylinderGeometry(0.12, 0.12, 0.07, 8);
  const gBowl = new THREE.CylinderGeometry(0.29, 0.12, 0.28, 10, 1, true).translate(0, 2.73, 0);
  const gBowlBot = new THREE.CylinderGeometry(0.125, 0.1, 0.05, 8).translate(0, 2.59, 0);
  const gRim = new THREE.TorusGeometry(0.29, 0.025, 5, 12).rotateX(Math.PI / 2).translate(0, 2.87, 0);
  const gEmber = new THREE.CircleGeometry(0.26, 10).rotateX(-Math.PI / 2).translate(0, 2.8, 0);

  const flameM = new THREE.Matrix4(), tmpQ = new THREE.Quaternion(), tmpP = new THREE.Vector3(), tmpS = new THREE.Vector3();
  const flameMats = [], haloMats = [];
  const poolWarm = [], poolBlue = [];
  const phase = new Float32Array(n), blue = new Float32Array(n);

  TORCHES.forEach((t, i) => {
    const ry = r() * 6.28, s = t.s;
    parts.stone.push(T(gBase, t.x, Y, t.z, ry, s), T(gBase2, t.x, Y, t.z, ry, s));
    parts.wood.push(T(gPole, t.x, Y, t.z, ry, s));
    parts.iron.push(T(gBand, t.x, Y + 0.9 * s, t.z, 0, s), T(gBand, t.x, Y + 1.9 * s, t.z, 0, s),
      T(gBowl, t.x, Y, t.z, 0, s), T(gBowlBot, t.x, Y, t.z, 0, s), T(gRim, t.x, Y, t.z, 0, s));
    (t.blue ? parts.emberB : parts.ember).push(T(gEmber, t.x, Y, t.z, 0, s));
    // 불꽃·빛무리 자리
    flameMats.push([t.x, Y + 2.84 * s, t.z, s]);
    phase[i] = r(); blue[i] = t.blue ? 1 : 0;
    // 바닥 빛 웅덩이
    const R = (t.blue ? 4.6 : 3.4) * s;
    const q = new THREE.PlaneGeometry(R * 2, R * 2).rotateX(-Math.PI / 2).translate(t.x, Y + 0.11, t.z);
    (t.blue ? poolBlue : poolWarm).push(q);
  });

  const addMerged = (list, mat, name) => {
    if (!list.length) return;
    const m = new THREE.Mesh(mergeGeometries(list), mat);
    m.name = name;
    group.add(m);
  };
  addMerged(parts.stone, mStone, 'torch-stone');
  addMerged(parts.wood, mWood, 'torch-wood');
  const mIron2 = mIron.clone(); mIron2.side = THREE.DoubleSide;
  addMerged(parts.iron, mIron2, 'torch-iron');
  addMerged(parts.ember, mEmber, 'torch-ember');
  addMerged(parts.emberB, mEmberB, 'torch-ember-blue');

  const gl = glowTex();
  const poolMat = (color, op) => new THREE.MeshBasicMaterial({ map: gl, color, transparent: true, opacity: op, blending: THREE.AdditiveBlending, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -6, polygonOffsetUnits: -6 });
  if (poolWarm.length) { const m = new THREE.Mesh(mergeGeometries(poolWarm), poolMat(0xff9a40, 0.20)); m.renderOrder = 3; group.add(m); }
  if (poolBlue.length) { const m = new THREE.Mesh(mergeGeometries(poolBlue), poolMat(0x4aa8ff, 0.26)); m.renderOrder = 3; group.add(m); }

  // 불꽃: 가로 두 장을 십자로 세운 모양, 인스턴스마다 위상·색(푸른 불꽃) 다름
  const fGeo = (() => {
    const a = new THREE.PlaneGeometry(0.62, 1.0).translate(0, 0.5, 0), b = new THREE.PlaneGeometry(0.62, 1.0).translate(0, 0.5, 0).rotateY(Math.PI / 2);
    return mergeGeometries([a, b]);
  })();
  const fogU = { uTime: { value: 0 }, uFogNear: { value: 1e9 }, uFogFar: { value: 1e9 + 1 } };
  const flameMat = new THREE.ShaderMaterial({ uniforms: fogU, vertexShader: FLAME_VS, fragmentShader: FLAME_FS, transparent: true, depthWrite: false, side: THREE.DoubleSide });
  const flames = new THREE.InstancedMesh(fGeo, flameMat, n);
  const haloGeo = new THREE.PlaneGeometry(1, 1);
  const haloMat = new THREE.ShaderMaterial({ uniforms: fogU, vertexShader: HALO_VS, fragmentShader: HALO_FS, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending });
  const halos = new THREE.InstancedMesh(haloGeo, haloMat, n);
  flameMats.forEach(([x, y, z, s], i) => {
    flameM.compose(tmpP.set(x, y, z), tmpQ.identity(), tmpS.set(s * 1.1, s * 1.1, s * 1.1));
    flames.setMatrixAt(i, flameM);
    flameM.compose(tmpP.set(x, y + 0.45 * s, z), tmpQ.identity(), tmpS.set(s * 3.0, s * 3.0, s * 3.0));
    halos.setMatrixAt(i, flameM);
  });
  for (const m of [flames, halos]) {
    m.geometry.setAttribute('aPhase', new THREE.InstancedBufferAttribute(phase, 1));
    m.geometry.setAttribute('aBlue', new THREE.InstancedBufferAttribute(blue, 1));
    m.frustumCulled = false;   // 마을 전체에 흩어져 있어서 한 덩어리로 컬링하지 않음 (개수가 적음)
    m.instanceMatrix.needsUpdate = true;
  }
  flames.renderOrder = 4; halos.renderOrder = 4;
  // 시간·안개 값은 그릴 때마다 갱신 (main.js 를 건드리지 않아도 되게 onBeforeRender 로)
  flames.onBeforeRender = (renderer, scene) => {
    fogU.uTime.value = performance.now() / 1000;
    if (scene.fog) { fogU.uFogNear.value = scene.fog.near; fogU.uFogFar.value = scene.fog.far; }
  };
  group.add(halos, flames);
}

// ---------- 전체 ----------
export function buildVillageRoads(scene) {
  const group = new THREE.Group();
  group.name = 'village-roads';

  const offset = (f) => ({ polygonOffset: true, polygonOffsetFactor: f, polygonOffsetUnits: f });

  // 길: 불투명 포장도로. depthWrite 를 꺼서 겹치는 부분(교차로)이 깜빡이지 않고, renderOrder 로 땅 위에 그려짐
  const rg = buildRoadGeometries(), tex = roadTex();
  const mk = (geo, ro, shade) => {
    const m = new THREE.Mesh(geo, new THREE.MeshLambertMaterial({ map: tex, vertexColors: true, depthWrite: false, ...offset(-4) }));
    m.renderOrder = ro;
    group.add(m);
  };
  mk(rg.curb, 1);
  mk(rg.road, 2);

  // 광장 + 포탈 앞 돌바닥
  const disc = (d, tex, y) => {
    const m = new THREE.Mesh(new THREE.CircleGeometry(d.r, 72).rotateX(-Math.PI / 2), new THREE.MeshLambertMaterial({ map: tex, transparent: true, depthWrite: false, ...offset(-4) }));
    m.position.set(d.x, Y + y, d.z);
    m.renderOrder = 3;
    group.add(m);
  };
  disc(PLAZA, discTex({ star: true, cold: false }), 0.14);
  for (const p of PADS) disc(p, discTex({ star: false, cold: true }), 0.14);

  buildTorches(group);
  scene.add(group);
  return group;
}
