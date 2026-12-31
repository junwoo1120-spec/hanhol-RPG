// 아이템 · 스킬 정보 (서버와 브라우저가 같이 쓰는 파일)
// 인벤토리 창·스킬 창의 설명 글, 스킬북 드랍 확률, 플레이어 '내려찍기' 수치가 전부 여기 있어요.

export const INV_CAP = Infinity;              // 인벤토리 칸 수: 무제한 (숫자로 바꾸면 그 칸 수까지만 가질 수 있어요. 서로 다른 아이템 종류 기준, 같은 아이템은 겹쳐 쌓임)
export const EXP_RATE = 1.15;                 // 받는 모든 경험치 배율 (몬스터·퀘스트)
export const HEAL_COOLDOWN = 1;               // 치유붕대를 다시 쓸 수 있을 때까지(초)
export const QUICK_SLOTS = 3;                 // 퀵바 칸 수
// 치유붕대 그림 (파일 없이 코드로 그려요). 띠 색으로 등급 구분
const bandageImg = (c) => 'data:image/svg+xml,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><g transform="rotate(-18 32 32)"><rect x="10" y="16" width="40" height="32" rx="12" fill="#efe3c4" stroke="#5a4328" stroke-width="3"/><ellipse cx="46" cy="32" rx="9" ry="15" fill="#d9c79e" stroke="#5a4328" stroke-width="3"/><ellipse cx="46" cy="32" rx="3" ry="6" fill="#8a7450"/><rect x="18" y="17" width="12" height="30" fill="' + c + '"/><path d="M24 26v12M18 32h12" stroke="#fff" stroke-width="4"/></g></svg>');
export const BOSS_BOOK_CHANCE = 0.01;         // 보스를 잡을 때 스킬북이 나올 확률 (보스에게 피해를 준 사람마다 따로 굴려요)

import { PLAYER_ATK } from './goblin-ai.mjs';

// 플레이어가 쓰는 '내려찍기' (오크 대전사의 스킬을 책으로 배운 것)
export const SLAM = {
  DAMAGE: PLAYER_ATK.DAMAGE * 6 * 1.55,   // 범위 안 몬스터 전부에게 주는 피해: 평타 데미지의 6배 × 1.55 = 9.3배 (평타와 같이 STR·무기 배율이 곱해져요)
  COOLDOWN: 10,      // 쿨타임(초)
  SIZE: 10,          // 정사각형 한 변 길이(m). 쓰는 사람을 중심으로, 바라보던 방향에 맞춰 고정
  DELAY: 0.6,        // 스킬을 누르고 땅을 찍을 때까지(초). 그 사이에 노란 네모로 범위가 보여요
};

// 마법사 '해골 지팡이'(족장 드랍)의 마법 공격 효과 / 광휘 스킬 수치 (여기 숫자만 바꾸면 돼요)
export const WEAK = {
  CHANCE: 0.10,   // 마법 공격(마나 구체)이 맞을 때 나약함이 걸릴 확률 (10%)
  SEC: 5,         // 나약함 지속 시간(초)
  MUL: 0.4,       // 나약함 동안 몬스터의 공격력·체력이 이 배율로 (= -60%). 체력 -60% 는 '받는 피해 1/0.4 = 2.5배'로 처리해요
};
export const RADIANCE = {
  COOLDOWN: 15,   // 쿨타임(초)
  RANGE: 30,      // 이 반지름(m) 안의 몬스터가 맞아요 (몬스터는 뒤를 못 돌아서 방향 상관없이 전부 맞음)
  CHARGE: 1.0,    // 빛을 모으는 시간(초). 이 뒤에 터져요
  BLIND_SEC: 5,   // 실명 시간(초): 공격 못 하고 제자리에서 빙글빙글 돌기만 해요
  MP_MUL: 0.5,   // 피해 = 내 최대 마나 × 0.5
};

// ---------- 직업 기본 스킬 (전직 NPC 가 전직을 축하하며 줘요) ----------
// 피해 숫자는 '기본 피해'예요. 쓰는 사람의 공격력 배율(스탯·무기)이 곱해져요. 쿨타임·마나·범위는 전부 여기 숫자만 바꾸면 돼요 (서버와 화면이 같이 읽어요)
export const SMASH = {        // 검사 '강타': 검을 위에서 아래로 내리쳐 앞쪽 부채꼴을 때려요
  DAMAGE: 11, COOLDOWN: 5, REACH: 4.4, ARC_DEG: 120,
  DELAY: 0.36,                // 모션이 시작되고 실제로 맞는 순간(검이 아래로 내리쳐지는 순간)까지(초) — weapon.js 의 강타 모션 타이밍과 맞춤
};
export const FIREBALL = {     // 마법사 '파이어볼': 앞에 작은 빨간 마법진이 생기고 불덩이가 날아가요 (마나를 쓰는 스킬)
  DAMAGE: 8.5, COOLDOWN: 7, MP: 15,
  CHARGE: 0.5,                // 마법진이 생기고 불덩이가 나갈 때까지(초)
  RANGE: 24, SPEED: 24, HALF_W: 1.0, BODY: 1.0,   // 사거리(m) · 날아가는 속도(m/초) · 판정 폭 · 몬스터 몸집 여유
};
export const RUSH = {         // 도적 '돌진': WINDUP 초 동안 자세를 잡고, 앞으로 DIST m 순간이동하듯 돌진해요. 지나간 길(폭 2×HALF_W m)이 전부 히트박스
  DAMAGE: 11, COOLDOWN: 6, WINDUP: 0.5, DIST: 9, HALF_W: 1.4,
};
export const MULTISHOT = {    // 궁수 '다중 발사': 화살 3발을 한꺼번에 (각 화살이 DAMAGE 피해)
  DAMAGE: 8, COOLDOWN: 6, COUNT: 3, SPREAD_DEG: 9,   // 가운데 화살은 정면, 양옆 화살은 이 각도만큼 벌어져요
  LAUNCH: 0.2,                // 모션이 시작되고 화살이 손을 떠날 때까지(초)
};
export const DESERT_BLESS = {   // 모든 직업이 쓰는 버프 스킬 '사막의 가호' (미라의 스킬을 책으로 익힌 것). 서버와 화면이 같이 읽어요
  DURATION: 5,       // 지속 시간(초)
  COOLDOWN: 25,      // 쿨타임(초)
  TAKEN_MUL: 0.7,    // 버프 중 받는 피해 배율 (-30%)
  DEALT_MUL: 1.3,    // 버프 중 주는 피해 배율 (+30%)
};
// 파라오의 스킬북으로 배우는 스킬 (모든 직업). MUL = 한 번 맞을 때 '평타 몇 배', TICK = 피해 간격(초)
export const SAND_VORTEX = { COOLDOWN: 13, SEC: 5, TICK: 0.5, MUL: 1.3, COUNT: 3, RADIUS: 2.8, ORBIT: 3.5, TURN: 2.4 };   // ORBIT = 도는 반지름, TURN = 도는 빠르기
export const SANDSTORM = { COOLDOWN: 13, SEC: 6, TICK: 0.5, MUL: 1.4, RADIUS: 12, PULL: 9 };   // PULL = 가운데로 빨아들이는 속도(m/초)
export const SKILL_SLOT_KEYS = ['E', 'R', 'T'];   // 스킬을 장착하는 칸 (어떤 스킬이든 어느 칸에나 끼울 수 있어요)
export const STAFF_WEAPONS = ['wooden_staff', 'mana_staff', 'skull_staff'];   // 지팡이: 공격력 배율은 '마나를 쓰는 스킬'(마나 구체·파이어볼 등)에만 적용돼요
export const isStaff = (w) => STAFF_WEAPONS.includes(w);
// 직업별 첫 스킬 (전직하면 받아요)
export const JOB_FIRST_SKILL = { warrior: 'smash', mage: 'fireball', rogue: 'rush', archer: 'multishot' };

