import * as THREE from 'three';
import { PYRAMID, pyramidPhase, torchPositions, gateTrigger, pyramidCollide, pyramidEjectPoint, makeInterior, bakeInteriorLight } from './pyramid-layout.mjs';
import { setNoNatureZone } from './nature-placement.js';
import { createPharaohSet, PHARAOH_SEQ } from './pharaoh.js';

// ============================================================
// 피라미드 (화면에 그리는 부분)
//  - 땅 위: 사막 한가운데에 거대한 피라미드가 묻혀 있고 황금 꼭대기돌만 튀어나와 있어요. 서쪽 면 앞에 불 없는 횃불 막대기 12개.
//    12개가 다 차면 땅이 울리고(화면 흔들림 · 낮게 울리는 소리 · 모래먼지) 피라미드가 솟아올라요.
//  - 땅 밑: 아주 깊은 곳(PYRAMID.INT_Y)에 따로 있는 미로. 바닥·벽·천장에 횃불 빛을 꼭짓점 색에 미리 구워 넣어서 조명 없이도 환해요 (동굴과 같은 방식).
//  - 위치·미로·충돌은 pyramid-layout.mjs (서버와 같은 파일)에서 와요.
//  - 한가운데 방의 황금 관과 파라오는 pharaoh.js. 솟아오를 때 컷씬 카메라(riseShot)도 여기 있어요.
// ============================================================

const TAU = Math.PI * 2;
const clamp = (x, a, b) => Math.min(b, Math.max(a, x));

