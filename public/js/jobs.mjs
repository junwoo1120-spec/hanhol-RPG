// 전직(직업) 설정: 서버(server.js)와 브라우저(main.js, job-fx.js)가 같이 읽는 값이에요. THREE 없음.
//
// ■ 전직: 마을 광장의 전직 NPC 4명에게 말을 걸어요. JOB_LEVEL_REQ 레벨 이상이면 전직 가능, 언제든 다른 직업으로 바꿀 수 있어요(무료).
// ■ 전용 스킬은 T 칸에 들어가요. 피해·범위·쿨타임은 서버가 이 값으로 정하고, 화면 연출은 job-fx.js 가 해요.
//   kind 'arc'    = 내 앞 부채꼴을 때림. 피해·거리·각도는 goblin-ai.mjs 의 SKILLS[id] 값. hits 번 연속으로 맞음(gap초 간격)
//   kind 'square' = 내 앞 ahead m 지점을 중심으로 한 변 size m 정사각형. delay 초 뒤 dmg 피해 (그 사이 바닥에 범위 표시)
// 숫자(데미지·쿨타임)는 밸런스 참고: 내려찍기 = 평타의 6배 / 쿨타임 10초 / 10m 정사각형, 휩쓸기 = 피해 5 / 10초

export const JOB_LEVEL_REQ = 20;   // 전직 가능 레벨

// 전직 전용 스킬(T 칸) 사용 여부. false 면 전직해도 스킬이 생기지 않아요 (아래 JOBS 의 skill 데이터는 그대로 남아 있음).
// 다시 켜고 싶으면 true 로만 바꾸면 돼요.
export const JOB_SKILLS_ENABLED = false;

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
    firstSkill: '강타',
    congrats: '허허허! 드디어 해냈구먼! 전직을 축하하네, 이제 자네도 어엿한 전사일세!\n자, 이제 자네의 기본 스킬을 배워보게나. 검을 번쩍 들어 위에서 아래로 내리치는 \'강타\'일세. 망설이지 말고 힘껏 휘둘러 보게!',
    intro: '검과 방패로 맨 앞에서 버티는 자, 그것이 전사다. 두려움은 갑옷 안에 두고 오게.',
    skill: { id: 'rage', name: '분노의 일격', cd: 12, kind: 'arc', desc: '앞쪽 넓은 부채꼴을 강하게 베어 가릅니다. (피해 30, 쿨타임 12초)' },
  },
  archer: {
    id: 'archer', name: '궁수', npc: '사냥꾼 리엔', color: '#7fcf6a',
    firstSkill: '다중 발사',
    congrats: '전직 축하해. 이제 너도 숲의 사냥꾼이야.\n그럼 네 기본 스킬을 배워 봐. \'다중 발사\'... 숨 한 번 고르고, 화살 세 대를 한꺼번에 날리는 거야. 놓치지 마.',
    intro: '숲은 조용히 지켜보는 자의 것이지. 멀리서 정확하게, 그게 활의 방식이야.',
    skill: { id: 'arrowrain', name: '화살 비', cd: 14, kind: 'square', ahead: 9, size: 8, delay: 0.8, dmg: 35, desc: '앞쪽 넓은 땅에 화살 비를 쏟아붓습니다. 바닥에 범위가 먼저 보여요. (피해 35, 쿨타임 14초)' },
  },
  mage: {
    id: 'mage', name: '마법사', npc: '현자 세레나', color: '#b58cff',
    firstSkill: '파이어볼',
    congrats: '어머, 전직을 축하드려요. 별빛이 당신을 인정했나 봐요.\n이제 당신의 기본 스킬을 배워보세요. 작은 붉은 마법진에서 불덩이를 쏘아 보내는 \'파이어볼\'이에요. 마나를 아끼지 마시고요.',
    intro: '별은 대가 없이 빛나지 않아요. 당신의 의지로 하늘을 불러 보시겠어요?',
    skill: { id: 'meteor', name: '유성 낙하', cd: 18, kind: 'square', ahead: 11, size: 9, delay: 1.3, dmg: 55, desc: '앞쪽 먼 땅에 유성을 떨어뜨려 크게 폭발시킵니다. 바닥에 범위가 먼저 보여요. (피해 55, 쿨타임 18초)' },
  },
  rogue: {
    id: 'rogue', name: '도적', npc: '그림자 카이', color: '#e0566e',
    firstSkill: '돌진',
    congrats: '쉿... 해냈군. 전직 축하한다. 이제 너도 그림자의 일원이야.\n자, 네 기본 스킬을 배워봐. \'돌진\'. 숨을 죽였다가, 눈 깜짝할 새 적 한가운데를 가로지르는 거지. 들키지 말고.',
    intro: '쉿, 목소리 낮춰. 정면승부는 바보나 하는 거고, 우린 빠르고 조용하게 끝내지.',
    skill: { id: 'shadow', name: '그림자 연타', cd: 9, kind: 'arc', hits: 3, gap: 0.16, desc: '눈 깜짝할 새 세 번 연속으로 베어 냅니다. (피해 14 × 3, 쿨타임 9초)' },
  },
};

