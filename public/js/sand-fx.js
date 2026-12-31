// 고퀄 모래 이펙트: 모래알 하나하나를 그래픽카드(셰이더)에서 움직여요. 플레이어 스킬과 파라오가 같이 써요
import * as THREE from 'three';

const COMMON = `
uniform float uTime, uK, uPx, uR, uH, uR0, uR1, uSeed;
attribute vec4 aSeed;
attribute float aKind, aTrail;
varying float vAlpha, vTone, vSpin;
float hash(float n) { return fract(sin(n) * 43758.5453); }
void put(vec3 p, float size) {
  vec4 mv = modelViewMatrix * vec4(p, 1.0);
  gl_Position = projectionMatrix * mv;
  float px = size * uPx / max(0.5, -mv.z);
  vAlpha *= clamp(px / 2.0, 0.45, 1.0);   // 아주 작게 보이는 알갱이는 옅게 (자글자글해 보이지 않게)
  gl_PointSize = clamp(px, 1.0, 220.0);
}`;

// 소용돌이: 0 = 깔때기를 타고 오르는 모래 · 1 = 바닥에서 빨려드는 모래 · 2 = 밖으로 튕겨 나가는 알갱이
const VORTEX_VS = COMMON + `
void main() {
  float t = uTime - aTrail * 0.02 + uSeed;
  float a, r, y, size = 0.022 + aSeed.w * aSeed.w * 0.038, fade = 1.0;
  float strand = floor(aSeed.z * 5.0) * 1.2566 + (fract(aSeed.z * 5.0) - 0.5) * 0.65;   // 다섯 줄기로 뭉쳐서 나선 띠가 보여요
  if (aKind < 0.5) {
    float h = fract(aSeed.x + t * (0.22 + aSeed.y * 0.3));
    r = mix(uR0, uR1, pow(h, 1.6)) * (0.78 + aSeed.w * 0.34) + sin(h * 23.0 + aSeed.y * 6.0) * 0.08;
    a = strand + t * (8.5 - 3.5 * h) + h * 8.0;
    y = h * uH + (aSeed.y - 0.5) * 0.35;
    fade = smoothstep(0.0, 0.06, h) * (1.0 - smoothstep(0.82, 1.0, h));
  } else if (aKind < 1.5) {
    float p = fract(aSeed.x + t * (0.55 + aSeed.y * 0.6));
    r = mix(uR1 * 1.35, uR0 * 0.8, p * p);
    a = strand + t * 2.5 + p * p * 7.0;
    y = 0.05 + p * p * p * aSeed.w * 1.6 + abs(sin(p * 18.0 + aSeed.z * 6.0)) * 0.14 * (1.0 - p);
    fade = smoothstep(0.0, 0.25, p);
  } else {
    float p = fract(aSeed.x + t * (0.6 + aSeed.y * 0.5));
    r = mix(uR0, uR1, aSeed.z) + p * p * 2.6;
    a = aSeed.w * 6.283 + t * 4.5 - p * 2.0;
    y = aSeed.z * uH * 0.85 + p * 1.4 - p * p * 3.0;
    y = max(y, 0.05);
    fade = 1.0 - p;
    size *= 0.8;
  }
  vec3 pos = vec3(cos(a) * r, y, sin(a) * r);
  float hh = y / uH;
  pos.x += sin(t * 1.9 + hh * 4.0) * 0.45 * hh;   // 기둥이 살짝 휘청거려요
  pos.z += cos(t * 1.4 + hh * 3.0) * 0.45 * hh;
  vAlpha = uK * fade * (1.0 - aTrail * 0.33);
  vTone = hash(aSeed.x * 91.7 + aSeed.y * 13.1);
  vSpin = a;
  put(pos, size * (1.0 - aTrail * 0.22) * (0.4 + 0.6 * uK));
}`;

