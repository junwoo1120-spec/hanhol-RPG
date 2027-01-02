import * as THREE from 'three';
import { makeTerrain, WATER_LEVEL, PLAY_RADIUS, LANDMARKS, VILLAGE, coneRatio } from './terrain.js';
import { buildVillage } from './village.js';
import { buildHouses, updateHouses, setRoomsHidden, setPortalTexture } from './buildings.js';
import {
  collideBuildings, collideRoom, nearestDoor, doorInfo, isDoorOpen, setDoorOpen, ROOMS, CORR_ROOM, roomEntry, roomExit, roomRet,
  roomFloorY, roomGhost, clampCameraRoom, clampCameraInRoom, innFloor, stairsInfo, CHIEF,
} from './village-layout.js';
import { makeHumanoid, animateHumanoid, humanReady, setOutfit } from './character.js';
import { requestToggleWeapon, setRemoteWeapon, startWeaponAttack, startWeaponSweep, startWeaponSlam, startWeaponSkill, setWeaponKind, setWeaponSpeed, setWeaponHandlers, isWeaponEquipped } from './weapon.js';
import { createNatureKit } from './nature.js';
import { createNatureWorld } from './nature-world.js';
import { createZoneBanner } from './zone-banner.js';
import { bgm } from './bgm.js';
import { createMosquitoFx } from './mosquito-fx.js';
import { createStatusUI } from './status-ui.js';
import { createSandAura } from './sand-aura-fx.js';
import { createVillageChief } from './npc.js';
import { createJobNpc } from './npc-jobs.js';
import { JOBS, JOB_NPCS, JOB_LEVEL_REQ, JOB_TALK_RANGE, JOB_QUESTS, JOB_SKILLS_ENABLED, jobQuestText } from './jobs.mjs';
import { createArrowFx } from './arrow-fx.js';
import { createManaOrbFx } from './mana-orb-fx.js';
import { createAuth, clearToken } from './auth.js';
import { createSeaLife } from './sea-life.js';
import { createCutscene } from './cutscene.js';
import { SAND_VORTEX, SANDSTORM, PHANTOM, FINAL_SLASH, METEOR, ITEMS, SKILL_INFO, INV_CAP, SLAM, RADIANCE, SMASH, FIREBALL, RUSH, MULTISHOT, SKILL_SLOT_KEYS, JOB_FIRST_SKILL, skillAllowed, GEAR_SLOT_NAME, CRAFT_RECIPES, CRAFT_CATEGORIES, WEAPON_IDS, QUEST_DEFS, CHIEF_TALK, lootText , ITEM_RECIPES, QUICK_SLOTS, HEAL_COOLDOWN, EXP_RATE } from './items.mjs?v=19';   // ?v= : 브라우저에 남은 예전 items.mjs 를 안 쓰게 (items.mjs 를 고치면 숫자를 올려요)

// HTML 요소 선택 도우미
const $ = (id) => document.getElementById(id);

const S = 32;            // 청크 크기
const N = 32;            // 청크 분할 수
const VIEW = 5;          // 로딩 반경(청크 단위)
const UNLOAD = VIEW + 2;

const SPEED_SCALE = 1.05; // 전체 이동속도 배율 (이전 1.5의 0.7배)
const RUN_MULT = 2;       // 달리기 배율
const RUN_TOGGLE = true;  // true: Ctrl을 한 번 누르면 켜짐/꺼짐, false: 누르고 있는 동안만 달리기
const GRAVITY = 26;       // 중력
const JUMP_V = 10.5;      // 점프 힘

const FAST_MIN = 10;      // 속도 배율 최소
const FAST_MAX = 100;     // 속도 배율 최대 (서버 한도도 100)
const RES_HIGH = N;       // 평소 청크 해상도
const RES_LOW = 8;        // 빠르게 이동할 때 청크 해상도
const PITCH_LIMIT = 1.5; // 위아래 회전 한계 (이 이상 넘어가면 화면이 뒤집히므로 막음)
function wrapPitch(p) { return Math.min(PITCH_LIMIT, Math.max(-PITCH_LIMIT, p)); }

// 조작법 창에 표시할 내용 [키 목록, 설명]
const HELP_KEYBOARD = [
  [['W', 'A', 'S', 'D'], '이동'],
  [['Space'], '점프 (물속에서는 위로 헤엄)'],
  [['C'], '물속에서 아래로 잠수'],
  [['Ctrl'], '달리기 켜기/끄기'],
  [['Shift'], '시점 고정(쉬프트락) 켜기/끄기'],
  [['1'], '칼 꺼내기/넣기'],
  [['2', '3', '4'], '퀵바 아이템 사용 (오른쪽 위)'],
  [['Enter', '마우스 클릭'], '공격 (칼을 꺼낸 상태)'],
  [['Q'], '대쉬: 이동 방향으로 5m 돌진, 입력 없으면 앞으로 (쿨타임 1초)'],
  [['E'], '문 열기/닫기, 집 들어가기/나가기 (근처에 문이 없으면 E 칸 스킬)'],
  [['←', '→', '↑', '↓'], '화면 회전'],
  [['마우스'], '화면 회전 (화면 클릭 후)'],
  [['H'], '조작법 열기/닫기'],
  [['Esc'], '마우스 잠금 해제'],
];
const HELP_TOUCH = [
  [['조이스틱'], '이동 (왼쪽 아래)'],
  [['화면 드래그'], '화면 회전'],
  [['⤒'], '점프'],
  [['🏃'], '달리기 켜기/끄기'],
  [['🔒'], '시점 고정 켜기/끄기'],
  [['화면 톡 터치'], '검 공격 (나무검 장착 후)'],
  [['공격 버튼'], '처음 누르면 나무검 장착, 이후 공격'],
  [['오른쪽 위 퀵바'], '눌러서 아이템 바로 사용 (빈 칸은 아이템 창 열기)'],
  [['대쉬 버튼'], '조이스틱 방향으로 5m 돌진 (쿨타임 1초). 입력이 없으면 앞으로'],
  [['오른쪽 스킬 칸 E R T'], '스킬 창(스킬 탭)에서 배운 스킬을 E·R·T 중 원하는 칸에 장착해서 써요. 전직하면 직업 기본 스킬을 받아요'],
  [['하단 메뉴 버튼'], '인벤토리·장비·스킬·특성·상태창·퀘스트·거래 (단축키 없음)'],
];

// ============ RPG 스타일 UI ============
const GAME_CSS = `
#login{background:radial-gradient(ellipse at 50% 25%,#2d2350 0%,#140e26 60%,#0a0716 100%)}
#login h2{margin:0 0 6px;font:700 44px Georgia,'Noto Serif KR',serif;letter-spacing:8px;color:#f6e3a1;text-shadow:0 0 18px #c9922a,0 2px 0 #5b3d0a}
#login input{width:230px;text-align:center;color:#f6e3a1;background:#0e0a1c;border:2px solid #b8913f;border-radius:10px;outline:none}
#login input::placeholder{color:#8d7a4d}
#login #msg{min-height:20px;color:#ffb4a8;font-size:14px}
#modeBox{display:flex;flex-direction:column;align-items:center;gap:14px}
.mode-title{color:#f6e3a1;font:600 18px sans-serif}
.mode-row{display:flex;gap:14px;flex-wrap:wrap;justify-content:center}
.mode-note{color:#9b92b8;font:12px sans-serif}
.rpg-btn{cursor:pointer;color:#f6e3a1;font:600 16px/1.2 Georgia,'Noto Serif KR',serif;padding:14px 20px;min-width:190px;border-radius:12px;border:2px solid #d9b25c;background:linear-gradient(#3a2d5c,#1b1432);box-shadow:0 0 0 2px #0b0816,inset 0 0 12px rgba(217,178,92,.25),0 6px 18px rgba(0,0,0,.5)}
.rpg-btn small{display:block;margin-top:6px;font:400 12px sans-serif;color:#cdbf95}
.rpg-btn:hover{filter:brightness(1.25)}
body.touch,body.touch *{-webkit-user-select:none;user-select:none;-webkit-touch-callout:none}


.rt-stack{position:fixed;top:8px;right:8px;z-index:5;display:flex;flex-direction:column;align-items:flex-end;gap:8px}
.speedpanel{width:190px;padding:8px;display:flex;flex-direction:column;gap:6px;border-radius:12px;background:rgba(20,14,38,.75);border:1px solid rgba(217,178,92,.75);color:#f6e3a1;font:600 13px sans-serif}
.speedpanel button{padding:7px 10px;font:700 14px sans-serif;border:1px solid #d9b25c;border-radius:8px;color:#fff;cursor:pointer}
.speedpanel .hint{font:400 11px sans-serif;opacity:.8}
body.touch .speedpanel{width:150px}
body.touch .speedpanel .hint{display:none}

.helpbtn{display:flex;align-items:center;gap:8px;cursor:pointer;padding:4px 12px 4px 8px;border-radius:8px;background:linear-gradient(#2a1f16,#150f0b);border:2px solid #8a6b3a;box-shadow:0 0 0 2px #0a0705,0 3px 10px rgba(0,0,0,.5);color:#f1dba4;font-family:'Galmuri11','Galmuri9','Malgun Gothic',sans-serif;font-weight:700;font-size:13px;text-shadow:-1px 0 #000,1px 0 #000,0 -1px #000,0 1px #000}
.helpbtn img{height:38px;width:auto;filter:drop-shadow(0 2px 3px rgba(0,0,0,.7))}
.helpbtn:hover{filter:brightness(1.25)}
.helppanel{display:none;box-sizing:border-box;width:250px;max-height:calc(100vh - 240px);overflow-y:auto;padding:10px 10px 8px;border-radius:6px;background:linear-gradient(#251b14,#16100c);border:3px solid #8a6b3a;box-shadow:0 0 0 2px #0a0705,inset 0 0 0 1px #4a3a22,0 6px 16px rgba(0,0,0,.55);color:#e8d3a0;font-family:'Galmuri11','Galmuri9','Malgun Gothic',sans-serif;font-size:12px;line-height:1.4}
.helppanel h4{margin:0 0 6px;text-align:center;font-size:15px;letter-spacing:3px;color:#f6e3a1;text-shadow:-1px 0 #000,1px 0 #000,0 -1px #000,0 1px #000}
.hrow{display:flex;align-items:center;gap:8px;padding:4px 0;border-top:1px dashed rgba(138,107,58,.5)}
.hrow.first{border-top:0}
.hk{flex:none;width:96px;display:flex;flex-wrap:wrap;gap:3px}
.kcap{padding:1px 5px;border-radius:3px;background:#3a2e20;border:1px solid #8a6b3a;border-bottom-width:3px;color:#fff3c4;font-size:11px;white-space:nowrap}
.hd{flex:1}
body.touch .helppanel{width:210px;font-size:11px}
.lt-help{position:fixed;left:8px;top:calc(var(--minimap-h, 120px) + 14px);z-index:5;display:flex;flex-direction:column;align-items:flex-start;gap:8px}
.lt-help .helppanel{max-height:calc(100vh - var(--minimap-h, 120px) - 80px)}
body.touch .lt-help{transform:scale(var(--ui,1));transform-origin:left top}
body.uw-open .lt-help{display:none!important}
#hud{top:calc(var(--minimap-h, 120px) + 66px)!important}
.quickbar{display:flex;gap:6px}
.qslot{position:relative;width:50px;height:50px;box-sizing:border-box;cursor:pointer;touch-action:none;user-select:none;-webkit-user-select:none;border-radius:8px;border:3px solid #8a6b3a;box-shadow:0 0 0 2px #0a0705,0 3px 10px rgba(0,0,0,.5);background:radial-gradient(#2a1f16,#100b08);display:flex;align-items:center;justify-content:center;font-family:'Galmuri11','Galmuri9','Malgun Gothic',sans-serif;font-weight:700;color:#f6e3a1;text-shadow:-1px 0 #000,1px 0 #000,0 -1px #000,0 1px #000}
.qslot img{width:34px;height:34px;object-fit:contain;pointer-events:none}
.qslot .k{position:absolute;left:4px;top:2px;font-size:11px}
.qslot .c{position:absolute;right:4px;bottom:2px;font-size:14px;color:#fff}
.qslot .p{font-size:22px;opacity:.35}
.qslot.zero img{opacity:.3}
.qslot.press,.qslot.cool{filter:brightness(1.5)}
body.touch .hk{width:76px}

.chips{display:flex;gap:6px;pointer-events:none}
.chip{padding:3px 10px;border-radius:12px;font:600 12px sans-serif;background:rgba(20,14,38,.75);color:#8d8aa0;border:1px solid #4a3f72}
.chip.on{color:#201500;background:linear-gradient(#f6e3a1,#d9b25c);border-color:#fff3c4}
.hintbar{pointer-events:none;color:#e9ddb4;font:12px sans-serif;text-shadow:0 0 3px #000;opacity:.85}

.joy-base{position:fixed;left:26px;bottom:28px;width:130px;height:130px;border-radius:50%;z-index:6;touch-action:none;background:radial-gradient(circle,rgba(20,14,38,.35) 55%,rgba(20,14,38,.65));border:3px solid rgba(217,178,92,.85);box-shadow:0 0 0 3px rgba(0,0,0,.35),inset 0 0 18px rgba(217,178,92,.25)}
.joy-base::before{content:'';position:absolute;inset:18px;border-radius:50%;border:1px dashed rgba(217,178,92,.45)}
.joy-knob{position:absolute;left:50%;top:50%;width:56px;height:56px;margin:-28px 0 0 -28px;border-radius:50%;background:radial-gradient(circle at 35% 30%,#f6e3a1,#b8913f 70%);border:2px solid #fff3c4;box-shadow:0 3px 10px rgba(0,0,0,.6);pointer-events:none}
.tbtn{position:fixed;z-index:6;touch-action:none;border-radius:50%;display:flex;flex-direction:column;align-items:center;justify-content:center;color:#f6e3a1;font:700 11px sans-serif;background:radial-gradient(circle at 35% 30%,#4b3a7c,#1d1535);border:3px solid #d9b25c;box-shadow:0 0 0 3px rgba(0,0,0,.35),0 4px 14px rgba(0,0,0,.55),inset 0 0 12px rgba(217,178,92,.25)}
.tbtn span{font-size:22px;line-height:1}
.tbtn.press{transform:scale(.92);filter:brightness(1.5)}
.tbtn.on{background:radial-gradient(circle at 35% 30%,#f6e3a1,#b8913f);color:#2a1a00}
.tbtn.jump{right:28px;bottom:28px;width:92px;height:92px}
.tbtn.jump span{font-size:30px}
.tbtn.atk,.tbtn.lock{border:0;border-radius:0;box-shadow:none;background-color:transparent;background-repeat:no-repeat;background-position:center;background-size:contain;filter:drop-shadow(0 3px 6px rgba(0,0,0,.6))}
.tbtn.atk{right:37px;bottom:130px;width:70px;height:70px;background-image:url(/ui/attack_btn.png)}
.tbtn.atk span,.tbtn.lock span{display:none}
.tbtn.atk.press,.tbtn.lock.press{filter:brightness(1.4) drop-shadow(0 3px 6px rgba(0,0,0,.6))}
.tbtn.lock.on{background:url(/ui/lock_btn.png) center/contain no-repeat;filter:brightness(1.3) drop-shadow(0 0 8px #f6d36b)}
.tbtn.jump,.tbtn.run,.tbtn.dash{border:0;border-radius:0;box-shadow:none;background-color:transparent;background-repeat:no-repeat;background-position:center;background-size:contain;filter:drop-shadow(0 3px 6px rgba(0,0,0,.6))}
.tbtn.jump{background-image:url(/ui/jump_btn.png)}
.tbtn.run{background-image:url(/ui/run_btn.png)}
.tbtn.run.on{background:url(/ui/run_btn.png) center/contain no-repeat;filter:brightness(1.3) drop-shadow(0 0 8px #f6d36b)}
.tbtn.jump span,.tbtn.run span,.tbtn.dash span{display:none}
.tbtn.jump.press,.tbtn.run.press,.tbtn.dash.press{filter:brightness(1.4) drop-shadow(0 3px 6px rgba(0,0,0,.6))}
.tbtn.dash{right:129px;bottom:133px;width:64px;height:64px;background-image:url(/ui/dash_btn.png)}
.tbtn.dash.pc{right:113px;bottom:117px;width:96px;height:96px}
.tbtn.dash .k{position:absolute;top:-6px;left:50%;transform:translateX(-50%);z-index:3;font:700 12px 'Galmuri9','Galmuri11',sans-serif;font-style:normal;color:#fff;line-height:13px;text-shadow:-1px 0 #000,1px 0 #000,0 -1px #000,0 1px #000}
.tbtn.dash.pc .n{font-size:22px}
.tbtn.dash.pc .cdn{font-size:33px}
.tbtn.dash .n{position:relative;z-index:2;font:700 15px 'Galmuri11','Galmuri9','Malgun Gothic',sans-serif;font-style:normal;color:#fff;white-space:nowrap;text-shadow:-2px 0 #000,2px 0 #000,0 -2px #000,0 2px #000,-1px -1px #000,1px 1px #000,-1px 1px #000,1px -1px #000}
.tbtn.dash .cdc{position:absolute;inset:0;border-radius:50%;overflow:hidden;z-index:4;pointer-events:none}
.tbtn.dash .cdv{position:absolute;left:0;right:0;bottom:0;height:0;background:rgba(0,0,0,.68)}
.tbtn.dash .cdn{position:absolute;z-index:5;font:700 22px 'Galmuri11',sans-serif;font-style:normal;color:#ffe9a8;text-shadow:-2px 0 #000,2px 0 #000,0 -2px #000,0 2px #000}
.tbtn.dash.cool .n{opacity:.45}
.tbtn .lbl{position:absolute;left:50%;bottom:-4px;transform:translateX(-50%);font:700 13px 'Galmuri11','Galmuri9','Malgun Gothic',sans-serif;font-style:normal;color:#fff;white-space:nowrap;pointer-events:none;text-shadow:-1px 0 #000,1px 0 #000,0 -1px #000,0 1px #000,0 2px 3px #000}
.tbtn.lock .lbl{font-size:11px}
.tbtn.run{right:132px;bottom:34px;width:58px;height:58px}
.tbtn.lock{right:0;bottom:10px;width:30px;height:30px;background-image:url(/ui/lock_btn.png)}

.skillbar{display:flex;position:fixed;right:4px;top:40%;z-index:6;flex-direction:column;gap:6px;transform-origin:right center;pointer-events:none}
body.touch .skillbar{top:46%;transform:translateY(-50%) scale(var(--ui,1))}
body.kbd .skillbar{transform:translateY(-50%) scale(var(--sk,1))}
.skill-slot{position:relative;width:56px;height:56px;box-sizing:border-box;pointer-events:auto;touch-action:none;display:flex;align-items:center;justify-content:center}
.skill-slot::before{content:'';position:absolute;inset:0;background:#323a3e;border:2px solid #f0f2e6;box-shadow:inset 0 0 0 2px rgba(0,0,0,.45),0 3px 8px rgba(0,0,0,.55)}
.skill-slot .k{position:absolute;top:0;left:50%;transform:translateX(-50%);z-index:3;font:700 9px 'Galmuri9','Galmuri11',sans-serif;font-style:normal;color:#fff;line-height:11px;text-shadow:-1px 0 #000,1px 0 #000,0 -1px #000,0 1px #000}
.skill-slot .n{position:relative;z-index:2;font:700 17px 'Galmuri11','Galmuri9','Malgun Gothic',sans-serif;color:#fff;white-space:nowrap;text-shadow:-2px 0 #000,2px 0 #000,0 -2px #000,0 2px #000,-1px -1px #000,1px 1px #000,-1px 1px #000,1px -1px #000}
.skill-slot .n.s{font-size:13px}
.skill-slot .cdc{position:absolute;inset:2px;overflow:hidden;z-index:4;pointer-events:none}
.skill-slot .cdv{position:absolute;left:0;right:0;bottom:0;height:0;background:rgba(0,0,0,.68)}
.skill-slot.round::before{display:none}
.skill-slot.round .cdc{inset:0;border-radius:50%}
.skill-slot.round .k{top:-4px}
.skill-slot .im{position:absolute;inset:0;width:100%;height:100%;z-index:1;pointer-events:none;user-select:none;-webkit-user-drag:none}
.skill-slot .cdn{position:absolute;z-index:5;font:700 22px 'Galmuri11',sans-serif;font-style:normal;color:#ffe9a8;text-shadow:-2px 0 #000,2px 0 #000,0 -2px #000,0 2px #000}
.skill-slot.cool .n{opacity:.45}
.skill-slot.press{filter:brightness(1.35)}
.toast{position:fixed;left:50%;top:120px;transform:translateX(-50%);padding:6px 14px;border-radius:14px;background:rgba(20,14,38,.9);color:#f6e3a1;border:1px solid #d9b25c;font:600 13px sans-serif;z-index:9;pointer-events:none;opacity:0;transition:opacity .25s}
.toast.show{opacity:1}
body.touch .joy-base{transform:scale(var(--ui,1));transform-origin:left bottom}
.tgroup{display:none}
body.touch .tgroup{display:block;position:fixed;right:0;bottom:0;width:230px;height:290px;z-index:6;pointer-events:none;transform:scale(var(--ui,1));transform-origin:right bottom}
body.touch .tgroup .tbtn{position:absolute;pointer-events:auto}
body.touch .bottom-wrap{transform:translateX(-50%) scale(var(--ui,1));transform-origin:center bottom}
body.touch .rt-stack{transform:scale(var(--ui,1));transform-origin:right top}
.cross{position:fixed;left:50%;top:50%;width:8px;height:8px;margin:-4px 0 0 -4px;border-radius:50%;border:2px solid rgba(255,255,255,.9);box-shadow:0 0 4px #000;z-index:5;pointer-events:none;display:none}

.bottom-wrap{position:fixed;bottom:8px;left:50%;transform:translateX(-50%);z-index:5;display:flex;flex-direction:column;align-items:center;gap:6px;pointer-events:none;width:min(500px,94vw)}
.bottom-wrap .hintbar{white-space:normal;text-align:center;font-size:11px}
.bui{width:100%;display:flex;flex-direction:column;align-items:center;font-family:'Galmuri11','Galmuri9','Malgun Gothic',sans-serif;font-weight:700;color:#fff;text-shadow:-1px 0 #000,1px 0 #000,0 -1px #000,0 1px #000}

.bui-lv{position:relative;z-index:2;width:150px;height:40px;margin-bottom:-6px;padding:3px;box-sizing:border-box;background:linear-gradient(#6a6a72,#2a2a30);clip-path:polygon(9% 0,91% 0,100% 50%,91% 100%,9% 100%,0 50%)}
.bui-lv span{display:flex;align-items:center;justify-content:center;height:100%;font-size:21px;letter-spacing:2px;background:#0d0d10;clip-path:polygon(9% 0,91% 0,100% 50%,91% 100%,9% 100%,0 50%)}

.hpmp{position:relative;display:flex;align-items:center;width:100%;height:30px;margin-top:4px}
.hpmp-ic{position:relative;z-index:2;flex:none;width:34px;height:34px;border-radius:50%;box-sizing:border-box;background:radial-gradient(#1a1a1f,#08080a);border:3px solid #55555d;display:flex;align-items:center;justify-content:center}
.hpmp-ic img{width:20px;height:20px;object-fit:contain}
.hpmp-bar{flex:1;height:26px;margin-left:-14px;padding:3px 3px 3px 18px;box-sizing:border-box;background:linear-gradient(#62626a,#2a2a30);clip-path:polygon(0 0,calc(100% - 13px) 0,100% 50%,calc(100% - 13px) 100%,0 100%)}
.hpmp-in{position:relative;height:100%;overflow:hidden;background:#070708;clip-path:polygon(0 0,calc(100% - 10px) 0,100% 50%,calc(100% - 10px) 100%,0 100%)}
.hpmp-in i{position:absolute;left:0;top:0;bottom:0;display:block}
.hp .hpmp-in i{background:linear-gradient(#f56a5c,#d82424 55%,#a81414)}
.mp .hpmp-in i{background:linear-gradient(#46a8ff,#1a74e6 55%,#0b56b8)}
.hpmp-in span{position:relative;display:block;text-align:center;font-size:13px;line-height:20px}
/* 레벨 숫자 + 경험치 바 (체력·마나 위). 틀 그림 /ui/exp_bar.png 위에 레벨 글자·게이지·숫자를 얹어요 */
.rollbox{position:relative;overflow:hidden}
.rollbox>span{position:absolute;left:0;right:0;top:0;bottom:0;display:flex;align-items:center;justify-content:center;white-space:nowrap}
.lvnum{width:170px;height:34px;margin-bottom:2px;font-family:'Galmuri11','Galmuri9','Malgun Gothic',sans-serif;font-weight:700;font-size:26px;color:#fff;text-shadow:-2px 0 #000,2px 0 #000,0 -2px #000,0 2px #000,-2px -2px #000,2px 2px #000,-2px 2px #000,2px -2px #000}
.xpbar{position:relative;width:118%;aspect-ratio:1400/88;margin-top:4px;margin-bottom:-2px;container-type:inline-size}
.hintbar,.chips{display:none !important}   /* 경험치 바 위의 '달리기 · 시점고정 · 조작 안내' 글씨는 안 보여요 */
.xp-frame{display:block;width:100%;height:100%;pointer-events:none;user-select:none;-webkit-user-drag:none}
.xp-lvtxt{position:absolute;left:4.737%;top:22.131%;width:9.32%;height:59.016%;font-family:Georgia,'Times New Roman','Malgun Gothic',serif;font-weight:700;font-size:15px;font-size:2.6cqw;color:#efe4cf;text-shadow:0 1px 2px #000}
.xp-gauge{position:absolute;left:20.906%;top:41.803%;width:73.481%;height:20.492%;overflow:hidden}
.xp-gauge i{position:absolute;left:0;top:0;bottom:0;display:block;width:0;overflow:hidden;background:linear-gradient(#ffeaa0,#f2c95c 40%,#d49a40 75%,#f5d466);box-shadow:0 0 8px rgba(255,205,70,.6);clip-path:polygon(3px 0,100% 0,100% 100%,3px 100%,0 50%);transition:width .7s cubic-bezier(.2,.8,.2,1)}
.xp-gauge i::after{content:'';position:absolute;top:0;bottom:0;width:40%;left:-40%;background:linear-gradient(90deg,transparent,rgba(255,255,255,.6),transparent);animation:xpshine 3.2s ease-in-out infinite}
@keyframes xpshine{0%{left:-40%}60%,100%{left:140%}}
.xp-gauge.pop i{animation:xppop .5s ease-out}
@keyframes xppop{0%{filter:brightness(2)}100%{filter:brightness(1)}}
.lvup{animation:lvglow .9s ease-out}
@keyframes lvglow{0%{filter:brightness(2.4) drop-shadow(0 0 6px #ffd34d)}100%{filter:none}}
.xp-num{position:absolute;right:6.797%;top:51.6%;transform:translateY(-50%);font-family:Georgia,'Times New Roman','Malgun Gothic',serif;font-weight:700;font-size:10px;font-size:1.9cqw;color:#ece6dc;text-shadow:0 1px 2px #000,0 0 3px #000;white-space:nowrap}

.bui-menu{display:grid;grid-template-columns:repeat(7,1fr);gap:8px;width:100%;margin-top:10px}
.mbtn{pointer-events:auto;cursor:pointer;position:relative;aspect-ratio:1;display:flex;flex-direction:column;align-items:center;justify-content:space-between;padding:8px 4px 6px;box-sizing:border-box;background:radial-gradient(circle at 50% 40%,#1c1c22,#0a0a0c);border:3px solid #3e3e46;border-radius:3px;box-shadow:inset 0 0 0 1px #000,0 2px 6px rgba(0,0,0,.6);transition:transform .1s,filter .1s}
.mbtn::before{content:'';position:absolute;inset:-3px;pointer-events:none;background:linear-gradient(#7a7a84,#7a7a84) 0 0/7px 7px no-repeat,linear-gradient(#7a7a84,#7a7a84) 100% 0/7px 7px no-repeat,linear-gradient(#7a7a84,#7a7a84) 0 100%/7px 7px no-repeat,linear-gradient(#7a7a84,#7a7a84) 100% 100%/7px 7px no-repeat}
.mbtn img{width:56%;height:auto;max-height:58%;object-fit:contain;margin-top:2px;filter:drop-shadow(0 2px 2px rgba(0,0,0,.7))}
.mbtn b{font-size:13px;line-height:1.1;white-space:nowrap}
.mbtn:hover{filter:brightness(1.25)}
.mbtn.flash,.mbtn:active{transform:scale(.94);filter:brightness(1.7)}

body.touch .bottom-wrap{width:clamp(250px,calc(100vw - 390px),400px);bottom:6px}
body.touch .bottom-wrap .hintbar{display:none}
body.touch .bui-lv{width:100px;height:28px}
body.touch .bui-lv span{font-size:14px}
body.touch .hpmp{height:22px;margin-top:2px}
body.touch .hpmp-ic{width:24px;height:24px;border-width:2px}
body.touch .hpmp-ic img{width:14px;height:14px}
body.touch .hpmp-bar{height:18px;padding:2px 2px 2px 14px;margin-left:-10px}
body.touch .hpmp-in span{font-size:10px;line-height:14px}
body.touch .xpbar{width:100%;margin-top:3px;margin-bottom:0}
body.touch .lvnum{width:120px;height:22px;font-size:17px;margin-bottom:1px}
body.touch .bui-menu{width:100%;gap:3px;margin-top:6px}
body.touch .mbtn{padding:3px 1px 2px;border-width:2px}
body.touch .mbtn b{font-size:6px}
`;

(function injectStyles() {
  const st = document.createElement('style');
  st.textContent = GAME_CSS;
  document.head.appendChild(st);

  // 픽셀 글꼴 (못 불러오면 기본 글꼴로 보임)
  const fontLink = document.createElement('link');
  fontLink.rel = 'stylesheet';
  fontLink.href = 'https://cdn.jsdelivr.net/npm/galmuri@latest/dist/galmuri.css';
  document.head.appendChild(fontLink);
})();

// 단말기 화면 크기에 맞춘 UI 배율 (짧은 쪽 400px = 1배, 0.75~1.6배)
function computeUiScale() {
  const shortSide = Math.min(window.innerWidth, window.innerHeight);
  return Math.max(0.75, Math.min(1.6, shortSide / 400));
}

// 플레이어 라벨
// 캐릭터 표시 배율 (모델·이름표·카메라에 공통 적용)
const CHAR_SCALE = 1.4;   // 캐릭터 크기 (모델·이름표·시선 높이)
const CAM_SCALE = 1;    // 카메라 거리 배율 (CHAR_SCALE보다 작게 두면 화면에서 더 크게 보임)

function crumpleLabel(label) {   // PK 닉네임: 빨간 모자이크 (누구인지 안 보여요)
  const tex = label.material.map, cv = tex.image, c = cv.getContext('2d');
  c.clearRect(0, 0, cv.width, cv.height);
  const size = 14, cols = 10, rows = 3, x0 = (cv.width - size * cols) / 2, y0 = (cv.height - size * rows) / 2;
  for (let i = 0; i < cols; i++) for (let j = 0; j < rows; j++) {
    c.fillStyle = `hsl(0,85%,${22 + Math.random() * 40}%)`;
    c.fillRect(x0 + i * size, y0 + j * size, size, size);
  }
  tex.needsUpdate = true;
}
function makeLabel(text, color = '#fff') {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 64;

  const ctx = canvas.getContext('2d');
  ctx.font = 'bold 34px sans-serif';
  ctx.textAlign = 'center';
  ctx.lineWidth = 6;
  ctx.strokeStyle = '#000';
  ctx.strokeText(text, 128, 44);
  ctx.fillStyle = color;
  ctx.fillText(text, 128, 44);

  const texture = new THREE.CanvasTexture(canvas);
  const sprite = new THREE.Sprite(
    new THREE.SpriteMaterial({
      map: texture,
      depthTest: false
    })
  );

  sprite.scale.set(3 * CHAR_SCALE, 0.75 * CHAR_SCALE, 1);
  sprite.position.y = 2.6 * CHAR_SCALE;

  return sprite;
}

// 플레이어 모델
function makeAvatar(nick, color) {
  const group = new THREE.Group();

  // 사람 모양 캐릭터 (children[0]) + 닉네임 표시 (children[1])
  const body = makeHumanoid(color);
  body.scale.setScalar(CHAR_SCALE);
  group.add(body);
  group.add(makeLabel(nick));
  group.userData.rig = body.userData.rig;

  return group;
}

// 서버 데이터에서 플레이어 목록을 배열로 변환
function normalizePlayers(data) {
  if (Array.isArray(data)) {
    return data;
  }

  if (data && typeof data === 'object') {
    if (Array.isArray(data.players)) return data.players;
    if (Array.isArray(data.list)) return data.list;

    return Object.entries(data).map(([pid, p]) => {
      if (Array.isArray(p)) {
        return [pid, ...p.slice(1)];
      }

      return { id: pid, ...p };
    });
  }

  console.error('알 수 없는 state 데이터 형식:', data);
  return [];
}

// 플레이어 데이터 해석
function parsePlayer(p) {
  if (Array.isArray(p)) {
    // [id, nick, x, y, z, ry]
    return {
      id: p[0],
      nick: p[1],
      x: p[2],
      y: p[3],
      z: p[4],
      ry: p[5],
      eq: p[6] === 1,
      level: Number(p[7]) || 1,
      gm: Number(p[8]) || 0,   // 입은 옷 (1 = 갑옷, 2 = 바지)
      dead: p[9] === 1         // 쓰러져 있는지
    };
  }

  if (p && typeof p === 'object') {
    return {
      id: p.id ?? p.pid,
      nick: p.nick ?? p.name ?? '플레이어',
      x: p.x,
      y: p.y ?? 0,
      z: p.z,
      ry: p.ry ?? 0,
      eq: !!p.eq,
      level: Number(p.level) || 1,
      gm: Number(p.gm) || 0,
      dead: !!p.dead
    };
  }

  return null;
}

// ============ 시작 화면: 닉네임 -> 조작 방식 선택 -> 접속 ============
// 닉네임 입력칸·입장 버튼은 로그인/회원가입 화면(auth.js)으로 대체됐어요
$('nick').style.display = 'none';
$('join').style.display = 'none';
let authToken = null;   // 로그인해서 받은 토큰 (서버 입장 때 보냄)

function resetLogin(message) {
  $('login').style.display = 'flex';
  const box = $('modeBox');
  if (box) box.remove();
  auth.show(message);
}

function showModeSelect(nick) {
  $('nick').style.display = 'none';
  $('join').style.display = 'none';
  $('msg').textContent = '';

  const box = document.createElement('div');
  box.id = 'modeBox';

  const title = document.createElement('div');
  title.className = 'mode-title';
  title.textContent = nick + '님, 조작 방식을 골라주세요';

  const row = document.createElement('div');
  row.className = 'mode-row';

  const makeChoice = (icon, name, sub, mode) => {
    const b = document.createElement('button');
    b.className = 'rpg-btn';
    const t = document.createElement('div');
    t.textContent = icon + ' ' + name;
    const s = document.createElement('small');
    s.textContent = sub;
    b.append(t, s);
    b.addEventListener('click', () => {
      box.style.display = 'none';
      connect(nick, mode);
    });
    return b;
  };

  row.append(
    makeChoice('⌨️', '키보드', 'WASD · 마우스 / 방향키 / 터치', 'keyboard'),
    makeChoice('📱', '터치스크린', '조이스틱 · 버튼', 'touch')
  );

  const note = document.createElement('div');
  note.className = 'mode-note';
  note.textContent = '터치스크린은 가로 화면을 추천해요';

  box.append(title, row, note);
  $('login').appendChild(box);
}

const auth = createAuth({
  root: $('login'),
  msg: $('msg'),
  onLogin: (nick, token) => { authToken = token; showModeSelect(nick); },
});

// ---- 타이틀 화면 → '게임 시작하기' → (항공 영상 배경) 로그인 → 조작 방식 선택 → 접속 ----
// 항공 영상은 영상 파일이 아니라 title-scene.js 가 게임 속 세계(시작마을·자연·바다)를 직접 그려요. 못 불러와도 검은 배경으로 계속 진행돼요.
let titleScene = null, titleGone = false;   // titleGone: 게임에 이미 들어갔으면 늦게 도착한 배경은 바로 치워요
async function startAerial() {
  try {
    const [mod, r] = await Promise.all([import('./title-scene.js'), fetch('/api/seed').then((res) => res.json())]);
    const t = await mod.createTitleScene({ seed: r.seed });
    if (titleGone) { t.dispose(); return; }
    titleScene = t;
    document.body.classList.add('aerial');
  } catch (err) {
    console.error('항공 영상 배경 실패 (배경 없이 계속):', err);
  }
}
function stopAerial() {
  titleGone = true;
  document.body.classList.remove('aerial');
  if (titleScene) { try { titleScene.dispose(); } catch (err) { /* 무시 */ } titleScene = null; }
}
$('login').style.display = 'none';
const titleEl = $('title');
function leaveTitle() {
  if (!titleEl || titleEl.classList.contains('hide')) return;
  bgm.start();                      // 배경음악 시작 (클릭한 순간이라 브라우저가 소리를 허락해요)
  titleEl.classList.add('hide');
  setTimeout(() => titleEl.remove(), 800);
  startAerial();                    // 하늘에서 본 월드를 로그인 화면 뒤에 깔아요
  $('login').style.display = 'flex';
  auth.show();                      // 저장된 로그인이 있으면 자동으로 알아봐요 (바로 조작 방식 선택으로)
}
if (titleEl && $('titleStart')) $('titleStart').addEventListener('click', leaveTitle);
else { $('login').style.display = 'flex'; auth.show(); }   // 타이틀 화면이 없으면 예전처럼 바로 로그인

async function connect(nick, mode) {
  $('msg').textContent = '서버에 연결 중...';
  await humanReady; // GLB 로딩이 끝난 뒤에 캐릭터를 만들도록 대기

  const socket = io();

  socket.on('connect', () => {
    socket.emit('join', { token: authToken });
  });

  socket.on('authfail', () => {   // 로그인 정보가 서버에서 만료/삭제됨
    clearToken();
    resetLogin('로그인 정보가 만료됐어요. 다시 로그인해주세요.');
  });

  socket.on('kicked', () => {   // 같은 계정으로 다른 곳에서 로그인함
    alert('다른 곳에서 같은 계정으로 로그인해서 연결이 끊겼어요.');
    location.reload();
  });

  socket.on('connect_error', (err) => {
    console.error('서버 연결 오류:', err);
    resetLogin('서버 연결에 실패했습니다.');
  });

  socket.on('full', () => {
    resetLogin('서버가 가득 찼어요 (최대 20명)');
  });

  socket.on('init', (data) => {
    if (!data || !data.id) {
      console.error('잘못된 init 데이터:', data);
      resetLogin('캐릭터 초기화에 실패했습니다.');
      return;
    }

    $('msg').textContent = '';

    try {
      boot(socket, data, nick, mode);
    } catch (err) {
      console.error('게임 시작 오류:', err);
      resetLogin('게임 시작 오류: ' + err.message);
    }
  });
}

function boot(socket, { id, seed, spawn, level: initLevel, exp: initExp, expMax: initExpMax, gold: initGold }, nick, mode) {
  stopAerial();   // 시작 화면의 항공 영상 배경을 끄고 진짜 게임 화면을 만들어요
  const touchMode = mode === 'touch';
  let uiScale = touchMode ? computeUiScale() : 1;
  document.body.classList.add(touchMode ? 'touch' : 'kbd');
  $('login').style.display = 'none';

  const T = makeTerrain(seed);
  let monsterZoneAt = null;   // 몬스터 구역(자칼 사냥터·정글 3구역·부족지·보스 터) 판정기. 파일을 못 불러오면 그냥 지형 이름만 떠요
  import('./monster-zones.mjs').then((m) => { monsterZoneAt = m.makeZoneResolver(T, WATER_LEVEL, PLAY_RADIUS, VILLAGE); }).catch((err) => console.error('몬스터 구역 판정 로드 실패 (지형 이름만 보여요):', err));
  const zoneBanner = createZoneBanner((x, z) => { const b = T.biome(x, z); return monsterZoneAt ? monsterZoneAt(x, z, b) : b; }, (id) => bgm.zone(id));   // 지형 진입 알림

  // 렌더러
  const renderer = new THREE.WebGLRenderer({ antialias: true });
  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, touchMode ? 1.5 : 2));
  document.body.appendChild(renderer.domElement);

  renderer.domElement.style.position = 'fixed';
  renderer.domElement.style.inset = '0';
  renderer.domElement.style.zIndex = '0';
  renderer.domElement.style.touchAction = 'none';

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0xa8c8e8);
  scene.fog = new THREE.Fog(0xa8c8e8, 70, VIEW * S - 8);

  const camera = new THREE.PerspectiveCamera(
    70,
    window.innerWidth / window.innerHeight,
    0.1,
    400
  );

  scene.add(new THREE.HemisphereLight(0xffffff, 0x556655, 0.9));

  const sun = new THREE.DirectionalLight(0xfff2d0, 1.0);
  sun.position.set(80, 120, 40);
  scene.add(sun);

  // 물: 텍스처 + 물살(흐르는 무늬) + 위아래로 출렁이는 파도
  // 안개가 152 밖은 가리므로 물 판은 플레이어 주변 400칸이면 충분 (촘촘하게 나눠 파도를 표현)
  const WATER_SIZE = 400;
  const WATER_SEG = 200;
  const WATER_STEP = WATER_SIZE / WATER_SEG; // 격자 한 칸 크기

  const waterLoader = new THREE.TextureLoader();
  const loadWaterTex = (url) => {
    const t = waterLoader.load(url);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
    return t;
  };

  // 시간 값 (물과 용암이 같이 씀)
  const waterUniforms = {
    uTime: { value: 0 },
    uRipple: { value: loadWaterTex('/textures/water_ripple.jpg') },
    uBlotch: { value: loadWaterTex('/textures/water_blotch.jpg') },
  };

  const waterMat = new THREE.MeshLambertMaterial({
    color: 0x2f6fb5,
    transparent: true,
    opacity: 0.9
  });

  waterMat.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = waterUniforms.uTime;
    shader.uniforms.uRipple = waterUniforms.uRipple;
    shader.uniforms.uBlotch = waterUniforms.uBlotch;

    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        '#include <common>\n' +
        'uniform float uTime;\n' +
        'varying vec2 vWaterXZ;\n' +
        'varying vec2 vWaveSlope;\n' +
        'varying float vWaveH;'
      )
      .replace(
        '#include <beginnormal_vertex>',
        `vec3 wp0 = (modelMatrix * vec4(position, 1.0)).xyz;
        vec2 wxz = wp0.xz;
        // 방향과 크기가 다른 파도 4겹 (파장 약 39, 22, 12, 7)
        float ph1 = dot(wxz, vec2( 0.80,  0.60)) * 0.16 + uTime * 1.2;
        float ph2 = dot(wxz, vec2(-0.55,  0.83)) * 0.29 + uTime * 1.6;
        float ph3 = dot(wxz, vec2( 0.30, -0.95)) * 0.52 + uTime * 2.1;
        float ph4 = dot(wxz, vec2(-0.95, -0.30)) * 0.90 + uTime * 2.7;
        float wh = sin(ph1) * 0.28 + sin(ph2) * 0.16 + sin(ph3) * 0.08 + sin(ph4) * 0.04;
        float c1 = cos(ph1) * 0.28 * 0.16;
        float c2 = cos(ph2) * 0.16 * 0.29;
        float c3 = cos(ph3) * 0.08 * 0.52;
        float c4 = cos(ph4) * 0.04 * 0.90;
        float wdx = (c1 * 0.80 - c2 * 0.55 + c3 * 0.30 - c4 * 0.95) * 2.5;
        float wdz = (c1 * 0.60 + c2 * 0.83 - c3 * 0.95 - c4 * 0.30) * 2.5;
        vec3 objectNormal = normalize(vec3(-wdx, 1.0, -wdz));`
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        transformed.y += wh;
        vWaterXZ = wxz;
        vWaveSlope = vec2(wdx, wdz);
        vWaveH = wh;`
      );

    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        '#include <common>\n' +
        'uniform float uTime;\n' +
        'uniform sampler2D uRipple;\n' +
        'uniform sampler2D uBlotch;\n' +
        'varying vec2 vWaterXZ;\n' +
        'varying vec2 vWaveSlope;\n' +
        'varying float vWaveH;'
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        const float WS1 = 0.020;
        const float WS2 = 0.030;
        vec2 wq1 = vWaterXZ * WS1 + vec2(uTime * 0.008, uTime * 0.005);
        vec2 wq2 = vWaterXZ * WS2 + vec2(-uTime * 0.007, uTime * 0.010) + vec2(0.37, 0.61);
        vec2 wq3 = vWaterXZ * 0.012 + vec2(uTime * 0.004, -uTime * 0.003);
        vec3 wr1 = texture2D(uRipple, wq1).rgb;
        vec3 wr2 = texture2D(uRipple, wq2).rgb;
        vec3 wb = texture2D(uBlotch, wq3).rgb;
        float wl1 = dot(wr1, vec3(0.333));
        float wl2 = dot(wr2, vec3(0.333));
        vec3 wtex = mix((wr1 + wr2) * 0.5, wb, 0.2) * 1.3;
        float wspark = smoothstep(0.68, 0.9, max(wl1, wl2));
        diffuseColor.rgb = mix(diffuseColor.rgb, wtex, 0.9) + vec3(wspark * 0.25);
        // 파도 마루는 살짝 밝고 골은 살짝 어둡게
        diffuseColor.rgb *= 1.0 + vWaveH * 0.25;
        diffuseColor.rgb += vec3(smoothstep(0.30, 0.50, vWaveH) * 0.10);`
      )
      .replace(
        '#include <normal_fragment_begin>',
        `#include <normal_fragment_begin>
        {
          float we = 1.5 / 512.0;
          float h1x = dot(texture2D(uRipple, wq1 + vec2(we, 0.0)).rgb, vec3(0.333));
          float h1z = dot(texture2D(uRipple, wq1 + vec2(0.0, we)).rgb, vec3(0.333));
          float h2x = dot(texture2D(uRipple, wq2 + vec2(we, 0.0)).rgb, vec3(0.333));
          float h2z = dot(texture2D(uRipple, wq2 + vec2(0.0, we)).rgb, vec3(0.333));
          float gx = clamp(((h1x - wl1) * WS1 + (h2x - wl2) * WS2) / we, -2.0, 2.0);
          float gz = clamp(((h1z - wl1) * WS1 + (h2z - wl2) * WS2) / we, -2.0, 2.0);
          vec3 nw = normalize(vec3(-gx * 0.4 - vWaveSlope.x, 1.0, -gz * 0.4 - vWaveSlope.y));
          normal = normalize((viewMatrix * vec4(nw, 0.0)).xyz);
        }`
      );
  };

  // 물은 플레이어 주변에 배치
  const water = new THREE.Mesh(
    new THREE.PlaneGeometry(WATER_SIZE, WATER_SIZE, WATER_SEG, WATER_SEG).rotateX(-Math.PI / 2),
    waterMat
  );

  water.position.y = WATER_LEVEL;
  scene.add(water);

  // ---------- 바닷속 ----------
  // 푸른 화면 덮개 + 수면 밑면(위를 올려다보면 보이는 물 천장) + 해초·산호
  const uwEl = document.createElement('div');
  uwEl.style.cssText = 'position:fixed;inset:0;z-index:2;pointer-events:none;opacity:0;background:radial-gradient(ellipse at 50% 45%,rgba(60,170,210,.10) 25%,rgba(4,58,98,.58) 100%)';
  document.body.appendChild(uwEl);
  const deepEl = document.createElement('div');
  deepEl.style.cssText = 'position:fixed;inset:0;z-index:2;pointer-events:none;opacity:0;background:radial-gradient(ellipse at 50% 55%,rgba(0,3,12,.72) 8%,#00030a 85%)';
  document.body.appendChild(deepEl);
  const ceilMat = new THREE.MeshBasicMaterial({ color: 0x2b9bc4, side: THREE.BackSide, transparent: true, opacity: 0, depthWrite: false });
  const ceil = new THREE.Mesh(new THREE.PlaneGeometry(500, 500).rotateX(-Math.PI / 2), ceilMat);
  ceil.visible = false;
  ceil.renderOrder = 5;
  scene.add(ceil);
  const fog0 = { near: scene.fog.near, far: scene.fog.far };
  let uwK = 0, uwOn = false;                    // 물속 시야 정도(0~1) / 카메라가 물속인지
  let swimming = false, swimVy = 0, waterDepth = 0;   // 수영 중인지 / 수직 속도 / 지금 위치의 물 깊이
  const seaLife = createSeaLife({ scene, T, WATER_LEVEL, seed });

  // 시작마을 터 (선으로만 표시)
  buildVillage(scene);
  buildHouses(scene);   // 여관 + 마을 집들
  // 마을 이장 NPC: 여관 정문 앞 (자리는 village-layout.js 의 CHIEF). 퀘스트 상태에 따라 머리 위에 '!' / '?' 가 떠요
  const chief = createVillageChief({ scene, x: CHIEF.x, y: T.height(CHIEF.x, CHIEF.z), z: CHIEF.z, ry: CHIEF.ry });
  // 전직 NPC 4명 (전사·궁수·마법사·도적). 위치는 jobs.mjs 의 JOB_NPCS. 못 만들어도 게임은 그대로 돌아가요
  let jobNpcs = [];
  try {
    jobNpcs = Object.entries(JOB_NPCS).map(([kind, p]) => createJobNpc({ scene, x: p.x, y: T.height(p.x, p.z), z: p.z, ry: p.ry, kind, label: '[' + JOBS[kind].name + '] ' + JOBS[kind].npc, color: JOBS[kind].color }));
  } catch (err) { console.error('전직 NPC 생성 실패:', err); jobNpcs = []; }

  // 청크 공통 인덱스 (해상도별로 한 번만 만들어 재사용)
  const indexCache = {};

  function getIndex(res) {
    if (indexCache[res]) return indexCache[res];

    const idx = [];
    for (let z = 0; z < res; z++) {
      for (let x = 0; x < res; x++) {
        const a = z * (res + 1) + x;
        const b = a + 1;
        const c = a + res + 1;
        const d = c + 1;
        idx.push(a, c, b, b, c, d);
      }
    }

    indexCache[res] = new THREE.BufferAttribute(new Uint16Array(idx), 1);
    return indexCache[res];
  }

  // 땅 텍스처 (잔디/흙/모래/돌/용암/눈/얼음)
  const texLoader = new THREE.TextureLoader();
  const loadTex = (url) => {
    const t = texLoader.load(url);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
    return t;
  };
  const texGrass = loadTex('/textures/grass.jpg');           // 평원: 일반 잔디
  const texGold = loadTex('/textures/grass_gold.jpg');       // 평원: 연한 누런 잔디
  const texJungle = loadTex('/textures/grass_dark.jpg');     // 정글: 진한 잔디
  const texDirt = loadTex('/textures/dirt.jpg');             // 평원: 흙 얼룩
  const texVillage = loadTex('/textures/village_dirt.jpg');  // 마을 흙바닥
  const texSand = loadTex('/textures/desert_sand.jpg');      // 사막 모래
  const texRock = loadTex('/textures/rock.jpg');             // 화산: 일반 돌
  const texLavaRock = loadTex('/textures/lava_rock.jpg');    // 화산: 용암 섞인 돌
  const texLava = loadTex('/textures/lava.jpg');             // 화산: 분출구 용암
  const texSnow = loadTex('/textures/snow.jpg');             // 설원: 눈
  const texSnowRock = loadTex('/textures/snow_rock.jpg');    // 설원: 눈 덮힌 바위
  const texIce = loadTex('/textures/ice.jpg');               // 설원: 얼음

  // 내려찍기로 튀어오르는 땅 조각이 '그 자리 땅 텍스처'와 같은 무늬·색이 되도록 땅 종류를 알려줘요 (slam-fx.js 가 사용)
  const GROUND = {
    grass: { map: texGrass, k: 1.0, dust: 0x6f6149, crack: 0x1a140c }, gold: { map: texGold, k: 1.0, dust: 0x8c7b4a, crack: 0x1a140c },
    jungle: { map: texJungle, k: 1.15, dust: 0x4f5a3a, crack: 0x10140a }, dirt: { map: texDirt, k: 1.1, dust: 0x6b5843, crack: 0x140d08 },
    village: { map: texVillage, k: 1.0, dust: 0x7a6a52, crack: 0x140d08 }, sand: { map: texSand, k: 0.95, dust: 0xcdb98a, crack: 0x5a4628 },
    rock: { map: texRock, k: 2.0, dust: 0x8a857d, crack: 0x0c0a09 }, lavaRock: { map: texLavaRock, k: 1.4, dust: 0x6a5a52, crack: 0x0c0a09 },
    snow: { map: texSnow, k: 0.95, dust: 0xe8eef5, crack: 0x2c3947 }, snowRock: { map: texSnowRock, k: 1.7, dust: 0xc9d1d8, crack: 0x1d2630 },
    ice: { map: texIce, k: 1.15, dust: 0xdaf0fb, crack: 0x23506a }
  };
  const groundAt = (x, z) => {
    const w = T.detail(x, z, T.height(x, z));   // [잔디, 흙, 잔디변화(1 넘으면 보스 터), 마을, 정글, 사막, 화산, 용암돌, 용암못, 눈, 바위덩이, 얼음]
    const opts = [[w[0], w[2] > 0.5 && w[2] <= 1 ? 'gold' : 'grass'], [w[1], 'dirt'], [w[3], 'village'], [w[4], 'jungle'], [w[5], 'sand'],
      [w[6], w[7] > 0.5 ? 'lavaRock' : 'rock'], [w[9], w[11] > 0.5 ? 'ice' : w[10] > 0.5 ? 'snowRock' : 'snow']];
    let best = 'dirt', bv = -1;
    for (const [v, k] of opts) if (v > bv) { bv = v; best = k; }
    const g = GROUND[best];
    const tint = new THREE.Color(g.k, g.k, g.k);
    const arena = Math.min(1, Math.max(0, w[2] - 1));   // 보스 터는 어둡고 칙칙한 흙
    if (arena > 0) tint.multiply(new THREE.Color(1 - arena * 0.64, 1 - arena * 0.69, 1 - arena * 0.71));
    return { map: g.map, tint, dust: g.dust, crack: g.crack };
  };

  // 자연 오브젝트(나무·바위·풀·꽃 등): 땅 텍스처와 시간 uniform을 공유해서 GPU 중복 없이 쓴다.
  // 지형별 배치는 nature-placement.js, 청크별 인스턴싱/거리별 LOD는 nature-world.js
  const natureKit = createNatureKit({
    time: waterUniforms.uTime,
    textures: { grass: texGrass, grass_gold: texGold, grass_dark: texJungle, dirt: texDirt, village_dirt: texVillage, desert_sand: texSand, rock: texRock, lava_rock: texLavaRock, snow: texSnow, snow_rock: texSnowRock, ice: texIce },
  });
  const nature = createNatureWorld({ scene, kit: natureKit, T, seed, chunkSize: S });

  const terrainMat = new THREE.MeshLambertMaterial({
    vertexColors: true
  });

  terrainMat.onBeforeCompile = (shader) => {
    shader.uniforms.uGrass = { value: texGrass };
    shader.uniforms.uGold = { value: texGold };
    shader.uniforms.uJungle = { value: texJungle };
    shader.uniforms.uDirt = { value: texDirt };
    shader.uniforms.uVillage = { value: texVillage };
    shader.uniforms.uSand = { value: texSand };
    shader.uniforms.uRock = { value: texRock };
    shader.uniforms.uLavaRock = { value: texLavaRock };
    shader.uniforms.uLava = { value: texLava };
    shader.uniforms.uSnow = { value: texSnow };
    shader.uniforms.uSnowRock = { value: texSnowRock };
    shader.uniforms.uIce = { value: texIce };
    shader.uniforms.uTime = waterUniforms.uTime;

    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        '#include <common>\n' +
        'uniform float uTime;\n' +
        'attribute vec3 detail;\n' +
        'attribute vec3 detail2;\n' +
        'attribute vec3 detail3;\n' +
        'attribute vec3 detail4;\n' +
        'varying vec3 vDetail;\n' +
        'varying vec3 vDetail2;\n' +
        'varying vec3 vDetail3;\n' +
        'varying vec3 vDetail4;\n' +
        'varying float vNy;\n' +
        'varying vec2 vWorldXZ;'
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        vDetail = detail;
        vDetail2 = detail2;
        vDetail3 = detail3;
        vDetail4 = detail4;
        vNy = normal.y;
        vec3 wpL = (modelMatrix * vec4(position, 1.0)).xyz;
        vWorldXZ = wpL.xz;
        // 분화구 용암 표면이 위아래로 일렁임 (용암 가장자리는 0이라 땅과 갈라지지 않음)
        float lpV = clamp(detail3.z, 0.0, 1.0);
        transformed.y += lpV * (
          sin(wpL.x * 0.55 + uTime * 1.4) * 0.07 +
          sin(wpL.z * 0.47 - uTime * 1.2) * 0.07 +
          sin((wpL.x + wpL.z) * 0.33 + uTime * 0.9) * 0.05
        );`
      );

    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        '#include <common>\n' +
        'uniform float uTime;\n' +
        'uniform sampler2D uGrass;\n' +
        'uniform sampler2D uGold;\n' +
        'uniform sampler2D uJungle;\n' +
        'uniform sampler2D uDirt;\n' +
        'uniform sampler2D uVillage;\n' +
        'uniform sampler2D uSand;\n' +
        'uniform sampler2D uRock;\n' +
        'uniform sampler2D uLavaRock;\n' +
        'uniform sampler2D uLava;\n' +
        'uniform sampler2D uSnow;\n' +
        'uniform sampler2D uSnowRock;\n' +
        'uniform sampler2D uIce;\n' +
        'varying vec3 vDetail;\n' +
        'varying vec3 vDetail2;\n' +
        'varying vec3 vDetail3;\n' +
        'varying vec3 vDetail4;\n' +
        'varying float vNy;\n' +
        'varying vec2 vWorldXZ;'
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        vec3 lavaGlow = vec3(0.0);
        {
          vec2 p = vWorldXZ;

          // 평원: 일반 잔디 + 연한 누런 잔디
          vec3 a1 = texture2D(uGrass, p * 0.25).rgb;
          float l1 = dot(texture2D(uGrass, p * 0.04).rgb, vec3(0.333));
          vec3 g1 = a1 * (0.6 + 0.8 * l1);

          vec3 a2 = texture2D(uGold, p * 0.22).rgb;
          float l2 = dot(texture2D(uGold, p * 0.035).rgb, vec3(0.333));
          vec3 g2 = a2 * (0.6 + 0.8 * l2);

          vec3 plainCol = mix(g1, g2, smoothstep(0.35, 0.65, vDetail.z));

          // 정글: 진한 잔디
          vec3 a4 = texture2D(uJungle, p * 0.22).rgb;
          float l4 = dot(texture2D(uJungle, p * 0.035).rgb, vec3(0.333));
          vec3 jungleCol = a4 * (0.6 + 1.6 * l4);

          // 사막: 모래
          vec3 a6 = texture2D(uSand, p * 0.2).rgb;
          float l6 = dot(texture2D(uSand, p * 0.03).rgb, vec3(0.333));
          vec3 sandCol = a6 * (0.75 + 0.35 * l6);

          // 평원 흙 얼룩
          vec3 a3 = texture2D(uDirt, p * 0.2).rgb;
          float l3 = dot(texture2D(uDirt, p * 0.033).rgb, vec3(0.333));
          vec3 dirtCol = a3 * (0.6 + 1.1 * l3);
          // 보스 터: terrain.js 가 vDetail.z(=vari)를 1 위로 올려 표시함 → 흙을 어둡고 칙칙하게
          float arenaA = clamp(vDetail.z - 1.0, 0.0, 1.0);
          dirtCol = mix(dirtCol, dirtCol * vec3(0.36, 0.31, 0.29), arenaA);

          // 마을 흙바닥
          vec3 a5 = texture2D(uVillage, p * 0.15).rgb;
          float l5 = dot(texture2D(uVillage, p * 0.03).rgb, vec3(0.333));
          vec3 villageCol = a5 * (0.7 + 0.6 * l5);

          // 화산: 일반 돌 + 용암 섞인 돌
          vec3 rk = texture2D(uRock, p * 0.12).rgb;
          float rkl = dot(texture2D(uRock, p * 0.02).rgb, vec3(0.333));
          vec3 rockCol = rk * (1.4 + 2.0 * rkl);

          vec3 lr = texture2D(uLavaRock, p * 0.09).rgb;
          vec3 lavaRockCol = lr * 1.4;

          float lrMix = clamp(vDetail3.y, 0.0, 1.0);
          float volc = clamp(vDetail3.x, 0.0, 1.0);
          vec3 volcCol = mix(rockCol, lavaRockCol, lrMix);

          // 용암 섞인 돌의 주황 균열은 스스로 빛남
          float vein = smoothstep(0.35, 0.75, lr.r) * lrMix * volc;
          lavaGlow += lr * vein * 0.7;

          // 분출구 용암: 액체처럼 출렁이며 흐르고 밝기가 맥동함
          vec2 lw = vec2(sin(p.y * 0.30 + uTime * 0.9), cos(p.x * 0.27 + uTime * 0.8)) * 0.035;
          vec2 lq1 = p * 0.040 + lw + vec2(uTime * 0.018, uTime * 0.010);
          vec2 lq2 = p * 0.065 - lw * 1.4 + vec2(-uTime * 0.014, uTime * 0.022) + vec2(0.31, 0.57);
          vec3 lava1 = texture2D(uLava, lq1).rgb;
          vec3 lava2 = texture2D(uLava, lq2).rgb;
          vec3 lavaCol = mix(lava1, lava2, 0.5);
          float lflow = dot(lavaCol, vec3(0.333));
          lavaCol *= 0.85 + 0.25 * sin(uTime * 1.3 + lflow * 6.0);
          float lp = clamp(vDetail3.z, 0.0, 1.0);
          lavaGlow += lavaCol * lp * 0.9;

          // 설원: 눈 / 눈 덮힌 바위 / 얼음
          // (반복 무늬가 티 나지 않도록 각도와 크기를 달리해 두 번 읽어서 섞음)
          vec2 pr = vec2(p.x * 0.8 - p.y * 0.6, p.x * 0.6 + p.y * 0.8);
          float tb = smoothstep(0.35, 0.65, vDetail.z);

          vec3 snowCol = texture2D(uSnow, p * 0.10).rgb * 0.92;

          vec3 srA = texture2D(uSnowRock, p * 0.085).rgb;
          vec3 srB = texture2D(uSnowRock, pr * 0.061 + vec2(0.23, 0.47)).rgb;
          vec3 snowRockCol = mix(srA, srB, tb) * 1.7;

          vec3 icA = texture2D(uIce, p * 0.055).rgb;
          vec3 icB = texture2D(uIce, pr * 0.038 + vec2(0.61, 0.17)).rgb;
          vec3 iceCol = mix(icA, icB, tb) * 1.15;

          // 가파른 곳은 바위, 바위 덩어리의 평평한 윗면은 눈이 쌓임
          float slopeRock = 1.0 - smoothstep(0.55, 0.85, vNy);
          float patchRock = clamp(vDetail4.y, 0.0, 1.0) * (1.0 - smoothstep(0.82, 0.95, vNy));
          float rockAmt = clamp(max(slopeRock, patchRock), 0.0, 1.0);
          vec3 snowGround = mix(snowCol, snowRockCol, rockAmt);

          diffuseColor.rgb = mix(diffuseColor.rgb, plainCol, clamp(vDetail.x, 0.0, 1.0));
          diffuseColor.rgb = mix(diffuseColor.rgb, jungleCol, clamp(vDetail2.y, 0.0, 1.0));
          diffuseColor.rgb = mix(diffuseColor.rgb, sandCol, clamp(vDetail2.z, 0.0, 1.0));
          diffuseColor.rgb = mix(diffuseColor.rgb, dirtCol, clamp(vDetail.y, 0.0, 1.0));
          diffuseColor.rgb = mix(diffuseColor.rgb, villageCol, clamp(vDetail2.x, 0.0, 1.0));
          diffuseColor.rgb = mix(diffuseColor.rgb, volcCol, volc);
          diffuseColor.rgb = mix(diffuseColor.rgb, lavaCol * 0.45, lp);
          diffuseColor.rgb = mix(diffuseColor.rgb, snowGround, clamp(vDetail4.x, 0.0, 1.0));
          diffuseColor.rgb = mix(diffuseColor.rgb, iceCol, clamp(vDetail4.z, 0.0, 1.0));
        }`
      )
      .replace(
        '#include <emissivemap_fragment>',
        '#include <emissivemap_fragment>\n' +
        'totalEmissiveRadiance += lavaGlow;'
      );
  };

  const chunks = new Map();
  const E = 0.5;
  let fast = false;
  let fastMult = FAST_MAX;

  // 청크 생성 (res가 클수록 정밀)
  function buildChunk(cx, cz, res) {
    const key = `${cx},${cz}`;

    const old = chunks.get(key);
    if (old) {
      scene.remove(old);
      old.geometry.dispose();
    }

    const V = (res + 1) * (res + 1);
    const pos = new Float32Array(V * 3);
    const nor = new Float32Array(V * 3);
    const col = new Float32Array(V * 3);
    const det = new Float32Array(V * 3);
    const det2 = new Float32Array(V * 3);
    const det3 = new Float32Array(V * 3);
    const det4 = new Float32Array(V * 3);

    let i = 0;

    for (let z = 0; z <= res; z++) {
      for (let x = 0; x <= res; x++, i++) {
        const wx = cx * S + (x * S) / res;
        const wz = cz * S + (z * S) / res;

        const h = T.height(wx, wz);

        let nx = T.height(wx - E, wz) - T.height(wx + E, wz);
        let ny = 2 * E;
        let nz = T.height(wx, wz - E) - T.height(wx, wz + E);

        const len = Math.hypot(nx, ny, nz) || 1;
        nx /= len;
        ny /= len;
        nz /= len;

        let c = T.color(wx, wz, h);

        const rock = 1 - Math.min(1, Math.max(0, (ny - 0.40) / 0.2));

        c = [
          c[0] + (0.45 - c[0]) * rock,
          c[1] + (0.43 - c[1]) * rock,
          c[2] + (0.40 - c[2]) * rock
        ];

        pos.set([(x * S) / res, h, (z * S) / res], i * 3);
        nor.set([nx, ny, nz], i * 3);
        col.set(c, i * 3);

        const d = T.detail(wx, wz, h);
        det.set([d[0], d[1], d[2]], i * 3);
        det2.set([d[3], d[4], d[5]], i * 3);
        det3.set([d[6], d[7], d[8]], i * 3);
        det4.set([d[9], d[10], d[11]], i * 3);
      }
    }

    const geo = new THREE.BufferGeometry();

    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
    geo.setAttribute('detail', new THREE.BufferAttribute(det, 3));
    geo.setAttribute('detail2', new THREE.BufferAttribute(det2, 3));
    geo.setAttribute('detail3', new THREE.BufferAttribute(det3, 3));
    geo.setAttribute('detail4', new THREE.BufferAttribute(det4, 3));
    geo.setIndex(getIndex(res));
    geo.computeBoundingSphere();

    const mesh = new THREE.Mesh(geo, terrainMat);
    mesh.position.set(cx * S, 0, cz * S);
    mesh.userData = { cx, cz, res };

    scene.add(mesh);
    chunks.set(key, mesh);
    nature.requestChunk(cx, cz);   // 이미 요청된 청크(해상도만 올리는 재생성)는 무시됨
  }

  // 주변 청크 로딩 및 먼 청크 제거
  function updateChunks(px, pz) {
    const pcx = Math.floor(px / S);
    const pcz = Math.floor(pz / S);

    for (const [key, mesh] of chunks) {
      const distance = Math.max(
        Math.abs(mesh.userData.cx - pcx),
        Math.abs(mesh.userData.cz - pcz)
      );

      if (distance > UNLOAD) {
        scene.remove(mesh);
        mesh.geometry.dispose();
        chunks.delete(key);
        nature.removeChunk(mesh.userData.cx, mesh.userData.cz);
      }
    }

    // 배율 30 이상으로 빠르게 이동할 때만 거친 해상도 사용
    const lowMode = fast && fastMult >= 30;
    const wantRes = lowMode ? RES_LOW : RES_HIGH;
    const t0 = performance.now();
    const budget = lowMode ? 8 : 0; // 거친 모드: 프레임당 8ms까지, 평소: 1개씩

    do {
      let best = null;
      let bestDistance = Infinity;

      for (let dz = -VIEW; dz <= VIEW; dz++) {
        for (let dx = -VIEW; dx <= VIEW; dx++) {
          const distance = dx * dx + dz * dz;

          if (distance > VIEW * VIEW) continue;
          if (distance >= bestDistance) continue;

          const existing = chunks.get(`${pcx + dx},${pcz + dz}`);
          if (existing && existing.userData.res >= wantRes) continue;

          bestDistance = distance;
          best = [pcx + dx, pcz + dz];
        }
      }

      if (!best) break;
      buildChunk(best[0], best[1], wantRes);
    } while (performance.now() - t0 < budget);
  }

  // 육지 스폰 위치 찾기
  let sx = 0;
  let sz = 0;
  let foundLand = false;

  search:
  for (let r = 0; r < 400; r += 8) {
    for (let a = 0; a < Math.PI * 2; a += 0.5) {
      const x = Math.cos(a) * r;
      const z = Math.sin(a) * r;

      if (T.height(x, z) > WATER_LEVEL + 1) {
        sx = x;
        sz = z;
        foundLand = true;
        break search;
      }
    }
  }

  if (!foundLand) {
    console.warn(
      '스폰 주변에서 물보다 높은 지형을 찾지 못했습니다. terrain.js를 확인하세요.'
    );
  }

  const me = {
    x: sx,
    z: sz,
    y: T.height(sx, sz),
    yaw: 0,
    pitch: 0.45,
    ry: 0
  };
  // 저장된 마지막 위치(땅 위)가 있으면 거기서 이어서 시작
  if (spawn && Number.isFinite(spawn.x) && Number.isFinite(spawn.z)) {
    me.x = spawn.x;
    me.z = spawn.z;
    me.y = T.height(spawn.x, spawn.z);
  }

  // 점프/중력 상태
  let vy = 0;
  let grounded = true;
  let jumpBuffer = 0;
  let jumpHeld = false;
  // 죽음: 서버가 'dead' 를 보내면 쓰러지고(입력 막힘), 몇 초 뒤 'alive' 와 함께 시작 마을에서 일어나요 (안내 메시지 없음)
  let dead = false, deadT = 0, deadSide = 1;
  let held = null;   // 파리지옥에 붙잡혀 있는 동안 { px, pz, ang, t } (파리지옥 중심, 사람 쪽 방향, 붙잡힌 지 몇 초). 이동·공격·스킬이 막히고 몸이 입에 매달려 흔들려요
  let ftMod = null;  // flytrap-ai.mjs: 붙잡힌 동안의 높이 곡선(grabHeight)·입 위치(grabMouth)를 서버·파리지옥 머리와 똑같이 쓰려고
  import('./flytrap-ai.mjs').then((m) => { ftMod = m; }).catch((err) => console.warn('flytrap-ai.mjs 로드 실패 (붙잡힘 연출만 빠져요):', err));
  const DEATH_FALL = 0.7;   // 쓰러지는 데 걸리는 시간(초). 몬스터(고블린)와 같게
  const fallCurve = (k) => k >= 1 ? 1 : k < 0.8 ? (k / 0.8) ** 2 : 1 - 0.06 * Math.sin(Math.PI * (k - 0.8) / 0.2);   // 점점 빨라지며 쓰러지고 땅에 닿을 때 살짝 튕김

  // 조작 상태
  let shiftLock = false;   // 시프트락 (로블록스식)
  let runOn = false;       // 달리기 켜짐
  let idleTime = 0;
  let portalMenuEl = null; // 포탈 이동 메뉴 (처음 열 때 만들어요)
  let uiOpen = false;      // 인벤토리/장비/스킬/특성 창이 열려 있는지
  let jqFreePass = false;  // true 면 전직 퀘스트 없이 바로 전직 (jobs.mjs 의 JOB_QUEST_BYPASS_NICKS 닉네임)
  let myJq = {};           // 전직 퀘스트 진행 { 직업id: { st: 'active'|'done', n } } (서버가 알려줘요)
  let myJob = null;        // 전직한 직업 id ('warrior' | 'archer' | 'mage' | 'rogue' | null = 초보자)
  let talkJob = null;
  let myPk = false, myRed = false, COLM = null;   // PK 설정 · 빨간 닉 · 콜로세움 모듈
  const inCol = (x) => x > 3000 && !!COLM;
  const groundY = (x, z) => (inCol(x) ? COLM.COL.Y : Math.max(T.height(x, z), pyr ? pyr.surface(x, z) : -Infinity));
  const colClamp = (x, z) => { const C = COLM.COL, d = Math.hypot(x - C.X, z - C.Z), m = C.R - 1; return d > m ? { x: C.X + (x - C.X) * m / d, z: C.Z + (z - C.Z) * m / d } : { x, z }; };
  const redBlock = () => { if (myRed) toast('빨간 닉네임은 NPC와 대장간을 이용할 수 없어요'); return myRed; };      // 지금 대화 중인 전직 NPC 의 직업 (이장과 대화 중이면 null)
  let jobMsg = '';         // 서버가 알려준 전직 결과 메시지
  let pinching = false;    // 두 손가락 확대/축소 중인지
  let zoomRaw = 1;         // 카메라 거리 배율 (작을수록 확대)
  const ZOOM_MIN = 0.1, ZOOM_FP = 0.12, ZOOM_MAX = 2.2;   // ZOOM_FP 이하로 끝까지 확대하면 1인칭
  let slk = 0;             // 시프트락 카메라 이동 보간값

  const myAvatar = makeAvatar('', 0xffffff);
  myAvatar.children[1].visible = false;
  scene.add(myAvatar);

  // ---------- 나무검 (테스트): Q 장착/해제, 마우스 왼쪽 또는 J 공격 ----------
  const myRig = myAvatar.userData.rig;
  // 정글 모기떼 + 상태이상(출혈) 아이콘. 피해·출혈 판정은 서버, 여기는 모양과 아이콘만
  const statusUI = createStatusUI({ toast, wobbleEl: renderer.domElement });   // 멀미에 걸리면 3D 화면이 일렁거려요
  let mosqFx = null;
  try { mosqFx = createMosquitoFx({ scene, T, avatar: myAvatar }); } catch (err) { console.error('모기 로드 오류 (모기만 끕니다):', err); }
  let arrowFx = null;   // 활로 쏜 화살 (피해는 서버, 여기는 모양만)
  let arrowRange = null;   // 서버가 알려 준 화살 날아갈 거리 (가장 가까운 목표까지)
  let orbFx = null;   // 마법사 마나 구체 (피해는 서버, 여기는 모양만)
  // 이펙트는 전부 이 통로로 장면에 넣어요 → 동굴·피라미드 안에서 그릴 때도 숨겨지지 않아요
  const fxScene = {
    add: (...objs) => { for (const o of objs) { o.userData.keepInCave = true; scene.add(o); } },
    remove: (...objs) => scene.remove(...objs),
  };
  try { orbFx = createManaOrbFx(scene); } catch (err) { console.error('마나 구체 연출 로드 오류 (구체 모양만 끕니다):', err); }
  try { arrowFx = createArrowFx(scene); } catch (err) { console.error('화살 연출 로드 오류 (화살 모양만 끕니다):', err); }
  setWeaponHandlers(myRig, {
    onStart: (side) => {   // 공격 모션이 시작될 때 한 번만 알림 (s = 베는 방향 0/1, 서버가 쿨다운을 다시 검사)
      socket.emit('atk', { s: side });
      arrowRange = null;   // 서버가 알려 주는 날아갈 거리 ('ad') 를 기다림
      if (arrowFx && gearEq.weapon === 'wooden_bow') setTimeout(() => { try { arrowFx.spawn(myAvatar.position.x, myAvatar.position.y + 1.7, myAvatar.position.z, me.ry, arrowRange); } catch (err) { /* 무시 */ } }, 110);   // 활을 놓는 순간에 화살이 나가요
    },
    onHit: null                          // 시각상 타격 프레임. 피해는 나중에 서버 판정(server.js resolveAttack)으로 확정
  });
  function toggleWeapon() {   // 1번 키: 장착 ↔ 해제
    if (uiOpen || dead || held) return;
    const eq = requestToggleWeapon(myRig);   // 모션 중이면 null (중복 입력 무시)
    if (eq === null) return;
    socket.emit('weapon', { eq });
  }
  function doAttack() {
    if (uiOpen || dead || held || cut.active || !isWeaponEquipped(myRig)) return;
    startWeaponAttack(myRig);
  }

  // ---------- 공통 UI: 닉네임 표시, 안내 메시지, 조준점 ----------
  const toastEl = document.createElement('div');
  toastEl.className = 'toast';
  document.body.appendChild(toastEl);

  let toastTimer = 0;
  function toast(text) {
    toastEl.textContent = text;
    toastEl.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => toastEl.classList.remove('show'), 2400);
  }

  // ---------- 치명타 글씨: 치명타로 때리면 그 몬스터 머리 위에서 "치명타! 숫자"가 튀어오르며 사라져요 ----------
  const critCss = document.createElement('style');
  critCss.textContent = `
.crit-pop{position:fixed;left:0;top:0;z-index:9;pointer-events:none;user-select:none;-webkit-user-select:none;white-space:nowrap;text-align:center;font-family:'Galmuri11','Galmuri9','Malgun Gothic',sans-serif;font-weight:900;line-height:1.05;will-change:transform,opacity}
.crit-pop b{display:block;font-size:14px;letter-spacing:1px;color:#fff1b8;text-shadow:-1px 0 #4a1000,1px 0 #4a1000,0 -1px #4a1000,0 1px #4a1000}
.crit-pop span{display:block;font-size:32px;color:#ff5a1f;text-shadow:-2px 0 #4a1000,2px 0 #4a1000,0 -2px #4a1000,0 2px #4a1000,-2px -2px #4a1000,2px 2px #4a1000,-2px 2px #4a1000,2px -2px #4a1000,0 0 14px rgba(255,140,40,.9)}`;
  document.head.appendChild(critCss);
  const CRIT_HEAD = { rabbit: 1.9, goblin: 2.3, slime: 1.0, golem: 3.6, gorilla: 3.0, jackal: 2.6, scorpion: 2.9, mummy: 3.0, rafflesia: 2.4, flytrap: 2.6, boss: 4.6 };   // 몬스터 머리 높이 (발 기준, m)
  const CRIT_LIFE = 0.95;                                                              // 글씨가 떠 있는 시간(초)
  const critPops = [];
  const _cv = new THREE.Vector3();
  function addCritPop(d) {
    const el = document.createElement('div');
    el.className = 'crit-pop';
    const t = document.createElement('b'); t.textContent = '치명타!';
    const n = document.createElement('span'); n.textContent = String(Math.round(d.d * 10) / 10);
    el.appendChild(t); el.appendChild(n);
    document.body.appendChild(el);
    critPops.push({ el, x: d.x + (Math.random() - 0.5) * 0.7, z: d.z + (Math.random() - 0.5) * 0.7, y: me.y + (CRIT_HEAD[d.k] || 2), t: 0 });
    while (critPops.length > 12) critPops.shift().el.remove();   // 한꺼번에 너무 많이 쌓이지 않게
  }
  function updateCritPops(dt) {
    if (!critPops.length) return;
    camera.updateMatrixWorld();
    for (let i = critPops.length - 1; i >= 0; i--) {
      const p = critPops[i];
      p.t += dt;
      if (p.t >= CRIT_LIFE) { p.el.remove(); critPops.splice(i, 1); continue; }
      const k = p.t / CRIT_LIFE;
      _cv.set(p.x, p.y + 1.2 * (1 - (1 - k) * (1 - k)), p.z).project(camera);   // 위로 살짝 떠오름 (처음엔 빠르게, 점점 느리게)
      if (_cv.z > 1) { p.el.style.opacity = '0'; continue; }                   // 카메라 뒤쪽이면 숨김
      const pop = p.t < 0.14 ? 1.7 - 0.7 * (p.t / 0.14) : 1;                    // 처음에 크게 튀었다가 제 크기로
      const a = k < 0.65 ? 1 : 1 - (k - 0.65) / 0.35;                           // 끝에서 부드럽게 사라짐
      p.el.style.opacity = String(a);
      p.el.style.transform = `translate3d(${(_cv.x * 0.5 + 0.5) * window.innerWidth}px,${(-_cv.y * 0.5 + 0.5) * window.innerHeight}px,0) translate(-50%,-100%) scale(${pop})`;
    }
  }

  const cross = document.createElement('div');
  cross.className = 'cross';
  document.body.appendChild(cross);

  let runBtn = null, lockBtn = null, runChip = null, lockChip = null;

  function updateModeUI() {
    if (runBtn) runBtn.classList.toggle('on', runOn);
    if (lockBtn) lockBtn.classList.toggle('on', shiftLock);
    if (runChip) runChip.classList.toggle('on', runOn);
    if (lockChip) lockChip.classList.toggle('on', shiftLock);
    cross.style.display = shiftLock ? 'block' : 'none';
  }

  function setRun(v) {
    runOn = v;
    updateModeUI();
  }

  function toggleShiftLock() {
    shiftLock = !shiftLock;
    if (shiftLock && !touchMode) {
      try { renderer.domElement.requestPointerLock(); } catch (e) { /* 무시 */ }
    }
    updateModeUI();
  }

  // ---------- 오른쪽 위: 조작법 ----------
  const stack = document.createElement('div');
  stack.className = 'rt-stack';


  // 조작법 버튼 (책 아이콘) + 조작법 창
  const helpBtn = document.createElement('div');
  helpBtn.className = 'helpbtn';
  const helpImg = document.createElement('img');
  helpImg.src = '/ui/book.png';
  helpImg.alt = '';
  helpImg.draggable = false;
  const helpLabel = document.createElement('span');
  helpLabel.textContent = touchMode ? '조작법' : '조작법 (H)';
  helpBtn.append(helpImg, helpLabel);

  const helpPanel = document.createElement('div');
  helpPanel.className = 'helppanel';
  const helpTitle = document.createElement('h4');
  helpTitle.textContent = '조작법';
  helpPanel.appendChild(helpTitle);

  (touchMode ? HELP_TOUCH : HELP_KEYBOARD).forEach(([keyList, desc], idx) => {
    const row = document.createElement('div');
    row.className = 'hrow' + (idx === 0 ? ' first' : '');
    const hk = document.createElement('div');
    hk.className = 'hk';
    for (const k of keyList) {
      const cap = document.createElement('span');
      cap.className = 'kcap';
      cap.textContent = k;
      hk.appendChild(cap);
    }
    const hd = document.createElement('div');
    hd.className = 'hd';
    hd.textContent = desc;
    row.append(hk, hd);
    helpPanel.appendChild(row);
  });

  const helpStack = document.createElement('div');   // 조작법: 왼쪽 위 (미니맵 아래). setHelp 보다 먼저 만들어야 해요
  helpStack.className = 'lt-help';
  helpStack.append(helpBtn, helpPanel);
  document.body.appendChild(helpStack);
  let helpOpen = false;
  function setHelp(v) {
    helpOpen = v;
    helpPanel.style.display = helpOpen ? 'block' : 'none';
    helpStack.style.zIndex = helpOpen ? '1000' : '';   // 열려 있는 동안 모든 창 위로 올림
  }
  function toggleHelp() {
    setHelp(!helpOpen);
  }
  helpBtn.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    toggleHelp();
  });
  setHelp(false); // 조작법은 H를 눌러야 열림

  const quickEl = document.createElement('div');     // 퀵바: 오른쪽 위 (내용은 아래 renderQuick 이 그려요)
  quickEl.className = 'quickbar';
  stack.appendChild(quickEl);
  document.body.appendChild(stack);

  socket.emit('fast', false);

  // ---------- 나침반 (위쪽 가운데) ----------
  const compass = document.createElement('div');
  compass.className = 'rpg-compass';
  compass.style.cssText =
    'position:fixed;top:8px;left:50%;transform:translateX(-50%);z-index:5;' +
    'width:min(' + (touchMode ? '420px,40vw' : '760px,56vw') + ');height:54px;overflow:hidden;border-radius:12px;' +
    'background:rgba(20,14,38,.72);border:1px solid rgba(217,178,92,.75);' +
    'color:#fff;pointer-events:none;font-family:sans-serif;text-shadow:0 0 3px #000';

  const tick = document.createElement('div');
  tick.style.cssText =
    'position:absolute;left:50%;top:0;width:2px;height:100%;' +
    'background:rgba(246,227,161,.45);transform:translateX(-50%)';
  compass.appendChild(tick);

  const compassItems = [];

  function addCompassItem(text, bearing, style, landmark) {
    const el = document.createElement('div');
    el.style.cssText =
      'position:absolute;transform:translateX(-50%);white-space:nowrap;' +
      'display:none;' + style;
    el.textContent = text;
    compass.appendChild(el);
    compassItems.push({ el, bearing, landmark, last: '' });
  }

  // 동서남북 (북쪽 = -z, 동쪽 = +x)
  addCompassItem('N', 0, 'top:3px;font-size:20px;font-weight:bold;color:#ff5555');
  addCompassItem('E', Math.PI / 2, 'top:3px;font-size:20px;font-weight:bold');
  addCompassItem('S', Math.PI, 'top:3px;font-size:20px;font-weight:bold');
  addCompassItem('W', Math.PI * 1.5, 'top:3px;font-size:20px;font-weight:bold');

  // 지형 이름
  for (const lm of LANDMARKS) {
    addCompassItem(lm.name, 0, 'top:30px;font-size:13px;font-weight:bold;color:#ffe9a0', lm);
  }

  document.body.appendChild(compass);

  function updateCompass() {
    const heading = -me.yaw; // 바라보는 방향 (북쪽 기준, 시계 방향)

    for (const item of compassItems) {
      let bearing = item.bearing;
      let label = null;

      if (item.landmark) {
        const dx = item.landmark.x - me.x;
        const dz = item.landmark.z - me.z;
        bearing = Math.atan2(dx, -dz);

        const dist = Math.hypot(dx, dz);
        const distText = dist >= 1000
          ? (dist / 1000).toFixed(1) + 'km'
          : Math.round(dist) + 'm';
        label = `${item.landmark.name} ${distText}`;
      }

      let diff = bearing - heading;
      diff = Math.atan2(Math.sin(diff), Math.cos(diff));
      const deg = (diff * 180) / Math.PI;

      if (Math.abs(deg) > 95) {
        item.el.style.display = 'none';
        continue;
      }

      item.el.style.display = 'block';
      item.el.style.left = (50 + (deg / 100) * 50) + '%';

      if (label !== null && label !== item.last) {
        item.el.textContent = label;
        item.last = label;
      }
    }
  }

  // ---------- 키보드 / 마우스 ----------
  // ---------- 문 (E 키 또는 문 옆에 뜨는 반투명 안내를 누름) ----------
  // 장식 건물: 문 열기 → (안쪽은 검음) → 집 들어가기 = 땅 밑 멀리 있는 방으로 이동. 방 안 출구: 밖으로 나가기.
  // 여관 정문: 문 열기/닫기 (그냥 걸어 들어감). 여관 2층 복도의 방문: 장식 건물과 같은 방식.
  let curRoom = -1;          // 지금 들어가 있는 방 (-1 = 땅 위)
  let cave = null;           // 동굴 (서버가 입구 위치를 알려주면 만들어짐). cave.layout = 지도, cave.entrance = 땅 위 입구
  let curCave = false;       // 지금 동굴 안(지하)에 있는지
  const caveBg = new THREE.Color(0x010204), caveFog = new THREE.Fog(0x010204, 18, 120), caveAmb = [0.03, 0.035, 0.06];   // 동굴 안에서 그릴 때 쓰는 배경·안개·주변광 (아주 어둡게, 빛은 수정에서만)
  let diving = false;        // 동굴 구멍에 뛰어든 뒤 화면이 어두워지는 중인지
  const cut = createCutscene();   // 컷씬 (피라미드가 솟아오를 때 · 파라오가 관에서 나올 때)
  let phaAsked = false;      // 파라오를 깨워도 되냐고 서버에 이미 물어봤는지
  let pyr = null;            // 사막 피라미드 (서버가 알려주면 만들어짐). pyr.layout = 안쪽 미로 지도
  let phaCombat = null;      // 파라오 싸움 화면 (걷기·공격 모션, 체력바, 모래 소용돌이·모래 폭풍)
  import('./pharaoh-combat.js')
    .then((m) => { phaCombat = m.createPharaohCombat({ socket, getPyr: () => pyr, getNick: () => nick }); })
    .catch((err) => console.error('파라오 싸움 화면 로드 실패:', err));
  let curPyr = false;        // 지금 피라미드 안(지하 미로)에 있는지
  let pyrWas = 'idle', pyrGateBusy = false;
  const pyrBg = new THREE.Color(0x070402), pyrFog = new THREE.Fog(0x070402, 20, 95);   // 피라미드 안에서 그릴 때 쓰는 배경·안개
  const fadeEl = document.createElement('div');   // 동굴 출입할 때 잠깐 어두워지는 막
  fadeEl.style.cssText = 'position:fixed;inset:0;background:#000;opacity:0;pointer-events:none;z-index:15;transition:opacity .25s';
  document.body.appendChild(fadeEl);
  function fadeBlink() { fadeEl.style.opacity = '1'; setTimeout(() => { fadeEl.style.opacity = '0'; }, 280); }
  function enterCave() {
    if (!cave) return;
    const e = cave.layout.entry;
    curCave = true;
    openedDoor = -1;
    fadeBlink();
    teleportTo(e.x, e.y, e.z, e.yaw);
  }
  function leaveCave() {
    if (!cave) return;
    const o = cave.entrance.out;
    curCave = false;
    fadeBlink();
    teleportTo(o.x, o.y, o.z, o.yaw);
  }
  function enterPyramid() {
    if (!pyr || !pyr.gateOpen()) return;
    const e = pyr.layout.entry;
    curPyr = true; pyr.setInside(true);
    openedDoor = -1;
    fadeBlink();
    teleportTo(e.x, e.y, e.z, e.yaw);
  }
  function leavePyramid(toGate = true) {
    if (!pyr) { curPyr = false; return; }
    curPyr = false; pyr.setInside(false);
    if (typeof tombMums !== 'undefined' && tombMums) tombMums.onSnapshot([]);
    fadeBlink();
    if (toGate) {   // 서쪽 문 앞으로
      const g = pyr.gate, gy = T.height(g.x - 3, g.z);
      teleportTo(g.x - 3, gy, g.z, Math.PI / 2 * 3);
    }
  }
  let openedDoor = -1;       // 내가 열어 둔 문 (멀어지면 자동으로 닫음)
  const doorHint = document.createElement('div');
  doorHint.style.cssText = 'position:fixed;left:0;top:0;transform:translate(-50%,-50%);padding:7px 16px;border-radius:12px;' +
    'background:rgba(15,15,25,.38);border:1px solid rgba(255,255,255,.4);color:rgba(255,255,255,.9);font:600 16px sans-serif;' +
    'z-index:20;display:none;cursor:pointer;user-select:none;text-shadow:0 1px 3px rgba(0,0,0,.6);backdrop-filter:blur(2px)';
  document.body.appendChild(doorHint);
  let hintAct = null;
  const pyrSlots = 12;

  function setDoor(i, open) { setDoorOpen(i, open); socket.emit('door', { i, open }); }
  function teleportTo(x, y, z, yaw) {
    me.x = x; me.y = y; me.z = z; vy = 0; grounded = true;
    me.yaw = yaw; me.ry = yaw + Math.PI;           // 가는 방향을 바라봄
    socket.emit('tp', { x, y, z });
  }
  function enterRoom(r) {
    if (ROOMS[r].door >= 0) setDoor(ROOMS[r].door, false);   // 들어가면서 문은 닫힘
    openedDoor = -1;
    const e = roomEntry(r);
    curRoom = r;
    teleportTo(e.x, e.y, e.z, e.yaw);
  }
  function leaveRoom() {
    const ret = roomRet(curRoom);                  // 장식 건물 방 → 문 앞 / 객실 → 복도 방문 앞 / 복도 → 여관 계단 앞
    curRoom = ret.to === 'room' ? ret.room : -1;
    teleportTo(ret.x, ret.y, ret.z, ret.yaw);
  }
  // 문 앞에서 할 수 있는 동작: 문 열기 → 집 들어가기 (여관 정문만 열고 닫기)
  function doorAction(di) {
    const d = doorInfo(di), open = isDoorOpen(di), pos = { x: d.x, y: d.y + (d.kind === 'room' ? 3.6 : 1.7), z: d.z };
    if (d.kind === 'inn') return { text: open ? '문 닫기' : '문 열기', ...pos, run: () => setDoor(di, !open) };
    if (!open) return { text: '문 열기', ...pos, run: () => { setDoor(di, true); openedDoor = di; } };
    return { text: (d.name ? d.name : '집') + ' 들어가기', ...pos, run: () => enterRoom(d.room) };   // 가게는 "대장간 들어가기"처럼 이름이 뜸
  }
  // 지금 할 수 있는 동작 (없으면 null). 안내 문구가 뜰 위치(x,y,z)도 같이 돌려줌
  function currentAction() {
    if (pyr) {
      if (curPyr) {   // 피라미드 안: 입구 앞에서만 "나가기"
        const ex = pyr.layout.exit;
        if (Math.hypot(me.x - ex.x, me.z - ex.z) < ex.reach) return { text: '피라미드 나가기', x: ex.x, y: ex.y + 3.0, z: ex.z, run: () => leavePyramid(true) };
        return null;
      }
      if (curRoom < 0 && !curCave && Math.abs(me.y - T.height(me.x, me.z)) < 6) {   // 땅 위: 횃불 막대기에 미라 머리 올리기
        const tq = pyr.nearestTorch(me.x, me.z);
        if (tq && !tq.filled && pyr.state === 'idle' && invItems.some((i) => i.id === 'mummy_head' && i.n > 0)) {
          return { text: '미라 머리 올리기 (' + pyr.filled() + '/' + pyrSlots + ')', x: tq.x, y: tq.y, z: tq.z, run: () => socket.emit('pyr:insert', { i: tq.i }) };
        }
      }
    }
    if (cave) {
      if (curCave) {   // 동굴 안: 출구 빛기둥 앞에서만 "나가기"
        const ex = cave.layout.exit;
        if (Math.hypot(me.x - ex.x, me.z - ex.z) < ex.reach) return { text: '동굴 나가기', x: ex.x, y: ex.y + 3.0, z: ex.z, run: leaveCave };
        return null;
      }
    }
    if (curRoom >= 0) {
      const ex = roomExit(curRoom);
      if (Math.hypot(me.x - ex.x, me.z - ex.z) < ex.reach) return { text: ex.text, x: ex.x, y: ex.y + 3.0, z: ex.z, run: leaveRoom };
      const rm = ROOMS[curRoom];
      if (rm.type === 'SMITH') {   // 대장간 안: 제작대 가까이에서 "무기 제작"
        const tb = rm.items.find((it) => it.k === 'forgeTable');
        const ib = rm.items.find((it) => it.k === 'itemTable');
        const near = (o) => (o ? Math.hypot(me.x - (rm.x + o.x), me.z - (rm.z + o.z)) : Infinity);
        if (ib && near(ib) < 3.0 && near(ib) < near(tb)) return { text: '아이템 제작', x: rm.x + ib.x, y: ex.y + 2.1, z: rm.z + ib.z, run: openItemCraft };
        if (tb && Math.hypot(me.x - (rm.x + tb.x), me.z - (rm.z + tb.z)) < 3.0) return { text: '무기 제작', x: rm.x + tb.x, y: ex.y + 2.1, z: rm.z + tb.z, run: openCraft };
      }
      const di = nearestDoor(me.x, me.z, me.y);    // 복도 방의 방문들
      return di >= 0 ? doorAction(di) : null;
    }
    { const q = nearestPortal(); if (q) return { text: '포탈 이용하기', x: q.x, y: q.y + 7.5, z: q.z, run: openPortalMenu }; }   // 포탈 가까이: 이동 메뉴
    for (const n of jobNpcs) {   // 광장의 전직 NPC 옆: 대화
      if (Math.hypot(me.x - n.x, me.z - n.z) < JOB_TALK_RANGE && Math.abs(me.y - n.group.position.y) < 3) {
        return { text: JOBS[n.kind].npc + '와(과) 대화', x: n.x, y: n.group.position.y + (n.kind === 'mage' ? 4.0 : 3.4), z: n.z, run: () => openJobTalk(n.kind) };
      }
    }
    if (Math.hypot(me.x - CHIEF.x, me.z - CHIEF.z) < 3.2 && Math.abs(me.y - chief.group.position.y) < 3) {   // 마을 이장 옆: 대화
      return { text: '이장과 대화', x: CHIEF.x, y: chief.group.position.y + 3.4, z: CHIEF.z, run: openChiefTalk };
    }
    const di = nearestDoor(me.x, me.z, me.y);
    if (di >= 0) return doorAction(di);
    const st = stairsInfo();                       // 여관 안 계단: 올라갈 수는 없고, 누르면 복도 방으로 이동
    if (Math.hypot(me.x - st.x, me.z - st.z) < st.reach && Math.abs(me.y - st.y) < 3) {
      return { text: '계단 올라가기', x: st.x, y: st.hy, z: st.z, run: () => enterRoom(CORR_ROOM.id) };
    }
    return null;
  }
  const _hv = new THREE.Vector3();
  function updateDoorHint() {
    if (openedDoor >= 0) {                         // 열어 둔 문에서 멀어지면 닫음
      const d = doorInfo(openedDoor);
      if (Math.hypot(me.x - d.x, me.z - d.z) > 9 || Math.abs(me.y - d.y) > 4) { setDoor(openedDoor, false); openedDoor = -1; }
    }
    hintAct = currentAction();
    if (!hintAct) { doorHint.style.display = 'none'; return; }
    camera.updateMatrixWorld();
    _hv.set(hintAct.x, hintAct.y, hintAct.z).project(camera);   // 문 위치를 화면 좌표로
    if (_hv.z > 1) { doorHint.style.display = 'none'; return; }
    doorHint.style.display = 'block';
    doorHint.style.left = (_hv.x * 0.5 + 0.5) * window.innerWidth + 'px';
    doorHint.style.top = (-_hv.y * 0.5 + 0.5) * window.innerHeight + 'px';
    const txt = (touchMode ? '' : '[E] ') + hintAct.text;
    if (doorHint.textContent !== txt) doorHint.textContent = txt;
  }
  function doDoorAction() { if (dead) return; const a = hintAct || currentAction(); if (a) a.run(); }
  doorHint.addEventListener('click', doDoorAction);
  doorHint.addEventListener('touchstart', (e) => { e.preventDefault(); doDoorAction(); }, { passive: false });

  // ---------- 포탈: 마을의 큰 푸른 포탈 + 지형(정글·화산·설원·사막)마다 하나. 가까이 가서 E → 가고 싶은 곳을 고르면 그 포탈 앞으로 순간이동 ----------
  // 자리는 portals.mjs (서버도 똑같이 계산). 실제 이동은 서버('portal:go' → 'portal:to')가 확인해요.
  let PORTALS = [];   // portals.mjs 를 불러오면 채워져요 (파일이 없어도 게임은 계속 돼요)
  let portalGates = null;   // 지형 포탈 모습 (마을 포탈은 village.js 가 만들어요)
  import('./portals.mjs')
    .then((pm) => {
      PORTALS = pm.computePortals({ T, VILLAGE, LANDMARKS, WATER_LEVEL, coneRatio });
      return import('./colosseum.js').then((C) => { COLM = C; PORTALS.push(C.COL_PORTAL); C.createColosseum(THREE, scene); return import('./portal-gates.js'); }).then((m) => { portalGates = m.createPortalGates(scene, PORTALS); });
    })
    .catch((err) => console.error('포탈 로드 실패 (포탈 없이 계속):', err));
  function nearestPortal() {
    let best = null, bd = 9;
    for (const q of PORTALS) { const d = Math.hypot(me.x - q.x, me.z - q.z); if (d < bd && Math.abs(me.y - q.y) < 8) { bd = d; best = q; } }
    return best;
  }
  function openPortalMenu() {
    const cur = nearestPortal();
    if (!cur) return;
    closeWin();
    if (!portalMenuEl) {
      portalMenuEl = document.createElement('div');
      portalMenuEl.style.cssText = 'position:fixed;left:50%;top:50%;transform:translate(-50%,-50%);z-index:62;min-width:300px;max-width:88vw;padding:18px 22px 16px;border-radius:14px;background:linear-gradient(#2b2338,#1a1424);border:2px solid #8c6bd1;box-shadow:0 8px 40px rgba(0,0,0,.7),0 0 30px rgba(120,90,220,.45);color:#f3ecff;font-family:sans-serif;text-align:center;user-select:none';
      document.body.appendChild(portalMenuEl);
    }
    portalMenuEl.innerHTML = '<div style="font-size:22px;font-weight:700;margin-bottom:4px">✦ 포탈 ✦</div><div style="font-size:14px;color:#c9b8ee;margin-bottom:12px">지금 위치: ' + cur.icon + ' ' + cur.name + ' · 가고 싶은 곳을 고르세요</div>';
    for (const q of PORTALS) {
      if (q.id === cur.id) continue;
      const b = document.createElement('div');
      b.textContent = q.icon + '  ' + q.name + '(으)로 이동';
      b.style.cssText = 'margin:7px 0;padding:11px 14px;border-radius:10px;cursor:pointer;font-size:18px;font-weight:600;background:rgba(255,255,255,.08);border:1px solid #' + q.color.toString(16).padStart(6, '0') + ';transition:background .12s';
      b.onmouseenter = () => { b.style.background = 'rgba(255,255,255,.2)'; }; b.onmouseleave = () => { b.style.background = 'rgba(255,255,255,.08)'; };
      b.onclick = () => { socket.emit('portal:go', { to: q.id }); closeWin(); };
      portalMenuEl.appendChild(b);
    }
    const x = document.createElement('div');
    x.textContent = '닫기'; x.style.cssText = 'margin-top:10px;padding:8px;cursor:pointer;color:#b9a8dd;font-size:15px'; x.onclick = () => closeWin();
    portalMenuEl.appendChild(x);
    portalMenuEl.style.display = 'block';
    if (!uiOpen) {
      uiOpen = true;
      document.body.classList.add('uw-open');
      for (const k in keys) keys[k] = false;
      jumpHeld = false;
      try { if (document.pointerLockElement) document.exitPointerLock(); } catch (err) { /* 무시 */ }
    }
  }
  socket.on('portal:to', (d) => {   // 서버가 이동을 허락함: 도착 자리로 옮겨요
    if (!d || !Number.isFinite(d.x) || !Number.isFinite(d.z)) return;
    me.x = d.x; me.z = d.z; me.y = Number.isFinite(d.y) ? d.y : T.height(d.x, d.z); vy = 0; grounded = true;
    if (Number.isFinite(d.yaw)) { me.yaw = d.yaw; me.ry = d.yaw + Math.PI; }
    toast((d.name || '포탈') + '(으)로 이동했어요');
  });

  const keys = {};
  // ---------- 확대/축소 (마우스 휠, 두 손가락 핀치). 끝까지 확대하면 1인칭 ----------
  function zoomBy(f) {
    if (uiOpen) return;
    if (zoomRaw <= ZOOM_FP) {                 // 1인칭에서 축소하면 3인칭으로 복귀
      if (f > 1.01) zoomRaw = 0.4;
      return;
    }
    zoomRaw = Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, zoomRaw * f));
  }
  window.addEventListener('wheel', (e) => {
    if (uiOpen) return;
    if (e.target !== renderer.domElement && document.pointerLockElement !== renderer.domElement) return;
    e.preventDefault();
    const dy = e.deltaMode === 1 ? e.deltaY * 33 : e.deltaY;
    zoomBy(Math.exp(Math.max(-300, Math.min(300, dy)) * 0.0018));
  }, { passive: false });

  const ARROWS = ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'];
  const GAME_KEYS = ['KeyW', 'KeyA', 'KeyS', 'KeyD', 'KeyF', 'KeyH', 'Space'];

  window.addEventListener('keydown', (e) => {
    if (touchMode) return;

    if (uiOpen) {   // 창이 열려 있으면 게임 조작은 막고 창 조작만 받음
      if (e.code === 'Escape') closeWin();
      e.preventDefault();
      return;
    }

    if (ARROWS.includes(e.code) || e.code === 'Space') e.preventDefault();
    if (e.ctrlKey && GAME_KEYS.includes(e.code)) e.preventDefault();

    keys[e.code] = true;

    if (e.repeat) return;

    if (e.code === 'Space') jumpBuffer = 0.15;
    if (e.code === 'KeyE') {   // 문/집 상호작용이 가능하면 그걸 하고, 아니면 E 칸 스킬
      if (hintAct || currentAction()) doDoorAction();
      else useSkill('E');
    }
    if (e.code === 'KeyQ') useSkill('Q');
    if (e.code === 'Enter' || e.code === 'NumpadEnter') doAttack();   // 일반 공격
    if (e.code === 'KeyR') useSkill('R');
    if (e.code === 'KeyT') useSkill('T');
    if (e.code === 'Digit1') toggleWeapon();
    { const qi = ['Digit2', 'Digit3', 'Digit4'].indexOf(e.code); if (qi >= 0) useQuick(qi); }   // 퀵바 1~3칸
    if (e.code === 'KeyH') toggleHelp();

    if ((e.code === 'ControlLeft' || e.code === 'ControlRight') && RUN_TOGGLE) {
      setRun(!runOn);
    }
    if (e.code === 'ShiftLeft' || e.code === 'ShiftRight') {
      toggleShiftLock();
    }
  });

  window.addEventListener('keyup', (e) => {
    keys[e.code] = false;
  });

  window.addEventListener('blur', () => {
    for (const k in keys) keys[k] = false;
    jumpHeld = false;
  });

  if (!touchMode) {
    renderer.domElement.addEventListener('click', (e) => {
      if (e.pointerType === 'touch') return; // 터치로 누른 건 마우스 잠금을 하지 않음
      renderer.domElement.requestPointerLock();
    });

    // 마우스 왼쪽 = 공격 (마우스 잠금 중일 때만. 처음 클릭은 잠금용이라 공격되지 않음)
    window.addEventListener('mousedown', (e) => {
      if (e.button !== 0 || document.pointerLockElement !== renderer.domElement) return;
      doAttack();
    });

    window.addEventListener('mousemove', (e) => {
      if (document.pointerLockElement !== renderer.domElement) return;

      me.yaw -= e.movementX * 0.003;
      me.pitch = wrapPitch(me.pitch + e.movementY * 0.003);
    });

    // Esc로 마우스 잠금이 풀리면 시프트락도 해제
    document.addEventListener('pointerlockchange', () => {
      if (document.pointerLockElement !== renderer.domElement && shiftLock) {
        shiftLock = false;
        updateModeUI();
      }
    });

    document.addEventListener('pointerlockerror', () => {
      shiftLock = false;
      updateModeUI();
      toast('화면을 한 번 클릭한 뒤 Shift를 눌러 주세요');
    });
  }

  // ---------- 화면 터치/드래그로 시점 회전 (키보드 모드에서도 가능) ----------
  {
    let lookId = null;
    let lx = 0;
    let ly = 0;
    const canvas = renderer.domElement;

    let tapX = 0, tapY = 0, tapT = 0, tapMoved = false;
    canvas.addEventListener('pointerdown', (e) => {
      if (e.pointerType === 'mouse' || lookId !== null) return;
      lookId = e.pointerId;
      lx = e.clientX;
      ly = e.clientY;
      tapX = lx; tapY = ly; tapT = performance.now(); tapMoved = false;
      canvas.setPointerCapture(e.pointerId);
    });
    canvas.addEventListener('pointermove', (e) => {
      if (e.pointerId !== lookId) return;
      if (pinching) { lx = e.clientX; ly = e.clientY; tapMoved = true; return; }
      if (Math.hypot(e.clientX - tapX, e.clientY - tapY) > 12) tapMoved = true;
      me.yaw -= (e.clientX - lx) * 0.005;
      me.pitch = wrapPitch(me.pitch + (e.clientY - ly) * 0.005);
      lx = e.clientX;
      ly = e.clientY;
    });
    const lookEnd = (e) => {
      if (e.pointerId === lookId) lookId = null;
    };
    // 화면을 짧게 톡 터치(드래그/핀치 아님)하면 평타
    canvas.addEventListener('pointerup', (e) => {
      if (e.pointerId === lookId && !tapMoved && !pinching && performance.now() - tapT < 300) doAttack();
    });
    canvas.addEventListener('pointerup', lookEnd);
    canvas.addEventListener('pointercancel', lookEnd);

    // 두 손가락 벌리면 확대, 모으면 축소 (끝까지 확대하면 1인칭)
    let pd = 0;
    const tdist = (e) => Math.hypot(e.targetTouches[0].clientX - e.targetTouches[1].clientX, e.targetTouches[0].clientY - e.targetTouches[1].clientY);
    canvas.addEventListener('touchstart', (e) => {
      if (e.targetTouches.length === 2) { pd = tdist(e); pinching = true; }
    }, { passive: true });
    canvas.addEventListener('touchmove', (e) => {
      if (e.targetTouches.length === 2 && pd > 0) {
        const d = tdist(e);
        if (d > 0) { zoomBy(pd / d); pd = d; }
        e.preventDefault();
      }
    }, { passive: false });
    const pinchEnd = (e) => { if (e.targetTouches.length < 2) { pd = 0; pinching = false; } };
    canvas.addEventListener('touchend', pinchEnd);
    canvas.addEventListener('touchcancel', pinchEnd);
  }

  window.addEventListener('resize', () => {
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(window.innerWidth, window.innerHeight);
  });

  // ---------- 방 창문: 실제 바깥 풍경 (포털) ----------
  // 방은 땅 밑에 있지만 방마다 마을 바깥 둘레에 "유령 위치"가 있다. 방 안에 있을 때 플레이어 카메라를 그 위치로 옮겨 놓은
  // 가짜 카메라로 월드를 한 번 더 그려서(renderTarget) 창 구멍 자리에 화면 좌표 그대로 입힌다 → 창으로 진짜 바깥이 보임.
  const portalRT = new THREE.WebGLRenderTarget(2, 2, { samples: 2 });
  const vcam = new THREE.PerspectiveCamera();
  const _pq = new THREE.Quaternion(), _pv = new THREE.Vector3(), _pUp = new THREE.Vector3(0, 1, 0), _pdb = new THREE.Vector2();
  function updatePortalCamera() {
    const g = roomGhost(curRoom);
    const gs = g.s || 1;   // 여관 2층 방은 가로를 줄여서 매핑 (복도 59칸 → 여관 폭)
    _pv.set((camera.position.x - g.room.x) * gs, camera.position.y - g.room.y, (camera.position.z - g.room.z) * gs);
    _pq.setFromAxisAngle(_pUp, g.rot);
    _pv.applyQuaternion(_pq);
    vcam.copy(camera, false);
    vcam.position.set(g.x + _pv.x, g.y + _pv.y, g.z + _pv.z);
    vcam.quaternion.copy(camera.quaternion).premultiply(_pq);
    vcam.updateMatrixWorld(true);
  }
  function renderPortal() {
    const w = Math.max(2, Math.floor(renderer.domElement.width * 0.7)), h = Math.max(2, Math.floor(renderer.domElement.height * 0.7));
    if (portalRT.width !== w || portalRT.height !== h) portalRT.setSize(w, h);
    renderer.getDrawingBufferSize(_pdb);
    setPortalTexture(portalRT.texture, _pdb.x, _pdb.y);
    setRoomsHidden(true, curRoom);                 // 방 자체는 가짜 시점에 안 나오게 숨김
    const prev = renderer.getRenderTarget();
    renderer.localClippingEnabled = !!roomGhost(curRoom).clip;   // 여관 방: 여관 본체(2층 이상)를 잘라서 벽에 안 가려지게
    renderer.setRenderTarget(portalRT);
    renderer.render(scene, vcam);
    renderer.setRenderTarget(prev);
    renderer.localClippingEnabled = false;
    setRoomsHidden(false, curRoom);
  }

  // ---------- 키보드 모드 전용 UI: 조작 안내, 달리기/시점고정 표시 ----------
  if (!touchMode) {
    const hintbar = document.createElement('div');
    hintbar.className = 'hintbar';
    hintbar.textContent =
      'WASD 이동 · Space 점프 · Ctrl 달리기 · Shift 시점고정 · 1 칼 · Enter/클릭 공격 · Q 대쉬 · E 문 · H 조작법';
    document.body.appendChild(hintbar);

    const chips = document.createElement('div');
    chips.className = 'chips';
    runChip = document.createElement('div');
    runChip.className = 'chip';
    runChip.textContent = '🏃 달리기';
    lockChip = document.createElement('div');
    lockChip.className = 'chip';
    lockChip.textContent = '🔒 시점고정';
    chips.append(runChip, lockChip);
    document.body.appendChild(chips);

    toast('화면을 클릭하면 마우스로 시점을 돌릴 수 있어요 (방향키, 터치도 가능)');
  }

  // ---------- 터치 모드 전용 UI: 조이스틱, 버튼 ----------
  const joy = { x: 0, y: 0 };

  if (touchMode) {
    // 조이스틱
    const base = document.createElement('div');
    base.className = 'joy-base';
    const knob = document.createElement('div');
    knob.className = 'joy-knob';
    base.appendChild(knob);
    document.body.appendChild(base);

    const JOY_R = 44;
    let joyId = null;

    const joyMove = (e) => {
      const rect = base.getBoundingClientRect();
      const cx = rect.left + rect.width / 2;
      const cy = rect.top + rect.height / 2;
      let dx = e.clientX - cx;
      let dy = e.clientY - cy;
      const R = JOY_R * uiScale;
      const d = Math.hypot(dx, dy);
      const k = d > R ? R / d : 1;
      dx *= k;
      dy *= k;
      knob.style.transform = `translate(${dx / uiScale}px, ${dy / uiScale}px)`;
      joy.x = dx / R;
      joy.y = -dy / R;
    };

    const joyEnd = (e) => {
      if (e.pointerId !== joyId) return;
      joyId = null;
      joy.x = 0;
      joy.y = 0;
      knob.style.transform = 'translate(0, 0)';
    };

    base.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      joyId = e.pointerId;
      base.setPointerCapture(e.pointerId);
      joyMove(e);
    });
    base.addEventListener('pointermove', (e) => {
      if (e.pointerId === joyId) joyMove(e);
    });
    base.addEventListener('pointerup', joyEnd);
    base.addEventListener('pointercancel', joyEnd);

    // 버튼 (오른쪽 아래 묶음)
    const tgroup = document.createElement('div');
    tgroup.className = 'tgroup';
    document.body.appendChild(tgroup);

    const makeBtn = (cls, icon, label, onDown, onUp) => {
      const b = document.createElement('div');
      b.className = 'tbtn ' + cls;
      b.innerHTML = '<span>' + icon + '</span>' + (label || '');
      b.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        b.classList.add('press');
        if (onDown) onDown();
      });
      const up = () => {
        b.classList.remove('press');
        if (onUp) onUp();
      };
      b.addEventListener('pointerup', up);
      b.addEventListener('pointercancel', up);
      b.addEventListener('pointerleave', up);
      tgroup.appendChild(b);
      return b;
    };

    const jumpBtn = makeBtn('jump', '', '',
      () => { jumpHeld = true; jumpBuffer = 0.15; },
      () => { jumpHeld = false; });
    jumpBtn.insertAdjacentHTML('beforeend', '<i class="lbl">점프</i>');
    const atkBtn = makeBtn('atk', '', '', () => { if (isWeaponEquipped(myRig)) doAttack(); else toggleWeapon(); });
    atkBtn.insertAdjacentHTML('beforeend', '<i class="lbl">공격</i>');
    runBtn = makeBtn('run', '', '', () => setRun(!runOn));
    runBtn.insertAdjacentHTML('beforeend', '<i class="lbl">달리기</i>');
    lockBtn = makeBtn('lock', '', '', () => toggleShiftLock());
    lockBtn.insertAdjacentHTML('beforeend', '<i class="lbl">쉬프트락</i>');

    toast('왼쪽 조이스틱으로 이동, 화면을 드래그하면 시점이 돌아가요');
  }

  updateModeUI();

  // ---------- 하단 중앙 UI (레벨, HP/MP, 메뉴 버튼) ----------
  // 지금은 모양만 있는 임시 값이에요. 나중에 실제 값으로 바꾸면 돼요.
  const expNeed = (lv) => { lv = Math.max(1, lv); return (10 + 5 * lv) * (10 + lv); };   // 레벨별 필요 경험치 (임시 공식: 레벨 1 = 1000. 나중에 원하는 공식으로 바꾸세요)
  const PLAYER = { level: Number.isFinite(initLevel) && initLevel >= 1 ? Math.floor(initLevel) : 1, hp: 100, hpMax: 100, mp: 50, mpMax: 50, exp: Number.isFinite(initExp) && initExp >= 0 ? Math.floor(initExp) : 0, expMax: 1000, gold: Number.isFinite(initGold) && initGold >= 0 ? Math.floor(initGold) : 0 };
  PLAYER.expMax = Number.isFinite(initExpMax) && initExpMax > 0 ? Math.floor(initExpMax) : expNeed(PLAYER.level);
  PLAYER.stats = { str: 0, dex: 0, con: 0, int: 0, luk: 0, agi: 0 };   // 찍은 스탯 (서버가 'stats' 로 알려줘요)
  PLAYER.statPts = 0;                                                  // 남은 스탯 포인트
  PLAYER.st = { dmg: 0, crit: 0, critDmg: 1.5, drop: 0, aspd: 0, move: 0 };   // 스탯으로 정해진 능력치

  const fmt = (n) => {
    if (n >= 1e9) return (n / 1e9).toFixed(2).replace(/\.?0+$/, '') + 'B';
    if (n >= 1e6) return (n / 1e6).toFixed(1).replace(/\.?0+$/, '') + 'M';
    if (n >= 1e4) return (n / 1e3).toFixed(1).replace(/\.?0+$/, '') + 'K';
    return String(n);
  };
  const pct = (a, b) => Math.max(0, Math.min(100, (a / b) * 100));

  const bottomWrap = document.createElement('div');
  bottomWrap.className = 'bottom-wrap';

  // 키보드 모드의 조작 안내와 달리기/시점고정 표시를 패널 위로 옮김
  for (const sel of ['.hintbar', '.chips']) {
    const el = document.querySelector(sel);
    if (el) bottomWrap.appendChild(el);
  }

  const hpmp = (cls, icon, cur, max) =>
    '<div class="hpmp ' + cls + '">' +
      '<div class="hpmp-ic"><img src="' + icon + '" alt="" draggable="false"></div>' +
      '<div class="hpmp-bar"><div class="hpmp-in">' +
        '<i style="width:' + pct(cur, max) + '%"></i>' +
        '<span>' + fmt(cur) + ' / ' + fmt(max) + '</span>' +
      '</div></div>' +
    '</div>';

  const bui = document.createElement('div');
  bui.className = 'bui';
  bui.innerHTML =
    '<div class="lvnum rollbox"><span>Lv.' + PLAYER.level + '</span></div>' +
    '<div class="xpbar">' +
      '<img class="xp-frame" src="/ui/exp_bar.png" alt="" draggable="false">' +
      '<div class="xp-lvtxt rollbox"><span>Lv. ' + PLAYER.level + '</span></div>' +
      '<div class="xp-gauge"><i style="width:' + pct(PLAYER.exp, PLAYER.expMax) + '%"></i></div>' +
      '<span class="xp-num">' + fmt(PLAYER.exp) + ' / ' + fmt(PLAYER.expMax) + '</span>' +
    '</div>' +
    hpmp('hp', '/ui/icon_heart.png', PLAYER.hp, PLAYER.hpMax) +
    hpmp('mp', '/ui/icon_drop.png', PLAYER.mp, PLAYER.mpMax) +
    '<div class="bui-menu"></div>';
  const MENUS = [
    ['/ui/icon_bag.png', '인벤토리'],
    ['/ui/icon_gear.png', '장비'],
    ['/ui/skill_btn.png', '스킬'],
    ['/ui/icon_trait.png', '특성'],
    ['/ui/status_frame.png', '상태창'],
    ['/ui/icon_quest.png', '퀘스트'],
    ['/ui/icon_trade.png', '거래'],
  ];
  const menuSlots = [];
  const menuEl = bui.querySelector('.bui-menu');

  MENUS.forEach(([icon, name], i) => {
    const b = document.createElement('div');
    b.className = 'mbtn';
    const img = document.createElement('img');
    img.src = icon;
    img.alt = '';
    img.draggable = false;
    const label = document.createElement('b');
    label.textContent = name;
    b.append(img, label);
    b.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      menuPress(i);
    });
    menuEl.appendChild(b);
    menuSlots.push(b);
  });

  bottomWrap.appendChild(bui);
  document.body.appendChild(bottomWrap);

  function menuPress(i) {
    const b = menuSlots[i];
    if (!b) return;
    b.classList.add('flash');
    setTimeout(() => b.classList.remove('flash'), 150);
    if (i === WIN_TABS.length) { toggleStatus(); return; }   // 5번째 = 상태창(두루마리)
    if (i === WIN_TABS.length + 1) { toggleQuest(); return; }   // 6번째 = 퀘스트
    if (i === WIN_TABS.length + 2) { toggleTrade(); return; }   // 7번째 = 거래 (주변 플레이어 목록)
    toggleWin(i);
  }

  // ---------- 전체 화면 창: 인벤토리 · 장비 · 스킬 · 특성 (열면 UI만 보임) ----------
  const WIN_TABS = [
    ['/ui/icon_bag.png', '인벤토리'],
    ['/ui/icon_gear.png', '장비'],
    ['/ui/skill_btn.png', '스킬'],
    ['/ui/icon_trait.png', '특성'],
  ];
  const winStyle = document.createElement('style');
  winStyle.textContent = `
.uiwin{position:fixed;inset:0;z-index:60;display:none;background:rgba(0,0,0,.14);font-family:'Galmuri11','Galmuri9','Malgun Gothic',sans-serif;color:#2a1a0c;user-select:none;-webkit-user-select:none;overflow:hidden}
body.uw-open .bottom-wrap,body.uw-open .rt-stack,body.uw-open .joy-base,body.uw-open .tgroup,body.uw-open .tbtn.dash,body.uw-open .skillbar,body.uw-open .rpg-compass,body.uw-open #hud,body.uw-open .cross{display:none!important}
.uwb-stage{position:absolute;left:50%;top:50%;width:1536px;height:1024px;margin:-512px 0 0 -768px;transform-origin:50% 50%;background:#3a2a1c url(/ui/book_bg.png) 0 0/100% 100% no-repeat;box-shadow:0 10px 40px rgba(0,0,0,.6)}
.uwb-tab{position:absolute;box-sizing:border-box;display:flex;align-items:center;justify-content:center;gap:14px;cursor:pointer;font-size:32px;font-weight:700;color:#2e1d0e;text-shadow:0 1px 0 rgba(255,235,190,.35);padding-bottom:6px}
.uwb-tab img{width:54px;height:54px;object-fit:contain;pointer-events:none;filter:sepia(.6) brightness(.55)}
.uwb-tab.on{background:url(/ui/tab_on.png) 0 0/100% 100% no-repeat;color:#f1dfb6;text-shadow:0 2px 0 #000}
.uwb-tab.on img{filter:none}
.uwb-h{position:absolute;display:flex;align-items:center;gap:10px;height:48px;font-size:36px;font-weight:700;color:#2a1a0c;text-shadow:0 1px 0 rgba(255,235,190,.4)}
.uwb-h i{font-style:normal;font-size:30px;color:#6b4a2a}
.uw-slot{box-sizing:border-box;background:#2b1f14 url(/ui/slot_empty.png) 0 0/100% 100% no-repeat;cursor:pointer}
.uw-slot.sel{filter:drop-shadow(0 0 6px #ffd77a) brightness(1.3)}
.uwb-grid{position:absolute;display:grid;gap:4px}
.uwb-eq{position:absolute}
.uwb-lb{position:absolute;width:160px;margin-left:-80px;text-align:center;font-size:24px;font-weight:700;color:#2a1a0c}
.uwb-detail{position:absolute;left:840px;top:255px;width:560px;height:555px;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:12px;text-align:center;font-size:30px;line-height:1.9;color:#5a4328}
.uwb-orn{font-size:34px;color:rgba(90,60,28,.5);line-height:1}
.uwb-x{position:absolute;left:1380px;top:146px;width:52px;height:48px;font-size:40px;line-height:48px;text-align:center;cursor:pointer;color:#3a2814}
.uwb-x:hover{color:#000}
.uw-node{fill:#2b1f14;stroke:#7a5d34;stroke-width:5;cursor:pointer}
.uw-node.sel{stroke:#ffd77a}
.uw-slot{position:relative}
.uw-slot .ic{position:absolute;inset:0;display:flex;flex-direction:column;align-items:center;justify-content:center;font-size:54px;line-height:1;pointer-events:none}
.uw-slot .ic small{font-size:19px;margin-top:2px;font-weight:700;color:#f1dfb6;text-shadow:0 1px 0 #000,0 0 3px #000}
.uw-slot .cnt{position:absolute;right:7px;bottom:3px;font-size:28px;font-weight:700;color:#fff;text-shadow:-1px 0 #000,1px 0 #000,0 -1px #000,0 1px #000;pointer-events:none}
.uwb-dt{font-size:50px;font-weight:800;color:#2a1a0c;line-height:1.3}
.uwb-dsc{font-size:26px;line-height:1.45;color:#4a3720}
.uwb-dsc b{color:#8a2a14}
.uwb-btn{display:inline-block;margin-top:6px;padding:10px 44px;font-size:36px;font-weight:700;color:#f1dfb6;background:#5a3b1c;border:3px solid #2a1a0c;border-radius:6px;cursor:pointer;box-shadow:0 3px 0 #2a1a0c}
.uwb-btn:hover{filter:brightness(1.2)}
.uwb-btn.off{background:#7a7468;color:#c8c0b0;cursor:default;box-shadow:none}
.uwb-grid.dense .uw-slot .ic img{width:42px!important;height:42px!important}
.uwb-grid.dense .uw-slot .ic span{font-size:36px!important}
.uwb-grid.dense .uw-slot .ic small{font-size:13px;margin-top:0;max-width:96%;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.uwb-grid.dense .uw-slot .cnt{font-size:20px;right:5px;bottom:2px}
`;
  document.head.appendChild(winStyle);
  const winEl = document.createElement('div');
  winEl.className = 'uiwin';
  document.body.appendChild(winEl);
  let winIdx = 0;

  const at = (x, y, w, h) => 'left:' + x + 'px;top:' + y + 'px;width:' + w + 'px;height:' + h + 'px';
  const wHead = (x, y, t) => '<div class="uwb-h" style="left:' + x + 'px;top:' + y + 'px"><i>◈</i>' + t + '</div>';
  const wDetail = (txt) => '<div class="uwb-detail"><div class="uwb-orn">❖</div><div class="uw-dtxt">' + txt + '</div><div class="uwb-orn">❖</div></div>';
  // ----- 인벤토리 · 스킬 데이터 (서버가 보내줌: 'inv' / 'skills') -----
  let invItems = [];            // [{ id, n }]
  let learnedSk = [];           // 배운 스킬 id
  let slotSkills = { E: null, R: null, T: null };   // E·R·T 칸에 장착한 스킬 (서버가 정함)
  let gearEq = { armor: null, pants: null, weapon: null, head: null };   // 입고 있는 장비 (서버가 정함)
  const winSel = { inv: -1, sk: null };   // 창에서 선택한 칸 (다시 그려도 유지)
  let invSub = 'loot';                    // 인벤토리 안의 분류: 'loot'(전리품) | 'use'(아이템)
  let quickSlots = [null, null, null];    // 퀵바에 장착한 아이템 id (서버가 정함)
  let healReadyAt = 0;
  const countOf = (id) => invItems.reduce((s, i) => (i.id === id ? s + i.n : s), 0);
  const isUse = (it) => { const d = it && ITEMS[it.id]; return !!d && d.kind === 'use'; };
  function renderQuick() {
    let h = '';
    for (let i = 0; i < QUICK_SLOTS; i++) {
      const id = quickSlots[i], d = id && ITEMS[id], n = d ? countOf(id) : 0;
      h += '<div class="qslot' + (d && !n ? ' zero' : '') + '" data-q="' + i + '"' + (d ? ' title="' + d.name + '"' : '') + '>' +
        (d ? '<img src="' + d.img.replace(/"/g, '&quot;') + '" alt=""><span class="c">' + n + '</span>' : '<span class="p">+</span>') +
        (touchMode ? '' : '<span class="k">' + (i + 2) + '</span>') + '</div>';
    }
    quickEl.innerHTML = h;
  }
  function useQuick(i) {
    const id = quickSlots[i];
    if (!id) { openItemTab(); return; }   // 빈 칸을 누르면 아이템 창을 열어요
    if (!countOf(id)) { toast(ITEMS[id].name + '이(가) 없어요'); return; }
    useItem(id);
  }
  function useItem(id) {
    if (performance.now() < healReadyAt) return;
    socket.emit('item:use', { id });
  }
  function openItemTab() { invSub = 'use'; winSel.inv = -1; openWin(0); }
  quickEl.addEventListener('pointerdown', (e) => {
    e.preventDefault(); e.stopPropagation();
    const s = e.target instanceof Element && e.target.closest('[data-q]');
    if (s && !uiOpen) useQuick(Number(s.getAttribute('data-q')));
  });
  const SK_ICON = { sweep: '🌀', slam: '💥', radiance: '✨', smash: '⚔️', final_slash: '☄️', meteor: '🌠', phantom: '🗡️', fireball: '🔥', rush: '💨', multishot: '🏹', desert_bless: '🌪️', sand_vortex: '🌪', sandstorm: '🏜️' };
  // 아이템 그림: 그림 파일(img)이 있으면 그림, 없으면 이모지
  const iconHtml = (def, px) => def.img
    ? '<img src="' + def.img + '" alt="" draggable="false" style="width:' + px + 'px;height:' + px + 'px;object-fit:contain;pointer-events:none">'
    : '<span style="font-size:' + Math.round(px * 0.85) + 'px;line-height:1">' + def.icon + '</span>';
  const isGear = (it) => { const d = it && ITEMS[it.id]; return !!d && d.kind === 'gear'; };
  // 장비 아이템은 인벤토리에 섞이지 않고 '장비' 탭의 보관 목록으로 바로 들어와요 (인벤토리 탭에는 장비를 뺀 아이템만)
  const tabList = () => invItems.map((it, i) => ({ it, i })).filter((e) => (winIdx === 1 ? isGear(e.it) : !isGear(e.it) && isUse(e.it) === (invSub === 'use')));
  const itemSlot = (e) => {
    const it = e && e.it, def = it && ITEMS[it.id];
    return '<div class="uw-slot' + (e && winSel.inv === e.i ? ' sel' : '') + '"' + (e ? ' data-inv="' + e.i + '"' : '') + '>' +
      (def ? '<div class="ic">' + iconHtml(def, 80) + '<small>' + (def.label || '아이템') + '</small></div>' + (it.n > 1 ? '<span class="cnt">' + it.n + '</span>' : '') : '') + '</div>';
  };
  const subBtn = (id, label, x) => '<div class="uwb-btn' + (invSub === id ? '' : ' off') + '" data-sub="' + id + '" style="position:absolute;left:' + x + 'px;top:152px;margin:0;padding:6px 22px;font-size:28px;cursor:pointer">' + label + '</div>';
  const wInv = () => { const list = tabList(), rows = Math.max(7, Math.ceil(list.length / 8)); return wHead(138, 158, winIdx === 1 ? '보관 장비' : '인벤토리') + (winIdx === 0 ? subBtn('loot', '전리품', 410) + subBtn('use', '🩹 아이템', 560) : '') +   // 인벤토리는 무제한: 30칸이 넘으면 줄이 늘어나고 위아래로 스크롤돼요
    '<div class="uwb-grid dense" style="' + at(147, 249, 581, 551) + ';grid-template-columns:repeat(8,1fr);grid-template-rows:repeat(' + rows + ',70px);overflow-y:auto;overflow-x:hidden;align-content:start;scrollbar-width:thin;scrollbar-color:#8a6a3a transparent">' + Array.from({ length: rows * 8 }, (_, k) => itemSlot(list[k])).join('') + '</div>' +
    '<img src="/ui/icon_bag.png" alt="" style="position:absolute;left:153px;top:831px;width:40px;height:40px;object-fit:contain;filter:sepia(.7) brightness(.45)">' +
    '<div style="position:absolute;left:205px;top:832px;font-size:30px;font-weight:700">' + invItems.length + ' / ∞</div>'; };
  const invDetail = () => {
    if (winSel.inv < 0) return '아이템을 선택하면<br>상세 정보가 표시됩니다.';
    const it = invItems[winSel.inv], def = it && ITEMS[it.id];
    if (!def) return '비어 있는 칸이에요';
    if (isGear(it) !== (winIdx === 1) || (winIdx === 0 && isUse(it) !== (invSub === 'use'))) return '아이템을 선택하면<br>상세 정보가 표시됩니다.';
    let btn = '';
    if (def.kind === 'skillbook') btn = learnedSk.includes(def.skill)
      ? '<div class="uwb-btn off">이미 배운 스킬</div>'
      : '<div class="uwb-btn" data-act="learn" data-id="' + it.id + '">배우기</div>';
    if (def.kind === 'use') btn = '<div class="uwb-dsc" style="color:#2a6a2a;font-size:22px">퀵바에 장착할 칸을 고르세요</div><div style="display:flex;gap:10px;justify-content:center">' +
      [0, 1, 2].map((i) => '<div class="uwb-btn' + (quickSlots[i] === it.id ? ' off' : '') + '" data-act="quick" data-id="' + it.id + '" data-slot="' + i + '" style="padding:8px 24px;font-size:30px">' + (i + 1) + '칸</div>').join('') +
      '</div><div class="uwb-btn" data-act="use" data-id="' + it.id + '" style="padding:8px 34px;font-size:30px">사용하기</div>';
    if (def.kind === 'gear') {
      const worn = gearEq[def.slot] ? ITEMS[gearEq[def.slot]] : null;
      btn = '<div class="uwb-dsc" style="color:#2a6a2a">' + (def.hp ? '최대 체력 +' + def.hp : (def.note || '')) + '</div>' +
        (worn ? '<div class="uwb-dsc" style="color:#7a5a30;font-size:22px">(지금 입은 ' + worn.name + '과(와) 서로 바뀌어요)</div>' : '') +
        '<div class="uwb-btn" data-act="wear" data-id="' + it.id + '">장착</div>';
    }
    return '<div class="uwb-dt">' + iconHtml(def, 104) + '<br>' + def.name + (it.n > 1 ? ' ×' + it.n : '') + '</div><div class="uwb-dsc">' + def.desc + '</div>' + btn;
  };
  const skillList = () => learnedSk.filter((id) => SKILL_INFO[id] && skillAllowed(myJob, id));   // 배운 스킬 중 내 직업에 맞는 것만
  const wSkillGrid = () => {
    const list = skillList();
    let h = '';
    for (let i = 0; i < 20; i++) {
      const id = list[i], info = id && SKILL_INFO[id];
      h += info
        ? '<div class="uw-slot' + (winSel.sk === id ? ' sel' : '') + '" data-sk="' + id + '"><div class="ic">' + (SK_ICON[id] || '✦') + '<small>' + info.name + '</small></div></div>'
        : '<div class="uw-slot"></div>';
    }
    return '<div class="uwb-grid" style="' + at(153, 298, 568, 452) + ';grid-template-columns:repeat(5,104px);grid-template-rows:repeat(4,104px);gap:12px">' + h + '</div>';
  };
  const skillDetail = () => {
    const info = winSel.sk && SKILL_INFO[winSel.sk];
    if (!info) return '스킬을 선택하면<br>상세 정보가 표시됩니다.';
    const cur = SKILL_SLOT_KEYS.find((k) => slotSkills[k] === winSel.sk);   // 지금 끼워 둔 칸
    let tail = cur ? '<div class="uwb-dsc" style="color:#2a6a2a">장착 중 (' + cur + ' 칸)</div>' : '<div class="uwb-dsc" style="color:#7a5a30">장착하지 않았어요 · 아래에서 칸을 고르세요</div>';
    tail += '<div style="display:flex;gap:10px;justify-content:center;flex-wrap:wrap">' + SKILL_SLOT_KEYS.map((k) => '<div class="uwb-btn' + (cur === k ? ' off' : '') + '" style="min-width:0;padding-left:26px;padding-right:26px" ' + (cur === k ? '' : 'data-act="equip" data-skill="' + winSel.sk + '" data-slot="' + k + '"') + '>' + k + ' 칸</div>').join('') + '</div>';
    if (cur) tail += '<div class="uwb-btn" data-act="unequip" data-slot="' + cur + '">장착 해제</div>';
    return '<div class="uwb-dt">' + (SK_ICON[winSel.sk] || '✦') + ' ' + info.name + '</div><div class="uwb-dsc">' + info.desc + '</div>' + tail;
  };
  const wEquip = () => {
    const sl = (img, x, y, w, h, lx, ly, name, key) => {
      const worn = key && gearEq[key] ? ITEMS[gearEq[key]] : null;
      return '<div class="uw-slot uwb-eq" ' + (worn ? 'data-eq="' + key + '" title="누르면 벗어요" ' : '') + 'style="' + at(x, y, w, h) + ';background-image:url(/ui/' + img + '.png)">' +
        (worn ? '<div class="ic">' + iconHtml(worn, 92) + '<small>' + (worn.hp ? '+' + worn.hp + ' 체력' : worn.name) + '</small></div>' : '') + '</div>' +
      '<div class="uwb-lb" style="left:' + lx + 'px;top:' + ly + 'px">' + name + '</div>';
    };
    return wHead(820, 152, '장비') +
      '<img src="/ui/silhouette.png" alt="" style="position:absolute;left:991px;top:378px;width:211px;height:270px;pointer-events:none">' +
      sl('slot_head', 1043, 252, 112, 107, 1099, 363, '투구', 'head') +
      sl('slot_armor', 858, 426, 118, 118, 917, 548, '갑옷', 'armor') +
      sl('slot_weapon', 1225, 426, 119, 118, 1284, 548, '무기', 'weapon') +
      sl('slot_boots', 1038, 626, 121, 121, 1099, 752, '바지', 'pants') +
      '<div style="position:absolute;left:820px;top:840px;width:560px;text-align:center;font-size:26px;color:#6a4a28">장비 아이템을 누르면 입고, 입은 장비를 누르면 벗어요</div>';
  };
  const wTree = () => {
    const cx = 290, cy = 275, R = 185;
    let svg = '<svg viewBox="0 0 581 551" style="position:absolute;' + at(147, 249, 581, 551) + '"><g stroke="#6b4c2a" stroke-width="4" fill="none" stroke-opacity=".75"><circle cx="' + cx + '" cy="' + cy + '" r="' + R + '"/>';
    const N = [];
    for (let k = 0; k < 10; k++) { const an = -Math.PI / 2 + k * Math.PI / 5; N.push([cx + R * Math.cos(an), cy + R * Math.sin(an)]); }
    for (const [x, y] of N) svg += '<line x1="' + cx + '" y1="' + cy + '" x2="' + x.toFixed(1) + '" y2="' + y.toFixed(1) + '"/>';
    svg += '</g>';
    for (const [x, y] of N) svg += '<circle class="uw-node" cx="' + x.toFixed(1) + '" cy="' + y.toFixed(1) + '" r="26"/>';
    svg += '<circle class="uw-node" cx="' + cx + '" cy="' + cy + '" r="56"/><image href="/ui/icon_trait.png" x="' + (cx - 36) + '" y="' + (cy - 36) + '" width="72" height="72" pointer-events="none"/></svg>';
    return wHead(138, 158, '특성') + svg;
  };

  function winBody(i) {
    if (i === 0) return wInv() + wDetail(invDetail());
    if (i === 1) return wInv() + wEquip();
    if (i === 2) return wHead(138, 158, '스킬') + wSkillGrid() + wDetail(skillDetail());
    return wTree() + wDetail('특성을 선택하면<br>상세 정보가 표시됩니다.');
  }

  const TAB_BOX = [[143, 37, 298, 88], [451, 37, 265, 88], [727, 37, 259, 89], [997, 37, 250, 87]];
  function fitWin() {
    const st = winEl.firstElementChild;
    if (!st) return;
    st.style.transform = 'scale(' + (Math.min(window.innerWidth / 1536, window.innerHeight / 1024) * 0.98) + ')';
  }
  window.addEventListener('resize', fitWin);
  let gridTab = -1;
  function renderWin() {
    let h = '<div class="uwb-stage">';
    WIN_TABS.forEach(([ti, tn], k) => {
      const [x, y, w, hh] = TAB_BOX[k], on = k === winIdx;
      h += '<div class="uwb-tab' + (on ? ' on' : '') + '" data-tab="' + k + '" style="' + at(x, on ? 35 : y, w, on ? 92 : hh) + '"><img src="' + ti + '" alt="">' + tn + '</div>';
    });
    h += winBody(winIdx) + '<div class="uwb-x" data-close="1">✕</div></div>';
    const g0 = winEl.querySelector('.uwb-grid'), keepScroll = g0 && gridTab === winIdx ? g0.scrollTop : 0;   // 칸을 눌러 다시 그려도 스크롤 위치 유지 (탭을 바꾸면 맨 위로)
    gridTab = winIdx;
    winEl.innerHTML = h;
    const g1 = winEl.querySelector('.uwb-grid');
    if (g1) g1.scrollTop = keepScroll;
    fitWin();
  }

  winEl.addEventListener('click', (e) => {
    const t = e.target;
    if (!(t instanceof Element)) return;
    if (t.closest('[data-close]')) { closeWin(); return; }
    const tab = t.closest('[data-tab]');
    if (tab) { winIdx = Number(tab.getAttribute('data-tab')); renderWin(); return; }
    const sub = t.closest('[data-sub]');
    if (sub) { invSub = sub.getAttribute('data-sub'); winSel.inv = -1; renderWin(); return; }
    if (t === winEl) { closeWin(); return; }
    const act = t.closest('[data-act]');   // 배우기 / 장착 / 장착 해제 버튼 (결과는 서버가 인벤토리·스킬 정보로 다시 보내줌)
    if (act) {
      const a = act.getAttribute('data-act');
      if (a === 'learn') socket.emit('learn', { id: act.getAttribute('data-id') });
      else if (a === 'equip') socket.emit('equip', { skill: act.getAttribute('data-skill'), slot: act.getAttribute('data-slot') });
      else if (a === 'unequip') socket.emit('equip', { skill: null, slot: act.getAttribute('data-slot') });
      else if (a === 'wear') socket.emit('wear', { id: act.getAttribute('data-id') });
      else if (a === 'quick') { const i = Number(act.getAttribute('data-slot')), id = act.getAttribute('data-id'); socket.emit('quick:set', { slot: i, id: quickSlots[i] === id ? null : id }); }   // 이미 낀 칸을 다시 누르면 해제
      else if (a === 'use') useItem(act.getAttribute('data-id'));
      return;
    }
    const eqSlot = t.closest('[data-eq]');
    if (eqSlot) { socket.emit('unwear', { slot: eqSlot.getAttribute('data-eq') }); return; }
    const iv = t.closest('[data-inv]');
    if (iv) {
      winSel.inv = Number(iv.getAttribute('data-inv'));
      const picked = invItems[winSel.inv], pdef = picked && ITEMS[picked.id];
      if (winIdx === 1 && pdef && pdef.kind === 'gear') { socket.emit('wear', { id: picked.id }); return; }   // 장비 탭에서는 장비를 누르면 바로 입음
      renderWin(); return;
    }
    const sk = t.closest('[data-sk]');
    if (sk) { winSel.sk = sk.getAttribute('data-sk'); renderWin(); return; }
    const sl = t.closest('.uw-slot, .uw-node');
    if (sl) {
      winEl.querySelectorAll('.sel').forEach((n) => n.classList.remove('sel'));
      sl.classList.add('sel');
      const d = winEl.querySelector('.uw-dtxt');
      if (d) d.textContent = '비어 있는 칸이에요';
    }
  });

  function openWin(i) {
    closeChiefTalk();
    closeCraft();
    closeTrade();
    closeQuest();
    scrEl.classList.remove('open', 'show');   // 상태창 두루마리가 열려 있으면 바로 닫음
    winIdx = i;
    renderWin();
    winEl.style.display = 'flex';
    if (!uiOpen) {
      uiOpen = true;
      document.body.classList.add('uw-open');
      for (const k in keys) keys[k] = false;
      jumpHeld = false;
      try { if (document.pointerLockElement) document.exitPointerLock(); } catch (err) { /* 무시 */ }
    }
  }
  function closeWin() {
    closeTradeWin(true);   // 거래 창이 열려 있으면 거래 취소
    closeStatus();
    closeChiefTalk();
    closeCraft();
    closeTrade();
    closeQuest();
    if (portalMenuEl) portalMenuEl.style.display = 'none';
    uiOpen = false;
    document.body.classList.remove('uw-open');
    winEl.style.display = 'none';
  }
  function toggleWin(i) {
    if (uiOpen && winIdx === i) closeWin();
    else openWin(i);
  }


  // ---------- 상태창: 두루마리가 위아래로 펼쳐지며 내 정보가 나옴 (기능 없이 모양만) ----------
  const scrStyle = document.createElement('style');
  scrStyle.textContent = `
.scr{position:fixed;inset:0;z-index:60;display:none;align-items:center;justify-content:center;background:rgba(0,0,0,0);transition:background .4s;font-family:'Galmuri11','Galmuri9','Malgun Gothic',sans-serif;user-select:none;-webkit-user-select:none}
.scr.show{display:flex}
.scr.open{background:rgba(0,0,0,.6)}
.scr-wrap{--rh:clamp(34px,8vh,64px);--ph:min(80vh,680px);position:relative;display:flex;flex-direction:column;align-items:center;width:min(98vw,1040px);filter:drop-shadow(0 10px 24px rgba(0,0,0,.75))}
.scr-r{position:relative;z-index:2;flex:none;display:flex;width:100%;height:var(--rh)}
.scr-r i{display:block;height:100%;background-repeat:no-repeat;background-size:100% 100%}
.scr-r .bd{flex:1 1 0;min-width:0}
.scr-r.top .cl{flex:none;width:calc(var(--rh)*.893);background-image:url(/ui/scr_cap_l.png)}
.scr-r.top .cr{flex:none;width:calc(var(--rh)*.917);background-image:url(/ui/scr_cap_r.png)}
.scr-r.top .bl{background-image:url(/ui/scr_top_bl.png)}
.scr-r.top .br{background-image:url(/ui/scr_top_br.png)}
.scr-r.top .st{flex:none;width:calc(var(--rh)*.69);background-image:url(/ui/scr_top_strap.png)}
.scr-r.bot .cl{flex:none;width:calc(var(--rh)*.893);background-image:url(/ui/scr_cap_l_b.png)}
.scr-r.bot .cr{flex:none;width:calc(var(--rh)*.917);background-image:url(/ui/scr_cap_r_b.png)}
.scr-r.bot .bd{background-image:url(/ui/scr_bot_body.png)}
.scr-paper{position:relative;z-index:1;flex:none;width:calc(100% - var(--rh)*1.75);margin:calc(var(--rh)*-.1) 0;height:0;overflow:hidden;transition:height .6s cubic-bezier(.22,.8,.25,1);background:url(/ui/scr_paper.png) 0 0/100% 100% no-repeat}
.scr.open .scr-paper{height:var(--ph)}   /* 종이를 조금 키워서 위아래 여백을 확보 */
.scr-in{position:absolute;inset:0;display:flex;gap:14px;padding:calc(var(--ph) * .15) 46px calc(var(--rh) * .45 + 12px) 42px;   /* 종이 윗부분은 찢긴 투명 가장자리+그림자라서(높이의 약 15%) 그 아래부터 내용이 시작해요 */
  box-sizing:border-box;color:#33200d;text-shadow:0 1px 0 rgba(255,235,190,.35);opacity:0;transition:opacity .35s .3s}
.scr.open .scr-in{opacity:1}
.scr-col{flex:1 1 0;min-width:0;overflow-y:auto;touch-action:pan-y;overscroll-behavior:contain;padding:0 7px 22px 0;-webkit-mask-image:linear-gradient(#000 calc(100% - 26px),transparent);mask-image:linear-gradient(#000 calc(100% - 26px),transparent)}   /* 아래쪽이 흐려지고 얇은 스크롤바가 보여서, 잘린 게 아니라 스크롤하면 더 있다는 걸 알 수 있어요 */
.scr-x{position:absolute;top:calc(var(--ph) * .1);right:40px;width:24px;height:24px;display:flex;align-items:center;justify-content:center;box-sizing:border-box;border-radius:50%;border:1.5px solid #8a6a3a;background:#3d2810;font-size:13px;line-height:1;cursor:pointer;color:#ecd49a;z-index:4;padding:0;box-shadow:0 1px 3px rgba(0,0,0,.5)}
.scr-col,.scr-in{scrollbar-width:thin;scrollbar-color:#6b4c2a rgba(70,42,18,.15)}
.scr-col::-webkit-scrollbar,.scr-in::-webkit-scrollbar{width:6px;height:6px}
.scr-col::-webkit-scrollbar-thumb,.scr-in::-webkit-scrollbar-thumb{background:#6b4c2a;border-radius:3px}
.scr-col::-webkit-scrollbar-track,.scr-in::-webkit-scrollbar-track{background:rgba(70,42,18,.15);border-radius:3px}
.scr-card{border:1.5px solid rgba(70,42,18,.55);border-radius:3px;background:rgba(80,50,20,.1);box-shadow:inset 0 0 0 1px rgba(255,235,190,.25);padding:10px 12px;margin-bottom:10px}
.scr-h{display:flex;align-items:center;gap:8px;margin:0 0 8px;font-size:16px;font-weight:700;color:#3a2410}
.scr-h img{width:18px;height:auto}
.scr-h img.ic{width:24px;height:24px;object-fit:contain}
.scr-h img.sp{filter:sepia(.7) brightness(.5)}
.scr-prof{display:flex;gap:12px;align-items:stretch}
.scr-prof>img{width:84px;height:auto;align-self:flex-start;flex:none;filter:drop-shadow(0 3px 4px rgba(0,0,0,.5))}
.scr-pi{flex:1;min-width:0}
.scr-lvl{font-size:21px;font-weight:700;color:#2a1a0c}
.scr-nick{font-size:16px;font-weight:700;margin-top:1px;word-break:break-all}
.scr-hr{height:2px;margin:6px 0;background:linear-gradient(90deg,rgba(70,42,18,0),rgba(70,42,18,.6),rgba(70,42,18,0))}
.scr-kv{display:flex;justify-content:space-between;font-size:13px;padding:1px 0}
.scr-kv span:first-child{color:#6b4c2a}
.scr-bw{margin-top:6px}
.scr-bt{display:flex;justify-content:space-between;font-size:12px;margin-bottom:2px;color:#4a2f12}
.scr-bar{height:13px;border:1.5px solid #2b1a08;border-radius:2px;background:#2a1c10;overflow:hidden;box-shadow:inset 0 1px 3px rgba(0,0,0,.7)}
.scr-bar i{display:block;height:100%}
.scr-bar.xp i{background:linear-gradient(#f0cf7a,#b8862c)}
.scr-bar.hp i{background:linear-gradient(#e0524a,#8c1f1a)}
.scr-bar.mp i{background:linear-gradient(#5aa0ea,#1f4f95)}
.scr-row{display:flex;align-items:center;gap:8px;padding:4px 2px;border-bottom:1px solid rgba(70,42,18,.28);font-size:14px}
.scr-row:last-child{border-bottom:0}
.scr-row img{width:20px;height:20px;object-fit:contain;filter:sepia(.7) brightness(.5)}
.scr-row b{margin-left:auto;font-size:15px}
.scr-slots{display:flex;gap:7px;flex-wrap:wrap}
.scr-slots i{width:44px;height:50px;box-sizing:border-box;background:#2b1f14 url(/ui/slot_empty.png) 0 0/100% 100% no-repeat}
.scr-note{margin-top:6px;font-size:12px;color:#6b5636}
.scr-pts{display:flex;align-items:center;gap:8px;font-size:14px;font-weight:700}
.scr-pts b{font-size:19px;color:#7a2a14;margin-left:2px}
.scr-btn{margin-left:auto;padding:6px 12px;border:2px solid #3d2810;border-radius:3px;background:linear-gradient(#8a6230,#5e3f1c);color:#ecd49a;font:700 13px 'Galmuri11','Malgun Gothic',sans-serif;opacity:.6;box-shadow:inset 0 1px 0 rgba(255,235,190,.35)}
.scr-st{display:flex;align-items:center;gap:10px;padding:7px 10px;margin-bottom:6px;border:1.5px solid rgba(70,42,18,.5);border-radius:3px;background:rgba(80,50,20,.1);box-shadow:inset 0 0 0 1px rgba(255,235,190,.25)}
.scr-ic{flex:none;width:42px;height:42px;border-radius:50%;display:flex;align-items:center;justify-content:center;font-size:22px;background:radial-gradient(circle at 35% 30%,#4a3622,#1f160c);border:2px solid #8a6a3a;box-shadow:0 1px 3px rgba(0,0,0,.5)}
.scr-ic img{width:24px;height:24px;object-fit:contain}
.scr-sn{flex:1;min-width:0}
.scr-sn b{font-size:16px}
.scr-sn small{margin-left:5px;font-size:12px;color:#5e4828}
.scr-sn div{margin-top:2px;font-size:11.5px;color:#5e4828}
.scr-vl{width:34px;text-align:center;font-size:18px;font-weight:700}
.scr-pm{display:flex;gap:5px}
.scr-pm button{width:30px;height:30px;border:2px solid #3d2810;border-radius:3px;background:linear-gradient(#8a6230,#5e3f1c);color:#ecd49a;font:700 18px/1 sans-serif;opacity:.6;box-shadow:inset 0 1px 0 rgba(255,235,190,.35)}
.scr-pm button:not(:disabled),.scr-btn:not(:disabled){opacity:1;cursor:pointer}
.scr-pm button:not(:disabled):active,.scr-btn:not(:disabled):active{filter:brightness(1.25)}
@media (max-width:620px){
.scr-in{flex-direction:column;overflow-y:auto;touch-action:pan-y;overscroll-behavior:contain;padding-left:30px;padding-right:34px;-webkit-mask-image:linear-gradient(#000 calc(100% - 26px),transparent);mask-image:linear-gradient(#000 calc(100% - 26px),transparent)}
.scr-col{flex:none;overflow:visible;padding:0;-webkit-mask-image:none;mask-image:none}
.scr-wrap{--ph:min(76vh,640px)}
.scr-x{right:30px}
}
@media (max-height:700px){
.scr-card{padding:7px 10px;margin-bottom:7px}
.scr-h{font-size:14px;margin:0 0 5px}
.scr-prof>img{width:68px}
.scr-lvl{font-size:18px}
.scr-nick{font-size:14px}
.scr-kv{font-size:12px}
.scr-row{padding:2px;font-size:12.5px}
.scr-st{padding:4px 8px;margin-bottom:5px}
.scr-sn b{font-size:14px}
.scr-sn div{margin-top:1px;font-size:10.5px}
.scr-vl{font-size:16px}
.scr-pm button{width:26px;height:26px;font-size:16px}
.scr-btn{padding:4px 10px}
.scr-note{margin-top:4px}
}
@supports (height:1dvh){   /* 모바일 주소창 때문에 vh 가 실제 화면보다 커서 위아래가 잘리던 것 방지: 보이는 화면 높이(dvh)에 딱 맞춤 */
.scr-wrap{--rh:clamp(34px,7dvh,64px);--ph:min(680px,calc(100dvh - var(--rh) * 1.8 - 14px))}
}
`;
  document.head.appendChild(scrStyle);
  const scrEl = document.createElement('div');
  scrEl.className = 'scr';
  document.body.appendChild(scrEl);
  let scrHideT = 0, scrOpenT = 0;
  // 스탯: [약어, 이름, 설명(1포인트당), 서버 키]. 실제 수치는 server.js 의 STAT 에 있어요 (바꾸면 여기 설명도 같이)
  const STATS = [
    ['STR', '힘', '공격력 +4%', 'str'],
    ['DEX', '민첩', '이동 속도 +0.2% (만렙 총 495포인트면 +100%)', 'dex'],
    ['CON', '체력', '최대 HP +10', 'con'],
    ['INT', '지능', '최대 MP +6', 'int'],
    ['LUK', '운', '치명타 피해 +1.33%, 아이템 획득 확률 포인트당 약 +0.34% (전부 찍으면 3배: 1% → 3%)', 'luk'],
    ['AGI', '공속/치명', '공격 속도 +0.8% (최대 +50%), 치명타 확률 +0.8% (최대 50%)', 'agi']
  ];
  let statAmt = 1;   // 스탯 +/− 한 번에 올리고 내릴 포인트 (1 이상의 숫자, 또는 'max' = 남은 포인트 전부 / 찍은 만큼 전부)
  const pc = (x, d = 1) => (Math.round(x * 100 * Math.pow(10, d)) / Math.pow(10, d)) + '%';
  const scrSlots = (n) => '<div class="scr-slots">' + '<i></i>'.repeat(n) + '</div>';
  const scrBar = (cls, label, a, b) =>
    '<div class="scr-bw"><div class="scr-bt"><span>' + label + '</span><span>' + fmt(a) + ' / ' + fmt(b) + '</span></div><div class="scr-bar ' + cls + '"><i style="width:' + pct(a, b) + '%"></i></div></div>';
  const scrRow = (icon, name, val) => '<div class="scr-row"><img src="' + icon + '" alt="">' + name + '<b>' + val + '</b></div>';

  function renderScr() {
    const left =
      '<div class="scr-card"><div class="scr-prof"><img src="/ui/status_frame.png" alt="" draggable="false"><div class="scr-pi">' +
      '<div class="scr-lvl">Lv. ' + PLAYER.level + '</div><div class="scr-nick"></div><div class="scr-hr"></div>' +
      '<div class="scr-kv"><span>직업</span><span>' + esc(myJob && JOBS[myJob] ? JOBS[myJob].name : '초보자') + '</span></div><div class="scr-kv"><span>길드</span><span>없음</span></div><div class="scr-hr"></div>' +
      scrBar('xp', '경험치', PLAYER.exp, PLAYER.expMax) + scrBar('hp', 'HP', PLAYER.hp, PLAYER.hpMax) + scrBar('mp', 'MP', PLAYER.mp, PLAYER.mpMax) +
      '</div></div></div>' +
      '<div class="scr-card"><div class="scr-h"><img src="/ui/orn_diamond.png" alt="">기본 정보</div>' +
      scrRow('/ui/icon_heart.png', '체력', fmt(PLAYER.hpMax)) + scrRow('/ui/icon_drop.png', '마나', fmt(PLAYER.mpMax)) +
      scrRow('/ui/slot_weapon.png', '공격력', '+' + pc(PLAYER.st.dmg)) + scrRow('/ui/slot_armor.png', '방어력', '0') +
      scrRow('/ui/icon_gear.png', '치명타 확률', pc(PLAYER.st.crit)) + scrRow('/ui/icon_gear.png', '치명타 피해', pc(PLAYER.st.critDmg, 0)) +
      scrRow('/ui/icon_gear.png', '공격 속도', '+' + pc(PLAYER.st.aspd)) + scrRow('/ui/icon_gear.png', '아이템 획득', '+' + pc(PLAYER.st.drop)) +
      scrRow('/ui/slot_boots.png', '이동 속도', pc(1 + PLAYER.st.move, 0)) +
      '</div>' +
      statCard() +
      '<div class="scr-card"><div class="scr-h"><img class="ic" src="/ui/skill_btn.png" alt="">보유 스킬</div>' + scrSlots(5) + '<div class="scr-note">아직 배운 스킬이 없어요</div></div>' +
      '<div class="scr-card"><div class="scr-h"><img class="ic sp" src="/ui/icon_trait.png" alt="">특성</div>' + scrSlots(5) + '<div class="scr-note">아직 얻은 특성이 없어요</div></div>';
    const right =
      '<div class="scr-card"><div class="scr-h"><img src="/ui/orn_diamond.png" alt="">스탯 포인트</div>' +
      '<div class="scr-pts"><span>사용 가능한 포인트</span><b>' + PLAYER.statPts + '</b><button class="scr-btn" data-streset="1"' + (Object.values(PLAYER.stats).some((v) => v > 0) ? '' : ' disabled') + '>초기화</button></div>' +
      '<div class="scr-pts" style="margin-top:8px;gap:6px;flex-wrap:wrap"><span>한 번에 올릴 포인트</span>' +
      '<input type="number" min="1" data-stin="1" value="' + (statAmt === 'max' ? '' : statAmt) + '" placeholder="' + (statAmt === 'max' ? '최대' : '') + '" style="width:76px;padding:5px 4px;text-align:center;font:inherit;font-weight:700;color:inherit;background:rgba(0,0,0,.28);border:2px solid #9a7a3e;border-radius:4px">' +
      [1, 5, 10, 'max'].map((v) => '<button class="scr-btn" data-stamt="' + v + '"' + (statAmt === v ? ' style="outline:2px solid #ffd96a"' : '') + '>' + (v === 'max' ? '최대' : v) + '</button>').join('') + '</div></div>' +
      STATS.map(([ab, n, d, key]) =>
        '<div class="scr-st">' +
        '<div class="scr-sn"><b>' + ab + '</b><small>(' + n + ')</small><div>' + d + '</div></div>' +
        '<span class="scr-vl">' + PLAYER.stats[key] + (key === 'con' && gearEq.head && ITEMS[gearEq.head] && ITEMS[gearEq.head].con ? '<small style="color:#7dff9a"> +' + ITEMS[gearEq.head].con + '</small>' : '') + '</span><span class="scr-pm">' +
        '<button data-st="' + key + '" data-d="-1"' + (PLAYER.stats[key] > 0 ? '' : ' disabled') + '>−</button>' +
        '<button data-st="' + key + '" data-d="1"' + (PLAYER.statPts > 0 ? '' : ' disabled') + '>+</button></span></div>').join('') +
      '<div class="scr-note">레벨이 오를 때마다 6포인트 · 위에서 정한 만큼 +/− 버튼으로 한 번에 올리고 내려요</div>';
    scrEl.innerHTML =
      '<div class="scr-wrap"><div class="scr-r top"><i class="cl"></i><i class="bd bl"></i><i class="st"></i><i class="bd br"></i><i class="cr"></i></div>' +
      '<div class="scr-paper"><div class="scr-x" data-sclose="1">✕</div>' +
      '<div class="scr-in"><div class="scr-col">' + left + '</div><div class="scr-col">' + right + '</div></div></div>' +
      '<div class="scr-r bot"><i class="cl"></i><i class="bd"></i><i class="cr"></i></div></div>';
    const nk = scrEl.querySelector('.scr-nick');
    if (nk) { nk.textContent = nick; nk.style.color = myRed ? '#ff3b3b' : ''; }
  }

  function statCard() {
    const M = { rabbit: '토끼', goblin: '고블린', slime: '슬라임', golem: '골렘', boss: '오크 대전사', gorilla: '고릴라', rafflesia: '라플레시아', flytrap: '파리지옥', tribem: '부족원', tribe: '부족장', jackal: '자칼', scorpion: '전갈', mummy: '미라', pharaoh: '파라오' };
    const row = (n, v) => scrRow('/ui/orn_diamond.png', n, v), t = tally, k = t.kill || {}, u = t.use || {}, n = (v, max) => Math.min(v || 0, max) + ' / ' + max;
    const card = (title, rows) => '<div class="scr-card"><div class="scr-h">' + title + '</div>' + (rows || '<div class="scr-note">아직 기록이 없어요</div>') + '</div>';
    const pkCard = card('PK 설정', '<button class="scr-btn" data-pk="1" style="width:100%;padding:9px;' + (myPk ? 'background:#a8232b;color:#fff' : '') + '">PK ' + (myPk ? 'ON' : 'OFF') + '</button><div class="scr-note">둘 다 ON 이면 어디서나 전투' + (myRed ? ' · <b style="color:#e33">빨간 닉네임</b>' : '') + '</div>');
    return pkCard + card('플레이어 처치', row('PK 처치', (t.pkKill || 0) + '명') + row('콜로세움 승리', (t.duelWin || 0) + '번')) + card('몬스터 처치', Object.keys(k).map((id) => row(M[id] || id, k[id] + '마리')).join('')) +
      card('스킬 사용', Object.keys(u).map((id) => row(SKILL_INFO[id] ? SKILL_INFO[id].name : id, u[id] + '번')).join('')) +
      (myJob === 'warrior' ? card('강타 각성', row('강타 사용', n(u.smash, 300)) + row('한 번에 1500 피해', t.smashBig ? '달성' : '미달성') + row('강타 처치', n(t.smashKill, 50))) : '') +
      (myJob === 'mage' ? card('파이어볼 각성', row('파이어볼 사용', n(u.fireball, 300)) + row('실명한 적 맞히기', n(t.blindHit, 30)) + row('파이어볼 처치', n(t.fbKill, 50))) : '') +
      (myJob === 'rogue' ? card('돌진 각성', row('돌진 사용', n(u.rush, 300)) + row('돌진 처치', n(t.rushKill, 50)) + row('한 방 처치', n(t.rushOne, 45))) : '') +
      (myJob === 'archer' ? card('다중 발사 각성 (스킬 준비 중)', row('다중 발사 사용', n(u.multishot, 300)) + row('다중 발사 처치', n(t.multishotKill, 50)) + row('한 방 처치', n(t.multishotOne, 45))) : '');
  }

  scrEl.addEventListener('click', (e) => {
    const t = e.target;
    if (!(t instanceof Element)) return;
    if (performance.now() - scrOpenT < 500) return;   // 상태창을 연 그 터치의 click 이 어두운 배경에 떨어져 바로 닫히는 것 방지
    if (t === scrEl || t.closest('[data-sclose]')) { closeWin(); return; }
    const am = t.closest('[data-stamt]');   // 한 번에 올릴 포인트 고르기
    if (am) { statAmt = am.dataset.stamt === 'max' ? 'max' : Number(am.dataset.stamt); renderScr(); return; }
    const sb = t.closest('[data-st]');   // 스탯 + / − (서버가 남은 포인트를 검사해요)
    if (sb && !sb.disabled) {
      const up = Number(sb.dataset.d) > 0, key = sb.dataset.st;
      const n = statAmt === 'max' ? (up ? PLAYER.statPts : PLAYER.stats[key]) : statAmt;
      socket.emit('stat', { k: key, n: (up ? 1 : -1) * Math.max(1, n) });
      return;
    }
    if (t.closest('[data-pk]')) { socket.emit('pk:set', !myPk); return; }
    const rb = t.closest('[data-streset]');
    if (rb && !rb.disabled) socket.emit('stat:reset');
  });

  scrEl.addEventListener('change', (e) => {   // 직접 숫자를 적었을 때
    const t = e.target;
    if (t && t.matches && t.matches('[data-stin]')) { statAmt = Math.max(1, Math.floor(Number(t.value)) || 1); renderScr(); }
  });

  function openStatus() {
    closeTrade();
    closeQuest();
    winEl.style.display = 'none';
    renderScr();
    clearTimeout(scrHideT);
    scrOpenT = performance.now();
    scrEl.classList.add('show');
    void scrEl.offsetWidth;            // 펼쳐지는 애니메이션이 처음부터 재생되도록
    scrEl.classList.add('open');
    if (!uiOpen) {
      uiOpen = true;
      document.body.classList.add('uw-open');
      for (const k in keys) keys[k] = false;
      jumpHeld = false;
      try { if (document.pointerLockElement) document.exitPointerLock(); } catch (err) { /* 무시 */ }
    }
  }
  function closeStatus() {
    if (!scrEl.classList.contains('open')) return;
    scrEl.classList.remove('open');
    clearTimeout(scrHideT);
    scrHideT = setTimeout(() => scrEl.classList.remove('show'), 650);
  }
  function toggleStatus() {
    if (uiOpen && scrEl.classList.contains('open')) closeWin();
    else openStatus();
  }

  // ---------- 거래 창: 주변 플레이어 목록 (이름 + 레벨만 표시, 직업은 표시 안 함) ----------
  const TRADE_RANGE = Infinity;   // 이 거리(m) 안의 플레이어만 목록에 표시. 지금은 접속자 전부 (예: 80 으로 바꾸면 가까운 사람만)
  const tradeStyle = document.createElement('style');
  tradeStyle.textContent = `
.trade{position:fixed;inset:0;z-index:61;display:none;align-items:center;justify-content:center;background:rgba(0,0,0,.55);font-family:'Galmuri11','Galmuri9','Malgun Gothic',sans-serif;color:#e8dcc0;user-select:none;-webkit-user-select:none}
.trade-box{position:relative;display:flex;flex-direction:column;box-sizing:border-box;width:min(94vw,460px);max-height:min(88vh,720px);border:2px solid #4a4030;border-radius:6px;background:linear-gradient(#1c1a18,#121110);box-shadow:0 0 0 2px #070605,inset 0 0 0 1px #5a4a30,0 12px 40px rgba(0,0,0,.8)}
.trade-hd{flex:none;display:flex;align-items:center;gap:12px;padding:12px 14px;border-bottom:1px solid #3a3226;background:linear-gradient(#26221c,#1a1814)}
.trade-hd .ic{flex:none;width:46px;height:46px;border-radius:50%;display:flex;align-items:center;justify-content:center;background:radial-gradient(circle at 35% 30%,#4a3a22,#1f170c);border:2px solid #b8924a}
.trade-hd .ic img{width:28px;height:28px;object-fit:contain}
.trade-hd h2{margin:0;font-size:24px;font-weight:700;color:#f1e6c8;text-shadow:0 2px 0 #000}
.trade-x{margin-left:auto;font-size:24px;line-height:1;padding:6px 8px;cursor:pointer;color:#bba880}
.trade-x:hover{color:#fff}
.trade-sec{flex:none;padding:14px 16px 8px;font-size:19px;font-weight:700;color:#e2c98a;text-shadow:0 1px 0 #000}
.trade-list{flex:1 1 auto;min-height:0;overflow-y:auto;padding:0 12px 14px;touch-action:pan-y;overscroll-behavior:contain;scrollbar-width:thin;scrollbar-color:#5a4a30 transparent}
.trade-row{display:flex;align-items:center;gap:12px;padding:8px 10px;margin-bottom:8px;border:1px solid #3a3226;border-radius:5px;background:linear-gradient(#24211d,#1a1816);box-shadow:inset 0 0 0 1px rgba(255,235,190,.04)}
.trade-pt{position:relative;flex:none;width:58px;height:58px;box-sizing:border-box;border:2px solid #8a6b3a;border-radius:3px;display:flex;align-items:center;justify-content:center;font-size:26px;font-weight:700;color:#fff;text-shadow:0 2px 3px #000;box-shadow:0 0 0 1px #0a0705}
.trade-pt i{position:absolute;right:-5px;bottom:-5px;width:11px;height:11px;border-radius:50%;background:#46d560;border:2px solid #121110;box-shadow:0 0 5px #46d560}
.trade-info{flex:1;min-width:0}
.trade-nm{font-size:18px;font-weight:700;color:#f4ead0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.trade-lv{margin-top:4px;font-size:14px;color:#a89c82}
.trade-btn{flex:none;padding:10px 16px;border:2px solid #9a7a3e;border-radius:4px;background:linear-gradient(#4a3a24,#2e2416);color:#f1dfb6;font:700 16px 'Galmuri11','Malgun Gothic',sans-serif;cursor:pointer;box-shadow:inset 0 1px 0 rgba(255,235,190,.25),0 2px 4px rgba(0,0,0,.5);text-shadow:0 1px 0 #000}
.trade-btn:hover{filter:brightness(1.2)}
.trade-btn:active{transform:translateY(1px)}
.trade-empty{padding:30px 10px;text-align:center;font-size:15px;color:#8f846c;line-height:1.7}
`;
  document.head.appendChild(tradeStyle);
  const tradeEl = document.createElement('div');
  tradeEl.className = 'trade';
  document.body.appendChild(tradeEl);
  let tradeOn = false, tradeTimer = 0, tradeOpenT = 0, tradeKey = '';

  const portraitColor = (name) => {
    let h = 0;
    for (const ch of String(name)) h = (h * 31 + ch.codePointAt(0)) % 360;
    return 'linear-gradient(135deg,hsl(' + h + ',32%,34%),hsl(' + ((h + 40) % 360) + ',36%,16%))';
  };
  const esc = (t) => String(t).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  function tradePlayers() {
    const list = [];
    for (const [pid, r] of remotes) {
      const d = Math.hypot(r.t.x - me.x, r.t.z - me.z);
      if (d <= TRADE_RANGE) list.push({ pid, nick: r.nick || '플레이어', level: r.level || 1, d });
    }
    list.sort((a, b) => a.d - b.d);
    return list;
  }

  function renderTrade(force) {
    const ps = tradePlayers();
    const key = ps.map((p) => p.pid + '|' + p.nick + '|' + p.level).join(',');
    if (!force && key === tradeKey) return;   // 바뀐 게 없으면 다시 그리지 않음 (스크롤·버튼 눌림 유지)
    tradeKey = key;
    const prev = tradeEl.querySelector('.trade-list');
    const scrollTop = prev ? prev.scrollTop : 0;
    const rows = ps.length
      ? ps.map((p) =>
          '<div class="trade-row"><div class="trade-pt" style="background:' + portraitColor(p.nick) + '">' + esc(Array.from(p.nick)[0] || '?') + '<i></i></div>' +
          '<div class="trade-info"><div class="trade-nm">' + esc(p.nick) + '</div><div class="trade-lv">Lv.' + p.level + '</div></div>' +
          '<button class="trade-btn" data-trade="' + esc(p.pid) + '">거래하기</button></div>').join('')
      : '<div class="trade-empty">주변에 거래할 수 있는<br>플레이어가 없어요</div>';
    tradeEl.innerHTML =
      '<div class="trade-box"><div class="trade-hd"><div class="ic"><img src="/ui/icon_trade.png" alt="" draggable="false"></div><h2>거래하기</h2><div class="trade-x" data-tclose="1">✕</div></div>' +
      '<div class="trade-sec">주변 플레이어</div><div class="trade-list">' + rows + '</div></div>';
    const lst = tradeEl.querySelector('.trade-list');
    if (lst) lst.scrollTop = scrollTop;
  }

  tradeEl.addEventListener('click', (e) => {
    const t = e.target;
    if (!(t instanceof Element)) return;
    if (performance.now() - tradeOpenT < 400) return;   // 메뉴를 연 그 터치의 click 이 바로 닫기로 처리되는 것 방지
    if (t === tradeEl || t.closest('[data-tclose]')) { closeWin(); return; }
    const b = t.closest('[data-trade]');
    if (b) {
      socket.emit('trade:request', { to: b.getAttribute('data-trade') });   // 상대 화면 오른쪽 위에 요청이 떠요
      closeWin();
    }
  });

  function openTrade() {
    closeChiefTalk();
    closeCraft();
    closeQuest();
    winEl.style.display = 'none';
    scrEl.classList.remove('open', 'show');
    tradeOn = true;
    tradeOpenT = performance.now();
    renderTrade(true);
    tradeEl.style.display = 'flex';
    clearInterval(tradeTimer);
    tradeTimer = setInterval(() => renderTrade(false), 500);   // 열려 있는 동안 접속·퇴장을 바로 반영
    if (!uiOpen) {
      uiOpen = true;
      document.body.classList.add('uw-open');
      for (const k in keys) keys[k] = false;
      jumpHeld = false;
      try { if (document.pointerLockElement) document.exitPointerLock(); } catch (err) { /* 무시 */ }
    }
  }
  function closeTrade() {
    tradeOn = false;
    clearInterval(tradeTimer);
    tradeEl.style.display = 'none';
  }
  function toggleTrade() {
    if (uiOpen && tradeOn) closeWin();
    else openTrade();
  }

  // ---------- 거래: 요청 알림(오른쪽 위) + 거래 창 ----------
  // 흐름: [거래하기] → 상대 화면 오른쪽 위에 "○○님이 거래를 요청하였습니다." + 수락/거절 → 수락하면 양쪽에 거래 창
  //       → 인벤토리의 전리품·장비·스킬북을 원하는 수만큼 올림 → 둘 다 [거래수락] 누르면 5초 뒤 완료
  // (올린 물건이 바뀌면 양쪽 수락이 풀려요. 실제 아이템 이동은 서버가 해요)
  const twStyle = document.createElement('style');
  twStyle.textContent = `
.tq{position:fixed;top:66px;right:8px;z-index:75;width:min(78vw,270px);box-sizing:border-box;padding:12px 12px 10px;border:2px solid #9a7a3e;border-radius:6px;background:linear-gradient(#26221c,#14120f);box-shadow:0 0 0 2px #070605,0 8px 24px rgba(0,0,0,.7);font-family:'Galmuri11','Malgun Gothic',sans-serif;color:#f1e6c8;display:none;animation:tqIn .25s ease-out}
@keyframes tqIn{from{opacity:0;transform:translateX(30px)}to{opacity:1;transform:none}}
.tq-msg{font-size:15px;line-height:1.5;word-break:keep-all}.tq-msg b{color:#ffd96a}
.tq-btns{display:flex;gap:8px;margin-top:10px}
.tq-btns button{flex:1;padding:9px 0;font:700 16px 'Galmuri11','Malgun Gothic',sans-serif;border-radius:4px;cursor:pointer;color:#fff;border:2px solid}
.tq-ok{border-color:#4f9a52!important;background:linear-gradient(#2f6a33,#1c4220)}
.tq-no{border-color:#9a4a3e!important;background:linear-gradient(#6a2f28,#421c18)}
.tq-btns button:active{transform:translateY(1px)}
.tq-bar{height:3px;margin-top:9px;background:#0007;border-radius:2px;overflow:hidden}.tq-bar i{display:block;height:100%;background:#d9b25c;transform-origin:left;animation:tqBar linear forwards}
@keyframes tqBar{from{transform:scaleX(1)}to{transform:scaleX(0)}}
body.tw-open .toast{z-index:90}
.tw{position:fixed;inset:0;z-index:62;display:none;align-items:center;justify-content:center;background:rgba(0,0,0,.55);font-family:'Galmuri11','Malgun Gothic',sans-serif;color:#f1e6c8}
.tw-box{width:min(98vw,700px);max-height:96vh;overflow:auto;box-sizing:border-box;padding:10px 12px 12px;border:2px solid #9a7a3e;border-radius:6px;background:linear-gradient(#26221c,#14120f);box-shadow:0 0 0 2px #070605,0 10px 30px rgba(0,0,0,.75)}
.tw-hd{display:flex;align-items:center;gap:8px}.tw-hd h2{flex:1;margin:0;font-size:20px;color:#ffd96a}
.tw-x{cursor:pointer;padding:2px 10px;font-size:20px;color:#d9b25c}
.tw-offers{display:flex;gap:8px;margin-top:8px}
.tw-side{flex:1;min-width:0;border:1px solid #6b5630;border-radius:4px;background:#0c0b09;padding:6px}
.tw-side.ok{border-color:#5fbf63;box-shadow:0 0 8px #3f9f4388}
.tw-name{font-size:16px;color:#d9b25c;display:flex;justify-content:space-between;gap:4px}.tw-name em{font-style:normal;color:#7ee081}
.tw-grid{display:flex;flex-wrap:wrap;gap:5px;min-height:76px;margin-top:5px;align-content:flex-start}
.tw-slot{position:relative;width:70px;height:70px;box-sizing:border-box;display:flex;align-items:center;justify-content:center;border:2px solid #4a3d24;border-radius:4px;background:#1b1812;cursor:pointer}
.tw-slot.on{border-color:#5fbf63}.tw-slot.sel{border-color:#ffd96a;box-shadow:0 0 6px #ffd96a99}
.tw-n{position:absolute;right:3px;bottom:0;font-size:17px;font-weight:700;color:#fff;text-shadow:0 0 3px #000,0 0 3px #000}
.tw-count{margin:8px 0 4px;text-align:center;font-size:18px;min-height:20px;color:#ffe9a8}
.tw-tabs{display:flex;gap:4px;margin-top:4px}
.tw-tabs button{flex:1;padding:8px 0;font:700 17px 'Galmuri11','Malgun Gothic',sans-serif;color:#cdbb8b;border:2px solid #4a3d24;border-radius:4px 4px 0 0;background:#1b1812;cursor:pointer}
.tw-tabs button.on{color:#fff;border-color:#9a7a3e;background:#3a2e1a}
.tw-inv{display:flex;flex-wrap:wrap;gap:5px;align-content:flex-start;height:190px;overflow-y:auto;padding:6px;border:1px solid #6b5630;background:#0c0b09}
.tw-empty,.tw-pick-empty{color:#8f8466;font-size:13px;padding:8px}
.tw-pick{margin-top:6px;min-height:74px;padding:6px 8px;border:1px solid #6b5630;border-radius:4px;background:#14110c}
.tw-pick-hd{display:flex;gap:10px;align-items:center;font-size:18px}.tw-pick-hd b{color:#ffd96a}.tw-desc{font-size:15px;color:#b9ad8a;margin-top:2px;line-height:1.35}
.tw-step{display:flex;align-items:center;gap:5px;margin-top:6px;flex-wrap:wrap}
.tw-step button{min-width:42px;padding:7px 10px;font:700 19px 'Galmuri11','Malgun Gothic',sans-serif;color:#f1dfb6;border:2px solid #9a7a3e;border-radius:4px;background:linear-gradient(#4a3a24,#2e2416);cursor:pointer}
.tw-step input{width:70px;padding:7px 2px;text-align:center;font:700 19px 'Galmuri11','Malgun Gothic',sans-serif;color:#fff;background:#0c0b09;border:2px solid #6b5630;border-radius:4px}
.tw-step span{font-size:15px;color:#9c9174}
.tw-btns{display:flex;gap:8px;margin-top:10px}
.tw-btns button{flex:1;padding:11px 0;font:700 17px 'Galmuri11','Malgun Gothic',sans-serif;border-radius:4px;cursor:pointer;color:#fff;border:2px solid}
.tw-acc{border-color:#4f9a52!important;background:linear-gradient(#2f6a33,#1c4220)}.tw-acc.on{border-color:#e0c25a!important;background:linear-gradient(#7a6420,#4a3c10)}
.tw-cc{border-color:#9a4a3e!important;background:linear-gradient(#6a2f28,#421c18)}
.tw-btns button:active{transform:translateY(1px)}
`;
  document.head.appendChild(twStyle);
  const tqEl = document.createElement('div');
  tqEl.className = 'tq';
  document.body.appendChild(tqEl);
  const twEl = document.createElement('div');
  twEl.className = 'tw';
  document.body.appendChild(twEl);
  let tqFrom = '', tqTimer = 0;
  let twOn = false, twPartner = null, twMine = [], twTheirs = [], twOkMe = false, twOkThem = false, twEnd = 0, twTab = 'loot', twSel = null, twTick = 0;

  function hideRequest() {
    clearTimeout(tqTimer);
    tqEl.style.display = 'none';
    tqFrom = '';
  }
  function showRequest(d) {
    tqFrom = d.from;
    const ms = Math.max(1000, Number(d.ms) || 30000);
    tqEl.innerHTML = '<div class="tq-msg"><b>' + esc(d.nick) + '</b>님이 거래를 요청하였습니다.</div>' +
      '<div class="tq-btns"><button class="tq-ok" data-tq="1">수락</button><button class="tq-no" data-tq="0">거절</button></div>' +
      '<div class="tq-bar"><i style="animation-duration:' + ms + 'ms"></i></div>';
    tqEl.style.display = 'block';
    clearTimeout(tqTimer);
    tqTimer = setTimeout(hideRequest, ms);
    try { if (document.pointerLockElement) document.exitPointerLock(); } catch (err) { /* 무시 */ }   // 마우스가 잠겨 있으면 버튼을 못 누르니까 풀어줘요
  }
  tqEl.addEventListener('click', (e) => {
    const b = e.target instanceof Element ? e.target.closest('[data-tq]') : null;
    if (!b || !tqFrom) return;
    socket.emit('trade:respond', { from: tqFrom, accept: b.getAttribute('data-tq') === '1' });
    hideRequest();
  });

  const twKind = (id) => { const k = ITEMS[id].kind; return k === 'gear' ? 'gear' : k === 'skillbook' ? 'book' : 'loot'; };
  const twCnt = (list, id) => { const e = list.find((x) => x.id === id); return e ? e.n : 0; };
  const twAvail = () => { const m = new Map(); for (const it of invItems) if (ITEMS[it.id]) m.set(it.id, (m.get(it.id) || 0) + it.n); return m; };
  const twSlot = (id, n, cls, attr) => '<div class="tw-slot' + cls + '" ' + attr + '="' + esc(id) + '" title="' + esc(ITEMS[id].name) + '">' + iconHtml(ITEMS[id], 52) + '<span class="tw-n">' + n + '</span></div>';
  function twCountText() {
    const left = twEnd - Date.now();
    if (twEnd && left > 0) return Math.ceil(left / 1000) + '초 후 거래가 완료됩니다...';
    if (twOkMe && twOkThem) return '거래를 마무리하는 중...';
    if (twOkMe) return '상대방의 수락을 기다리는 중...';
    if (twOkThem) return esc(twPartner ? twPartner.nick : '상대방') + '님이 거래수락을 눌렀어요';
    return '아이템을 올린 뒤 거래수락을 눌러 주세요';
  }
  function renderTW() {
    if (!twOn || !twPartner) return;
    const old = twEl.querySelector('.tw-inv');
    const sc = old ? old.scrollTop : 0;
    const av = twAvail();
    const ids = [...av.keys()].filter((id) => twKind(id) === twTab);
    const invHtml = ids.length
      ? ids.map((id) => twSlot(id, av.get(id), (twCnt(twMine, id) ? ' on' : '') + (twSel && twSel.side === 'me' && twSel.id === id ? ' sel' : ''), 'data-twinv')).join('')
      : '<div class="tw-empty">올릴 수 있는 아이템이 없어요</div>';
    const mineHtml = twMine.filter((e) => ITEMS[e.id]).map((e) => twSlot(e.id, e.n, (twSel && twSel.side === 'me' && twSel.id === e.id ? ' sel' : ''), 'data-twme')).join('');
    const theirHtml = twTheirs.filter((e) => ITEMS[e.id]).map((e) => twSlot(e.id, e.n, (twSel && twSel.side === 'them' && twSel.id === e.id ? ' sel' : ''), 'data-twth')).join('');
    let pick = '<div class="tw-pick-empty">아이템을 눌러 올릴 수량을 정하세요</div>';
    if (twSel && ITEMS[twSel.id]) {
      const def = ITEMS[twSel.id], id = twSel.id;
      const head = (n) => '<div class="tw-pick-hd">' + iconHtml(def, 48) + '<div><b>' + esc(def.name) + '</b>' + (n != null ? ' × ' + n : '') + '<div class="tw-desc">' + (def.desc || '') + '</div></div></div>';
      if (twSel.side === 'them') pick = head(twCnt(twTheirs, id));
      else {
        const cur = twCnt(twMine, id), max = av.get(id) || 0;
        pick = head(null) + '<div class="tw-step"><button data-twq="-1">−</button><input type="number" min="0" max="' + max + '" value="' + cur + '" data-twin="1"><button data-twq="1">＋</button><button data-twq="max">최대</button><button data-twq="0">빼기</button><span>올림 ' + cur + ' / 가진 수 ' + max + '</span></div>';
      }
    }
    const tab = (k, name) => '<button class="' + (twTab === k ? 'on' : '') + '" data-twtab="' + k + '">' + name + '</button>';
    twEl.innerHTML = '<div class="tw-box"><div class="tw-hd"><h2>거래</h2><div class="tw-x" data-twcancel="1">✕</div></div>' +
      '<div class="tw-offers">' +
      '<div class="tw-side' + (twOkMe ? ' ok' : '') + '"><div class="tw-name"><span>내가 올린 물건</span>' + (twOkMe ? '<em>✔ 수락</em>' : '') + '</div><div class="tw-grid">' + mineHtml + '</div></div>' +
      '<div class="tw-side' + (twOkThem ? ' ok' : '') + '"><div class="tw-name"><span>' + esc(twPartner.nick) + (twPartner.level ? ' Lv.' + twPartner.level : '') + '</span>' + (twOkThem ? '<em>✔ 수락</em>' : '') + '</div><div class="tw-grid">' + theirHtml + '</div></div>' +
      '</div>' +
      '<div class="tw-count">' + twCountText() + '</div>' +
      '<div class="tw-tabs">' + tab('loot', '전리품') + tab('gear', '장비') + tab('book', '스킬북') + '</div>' +
      '<div class="tw-inv">' + invHtml + '</div>' +
      '<div class="tw-pick">' + pick + '</div>' +
      '<div class="tw-btns"><button class="tw-acc' + (twOkMe ? ' on' : '') + '" data-twacc="1">' + (twOkMe ? '수락 취소' : '거래수락') + '</button><button class="tw-cc" data-twcancel="1">거래취소</button></div></div>';
    const inv = twEl.querySelector('.tw-inv');
    if (inv) inv.scrollTop = sc;
  }
  function twSetOffer(id, n) {
    const max = twAvail().get(id) || 0;
    n = Math.max(0, Math.min(max, Math.floor(Number(n)) || 0));
    twMine = twMine.filter((e) => e.id !== id);
    if (n > 0) twMine.push({ id, n });
    twOkMe = false; twOkThem = false; twEnd = 0;   // 올린 게 바뀌면 수락이 풀려요 (서버도 똑같이 처리)
    renderTW();
    socket.emit('trade:offer', { items: twMine });
  }
  twEl.addEventListener('click', (e) => {
    const t = e.target instanceof Element ? e.target : null;
    if (!t || !twOn) return;
    let b;
    if ((b = t.closest('[data-twcancel]'))) { closeTradeWin(true); return; }
    if ((b = t.closest('[data-twacc]'))) { socket.emit('trade:accept', { v: !twOkMe }); return; }
    if ((b = t.closest('[data-twtab]'))) { twTab = b.getAttribute('data-twtab'); renderTW(); return; }
    if ((b = t.closest('[data-twinv]'))) { twSel = { id: b.getAttribute('data-twinv'), side: 'me' }; renderTW(); return; }
    if ((b = t.closest('[data-twme]'))) { const id = b.getAttribute('data-twme'); twSel = { id, side: 'me' }; if (ITEMS[id]) twTab = twKind(id); renderTW(); return; }
    if ((b = t.closest('[data-twth]'))) { twSel = { id: b.getAttribute('data-twth'), side: 'them' }; renderTW(); return; }
    if ((b = t.closest('[data-twq]')) && twSel && twSel.side === 'me') {
      const v = b.getAttribute('data-twq'), cur = twCnt(twMine, twSel.id), max = twAvail().get(twSel.id) || 0;
      twSetOffer(twSel.id, v === 'max' ? max : v === '0' ? 0 : cur + Number(v));
    }
  });
  twEl.addEventListener('change', (e) => {
    const t = e.target;
    if (t && t.matches && t.matches('[data-twin]') && twSel && twSel.side === 'me') twSetOffer(twSel.id, t.value);
  });

  function openTradeWin(partner) {
    hideRequest();
    closeStatus();
    closeChiefTalk();
    closeCraft();
    closeTrade();
    closeQuest();
    winEl.style.display = 'none';
    scrEl.classList.remove('open', 'show');
    twOn = true; twPartner = partner || null; twMine = []; twTheirs = []; twOkMe = false; twOkThem = false; twEnd = 0; twTab = 'loot'; twSel = null;
    twEl.style.display = 'flex';
    document.body.classList.add('tw-open');
    clearInterval(twTick);
    twTick = setInterval(() => { const c = twEl.querySelector('.tw-count'); if (c) c.innerHTML = twCountText(); }, 100);
    renderTW();
    if (!uiOpen) {
      uiOpen = true;
      document.body.classList.add('uw-open');
      for (const k in keys) keys[k] = false;
      jumpHeld = false;
      try { if (document.pointerLockElement) document.exitPointerLock(); } catch (err) { /* 무시 */ }
    }
  }
  function closeTradeWin(sendCancel) {
    if (!twOn) return;
    twOn = false;
    clearInterval(twTick);
    twEl.style.display = 'none';
    document.body.classList.remove('tw-open');
    if (sendCancel) socket.emit('trade:cancel');
    if (uiOpen) { uiOpen = false; document.body.classList.remove('uw-open'); }
  }
  socket.on('trade:incoming', (d) => { if (d && typeof d.from === 'string') showRequest(d); });
  socket.on('trade:incoming:end', (d) => { if (!d || d.from === tqFrom) hideRequest(); });
  socket.on('trade:open', (d) => { if (d && d.partner) openTradeWin(d.partner); });
  socket.on('trade:state', (d) => {
    if (!twOn || !d) return;
    twMine = Array.isArray(d.mine) ? d.mine : [];
    twTheirs = Array.isArray(d.theirs) ? d.theirs : [];
    twOkMe = !!d.okMe; twOkThem = !!d.okThem;
    twEnd = d.left > 0 ? Date.now() + d.left : 0;
    renderTW();
  });
  socket.on('trade:closed', (d) => {
    closeTradeWin(false);
    if (d && d.msg) toast(d.msg);
  });

  // ---------- 퀘스트 창: 진행중 / 전체 / 완료 / 실패 ----------
  // 퀘스트 데이터. 지금은 퀘스트가 하나도 없어서 비어 있어요. 나중에 아래 모양으로 넣으면 목록에 바로 나타나요.
  // { id: 'q1', title: '잃어버린 마을의 흔적', status: 'active'(진행중) | 'done'(완료) | 'fail'(실패),
  //   summary: '숲의 경계 지역으로 이동하기', dist: '342m', desc: '설명...',
  //   goals: [{ text: '숲의 경계 지역으로 이동하기', dist: '342m' }],
  //   rewards: [{ kind: 'gold', text: '골드 500' }, { kind: 'exp', text: '경험치 1,200' }] }
  const QUESTS = [];            // 퀘스트 창에 보이는 목록. refreshQuests() 가 서버 진행 상황 + 가진 아이템으로 채워요
  let questStatus = {};         // 서버가 알려준 진행 상황 { 퀘스트id: 'active' | 'done' }
  let questsLoaded = false;     // 서버에서 한 번이라도 받았는지 (받기 전엔 이장 머리 위 표시를 안 띄움)
  const QUEST_TABS = [
    ['active', '진행중', '진행중인 퀘스트가 없습니다'],
    ['all', '전체', '퀘스트가 없습니다'],
    ['done', '완료', '완료한 퀘스트가 없습니다'],
    ['fail', '실패', '실패한 퀘스트가 없습니다'],
  ];
  const questStyle = document.createElement('style');
  questStyle.textContent = `
.quest{position:fixed;inset:0;z-index:61;display:none;align-items:center;justify-content:center;background:rgba(0,0,0,.55);font-family:'Galmuri11','Galmuri9','Malgun Gothic',sans-serif;color:#e8dcc0;user-select:none;-webkit-user-select:none}
.q-box{position:relative;display:flex;flex-direction:column;box-sizing:border-box;width:min(96vw,1000px);height:min(88vh,640px);border:2px solid #4a4030;border-radius:6px;background:linear-gradient(#1c1a18,#121110);box-shadow:0 0 0 2px #070605,inset 0 0 0 1px #5a4a30,0 12px 40px rgba(0,0,0,.8)}
.q-hd{flex:none;display:flex;align-items:center;gap:12px;padding:10px 14px;border-bottom:1px solid #3a3226;background:linear-gradient(#26221c,#1a1814)}
.q-hd .ic{flex:none;width:46px;height:46px;border-radius:50%;display:flex;align-items:center;justify-content:center;background:radial-gradient(circle at 35% 30%,#4a3a22,#1f170c);border:2px solid #b8924a}
.q-hd .ic img{width:28px;height:28px;object-fit:contain}
.q-hd h2{margin:0;font-size:24px;font-weight:700;color:#f1e6c8;text-shadow:0 2px 0 #000}
.q-x{margin-left:auto;font-size:24px;line-height:1;padding:6px 8px;cursor:pointer;color:#bba880}
.q-x:hover{color:#fff}
.q-body{flex:1 1 auto;min-height:0;display:flex;gap:12px;padding:12px}
.q-left{flex:0 0 42%;min-width:0;display:flex;flex-direction:column}
.q-tabs{flex:none;display:flex;margin-bottom:10px;border:1px solid #3a3226;border-radius:4px;overflow:hidden}
.q-tab{flex:1;text-align:center;padding:10px 0;font-size:15px;font-weight:700;color:#a89c82;background:#17150f;cursor:pointer;border-right:1px solid #3a3226}
.q-tab:last-child{border-right:0}
.q-tab.on{color:#f4e2ac;background:linear-gradient(#3a2e1a,#251d10);box-shadow:inset 0 0 0 2px #b8924a}
.q-list{flex:1 1 auto;min-height:0;overflow-y:auto;touch-action:pan-y;overscroll-behavior:contain;scrollbar-width:thin;scrollbar-color:#5a4a30 transparent}
.q-row{display:flex;align-items:center;gap:12px;padding:10px 12px;margin-bottom:8px;border:1px solid #2e2820;border-radius:4px;background:linear-gradient(#1f1c18,#171512);cursor:pointer}
.q-row.sel{border-color:#d9a43c;box-shadow:0 0 0 1px #d9a43c,0 0 10px rgba(217,164,60,.35)}
.q-dia{flex:none;width:34px;height:34px;display:flex;align-items:center;justify-content:center}
.q-dia b{display:block;width:24px;height:24px;transform:rotate(45deg);border:2px solid #d9a43c;display:flex;align-items:center;justify-content:center}
.q-dia b i{transform:rotate(-45deg);font-style:normal;font-weight:700;font-size:15px;color:#f4c24a}
.q-row.done .q-dia b{border-color:#5aa0ea}.q-row.done .q-dia b i{color:#8ec4ff}
.q-row.fail .q-dia b{border-color:#9a9a9a}.q-row.fail .q-dia b i{color:#bdbdbd}
.q-ri{flex:1;min-width:0}
.q-rt{font-size:16px;font-weight:700;color:#f4ead0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.q-rs{margin-top:3px;font-size:12.5px;color:#a89c82;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.q-rd{flex:none;font-size:12.5px;color:#a89c82}
.q-empty{padding:40px 10px;text-align:center;font-size:16px;color:#8f846c}
.q-right{flex:1 1 0;min-width:0;overflow-y:auto;touch-action:pan-y;overscroll-behavior:contain;box-sizing:border-box;padding:18px 20px;border:2px solid #6b5636;border-radius:4px;background:url(/ui/parchment.jpg) 0 0/cover #cdb88d;color:#33200d;text-shadow:0 1px 0 rgba(255,235,190,.35);scrollbar-width:none}
.q-right::-webkit-scrollbar{display:none}
.q-dt{display:flex;align-items:center;gap:12px;font-size:22px;font-weight:700;color:#2a1a0c;padding-bottom:10px;border-bottom:1px solid rgba(70,42,18,.5)}
.q-desc{margin:12px 0 16px;font-size:14.5px;line-height:1.8;color:#3d2a14}
.q-sh{display:flex;align-items:center;gap:10px;margin:14px 0 8px;font-size:16px;font-weight:700;color:#2a1a0c}
.q-sh::after{content:'';flex:1;height:1px;background:rgba(70,42,18,.55)}
.q-goal{display:flex;align-items:center;gap:10px;padding:5px 2px;font-size:14.5px;color:#33200d}
.q-goal span:last-child{margin-left:auto;color:#5e4828}
.q-rw{display:flex;align-items:center;gap:12px;padding:5px 2px;font-size:14.5px}
.q-rwi{flex:none;width:36px;height:36px;display:flex;align-items:center;justify-content:center;border:2px solid #3d2810;border-radius:3px;background:#2b1f14;font-size:18px;font-weight:700;color:#e8c050}
.q-track{display:block;margin:20px auto 4px;padding:10px 40px;border:2px solid #3d2810;border-radius:4px;background:linear-gradient(#2a2f3a,#14171e);color:#eadfc0;font:700 16px 'Galmuri11','Malgun Gothic',sans-serif;cursor:pointer;box-shadow:inset 0 1px 0 rgba(255,235,190,.2)}
.q-track:hover{filter:brightness(1.25)}
.q-none{display:flex;align-items:center;justify-content:center;height:100%;text-align:center;line-height:1.9;font-size:16px;color:#6b5636}
@media (max-width:620px){
.q-body{flex-direction:column}
.q-left{flex:0 0 46%}
.q-right{flex:1 1 0;padding:12px 14px}
.q-tab{font-size:13px;padding:8px 0}
}
`;
  document.head.appendChild(questStyle);
  const questEl = document.createElement('div');
  questEl.className = 'quest';
  document.body.appendChild(questEl);
  let questOn = false, questTab = 0, questSel = null, questOpenT = 0;

  function questList() {
    const key = QUEST_TABS[questTab][0];
    return QUESTS.filter((q) => key === 'all' || q.status === key);
  }
  // 퀘스트 목록·이장 머리 위 표시 갱신: 서버에서 진행 상황이 오거나 인벤토리가 바뀔 때마다
  function refreshQuests() {
    QUESTS.length = 0;
    let mark = null;
    const cq = curQuest();   // 이장이 지금 줄 차례인 퀘스트
    for (const id of Object.keys(QUEST_DEFS)) {
      const st = questStatus[id], def = QUEST_DEFS[id];
      if (!st) { if (questsLoaded && id === cq) mark = '!'; continue; }   // 아직 안 받음 → 이장 머리 위 '!'
      const need = def.goal.n, have = st === 'done' ? need : Math.min(need, gotN(id)), ready = st === 'active' && have >= need;
      if (ready && id === cq) mark = '?';                                  // 다 모음 → 이장 머리 위 '?'
      const goals = [{ text: def.goalText || (ITEMS[def.goal.item].name + ' ' + need + '개 구하기'), dist: have + ' / ' + need }];
      if (ready) goals.push({ text: '마을 이장에게 가져다주기', dist: '' });
      QUESTS.push({
        id, title: def.title, status: st, summary: st === 'done' ? '완료했어요' : ready ? '마을 이장에게 가져다주기' : def.summary,
        dist: st === 'done' ? '' : have + ' / ' + need, desc: def.desc, goals,
        rewards: [{ kind: 'exp', text: '경험치 ' + Math.floor(def.reward.exp * EXP_RATE + 1e-6) }].concat((def.reward.items || []).map((r) => ({ kind: 'item', text: ITEMS[r.id].name + ' ' + r.n + '개' }))),
      });
    }
    for (const [job, jq] of Object.entries(JOB_QUESTS)) {   // 전직 퀘스트도 같은 퀘스트 창에 보여요
      const st = myJq[job];
      if (!st || !JOBS[job]) continue;
      const need = jq.n, have = st.st === 'done' ? need : Math.min(need, st.n), done = st.st === 'done';
      const sv = jq.stat ? (PLAYER.stats && PLAYER.stats[jq.stat.k]) || 0 : 0, statOk = !jq.stat || sv >= jq.stat.n, ready = !done && have >= need && statOk;
      const goals = [{ text: jq.kind === 'kill' ? jq.weaponName + '로 ' + jq.mobName + ' 잡기' : jq.kind === 'onehit' ? '몬스터를 한 방에 처치하기' : jq.weaponName + '로 화살을 쏴서 ' + jq.mobName + ' 맞추기', dist: have + ' / ' + need }];
      if (jq.stat) goals.push({ text: jq.stat.name + ' 스탯 ' + jq.stat.n + ' 찍기', dist: Math.min(sv, jq.stat.n) + ' / ' + jq.stat.n });
      if (done) goals.push({ text: JOBS[job].npc + '에게 가서 전직하기', dist: '' });
      else if (ready) goals.push({ text: JOBS[job].npc + '에게 가서 퀘스트 완료하기', dist: '' });
      QUESTS.push({
        id: 'job_' + job, title: '[전직] ' + JOBS[job].name + ' · ' + jq.title, status: done ? 'done' : 'active',
        summary: done ? '완료! ' + JOBS[job].npc + '에게 가서 전직하세요' : ready ? JOBS[job].npc + '에게 가서 완료하기' : jobQuestText(job),
        dist: done ? '' : have + ' / ' + need,
        desc: JOBS[job].npc + '이(가) 내준 전직 시험이다.\n' + jobQuestText(job) + '.\n완료하면 ' + JOBS[job].name + '(으)로 전직할 수 있고, 전직 뒤에 다른 직업으로 바꾸려면 그 직업의 퀘스트를 다시 완료해야 한다.',
        goals,
        rewards: [{ kind: 'item', text: (ITEMS[jq.reward] ? ITEMS[jq.reward].name : '무기') + ' (영구)' }, { kind: 'item', text: JOBS[job].name + ' 전직' }],
      });
    }
    chief.setMarker(mark);
    if (questOn) renderQuest();
  }
  const questMark = (st) => (st === 'done' ? '✓' : st === 'fail' ? '✕' : '!');

  function questDetail(q) {
    if (!q) return '<div class="q-none">퀘스트를 선택하면<br>상세 정보가 표시됩니다.</div>';
    const goals = (q.goals || []).map((g) =>
      '<div class="q-goal"><span>◆</span><span>' + esc(g.text) + '</span><span>' + esc(g.dist || '') + '</span></div>').join('');
    const rewards = (q.rewards || []).map((r) =>
      '<div class="q-rw"><div class="q-rwi">' + (r.kind === 'exp' ? 'EXP' : '●') + '</div><span>' + esc(r.text) + '</span></div>').join('');
    return '<div class="q-dt"><span class="q-dia"><b><i>' + questMark(q.status) + '</i></b></span>' + esc(q.title) + '</div>' +
      '<div class="q-desc">' + esc(q.desc || '').replace(/\n/g, '<br>') + '</div>' +
      (goals ? '<div class="q-sh">목표</div>' + goals : '') +
      (rewards ? '<div class="q-sh">보상</div>' + rewards : '') +
      (q.status === 'active' ? '<button class="q-track" data-qtrack="' + esc(q.id) + '">추적하기</button>' : '');
  }

  function renderQuest() {
    const list = questList();
    if (!list.some((q) => q.id === questSel)) questSel = list.length ? list[0].id : null;
    const cur = list.find((q) => q.id === questSel) || null;
    const prev = questEl.querySelector('.q-list');
    const scrollTop = prev ? prev.scrollTop : 0;
    const tabs = QUEST_TABS.map((t, k) => '<div class="q-tab' + (k === questTab ? ' on' : '') + '" data-qtab="' + k + '">' + t[1] + '</div>').join('');
    const rows = list.length
      ? list.map((q) =>
          '<div class="q-row ' + esc(q.status) + (q.id === questSel ? ' sel' : '') + '" data-qid="' + esc(q.id) + '">' +
          '<div class="q-dia"><b><i>' + questMark(q.status) + '</i></b></div>' +
          '<div class="q-ri"><div class="q-rt">' + esc(q.title) + '</div><div class="q-rs">' + esc(q.summary || '') + '</div></div>' +
          '<div class="q-rd">' + esc(q.dist || '') + '</div></div>').join('')
      : '<div class="q-empty">' + QUEST_TABS[questTab][2] + '</div>';
    questEl.innerHTML =
      '<div class="q-box"><div class="q-hd"><div class="ic"><img src="/ui/icon_quest.png" alt="" draggable="false"></div><h2>퀘스트</h2><div class="q-x" data-qclose="1">✕</div></div>' +
      '<div class="q-body"><div class="q-left"><div class="q-tabs">' + tabs + '</div><div class="q-list">' + rows + '</div></div>' +
      '<div class="q-right">' + questDetail(cur) + '</div></div></div>';
    const lst = questEl.querySelector('.q-list');
    if (lst) lst.scrollTop = scrollTop;
  }

  questEl.addEventListener('click', (e) => {
    const t = e.target;
    if (!(t instanceof Element)) return;
    if (performance.now() - questOpenT < 400) return;   // 메뉴를 연 그 터치의 click 이 바로 닫기로 처리되는 것 방지
    if (t === questEl || t.closest('[data-qclose]')) { closeWin(); return; }
    const tab = t.closest('[data-qtab]');
    if (tab) { questTab = Number(tab.getAttribute('data-qtab')); questSel = null; renderQuest(); return; }
    const row = t.closest('[data-qid]');
    if (row) { questSel = row.getAttribute('data-qid'); renderQuest(); return; }
    if (t.closest('[data-qtrack]')) toast('퀘스트 추적은 아직 준비 중이에요');   // TODO: 추적 표시 연결
  });

  function openQuest() {
    closeChiefTalk();
    closeCraft();
    closeTrade();
    winEl.style.display = 'none';
    scrEl.classList.remove('open', 'show');
    questOn = true;
    questOpenT = performance.now();
    questTab = 0;   // 열 때는 항상 진행중 탭부터
    questSel = null;
    renderQuest();
    questEl.style.display = 'flex';
    if (!uiOpen) {
      uiOpen = true;
      document.body.classList.add('uw-open');
      for (const k in keys) keys[k] = false;
      jumpHeld = false;
      try { if (document.pointerLockElement) document.exitPointerLock(); } catch (err) { /* 무시 */ }
    }
  }
  function closeQuest() {
    questOn = false;
    questEl.style.display = 'none';
  }
  function toggleQuest() {
    if (uiOpen && questOn) closeWin();
    else openQuest();
  }

  // ---------- 이장 대화창 (이장 옆에서 E): 대사가 한 글자씩 나오고, 끝나면 선택지 버튼이 떠요 ----------
  // 대사·선택지 글은 items.mjs 의 CHIEF_TALK, 퀘스트 내용은 QUEST_DEFS. 상태: 처음 → 받기/거절, 진행중(모자람) → 안내, 진행중(다 모음) → 보상 받기, 완료 → 인사
  // 이장이 지금 줄 차례인 퀘스트: 메인퀘스트 순서(QUEST_DEFS 순서)대로 아직 완료하지 않은 첫 번째 (전부 끝났으면 null)
  const curQuest = () => Object.keys(QUEST_DEFS).find((id) => questStatus[id] !== 'done') || null;
  // 퀘스트 진행도: 퀘스트를 받은 '뒤에' 목표 아이템을 얻은 수 (서버가 세서 알려줘요. 이장에게 줘도 아이템은 안 빠져요)
  let questProg = {};
  const gotN = (qid) => questProg[qid] || 0;
  let talkQ = null;   // 지금 대화 중인 퀘스트 id (보상을 받아 다음 퀘스트로 넘어가도 대사가 안 바뀌게 기억해 둬요)
  const talkStyle = document.createElement('style');
  talkStyle.textContent = `
.ct{position:fixed;left:0;right:0;bottom:0;z-index:61;display:none;justify-content:center;padding:0 10px calc(14px + env(safe-area-inset-bottom,0px));pointer-events:none;font-family:'Galmuri11','Galmuri9','Malgun Gothic',sans-serif;color:#efe4c8;user-select:none;-webkit-user-select:none}
.ct-box{position:relative;pointer-events:auto;width:min(96vw,780px);box-sizing:border-box;border:2px solid #6a5632;border-radius:8px;background:linear-gradient(rgba(34,29,22,.97),rgba(17,15,12,.97));box-shadow:0 0 0 2px #070605,inset 0 0 0 1px #5a4a30,0 10px 34px rgba(0,0,0,.75);padding:22px 20px 14px}
.ct-name{position:absolute;top:-17px;left:18px;padding:3px 16px;border:2px solid #b8924a;border-radius:4px;background:#2b2217;color:#ffe9a0;font-weight:700;font-size:17px;text-shadow:0 1px 0 #000}
.ct-tx{min-height:3.4em;font-size:20px;line-height:1.6;color:#f2e8cd;white-space:pre-wrap;word-break:keep-all;cursor:pointer}
.ct-more{position:absolute;right:18px;bottom:12px;font-size:16px;color:#ffd96a;animation:ctBlink 1s steps(2) infinite}
@keyframes ctBlink{50%{opacity:0}}
.ct-ch{display:none;flex-direction:column;gap:8px;margin-top:12px}
.ct-ch button{padding:12px 16px;border:2px solid #9a7a3e;border-radius:4px;background:linear-gradient(#4a3a24,#2e2416);color:#f4e3b8;font:700 18px 'Galmuri11','Malgun Gothic',sans-serif;text-align:left;cursor:pointer;box-shadow:inset 0 1px 0 rgba(255,235,190,.25),0 2px 4px rgba(0,0,0,.5);text-shadow:0 1px 0 #000}
.ct-ch button:hover{filter:brightness(1.25)}
.ct-ch button:active{transform:translateY(1px)}
.ct-ch button:disabled{filter:grayscale(.8) brightness(.7);cursor:default}
.ct-ch button i{font-style:normal;color:#ffd96a;margin-right:10px}
`;
  document.head.appendChild(talkStyle);
  const talkEl = document.createElement('div');
  talkEl.className = 'ct';
  document.body.appendChild(talkEl);
  let talkOn = false, talkOpenT = 0, talkTimer = 0, talkMode = '', talkFull = '', talkPos = 0, talkPending = '';
  const talkChoices = () => {   // 지금 대화 상태의 선택지: [{ t: 글, a: 동작 }]
    if (talkJob) return jobTalkChoices();
    if (talkMode === 'intro') return [{ t: CHIEF_TALK.introChoices[0], a: 'accept' }, { t: CHIEF_TALK.introChoices[1], a: 'decline' }];
    if (talkMode === 'ready') return [{ t: CHIEF_TALK.readyChoice, a: 'complete' }];
    if (talkMode === 'rewarded' && curQuest()) return [{ t: '이야기 계속 듣기', a: 'next' }, { t: CHIEF_TALK.close, a: 'close' }];   // 다음 퀘스트 이야기로 이어져요
    return [{ t: CHIEF_TALK.close, a: 'close' }];
  };
  function talkText() {
    if (talkJob) return jobTalkText();
    const def = talkQ && QUEST_DEFS[talkQ], tk = (talkQ && CHIEF_TALK.quests[talkQ]) || {};
    if (!def) return CHIEF_TALK.done;
    if (talkMode === 'intro') return tk.intro || CHIEF_TALK.intro;
    if (talkMode === 'waiting') return (tk.waiting || '') + '\n(' + ITEMS[def.goal.item].name + ' ' + Math.min(def.goal.n, gotN(talkQ)) + ' / ' + def.goal.n + ')';
    return tk[talkMode] || CHIEF_TALK[talkMode] || '';
  }
  function talkStartMode() {   // 이장에게 말을 걸었을 때 퀘스트 상태에 맞는 첫 대사
    talkQ = curQuest();
    if (!talkQ) return 'done';
    const st = questStatus[talkQ], def = QUEST_DEFS[talkQ];
    if (!st) return 'intro';
    return gotN(talkQ) >= def.goal.n ? 'ready' : 'waiting';
  }
  function renderTalk() {   // 새 대사를 처음부터 한 글자씩 보여줘요
    talkFull = talkText();
    talkPos = 0;
    talkPending = '';
    talkEl.innerHTML = '<div class="ct-box"><div class="ct-name">' + esc(talkJob ? '[' + JOBS[talkJob].name + '] ' + JOBS[talkJob].npc : CHIEF_TALK.name) + '</div><div class="ct-tx"></div><div class="ct-more">▼</div>' +
      '<div class="ct-ch">' + talkChoices().map((c, i) => '<button data-ta="' + c.a + '"><i>' + (i + 1) + '</i>' + esc(c.t) + '</button>').join('') + '</div></div>';
    clearInterval(talkTimer);
    talkTimer = setInterval(() => { talkPos += 1; talkDraw(); }, 28);
    talkDraw();
  }
  function talkDraw() {
    const tx = talkEl.querySelector('.ct-tx'), ch = talkEl.querySelector('.ct-ch'), more = talkEl.querySelector('.ct-more');
    if (!tx) return;
    const done = talkPos >= talkFull.length;
    tx.textContent = done ? talkFull : talkFull.slice(0, talkPos);
    if (done) clearInterval(talkTimer);
    if (ch) ch.style.display = done ? 'flex' : 'none';
    if (more) more.style.display = done ? 'none' : 'block';
  }
  // ---------- 전직 NPC 대화 (이장과 같은 대화창을 같이 써요) ----------
  const jobCur = () => (myJob && JOBS[myJob] ? JOBS[myJob].name : '초보자');
  socket.on('jq', (d) => { myJq = (d && d.jq) || {}; jqFreePass = !!(d && d.free); refreshQuests(); });
  function jqInfo(job) {   // 퀘스트 진행 글 (대화창용)
    const q = JOB_QUESTS[job], st = myJq[job];
    if (!q) return '';
    if (!st) return '(전직 퀘스트 「' + q.title + '」\n목표: ' + jobQuestText(job) + '\n퀘스트는 Lv.' + JOB_LEVEL_REQ + ' 이상부터 받을 수 있어요 · 지금 Lv.' + PLAYER.level + ')';
    if (st.st === 'done') return '(전직 퀘스트 「' + q.title + '」 완료! 전직할 수 있어요)';
    const sv = q.stat ? (PLAYER.stats && PLAYER.stats[q.stat.k]) || 0 : 0;
    return '(전직 퀘스트 「' + q.title + '」 진행 중\n' + (q.kind === 'kill' ? q.weaponName + '로 ' + q.mobName + ' 잡기' : q.kind === 'onehit' ? '한 방에 처치하기' : q.weaponName + '로 ' + q.mobName + ' 맞추기') + ' ' + Math.min(q.n, st.n) + ' / ' + q.n +
      (q.stat ? '\n' + q.stat.name + ' 스탯 ' + sv + ' / ' + q.stat.n : '') + ')';
  }
  function jobTalkText() {
    const J = JOBS[talkJob];
    if (talkMode === 'jskill') return '[T 키 전용 스킬] ' + J.skill.name + '\n' + J.skill.desc;
    if (talkMode === 'jmsg') return jobMsg;
    if (myJob === talkJob) return (JOB_FIRST_SKILL[talkJob] && !learnedSk.includes(JOB_FIRST_SKILL[talkJob]) ? '이미 ' + J.name + '이군요. 아직 기본 스킬을 배우지 않았네요. 아래에서 받아 가세요.' : '이미 ' + J.name + '이군요. 그 길을 계속 걸어가세요.') + '\n(현재 직업: ' + jobCur() + ')';
    return J.intro + '\n\n' + (jqFreePass ? '(전직 퀘스트 없이 바로 전직할 수 있어요 · Lv.' + JOB_LEVEL_REQ + ' 이상)' : jqInfo(talkJob)) + '\n(현재 직업: ' + jobCur() + ')';
  }
  function jobTalkChoices() {
    const J = JOBS[talkJob], jst = myJq[talkJob];
    // 전직 퀘스트: 받기 → 진행 → 완료 → 전직 (한 번 완료하면 언제든 다시 전직 가능)
    const gv = JOB_QUESTS[talkJob] && JOB_QUESTS[talkJob].give, lost = gv && ITEMS[gv] && !invItems.some((i) => i.id === gv) && gearEq.weapon !== gv;   // 퀘스트 무기를 잃어버렸으면 다시 받을 수 있어요
    const fsk = JOB_FIRST_SKILL[talkJob];   // 이미 이 직업인데 기본 스킬을 아직 못 받았으면 여기서 받을 수 있어요
    const take = myJob === talkJob ? (fsk && !learnedSk.includes(fsk) ? [{ t: '기본 스킬을 배우고 싶습니다', a: 'jlearn' }] : []) : jqFreePass ? [{ t: J.name + '(으)로 전직하겠습니다', a: 'jtake' }] : !jst ? [{ t: '전직 퀘스트 받기', a: 'jq_accept' }] : jst.st === 'active' ? [{ t: '퀘스트 완료하기', a: 'jq_complete' }, ...(lost ? [{ t: ITEMS[gv].name + ' 다시 받기', a: 'jq_accept' }] : [])] : [{ t: J.name + '(으)로 전직하겠습니다', a: 'jtake' }];
    if (talkMode === 'jskill') return [...take, { t: '처음으로', a: 'jback' }, { t: '그만 이야기하기', a: 'close' }];
    if (talkMode === 'jmsg') return [{ t: '처음으로', a: 'jback' }, { t: '그만 이야기하기', a: 'close' }];
    return [...take, ...(JOB_SKILLS_ENABLED ? [{ t: '전용 스킬이 궁금합니다', a: 'jskill' }] : []), { t: '그만 이야기하기', a: 'close' }];
  }
  function jobTalkAct(a) {
    if (a === 'jback') { talkMode = 'jintro'; renderTalk(); return; }
    if (a === 'jskill') { talkMode = 'jskill'; renderTalk(); return; }
    if (a === 'jlearn') { if (talkPending) return; talkPending = 'job'; socket.emit('job:skill', { job: talkJob }); return; }
    if (a === 'jq_accept' || a === 'jq_complete') { if (talkPending) return; talkPending = 'job'; socket.emit(a === 'jq_accept' ? 'jq:accept' : 'jq:complete', { job: talkJob }); return; }   // 거리·레벨·조건은 서버가 확인하고 job:result 로 답해요
    if (a === 'jtake') { if (talkPending) return; talkPending = 'job'; socket.emit('job:change', { job: talkJob }); }   // 레벨·거리는 서버가 확인하고 job:result 로 답해요
  }
  function openJobTalk(kind) {
    if (redBlock()) return;
    closeTrade();
    closeQuest();
    closeCraft();
    winEl.style.display = 'none';
    scrEl.classList.remove('open', 'show');
    talkJob = kind;
    talkOn = true;
    talkOpenT = performance.now();
    talkMode = 'jintro';
    renderTalk();
    talkEl.style.display = 'flex';
    if (!uiOpen) {
      uiOpen = true;
      document.body.classList.add('uw-open');
      for (const k in keys) keys[k] = false;
      jumpHeld = false;
      try { if (document.pointerLockElement) document.exitPointerLock(); } catch (err) { /* 무시 */ }
    }
  }
  socket.on('job:result', (d) => {   // 전직 결과 (성공/실패 이유)
    if (!d) return;
    jobMsg = String(d.msg || '');
    if (talkOn && talkJob) { talkMode = 'jmsg'; renderTalk(); } else toast(jobMsg);
  });
  function openChiefTalk() {
    if (redBlock()) return;
    talkJob = null;
    closeTrade();
    closeQuest();
    closeCraft();
    winEl.style.display = 'none';
    scrEl.classList.remove('open', 'show');
    talkOn = true;
    talkOpenT = performance.now();
    talkMode = talkStartMode();
    renderTalk();
    talkEl.style.display = 'flex';
    if (!uiOpen) {
      uiOpen = true;
      document.body.classList.add('uw-open');
      for (const k in keys) keys[k] = false;
      jumpHeld = false;
      try { if (document.pointerLockElement) document.exitPointerLock(); } catch (err) { /* 무시 */ }
    }
  }
  function closeChiefTalk() {
    talkOn = false;
    talkJob = null;
    clearInterval(talkTimer);
    talkEl.style.display = 'none';
  }
  function talkAct(a) {   // 선택지 동작
    if (a === 'close') { closeWin(); return; }
    if (talkJob) { jobTalkAct(a); return; }
    if (a === 'decline') { talkMode = 'declined'; renderTalk(); return; }
    if (a === 'next') { talkMode = talkStartMode(); renderTalk(); return; }
    if (talkPending) return;   // 서버 답을 기다리는 중
    if (a === 'accept') { talkPending = 'accept'; socket.emit('quest:accept', { id: talkQ }); }
    else if (a === 'complete') { talkPending = 'complete'; socket.emit('quest:complete', { id: talkQ }); }
  }
  talkEl.addEventListener('click', (e) => {
    const t = e.target;
    if (!(t instanceof Element)) return;
    if (performance.now() - talkOpenT < 300) return;   // 창을 연 그 터치의 click 이 바로 눌림으로 처리되는 것 방지
    const b = t.closest('[data-ta]');
    if (b && !b.disabled) { talkAct(b.getAttribute('data-ta')); return; }
    if (talkPos < talkFull.length) { talkPos = talkFull.length; talkDraw(); }   // 대사를 누르면 한 번에 다 보임
  });
  window.addEventListener('keydown', (e) => {   // 키보드: 1·2 로 선택, 스페이스·엔터·E 는 대사 넘기기/첫 선택지
    if (!talkOn || e.repeat || performance.now() - talkOpenT < 300) return;   // 대화를 연 그 E 키가 바로 대사 넘기기로 처리되지 않게
    const n = { Digit1: 0, Numpad1: 0, Digit2: 1, Numpad2: 1, Digit3: 2, Numpad3: 2 }[e.code];
    const list = talkChoices();
    if (talkPos < talkFull.length) { if (['Space', 'Enter', 'NumpadEnter', 'KeyE'].includes(e.code) || n !== undefined) { talkPos = talkFull.length; talkDraw(); } return; }
    if (n !== undefined && list[n]) talkAct(list[n].a);
    else if (list.length === 1 && ['Space', 'Enter', 'NumpadEnter', 'KeyE'].includes(e.code)) talkAct(list[0].a);
  });
  // 서버 답: 퀘스트 받기/완료가 됐으면 다음 대사로, 안 됐으면 이유를 알려줘요
  socket.on('quest:result', (d) => {
    if (!d) return;
    if (d.ok) { if (talkOn && talkPending === d.act) { talkMode = d.act === 'accept' ? 'accepted' : 'rewarded'; renderTalk(); } }
    else { if (d.msg) toast(d.msg); if (talkOn && talkPending === d.act) { talkPending = ''; talkMode = talkStartMode(); renderTalk(); } }
  });
  socket.on('qprog', (d) => { questProg = d && typeof d === 'object' ? d : {}; refreshQuests(); });
  socket.on('quests', (d) => { questStatus = d && typeof d === 'object' ? d : {}; questsLoaded = true; refreshQuests(); });

  // ---------- 대장간 무기 제작 창 (제작대에서 E): 제작 목록 → 돌 검 → 필요 재료 → 제작하기(30초) → 수령하기 ----------
  // 재료·시간·결과는 items.mjs 의 CRAFT_RECIPES 에 있어요. 나무검은 목록에만 보이고 아직 만들 수 없어요(준비 중).
  const craftStyle = document.createElement('style');
  craftStyle.textContent = `
.cf{position:fixed;inset:0;z-index:61;display:none;align-items:center;justify-content:center;background:rgba(0,0,0,.55);font-family:'Galmuri11','Galmuri9','Malgun Gothic',sans-serif;color:#e8dcc0;user-select:none;-webkit-user-select:none}
.cf-box{position:relative;display:flex;flex-direction:column;box-sizing:border-box;width:min(94vw,460px);max-height:min(88vh,720px);border:2px solid #4a4030;border-radius:6px;background:linear-gradient(#1c1a18,#121110);box-shadow:0 0 0 2px #070605,inset 0 0 0 1px #5a4a30,0 12px 40px rgba(0,0,0,.8)}
.cf-hd{flex:none;display:flex;align-items:center;gap:12px;padding:12px 14px;border-bottom:1px solid #3a3226;background:linear-gradient(#26221c,#1a1814)}
.cf-hd .ic{flex:none;width:46px;height:46px;border-radius:50%;display:flex;align-items:center;justify-content:center;font-size:24px;background:radial-gradient(circle at 35% 30%,#4a3a22,#1f170c);border:2px solid #b8924a}
.cf-hd h2{margin:0;font-size:24px;font-weight:700;color:#f1e6c8;text-shadow:0 2px 0 #000}
.cf-x{margin-left:auto;font-size:24px;line-height:1;padding:6px 8px;cursor:pointer;color:#bba880}
.cf-x:hover{color:#fff}
.cf-sec{flex:none;padding:14px 16px 8px;font-size:19px;font-weight:700;color:#e2c98a;text-shadow:0 1px 0 #000}
.cf-body{flex:1 1 auto;min-height:0;overflow-y:auto;padding:0 12px 14px;touch-action:pan-y;overscroll-behavior:contain;scrollbar-width:thin;scrollbar-color:#5a4a30 transparent}
.cf-row,.cf-mat,.cf-ban,.cf-info2{display:flex;align-items:center;gap:12px;padding:8px 10px;margin-bottom:8px;border:1px solid #3a3226;border-radius:5px;background:linear-gradient(#24211d,#1a1816);box-shadow:inset 0 0 0 1px rgba(255,235,190,.04)}
.cf-row[data-cf]{cursor:pointer}
.cf-row[data-cf]:hover{filter:brightness(1.25)}
.cf-row.off{opacity:.55}
.cf-ic{flex:none;width:58px;height:58px;box-sizing:border-box;border:2px solid #8a6b3a;border-radius:3px;display:flex;align-items:center;justify-content:center;background:#17140f;box-shadow:0 0 0 1px #0a0705}
.cf-ic.sm{width:46px;height:46px}
.cf-info{flex:1;min-width:0}
.cf-nm{font-size:18px;font-weight:700;color:#f4ead0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.cf-sub{margin-top:4px;font-size:14px;color:#a89c82}
.cf-go{flex:none;font-size:26px;color:#c9a85a}
.cf-tag{flex:none;font-size:13px;color:#8f846c;border:1px solid #4a4030;border-radius:10px;padding:3px 9px}
.cf-mat .cf-nm{flex:1}
.cf-cnt{flex:none;font-size:18px;font-weight:700}
.cf-cnt.ok{color:#7fe08a}
.cf-cnt.no{color:#ff7a6a}
.cf-info2{flex-direction:column;align-items:stretch;gap:6px;font-size:15px;color:#d8cba8;line-height:1.5}
.cf-info2 b{color:#ffe9a0}
.cf-ban{flex-direction:column;align-items:stretch;gap:8px;border-color:#9a7a3e}
.cf-bt{font-size:17px;font-weight:700;color:#ffe9a0}
.cf-bar{height:14px;border:1px solid #5a4a30;border-radius:7px;background:#0d0b09;overflow:hidden}
.cf-bar i{display:block;height:100%;width:0;background:linear-gradient(#f0c35a,#b9802c);transition:width .25s linear}
.cf-left{font-size:14px;color:#cdbf9a;text-align:center}
.cf-btn{padding:12px 16px;border:2px solid #9a7a3e;border-radius:4px;background:linear-gradient(#4a3a24,#2e2416);color:#f1dfb6;font:700 17px 'Galmuri11','Malgun Gothic',sans-serif;cursor:pointer;box-shadow:inset 0 1px 0 rgba(255,235,190,.25),0 2px 4px rgba(0,0,0,.5);text-shadow:0 1px 0 #000;width:100%;box-sizing:border-box}
.cf-btn:hover{filter:brightness(1.2)}
.cf-btn:active{transform:translateY(1px)}
.cf-btn:disabled{filter:grayscale(.8) brightness(.7);cursor:default;transform:none}
.cf-back{display:inline-block;margin:12px 0 0 14px;padding:4px 8px;font-size:15px;color:#bba880;cursor:pointer}
.cf-back:hover{color:#fff}
.cf-tabs{display:flex;gap:6px;padding:10px 14px 0;flex-wrap:wrap}
.cf-tab{flex:1 1 0;min-width:70px;display:flex;flex-direction:column;align-items:center;gap:2px;padding:8px 6px;border:2px solid #5a4a30;border-bottom:none;border-radius:6px 6px 0 0;background:linear-gradient(#2e2416,#1d1710);color:#bba880;font:700 15px 'Galmuri11','Malgun Gothic',sans-serif;cursor:pointer;text-shadow:0 1px 0 #000}
.cf-tab .ti{font-size:22px;line-height:1}
.cf-tab:hover{filter:brightness(1.25)}
.cf-tab.on{border-color:#c9a24e;background:linear-gradient(#5a4528,#3a2d1a);color:#ffe9a0;box-shadow:inset 0 1px 0 rgba(255,235,190,.3)}
.cf-job{padding:8px 16px 0;font-size:13px;color:#a8996f}
.cf-desc{font-size:14px;color:#cdbf9a;line-height:1.45}
.cf-ban{grid-column:1/-1}
@media (max-height:640px){
.cf-box{max-height:96vh;width:min(96vw,720px)}
.cf-hd{padding:5px 10px;gap:8px}
.cf-hd .ic{width:30px;height:30px;font-size:16px}
.cf-hd h2{font-size:17px}
.cf-x{font-size:20px;padding:2px 6px}
.cf-tabs{padding:6px 10px 0;gap:4px}
.cf-tab{flex-direction:row;justify-content:center;gap:6px;padding:4px 6px;font-size:13px;min-width:56px}
.cf-tab .ti{font-size:15px}
.cf-job{display:none}
.cf-sec{padding:6px 12px 4px;font-size:15px}
.cf-body{padding:0 10px 8px}
.cf-body.list{display:grid;grid-template-columns:1fr 1fr;column-gap:8px;align-content:start}
.cf-row,.cf-mat,.cf-ban,.cf-info2{padding:5px 8px;gap:8px;margin-bottom:6px}
.cf-ic{width:42px;height:42px}
.cf-ic img{max-width:32px;max-height:32px}
.cf-ic.sm{width:36px;height:36px}
.cf-nm{font-size:14px}
.cf-sub{margin-top:2px;font-size:11px}
.cf-info2{font-size:13px}
.cf-back{margin:6px 0 0 10px;padding:2px 6px;font-size:13px}
.cf-btn{padding:8px 12px;font-size:15px}
}
@media (max-height:640px) and (max-width:520px){.cf-body.list{grid-template-columns:1fr}}
`;
  document.head.appendChild(craftStyle);
  const craftEl = document.createElement('div');
  craftEl.className = 'cf';
  document.body.appendChild(craftEl);
  let craftOn = false, craftOpenT = 0, craftTimer = 0;
  let craftMode = 'weapon';  // 'weapon' = 무기 제작대, 'item' = 아이템 제작대
  let craftView = null;      // null = 제작 목록, 아니면 재료를 보고 있는 제작 id
  let craftCat = null;       // 지금 보고 있는 분류 (검·대검·단검·활·지팡이). 내 직업에 맞는 분류만 보여요
  let craftState = null;     // 서버가 알려준 제작 상태 { id, endAt } (내 시계 기준 끝나는 시각). 제작 중이 아니면 null
  let craftShown = '';       // 마지막으로 그린 화면의 상태 (바뀔 때만 다시 그려요)
  const craftLeft = () => (craftState ? Math.max(0, craftState.endAt - Date.now()) : 0);
  const craftRec = (id) => CRAFT_RECIPES.find((r) => r.id === id);
  const haveN = (id) => { const s = invItems.find((i) => i.id === id); return s ? s.n : 0; };
  const craftCats = () => CRAFT_CATEGORIES.filter((c) => c.jobs.includes(myJob || null));   // 내 직업이 만들 수 있는 분류
  const craftActiveCat = () => { const cs = craftCats(); return cs.find((c) => c.id === craftCat) || cs[0] || null; };
  const craftKey = () => [craftMode, craftView, craftCat, myJob || '', craftState ? craftState.id : '', craftState ? (craftLeft() > 0 ? 'run' : 'done') : '', invItems.map((i) => i.id + ':' + i.n).join(',')].join('|');
  function craftBar() {   // 진행 막대 + 남은 시간
    const r = craftState && craftRec(craftState.id), total = r && r.time ? r.time * 1000 : 30000, left = craftLeft();
    return '<div class="cf-bar"><i style="width:' + Math.min(100, Math.max(0, 100 * (1 - left / total))) + '%"></i></div><div class="cf-left">남은 시간 ' + Math.ceil(left / 1000) + '초</div>';
  }
  function renderCraft() {
    craftShown = craftKey();
    if (craftMode === 'item') { renderItemCraft(); return; }
    const running = !!craftState && craftLeft() > 0, ready = !!craftState && !running;
    let head = '<div class="cf-hd"><div class="ic">🔨</div><h2>' + (craftView ? esc(craftRec(craftView).name) + ' 제작' : '무기 제작') + '</h2><div class="cf-x" data-cclose="1">✕</div></div>', body = '';
    if (!craftView) {   // ----- 제작 목록 -----
      if (craftState) {
        const r = craftRec(craftState.id), nm = r ? r.name : '무기';
        body += '<div class="cf-ban">' + (running
          ? '<div class="cf-bt">' + esc(nm) + ' 제작 중…</div>' + craftBar()
          : '<div class="cf-bt">' + esc(nm) + ' 제작 완료!</div><button class="cf-btn" data-cf="claim">수령하기</button>') + '</div>';
      }
      const cats = craftCats(), cat = craftActiveCat();
      const tabs = cats.map((c) => '<div class="cf-tab' + (cat && c.id === cat.id ? ' on' : '') + '" data-cf="cat" data-id="' + c.id + '"><span class="ti">' + c.icon + '</span>' + esc(c.name) + '</div>').join('');
      if (!cat) body += '<div class="cf-info2">내 직업이 만들 수 있는 무기가 아직 없어요.</div>';
      else body += CRAFT_RECIPES.filter((r) => r.cat === cat.id).map((r) => {
        const def = (r.result && ITEMS[r.result]) || r;
        return '<div class="cf-row' + (r.craftable ? '' : ' off') + '"' + (r.craftable ? ' data-cf="open" data-id="' + r.id + '"' : '') + '>' +
          '<div class="cf-ic">' + iconHtml(def, 40) + '</div><div class="cf-info"><div class="cf-nm">' + esc(r.name) + (r.craftable ? ' 제작' : '') + '</div>' +
          '<div class="cf-sub">' + (r.craftable ? (def.dmg ? '공격력 ×' + def.dmg + (def.spd && def.spd !== 1 ? ' · 공속 ×' + def.spd : '') + ' · ' : '') + '눌러서 재료 보기' : esc(r.note || '아직 만들 수 없어요')) + '</div></div>' +
          (r.craftable ? '<span class="cf-go">›</span>' : '<span class="cf-tag">' + esc(r.tag || '준비 중') + '</span>') + '</div>';
      }).join('');
      craftEl.innerHTML = '<div class="cf-box">' + head + '<div class="cf-tabs">' + tabs + '</div><div class="cf-job">현재 직업: ' + esc(jobCur()) + ' · 내 직업에 맞는 무기만 만들 수 있어요</div><div class="cf-sec">' + (cat ? esc(cat.name) + ' 제작 목록' : '제작 목록') + '</div><div class="cf-body list">' + body + '</div></div>';
    } else {   // ----- 재료 화면 -----
      const r = craftRec(craftView), res = ITEMS[r.result], mine = !!craftState && craftState.id === r.id;
      const enough = r.mats.every((m) => haveN(m.id) >= m.n);
      body += '<div class="cf-info2"><div style="display:flex;align-items:center;gap:12px"><div class="cf-ic">' + iconHtml(res, 40) + '</div><div class="cf-info"><div class="cf-nm">' + esc(res.name) + '</div></div></div>' +
        (res.desc ? '<div class="cf-desc">' + res.desc + '</div>' : '') +
        (res.dmg ? '<div>공격력 <b>나무검의 ' + res.dmg + '배</b>' + (res.spd && res.spd !== 1 ? ' · 공격 속도 <b>나무검의 ' + res.spd + '배</b>' : '') + '</div>' : '') +
        '<div>제작 시간 <b>' + r.time + '초</b></div></div>' +
        '<div class="cf-sec" style="padding:6px 4px 8px">필요 재료</div>' +
        r.mats.map((m) => { const d = ITEMS[m.id], n = haveN(m.id); return '<div class="cf-mat"><div class="cf-ic sm">' + iconHtml(d, 34) + '</div><div class="cf-nm">' + esc(d.name) + '</div><div class="cf-cnt ' + (n >= m.n ? 'ok' : 'no') + '">' + n + ' / ' + m.n + '</div></div>'; }).join('');
      if (mine) body += '<div class="cf-ban">' + (running ? '<div class="cf-bt">제작 중…</div>' + craftBar() : '<div class="cf-bt">제작 완료!</div><button class="cf-btn" data-cf="claim">수령하기</button>') + '</div>';
      else if (craftState) body += '<button class="cf-btn" disabled>다른 무기를 제작 중이에요</button>';
      else if (enough) body += '<button class="cf-btn" data-cf="start" data-id="' + r.id + '">제작하기</button>';
      else body += '<button class="cf-btn" disabled>재료가 부족해요</button>';
      craftEl.innerHTML = '<div class="cf-box">' + head + '<div><span class="cf-back" data-cf="back">← 제작 목록</span></div><div class="cf-body">' + body + '</div></div>';
    }
  }
  function renderItemCraft() {
    const rows = ITEM_RECIPES.map((r) => {
      const def = ITEMS[r.result], ok = r.mats.every((m) => haveN(m.id) >= m.n);
      return '<div class="cf-info2"><div style="display:flex;align-items:center;gap:12px"><div class="cf-ic">' + iconHtml(def, 40) + '</div><div class="cf-info"><div class="cf-nm">' + esc(def.name) + ' · 보유 ' + haveN(r.result) + '</div><div class="cf-sub">체력 ' + Math.round(def.heal * 100) + '% 회복</div></div></div>' +
        r.mats.map((m) => { const d = ITEMS[m.id], n = haveN(m.id); return '<div class="cf-mat"><div class="cf-ic sm">' + iconHtml(d, 34) + '</div><div class="cf-nm">' + esc(d.name) + '</div><div class="cf-cnt ' + (n >= m.n ? 'ok' : 'no') + '">' + n + ' / ' + m.n + '</div></div>'; }).join('') +
        '<button class="cf-btn" data-cf="item" data-id="' + r.id + '"' + (ok ? '' : ' disabled') + '>' + (ok ? '만들기' : '재료가 부족해요') + '</button></div>';
    }).join('');
    const old = craftEl.querySelector('.cf-body'), top = old ? old.scrollTop : 0;
    craftEl.innerHTML = '<div class="cf-box"><div class="cf-hd"><div class="ic">🩹</div><h2>아이템 제작</h2><div class="cf-x" data-cclose="1">✕</div></div><div class="cf-body list">' + rows + '</div></div>';
    craftEl.querySelector('.cf-body').scrollTop = top;
  }
  function tickCraft() {   // 열려 있는 동안: 상태가 바뀌었으면 다시 그리고, 아니면 막대·남은 시간만 갱신
    if (!craftOn) return;
    if (craftKey() !== craftShown) { renderCraft(); return; }
    if (craftMode === 'item' || !craftState || craftLeft() <= 0) return;
    const r = craftRec(craftState.id), total = r && r.time ? r.time * 1000 : 30000, left = craftLeft();
    const bar = craftEl.querySelector('.cf-bar i'), tx = craftEl.querySelector('.cf-left');
    if (bar) bar.style.width = Math.min(100, Math.max(0, 100 * (1 - left / total))) + '%';
    if (tx) tx.textContent = '남은 시간 ' + Math.ceil(left / 1000) + '초';
  }
  craftEl.addEventListener('click', (e) => {
    const t = e.target;
    if (!(t instanceof Element)) return;
    if (performance.now() - craftOpenT < 400) return;   // 창을 연 그 터치의 click 이 바로 닫기로 처리되는 것 방지
    if (t === craftEl || t.closest('[data-cclose]')) { closeWin(); return; }
    const b = t.closest('[data-cf]');
    if (!b || b.disabled) return;
    const a = b.getAttribute('data-cf'), id = b.getAttribute('data-id');
    if (a === 'cat') { craftCat = id; renderCraft(); }
    else if (a === 'open') { craftView = id; renderCraft(); }
    else if (a === 'back') { craftView = null; renderCraft(); }
    else if (a === 'start') socket.emit('craft:start', { id });
    else if (a === 'claim') socket.emit('craft:claim');
    else if (a === 'item') socket.emit('item:craft', { id });
  });
  function openItemCraft() { openCraft('item'); }
  function openCraft(mode) {
    if (redBlock()) return;
    craftMode = mode === 'item' ? 'item' : 'weapon';
    closeChiefTalk();
    closeTrade();
    closeQuest();
    winEl.style.display = 'none';
    scrEl.classList.remove('open', 'show');
    craftOn = true;
    craftOpenT = performance.now();
    craftView = null;
    craftCat = null;   // 열 때마다 내 직업의 첫 분류부터
    renderCraft();
    craftEl.style.display = 'flex';
    clearInterval(craftTimer);
    craftTimer = setInterval(tickCraft, 250);
    if (!uiOpen) {
      uiOpen = true;
      document.body.classList.add('uw-open');
      for (const k in keys) keys[k] = false;
      jumpHeld = false;
      try { if (document.pointerLockElement) document.exitPointerLock(); } catch (err) { /* 무시 */ }
    }
  }
  function closeCraft() {
    craftOn = false;
    clearInterval(craftTimer);
    craftEl.style.display = 'none';
  }

  // ---------- 화면 크기에 맞춰 터치 UI 크기 조절 ----------
  function applyUiScale() {
    if (!touchMode) return;
    uiScale = computeUiScale();
    document.documentElement.style.setProperty('--ui', String(uiScale));

    // 아래 가운데 패널: 조이스틱과 오른쪽 버튼 사이 공간에 맞춤
    const reserve = Math.max(26 + 130 * uiScale, 200 * uiScale) + 12;
    const wScreen = Math.max(220 * uiScale, Math.min(420 * uiScale, window.innerWidth - 2 * reserve));
    bottomWrap.style.width = (wScreen / uiScale) + 'px';

    // 나침반: 화면 폭의 40%까지
    compass.style.width = Math.min(420, (window.innerWidth * 0.4) / uiScale) + 'px';
    compass.style.transform = 'translateX(-50%) scale(' + uiScale + ')';
    compass.style.transformOrigin = 'center top';
  }
  window.addEventListener('resize', applyUiScale);
  window.addEventListener('orientationchange', applyUiScale);
  applyUiScale();

  // ---------- 다른 플레이어 ----------
  const remotes = new Map();

  // 다른 사람이 연 문도 같이 보이게 (서버가 전달)
  socket.on('doors', (list) => { if (Array.isArray(list)) for (const i of list) setDoorOpen(i, true); });
  socket.on('door', (d) => { if (d) setDoorOpen(d.i, d.open); });
  socket.emit('doors?');

  socket.on('state', (data) => {
    const list = normalizePlayers(data);
    const seen = new Set();

    for (const rawPlayer of list) {
      const p = parsePlayer(rawPlayer);

      if (
        !p ||
        p.id == null ||
        !Number.isFinite(Number(p.x)) ||
        !Number.isFinite(Number(p.z))
      ) {
        continue;
      }

      const pid = p.id;
      const x = Number(p.x);
      const y = Number(p.y) || 0;
      const z = Number(p.z);
      const ry = Number(p.ry) || 0;

      if (String(pid) === String(id)) continue;

      seen.add(pid);

      let remote = remotes.get(pid);

      if (!remote) {
        remote = {
          g: makeAvatar(p.nick || '플레이어', 0xffa040),
          t: { x, y, z, ry }
        };

        remote.g.position.set(x, y, z);
        scene.add(remote.g);
        remotes.set(pid, remote);
        setRemoteWeapon(remote.g.userData.rig, p.eq, true);   // 처음 보이는 순간에 이미 들고 있으면 모션 없이 든 상태로
        remote.gm = -1;
      } else if (!!p.eq !== !!remote.eq) {
        setRemoteWeapon(remote.g.userData.rig, p.eq);          // 장착/해제 모션 재생
      }

      if (remote.gm !== p.gm) { remote.gm = p.gm; setOutfit(remote.g, { armor: !!(p.gm & 1), pants: !!(p.gm & 2), mask: !!(p.gm & 4096) }); setWeaponKind(remote.g.userData.rig, (() => { const wid = WEAPON_IDS[((p.gm & 4095) >> 2) - 1]; return (wid && ITEMS[wid] && ITEMS[wid].weapon) || 'wooden_sword'; })()); }   // 다른 플레이어가 입은 옷
      remote.eq = !!p.eq;
      remote.g.userData.ninja = !!(p.gm & 16384) && !p.dead;
      if (p.dead && !remote.dead) remote.side = Math.random() < 0.5 ? -1 : 1;   // 쓰러지는 쪽
      remote.dead = !!p.dead;
      remote.nick = p.nick || '플레이어';
      const red = !!(p.gm & 32768);
      if (red !== !!remote.red) {
        remote.red = red;
        const old = remote.g.children[1];
        remote.g.remove(old); old.material.map.dispose(); old.material.dispose();
        const label = makeLabel(red ? '' : remote.nick, '#fff');
        if (red) crumpleLabel(label);
        remote.g.add(label); remote.g.children.splice(remote.g.children.indexOf(label), 1); remote.g.children.splice(1, 0, label);
      }
      remote.level = p.level || 1;
      remote.t = { x, y, z, ry };
    }

    for (const [pid, remote] of remotes) {
      if (!seen.has(pid)) {
        scene.remove(remote.g);
        remotes.delete(pid);
      }
    }
  });

  // 다른 플레이어의 평타 모션 (서버가 장착·쿨다운을 검사한 뒤 전달)
  socket.on('orb', (d) => {   // 내 마나 구체: 서버가 쏘기로 확정했을 때만 (마나가 모자라면 안 옴). 지팡이를 휘두르는 순간에 맞춰 나가요
    if (!orbFx || !d || !Number.isFinite(d.d)) return;
    setTimeout(() => { try { orbFx.spawn(myAvatar.position.x, myAvatar.position.y + 1.7, myAvatar.position.z, me.ry, d.d); } catch (err) { /* 무시 */ } }, 130);
  });
  socket.on('mp', (d) => {   // 마나 (쓰고 회복하는 값은 서버가 정해요)
    if (!d || !Number.isFinite(d.mp) || !Number.isFinite(d.max) || d.max <= 0) return;
    PLAYER.mp = d.mp; PLAYER.mpMax = d.max;
    const mbar = bui.querySelector('.mp .hpmp-in i'), mtxt = bui.querySelector('.mp .hpmp-in span');
    if (mbar) mbar.style.width = pct(d.mp, d.max) + '%';
    if (mtxt) mtxt.textContent = fmt(Math.floor(d.mp)) + ' / ' + fmt(d.max);
    if (scrEl.classList.contains('open')) renderScr();
  });
  socket.on('ad', (d) => { if (d && Number.isFinite(d.d)) arrowRange = d.d; });   // 내 화살이 날아갈 거리
  socket.on('atk', (d) => {
    const remote = d && remotes.get(d.id);
    if (remote) startWeaponAttack(remote.g.userData.rig, true, d.s);
    if (remote && d.o && orbFx) {   // 다른 플레이어(마법사)의 마나 구체
      const ry = Number.isFinite(d.ry) ? d.ry : remote.g.rotation.y;
      setTimeout(() => { try { orbFx.spawn(remote.g.position.x, remote.g.position.y + 1.7, remote.g.position.z, ry, d.d); } catch (err) { /* 무시 */ } }, 130);
    }
    if (remote && d.b && arrowFx) {   // 다른 플레이어가 활을 쏨
      const ry = Number.isFinite(d.ry) ? d.ry : remote.g.rotation.y;
      setTimeout(() => { try { arrowFx.spawn(remote.g.position.x, remote.g.position.y + 1.7, remote.g.position.z, ry, d.d); } catch (err) { /* 무시 */ } }, 110);
    }
  });

  socket.on('correct', (p) => {
    if (!p) return;

    if (Number.isFinite(p.x)) me.x = p.x;
    if (Number.isFinite(p.z)) me.z = p.z;
  });

  // ---------- 스킬 (E / R / T) ----------
  // E·R·T 세 칸에는 스킬 창에서 배운 스킬을 아무 칸에나 장착할 수 있어요 (서버가 칸 정보를 보내줘요: 'skills' 이벤트).
  // 실제 피해·범위·쿨타임 확정은 서버(server.js 'skill' + goblin-ai.mjs SKILLS). 여기는 입력·모션·이펙트·쿨타임 표시.
  const SKILL_SLOTS = [
    { key: 'Q', id: 'dash', name: '대쉬', cd: 1, img: '/ui/dash_btn.png' },   // 대쉬는 아래 "대쉬 (Q)" 구역 참고
    { key: 'E', id: null, name: '없음', cd: 0 },   // cd = 쿨타임(초). 장착한 스킬의 값(items.mjs SKILL_INFO)을 따라가요
    { key: 'R', id: null, name: '없음', cd: 0 },
    { key: 'T', id: null, name: '없음', cd: 0 },
  ];
  const SKILLBAR_PC_SCALE = 2.5;  // 컴퓨터(키보드 모드)에서 스킬 칸 크기 배율. 화면 높이를 넘지 않게 자동으로 줄여요
  const skillReadyAt = {};        // 스킬 id -> 다시 쓸 수 있는 시각(performance.now 기준)
  let refreshSkillBar = null;   // 스킬 칸 이름 갱신 (아래 스킬 칸 만들 때 채움)
  function applySlots() {   // 서버가 알려준 장착 정보를 E·R·T 칸에 반영
    for (const k of SKILL_SLOT_KEYS) {
      const def = SKILL_SLOTS.find((x) => x.key === k), id = slotSkills[k], info = id && SKILL_INFO[id];
      def.id = info ? id : null;
      def.name = info ? info.name : '없음';
      def.cd = info ? info.cd : 0;
    }
    if (refreshSkillBar) refreshSkillBar();
  }
  // 지금 있는 곳의 바닥 높이 (피라미드·동굴 안에서는 그 안쪽 바닥)
  const floorY = (x, z) => (curPyr && pyr) ? pyr.layout.Y : (curCave && cave) ? cave.layout.floorAt(x, z) : groundY(x, z);
  const fxT = Object.assign(Object.create(T), { height: floorY });
  const fxInside = {
    headroom: (x, z) => {   // 천장까지 남은 높이 (밖이면 무한)
      const l = (curPyr && pyr) ? pyr.layout : (curCave && cave) ? cave.layout : null;
      return l && l.ceilAt ? l.ceilAt(x, z) - l.floorAt(x, z) : Infinity;
    },
    clamp: (x, y, z) => {
      const l = (curPyr && pyr) ? pyr.layout : (curCave && cave) ? cave.layout : null;
      return l ? l.clampCamera(x, y, z) : null;
    },
  };
  let awakenMod = null, awakenFx = null, tally = { kill: {}, use: {} };
  import('./awaken-fx.js').then((m) => { awakenMod = m; awakenFx = m.createAwakenFx(fxScene, floorY, fxInside); }).catch((err) => console.error('각성 이펙트 로드 실패:', err));
  let slamFxMine = null, slamFxRemote = null;   // 내려찍기 연출 (노란 네모 + 땅 조각). 남의 것은 따로
  import('./slam-fx.js')
    .then((m) => {
      const o = { size: SLAM.SIZE, telegraph: SLAM.DELAY, colors: { fill: 0xffc21a, inner: 0xffe36a, edge: 0xffd23a }, ground: groundAt };
      slamFxMine = m.createSlamFx(fxScene, fxT, o);
      slamFxRemote = m.createSlamFx(fxScene, fxT, o);
    })
    .catch((err) => console.error('내려찍기 이펙트 로드 실패:', err));
  let mobFx = null;   // 몬스터 나약함(검은 기운)·실명(노란 빛) 표시 + 마법사 광휘 스킬 연출
  import('./mob-status-fx.js')
    .then((m) => { mobFx = m.createMobStatusFx(fxScene, fxT, socket, { charge: RADIANCE.CHARGE, range: RADIANCE.RANGE }); })
    .catch((err) => console.error('몬스터 상태이상 이펙트 로드 실패:', err));
  let skillFx = null;   // (이름 주의: 게임 루프 안에 fx 라는 다른 변수가 있어서 skillFx 로 씀)
  import('./skill-fx.js')
    .then((m) => { skillFx = m.createSkillFx(fxScene); })
    .catch((err) => console.error('스킬 이펙트 로드 실패:', err));

  // ---------- 직업 ----------
  socket.on('job', (d) => {
    myJob = d && JOBS[d.job] ? d.job : null;
    applySlots();
    if (scrEl.classList.contains('open')) renderScr();
  });
  // 직업 기본 스킬 이펙트 (강타·파이어볼·돌진)
  let jobSkillFx = null;
  import('./job-skill-fx.js')
    .then((m) => { jobSkillFx = m.createJobSkillFx(fxScene); })
    .catch((err) => console.error('직업 스킬 이펙트 로드 실패:', err));
  let jobFx = null;
  import('./job-fx.js')
    .then((m) => { jobFx = m.createJobFx(fxScene, fxT); })
    .catch((err) => console.error('직업 스킬 이펙트 로드 실패:', err));
  socket.on('jobfx', (d) => {   // 다른 플레이어의 직업 스킬 (이펙트)
    const remote = d && remotes.get(d.id);
    if (!remote || !jobFx) return;
    try { jobFx.play(d.skill, remote.g.position.x, remote.g.position.y, remote.g.position.z, Number.isFinite(d.ry) ? d.ry : remote.g.rotation.y); } catch (err) { console.error('직업 스킬 이펙트 오류:', err); }
  });

  // ---------- 대쉬 (Q) ----------
  // 이동 입력 방향(앞·옆·뒤 아무 쪽이나)으로 5m 를 0.18초 만에 돌진. 입력이 없으면 바라보는 앞쪽. 쿨타임 1초.
  // 이동은 일반 이동과 같은 충돌(나무·바위·건물·방 벽)을 적용해요. 서버는 쿨타임만 확인하고 다른 플레이어에게 이펙트를 알려줘요.
  const DASH = { dist: 5, time: 0.18, cd: 1.0 };
  const dashProfile = (u) => u * (1.4 - 0.4 * u);   // 시작이 빠르고 끝이 부드러운 이동 곡선 (skill-fx.js 의 dashProfile 과 같게)
  let dashT = 0;                       // 남은 대쉬 시간(초). 0 이면 대쉬 중 아님
  let dashDistCur = DASH.dist, dashTimeCur = DASH.time;   // 지금 이동 중인 대쉬의 거리·시간 (Q 대쉬는 기본값, 도적 돌진은 더 길고 순식간)
  let dashDX = 0, dashDZ = 1;          // 대쉬 방향 (월드, 길이 1)
  let dashPitch = 0, dashRoll = 0;     // 몸 기울기 목표 (앞으로 숙임 / 옆으로 기움)
  let dashLean = 0;                    // 기울기 적용 정도 (0~1, 부드럽게 변함)
  let dashInX = 0, dashInZ = 0, dashInLen = 0;   // 이번 프레임 이동 입력 (게임 루프가 매번 갱신)
  let fovKick = 0;                     // 대쉬할 때 시야각을 살짝 넓혀 속도감을 줌
  const baseFov = camera.fov;
  myAvatar.rotation.order = 'YXZ';     // 몸 기울기(앞/옆)를 좌우 회전 위에 얹기 위해

  function startDash() {
    const now = performance.now();
    if (uiOpen || dead || held || dashT > 0 || now < (skillReadyAt.dash || 0)) return;
    let dx, dz;
    if (dashInLen > 0.01) { dx = dashInX / dashInLen; dz = dashInZ / dashInLen; }
    else { dx = Math.sin(me.ry); dz = Math.cos(me.ry); }
    dashDX = dx; dashDZ = dz; dashDistCur = DASH.dist; dashTimeCur = DASH.time; dashT = dashTimeCur;
    skillReadyAt.dash = now + DASH.cd * 1000;
    if (shiftLock) {   // 시점 고정: 바라보는 방향 기준으로 앞/옆 기울기 계산
      dashPitch = 0.5 * (dx * Math.sin(me.ry) + dz * Math.cos(me.ry));
      dashRoll = -0.5 * (dx * Math.cos(me.ry) - dz * Math.sin(me.ry));
    } else { dashPitch = 0.5; dashRoll = 0; }   // 아니면 대쉬 방향으로 몸을 돌리니까 항상 앞으로 숙임
    socket.emit('dash', { dx, dz });
    if (skillFx) { try { skillFx.playDash(me.x, me.y, me.z, dx, dz); } catch (err) { console.error('대쉬 이펙트 오류:', err); } }
  }

  // 다른 플레이어의 대쉬 (이펙트)
  socket.on('dashfx', (d) => {
    const remote = d && remotes.get(d.id);
    if (!remote || !skillFx) return;
    try { skillFx.playDash(remote.g.position.x, remote.g.position.y, remote.g.position.z, d.dx, d.dz); } catch (err) { console.error('대쉬 이펙트 오류:', err); }
  });

  // ---------- 직업 기본 스킬 상태 ----------
  let ph = null;   // 팬텀 스트라이크 진행 상태
  let rushWind = 0;                        // 돌진 자세를 잡는 남은 시간(초). 이 동안은 움직일 수 없어요
  let fbCast = null, msCast = null;        // 서버가 사거리를 알려주면 이어서 그리는 파이어볼·다중 발사 (시전 시각·위치를 기억)
  const myMana = () => (Number.isFinite(PLAYER.mp) ? PLAYER.mp : 0);
  const SK_DENY = { warrior: '검사는 마법 스킬을 쓸 수 없어요', mage: '마법사는 검 스킬을 쓸 수 없어요' };

  function startRush() {   // 돌진: RUSH.WINDUP 초 자세 → 앞으로 RUSH.DIST m 를 순식간에 이동 (대쉬와 같은 충돌 검사)
    rushWind = RUSH.WINDUP;
    if (jobSkillFx) { try { jobSkillFx.rushWind(me.x, me.y, me.z, me.ry, RUSH.WINDUP); } catch (err) { console.error('돌진 이펙트 오류:', err); } }
    const ry = me.ry;
    setTimeout(() => {
      rushWind = 0;
      if (dead || held) return;
      const x0 = me.x, z0 = me.z, y0 = me.y;
      dashDX = Math.sin(ry); dashDZ = Math.cos(ry);
      dashDistCur = RUSH.DIST; dashTimeCur = 0.09; dashT = dashTimeCur;
      dashPitch = 0.5; dashRoll = 0;
      setTimeout(() => { if (jobSkillFx) { try { jobSkillFx.rushDash(x0, z0, me.x, me.z, y0); } catch (err) { console.error('돌진 이펙트 오류:', err); } } }, dashTimeCur * 1000 + 40);
    }, RUSH.WINDUP * 1000);
  }

  function useSkill(key) {
    const def = SKILL_SLOTS.find((s) => s.key === key);
    if (!def) return;
    if (uiOpen || dead || held || rushWind > 0 || ph) return;
    if (key === 'Q') { startDash(); return; }   // 대쉬는 검이 없어도 됨
    if (!def.id) { toast('비어 있는 스킬 칸이에요'); return; }
    if (!skillAllowed(myJob, def.id)) { toast(SK_DENY[myJob] || '지금 직업으로는 쓸 수 없는 스킬이에요'); return; }
    if (def.id === 'desert_bless') {   // 사막의 가호: 무기를 안 들어도, 활을 들어도 쓸 수 있는 버프 (효과·모래 회오리는 서버가 알려줘요)
      if ((skillReadyAt[def.id] || 0) - performance.now() > 0) return;
      skillReadyAt[def.id] = performance.now() + def.cd * 1000;
      socket.emit('skill', { id: 'desert_bless' });
      return;
    }
    if (def.id === 'sand_vortex' || def.id === 'sandstorm') {   // 모래 스킬: 무기 없이도 사용 (이펙트는 서버의 'sandfx' 로)
      if ((skillReadyAt[def.id] || 0) - performance.now() > 0) return;
      skillReadyAt[def.id] = performance.now() + def.cd * 1000;
      if (isWeaponEquipped(myRig) && gearEq.weapon !== 'wooden_bow') startWeaponSkill(myRig, 'cast');
      socket.emit('skill', { id: def.id });
      return;
    }
    if (!isWeaponEquipped(myRig)) return;   // 무기를 안 들고 있으면 아무 일도 안 함 (안내 메시지 없음)
    const bowOn = gearEq.weapon === 'wooden_bow';
    if (def.id === 'multishot' ? !bowOn : bowOn) return;   // 다중 발사는 활로만, 나머지 스킬은 활로 못 써요
    const left = (skillReadyAt[def.id] || 0) - performance.now();
    if (left > 0) return;   // 쿨타임 중에는 아무 일도 안 함 (칸에 남은 시간이 표시됨)
    const px = myAvatar.position.x, py = myAvatar.position.y, pz = myAvatar.position.z;
    const cool = () => { skillReadyAt[def.id] = performance.now() + def.cd * 1000; };
    if (def.id === 'phantom') {
      cool(); ph = { t: PHANTOM.DASH_MAX, state: 'dash', ghost: 0 };
      socket.emit('skill', { id: def.id });
    } else if (def.id === 'final_slash') {
      if (!startWeaponSkill(myRig, 'final')) return;
      cool(); rushWind = 1.8;   // 연출 동안 제자리
      socket.emit('skill', { id: def.id });
      if (awakenFx) awakenFx.finalSlash(myAvatar, px, py, pz, me.ry, FINAL_SLASH.RADIUS);
    } else if (def.id === 'meteor') {
      if (!startWeaponSkill(myRig, 'cast')) return;
      cool();
      socket.emit('skill', { id: def.id });
      if (awakenFx) awakenFx.meteor(px, py, pz, METEOR.RADIUS);
    } else if (def.id === 'sweep') {
      if (!startWeaponSweep(myRig)) return;          // 장착/해제 모션 중이면 못 씀 (쿨타임도 안 씀)
      cool();
      socket.emit('skill', { id: 'sweep' });
      if (skillFx) { try { skillFx.play('sweep', px, py, pz, me.ry); } catch (err) { console.error('스킬 이펙트 오류:', err); } }
    } else if (def.id === 'smash') {   // 강타: 검을 위에서 아래로 내리침
      if (!startWeaponSkill(myRig, 'smash')) return;
      cool();
      socket.emit('skill', { id: 'smash' });
      if (jobSkillFx) { try { jobSkillFx.smash(px, py, pz, me.ry); } catch (err) { console.error('강타 이펙트 오류:', err); } }
    } else if (def.id === 'slam') {   // 내려찍기: 노란 네모가 뜨고 SLAM.DELAY 초 뒤 땅을 찍음 (피해는 서버가 확정)
      if (!startWeaponSlam(myRig)) return;
      cool();
      socket.emit('skill', { id: 'slam' });
      if (slamFxMine) { try { slamFxMine.start(me.x, me.z, me.ry); } catch (err) { console.error('내려찍기 이펙트 오류:', err); } }
    } else if (def.id === 'radiance') {   // 광휘: 빛을 모았다가 사방으로 터뜨려요 (피해·실명은 서버가 확정)
      cool();
      socket.emit('skill', { id: 'radiance' });
      if (mobFx) { try { mobFx.radiance(px, py, pz); } catch (err) { console.error('광휘 이펙트 오류:', err); } }
    } else if (def.id === 'fireball') {   // 파이어볼: 마나를 쓰고, 앞에 빨간 마법진 → 불덩이 (사거리는 서버가 'fbd' 로 알려줘요)
      if (myMana() < FIREBALL.MP) { toast('마나가 부족해요'); return; }
      if (!startWeaponSkill(myRig, 'cast')) return;
      cool();
      fbCast = { t: performance.now(), x: px, y: py, z: pz, ry: me.ry };
      socket.emit('skill', { id: 'fireball' });
    } else if (def.id === 'rush') {   // 돌진
      if (!startWeaponSkill(myRig, 'rush')) return;
      cool();
      socket.emit('skill', { id: 'rush' });
      startRush();
    } else if (def.id === 'multishot') {   // 다중 발사: 화살 3발 (사거리는 서버가 'msd' 로 알려줘요)
      if (!startWeaponSkill(myRig, 'multishot')) return;
      cool();
      msCast = { t: performance.now(), x: px, y: py, z: pz, ry: me.ry };
      socket.emit('skill', { id: 'multishot' });
    }
  }
  socket.on('fbd', (d) => {   // 내 파이어볼이 날아갈 거리
    if (!fbCast || !jobSkillFx || !d) return;
    const el = (performance.now() - fbCast.t) / 1000, c0 = fbCast; fbCast = null;
    try { jobSkillFx.fireball(c0.x, c0.y, c0.z, c0.ry, d.d, Math.max(0.05, FIREBALL.CHARGE - el), FIREBALL.SPEED); } catch (err) { console.error('파이어볼 이펙트 오류:', err); }
  });
  const shootMulti = (x, y, z, ry, ds, delay) => {   // 화살 3발: 정면 + 양옆으로 벌어져 나감
    const mid = (MULTISHOT.COUNT - 1) / 2;
    setTimeout(() => {
      if (!arrowFx) return;
      for (let i = 0; i < MULTISHOT.COUNT; i++) {
        try { arrowFx.spawn(x, y + 1.7, z, ry + (i - mid) * MULTISHOT.SPREAD_DEG * Math.PI / 180, ds && Number.isFinite(ds[i]) ? ds[i] : null); } catch (err) { /* 무시 */ }
      }
    }, Math.max(0, delay * 1000));
  };
  socket.on('msd', (d) => {   // 내 다중 발사 화살이 날아갈 거리들
    if (!msCast || !d) return;
    const el = (performance.now() - msCast.t) / 1000, c0 = msCast; msCast = null;
    shootMulti(c0.x, c0.y, c0.z, c0.ry, d.d, MULTISHOT.LAUNCH - el);
  });

  // 다른 플레이어가 쓴 스킬 (모션 + 이펙트)
  socket.on('phantom', (d) => {
    const remote = d && remotes.get(d.id), mine = d && d.id === socket.id;
    const obj = mine ? myAvatar : remote && remote.g;
    if (!obj) return;
    if (awakenFx) {
      const ax = d.x - obj.position.x, az = d.z - obj.position.z, al = Math.hypot(ax, az) || 1;
      awakenFx.phantom(obj, d.x, floorY(d.x, d.z), d.z, ax / al, az / al, mine);
    }
    if (!mine) return;
    const dx = d.x - me.x, dz = d.z - me.z, len = Math.hypot(dx, dz) || 1, ux = dx / len, uz = dz / len;
    ph = null; rushWind = 3.0;
    setTimeout(() => {
      if (dead || held) return;
      // 몬스터 뒤로 (벽 충돌 검사를 하는 대쉬로 이동) → 등 돌리고 1초 포즈
      dashDX = ux; dashDZ = uz; dashDistCur = len + 3; dashTimeCur = 0.05; dashT = dashTimeCur;
      dashPitch = 0; dashRoll = 0;
      me.ry = Math.atan2(ux, uz);
    }, 1100);
  });
  socket.on('skillfx', (d) => {
    const remote = d && remotes.get(d.id);
    if (!remote) return;
    const rig = remote.g.userData.rig, rp = remote.g.position;
    const ry = Number.isFinite(d.ry) ? d.ry : remote.g.rotation.y;
    if (d.skill === 'final_slash') {
      startWeaponSkill(rig, 'final', true);
      if (awakenFx) awakenFx.finalSlash(remote.g, d.x, d.y, d.z, ry, FINAL_SLASH.RADIUS);
    } else if (d.skill === 'meteor') {
      startWeaponSkill(rig, 'cast', true);
      if (awakenFx) awakenFx.meteor(d.x, d.y, d.z, METEOR.RADIUS);
    } else if (d.skill === 'slam') {   // 다른 플레이어의 내려찍기
      startWeaponSlam(rig, true);
      if (slamFxRemote && Number.isFinite(d.x) && Number.isFinite(d.z) && Number.isFinite(d.ry)) { try { slamFxRemote.start(d.x, d.z, d.ry); } catch (err) { console.error('내려찍기 이펙트 오류:', err); } }
    } else if (d.skill === 'radiance') {   // 다른 플레이어의 광휘
      if (mobFx && Number.isFinite(d.x) && Number.isFinite(d.z)) { try { mobFx.radiance(d.x, Number.isFinite(d.y) ? d.y : rp.y, d.z); } catch (err) { console.error('광휘 이펙트 오류:', err); } }
    } else if (d.skill === 'smash') {
      startWeaponSkill(rig, 'smash', true);
      if (jobSkillFx) { try { jobSkillFx.smash(rp.x, rp.y, rp.z, remote.g.rotation.y); } catch (err) { console.error('강타 이펙트 오류:', err); } }
    } else if (d.skill === 'fireball') {
      startWeaponSkill(rig, 'cast', true);
      if (jobSkillFx) { try { jobSkillFx.fireball(rp.x, rp.y, rp.z, ry, d.d, FIREBALL.CHARGE, FIREBALL.SPEED); } catch (err) { console.error('파이어볼 이펙트 오류:', err); } }
    } else if (d.skill === 'rush') {
      startWeaponSkill(rig, 'rush', true);
      if (jobSkillFx) {
        const x0 = rp.x, z0 = rp.z, y0 = rp.y;
        try { jobSkillFx.rushWind(x0, y0, z0, ry, RUSH.WINDUP); } catch (err) { console.error('돌진 이펙트 오류:', err); }
        setTimeout(() => { try { jobSkillFx.rushDash(x0, z0, x0 + Math.sin(ry) * RUSH.DIST, z0 + Math.cos(ry) * RUSH.DIST, y0); } catch (err) { console.error('돌진 이펙트 오류:', err); } }, RUSH.WINDUP * 1000);
      }
    } else if (d.skill === 'multishot') {
      startWeaponSkill(rig, 'multishot', true);
      shootMulti(rp.x, rp.y, rp.z, ry, d.d, MULTISHOT.LAUNCH);
    } else if (d.skill === 'sweep') {
      startWeaponSweep(rig, true);
      if (skillFx) { try { skillFx.play('sweep', rp.x, rp.y, rp.z, remote.g.rotation.y); } catch (err) { console.error('스킬 이펙트 오류:', err); } }
    }
  });

  // 화면의 스킬 칸 (참고 이미지 스타일, 오른쪽 끝 화면 가운데 위쪽)
  {
    const bar = document.createElement('div');
    bar.className = 'skillbar';
    if (!touchMode) {
      const fit = () => bar.style.setProperty('--sk', String(Math.max(1, Math.min(SKILLBAR_PC_SCALE, (window.innerHeight * 0.85) / (56 * 3 + 12)))));
      fit();
      window.addEventListener('resize', fit);
    }
    const slotEls = SKILL_SLOTS.map((def) => {
      const el = document.createElement('div');
      const isDash = !!def.img;   // 대쉬는 스킬 칸이 아니라 따로 둔 둥근 버튼 (모바일: 오른쪽 아래 버튼 묶음의 빈 자리 / 컴퓨터: 같은 위치에 1.5배)
      el.className = isDash ? 'tbtn dash' + (touchMode ? '' : ' pc') : 'skill-slot';
      el.innerHTML = (isDash && touchMode ? '' : '<i class="k">' + def.key + '</i>') + '<b class="n' + (def.name.length > 2 ? ' s' : '') + '">' + def.name + '</b><div class="cdc"><div class="cdv"></div></div><em class="cdn"></em>';
      el.addEventListener('pointerdown', (e) => { e.preventDefault(); el.classList.add('press'); useSkill(def.key); });
      const up = () => el.classList.remove('press');
      el.addEventListener('pointerup', up);
      el.addEventListener('pointercancel', up);
      el.addEventListener('pointerleave', up);
      (isDash ? (touchMode ? document.querySelector('.tgroup') || document.body : document.body) : bar).appendChild(el);
      return { def, el, cdv: el.querySelector('.cdv'), cdn: el.querySelector('.cdn') };
    });
    document.body.appendChild(bar);
    refreshSkillBar = () => {   // R 칸에 스킬을 장착/해제하면 칸에 보이는 이름도 바꿈
      for (const sl of slotEls) {
        const n = sl.el.querySelector('.n');
        if (n && n.textContent !== sl.def.name) { n.textContent = sl.def.name; n.className = 'n' + (sl.def.name.length > 2 ? ' s' : ''); }
      }
    };
    refreshSkillBar();
    setInterval(() => {   // 쿨타임 표시 (아래에서 위로 줄어드는 어두운 막 + 남은 초)
      const now = performance.now();
      for (const s of slotEls) {
        const left = s.def.id ? (skillReadyAt[s.def.id] || 0) - now : 0;
        if (left > 0) {
          s.el.classList.add('cool');
          s.cdv.style.height = Math.min(100, (left / (s.def.cd * 1000)) * 100) + '%';
          s.cdn.textContent = Math.ceil(left / 1000);
        } else if (s.el.classList.contains('cool')) {
          s.el.classList.remove('cool');
          s.cdv.style.height = '0';
          s.cdn.textContent = '';
        }
      }
    }, 100);
  }

  // ---------- 게임 루프 ----------
  // ---------- 고블린 (서버가 위치·전투를 정하고, 여기서는 받아서 그림) ----------
  // goblin.mjs 를 못 불러와도 게임 자체는 그대로 돌아가요.
  let goblins = null;
  let lastGob = [];
  import('./goblin.mjs')
    .then((m) => {
      goblins = m.createGoblinWorld({ scene, camera, T, WATER_LEVEL });
      goblins.onSnapshot(lastGob);
    })
    .catch((err) => console.error('고블린 로드 실패:', err));
  socket.on('gob', (list) => {
    lastGob = Array.isArray(list) ? list : [];
    if (goblins) goblins.onSnapshot(lastGob);
  });

  // ---------- 토끼 (평원 초반부, 먼저 건드리기 전엔 공격하지 않음) ----------
  // rabbit.mjs 를 못 불러와도 게임 자체는 그대로 돌아가요.
  let marlins = null, lastMar = [];
  import('./marlin.mjs')
    .then((m) => { marlins = m.createMarlinWorld({ scene }); marlins.onSnapshot(lastMar); })
    .catch((err) => console.error('청새치 로드 실패:', err));
  socket.on('mar', (list) => { lastMar = Array.isArray(list) ? list : []; if (marlins) marlins.onSnapshot(lastMar); });

  let rabbits = null;
  let lastRab = [];
  import('./rabbit.mjs')
    .then((m) => {
      rabbits = m.createRabbitWorld({ scene, camera, T, WATER_LEVEL });
      rabbits.onSnapshot(lastRab);
    })
    .catch((err) => console.error('토끼 로드 실패:', err));
  socket.on('rab', (list) => {
    lastRab = Array.isArray(list) ? list : [];
    if (rabbits) rabbits.onSnapshot(lastRab);
  });

  // ---------- 슬라임 (슬라임 고원, 먼저 다가가면 쫓아옴) ----------
  // slime.mjs 를 못 불러와도 게임 자체는 그대로 돌아가요.
  let slimes = null;
  let lastSli = [];
  import('./slime.mjs')
    .then((m) => {
      slimes = m.createSlimeWorld({ scene, camera, T, WATER_LEVEL });
      slimes.onSnapshot(lastSli);
    })
    .catch((err) => console.error('슬라임 로드 실패:', err));
  socket.on('sli', (list) => {
    lastSli = Array.isArray(list) ? list : [];
    if (slimes) slimes.onSnapshot(lastSli);
  });

  // ---------- 고릴라 (정글, 사람을 보면 가슴을 두드린 뒤 네 발로 달려옴) ----------
  // gorilla.mjs 를 못 불러와도 게임 자체는 그대로 돌아가요.
  let gorillas = null, gorMod = null, gorErrShown = false;
  let lastGor = [];
  const gorError = (what, err) => {   // 고릴라 쪽에서 오류가 나면 화면에 한 번만 알려줘요 (원인 글 그대로)
    console.error(what, err);
    if (gorErrShown) return;
    gorErrShown = true;
    const stack = String((err && err.stack) || '').split('\n').slice(0, 3).join(' | ');
    const box = document.createElement('div');   // 사라지지 않는 빨간 오류 창 (누르면 닫혀요). 스크린샷으로 보내 주세요
    box.style.cssText = 'position:fixed;left:50%;top:70px;transform:translateX(-50%);z-index:99;max-width:92vw;padding:10px 14px;border-radius:8px;background:rgba(130,10,10,.94);color:#fff;font:600 14px/1.45 sans-serif;word-break:break-all;cursor:pointer';
    box.textContent = what + ' → ' + String((err && err.message) || err).slice(0, 220) + (stack ? '  [' + stack.slice(0, 300) + ']' : '') + '  (눌러서 닫기)';
    box.addEventListener('click', () => box.remove());
    document.body.appendChild(box);
  };
  import('./gorilla.mjs')
    .then((m) => {
      gorMod = m;
      gorillas = m.createGorillaWorld({ scene, camera, T, WATER_LEVEL });
      gorillas.onSnapshot(lastGor);
    })
    .catch((err) => { console.error('고릴라 로드 실패:', err); toast('고릴라 파일을 불러오지 못했어요 → ' + String((err && err.message) || err).slice(0, 140)); });   // 원인 글(404·export 이름 없음·문법 오류 등)을 그대로 보여줘요
  let gorZone = null;   // 지도에 칠할 고릴라 구역 { poly: [[x, z], ...], label: [x, z] } (서버가 알려줘요. 고릴라 개별 위치는 안 알려줘요)
  socket.on('gorzone', (z) => { gorZone = z && Array.isArray(z.poly) && z.poly.length ? z : null; });
  socket.on('gor', (list) => {
    lastGor = Array.isArray(list) ? list : [];
    if (gorillas) {
      try { gorillas.onSnapshot(lastGor); } catch (err) { gorError('고릴라를 만들다 오류', err); }
      if (gorMod && gorMod.lastGorillaError) gorError('고릴라 모델 오류 (대신 단순한 모양으로 보여요)', gorMod.lastGorillaError);
    }
  });

  // ---------- 자칼 (사막, 사람을 보면 울부짖은 뒤 무리로 달려와 물어뜯음) ----------
  // jackal.mjs 를 못 불러와도 게임 자체는 그대로 돌아가요.
  let jackals = null, jacMod = null, jacErrShown = false;
  let lastJac = [];
  const jacError = (what, err) => {
    console.error(what, err);
    if (jacErrShown) return;
    jacErrShown = true;
    toast(what + ' → ' + String((err && err.message) || err).slice(0, 120));
  };
  import('./jackal.mjs')
    .then((m) => {
      jacMod = m;
      jackals = m.createJackalWorld({ scene, camera, T, WATER_LEVEL });
      jackals.onSnapshot(lastJac);
    })
    .catch((err) => { console.error('자칼 로드 실패:', err); toast('자칼 파일을 불러오지 못했어요 → ' + String((err && err.message) || err).slice(0, 140)); });
  socket.on('jac', (list) => {
    lastJac = Array.isArray(list) ? list : [];
    if (jackals) {
      try { jackals.onSnapshot(lastJac); } catch (err) { jacError('자칼을 만들다 오류', err); }
      if (jacMod && jacMod.lastJackalError) jacError('자칼 모델 오류 (대신 단순한 모양으로 보여요)', jacMod.lastJackalError);
    }
  });

  // ---------- 전갈 (사막, 집게로 내려치고 맞으면 독) ----------
  // scorpion.mjs 를 못 불러와도 게임 자체는 그대로 돌아가요.
  let scorpions = null, scoMod = null, scoErrShown = false;
  let lastSco = [];
  const scoError = (what, err) => {
    console.error(what, err);
    if (scoErrShown) return;
    scoErrShown = true;
    toast(what + ' → ' + String((err && err.message) || err).slice(0, 120));
  };
  import('./scorpion.mjs')
    .then((m) => {
      scoMod = m;
      scorpions = m.createScorpionWorld({ scene, camera, T, WATER_LEVEL });
      scorpions.onSnapshot(lastSco);
    })
    .catch((err) => { console.error('전갈 로드 실패:', err); toast('전갈 파일을 불러오지 못했어요 → ' + String((err && err.message) || err).slice(0, 140)); });
  socket.on('sco', (list) => {
    lastSco = Array.isArray(list) ? list : [];
    if (scorpions) {
      try { scorpions.onSnapshot(lastSco); } catch (err) { scoError('전갈을 만들다 오류', err); }
      if (scoMod && scoMod.lastScorpionError) scoError('전갈 모델 오류 (대신 단순한 모양으로 보여요)', scoMod.lastScorpionError);
    }
  });

  // ---------- 미라 (사막, 모래 회오리 '사막의 가호'로 받는 피해 -50% · 주는 피해 +50%) ----------
  // mummy.mjs 를 못 불러와도 게임 자체는 그대로 돌아가요.
  let mummies = null, mumMod = null, mumErrShown = false;
  let lastMum = [];
  const mumError = (what, err) => {
    console.error(what, err);
    if (mumErrShown) return;
    mumErrShown = true;
    toast(what + ' → ' + String((err && err.message) || err).slice(0, 120));
  };
  import('./mummy.mjs')
    .then((m) => {
      mumMod = m;
      mummies = m.createMummyWorld({ scene, camera, T, WATER_LEVEL });
      mummies.onSnapshot(lastMum);
    })
    .catch((err) => { console.error('미라 로드 실패:', err); toast('미라 파일을 불러오지 못했어요 → ' + String((err && err.message) || err).slice(0, 140)); });
  socket.on('mum', (list) => {
    lastMum = Array.isArray(list) ? list : [];
    if (mummies) {
      try { mummies.onSnapshot(lastMum); } catch (err) { mumError('미라를 만들다 오류', err); }
      if (mumMod && mumMod.lastMummyError) mumError('미라 모델 오류 (대신 단순한 모양으로 보여요)', mumMod.lastMummyError);
    }
  });

  // ---------- 사막의 가호 (플레이어 스킬): 5초 동안 몸에 모래 회오리 + 노란 기운 (효과 계산은 서버, 여기는 모양만) ----------
  const blessAuras = new Map();   // 플레이어 id -> { aura, parent, left }
  function startBlessAura(pid, parent, sec) {
    const old = blessAuras.get(pid);
    if (old) { old.parent.remove(old.aura.group); old.aura.dispose(); }
    const aura = createSandAura({ height: 2.4, radius: 1.0, particles: 50 });
    parent.add(aura.group);
    aura.setOn(true);
    blessAuras.set(pid, { aura, parent, left: sec });
  }
  function stopBlessAura(pid) { const b = blessAuras.get(pid); if (b) b.left = 0; }
  function updateBlessAuras(dt) {
    for (const [pid, b] of blessAuras) {
      b.left -= dt;
      if (b.left <= 0) b.aura.setOn(false);
      b.aura.update(dt);
      if (b.left <= 0 && b.aura.level === 0) { b.parent.remove(b.aura.group); b.aura.dispose(); blessAuras.delete(pid); }
    }
  }
  let sandFx = null;
  import('./sand-skill-fx.js')
    .then((m) => { sandFx = m.createSandSkillFx(fxScene, floorY, { VORTEX: SAND_VORTEX, STORM: SANDSTORM }); })
    .catch((err) => console.error('모래 스킬 이펙트 로드 실패:', err));
  socket.on('sandfx', (d) => {
    if (!d || !sandFx || !Number.isFinite(d.x) || !Number.isFinite(d.z)) return;
    const remote = remotes.get(d.id);
    if (remote) startWeaponSkill(remote.g.userData.rig, 'cast', true);
    const mine = d.id === socket.id;
    const owner = () => { if (mine) return dead ? null : myAvatar; const r = remotes.get(d.id); return r ? r.g : null; };   // 소용돌이가 따라다닐 사람
    try { sandFx.play(d.skill, d.x, d.z, Number(d.ry) || 0, owner); } catch (err) { console.error('모래 스킬 이펙트 오류:', err); }
  });
  socket.on('blessfx', (d) => {
    if (!d) return;
    const sec = (Number(d.ms) || 5000) / 1000;
    const parent = String(d.id) === String(id) ? myAvatar : (remotes.get(d.id) && remotes.get(d.id).g);
    if (parent) { try { startBlessAura(d.id, parent, sec); } catch (err) { console.error('사막의 가호 이펙트 오류:', err); } }
  });
  socket.on('blessend', (d) => { if (d) stopBlessAura(d.id); });

  // ---------- 라플레시아 (정글 식인 식물: 닫힌 봉오리 → 사람이 다가오면 활짝 → 노란 꽃가루로 중독 + 멀미) ----------
  // rafflesia.mjs 를 못 불러와도 게임 자체는 그대로 돌아가요. 중독·멀미 아이콘/화면 일렁임은 status-ui.js 가 해요.
  let rafflesias = null;
  let lastRaf = [];
  import('./rafflesia.mjs')
    .then((m) => {
      rafflesias = m.createRafflesiaWorld({ scene, camera, T, WATER_LEVEL });
      rafflesias.onSnapshot(lastRaf);
    })
    .catch((err) => { console.error('라플레시아 로드 실패:', err); toast('라플레시아 파일을 불러오지 못했어요 → ' + String((err && err.message) || err).slice(0, 140)); });
  socket.on('raf', (list) => {
    lastRaf = Array.isArray(list) ? list : [];
    if (rafflesias) {
      try { rafflesias.onSnapshot(lastRaf); } catch (err) { console.error('라플레시아를 만들다 오류 (라플레시아만 끕니다):', err); rafflesias = null; }
    }
  });

  // ---------- 파리지옥 (정글 식인 식물: 머리 4개가 번갈아 물어뜯고, 5% 확률로 사람을 입에 넣고 땅에 5번 박음) ----------
  // flytrap.mjs 를 못 불러와도 게임 자체는 그대로 돌아가요. 붙잡힌 본인의 화면 연출은 위쪽 held 코드가 해요.
  let flytraps = null;
  let lastFly = [];
  import('./flytrap.mjs')
    .then((m) => {
      flytraps = m.createFlytrapWorld({ scene, camera, T, WATER_LEVEL });
      flytraps.onSnapshot(lastFly);
    })
    .catch((err) => { console.error('파리지옥 로드 실패:', err); toast('파리지옥 파일을 불러오지 못했어요 → ' + String((err && err.message) || err).slice(0, 140)); });
  socket.on('fly', (list) => {
    lastFly = Array.isArray(list) ? list : [];
    if (flytraps) {
      try { flytraps.onSnapshot(lastFly); } catch (err) { console.error('파리지옥을 만들다 오류 (파리지옥만 끕니다):', err); flytraps = null; }
    }
  });

  // ---------- 보스 오크 대전사 + 보스 터(어두운 흙, 뼈) + 화면 위 체력바 ----------
  // boss.mjs 를 못 불러와도 게임 자체는 그대로 돌아가요.
  let boss = null;
  let lastBoss = [];
  let lastBossDmg = [];
  import('./boss.mjs')
    .then((m) => {
      boss = m.createBossWorld({ scene, camera, T, WATER_LEVEL, groundAt });
      boss.onSnapshot(lastBoss);
      boss.setDmg(lastBossDmg, nick);
    })
    .catch((err) => console.error('보스 로드 실패:', err));
  socket.on('boss', (list) => {
    lastBoss = Array.isArray(list) ? list : [];
    if (boss) boss.onSnapshot(lastBoss);
  });
  // 보스 체력바 오른쪽 아래: [[닉네임, 보스 체력을 깎은 %], ...]
  socket.on('bossdmg', (rows) => {
    lastBossDmg = Array.isArray(rows) ? rows : [];
    if (boss) boss.setDmg(lastBossDmg, nick);
  });

  // ---------- 정글 부족지: 족장 '태양의 후예, 우르카툼바' + 졸병 15마리 + 재단 ----------
  // tribe_boss_client.mjs 를 못 불러와도 게임 자체는 그대로 돌아가요.
  let tribe = null;
  import('./tribe_boss_client.mjs')
    .then((m) => { tribe = m.createTribeClient({ THREE, scene, camera, socket, T, getLocalPlayerPos: () => me }); })
    .catch((err) => console.error('부족지 로드 실패:', err));

  // ---------- 지도 (왼쪽 위): 지형 전체 + 내 위치 · 다른 플레이어 · 마을 · 동굴 · 보스. 누르거나 M 키로 큰 지도 ----------
  import('./minimap.mjs')
    .then((m) => m.createMinimap({
      T,
      getMe: () => ({ x: me.x, z: me.z, ry: me.ry, under: curCave || curPyr || curRoom >= 0, inPyr: curPyr }),
      getOthers: () => {
        const out = [];
        for (const r of remotes.values()) if (r && r.t && r.t.y > -100) out.push([r.t.x, r.t.z]);   // 지하(동굴·집 안)에 있는 사람은 지도에 안 찍음
        return out;
      },
      getBoss: () => (boss && boss.state ? boss.state() : null),
      getCave: () => (cave && cave.entrance ? cave.entrance : null),
      getPyramid: () => (pyr ? { x: pyr.site.x, z: pyr.site.z, risen: pyr.state === 'risen' } : (lastPyr && lastPyr.site ? { x: lastPyr.site.x, z: lastPyr.site.z, risen: false } : null)),
      getGorZone: () => gorZone,
    }))
    .catch((err) => console.error('지도 로드 실패:', err));

  // ---------- 개발자 도구 (닉네임이 서버에 등록된 개발자 이름일 때만 화면 위에 패널이 떠요) ----------
  import('./chat.js').then((m) => m.createChat({ socket })).catch((err) => console.error('채팅 로드 실패:', err));
  import('./dev-panel.mjs')
    .then((m) => m.createDevPanel({ socket }))
    .catch((err) => console.error('개발자 도구 로드 실패:', err));

  // ---------- 지하 동굴 + 골렘 ----------
  // 서버가 동굴 입구 위치를 알려주면 입구(땅 위)와 동굴(땅 밑)을 만들어요. 못 불러와도 게임 자체는 그대로 돌아가요.
  let golems = null;
  let lastGol = [];
  let caveLoading = false;
  socket.on('cave', (ent) => {
    if (cave || caveLoading || !ent || !Number.isFinite(ent.x) || !Number.isFinite(ent.z)) return;
    caveLoading = true;
    Promise.all([import('./cave.js'), import('./golem.mjs')])
      .then(([cm, gm]) => {
        cave = cm.createCave({ scene, T, ent, seed, WATER_LEVEL });
        golems = gm.createGolemWorld({ scene, camera, layout: cave.layout });
        golems.onSnapshot(lastGol);
      })
      .catch((err) => { console.error('동굴 로드 실패:', err); caveLoading = false; });
  });
  socket.on('gol', (list) => {
    lastGol = Array.isArray(list) ? list : [];
    if (golems && curCave) golems.onSnapshot(lastGol);
  });

  // ---------- 사막 피라미드 + 안쪽 미로의 미라 ----------
  // 서버가 피라미드 상태(횃불 막대기 12개에 머리가 몇 개 올라갔는지 · 솟는 중인지)를 알려줘요. 못 불러와도 게임 자체는 그대로 돌아가요.
  let pyrLoading = false, lastPyr = null, tombMums = null, lastTomb = [];
  function applyPyr(d) {
    const r = pyr.setState(d);
    if (!r) return;
    if (r.was === 'idle' && r.now !== 'idle' && !curPyr && !curCave && curRoom < 0) {   // 솟기 시작할 때 피라미드 자리에 서 있으면 밖으로 옮겨요
      const e = pyr.eject(me.x, me.z);
      if (e) teleportTo(e.x, T.height(e.x, e.z) + 0.5, e.z, me.yaw);
    }
    if (r.now === 'rising' && r.was !== 'rising' && !curPyr && !curCave && curRoom < 0 && !dead && !cut.active
        && (Number(d.elapsed) || 0) < 3 && Math.hypot(me.x - pyr.site.x, me.z - pyr.site.z) < 450) {   // 피라미드가 솟는 걸 가까이서 보면 컷씬
      cut.start({
        dur: pyr.RISE_CUT_DUR, wide: true, shot: (tt, cam) => pyr.riseShot(tt, cam),
        captions: [
          { from: 0.8, to: 4.4, text: '사막이 울기 시작한다…' },
          { from: 6.0, to: 9.5, text: '모래 속에서 무언가가 솟아오른다' },
          { from: 17.8, to: 22.8, big: true, text: '파라오의 피라미드', sub: '— 고대 왕의 무덤이 깨어났다 —' },
        ],
      });
    }
    if (d.pha === 'sleep') phaAsked = false;
    if (r.now !== 'risen' && curPyr) leavePyramid(true);   // 개발자가 피라미드를 처음으로 돌렸으면 안에 있던 사람도 밖으로
  }
  socket.on('pyr', (d) => {
    if (!d || !d.site || !Number.isFinite(d.site.x) || !Number.isFinite(d.site.z)) return;
    lastPyr = d;
    if (pyr) { applyPyr(d); return; }
    if (pyrLoading) return;
    pyrLoading = true;
    import('./pyramid.js')
      .then((pm) => { pyr = pm.createPyramid({ scene, T, seed, site: d.site, WATER_LEVEL }); applyPyr(lastPyr); })
      .catch((err) => { console.error('피라미드 로드 실패:', err); toast('피라미드를 불러오지 못했어요 → ' + String((err && err.message) || err).slice(0, 120)); pyrLoading = false; });
    import('./mummy.mjs')
      .then((m) => {
        tombMums = m.createMummyWorld({ scene, camera, T, WATER_LEVEL, opts: { floorY: () => (pyr ? pyr.layout.Y : -600), keepInCave: true } });   // 사막 미라와 같은 모습, 바닥만 미로 바닥
        tombMums.onSnapshot(lastTomb);
      })
      .catch((err) => console.error('무덤 미라 로드 실패:', err));
  });
  socket.on('pha', (d) => {   // 누군가 파라오를 깨웠어요
    if (!pyr || !d || d.state !== 'awake') return;
    const near = curPyr && !dead && !cut.active && pyr.nearCoffin(me.x, me.z, 46);
    if (near) {   // 가까이 있으면 컷씬: 관 뚜껑이 쓰러지고 파라오가 걸어 나옴
      pyr.playPharaoh();
      cut.start({
        dur: pyr.PHARAOH_DUR, shot: (tt, cam) => pyr.pharaohShot(tt, cam),
        captions: [
          { from: 0.6, to: 3.6, text: '관 속에서 무언가 깨어난다…' },
          { from: 9.3, to: 12.0, big: true, theme: 'pharaoh', text: '파라오', sub: '사막 유적의 언데드 파라오' },
        ],
      });
    } else pyr.setPharaohState('awake');
  });
  socket.on('tomb', (list) => {
    lastTomb = Array.isArray(list) ? list : [];
    if (tombMums && curPyr) { try { tombMums.onSnapshot(lastTomb); } catch (err) { console.error('무덤 미라 오류:', err); } }
  });
  // 체력이 0이 되면 서버가 'dead' → 몇 초 뒤 시작 마을로 옮기고 'alive'
  socket.on('dead', () => {
    dead = true; deadT = 0; deadSide = Math.random() < 0.5 ? -1 : 1;
    dashT = 0; vy = 0; jumpHeld = false; jumpBuffer = 0;
    for (const k in keys) keys[k] = false;
    if (uiOpen) closeWin();
  });
  socket.on('alive', () => { dead = false; deadT = 0; dashT = 0; vy = 0; held = null; });
  socket.on('grab', (d) => {   // 파리지옥에 붙잡힘(on:1) / 풀려남(on:0). 풀려나면 서버가 'correct' 로 입 자리에 내려놓아요
    if (d && d.on && Number.isFinite(d.px) && Number.isFinite(d.pz) && Number.isFinite(d.ang)) { held = { px: d.px, pz: d.pz, ang: d.ang, t: 0 }; dashT = 0; vy = 0; }
    else { held = null; myAvatar.rotation.x = 0; myAvatar.rotation.z = 0; }
  });
  socket.on('mosq', (d) => { if (mosqFx) mosqFx.bite(d); });   // 모기 한 마리가 팔에 앉아 피를 빪
  socket.on('status', (d) => { if (d && typeof d.id === 'string') statusUI.set(d.id, Number(d.ms) || 0); });   // 상태이상 아이콘 (ms 동안 표시, 0 이면 치움)
  // 동굴 안에서 쓰러지면 서버가 땅 위 시작 마을로 보내줘요
  socket.on('surface', (p) => {
    curCave = false;
    if (curPyr) { curPyr = false; if (pyr) pyr.setInside(false); if (tombMums) tombMums.onSnapshot([]); }
    if (p && Number.isFinite(p.x) && Number.isFinite(p.z)) { me.x = p.x; me.z = p.z; me.y = Number.isFinite(p.y) ? p.y : me.y; vy = 0; grounded = false; }
  });

  // 내 체력 (서버가 정함)
  const hurtEl = document.createElement('div');
  hurtEl.style.cssText = 'position:fixed;inset:0;z-index:8;pointer-events:none;opacity:0;background:radial-gradient(ellipse at center,rgba(200,0,0,0) 45%,rgba(200,10,10,.55) 100%)';
  document.body.appendChild(hurtEl);
  function flashHurt() {
    hurtEl.style.transition = 'none';
    hurtEl.style.opacity = '1';
    requestAnimationFrame(() => requestAnimationFrame(() => { hurtEl.style.transition = 'opacity .35s'; hurtEl.style.opacity = '0'; }));
  }
  // 경험치 바 갱신: 서버가 'exp' 이벤트 { level, exp, expMax, gold } 를 보내면 게이지가 차올라요.
  // 경험치가 다 차면 게이지가 가득 → 레벨 숫자가 엘리베이터처럼 위로 넘어가며 다음 레벨이 나오고 → 게이지가 비어요.
  const xpEl = { fill: bui.querySelector('.xp-gauge i'), gauge: bui.querySelector('.xp-gauge'), num: bui.querySelector('.xp-num'), badge: bui.querySelector('.xp-lvtxt'), big: bui.querySelector('.lvnum') };
  const shown = { level: PLAYER.level, exp: PLAYER.exp, expMax: PLAYER.expMax };   // 지금 화면에 보이는 값 (애니메이션 중에는 PLAYER 와 다를 수 있어요)
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const flash = (el, cls, ms) => { if (!el) return; el.classList.remove(cls); void el.offsetWidth; el.classList.add(cls); setTimeout(() => el.classList.remove(cls), ms); };
  function rollTo(box, text) {   // 숫자가 위로 밀려 올라가고 아래에서 다음 숫자가 올라와요
    const cur = box && box.lastElementChild;
    if (!cur || cur.textContent === text) return;
    if (!cur.animate) { cur.textContent = text; return; }
    const nxt = document.createElement('span');
    nxt.textContent = text;
    box.appendChild(nxt);
    const opt = { duration: 650, easing: 'cubic-bezier(.25,.9,.3,1)', fill: 'both' };
    cur.animate([{ transform: 'translateY(0)' }, { transform: 'translateY(-120%)' }], opt);
    nxt.animate([{ transform: 'translateY(120%)' }, { transform: 'translateY(0)' }], opt).onfinish = () => { cur.remove(); nxt.getAnimations().forEach((a) => a.cancel()); };
  }
  function setFill(p, instant) {
    const f = xpEl.fill;
    if (!f) return;
    if (instant) { f.style.transition = 'none'; f.style.width = p + '%'; void f.offsetWidth; f.style.transition = ''; }
    else f.style.width = p + '%';
  }
  const drawNum = () => { if (xpEl.num) xpEl.num.textContent = fmt(shown.exp) + ' / ' + fmt(shown.expMax); };
  function rollLevel(n) {
    rollTo(xpEl.big, 'Lv.' + n); rollTo(xpEl.badge, 'Lv. ' + n);
    flash(xpEl.big, 'lvup', 900); flash(xpEl.badge, 'lvup', 900);
  }
  async function stepXp(t) {
    while (shown.level < t.level) {   // 레벨업: 게이지 가득 → 숫자 넘어감 → 게이지 비우고 다음 레벨
      shown.exp = shown.expMax; drawNum(); setFill(100);
      await wait(750);
      shown.level++; shown.exp = 0;
      shown.expMax = shown.level === t.level ? t.expMax : expNeed(shown.level);
      rollLevel(shown.level);
      setFill(0, true); drawNum();
      await wait(shown.level < t.level ? 500 : 300);
    }
    if (shown.level > t.level) { shown.level = t.level; rollLevel(shown.level); }   // (개발자 도구로 레벨을 내린 경우)
    const gained = t.exp > shown.exp;
    shown.exp = t.exp; shown.expMax = t.expMax;
    setFill(pct(shown.exp, shown.expMax)); drawNum();
    if (gained) flash(xpEl.gauge, 'pop', 500);
  }
  let xpChain = Promise.resolve();
  function setExp(d) {
    if (!d) return;
    if (Number.isFinite(d.level) && d.level >= 1) PLAYER.level = Math.floor(d.level);
    if (Number.isFinite(d.exp) && d.exp >= 0) PLAYER.exp = Math.floor(d.exp);
    if (Number.isFinite(d.gold) && d.gold >= 0) PLAYER.gold = Math.floor(d.gold);
    PLAYER.expMax = Number.isFinite(d.expMax) && d.expMax > 0 ? Math.floor(d.expMax) : expNeed(PLAYER.level);
    const t = { level: PLAYER.level, exp: PLAYER.exp, expMax: PLAYER.expMax };
    xpChain = xpChain.then(() => stepXp(t)).catch(() => {});   // 여러 번 연속으로 와도 차례대로 보여줘요
  }
  socket.on('exp', setExp);
  // 스탯 정보(서버가 정함): 남은 포인트·찍은 값·능력치. MP 바, 평타 속도, 스탯 창을 갱신해요
  socket.on('stats', (d) => {
    if (!d || typeof d !== 'object') return;
    setTimeout(() => { try { refreshQuests(); } catch (err) { /* 무시 */ } }, 0);   // 전직 퀘스트의 스탯 조건 표시 갱신
    const ok = (v) => Number.isFinite(v);
    if (d.stats) for (const k of ['str', 'dex', 'con', 'int', 'luk', 'agi']) if (ok(d.stats[k])) PLAYER.stats[k] = d.stats[k];
    if (ok(d.pts)) PLAYER.statPts = d.pts;
    if (ok(d.mpMax) && d.mpMax > 0) {
      PLAYER.mpMax = d.mpMax; PLAYER.mp = ok(d.mp) ? Math.min(d.mp, d.mpMax) : d.mpMax;   // 현재 MP 는 서버가 알려줘요 (마나 구체로 쓰고 시간이 지나면 회복)
      const mbar = bui.querySelector('.mp .hpmp-in i'), mtxt = bui.querySelector('.mp .hpmp-in span');
      if (mbar) mbar.style.width = pct(PLAYER.mp, PLAYER.mpMax) + '%';
      if (mtxt) mtxt.textContent = fmt(Math.floor(PLAYER.mp)) + ' / ' + fmt(PLAYER.mpMax);
    }
    for (const k of ['dmg', 'crit', 'critDmg', 'drop', 'aspd', 'move']) if (ok(d[k])) PLAYER.st[k] = d[k];
    setWeaponSpeed(myRig, 1 + PLAYER.st.aspd);
    if (scrEl.classList.contains('open')) renderScr();
  });
  socket.on('hp', (d) => {
    if (!d || !Number.isFinite(d.hp) || !Number.isFinite(d.max)) return;
    const before = PLAYER.hp;
    PLAYER.hp = d.hp;
    PLAYER.hpMax = d.max;
    const bar = bui.querySelector('.hp .hpmp-in i'), txt = bui.querySelector('.hp .hpmp-in span');
    if (bar) bar.style.width = pct(d.hp, d.max) + '%';
    if (txt) txt.textContent = fmt(Math.ceil(d.hp)) + ' / ' + fmt(d.max);
    if (d.hp < before && !d.q) flashHurt();
  });
  socket.on('crit', (d) => { if (d && Number.isFinite(d.x) && Number.isFinite(d.z) && Number.isFinite(d.d)) addCritPop(d); });   // 치명타로 때림 (서버가 몬스터 위치·피해를 알려줌)
  socket.on('kill', (d) => toast(d && typeof d.msg === 'string' ? d.msg : '고블린을 처치했습니다!'));
  socket.on('toast', (d) => { if (d && typeof d.msg === 'string') toast(d.msg); });   // 서버 안내 (스킬북 획득 · 배움 등)
  socket.on('gear', (d) => {   // 입고 있는 장비 (서버가 정함)
    const g = d && d.gear ? d.gear : {};
    gearEq = {};
    for (const k of Object.keys(GEAR_SLOT_NAME)) gearEq[k] = g[k] && ITEMS[g[k]] ? g[k] : null;
    setOutfit(myAvatar, { armor: !!gearEq.armor, pants: !!gearEq.pants, mask: gearEq.head === 'tribe_mask' });   // 입은 옷이 내 캐릭터에 보임
    setWeaponKind(myRig, (gearEq.weapon && ITEMS[gearEq.weapon] && ITEMS[gearEq.weapon].weapon) || 'wooden_sword');   // 장착한 무기(오크 도끼·돌 검)가 손에 보임
    if (winOpenNow()) renderWin();
    refreshQuests();   // 돌 검 같은 장비를 입고 벗을 때도 퀘스트 진행(가진 걸로 침)을 다시 계산
  });
  // 몬스터를 잡으면 화면 아래 UI 바로 위에 '토끼 가죽x2를 획득했습니다.' 처럼 뜸 (여러 개면 줄줄이, 3초 뒤 사라짐)
  const lootBox = document.createElement('div');
  lootBox.style.cssText = 'position:fixed;left:50%;transform:translateX(-50%);z-index:7;display:flex;flex-direction:column;align-items:center;gap:4px;pointer-events:none';
  document.body.appendChild(lootBox);
  socket.on('loot', (d) => {
    const list = d && Array.isArray(d.items) ? d.items : [];
    const bw = document.querySelector('.bottom-wrap');
    lootBox.style.bottom = ((bw ? bw.getBoundingClientRect().height : 90) + 18) + 'px';
    for (const it of list) {
      const text = it && Number.isFinite(it.n) ? lootText(it.id, it.n) : '';
      if (!text) continue;
      const line = document.createElement('div');
      const idef = ITEMS[it.id];
      const nameEl = document.createElement('span');   // 아이템 이름은 크게, 나머지("x2를 획득했습니다.")는 작게
      nameEl.textContent = idef.name;
      nameEl.style.cssText = 'font-size:' + (touchMode ? 24 : 30) + 'px;font-weight:800;color:#ffe9a0;text-shadow:0 1px 3px #000';
      const restEl = document.createElement('span');
      restEl.textContent = text.slice(idef.name.length);
      restEl.style.cssText = 'font-size:' + (touchMode ? 16 : 20) + 'px;font-weight:600';
      line.append(nameEl, restEl);
      line.style.cssText = 'padding:6px 18px;border-radius:16px;background:rgba(20,14,38,.9);color:#f6e3a1;border:1px solid #d9b25c;font-family:sans-serif;opacity:0;transition:opacity .25s;white-space:nowrap';
      lootBox.appendChild(line);
      requestAnimationFrame(() => { line.style.opacity = '1'; });
      setTimeout(() => { line.style.opacity = '0'; }, 2800);
      setTimeout(() => line.remove(), 3150);
      while (lootBox.childElementCount > 6) lootBox.firstElementChild.remove();
    }
  });
  const winOpenNow = () => winEl.style.display === 'flex';
  socket.on('inv', (d) => {   // 인벤토리 (서버가 정함)
    invItems = d && Array.isArray(d.items) ? d.items.filter((i) => i && ITEMS[i.id] && Number.isFinite(i.n)) : [];
    if (winSel.inv >= invItems.length) winSel.inv = -1;
    renderQuick();
    if (winOpenNow()) renderWin();
    if (craftOn) renderCraft();   // 제작 창이 열려 있으면 보유 재료 수도 바로 반영
    if (twOn) renderTW();         // 거래 창이 열려 있으면 내 인벤토리도 바로 반영
    refreshQuests();               // 퀘스트 진행(예: 토끼 간 3 / 5)·이장 머리 위 표시도 같이
  });
  socket.on('craft', (d) => {   // 무기 제작 상태 (서버가 정함). id 가 없으면 제작 중인 게 없음
    craftState = d && d.id && craftRec(d.id) ? { id: d.id, endAt: Date.now() + (Number(d.left) || 0) } : null;
    if (craftOn) renderCraft();
  });
  socket.on('tally', (d) => { tally = d || tally; });
  socket.on('pk', (d) => { myPk = !!(d && d.on); myRed = !!(d && d.red); if (scrEl.classList.contains('open')) renderScr(); });
  socket.on('awaken', (d) => { if (awakenMod && d) awakenMod.awakenMessage(d.name); });
  socket.on('quick', (d) => { quickSlots = [0, 1, 2].map((i) => { const id = d && d.slots && d.slots[i]; return id && ITEMS[id] ? id : null; }); renderQuick(); if (winOpenNow()) renderWin(); });
  socket.on('healed', () => { healReadyAt = performance.now() + HEAL_COOLDOWN * 1000; toast('치유붕대를 사용했어요'); });
  renderQuick();
  socket.on('skills', (d) => {   // 배운 스킬 + R 칸 장착 상태 (서버가 정함)
    learnedSk = d && Array.isArray(d.learned) ? d.learned.filter((id) => SKILL_INFO[id]) : [];
    slotSkills = { E: null, R: null, T: null };
    for (const k of SKILL_SLOT_KEYS) { const id = d && d.slots && d.slots[k]; slotSkills[k] = id && SKILL_INFO[id] && learnedSk.includes(id) ? id : null; }
    applySlots();
    if (winOpenNow()) renderWin();
  });
  socket.emit('sync');   // 위 핸들러가 준비됐으니 인벤토리·스킬 정보를 한 번 더 받음
  socket.on('notice', (t) => { if (typeof t === 'string') toast(t); });

  let sendTimer = 0;
  let compassTimer = 0;
  const clock = new THREE.Clock();

  function loop() {
    requestAnimationFrame(loop);

    const dt = Math.min(clock.getDelta(), 0.1);

    // 방향키로 화면 회전 (좌우 무제한, 위아래는 거의 수직까지)
    if (keys.ArrowLeft) me.yaw += 1.8 * dt;
    if (keys.ArrowRight) me.yaw -= 1.8 * dt;
    if (keys.ArrowUp) me.pitch -= 1.5 * dt;
    if (keys.ArrowDown) me.pitch += 1.5 * dt;
    me.pitch = wrapPitch(me.pitch);

    // 이동 입력 (앞뒤 inF, 좌우 inR)
    let inF = 0;
    let inR = 0;

    if (touchMode) {
      if (Math.hypot(joy.x, joy.y) > 0.12) {
        inF = joy.y;
        inR = joy.x;
      }
    } else {
      inF = (keys.KeyW ? 1 : 0) - (keys.KeyS ? 1 : 0);
      inR = (keys.KeyD ? 1 : 0) - (keys.KeyA ? 1 : 0);
    }

    if (rushWind > 0) rushWind = Math.max(0, rushWind - dt);   // 돌진 자세를 잡는 동안은 제자리
    if (cut.active) { for (const k of Object.keys(keys)) keys[k] = false; if (dead) cut.skip(); }   // 컷씬 중엔 조작 막음
    if (uiOpen || dead || held || rushWind > 0 || cut.active) { inF = 0; inR = 0; }
    if (ph) { ph.t -= dt; if (ph.t <= 0 || dead || held) ph = null; else inF = 1; }   // 질주: 보는 방향으로 자동 전진 (시점·A/D 로 방향 조절)
    const mag = Math.min(1, Math.hypot(inF, inR));

    // 물속: 허리~가슴 깊이까지는 걸어 들어가고, 머리까지 잠기면 수영 시작
    {
      const inWorld = !inCol(me.x) && curRoom < 0 && !(curCave && cave) && !(curPyr && pyr) && innFloor(me.x, me.z, me.y) === null;
      waterDepth = inWorld ? Math.max(0, WATER_LEVEL - T.height(me.x, me.z)) : 0;
      if (!swimming) {
        if (waterDepth > 2.0 && me.y < WATER_LEVEL - 0.9 && (keys.Space || jumpHeld || jumpBuffer > 0)) { swimming = true; swimVy = 4; grounded = false; jumpBuffer = 0; }
      } else if (!inWorld || waterDepth < 1.6) { swimming = false; vy = 0; }
    }

    const fx = -Math.sin(me.yaw);
    const fz = -Math.cos(me.yaw);
    const rx = Math.cos(me.yaw);
    const rz = -Math.sin(me.yaw);

    const mx = fx * inF + rx * inR;
    const mz = fz * inF + rz * inR;
    const len = Math.hypot(mx, mz);
    dashInX = mx; dashInZ = mz; dashInLen = len;   // 대쉬 방향 결정용

    let moved = 0;
    let dashFrame = false;

    if (dashT > 0) {
      // 대쉬 중: 입력 대신 대쉬 방향으로 이동 (작은 걸음으로 쪼개서 충돌 검사 → 벽을 뚫지 않음)
      const u0 = 1 - dashT / dashTimeCur;
      const u1 = Math.min(1, u0 + dt / dashTimeCur);
      const total = dashDistCur * (dashProfile(u1) - dashProfile(u0));
      const nSub = Math.max(1, Math.ceil(total / 0.35)), sd = total / nSub;
      const CRd = 0.4 * CHAR_SCALE;
      let px = me.x, pz = me.z;
      for (let i = 0; i < nSub; i++) {
        let nx = px + dashDX * sd, nz = pz + dashDZ * sd;
        const pr = Math.hypot(nx, nz);
        if (inCol(me.x)) ({ x: nx, z: nz } = colClamp(nx, nz));
        else if (pr > PLAY_RADIUS) { nx *= PLAY_RADIUS / pr; nz *= PLAY_RADIUS / pr; }
        if (inCol(me.x)) {
          // 콜로세움 안: 장애물 없음
        } else if (curRoom >= 0) {
          const rc = collideRoom(curRoom, nx, nz, CRd);
          nx = rc.x; nz = rc.z;
        } else if (curCave && cave) {
          const cc2 = cave.layout.collide(nx, nz, CRd);   // 동굴: 벽·기둥
          nx = cc2.x; nz = cc2.z;
        } else if (curPyr && pyr) {
          const cc2 = pyr.layout.collide(nx, nz, CRd);   // 피라미드 안: 미로 벽·기둥
          nx = cc2.x; nz = cc2.z;
        } else if (!fast) {
          const cc = rushWind > 0 ? { x: nx, z: nz } : nature.collide(nx, nz, CRd);
          const bc = collideBuildings(cc.x, cc.z, CRd, me.y);
          nx = bc.x; nz = bc.z;
          if (pyr) { const pc = pyr.collide(nx, nz, CRd, me.y); nx = pc.x; nz = pc.z; }   // 솟은 피라미드는 통과 못 해요
        }
        px = nx; pz = nz;
      }
      moved = Math.hypot(px - me.x, pz - me.z);
      me.x = px;
      me.z = pz;
      dashT = Math.max(0, dashT - dt);
      dashFrame = true;
      if (!shiftLock) me.ry = Math.atan2(dashDX, dashDZ);
      idleTime = 0;
    } else if (len > 0.01) {
      const running = RUN_TOGGLE ? runOn : (keys.ControlLeft || keys.ControlRight);
      const statMove = 1 + (PLAYER.st.move || 0);   // AGI 스탯 이동 속도 (만렙 전부 찍으면 2배)
      let speed =
        7 * SPEED_SCALE * (running ? RUN_MULT : 1) * (fast ? fastMult : 1) * mag * statMove;
      if (ph) {
        speed = 7 * SPEED_SCALE * RUN_MULT * PHANTOM.SPEED_MUL * statMove;
        ph.ghost -= dt; if (ph.ghost <= 0 && awakenFx) { ph.ghost = 0.06; awakenFx.ghost(myAvatar); }
      }
      if (swimming) speed = 7 * SPEED_SCALE * (running ? 1.35 : 0.58) * (fast ? fastMult : 1) * mag * statMove;   // 평영(기본)은 걷기보다 느리고, 달리기를 켜면 자유형으로 훨씬 빠르게
      else if (waterDepth > 0.3) speed *= 1 - 0.35 * Math.min(1, waterDepth / 2);                        // 물에 잠길수록 느려짐

      const dirX = mx / len;
      const dirZ = mz / len;

      const steps = ph ? Math.max(1, Math.ceil(speed * dt / 0.35)) : 1;
      let px = me.x, pz = me.z;
      for (let s = 0; s < steps; s++) {
      px += dirX * speed * dt / steps;
      pz += dirZ * speed * dt / steps;

      // 원형 활동 범위 제한
      const pr = Math.hypot(px, pz);
      if (inCol(me.x)) ({ x: px, z: pz } = colClamp(px, pz));
      else if (pr > PLAY_RADIUS) {
        px *= PLAY_RADIUS / pr;
        pz *= PLAY_RADIUS / pr;
      }

      // 충돌: 방 안은 벽/가구, 땅 위는 나무/큰 바위/건물 (속도 배율 켠 개발용 이동 중 땅 위에서는 무시)
      const CR = 0.4 * CHAR_SCALE;
      if (inCol(me.x)) {
        // 콜로세움 안: 장애물 없음
      } else if (curRoom >= 0) {
        const rc = collideRoom(curRoom, px, pz, CR);
        px = rc.x; pz = rc.z;
      } else if (curCave && cave) {
        const cc2 = cave.layout.collide(px, pz, CR);   // 동굴: 벽·기둥
        px = cc2.x; pz = cc2.z;
      } else if (curPyr && pyr) {
        const cc2 = pyr.layout.collide(px, pz, CR);   // 피라미드 안: 미로 벽·기둥
        px = cc2.x; pz = cc2.z;
      } else if (!fast) {
        const cc = ph ? { x: px, z: pz } : nature.collide(px, pz, CR);   // 팬텀 스트라이크 질주 중엔 바위·나무에 안 걸려요
        const bc = collideBuildings(cc.x, cc.z, CR, me.y);
        px = bc.x; pz = bc.z;
        if (pyr) { const pc = pyr.collide(px, pz, CR, me.y); px = pc.x; pz = pc.z; }   // 솟은 피라미드는 통과 못 해요
      }
      }

      moved = Math.hypot(px - me.x, pz - me.z);
      me.x = px;
      me.z = pz;

      // 시프트락이 꺼져 있으면 가는 방향으로 몸을 돌림
      if (!shiftLock) me.ry = Math.atan2(dirX, dirZ);
      idleTime = 0;
    } else {
      idleTime += dt;
      // (멈춰도 달리기는 그대로 켜져 있어요. 다시 Ctrl 이나 달리기 버튼을 눌러야 꺼져요)
    }

    // 시프트락: 항상 카메라가 보는 방향을 바라봄 (이동은 수평 이동)
    if (shiftLock) me.ry = Math.atan2(fx, fz);

    // 점프 / 중력
    if (keys.Space || jumpHeld) jumpBuffer = Math.max(jumpBuffer, 0.1);
    jumpBuffer = Math.max(0, jumpBuffer - dt);
    if (dead || held) jumpBuffer = 0;

    // 서 있는 바닥: 방 안 = 방 바닥, 여관 안 = 1층/계단/2층, 그 밖 = 땅
    let ground;
    if (curRoom >= 0) ground = roomFloorY(curRoom);
    else if (curCave && cave) ground = cave.layout.floorAt(me.x, me.z);
    else if (curPyr && pyr) ground = pyr.layout.floorAt(me.x, me.z);
    else {
      const fl = innFloor(me.x, me.z, me.y);
      ground = fl !== null ? fl : groundY(me.x, me.z);   // 바다는 해저까지 내려감
    }
    const stepTol = 0.6 + moved * 2.0;

    if (swimming) {
      // 수영: 스페이스 = 위로, C = 아래로, 화면을 많이 내려다보고 앞으로 가면 잠수, 올려다보면 상승
      grounded = false;
      let up = (keys.Space || jumpHeld ? 1 : 0) - (keys.KeyC ? 1 : 0);
      const dz = me.pitch - 0.45;
      if (inF > 0.1 && Math.abs(dz) > 0.3) up -= Math.sign(dz) * Math.min(1, (Math.abs(dz) - 0.3) / 0.5) * Math.min(1, inF);
      up = Math.max(-1, Math.min(1, up));
      swimVy += ((up !== 0 ? up * 3.6 : 0.6) - swimVy) * (1 - Math.exp(-5 * dt));   // 아무것도 안 하면 천천히 떠오름
      me.y += swimVy * dt;
      const top = WATER_LEVEL - 1.5;                                                  // 수면에 엎드려 뜨는 높이
      if (me.y > top) { me.y = top; if (swimVy > 0) swimVy = 0; }
      const hx = Math.sin(me.ry), hz = Math.cos(me.ry);                               // 해저에 몸이 파묻히지 않게
      const floorY = Math.max(T.height(me.x, me.z), T.height(me.x + hx, me.z + hz), T.height(me.x - hx, me.z - hz)) - 0.9;
      if (me.y < floorY) { me.y = floorY; if (swimVy < 0) swimVy = 0; }
      vy = swimVy;
      if (up <= 0 && me.y <= T.height(me.x, me.z) + 0.15) { swimming = false; grounded = true; me.y = T.height(me.x, me.z); vy = 0; }   // 바닥에 닿으면 걷기
    }

    if (!swimming && grounded) {
      if (me.y - ground > stepTol) grounded = false; // 절벽 끝에서 떨어짐
      else me.y = ground;
    }

    if (!swimming && grounded && jumpBuffer > 0) {
      vy = JUMP_V;
      grounded = false;
      jumpBuffer = 0;
    }

    if (!swimming && !grounded) {
      vy -= GRAVITY * dt;
      me.y += vy * dt;

      if (me.y <= ground) {
        me.y = ground;
        if (vy < 0) {
          vy = 0;
          grounded = true;
        }
      }
    }

    if (held && ftMod && !dead) {   // 파리지옥 입에 매달려 번쩍 들렸다가 땅에 쾅 (머리 모션과 같은 곡선)
      held.t += dt;
      const hh = ftMod.grabHeight(held.t), mo = ftMod.grabMouth(hh), gy = T.height(me.x, me.z);
      me.x = held.px + Math.sin(held.ang) * mo.dist;
      me.z = held.pz + Math.cos(held.ang) * mo.dist;
      me.y = gy + Math.max(0, mo.y - 0.3);
      held.avY = gy + mo.y + 0.9;   // 거꾸로 매달린 몸의 발 위치 (몸 한가운데가 입에 오게)
      vy = 0; grounded = false; dashT = 0;
    }
    const inHouse = updateHouses(dt, me.x, me.y, me.z, curRoom);   // 문 열림 애니메이션 + 방 보이기 + 실내 조명
    if (!inCol(me.x)) zoneBanner.update(me.x, me.z, (curPyr && pyr) ? 'pyramid' : curCave && !!cave, curRoom >= 0);   // 지형 이름 알림
    myAvatar.position.set(me.x, me.y, me.z);
    myAvatar.rotation.y = me.ry;
    // 대쉬 모션: 달리기 동작을 빠르게 + 몸을 이동 방향으로 기울임 (끝나면 부드럽게 원래대로)
    dashLean += ((dashT > 0 ? 1 : 0) - dashLean) * (1 - Math.exp(-(dashT > 0 ? 22 : 12) * dt));
    myAvatar.rotation.x = dashPitch * dashLean;
    myAvatar.rotation.z = dashRoll * dashLean;
    if (dead) {   // 쓰러지는 모션: 뒤로 넘어지며 살짝 옆으로 기울고, 누운 몸이 땅에 묻히지 않게 조금 올림
      deadT += dt;
      const f = fallCurve(deadT / DEATH_FALL);
      myAvatar.rotation.x = -(Math.PI / 2) * 0.97 * f;
      myAvatar.rotation.z = deadSide * 0.25 * f;
      myAvatar.position.y = me.y + 0.12 * f;
    }
    if (held && ftMod && !dead && held.avY !== undefined) {   // 입에 물린 몸: 머리를 아래로 거꾸로 매달리고 흔들림에 따라 좌우로 흔들려요
      myAvatar.rotation.x = 2.5;
      myAvatar.rotation.z = Math.sin(held.t * 22) * 0.18;
      myAvatar.position.y = held.avY;
    }
    myAvatar.userData.ninja = myJob === 'rogue' && !dead && !held;
    animateHumanoid(myAvatar, dt, dead ? 0 : dashFrame ? 13 : moved / Math.max(dt, 1e-4), swimming ? true : grounded, swimming ? 0 : vy,
      swimming ? { sp: moved / Math.max(dt, 1e-4), vy: swimVy, fast: RUN_TOGGLE ? runOn : !!(keys.ControlLeft || keys.ControlRight) } : null);
    if (mosqFx) {   // 정글 모기떼 (땅 위 정글 안에서만 보임)
      try { mosqFx.update(dt, me, curRoom < 0 && !curCave && T.biome(me.x, me.z) === 'forest'); }
      catch (err) { console.error('모기 오류 (모기만 끕니다):', err); mosqFx = null; }
    }
    fovKick += ((dashT > 0 ? 9 : 0) - fovKick) * (1 - Math.exp(-14 * dt));
    if (Math.abs(fovKick) > 0.02 || camera.fov !== baseFov) {
      camera.fov = baseFov + (Math.abs(fovKick) > 0.02 ? fovKick : 0);
      camera.updateProjectionMatrix();
    }

    // 3인칭 카메라 (360도 궤도 회전, 시프트락이면 어깨 너머 시점)
    slk += ((shiftLock ? 1 : 0) - slk) * (1 - Math.exp(-10 * dt));
    const side = 1.3 * slk * CAM_SCALE;
    const dist = (9 - 1.5 * slk) * CAM_SCALE * Math.max(zoomRaw, ZOOM_FP);
    const fp = zoomRaw <= ZOOM_FP;   // 끝까지 확대 = 1인칭

    const tx = me.x + rx * side;
    const tz = me.z + rz * side;

    const cx = tx + Math.sin(me.yaw) * Math.cos(me.pitch) * dist;
    const cz = tz + Math.cos(me.yaw) * Math.cos(me.pitch) * dist;

    const eyeH = swimming ? 0.95 * CHAR_SCALE : 1.5 * CHAR_SCALE;   // 수영 중엔 엎드린 몸(엉덩이 높이)을 바라봄
    let cy = Math.max(
      me.y + Math.sin(me.pitch) * dist + eyeH,
      groundY(cx, cz) + (swimming ? 0.8 : 1.5 * CHAR_SCALE)
    );
    if (swimming) {   // 몸이 물속으로 들어가면 카메라도 같이 물속으로 (수면에 가려 안 보이지 않게)
      const sub = Math.min(1, Math.max(0, (WATER_LEVEL - 1.5 - me.y) / 1.2));
      cy += (Math.min(cy, WATER_LEVEL - 0.4) - cy) * sub;
    }

    const ty = me.y + eyeH;
    if (curRoom >= 0 || inHouse >= 0 || (curCave && cave) || (curPyr && pyr)) {
      // 방 안/여관 안: 시선 방향(위/아래)은 입력 그대로 두고, 벽/천장/바닥에 닿으면
      // 같은 방향 선상에서 캐릭터 쪽으로만 거리를 줄임 (방향이 바뀌지 않아 위아래가 뒤집히지 않음)
      const fit = (x, y, z) => (curPyr && pyr) ? pyr.layout.clampCamera(x, y, z) : (curCave && cave) ? cave.layout.clampCamera(x, y, z) : curRoom >= 0 ? clampCameraRoom(curRoom, x, y, z) : clampCameraInRoom(inHouse, x, y, z, me.y);
      const ry0 = ty + Math.sin(me.pitch) * dist;   // 지형 보정 없는 원래 카메라 높이
      const ok = (m) => {
        const x = tx + (cx - tx) * m, y = ty + (ry0 - ty) * m, z = tz + (cz - tz) * m;
        const c = fit(x, y, z);
        return Math.abs(c.x - x) + Math.abs(c.y - y) + Math.abs(c.z - z) < 1e-4;
      };
      let lo = 0, hi = 1;
      if (ok(1)) lo = 1;
      else {
        for (let i = 0; i < 12; i++) {
          const m = (lo + hi) / 2;
          if (ok(m)) lo = m; else hi = m;
        }
      }
      lo = Math.max(lo, 0.25);   // 머리 속으로 파고들지 않게 최소 거리 유지
      const c = fit(tx + (cx - tx) * lo, ty + (ry0 - ty) * lo, tz + (cz - tz) * lo);
      camera.position.set(c.x, c.y, c.z);
    } else camera.position.set(cx, cy, cz);
    camera.up.set(0, 1, 0);
    myAvatar.visible = !fp;
    if (fp) {   // 1인칭: 캐릭터 눈 위치에서 바라보는 방향으로 봄
      const hy = swimming ? me.y + 1.5 : me.y + 1.6 * CHAR_SCALE, cp = Math.cos(me.pitch);
      const ex = swimming ? me.x + Math.sin(me.ry) * 0.9 : me.x, ez = swimming ? me.z + Math.cos(me.ry) * 0.9 : me.z;
      camera.position.set(ex, hy, ez);
      camera.lookAt(ex - Math.sin(me.yaw) * cp, hy - Math.sin(me.pitch), ez - Math.cos(me.yaw) * cp);
    } else camera.lookAt(tx, ty, tz);
    cut.apply(camera, dt);   // 컷씬이면 카메라를 영화처럼 (끝나면 평소 카메라로 부드럽게 돌아옴)
    updateCritPops(dt);   // 치명타 글씨 위치·사라짐
    chief.update(dt, me);   // 이장: 숨쉬기·눈 깜빡임·가까이 오면 바라봄
    for (const n of jobNpcs) n.update(dt, me);   // 전직 NPC 4명도 같은 움직임
    updateDoorHint();   // 문 옆에 뜨는 반투명 안내 (카메라 위치가 정해진 뒤에 화면 좌표로 바꿈)

    // 물속 효과: 카메라가 수면 아래로 내려가면 시야가 푸르러지고 멀리는 뿌옇게 보임
    {
      const inWorld = curRoom < 0 && inHouse < 0 && !(curCave && cave) && !(curPyr && pyr);
      const cyc = camera.position.y;
      if (!uwOn && cyc < WATER_LEVEL - 0.05) uwOn = true; else if (uwOn && cyc > WATER_LEVEL + 0.25) uwOn = false;
      const want = inWorld && uwOn ? 1 : 0;
      uwK += (want - uwK) * (1 - Math.exp(-9 * dt));
      if (!want && uwK < 0.004) uwK = 0;
      window.__uw = uwK;   // sky.js 가 안개·배경색을 물빛으로 바꿈
      uwEl.style.opacity = uwK.toFixed(3);
      const deepK = Math.min(1, Math.max(0, (WATER_LEVEL - camera.position.y - 22) / 65));   // 해구로 내려갈수록 어두워짐
      deepEl.style.opacity = (deepK * uwK * 0.96).toFixed(3);
      scene.fog.near = fog0.near + (1.5 - fog0.near) * uwK;
      scene.fog.far = fog0.far + (70 - fog0.far) * uwK;
      if (cut.wide && !uwK) {   // 멀리서 피라미드 전체를 보여 주는 컷씬: 안개를 걷고 멀리까지 그려요
        scene.fog.near = fog0.near + (520 - fog0.near) * cut.blend;
        scene.fog.far = fog0.far + (1800 - fog0.far) * cut.blend;
      }
      const wantFar = cut.wide ? 1900 : 400;
      if (camera.far !== wantFar) { camera.far = wantFar; camera.updateProjectionMatrix(); }
      ceil.visible = uwK > 0.01;
      if (ceil.visible) {
        ceilMat.opacity = 0.9 * uwK;
        ceilMat.color.setRGB(0.17, 0.6, 0.78).multiplyScalar(0.2 + 0.8 * (window.__uwLit ?? 1));
        ceil.position.set(me.x, WATER_LEVEL + 0.04, me.z);
      }
    }

    // 물: 격자에 맞춰 움직여서 파도가 떨리지 않게 하고, 시간을 흘려보냄 (용암도 같은 시간 사용)
    water.position.x = Math.round(me.x / WATER_STEP) * WATER_STEP;
    water.position.z = Math.round(me.z / WATER_STEP) * WATER_STEP;
    waterUniforms.uTime.value += dt;

    updateChunks(me.x, me.z);
    if (marlins) marlins.update(dt);
    seaLife.update(me.x, me.z, dt, curRoom < 0 && !(curCave && cave) && !(curPyr && pyr));   // 해초·산호

    // 나침반 (0.1초마다)
    compassTimer += dt;
    if (compassTimer > 0.1) {
      compassTimer = 0;
      updateCompass();
    }

    // 다른 플레이어 위치 보간
    for (const remote of remotes.values()) {
      // 땅 밑 방에 있는 사람은 땅 위에서 보이면 안 됨 (높이 차이로 판단). 방 출입(순간이동)은 미끄러지지 않고 바로 이동
      remote.g.visible = Math.abs(remote.t.y - me.y) < 60;
      if (Math.hypot(remote.t.x - remote.g.position.x, remote.t.z - remote.g.position.z) + Math.abs(remote.t.y - remote.g.position.y) > 25) {
        remote.g.position.set(remote.t.x, remote.t.y, remote.t.z);
      }
      const k = 1 - Math.exp(-12 * dt);
      const ox = remote.g.position.x;
      const oy = remote.g.position.y;
      const oz = remote.g.position.z;

      remote.g.position.x += (remote.t.x - remote.g.position.x) * k;
      remote.g.position.y += (remote.t.y + (remote.lift || 0) - remote.g.position.y) * k;
      remote.g.position.z += (remote.t.z - remote.g.position.z) * k;
      remote.g.rotation.y = remote.t.ry;
      remote.g.rotation.order = 'YXZ';
      if (remote.dead) {   // 다른 플레이어가 쓰러진 모습
        remote.dd = (remote.dd || 0) + dt;
        const f = fallCurve(remote.dd / DEATH_FALL);
        remote.g.rotation.x = -(Math.PI / 2) * 0.97 * f;
        remote.g.rotation.z = (remote.side || 1) * 0.25 * f;
        remote.lift = 0.12 * f;
      } else if (remote.dd) { remote.dd = 0; remote.lift = 0; remote.g.rotation.x = 0; remote.g.rotation.z = 0; }

      // 위치 변화로 속도를 구해서 걷기/점프 애니메이션 재생
      const idt = Math.max(dt, 1e-4);
      const kk = 1 - Math.exp(-10 * dt);
      remote.sp = (remote.sp ?? 0) + (Math.hypot(remote.g.position.x - ox, remote.g.position.z - oz) / idt - (remote.sp ?? 0)) * kk;
      remote.vy = (remote.vy ?? 0) + ((remote.g.position.y - oy) / idt - (remote.vy ?? 0)) * kk;

      const rGround = T.height(remote.g.position.x, remote.g.position.z);
      const rSwim = WATER_LEVEL - rGround > 1.8 && remote.g.position.y < WATER_LEVEL - 0.6 && remote.g.position.y > rGround + 0.6;   // 헤엄치는 다른 플레이어
      const rAir = remote.g.position.y - rGround > 0.5;
      if (remote.dead) animateHumanoid(remote.g, dt, 0, true, 0, null);
      else animateHumanoid(remote.g, dt, remote.sp, rSwim ? true : !rAir, rSwim ? 0 : remote.vy, rSwim ? { sp: remote.sp, vy: remote.vy } : null);
    }

    if (skillFx) { try { skillFx.update(dt); } catch (err) { console.error('스킬 이펙트 오류 (이펙트만 끕니다):', err); skillFx = null; } }
    if (goblins) {
      try { goblins.update(dt); } catch (err) { console.error('고블린 오류 (고블린만 끕니다):', err); goblins = null; }
    }
    if (rabbits) {
      try { rabbits.update(dt); } catch (err) { console.error('토끼 오류 (토끼만 끕니다):', err); rabbits = null; }
    }
    if (slimes) {
      try { slimes.update(dt); } catch (err) { console.error('슬라임 오류 (슬라임만 끕니다):', err); slimes = null; }
    }
    if (gorillas) {
      try { gorillas.update(dt); } catch (err) { gorError('고릴라 그리기 오류 (고릴라만 끕니다)', err); gorillas = null; }
    }
    if (scorpions) {
      try { scorpions.update(dt); } catch (err) { scoError('전갈 그리기 오류 (전갈만 끕니다)', err); scorpions = null; }
    }
    if (mummies) {
      try { mummies.update(dt); } catch (err) { mumError('미라 그리기 오류 (미라만 끕니다)', err); mummies = null; }
    }
    try { updateBlessAuras(dt); } catch (err) { console.error('사막의 가호 이펙트 오류:', err); }
    if (jackals) {
      try { jackals.update(dt); } catch (err) { jacError('자칼 그리기 오류 (자칼만 끕니다)', err); jackals = null; }
    }
    if (rafflesias) {
      try { rafflesias.update(dt); } catch (err) { console.error('라플레시아 그리기 오류 (라플레시아만 끕니다):', err); rafflesias = null; }
    }
    if (flytraps) {
      try { flytraps.update(dt); } catch (err) { console.error('파리지옥 그리기 오류 (파리지옥만 끕니다):', err); flytraps = null; }
    }
    if (boss) {
      try { boss.update(dt, me); } catch (err) { console.error('보스 오류 (보스만 끕니다):', err); boss = null; }
    }
    if (tribe) {
      try { tribe.update(dt); } catch (err) { console.error('부족지 오류 (부족지만 끕니다):', err); tribe = null; }
    }
    if (portalGates) { try { portalGates.update(dt); } catch (err) { console.error('포탈 모습 오류:', err); portalGates = null; } }
    if (mobFx) { try { mobFx.update(dt); } catch (err) { console.error('몬스터 상태이상 이펙트 오류:', err); mobFx = null; } }
    if (awakenFx) awakenFx.update(dt);
    if (slamFxMine) { try { slamFxMine.update(dt); } catch (err) { console.error('내려찍기 이펙트 오류:', err); slamFxMine = null; } }
    if (slamFxRemote) { try { slamFxRemote.update(dt); } catch (err) { console.error('내려찍기 이펙트 오류:', err); slamFxRemote = null; } }
    if (jobSkillFx) { try { jobSkillFx.update(dt); } catch (err) { console.error('직업 스킬 이펙트 오류:', err); jobSkillFx = null; } }
    if (orbFx) { try { orbFx.update(dt); } catch (err) { console.error('마나 구체 연출 오류:', err); orbFx = null; } }
    if (arrowFx) { try { arrowFx.update(dt); } catch (err) { console.error('화살 연출 오류:', err); arrowFx = null; } }
    if (jobFx) { try { jobFx.update(dt); } catch (err) { console.error('직업 스킬 이펙트 오류 (이펙트만 끕니다):', err); jobFx = null; } }
    if (cave && !curCave && !diving && curRoom < 0) {   // 땅 위에서 동굴 구멍(검은 원) 안으로 들어서면 떨어져 동굴로
      const en = cave.entrance;
      if (Math.abs(me.y - en.y) < 8 && Math.hypot(me.x - en.x, me.z - en.z) < en.dive) {
        diving = true;
        fadeEl.style.opacity = '1';
        setTimeout(() => { diving = false; if (!curCave) enterCave(); }, 240);
      }
    }
    if (cave) { try { cave.update(dt, curCave); } catch (err) { console.error('동굴 오류 (동굴만 끕니다):', err); cave = null; curCave = false; } }
    if (golems) { try { golems.update(dt, curCave); } catch (err) { console.error('골렘 오류 (골렘만 끕니다):', err); golems = null; } }
    if (sandFx) { try { sandFx.update(dt); } catch (err) { console.error('모래 스킬 이펙트 오류:', err); sandFx = null; } }
    if (phaCombat) { try { phaCombat.update(dt); } catch (err) { console.error('파라오 싸움 화면 오류:', err); phaCombat = null; } }
    if (pyr) {
      try {
        pyr.update(dt, me.x, me.z);
        if (!curPyr && !pyrGateBusy && curRoom < 0 && !curCave && pyr.gateOpen()) {   // 다 솟은 피라미드의 돌문 앞 발판에 들어서면 안으로
          const g = pyr.gate;
          if (Math.hypot(me.x - g.x, me.z - g.z) < g.r && Math.abs(me.y - T.height(me.x, me.z)) < 6) {
            pyrGateBusy = true; fadeEl.style.opacity = '1';
            setTimeout(() => { pyrGateBusy = false; if (!curPyr) enterPyramid(); }, 240);
          }
        }
        if (curPyr && !cut.active && !dead) {   // 관 사정거리 안에 처음 들어서면 서버에 "깨워도 돼요?"
          if (pyr.pharaohState !== 'sleep' || pyr.pharaohPlaying) phaAsked = true;
          else if (!phaAsked && pyr.pharaohWakeReady(me.x, me.z)) { phaAsked = true; socket.emit('pha:wake'); setTimeout(() => { if (pyr && pyr.pharaohState === 'sleep') phaAsked = false; }, 4000); }
        }
      } catch (err) { console.error('피라미드 오류 (피라미드만 끕니다):', err); pyr = null; curPyr = false; }
    }
    if (tombMums && curPyr) { try { tombMums.update(dt); } catch (err) { console.error('무덤 미라 그리기 오류:', err); tombMums = null; } }

    // 서버로 이동 정보 전송
    sendTimer += dt;

    if (sendTimer > 0.05) {
      sendTimer = 0;

      socket.emit('move', {
        x: me.x,
        y: me.y,
        z: me.z,
        ry: me.ry
      });
    }

    // 자연 오브젝트: 배치 계산은 프레임 예산 안에서, 빠른 이동(×30 이상)에는 새 배치를 미룸
    if (curRoom >= 0) updatePortalCamera();        // 방 안에서는 유령 위치 기준으로 자연 오브젝트를 불러옴
    if (!curCave && !curPyr) nature.update(curRoom >= 0 ? vcam : camera, { fast: fast && fastMult >= 30 });   // 동굴 안에선 땅 위 자연물이 필요 없음
    const ns = nature.stats();
    const ri = renderer.info.render;   // 직전 프레임 값 (render 전에 읽음)

    $('hud').textContent =
      `X ${me.x.toFixed(0)}  Z ${me.z.toFixed(0)}\n` +
      `청크 ${chunks.size}  접속 ${remotes.size + 1}명\n` +
      `자연 ${ns.instances}개  대기 ${ns.queued}\n` +
      `드로우콜 ${ri.calls}  삼각형 ${ri.triangles}`;


    const shk = pyr && !cut.active ? pyr.shakeOffset(me.x, me.z) : null;   // 피라미드가 울릴 때 화면 흔들림
    if (shk) camera.position.add(shk);
    if (awakenFx) awakenFx.before(camera, myAvatar);
    if (curRoom >= 0) {
      renderPortal();                              // 창문에 보일 바깥 풍경을 먼저 그림
      // 방 안 화면에는 방/조명/캐릭터만 그리면 되므로 땅·자연·마을은 잠깐 숨겨서 그리기 부담을 줄임
      const keep = new Set([myAvatar]);
      for (const r of remotes.values()) keep.add(r.g);
      const hidden = [];
      for (const o of scene.children) {
        if (o.isLight || o.userData.keepInRoom || keep.has(o) || !o.visible) continue;
        o.visible = false; hidden.push(o);
      }
      renderer.render(scene, camera);
      for (const o of hidden) o.visible = true;
    } else if ((curCave && cave) || (curPyr && pyr)) {
      const inPy = curPyr && pyr;   // 피라미드 안이면 따뜻한 어둠, 동굴이면 푸른 어둠
      // 동굴·피라미드 안: 땅·하늘·자연·마을은 잠깐 숨기고(깊은 땅 밑이라 어차피 안 보임) 동굴만 어둡게 그림
      const keep = new Set([myAvatar]);
      for (const r of remotes.values()) keep.add(r.g);
      const hidden = [];
      for (const o of scene.children) {
        if (o.isLight || o.userData.keepInRoom || o.userData.keepInCave || keep.has(o) || !o.visible) continue;
        o.visible = false; hidden.push(o);
      }
      const bg0 = scene.background, fog0 = scene.fog;
      scene.background = inPy ? pyrBg : caveBg; scene.fog = inPy ? pyrFog : caveFog;
      const hemi = scene.children.find((o) => o.isHemisphereLight);
      const h0 = hemi ? { c: hemi.color.getHex(), g: hemi.groundColor.getHex(), i: hemi.intensity } : null, s0 = sun.intensity;
      if (hemi) {   // 캐릭터·골렘에 입히는 주변광: 가까운 수정 색으로 은은하게 물듦
        if (inPy) { const pa = pyr.interiorAmbient; hemi.color.setRGB(pa[0], pa[1], pa[2]); hemi.groundColor.setRGB(pa[0] * 0.5, pa[1] * 0.5, pa[2] * 0.5); }
        else { cave.ambientAt(me.x, me.y, me.z, caveAmb); hemi.color.setRGB(caveAmb[0], caveAmb[1], caveAmb[2]); hemi.groundColor.setRGB(caveAmb[0] * 0.4, caveAmb[1] * 0.4, caveAmb[2] * 0.5); }
        hemi.intensity = 1.0;
      }
      sun.intensity = 0.02;
      renderer.render(scene, camera);
      scene.background = bg0; scene.fog = fog0;
      if (hemi) { hemi.color.setHex(h0.c); hemi.groundColor.setHex(h0.g); hemi.intensity = h0.i; }
      sun.intensity = s0;
      for (const o of hidden) o.visible = true;
    } else renderer.render(scene, camera);
    if (awakenFx) awakenFx.after(camera);
    if (shk) camera.position.sub(shk);
  }

  // 초기 청크를 빠르게 생성
  updateChunks(me.x, me.z);
  updateChunks(me.x, me.z);
  updateChunks(me.x, me.z);
  updateCompass();

  loop();
      }
