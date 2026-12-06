import * as THREE from 'three';
import { makeTerrain, WATER_LEVEL, VILLAGE } from './terrain.js';
import { buildVillage } from './village.js';
import { buildHouses } from './buildings.js';
import { createNatureKit } from './nature.js';
import { createNatureWorld } from './nature-world.js';

// ============================================================
// 시작 화면 배경: 게임 속 세계(시작마을 · 자연 · 바다)를 하늘에서 내려다보며 천천히 날아가는 "항공 영상"
//  - 영상 파일이 아니라, 실제 게임과 같은 지형(seed)을 이 화면에서 직접 그려요. 그래서 항상 실제 월드와 같은 모습이에요.
//  - 로그인 화면·조작 방식 고르는 화면 뒤에서 계속 돌다가, 게임에 들어가면 main.js 가 dispose() 로 치워요.
//  - 땅은 가볍게(정점 색) 그리고, 나무·바위 같은 자연물은 게임과 같은 nature-world 를 그대로 써요.
// 사용: const t = await createTitleScene({ seed }); ... t.dispose();
// 조정: 아래 FLY 값 (속도·높이·반경)
// ============================================================
const FLY = {
  SHOT_SEC: 26,       // 한 장면 길이(초). 장면이 끝나면 어두워졌다가 다음 장소로 넘어가요
  FADE_SEC: 1.2,      // 장면 사이 어두워지고 밝아지는 시간(초)
  ALT: 44,            // 땅 위 비행 높이(m)
  RING: 150,          // 장면마다 이 반지름의 원을 따라 날아요 (±40m 들쑥날쑥)
  SWEEP: 1.7,         // 한 장면에서 원을 도는 각도(라디안, 1.7 ≈ 97도)
  FOV: 62,
  TO_CENTER: 0.35,    // 시선을 장면 중심(마을·화산 등) 쪽으로 끌어당기는 정도 (0~1)
  FOG_NEAR: 110,
  FOG_FAR: 640,
};
// 보여줄 장소 (게임 속 실제 위치: terrain.js 의 LANDMARKS). sky = 그 장소의 하늘·안개 색. 순서대로 돌고 처음으로 돌아가요
const SHOTS = [
  { name: '시작마을', x: 0, z: 0, sky: 0xbcd8f0, village: true },
  { name: '정글', x: -3060, z: -880, sky: 0xaed6c2 },
  { name: '화산', x: -2500, z: 900, sky: 0xb9a79a },
  { name: '설원', x: -1000, z: 2750, sky: 0xdfe9f4 },
  { name: '사막', x: 2950, z: 0, sky: 0xeadcb4 },
  { name: '바다', x: -380, z: -2850, sky: 0xa8d0ee },
];
const TERRAIN_SIZE = 1040, TERRAIN_SEG = 200;   // 땅 한 장: 장면 중심 둘레 1040m
const CHUNK = 32;                               // nature-world 청크 크기 (main.js 의 S 와 같아야 해요)
const SKY = 0xbcd8f0;

// sky.js 는 "맨 처음 그려지는 장면"에 하늘(해·구름·낮밤 조명)을 붙여요. 이 시작 화면이 먼저 그려지면 진짜 게임 화면에는 하늘이 안 붙으니,
// 이 렌더러를 만드는 동안만 sky.js 의 render 연결을 잠깐 빼 두었다가 되돌려요 (게임 화면 렌더러는 평소처럼 하늘이 붙음).
function newRendererWithoutSky() {
  const proto = THREE.WebGLRenderer.prototype, saved = Object.getOwnPropertyDescriptor(proto, 'render');
  if (!saved || saved.value) return new THREE.WebGLRenderer({ antialias: true });   // sky 연결이 없거나 다른 방식이면 그냥 만들어요
  Object.defineProperty(proto, 'render', {
    configurable: true,
    get() { return undefined; },
    set(fn) { Object.defineProperty(this, 'render', { value: fn, writable: true, configurable: true, enumerable: true }); },   // 감싸지 않고 원래 함수를 그대로 붙임
  });
  try { return new THREE.WebGLRenderer({ antialias: true }); }
  finally { Object.defineProperty(proto, 'render', saved); }   // 게임 화면 렌더러를 위해 sky.js 연결 복구
}

