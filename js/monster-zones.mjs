// 몬스터 구역 판정 (서버와 브라우저가 같이 쓰는 순수 계산 파일)
//
// 지형 알림(zone-banner.js)이 "여기는 어디, 권장 사냥 레벨은 몇" 을 띄울 때, 그리고 서버가 자칼을 어디에 풀어 놓을지 정할 때 같이 써요.
//   · 사막: 사막 땅을 3등분(120°씩)해서 한 구역 = '자칼 사냥터', 다른 한 구역 = '전갈 소굴', 나머지 한 구역 = '미라 무덤'
//   · 정글: 가운데(부족지) + 3구역 = 고릴라 / 라플레시아 / 파리지옥  (각 몬스터 파일의 ZONE_START_DEG 를 그대로 써요)
//   · 보스 터: 고블린 서식지 한가운데의 어두운 흙 빈터 = 오크 대전사의 터
// 각도는 중심 기준 북쪽(-z)이 0°, 동쪽(+x)이 90°, 남쪽이 180°, 서쪽이 270° 인 시계 방향이에요.

import { GORILLA } from './gorilla-ai.mjs';
import { RAFFLESIA } from './rafflesia-ai.mjs';
import { FLYTRAP } from './flytrap-ai.mjs';

export const DESERT_ZONE = {
  SPAN_DEG: 120,    // 사막을 3등분한 구역의 각도 크기 (360 ÷ 3)
  STEP: 20,         // 사막 땅을 훑는 간격(m)
};

const bearingFrom = (cx, cz) => (x, z) => ((Math.atan2(x - cx, -(z - cz)) * 180 / Math.PI) % 360 + 360) % 360;
const inRange = (a, A0, SPAN) => (((a - A0) % 360) + 360) % 360 < SPAN;

// 사막 3등분: 사막 땅의 무게중심을 기준으로 120° 부채꼴을 돌려 가며, 사막 땅의 3분의 1 에 가장 가깝게 담기는 구역을 골라요
// (비슷하면 시작마을에서 더 먼 쪽). 같은 지형 시드에서는 서버와 브라우저가 항상 같은 구역을 얻어요.
export function makeDesertZone(T, WATER_LEVEL, PLAY_RADIUS, V = { x: 0, z: 0 }) {
  const STEP = DESERT_ZONE.STEP, R = PLAY_RADIUS;
  const pts = [];
  for (let x = -R; x <= R; x += STEP) for (let z = -R; z <= R; z += STEP) {
    if (Math.hypot(x, z) > R) continue;
    if (T.biome(x, z) === 'desert' && T.height(x, z) > WATER_LEVEL + 1) pts.push([x, z]);
  }
  if (pts.length < 40) return null;
  let cx = 0, cz = 0;
  for (const p of pts) { cx += p[0]; cz += p[1]; }
  cx /= pts.length; cz /= pts.length;
  const bearing = bearingFrom(cx, cz), SPAN = DESERT_ZONE.SPAN_DEG;
  const ang = pts.map((p) => bearing(p[0], p[1]));
  const far = pts.map((p) => Math.hypot(p[0] - V.x, p[1] - V.z));
  let best = null;
  for (let A0 = 0; A0 < 360; A0 += 5) {
    let n = 0, d = 0;
    for (let i = 0; i < pts.length; i++) if (inRange(ang[i], A0, SPAN)) { n++; d += far[i]; }
    if (!n) continue;
    const off = Math.abs(n - pts.length / 3), dist = d / n;
    if (!best || off < best.off - pts.length * 0.01 || (Math.abs(off - best.off) <= pts.length * 0.01 && dist > best.dist)) best = { A0, off, dist };
  }
  const A0 = best.A0;
  // 전갈 구역: 자칼 구역과 겹치지 않는 나머지 240° 안에서, 역시 사막 땅의 3분의 1 에 가장 가깝게 담기는 120° (비슷하면 시작마을에서 더 먼 쪽)
  let sc = null;
  for (let B0 = A0 + SPAN; B0 <= A0 + 360 - SPAN; B0 += 5) {
    let n = 0, d = 0;
    for (let i = 0; i < pts.length; i++) if (inRange(ang[i], B0, SPAN)) { n++; d += far[i]; }
    if (!n) continue;
    const off = Math.abs(n - pts.length / 3), dist = d / n;
    if (!sc || off < sc.off - pts.length * 0.01 || (Math.abs(off - sc.off) <= pts.length * 0.01 && dist > sc.dist)) sc = { B0: B0 % 360, off, dist };
  }
  const B0 = sc ? sc.B0 : (A0 + SPAN) % 360;
  return {
    cx, cz, A0, SPAN, count: pts.length, inZone: (x, z) => inRange(bearing(x, z), A0, SPAN),
    scorpion: { A0: B0, SPAN, inZone: (x, z) => inRange(bearing(x, z), B0, SPAN) },
    // 미라 구역: 자칼 구역도 전갈 구역도 아닌, 사막의 남은 부분
    mummy: { inZone: (x, z) => { const a = bearing(x, z); return !inRange(a, A0, SPAN) && !inRange(a, B0, SPAN); } },
  };
}

