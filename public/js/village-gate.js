import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { VILLAGE } from './terrain.js';
import { GATE } from './village-layout.js';
import { GATE_PAD } from './village-paths.js';

// 큰 푸른 포탈: 돌로 쌓은 아치 + 안쪽에서 소용돌이치는 푸른 빛 + 돌에 새겨진 빛나는 룬 + 떠오르는 빛 알갱이
//  - 위치/치수는 village-layout.js 의 GATE (여관 기준으로 대장간 반대편, 광장을 바라봄)
//  - 지금은 보기만 (기능은 나중에). 기둥만 충돌.
//  - 진짜 광원 없이 셰이더로 표현. 시간은 그릴 때마다 onBeforeRender 에서 갱신 (main.js 수정 불필요)
//
// 로컬 좌표: x 오른쪽, y 위, z 앞(광장 쪽). 땅 높이 0.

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

// ---------- 돌 부품 (전부 ExtrudeGeometry → 합치기 쉽게 같은 종류로 통일) ----------
const STONE_COL = new THREE.Color(0x8a8c93), MOSS = new THREE.Color(0x4f6b3c), DARK = new THREE.Color(0x5d5f67);

// 정점 색: 돌마다 밝기 다르게 + 아래쪽/무작위 이끼
function tint(g, r, lowY, moss) {
  const pos = g.attributes.position, n = pos.count, col = new Float32Array(n * 3);
  const base = 0.82 + r() * 0.3, mix = r() < 0.5 ? 0 : r() * 0.25;
  const c = new THREE.Color();
  for (let i = 0; i < n; i++) {
    const y = pos.getY(i);
    const m = Math.max(0, Math.min(1, moss * (1 - (y - lowY) / 1.6))) * (0.55 + 0.45 * Math.sin(i * 1.7)) + mix * 0.4;
    c.copy(STONE_COL).multiplyScalar(base).lerp(MOSS, Math.max(0, Math.min(0.75, m))).lerp(DARK, (1 - (pos.getY(i) - lowY) / 6) * 0.0);
    col[i * 3] = c.r; col[i * 3 + 1] = c.g; col[i * 3 + 2] = c.b;
  }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  return g;
}

// 네모 돌: w x h x d, 모서리를 깎은 덩어리 (가운데가 원점)
function block(w, h, d, bev = 0.07) {
  const iw = w - bev * 2, ih = h - bev * 2, dep = d - bev * 2;
  const sh = new THREE.Shape();
  sh.moveTo(-iw / 2, -ih / 2); sh.lineTo(iw / 2, -ih / 2); sh.lineTo(iw / 2, ih / 2); sh.lineTo(-iw / 2, ih / 2); sh.closePath();
  const g = new THREE.ExtrudeGeometry(sh, { depth: dep, bevelEnabled: true, bevelThickness: bev, bevelSize: bev, bevelSegments: 2, curveSegments: 1 });
  g.translate(0, 0, -dep / 2);
  return g;
}

// 아치 돌(쐐기): 반지름 r0~r1, 각도 a0~a1 (아치 중심 기준, XY 평면), 앞뒤 깊이 d
function wedge(r0, r1, a0, a1, d, bev = 0.06) {
  const R0 = r0 + bev, R1 = r1 - bev, g0 = bev / ((R0 + R1) / 2), A0 = a0 + g0, A1 = a1 - g0, dep = d - bev * 2;
  const sh = new THREE.Shape();
  sh.moveTo(R0 * Math.cos(A0), R0 * Math.sin(A0));
  sh.lineTo(R1 * Math.cos(A0), R1 * Math.sin(A0));
  sh.absarc(0, 0, R1, A0, A1, false);
  sh.lineTo(R0 * Math.cos(A1), R0 * Math.sin(A1));
  sh.absarc(0, 0, R0, A1, A0, true);
  const g = new THREE.ExtrudeGeometry(sh, { depth: dep, bevelEnabled: true, bevelThickness: bev, bevelSize: bev, bevelSegments: 2, curveSegments: 4 });
  g.translate(0, 0, -dep / 2);
  return g;
}