export async function createTitleScene({ seed }) {
  const T = makeTerrain(seed);

  const renderer = newRendererWithoutSky();
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
  renderer.setSize(window.innerWidth, window.innerHeight);
  const cv = renderer.domElement;
  cv.id = 'titleCanvas';
  cv.style.cssText = 'position:fixed;inset:0;z-index:1;opacity:0;transition:opacity ' + FLY.FADE_SEC + 's ease;touch-action:none;pointer-events:none';
  document.body.appendChild(cv);

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(SKY);
  scene.fog = new THREE.Fog(SKY, FLY.FOG_NEAR, FLY.FOG_FAR);
  scene.add(new THREE.HemisphereLight(0xffffff, 0x556655, 0.95));
  const sun = new THREE.DirectionalLight(0xfff2d0, 1.0);
  sun.position.set(80, 120, 40);
  scene.add(sun);

  const camera = new THREE.PerspectiveCamera(FLY.FOV, window.innerWidth / window.innerHeight, 0.5, 1200);

  // ---- 땅: 장면 중심 둘레를 정점 색으로 칠한 한 장의 그물 (장면이 바뀔 때마다 새로 만들어요) ----
  const groundMat = new THREE.MeshLambertMaterial({ vertexColors: true });
  let ground = null;
  function buildGround(cx, cz) {
    if (ground) { scene.remove(ground); ground.geometry.dispose(); ground = null; }
    const n = TERRAIN_SEG + 1, step = TERRAIN_SIZE / TERRAIN_SEG, half = TERRAIN_SIZE / 2;
    const pos = new Float32Array(n * n * 3), col = new Float32Array(n * n * 3);
    for (let j = 0; j < n; j++) {
      for (let i = 0; i < n; i++) {
        const x = cx - half + i * step, z = cz - half + j * step, h = T.height(x, z), c = T.color(x, z, h), k = (j * n + i) * 3;
        pos[k] = x; pos[k + 1] = h; pos[k + 2] = z;
        col[k] = c[0]; col[k + 1] = c[1]; col[k + 2] = c[2];
      }
    }
    const idx = new Uint32Array(TERRAIN_SEG * TERRAIN_SEG * 6);
    let q = 0;
    for (let j = 0; j < TERRAIN_SEG; j++) for (let i = 0; i < TERRAIN_SEG; i++) {
      const a = j * n + i, b = a + 1, c = a + n, d = c + 1;
      idx[q++] = a; idx[q++] = c; idx[q++] = b; idx[q++] = b; idx[q++] = c; idx[q++] = d;
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    g.setIndex(new THREE.BufferAttribute(idx, 1));
    g.computeVertexNormals();
    ground = new THREE.Mesh(g, groundMat);
    scene.add(ground);
  }

  // ---- 물 ----
  const water = new THREE.Mesh(new THREE.PlaneGeometry(2600, 2600).rotateX(-Math.PI / 2), new THREE.MeshLambertMaterial({ color: 0x2f6fb5, transparent: true, opacity: 0.9 }));
  water.position.y = WATER_LEVEL;
  scene.add(water);

  // ---- 시작마을 건물 (시작마을 장면에서만 보여요. 실패해도 계속) ----
  const villageGroup = new THREE.Group();
  scene.add(villageGroup);
  try { buildVillage(villageGroup); } catch (err) { console.error('타이틀: 마을 터 생성 실패 (건너뜀):', err); }
  try { buildHouses(villageGroup); } catch (err) { console.error('타이틀: 마을 집 생성 실패 (건너뜀):', err); }

  // ---- 자연물: 게임과 같은 나무·바위·풀 (카메라 주변 청크만 요청) ----
  const timeU = { value: 0 };
  let nature = null;
  const asked = new Set();
  try {
    const kit = createNatureKit({ time: timeU, waterLevel: WATER_LEVEL });
    nature = createNatureWorld({ scene, kit, T, seed, chunkSize: CHUNK });
  } catch (err) { console.error('타이틀: 자연물 로드 실패 (땅과 물만 보여요):', err); nature = null; }
  const keyOf = (cx, cz) => cx + ',' + cz;
  function streamNature() {
    if (!nature) return;
    const cx = Math.floor(camera.position.x / CHUNK), cz = Math.floor(camera.position.z / CHUNK), R = 5;
    for (let dz = -R; dz <= R; dz++) for (let dx = -R; dx <= R; dx++) {
      const k = keyOf(cx + dx, cz + dz);
      if (!asked.has(k)) { asked.add(k); nature.requestChunk(cx + dx, cz + dz); }
    }
    for (const k of asked) {   // 멀어진 청크는 치워서 메모리를 아껴요 (장면이 바뀌면 이전 장소 청크가 전부 정리돼요)
      const [x, z] = k.split(',').map(Number);
      if (Math.abs(x - cx) > R + 3 || Math.abs(z - cz) > R + 3) { asked.delete(k); nature.removeChunk(x, z); }
    }
  }

  // ---- 장면(shot) 하나: 그 장소 둘레의 호를 따라 천천히 날아가는 비행 경로 ----
  const groundAt = (x, z) => Math.max(T.height(x, z), T.height(x + 12, z), T.height(x - 12, z), T.height(x, z + 12), T.height(x, z - 12));   // 근처 가장 높은 땅 (산·언덕을 안 뚫게)
  let shotNo = -1, path = null, center = new THREE.Vector3(), tShot = 0, camY = null, state = 'run';   // state: run | out(어두워지는 중) | in
  const pa = new THREE.Vector3(), pb = new THREE.Vector3(), look = new THREE.Vector3();
  function startShot(no) {
    shotNo = no % SHOTS.length;
    const sh = SHOTS[shotNo];
    buildGround(sh.x, sh.z);
    villageGroup.visible = !!sh.village;
    water.position.x = sh.x; water.position.z = sh.z;
    scene.background.setHex(sh.sky); scene.fog.color.setHex(sh.sky);
    center.set(sh.x, Math.max(T.height(sh.x, sh.z), WATER_LEVEL), sh.z);
    const a0 = shotNo * 1.3 + 0.4, pts = [];
    for (let k = 0; k <= 6; k++) {
      const a = a0 + (k / 6) * FLY.SWEEP, r = FLY.RING + 40 * Math.sin(k * 1.9 + shotNo);
      pts.push(new THREE.Vector3(sh.x + Math.cos(a) * r, 0, sh.z + Math.sin(a) * r));
    }
    path = new THREE.CatmullRomCurve3(pts, false, 'centripetal');
    tShot = 0; camY = null;
  }
  startShot(0);

  let running = true, raf = 0, last = performance.now(), fadeT = 0;
  function frame(now) {
    if (!running) return;
    raf = requestAnimationFrame(frame);
    const dt = Math.min(0.1, (now - last) / 1000);
    last = now;
    timeU.value += dt;

    tShot += dt / FLY.SHOT_SEC;
    const t = Math.min(1, tShot);
    path.getPointAt(t, pa);
    path.getPointAt(Math.min(1, t + 0.04), pb);
    const want = Math.max(groundAt(pa.x, pa.z) + FLY.ALT, WATER_LEVEL + FLY.ALT + 4);
    camY = camY === null ? want : camY + (want - camY) * Math.min(1, dt * 1.4);
    camera.position.set(pa.x, camY, pa.z);
    look.set(pb.x, Math.max(T.height(pb.x, pb.z), WATER_LEVEL) - 6, pb.z).lerp(center, FLY.TO_CENTER);
    camera.lookAt(look);
    streamNature();
    if (nature) nature.update(camera);
    renderer.render(scene, camera);

    // 장면 전환: 끝나기 직전에 어두워지고 → 다음 장소로 바꾼 뒤 → 다시 밝아져요 (처음 장면은 첫 그림이 나온 뒤 밝아짐)
    if (state === 'run') {
      if (cv.style.opacity !== '1') cv.style.opacity = '1';
      if (tShot >= 1 - FLY.FADE_SEC / FLY.SHOT_SEC) { state = 'out'; fadeT = 0; cv.style.opacity = '0'; }
    } else if (state === 'out') {
      fadeT += dt;
      if (fadeT >= FLY.FADE_SEC + 0.15) { startShot(shotNo + 1); state = 'run'; cv.style.opacity = '1'; }
    }
  }
  raf = requestAnimationFrame(frame);

  const onResize = () => {
    renderer.setSize(window.innerWidth, window.innerHeight);
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
  };
  window.addEventListener('resize', onResize);

  return {
    dispose() {   // 게임에 들어갈 때: 그리기를 멈추고 GPU 자원을 돌려줘요
      running = false;
      cancelAnimationFrame(raf);
      window.removeEventListener('resize', onResize);
      try { if (nature) nature.dispose(); } catch (err) { /* 무시 */ }
      scene.traverse((o) => { if (o.geometry) o.geometry.dispose(); });
      groundMat.dispose();
      renderer.dispose();
      try { renderer.forceContextLoss(); } catch (err) { /* 무시 */ }   // 브라우저의 그래픽 컨텍스트 개수 제한(약 16개)을 아끼려고 바로 반납
      cv.remove();
    },
  };
}