// 스킬은 직업 전용: 검 스킬(휩쓸기·내려찍기)은 검사만, 마법 스킬(광휘)은 마법사만. (초보자·궁수·도적은 제한 없음)
// 직업 기본 스킬(강타·파이어볼·돌진·다중 발사)은 그 직업만 써요.
export const SKILL_JOB = { sweep: 'warrior', slam: 'warrior', radiance: 'mage', smash: 'warrior', fireball: 'mage', rush: 'rogue', multishot: 'archer', final_slash: 'warrior', meteor: 'mage', phantom: 'rogue' };
const STRICT_SKILLS = ['smash', 'fireball', 'rush', 'multishot', 'final_slash', 'meteor', 'phantom'];
export const AWAKEN = { smash: 'final_slash', fireball: 'meteor', rush: 'phantom' };
export const PHANTOM = { COOLDOWN: 18, DASH_MAX: 6, SPEED_MUL: 10, SLASH_MUL: 4, BURST_MUL: 8 };
export const FINAL_SLASH = { RADIUS: SLAM.SIZE / 2 * 8, MUL: 30, DELAY: 1.35, COOLDOWN: 18 };
export const METEOR = { RADIUS: SLAM.SIZE / 2 * 8 * 1.5, MUL: 40, DELAY: 4.4, COOLDOWN: 18 };
export const SKILL_KIND_NAME = { warrior: '검 스킬', mage: '마법 스킬', rogue: '도적 스킬', archer: '궁수 스킬' };
export const NO_MAGE_SKILLS = [];   // 마법사만 못 쓰는 스킬 (다른 직업은 전부 사용 가능)
export function skillAllowed(job, id) {
  if (NO_MAGE_SKILLS.includes(id)) return job !== 'mage';
  const owner = SKILL_JOB[id];
  if (!owner) return true;
  if (STRICT_SKILLS.includes(id)) return job === owner;   // 직업 기본 스킬은 그 직업만
  if (job === 'mage' || job === 'warrior') return job === owner;   // 마법사는 마법 스킬만, 검사는 검 스킬만
  return true;
}

// 스킬 목록. 어떤 스킬이든 E·R·T 중 원하는 칸에 장착할 수 있어요. cd = 쿨타임(초), mana = 쓰는 마나(마나를 쓰는 스킬만 지팡이 공격력 보너스를 받아요)
export const SKILL_INFO = {
  sand_vortex: { name: '모래 소용돌이', cd: SAND_VORTEX.COOLDOWN, desc: '소용돌이 ' + SAND_VORTEX.COUNT + '개가 내 주위를 돌며 따라다닙니다. ' + SAND_VORTEX.SEC + '초 동안 닿은 몬스터에게 ' + SAND_VORTEX.TICK + '초마다 <b>평타 ' + SAND_VORTEX.MUL + '배</b> 피해.<br>무기를 들지 않아도 쓸 수 있어요 · 쿨타임 ' + SAND_VORTEX.COOLDOWN + '초' },
  sandstorm: { name: '모래 폭풍', cd: SANDSTORM.COOLDOWN, desc: '내가 쓴 자리에 반지름 ' + SANDSTORM.RADIUS + 'm의 모래 폭풍을 일으켜 몬스터를 가운데로 빨아들입니다. ' + SANDSTORM.SEC + '초 동안 ' + SANDSTORM.TICK + '초마다 <b>평타 ' + SANDSTORM.MUL + '배</b> 피해.<br>무기를 들지 않아도 쓸 수 있어요 · 쿨타임 ' + SANDSTORM.COOLDOWN + '초' },
  phantom: { name: '팬텀 스트라이크', cd: 18, desc: '보는 방향으로 질주하다 몬스터에게 닿으면 <b>평타 4배</b> 8연속 베기 후 잔상이 터져 <b>평타 8배</b> 피해. 시전 중(질주부터 마무리까지) 무적.<br>쿨타임 18초' },
  final_slash: { name: '파이널 슬래쉬', cd: 18, desc: '하늘 높이 뛰어올라 덤블링 후 내려찍어, 주변의 적에게 <b>평타 30배</b> 피해. 시전 중 무적.<br>쿨타임 18초' },
  meteor: { name: '메테오 드라이브', cd: 18, desc: '거대한 마법진에서 메테오를 떨어뜨려, 주변의 적에게 <b>평타 40배</b> 피해.<br>쿨타임 18초' },
  sweep: {
    name: '휩쓸기', cd: 10,
    desc: '검을 크게 휘둘러 앞쪽 넓은 부채꼴 안의 모든 몬스터에게 평타의 2.5배 피해를 줍니다.<br>(쿨타임 10초)<br>' +
      '<span style="color:#7a5a30">스킬북으로 배우는 스킬</span>',
  },
  smash: {
    name: '강타', cd: SMASH.COOLDOWN,
    desc: '검을 높이 들었다가 위에서 아래로 힘껏 내리쳐 앞쪽 부채꼴 안의 모든 몬스터에게 <b>' + SMASH.DAMAGE + '</b>의 피해를 줍니다.<br>' +
      '쿨타임 ' + SMASH.COOLDOWN + '초<br>' +
      '<span style="color:#7a5a30">검사의 기본 스킬</span>',
  },
  fireball: {
    name: '파이어볼', cd: FIREBALL.COOLDOWN, mana: FIREBALL.MP,
    desc: '앞에 작은 빨간 마법진을 만들고, 그 안에서 불덩이를 쏘아 보냅니다. 가장 먼저 맞은 몬스터에게 <b>' + FIREBALL.DAMAGE + '</b>의 피해를 줍니다.<br>' +
      '마나 ' + FIREBALL.MP + ' 소모 · 쿨타임 ' + FIREBALL.COOLDOWN + '초<br>' +
      '<span style="color:#7a5a30">마법사의 기본 스킬 · 마나를 쓰는 스킬이라 지팡이 공격력 보너스를 받아요</span>',
  },
  rush: {
    name: '돌진', cd: RUSH.COOLDOWN,
    desc: RUSH.WINDUP + '초 동안 자세를 잡았다가 앞으로 ' + RUSH.DIST + 'm 순간이동하듯 돌진합니다. 지나간 길 위에 있던 모든 몬스터에게 <b>' + RUSH.DAMAGE + '</b>의 피해를 줍니다.<br>' +
      '자세를 잡는 동안은 움직일 수 없어요 · 쿨타임 ' + RUSH.COOLDOWN + '초<br>' +
      '<span style="color:#7a5a30">도적의 기본 스킬</span>',
  },
  multishot: {
    name: '다중 발사', cd: MULTISHOT.COOLDOWN,
    desc: '화살 ' + MULTISHOT.COUNT + '발을 한꺼번에 쏩니다. 화살 하나하나가 <b>' + MULTISHOT.DAMAGE + '</b>의 피해를 줍니다. (정면 + 양옆으로 살짝 벌어져 나가요)<br>' +
      '활을 들고 있어야 사용 · 쿨타임 ' + MULTISHOT.COOLDOWN + '초<br>' +
      '<span style="color:#7a5a30">궁수의 기본 스킬</span>',
  },
  slam: {
    name: '내려찍기', cd: SLAM.COOLDOWN,
    desc: '검을 높이 들었다가 땅을 힘껏 내려찍습니다.<br>' +
      '쓰면 바닥에 노란 네모(' + SLAM.SIZE + 'm × ' + SLAM.SIZE + 'm)로 범위가 뜨고, ' + SLAM.DELAY + '초 뒤 땅이 부서지며 파편이 솟아오릅니다. 범위 안의 모든 몬스터에게 <b>' + SLAM.DAMAGE + '</b>의 피해를 줍니다.<br>' +
      '쿨타임 ' + SLAM.COOLDOWN + '초 · 검을 들고 있어야 사용<br>' +
      '<span style="color:#7a5a30">오크 대전사의 기술을 책으로 익힌 스킬</span>',
  },
  desert_bless: {
    name: '사막의 가호', cd: DESERT_BLESS.COOLDOWN,
    desc: '몸에 모래 회오리를 두르고 노란 기운을 일으킵니다. <b>' + DESERT_BLESS.DURATION + '초</b> 동안 받는 피해가 <b>' + Math.round((1 - DESERT_BLESS.TAKEN_MUL) * 100) + '%</b> 줄고, 주는 피해가 <b>' + Math.round((DESERT_BLESS.DEALT_MUL - 1) * 100) + '%</b> 늘어납니다.<br>' +
      '무기를 들지 않아도 쓸 수 있어요 · 쿨타임 ' + DESERT_BLESS.COOLDOWN + '초<br>' +
      '<span style="color:#7a5a30">모든 직업이 쓸 수 있는 스킬 · 미라의 기술을 책으로 익힌 스킬</span>',
  },
  radiance: {
    name: '광휘', cd: RADIANCE.COOLDOWN,
    desc: '몸 안의 빛을 모았다가 사방으로 터뜨립니다. ' + RADIANCE.CHARGE + '초 뒤 반지름 ' + RADIANCE.RANGE + 'm 안의 모든 몬스터에게 <b>내 최대 마나 × ' + RADIANCE.MP_MUL + '</b>의 피해를 주고, ' + RADIANCE.BLIND_SEC + '초 동안 <b>실명</b>시킵니다.<br>' +
      '실명된 몬스터는 눈이 노란 빛에 가려져 공격하지 못하고 제자리에서 빙글빙글 돌기만 해요.<br>' +
      '쿨타임 ' + RADIANCE.COOLDOWN + '초<br>' +
      '<span style="color:#7a5a30">우르카툼바의 빛 기술을 책으로 익힌 스킬</span>',
  },
};