export const JOB_IDS = Object.keys(JOBS);
// 전직 퀘스트 없이 바로 전직할 수 있는 닉네임 (레벨 조건은 그대로). 테스트·관리용
export const JOB_QUEST_BYPASS_NICKS = ['박준우'];

// ■ 전직 퀘스트: 전직 NPC 에게 퀘스트를 받고 조건을 채워 완료해야 그 직업으로 전직할 수 있어요 (한 번 완료하면 그 직업은 언제든 다시 전직 가능).
//   kind 'kill'   : mob 종류를 n 마리 잡기 (weapon 이 있으면 그 무기를 든 채로 잡아야 세요. 'sword' = 나무검(아무 무기도 안 낀 상태))
//   kind 'onehit' : 아무 몬스터나 한 번 때려서 바로 처치하기를 n 번
//   kind 'arrow'  : 활을 쏴서 mob 에게 화살을 n 번 맞추기 (맞추기만 하면 돼요. 죽이지 않아도 됨)
//   stat          : { k: 스탯 키, n: 필요한 찍은 포인트 } (완료할 때 확인) / give = 퀘스트를 받을 때 주는 무기 아이템 (퀘스트에 필요한 무기)
//   reward        : 퀘스트를 완료하면 영구적으로 받는 무기 아이템 (이미 가지고 있으면 또 주지 않아요)
//   ※ 전직할 때마다 그 직업의 퀘스트를 다시 완료해야 해요 (전직하면 완료 기록이 사라져요)
export const JOB_QUESTS = {
  mage: { title: '별빛 시험', kind: 'kill', mob: 'goblin', mobName: '고블린', n: 30, weapon: 'wooden_staff', weaponName: '나무 지팡이', give: 'wooden_staff', stat: { k: 'int', n: 30, name: '마나(INT)' }, reward: 'wooden_staff' },
  warrior: { title: '강철의 시험', kind: 'kill', mob: 'golem', mobName: '골렘', n: 15, weapon: 'sword', weaponName: '나무검', stat: { k: 'str', n: 30, name: '힘(STR)' }, reward: 'wooden_greatsword' },
  rogue: { title: '그림자의 시험', kind: 'onehit', n: 25, mobName: '아무 몬스터', reward: 'wooden_dagger' },
  archer: { title: '사냥꾼의 시험', kind: 'arrow', mob: 'rabbit', mobName: '토끼', n: 15, weapon: 'wooden_bow', weaponName: '나무 활', give: 'wooden_bow', reward: 'wooden_bow' },
};
export function jobQuestText(job) {   // 퀘스트 창·대화에 보이는 한 줄 목표
  const q = JOB_QUESTS[job];
  if (!q) return '';
  let t;
  if (q.kind === 'kill') t = q.weaponName + '로 ' + q.mobName + ' ' + q.n + '마리 잡기';
  else if (q.kind === 'onehit') t = q.mobName + '를 한 방에 처치하기 ' + q.n + '번';
  else t = q.weaponName + '로 화살을 쏴서 ' + q.mobName + ' 맞추기 ' + q.n + '번';
  if (q.stat) t += ' + ' + q.stat.name + ' 스탯 ' + q.stat.n + ' 찍기';
  return t;
}