// 폭풍: 0 = 바깥에서 안으로 빨려드는 나선 · 1 = 가운데로 솟구치는 기둥 · 2 = 바닥을 구르는 알갱이
const STORM_VS = COMMON + `
void main() {
  float t = uTime - aTrail * 0.03 + uSeed;
  float a, r, y, size = 0.03 + aSeed.w * aSeed.w * 0.052, fade = 1.0;
  float arm = floor(aSeed.z * 5.0) * 1.2566 + (fract(aSeed.z * 5.0) - 0.5) * 1.15;
  if (aKind < 0.5) {
    float p = fract(aSeed.x + t * (0.2 + aSeed.y * 0.22));
    r = mix(uR * (0.9 + aSeed.w * 0.2), 0.9, pow(p, 1.25));
    a = arm + t * 1.5 + p * p * 8.0;
    y = 0.15 + aSeed.y * aSeed.y * (1.2 + p * p * 5.5) + sin(t * 5.0 + aSeed.x * 40.0) * 0.18;
    fade = smoothstep(0.0, 0.08, p) * (1.0 - smoothstep(0.92, 1.0, p));
  } else if (aKind < 1.5) {
    float h = fract(aSeed.x + t * (0.35 + aSeed.y * 0.3));
    r = 0.6 + h * h * 3.4 + (aSeed.w - 0.5) * 0.7;
    a = arm + t * 7.0 + h * 9.0;
    y = h * 11.0;
    fade = 1.0 - smoothstep(0.7, 1.0, h);
  } else {
    float p = fract(aSeed.x + t * (0.28 + aSeed.y * 0.3));
    r = mix(uR * (0.3 + aSeed.w * 0.75), 1.0, p);
    a = aSeed.z * 6.283 + t * 0.9 + p * 4.0;
    y = 0.04 + abs(sin(p * 24.0 + aSeed.y * 9.0)) * 0.45 * aSeed.y;
    fade = smoothstep(0.0, 0.15, p);
  }
  vAlpha = uK * fade * (1.0 - aTrail * 0.33);
  vTone = hash(aSeed.x * 91.7 + aSeed.y * 13.1);
  vSpin = a;
  put(vec3(cos(a) * r, y, sin(a) * r), size * (1.0 - aTrail * 0.22));
}`;

const GRAIN_FS = `
varying float vAlpha, vTone, vSpin;
void main() {
  vec2 d = gl_PointCoord - 0.5;
  float c = cos(vSpin * 2.0), s = sin(vSpin * 2.0);
  vec2 q = mat2(c, -s, s, c) * d;
  float e = length(q * vec2(1.0, 1.2));
  if (e > 0.5) discard;   // 살짝 길쭉한 둥근 모래알
  vec3 col = mix(vec3(0.62, 0.45, 0.24), vec3(0.93, 0.78, 0.52), vTone);
  float light = clamp(0.98 - d.x * 0.25 - d.y * 0.4, 0.75, 1.2);
  gl_FragColor = vec4(col * light, vAlpha * (1.0 - smoothstep(0.3, 0.5, e)));
}`;

// 뭉게뭉게한 흙먼지
const DUST_VS = COMMON + `
void main() {
  float t = uTime + uSeed, a, r, y;
  if (aKind < 0.5) {   // 소용돌이 먼지
    float h = fract(aSeed.x + t * (0.12 + aSeed.y * 0.12));
    r = mix(uR0, uR1, pow(h, 1.5)) * 0.75;
    a = aSeed.z * 6.283 + t * (5.0 - 2.0 * h);
    y = h * uH;
    vAlpha = uK * 0.2 * smoothstep(0.0, 0.1, h) * (1.0 - smoothstep(0.7, 1.0, h));
    put(vec3(cos(a) * r, y + 0.4, sin(a) * r), 1.5 + h * 2.2);
  } else {   // 폭풍 먼지
    float p = fract(aSeed.x + t * (0.07 + aSeed.y * 0.06));
    r = mix(uR, 1.5, p);
    a = aSeed.z * 6.283 + t * 0.8 + p * p * 5.0;
    y = 0.8 + aSeed.w * 3.5 + p * p * 3.0;
    vAlpha = uK * 0.2 * smoothstep(0.0, 0.15, p) * (1.0 - smoothstep(0.8, 1.0, p));
    put(vec3(cos(a) * r, y, sin(a) * r), 3.5 + aSeed.w * 3.5);
  }
  vTone = aSeed.w; vSpin = t * 0.7 + aSeed.y * 6.0;
}`;
const DUST_FS = `
varying float vAlpha, vTone, vSpin;
float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float noise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y); }
void main() {
  vec2 d = gl_PointCoord - 0.5;
  float c = cos(vSpin), s = sin(vSpin);
  vec2 q = mat2(c, -s, s, c) * d * 5.0 + vTone * 17.0;
  float n = noise(q) * 0.65 + noise(q * 2.3) * 0.35;
  float a = smoothstep(0.5, 0.05, length(d)) * smoothstep(0.2, 0.8, n) * vAlpha * 1.7;
  if (a < 0.01) discard;
  gl_FragColor = vec4(mix(vec3(0.55, 0.38, 0.20), vec3(0.92, 0.74, 0.46), n), a);
}`;