// 아이템 목록.
//  kind 'skillbook' : 인벤토리에서 '배우기'를 누르면 책이 사라지고 skill 을 배움
//  kind 'material'  : 재료 (겹쳐 쌓임)
//  kind 'gear'      : 장비. slot 칸에 장착하면 hp 만큼 최대 체력이 늘어남 (겹쳐 쌓이지 않고 한 개씩 한 칸)
export const ITEMS = {
  book_slam: {
    name: '스킬북: 내려찍기', kind: 'skillbook', skill: 'slam', icon: '📕', label: '스킬북',
    desc: '오크 대전사의 기술 \'내려찍기\'가 적힌 스킬북입니다.<br>배우기를 누르면 책이 사라지고, 스킬 창에서 E·R·T 중 원하는 칸에 장착할 수 있어요.<br>' +
      '<span style="color:#7a5a30">(이미 배운 스킬이면 배울 수 없어요)</span>',
  },
  book_sweep: {
    name: '스킬북: 휩쓸기', kind: 'skillbook', skill: 'sweep', icon: '📘', label: '스킬북',
    desc: '검을 수평으로 크게 휘두르는 기술 \'휩쓸기\'가 적힌 스킬북입니다.<br>배우기를 누르면 책이 사라지고, 스킬 창에서 E·R·T 중 원하는 칸에 장착할 수 있어요.<br>' +
      '<span style="color:#7a5a30">(이미 배운 스킬이면 배울 수 없어요)</span>',
  },
  rabbit_pelt: { name: '토끼 가죽', kind: 'material', icon: '🐰', img: '/ui/items/rabbit_pelt.png', label: '재료', desc: '토끼를 잡은 후 벗겨낸 가죽 입니다.' },
  rabbit_liver: { name: '토끼 간', kind: 'material', icon: '🥩', img: '/ui/items/rabbit_liver.png', label: '재료', desc: '용왕님이 좋아하는 토끼 간 입니다.' },
  slime_goo: { name: '슬라임 점액', kind: 'material', icon: '🟢', img: '/ui/items/slime_goo.png', label: '재료', desc: '슬라임을 잡고 나온 찌꺼기입니다.' },
  mana_low: { name: '하급 마정석', kind: 'material', icon: '💠', img: '/ui/items/mana_low.png', label: '재료', desc: '이 세상의 재화인 마정석 입니다.<br>여러 방면으로 사용할 수 있습니다.' },
  golem_core: { name: '골렘 코어', kind: 'material', icon: '🔷', img: '/ui/items/golem_core.png', label: '재료', desc: '골렘의 눈에 박혀 있던 빛나는 보석입니다.' },
  orc_hide: { name: '오크 가죽', kind: 'material', icon: '🟩', img: '/ui/orc_hide.png', label: '재료', desc: '냄새나는 오크 가죽 입니다.' },
  // 무기 장비: 장착하면 손에 드는 무기가 오크 도끼로 바뀌고, 평타·휩쓸기·내려찍기 모션도 도끼 전용이 돼요 (weapon.js 의 MOTION.orc_axe)
  // 전직 퀘스트용 무기 (전직 NPC 가 퀘스트를 받을 때 줘요). 공격력 배율 dmg 는 여기서 바꿔요
  //  나무 지팡이: 나무검처럼 휘둘러요 (배율 1) / 나무 활: 평타가 화살이 돼요 (기본 공격 2 × 2 = 데미지 4)
  wooden_staff: { name: '나무 지팡이', kind: 'gear', slot: 'weapon', weapon: 'wooden_staff', dmg: 1, stack: false, icon: '🪄', label: '무기', note: '장착하면 들고 있는 무기가<br>나무 지팡이로 바뀌어요.<br>공격력은 나무검과 같아요.', desc: '마법사 전직 퀘스트에서 받은 나무 지팡이입니다.<br>끝에 작은 구슬이 박혀 있어요.' },
  wooden_bow: { name: '나무 활', kind: 'gear', slot: 'weapon', weapon: 'wooden_bow', dmg: 1, stack: false, icon: '🏹', label: '무기', note: '장착하고 공격하면 화살이 나가요.<br>화살 데미지는 평타의 0.65배,<br>사거리는 평타의 5배예요.', desc: '궁수 전직 퀘스트에서 받은 나무 활입니다.<br>공격하면 화살이 날아가요.<br>(데미지 평타의 0.65배 · 사거리 5배)' },
  // 전직 퀘스트를 완료하면 영구적으로 받는 무기 (한 번 받으면 계속 가져요). 공격력 배율 dmg 는 여기서 바꿔요
  wooden_greatsword: { name: '나무 대검', kind: 'gear', slot: 'weapon', weapon: 'wooden_greatsword', dmg: 1.5, spd: 0.6, stack: false, icon: '🗡️', label: '무기', note: '장착하면 들고 있는 무기가<br>나무 대검으로 바뀌어요.<br>두 손으로 잡는 양날검이고<br>공격력은 나무검의 1.5배,<br>공격 속도는 0.6배(느림)예요.', desc: '검사 전직 퀘스트를 완료하고 받은 나무 대검입니다.<br>양쪽에 날이 선 곧은 칼로, 두 손으로 잡고 휘둘러요.' },
  wooden_dagger: { name: '나무 단검', kind: 'gear', slot: 'weapon', weapon: 'wooden_dagger', dmg: 0.8, spd: 1.3, stack: false, icon: '🔪', label: '무기', note: '장착하면 들고 있는 무기가<br>나무 단검으로 바뀌어요.<br>공격력은 나무검의 0.8배,<br>공격 속도는 1.3배(빠름)예요.', desc: '도적 전직 퀘스트를 완료하고 받은 나무 단검입니다.<br>작고 가벼워요.' },
  orc_axe: { name: '오크 도끼', kind: 'gear', slot: 'weapon', weapon: 'orc_axe', dmg: 2.2, stack: false, icon: '🪓', img: '/ui/orc_axe.png', label: '무기', note: '장착하면 들고 있는 무기가<br>오크 도끼로 바뀌어요.<br>공격력이 나무검의 2.2배예요.', desc: '오크가 쓰던 낡은 도끼 입니다.<br>나무검보다 2.2배 강합니다.' },
  // 제작 무기: 대장간 제작대에서 만들어요 (CRAFT_RECIPES). 장착하면 손에 드는 무기가 돌 검으로 바뀌고, 공격력(평타·스킬 전부)이 dmg 배가 돼요 (돌 검 1.4배, 오크 도끼 2.2배). 공격 속도는 나무검과 같아요
  stone_sword: { name: '돌 검', kind: 'gear', slot: 'weapon', weapon: 'stone_sword', dmg: 1.4, stack: false, icon: '🗡️', img: '/ui/stone_sword.png', label: '무기', note: '장착하면 들고 있는 무기가<br>돌 검으로 바뀌어요.<br>공격력이 나무검의 1.4배예요.', desc: '단단한 돌을 갈아 만든 검입니다.<br>나무검보다 1.4배 강합니다.' },
  // 철 (골렘이 떨어뜨림) · 철검 (대장간 제작: 마정석 300개 + 철 50개). 철검은 돌 검보다 희고 반짝이는 은빛이에요. 공격력 배율 dmg 는 여기서 바꿔요
  iron: { name: '철', kind: 'material', icon: '🔩', img: '/ui/iron.png', label: '재료', desc: '단단하고 묵직한 철 덩어리입니다.<br>대장간에서 무기를 만들 때 쓰여요.' },
  iron_sword: { name: '철검', kind: 'gear', slot: 'weapon', weapon: 'iron_sword', dmg: 3, stack: false, icon: '⚔️', img: '/ui/iron_sword.png', label: '무기', note: '장착하면 들고 있는 무기가<br>철검으로 바뀌어요.<br>공격력이 나무검의 3배예요.', desc: '단단한 철을 벼려 만든 검입니다.<br>돌 검보다 희고 반짝입니다.' },
  // 대검·단검 (대장간 제작). 공격력 = 검 배율 × (대검 1.5 / 단검 0.8), 공격 속도 spd = 대검 0.6배(느림) / 단검 1.3배(빠름). 나무 대검·나무 단검은 전직 퀘스트 보상
  // spd 가 없으면 나무검과 같은 속도(1). weapon.js 의 GREAT_SPD / DAGGER_SPD 도 같은 값으로 맞춰요
  stone_greatsword: { name: '돌 대검', kind: 'gear', slot: 'weapon', weapon: 'stone_greatsword', dmg: 2.1, spd: 0.6, stack: false, icon: '⚔️', label: '무기', note: '두 손으로 잡는 돌 양날검이에요.<br>공격력은 나무검의 2.1배,<br>공격 속도는 0.6배(느림)예요.', desc: '단단한 돌을 갈아 만든 양날 대검입니다.<br>두 손으로 잡고 휘둘러요.' },
  iron_greatsword: { name: '철 대검', kind: 'gear', slot: 'weapon', weapon: 'iron_greatsword', dmg: 4.5, spd: 0.6, stack: false, icon: '⚔️', label: '무기', note: '두 손으로 잡는 철 양날검이에요.<br>공격력은 나무검의 4.5배,<br>공격 속도는 0.6배(느림)예요.', desc: '단단한 철을 벼려 만든 양날 대검입니다.<br>희고 묵직하게 빛나요.' },
  stone_dagger: { name: '돌 단검', kind: 'gear', slot: 'weapon', weapon: 'stone_dagger', dmg: 1.12, spd: 1.3, stack: false, icon: '🔪', label: '무기', note: '짧고 가벼운 돌 단검이에요.<br>공격력은 나무검의 1.12배,<br>공격 속도는 1.3배(빠름)예요.', desc: '돌을 갈아 만든 단검입니다.<br>작고 가벼워요.' },
  iron_dagger: { name: '철 단검', kind: 'gear', slot: 'weapon', weapon: 'iron_dagger', dmg: 2.4, spd: 1.3, stack: false, icon: '🔪', label: '무기', note: '짧고 날카로운 철 단검이에요.<br>공격력은 나무검의 2.4배,<br>공격 속도는 1.3배(빠름)예요.', desc: '철을 벼려 만든 단검입니다.<br>작지만 날이 서 있어요.' },
  // 샌드 무기 (대장간 제작: 전갈 껍질 + 마정석 + 자칼 가죽). 공격력 배율 dmg 는 여기서 바꿔요 (철검 3 · 철 대검 4.5 · 철 단검 2.4 보다 강함)
  sand_sword: { name: '샌드 소드', kind: 'gear', slot: 'weapon', weapon: 'sand_sword', dmg: 4.5, stack: false, icon: '🗡️', img: '/ui/sand_sword.png', label: '무기', note: '장착하면 들고 있는 무기가<br>샌드 소드로 바뀌어요.<br>공격력이 나무검의 4.5배예요.', desc: '전갈의 껍질을 벼려 만든 황금빛 곡도입니다.<br>날끝은 독침처럼 붉고, 날밑은 전갈의 집게를 닮았어요.' },
  sand_greatsword: { name: '샌드 대검', kind: 'gear', slot: 'weapon', weapon: 'sand_greatsword', dmg: 6.75, spd: 0.6, stack: false, icon: '⚔️', img: '/ui/sand_greatsword.png', label: '무기', note: '두 손으로 잡는 샌드 양날검이에요.<br>공격력은 나무검의 6.75배,<br>공격 속도는 0.6배(느림)예요.', desc: '전갈 껍질 마디를 겹쳐 벼린 거대한 대검입니다.<br>커다란 집게 날밑이 상대의 칼을 붙잡을 것 같아요.' },
  sand_dagger: { name: '샌드 단검', kind: 'gear', slot: 'weapon', weapon: 'sand_dagger', dmg: 3.6, spd: 1.3, stack: false, icon: '🔪', img: '/ui/sand_dagger.png', label: '무기', note: '짧고 휘어진 샌드 단검이에요.<br>공격력은 나무검의 3.6배,<br>공격 속도는 1.3배(빠름)예요.', desc: '전갈의 꼬리를 닮은 휘어진 단검입니다.<br>붉은 독침 끝이 번뜩여요.' },
  orc_heart: { name: '오크 심장', kind: 'material', icon: '❤️', img: '/ui/orc_heart.png', label: '재료', desc: '오크의 거대한 심장 입니다.<br>어딘가에 쓰일지도 모릅니다...' },
  // 고릴라 전리품 (그림 파일이 없어서 이모지로 보여요. /ui/gorilla_hide.png, /ui/gorilla_skull.png 를 올리고 img 를 추가하면 그림으로 바뀌어요)
  gorilla_hide: { name: '고릴라의 두꺼운 가죽', kind: 'material', icon: '🟫', label: '재료', desc: '고릴라의 두꺼운 가죽입니다.' },
  gorilla_skull: { name: '고릴라의 두개골', kind: 'material', icon: '💀', label: '재료', desc: '고릴라의 단단한 두개골 입니다.' },
  goblin_armor: { name: '고블린 갑옷', kind: 'gear', slot: 'armor', hp: 5, stack: false, icon: '🦺', img: '/ui/items/goblin_armor.png', label: '갑옷', desc: '고블린이 입던 갑옷 입니다.<br>더럽습니다.' },
  goblin_pants: { name: '고블린 바지', kind: 'gear', slot: 'pants', hp: 5, stack: false, icon: '👖', img: '/ui/items/goblin_pants.png', label: '바지', desc: '고블린이 입던 바지 입니다.<br>더럽습니다.' },
  // 마법사 두 번째 지팡이 (나무 지팡이 다음 단계, 대장간 제작: 골렘 코어 1 + 마정석 50 + 철 10 + 슬라임 점액 100). 공격력 배율 dmg 는 여기서 바꿔요
  mana_staff: { name: '마정석 지팡이', kind: 'gear', slot: 'weapon', weapon: 'mana_staff', dmg: 2, stack: false, icon: '🪄', label: '무기', note: '장착하면 들고 있는 무기가<br>마정석 지팡이로 바뀌어요.<br>공격력이 나무검의 2배예요.', desc: '골렘 코어와 마정석을 철 장식에 박아 만든 지팡이입니다.<br>끝의 커다란 수정이 푸르게 빛나요.' },
  // ----- 정글 부족 족장 '우르카툼바' 드랍 (LOOT.tribe) -----
  skull_staff: { name: '족장의 해골 지팡이', kind: 'gear', slot: 'weapon', weapon: 'skull_staff', dmg: 4.5, stack: false, icon: '💀', label: '무기', note: '장착하면 들고 있는 무기가<br>해골 지팡이로 바뀌어요.<br>마법 공격 데미지가 4.5배!<br>마법 공격이 맞은 몬스터는 10% 확률로<br>5초간 나약해져요.', desc: '정글 부족 족장 우르카툼바가 들고 있던 지팡이입니다.<br>뿔 달린 해골과 송곳니, 붉은 천이 달려 있어요.<br><br><b>· 착용 시 마법 공격 데미지 4.5배</b><br><b>· 마법 공격이 맞으면 10% 확률로 \'나약함\'</b><br>(5초간 상대의 공격력과 체력 -60%, 몸에 검은 기운이 감돌아요)' },
  book_radiance: { name: '스킬북: 광휘', kind: 'skillbook', skill: 'radiance', icon: '📙', label: '스킬북', desc: '우르카툼바의 빛 기술 \'광휘\'가 적힌 스킬북입니다.<br>배우기를 누르면 책이 사라지고, 스킬 창에서 E·R·T 중 원하는 칸에 장착할 수 있어요.<br><span style="color:#7a5a30">(이미 배운 스킬이면 배울 수 없어요)</span>' },
  jackal_hide: { name: '자칼 가죽', kind: 'material', icon: '🟤', label: '재료', desc: '사막의 자칼에게서 벗겨낸 질긴 가죽입니다.<br>모래바람에 단련되어 결이 거칠어요.' },
  scorpion_shell: { name: '전갈 껍질', kind: 'material', icon: '🦂', label: '재료', desc: '사막 전갈의 단단한 껍질입니다.<br>각진 마디마다 황갈색 결이 나 있어요.' },
  scorpion_claw: { name: '전갈 집게', kind: 'material', icon: '🦀', label: '재료', desc: '전갈의 커다란 집게입니다.<br>끝이 날카롭게 휘어 있어요.' },
  jackal_necklace: { name: '자칼 목걸이', kind: 'gear', slot: 'head', con: 10, stack: false, icon: '📿', label: '투구', note: '투구 칸에 끼는 목걸이예요.<br>체력(CON) 스탯 +10을 줘요.', desc: '자칼이 목에 걸고 있던 황금과 비취 목걸이입니다.<br>묵직한 금테 사이로 초록빛이 흘러요.<br><br><b>· 착용 시 체력(CON) 스탯 +10</b>' },
  tribe_mask: { name: '족장의 해골 가면', kind: 'gear', slot: 'head', hpPct: 0.25, stack: false, icon: '💀', label: '가면', note: '쓰면 얼굴에 해골 가면이 보여요.<br>최대 체력이 25% 늘어나요.', desc: '붉은 줄이 그어진 족장의 해골 가면입니다.<br>눈구멍 너머로 세상이 새하얗게 보여요.<br><br><b>· 착용 시 최대 체력 +25%</b>' },
  // ----- 치유붕대 (대장간 '아이템 제작대'에서 만들어요). heal = 최대 체력에서 회복하는 비율 -----
  heal_bandage_low: { name: '조잡한 치유붕대', kind: 'use', heal: 0.02, icon: '🩹', img: bandageImg('#8a8a7a'), label: '회복 2%', desc: '붕대에 마정석 가루를 대충 묻혔습니다.<br>사용하면 <b>최대 체력의 2%</b>를 회복해요.' },
  heal_bandage_mid: { name: '평범한 치유붕대', kind: 'use', heal: 0.05, icon: '🩹', img: bandageImg('#3f8f4a'), label: '회복 5%', desc: '마정석의 힘이 고르게 스며든 붕대입니다.<br>사용하면 <b>최대 체력의 5%</b>를 회복해요.' },
  heal_bandage_high: { name: '상급 붕대', kind: 'use', heal: 0.08, icon: '🩹', img: bandageImg('#b8323a'), label: '회복 8%', desc: '마정석을 듬뿍 먹여 은은하게 빛나는 붕대입니다.<br>사용하면 <b>최대 체력의 8%</b>를 회복해요.' },
  // ----- 사막 미라 드랍 (LOOT.mummy) -----
  bandage: { name: '붕대', kind: 'material', icon: '🩹', img: '/ui/items/bandage.png', label: '재료', desc: '미라의 몸을 칭칭 감고 있던 낡은 붕대입니다.<br>모래먼지가 잔뜩 묻어 있어요.' },
  mummy_head: { name: '미라 머리', kind: 'material', icon: '🧟', img: '/ui/items/mummy_head.png', label: '재료', desc: '붕대로 칭칭 감긴 미라의 머리입니다.<br>사막 한가운데 꽂힌 불 없는 횃불 막대기에 올릴 수 있을 것 같아요...' },
  book_desert_bless: { name: '스킬북: 사막의 가호', kind: 'skillbook', skill: 'desert_bless', icon: '📒', label: '스킬북', desc: '미라의 기술 \'사막의 가호\'가 적힌 스킬북입니다.<br>배우기를 누르면 책이 사라지고, 스킬 창에서 E·R·T 중 원하는 칸에 장착할 수 있어요.<br><span style="color:#7a5a30">(마법사를 포함한 모든 직업이 배울 수 있어요 · 이미 배운 스킬이면 배울 수 없어요)</span>' },
  // ----- 피라미드 파라오 드랍 (LOOT.pharaoh) -----
  pharaoh_mask: { name: '파라오 가면', kind: 'gear', slot: 'head', hpPct: 0.4, stack: false, icon: '🎭', label: '가면', note: '쓰면 얼굴에 황금 파라오 가면이 보여요.<br>최대 체력이 40% 늘어나요.', desc: '파랑·금 줄무늬 두건이 달린 황금 파라오 가면입니다.<br>붉은 보석 눈이 어둠 속에서도 빛나요.<br><br><b>· 착용 시 최대 체력 +40%</b>' },   // 능력치(체력 +40%)는 정해 주신 값이 없어서 임의로 잡았어요 — hpPct 만 고치면 돼요
  sand: { name: '모래', kind: 'material', icon: '⏳', label: '재료', desc: '피라미드 깊은 곳에서 얻은 고운 금빛 모래입니다.<br>손에 쥐면 스르르 흘러내려요.' },
  book_sandstorm: { name: '스킬북: 모래 폭풍', kind: 'skillbook', skill: 'sandstorm', icon: '📕', label: '스킬북', desc: '파라오의 기술 \'모래 폭풍\'이 적힌 스킬북입니다.<br>배우기를 누르면 책이 사라지고, 스킬 창에서 E·R·T 중 원하는 칸에 장착할 수 있어요.' },
  book_sand_vortex: { name: '스킬북: 모래 소용돌이', kind: 'skillbook', skill: 'sand_vortex', icon: '📗', label: '스킬북', desc: '파라오의 기술 \'모래 소용돌이\'가 적힌 스킬북입니다.<br>배우기를 누르면 책이 사라지고, 스킬 창에서 E·R·T 중 원하는 칸에 장착할 수 있어요.' },
};
export const GEAR_SLOT_NAME = { armor: '갑옷', pants: '바지', weapon: '무기', head: '투구' };
// 무기 아이템 목록 (순서 = 다른 플레이어에게 "이 무기를 들었다"고 알릴 때 쓰는 번호). 무기를 추가할 땐 위 ITEMS 의 끝쪽에 넣어서 번호가 안 바뀌게 해요
export const WEAPON_IDS = Object.keys(ITEMS).filter((k) => ITEMS[k].kind === 'gear' && ITEMS[k].slot === 'weapon');