function canvasTex(w, h, draw, rx = 1, ry = 1) {
  const cv = document.createElement('canvas');
  cv.width = w; cv.height = h;
  draw(cv.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(cv);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(rx, ry);
  t.anisotropy = 4;
  return t;
}
const rnd01 = (a, b) => { let h = (a * 374761393 + b * 668265263) | 0; h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };

// ---------- 무늬 (캔버스로 그려요) ----------
function sandstoneBlocks(ctx, w, h) {   // 겉면: 큰 사암 블록
  const g = ctx.createLinearGradient(0, 0, 0, h); g.addColorStop(0, '#d9bf86'); g.addColorStop(1, '#c4a56c');
  ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
  const rows = 4, rh = h / rows;
  for (let r = 0; r < rows; r++) {
    const cols = 2, off = (r % 2) * (w / cols / 2), cw = w / cols;
    for (let c = -1; c <= cols; c++) {
      const x = c * cw + off, sh = (rnd01(r, c) - 0.5) * 38;
      ctx.fillStyle = `rgba(${sh > 0 ? 255 : 60},${sh > 0 ? 240 : 40},${sh > 0 ? 200 : 20},${Math.abs(sh) / 160})`;
      ctx.fillRect(x, r * rh, cw, rh);
      ctx.strokeStyle = 'rgba(70,48,20,.65)'; ctx.lineWidth = 3;
      ctx.strokeRect(x + 1, r * rh + 1, cw - 2, rh - 2);
    }
  }
  for (let i = 0; i < 260; i++) { ctx.fillStyle = `rgba(90,64,30,${0.05 + rnd01(i, 9) * 0.1})`; ctx.fillRect(rnd01(i, 1) * w, rnd01(i, 2) * h, 2 + rnd01(i, 3) * 6, 1 + rnd01(i, 4) * 3); }
}
function glyph(ctx, kind, x, y, s) {
  ctx.save(); ctx.translate(x, y); ctx.lineWidth = Math.max(2, s * 0.09); ctx.strokeStyle = '#3b2410'; ctx.fillStyle = '#3b2410';
  if (kind === 0) { ctx.beginPath(); ctx.ellipse(0, 0, s * 0.5, s * 0.26, 0, 0, TAU); ctx.stroke(); ctx.beginPath(); ctx.arc(0, 0, s * 0.13, 0, TAU); ctx.fill(); ctx.beginPath(); ctx.moveTo(-s * 0.1, s * 0.26); ctx.quadraticCurveTo(0, s * 0.7, s * 0.3, s * 0.55); ctx.stroke(); }   // 호루스의 눈
  else if (kind === 1) { ctx.beginPath(); ctx.ellipse(0, -s * 0.28, s * 0.16, s * 0.2, 0, 0, TAU); ctx.stroke(); ctx.beginPath(); ctx.moveTo(0, -s * 0.08); ctx.lineTo(0, s * 0.5); ctx.moveTo(-s * 0.3, s * 0.08); ctx.lineTo(s * 0.3, s * 0.08); ctx.stroke(); }   // 앙크
  else if (kind === 2) { ctx.beginPath(); ctx.moveTo(-s * 0.4, s * 0.2); ctx.lineTo(0, -s * 0.35); ctx.lineTo(s * 0.4, s * 0.2); ctx.closePath(); ctx.fill(); ctx.beginPath(); ctx.moveTo(s * 0.4, s * 0.2); ctx.lineTo(s * 0.55, s * 0.45); ctx.stroke(); }   // 새
  else if (kind === 3) { for (let k = -1; k <= 1; k++) { ctx.beginPath(); ctx.moveTo(-s * 0.45, k * s * 0.22); for (let q = 1; q <= 4; q++) ctx.lineTo(-s * 0.45 + q * s * 0.225, k * s * 0.22 + (q % 2 ? -1 : 1) * s * 0.09); ctx.stroke(); } }   // 물결
  else { ctx.beginPath(); ctx.ellipse(0, 0, s * 0.3, s * 0.38, 0, 0, TAU); ctx.fill(); ctx.beginPath(); ctx.moveTo(-s * 0.3, -s * 0.3); ctx.lineTo(s * 0.3, s * 0.3); ctx.moveTo(s * 0.3, -s * 0.3); ctx.lineTo(-s * 0.3, s * 0.3); ctx.stroke(); }   // 풍뎅이
  ctx.restore();
}
function wallArt(ctx, w, h) {   // 안쪽 벽: 아래는 벽돌, 위쪽 띠에 상형문자
  const g = ctx.createLinearGradient(0, 0, 0, h); g.addColorStop(0, '#b99a62'); g.addColorStop(1, '#8f7345');
  ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
  const rows = 5, y0 = h * 0.33, rh = (h - y0 - h * 0.06) / rows;
  for (let r = 0; r < rows; r++) {
    const off = (r % 2) * (w / 4);
    for (let c = -1; c < 3; c++) {
      const sh = (rnd01(r + 20, c) - 0.5) * 40;
      ctx.fillStyle = `rgba(${sh > 0 ? 255 : 40},${sh > 0 ? 235 : 25},${sh > 0 ? 190 : 10},${Math.abs(sh) / 170})`;
      ctx.fillRect(c * w / 2 + off, y0 + r * rh, w / 2, rh);
      ctx.strokeStyle = 'rgba(40,26,10,.7)'; ctx.lineWidth = 2; ctx.strokeRect(c * w / 2 + off + 1, y0 + r * rh + 1, w / 2 - 2, rh - 2);
    }
  }
  ctx.fillStyle = '#6b4a1f'; ctx.fillRect(0, h * 0.06, w, h * 0.2);   // 띠 바탕
  ctx.fillStyle = '#d9b24a'; ctx.fillRect(0, h * 0.06, w, 4); ctx.fillRect(0, h * 0.26 - 4, w, 4);
  ctx.fillStyle = '#c9a25a'; ctx.fillRect(0, h * 0.075, w, h * 0.17);
  for (let k = 0; k < 4; k++) glyph(ctx, Math.floor(rnd01(k, 7) * 5), w * (k + 0.5) / 4, h * 0.165, h * 0.14);
  ctx.fillStyle = '#2a1c0c'; ctx.fillRect(0, h - h * 0.05, w, h * 0.05);   // 아래 그늘 띠
}
function floorArt(ctx, w, h) {
  ctx.fillStyle = '#a98b58'; ctx.fillRect(0, 0, w, h);
  for (let i = 0; i < 2; i++) for (let j = 0; j < 2; j++) {
    const sh = (rnd01(i + 3, j) - 0.5) * 30;
    ctx.fillStyle = `rgba(${sh > 0 ? 255 : 30},${sh > 0 ? 230 : 20},${sh > 0 ? 180 : 5},${Math.abs(sh) / 150})`;
    ctx.fillRect(i * w / 2, j * h / 2, w / 2, h / 2);
  }
  ctx.strokeStyle = 'rgba(40,26,10,.75)'; ctx.lineWidth = 4; ctx.strokeRect(2, 2, w - 4, h - 4); ctx.beginPath(); ctx.moveTo(w / 2, 0); ctx.lineTo(w / 2, h); ctx.moveTo(0, h / 2); ctx.lineTo(w, h / 2); ctx.stroke();
  for (let i = 0; i < 160; i++) { ctx.fillStyle = `rgba(40,26,10,${0.05 + rnd01(i, 5) * 0.1})`; ctx.fillRect(rnd01(i, 1) * w, rnd01(i, 2) * h, 1 + rnd01(i, 3) * 4, 1 + rnd01(i, 4) * 3); }
}
function roomFloorArt(ctx, w, h) {   // 파라오의 방 바닥: 청금석 바탕 + 금 테두리 · 태양
  ctx.fillStyle = '#18337a'; ctx.fillRect(0, 0, w, h);
  for (let i = 0; i < 400; i++) { ctx.fillStyle = `rgba(${rnd01(i, 1) > 0.5 ? '120,160,255' : '5,10,40'},${0.04 + rnd01(i, 2) * 0.08})`; ctx.fillRect(rnd01(i, 3) * w, rnd01(i, 4) * h, 1 + rnd01(i, 5) * 5, 1 + rnd01(i, 6) * 3); }
  ctx.strokeStyle = '#e2b64a'; ctx.lineWidth = 6; ctx.strokeRect(5, 5, w - 10, h - 10);
  ctx.lineWidth = 3; ctx.beginPath(); ctx.arc(w / 2, h / 2, w * 0.3, 0, TAU); ctx.stroke();
  for (let k = 0; k < 12; k++) { const a = k / 12 * TAU; ctx.beginPath(); ctx.moveTo(w / 2 + Math.cos(a) * w * 0.33, h / 2 + Math.sin(a) * h * 0.33); ctx.lineTo(w / 2 + Math.cos(a) * w * 0.44, h / 2 + Math.sin(a) * h * 0.44); ctx.stroke(); }
  ctx.fillStyle = '#e2b64a'; ctx.beginPath(); ctx.arc(w / 2, h / 2, w * 0.1, 0, TAU); ctx.fill();
}
function ceilArt(ctx, w, h) {
  ctx.fillStyle = '#6a5230'; ctx.fillRect(0, 0, w, h);
  ctx.strokeStyle = 'rgba(20,12,4,.7)'; ctx.lineWidth = 4; ctx.strokeRect(2, 2, w - 4, h - 4);
  for (let i = 0; i < 120; i++) { ctx.fillStyle = `rgba(255,220,150,${rnd01(i, 8) * 0.06})`; ctx.fillRect(rnd01(i, 1) * w, rnd01(i, 2) * h, 2, 2); }
}
function softSprite(ctx, w, h) {
  const g = ctx.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, w / 2);
  g.addColorStop(0, 'rgba(255,255,255,.9)'); g.addColorStop(0.5, 'rgba(255,255,255,.35)'); g.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
}

