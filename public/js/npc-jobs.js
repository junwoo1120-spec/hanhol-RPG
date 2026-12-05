import * as THREE from 'three';
import { jobNpcParts, METAL_COLORS, PIVOT, PARENT, GROUP_SCALE } from './npc-jobs-spec.mjs';

// ============================================================
// 전직 NPC (전사·궁수·마법사·도적) 3D 조립 + 가만히 서 있는 움직임
//  - 모습은 npc-jobs-spec.mjs 의 부품 목록. 여기서는 THREE 로 조립만 해요 (npc.js 의 이장과 같은 방식)
//  - 움직임: 숨쉬기, 왼팔 살랑, 고개 흔들림, 눈 깜빡임, 가까이 오면 몸을 돌려 바라봄, 빛나는 부품(마법 구슬)이 은은하게 맥동
//  - 머리 위에 [직업] 이름 표시
// 사용: const n = createJobNpc({ scene, x, y, z, ry, kind: 'warrior', label: '[전사] 교관 발도르', color: '#e8864a' });
//       매 프레임 n.update(dt, me)
// ============================================================

const damp = (cur, target, k, dt) => cur + (target - cur) * (1 - Math.exp(-k * dt));
const wrapPi = (a) => { while (a > Math.PI) a -= Math.PI * 2; while (a < -Math.PI) a += Math.PI * 2; return a; };

function geometryOf(p) {
  const a = p.a;
  switch (p.s) {
    case 'sphere': return new THREE.SphereGeometry(a.r, 22, 15, a.phiStart || 0, a.phiLen === undefined ? Math.PI * 2 : a.phiLen, a.thetaStart || 0, a.thetaLen === undefined ? Math.PI : a.thetaLen);
    case 'box': return new THREE.BoxGeometry(a.w, a.h, a.d);
    case 'cyl': return new THREE.CylinderGeometry(a.rt, a.rb, a.h, a.seg || 18, 1, !!a.open);
    case 'torus': return new THREE.TorusGeometry(a.R, a.r, 8, 28, a.arc === undefined ? Math.PI * 2 : a.arc);
    case 'lathe': return new THREE.LatheGeometry(a.pts.map(([r, y]) => new THREE.Vector2(r, y)), 28);
    default: return new THREE.BufferGeometry();
  }
}