// 대장간 제작 목록 (제작대에서 E). time = 제작 시간(초), mats = 필요 재료, result = 완성되는 아이템.
// craftable: false 면 목록에만 보이고 아직 만들 수 없어요. 재료·시간을 바꾸려면 여기만 고치면 돼요 (서버와 화면이 같이 읽어요)
// 대장간 분류: 자기 직업에 맞는 분류만 보여요 (jobs 에 null = 전직 전 초보자). 아래 CRAFT_RECIPES 의 cat 이 이 id 예요
export const CRAFT_CATEGORIES = [
  { id: 'sword', name: '검', icon: '🗡️', jobs: [null, 'warrior'] },
  { id: 'greatsword', name: '대검', icon: '⚔️', jobs: ['warrior'] },
  { id: 'dagger', name: '단검', icon: '🔪', jobs: ['rogue'] },
  { id: 'bow', name: '활', icon: '🏹', jobs: ['archer'] },
  { id: 'staff', name: '지팡이', icon: '🪄', jobs: ['mage'] },
];
// 검·대검·단검은 나무/돌/철이 재료·시간이 모두 같아요. 활·지팡이는 모양(목록)만 만들어 뒀고 craftable: false (나중에 추가). tag/note = 목록에 보이는 작은 글
const SWORD_MATS = { stone: { time: 30, mats: [{ id: 'mana_low', n: 5 }, { id: 'rabbit_liver', n: 5 }] }, iron: { time: 120, mats: [{ id: 'mana_low', n: 300 }, { id: 'iron', n: 50 }] } };
const scaleMats = (mats, f) => mats.map((m) => ({ id: m.id, n: Math.max(1, Math.round(m.n * f)) }));   // 재료 개수에 배수를 곱해요 (소수는 반올림)
const swordTiers = (cat, wood, stone, iron, woodNote, matMul = 1) => [
  { id: wood.id, cat, name: wood.name, icon: wood.icon, craftable: false, tag: wood.tag, note: woodNote },
  { id: stone.id, cat, name: stone.name, result: stone.id, craftable: true, time: SWORD_MATS.stone.time, mats: scaleMats(SWORD_MATS.stone.mats, matMul) },
  { id: iron.id, cat, name: iron.name, result: iron.id, craftable: true, time: SWORD_MATS.iron.time, mats: scaleMats(SWORD_MATS.iron.mats, matMul) },
];
// 샌드 무기 (소드 · 대검 · 단검): 전갈 껍질 50 + 마정석 2000 + 자칼 가죽 30 (소드 기준). 대검은 1.5배 · 단검은 0.8배 (다른 검류와 같은 규칙)
const SAND_MATS = [{ id: 'scorpion_shell', n: 50 }, { id: 'mana_low', n: 2000 }, { id: 'jackal_hide', n: 30 }];
const SAND_TIME = 180;   // 제작 시간(초)
const sandRecipes = () => [['sword', 'sand_sword', '샌드 소드', 1], ['greatsword', 'sand_greatsword', '샌드 대검', 1.5], ['dagger', 'sand_dagger', '샌드 단검', 0.8]]
  .map(([cat, id, name, mul]) => ({ id, cat, name, result: id, craftable: true, time: SAND_TIME, mats: scaleMats(SAND_MATS, mul) }));
