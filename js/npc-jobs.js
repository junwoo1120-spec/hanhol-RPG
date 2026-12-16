import * as THREE from 'three';
import { jobNpcParts, PIVOT, PARENT, GROUP_SCALE } from './npc-jobs-spec.mjs';

// ============================================================
// 전직 NPC (전사·궁수·마법사·도적) 3D 조립 + 가만히 서 있는 움직임
//  - 참고 그림처럼 각이 진 로우폴리 모양: 둥근 부품도 면 수를 적게 깎고 flatShading(면마다 음영)으로 그려요. 얼굴 없는 마네킹 머리예요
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
    case 'sphere': return new THREE.SphereGeometry(a.r, 9, 7, a.phiStart || 0, a.phiLen === undefined ? Math.PI * 2 : a.phiLen, a.thetaStart || 0, a.thetaLen === undefined ? Math.PI : a.thetaLen);
    case 'box': return new THREE.BoxGeometry(a.w, a.h, a.d);
    case 'cyl': return new THREE.CylinderGeometry(a.rt, a.rb, a.h, 7, 1, !!a.open);
    case 'torus': return new THREE.TorusGeometry(a.R, a.r, 5, 14, a.arc === undefined ? Math.PI * 2 : a.arc);
    case 'lathe': return new THREE.LatheGeometry(a.pts.map(([r, y]) => new THREE.Vector2(r, y)), 10);
    case 'oct': return new THREE.OctahedronGeometry(a.r, 0);   // 수정(보석)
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
  const mats = new Map();
  const matOf = (c, dbl, glow) => {
    const k = c + (dbl ? 'd' : 's') + (glow ? 'g' : '');
    if (!mats.has(k)) mats.set(k, glow ? new THREE.MeshBasicMaterial({ color: c, side: dbl ? THREE.DoubleSide : THREE.FrontSide }) : new THREE.MeshLambertMaterial({ color: c, flatShading: true, side: dbl ? THREE.DoubleSide : THREE.FrontSide }));
    return mats.get(k);
  };
  const glowMeshes = [];
  for (const p of jobNpcParts(kind)) {
    const m = new THREE.Mesh(geometryOf(p), matOf(p.c, p.dbl, p.glow));
    const pv = pivotOf(p.g);
    m.position.set(p.pos[0] - pv[0], p.pos[1] - pv[1], p.pos[2] - pv[2]);
    if (p.quat) m.quaternion.set(p.quat[0], p.quat[1], p.quat[2], p.quat[3]);
    else if (p.rot) m.rotation.set(p.rot[0], p.rot[1], p.rot[2]);
    if (p.sc) m.scale.set(p.sc[0], p.sc[1], p.sc[2]);
    groups[p.g].add(m);
    if (p.glow) glowMeshes.push({ m, base: m.scale.clone() });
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
      for (let i = 0; i < glowMeshes.length; i++) {   // 빛나는 부품이 숨 쉬듯 맥동
        const g = glowMeshes[i], k = 1 + Math.sin(t * 2.6 + i * 1.3) * 0.08;
        g.m.scale.set(g.base.x * k, g.base.y * k, g.base.z * k);
      }
    },
  };
}