function place(g, x, y, z, ry = 0, rz = 0) {
  const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(0, ry, rz, 'YXZ'));
  g.applyMatrix4(new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), q, new THREE.Vector3(1, 1, 1)));
  return g;
}

// 돌 겉면 알갱이 (정점 색에 곱해짐)
function grainTex() {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d'), r = rng(31);
  g.fillStyle = '#e4e4e4'; g.fillRect(0, 0, 128, 128);
  for (let i = 0; i < 700; i++) {
    g.fillStyle = r() < 0.5 ? `rgba(0,0,0,${0.03 + r() * 0.09})` : `rgba(255,255,255,${0.04 + r() * 0.1})`;
    g.beginPath(); g.arc(r() * 128, r() * 128, 0.6 + r() * 2.6, 0, 6.2832); g.fill();
  }
  g.strokeStyle = 'rgba(30,30,36,0.22)'; g.lineWidth = 0.8;   // 잔금
  for (let i = 0; i < 7; i++) {
    let x = r() * 128, y = r() * 128;
    g.beginPath(); g.moveTo(x, y);
    for (let k = 0; k < 5; k++) { x += (r() - 0.5) * 26; y += (r() - 0.5) * 26; g.lineTo(x, y); }
    g.stroke();
  }
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}
function glowTex() {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d'), gr = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.3, 'rgba(255,255,255,0.45)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = gr; g.fillRect(0, 0, 128, 128);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

// ---------- 룬 (돌에 새겨진 빛나는 선) ----------
const GLYPHS = [
  [[0, 0, 0, 1], [0, 0.5, 0.6, 0.92], [0, 0.5, 0.6, 0.08]],
  [[0, 0, 0, 1], [0.6, 0, 0.6, 1], [0, 0.5, 0.6, 0.5]],
  [[0, 1, 0.6, 0.5], [0.6, 0.5, 0, 0], [0, 0.5, 0.6, 0.5]],
  [[0.3, 0, 0.3, 1], [0, 0.7, 0.3, 0.4], [0.6, 0.7, 0.3, 0.4]],
  [[0, 0.2, 0.6, 0.2], [0, 0.8, 0.6, 0.8], [0.3, 0.2, 0.3, 0.8]],
];
function stroke(x1, y1, x2, y2, th = 0.07) {
  const len = Math.hypot(x2 - x1, y2 - y1), g = new THREE.BoxGeometry(len + th, th, 0.05);
  g.rotateZ(Math.atan2(y2 - y1, x2 - x1));
  g.translate((x1 + x2) / 2, (y1 + y2) / 2, 0);
  return g;
}
// 룬 글자 하나: 중심 (cx,cy), 높이 size, 회전 rot, 앞면 z
function glyph(list, k, cx, cy, size, rot, z, th) {
  const c = Math.cos(rot), s = Math.sin(rot);
  for (const [x1, y1, x2, y2] of GLYPHS[k % GLYPHS.length]) {
    const f = (x, y) => { const lx = (x - 0.3) * size, ly = (y - 0.5) * size; return [cx + lx * c - ly * s, cy + lx * s + ly * c]; };
    const a = f(x1, y1), b = f(x2, y2);
    const g = stroke(a[0], a[1], b[0], b[1], th).translate(0, 0, z);
    list.push(g, g.clone().translate(0, 0, -2 * z));   // 앞면 + 뒷면
  }
}

// ---------- 포탈 면 셰이더 ----------
const SURF_VS = `
varying vec2 vP; varying float vDepth;
void main() {
  vP = position.xy;
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  vDepth = -mv.z;
  gl_Position = projectionMatrix * mv;
}`;
const SURF_FS = `
uniform float uTime; uniform float uFogNear; uniform float uFogFar; uniform float uPostH; uniform float uHalfW;
varying vec2 vP; varying float vDepth;
float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x), f.y);
}
float fbm(vec2 p) {
  float s = 0.0, a = 0.5;
  for (int i = 0; i < 4; i++) { s += a * noise(p); p = p * 2.03 + vec2(17.1, 9.2); a *= 0.5; }
  return s;
}
void main() {
  float t = uTime;
  vec2 c = vP - vec2(0.0, uPostH * 0.72);
  float r = length(c), ang = atan(c.y, c.x);
  // 소용돌이: 안쪽일수록 더 많이 감김
  float sw = ang + 2.2 / (r * 0.55 + 0.45) - t * 0.9;
  vec2 q = vec2(cos(sw), sin(sw)) * r * 0.5;
  float n1 = fbm(q * 1.7 + vec2(t * 0.15, -t * 0.1));
  float n2 = fbm(q * 3.4 - vec2(t * 0.2, t * 0.12) + n1 * 2.0);
  float band = 0.5 + 0.5 * sin(sw * 3.0 + n2 * 5.0 - t * 1.6);
  vec3 deep = vec3(0.01, 0.07, 0.46), mid = vec3(0.04, 0.44, 1.0), hi = vec3(0.60, 0.94, 1.0);
  float e = smoothstep(0.25, 0.85, n1 * 0.7 + band * 0.45 + n2 * 0.3);
  vec3 col = mix(deep, mid, e);
  col = mix(col, hi, smoothstep(0.78, 1.0, n2 * 0.6 + band * 0.5) * 0.9);
  col += vec3(0.25, 0.5, 0.9) * pow(clamp(1.0 - r / 1.8, 0.0, 1.0), 2.0) * 0.6;   // 한가운데 환하게
  // 테두리(돌과 맞닿는 곳)는 더 밝게
  float d = vP.y < uPostH ? (uHalfW - abs(vP.x)) : (uHalfW - length(vec2(vP.x, vP.y - uPostH)));
  float rim = pow(clamp(1.0 - d / 0.6, 0.0, 1.0), 2.0);
  col += vec3(0.4, 0.82, 1.0) * rim * 0.85;
  float bot = smoothstep(0.0, 0.7, vP.y);
  float fog = 1.0 - smoothstep(uFogNear, uFogFar, vDepth);
  float alpha = (0.86 + 0.14 * rim) * mix(0.45, 1.0, bot) * fog;
  gl_FragColor = vec4(col, alpha);
}`;

// ---------- 빛 알갱이 ----------
const MOTE_VS = `
attribute vec4 aSeed;
uniform float uTime; uniform float uScale; uniform float uPostH; uniform float uHalfW;
varying float vA;
void main() {
  float life = fract(aSeed.x + uTime * (0.07 + aSeed.y * 0.09));
  float ang = aSeed.z * 6.2831 + uTime * (0.5 + aSeed.w * 0.7);
  float y = 0.25 + life * (uPostH + uHalfW - 0.4);
  float lim = y < uPostH ? uHalfW - 0.25 : sqrt(max(0.0, (uHalfW - 0.25) * (uHalfW - 0.25) - (y - uPostH) * (y - uPostH)));
  float x = sin(ang) * lim * (0.25 + 0.75 * aSeed.y);
  float z = cos(ang) * 0.45 * (0.3 + aSeed.w);
  vec4 mv = modelViewMatrix * vec4(x, y, z, 1.0);
  vA = sin(life * 3.14159) * (0.55 + 0.45 * sin(uTime * 4.0 + aSeed.x * 40.0));
  gl_PointSize = (0.07 + aSeed.w * 0.11) * uScale / max(0.1, -mv.z);
  gl_Position = projectionMatrix * mv;
}`;
const MOTE_FS = `
varying float vA;
void main() {
  float d = length(gl_PointCoord - 0.5) * 2.0;
  float a = smoothstep(1.0, 0.0, d) * vA;
  gl_FragColor = vec4(mix(vec3(0.4, 0.8, 1.0), vec3(0.95, 1.0, 1.0), smoothstep(0.5, 0.0, d)), a);
}`;

export function buildGate(scene) {
  const G = GATE, r = rng(20260);
  const HW = G.openW / 2, BAND = G.band, PH = G.postH, D = G.depth, PX = HW + BAND / 2;
  const stones = [], runes = [];

  // 1) 기둥 두 개: 받침 + 쌓은 돌 + 윗머리 장식
  for (const sx of [-1, 1]) {
    stones.push(tint(place(block(2.3, 0.45, 2.75), sx * PX, 0.225, 0), r, 0, 0.9));
    stones.push(tint(place(block(1.95, 0.3, 2.45), sx * PX, 0.6, 0), r, 0, 0.9));
    let y = 0.75;
    const top = PH - 0.2;   // 기둥 돌은 여기까지, 그 위는 윗머리
    while (y < top - 0.05) {
      let h = 0.7 + r() * 0.4;
      if (y + h > top - 0.3) h = top - y;   // 마지막 돌은 딱 맞게
      const w = BAND - r() * 0.14, d = D - r() * 0.2;
      stones.push(tint(place(block(w, h, d), sx * PX + (r() - 0.5) * 0.08, y + h / 2, (r() - 0.5) * 0.08, (r() - 0.5) * 0.05), r, 0, Math.max(0, 1 - y / 3.2)));
      y += h;
    }
    stones.push(tint(place(block(BAND + 0.5, 0.42, D + 0.4), sx * PX, PH - 0.02, 0), r, PH, 0.1));   // 윗머리(아치가 시작되는 곳)
    stones.push(tint(place(block(BAND + 0.15, 0.22, D + 0.15), sx * PX, PH + 0.3, 0), r, PH, 0));
  }

  // 2) 아치: 쐐기돌 11개 (가운데가 쐐기 맞춤돌)
  {
    const N = 11, mid = (N - 1) / 2, R0 = HW, R1 = HW + BAND;
    for (let i = 0; i < N; i++) {
      const a0 = (i / N) * Math.PI, a1 = ((i + 1) / N) * Math.PI;
      const key = i === mid;
      const out = R1 + (key ? 0.45 : (r() - 0.5) * 0.12), d = D + (key ? 0.4 : (r() - 0.5) * 0.14);
      const g = wedge(R0 - (key ? 0.1 : 0), out, a0, a1, d);
      stones.push(tint(place(g, 0, PH, 0), r, PH, key ? 0 : 0.12 + (i % 3 === 0 ? 0.25 : 0)));
    }
    // 맨 위 장식: 뾰족한 머릿돌
    const sh = new THREE.Shape();
    sh.moveTo(-0.55, 0); sh.lineTo(0.55, 0); sh.lineTo(0.18, 1.15); sh.lineTo(-0.18, 1.15); sh.closePath();
    const cap = new THREE.ExtrudeGeometry(sh, { depth: 0.9, bevelEnabled: true, bevelThickness: 0.06, bevelSize: 0.06, bevelSegments: 1, curveSegments: 1 });
    cap.translate(0, 0, -0.45);
    stones.push(tint(place(cap, 0, PH + R1 + 0.4, 0), r, PH + R1, 0));
    // 기둥 위 작은 뾰족 장식
    for (const sx of [-1, 1]) {
      const c = new THREE.ConeGeometry(0.34, 0.9, 4, 1).toNonIndexed();
      c.rotateY(Math.PI / 4);
      c.translate(sx * PX, PH + 0.41 + 0.45 + 0.05, 0);
      stones.push(tint(c, r, PH, 0));
    }
  }

  // 3) 룬: 기둥(앞·뒤) 4개씩, 아치 돌 위, 맞춤돌 마름모
  for (const sx of [-1, 1]) {
    [1.55, 2.4, 3.25, 3.95].forEach((y, k) => glyph(runes, k * 2 + (sx > 0 ? 1 : 0), sx * PX, y, 0.52, 0, D / 2 + 0.01, 0.065));
  }
  {
    const N = 11, mid = (N - 1) / 2, rm = HW + BAND * 0.5;
    for (let i = 0; i < N; i++) {
      if (i === mid) continue;
      const a = ((i + 0.5) / N) * Math.PI;
      glyph(runes, i, Math.cos(a) * rm, PH + Math.sin(a) * rm, 0.5, a - Math.PI / 2, D / 2 + 0.01, 0.06);
    }
    // 맞춤돌: 마름모 테두리 + 가운데 점
    const kc = PH + HW + BAND * 0.55, z = (D + 0.4) / 2 + 0.01, s = 0.32;
    const pts = [[0, s], [s * 0.8, 0], [0, -s], [-s * 0.8, 0]];
    for (let i = 0; i < 4; i++) {
      const a = pts[i], b = pts[(i + 1) % 4];
      const g = stroke(a[0], kc + a[1] - 0.0, b[0], kc + b[1], 0.07).translate(0, 0, z);
      runes.push(g, g.clone().translate(0, 0, -2 * z));
    }
    const dot = new THREE.BoxGeometry(0.14, 0.14, 0.05).rotateZ(Math.PI / 4).translate(0, kc, z);
    runes.push(dot, dot.clone().translate(0, 0, -2 * z));
  }

  // ----- 메쉬 만들기 -----
  const group = new THREE.Group();
  group.name = 'village-gate';
  group.position.set(G.x, Y, G.z);
  group.rotation.y = G.rot;

  const grain = grainTex();
  const stoneMesh = new THREE.Mesh(mergeGeometries(stones), new THREE.MeshLambertMaterial({ map: grain, vertexColors: true }));
  group.add(stoneMesh);

  const runeMat = new THREE.MeshBasicMaterial({ color: 0x7fdcff, toneMapped: false });
  const runeMesh = new THREE.Mesh(mergeGeometries(runes.map(g => (g.index ? g.toNonIndexed() : g)).map(g => { g.deleteAttribute('uv'); return g; })), runeMat);
  group.add(runeMesh);

  // 포탈 면: 아치 안쪽 모양(곧은 부분 + 반원), 돌에 살짝 겹치게 깊숙이 (z = 0)
  const inset = 0.03, hw = HW - inset;
  const shape = new THREE.Shape();
  shape.moveTo(-hw, 0); shape.lineTo(hw, 0); shape.lineTo(hw, PH);
  shape.absarc(0, PH, hw, 0, Math.PI, false);
  shape.lineTo(-hw, 0);
  const surfU = { uTime: { value: 0 }, uFogNear: { value: 1e9 }, uFogFar: { value: 1e9 + 1 }, uPostH: { value: PH }, uHalfW: { value: HW } };
  const surf = new THREE.Mesh(new THREE.ShapeGeometry(shape, 36).translate(0, 0.04, 0), new THREE.ShaderMaterial({
    uniforms: surfU, vertexShader: SURF_VS, fragmentShader: SURF_FS, transparent: true, depthWrite: false, side: THREE.DoubleSide,
  }));
  surf.renderOrder = 6;
  surf.onBeforeRender = (renderer, sc) => {
    const t = performance.now() / 1000;
    surfU.uTime.value = t;
    if (sc.fog) { surfU.uFogNear.value = sc.fog.near; surfU.uFogFar.value = sc.fog.far; }
    const p = 0.72 + 0.28 * (0.5 + 0.5 * Math.sin(t * 1.8));   // 룬이 숨 쉬듯 밝아졌다 어두워짐
    runeMat.color.setRGB(0.35 + 0.35 * p, 0.8 + 0.2 * p, 1.0);
    glowSprite.material.opacity = 0.30 + 0.12 * Math.sin(t * 1.3);
  };
  group.add(surf);

  // 아치 둘레에 번지는 푸른 빛 (항상 카메라를 보는 빛 덩어리)
  const glowSprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex(), color: 0x3aa0ff, transparent: true, opacity: 0.32, blending: THREE.AdditiveBlending, depthWrite: false }));
  glowSprite.scale.set(17, 17, 1);
  glowSprite.position.set(0, PH * 0.8, 0.2);
  glowSprite.renderOrder = 5;
  group.add(glowSprite);

  // 위로 떠오르는 빛 알갱이
  {
    const N = 150, seed = new Float32Array(N * 4), pos = new Float32Array(N * 3);
    for (let i = 0; i < N * 4; i++) seed[i] = r();
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('aSeed', new THREE.BufferAttribute(seed, 4));
    geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, PH * 0.8, 0), PH + HW);
    const u = { uTime: { value: 0 }, uScale: { value: 600 }, uPostH: { value: PH }, uHalfW: { value: HW } };
    const pts = new THREE.Points(geo, new THREE.ShaderMaterial({ uniforms: u, vertexShader: MOTE_VS, fragmentShader: MOTE_FS, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
    pts.renderOrder = 7;
    pts.onBeforeRender = (renderer, sc, cam) => {
      u.uTime.value = performance.now() / 1000;
      u.uScale.value = renderer.domElement.height * 0.5 / Math.tan((cam.fov || 70) * Math.PI / 360);
    };
    group.add(pts);
  }
  scene.add(group);

  // ---------- 바닥: 돌바닥 위에 빛나는 룬 고리 + 푸른 빛 웅덩이 (월드 좌표) ----------
  const floor = new THREE.Group();
  floor.name = 'village-gate-floor';
  const P = GATE_PAD;
  const fy = Y + 0.16;
  const ringGeos = [];
  const ring = (r0, r1, seg = 72) => new THREE.RingGeometry(r0, r1, seg).rotateX(-Math.PI / 2);
  ringGeos.push(ring(4.9, 5.04), ring(6.15, 6.25), ring(3.45, 3.52, 60));
  for (let i = 0; i < 16; i++) {   // 두 고리 사이 룬 눈금
    const a = (i / 16) * Math.PI * 2, rm = 5.6;
    const g = new THREE.BoxGeometry(0.09, 0.01, 0.46);
    g.rotateY(-a + Math.PI / 2).translate(Math.cos(a) * rm, 0, Math.sin(a) * rm);
    ringGeos.push(g);
  }
  const rg = mergeGeometries(ringGeos.map(g => { g = g.index ? g.toNonIndexed() : g; g.deleteAttribute('uv'); if (g.attributes.normal === undefined) g.computeVertexNormals(); return g; }));
  const ringMesh = new THREE.Mesh(rg, runeMat);
  ringMesh.position.set(P.x, fy, P.z);
  ringMesh.material = new THREE.MeshBasicMaterial({ color: 0x66ccff, toneMapped: false, transparent: true, opacity: 0.85, polygonOffset: true, polygonOffsetFactor: -8, polygonOffsetUnits: -8 });
  ringMesh.renderOrder = 3;
  floor.add(ringMesh);

  const poolMat = new THREE.MeshBasicMaterial({ map: glowTex(), color: 0x3aa0ff, transparent: true, opacity: 0.55, blending: THREE.AdditiveBlending, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -7, polygonOffsetUnits: -7 });
  const pool = new THREE.Mesh(new THREE.PlaneGeometry(15, 15).rotateX(-Math.PI / 2), poolMat);
  pool.position.set(G.x + Math.sin(G.rot) * 1.4, Y + 0.15, G.z + Math.cos(G.rot) * 1.4);
  pool.renderOrder = 3;
  pool.onBeforeRender = () => { poolMat.opacity = 0.5 + 0.12 * Math.sin(performance.now() / 1000 * 1.3); ringMesh.material.opacity = 0.7 + 0.2 * Math.sin(performance.now() / 1000 * 1.8); };
  floor.add(pool);
  scene.add(floor);

  return { group, floor };
}