export const CRAFT_RECIPES = [
  ...swordTiers('sword', { id: 'wooden_sword', name: '나무검', icon: '🗡️', tag: '기본' }, { id: 'stone_sword', name: '돌 검' }, { id: 'iron_sword', name: '철검' }, '처음부터 가지고 있는 기본 무기예요'),
  ...swordTiers('greatsword', { id: 'wooden_greatsword', name: '나무 대검', icon: '⚔️', tag: '보상' }, { id: 'stone_greatsword', name: '돌 대검' }, { id: 'iron_greatsword', name: '철 대검' }, '검사 전직 퀘스트 보상으로 받아요', 1.5),   // 대검 재료 = 검의 1.5배
  ...swordTiers('dagger', { id: 'wooden_dagger', name: '나무 단검', icon: '🔪', tag: '보상' }, { id: 'stone_dagger', name: '돌 단검' }, { id: 'iron_dagger', name: '철 단검' }, '도적 전직 퀘스트 보상으로 받아요', 0.8),   // 단검 재료 = 검의 0.8배
  ...sandRecipes(),
  { id: 'wooden_bow', cat: 'bow', name: '나무 활', icon: '🏹', craftable: false, tag: '보상', note: '궁수 전직 퀘스트 보상으로 받아요' },
  { id: 'stone_bow', cat: 'bow', name: '돌 활', icon: '🏹', craftable: false, note: '나중에 만들 수 있게 돼요' },
  { id: 'iron_bow', cat: 'bow', name: '철 활', icon: '🏹', craftable: false, note: '나중에 만들 수 있게 돼요' },
  { id: 'wooden_staff', cat: 'staff', name: '나무 지팡이', icon: '🪄', craftable: false, tag: '보상', note: '마법사 전직 퀘스트 보상으로 받아요' },
  { id: 'mana_staff', cat: 'staff', name: '마정석 지팡이', result: 'mana_staff', time: 120, craftable: true, mats: [{ id: 'golem_core', n: 1 }, { id: 'mana_low', n: 50 }, { id: 'iron', n: 10 }, { id: 'slime_goo', n: 100 }] },   // 나무 지팡이 다음 단계
];
// ---------- 아이템 제작대 (대장간): 바로 만들어져요 ----------
export const ITEM_RECIPES = [['heal_bandage_low', 10], ['heal_bandage_mid', 50], ['heal_bandage_high', 150]]
  .map(([id, mana]) => ({ id, result: id, mats: [{ id: 'bandage', n: 1 }, { id: 'mana_low', n: mana }] }));