function labelTexture(text, color) {
  const c = document.createElement('canvas');
  c.width = 512; c.height = 96;
  const g = c.getContext('2d');
  g.font = '700 44px "Galmuri11","Malgun Gothic",sans-serif';
  g.textAlign = 'center'; g.textBaseline = 'middle';
  g.lineJoin = 'round'; g.lineWidth = 10; g.strokeStyle = 'rgba(15,10,6,0.95)';
  g.strokeText(text, 256, 50);
  g.fillStyle = color || '#ffe9a8';
  g.fillText(text, 256, 50);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

const NPC_SCALE = 1.34;   // 이장·플레이어와 같은 키 (모델 높이 약 1.75 × 1.34 ≈ 2.4m)
export function createJobNpc({ scene, x, y, z, ry = 0, kind, label, color }) {
  const root = new THREE.Group();
  root.position.set(x, y, z);
  root.rotation.y = ry;
  root.scale.setScalar(NPC_SCALE);
  scene.add(root);

  const groups = { body: root };
  const pivotOf = (n) => (n === 'body' ? [0, 0, 0] : PIVOT[n]);
  for (const name of ['upper', 'head', 'armL', 'eyeL', 'eyeR']) {
    const g = new THREE.Group();
    const par = PARENT[name] || 'body', pp = pivotOf(par), pv = PIVOT[name];
    g.position.set(pv[0] - pp[0], pv[1] - pp[1], pv[2] - pp[2]);
    if (GROUP_SCALE[name]) g.scale.setScalar(GROUP_SCALE[name]);
    groups[par].add(g);
    groups[name] = g;
  }
  // 같은 그룹·같은 재질 종류의 부품은 하나로 합쳐서 그려요 (부품이 수백 개여도 NPC 한 명당 그리기 호출이 20~30개로 줄어요)
  const metal = new Set(METAL_COLORS);
  const buckets = new Map();
  const m4 = new THREE.Matrix4(), qt = new THREE.Quaternion(), eu = new THREE.Euler(), v3t = new THREE.Vector3(), s3t = new THREE.Vector3(), col = new THREE.Color();
  for (const p of jobNpcParts(kind)) {
    const geo = geometryOf(p);
    if (!geo.index) { geo.dispose(); continue; }
    const pv = pivotOf(p.g);
    if (p.quat) qt.set(p.quat[0], p.quat[1], p.quat[2], p.quat[3]);
    else if (p.rot) qt.setFromEuler(eu.set(p.rot[0], p.rot[1], p.rot[2], 'XYZ'));
    else qt.identity();
    m4.compose(v3t.set(p.pos[0] - pv[0], p.pos[1] - pv[1], p.pos[2] - pv[2]), qt, s3t.set(p.sc ? p.sc[0] : 1, p.sc ? p.sc[1] : 1, p.sc ? p.sc[2] : 1));
    geo.applyMatrix4(m4);
    col.set(p.c);
    const type = p.glow ? 'glow' : metal.has(p.c) ? 'metal' : 'cloth', key = p.g + '|' + type + '|' + (p.dbl ? 1 : 0);
    let bk = buckets.get(key);
    if (!bk) { bk = { g: p.g, type, dbl: !!p.dbl, pos: [], nor: [], col: [], idx: [], base: 0 }; buckets.set(key, bk); }
    const P = geo.attributes.position.array, N = geo.attributes.normal.array, I = geo.index.array, n = geo.attributes.position.count;
    for (let i = 0; i < P.length; i++) { bk.pos.push(P[i]); bk.nor.push(N[i]); }
    for (let i = 0; i < n; i++) bk.col.push(col.r, col.g, col.b);
    for (let i = 0; i < I.length; i++) bk.idx.push(I[i] + bk.base);
    bk.base += n;
    geo.dispose();
  }
  const glowMats = [];
  for (const bk of buckets.values()) {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(bk.pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(bk.nor, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(bk.col, 3));
    g.setIndex(bk.idx);
    g.computeBoundingSphere();
    const side = bk.dbl ? THREE.DoubleSide : THREE.FrontSide;
    const mat = bk.type === 'glow' ? new THREE.MeshBasicMaterial({ vertexColors: true, side })
      : bk.type === 'metal' ? new THREE.MeshPhongMaterial({ vertexColors: true, side, specular: 0x666666, shininess: 55 })
      : new THREE.MeshLambertMaterial({ vertexColors: true, side });
    if (bk.type === 'glow') glowMats.push(mat);
    const m = new THREE.Mesh(g, mat);
    m.frustumCulled = false;
    groups[bk.g].add(m);
  }

  // 머리 위 이름표 ([직업] 이름)
  const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: labelTexture(label || '', color), transparent: true, depthWrite: false }));
  sprite.scale.set(1.5, 0.28, 1);
  const labelY = kind === 'mage' ? 2.36 : 2.0;
  sprite.position.set(0, labelY, 0);
  root.add(sprite);

  const baseRy = ry;
  let t = Math.random() * 10, blinkIn = 2 + Math.random() * 2, blinking = 0;
  let bodyYaw = ry;

  return {
    group: root,
    kind, x, z,
    // me = { x, z } 플레이어 위치. 가까우면 몸을 돌려 바라봐요
    update(dt, me) {
      dt = Math.min(Math.max(dt, 0), 0.1);
      t += dt;
      const dx = me.x - x, dz = me.z - z, dist = Math.hypot(dx, dz);
      const want = dist < 7 ? Math.atan2(dx, dz) : baseRy;
      bodyYaw += wrapPi(want - bodyYaw) * (1 - Math.exp(-4 * dt));
      root.rotation.y = bodyYaw;
      groups.upper.position.y = PIVOT.upper[1] + Math.sin(t * 1.7) * 0.003;
      groups.armL.rotation.x = Math.sin(t * 1.25) * 0.035;
      groups.armL.rotation.z = Math.sin(t * 0.9) * 0.02;
      groups.head.rotation.y = Math.sin(t * 0.55) * 0.1;
      groups.head.rotation.z = Math.sin(t * 0.37) * 0.03;
      groups.head.rotation.x = dist < 4.5 ? damp(groups.head.rotation.x, 0.06, 3, dt) : damp(groups.head.rotation.x, 0, 3, dt);
      blinkIn -= dt;
      if (blinkIn <= 0) { blinking = 0.13; blinkIn = 2.5 + Math.random() * 3.5; }
      blinking = Math.max(0, blinking - dt);
      const ey = blinking > 0 ? 0.08 : 1;
      groups.eyeL.scale.y = ey;
      groups.eyeR.scale.y = ey;
      for (let i = 0; i < glowMats.length; i++) {   // 빛나는 부품이 숨 쉬듯 밝아졌다 어두워짐
        const k = 0.82 + Math.sin(t * 2.6 + i * 1.3) * 0.18;
        glowMats[i].color.setScalar(k);
      }
    },
  };
}