// 바닥의 모래 물결 (안으로 감겨 들어가는 나선 무늬)
const FLOOR_VS = `varying vec2 vP; void main() { vP = position.xy; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`;
const FLOOR_FS = `
uniform float uTime, uK, uRad;
varying vec2 vP;
float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float noise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y); }
void main() {
  float r = length(vP) / uRad, a = atan(vP.y, vP.x);
  float w = a * 5.0 + r * 13.0 + uTime * 7.0;
  float arms = 0.5 + 0.5 * sin(w + noise(vP * 0.7) * 3.0);
  float grain = noise(vP * 5.0 + vec2(sin(uTime * 3.0), uTime * 2.0));
  float a1 = uK * (1.0 - smoothstep(0.75, 1.0, r)) * (0.1 + 0.4 * arms * arms) * (0.55 + 0.7 * grain);
  float rim = smoothstep(0.035, 0.0, abs(r - 0.985)) * uK * 0.55;
  gl_FragColor = vec4(mix(vec3(0.55, 0.36, 0.16), vec3(1.0, 0.80, 0.45), arms * grain + rim), a1 + rim);
}`;

const geoCache = new Map();
function cloud(key, groups, trails) {   // groups = [[종류, 개수], ...]
  let g = geoCache.get(key);
  if (g) return g;
  const n = groups.reduce((s, x) => s + x[1], 0) * trails;
  const seed = new Float32Array(n * 4), kind = new Float32Array(n), trail = new Float32Array(n);
  let i = 0;
  for (const [k, count] of groups) for (let c = 0; c < count; c++) {
    const s = [Math.random(), Math.random(), Math.random(), Math.random()];
    for (let tr = 0; tr < trails; tr++, i++) { seed.set(s, i * 4); kind[i] = k; trail[i] = tr; }
  }
  g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 3), 3));
  g.setAttribute('aSeed', new THREE.BufferAttribute(seed, 4));
  g.setAttribute('aKind', new THREE.BufferAttribute(kind, 1));
  g.setAttribute('aTrail', new THREE.BufferAttribute(trail, 1));
  geoCache.set(key, g);
  return g;
}

function build(parts, floorRadius, uniforms) {
  const group = new THREE.Group(), mats = [];
  const size = new THREE.Vector2();
  const floorGeo = new THREE.CircleGeometry(floorRadius, 64);
  const floorMat = new THREE.ShaderMaterial({ uniforms: { uTime: uniforms.uTime, uK: uniforms.uK, uRad: { value: floorRadius } }, vertexShader: FLOOR_VS, fragmentShader: FLOOR_FS, transparent: true, depthWrite: false, side: THREE.DoubleSide });
  const floor = new THREE.Mesh(floorGeo, floorMat);
  floor.rotation.x = -Math.PI / 2; floor.position.y = 0.12; floor.renderOrder = 3; group.add(floor); mats.push(floorMat, floorGeo);
  for (const [geo, vs, fs, order] of parts) {
    const m = new THREE.ShaderMaterial({ uniforms, vertexShader: vs, fragmentShader: fs, transparent: true, depthWrite: false });
    const p = new THREE.Points(geo, m);
    p.frustumCulled = false; p.renderOrder = order;
    p.onBeforeRender = (renderer, scene, camera) => { renderer.getDrawingBufferSize(size); uniforms.uPx.value = camera.projectionMatrix.elements[5] * size.y / 2; };
    group.add(p); mats.push(m);
  }
  group.visible = false;
  return {
    group,
    set(k, dt) { uniforms.uTime.value += dt; uniforms.uK.value = k; group.visible = k > 0.01; },
    dispose() { for (const m of mats) m.dispose(); },   // 모래알 모양 데이터는 다음에 다시 쓰려고 남겨 둬요
  };
}

const uni = (extra) => {
  const u = { uTime: { value: 0 }, uK: { value: 0 }, uPx: { value: 600 }, uR: { value: 10 }, uH: { value: 7 }, uR0: { value: 0.6 }, uR1: { value: 2.6 }, uSeed: { value: Math.random() * 40 } };
  for (const k of Object.keys(extra)) u[k].value = extra[k];
  return u;
};

export function makeSandVortex({ height = 7, r0 = 0.55, r1 = 2.6, radius = 2.8 } = {}) {
  return build([
    [cloud('v', [[0, 2400], [1, 650], [2, 340]], 3), VORTEX_VS, GRAIN_FS, 6],
    [cloud('vd', [[0, 45]], 1), DUST_VS, DUST_FS, 5],
  ], radius, uni({ uH: height, uR0: r0, uR1: r1 }));
}

export function makeSandStorm({ radius = 12 } = {}) {
  return build([
    [cloud('s', [[0, 7600], [1, 2000], [2, 2300]], 3), STORM_VS, GRAIN_FS, 6],
    [cloud('sd', [[1, 80]], 1), DUST_VS, DUST_FS, 5],
  ], radius, uni({ uR: radius }));
}