// ---------- 퀘스트 (마을 이장이 줘요) ----------
// 메인퀘스트는 main_1 → main_2 → main_3 순서로 이어져요 (prev = 먼저 끝내야 하는 퀘스트).
// goal = 모아야 하는 아이템. 이장에게 줘도 인벤토리에서 빠지지 않아요 (가진 걸 확인만 해요. 입고 있는 장비도 가진 걸로 쳐요).
// goalText = 퀘스트 창에 보이는 목표 글, reward = 보상 (exp 와 아이템).
// main_1 의 exp 82 = 1레벨 필요 경험치(165)의 절반 → 1레벨에서 2레벨로 가는 길의 중간쯤
export const QUEST_DEFS = {
  main_1: {
    id: 'main_1', title: '메인퀘스트 1', summary: '토끼 간 5개 구하기', goalText: '토끼 간 5개 구하기',
    desc: '마을 이장이 토끼 간 5개를 구해다 달라고 부탁했다.\n평원의 토끼를 사냥해서 토끼 간을 모은 뒤, 이장에게 가져다주자.',
    goal: { item: 'rabbit_liver', n: 5 },
    reward: { exp: 82, items: [{ id: 'mana_low', n: 5 }] },
  },
  main_2: {
    id: 'main_2', prev: 'main_1', title: '메인퀘스트 2', summary: '마정석 10개 구하기', goalText: '하급 마정석 10개 구하기',
    desc: '이장이 이번에는 마정석 10개를 구해보라고 했다.\n고블린·슬라임·골렘 같은 몬스터를 사냥하면 마정석을 얻을 수 있다.\n10개를 모으면 이장에게 가자. (이장에게 보여주기만 하고 빼앗기지는 않는다)',
    goal: { item: 'mana_low', n: 10 },
    reward: { exp: 200, items: [{ id: 'rabbit_pelt', n: 10 }] },
  },
  main_3: {
    id: 'main_3', prev: 'main_2', title: '메인퀘스트 3', summary: '돌 검 만들기', goalText: '돌 검 만들기',
    desc: '이장이 이제 강해질 시간이라며 돌 검을 만들어보라고 했다.\n대장간 제작대에서 돌 검(하급 마정석 5개 + 토끼 간 5개)을 만들어 이장에게 보여주자.',
    goal: { item: 'stone_sword', n: 1 },
    reward: { exp: 250, items: [{ id: 'mana_low', n: 20 }] },
  },
};
// 이장 대사 (선택지는 화면 아래 버튼으로 떠요). 퀘스트 상태에 따라 화면(main.js)이 골라서 보여줘요
// quests[퀘스트id] = { intro(처음 말 걸 때, 없으면 위 intro), accepted(수락 후), waiting(아직 모자람), ready(다 모음), rewarded(보상 받은 뒤) }
export const CHIEF_TALK = {
  name: '마을 이장',
  intro: '허허 안녕하신가? 나는 이 마을의 이장이라네. 내 부탁을 좀 들어주지 않겠나?',
  introChoices: ['메인퀘스트 시작하기', '거절하기'],
  declined: '그런가... 마음이 바뀌면 언제든 다시 찾아오게나.',
  readyChoice: '보상 받기',
  done: '자네 덕분에 한시름 놓았다네. 정말 고맙네!',
  close: '닫기',
  quests: {
    main_1: {
      accepted: '고맙구먼! 평원의 토끼들에게서 토끼 간 5개만 구해다 주게나. 부탁하네.',
      waiting: '토끼 간은 아직 다 구하지 못했나? 서두를 건 없으니 천천히 구해다 주게나.',
      ready: '오오, 토끼 간을 구해왔구먼! 정말 고맙네. 약소하지만 보답을 받아주게나.',
      rewarded: '고맙네! 자네 덕분에 큰 도움이 되었네.',
    },
    main_2: {
      intro: '허허 토끼간을 구해다 주어서 고맙네. 그럼 이번엔 마정석 10개를 구해보게나.',
      accepted: '고맙구먼! 몬스터들이 가끔 떨어뜨리는 마정석을 10개만 구해다 주게나.',
      waiting: '마정석은 아직 다 구하지 못했나? 천천히 구해다 주게나.',
      ready: '오오, 마정석을 다 구해왔구먼! 정말 고맙네. 보답을 받아주게나. 마정석은 자네가 계속 가지고 있게나.',
      rewarded: '고맙네! 자네는 정말 믿음직한 사람이구먼.',
    },
    main_3: {
      intro: '마정석을 구해줘서 고맙네. 이제 자네도 강해질 시간이군. 돌검을 만들어보게나.',
      accepted: '대장간 제작대에서 돌 검을 만들 수 있다네. 재료를 챙겨서 가보게나.',
      waiting: '돌 검은 아직 만들지 못했나? 대장간 제작대를 찾아가 보게나.',
      ready: '오오, 돌 검을 만들었구먼! 한결 든든하네. 보답을 받아주게나.',
      rewarded: '자네가 점점 강해지는 모습이 보기 좋구먼! 앞으로도 몸조심하게나.',
    },
  },
};

