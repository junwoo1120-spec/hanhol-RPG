// 콜로세움: 맵 끝 산맥 밖에 따로 떠 있는 대결장. 위치·크기는 서버(server.js)와 화면이 같이 써요.
export const COL = { X: 4000, Z: 0, Y: 740, R: 110, PAD: 60, PAD_R: 4.5 };
export const inColosseum = (x) => x > 3000;
export const COL_PORTAL = { id: 'colosseum', name: '콜로세움', icon: '⚔️', color: 0xff4455, x: COL.X, z: COL.Z + COL.R - 20, y: COL.Y, rot: Math.PI,
  arrive: { x: COL.X, y: COL.Y, z: COL.Z + COL.R - 28, yaw: 0 } };

export function createColosseum(THREE, scene) {
  const g = new THREE.Group();
  g.position.set(COL.X, COL.Y, COL.Z);
  const mat = (color, emissive = 0) => new THREE.MeshLambertMaterial({ color, emissive, side: THREE.DoubleSide });
  const add = (geo, m, x = 0, y = 0, z = 0) => { const o = new THREE.Mesh(geo, m); o.position.set(x, y, z); g.add(o); return o; };
  add(new THREE.CylinderGeometry(COL.R + 2, COL.R - 6, 42, 64), mat(0xc2a474, 0x2a2014), 0, -21.02, 0);   // 모래 바닥
  const stone = mat(0x9b8b72, 0x241f18), dark = mat(0x6f624f, 0x17130e);
  for (let i = 0; i < 3; i++) add(new THREE.CylinderGeometry(COL.R + 6 + i * 6, COL.R + 2 + i * 6, 4, 64, 1, true), i % 2 ? dark : stone, 0, 2 + i * 4, 0);   // 계단식 관중석
  const pillar = new THREE.CylinderGeometry(1.6, 1.9, 22, 8), arch = new THREE.BoxGeometry(17, 3, 3);
  for (let i = 0; i < 48; i++) {
    const a = (i / 48) * Math.PI * 2, r = COL.R + 20;
    add(pillar, stone, Math.sin(a) * r, 11, Math.cos(a) * r);
    const b = a + Math.PI / 48, t = add(arch, dark, Math.sin(b) * r, 23, Math.cos(b) * r);
    t.rotation.y = b;
  }
  for (const [sx, color] of [[-1, 0x33aaff], [1, 0xff4455]]) {   // 양 끝 빛나는 발판
    const glow = new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.85 });
    add(new THREE.CylinderGeometry(COL.PAD_R, COL.PAD_R, 0.15, 32), glow, sx * COL.PAD, 0.08, 0);
    add(new THREE.CylinderGeometry(COL.PAD_R, COL.PAD_R, 9, 32, 1, true), new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.18, side: THREE.DoubleSide, depthWrite: false }), sx * COL.PAD, 4.5, 0);
  }
  scene.add(g);
  return g;
}
