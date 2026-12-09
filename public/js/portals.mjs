// 포탈 자리 계산 (서버와 브라우저가 똑같이 계산해서 항상 같은 자리)
//  · 시작마을의 큰 푸른 포탈(village-layout.js 의 GATE) + 지형마다 포탈 하나씩 (정글·화산·설원·사막)
//  · 어느 포탈에서든 메뉴에서 가고 싶은 곳을 고르면 그곳 포탈 앞으로 순간이동해요
//  · 지형 포탈 자리는 각 지형 이름표(LANDMARKS) 가까이에서 시작해 바깥으로 훑어가며
//    '그 지형 땅이고 · 물/분화구/얼음호수가 아니고 · 평평하고 · 부족지(정글)와 겹치지 않는' 첫 자리를 써요.

export const PORTAL_DEFS = [
  { id: 'village', name: '시작마을', icon: '🏘️', color: 0x4aa8ff },
  { id: 'jungle', name: '정글', icon: '🌴', color: 0x4cdc6a, land: '정글', biomes: ['forest'] },
  { id: 'volcano', name: '화산지대', icon: '🌋', color: 0xff7a2a, land: '화산', biomes: ['volcano'] },
  { id: 'snow', name: '설원', icon: '❄️', color: 0x9fe6ff, land: '설원', biomes: ['snow'] },
  { id: 'desert', name: '사막', icon: '🏜️', color: 0xffd25a, land: '사막', biomes: ['desert'] },
];

const FRONT = 7;   // 도착할 때 포탈 앞쪽으로 이만큼 떨어진 곳에 서요

// 반환: [{ id, name, icon, color, x, z, y, rot, arrive: { x, y, z, yaw } }]  (rot = 포탈이 바라보는 방향, 앞 = (sin rot, cos rot))
export function computePortals({ T, VILLAGE, LANDMARKS, WATER_LEVEL = 0, coneRatio }) {
  const out = [];
  const finish = (def, x, z, rot) => {
    const y = T.height(x, z);
    const ax = x + Math.sin(rot) * FRONT, az = z + Math.cos(rot) * FRONT;
    out.push({ ...def, x, z, y, rot, arrive: { x: ax, y: T.height(ax, az), z: az, yaw: rot - Math.PI } });
  };
  // 시작마을: 여관 반대편 서쪽, 광장을 바라봄 (village-layout.js GATE 와 같은 값)
  {
    const x = VILLAGE.x - 52, z = VILLAGE.z + 24;
    finish(PORTAL_DEFS[0], x, z, Math.atan2(VILLAGE.x - x, VILLAGE.z - z));
  }
  const camp = T.camp || null;
  for (const def of PORTAL_DEFS.slice(1)) {
    const lm = LANDMARKS.find((l) => l.name === def.land);
    if (!lm) continue;
    const ok = (x, z) => {
      if (!def.biomes.includes(T.biome(x, z))) return false;
      const h = T.height(x, z);
      if (!(h > WATER_LEVEL + 2)) return false;
      if (Math.abs(T.height(x + 5, z) - h) > 1.6 || Math.abs(T.height(x, z + 5) - h) > 1.6 || Math.abs(T.height(x - 5, z) - h) > 1.6 || Math.abs(T.height(x, z - 5) - h) > 1.6) return false;   // 평평한 곳
      if (def.id === 'volcano' && coneRatio && coneRatio(x, z) < 1.2) return false;   // 화산 몸통·분화구 밖
      if (camp && Math.hypot(x - camp.x, z - camp.z) < camp.r + 25) return false;      // 부족지와 겹치지 않게
      for (const d of [[9, 0], [-9, 0], [0, 9], [0, -9], [FRONT + 4, 0], [0, FRONT + 4]]) if (!def.biomes.includes(T.biome(x + d[0], z + d[1]))) return false;   // 주변도 같은 지형
      return true;
    };
    let found = null;
    for (let r = 0; r <= 900 && !found; r += 14) {
      const n = r === 0 ? 1 : Math.max(8, Math.round(r / 9));
      for (let k = 0; k < n && !found; k++) {
        const a = (k / n) * Math.PI * 2, x = Math.round(lm.x + Math.cos(a) * r), z = Math.round(lm.z + Math.sin(a) * r);
        if (ok(x, z)) found = [x, z];
      }
    }
    if (found) finish(def, found[0], found[1], Math.atan2(VILLAGE.x - found[0], VILLAGE.z - found[1]));   // 마을 쪽을 바라봄
  }
  return out;
}
