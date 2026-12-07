export const WATER_LEVEL = 0;

const MAP_SCALE = 1.25;       // 맵 크기 배율 (1이면 이전 크기, 2면 두 배)
const K = 4 / MAP_SCALE;      // 실제 좌표 -> 설계 좌표 배율
const HEIGHT_SCALE = 0.6;     // 지형 높이 배율

// 외곽 산맥 (한 겹의 매끈한 높은 벽)
const RING_START = 1100 * MAP_SCALE;   // 벽이 솟기 시작하는 반지름
const RING_END = 1300 * MAP_SCALE;     // 벽이 최대 높이에 도달하는 반지름
const RING_H = 700;                    // 벽 높이

export const PLAY_RADIUS = Math.round(1130 * MAP_SCALE);   // 플레이어가 갈 수 있는 최대 반지름
export const VILLAGE = { x: 0, z: 0, r: 150, blend: 110, h: 10 };

// 나침반에 표시할 지형 (설계 좌표를 실제 좌표로 자동 변환)
const lm = (name, vx, vz) => ({ name, x: Math.round(vx / K), z: Math.round(vz / K) });
// 바다 해구: 동서로 길게 갈라진 깊은 골짜기 (실제 좌표). 중심선은 구불구불, 양 끝으로 갈수록 얕아짐
export const TRENCH = { x: -140, z: -1010, half: 230, w: 46, depth: 78 };

export const LANDMARKS = [
  lm('시작마을', 0, 0),
  lm('바다', -380, -2850),
  lm('해구', -448, -3232),
  lm('정글', -3060, -880),
  lm('화산', -2500, 900),
  lm('설원', -1000, 2750),
  lm('얼음호수', 0, 2550),
  lm('평원', 1580, 2300),
  lm('사막', 2950, 0),
];

const smooth = (a, b, x) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
const mix = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];

// 색 (0 평원, 1 사막, 2 정글, 3 화산, 4 설원, 5 바다/해안)
const PAL = [
  [0.36, 0.62, 0.25],
  [0.86, 0.74, 0.44],
  [0.07, 0.32, 0.11],
  [0.18, 0.16, 0.15],   // 화산지대: 어두운 돌 색 (텍스처가 덮어씀)
  [0.94, 0.97, 1.0],
  [0.80, 0.74, 0.50],
];
const SAND = [0.80, 0.74, 0.50], FLOOR = [0.10, 0.22, 0.32];
const SEA_MID = [0.42, 0.62, 0.58], TRENCH_COL = [0.03, 0.06, 0.10];
const ROCK = [0.50, 0.50, 0.52], SNOW = [0.95, 0.97, 1.0], LAVA = [1.0, 0.65, 0.10];
const DIRT = [0.45, 0.33, 0.20];

// 지역 배치 (설계 좌표: 중심 x, z / 가로·세로 반경)
const REGIONS = [
  { t: 0, x: 150,   z: -250,  rx: 1750, rz: 1850 },  // 중앙 평원
  { t: 0, x: 1580,  z: 2300,  rx: 1000, rz: 1250 },  // 남동 평원
  { t: 1, x: 2950,  z: 0,     rx: 1250, rz: 2000 },  // 사막
  { t: 2, x: -3060, z: -880,  rx: 1040, rz: 720 },   // 정글 (0.8배, 서북쪽에 고정)
  { t: 3, x: -2500, z: 760,   rx: 2025, rz: 1415 },  // 화산지대 (정글이 줄어든 만큼 확장)
  { t: 4, x: -1000, z: 2750,  rx: 2000, rz: 1400 },  // 설원
  { t: 5, x: -380,  z: -2850, rx: 3300, rz: 1100 },  // 바다·해안
];

// 화산: 큰 화산 하나만
// R = 산 폭, H = 산 높이, crater = 분화구 반지름,
// fill = 용암 수위 (0이면 분화구 맨 바닥, 1이면 가장자리까지, 0.3 낮음 ~ 0.7 높음)
const CONES = [
  { x: -2500, z: 900, R: 939, H: 442, crater: 143, fill: 0.45 },
];

// 설원의 얼어붙은 호수 (설계 좌표 중심 x, z / 반경 rx, rz)
const LAKES = [
  { x: 0, z: 2550, rx: 450, rz: 330 },
];
const LAKE_LEVEL = 12;   // 호수 얼음 표면 높이

