import * as THREE from 'three';
import { VILLAGE } from './terrain.js';
import { buildVillageRoads } from './village-roads.js';
import { buildGate } from './village-gate.js';

// 시작마을 터를 선으로만 표시 + 돌길·횃불(village-roads.js) + 큰 푸른 포탈(village-gate.js)
export function buildVillage(scene) {
  const y = VILLAGE.h + 0.12;
  const mat = new THREE.MeshBasicMaterial({
    color: 0xfff3d0,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  });
  const group = new THREE.Group();

  function line(x1, z1, x2, z2, width) {
    const len = Math.hypot(x2 - x1, z2 - z1);
    const m = new THREE.Mesh(new THREE.BoxGeometry(len, 0.08, width), mat);
    m.position.set((x1 + x2) / 2, y, (z1 + z2) / 2);
    m.rotation.y = -Math.atan2(z2 - z1, x2 - x1);
    group.add(m);
  }

  function rect(cx, cz, w, d, rot) {
    const cos = Math.cos(rot), sin = Math.sin(rot);
    const pts = [[-w / 2, -d / 2], [w / 2, -d / 2], [w / 2, d / 2], [-w / 2, d / 2]]
      .map(([lx, lz]) => [cx + lx * cos - lz * sin, cz + lx * sin + lz * cos]);
    for (let i = 0; i < 4; i++) {
      const a = pts[i], b = pts[(i + 1) % 4];
      line(a[0], a[1], b[0], b[1], 0.5);
    }
  }

  const X = VILLAGE.x, Z = VILLAGE.z;

  // 바깥 원 (마을 경계)
  const R = 135, SEG = 72;
  for (let i = 0; i < SEG; i++) {
    const a1 = (i / SEG) * Math.PI * 2, a2 = ((i + 1) / SEG) * Math.PI * 2;
    line(X + Math.cos(a1) * R, Z + Math.sin(a1) * R,
         X + Math.cos(a2) * R, Z + Math.sin(a2) * R, 0.8);
  }

  // 집터 표시 선은 이제 필요 없음: 실제 건물이 buildings.js / village-layout.js 에서 그 자리에 세워짐

  scene.add(group);

  // 길·횃불·포탈은 하나가 고장 나도 게임이 멈추지 않게 따로 감쌈
  try { buildVillageRoads(scene); } catch (err) { console.error('마을 길/횃불 오류 (길·횃불만 끕니다):', err); }
  try { buildGate(scene); } catch (err) { console.error('포탈 오류 (포탈만 끕니다):', err); }
}