// 들고 있는 무기로 정해지는 공격력 배율 (무기를 안 끼면 나무검 = 1배). gear = { weapon: 아이템id | null, ... }
export const weaponDmg = (gear) => { const d = gear && ITEMS[gear.weapon]; return d && d.dmg ? d.dmg : 1; };

// 몬스터 드랍표. chance = 확률(1 = 100%), min~max = 개수. pick 이 있으면 그중 하나를 같은 확률로 골라서 줌
export const LOOT = {
  rabbit: [
    { id: 'rabbit_pelt', chance: 1, min: 1, max: 3 },
    { id: 'rabbit_liver', chance: 0.3, min: 1, max: 2 },
  ],
  goblin: [
    { id: 'mana_low', chance: 0.8, min: 1, max: 2 },
    { pick: ['goblin_armor', 'goblin_pants'], chance: 0.05, min: 1, max: 1 },
  ],
  slime: [
    { id: 'slime_goo', chance: 1, min: 1, max: 3 },
    { id: 'mana_low', chance: 0.8, min: 2, max: 3 },
  ],
  golem: [
    { id: 'mana_low', chance: 1, min: 5, max: 5 },
    { id: 'golem_core', chance: 0.1, min: 1, max: 1 },
    { id: 'iron', chance: 0.8, min: 1, max: 3 },        // 80% · 1~3개
  ],
  gorilla: [   // 정글 고릴라
    { id: 'gorilla_hide', chance: 1, min: 1, max: 5 },       // 100% · 1~5개
    { id: 'gorilla_skull', chance: 0.5, min: 1, max: 1 },    // 50%
  ],
  jackal: [   // 사막 자칼
    { id: 'jackal_hide', chance: 1, min: 1, max: 3 },          // 100% · 1~3개
    { id: 'jackal_necklace', chance: 0.05, min: 1, max: 1 },   // 5%  자칼 목걸이
  ],
  scorpion: [   // 사막 전갈
    { id: 'scorpion_shell', chance: 1, min: 1, max: 3 },     // 100% · 1~3개
    { id: 'scorpion_claw', chance: 0.5, min: 1, max: 2 },    // 50% · 1~2개
  ],
  mummy: [   // 사막 미라
    { id: 'bandage', chance: 1, min: 1, max: 3 },                 // 100% · 1~3개
    { id: 'book_desert_bless', chance: 0.01, min: 1, max: 1 },    // 1%  스킬북: 사막의 가호
    { id: 'mummy_head', chance: 0.10, min: 1, max: 1 },           // 10% 미라 머리 (사막 피라미드 횃불 막대기에 올려요)
  ],
  boss: [   // 오크 대전사: 피해를 준 사람마다 각자 받아요
    { id: 'mana_low', chance: 1, min: 10, max: 15 },
    { id: 'orc_hide', chance: 1, min: 1, max: 5 },       // 100% · 1~5개
    { id: 'orc_axe', chance: 0.10, min: 1, max: 1 },     // 10%
    { id: 'orc_heart', chance: 0.05, min: 1, max: 1 },   // 5%
  ],
  tribe: [   // 정글 부족 족장 우르카툼바: 보스 체력을 7% 이상 깎은 사람마다 각자 굴려요 (경험치 외에 이것만 나와요)
    { id: 'skull_staff', chance: 0.03, min: 1, max: 1 },     // 3%  족장의 해골 지팡이
    { id: 'book_radiance', chance: 0.02, min: 1, max: 1 },   // 2%  스킬북: 광휘
    { id: 'tribe_mask', chance: 0.05, min: 1, max: 1 },      // 5%  족장의 해골 가면 (확률을 안 정해주셔서 5% 로 해뒀어요 — 여기서 바꾸세요)
  ],
  pharaoh: [   // 피라미드 파라오: 보스 체력을 7% 이상 깎은 사람마다 각자 굴려요
    { id: 'mana_low', chance: 1, min: 200, max: 200 },          // 100% 하급 마정석 200개
    { id: 'sand', chance: 1, min: 10, max: 20 },               // 100% 모래 10~20개
    { id: 'pharaoh_mask', chance: 0.03, min: 1, max: 1 },      // 3%  파라오 가면
    { id: 'book_sandstorm', chance: 0.01, min: 1, max: 1 },    // 1%  스킬북: 모래 폭풍
    { id: 'book_sand_vortex', chance: 0.01, min: 1, max: 1 },  // 1%  스킬북: 모래 소용돌이
    { id: 'book_desert_bless', chance: 0.05, min: 1, max: 1 }, // 5%  스킬북: 사막의 가호
  ],
};
// 한 번 처치로 받는 아이템 목록 [{ id, n }]
export function rollLoot(kind, rnd = Math.random, luck = 1) {   // luck: LUK 스탯으로 늘어난 아이템 획득 확률 배율 (확정 100% 드롭은 그대로)
  const out = [];
  for (const e of LOOT[kind] || []) {
    if (rnd() >= (e.chance >= 1 ? 1 : Math.min(1, e.chance * luck))) continue;
    const id = e.pick ? e.pick[Math.floor(rnd() * e.pick.length) % e.pick.length] : e.id;
    out.push({ id, n: e.min + Math.floor(rnd() * (e.max - e.min + 1)) });
  }
  return out;
}
// 장비로 늘어나는 최대 체력 합 (gear = { armor: 아이템id | null, pants: ... })
export function gearHpPct(gear) {   // 장비로 늘어나는 최대 체력 비율 합 (가면 +25% → 0.25)
  let t = 0;
  if (gear) for (const k of Object.keys(gear)) { const d = gear[k] && ITEMS[gear[k]]; if (d && d.hpPct) t += d.hpPct; }
  return t;
}
// 무기 -> 어느 직업 무기인가 (전직하면 다른 직업 무기는 사라져요. 대장간에서 만든 건 그 직업으로 돌아오면 돌려줘요)
export const WEAPON_JOB = {
  wooden_staff: 'mage', mana_staff: 'mage', skull_staff: 'mage',
  wooden_bow: 'archer',
  wooden_greatsword: 'warrior', stone_greatsword: 'warrior', iron_greatsword: 'warrior', stone_sword: 'warrior', iron_sword: 'warrior', sand_sword: 'warrior', sand_greatsword: 'warrior', orc_axe: 'warrior',
  wooden_dagger: 'rogue', stone_dagger: 'rogue', iron_dagger: 'rogue', sand_dagger: 'rogue',
};
export function gearCon(gear) {   // 장비로 늘어나는 CON 스탯 합 (자칼 목걸이 +10)
  let t = 0;
  if (gear) for (const k of Object.keys(gear)) { const d = gear[k] && ITEMS[gear[k]]; if (d && d.con) t += d.con; }
  return t;
}
export function gearHp(gear) {
  let t = 0;
  for (const k of Object.keys(GEAR_SLOT_NAME)) { const d = gear && ITEMS[gear[k]]; if (d && d.hp) t += d.hp; }
  return t;
}
// '토끼 가죽x2를 획득했습니다.' (숫자를 읽는 소리의 받침에 맞춰 을/를: 1·3·6·7·8·0 → 을, 2·4·5·9 → 를)
export function lootText(id, n) {
  const d = ITEMS[id];
  if (!d) return '';
  const josa = '013678'.includes(String(n).slice(-1)) ? '을' : '를';
  return d.name + 'x' + n + josa + ' 획득했습니다.';
}