// 설원 산: 2개, 낮게
const PEAKS = [
  { x: -800,  z: 2950, R: 600, H: 240 },
  { x: -1900, z: 2400, R: 500, H: 190 },
];

// 화산 원뿔 중심에서 떨어진 정도 (0 = 분화구 중심, 1 = 산 가장자리, 그 이상 = 산 밖). 자연 오브젝트 배치에서 화산 몸통을 비울 때 사용.
export function coneRatio(x, z) {
  const u = x * K, v = z * K;
  let m = Infinity;
  for (const c of CONES) m = Math.min(m, Math.hypot(u - c.x, v - c.z) / c.R);
  return m;
}

// 시드마다 한 번만 찾는 보스 터 위치 (같은 시드면 서버·브라우저가 항상 같은 자리)
const arenaCache = new Map();
const ARENA_R = 42, ARENA_BLEND = 11;               // 어두운 흙 터 반지름(가장자리 11은 서서히 풀밭으로)
const ARENA_COL = [0.16, 0.115, 0.095];             // 터의 어두운 흙색 (텍스처가 없을 때의 기본색)
const CAMP_R = 55;                                   // 정글 부족지(족장 보스 터) 반지름 (예전 32 → 넓게). 안쪽은 나무·풀 없이 어두운 흙
const campCache = new Map();