// 정글: 무게중심 + 가운데 비워 두는 반지름(고릴라·라플레시아·파리지옥이 쓰는 것과 같은 계산)
function makeJungleInfo(T, WATER_LEVEL, PLAY_RADIUS) {
  const STEP = 20, R = PLAY_RADIUS;
  let n = 0, cx = 0, cz = 0;
  for (let x = -R; x <= R; x += STEP) for (let z = -R; z <= R; z += STEP) {
    if (Math.hypot(x, z) > R) continue;
    if (T.biome(x, z) === 'forest' && T.height(x, z) > WATER_LEVEL + 1) { n++; cx += x; cz += z; }
  }
  if (n < 40) return null;
  cx /= n; cz /= n;
  return { cx, cz, hole: Math.sqrt(n * STEP * STEP / Math.PI) * GORILLA.CENTER_KEEP, bearing: bearingFrom(cx, cz) };
}

// 지형 알림이 쓰는 구역 판정기. 반환: (x, z, biome) => 구역 id
//   사막 → 'jackal' | 'scorpion' | 'mummy' | 'desert' / 정글 → 'tribe' | 'gorilla' | 'rafflesia' | 'flytrap' | 'forest' / 보스 터 → 'orc' / 그 밖엔 biome 그대로
export function makeZoneResolver(T, WATER_LEVEL, PLAY_RADIUS, V) {
  const desert = makeDesertZone(T, WATER_LEVEL, PLAY_RADIUS, V);
  const jungle = makeJungleInfo(T, WATER_LEVEL, PLAY_RADIUS);
  const camp = T.camp || null, arena = T.arena || null;
  return function zoneAt(x, z, biome) {
    if (arena && Math.hypot(x - arena.x, z - arena.z) < (arena.r || 42) + 4) return 'orc';
    if (biome === 'desert') return desert && desert.inZone(x, z) ? 'jackal' : desert && desert.scorpion.inZone(x, z) ? 'scorpion' : desert ? 'mummy' : 'desert';
    if (biome === 'forest') {
      if (camp && Math.hypot(x - camp.x, z - camp.z) < (camp.r || 55) + 25) return 'tribe';
      if (!jungle) return 'forest';
      if (Math.hypot(x - jungle.cx, z - jungle.cz) < jungle.hole) return 'forest';
      const a = jungle.bearing(x, z);
      if (inRange(a, GORILLA.ZONE_START_DEG, GORILLA.ZONE_SPAN_DEG)) return 'gorilla';
      if (inRange(a, RAFFLESIA.ZONE_START_DEG, RAFFLESIA.ZONE_SPAN_DEG)) return 'rafflesia';
      if (inRange(a, FLYTRAP.ZONE_START_DEG, FLYTRAP.ZONE_SPAN_DEG)) return 'flytrap';
      return 'forest';
    }
    return biome;
  };
}
