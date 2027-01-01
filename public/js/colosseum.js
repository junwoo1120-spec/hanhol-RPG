// 콜로세움: 맵 끝 산맥 밖에 따로 떠 있는 대결장. 위치·크기는 서버(server.js)와 화면이 같이 써요.
export const COL = { X: 4000, Z: 0, Y: 740, R: 110, PAD: 60, PAD_R: 4.5 };
export const inColosseum = (x) => x > 3000;
export const COL_PORTAL = { id: 'colosseum', name: '콜로세움', icon: '⚔️', color: 0xff4455, x: COL.X, z: COL.Z + COL.R - 20, y: COL.Y, rot: Math.PI,
  arrive: { x: COL.X, y: COL.Y, z: COL.Z + COL.R - 28, yaw: 0 } };

export function createColosseum(THREE, scene) {
  const g = new THREE.Group();
  g.position.set(COL.X, COL.Y, COL.Z);
  const add = (geo, m, x = 0, y = 0, z = 0) => { const o = new THREE.Mesh(geo, m); o.position.set(x, y, z); g.add(o); return o; };
  // 그림 파일 없이 캔버스로 텍스처를 만들어요 (모래 바닥 · 돌 벽돌)
  const texture = (draw, rx, ry) => {
    const cv = document.createElement('canvas'); cv.width = cv.height = 512;
    draw(cv.getContext('2d'));
    const t = new THREE.CanvasTexture(cv);
    t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(rx, ry); t.anisotropy = 8; t.colorSpace = THREE.SRGBColorSpace;
    return t;
  };
  const rnd = (n) => Math.random() * n;
  const speckle = (c, n, colors, size) => { for (let i = 0; i < n; i++) { c.fillStyle = colors[i % colors.length]; c.fillRect(rnd(512), rnd(512), 1 + rnd(size), 1 + rnd(size)); } };
  const sand = (c) => {
    c.fillStyle = '#c9a66b'; c.fillRect(0, 0, 512, 512);
    speckle(c, 9000, ['#b8935a', '#d9bb82', '#a8834e', '#e3c992'], 3);
    for (let i = 0; i < 70; i++) { c.fillStyle = i % 2 ? '#8f744a' : '#bda578'; c.beginPath(); c.ellipse(rnd(512), rnd(512), 2 + rnd(5), 2 + rnd(3), rnd(3), 0, 7); c.fill(); }
  };
  const brick = (base) => (c) => {
    c.fillStyle = '#4a4036'; c.fillRect(0, 0, 512, 512);
    for (let row = 0; row < 8; row++) for (let col = -1; col < 4; col++) {
      const x = col * 128 + (row % 2) * 64, y = row * 64, l = base + rnd(12) - 6;
      c.fillStyle = `hsl(34,20%,${l}%)`; c.fillRect(x + 3, y + 3, 122, 58);
      c.fillStyle = `hsl(36,24%,${l + 12}%)`; c.fillRect(x + 3, y + 3, 122, 5);
      c.fillStyle = `hsl(30,20%,${l - 14}%)`; c.fillRect(x + 3, y + 54, 122, 7);
    }
    speckle(c, 4000, ['rgba(0,0,0,.22)', 'rgba(255,240,210,.16)'], 4);
  };
  const mat = (map, glow = 0x333333) => new THREE.MeshLambertMaterial({ map, emissiveMap: map, emissive: glow, side: THREE.DoubleSide });
  const stoneTex = texture(brick(54), 40, 1), stone = mat(stoneTex), dark = mat(texture(brick(40), 44, 1));
  const wallMat = mat(texture(brick(50), 44, 3)), blockMat = mat(texture(brick(58), 1, 1));

  add(new THREE.CylinderGeometry(COL.R + 2, COL.R - 6, 42, 64), dark, 0, -21.02, 0);   // 받침
  add(new THREE.CircleGeometry(COL.R + 2, 96).rotateX(-Math.PI / 2), mat(texture(sand, 14, 14)), 0, 0.02, 0);   // 모래 바닥
  for (const [r0, r1] of [[COL.R - 5, COL.R - 2], [22, 24], [8, 9]]) add(new THREE.RingGeometry(r0, r1, 96).rotateX(-Math.PI / 2), blockMat, 0, 0.05, 0);   // 돌 테두리·중앙 문양
  for (let i = 0; i < 3; i++) {   // 계단식 관중석
    add(new THREE.CylinderGeometry(COL.R + 6 + i * 6, COL.R + 2 + i * 6, 5, 96, 1, true), i % 2 ? dark : stone, 0, 2.5 + i * 5, 0);
    add(new THREE.RingGeometry(COL.R + 5 + i * 6, COL.R + 8 + i * 6, 96).rotateX(-Math.PI / 2), blockMat, 0, 5 + i * 5, 0);
  }
  const R = COL.R + 22, H = 55;   // 높은 바깥 벽
  add(new THREE.CylinderGeometry(R, R, H, 96, 1, true), wallMat, 0, H / 2, 0);
  for (const y of [26, 40, H]) add(new THREE.TorusGeometry(R - 0.6, 1.1, 6, 96).rotateX(Math.PI / 2), blockMat, 0, y, 0);
  const pillar = new THREE.CylinderGeometry(2, 2.4, H, 10), merlon = new THREE.BoxGeometry(8, 6, 4), arch = new THREE.PlaneGeometry(7, 11);
  const shade = new THREE.MeshBasicMaterial({ color: 0x1b1410, side: THREE.DoubleSide }), fire = new THREE.MeshBasicMaterial({ color: 0xffa530 });
  const flag = new THREE.MeshBasicMaterial({ color: 0x9c1f27, side: THREE.DoubleSide }), banner = new THREE.PlaneGeometry(5, 14), flame = new THREE.ConeGeometry(1.1, 3, 8);
  const round = (geo, m, a, r, y) => { const o = add(geo, m, Math.sin(a) * r, y, Math.cos(a) * r); o.rotation.y = a; return o; };
  for (let i = 0; i < 40; i++) {
    const a = (i / 40) * Math.PI * 2, mid = a + Math.PI / 40;
    round(pillar, stone, a, R - 1.5, H / 2);
    round(merlon, blockMat, mid, R, H + 3);
    round(arch, shade, mid, R - 0.4, 33);
    if (i % 4 === 0) round(banner, flag, mid, R - 0.8, 46);
    if (i % 2 === 0) { round(arch, shade, mid, R - 0.4, 19); round(flame, fire, a, R - 4.5, 18); }
  }
  for (const [sx, color] of [[-1, 0x33aaff], [1, 0xff4455]]) {   // 양 끝 빛나는 발판
    const glow = new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.85 });
    add(new THREE.CylinderGeometry(COL.PAD_R, COL.PAD_R, 0.15, 32), glow, sx * COL.PAD, 0.08, 0);
    add(new THREE.CylinderGeometry(COL.PAD_R, COL.PAD_R, 9, 32, 1, true), new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.18, side: THREE.DoubleSide, depthWrite: false }), sx * COL.PAD, 4.5, 0);
  }
  scene.add(g);
  return g;
}