export function makeTerrain(seed) {
  const s = (Number(seed) | 0) || 1;

  const hash = (x, z) => {
    let h = Math.imul(x, 374761393) ^ Math.imul(z, 668265263) ^ Math.imul(s, 982451653);
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    return ((h ^ (h >>> 16)) >>> 0) / 4294967295;
  };
  const noise = (x, z) => {
    const ix = Math.floor(x), iz = Math.floor(z);
    const fx = x - ix, fz = z - iz;
    const u = fx * fx * (3 - 2 * fx), v = fz * fz * (3 - 2 * fz);
    const a = hash(ix, iz), b = hash(ix + 1, iz), c = hash(ix, iz + 1), d = hash(ix + 1, iz + 1);
    return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
  };
  const fbm = (x, z, oct) => {
    let amp = 1, f = 1, sum = 0, norm = 0;
    for (let i = 0; i < oct; i++) {
      sum += noise(x * f + i * 17.3, z * f - i * 9.1) * amp;
      norm += amp; amp *= 0.5; f *= 2;
    }
    return sum / norm;
  };

  // ---- 지역 가중치 (경계는 완만하게 구불구불, 떨어진 조각이 생기지 않도록 왜곡을 약하게) ----
  const W = new Float64Array(6);
  const D = new Float64Array(REGIONS.length);
  function weights(x, z) {
    const wx = x + (fbm(x * 0.0012 + 90, z * 0.0012 + 90, 2) - 0.5) * 900;
    const wz = z + (fbm(x * 0.0012 - 90, z * 0.0012 - 40, 2) - 0.5) * 900;
    let dmin = Infinity;
    for (let i = 0; i < REGIONS.length; i++) {
      const r = REGIONS[i];
      D[i] = Math.hypot((wx - r.x) / r.rx, (wz - r.z) / r.rz);
      if (D[i] < dmin) dmin = D[i];
    }
    W.fill(0);
    let sum = 0;
    for (let i = 0; i < REGIONS.length; i++) {
      const e = Math.exp(-7 * (D[i] - dmin));
      W[REGIONS[i].t] += e;
      sum += e;
    }
    for (let t = 0; t < 6; t++) W[t] /= sum;
    return W;
  }

  // ---- 지역별 높이 (설계 좌표 기준) ----
  const plainH = (x, z) =>
    16 + (fbm(x * 0.0035 + 10, z * 0.0035, 3) - 0.5) * 44 + (fbm(x * 0.015, z * 0.015, 2) - 0.5) * 5;

  const desertH = (x, z) =>
    14 + (fbm(x * 0.004 + 200, z * 0.004, 3) - 0.5) * 32 + (fbm(x * 0.02, z * 0.02, 2) - 0.5) * 8;

  // 정글: 굴곡 완화 (완만한 구릉)
  const jungleH = (x, z) =>
    22 + (fbm(x * 0.004 - 70, z * 0.004 + 70, 3) - 0.5) * 26 + (fbm(x * 0.02, z * 0.02, 2) - 0.5) * 2;

  // 화산: 가장자리가 솟은 분화구 + 평평한 용암 수면 (가운데가 볼록하지 않음)
  const coneH = (c, x, z) => {
    const r = Math.hypot(x - c.x, z - c.z);
    const t = Math.max(0, 1 - Math.max(r, c.crater) / c.R);   // 분화구 안쪽은 가장자리 높이로 평평하게 취급
    const rim = c.H * Math.pow(t, 1.5);
    const bowl = c.H * 0.07 * (1 - smooth(c.crater * 0.6, c.crater, r)); // 안쪽 벽 + 바닥
    const lavaDepth = c.H * 0.07 * (1 - c.fill);   // 가장자리에서 용암 표면까지 내려간 깊이 (fill이 클수록 수위가 높음)
    return rim - Math.min(bowl, lavaDepth);        // 용암 표면은 평평하게
  };
  // 화산지대: 평지 + 큰 화산 하나
  const volcanoH = (x, z) => {
    let h = 22 + (fbm(x * 0.01, z * 0.01, 2) - 0.5) * 4;
    for (const c of CONES) h += coneH(c, x, z);
    return h;
  };

  // 얼어붙은 호수 마스크 (1 = 호수 한가운데, 0 = 호수 밖)
  const lakeMask = (x, z) => {
    let m = 0;
    for (const l of LAKES) {
      const warp = 0.8 + 0.4 * fbm(x * 0.006 + 40, z * 0.006 - 40, 2);   // 호숫가를 구불구불하게
      const d = Math.hypot((x - l.x) / l.rx, (z - l.z) / l.rz) * warp;
      m = Math.max(m, 1 - smooth(0.78, 1.0, d));
    }
    return m;
  };
  // 눈 덮힌 바위 덩어리가 솟는 곳 (1 = 바위)
  const outcropMask = (x, z) => smooth(0.64, 0.78, fbm(x * 0.010 + 900, z * 0.010 - 900, 3));

  // 설원: 눈밭 + 바위 덩어리 + 뾰족한 눈산 + 평평한 얼음 호수
  const snowH = (x, z) => {
    let h = 26 + (fbm(x * 0.004 + 700, z * 0.004, 3) - 0.5) * 50 + (fbm(x * 0.02, z * 0.02, 2) - 0.5) * 5;
    const lake = lakeMask(x, z);

    // 바위 덩어리
    const crag = 0.6 + 0.8 * fbm(x * 0.05 + 11, z * 0.05 - 11, 2);
    h += outcropMask(x, z) * 16 * crag * (1 - lake);

    // 뾰족한 눈산
    let pk = 0;
    for (const p of PEAKS) {
      const t = Math.max(0, 1 - Math.hypot(x - p.x, z - p.z) / p.R);
      pk = Math.max(pk, p.H * Math.pow(t, 2));
    }
    const ridge = 1 - Math.abs(fbm(x * 0.03 + 40, z * 0.03, 3) * 2 - 1);   // 능선처럼 날카로운 정도
    h += pk * (0.65 + 0.55 * ridge);

    // 얼어붙은 호수는 평평하게
    return h * (1 - lake) + LAKE_LEVEL * lake;
  };

  // 해구 깊이 (x, z = 실제 좌표). 중심선에서 멀어질수록 벽이 가파르게 올라옴
  const trenchCut = (x, z) => {
    const dx = Math.abs(x - TRENCH.x);
    if (dx >= TRENCH.half) return 0;
    const zc = TRENCH.z + 30 * Math.sin(x * 0.014) + 12 * Math.sin(x * 0.037 + 1.3);
    const d = Math.abs(z - zc) + (fbm(x * 0.045 + 31, z * 0.045 - 31, 2) - 0.5) * 12;
    if (d >= TRENCH.w) return 0;
    const along = smooth(TRENCH.half, TRENCH.half * 0.45, dx);
    const wall = 1 - smooth(TRENCH.w * 0.22, TRENCH.w, Math.max(0, d));
    return TRENCH.depth * along * wall;
  };

  const seaH = (x, z) => -45 + (fbm(x * 0.004 + 500, z * 0.004 - 500, 3) - 0.5) * 20;

  const FN = [plainH, desertH, jungleH, volcanoH, snowH, seaH];

  function height(x, z) {
    const u = x * K, v = z * K;                       // 설계 좌표
    const w = weights(u, v);
    let h = 0, sum = 0;
    for (let t = 0; t < 6; t++) {
      if (w[t] > 0.01) { h += w[t] * FN[t](u, v); sum += w[t]; }
    }
    h = (h / sum) * HEIGHT_SCALE;
    h -= trenchCut(x, z);                              // 바다 해구

    // 외곽 산맥: 다른 지형 없이 매끈한 높은 벽 한 겹
    const rr = Math.hypot(x, z);
    const edge = smooth(RING_START, RING_END, rr);
    if (edge > 0) h += (RING_H - h) * edge;

    // 시작마을 평평한 터
    const vd = Math.hypot(x - VILLAGE.x, z - VILLAGE.z);
    const vt = 1 - smooth(VILLAGE.r, VILLAGE.r + VILLAGE.blend, vd);
    if (vt > 0) h += (VILLAGE.h - h) * vt;

    return h;
  }

  function color(x, z, h) {
    const u = x * K, v = z * K;
    const w = weights(u, v);
    let c = [0, 0, 0];
    for (let t = 0; t < 6; t++) {
      c[0] += w[t] * PAL[t][0]; c[1] += w[t] * PAL[t][1]; c[2] += w[t] * PAL[t][2];
    }
    c = mix(c, SAND, 1 - smooth(1, 4, h));       // 해안은 모래
    c = mix(c, SEA_MID, smooth(-1, -8, h));      // 얕은 바다: 모래 -> 청록빛 바닥
    c = mix(c, FLOOR, smooth(-9, -34, h));       // 깊어질수록 어둡게
    c = mix(c, TRENCH_COL, smooth(-40, -85, h)); // 해구 바닥

    // 화산 분화구 바닥 용암색 (텍스처가 없을 때를 위한 기본색)
    const vw = w[3];
    if (vw > 0.05) {
      for (const cone of CONES) {
        const r = Math.hypot(u - cone.x, v - cone.z);
        const m = (1 - smooth(cone.crater * 0.5, cone.crater * 0.68, r)) * vw;
        if (m > 0) c = mix(c, LAVA, m);
      }
    }

    // 마을 터는 흙바닥
    const vdist = Math.hypot(x - VILLAGE.x, z - VILLAGE.z);
    c = mix(c, DIRT, 1 - smooth(VILLAGE.r * 0.9, VILLAGE.r + VILLAGE.blend * 0.6, vdist));

    // 보스 터: 어두운 흙
    const am = Math.max(arenaMask(x, z), campMask(x, z));
    if (am > 0) c = mix(c, ARENA_COL, am);

    // 외곽 산맥: 바위색 + 꼭대기 눈
    const ring = smooth(RING_START - 50, RING_START + 100, Math.hypot(x, z));
    if (ring > 0) {
      c = mix(c, ROCK, ring);
      c = mix(c, SNOW, smooth(450, 650, h) * ring);
    }
    return c;
  }

  // 텍스처 가중치 12개:
  // [평원 잔디, 평원 흙 얼룩, 잔디 색 변화, 마을 흙, 정글 잔디, 사막 모래,
  //  화산 일반 돌, 용암 섞인 돌, 분출구 용암,
  //  설원 눈, 눈 덮힌 바위 덩어리, 얼음 호수]
  // ---------- 보스 터 (고블린 구역 한가운데의 어두운 흙 빈터) ----------
  // arena = { x, z, r } 또는 null(알맞은 자리가 없으면). 아래 findArena() 가 시작할 때 정해요.
  let arena = null;
  function arenaMask(x, z) {   // 터 안쪽 1 → 가장자리 0
    if (!arena) return 0;
    return 1 - smooth(ARENA_R - ARENA_BLEND, ARENA_R, Math.hypot(x - arena.x, z - arena.z));
  }
  let camp = null;   // { x, z, r } 정글 부족지 또는 null (아래 findCamp)
  function campMask(x, z) {   // 부족지 안쪽 1 → 가장자리 0
    if (!camp) return 0;
    return 1 - smooth(CAMP_R - ARENA_BLEND, CAMP_R, Math.hypot(x - camp.x, z - camp.z));
  }

  function detail(x, z, h) {
    const u = x * K, v = z * K;
    const w = weights(u, v);
    const land = smooth(2, 5, h);                          // 해안·물속 제외
    const plain = w[0] * land;
    const ac = campMask(x, z);                              // 부족지 안쪽은 정글 잔디 대신 흙
    const jungle = w[2] * land * (1 - ac);
    const desert = w[1] * land;

    const vdist = Math.hypot(x - VILLAGE.x, z - VILLAGE.z);
    const village = 1 - smooth(VILLAGE.r * 0.9, VILLAGE.r + VILLAGE.blend * 0.6, vdist);

    const patch = smooth(0.60, 0.70, fbm(x * 0.05 + 300, z * 0.05 - 300, 3)) * 0.85;
    const ar = Math.max(arenaMask(x, z), ac);                      // 보스 터·부족지 안쪽은 잔디 없이 흙만
    const dirt0 = Math.min(1, patch * plain) * (1 - village);
    const dirt = Math.min(1.5, dirt0 + (plain - dirt0) * arenaMask(x, z) + w[2] * land * ac);
    const grass = plain * Math.max(0, 1 - dirt);
    // vari(잔디 색 변화, 0~1) 가 1 을 넘으면 '보스 터' 표시 (main.js 의 땅 셰이더가 흙을 더 어둡게 칠함)
    const vari = ar > 0.001 ? 1 + ar : fbm(x * 0.02 + 77, z * 0.02 - 77, 2);

    // 화산: 일반 돌 + 군데군데 용암 섞인 돌 + 분화구 용암
    const volc = w[3] * land;
    let rc = Infinity, crater = 143, fill = 0.45;
    for (const cone of CONES) {
      const r = Math.hypot(u - cone.x, v - cone.z);
      if (r < rc) { rc = r; crater = cone.crater; fill = cone.fill; }
    }
    // 분화구 바로 주변에는 용암 섞인 돌이 없고, 조금 떨어진 곳부터 나타남
    const rimClear = smooth(crater * 1.0, crater * 1.8, rc);
    const lavaPatch = smooth(0.50, 0.65, fbm(x * 0.03 + 500, z * 0.03 - 500, 3));   // 용암 섞인 돌 분포
    const lavaRock = Math.min(1, lavaPatch * 0.85) * rimClear;
    // 용암은 수위(fill)에 맞춰 평평한 수면에만 (수위에서 닿는 반지름을 자동 계산)
    const tInv = 0.5 - Math.sin(Math.asin(1 - 2 * fill) / 3);   // smooth()의 역함수
    const rp = crater * (0.6 + 0.4 * tInv);                      // 용암이 벽에 닿는 반지름
    const pool = (1 - smooth(rp - crater * 0.08, rp, rc)) * w[3];

    // 설원: 눈 / 눈 덮힌 바위 / 얼음
    const snowW = w[4] * land;
    const iceM = lakeMask(u, v);
    const ice = iceM * snowW;
    const rockPatch = outcropMask(u, v) * (1 - iceM) * snowW;

    return [grass, dirt, vari, village, jungle, desert, volc, lavaRock, pool, snowW, rockPatch, ice];
  }

  // 지금 서 있는 곳의 지형 이름 (지형 알림용): 'village' | 'plain' | 'desert' | 'forest' | 'volcano' | 'snow' | 'icelake' | 'sea' | 'coast'
  const BIOME_IDS = ['plain', 'desert', 'forest', 'volcano', 'snow', 'sea'];
  function biome(x, z) {
    if (Math.hypot(x - VILLAGE.x, z - VILLAGE.z) < VILLAGE.r) return 'village';
    const w = weights(x * K, z * K);
    let best = 0;
    for (let t = 1; t < 6; t++) if (w[t] > w[best]) best = t;
    if (best === 4 && lakeMask(x * K, z * K) > 0.3) return 'icelake';          // 설원 안의 얼어붙은 호수
    if (best === 5) return height(x, z) < WATER_LEVEL - 0.6 ? 'sea' : 'coast'; // 물에 들어가야 '바다', 해변은 알림 없음
    return BIOME_IDS[best];
  }

  // 보스 터 자리 찾기: 고블린 구역(plain-zones.mjs 와 같은 범위: 마을에서 반지름 260 이상, 북쪽 기준 시계 방향 145°~300°)의
  // 평원 무게중심에 가장 가깝고, 반지름 34 안이 전부 평원이며 비교적 평평한 곳.
  // ※ plain-zones.mjs 의 고블린 구역 각도(SLIME_END_DEG 등)를 바꾸면 아래 145 / 300 도 같이 바꿔 주세요.
  function findArena() {
    const inZone = (x, z) => {
      const dx = x - VILLAGE.x, dz = z - VILLAGE.z;
      if (Math.hypot(dx, dz) < 260) return false;
      let a = Math.atan2(dx, -dz) * 180 / Math.PI; if (a < 0) a += 360;
      return a >= 145 && a < 300;
    };
    const okPt = (x, z) => {
      if (!inZone(x, z)) return false;
      const h = height(x, z);
      if (h < WATER_LEVEL + 3) return false;
      const d = detail(x, z, h);
      return d[0] + d[1] > 0.9 && d[3] < 0.02;
    };
    let sx = 0, sz = 0, n = 0;
    for (let x = -1400; x <= 1400; x += 24) for (let z = -1400; z <= 1400; z += 24) if (okPt(x, z)) { sx += x; sz += z; n++; }
    if (n < 20) return null;
    const cx = sx / n, cz = sz / n, R = ARENA_R + 4;
    let best = null;
    for (let x = cx - 320; x <= cx + 320; x += 10) for (let z = cz - 320; z <= cz + 320; z += 10) {
      const d0 = Math.hypot(x - cx, z - cz);
      if (best && d0 >= best.d) continue;
      if (!okPt(x, z)) continue;
      let good = true, hmin = Infinity, hmax = -Infinity;
      for (let a = 0; a < 12 && good; a++) for (const rr of [R * 0.5, R]) {
        const px = x + Math.cos(a * Math.PI / 6) * rr, pz = z + Math.sin(a * Math.PI / 6) * rr;
        if (!okPt(px, pz)) { good = false; break; }
        const hh = height(px, pz); if (hh < hmin) hmin = hh; if (hh > hmax) hmax = hh;
      }
      if (!good) continue;
      const d = d0 + (hmax - hmin) * 6;   // 무게중심에 가깝고 평평할수록 좋음
      if (!best || d < best.d) best = { x: Math.round(x), z: Math.round(z), d };
    }
    return best ? { x: best.x, z: best.z, r: ARENA_R } : null;
  }
  const sKey = (Number(seed) | 0) || 1;
  if (!arenaCache.has(sKey)) arenaCache.set(sKey, findArena());
  arena = arenaCache.get(sKey);

  // 정글 부족지 자리 찾기: 정글 한가운데(LANDMARKS '정글')에서 가장 가깝고, 반지름 CAMP_R+6 안이 전부 정글 땅이며 비교적 평평한 곳.
  function findCamp() {
    const jl = LANDMARKS.find((l) => l.name === '정글') || { x: -956, z: -275 };
    const cx0 = jl.x, cz0 = jl.z;   // 정글 중심 (지도에 표시된 '정글' 위치)
    const okPt = (x, z) => {
      const h = height(x, z);
      if (h < WATER_LEVEL + 3) return false;
      const w = weights(x * K, z * K);
      return w[2] > 0.9;
    };
    let best = null;
    const R = CAMP_R + 6;
    for (let x = cx0 - 400; x <= cx0 + 400; x += 8) for (let z = cz0 - 400; z <= cz0 + 400; z += 8) {
      const d0 = Math.hypot(x - cx0, z - cz0);
      if (best && d0 >= best.d) continue;
      if (!okPt(x, z)) continue;
      let good = true, hmin = Infinity, hmax = -Infinity;
      for (let a = 0; a < 12 && good; a++) for (const rr of [R * 0.5, R]) {
        const px = x + Math.cos(a * Math.PI / 6) * rr, pz = z + Math.sin(a * Math.PI / 6) * rr;
        if (!okPt(px, pz)) { good = false; break; }
        const hh = height(px, pz); if (hh < hmin) hmin = hh; if (hh > hmax) hmax = hh;
      }
      if (!good || hmax - hmin > 6) continue;
      const d = d0 + (hmax - hmin) * 6;
      if (!best || d < best.d) best = { x: Math.round(x), z: Math.round(z), d };
    }
    return best ? { x: best.x, z: best.z, r: CAMP_R } : null;
  }
  if (!campCache.has(sKey)) campCache.set(sKey, findCamp());
  camp = campCache.get(sKey);

  return { height, color, detail, biome, arena, camp };
}
