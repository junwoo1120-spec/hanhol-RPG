import { VILLAGE } from './terrain.js';
import { GATE, DOORS, HOUSES, CHIEF, INN_DIST, nearBuilding } from './village-layout.js';

// 마을 길 + 횃불 자리 (THREE 의존 없음 → 서버/테스트에서도 import 가능)
// 그리는 건 village-roads.js. 여기서는 "어디에 길이 있고, 어디에 횃불을 세울지"만 정한다.
//
//  - PLAZA   : 광장 (시작 지점) 돌바닥 원
//  - PADS    : 포탈 앞 돌바닥 원 등
//  - ROADS   : 길 (꺾은선 점 목록 + 너비). 그릴 때 부드럽게 휘어짐
//  - TORCHES : 횃불 자리 { x, z, s(크기 배율), blue(푸른 불꽃이면 true) }

const X = VILLAGE.x, Z = VILLAGE.z;
const P = (x, z) => [X + x, Z + z];

export const PLAZA = { x: X, z: Z, r: 11 };

// 포탈 앞 돌바닥: 포탈 중심에서 앞쪽(광장 쪽)으로 살짝 나온 원
const gn = { x: Math.sin(GATE.rot), z: Math.cos(GATE.rot) };
export const GATE_PAD = { x: GATE.x + gn.x * 2.2, z: GATE.z + gn.z * 2.2, r: 7 };
export const PADS = [GATE_PAD];

// 길 목록: [너비, 점들]. 점들은 마을 중심 기준 좌표 (집 문 앞까지 이어짐)
const RAW = [
  // 큰길: 광장 → 여관
  [6.2, [[0, 10], [0, 24], [0, 37.2]]],
  // 북쪽 길 + 북쪽 마을 집 앞 가로길
  [5.0, [[0, -10], [0, -30], [0, -48.8]]],
  [3.2, [[-9.5, -48.8], [0, -48.8], [13, -48.8]]],
  [2.8, [[-9.5, -48.8], [-18, -52], [-18, -66], [-14.3, -69.8]]],
  // 서쪽 큰길 + 상점·판매소·오두막 앞 세로길
  [5.0, [[-10, 0], [-22, -0.5], [-31.5, 0]]],
  [3.6, [[-31.5, 9], [-31.5, -3], [-31.5, -23]]],
  [2.4, [[-31.5, 5.2], [-35.6, 5.3]]],
  [2.4, [[-31.5, -5.7], [-34.6, -5.7]]],
  [2.4, [[-31.5, -17.1], [-34.6, -17]]],
  // 북서쪽 두 채
  [3.0, [[-31.5, -23], [-35, -30], [-40.5, -34.2], [-43.6, -31.6]]],
  [2.6, [[-35, -30], [-35.6, -37.5]]],
  // 동쪽: 광장 → 대장간
  [4.4, [[10, 0], [28, 4], [43.4, 9.6]]],
  // 북동쪽: 광장 → 술집, 옆집
  [4.0, [[7.5, -7.5], [14, -17], [20.8, -28.6]]],
  [2.8, [[15.6, -19.4], [23, -22.4], [28.6, -24.4]]],
  // 동쪽 외곽 두 채 + 북동 외딴집
  [2.8, [[30, 3], [45, -6], [60, -13.6], [65.2, -14.3]]],
  [2.6, [[58.5, -13], [60.5, -21.5], [62.4, -24.4]]],
  [2.6, [[44.5, -5], [49, -22], [50.2, -38], [51.2, -49.4]]],
  // 남동쪽 외딴집
  [3.2, [[8, 8], [18, 18], [26.8, 26]]],
  // 서남쪽: 광장 → 포탈, 포탈에서 외딴 탑·오두막으로
  [5.0, [[-8, 4], [-28, 13.5], [-44.5, 20.5]]],
  [2.6, [[-34, 15.2], [-38, 28], [-47, 35.8], [-61.4, 33.2]]],
  [2.6, [[-31.5, 8], [-40, 13.8], [-52, 12.6], [-60, 9], [-66.4, 4.4]]],
];

// Catmull-Rom 으로 부드럽게 (양 끝은 그대로 지남)
function smooth(pts, step = 1.5) {
  if (pts.length < 3) return pts.map(([x, z]) => P(x, z));
  const q = pts.map(([x, z]) => P(x, z)), out = [];
  for (let i = 0; i < q.length - 1; i++) {
    const p0 = q[Math.max(0, i - 1)], p1 = q[i], p2 = q[i + 1], p3 = q[Math.min(q.length - 1, i + 2)];
    const n = Math.max(2, Math.ceil(Math.hypot(p2[0] - p1[0], p2[1] - p1[1]) / step));
    for (let k = 0; k < n; k++) {
      const t = k / n, t2 = t * t, t3 = t2 * t;
      const f = (a, b, c, d) => 0.5 * (2 * b + (-a + c) * t + (2 * a - 5 * b + 4 * c - d) * t2 + (-a + 3 * b - 3 * c + d) * t3);
      out.push([f(p0[0], p1[0], p2[0], p3[0]), f(p0[1], p1[1], p2[1], p3[1])]);
    }
  }
  out.push(q[q.length - 1]);
  return out;
}

