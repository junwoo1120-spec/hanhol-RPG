// 전직(직업) 설정: 서버(server.js)와 브라우저(main.js)가 같이 읽는 값이에요. THREE 없음.
//
// ■ 전직: 마을 광장의 전직 NPC 4명에게 말을 걸어요. JOB_LEVEL_REQ 레벨 이상이면 전직 가능, 언제든 다른 직업으로 바꿀 수 있어요(무료).
//   직업 전용 스킬은 일단 뺐어요. 전직하면 직업 이름이 바뀌고, 직업 무기(JOB_WEAPON)를 한 번 받아요.

export const JOB_LEVEL_REQ = 10;   // 전직 가능 레벨

// 전직 NPC 위치 (여관 앞 광장). ry = 바라보는 방향 (π = 마을 광장 쪽)
export const JOB_NPCS = {
  warrior: { x: -14, z: 30, ry: Math.PI },
  archer: { x: -7.5, z: 27.5, ry: Math.PI },
  mage: { x: 7.5, z: 27.5, ry: Math.PI },
  rogue: { x: 14, z: 30, ry: Math.PI },
};
export const JOB_TALK_RANGE = 3.4;   // 이 거리 안에서 말을 걸 수 있어요
// 전직하면 한 번 받는 직업 무기 (items.mjs 의 아이템 id). 전사는 지금 있는 검을 그대로 써요
export const JOB_WEAPON = { warrior: null, archer: 'hunter_bow', mage: 'star_staff', rogue: 'shadow_dagger' };

export const JOBS = {
  warrior: {
    id: 'warrior', name: '전사', npc: '교관 발도르', color: '#e8864a',
    intro: '검과 방패로 맨 앞에서 버티는 자, 그것이 전사다. 두려움은 갑옷 안에 두고 오게.',
  },
  archer: {
    id: 'archer', name: '궁수', npc: '사냥꾼 리엔', color: '#7fcf6a',
    intro: '숲은 조용히 지켜보는 자의 것이지. 멀리서 정확하게, 그게 활의 방식이야.',
  },
  mage: {
    id: 'mage', name: '마법사', npc: '현자 세레나', color: '#b58cff',
    intro: '별은 대가 없이 빛나지 않아요. 당신의 의지로 하늘을 불러 보시겠어요?',
  },
  rogue: {
    id: 'rogue', name: '도적', npc: '그림자 카이', color: '#e0566e',
    intro: '쉿, 목소리 낮춰. 정면승부는 바보나 하는 거고, 우린 빠르고 조용하게 끝내지.',
  },
};

export const JOB_IDS = Object.keys(JOBS);
