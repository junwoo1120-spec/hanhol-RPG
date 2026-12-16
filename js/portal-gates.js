// 지형 포탈 (정글·화산·설원·사막): 돌 아치 + 소용돌이치는 빛의 면 + 횃불 + 떠오르는 빛 알갱이
// 시작마을의 큰 푸른 포탈은 village-gate.js 가 따로 만들어요. 여기는 마을 말고 나머지 포탈만 만들어요 (색은 지형마다 달라요).
// 사용: const gates = createPortalGates(scene, portals);  게임 루프에서 gates.update(dt)
import * as THREE from 'three';

export function createPortalGates(scene, portals) {
  const faces = [], glows = [], parts = [];
  const glowTex = (() => {
    const cv = document.createElement('canvas'); cv.width = cv.height = 128; const x = cv.getContext('2d');
    const g = x.createRadialGradient(64, 64, 0, 64, 64, 64); g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(0.4, 'rgba(255,255,255,0.45)'); g.addColorStop(1, 'rgba(255,255,255,0)');
    x.fillStyle = g; x.fillRect(0, 0, 128, 128); return new THREE.CanvasTexture(cv);
  })();
  const stone = (c) => new THREE.MeshStandardMaterial({ color: c, flatShading: true, roughness: 0.95, metalness: 0 });
  const STONES = [0x8a8c93, 0x7b7d84, 0x9a9ca3, 0x6f7178].map(stone);
  const OPEN_W = 6, POST_H = 4.6, BAND = 1.5, DEPTH = 2.0;

  for (const P of portals) {
    if (P.id === 'village') continue;
    const g = new THREE.Group(); g.position.set(P.x, P.y, P.z); g.rotation.y = P.rot;
    const col = new THREE.Color(P.color);
    let seed = (P.x * 31 + P.z * 17) | 0;
    const rnd = () => { seed = (seed * 1664525 + 1013904223) | 0; return ((seed >>> 0) % 1000) / 1000; };
    const block = (w, h, d, x, y, z, ry = 0, rz = 0) => {
      const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), STONES[Math.floor(rnd() * STONES.length)]);
      m.position.set(x, y, z); m.rotation.y = ry; m.rotation.z = rz; g.add(m); return m;
    };
    // 기둥 (돌을 쌓은 모양: 블록 여러 개 + 받침)
    const px = OPEN_W / 2 + BAND / 2;
    for (const sx of [-1, 1]) {
      block(BAND + 0.7, 0.9, DEPTH + 0.5, sx * px, 0.45, 0);   // 받침
      let y = 0.9;
      while (y < POST_H) { const h = 0.8 + rnd() * 0.4; block(BAND + (rnd() - 0.5) * 0.1, Math.min(h, POST_H - y + 0.05), DEPTH - 0.1 + rnd() * 0.15, sx * px + (rnd() - 0.5) * 0.08, y + h / 2, 0, (rnd() - 0.5) * 0.06); y += h; }
    }
    // 반원 아치 (쐐기 모양 블록을 둥글게)
    const R = OPEN_W / 2 + BAND / 2, N = 11;
    for (let i = 0; i < N; i++) {
      const a = Math.PI * (i + 0.5) / N, cx = Math.cos(a) * R, cy = POST_H + Math.sin(a) * R;
      const m = block(BAND + 0.1, Math.PI * R / N + 0.25, DEPTH, cx, cy, 0);
      m.rotation.z = a;   // 블록의 긴 쪽이 아치 접선 방향이 되도록
    }
    block(1.4, 1.2, DEPTH + 0.2, 0, POST_H + R + 0.45, 0);   // 맨 위 마루돌
    // 땅에 깔린 돌바닥 (둥글게)
    const pad = new THREE.Mesh(new THREE.CircleGeometry(5.2, 24), new THREE.MeshStandardMaterial({ color: 0x5d5f67, flatShading: true, roughness: 1, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }));
    pad.rotation.x = -Math.PI / 2; pad.position.set(0, 0.06, 3.0); g.add(pad);
    // 빛의 면 (아치 안쪽 모양: 아래 사각형 + 위 반원) + 소용돌이 셰이더
    const hw = OPEN_W / 2, shape = new THREE.Shape();
    shape.moveTo(-hw, 0); shape.lineTo(hw, 0); shape.lineTo(hw, POST_H);
    shape.absarc(0, POST_H, hw, 0, Math.PI, false); shape.lineTo(-hw, 0);
    const mat = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending,
      uniforms: { uT: { value: 0 }, uC: { value: col }, uCy: { value: POST_H * 0.55 }, uHw: { value: hw }, uHh: { value: (POST_H + hw) * 0.55 } },
      vertexShader: 'varying vec2 vP; void main(){ vP = position.xy; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: 'varying vec2 vP; uniform float uT; uniform vec3 uC; uniform float uCy; uniform float uHw; uniform float uHh;\n' +
        'void main(){ vec2 p = vec2(vP.x / uHw, (vP.y - uCy) / uHh); float r = length(p); float a = atan(p.y, p.x);\n' +
        ' float s = sin(a * 5.0 + r * 9.0 - uT * 2.6) * 0.5 + 0.5; float s2 = sin(a * 3.0 - r * 6.0 + uT * 1.8) * 0.5 + 0.5;\n' +
        ' float ring = smoothstep(0.25, 0.0, abs(fract(r * 3.0 - uT * 0.4) - 0.5) - 0.2);\n' +
        ' float k = mix(0.3, 1.0, s * s2) + ring * 0.25; float edge = smoothstep(1.25, 0.5, r);\n' +
        ' gl_FragColor = vec4(uC * k * 1.1 + vec3(0.12), (0.5 + 0.4 * s) * edge + 0.12); }',
    });
    const face = new THREE.Mesh(new THREE.ShapeGeometry(shape, 12), mat); face.position.z = 0.0; g.add(face); faces.push(mat);
    // 가운데 은은한 빛 + 양옆 횃불 불빛
    const mk = (size, op, x, y, z) => { const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, color: col, transparent: true, opacity: op, blending: THREE.AdditiveBlending, depthWrite: false })); s.scale.setScalar(size); s.position.set(x, y, z); g.add(s); glows.push({ s, base: op, size, ph: rnd() * 6 }); return s; };
    mk(9, 0.55, 0, POST_H * 0.8, 0.4);
    for (const sx of [-1, 1]) {
      const tb = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.14, 2.2, 6), new THREE.MeshStandardMaterial({ color: 0x5a3d26, flatShading: true }));
      tb.position.set(sx * (px + 1.6), 1.1, 1.6); g.add(tb);
      mk(2.6, 0.9, sx * (px + 1.6), 2.5, 1.6);
    }
    // 떠오르는 빛 알갱이
    const N2 = 36, pos = new Float32Array(N2 * 3), seeds = [];
    for (let i = 0; i < N2; i++) seeds.push({ x: (rnd() - 0.5) * OPEN_W * 0.9, p: rnd(), sp: 0.15 + rnd() * 0.25 });
    const pg = new THREE.BufferGeometry(); pg.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    const pts = new THREE.Points(pg, new THREE.PointsMaterial({ map: glowTex, color: col, size: 0.45, transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending, depthWrite: false })); pts.frustumCulled = false;
    g.add(pts); parts.push({ pg, seeds });
    scene.add(g);
  }

  let t = 0;
  function update(dt) {
    t += Math.min(dt, 0.1);
    for (const m of faces) m.uniforms.uT.value = t;
    for (const q of glows) { q.s.material.opacity = q.base * (0.8 + 0.2 * Math.sin(t * 6 + q.ph)); }
    for (const pp of parts) {
      const arr = pp.pg.attributes.position.array;
      pp.seeds.forEach((s, i) => { const ph = (s.p + t * s.sp) % 1; arr[i * 3] = s.x + Math.sin(t + i) * 0.2; arr[i * 3 + 1] = 0.3 + ph * (POST_H + 2); arr[i * 3 + 2] = 0.1 + Math.sin(t * 0.7 + i * 2) * 0.15; });
      pp.pg.attributes.position.needsUpdate = true;
    }
  }
  return { update };
}
