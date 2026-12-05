// 전직(직업) 설정: 서버(server.js)와 브라우저(main.js, job-fx.js)가 같이 읽는 값이에요. THREE 없음.
//
// ■ 전직: 마을 광장의 전직 NPC 4명에게 말을 걸어요. JOB_LEVEL_REQ 레벨 이상이면 전직 가능, 언제든 다른 직업으로 바꿀 수 있어요(무료).
// ■ 전용 스킬은 T 칸에 들어가요. 피해·범위·쿨타임은 서버가 이 값으로 정하고, 화면 연출은 job-fx.js 가 해요.
//   kind 'arc'    = 내 앞 부채꼴을 때림. 피해·거리·각도는 goblin-ai.mjs 의 SKILLS[id] 값. hits 번 연속으로 맞음(gap초 간격)
//   kind 'square' = 내 앞 ahead m 지점을 중심으로 한 변 size m 정사각형. delay 초 뒤 dmg 피해 (그 사이 바닥에 범위 표시)
// 숫자(데미지·쿨타임)는 밸런스 참고: 내려찍기 = 평타의 6배 / 쿨타임 10초 / 10m 정사각형, 휩쓸기 = 피해 5 / 10초

export const JOB_LEVEL_REQ = 20;   // 전직 가능 레벨

// 전직 NPC 위치 (여관 앞 광장). ry = 바라보는 방향 (π = 마을 광장 쪽)
export const JOB_NPCS = {
  warrior: { x: -14, z: 30, ry: Math.PI },
  archer: { x: -7.5, z: 27.5, ry: Math.PI },
  mage: { x: 7.5, z: 27.5, ry: Math.PI },
  rogue: { x: 14, z: 30, ry: Math.PI },
};
export const JOB_TALK_RANGE = 3.4;   // 이 거리 안에서 말을 걸 수 있어요

export const JOBS = {
  warrior: {
    id: 'warrior', name: '전사', npc: '교관 발도르', color: '#e8864a',
    intro: '검과 방패로 맨 앞에서 버티는 자, 그것이 전사다. 두려움은 갑옷 안에 두고 오게.',
    skill: { id: 'rage', name: '분노의 일격', cd: 12, kind: 'arc', desc: '앞쪽 넓은 부채꼴을 강하게 베어 가릅니다. (피해 30, 쿨타임 12초)' },
  },
  archer: {
    id: 'archer', name: '궁수', npc: '사냥꾼 리엔', color: '#7fcf6a',
    intro: '숲은 조용히 지켜보는 자의 것이지. 멀리서 정확하게, 그게 활의 방식이야.',
    skill: { id: 'arrowrain', name: '화살 비', cd: 14, kind: 'square', ahead: 9, size: 8, delay: 0.8, dmg: 35, desc: '앞쪽 넓은 땅에 화살 비를 쏟아붓습니다. 바닥에 범위가 먼저 보여요. (피해 35, 쿨타임 14초)' },
  },
  mage: {
    id: 'mage', name: '마법사', npc: '현자 세레나', color: '#b58cff',
    intro: '별은 대가 없이 빛나지 않아요. 당신의 의지로 하늘을 불러 보시겠어요?',
    skill: { id: 'meteor', name: '유성 낙하', cd: 18, kind: 'square', ahead: 11, size: 9, delay: 1.3, dmg: 55, desc: '앞쪽 먼 땅에 유성을 떨어뜨려 크게 폭발시킵니다. 바닥에 범위가 먼저 보여요. (피해 55, 쿨타임 18초)' },
  },
  rogue: {
    id: 'rogue', name: '도적', npc: '그림자 카이', color: '#e0566e',
    intro: '쉿, 목소리 낮춰. 정면승부는 바보나 하는 거고, 우린 빠르고 조용하게 끝내지.',
    skill: { id: 'shadow', name: '그림자 연타', cd: 9, kind: 'arc', hits: 3, gap: 0.16, desc: '눈 깜짝할 새 세 번 연속으로 베어 냅니다. (피해 14 × 3, 쿨타임 9초)' },
  },
};

export const JOB_IDS = Object.keys(JOBS);