// ---------- 큰 피라미드 모양 (바닥 y=0, 꼭대기 y=H, 면마다 사암 블록 무늬) ----------
function pyramidGeometry(B, H, block) {
  const apex = [0, H, 0], c = [[-B, 0, -B], [B, 0, -B], [B, 0, B], [-B, 0, B]];
  const slope = Math.hypot(H, B), U = (2 * B) / block, V = slope / block;
  const pos = [], uv = [];
  for (let i = 0; i < 4; i++) {
    const a = c[i], b = c[(i + 1) % 4];
    pos.push(...a, ...b, ...apex); uv.push(0, 0, U, 0, U / 2, V);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.computeVertexNormals();
  return g;
}

export function createPyramid({ scene, T, seed, site, WATER_LEVEL }) {
  const P = PYRAMID, B = P.HALF, H = P.HEIGHT;
  const layout = makeInterior(site, seed);
  const torchPos = torchPositions(site, T);
  const gate = gateTrigger(site);
  setNoNatureZone(site.x, site.z, P.KEEP_OUT);   // 피라미드 둘레엔 선인장·바위를 놓지 않음

  let state = 'idle', riseAt = 0, recvAt = performance.now(), slotsNow = Array(P.SLOTS).fill('');

  // ================= 땅 위 =================
  const ext = new THREE.Group();
  const outside = new THREE.Group();   // 땅 위 모든 것 (동굴 안·방 안에서 그릴 때는 main.js 가 숨겨요)
  scene.add(outside);
  outside.add(ext);

  const stoneTex = canvasTex(256, 256, sandstoneBlocks);
  const body = new THREE.Mesh(pyramidGeometry(B, H, 20), new THREE.MeshLambertMaterial({ map: stoneTex, side: THREE.DoubleSide }));
  body.frustumCulled = false;
  ext.add(body);

  const capH = P.TIP_SHOW, capB = capH * (B / H) * 1.04;   // 황금 꼭대기돌 (묻혀 있을 때 땅 위로 보이는 부분)
  const capGeo = new THREE.ConeGeometry(capB * Math.SQRT2, capH, 4, 1); capGeo.rotateY(Math.PI / 4); capGeo.translate(0, capH / 2, 0);
  const cap = new THREE.Mesh(capGeo, new THREE.MeshLambertMaterial({ color: 0xf2c04a, emissive: 0x6a4608 }));
  cap.position.y = H - capH; cap.scale.set(1, 1, 1);
  ext.add(cap);
  const capGlow = new THREE.Mesh(new THREE.SphereGeometry(1.2, 8, 6), new THREE.MeshBasicMaterial({ color: 0xffe9a0 }));
  capGlow.position.y = H + 0.4; ext.add(capGlow);

  // 서쪽 면 아래 돌문 (문간 건물)
  const gGround = T.height(site.x - B - 3, site.z);
  const gy0 = gGround - site.baseY - 1.5;   // 피라미드 몸통 안쪽 좌표 (문 아래 끝이 땅에 닿게)
  const darkStone = new THREE.MeshLambertMaterial({ map: stoneTex, color: 0xd8c6a0 });
  const goldMat = new THREE.MeshLambertMaterial({ color: 0xe6b845, emissive: 0x5a3c06 });
  {
    const gx = -B - P.GATE_FRONT, gd = P.GATE_DEPTH + P.GATE_FRONT, gw = P.GATE_HALF_W * 2, gh = P.GATE_H + 1.5;
    const box = new THREE.Mesh(new THREE.BoxGeometry(gd, gh, gw), darkStone);
    box.position.set(gx + gd / 2, gy0 + gh / 2, 0); ext.add(box);
    const door = new THREE.Mesh(new THREE.PlaneGeometry(P.DOOR_W, P.DOOR_H + 1.5), new THREE.MeshBasicMaterial({ color: 0x030201 }));
    door.rotation.y = -Math.PI / 2; door.position.set(gx - 0.05, gy0 + 1.5 + (P.DOOR_H) / 2 - 0.0, 0); door.position.y = gy0 + 1.5 + P.DOOR_H / 2; door.scale.y = P.DOOR_H / (P.DOOR_H + 1.5); ext.add(door);
    for (const sgn of [-1, 1]) {   // 문기둥 + 금 띠
      const pil = new THREE.Mesh(new THREE.BoxGeometry(1.2, P.DOOR_H + 2, 1.5), darkStone);
      pil.position.set(gx - 0.5, gy0 + 1.5 + (P.DOOR_H + 2) / 2 - 1, sgn * (P.DOOR_W / 2 + 0.75)); ext.add(pil);
      const band = new THREE.Mesh(new THREE.BoxGeometry(1.3, 0.5, 1.6), goldMat);
      band.position.set(gx - 0.5, gy0 + 1.5 + P.DOOR_H * 0.55, sgn * (P.DOOR_W / 2 + 0.75)); ext.add(band);
    }
    const lintel = new THREE.Mesh(new THREE.BoxGeometry(1.6, 1.6, P.DOOR_W + 3.6), darkStone);
      lintel.position.set(gx - 0.6, gy0 + 1.5 + P.DOOR_H + 0.4, 0); ext.add(lintel);
    const sun = new THREE.Mesh(new THREE.CylinderGeometry(1.1, 1.1, 0.3, 14), goldMat);   // 문 위 황금 태양
    sun.rotation.z = Math.PI / 2; sun.position.set(gx - 1.5, gy0 + 1.5 + P.DOOR_H + 0.4, 0); ext.add(sun);
  }

  const buriedY = site.groundY + P.TIP_SHOW - H;   // 묻혀 있을 때 그룹 높이 (꼭대기돌만 보이게)
  const risenY = site.baseY;
  ext.position.set(site.x, buriedY, site.z);

  // ---- 횃불 막대기 12개 (불 없음) ----
  const woodMat = new THREE.MeshLambertMaterial({ color: 0x4a3420 });
  const ragMat = new THREE.MeshLambertMaterial({ color: 0x6e5c46 });
  const ironMat = new THREE.MeshLambertMaterial({ color: 0x2c2a28 });
  const wrapMat = new THREE.MeshLambertMaterial({ color: 0xb9a888 });
  const headMat = new THREE.MeshLambertMaterial({ color: 0xcbb994, emissive: 0x2a2014 });
  const headBandMat = new THREE.MeshLambertMaterial({ color: 0xa08c68 });
  const eyeMat = new THREE.MeshBasicMaterial({ color: 0x802010 });
  const poleGeo = new THREE.CylinderGeometry(0.16, 0.22, P.TORCH_H, 7);
  const cupGeo = new THREE.CylinderGeometry(0.42, 0.26, 0.5, 8);
  const ragGeo = new THREE.IcosahedronGeometry(0.34, 0);
  const wrapGeo = new THREE.CylinderGeometry(0.24, 0.24, 0.35, 8);
  const headGeo = new THREE.SphereGeometry(0.5, 12, 9); headGeo.scale(0.86, 1.06, 0.92);
  const bandGeo = new THREE.TorusGeometry(0.5, 0.045, 5, 14);
  const eyeGeo = new THREE.BoxGeometry(0.15, 0.1, 0.06);
  const torches = torchPos.map((tp) => {
    const g = new THREE.Group();
    g.position.set(tp.x, tp.y, tp.z);
    const pole = new THREE.Mesh(poleGeo, woodMat); pole.position.y = P.TORCH_H / 2 - 0.3; pole.rotation.z = (rnd01(tp.i, 3) - 0.5) * 0.06;
    const wrap = new THREE.Mesh(wrapGeo, wrapMat); wrap.position.y = P.TORCH_H * 0.72;
    const cup = new THREE.Mesh(cupGeo, ironMat); cup.position.y = P.TORCH_H - 0.05;
    const rag = new THREE.Mesh(ragGeo, ragMat); rag.position.y = P.TORCH_H + 0.28; rag.scale.set(1, 1.15, 1);
    const head = new THREE.Group(); head.position.y = P.TORCH_H + 0.62; head.rotation.y = -Math.PI / 2; head.visible = false;
    const skull = new THREE.Mesh(headGeo, headMat); head.add(skull);
    for (let k = 0; k < 4; k++) { const b = new THREE.Mesh(bandGeo, headBandMat); b.position.y = -0.3 + k * 0.22; b.rotation.x = Math.PI / 2 + (rnd01(tp.i, k) - 0.5) * 0.5; b.rotation.y = (rnd01(tp.i, k + 9) - 0.5) * 0.5; b.scale.setScalar(0.92 - Math.abs(k - 1.5) * 0.08); head.add(b); }
    for (const sx of [-0.17, 0.17]) { const e = new THREE.Mesh(eyeGeo, eyeMat); e.position.set(sx, 0.12, 0.45); head.add(e); }
    g.add(pole, wrap, cup, rag, head);
    outside.add(g);
    return { i: tp.i, g, head, x: tp.x, y: tp.y, z: tp.z };
  });

  // ---- 모래먼지 ----
  const DUST_N = 420;
  const dustGeo = new THREE.BufferGeometry();
  const dPos = new Float32Array(DUST_N * 3), dVel = new Float32Array(DUST_N * 3), dLife = new Float32Array(DUST_N);
  dustGeo.setAttribute('position', new THREE.BufferAttribute(dPos, 3));
  const dustTex = canvasTex(64, 64, softSprite); dustTex.wrapS = dustTex.wrapT = THREE.ClampToEdgeWrapping;
  const dust = new THREE.Points(dustGeo, new THREE.PointsMaterial({ size: 14, map: dustTex, transparent: true, opacity: 0.38, depthWrite: false, color: 0xd9c08a, sizeAttenuation: true }));
  dust.frustumCulled = false; dust.visible = false; outside.add(dust);
  for (let i = 0; i < DUST_N; i++) { dLife[i] = -Math.random() * 3; dPos[i * 3 + 1] = -9999; }
  function spawnDust(i) {
    const side = Math.floor(Math.random() * 4), t = (Math.random() * 2 - 1) * B, out = B + Math.random() * 10 - 2;
    let x = site.x, z = site.z;
    if (side === 0) { x += -out; z += t; } else if (side === 1) { x += out; z += t; } else if (side === 2) { z += -out; x += t; } else { z += out; x += t; }
    dPos[i * 3] = x; dPos[i * 3 + 1] = T.height(x, z) + 0.5; dPos[i * 3 + 2] = z;
    const dx = x - site.x, dz = z - site.z, l = Math.hypot(dx, dz) || 1;
    dVel[i * 3] = dx / l * (1 + Math.random() * 3); dVel[i * 3 + 1] = 3 + Math.random() * 8; dVel[i * 3 + 2] = dz / l * (1 + Math.random() * 3);
    dLife[i] = 2.5 + Math.random() * 3.5;
  }

  // ---- 울리는 소리 (낮게 웅웅거리는 소리를 직접 만들어요) ----
  let aud = null;
  function rumbleSound(level) {
    try {
      if (!aud) {
        if (level <= 0.01) return;
        const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return;
        const ctx = new AC();
        const len = ctx.sampleRate * 3, buf = ctx.createBuffer(1, len, ctx.sampleRate), d = buf.getChannelData(0);
        let last = 0; for (let i = 0; i < len; i++) { last = (last + 0.02 * (Math.random() * 2 - 1)) / 1.02; d[i] = last * 3.5; }   // 갈색 소음 (낮은 소리가 센 소음)
        const src = ctx.createBufferSource(); src.buffer = buf; src.loop = true;
        const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 120;
        const gain = ctx.createGain(); gain.gain.value = 0;
        src.connect(lp); lp.connect(gain); gain.connect(ctx.destination); src.start();
        aud = { ctx, gain };
      }
      if (aud.ctx.state === 'suspended') aud.ctx.resume();
      aud.gain.gain.setTargetAtTime(Math.min(1, level) * 0.9, aud.ctx.currentTime, 0.15);
    } catch (e) { /* 소리가 안 나도 게임은 그대로 */ }
  }

  // ================= 땅 밑 미로 (처음 들어갈 때 만들어요) =================
  let inner = null, innerBuilt = false, flames = [], flameT = 0, pha = null, phaState = 'sleep', phaPlaying = false;
  function buildInterior() {
    innerBuilt = true;
    inner = new THREE.Group();
    inner.userData.keepInCave = true;   // 안에서 그릴 때 숨겨지지 않게 (main.js)
    inner.visible = false;
    scene.add(inner);
    const Y = layout.Y, TILE = layout.TILE, G = layout.G;
    const wallTex = canvasTex(256, 256, wallArt), floorTex = canvasTex(128, 128, floorArt), roomTex = canvasTex(256, 256, roomFloorArt), ceilTex = canvasTex(128, 128, ceilArt);
    const mk = (tex) => new THREE.MeshBasicMaterial({ map: tex, vertexColors: true, side: THREE.DoubleSide });
    const batches = { wall: { pos: [], col: [], uv: [], mat: mk(wallTex) }, floor: { pos: [], col: [], uv: [], mat: mk(floorTex) }, room: { pos: [], col: [], uv: [], mat: mk(roomTex) }, ceil: { pos: [], col: [], uv: [], mat: mk(ceilTex) } };
    const tmp = [0, 0, 0], GAIN = 1.7;
    function quad(b, p0, p1, p3, n, nu, nv, uS = 1, vS = 1) {   // p0 → p1 가 u 방향, p0 → p3 가 v 방향
      const at = (u, v) => [p0[0] + (p1[0] - p0[0]) * u + (p3[0] - p0[0]) * v, p0[1] + (p1[1] - p0[1]) * u + (p3[1] - p0[1]) * v, p0[2] + (p1[2] - p0[2]) * u + (p3[2] - p0[2]) * v];
      const push = (u, v) => {
        const p = at(u, v);
        bakeInteriorLight(layout, p[0], p[1], p[2], n[0], n[1], n[2], tmp);
        b.pos.push(p[0], p[1], p[2]); b.col.push(tmp[0] * GAIN, tmp[1] * GAIN, tmp[2] * GAIN); b.uv.push(u * uS, v * vS);
      };
      for (let i = 0; i < nu; i++) for (let j = 0; j < nv; j++) {
        const u0 = i / nu, u1 = (i + 1) / nu, v0 = j / nv, v1 = (j + 1) / nv;
        push(u0, v0); push(u1, v0); push(u1, v1);
        push(u0, v0); push(u1, v1); push(u0, v1);
      }
    }
    for (let i = 0; i < G; i++) for (let j = 0; j < G; j++) {
      const cx = layout.tileCx(i), cz = layout.tileCz(j), x0 = cx - TILE / 2, x1 = cx + TILE / 2, z0 = cz - TILE / 2, z1 = cz + TILE / 2;
      if (layout.isOpenT(i, j)) {
        const room = layout.inRoomT(i, j), h = room ? P.ROOM_H : P.WALL_H;
        quad(room ? batches.room : batches.floor, [x0, Y, z0], [x1, Y, z0], [x0, Y, z1], [0, 1, 0], 3, 3);
        quad(batches.ceil, [x0, Y + h, z0], [x1, Y + h, z0], [x0, Y + h, z1], [0, -1, 0], 3, 3);
      } else {
        for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {   // 복도 쪽을 보는 벽 면만
          if (!layout.isOpenT(i + di, j + dj)) continue;
          const h = layout.inRoomT(i + di, j + dj) ? P.ROOM_H : P.WALL_H, nv = h > 15 ? 6 : 4;
          if (di) { const x = cx + di * TILE / 2; quad(batches.wall, [x, Y, z0], [x, Y, z1], [x, Y + h, z0], [-di, 0, 0], 3, nv); }
          else { const z = cz + dj * TILE / 2; quad(batches.wall, [x0, Y, z], [x1, Y, z], [x0, Y + h, z], [0, 0, -dj], 3, nv); }
        }
      }
    }
    for (const k of Object.keys(batches)) {
      const b = batches[k]; if (!b.pos.length) continue;
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(b.pos, 3));
      g.setAttribute('color', new THREE.Float32BufferAttribute(b.col, 3));
      g.setAttribute('uv', new THREE.Float32BufferAttribute(b.uv, 2));
      const m = new THREE.Mesh(g, b.mat); m.frustumCulled = false; inner.add(m);
    }

    // ---- 벽 횃불 (불꽃은 살랑살랑) ----
    const brkMat = new THREE.MeshLambertMaterial({ color: 0x2a2018 }), flameMat = new THREE.MeshBasicMaterial({ color: 0xffa233 }), coreMat = new THREE.MeshBasicMaterial({ color: 0xffe08a });
    const stickGeo = new THREE.CylinderGeometry(0.1, 0.14, 1.5, 6), flameGeo = new THREE.ConeGeometry(0.34, 0.95, 6), coreGeo = new THREE.ConeGeometry(0.17, 0.55, 5);
    for (const t of layout.wallTorches) {
      const g = new THREE.Group(); g.position.set(t.x - t.di * 0.1, t.y, t.z - t.dj * 0.1);
      const st = new THREE.Mesh(stickGeo, brkMat); st.position.y = -0.4; g.add(st);
      const f = new THREE.Mesh(flameGeo, flameMat); f.position.y = 0.75; const c = new THREE.Mesh(coreGeo, coreMat); c.position.y = 0.62;
      g.add(f, c); inner.add(g); flames.push({ f, c, ph: Math.random() * TAU });
    }

    // ---- 파라오의 방 장식 ----
    const sand = new THREE.MeshLambertMaterial({ color: 0xcaa86c, emissive: 0x3a2a14 });
    const gold = new THREE.MeshLambertMaterial({ color: 0xf0c04a, emissive: 0x7a5410 });
    const lapis = new THREE.MeshLambertMaterial({ color: 0x2a4fc0, emissive: 0x0e2260 });
    const blackM = new THREE.MeshLambertMaterial({ color: 0x1b1a22, emissive: 0x08080c });
    const blue = new THREE.MeshBasicMaterial({ color: 0x66f0ff }), blue2 = new THREE.MeshBasicMaterial({ color: 0xcffaff });
    const RH = P.ROOM_H;
    for (const p of layout.pillars) {
      const g = new THREE.Group(); g.position.set(p.x, Y, p.z);
      if (p.kind === 'coffin') continue;   // 관은 pharaoh.js 가 그려요
      if (p.kind === 'column') {
        const sh = new THREE.Mesh(new THREE.CylinderGeometry(1.0, 1.15, RH - 1.5, 10), sand); sh.position.y = (RH - 1.5) / 2 + 0.5; g.add(sh);
        const base = new THREE.Mesh(new THREE.BoxGeometry(3, 0.7, 3), sand); base.position.y = 0.35; g.add(base);
        const cap = new THREE.Mesh(new THREE.BoxGeometry(3.2, 1.1, 3.2), sand); cap.position.y = RH - 0.55; g.add(cap);
        for (const yy of [0.22, 0.5, 0.78]) { const r = new THREE.Mesh(new THREE.CylinderGeometry(1.08, 1.08, 0.35, 10), gold); r.position.y = RH * yy; g.add(r); }
      } else if (p.kind === 'brazier') {
        const ped = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.5, 2.0, 8), gold); ped.position.y = 1.0; g.add(ped);
        const bowl = new THREE.Mesh(new THREE.CylinderGeometry(0.85, 0.4, 0.6, 10), gold); bowl.position.y = 2.2; g.add(bowl);
        const fl = new THREE.Mesh(new THREE.ConeGeometry(0.55, 1.5, 7), blue); fl.position.y = 3.2; g.add(fl);
        const co = new THREE.Mesh(new THREE.ConeGeometry(0.28, 0.9, 6), blue2); co.position.y = 2.95; g.add(co);
        flames.push({ f: fl, c: co, ph: Math.random() * TAU, base: 3.2, cbase: 2.95 });
      } else if (p.kind === 'throne') {
        for (let s = 0; s < 3; s++) { const st = new THREE.Mesh(new THREE.BoxGeometry(9 - s * 2, 0.45, 7 - s * 1.5), s % 2 ? gold : sand); st.position.set(0, 0.22 + s * 0.45, 0.8); g.add(st); }
        const seat = new THREE.Mesh(new THREE.BoxGeometry(3.2, 1.2, 2.8), gold); seat.position.set(0, 2.0, 0); g.add(seat);
        const back = new THREE.Mesh(new THREE.BoxGeometry(3.4, 6.5, 0.7), gold); back.position.set(0, 4.7, -1.3); g.add(back);
        const inlay = new THREE.Mesh(new THREE.BoxGeometry(2.2, 4.4, 0.8), lapis); inlay.position.set(0, 4.7, -1.28); g.add(inlay);
        for (const sx of [-1, 1]) {
          const arm = new THREE.Mesh(new THREE.BoxGeometry(0.7, 1.4, 2.8), gold); arm.position.set(sx * 1.85, 2.6, 0); g.add(arm);
          const wing = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.5, 0.5), gold); wing.position.set(sx * 2.7, 7.6, -1.3); wing.rotation.z = sx * 0.35; g.add(wing);
        }
        const sun = new THREE.Mesh(new THREE.CylinderGeometry(0.9, 0.9, 0.35, 14), gold); sun.rotation.x = Math.PI / 2; sun.position.set(0, 8.4, -1.3); g.add(sun);
        g.rotation.y = 0;   // 남쪽(+z)을 바라봄
      }
      inner.add(g);
    }
    // 파라오 + 관
    pha = createPharaohSet({ layout });
    inner.add(pha.group);
    if (phaState === 'awake') pha.setAwakeNow(), addPharaohSolid();
  }
  let phaSolid = false, lastCombat = null, appliedCombat = null;
  function addPharaohSolid() {   // 서 있는 파라오는 통과 못 해요
    if (phaSolid) return;
    phaSolid = true;
    const s = pha.standPos();
    layout.pillars.push({ x: s.x, z: s.z, r: 2.1, kind: 'pharaoh' });
  }

  // ================= 상태 · 매 프레임 =================
  let curPhase = pyramidPhase(-1), inside = false;
  const elapsedNow = () => (state === 'idle' ? -1 : (performance.now() - recvAt) / 1000 + riseAt);
  function setState(d) {
    if (!d) return;
    const was = state;
    state = d.state === 'rising' || d.state === 'risen' ? d.state : 'idle';
    slotsNow = Array.isArray(d.slots) ? d.slots.slice(0, P.SLOTS) : slotsNow;
    riseAt = state === 'idle' ? 0 : Number(d.elapsed) || 0;
    recvAt = performance.now();
    for (const t of torches) t.head.visible = !!slotsNow[t.i];
    if (d.pha) setPharaohState(d.pha);
    return { was, now: state };
  }
  const filled = () => slotsNow.filter(Boolean).length;

  // ---- 파라오 ----
  function setPharaohState(s) {   // 서버가 알려주는 상태: 'sleep' | 'awake'
    phaState = s === 'awake' ? 'awake' : 'sleep';
    if (!pha || phaPlaying) return;
    if (phaState === 'awake' && pha.state === 'sleep') { pha.setAwakeNow(); addPharaohSolid(); }
    else if (phaState === 'sleep' && pha.state !== 'sleep') { pha.setSleep(); const k = layout.pillars.findIndex((q) => q.kind === 'pharaoh'); if (k >= 0) layout.pillars.splice(k, 1); phaSolid = false; }
  }
  // 깨어나는 연출을 시작 (컷씬은 main.js 가 따로 틀어요). 안쪽이 아직 안 만들어졌으면 만들어요
  function playPharaoh() {
    if (!innerBuilt) buildInterior();
    phaState = 'awake'; phaPlaying = true;
    pha.play();
    setTimeout(() => { phaPlaying = false; if (phaState === 'awake') addPharaohSolid(); }, PHARAOH_SEQ.DUR * 1000);
  }
  const pharaohShot = (t, cam) => pha.cutShot(t, cam);
  // 관 사정거리 안이고 아직 자고 있으면 true (main.js 가 서버에 "깨워도 돼?" 하고 물어요)
  function pharaohWakeReady(x, z) {
    if (!inside || phaState !== 'sleep' || state !== 'risen') return false;
    return Math.hypot(x - layout.coffin.x, z - layout.coffin.z) < P.WAKE_DIST;
  }
  const nearCoffin = (x, z, r) => Math.hypot(x - layout.coffin.x, z - layout.coffin.z) < r;

  // ---- 피라미드가 솟아오를 때 컷씬 카메라 (12번째 머리가 올라간 뒤 시간 = 피라미드 시간표 그대로) ----
  const RISE_CUT_DUR = 23.4;
  const lookY = (frac) => { const hv = ext.position.y + H - site.groundY; return site.groundY + hv * frac; };
  const gclamp = (v) => { v.y = Math.max(v.y, T.height(v.x, v.z) + 1.6); return v; };
  function riseShot(t, cam) {
    const e = clamp(elapsedNow(), 0, 24);
    const tc = torchPos[5], tc2 = torchPos[6];
    const sx = site.x, sz = site.z;
    const L = (a, b, u) => a + (b - a) * u, ss = (u) => { u = clamp(u, 0, 1); return u * u * (3 - 2 * u); };
    const shotAt = (tt, out) => {
      if (tt < 5.5) {   // 1) 횃불 줄의 불타는 눈 → 묻힌 꼭대기돌
        const u = ss(tt / 5.5);
        out.pos.set(L(tc.x - 16, tc.x - 7.5, u), tc.y + L(3.3, 2.4, u), L(tc.z + 20, tc.z + 8, u));
        out.look.set(L(tc.x, sx, ss((tt - 1.5) / 4)), L(tc.y + 4.3, site.groundY + 16, ss((tt - 1.5) / 4)), L(tc.z, sz, ss((tt - 1.5) / 4)));
        out.shake = 0.06 + 0.12 * u;
      } else if (tt < 11.5) {   // 2) 낮게 깔린 와이드: 땅이 갈라지며 솟기 시작
        const u = ss((tt - 5.5) / 6), a = L(3.55, 4.05, u);
        out.pos.set(sx + Math.cos(a) * 185, site.groundY + L(2.2, 8, u), sz + Math.sin(a) * 185);
        out.look.set(sx, lookY(0.42), sz); out.shake = 0.22;
      } else if (tt < 17.5) {   // 3) 크레인 업: 솟는 벽면을 따라 올라감
        const u = ss((tt - 11.5) / 6), a = L(4.05, 3.75, u), rr = L(150, 215, u);
        out.pos.set(sx + Math.cos(a) * rr, site.groundY + L(8, 80, u), sz + Math.sin(a) * rr);
        out.look.set(sx, lookY(L(0.45, 0.66, u)), sz); out.shake = L(0.2, 0.1, u);
      } else {   // 4) 멀리서 한눈에: 다 솟고 먼지가 가라앉음
        const u = ss((tt - 17.5) / 6.5);
        out.pos.set(sx - L(230, 330, u), site.groundY + L(78, 112, u), sz + L(180, 240, u));
        out.look.set(sx, lookY(0.7), sz); out.shake = L(0.1, 0.03, u);
      }
      gclamp(out.pos);
    };
    shotAt(t, cam);
    // 샷 사이 0.4초 이어 붙임
    for (const b of [5.5, 11.5, 17.5]) if (t > b - 0.4 && t < b) { const o = riseShot._o || (riseShot._o = { pos: new THREE.Vector3(), look: new THREE.Vector3(), shake: 0 }); shotAt(b + 0.001, o); const k = ss(1 - (b - t) / 0.4); cam.pos.lerp(o.pos, k); cam.look.lerp(o.look, k); cam.shake = L(cam.shake, o.shake, k); }
    // 땅이 쿵쿵 울리는 순간 (머리 12개가 차는 순간 · 솟기 시작)
    if (e > 3.8 && e < 5.2) cam.shake += 0.25 * Math.exp(-(e - 3.8) * 1.2);
    return cam;
  }

  const _o = { x: 0, y: 0, z: 0 };
  function shakeOffset(px, pz) {
    const k = curPhase.shake;
    if (k <= 0.001) return null;
    const dist = Math.hypot(px - site.x, pz - site.z);
    const fall = clamp(1 - (dist - 90) / 650, 0, 1);
    const a = k * fall * 0.6;
    if (a < 0.004) return null;
    const t = performance.now() / 1000;
    _o.x = (Math.sin(t * 47) + 0.6 * Math.sin(t * 29.3 + 1)) * a;
    _o.y = Math.sin(t * 61 + 2) * a * 0.8;
    _o.z = (Math.sin(t * 41 + 3) + 0.6 * Math.sin(t * 23.7)) * a;
    return _o;
  }

  function update(dt, px, pz) {
    const el = elapsedNow();
    curPhase = pyramidPhase(el);
    // 솟는 높이 (끝나면 제자리에 딱 맞춤)
    const rise = state === 'risen' ? 1 : curPhase.rise;
    ext.position.y = buriedY + (risenY - buriedY) * rise;
    // 눈이 붉게 달아올라요
    eyeMat.color.setHex(curPhase.started || state !== 'idle' ? 0xff3a1c : 0x802010);
    capGlow.visible = state === 'idle';
    capGlow.scale.setScalar(1 + 0.2 * Math.sin(performance.now() / 400));
    // 모래먼지
    const dl = state === 'risen' && !curPhase.started ? 0 : curPhase.dust;
    dust.visible = dl > 0.01 || dust.userData.alive;
    if (dust.visible) {
      let alive = 0;
      for (let i = 0; i < DUST_N; i++) {
        if (dLife[i] > 0) {
          dLife[i] -= dt; dPos[i * 3] += dVel[i * 3] * dt; dPos[i * 3 + 1] += dVel[i * 3 + 1] * dt; dPos[i * 3 + 2] += dVel[i * 3 + 2] * dt;
          dVel[i * 3 + 1] *= 1 - dt * 0.35; alive++;
          if (dLife[i] <= 0) dPos[i * 3 + 1] = -9999;
        } else {
          dLife[i] += dt;
          if (dLife[i] >= 0 && Math.random() < dl * 0.35) spawnDust(i);
        }
      }
      dust.userData.alive = alive > 0;
      dustGeo.attributes.position.needsUpdate = true;
    }
    // 울리는 소리
    const dist = Math.hypot(px - site.x, pz - site.z);
    const level = curPhase.shake * clamp(1 - (dist - 90) / 650, 0, 1);
    if (level > 0.01 || aud) rumbleSound(level);
    // 안쪽 불꽃 · 파라오
    if (inside && inner) {
      if (pha) {
        if (lastCombat !== appliedCombat) { appliedCombat = lastCombat; pha.setCombat(lastCombat); }   // 서버가 보낸 파라오 싸움 상태
        pha.update(dt, px, pz);
        if (phaSolid) {   // 싸우는 동안엔 몸 자리(통과 못 하는 원)가 파라오를 따라다녀요. 죽었거나 사라졌으면 통과할 수 있어요
          const pil = layout.pillars.find((q) => q.kind === 'pharaoh'), cp = pha.combatPos();
          if (pil && cp) { pil.x = cp.x; pil.z = cp.z; pil.r = cp.dead || cp.hidden ? 0.01 : 2.1; }
        }
      }
      flameT += dt;
      for (const f of flames) {
        const s = 1 + 0.22 * Math.sin(flameT * 11 + f.ph) + 0.1 * Math.sin(flameT * 23 + f.ph * 2);
        f.f.scale.set(1 / s * 0.9 + 0.1, s, 1 / s * 0.9 + 0.1); f.c.scale.set(1, 0.9 + (s - 1) * 1.4, 1);
        if (f.base) { f.f.position.y = f.base + (s - 1) * 0.4; }
      }
    }
  }

  function setInside(v) {
    inside = !!v;
    if (inside && !innerBuilt) buildInterior();
    if (inner) inner.visible = inside;
  }

  // ---- 상호작용 / 충돌 ----
  function nearestTorch(x, z) {
    let best = null, bd = P.TORCH_REACH;
    for (const t of torches) { const d = Math.hypot(x - t.x, z - t.z); if (d < bd) { bd = d; best = t; } }
    return best ? { i: best.i, x: best.x, y: best.y + P.TORCH_H + 1.3, z: best.z, filled: !!slotsNow[best.i], by: slotsNow[best.i] } : null;
  }
  const solid = () => state !== 'idle';
  // 다 솟은 뒤에는 겉 비탈을 걸어 올라갈 수 있어요. 낮은 곳의 문간 건물만 막혀요
  const collide = (x, z, r, y = 0) => {
    if (!solid()) return { x, z };
    if (state !== 'risen') return pyramidCollide(site, x, z, r);
    const P = PYRAMID, gw = P.GATE_HALF_W + r, x0 = site.x - P.HALF - P.GATE_FRONT - r, x1 = site.x - P.HALF + P.GATE_DEPTH, dz = z - site.z;
    if (y > site.baseY + P.GATE_H - 1 || x <= x0 || x >= x1 || Math.abs(dz) >= gw) return { x, z };
    if (x - x0 < gw - Math.abs(dz)) return { x: x0, z };
    return { x, z: site.z + (dz < 0 ? -gw : gw) };
  };
  const surface = (x, z) => {
    if (state !== 'risen') return -Infinity;
    const d = Math.max(Math.abs(x - site.x), Math.abs(z - site.z));
    return d >= PYRAMID.HALF ? -Infinity : site.baseY + PYRAMID.HEIGHT * (1 - Math.max(d, 1.5) / PYRAMID.HALF);
  };
  const gateOpen = () => state === 'risen' && curPhase.done;

  return {
    site, layout, gate, torches, outside, eject: (x, z) => pyramidEjectPoint(site, x, z), setState, update, setInside, shakeOffset, nearestTorch, collide, surface, filled,
    get state() { return state; }, get phase() { return curPhase; }, gateOpen,
    riseShot, RISE_CUT_DUR, setPharaohState, playPharaoh, pharaohShot, pharaohWakeReady, nearCoffin, PHARAOH_DUR: PHARAOH_SEQ.DUR,
    setPharaohCombat(a) { lastCombat = a; },   // 서버 파라오 스냅샷 (빈 배열 = 싸움 없음)
    get pharaohState() { return phaState; }, get pharaohPlaying() { return phaPlaying; }, get pharaoh() { return pha; },
    get inner() { return inner; },
    interiorAmbient: [0.42, 0.34, 0.22],
  };
}