export const ROADS = RAW.map(([w, pts]) => ({ w, pts: smooth(pts) }));

// 점 (x,z) 에서 가장 가까운 길(가운데선)까지의 "여유 거리" = 거리 - 그 길 반너비. 음수면 길 위.
function roadClearance(x, z, skip = -1) {
  let best = Infinity;
  ROADS.forEach((r, ri) => {
    if (ri === skip) return;
    for (let i = 0; i < r.pts.length - 1; i++) {
      const a = r.pts[i], b = r.pts[i + 1], dx = b[0] - a[0], dz = b[1] - a[1], L2 = dx * dx + dz * dz || 1;
      const t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (z - a[1]) * dz) / L2));
      const d = Math.hypot(x - (a[0] + dx * t), z - (a[1] + dz * t)) - r.w / 2;
      if (d < best) best = d;
    }
  });
  return best;
}
export function onRoad(x, z, margin = 0) { return roadClearance(x, z) < margin; }

// ---------- 횃불 ----------
// 적게, 의미 있는 자리에만: 광장 네 모퉁이, 여관 앞, 포탈 양옆, 가게 문 앞, 큰길이 꺾이거나 긴 구간의 한쪽 가장자리.
function build() {
  const out = [];
  const near = (x, z, d) => out.some(t => (t.x - x) ** 2 + (t.z - z) ** 2 < d * d);
  const add = (x, z, s = 1, blue = false, force = false, gap = 11) => {
    if (!force) {
      if (nearBuilding(x, z, 1.2)) return;
      if (Math.hypot(x - CHIEF.x, z - CHIEF.z) < 2.0) return;
      if (roadClearance(x, z) < 0.6) return;   // 길 한복판 금지
      if (near(x, z, gap)) return;
    }
    out.push({ x, z, s, blue });
  };

  // 1) 광장: 큰길 4개 사이 모퉁이 4곳
  for (let i = 0; i < 4; i++) {
    const a = (i + 0.5) / 4 * Math.PI * 2 + Math.PI / 4 * 0;
    out.push({ x: PLAZA.x + Math.cos(a) * (PLAZA.r + 0.8), z: PLAZA.z + Math.sin(a) * (PLAZA.r + 0.8), s: 1.15, blue: false });
  }

  // 2) 포탈: 양옆 푸른 불꽃 횃불 2개만
  {
    const c = Math.cos(GATE.rot), s = Math.sin(GATE.rot), side = GATE.openW / 2 + GATE.band + 1.9;
    for (const sx of [-1, 1]) {
      const lx = sx * side, lz = 1.4;
      out.push({ x: GATE.x + lx * c + lz * s, z: GATE.z - lx * s + lz * c, s: 1.5, blue: true });
    }
  }

  // 3) 여관 큰길 입구 양옆
  for (const sx of [-9.5, 9.5]) add(X + sx, Z + INN_DIST - 13.9, 1.2, false, true);

  // 4) 가게(대장간·상점·판매소·술집) 문 앞 한쪽 옆에 하나씩. 일반 집은 생략.
  for (const d of DOORS) {
    if (d.kind !== 'house' || !d.name) continue;
    const tx = -d.nz, tz = d.nx, h = HOUSES[d.house], off = h.type === 'C' ? 2.8 : 2.4;
    add(d.x + d.nx * 2.4 + tx * off, d.z + d.nz * 2.4 + tz * off, 1.0, false, false, 6);
  }

  // 5) 큰길(너비 4 이상)만: 길이 30칸 가까이마다 한쪽 가장자리에, 좌우 번갈아
  let side = 1;
  ROADS.forEach((r, ri) => {
    if (r.w < 4) return;
    const sp = 28;
    let acc = sp * 0.55;
    for (let i = 0; i < r.pts.length - 1; i++) {
      const a = r.pts[i], b = r.pts[i + 1], L = Math.hypot(b[0] - a[0], b[1] - a[1]);
      if (!L) continue;
      const dx = (b[0] - a[0]) / L, dz = (b[1] - a[1]) / L;
      let t = 0;
      while (acc <= L - t) {
        t += acc; acc = sp;
        const cx = a[0] + dx * t, cz = a[1] + dz * t, off = r.w / 2 + 1.0;
        const x = cx - dz * off * side, z = cz + dx * off * side;
        side = -side;
        if (Math.hypot(x - PLAZA.x, z - PLAZA.z) < PLAZA.r + 3) continue;
        if (Math.hypot(x - GATE_PAD.x, z - GATE_PAD.z) < GATE_PAD.r + 2) continue;
        if (roadClearance(x, z, ri) < 1.0) continue;
        add(x, z, 1.0, false, false, 14);
      }
      acc -= (L - t);
    }
  });
  return out;
}

export const TORCHES = build();
