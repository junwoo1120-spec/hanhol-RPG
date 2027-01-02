const express = require('express');
const http = require('http');
const { Server } = require('socket.io');

const app = express();
const server = http.createServer(app);
const io = new Server(server);
// .mjs 파일(goblin.mjs)을 자바스크립트로 인식시키기. 안 하면 브라우저가 모듈 로드를 거부해요.
try { if (express.static.mime) express.static.mime.define({ 'application/javascript': ['mjs'] }); } catch (e) { /* 무시 */ }
app.get('/api/seed', (req, res) => res.json({ seed: SEED }));   // 시작 화면의 항공 영상이 실제 월드와 같은 지형을 그리도록 월드 seed 를 알려줘요 (로그인 전에도 필요)
app.use(express.static('public', { setHeaders: (res, fp) => { if (/\.(html|js|mjs)$/.test(fp)) res.setHeader('Cache-Control', 'no-cache'); } }));   // 코드 파일은 매번 새 버전인지 확인 (예전 items.mjs 가 브라우저에 남아 퀘스트가 안 이어지던 문제 방지)
// ---------- 회원가입 / 로그인 (accounts.js) ----------
const acc = require('./accounts.js');
app.set('trust proxy', 1);
app.use('/api', express.json({ limit: '2kb' }));
const authApi = (fn) => async (req, res) => {
  try { res.json(await fn(req.body || {}, req.ip || 'x')); }
  catch (e) { console.error('인증 오류:', e); res.status(500).json({ ok: false, error: 'server', message: '서버 오류가 났어요. 잠시 뒤에 다시 해주세요.' }); }
};
app.post('/api/register', authApi((b, ip) => acc.register(b.nick, b.password, ip)));
app.post('/api/login', authApi((b, ip) => acc.login(b.nick, b.password, ip)));
app.post('/api/resume', authApi((b) => { const v = acc.verify(b.token); return v ? { ok: true, nick: v.name } : { ok: false, error: 'expired' }; }));
app.post('/api/logout', authApi((b) => { acc.logout(b.token); return { ok: true }; }));

const fs = require('fs');
const path = require('path');
const { pathToFileURL } = require('url');

const SEED = Number(process.env.WORLD_SEED) || 12345;
const MAX_PLAYERS = 20;
const MAX_SPEED = 30;      // units/sec (달리기 14 + 여유)
const FAST_MULT = 100;     // 클라이언트 FAST_MULT와 같은 값
const players = new Map();
const openDoors = new Set();   // 열려 있는 문 (집 번호). 접속자끼리 같은 상태를 보도록 서버가 기억
const MAX_DOORS = 64;
const ATTACK_MIN_MS = 550;   // 평타 최소 간격 (클라이언트 쿨다운 0.7초보다 조금 느슨하게 → 네트워크 지터 허용)
const EQUIP_MIN_MS = 300;    // 장착/해제 토글 최소 간격

// ---------- 고블린 (평원 몬스터) ----------
// 위치·추적·공격·체력은 전부 서버가 정해요. 계산 코드는 public/js/goblin-ai.mjs (브라우저도 같은 설정값을 읽음).
// terrain.js 는 브라우저용 ESM 이라 파일 내용을 읽어서 불러와요 (파일을 따로 복사해 둘 필요 없음).
let sim = null;
let SKILLS = null;   // goblin-ai.mjs 의 스킬 설정 (쿨타임 등)
let ATK_DELAY = 0.25;   // 평타가 시작되고 실제로 맞는 순간까지(초). goblin-ai.mjs 의 PLAYER_ATK.DELAY
let ARROW_BASE = 2;   // 평타 기본 데미지 (goblin-ai.mjs 의 PLAYER_ATK.DAMAGE). 화살·마나 구체는 여기에 각자의 DMG 비율을 곱해요
(async () => {
  try {
    const src = fs.readFileSync(path.join(__dirname, 'public/js/terrain.js'), 'utf8');
    const terr = await import('data:text/javascript;base64,' + Buffer.from(src).toString('base64'));
    const ai = await import(pathToFileURL(path.join(__dirname, 'public/js/goblin-ai.mjs')).href);
    sim = ai.createGoblinSim({ T: terr.makeTerrain(SEED), seed: SEED, WATER_LEVEL: terr.WATER_LEVEL, VILLAGE: terr.VILLAGE, PLAY_RADIUS: terr.PLAY_RADIUS });
    SKILLS = ai.SKILLS;
    if (ai.PLAYER_ATK && Number.isFinite(ai.PLAYER_ATK.DAMAGE)) ARROW_BASE = ai.PLAYER_ATK.DAMAGE;
    if (ai.PLAYER_ATK && Number.isFinite(ai.PLAYER_ATK.DELAY)) ATK_DELAY = ai.PLAYER_ATK.DELAY;
    if (ai.PLAYER_ATK && Number.isFinite(ai.PLAYER_ATK.REACH)) { ARROW.RANGE = ai.PLAYER_ATK.REACH * ARROW.RANGE_MUL; MANA_ORB.RANGE = ai.PLAYER_ATK.REACH * MANA_ORB.RANGE_MUL; }   // 사거리 = 평타 사거리의 배수
    console.log('고블린 ' + sim.goblins.length + '마리 배치 완료');
  } catch (e) {
    console.error('고블린 시스템 로드 실패 (고블린 없이 계속 진행):', e);
  }
})();

// ---------- 토끼 (평원 초반부 몬스터, 선공 없음) ----------
// 고블린과 같은 방식이에요. 계산 코드는 public/js/rabbit-ai.mjs. 로드에 실패해도 고블린·게임은 그대로 돌아가요.
let rabSim = null;
(async () => {
  try {
    const src = fs.readFileSync(path.join(__dirname, 'public/js/terrain.js'), 'utf8');
    const terr = await import('data:text/javascript;base64,' + Buffer.from(src).toString('base64'));
    const ai = await import(pathToFileURL(path.join(__dirname, 'public/js/rabbit-ai.mjs')).href);
    rabSim = ai.createRabbitSim({ T: terr.makeTerrain(SEED), seed: SEED, WATER_LEVEL: terr.WATER_LEVEL, VILLAGE: terr.VILLAGE, PLAY_RADIUS: terr.PLAY_RADIUS });
    console.log('토끼 ' + rabSim.rabbits.length + '마리 배치 완료');
  } catch (e) {
    console.error('토끼 시스템 로드 실패 (토끼 없이 계속 진행):', e);
  }
})();

// ---------- 슬라임 (슬라임 고원 = 평원 동쪽~남동쪽, 선공) ----------
// 고블린·토끼와 같은 방식이에요. 계산 코드는 public/js/slime-ai.mjs. 로드에 실패해도 다른 몬스터·게임은 그대로 돌아가요.
let sliSim = null;
(async () => {
  try {
    const src = fs.readFileSync(path.join(__dirname, 'public/js/terrain.js'), 'utf8');
    const terr = await import('data:text/javascript;base64,' + Buffer.from(src).toString('base64'));
    const ai = await import(pathToFileURL(path.join(__dirname, 'public/js/slime-ai.mjs')).href);
    sliSim = ai.createSlimeSim({ T: terr.makeTerrain(SEED), seed: SEED, WATER_LEVEL: terr.WATER_LEVEL, VILLAGE: terr.VILLAGE, PLAY_RADIUS: terr.PLAY_RADIUS });
    console.log('슬라임 ' + sliSim.slimes.length + '마리 배치 완료');
  } catch (e) {
    console.error('슬라임 시스템 로드 실패 (슬라임 없이 계속 진행):', e);
  }
})();

// ---------- 고릴라 (정글 몬스터: 가운데를 조금 비운 정글을 3구역으로 나눠 구역마다 한 마리) ----------
// 계산 코드는 public/js/gorilla-ai.mjs. 로드에 실패해도 다른 몬스터·게임은 그대로 돌아가요.
let gorillaSim = null;
let lastGorZone = 0;   // 고릴라 구역 모양(지도용)을 마지막으로 보낸 시각
(async () => {
  try {
    const src = fs.readFileSync(path.join(__dirname, 'public/js/terrain.js'), 'utf8');
    const terr = await import('data:text/javascript;base64,' + Buffer.from(src).toString('base64'));
    const ai = await import(pathToFileURL(path.join(__dirname, 'public/js/gorilla-ai.mjs')).href);
    gorillaSim = ai.createGorillaSim({ T: terr.makeTerrain(SEED), seed: SEED, WATER_LEVEL: terr.WATER_LEVEL, PLAY_RADIUS: terr.PLAY_RADIUS });
    console.log('고릴라 ' + gorillaSim.gorillas.length + '마리 배치 완료');
  } catch (e) {
    console.error('고릴라 시스템 로드 실패 (고릴라 없이 계속 진행):', e);
  }
})();

// ---------- 자칼 (사막 몬스터: 사막을 3등분한 한 구역에 무리로 살아요. 울부짖은 뒤 달려와 물어뜯음) ----------
// 계산 코드는 public/js/jackal-ai.mjs, 구역 계산은 public/js/monster-zones.mjs. 로드에 실패해도 다른 몬스터·게임은 그대로 돌아가요.
let marlinSim = null;   // 청새치
(async () => {
  try {
    const load = (f) => import(pathToFileURL(path.join(__dirname, f)).href);
    const terr = await load('public/js/terrain.js'), ai = await load('public/js/marlin-ai.mjs');
    marlinSim = ai.createMarlinSim({ T: terr.makeTerrain(SEED), WATER_LEVEL: terr.WATER_LEVEL, PLAY_RADIUS: terr.PLAY_RADIUS });
    console.log('청새치 ' + marlinSim.marlins.length + '마리 배치 완료');
  } catch (e) { console.error('청새치 로드 실패:', e); }
})();
let jackalSim = null;
(async () => {
  try {
    const src = fs.readFileSync(path.join(__dirname, 'public/js/terrain.js'), 'utf8');
    const terr = await import('data:text/javascript;base64,' + Buffer.from(src).toString('base64'));
    const ai = await import(pathToFileURL(path.join(__dirname, 'public/js/jackal-ai.mjs')).href);
    jackalSim = ai.createJackalSim({ T: terr.makeTerrain(SEED), seed: SEED, WATER_LEVEL: terr.WATER_LEVEL, PLAY_RADIUS: terr.PLAY_RADIUS, VILLAGE: terr.VILLAGE });
    console.log('자칼 ' + jackalSim.jackals.length + '마리 배치 완료');
  } catch (e) {
    console.error('자칼 시스템 로드 실패 (자칼 없이 계속 진행):', e);
  }
})();

// ---------- 전갈 (사막 몬스터: 자칼 구역이 아닌 다른 3분의 1. 집게로 내려치고, 맞으면 30% 확률로 독) ----------
// 계산 코드는 public/js/scorpion-ai.mjs. 로드에 실패해도 다른 몬스터·게임은 그대로 돌아가요.
let scorpionSim = null, SCOR_CFG = null;
(async () => {
  try {
    const src = fs.readFileSync(path.join(__dirname, 'public/js/terrain.js'), 'utf8');
    const terr = await import('data:text/javascript;base64,' + Buffer.from(src).toString('base64'));
    const ai = await import(pathToFileURL(path.join(__dirname, 'public/js/scorpion-ai.mjs')).href);
    SCOR_CFG = ai.SCORPION;
    scorpionSim = ai.createScorpionSim({ T: terr.makeTerrain(SEED), seed: SEED, WATER_LEVEL: terr.WATER_LEVEL, PLAY_RADIUS: terr.PLAY_RADIUS, VILLAGE: terr.VILLAGE });
    console.log('전갈 ' + scorpionSim.scorpions.length + '마리 배치 완료');
  } catch (e) {
    console.error('전갈 시스템 로드 실패 (전갈 없이 계속 진행):', e);
  }
})();

// ---------- 미라 (사막 몬스터: 자칼·전갈 구역이 아닌 남은 사막. 몸에 모래 회오리를 두르는 '사막의 가호'로 받는 피해 -50%, 주는 피해 +50%) ----------
// 계산 코드는 public/js/mummy-ai.mjs. 로드에 실패해도 다른 몬스터·게임은 그대로 돌아가요.
let mummySim = null, MUM_CFG = null;
(async () => {
  try {
    const src = fs.readFileSync(path.join(__dirname, 'public/js/terrain.js'), 'utf8');
    const terr = await import('data:text/javascript;base64,' + Buffer.from(src).toString('base64'));
    const ai = await import(pathToFileURL(path.join(__dirname, 'public/js/mummy-ai.mjs')).href);
    MUM_CFG = ai.MUMMY;
    mummySim = ai.createMummySim({ T: terr.makeTerrain(SEED), seed: SEED, WATER_LEVEL: terr.WATER_LEVEL, PLAY_RADIUS: terr.PLAY_RADIUS, VILLAGE: terr.VILLAGE });
    console.log('미라 ' + mummySim.mummies.length + '마리 배치 완료');
  } catch (e) {
    console.error('미라 시스템 로드 실패 (미라 없이 계속 진행):', e);
  }
})();

// ---------- 라플레시아 (정글 식인 식물: 정글 나머지 3분의 1 구역, 가만히 있다가 사람이 다가오면 노란 꽃가루로 중독 + 멀미) ----------
// 계산 코드는 public/js/rafflesia-ai.mjs. 로드에 실패해도 다른 몬스터·게임은 그대로 돌아가요.
let rafflesiaSim = null, RAFF_CFG = null;
(async () => {
  try {
    const src = fs.readFileSync(path.join(__dirname, 'public/js/terrain.js'), 'utf8');
    const terr = await import('data:text/javascript;base64,' + Buffer.from(src).toString('base64'));
    const ai = await import(pathToFileURL(path.join(__dirname, 'public/js/rafflesia-ai.mjs')).href);
    RAFF_CFG = ai.RAFFLESIA;
    rafflesiaSim = ai.createRafflesiaSim({ T: terr.makeTerrain(SEED), seed: SEED, WATER_LEVEL: terr.WATER_LEVEL, PLAY_RADIUS: terr.PLAY_RADIUS });
    console.log('라플레시아 ' + rafflesiaSim.plants.length + '마리 배치 완료');
  } catch (e) {
    console.error('라플레시아 시스템 로드 실패 (라플레시아 없이 계속 진행):', e);
  }
})();

// ---------- 파리지옥 (정글 식인 식물: 정글 마지막 3분의 1 구역, 머리 4개가 번갈아 물어뜯고 5% 확률로 입에 넣고 땅에 5번 박음) ----------
// 계산 코드는 public/js/flytrap-ai.mjs. 로드에 실패해도 다른 몬스터·게임은 그대로 돌아가요.
let flytrapSim = null, FLY_CFG = null;
(async () => {
  try {
    const src = fs.readFileSync(path.join(__dirname, 'public/js/terrain.js'), 'utf8');
    const terr = await import('data:text/javascript;base64,' + Buffer.from(src).toString('base64'));
    const ai = await import(pathToFileURL(path.join(__dirname, 'public/js/flytrap-ai.mjs')).href);
    FLY_CFG = ai.FLYTRAP;
    flytrapSim = ai.createFlytrapSim({ T: terr.makeTerrain(SEED), seed: SEED, WATER_LEVEL: terr.WATER_LEVEL, PLAY_RADIUS: terr.PLAY_RADIUS });
    console.log('파리지옥 ' + flytrapSim.plants.length + '마리 배치 완료');
  } catch (e) {
    console.error('파리지옥 시스템 로드 실패 (파리지옥 없이 계속 진행):', e);
  }
})();

// ---------- 아이템 · 스킬북 (인벤토리 / 배우기 / 장착) ----------
// 목록·설명·확률·수치는 public/js/items.mjs. 로드에 실패해도 게임은 그대로 돌아가요(아이템만 못 얻음).
// 플레이어 정보: p.inv = [{ id, n }] (인벤토리), p.learned = ['slam'] (배운 스킬), p.slots = { E, R, T } (각 칸에 장착한 스킬 id | null)
// ---------- 직업(전직): 전사·궁수·마법사·도적. 설정은 public/js/jobs.mjs ----------
let JOBS_MOD = null;
(async () => {
  try { JOBS_MOD = await import(pathToFileURL(path.join(__dirname, 'public/js/jobs.mjs')).href); }
  catch (e) { console.error('직업 정보 로드 실패 (전직 없이 계속 진행):', e); }
})();
let ITEMS_MOD = null;
(async () => {
  try { ITEMS_MOD = await import(pathToFileURL(path.join(__dirname, 'public/js/items.mjs')).href); }
  catch (e) { console.error('아이템 정보 로드 실패 (아이템 없이 계속 진행):', e); }
})();
// 진행 상황(인벤토리·스킬·장비·레벨·마지막 위치)은 계정에 저장돼요 (accounts.js → DATA_DIR/accounts.json).
// 같은 계정으로 다시 로그인하면 그대로 이어서 해요. 서버를 다시 켜거나 업데이트해도 DATA_DIR 이 영구 디스크면 유지돼요.
// 경험치·골드: 숫자가 아니면 0, 음수는 0, 상한 초과는 상한으로 잘라서(정수) 저장·복구해요
const EXP_MAX = 1e12, GOLD_MAX = 1e12;
const cleanNum = (v, max) => (Number.isFinite(v) ? Math.min(max, Math.max(0, Math.floor(v))) : 0);
const MAX_LEVEL = 300;   // 만렙 (예전 100 → 200 → 300)
const STAT_REF_LEVEL = 100;   // 스탯 1포인트당 효과(DEX 이동 속도·LUK 드랍 확률)를 정할 때 기준으로 삼는 레벨. 만렙을 올려도 이미 찍은 스탯의 효과가 안 바뀌게 100 으로 고정해요
const expNeed = (lv) => { lv = Math.max(1, lv); return (10 + 5 * lv) * (10 + lv); };   // 레벨 N 에서 다음 레벨까지 필요한 경험치 (화면 main.js 의 expNeed 와 같은 공식이어야 해요)
// 경험치가 다 차면 레벨이 올라가요 (남은 경험치는 다음 레벨로 이월, 한 번에 여러 레벨도 가능)
const settleExp = (p) => {
  p.level = Math.min(MAX_LEVEL, Math.max(1, Math.floor(Number.isFinite(p.level) ? p.level : 1)));
  while (p.level < MAX_LEVEL && p.exp >= expNeed(p.level)) { p.exp -= expNeed(p.level); p.level++; }
  if (p.level >= MAX_LEVEL) p.exp = Math.min(p.exp, expNeed(p.level) - 1);
};
const saveProfile = (p) => {
  if (!p || !p.acct || !p.inv) return;
  const old = acc.getProfile(p.acct);
  // 땅 위에 있을 때만 위치를 새로 저장 (동굴·집 안이면 마지막 땅 위 위치를 그대로 둠)
  const above = p.spawned && [p.x, p.z].every(Number.isFinite) && p.y >= UNDER_Y && Math.abs(p.x) < 3000 && Math.abs(p.z) < 3000;
  const pos = above ? { x: Math.round(p.x * 10) / 10, z: Math.round(p.z * 10) / 10 } : (old && old.pos) || null;
  acc.setProfile(p.acct, { quick: [...(p.quick || [null, null, null])], inv: p.inv.map((i) => ({ ...i })), learned: [...p.learned], slots: { ...p.slots }, job: p.job || null, pk: !!p.pk, red: !!p.red, pkSafeUntil: p.pkSafeUntil || 0, gear: { ...p.gear }, tally: JSON.parse(JSON.stringify(p.tally || {})), craft: p.craft ? { id: p.craft.id, end: p.craft.end } : null, quests: { ...p.quests }, qprog: { ...(p.qprog || {}) }, jq: JSON.parse(JSON.stringify(p.jq || {})), level: p.level, exp: cleanNum(p.exp, EXP_MAX), gold: cleanNum(p.gold, GOLD_MAX), stats: { ...p.stats }, fixes: { ...(p.fixes || {}) }, jobStash: JSON.parse(JSON.stringify(p.jobStash || {})), skillStash: JSON.parse(JSON.stringify(p.skillStash || {})), hp: p.dead ? p.hpMax : Math.max(1, Math.round(Number.isFinite(p.hp) ? p.hp : p.hpMax)), pos });   // hp: 페이지를 새로 고쳐도 체력이 그대로 (죽어 있던 중이면 가득 채워서 저장)
};
function kickPlayer(o) {   // 같은 계정으로 다른 곳에서 로그인하면 먼저 있던 접속을 끊어요
  dropTradeFor(o.id);
  saveProfile(o);
  players.delete(o.id);
  const s = io.sockets.sockets.get(o.id);
  if (s) { s.emit('kicked'); s.disconnect(true); }
}
const sendInv = (p) => io.to(p.id).emit('inv', { items: p.inv });
const sendQuick = (p) => io.to(p.id).emit('quick', { slots: p.quick || [null, null, null] });
const cleanQuick = (raw) => [0, 1, 2].map((i) => { const id = Array.isArray(raw) ? raw[i] : null, d = id && ITEMS_MOD && ITEMS_MOD.ITEMS[id]; return d && d.kind === 'use' ? id : null; });
const sendSkills = (p) => io.to(p.id).emit('skills', { learned: p.learned, slots: p.slots });
const sendJob = (p) => io.to(p.id).emit('job', { job: p.job || null });   // 현재 직업 (null = 초보자)
// ---------- 전직 퀘스트 (설정: jobs.mjs 의 JOB_QUESTS) ----------
// p.jq = { 직업id: { st: 'active'(진행중) | 'done'(완료), n: 진행 수 } }. 완료한 직업만 전직할 수 있어요.
const cleanJq = (raw) => {
  const out = {};
  if (raw && typeof raw === 'object' && JOBS_MOD && JOBS_MOD.JOB_QUESTS) for (const j of Object.keys(JOBS_MOD.JOB_QUESTS)) {
    const r = raw[j];
    if (r && (r.st === 'active' || r.st === 'done')) out[j] = { st: r.st, n: Number.isFinite(r.n) ? Math.max(0, Math.floor(r.n)) : 0 };
  }
  return out;
};
const jqFree = (p) => !!(JOBS_MOD && JOBS_MOD.JOB_QUEST_BYPASS_NICKS && JOBS_MOD.JOB_QUEST_BYPASS_NICKS.includes(String(p.nick).normalize('NFC').trim()));   // 전직 퀘스트 없이 바로 전직할 수 있는 닉네임 (jobs.mjs)
const sendJq = (p) => io.to(p.id).emit('jq', { jq: JSON.parse(JSON.stringify(p.jq || {})), free: jqFree(p) });
const jqWeaponOk = (p, q) => {   // 퀘스트가 정한 무기를 들고 있는지 ('sword' = 나무검 = 무기 칸이 비어 있음)
  const w = p.gear && p.gear.weapon;
  if (!q.weapon) return true;
  if (q.weapon === 'sword') return !w || w === 'wooden_sword';
  return w === q.weapon;
};
function jqAdd(p, job, add) {   // 진행 수를 올리고 화면 아래에 알려줘요
  const q = JOBS_MOD && JOBS_MOD.JOB_QUESTS && JOBS_MOD.JOB_QUESTS[job], st = p.jq && p.jq[job];
  if (!q || !st || st.st !== 'active' || st.n >= q.n) return;
  st.n = Math.min(q.n, st.n + add);
  sendJq(p); saveProfile(p);
  sendToast(p, '[전직 퀘스트] ' + JOBS_MOD.JOBS[job].name + ' ' + st.n + ' / ' + q.n + (st.n >= q.n ? ' (완료! NPC에게 가세요)' : ''));
}
function jqKill(p, kind) {   // 몬스터를 처치했을 때 (giveExp 에서 불러요). 한 방 처치 여부는 hitCb 가 p._oneHit 에 적어 둬요
  if (!p || !p.jq || !JOBS_MOD || !JOBS_MOD.JOB_QUESTS) return;
  for (const [job, q] of Object.entries(JOBS_MOD.JOB_QUESTS)) {
    if (q.kind === 'kill' && q.mob === kind && jqWeaponOk(p, q)) jqAdd(p, job, 1);
    else if (q.kind === 'onehit' && p._oneHit) jqAdd(p, job, 1);
  }
  p._oneHit = false;
}
const sendExp = (p) => { io.to(p.id).emit('exp', { level: p.level, exp: p.exp, expMax: expNeed(p.level), gold: p.gold }); sendStats(p); };   // 레벨업으로 늘어난 스탯 포인트도 같이   // 경험치를 얻었을 때 이걸 부르면 화면 경험치 바가 차올라요
// 경험치 주기: addExp(p, 숫자) → 다 차면 자동으로 레벨업하고 화면에 알려줘요 (몬스터 처치 등에서 이걸 부르면 돼요)
const expBoost = (n) => Math.floor(n * ((ITEMS_MOD && ITEMS_MOD.EXP_RATE) || 1.15) + 1e-6);   // 받는 모든 경험치 1.15배 (items.mjs EXP_RATE)
const addExp = (p, n) => { if (!p || !Number.isFinite(n) || n <= 0) return; n = expBoost(n); p.exp = cleanNum(p.exp + n, EXP_MAX); settleExp(p); sendExp(p); };   // 저장은 30초마다·접속 끊길 때 자동으로 돼요
// ---- 몬스터 레벨 · 처치 경험치 ----
const BOSS_REWARD_FRAC = 0.07;   // 보스 체력의 7% 이상 깎아야 보상
const MOB_LV = { rabbit: 1, goblin: 3, slime: 7, golem: 15, boss: 27, gorilla: 35, rafflesia: 42, flytrap: 42, tribem: 42, tribe: 50, marlin: 95, jackal: 58, scorpion: 70, mummy: 80, pharaoh: 90 };   // boss = 오크 대전사, gorilla = 정글 고릴라, rafflesia = 정글 라플레시아
const MOB_EXP_MULT = { boss: 4 };                                          // 보스는 같은 레벨 일반 몬스터의 4배
const MOB_EXP_FIXED = { gorilla: 400, rafflesia: 500, flytrap: 500, tribem: 300, tribe: 2000, marlin: 8000, jackal: 3000, scorpion: 4500, mummy: 5500, pharaoh: 25000 };   // pharaoh(레벨 90) 경험치는 정해 주신 값이 없어서 25000 으로 잡았어요 — 여기서 바꾸세요
//   // 몬스터 한 마리당 경험치 (같은 레벨일 때 기준값). 레벨 차이에 따라 늘고 주는 건 아래 expReward 가 그대로 적용해요
const mobBaseExp = (type) => MOB_EXP_FIXED[type] ?? (10 + 5 * MOB_LV[type]) * (MOB_EXP_MULT[type] || 1);   // 같은 레벨일 때 주는 경험치
// 내 레벨(plv)로 type 몬스터를 잡았을 때 받는 경험치
//  - 위 몬스터: 레벨 차이 1당 +5%(최대 +25%) / 아래 몬스터: 레벨 차이 1당 -15%, 6 이상 낮으면 0
//  - 몬스터 단계(레벨 낮은 순: 토끼 → 고블린 → 슬라임 → 골렘 → 오크 → 고릴라 → 라플레시아)로 따져서, 내 단계보다 두 단계 이상 강한 몬스터는 경험치·전리품 모두 없음
//    (내 단계 = 내 레벨 이하인 몬스터 중 가장 강한 몬스터. 예: 1레벨은 토끼 단계라서 고블린까지만 보상, 슬라임은 0)
const MOB_TIERS = ['rabbit', 'goblin', 'slime', 'golem', 'boss', 'gorilla', 'rafflesia', 'jackal', 'scorpion', 'mummy', 'marlin', 'pharaoh'];
const playerTier = (plv) => { let k = 0; for (let i = 0; i < MOB_TIERS.length; i++) if (MOB_LV[MOB_TIERS[i]] <= plv) k = i; return k; };
const MOB_TIER_OF = { flytrap: 'rafflesia', tribem: 'rafflesia', tribe: 'rafflesia' };   // 레벨이 같은 몬스터는 같은 단계로 (파리지옥 = 라플레시아 단계)
const canReward = (plv, type) => !MOB_LV[type] || MOB_TIERS.indexOf(MOB_TIER_OF[type] || type) - playerTier(plv) < 2;   // 두 단계 이상 강하면 보상 없음 (보스 포함)
const EXP_FLOOR = 0.3;   // 레벨 차이가 커도 그 몬스터에게서 받을 수 있는 최대 경험치의 30%는 보장
const EXP_MIN_RATE = 0.002;   // 어떤 몬스터든 최소 '다음 레벨 필요 경험치의 0.2%'
const expReward = (plv, type) => {
  const mlv = MOB_LV[type];
  if (!mlv) return 0;
  const floor = Math.max(Math.floor(mobBaseExp(type) * 1.25 * EXP_FLOOR), Math.ceil(expNeed(plv) * EXP_MIN_RATE));   // 최대 = 기본값 × 1.25 (5레벨 이상 높은 몬스터)
  if (!canReward(plv, type)) return floor;
  const d = mlv - plv;
  if (d <= -6) return floor;
  return Math.max(floor, Math.floor(mobBaseExp(type) * (d >= 0 ? 1 + 0.05 * Math.min(d, 5) : 1 + 0.15 * d)));
};
const giveExp = (pid, type) => { const p = players.get(pid); if (p) { addExp(p, expReward(p.level, type)); jqKill(p, type); const t = tallyOf(p); t.kill[type] = (t.kill[type] || 0) + 1; sendTally(p); } };   // 안내 문구 없이 경험치 바만 올라가요
const sendToast = (p, msg) => io.to(p.id).emit('toast', { msg });
function addItem(p, id, n = 1) {   // 성공하면 true, 칸이 없으면 false (장비는 한 개당 한 칸, 재료·책은 겹쳐 쌓임)
  const def = ITEMS_MOD && ITEMS_MOD.ITEMS[id];
  if (!def) return false;
  if (def.stack === false) {
    if (p.inv.length + n > ITEMS_MOD.INV_CAP) return false;
    for (let i = 0; i < n; i++) p.inv.push({ id, n: 1 });
  } else {
    const st = p.inv.find((i) => i.id === id);
    if (st) st.n += n;
    else if (p.inv.length < ITEMS_MOD.INV_CAP) p.inv.push({ id, n });
    else return false;
  }
  questGain(p, id, n);   // 진행 중인 퀘스트의 목표 아이템이면 진행도 올리기
  saveProfile(p);
  return true;
}
// 몬스터를 잡았을 때 드랍표대로 굴려서 인벤토리에 넣고, 화면 아래에 '아이템x개수를 획득했습니다.' 를 띄움
function giveLoot(pid, kind) {
  const p = players.get(pid);
  if (!p || !ITEMS_MOD || !p.inv) return;
  if (!canReward(p.level, kind)) return;   // 두 단계 이상 강한 몬스터는 전리품도 없어요
  const got = [];
  let full = false;
  let wore = false;
  for (const e of ITEMS_MOD.rollLoot(kind, Math.random, p.dropMul || 1)) {
    const def = ITEMS_MOD.ITEMS[e.id];
    if (def && def.kind === 'gear' && !p.gear[def.slot]) { p.gear[def.slot] = e.id; got.push(e); wore = true; continue; }   // 장비는 비어 있는 칸이면 인벤토리를 거치지 않고 바로 입음
    if (addItem(p, e.id, e.n)) got.push(e); else full = true;   // 이미 입은 칸이면 인벤토리로
  }
  if (wore) applyGear(p);   // 최대 체력·입은 모습·저장
  if (got.length) { sendInv(p); io.to(pid).emit('loot', { items: got }); }
  if (full) sendToast(p, '인벤토리가 가득 차서 일부 아이템을 얻지 못했어요');
}
// ---------- 퀘스트 (마을 이장) ----------
// 진행 상황은 p.quests = { 퀘스트id: 'active' | 'done' } (받지 않은 퀘스트는 없음). 내용(목표·보상)은 items.mjs 의 QUEST_DEFS
const cleanQuests = (raw) => {
  const out = {};
  if (raw && typeof raw === 'object' && ITEMS_MOD && ITEMS_MOD.QUEST_DEFS) for (const id of Object.keys(ITEMS_MOD.QUEST_DEFS)) if (raw[id] === 'active' || raw[id] === 'done') out[id] = raw[id];
  return out;
};
// 퀘스트 진행도: 퀘스트를 '받은 뒤에' 목표 아이템을 얻은 수만 세요 (이미 가지고 있던 건 안 셈). p.qprog = { 퀘스트id: 개수 }
const cleanProg = (raw) => {
  const out = {};
  if (raw && typeof raw === 'object' && ITEMS_MOD && ITEMS_MOD.QUEST_DEFS) for (const q of Object.values(ITEMS_MOD.QUEST_DEFS)) { const v = Math.floor(Number(raw[q.id])); if (Number.isFinite(v) && v > 0) out[q.id] = Math.min(v, q.goal.n); }
  return out;
};
function questGain(p, itemId, n) {
  if (!p.quests || !p.qprog || !ITEMS_MOD || !ITEMS_MOD.QUEST_DEFS) return;
  let changed = false;
  for (const q of Object.values(ITEMS_MOD.QUEST_DEFS)) {
    if (p.quests[q.id] !== 'active' || q.goal.item !== itemId) continue;
    const v = Math.min(q.goal.n, (p.qprog[q.id] || 0) + n);
    if (v !== (p.qprog[q.id] || 0)) { p.qprog[q.id] = v; changed = true; }
  }
  if (changed) io.to(p.id).emit('qprog', { ...p.qprog });
}
const sendQuests = (p) => { io.to(p.id).emit('quests', { ...p.quests }); io.to(p.id).emit('qprog', { ...(p.qprog || {}) }); };
const questResult = (p, id, act, ok, msg) => io.to(p.id).emit('quest:result', { id, act, ok, msg: msg || '' });

// ---------- 대장간 무기 제작 (제작대에서 E) ----------
// 재료는 시작할 때 바로 빠지고, 시간(items.mjs 의 CRAFT_RECIPES.time 초)이 지나면 '수령하기'로 받아요. 한 번에 하나만 제작.
// 끝나는 시각(p.craft.end)을 저장해서, 제작 중에 접속을 끊어도 시간은 계속 흘러요.
const craftOf = (id) => (ITEMS_MOD && ITEMS_MOD.CRAFT_RECIPES ? ITEMS_MOD.CRAFT_RECIPES.find((r) => r.id === id && r.craftable) : null) || null;
const sendCraft = (p) => io.to(p.id).emit('craft', p.craft ? { id: p.craft.id, left: Math.max(0, p.craft.end - Date.now()) } : { id: null });
function craftTick(now) {   // 제작이 끝난 사람에게 한 번 알려줘요
  for (const p of players.values()) {
    if (!p.craft || p.craftNotified || now < p.craft.end) continue;
    p.craftNotified = true;
    const r = craftOf(p.craft.id);
    sendToast(p, (r ? ITEMS_MOD.ITEMS[r.result].name : '무기') + ' 제작이 완료되었습니다! 대장간 제작대에서 받아가세요.');
    sendCraft(p);
  }
}
// ---------- 장비 (갑옷·신발): 장착하면 최대 체력이 늘어요 ----------
const sendGear = (p) => io.to(p.id).emit('gear', { gear: p.gear });
// ---------- 스탯 (레벨업마다 6포인트) ----------
// 1포인트당 효과. 아래 퍼센트는 처음에 만렙 100(총 495포인트) 기준으로 잡은 값이고(지금은 레벨당 6포인트라 만렙 총 594포인트), 몬스터를 아주 세게 만들 계획이라 퍼센트를 넉넉하게 잡았어요. 여기 숫자만 바꾸면 돼요
const STAT_KEYS = ['str', 'dex', 'con', 'int', 'luk', 'agi'];
const STAT = {
  PER_LEVEL: 6,                     // 레벨업마다 받는 포인트. 남은 포인트는 'PER_LEVEL × (레벨-1) − 찍은 합'으로 늘 새로 계산해서, 이 숫자를 바꾸면 이미 있는 사람들도 바뀐 만큼 자동으로 더 받아요
  STR_DMG: 0.04,                    // STR: 공격력 +4%
  DEX_MOVE: 1 / (5 * (STAT_REF_LEVEL - 1)), MOVE_MAX: 1.0,   // DEX: 이동 속도 — 만렙(100레벨)의 총 495포인트를 전부 찍으면 정확히 +100% (포인트당 약 +0.2%)
  CON_HP: 10,                       // CON: 최대 HP +10
  INT_MP: 6, MP_BASE: 50,           // INT: 최대 MP +6 (기본 50)
  LUK_CRITDMG: 0.02 * 2 / 3, CRITDMG_BASE: 1.5 * 2 / 3, LUK_DROP: 2 / (6 * (STAT_REF_LEVEL - 1)), DROP_MAX: 2.0,   // LUK: 치명타 피해 +1.33%(기본 100% = 예전 150%의 2/3), 아이템 획득 확률: 만렙까지 받는 포인트(6×99)를 전부 LUK 에 찍어야 +200%(3배, 1% → 3%)
  AGI_ASPD: 0.008, ASPD_MAX: 0.5,   // AGI: 공격 속도 +0.8% (최대 +50%)
  AGI_CRIT: 0.008, CRIT_MAX: 0.5    // AGI: 치명타 확률 +0.8% (최대 50%)
};
const zeroStats = () => ({ str: 0, dex: 0, con: 0, int: 0, luk: 0, agi: 0 });
const cleanStats = (raw) => { const s = zeroStats(); if (raw && typeof raw === 'object') for (const k of STAT_KEYS) { const v = raw[k]; s[k] = Number.isFinite(v) && v >= 0 && v <= 99999 ? Math.floor(v) : 0; } return s; };
const statSum = (p) => STAT_KEYS.reduce((a, k) => a + p.stats[k], 0);
const statPts = (p) => STAT.PER_LEVEL * (p.level - 1) - statSum(p);   // 아직 안 쓴 포인트
// 레벨보다 많이 쓴 상태(저장 데이터가 이상하거나 개발자 도구로 레벨을 내림)면 전부 초기화
const fitStats = (p) => { if (!p.stats) p.stats = zeroStats(); let over = -statPts(p);   // 레벨이 내려가 포인트가 모자라면 가장 높은 스탯에서 빼요
  while (over > 0) {
    const k = STAT_KEYS.reduce((m, x) => (p.stats[x] > p.stats[m] ? x : m)), n = Math.min(over, p.stats[k]);
    if (n <= 0) break;
    p.stats[k] -= n; over -= n;
  } };
// 스탯 → 실제 능력치 (몬스터 sim 은 p.dmgMult·critChance·critDmg 를 읽어요)
const weaponMul = (p) => (ITEMS_MOD && ITEMS_MOD.weaponDmg ? ITEMS_MOD.weaponDmg(p.gear) : 1);   // 장착한 무기의 공격력 배율 (안 끼면 나무검 = 1)
// 공격력에 쓰는 스탯: 마법사는 마나(INT) 스탯만, 나머지 직업은 힘(STR) 스탯
const atkStat = (p) => (p.job === 'mage' ? p.stats.int : p.stats.str);
function applyStats(p) {
  fitStats(p);
  const s = p.stats;
  p.dmgMult = (p.devDmg || 1) * (1 + STAT.STR_DMG * atkStat(p)) * weaponMul(p) * (p.blessUntil > Date.now() && ITEMS_MOD && ITEMS_MOD.DESERT_BLESS ? ITEMS_MOD.DESERT_BLESS.DEALT_MUL : 1);   // 사막의 가호 중이면 주는 피해 +30%   // 개발자 도구 배율 × STR × 들고 있는 무기 배율(돌 검 1.4배, 오크 도끼 2.2배, 철검 3배)
  p.critChance = Math.min(STAT.CRIT_MAX, STAT.AGI_CRIT * s.agi);
  p.critDmg = STAT.CRITDMG_BASE + STAT.LUK_CRITDMG * s.luk;
  p.dropMul = 1 + Math.min(STAT.DROP_MAX, STAT.LUK_DROP * s.luk);
  p.atkSpd = Math.min(STAT.ASPD_MAX, STAT.AGI_ASPD * s.agi);
  p.moveSpd = Math.min(STAT.MOVE_MAX, STAT.DEX_MOVE * s.dex);
  const oldMp = p.mpMax || 0;
  p.mpMax = STAT.MP_BASE + STAT.INT_MP * s.int;
  if (!Number.isFinite(p.mp)) p.mp = p.mpMax;   // 처음엔 가득
  else if (p.mpMax > oldMp && oldMp > 0) p.mp += p.mpMax - oldMp;   // 최대 MP 가 늘면 늘어난 만큼 같이 차요
  p.mp = Math.min(p.mp, p.mpMax);
}
const weaponSpd = (p) => { const it = p.gear && p.gear.weapon && ITEMS_MOD && ITEMS_MOD.ITEMS[p.gear.weapon]; return it && it.spd > 0 ? it.spd : 1; };   // 무기 공격 속도 배율 (대검 0.6 / 단검 1.3 / 그 외 1)
// 지팡이는 '마나를 쓰는 스킬'(마나 구체·파이어볼 등)만 강화해요. 그 밖의 공격·스킬은 지팡이를 들고 있어도 무기 배율을 빼고 계산해요.
// (몬스터 sim 은 스킬을 받는 순간 p.dmgMult 로 피해를 정하니까, 그 호출 동안만 잠깐 바꿔요)
function withSkillMult(p, usesMana, fn) {
  const old = p.dmgMult;
  const staff = !usesMana && p.gear && ITEMS_MOD && ITEMS_MOD.isStaff && ITEMS_MOD.isStaff(p.gear.weapon);
  if (staff) { const wm = weaponMul(p); if (wm > 0) p.dmgMult = old / wm; }
  try { fn(); } finally { p.dmgMult = old; }
}
const sendMp = (p) => io.to(p.id).emit('mp', { mp: Math.round(p.mp * 10) / 10, max: p.mpMax });
const sendStats = (p) => io.to(p.id).emit('stats', {
  pts: statPts(p), stats: { ...p.stats }, mpMax: p.mpMax, mp: Math.round((p.mp || 0) * 10) / 10,
  dmg: (1 + STAT.STR_DMG * atkStat(p)) * weaponMul(p) - 1, crit: p.critChance, critDmg: p.critDmg, drop: p.dropMul - 1, aspd: p.atkSpd, move: p.moveSpd
});
const COL_HP_MUL = 3, COL_DMG_MUL = 0.1, PK_REWARD = 100;   const pubNick = (p) => (p.red ? '▦▦▦▦' : p.nick);   // 빨간 닉(PK)은 다른 사람에게 진짜 이름을 보내지 않아요
// 콜로세움 체력 3배 · 피해 1/10, PK 처치 보상(마정석)
const calcHpMax = (p) => (p.x > 3000 ? COL_HP_MUL : 1) * Math.max(1, Math.round((Math.max(1, Math.round(PLAYER_HP_MAX * (p.hpMult || 1))) + (ITEMS_MOD ? ITEMS_MOD.gearHp(p.gear) : 0) + (p.stats ? STAT.CON_HP * (p.stats.con + (ITEMS_MOD && ITEMS_MOD.gearCon ? ITEMS_MOD.gearCon(p.gear) : 0)) : 0)) * (1 + (ITEMS_MOD && ITEMS_MOD.gearHpPct ? ITEMS_MOD.gearHpPct(p.gear) : 0))));   // 가면 +25% 같은 비율 증가는 마지막에 곱해요
// 스탯이 바뀐 뒤: 능력치·최대 체력을 다시 계산하고 화면에 알려줘요 (최대 체력이 늘면 현재 체력도 같이 늘어요)
function refreshStats(p) {
  applyStats(p);
  const max = calcHpMax(p), diff = max - p.hpMax;
  p.hpMax = max;
  p.hp = diff > 0 ? Math.min(max, p.hp + diff) : Math.min(p.hp, max);
  if (p.dead) p.hp = 0;   // 쓰러져 있는 동안은 체력이 늘어도 0 유지
  io.to(p.id).emit('hp', { hp: p.hp, max: p.hpMax });
  sendStats(p); saveProfile(p);
}
function applyGear(p) {   // 최대 체력을 다시 계산: 늘어난 만큼 현재 체력도 같이 늘고, 줄면 최대치에 맞춰 깎임 (무기를 바꾸면 공격력도 다시 계산)
  applyStats(p);
  const max = calcHpMax(p), diff = max - p.hpMax;
  p.hpMax = max;
  p.hp = diff > 0 ? Math.min(max, p.hp + diff) : Math.min(p.hp, max);
  if (p.dead) p.hp = 0;   // 쓰러져 있는 동안은 체력이 늘어도 0 유지
  io.to(p.id).emit('hp', { hp: p.hp, max: p.hpMax });
  saveProfile(p); sendGear(p); sendInv(p); sendStats(p);
}

// ---------- 보스 오크 대전사 (고블린 구역 한가운데의 어두운 흙 터) ----------
// 계산 코드는 public/js/boss-ai.mjs, 터 위치는 terrain.js 가 시드마다 정해요. 로드에 실패해도 다른 몬스터·게임은 그대로 돌아가요.
let bossSim = null;
(async () => {
  try {
    const src = fs.readFileSync(path.join(__dirname, 'public/js/terrain.js'), 'utf8');
    const terr = await import('data:text/javascript;base64,' + Buffer.from(src).toString('base64'));
    const ai = await import(pathToFileURL(path.join(__dirname, 'public/js/boss-ai.mjs')).href);
    const zones = await import(pathToFileURL(path.join(__dirname, 'public/js/plain-zones.mjs')).href);
    bossSim = ai.createBossSim({ T: terr.makeTerrain(SEED) });
    if (bossSim) {
      const a = bossSim.arena;
      console.log('보스 오크 대전사 배치 완료 (터 중심 ' + a.x + ', ' + a.z + ')');
      if (zones.plainZoneAt(a.x, a.z, terr.VILLAGE) !== 'goblin') console.warn('경고: 보스 터가 고블린 구역 밖이에요. terrain.js 의 findArena 각도(145/300)를 plain-zones.mjs 와 맞춰 주세요.');
    } else console.warn('보스 터로 쓸 알맞은 평원을 못 찾아서 보스 없이 진행해요.');
  } catch (e) {
    console.error('보스 시스템 로드 실패 (보스 없이 계속 진행):', e);
  }
})();

// ---------- 포탈: 마을의 큰 푸른 포탈 + 지형(정글·화산·설원·사막)마다 포탈 하나. 자리는 public/js/portals.mjs (브라우저도 같은 계산) ----------
let PORTALS = [];
let pvp = null, COL_SPOT = null;
const sendPk = (p) => io.to(p.id).emit('pk', { on: !!p.pk, red: !!p.red });
const healFull = (p) => { p.hp = p.hpMax; io.to(p.id).emit('hp', { hp: p.hp, max: p.hpMax }); };
function syncColHp() {   // 콜로세움에 들어가고 나갈 때 최대 체력을 바꿔요 (남은 비율은 그대로)
  for (const p of players.values()) {
    const inside = p.x > 3000;
    if (!p.spawned || p.dead || inside === !!p.colBoost) continue;
    p.colBoost = inside;
    const ratio = p.hp / p.hpMax;
    p.hpMax = calcHpMax(p);
    p.hp = Math.max(1, Math.min(p.hpMax, Math.round(ratio * p.hpMax)));
    p.colFrac = 0;
    io.to(p.id).emit('hp', { hp: p.hp, max: p.hpMax });
  }
}
setInterval(() => { if (pvp) { syncColHp(); pvp.update(Date.now(), healFull); } }, 50);
const RED_BLOCKED = new Set(['quest:accept', 'quest:complete', 'jq:accept', 'jq:complete', 'job:change', 'job:skill', 'item:craft', 'craft:start', 'craft:claim']);
function onPlayerDeath(p) {   // 결투 패배 → 대기실 / 그 밖 → 시작 마을. 빨간 닉으로 죽으면 색이 풀리고 레벨 -2
  const h = p.hitBy, duel = !!(h && h.duel), killer = h && players.get(h.id);
  p.toColosseum = duel;
  if (killer) {
    if (!duel) p.pkSafeUntil = Date.now() + 5 * 60000;   // PK 당한 사람은 5분 동안 다시 공격받지 않아요
    const t = tallyOf(killer), k = duel ? 'duelWin' : 'pkKill';
    t[k] = (t[k] || 0) + 1; sendTally(killer);
    if (!duel) {
      if (addItem(killer, 'mana_low', PK_REWARD)) { sendInv(killer); io.to(killer.id).emit('loot', { items: [{ id: 'mana_low', n: PK_REWARD }] }); }
      else sendToast(killer, '인벤토리가 가득 차서 마정석을 받지 못했어요');
      killer.exp = cleanNum(killer.exp + Math.round(expNeed(killer.level) / 2), EXP_MAX);   // 지금 레벨에 필요한 경험치의 1/2
      settleExp(killer); sendExp(killer);
    }
    if (!duel) { killer.red = true; killer.pk = true; sendPk(killer); sendToast(killer, '플레이어를 처치해서 닉네임이 빨간색이 됐어요'); }
    saveProfile(killer); saveProfile(p);
  }
  if (!duel && p.red) {
    p.red = false;
    p.level = Math.max(1, p.level - 2);
    p.exp = Math.min(p.exp, expNeed(p.level) - 1);
    fitStats(p); applyStats(p); p.hpMax = calcHpMax(p);
    sendExp(p); sendPk(p); saveProfile(p);
    sendToast(p, '빨간 닉네임으로 쓰러져서 레벨이 2 내려갔어요');
  }
}
(async () => {
  try {
    const src = fs.readFileSync(path.join(__dirname, 'public/js/terrain.js'), 'utf8');
    const terr = await import('data:text/javascript;base64,' + Buffer.from(src).toString('base64'));
    const pm = await import(pathToFileURL(path.join(__dirname, 'public/js/portals.mjs')).href);
    PORTALS = pm.computePortals({ T: terr.makeTerrain(SEED), VILLAGE: terr.VILLAGE, LANDMARKS: terr.LANDMARKS, WATER_LEVEL: terr.WATER_LEVEL, coneRatio: terr.coneRatio });
    const C = await import('data:text/javascript;base64,' + Buffer.from(fs.readFileSync(path.join(__dirname, 'public/js/colosseum.js'), 'utf8')).toString('base64'));
    PORTALS.push(C.COL_PORTAL);
    const ai = await import(pathToFileURL(path.join(__dirname, 'public/js/goblin-ai.mjs')).href);
    pvp = require('./pvp.js')({ players, COL: C.COL, ai, notice: sendToast, name: pubNick, onHit: (a, b, dmg, duel) => {
      if (duel) { b.colFrac = (b.colFrac || 0) + dmg * COL_DMG_MUL; dmg = Math.floor(b.colFrac + 1e-9); b.colFrac -= dmg; if (dmg < 1) return; }   // 1 미만은 모아뒀다가 깎아요
      else dmg = Math.max(1, Math.round(dmg));
      if (!duel) b.pkHitT = Date.now();
      b.hitBy = { id: a.id, duel }; hurtPlayer(b.id, dmg); b.hitBy = null;
    } });
    COL_SPOT = C.COL_PORTAL.arrive;
    console.log('포탈 배치 완료: ' + PORTALS.map((q) => q.name + '(' + q.x + ', ' + q.z + ')').join(' · '));
  } catch (e) {
    console.error('포탈 로드 실패 (포탈 없이 계속 진행):', e);
  }
})();

// ---------- 정글 부족지: 졸병 15마리 + 족장 보스 '태양의 후예, 우르카툼바' ----------
// 계산 코드는 public/js/tribe-ai.mjs, 부족지 자리는 terrain.js 의 T.camp (정글 한가운데). 로드에 실패해도 다른 몬스터·게임은 그대로 돌아가요.
let tribeSim = null, TRIBE_CFG = null;
(async () => {
  try {
    const src = fs.readFileSync(path.join(__dirname, 'public/js/terrain.js'), 'utf8');
    const terr = await import('data:text/javascript;base64,' + Buffer.from(src).toString('base64'));
    const ai = await import(pathToFileURL(path.join(__dirname, 'public/js/tribe-ai.mjs')).href);
    TRIBE_CFG = ai.TRIBE;
    tribeSim = ai.createTribeSim({ T: terr.makeTerrain(SEED), seed: SEED });
    if (tribeSim) console.log('정글 부족지 배치 완료 (중심 ' + tribeSim.camp.x + ', ' + tribeSim.camp.z + ', 졸병 ' + tribeSim.minions.length + '마리)');
    else console.warn('정글에서 부족지로 쓸 평평한 땅을 못 찾아서 부족지 없이 진행해요.');
  } catch (e) {
    console.error('정글 부족지 로드 실패 (부족지 없이 계속 진행):', e);
  }
})();

// ---------- 피라미드 (사막 한가운데) ----------
// 횃불 막대기 12개에 '미라 머리'를 올리면(여러 명이 나눠서 가능) 사막이 울리며 피라미드가 솟아오르고, 안(땅 밑 미로)에 미라가 살고 한가운데 방의 관 속에 파라오가 잠들어 있어요.
// 위치·미로·충돌은 public/js/pyramid-layout.mjs, 안쪽 미라 두뇌는 mummy-ai.mjs 의 MUMMY_TOMB (사막 미라와 같은 능력치). 상태는 서버 메모리에만 있어서 서버를 다시 켜면 처음으로 돌아가요.
let tombSim = null, PYR_L = null, pyrSite = null, pyrInt = null, pyrTorches = [];
let phaSim = null, PHA_CFG = null;   // 파라오 두뇌 (public/js/pharaoh-ai.mjs)
// temp: 박준우가 마지막 머리를 올려(또는 개발자 도구로) 만든 피라미드는 '임시'예요 → 박준우가 안에 들어갔다가 밖으로 나가면(또는 접속을 끊으면) 바로 사라져요.
//       다른 사람이 12번째 머리를 올려 만든 피라미드는 '영구'라서 서버가 꺼질 때까지 그대로예요.
const pyr = { slots: Array(12).fill(''), state: 'idle', riseAt: 0, temp: false, tempId: null, tempSeen: false };
const pha = { state: 'sleep', at: 0 };   // 파라오: 'sleep'(관 안) → 'awake'(관을 열고 나옴, 아직 AI 없이 서 있기만 함)   // state: 'idle'(머리 모으는 중) → 'rising'(울리고 솟는 중) → 'risen'(다 솟음)
const pyrPayload = () => ({ site: pyrSite ? { x: pyrSite.x, z: pyrSite.z, baseY: pyrSite.baseY, apexY: pyrSite.apexY, groundY: pyrSite.groundY } : null, slots: pyr.slots, state: pyr.state, pha: pha.state, elapsed: pyr.state === 'idle' ? 0 : (Date.now() - pyr.riseAt) / 1000 });
const pyrBroadcast = () => { if (pyrSite) io.emit('pyr', pyrPayload()); };
const inPyrInterior = (p) => !!pyrInt && p.spawned && Math.abs(p.y - pyrInt.Y) < 60 && pyrInt.inside(p.x, p.z);
(async () => {
  try {
    const src = fs.readFileSync(path.join(__dirname, 'public/js/terrain.js'), 'utf8');
    const terr = await import('data:text/javascript;base64,' + Buffer.from(src).toString('base64'));
    PYR_L = await import(pathToFileURL(path.join(__dirname, 'public/js/pyramid-layout.mjs')).href);
    const ai = await import(pathToFileURL(path.join(__dirname, 'public/js/mummy-ai.mjs')).href);
    const T = terr.makeTerrain(SEED);
    pyrSite = PYR_L.findPyramidSite(T, SEED, terr.WATER_LEVEL, terr.PLAY_RADIUS, terr.VILLAGE);
    if (!pyrSite) throw new Error('피라미드를 세울 사막 자리를 못 찾음');
    pyrInt = PYR_L.makeInterior(pyrSite, SEED);
    pyrTorches = PYR_L.torchPositions(pyrSite, T);
    const flatT = { height: () => 50, biome: () => 'desert' };   // 미로 안은 땅 지형이 필요 없어요
    tombSim = ai.createMummySim({
      T: flatT, seed: SEED, WATER_LEVEL: terr.WATER_LEVEL, PLAY_RADIUS: terr.PLAY_RADIUS, VILLAGE: terr.VILLAGE,
      cfg: ai.MUMMY_TOMB, spawns: pyrInt.spawns, nav: pyrInt.nav,
      eligible: (pl) => !!pl && pl.spawned && pl.hp > 0 && inPyrInterior(pl),
    });
    try {
      const pai = await import(pathToFileURL(path.join(__dirname, 'public/js/pharaoh-ai.mjs')).href);
      PHA_CFG = pai.PHARAOH;
      phaSim = pai.createPharaohSim({
        room: pyrInt.room, coffin: pyrInt.coffin, collide: pyrInt.collide,
        eligible: (pl) => !!pl && pl.spawned && pl.hp > 0 && inPyrInterior(pl),
        summonAlive: () => (tombSim ? tombSim.aliveTemp() : 0),
      });
    } catch (e) {
      console.error('파라오 시스템 로드 실패 (파라오 없이 계속 진행):', e);
    }
    // 피라미드는 영구: 서버를 다시 켜거나 재배포해도 항상 솟아 있어요
    pyr.slots = Array(pyr.slots.length).fill('d'); pyr.state = 'risen'; pyr.riseAt = 0; pyr.temp = false;
    pyrBroadcast();
    console.log('피라미드 (' + pyrSite.x + ', ' + pyrSite.z + '), 무덤 미라 ' + tombSim.mummies.length + '마리 배치 완료');
  } catch (e) {
    console.error('피라미드 시스템 로드 실패 (피라미드 없이 계속 진행):', e);
  }
})();
// 피라미드를 처음 상태로 (머리 12개 비움 · 파라오는 관 속에서 다시 잠 · 소환 미라 정리). 안에 있던 사람은 화면이 알아서 밖으로 내보내요
function pyrSaveFile() { return path.join(require('./accounts').DATA_DIR, 'pyramid.json'); }
function pyrSave() {
  try { const fs = require('fs'); fs.mkdirSync(path.dirname(pyrSaveFile()), { recursive: true }); fs.writeFileSync(pyrSaveFile(), JSON.stringify({ permanent: pyr.state !== 'idle' && !pyr.temp, slots: pyr.slots })); }
  catch (e) { console.error('피라미드 저장 실패:', e); }
}
function pyrResetState() {
  pyr.slots = Array(pyr.slots.length).fill(''); pyr.state = 'idle'; pyr.riseAt = 0;
  pyr.temp = false; pyr.tempId = null; pyr.tempSeen = false;
  pha.state = 'sleep'; pha.at = 0;
  if (phaSim) phaSim.reset();
  if (tombSim) tombSim.clearTemp(Date.now());
  pyrSave();
  pyrBroadcast();
}
setInterval(() => {   // 다 솟을 시간이 지나면 '다 솟음' + 박준우가 만든 임시 피라미드는 박준우가 나가면 바로 사라짐
  if (pyr.state === 'rising' && PYR_L && Date.now() - pyr.riseAt >= PYR_L.riseTotalSec() * 1000) { pyr.state = 'risen'; pyrBroadcast(); }
  if (pyr.temp && pyr.state === 'risen') {
    const o = players.get(pyr.tempId);
    if (!o) { pyrResetState(); io.emit('toast', { msg: '피라미드가 모래 속으로 사라졌습니다' }); }
    else if (inPyrInterior(o)) pyr.tempSeen = true;
    else if (pyr.tempSeen) { pyrResetState(); io.emit('toast', { msg: '피라미드가 모래 속으로 사라졌습니다' }); }
  }
}, 250);

// ---------- 지하 동굴 + 골렘 ----------
// 평원 중반부에 동굴 입구가 있고, 동굴 안(아주 깊은 땅 밑)에 골렘 20마리가 살아요.
// 지도·충돌은 public/js/cave-layout.mjs, 골렘 두뇌는 public/js/golem-ai.mjs. 입구 위치는 서버가 정해서 접속한 브라우저에 알려줘요.
let golSim = null;
let caveEnt = null;     // 동굴 입구 { x, z }
let UNDER_Y = -100;     // 이보다 낮으면 지하 (땅 위 몬스터는 지하 플레이어를 못 봄)
(async () => {
  try {
    const src = fs.readFileSync(path.join(__dirname, 'public/js/terrain.js'), 'utf8');
    const terr = await import('data:text/javascript;base64,' + Buffer.from(src).toString('base64'));
    const L = await import(pathToFileURL(path.join(__dirname, 'public/js/cave-layout.mjs')).href);
    const ai = await import(pathToFileURL(path.join(__dirname, 'public/js/golem-ai.mjs')).href);
    const ent = L.findEntrance(terr.makeTerrain(SEED), SEED, terr.WATER_LEVEL, terr.VILLAGE);
    if (!ent) throw new Error('동굴 입구로 쓸 평평한 평원을 못 찾음');
    golSim = ai.createGolemSim({ layout: L.makeCaveLayout(ent, SEED), seed: SEED });
    UNDER_Y = L.CAVE.UNDER_Y;
    caveEnt = ent;
    io.emit('cave', caveEnt);   // 이미 접속해 있는 사람에게도 알림
    console.log('동굴 입구 (' + ent.x + ', ' + ent.z + '), 골렘 ' + golSim.golems.length + '마리 배치 완료');
  } catch (e) {
    console.error('동굴/골렘 시스템 로드 실패 (동굴 없이 계속 진행):', e);
  }
})();

const PLAYER_HP_MAX = 100;
// 개발자 도구: 이 닉네임으로 접속한 사람은 화면 위 패널에서 자기 데미지·체력 배율을 바꿀 수 있어요.
// ※ 닉네임만 확인하는 방식이라 같은 닉네임을 쓰면 누구나 쓸 수 있어요. 공개 서버로 열 땐 비밀번호 방식으로 바꾸세요.
const DEV_NICK = '박준우';
const DEV_MULT_MIN = 0.1, DEV_MULT_MAX = 1000;
const HP_REGEN_SEC = 1;        // 자연 회복: 이 시간(초)마다
const HP_REGEN_PCT = 0.01;     // 최대 체력의 1% 회복 (1초에 1%)

// 플레이어 체력 자연 회복
const MP_REGEN_PCT = 0.01;   // 마나 회복: 1초에 최대 마나의 1%
function regenPlayers(dt) {
  for (const p of players.values()) {
    if (p.spawned && !p.dead && Number.isFinite(p.mp) && p.mp < p.mpMax) {   // 마나 회복 (0.5초마다 화면에 알림)
      p.mp = Math.min(p.mpMax, p.mp + p.mpMax * MP_REGEN_PCT * dt);
      p.mpT = (p.mpT || 0) + dt;
      if (p.mpT >= 0.5 || p.mp >= p.mpMax) { p.mpT = 0; sendMp(p); }
    }
    if (!p.spawned || p.dead || p.hp >= p.hpMax || (pvp && pvp.fighting(p)) || Date.now() - (p.pkHitT || 0) < 5000) { p.regenT = 0; continue; }   // 결투 중에는 자연 회복 없음
    p.regenT = (p.regenT || 0) + dt;
    if (p.regenT < HP_REGEN_SEC) continue;
    p.regenT -= HP_REGEN_SEC;
    const add = p.hpMax * HP_REGEN_PCT + (p.hpFrac || 0);   // 소수점은 모아뒀다가 다음 번에 더해요 (체력은 정수 유지)
    const whole = Math.floor(add);
    p.hpFrac = add - whole;
    p.hp = Math.min(p.hpMax, p.hp + whole);
    io.to(p.id).emit('hp', { hp: p.hp, max: p.hpMax });
  }
}

// 플레이어가 몬스터에게 맞음. 체력이 0이 되면 그 자리에서 쓰러지고(화면이 쓰러지는 모션을 보여줘요), 몇 초 뒤 시작 마을에서 체력을 가득 채워 다시 시작시켜요. 안내 메시지는 없어요
const PLAYER_DEATH_MS = 3000;   // 쓰러진 뒤 시작 마을로 돌아가기까지(ms). 쓰러지는 모션 0.7초 + 누워 있는 시간 (몬스터와 비슷하게)
function hurtPlayer(pid, dmg, quiet) {   // quiet = true 면 화면이 붉게 번쩍이지 않음 (모기·출혈처럼 자잘한 피해)
  const p = players.get(pid);
  if (!p || p.dead || p.hp <= 0 || p.invulUntil > Date.now()) return;
  if (p.blessUntil > Date.now() && ITEMS_MOD && ITEMS_MOD.DESERT_BLESS) dmg *= ITEMS_MOD.DESERT_BLESS.TAKEN_MUL;   // 사막의 가호 중: 받는 피해 -30%
  p.hp = Math.max(0, p.hp - dmg);
  io.to(pid).emit('hp', { hp: p.hp, max: p.hpMax, q: quiet ? 1 : 0 });
  if (p.hp > 0) return;
  p.dead = true;
  onPlayerDeath(p);
  clearStatus(p);   // 죽으면 출혈·모기 물기도 끝   // 누워 있는 동안 체력 0 → 몬스터가 노리지 않고, 이동·공격·스킬도 못 해요
  if (sim) sim.dropTarget(pid);
  if (rabSim) rabSim.dropTarget(pid);
  if (sliSim) sliSim.dropTarget(pid);
  if (bossSim) bossSim.dropTarget(pid);
  if (tribeSim) tribeSim.dropTarget(pid);
  if (golSim) golSim.dropTarget(pid);
  if (gorillaSim) gorillaSim.dropTarget(pid);
  if (marlinSim) marlinSim.dropTarget(pid);
  if (jackalSim) jackalSim.dropTarget(pid);
  if (scorpionSim) scorpionSim.dropTarget(pid);
  if (mummySim) mummySim.dropTarget(pid);
  if (tombSim) tombSim.dropTarget(pid);
  if (phaSim) phaSim.dropTarget(pid);
  if (rafflesiaSim) rafflesiaSim.dropTarget(pid);
  if (flytrapSim) flytrapSim.dropTarget(pid);
  io.to(pid).emit('dead');
  setTimeout(() => respawnPlayer(p), PLAYER_DEATH_MS);
}
// 몬스터가 사람을 때릴 때: 실명 중이면 공격 못 하고, 나약함이면 공격력 -60% (src = 때리는 몬스터 객체)
function hurtFrom(pid, dmg, src) {
  if (src && typeof src === 'object') {
    const now = Date.now();
    if (src.blindUntil > now) return;
    if (src.weakUntil > now && ITEMS_MOD && ITEMS_MOD.WEAK) dmg *= ITEMS_MOD.WEAK.MUL;
  }
  return hurtPlayer(pid, dmg, src);
}
// 전직하면: 다른 직업 무기(들고 있는 것·가방에 있는 것)는 전부 사라져요.
// 단, 대장간에서 만든 무기(돌·철·마정석)는 맡겨 두었다가 그 직업으로 다시 전직하면 돌려줘요 (퀘스트 보상·드랍 무기는 그대로 사라짐).
const JOB_SWITCH_STASH_DROPS = false;   // true 로 바꾸면 드랍 무기(해골 지팡이·오크 도끼)도 사라지지 않고 맡겨 둬요
function switchJobWeapons(p, newJob) {
  const IM = ITEMS_MOD;
  if (!IM || !IM.WEAPON_JOB) return '';
  const WJ = IM.WEAPON_JOB, crafted = new Set((IM.CRAFT_RECIPES || []).filter((r) => r.craftable && r.result).map((r) => r.result));
  p.jobStash = p.jobStash || {};
  const gone = [];
  const other = (id) => WJ[id] && WJ[id] !== newJob;
  if (p.gear && p.gear.weapon && other(p.gear.weapon)) { gone.push(p.gear.weapon); p.gear.weapon = null; }
  for (let i = p.inv.length - 1; i >= 0; i--) {
    const it = p.inv[i];
    if (!other(it.id)) continue;
    for (let k = 0; k < (it.n || 1); k++) gone.push(it.id);
    p.inv.splice(i, 1);
  }
  const lost = [];
  for (const id of gone) {
    if (crafted.has(id) || JOB_SWITCH_STASH_DROPS) (p.jobStash[WJ[id]] = p.jobStash[WJ[id]] || []).push(id);
    else lost.push(id);
  }
  const back = p.jobStash[newJob] || [];
  delete p.jobStash[newJob];
  const names = (ids) => [...new Set(ids)].map((id) => IM.ITEMS[id].name).join(', ');
  const returned = [];
  for (const id of back) { if (addItem(p, id, 1)) returned.push(id); else (p.jobStash[newJob] = p.jobStash[newJob] || []).push(id); }
  let msg = '';
  if (gone.length) msg += ' 이전 직업 무기(' + names(gone) + ')는 사라졌어요.';
  if (returned.length) msg += ' 맡겨 둔 대장간 무기(' + names(returned) + ')를 돌려받았어요!';
  return msg;
}
const skillDenyMsg = (job, id) => (job === 'mage' ? '마법사는 검 스킬(휩쓸기·내려찍기)을 쓸 수 없어요' : job === 'warrior' ? '검사는 마법 스킬을 쓸 수 없어요' : '이 직업은 쓸 수 없는 스킬이에요');
// 전직(또는 접속)할 때: 새 직업이 못 쓰는 스킬은 잃고(맡겨 둠), 그 스킬의 직업으로 다시 전직하면 돌려받아요
function switchJobSkills(p, newJob) {
  const IM = ITEMS_MOD;
  if (!IM || !IM.skillAllowed) return '';
  p.skillStash = p.skillStash || {};
  const lost = [], back = [];
  for (const id of [...p.learned]) {
    if (IM.skillAllowed(newJob, id)) continue;
    p.learned.splice(p.learned.indexOf(id), 1);
    const owner = IM.SKILL_JOB[id] || '_any';   // 주인 직업이 없는 스킬(사막의 가호)은 '_any' 에 맡겨 두고, 쓸 수 있는 직업으로 바꾸면 돌려받아요
    p.skillStash[owner] = p.skillStash[owner] || [];
    if (!p.skillStash[owner].includes(id)) p.skillStash[owner].push(id);
    lost.push(id);
  }
  p.slots = p.slots || { E: null, R: null, T: null };
  for (const k of IM.SKILL_SLOT_KEYS) if (p.slots[k] && (!p.learned.includes(p.slots[k]) || !IM.skillAllowed(newJob, p.slots[k]))) p.slots[k] = null;   // 못 쓰게 된 스킬은 칸에서 빠져요
  for (const id of p.skillStash[newJob] || []) if (!p.learned.includes(id)) { p.learned.push(id); back.push(id); }
  delete p.skillStash[newJob];
  if (p.skillStash._any) {   // 주인 없는 스킬: 새 직업이 쓸 수 있으면 돌려줘요
    for (const id of [...p.skillStash._any]) if (!p.learned.includes(id) && IM.skillAllowed(newJob, id)) { p.learned.push(id); back.push(id); p.skillStash._any.splice(p.skillStash._any.indexOf(id), 1); }
    if (!p.skillStash._any.length) delete p.skillStash._any;
  }
  const nm = (ids) => ids.map((id) => IM.SKILL_INFO[id] ? IM.SKILL_INFO[id].name : id).join(', ');
  let msg = '';
  if (lost.length) msg += ' 이 직업이 쓸 수 없는 스킬(' + nm(lost) + ')은 사라졌어요. (그 직업으로 다시 전직하면 돌려받아요)';
  if (back.length) msg += ' 맡겨 둔 스킬(' + nm(back) + ')을 돌려받았어요!';
  return msg;
}
function respawnPlayer(p) {
  if (players.get(p.id) !== p || !p.dead) return;   // 그 사이 접속이 끊겼으면 아무것도 안 함
  p.dead = false;
  p.hp = p.hpMax;
  const underground = p.y < UNDER_Y;   // 동굴 안에서 쓰러졌으면 땅 위 시작 마을로 올려 보냄
  const toCol = p.toColosseum && COL_SPOT;
  p.toColosseum = false;
  const rx = toCol ? COL_SPOT.x : 0, rz = toCol ? COL_SPOT.z : 0;
  Object.assign(p, { x: rx, z: rz, t: Date.now() });
  if (toCol) p.y = COL_SPOT.y;
  if (underground) p.y = 10;
  if (underground) io.to(p.id).emit('surface', { x: 0, y: 10, z: 0 });
  else io.to(p.id).emit('correct', { x: rx, y: p.y, z: rz });
  io.to(p.id).emit('hp', { hp: p.hp, max: p.hpMax });
  io.to(p.id).emit('alive');
}

// ---------- 정글 모기 ----------
// 정글(지형 'forest') 안에 있으면 MOSQ.BITE_EVERY 초마다 모기가 팔에 앉아 피를 빨아요 → 내려앉는 순간 체력 -1, 5% 확률로 출혈(5초, 1초마다 -1).
// 모기떼 모습은 브라우저(mosquito-fx.js)가 그려요. 숫자는 public/js/mosquito.mjs 에서 바꿔요. 로드에 실패해도 게임은 그대로 돌아가요.
let jungleT = null, MOSQ = null;
(async () => {
  try {
    const src = fs.readFileSync(path.join(__dirname, 'public/js/terrain.js'), 'utf8');
    const terr = await import('data:text/javascript;base64,' + Buffer.from(src).toString('base64'));
    const m = await import(pathToFileURL(path.join(__dirname, 'public/js/mosquito.mjs')).href);
    jungleT = terr.makeTerrain(SEED);
    MOSQ = m.MOSQ;
    console.log('정글 모기 준비 완료');
  } catch (e) {
    console.error('정글 모기 로드 실패 (모기 없이 계속 진행):', e);
  }
})();
function clearStatus(p) {   // 상태이상 전부 끝 (죽었을 때)
  if (p.bleedTicksLeft) { p.bleedTicksLeft = 0; io.to(p.id).emit('status', { id: 'bleed', ms: 0 }); }
  if (p.poisonTicksLeft) { p.poisonTicksLeft = 0; io.to(p.id).emit('status', { id: 'poison', ms: 0 }); }
  if (p.dizzyUntil) { p.dizzyUntil = 0; io.to(p.id).emit('status', { id: 'dizzy', ms: 0 }); }
  if (p.blindUntil) { p.blindUntil = 0; io.to(p.id).emit('status', { id: 'blind', ms: 0 }); }   // 실명도 죽으면 끝
  if (p.blessUntil) { p.blessUntil = 0; io.to(p.id).emit('status', { id: 'bless', ms: 0 }); io.emit('blessend', { id: p.id }); applyStats(p); }   // 사막의 가호도 죽으면 끝
  if (p.grabbed) { p.grabbed = false; io.to(p.id).emit('grab', { on: 0 }); }   // 파리지옥에 붙잡혀 있었으면 풀림
  p.biteAt = 0; p.mosqT = 0;
}
function applyBlind(p, sec) {   // 실명: 화면이 까매져요 (피해 없음). 이미 걸려 있으면 시간만 새로 시작
  if (p.dead) return;
  p.blindUntil = Date.now() + sec * 1000;
  io.to(p.id).emit('status', { id: 'blind', ms: sec * 1000 });
}
function setHpTo1(pid) {   // 부족 족장의 마지막 폭발: 무조건 맞고, 피가 1 남아요 (이미 1 이하면 그대로)
  const p = players.get(pid);
  if (!p || p.dead || p.hp <= 0) return;
  p.hp = Math.min(p.hp, 1);
  io.to(pid).emit('hp', { hp: p.hp, max: p.hpMax });
}
function applyBleed(p) {   // 출혈: 이미 걸려 있으면 시간만 새로 시작
  if (!MOSQ || p.dead) return;
  p.bleedTicksLeft = Math.max(1, Math.round(MOSQ.BLEED_TIME / MOSQ.BLEED_TICK));
  p.bleedAcc = 0;
  io.to(p.id).emit('status', { id: 'bleed', ms: MOSQ.BLEED_TIME * 1000 });
}
// 라플레시아 꽃가루: 중독(1초마다 체력 -7, 5초) + 멀미(화면이 일렁거림, 5초). 이미 걸려 있으면 시간만 새로 시작해요
function applyPoison(p, o) {   // o = { time, tick, dmg } 를 주면 그 독으로 (전갈: 10초·1초마다 12.5), 없으면 라플레시아 독
  if ((!RAFF_CFG && !o) || p.dead) return;
  const time = o ? o.time : RAFF_CFG.POISON_TIME, tick = o ? o.tick : RAFF_CFG.POISON_TICK;
  p.poisonTicksLeft = Math.max(1, Math.round(time / tick));
  p.poisonTick = tick;
  p.poisonDmg = o ? o.dmg : RAFF_CFG.POISON_DAMAGE;
  p.poisonAcc = 0;
  io.to(p.id).emit('status', { id: 'poison', ms: time * 1000 });
}
function applyDizzy(p) {
  if (!RAFF_CFG || p.dead) return;
  p.dizzyUntil = Date.now() + RAFF_CFG.DIZZY_TIME * 1000;
  io.to(p.id).emit('status', { id: 'dizzy', ms: RAFF_CFG.DIZZY_TIME * 1000 });   // 멀미는 화면 효과만이라 서버가 따로 깎는 체력은 없어요
}
function plantStatusTick(dt, now) {   // 중독 피해 (정글 밖으로 나가도 끝날 때까지 계속)
  if (!RAFF_CFG && !SCOR_CFG) return;
  for (const p of players.values()) {
    if (!p.spawned || p.dead) continue;
    if (p.poisonTicksLeft > 0) {
      p.poisonAcc = (p.poisonAcc || 0) + dt;
      const tk = p.poisonTick || (RAFF_CFG && RAFF_CFG.POISON_TICK) || 1, pd = p.poisonDmg || (RAFF_CFG && RAFF_CFG.POISON_DAMAGE) || 7;
      while (p.poisonAcc >= tk && p.poisonTicksLeft > 0 && !p.dead) {
        p.poisonAcc -= tk;
        p.poisonTicksLeft--;
        hurtPlayer(p.id, pd, true);
      }
    }
    if (p.dizzyUntil && now >= p.dizzyUntil) p.dizzyUntil = 0;
  }
}
function startBite(p, now) {   // 모기 한 마리가 팔에 내려앉기 시작. 체력은 내려앉는 순간(LAND_TIME 뒤)에 깎여요
  p.biteAt = now + MOSQ.LAND_TIME * 1000;
  io.to(p.id).emit('mosq', { land: MOSQ.LAND_TIME, perch: MOSQ.PERCH_TIME });
}
function mosquitoTick(dt, now) {
  if (!MOSQ || !jungleT) return;
  for (const p of players.values()) {
    if (!p.spawned || p.dead) continue;
    // 출혈 (정글 밖에서도 계속)
    if (p.bleedTicksLeft > 0) {
      p.bleedAcc = (p.bleedAcc || 0) + dt;
      while (p.bleedAcc >= MOSQ.BLEED_TICK && p.bleedTicksLeft > 0 && !p.dead) {
        p.bleedAcc -= MOSQ.BLEED_TICK;
        p.bleedTicksLeft--;
        hurtPlayer(p.id, MOSQ.BLEED_DAMAGE, true);
      }
      if (p.dead) continue;
    }
    // 정글 안인지 (0.5초에 한 번만 계산). 땅 밑(동굴·집 안)은 제외
    if (now - (p.jgAt || 0) > 500) { p.jgAt = now; p.inJg = p.y >= UNDER_Y && jungleT.biome(p.x, p.z) === 'forest'; }
    if (p.inJg) {
      p.mosqT = (p.mosqT || 0) + dt;
      if (p.mosqT >= MOSQ.BITE_EVERY) { p.mosqT = 0; startBite(p, now); }
    } else p.mosqT = 0;
    // 내려앉은 순간: 피 -1, 5% 출혈
    if (p.biteAt && now >= p.biteAt) {
      p.biteAt = 0;
      hurtPlayer(p.id, MOSQ.BITE_DAMAGE, true);
      if (!p.dead && Math.random() < MOSQ.BLEED_CHANCE) applyBleed(p);
    }
  }
}

// 평타 판정: 장착·쿨다운 검사를 통과한 공격만 여기로 와요. 실제 피해는 sim 이 위치·방향·사거리를 서버 기준으로 검사해서 확정
// 몬스터를 때렸을 때(맞는 순간): 치명타가 터진 때만 때린 사람 화면에 알려줘요 (몬스터 머리 위에 "치명타!" 글씨). kind = 몬스터 종류(글씨 높이용)
const tallyOf = (p) => { const t = p.tally || (p.tally = {}); t.kill = t.kill || {}; t.use = t.use || {}; return t; };
const sendTally = (p) => io.to(p.id).emit('tally', tallyOf(p));
function checkAwaken(p) {
  const IM = ITEMS_MOD, t = tallyOf(p);
  const ready = { rush: t.use.rush >= 300 && t.rushKill >= 50 && t.rushOne >= 45, smash: t.use.smash >= 300 && t.smashBig && t.smashKill >= 50, fireball: t.use.fireball >= 300 && t.blindHit >= 30 && t.fbKill >= 50 };
  for (const [from, to] of Object.entries((IM && IM.AWAKEN) || {})) {
    if (!ready[from] || !p.learned.includes(from)) continue;
    p.learned[p.learned.indexOf(from)] = to;
    for (const k of Object.keys(p.slots || {})) if (p.slots[k] === from) p.slots[k] = to;
    saveProfile(p); sendSkills(p);
    io.to(p.id).emit('awaken', { name: IM.SKILL_INFO[from].name });
  }
}
// 팬텀 스트라이크: 질주 중에는 지나간 길을 계속 판정하고, 처음 맞은 몬스터에게 연속 베기
function phantomSwing(p, cx, cz, ry, half, halfL, mul, delay) {
  const sims = [sim, rabSim, sliSim, bossSim, tribeSim, golSim, gorillaSim, jackalSim, scorpionSim, mummySim, tombSim, rafflesiaSim, flytrapSim, phaSim, marlinSim, pvp].filter(Boolean);
  p.skTag = 'phantom';
  for (const sm of sims) sm.playerSquare(p, Date.now(), { cx, cz, ry, half, halfL, dmg: ARROW_BASE * mul, delay });
  p.skTag = null;
}
setInterval(() => {
  const now = Date.now();
  for (const p of players.values()) {
    const h = p.ph;
    if (!h || h.state !== 'dash') continue;
    if (p.dead || now > h.until) { p.ph = null; p.phUntil = now + 500; p.invulUntil = 0; continue; }
    const len = Math.hypot(p.x - h.x, p.z - h.z);
    phantomSwing(p, (p.x + h.x) / 2, (p.z + h.z) / 2, Math.atan2(p.x - h.x, p.z - h.z), 1.6, len / 2 + 1.4, ITEMS_MOD.PHANTOM.SLASH_MUL, 0.01);
    h.x = p.x; h.z = p.z;
  }
}, 60);
function phantomContact(p, m) {
  const PH = ITEMS_MOD.PHANTOM, x = m.x, z = m.z;
  p.ph.state = 'slash';
  p.invulUntil = Date.now() + 3300; p.phUntil = p.invulUntil;
  for (let i = 1; i < 8; i++) phantomSwing(p, x, z, 0, 1.6, 1.6, PH.SLASH_MUL, i * 0.13);
  phantomSwing(p, x, z, 0, 2.5, 2.5, PH.BURST_MUL, 2.15);
  io.emit('phantom', { id: p.id, x, z });
}
const hitCb = (kind) => (pid, m, dmg, crit, tag) => {
  const pl = players.get(pid);
  if (pl) {   // 전직 퀘스트: 한 방 처치 (처음 맞기 전 체력 이상으로 때려서 죽임) / 활로 맞힌 횟수
    const before = m.hp + dmg;
    m.__full = Math.max(m.__full || 0, before);
    pl._oneHit = m.hp <= 0 && before >= m.__full - 1e-6;
    if (pl.jq && JOBS_MOD && JOBS_MOD.JOB_QUESTS && pl.gear && pl.gear.weapon === 'wooden_bow') for (const [job, q] of Object.entries(JOBS_MOD.JOB_QUESTS)) if (q.kind === 'arrow' && q.mob === kind && jqWeaponOk(pl, q)) jqAdd(pl, job, 1);
  }
  // 나약함: 걸려 있는 몬스터는 받는 피해가 1/0.4 = 2.5배 (체력 -60% 와 같은 효과). 해골 지팡이의 마법 공격이 맞으면 10% 확률로 새로 걸려요
  const W = ITEMS_MOD && ITEMS_MOD.WEAK, tn = Date.now();
  if (W && m && m.hp > 0 && m.weakUntil > tn) m.hp -= dmg * (1 / W.MUL - 1);
  if (W && pl && m && m.hp > 0 && pl.job === 'mage' && pl.gear && pl.gear.weapon === 'skull_staff' && tn <= (pl.magicUntil || 0) && Math.random() < W.CHANCE) m.weakUntil = tn + W.SEC * 1000;
  if (pl) {
    const killed = m.hp <= 0, oneShot = killed && !m._hurt;
    m._hurt = !killed;
    if (tag === 'phantom' && pl.ph && pl.ph.state === 'dash') phantomContact(pl, m);
    if (tag === 'rush' || tag === 'multishot') {
      const t = tallyOf(pl);
      if (killed) t[tag + 'Kill'] = (t[tag + 'Kill'] || 0) + 1;
      if (oneShot) t[tag + 'One'] = (t[tag + 'One'] || 0) + 1;
      if (killed) { checkAwaken(pl); sendTally(pl); }
    }
  }
  if (pl && (tag === 'smash' || tag === 'fireball')) {   // 각성 조건 기록
    const t = tallyOf(pl), killed = m.hp <= 0;
    if (tag === 'smash') { if (dmg >= 1500) t.smashBig = true; if (killed) t.smashKill = (t.smashKill || 0) + 1; }
    else { if (m.blindUntil > tn) t.blindHit = (t.blindHit || 0) + 1; if (killed) t.fbKill = (t.fbKill || 0) + 1; }
    checkAwaken(pl); sendTally(pl);
  }
  if (!crit) return;
  io.to(pid).emit('crit', { k: kind, x: Math.round(m.x * 100) / 100, z: Math.round(m.z * 100) / 100, d: Math.round(dmg * 10) / 10 });
};

// 화살: 앞쪽으로 가늘고 긴 직사각형을 맞춰요. 가장 가까운 몬스터에서 멈추고(그 뒤 몬스터는 안 맞음), 거리만큼 늦게 맞아요 (화살 속도 SPEED).
// 데미지 = 기본 공격 × cfg.DMG (화살 0.65 / 마나 구체 0.5) × 들고 있는 무기 배율. 쏜 사람에게 날아간 거리(연출 길이)를 돌려줘요
// LAUNCH = 공격 모션이 시작된 뒤 투사체가 손을 떠나기까지(초). 화면의 연출과 맞춰요
const ARROW = { DMG: 0.65, RANGE_MUL: 5, RANGE: 14, HALF_W: 0.5, SPEED: 110, BODY: 1.0, LAUNCH: 0.11 };   // 화살: 데미지 = 평타의 0.65배, 사거리 = 평타 사거리(2.8)의 5배 (14)
// 마법사 기본 공격: 마나 COST 를 써서 파란 마나 구체를 앞으로 쏴요. 데미지는 평타의 절반, 사거리는 평타의 6배
const MANA_ORB = { COST: 7, DMG: 0.5, RANGE_MUL: 6, RANGE: 16.8, HALF_W: 0.8, SPEED: 32, BODY: 1.0, LAUNCH: 0.2 };   // 마나 구체: 데미지 = 평타의 0.5배, 사거리 = 평타 사거리(2.8)의 6배 (16.8)
// 모래 폭풍(플레이어 스킬): 범위 안의 몬스터를 가운데로 끌어당겨요 (보스는 무거워서 느리게, 땅에 박힌 식물은 안 움직여요)
const sandStorms = [];
setInterval(() => {
  const C = ITEMS_MOD && ITEMS_MOD.SANDSTORM;
  if (!C || !sandStorms.length) return;
  const now = Date.now();
  for (let i = sandStorms.length - 1; i >= 0; i--) if (now >= sandStorms[i].until) sandStorms.splice(i, 1);
  if (!sandStorms.length) return;
  const rooted = new Set([...((rafflesiaSim && rafflesiaSim.plants) || []), ...((flytrapSim && flytrapSim.plants) || [])]);
  const bosses = new Set([bossSim && bossSim.boss, tribeSim && tribeSim.boss, phaSim && phaSim.boss]);
  for (const m of arrowTargets()) {
    if (!m || m.dead || m.mode === 3 || rooted.has(m)) continue;
    for (const s of sandStorms) {
      const dx = s.x - m.x, dz = s.z - m.z, d = Math.hypot(dx, dz);
      if (d > C.RADIUS + 1 || d <= 1.2) continue;
      const st = Math.min(d - 1.2, C.PULL * 0.05 * (bosses.has(m) ? 0.45 : 1));
      m.x += dx / d * st; m.z += dz / d * st;
      break;
    }
  }
}, 50);
function arrowTargets() {   // 화살이 맞을 수 있는 몬스터 전부 (각 sim 의 몬스터 목록)
  const out = [], add = (arr) => { if (arr) for (const m of arr) out.push(m); };
  if (sim) add(sim.goblins);
  if (rabSim) add(rabSim.rabbits);
  if (sliSim) add(sliSim.slimes);
  if (golSim) add(golSim.golems);
  if (gorillaSim) add(gorillaSim.gorillas);
  if (marlinSim) add(marlinSim.marlins);
  if (jackalSim) add(jackalSim.jackals);
  if (scorpionSim) add(scorpionSim.scorpions);
  if (mummySim) add(mummySim.mummies);
  if (tombSim) add(tombSim.mummies);
  if (rafflesiaSim) add(rafflesiaSim.plants);
  if (flytrapSim) add(flytrapSim.plants);
  if (bossSim && bossSim.boss) out.push(bossSim.boss);
  if (phaSim && phaSim.isActive() && !phaSim.boss.dead) out.push(phaSim.boss);
  if (tribeSim) { if (tribeSim.boss) out.push(tribeSim.boss); add(tribeSim.minions); }
  return out;
}
function resolveArrow(p, now, cfg = ARROW, opt = {}) {   // cfg: 화살(ARROW) 또는 마나 구체(MANA_ORB) · opt.ry = 쏘는 방향(없으면 바라보는 방향) · opt.dmg = 기본 피해(없으면 평타 × cfg.DMG)
  const ry = opt.ry !== undefined ? opt.ry : p.ry;
  const sn = Math.sin(ry), cs = Math.cos(ry);
  let near = cfg.RANGE;   // 가장 가까운 목표까지 거리 (없으면 끝까지)
  for (const m of [...arrowTargets(), ...(pvp ? pvp.targets(p) : [])]) {
    if (!m || m.dead || !Number.isFinite(m.x) || !Number.isFinite(m.z)) continue;
    const dx = m.x - p.x, dz = m.z - p.z, fwd = dx * sn + dz * cs, lat = Math.abs(dx * cs - dz * sn);
    if (fwd > 0 && fwd < near && lat <= cfg.HALF_W + cfg.BODY) near = fwd;
  }
  const len = Math.min(cfg.RANGE, near + 1.2);   // 가장 가까운 목표를 포함하고 그 뒤는 자름
  const sq = { cx: p.x + sn * len / 2, cz: p.z + cs * len / 2, ry, half: cfg.HALF_W, halfL: len / 2, dmg: opt.dmg !== undefined ? opt.dmg : ARROW_BASE * cfg.DMG, delay: cfg.LAUNCH + Math.max(0.03, near / cfg.SPEED) };
  for (const s of [sim, rabSim, sliSim, bossSim, tribeSim, golSim, gorillaSim, jackalSim, scorpionSim, mummySim, tombSim, rafflesiaSim, flytrapSim, phaSim, marlinSim, pvp]) if (s) s.playerSquare(p, now, sq);
  return near;
}
function resolveAttack(attacker, now) {
  if (sim) sim.playerAttack(attacker, now);
  if (rabSim) rabSim.playerAttack(attacker, now);
  if (sliSim) sliSim.playerAttack(attacker, now);
  if (bossSim) bossSim.playerAttack(attacker, now);
  if (tribeSim) tribeSim.playerAttack(attacker, now);
  if (golSim) golSim.playerAttack(attacker, now);
  if (gorillaSim) gorillaSim.playerAttack(attacker, now);
  if (marlinSim) marlinSim.playerAttack(attacker, now);
  if (jackalSim) jackalSim.playerAttack(attacker, now);
  if (scorpionSim) scorpionSim.playerAttack(attacker, now);
  if (mummySim) mummySim.playerAttack(attacker, now);
  if (tombSim) tombSim.playerAttack(attacker, now);
  if (phaSim) phaSim.playerAttack(attacker, now);
  if (pvp) pvp.playerAttack(attacker, now);
  if (rafflesiaSim) rafflesiaSim.playerAttack(attacker, now);
  if (flytrapSim) flytrapSim.playerAttack(attacker, now);
}

// ---------- 거래 ----------
// 흐름: trade:request(상대 지목) → 상대 화면 오른쪽 위에 수락/거절 → trade:respond → trade:open(양쪽 거래 창)
//       → trade:offer(올린 아이템 전체를 보냄) → trade:accept(거래수락 토글) → 둘 다 수락하면 5초 뒤 완료
// 규칙: 올린 아이템이 바뀌면 양쪽 수락이 풀리고 카운트다운도 멈춰요. 완료 직전에 다시 한 번 가진 수량·인벤토리 칸을 확인해요.
// 올릴 수 있는 것은 인벤토리에 있는 아이템(전리품·보관 장비·스킬북). 입고 있는 장비는 벗어야 올릴 수 있어요.
const TRADE_REQ_MS = 30000;      // 거래 요청이 유지되는 시간 (응답이 없으면 자동 취소)
const TRADE_COUNTDOWN_MS = 5000; // 둘 다 수락한 뒤 완료까지
const trades = new Map();        // 거래id -> { id, ids:[a,b], offer:{id:[{id,n}]}, ok:{id:bool}, timer, endAt }
const tradeReqs = new Map();     // 받는 사람 socket id -> { from, timer }
let tradeSeq = 0;
const tradeOf = (p) => (p && p.tradeId ? trades.get(p.tradeId) || null : null);
const invCount = (inv, id) => inv.reduce((s, i) => (i.id === id ? s + i.n : s), 0);
function clampOffer(p, raw) {   // 올린 목록을 정리: 없는 아이템 제거 · 같은 아이템 합치기 · 가진 수보다 많으면 가진 수로 줄임
  const merged = new Map();
  if (Array.isArray(raw) && ITEMS_MOD) {
    for (const e of raw.slice(0, 60)) {
      if (!e || typeof e.id !== 'string' || !ITEMS_MOD.ITEMS[e.id]) continue;
      const n = Math.floor(Number(e.n));
      if (Number.isFinite(n) && n > 0) merged.set(e.id, (merged.get(e.id) || 0) + n);
    }
  }
  const out = [];
  for (const [id, n] of merged) { const k = Math.min(n, invCount(p.inv, id)); if (k > 0) out.push({ id, n: k }); }
  return out;
}
function simulateInv(inv, removeList, addList) {   // 거래 후 인벤토리를 미리 계산 (칸이 모자라면 null)
  const cur = inv.map((i) => ({ ...i }));
  for (const { id, n } of removeList) {
    let need = n;
    for (let k = cur.length - 1; k >= 0 && need > 0; k--) {
      if (cur[k].id !== id) continue;
      const take = Math.min(cur[k].n, need); cur[k].n -= take; need -= take;
    }
    if (need > 0) return null;
  }
  const out = cur.filter((i) => i.n > 0);
  for (const { id, n } of addList) {
    const def = ITEMS_MOD.ITEMS[id];
    if (!def) return null;
    if (def.stack === false) { for (let i = 0; i < n; i++) out.push({ id, n: 1 }); }
    else { const st = out.find((i) => i.id === id); if (st) st.n += n; else out.push({ id, n }); }
  }
  return out.length > ITEMS_MOD.INV_CAP ? null : out;
}
function sendTrade(t) {
  const left = t.endAt ? Math.max(0, t.endAt - Date.now()) : 0;
  for (const id of t.ids) {
    const other = t.ids[0] === id ? t.ids[1] : t.ids[0];
    io.to(id).emit('trade:state', { mine: t.offer[id], theirs: t.offer[other], okMe: t.ok[id], okThem: t.ok[other], left });
  }
}
function resetTradeOk(t) {
  clearTimeout(t.timer); t.timer = null; t.endAt = 0;
  for (const id of t.ids) t.ok[id] = false;
}
function closeTrade(t, done, msgFor) {   // msgFor(id) → 그 사람에게 보여줄 문구
  clearTimeout(t.timer);
  trades.delete(t.id);
  for (const id of t.ids) {
    const q = players.get(id);
    if (q) q.tradeId = null;
    io.to(id).emit('trade:closed', { done, msg: msgFor ? msgFor(id) : '' });
  }
}
function clearReq(targetId, expired) {
  const r = tradeReqs.get(targetId);
  if (!r) return;
  clearTimeout(r.timer);
  tradeReqs.delete(targetId);
  io.to(targetId).emit('trade:incoming:end', { from: r.from });
  if (expired) { const f = players.get(r.from), q = players.get(targetId); if (f) sendToast(f, (q ? pubNick(q) + '님이 ' : '') + '응답하지 않아 거래 요청이 취소되었어요'); }
}
function dropTradeFor(id) {   // 접속이 끊기거나 쫓겨날 때: 진행 중인 거래·요청 정리
  const p = players.get(id), t = tradeOf(p);
  if (t) closeTrade(t, false, (pid) => (pid === id ? '' : '상대방이 접속을 종료해 거래가 취소되었어요'));
  clearReq(id, false);
  for (const [target, r] of [...tradeReqs]) if (r.from === id) clearReq(target, false);
}
function finishTrade(t) {
  t.timer = null; t.endAt = 0;
  const A = players.get(t.ids[0]), B = players.get(t.ids[1]);
  if (!A || !B || !A.inv || !B.inv || !ITEMS_MOD) { closeTrade(t, false, () => '거래가 취소되었어요'); return; }
  const oa = t.offer[A.id], ob = t.offer[B.id];
  const stillA = clampOffer(A, oa), stillB = clampOffer(B, ob);
  if (JSON.stringify(stillA) !== JSON.stringify(oa) || JSON.stringify(stillB) !== JSON.stringify(ob)) {   // 그 사이 아이템을 쓰거나 바꿨음
    t.offer[A.id] = stillA; t.offer[B.id] = stillB; resetTradeOk(t); sendTrade(t);
    sendToast(A, '가진 아이템이 바뀌어서 거래가 멈췄어요. 다시 확인해 주세요'); sendToast(B, '가진 아이템이 바뀌어서 거래가 멈췄어요. 다시 확인해 주세요');
    return;
  }
  const newA = simulateInv(A.inv, oa, ob), newB = simulateInv(B.inv, ob, oa);
  if (!newA || !newB) {
    resetTradeOk(t); sendTrade(t);
    if (!newA) { sendToast(A, '인벤토리가 가득 차서 거래를 마칠 수 없어요'); sendToast(B, pubNick(A) + '님의 인벤토리가 가득 차서 거래를 마칠 수 없어요'); }
    if (!newB) { sendToast(B, '인벤토리가 가득 차서 거래를 마칠 수 없어요'); sendToast(A, pubNick(B) + '님의 인벤토리가 가득 차서 거래를 마칠 수 없어요'); }
    return;
  }
  A.inv = newA; B.inv = newB;
  saveProfile(A); saveProfile(B);
  sendInv(A); sendInv(B);
  closeTrade(t, true, () => '거래가 완료되었어요!');
  if (ob.length) io.to(A.id).emit('loot', { items: ob.map((e) => ({ id: e.id, n: e.n })) });
  if (oa.length) io.to(B.id).emit('loot', { items: oa.map((e) => ({ id: e.id, n: e.n })) });
}

// ---------- 한 번만 적용되는 아이템 보정 (닉네임으로 찾아서, 그 사람이 접속할 때 딱 한 번) ----------
// set = { 아이템id: 총 개수 }. 입고 있는 장비도 개수에 포함해서, 인벤토리 + 입은 것의 합이 정확히 그 개수가 돼요.
const ONE_TIME_FIXES = [
  { id: 'mase_items_1', nick: '마세윤', set: { orc_axe: 3, orc_heart: 2 } },
];
function setItemTotal(p, id, total) {
  const def = ITEMS_MOD.ITEMS[id];
  if (!def) return;
  const worn = Object.values(p.gear || {}).filter((v) => v === id).length;
  const want = Math.max(0, total - worn);
  let have = invCount(p.inv, id);
  for (let k = p.inv.length - 1; k >= 0 && have > want; k--) {   // 남는 건 뒤에서부터 덜어내요
    if (p.inv[k].id !== id) continue;
    const take = Math.min(p.inv[k].n, have - want);
    p.inv[k].n -= take; have -= take;
    if (p.inv[k].n <= 0) p.inv.splice(k, 1);
  }
  if (have < want) {
    if (def.stack === false) { for (; have < want; have++) p.inv.push({ id, n: 1 }); }
    else { const st = p.inv.find((i) => i.id === id); if (st) st.n += want - have; else p.inv.push({ id, n: want - have }); }
  }
}
function applyOneTimeFixes(p) {
  if (!ITEMS_MOD || !p.fixes) return;
  let changed = false;
  for (const f of ONE_TIME_FIXES) {
    if (p.fixes[f.id] || String(p.nick).normalize('NFC').trim() !== f.nick) continue;
    for (const [id, total] of Object.entries(f.set)) setItemTotal(p, id, total);
    p.fixes[f.id] = true; changed = true;
  }
  if (changed) saveProfile(p);
}

io.on('connection', (socket) => {
  socket.use(([ev], next) => {   // 빨간 닉네임: NPC·대장간 이용 불가
    const p = players.get(socket.id);
    if (p && p.red && RED_BLOCKED.has(ev)) return sendToast(p, '빨간 닉네임은 NPC와 대장간을 이용할 수 없어요');
    next();
  });
  socket.on('chat', (text) => {
    const p = players.get(socket.id), now = Date.now();
    if (!p || !p.spawned || typeof text !== 'string' || now - (p.chatT || 0) < 700) return;
    const t = text.replace(/\s+/g, ' ').trim().slice(0, 100);
    if (!t) return;
    p.chatT = now;
    io.emit('chat', { nick: pubNick(p), red: !!p.red, text: t });   // 빨간 닉은 여기서도 이름이 안 보여요
  });
  socket.on('dev:pk', (d) => {   // 개발자 도구: 내 PK 끄기(빨간 닉 해제) / 서버 전체 PK 끄기·켜기
    const p = players.get(socket.id);
    if (!p || p.nick !== DEV_NICK || !pvp || !d) return;
    if (d.act === 'self') { p.pk = false; p.red = false; sendPk(p); saveProfile(p); sendToast(p, '내 PK를 끄고 빨간 닉네임을 지웠어요'); }
    if (d.act === 'server') { pvp.pkOff = !pvp.pkOff; io.emit('toast', { msg: pvp.pkOff ? '서버 PK가 꺼졌어요' : '서버 PK가 켜졌어요' }); }
  });
  socket.on('pk:set', (on) => {
    const p = players.get(socket.id);
    if (!p) return;
    if (!on && p.red) sendToast(p, '빨간 닉네임인 동안에는 PK를 끌 수 없어요');
    else p.pk = !!on;
    sendPk(p); saveProfile(p);
  });
  socket.on('join', (d) => {
    if (players.has(socket.id)) return;
    const auth = acc.verify(d && d.token);   // 로그인한 계정만 입장 (닉네임은 계정 닉네임으로 고정)
    if (!auth) { socket.emit('authfail'); socket.disconnect(); return; }
    for (const o of [...players.values()]) if (o.acct === auth.key) kickPlayer(o);
    if (players.size >= MAX_PLAYERS) {
      socket.emit('full');
      socket.disconnect();
      return;
    }
    const nick = auth.name;
    players.set(socket.id, {
      id: socket.id, nick, acct: auth.key,
      x: 0, y: 0, z: 0, ry: 0, t: 0,
      spawned: false, fast: false,
      eq: false, eqT: 0, atkT: 0,
      hp: PLAYER_HP_MAX, hpMax: PLAYER_HP_MAX,
      level: 1,  // 레벨 (아직 성장 시스템이 없어서 1 고정. 나중에 여기 값만 바꾸면 거래 목록에도 반영됨)
      exp: 0, gold: 0   // 경험치·골드 기본값 (저장된 값이 있으면 아래에서 덮어써요)
    });
    const me = players.get(socket.id), sv = acc.getProfile(auth.key);   // 이 계정의 저장된 인벤토리·스킬·장비 복원
    me.inv = sv ? sv.inv.map((i) => ({ ...i })) : [];
    me.learned = sv ? [...sv.learned] : [];
    me.quick = cleanQuick(sv && sv.quick);   // 퀵바에 장착한 아이템
    me.slots = { E: null, R: null, T: null };   // 스킬 칸 (E·R·T 아무 칸에나 아무 스킬이나 장착). 예전 저장 데이터(R 칸만 있던 때)는 R 칸으로 옮겨요
    if (sv && sv.slots && typeof sv.slots === 'object') { for (const k of ['E', 'R', 'T']) me.slots[k] = typeof sv.slots[k] === 'string' ? sv.slots[k] : null; }
    else if (sv && typeof sv.slotR === 'string') me.slots.R = sv.slotR;
    me.job = sv && typeof sv.job === 'string' ? sv.job : null;   // 전직한 직업 (없으면 초보자)
    me.gear = sv && sv.gear ? { armor: sv.gear.armor || null, pants: sv.gear.pants || null, weapon: sv.gear.weapon || null, head: sv.gear.head || null } : { armor: null, pants: null, weapon: null, head: null };
    me.tally = sv && sv.tally ? JSON.parse(JSON.stringify(sv.tally)) : {};
    me.skillStash = sv && sv.skillStash && typeof sv.skillStash === 'object' ? JSON.parse(JSON.stringify(sv.skillStash)) : {};   // 전직하며 맡겨 둔 스킬
    me.jobStash = sv && sv.jobStash && typeof sv.jobStash === 'object' ? JSON.parse(JSON.stringify(sv.jobStash)) : {};   // 전직하며 맡겨 둔 대장간 무기 (그 직업으로 돌아오면 돌려줘요)
    switchJobSkills(me, me.job);   // 이미 마법사인데 검 스킬을 가지고 있으면(예전 데이터) 지금 맡겨 둬요 — 검사로 다시 전직하면 돌려줘요
    me.craft = sv && sv.craft && craftOf(sv.craft.id) && Number.isFinite(sv.craft.end) ? { id: sv.craft.id, end: sv.craft.end } : null;   // 제작 중이던 무기
    me.craftNotified = false;
    me.pk = !!(sv && sv.pk); me.red = !!(sv && sv.red); me.pkSafeUntil = (sv && sv.pkSafeUntil) || 0;
    me.fixes = sv && sv.fixes && typeof sv.fixes === 'object' ? { ...sv.fixes } : {};
    if (!me.fixes.sweepBook && ITEMS_MOD && ITEMS_MOD.ITEMS.book_sweep) { if (addItem(me, 'book_sweep', 1)) me.fixes.sweepBook = true; }   // 휩쓸기는 더 이상 기본 스킬이 아니라서, 모두에게 스킬북으로 한 번 돌려줘요
    me.qprog = cleanProg(sv && sv.qprog);
    me.jq = cleanJq(sv && sv.jq);
    me.quests = cleanQuests(sv && sv.quests);   // 퀘스트 진행 상황 { 퀘스트id: 'active'(진행중) | 'done'(완료) }
    if (ITEMS_MOD && ITEMS_MOD.QUEST_DEFS) for (const q of Object.values(ITEMS_MOD.QUEST_DEFS)) {   // 진행도 기록이 없던 예전 진행중 퀘스트는 지금 가진 만큼으로 시작
      if (me.quests[q.id] === 'active' && me.qprog[q.id] == null) me.qprog[q.id] = Math.min(q.goal.n, invCount(me.inv, q.goal.item) + Object.values(me.gear).filter((v) => v === q.goal.item).length);
    }
    if (sv && Number.isFinite(sv.level)) me.level = sv.level;
    me.stats = cleanStats(sv && sv.stats);        // 예전 계정은 스탯이 없어서 0부터 시작
    me.exp = cleanNum(sv && sv.exp, EXP_MAX);     // 예전 계정은 값이 없어서 0부터 시작
    me.gold = cleanNum(sv && sv.gold, GOLD_MAX);
    applyOneTimeFixes(me);   // 한 번만 적용되는 아이템 보정 (닉네임 기준)
    settleExp(me);   // 저장된 경험치가 이미 가득이면 레벨로 넘겨요
    applyStats(me);
    me.hpMax = calcHpMax(me);   // 장비·체력 스탯으로 늘어난 최대 체력 포함
    me.hp = sv && Number.isFinite(sv.hp) && sv.hp > 0 ? Math.min(me.hpMax, Math.max(1, Math.round(sv.hp))) : me.hpMax;   // 저장된 체력 그대로 이어가요 (새로 고침해도 체력 초기화 안 됨, 저장값이 없으면 가득)
    const spawn = sv && sv.pos && Number.isFinite(sv.pos.x) && Number.isFinite(sv.pos.z) ? { x: sv.pos.x, z: sv.pos.z } : undefined;   // 마지막으로 있던 땅 위 위치
    socket.emit('init', { id: socket.id, seed: SEED, spawn, level: me.level, exp: me.exp, expMax: expNeed(me.level), gold: me.gold });
    if (gorillaSim) socket.emit('gorzone', gorillaSim.zone);   // 지도에 칠할 고릴라 구역
    socket.emit('hp', { hp: me.hp, max: me.hpMax });
    sendInv(me); sendQuick(me); sendSkills(me); sendJob(me); sendGear(me); sendStats(me); sendCraft(me); sendQuests(me);
    if (pyrSite) socket.emit('pyr', pyrPayload());
    if (caveEnt) socket.emit('cave', caveEnt);   // 동굴 입구 위치 (아직 계산 전이면 계산이 끝났을 때 전체에게 보냄)
  });

  // 개발자 도구 (닉네임이 DEV_NICK 인 사람만). 화면 패널이 켜질 때 인사를 보내면 현재 배율을 알려줘요
  socket.on('dev:hello', () => {
    const p = players.get(socket.id);
    if (p && p.nick === DEV_NICK) socket.emit('dev:on', { dmg: p.devDmg || 1, hp: p.hpMult || 1 });
  });
  socket.on('dev:set', (d) => {
    const p = players.get(socket.id);
    if (!p || p.nick !== DEV_NICK || !d || typeof d !== 'object') return;
    const num = (v) => { v = Number(v); return Number.isFinite(v) ? Math.min(DEV_MULT_MAX, Math.max(DEV_MULT_MIN, v)) : 1; };
    p.devDmg = num(d.dmg);   // 개발자 도구 공격력 배율 (스탯 STR 배율과 곱해져서 p.dmgMult 가 돼요)
    p.hpMult = num(d.hp);
    applyStats(p);
    const max = calcHpMax(p);   // 장비·스탯으로 늘어난 최대 체력 포함
    if (max !== p.hpMax) { p.hpMax = max; p.hp = p.dead ? 0 : max; }   // 최대 체력이 바뀌면 가득 채워서 시작
    socket.emit('hp', { hp: p.hp, max: p.hpMax });
    socket.emit('dev:on', { dmg: p.devDmg, hp: p.hpMult });
  });

  // 스탯 포인트 찍기: { k: 'str'|'dex'|'con'|'int'|'luk'|'agi', n: +올릴 포인트 / -되돌릴 포인트 }. 남은 포인트·현재 찍은 값 안에서만 서버가 허락해요
  socket.on('stat', (d) => {
    const p = players.get(socket.id);
    if (!p || !p.stats || !d || typeof d !== 'object' || !STAT_KEYS.includes(d.k)) return;
    let n = Math.trunc(Number(d.n));
    if (!Number.isFinite(n) || n === 0) return;
    n = n > 0 ? Math.min(n, statPts(p)) : -Math.min(-n, p.stats[d.k]);
    if (n === 0) return;
    p.stats[d.k] += n;
    refreshStats(p);
  });
  socket.on('stat:reset', () => {
    const p = players.get(socket.id);
    if (!p || !p.stats || statSum(p) === 0) return;
    p.stats = zeroStats();
    refreshStats(p);
  });

  // 화면이 준비되면 인벤토리·스킬 정보를 한 번 더 요청 (접속 직후에 보낸 것을 놓쳤을 때 대비)
  socket.on('sync', () => {
    const p = players.get(socket.id);
    if (p && p.inv) { sendInv(p); sendQuick(p); sendSkills(p); sendJob(p); sendGear(p); sendStats(p); sendCraft(p); sendQuests(p); sendJq(p); sendTally(p); sendPk(p); }
  });
  // 장비 장착: 인벤토리의 갑옷/신발을 해당 칸에 입음 (이미 입은 게 있으면 서로 바뀜)
  socket.on('wear', (d) => {
    const p = players.get(socket.id);
    if (!p || !ITEMS_MOD || !d || typeof d.id !== 'string') return;
    const def = ITEMS_MOD.ITEMS[d.id], st = p.inv.find((i) => i.id === d.id);
    if (!def || def.kind !== 'gear' || !st) return;
    p.inv.splice(p.inv.indexOf(st), 1);
    const old = p.gear[def.slot];
    if (old) p.inv.push({ id: old, n: 1 });
    p.gear[def.slot] = d.id;
    applyGear(p);
  });
  // 장비 해제: 입고 있던 것을 인벤토리로 되돌림
  socket.on('unwear', (d) => {
    const p = players.get(socket.id);
    if (!p || !ITEMS_MOD || !d || typeof d.slot !== 'string') return;
    const id = p.gear[d.slot];
    if (!id) return;
    if (p.inv.length >= ITEMS_MOD.INV_CAP) { sendToast(p, '인벤토리가 가득 차서 벗을 수 없어요'); return; }
    p.inv.push({ id, n: 1 });
    p.gear[d.slot] = null;
    applyGear(p);
  });
  // 퀘스트 받기: 아직 안 받은 퀘스트만
  socket.on('quest:accept', (d) => {
    const p = players.get(socket.id);
    if (!p || !p.quests || !ITEMS_MOD || !d || typeof d.id !== 'string') return;
    const q = ITEMS_MOD.QUEST_DEFS[d.id];
    if (!q) return;
    if (p.quests[q.id]) { questResult(p, q.id, 'accept', false, '이미 받은 퀘스트예요'); sendQuests(p); return; }
    if (q.prev && p.quests[q.prev] !== 'done') { questResult(p, q.id, 'accept', false, '먼저 이전 퀘스트를 완료해야 해요'); sendQuests(p); return; }
    p.quests[q.id] = 'active';
    p.qprog = p.qprog || {};
    p.qprog[q.id] = 0;   // 받은 뒤에 얻은 것부터 세요
    saveProfile(p); sendQuests(p);
    sendToast(p, '퀘스트를 수락했습니다');
    questResult(p, q.id, 'accept', true);
  });
  // 퀘스트 완료: 목표 아이템을 가지고 있으면(빠지지 않음) 보상(경험치·아이템)을 받아요. 보상 아이템을 넣을 칸이 없으면 아무것도 바뀌지 않아요
  socket.on('quest:complete', (d) => {
    const p = players.get(socket.id);
    if (!p || !p.quests || !p.inv || !ITEMS_MOD || !d || typeof d.id !== 'string') return;
    const q = ITEMS_MOD.QUEST_DEFS[d.id];
    if (!q) return;
    if (p.quests[q.id] !== 'active') { questResult(p, q.id, 'complete', false, '진행 중인 퀘스트가 아니에요'); sendQuests(p); return; }
    if (((p.qprog && p.qprog[q.id]) || 0) < q.goal.n) { questResult(p, q.id, 'complete', false, '아직 재료가 부족해요'); sendQuests(p); return; }   // 퀘스트를 받은 뒤 얻은 수로 확인
    const backup = p.inv.map((i) => ({ ...i }));   // 목표 아이템은 이장에게 줘도 빠지지 않아요
    for (const r of q.reward.items || []) {
      if (!addItem(p, r.id, r.n)) { p.inv = backup; sendInv(p); questResult(p, q.id, 'complete', false, '인벤토리가 가득 차서 보상을 받을 수 없어요'); sendToast(p, '인벤토리가 가득 차서 보상을 받을 수 없어요'); return; }
    }
    p.quests[q.id] = 'done';
    if (q.reward.exp) addExp(p, q.reward.exp);
    saveProfile(p); sendInv(p); sendQuests(p);
    if (q.reward.items && q.reward.items.length) io.to(p.id).emit('loot', { items: q.reward.items.map((r) => ({ id: r.id, n: r.n })) });
    sendToast(p, '퀘스트를 완료했습니다! 경험치 +' + expBoost(q.reward.exp || 0));
    questResult(p, q.id, 'complete', true);
  });
  // 아이템 제작대: 재료가 다 있으면 바로 1개 만들어요
  socket.on('item:craft', (d) => {
    const p = players.get(socket.id);
    if (!p || !p.inv || !ITEMS_MOD || !d) return;
    const r = ITEMS_MOD.ITEM_RECIPES.find((x) => x.id === d.id);
    if (!r) return;
    if (!r.mats.every((m) => invCount(p.inv, m.id) >= m.n)) { sendToast(p, '재료가 부족해요'); sendInv(p); return; }
    for (const m of r.mats) { const st = p.inv.find((i) => i.id === m.id); st.n -= m.n; if (st.n <= 0) p.inv.splice(p.inv.indexOf(st), 1); }
    addItem(p, r.result, 1);   // 저장까지 해줘요
    sendInv(p);
    sendToast(p, ITEMS_MOD.ITEMS[r.result].name + '를 만들었어요!');
  });
  // 퀵바 장착: { slot: 0~2, id: 아이템 id 또는 null }. 같은 아이템은 한 칸에만
  socket.on('quick:set', (d) => {
    const p = players.get(socket.id);
    if (!p || !p.inv || !ITEMS_MOD || !d || ![0, 1, 2].includes(d.slot)) return;
    p.quick = p.quick || [null, null, null];
    if (d.id === null) p.quick[d.slot] = null;
    else {
      const def = ITEMS_MOD.ITEMS[d.id];
      if (!def || def.kind !== 'use' || invCount(p.inv, d.id) < 1) return;
      p.quick = p.quick.map((q) => (q === d.id ? null : q));
      p.quick[d.slot] = d.id;
    }
    saveProfile(p); sendQuick(p);
  });
  // 아이템 사용 (치유붕대). 체력이 가득이면 아끼고 안 써요
  socket.on('item:use', (d) => {
    const p = players.get(socket.id);
    if (!p || !p.inv || !ITEMS_MOD || !d || p.dead || p.hp <= 0) return;
    const def = ITEMS_MOD.ITEMS[d.id], st = p.inv.find((i) => i.id === d.id);
    if (!def || def.kind !== 'use' || !st || st.n < 1) return;
    if (p.hp >= p.hpMax) { sendToast(p, '체력이 이미 가득해요'); return; }
    const now = Date.now();
    if (p.healAt > now) return;
    p.healAt = now + ITEMS_MOD.HEAL_COOLDOWN * 1000;
    st.n -= 1;
    if (st.n <= 0) p.inv.splice(p.inv.indexOf(st), 1);
    p.hp = Math.min(p.hpMax, p.hp + Math.max(1, Math.round(p.hpMax * def.heal)));
    io.to(p.id).emit('hp', { hp: p.hp, max: p.hpMax });
    io.to(p.id).emit('healed', { id: d.id });
    saveProfile(p); sendInv(p);
  });
  // 무기 제작 시작: 재료가 다 있고 제작 중인 게 없을 때만. 재료는 바로 빠지고 시간이 지나면 수령할 수 있어요
  socket.on('craft:start', (d) => {
    const p = players.get(socket.id);
    if (!p || !p.inv || !d || typeof d.id !== 'string') return;
    const r = craftOf(d.id);
    if (!r) return;
    const cat = ITEMS_MOD.CRAFT_CATEGORIES && ITEMS_MOD.CRAFT_CATEGORIES.find((c) => c.id === r.cat);
    if (cat && !cat.jobs.includes(p.job || null)) { sendToast(p, '내 직업이 만들 수 없는 무기예요'); return; }   // 자기 직업에 맞는 무기만 제작
    if (p.craft) { sendToast(p, '이미 제작 중인 무기가 있어요'); sendCraft(p); return; }
    if (!r.mats.every((m) => { const st = p.inv.find((i) => i.id === m.id); return st && st.n >= m.n; })) { sendToast(p, '재료가 부족해요'); sendInv(p); return; }
    for (const m of r.mats) { const st = p.inv.find((i) => i.id === m.id); st.n -= m.n; if (st.n <= 0) p.inv.splice(p.inv.indexOf(st), 1); }
    p.craft = { id: r.id, end: Date.now() + r.time * 1000 };
    p.craftNotified = false;
    saveProfile(p); sendInv(p); sendCraft(p);
  });
  // 완성된 무기 수령: 인벤토리(장비 보관)로 들어와요. 칸이 없으면 못 받고 제작은 그대로 남아 있어요
  socket.on('craft:claim', () => {
    const p = players.get(socket.id);
    if (!p || !p.inv || !p.craft) return;
    const r = craftOf(p.craft.id);
    if (!r) { p.craft = null; saveProfile(p); sendCraft(p); return; }   // 없어진 제작 항목이면 정리
    if (Date.now() < p.craft.end - 300) { sendCraft(p); return; }       // 아직 안 끝났어요
    if (!addItem(p, r.result, 1)) { sendToast(p, '인벤토리가 가득 차서 받을 수 없어요'); return; }
    p.craft = null;
    saveProfile(p); sendInv(p); sendCraft(p);
    io.to(p.id).emit('loot', { items: [{ id: r.result, n: 1 }] });   // '돌 검x1을 획득했습니다.'
  });
  // 스킬북 배우기: 인벤토리의 책을 하나 쓰고 그 스킬을 익힘 (이미 배운 스킬이면 책을 쓰지 않음)
  socket.on('learn', (d) => {
    const p = players.get(socket.id);
    if (!p || !ITEMS_MOD || !d || typeof d.id !== 'string') return;
    const def = ITEMS_MOD.ITEMS[d.id], st = p.inv.find((i) => i.id === d.id);
    if (!def || def.kind !== 'skillbook' || !st) return;
    if (!ITEMS_MOD.skillAllowed(p.job, def.skill)) { sendToast(p, skillDenyMsg(p.job, def.skill)); return; }   // 마법사는 검 스킬북을, 검사는 마법 스킬북을 못 배워요 (책은 그대로 남아요)
    if (p.learned.includes(def.skill)) { sendToast(p, '이미 배운 스킬이에요'); return; }
    st.n -= 1;
    if (st.n <= 0) p.inv.splice(p.inv.indexOf(st), 1);
    p.learned.push(def.skill);
    saveProfile(p); sendInv(p); sendSkills(p);
    sendToast(p, '\'' + ITEMS_MOD.SKILL_INFO[def.skill].name + '\' 스킬을 배웠습니다!');
  });
  // 장착: 배운 스킬을 E·R·T 중 원하는 칸(slot)에 올리거나(skill = 스킬 id), 그 칸을 비움(skill = null). 이미 다른 칸에 있던 스킬은 옮겨 와요
  socket.on('equip', (d) => {
    const p = players.get(socket.id);
    if (!p || !ITEMS_MOD || !d) return;
    p.slots = p.slots || { E: null, R: null, T: null };
    const key = typeof d.slot === 'string' && ITEMS_MOD.SKILL_SLOT_KEYS.includes(d.slot) ? d.slot : null;
    if (!key) return;
    if (d.skill === null || d.skill === undefined) p.slots[key] = null;
    else {
      const info = typeof d.skill === 'string' ? ITEMS_MOD.SKILL_INFO[d.skill] : null;
      if (!info || !p.learned.includes(d.skill) || !ITEMS_MOD.skillAllowed(p.job, d.skill)) return;
      for (const k of ITEMS_MOD.SKILL_SLOT_KEYS) if (p.slots[k] === d.skill) p.slots[k] = null;
      p.slots[key] = d.skill;
    }
    saveProfile(p); sendSkills(p);
  });
  // 개발자 도구: 스킬북을 바로 받음 (1% 드랍을 기다리지 않고 시험하려고)
  // 개발자 전용 경험치·레벨 조절 (시험용): { exp: 값으로 설정, add: 더하기(음수 가능), level: 레벨 설정 }
  socket.on('dev:exp', (d) => {
    const p = players.get(socket.id);
    if (!p || p.nick !== DEV_NICK || !d || typeof d !== 'object') return;
    if (Number.isFinite(d.level)) p.level = Math.min(MAX_LEVEL, Math.max(1, Math.floor(d.level)));
    if (Number.isFinite(d.exp)) p.exp = cleanNum(d.exp, EXP_MAX);
    if (Number.isFinite(d.add)) p.exp = cleanNum(p.exp + d.add, EXP_MAX);
    settleExp(p); refreshStats(p); sendExp(p); saveProfile(p);   // 가득 차면 레벨업 (레벨이 내려가 포인트가 모자라면 스탯은 초기화)
  });
  socket.on('dev:awaken', (d) => {   // 개발자: 지금 직업의 스킬 각성 / 해제
    const p = players.get(socket.id), IM = ITEMS_MOD;
    if (!p || p.dead || p.nick !== DEV_NICK || !IM || !IM.AWAKEN) return;
    const base = IM.JOB_FIRST_SKILL[p.job], up = IM.AWAKEN[base];
    if (!up) { sendToast(p, '검사·마법사·도적만 각성할 수 있어요 (궁수는 준비 중)'); return; }
    const on = !(d && d.off), from = on ? base : up, to = on ? up : base;
    if (p.learned.includes(to)) return;
    const i = p.learned.indexOf(from);
    if (i >= 0) p.learned[i] = to; else p.learned.push(to);
    p.slots = p.slots || { E: null, R: null, T: null };
    let put = false;
    for (const k of IM.SKILL_SLOT_KEYS) if (p.slots[k] === from) { p.slots[k] = to; put = true; }
    if (!put) { const k = IM.SKILL_SLOT_KEYS.find((x) => !p.slots[x]); if (k) p.slots[k] = to; }
    saveProfile(p); sendSkills(p);
    if (on) io.to(p.id).emit('awaken', { name: IM.SKILL_INFO[base].name });
  });
  socket.on('dev:book', () => {
    const p = players.get(socket.id);
    if (!p || p.nick !== DEV_NICK) return;
    if (addItem(p, 'book_slam')) { sendInv(p); sendToast(p, '스킬북: 내려찍기를 받았어요 (개발자 도구)'); }
    else sendToast(p, '인벤토리가 가득 찼어요');
  });

  // 개발자 도구: 아이템을 바로 받음 (드랍 확률을 기다리지 않고 장비·재료를 시험하려고)
  socket.on('dev:give', (d) => {
    const p = players.get(socket.id);
    if (!p || p.nick !== DEV_NICK || !ITEMS_MOD || !d || typeof d.id !== 'string' || !ITEMS_MOD.ITEMS[d.id]) return;
    const n = Math.max(1, Math.min(999, Math.floor(Number(d.n)) || 1));
    if (addItem(p, d.id, n)) { sendInv(p); io.to(p.id).emit('loot', { items: [{ id: d.id, n }] }); }
    else sendToast(p, '인벤토리가 가득 찼어요');
  });

  // 개발자 도구: 모기 물림 / 출혈을 바로 시험 (5초·5% 를 기다리지 않고)
  socket.on('dev:mosq', () => {
    const p = players.get(socket.id);
    if (!p || p.nick !== DEV_NICK || !MOSQ || p.dead) return;
    startBite(p, Date.now());
  });
  socket.on('dev:bleed', () => {
    const p = players.get(socket.id);
    if (!p || p.nick !== DEV_NICK) return;
    applyBleed(p);
  });

  socket.on('move', (m) => {
    const p = players.get(socket.id);
    if (!p || p.dead || p.grabbed || !m || ![m.x, m.y, m.z, m.ry].every(Number.isFinite)) return;   // 쓰러져 있거나 파리지옥에 붙잡혀 있으면 이동 무시
    const now = Date.now();
    if (p.spawned) {
      const dt = Math.max((now - p.t) / 1000, 0.016);
      const d = Math.hypot(m.x - p.x, m.z - p.z);
      // 서버 검증: 너무 빠르면 되돌림 (속도 배율 켜면 한도도 함께 증가)
      if (now >= (p.phUntil || 0) && d > MAX_SPEED * (1 + (p.moveSpd || 0)) * (p.fast ? FAST_MULT : 1) * dt + 1 + (now < (p.dashUntil || 0) ? 6 : 0) + (now < (p.rushUntil || 0) ? 12 : 0)) {   // 대쉬·돌진 직후 잠깐은 한도를 넉넉히
        socket.emit('correct', { x: p.x, y: p.y, z: p.z });
        return;
      }
    }
    Object.assign(p, { x: m.x, y: m.y, z: m.z, ry: m.ry, t: now, spawned: true });
  });

  // 포탈: 어느 포탈 가까이에서든 가고 싶은 곳(포탈 id)을 고르면 그곳 포탈 앞으로 이동
  socket.on('portal:go', (d) => {
    const p = players.get(socket.id);
    if (!p || p.dead || p.grabbed || !p.spawned || p.y < UNDER_Y || !d || typeof d.to !== 'string') return;
    const now = Date.now();
    if (now - (p.portalT || 0) < 1500) return;
    let cur = null, best = Infinity;
    for (const q of PORTALS) { const dd = Math.hypot(p.x - q.x, p.z - q.z); if (dd < best) { best = dd; cur = q; } }
    if (!cur || best > 14) { sendToast(p, '포탈 가까이에서 이용해 주세요'); return; }
    const dest = PORTALS.find((q) => q.id === d.to);
    if (!dest || dest.id === cur.id) return;
    p.portalT = now;
    Object.assign(p, { x: dest.arrive.x, y: dest.arrive.y, z: dest.arrive.z, t: now });
    socket.emit('portal:to', { id: dest.id, name: dest.name, x: dest.arrive.x, y: dest.arrive.y, z: dest.arrive.z, yaw: dest.arrive.yaw });
  });

  // 집 안 공간(땅 밑 방)으로 들어가거나 나올 때 위치를 한 번에 옮김. 속도 검증에 걸려 되돌려지지 않게 서버 위치도 같이 갱신
  socket.on('tp', (d) => {
    const p = players.get(socket.id);
    if (!p || p.dead || !d || ![d.x, d.y, d.z].every(Number.isFinite)) return;
    if (Math.abs(d.x) > 5000 || Math.abs(d.z) > 5000 || d.y < -5000 || d.y > 800) return;
    Object.assign(p, { x: d.x, y: d.y, z: d.z, t: Date.now() });
  });

  // 피라미드 횃불 막대기에 미라 머리 올리기 (12개가 다 차면 사막이 울리며 피라미드가 솟아요)
  socket.on('pyr:insert', (d) => {
    const p = players.get(socket.id);
    if (!p || p.dead || p.grabbed || !p.spawned || !p.inv || !pyrSite || !d || !Number.isInteger(d.i) || d.i < 0 || d.i >= pyr.slots.length) return;
    if (pyr.state !== 'idle') return;
    if (pyr.slots[d.i]) { sendToast(p, '이미 미라 머리가 올라가 있어요'); return; }
    const tp = pyrTorches[d.i];
    if (!tp || Math.hypot(p.x - tp.x, p.z - tp.z) > PYR_L.PYRAMID.TORCH_REACH + 4) return;
    const st = p.inv.find((i) => i.id === PYR_L.PYRAMID.HEAD_ITEM);
    if (!st || st.n < 1) { sendToast(p, '미라 머리가 없어요'); return; }
    st.n -= 1; if (st.n <= 0) p.inv.splice(p.inv.indexOf(st), 1);
    pyr.slots[d.i] = pubNick(p);
    saveProfile(p); sendInv(p);
    const n = pyr.slots.filter(Boolean).length;
    if (n >= pyr.slots.length) {
      pyr.state = 'rising'; pyr.riseAt = Date.now();
      pyr.temp = false; pyr.tempId = null; pyr.tempSeen = false;   // 누가 만들어도 영구
      pyrSave();
    }
    pyrBroadcast();
    io.emit('toast', { msg: pubNick(p) + ' 님이 미라 머리를 올렸습니다 (' + n + '/' + pyr.slots.length + ')' });
  });
  // 파라오: 관에서 가까운 곳(사정거리)에 처음 온 사람이 있으면 깨어나요 (모두에게 알림 → 가까운 사람은 컷씬)
  socket.on('pha:wake', () => {
    const p = players.get(socket.id);
    if (!p || p.dead || !pyrInt || pha.state !== 'sleep' || pyr.state !== 'risen' || !inPyrInterior(p)) return;
    const cf = pyrInt.coffin;
    if (Math.hypot(p.x - cf.x, p.z - cf.z) > PYR_L.PYRAMID.WAKE_DIST + 4) return;
    pha.state = 'awake'; pha.at = Date.now();
    if (phaSim) phaSim.start(pha.at);   // 컷씬(12.2초)이 끝나면 싸우기 시작
    pyrBroadcast();
    io.emit('pha', { state: 'awake', by: pubNick(p) });
  });
  // 개발자 도구: 미라 머리 12개 받기 / 피라미드 처음으로
  socket.on('dev:pyr', (d) => {
    const p = players.get(socket.id);
    if (!p || p.nick !== DEV_NICK || !pyrSite || !d) return;
    if (d.act === 'heads') { if (addItem(p, PYR_L.PYRAMID.HEAD_ITEM, 12)) { sendInv(p); io.to(p.id).emit('loot', { items: [{ id: PYR_L.PYRAMID.HEAD_ITEM, n: 12 }] }); } }
    else if (d.act === 'reset') pyrResetState();
    else if (d.act === 'open') { pyr.slots = Array(pyr.slots.length).fill('d'); pyr.state = 'rising'; pyr.riseAt = Date.now(); pyr.temp = false; pyr.tempId = null; pyr.tempSeen = false; pyrBroadcast(); }   // 머리 없이 바로 솟게 (컷씬 시험)
    else if (d.act === 'rewake') { pha.state = 'sleep'; pha.at = 0; if (phaSim) phaSim.reset(); if (tombSim) tombSim.clearTemp(Date.now()); pyrBroadcast(); }   // 파라오만 다시 관 속으로 (등장 컷씬 시험)
  });

  socket.on('doors?', () => {
    if (players.has(socket.id)) socket.emit('doors', [...openDoors]);
  });

  socket.on('door', (d) => {
    if (!players.has(socket.id) || !d || !Number.isInteger(d.i) || d.i < 0 || d.i >= MAX_DOORS) return;
    if (d.open) openDoors.add(d.i); else openDoors.delete(d.i);
    socket.broadcast.emit('door', { i: d.i, open: !!d.open });
  });

  // 나무검 장착/해제 (상태는 서버가 기억해서 나중에 들어온 사람도 같은 모습을 보게 함)
  socket.on('weapon', (d) => {
    const p = players.get(socket.id);
    if (!p || p.dead || !d) return;
    const now = Date.now();
    if (now - p.eqT < EQUIP_MIN_MS) return;
    p.eqT = now;
    p.eq = !!d.eq;
    if (!p.eq) p.atkT = 0;
  });

  // 평타 시작 알림: 장착 중이고 쿨다운이 지났을 때만 다른 사람에게 전달 (피해는 resolveAttack 에서 서버가 결정)
  socket.on('atk', (d) => {
    const p = players.get(socket.id);
    if (!p || !p.eq || p.dead) return;
    const now = Date.now();
    if (now - p.atkT < ATTACK_MIN_MS / (1 + (p.atkSpd || 0)) / weaponSpd(p)) return;   // AGI 공격 속도만큼 간격이 짧아져요
    p.atkT = now;
    const bow = p.gear && p.gear.weapon === 'wooden_bow';
    // 마법사: 마나가 있으면 평타 대신 마나 구체를 쏨 (없으면 보통 평타)
    const orb = !bow && p.job === 'mage' && Number.isFinite(p.mp) && p.mp >= MANA_ORB.COST;
    if (!bow && p.job === 'mage' && !orb) sendToast(p, '마나가 부족해요 (마나 구체: MP ' + MANA_ORB.COST + ')');
    if (orb) { p.mp -= MANA_ORB.COST; sendMp(p); p.magicUntil = now + (MANA_ORB.LAUNCH + MANA_ORB.RANGE / MANA_ORB.SPEED) * 1000 + 400; }   // 이 시간 안에 맞는 피해 = 마법 공격 (해골 지팡이 나약함 판정용)
    const dist = bow ? resolveArrow(p, now) : orb ? resolveArrow(p, now, MANA_ORB) : 0;   // 날아갈 거리 (가장 가까운 목표까지)
    socket.broadcast.emit('atk', { id: socket.id, s: d && d.s === 1 ? 1 : 0, b: bow ? 1 : 0, o: orb ? 1 : 0, d: Math.round(dist * 10) / 10, ry: p.ry });
    if (bow) socket.emit('ad', { d: Math.round(dist * 10) / 10 });
    else if (orb) socket.emit('orb', { d: Math.round(dist * 10) / 10 });
    else {
      const sp = weaponSpd(p);
      if (sp < 1) {   // 느린 무기(대검)는 휘두르는 모션도 느려서 실제로 맞는 순간도 그만큼 늦춰요
        const extra = Math.round((1 / sp - 1) * ATK_DELAY * 1000), id = socket.id;
        setTimeout(() => { const q = players.get(id); if (q && !q.dead) withSkillMult(q, false, () => resolveAttack(q, now + extra)); }, extra);
      } else withSkillMult(p, false, () => resolveAttack(p, now));
    }
  });

  // 스킬 사용. 배운 스킬을 E·R·T 칸 어디에든 장착해서 써요. 쿨타임은 서버가 다시 검사하고, 피해는 서버가 범위 안의 몬스터 전부에게 확정
  //  - 휩쓸기·강타·내려찍기: 활이 아닌 무기를 들고 있어야 해요 / 다중 발사: 활을 들고 있어야 해요 / 파이어볼: 마나를 써요 / 돌진: 자세를 잡는 동안 서 있고 그 뒤 앞으로 순간 이동
  //  - 지팡이 공격력 보너스는 마나를 쓰는 스킬(파이어볼)에만 붙어요 (withSkillMult)
  const SKILL_IDS = ['sweep', 'slam', 'radiance', 'smash', 'fireball', 'rush', 'multishot', 'desert_bless', 'final_slash', 'meteor', 'phantom', 'sand_vortex', 'sandstorm'];
  socket.on('skill', (d) => {
    const p = players.get(socket.id);
    if (!p || !d || !SKILL_IDS.includes(d.id)) return;
    const before = (p.skillCd || {})[d.id];
    p.skTag = d.id;
    try { runSkill(d); } finally { p.skTag = null; }
    if ((p.skillCd || {})[d.id] !== before) { const t = tallyOf(p); t.use[d.id] = (t.use[d.id] || 0) + 1; checkAwaken(p); sendTally(p); }
  });
  function runSkill(d) {
    const p = players.get(socket.id), IM = ITEMS_MOD;
    if (!p || p.dead || !SKILLS || !IM || !d || !SKILL_IDS.includes(d.id)) return;
    if (!p.eq && !['desert_bless', 'sand_vortex', 'sandstorm'].includes(d.id)) return;   // 무기를 들고 있어야 쓰는 스킬 (사막의 가호·모래 스킬은 맨손이어도 돼요)
    if (!p.learned.includes(d.id) || !Object.values(p.slots || {}).includes(d.id)) return;   // 배우고 칸에 장착한 스킬만
    if (!IM.skillAllowed(p.job, d.id)) { sendToast(p, skillDenyMsg(p.job, d.id)); return; }   // 직업에 맞지 않는 스킬
    if (d.id === 'desert_bless') {   // 사막의 가호: DURATION 초 동안 받는 피해 -30% · 주는 피해 +30% (마법사 빼고 모두, 무기·활 상관없음)
      const DB = IM.DESERT_BLESS;
      if (!DB) return;
      const nowB = Date.now();
      p.skillCd = p.skillCd || {};
      if (nowB < (p.skillCd.desert_bless || 0) - 300) return;   // 쿨타임 중 (네트워크 지연 0.3초는 봐줌)
      p.skillCd.desert_bless = nowB + DB.COOLDOWN * 1000;
      p.blessUntil = nowB + DB.DURATION * 1000;
      applyStats(p);   // 공격력 배율에 +30% 반영
      io.to(p.id).emit('status', { id: 'bless', ms: DB.DURATION * 1000 });   // 왼쪽 위에 버프 아이콘
      socket.emit('blessfx', { id: socket.id, ms: DB.DURATION * 1000 });
      socket.broadcast.emit('blessfx', { id: socket.id, ms: DB.DURATION * 1000 });   // 모두에게 모래 회오리 이펙트
      const pid = p.id;
      setTimeout(() => { const q = players.get(pid); if (q && !(q.blessUntil > Date.now())) { q.blessUntil = 0; applyStats(q); } }, DB.DURATION * 1000 + 80);   // 끝나면 공격력을 원래대로
      return;
    }
    if (d.id === 'sand_vortex' || d.id === 'sandstorm') {   // 모래 스킬: 정해진 간격마다 범위 안의 몬스터에게 피해 (무기·활 상관없음)
      const storm = d.id === 'sandstorm', C = storm ? IM.SANDSTORM : IM.SAND_VORTEX;
      const list = [sim, rabSim, sliSim, bossSim, tribeSim, golSim, gorillaSim, jackalSim, scorpionSim, mummySim, tombSim, rafflesiaSim, flytrapSim, phaSim, marlinSim, pvp].filter(Boolean);
      const t0 = Date.now();
      p.skillCd = p.skillCd || {};
      if (t0 < (p.skillCd[d.id] || 0) - 300) return;
      p.skillCd[d.id] = t0 + C.COOLDOWN * 1000;
      const hit = (q, cx, cz, delay) => { for (const sm of list) sm.playerSquare(q, Date.now(), { cx, cz, ry: 0, r: storm ? C.RADIUS : 0, half: C.RADIUS, dmg: ARROW_BASE * C.MUL, delay }); };
      const n = Math.round(C.SEC / C.TICK);
      if (storm) {   // 폭풍: 쓴 자리에 고정 · 안의 몬스터를 가운데로 빨아들이면서 계속 피해
        sandStorms.push({ x: p.x, z: p.z, until: t0 + C.SEC * 1000 });
        withSkillMult(p, false, () => { for (let k = 1; k <= n; k++) hit(p, p.x, p.z, k * C.TICK); });
      } else {   // 소용돌이: 쓴 사람을 따라다니며 도는 위치를 매번 다시 계산
        const pid = p.id, ry0 = p.ry;
        for (let k = 1; k <= n; k++) setTimeout(() => {
          const q = players.get(pid);
          if (!q || q.dead) return;
          withSkillMult(q, false, () => {
            for (let i = 0; i < C.COUNT; i++) {
              const a = ry0 + i * Math.PI * 2 / C.COUNT + C.TURN * k * C.TICK;
              hit(q, q.x + Math.sin(a) * C.ORBIT, q.z + Math.cos(a) * C.ORBIT, 0.01);
            }
          });
        }, k * C.TICK * 1000);
      }
      io.emit('sandfx', { id: p.id, skill: d.id, x: p.x, z: p.z, ry: p.ry });
      return;
    }
    const bow = p.gear && p.gear.weapon === 'wooden_bow';
    if (d.id === 'multishot' ? !bow : bow) return;   // 활로는 다중 발사만, 다중 발사는 활로만
    const sims = [sim, rabSim, sliSim, bossSim, tribeSim, golSim, gorillaSim, jackalSim, scorpionSim, mummySim, tombSim, rafflesiaSim, flytrapSim, phaSim, marlinSim, pvp].filter(Boolean);
    if (!sims.length) return;
    const now = Date.now();
    p.skillCd = p.skillCd || {};
    if (now < (p.skillCd[d.id] || 0) - 300) return;   // 쿨타임 중 (네트워크 지연 0.3초는 봐줌)
    const cdMs = ((IM.SKILL_INFO[d.id] && IM.SKILL_INFO[d.id].cd) || 0) * 1000;
    const rnd1 = (v) => Math.round(v * 10) / 10;
    if (d.id === 'phantom') {
      const PH = IM.PHANTOM;
      p.skillCd.phantom = now + PH.COOLDOWN * 1000;
      p.ph = { state: 'dash', until: now + PH.DASH_MAX * 1000, x: p.x, z: p.z };
      p.phUntil = now + (PH.DASH_MAX + 3) * 1000;
      p.invulUntil = now + PH.DASH_MAX * 1000 + 200;   // 팬텀 스트라이크: 질주할 때부터 무적 (몬스터에게 닿으면 마무리까지 이어져요)
      return;
    }
    if (d.id === 'final_slash' || d.id === 'meteor') {
      const met = d.id === 'meteor', C = met ? IM.METEOR : IM.FINAL_SLASH;
      p.skillCd[d.id] = now + C.COOLDOWN * 1000;
      if (met) p.magicUntil = now + C.DELAY * 1000 + 400;
      else p.invulUntil = Math.max(p.invulUntil || 0, now + 2000);   // 파이널 슬래쉬: 뛰어올라 내려찍고 착지할 때까지 무적
      const sq = { cx: p.x, cz: p.z, ry: 0, r: C.RADIUS, half: C.RADIUS, dmg: ARROW_BASE * C.MUL, delay: C.DELAY };
      withSkillMult(p, met, () => { for (const sm of sims) sm.playerSquare(p, now, sq); });
      socket.broadcast.emit('skillfx', { id: socket.id, skill: d.id, x: p.x, y: p.y, z: p.z, ry: p.ry });
      return;
    }
    if (d.id === 'sweep' || d.id === 'smash') {   // 부채꼴: 휩쓸기 = 수평으로 크게 / 강타 = 위에서 아래로
      p.skillCd[d.id] = now + cdMs;
      socket.broadcast.emit('skillfx', { id: socket.id, skill: d.id });
      withSkillMult(p, false, () => { for (const sm of sims) sm.playerSkill(p, d.id, now); });
      return;
    }
    if (d.id === 'radiance') {   // 광휘: RADIANCE.CHARGE 초 뒤 반지름 RANGE 안의 몬스터에게 마나(INT)×0.5 피해 + 실명(공격 못 하고 제자리에서 빙글빙글)
      if (!IM.RADIANCE) return;
      const RA = IM.RADIANCE;
      p.skillCd.radiance = now + cdMs;
      socket.broadcast.emit('skillfx', { id: socket.id, skill: 'radiance', x: p.x, y: p.y, z: p.z, ry: p.ry });
      const base = Math.max(1, (p.mpMax || 0) * RA.MP_MUL);   // 피해 = 내 최대 마나 × 0.5
      const sq = { cx: p.x, cz: p.z, ry: 0, half: RA.RANGE, dmg: base / (p.dmgMult || 1), delay: RA.CHARGE };   // 쓰는 사람 공격력 배율은 다시 나누어서 정확히 최대 마나×0.5 가 들어가요
      for (const sm of sims) sm.playerSquare(p, now, sq);
      const cx = p.x, cz = p.z;
      setTimeout(() => {
        const t2 = Date.now();
        for (const m of arrowTargets()) {
          if (!m || m.dead || m.mode === 3 || m === (bossSim && bossSim.boss) || m === (tribeSim && tribeSim.boss) || m === (phaSim && phaSim.boss)) continue;   // 보스는 실명 안 걸려요 (피해만)
          if (Math.hypot(m.x - cx, m.z - cz) <= RA.RANGE) m.blindUntil = t2 + RA.BLIND_SEC * 1000;
        }
      }, RA.CHARGE * 1000);
      return;
    }
    if (d.id === 'slam') {   // 내려찍기: 내 둘레 정사각형 범위(쓴 순간 위치·방향으로 고정)에 DELAY 뒤 피해
      const SL = IM.SLAM;
      p.skillCd.slam = now + cdMs;
      socket.broadcast.emit('skillfx', { id: socket.id, skill: 'slam', x: p.x, z: p.z, ry: p.ry });
      const sq = { cx: p.x, cz: p.z, ry: p.ry, half: SL.SIZE / 2, dmg: SL.DAMAGE, delay: SL.DELAY };
      withSkillMult(p, false, () => { for (const sm of sims) sm.playerSquare(p, now, sq); });
      return;
    }
    if (d.id === 'fireball') {   // 파이어볼: 마나 FIREBALL.MP 를 쓰고, CHARGE 초 뒤 불덩이가 나가서 가장 가까운 목표(몬스터)에 맞아요
      const FB = IM.FIREBALL;
      if (!Number.isFinite(p.mp) || p.mp < FB.MP) { sendToast(p, '마나가 부족해요 (파이어볼: MP ' + FB.MP + ')'); return; }
      p.mp -= FB.MP; sendMp(p);
      p.skillCd.fireball = now + cdMs;
      p.magicUntil = now + (FB.CHARGE + FB.RANGE / FB.SPEED) * 1000 + 400;   // 이 시간 안에 맞는 피해 = 마법 공격 (해골 지팡이 나약함 판정용)
      let dist = 0;
      withSkillMult(p, true, () => { dist = resolveArrow(p, now, { RANGE: FB.RANGE, HALF_W: FB.HALF_W, SPEED: FB.SPEED, BODY: FB.BODY, LAUNCH: FB.CHARGE }, { dmg: FB.DAMAGE }); });
      socket.emit('fbd', { d: rnd1(dist) });
      socket.broadcast.emit('skillfx', { id: socket.id, skill: 'fireball', x: p.x, y: p.y, z: p.z, ry: p.ry, d: rnd1(dist) });
      return;
    }
    if (d.id === 'rush') {   // 돌진: WINDUP 초 동안 자세를 잡고, 그 뒤 앞으로 DIST m. 지나간 길(직사각형)이 히트박스예요. 이동 자체는 클라이언트가 하고 서버는 위치 한도만 넉넉히 풀어 줘요
      const RU = IM.RUSH;
      p.skillCd.rush = now + cdMs;
      p.rushUntil = now + (RU.WINDUP + 0.9) * 1000;
      const sn = Math.sin(p.ry), cs = Math.cos(p.ry);
      const sq = { cx: p.x + sn * RU.DIST / 2, cz: p.z + cs * RU.DIST / 2, ry: p.ry, half: RU.HALF_W, halfL: RU.DIST / 2 + 0.8, dmg: RU.DAMAGE, delay: RU.WINDUP + 0.06 };
      socket.broadcast.emit('skillfx', { id: socket.id, skill: 'rush', x: p.x, y: p.y, z: p.z, ry: p.ry });
      withSkillMult(p, false, () => { for (const sm of sims) sm.playerSquare(p, now, sq); });
      return;
    }
    if (d.id === 'multishot') {   // 다중 발사: 화살 COUNT 발이 정면 + 양옆으로 벌어져 나가고, 화살마다 따로 판정·피해 DAMAGE
      const MS = IM.MULTISHOT, ds = [], mid = (MS.COUNT - 1) / 2;
      p.skillCd.multishot = now + cdMs;
      withSkillMult(p, false, () => {
        for (let i = 0; i < MS.COUNT; i++) {
          const off = (i - mid) * MS.SPREAD_DEG * Math.PI / 180;
          ds.push(rnd1(resolveArrow(p, now, { ...ARROW, LAUNCH: MS.LAUNCH }, { ry: p.ry + off, dmg: MS.DAMAGE })));
        }
      });
      socket.emit('msd', { d: ds });
      socket.broadcast.emit('skillfx', { id: socket.id, skill: 'multishot', x: p.x, y: p.y, z: p.z, ry: p.ry, d: ds });
    }
  }

  // 전직 퀘스트 받기: 레벨 JOB_LEVEL_REQ 이상. 지팡이·활이 필요한 퀘스트는 그 무기를 줘요
  socket.on('jq:accept', (d) => {
    const p = players.get(socket.id);
    if (!p || p.dead || !JOBS_MOD || !JOBS_MOD.JOB_QUESTS || !d || typeof d.job !== 'string') return;
    const q = JOBS_MOD.JOB_QUESTS[d.job], J = JOBS_MOD.JOBS[d.job], npc = JOBS_MOD.JOB_NPCS[d.job];
    if (!q || !J || !npc) return;
    const reply = (ok, msg) => io.to(p.id).emit('job:result', { ok, msg, job: p.job || null });
    if (Math.hypot(p.x - npc.x, p.z - npc.z) > JOBS_MOD.JOB_TALK_RANGE + 6) return reply(false, J.npc + '에게 가까이 가서 말을 걸어 주세요.');
    p.jq = p.jq || {};
    if (p.jq[d.job] && p.jq[d.job].st === 'done') return reply(false, '이미 완료한 퀘스트예요. 바로 전직할 수 있어요.');
    if (p.job === d.job) return reply(false, '이미 ' + J.name + '입니다.');
    if (p.jq[d.job] && p.jq[d.job].st === 'active') {   // 진행 중인데 퀘스트 무기를 잃어버렸으면 다시 줘요
      if (q.give && ITEMS_MOD && ITEMS_MOD.ITEMS[q.give] && !(p.inv.some((i) => i.id === q.give) || (p.gear && p.gear.weapon === q.give))) {
        if (!addItem(p, q.give, 1)) return reply(false, '인벤토리가 가득 차서 무기를 받을 수 없어요.');
        sendInv(p);
        return reply(true, ITEMS_MOD.ITEMS[q.give].name + '을(를) 다시 받았어요. 장비 탭에서 장착하세요!');
      }
      return reply(false, '이미 진행 중인 퀘스트예요.');
    }
    if (p.level < JOBS_MOD.JOB_LEVEL_REQ) return reply(false, '레벨 ' + JOBS_MOD.JOB_LEVEL_REQ + ' 이상부터 받을 수 있어요. (지금 Lv.' + p.level + ')');
    p.jq[d.job] = { st: 'active', n: 0 };
    let given = '';
    if (q.give && ITEMS_MOD && ITEMS_MOD.ITEMS[q.give]) {
      const has = p.inv.some((i) => i.id === q.give) || (p.gear && p.gear.weapon === q.give);
      if (!has) { if (addItem(p, q.give, 1)) given = ' ' + ITEMS_MOD.ITEMS[q.give].name + '을(를) 받았어요. 인벤토리에서 무기 칸에 장착하세요!'; else { delete p.jq[d.job]; return reply(false, '인벤토리가 가득 차서 무기를 받을 수 없어요.'); } }
      sendInv(p);
    }
    sendJq(p); saveProfile(p);
    reply(true, '[' + q.title + '] 퀘스트를 받았어요. ' + JOBS_MOD.jobQuestText(d.job) + '.' + given);
  });
  // 전직 퀘스트 완료: 진행 수를 채웠고 스탯 조건(마나·힘 30 등)을 만족해야 해요
  socket.on('jq:complete', (d) => {
    const p = players.get(socket.id);
    if (!p || p.dead || !JOBS_MOD || !JOBS_MOD.JOB_QUESTS || !d || typeof d.job !== 'string') return;
    const q = JOBS_MOD.JOB_QUESTS[d.job], J = JOBS_MOD.JOBS[d.job], npc = JOBS_MOD.JOB_NPCS[d.job];
    if (!q || !J || !npc) return;
    const reply = (ok, msg) => io.to(p.id).emit('job:result', { ok, msg, job: p.job || null });
    if (Math.hypot(p.x - npc.x, p.z - npc.z) > JOBS_MOD.JOB_TALK_RANGE + 6) return reply(false, J.npc + '에게 가까이 가서 말을 걸어 주세요.');
    const st = p.jq && p.jq[d.job];
    if (!st) return reply(false, '아직 퀘스트를 받지 않았어요.');
    if (st.st === 'done') return reply(false, '이미 완료한 퀘스트예요. 바로 전직할 수 있어요.');
    if (st.n < q.n) return reply(false, '아직 목표를 다 채우지 못했어요. (' + st.n + ' / ' + q.n + ')');
    if (q.stat && ((p.stats && p.stats[q.stat.k]) || 0) < q.stat.n) return reply(false, q.stat.name + ' 스탯을 ' + q.stat.n + '까지 찍어야 해요. (지금 ' + ((p.stats && p.stats[q.stat.k]) || 0) + ')');
    st.st = 'done';
    let got = '';
    if (q.reward && ITEMS_MOD && ITEMS_MOD.ITEMS[q.reward]) {   // 완료 보상: 영구 무기 (이미 가지고 있으면 그대로)
      const has = p.inv.some((i) => i.id === q.reward) || (p.gear && p.gear.weapon === q.reward);
      if (!has && addItem(p, q.reward, 1)) { sendInv(p); got = ' 보상으로 ' + ITEMS_MOD.ITEMS[q.reward].name + '을(를) 받았어요. (장비 탭)'; }
      else if (has) got = ' ' + ITEMS_MOD.ITEMS[q.reward].name + '은(는) 영구적으로 가지고 있어요.';
    }
    sendJq(p); saveProfile(p);
    reply(true, '퀘스트 완료! 이제 ' + J.name + '(으)로 전직할 수 있어요.' + got);
  });
  // 전직: 마을 전직 NPC 가까이에서 직업을 고르면 바뀌어요 (레벨 JOB_LEVEL_REQ 이상, 언제든 다른 직업으로 변경 가능)
  // 이미 그 직업인 사람이 NPC 에게 기본 스킬을 받으러 올 때 (스킬 시스템이 생기기 전에 전직한 사람용). 이미 배웠으면 안내만 해요
  socket.on('job:skill', (d) => {
    const p = players.get(socket.id);
    if (!p || p.dead || !JOBS_MOD || !ITEMS_MOD || !d || typeof d.job !== 'string') return;
    const J = JOBS_MOD.JOBS[d.job], npc = JOBS_MOD.JOB_NPCS[d.job];
    if (!J || !npc || p.job !== d.job) return;
    const reply = (ok, msg) => io.to(p.id).emit('job:result', { ok, msg, job: p.job || null });
    if (Math.hypot(p.x - npc.x, p.z - npc.z) > JOBS_MOD.JOB_TALK_RANGE + 6) return reply(false, J.npc + '에게 가까이 가서 말을 걸어 주세요.');
    const sk = ITEMS_MOD.JOB_FIRST_SKILL[d.job];
    if (!sk || !ITEMS_MOD.SKILL_INFO[sk]) return;
    if (p.learned.includes(sk) || p.learned.includes((ITEMS_MOD.AWAKEN || {})[sk])) return reply(false, '이미 「' + ITEMS_MOD.SKILL_INFO[sk].name + '」을(를) 배웠어요. 스킬 창에서 장착할 수 있어요.');
    p.learned.push(sk);
    p.slots = p.slots || { E: null, R: null, T: null };
    let putKey = null;
    if (!Object.values(p.slots).includes(sk)) { putKey = ITEMS_MOD.SKILL_SLOT_KEYS.find((k) => !p.slots[k]) || null; if (putKey) p.slots[putKey] = sk; }
    saveProfile(p); sendSkills(p);
    reply(true, (J.congrats || '') + '\n\n★ 스킬 「' + ITEMS_MOD.SKILL_INFO[sk].name + '」을(를) 배웠습니다!' + (putKey ? ' (' + putKey + ' 칸에 장착해 뒀어요)' : ' 스킬 창에서 원하는 칸에 장착하세요.'));
  });

  socket.on('job:change', (d) => {
    const p = players.get(socket.id);
    if (!p || p.dead || !JOBS_MOD || !d || typeof d.job !== 'string') return;
    const J = JOBS_MOD.JOBS[d.job], npc = JOBS_MOD.JOB_NPCS[d.job];
    if (!J || !npc) return;
    const reply = (ok, msg) => io.to(p.id).emit('job:result', { ok, msg, job: p.job || null });
    const dev = d.dev === true && p.nick === DEV_NICK;   // 개발자: 거리·레벨·퀘스트 없이 자유 전직
    if (!dev && Math.hypot(p.x - npc.x, p.z - npc.z) > JOBS_MOD.JOB_TALK_RANGE + 6) return reply(false, J.npc + '에게 가까이 가서 말을 걸어 주세요.');
    if (p.job === d.job) return reply(false, '이미 ' + J.name + '입니다.');
    if (!dev && p.level < JOBS_MOD.JOB_LEVEL_REQ) return reply(false, '레벨 ' + JOBS_MOD.JOB_LEVEL_REQ + ' 이상부터 전직할 수 있어요. (지금 Lv.' + p.level + ')');
    const jqs = p.jq && p.jq[d.job];
    if (!dev && !jqFree(p) && (!jqs || jqs.st !== 'done')) return reply(false, J.name + ' 전직 퀘스트를 먼저 완료해야 해요. (' + J.npc + '에게서 받을 수 있어요)');
    if (p.jq) delete p.jq[d.job];   // 전직하면 완료 기록은 사라져요 (다른 직업으로 바꿨다가 다시 오려면 퀘스트를 또 깨야 해요)
    sendJq(p);
    p.job = d.job;
    p.skillCd = p.skillCd || {};
    p.skillCd.job = 0;   // 새 직업 스킬은 바로 쓸 수 있게
    const wmsg = switchJobWeapons(p, d.job) + switchJobSkills(p, d.job);   // 다른 직업 무기는 사라지고, 대장간에서 만든 이 직업 무기는 돌려받아요
    // 직업 기본 스킬: 전직을 축하하며 NPC 가 줘요 (이미 있으면 그대로). 빈 칸이 있으면 거기에 바로 장착해 둬요
    let smsg = '';
    const firstSk = ITEMS_MOD && ITEMS_MOD.JOB_FIRST_SKILL && ITEMS_MOD.JOB_FIRST_SKILL[d.job];
    if (firstSk && ITEMS_MOD.SKILL_INFO[firstSk]) {
      if (!p.learned.includes(firstSk) && !p.learned.includes((ITEMS_MOD.AWAKEN || {})[firstSk])) p.learned.push(firstSk);
      p.slots = p.slots || { E: null, R: null, T: null };
      let putKey = null;
      if (p.learned.includes(firstSk) && !Object.values(p.slots).includes(firstSk)) { putKey = ITEMS_MOD.SKILL_SLOT_KEYS.find((k) => !p.slots[k]) || null; if (putKey) p.slots[putKey] = firstSk; }
      smsg = '\n\n★ 스킬 「' + ITEMS_MOD.SKILL_INFO[firstSk].name + '」을(를) 배웠습니다!' + (putKey ? ' (' + putKey + ' 칸에 장착해 뒀어요)' : ' 스킬 창에서 원하는 칸에 장착하세요.');
    }
    sendSkills(p);
    applyGear(p);   // 마법사는 공격력이 마나(INT) 기준이라 능력치를 다시 계산 (+ 저장·장비·인벤토리 갱신)
    saveProfile(p); sendJob(p);
    reply(true, (J.congrats || (J.name + '(으)로 전직했습니다!')) + smsg + (wmsg ? '\n' + wmsg.trim() : '') + (JOBS_MOD.JOB_SKILLS_ENABLED ? ' T 키로 \'' + J.skill.name + '\' 스킬을 쓸 수 있어요.' : ''));
  });
  // 직업 전용 스킬 (T 칸): 피해·범위·쿨타임은 서버가 jobs.mjs 값으로 확정
  socket.on('jobskill', (d) => {
    const p = players.get(socket.id);
    if (!p || p.dead || !JOBS_MOD || !p.job || !d || typeof d.id !== 'string') return;
    if (!JOBS_MOD.JOB_SKILLS_ENABLED) return;   // 직업 전용 스킬 끔 (jobs.mjs 의 JOB_SKILLS_ENABLED)
    const J = JOBS_MOD.JOBS[p.job] && JOBS_MOD.JOBS[p.job].skill;
    if (!J || J.id !== d.id) return;
    const sims = [sim, rabSim, sliSim, bossSim, tribeSim, golSim, gorillaSim, jackalSim, scorpionSim, mummySim, tombSim, rafflesiaSim, flytrapSim, phaSim, marlinSim, pvp].filter(Boolean);
    if (!sims.length) return;
    const now = Date.now();
    p.skillCd = p.skillCd || {};
    if (now < (p.skillCd.job || 0) - 300) return;   // 쿨타임 중 (네트워크 지연 0.3초는 봐줌)
    p.skillCd.job = now + J.cd * 1000;
    socket.broadcast.emit('jobfx', { id: socket.id, skill: J.id, x: p.x, y: p.y, z: p.z, ry: p.ry });
    if (J.kind === 'arc') {
      const hits = J.hits || 1, gap = (J.gap || 0.15) * 1000;
      for (let i = 0; i < hits; i++) for (const s of sims) s.playerSkill(p, J.id, now + i * gap);
    } else {   // 내 앞 ahead m 지점을 중심으로 한 정사각형, delay 초 뒤 피해
      const sq = { cx: p.x + Math.sin(p.ry) * J.ahead, cz: p.z + Math.cos(p.ry) * J.ahead, ry: p.ry, half: J.size / 2, dmg: J.dmg, delay: J.delay };
      for (const s of sims) s.playerSquare(p, now, sq);
    }
  });

  // 대쉬 (Q): 이동 자체는 클라이언트가 하고(5m), 서버는 쿨타임(1초)만 확인해서 다른 플레이어에게 이펙트를 알려줌
  socket.on('dash', (d) => {
    const p = players.get(socket.id);
    if (!p || p.dead || !d || !Number.isFinite(d.dx) || !Number.isFinite(d.dz)) return;
    const now = Date.now();
    if (now - (p.dashT || 0) < 800) return;   // 쿨타임 1초 (네트워크 지연 오차 허용)
    p.dashT = now;
    p.dashUntil = now + 500;
    const len = Math.hypot(d.dx, d.dz) || 1;
    socket.broadcast.emit('dashfx', { id: socket.id, dx: d.dx / len, dz: d.dz / len });
  });

  socket.on('fast', (v) => {
    const p = players.get(socket.id);
    if (p) p.fast = !!v;
  });

  // ----- 거래 -----
  socket.on('trade:request', (d) => {
    const p = players.get(socket.id);
    if (!p || !p.inv || !ITEMS_MOD || !d || typeof d.to !== 'string') return;
    const q = players.get(d.to);
    if (!q || q === p || !q.spawned || !q.inv) { sendToast(p, '거래할 수 없는 상대예요'); return; }
    if (tradeOf(p)) { sendToast(p, '이미 거래 중이에요'); return; }
    if (tradeOf(q)) { sendToast(p, pubNick(q) + '님은 지금 거래 중이에요'); return; }
    if (p.dead || q.dead) { sendToast(p, '지금은 거래할 수 없어요'); return; }
    const old = tradeReqs.get(q.id);
    if (old) { sendToast(p, old.from === p.id ? '이미 거래를 요청했어요' : pubNick(q) + '님은 다른 거래 요청에 응답 중이에요'); return; }
    for (const [target, r] of [...tradeReqs]) if (r.from === p.id) clearReq(target, false);   // 내가 보낸 이전 요청은 취소
    tradeReqs.set(q.id, { from: p.id, timer: setTimeout(() => clearReq(q.id, true), TRADE_REQ_MS) });
    io.to(q.id).emit('trade:incoming', { from: p.id, nick: pubNick(p), ms: TRADE_REQ_MS });
    sendToast(p, pubNick(q) + '님에게 거래를 요청했어요');
  });
  socket.on('trade:respond', (d) => {
    const p = players.get(socket.id), r = tradeReqs.get(socket.id);
    if (!p || !r || !d || r.from !== d.from) return;
    const f = players.get(r.from);
    clearReq(socket.id, false);
    if (!d.accept) { if (f) sendToast(f, pubNick(p) + '님이 거래를 거절했어요'); return; }
    if (!f || !f.inv || !p.inv || tradeOf(f) || tradeOf(p)) { sendToast(p, '거래를 시작할 수 없어요'); return; }
    const t = { id: ++tradeSeq, ids: [f.id, p.id], offer: { [f.id]: [], [p.id]: [] }, ok: { [f.id]: false, [p.id]: false }, timer: null, endAt: 0 };
    trades.set(t.id, t);
    f.tradeId = t.id; p.tradeId = t.id;
    io.to(f.id).emit('trade:open', { partner: { id: p.id, nick: pubNick(p), level: p.level } });
    io.to(p.id).emit('trade:open', { partner: { id: f.id, nick: pubNick(f), level: f.level } });
    sendTrade(t);
  });
  socket.on('trade:offer', (d) => {
    const p = players.get(socket.id), t = tradeOf(p);
    if (!t || !d) return;
    t.offer[p.id] = clampOffer(p, d.items);
    resetTradeOk(t);
    sendTrade(t);
  });
  socket.on('trade:accept', (d) => {
    const p = players.get(socket.id), t = tradeOf(p);
    if (!t) return;
    const want = !!(d && d.v);
    if (want && !t.ids.some((id) => t.offer[id].length)) { sendToast(p, '올린 아이템이 없어요'); return; }
    if (want && t.ok[p.id]) return;
    t.ok[p.id] = want;
    if (t.ids.every((id) => t.ok[id])) {
      t.endAt = Date.now() + TRADE_COUNTDOWN_MS;
      clearTimeout(t.timer);
      t.timer = setTimeout(() => finishTrade(t), TRADE_COUNTDOWN_MS);
    } else { clearTimeout(t.timer); t.timer = null; t.endAt = 0; }
    sendTrade(t);
  });
  socket.on('trade:cancel', () => {
    const p = players.get(socket.id), t = tradeOf(p);
    if (!t) return;
    closeTrade(t, false, (id) => (id === p.id ? '거래를 취소했어요' : pubNick(p) + '님이 거래를 취소했어요'));
  });

  socket.on('disconnect', () => { dropTradeFor(socket.id); const p = players.get(socket.id); if (p && p.inv) saveProfile(p); players.delete(socket.id); });
});

// 20Hz 고블린·토끼 시뮬레이션 + 주변 몬스터 목록 전송
let lastTick = Date.now();
setInterval(() => {
  const now = Date.now();
  const dt = (now - lastTick) / 1000;
  lastTick = now;
  regenPlayers(dt);
  mosquitoTick(dt, now);
  plantStatusTick(dt, now);   // 라플레시아 중독 피해
  craftTick(now);   // 무기 제작이 끝난 사람에게 알림
  if (sim) {
    try {
      sim.update(dt, now, players, {
        hurt: hurtFrom,
        hit: hitCb('goblin'),
        kill: (pid) => { io.to(pid).emit('kill', { msg: '고블린을 처치했습니다!' }); giveLoot(pid, 'goblin'); giveExp(pid, 'goblin'); }
      });
      for (const p of players.values()) {
        if (p.spawned && p.y >= UNDER_Y) io.to(p.id).emit('gob', sim.snapshot(p.x, p.z));
      }
    } catch (e) {
      console.error('고블린 업데이트 오류:', e);
    }
  }
  if (rabSim) {
    try {
      rabSim.update(dt, now, players, {
        hurt: hurtFrom,
        hit: hitCb('rabbit'),
        kill: (pid) => { io.to(pid).emit('kill', { msg: '토끼를 처치했습니다!' }); giveLoot(pid, 'rabbit'); giveExp(pid, 'rabbit'); }
      });
      for (const p of players.values()) {
        if (p.spawned && p.y >= UNDER_Y) io.to(p.id).emit('rab', rabSim.snapshot(p.x, p.z));
      }
    } catch (e) {
      console.error('토끼 업데이트 오류:', e);
    }
  }
  if (sliSim) {
    try {
      sliSim.update(dt, now, players, {
        hurt: hurtFrom,
        hit: hitCb('slime'),
        kill: (pid) => { io.to(pid).emit('kill', { msg: '슬라임을 처치했습니다!' }); giveLoot(pid, 'slime'); giveExp(pid, 'slime'); }
      });
      for (const p of players.values()) {
        if (p.spawned && p.y >= UNDER_Y) io.to(p.id).emit('sli', sliSim.snapshot(p.x, p.z));
      }
    } catch (e) {
      console.error('슬라임 업데이트 오류:', e);
    }
  }
  if (scorpionSim) {
    try {
      scorpionSim.update(dt, now, players, {
        hurt: hurtFrom,
        hit: hitCb('scorpion'),
        poison: (pid) => { const p = players.get(pid); if (p) applyPoison(p, { time: SCOR_CFG.POISON_TIME, tick: SCOR_CFG.POISON_TICK, dmg: SCOR_CFG.POISON_DAMAGE }); },   // 집게에 맞으면 30%: 10초 동안 1초에 12.5
        kill: (pid) => { io.to(pid).emit('kill', { msg: '전갈을 처치했습니다!' }); giveLoot(pid, 'scorpion'); giveExp(pid, 'scorpion'); }
      });
      for (const p of players.values()) {
        if (p.spawned && p.y >= UNDER_Y) io.to(p.id).emit('sco', scorpionSim.snapshot(p.x, p.z));
      }
    } catch (e) {
      console.error('전갈 업데이트 오류:', e);
    }
  }
  if (mummySim) {
    try {
      mummySim.update(dt, now, players, {
        hurt: hurtFrom,
        hit: hitCb('mummy'),
        kill: (pid) => { io.to(pid).emit('kill', { msg: '미라를 처치했습니다!' }); giveLoot(pid, 'mummy'); giveExp(pid, 'mummy'); }
      });
      for (const p of players.values()) {
        if (p.spawned && p.y >= UNDER_Y) io.to(p.id).emit('mum', mummySim.snapshot(p.x, p.z));
      }
    } catch (e) {
      console.error('미라 업데이트 오류:', e);
    }
  }
  if (tombSim) {
    try {
      tombSim.update(dt, now, players, {
        hurt: hurtFrom,
        hit: hitCb('mummy'),
        kill: (pid, g) => { if (g && g.temp) return; io.to(pid).emit('kill', { msg: '미라를 처치했습니다!' }); giveLoot(pid, 'mummy'); giveExp(pid, 'mummy'); }   // 파라오가 소환한 미라는 경험치·전리품 없음
      });
      for (const p of players.values()) {
        if (inPyrInterior(p)) io.to(p.id).emit('tomb', tombSim.snapshot(p.x, p.z));
      }
    } catch (e) {
      console.error('무덤 미라 업데이트 오류:', e);
    }
  }
  if (phaSim) {
    try {
      phaSim.update(dt, now, players, {
        hurt: hurtFrom,
        hit: hitCb('pharaoh'),
        fx: (f) => { for (const q of players.values()) if (inPyrInterior(q)) io.to(q.id).emit('phafx', f); },   // 미라 소환 자리 표시 등 한 번만 보여줄 연출
        summon: (pts, tid) => { if (tombSim && PHA_CFG) for (const q of pts) tombSim.spawnTemp(q.x, q.z, now, PHA_CFG.SUMMON.RISE, tid); },
        home: () => { if (tombSim) tombSim.clearTemp(now); },
        died: () => { if (tombSim) tombSim.clearTemp(now); },
        kill: (pid, b, hitters, dmgMap) => {
          // 파라오 체력의 7% 이상 깎은 사람만 보상(경험치·전리품)을 받아요. 전리품은 사람마다 따로 굴려요 (items.mjs LOOT.pharaoh)
          const need = phaSim.hpMax * BOSS_REWARD_FRAC;
          for (const hid of (hitters && hitters.length ? hitters : [pid])) {
            const hp = players.get(hid);
            if (!hp) continue;
            io.to(hid).emit('kill', { msg: '파라오를 처치했습니다!' });
            if (dmgMap && (dmgMap.get(hid) || 0) < need - 1e-9) continue;
            if (!canReward(hp.level, 'pharaoh')) { giveExp(hid, 'pharaoh'); continue; }   // 전리품은 없고 기본 경험치만
            giveLoot(hid, 'pharaoh');
            giveExp(hid, 'pharaoh');
          }
        },
      });
      // 파라오 체력바 오른쪽 아래: [[닉네임, 체력을 깎은 %], ...] (많이 깎은 순 최대 8명). 바뀔 때만 보내요
      const phRows = [...phaSim.boss.hitters.entries()]
        .map(([hid, d]) => { const q = players.get(hid); return q ? [pubNick(q), Math.round(d / phaSim.hpMax * 1000) / 10] : null; })
        .filter(Boolean).sort((a, b) => b[1] - a[1]).slice(0, 8);
      const phSig = JSON.stringify(phRows);
      for (const p of players.values()) {
        const inside = inPyrInterior(p);
        const snap = inside ? phaSim.snapshot(p.x, p.z) : [];
        if (snap.length || p.phaOn) io.to(p.id).emit('phab', snap);   // 멀어지거나 나가면 빈 목록을 한 번만 보내서 화면에서 지움
        if (inside && (snap.length || p.phaOn) && p.phaDmgSig !== phSig) { p.phaDmgSig = phSig; io.to(p.id).emit('phadmg', phRows); }
        p.phaOn = snap.length > 0;
      }
    } catch (e) {
      console.error('파라오 업데이트 오류:', e);
    }
  }
  if (marlinSim) {
    try {
      marlinSim.update(dt, now, players, {
        hurt: hurtFrom,
        hit: hitCb('marlin'),
        kill: (pid) => { io.to(pid).emit('kill', { msg: '청새치를 처치했습니다!' }); giveExp(pid, 'marlin'); }
      });
      for (const p of players.values()) if (p.spawned) io.to(p.id).emit('mar', marlinSim.snapshot(p.x, p.z));
    } catch (e) { console.error('청새치 업데이트 오류:', e); }
  }
  if (jackalSim) {
    try {
      jackalSim.update(dt, now, players, {
        hurt: hurtFrom,
        hit: hitCb('jackal'),
        kill: (pid) => { io.to(pid).emit('kill', { msg: '자칼을 처치했습니다!' }); giveLoot(pid, 'jackal'); giveExp(pid, 'jackal'); }
      });
      for (const p of players.values()) {
        if (p.spawned && p.y >= UNDER_Y) io.to(p.id).emit('jac', jackalSim.snapshot(p.x, p.z));
      }
    } catch (e) {
      console.error('자칼 업데이트 오류:', e);
    }
  }
  if (gorillaSim) {
    try {
      gorillaSim.update(dt, now, players, {
        hurt: hurtFrom,
        hit: hitCb('gorilla'),
        kill: (pid) => { io.to(pid).emit('kill', { msg: '고릴라를 처치했습니다!' }); giveLoot(pid, 'gorilla'); giveExp(pid, 'gorilla'); }
      });
      for (const p of players.values()) {
        if (p.spawned && p.y >= UNDER_Y) io.to(p.id).emit('gor', gorillaSim.snapshot(p.x, p.z));
      }
      if (now - lastGorZone >= 10000) {   // 지도에 칠할 고릴라 구역 모양 (고릴라 위치는 알려주지 않아요). 10초마다 모두에게
        lastGorZone = now;
        io.emit('gorzone', gorillaSim.zone);
      }
    } catch (e) {
      console.error('고릴라 업데이트 오류:', e);
    }
  }
  if (rafflesiaSim) {
    try {
      rafflesiaSim.update(dt, now, players, {
        hit: hitCb('rafflesia'),
        poison: (pid) => { const p = players.get(pid); if (p) { applyPoison(p); applyDizzy(p); } },   // 꽃가루를 맞은 사람: 중독 + 멀미
        kill: (pid) => { io.to(pid).emit('kill', { msg: '라플레시아를 처치했습니다!' }); giveLoot(pid, 'rafflesia'); giveExp(pid, 'rafflesia'); }   // 드랍템은 나중에 (items.mjs LOOT 에 rafflesia 를 넣으면 돼요)
      });
      for (const p of players.values()) {
        if (p.spawned && p.y >= UNDER_Y) io.to(p.id).emit('raf', rafflesiaSim.snapshot(p.x, p.z));
      }
    } catch (e) {
      console.error('라플레시아 업데이트 오류:', e);
    }
  }
  if (flytrapSim) {
    try {
      flytrapSim.update(dt, now, players, {
        hurt: (pid, dmg) => hurtPlayer(pid, dmg),   // 물어뜯기
        hit: hitCb('flytrap'),
        grab: (pid, g, info) => {   // 입에 물림: 움직일 수 없고, 화면은 입에 매달려 흔들려요 (이동 입력은 서버가 무시)
          const p = players.get(pid);
          if (!p) return;
          p.grabbed = true;
          io.to(pid).emit('grab', { on: 1, px: g.x, pz: g.z, ang: g.grabAng });   // 파리지옥 중심 위치와 사람 쪽 방향 (붙잡힌 화면 연출에 써요)
        },
        slam: (pid, dmg) => hurtPlayer(pid, dmg),   // 땅에 박힐 때마다 (평타의 0.7%)
        release: (pid, g, x, z) => {   // 뱉어냄: 입 자리에 내려놓음
          const p = players.get(pid);
          if (!p || !p.grabbed) return;
          p.grabbed = false;
          p.x = x; p.z = z;
          io.to(pid).emit('grab', { on: 0 });
          if (!p.dead) io.to(pid).emit('correct', { x, z });
        },
        kill: (pid) => { io.to(pid).emit('kill', { msg: '파리지옥을 처치했습니다!' }); giveLoot(pid, 'flytrap'); giveExp(pid, 'flytrap'); }   // 드랍템은 나중에
      });
      for (const p of players.values()) {
        if (p.spawned && p.y >= UNDER_Y) io.to(p.id).emit('fly', flytrapSim.snapshot(p.x, p.z));
      }
    } catch (e) {
      console.error('파리지옥 업데이트 오류:', e);
    }
  }
  if (bossSim) {
    try {
      bossSim.update(dt, now, players, {
        hurt: hurtFrom,
        hit: hitCb('boss'),
        kill: (pid, b, hitters, dmgMap) => {
          // 보스 체력의 7% 이상 깎은 사람만 보상(마정석·경험치·스킬북)을 받아요. 스킬북 확률(items.mjs BOSS_BOOK_CHANCE)은 사람마다 따로 굴려요
          const need = bossSim.hpMax * BOSS_REWARD_FRAC;
          for (const hid of (hitters && hitters.length ? hitters : [pid])) {
            const hp = players.get(hid);
            if (!hp) continue;
            io.to(hid).emit('kill', { msg: '오크 대전사를 처치했습니다!' });
            if (dmgMap && (dmgMap.get(hid) || 0) < need - 1e-9) continue;   // 7% 미만이면 보상 없음
            if (!canReward(hp.level, 'boss')) { giveExp(hid, 'boss'); continue; }   // 전리품(스킬북 포함)은 없고 기본 경험치만
            giveLoot(hid, 'boss');   // 하급 마정석 10~15개 (피해를 준 사람마다)
            giveExp(hid, 'boss');    // 경험치도 피해를 준 사람마다
            if (ITEMS_MOD && Math.random() < (Number(process.env.BOSS_BOOK_CHANCE) || ITEMS_MOD.BOSS_BOOK_CHANCE) * (hp.dropMul || 1)) {   // 환경변수 BOSS_BOOK_CHANCE 로 확률을 바꿔 시험할 수 있어요 (예: 1 = 100%)
              if (addItem(hp, 'book_slam')) { sendInv(hp); io.to(hid).emit('loot', { items: [{ id: 'book_slam', n: 1 }] }); }
              else sendToast(hp, '인벤토리가 가득 차서 스킬북을 얻지 못했어요');
            }
          }
        }
      });
      // 보스 체력바 오른쪽 아래에 띄울 '누가 보스 체력을 몇 % 깎았나' (많이 깎은 순 최대 8명). 바뀔 때만 보내요
      const dmgRows = [...bossSim.boss.hitters.entries()]
        .map(([hid, d]) => { const q = players.get(hid); return q ? [pubNick(q), Math.round(d / bossSim.hpMax * 1000) / 10] : null; })
        .filter(Boolean).sort((a, b) => b[1] - a[1]).slice(0, 8);
      const dmgSig = JSON.stringify(dmgRows);
      for (const p of players.values()) {
        if (!p.spawned || p.y < UNDER_Y) continue;
        const snap = bossSim.snapshot(p.x, p.z);
        if (snap.length || p.bossOn) io.to(p.id).emit('boss', snap);   // 멀어지면 빈 목록을 한 번만 보내서 화면에서 지움
        if ((snap.length || p.bossOn) && p.bossDmgSig !== dmgSig) { p.bossDmgSig = dmgSig; io.to(p.id).emit('bossdmg', dmgRows); }
        p.bossOn = snap.length > 0;
      }
    } catch (e) {
      console.error('보스 업데이트 오류:', e);
    }
  }
  if (tribeSim) {
    try {
      tribeSim.update(dt, now, players, {
        hurt: hurtFrom,
        hit: hitCb('goblin'),
        blind: (pid, sec) => { const q = players.get(pid); if (q) applyBlind(q, sec); },
        setHp1: setHpTo1,
        fx: (f) => {   // 부족지 근처(VIEW_DIST) 플레이어에게만 이펙트 전달
          for (const q of players.values()) {
            if (!q.spawned || q.y < UNDER_Y) continue;
            if (Math.hypot(q.x - tribeSim.camp.x, q.z - tribeSim.camp.z) <= TRIBE_CFG.VIEW_DIST) io.to(q.id).emit('tribefx', f);
          }
        },
        kill: (pid, kind, hitters, dmgMap) => {
          if (kind === 'minion') { io.to(pid).emit('kill', { msg: TRIBE_CFG.MINION_NAME + '을(를) 처치했습니다!' }); giveExp(pid, 'tribem'); return; }
          const need = tribeSim.hpMax * BOSS_REWARD_FRAC;   // 보스 체력의 7% 이상 깎은 사람만 보상 (마정석·경험치)
          for (const hid of (hitters && hitters.length ? hitters : [pid])) {
            const hp = players.get(hid);
            if (!hp) continue;
            io.to(hid).emit('kill', { msg: TRIBE_CFG.NAME + '을(를) 처치했습니다!' });
            if (dmgMap && (dmgMap.get(hid) || 0) < need - 1e-9) continue;
            if (!canReward(hp.level, 'tribe')) { giveExp(hid, 'tribe'); continue; }   // 전리품은 없고 기본 경험치만
            giveLoot(hid, 'tribe');   // 해골 지팡이 3% · 광휘 스킬북 2% · 족장 가면 (items.mjs LOOT.tribe)
            giveExp(hid, 'tribe');
          }
        }
      });
      const tDmgRows = tribeSim.damageRows((hid) => { const q = players.get(hid); return q ? pubNick(q) : null; });   // 보스 체력바 오른쪽 아래 '누가 몇 % 깎았나'
      const tDmgSig = JSON.stringify(tDmgRows);
      for (const p of players.values()) {
        if (!p.spawned || p.y < UNDER_Y) continue;
        const snap = tribeSim.snapshot(p.x, p.z, p.id);
        if (snap || p.tribeOn) io.to(p.id).emit('tribe', snap);   // 멀어지면 null 을 한 번만 보내서 화면에서 지움
        if (snap && snap.i && p.tribeDmgSig !== tDmgSig) { p.tribeDmgSig = tDmgSig; io.to(p.id).emit('tribedmg', { rows: tDmgRows, me: pubNick(p) }); }
        if (!snap || !snap.i) p.tribeDmgSig = null;   // 참여자가 아니면 목록을 보내지 않고, 다시 참여하면 새로 보내요
        p.tribeOn = !!snap;
      }
    } catch (e) {
      console.error('정글 부족지 업데이트 오류:', e);
    }
  }
  if (golSim) {
    try {
      golSim.update(dt, now, players, {
        hurt: hurtFrom,
        hit: hitCb('golem'),
        kill: (pid) => { io.to(pid).emit('kill', { msg: '골렘을 처치했습니다!' }); giveLoot(pid, 'golem'); giveExp(pid, 'golem'); }
      });
      for (const p of players.values()) {
        if (p.spawned && p.y < UNDER_Y) io.to(p.id).emit('gol', golSim.snapshot(p.x, p.z));   // 동굴 안에 있는 사람에게만
      }
    } catch (e) {
      console.error('골렘 업데이트 오류:', e);
    }
  }
}, 50);

// 15Hz 상태 전송 (나중에 주변 플레이어만 보내도록 변경 예정)
setInterval(() => {
  const list = [];
  for (const p of players.values()) {
    // 마지막 값 = 입은 옷 (1 = 갑옷, 2 = 바지, 3 = 둘 다) → 다른 플레이어 화면에도 입은 모습이 보임
    if (p.spawned) list.push([p.id, pubNick(p), p.x, p.y, p.z, p.ry, p.eq ? 1 : 0, p.level, (p.gear && p.gear.armor ? 1 : 0) | (p.gear && p.gear.pants ? 2 : 0) | ((p.gear && p.gear.weapon && ITEMS_MOD && ITEMS_MOD.WEAPON_IDS ? ITEMS_MOD.WEAPON_IDS.indexOf(p.gear.weapon) + 1 : 0) << 2) | (p.gear && p.gear.head === 'tribe_mask' ? 4096 : 0) | (p.gear && p.gear.head === 'pharaoh_mask' ? 8192 : 0) | (p.job === 'rogue' ? 16384 : 0) | (p.red ? 32768 : 0), p.dead ? 1 : 0]);   // 마지막 값 = 쓰러져 있는지 (다른 플레이어 화면에도 쓰러진 모습이 보임)
  }
  io.emit('state', list);
}, 1000 / 15);

// 몬스터 상태이상 표시: 나약함(검은 기운) · 실명(눈을 가린 노란 빛). 걸려 있는 동안 0.2초마다 위치를 보내요: w/b = [[x, z, 몸집, 남은 초], ...]
let mobFxOn = false;
setInterval(() => {
  const now = Date.now(), w = [], b = [];
  const big = (m) => marlinSim && marlinSim.marlins.includes(m) ? 2 : (phaSim && m === phaSim.boss ? 3.6 : tribeSim && m === tribeSim.boss ? 3.4 : bossSim && m === bossSim.boss ? 2.8 : golSim && golSim.golems.includes(m) ? 1.9 : gorillaSim && gorillaSim.gorillas.includes(m) ? 1.6 : jackalSim && jackalSim.jackals.includes(m) ? 1.5 : scorpionSim && scorpionSim.scorpions.includes(m) ? 1.7 : mummySim && mummySim.mummies.includes(m) || (tombSim && tombSim.mummies.includes(m)) ? 1.5 : tribeSim && tribeSim.minions.includes(m) ? 1.15 : rabSim && rabSim.rabbits.includes(m) ? 0.6 : sliSim && sliSim.slimes.includes(m) ? 0.75 : 1);
  for (const m of arrowTargets()) {
    if (!m || m.dead || m.mode === 3 || !Number.isFinite(m.x)) continue;
    if (m.weakUntil > now) w.push([Math.round(m.x * 10) / 10, Math.round(m.z * 10) / 10, big(m), Math.round((m.weakUntil - now) / 100) / 10]);
    if (m.blindUntil > now) b.push([Math.round(m.x * 10) / 10, Math.round(m.z * 10) / 10, big(m), Math.round((m.blindUntil - now) / 100) / 10]);
  }
  if (w.length || b.length || mobFxOn) { mobFxOn = w.length > 0 || b.length > 0; io.emit('mfx', { w, b }); }
}, 200);

// 진행 상황 자동 저장 (30초마다) + 서버가 꺼질 때(업데이트 배포 포함) 마지막으로 한 번 더 저장
setInterval(() => { for (const p of players.values()) saveProfile(p); }, 30000);
function shutdown() {
  for (const p of players.values()) saveProfile(p);
  acc.flushNow();
  const t = setTimeout(() => process.exit(0), 10000);   // GitHub 백업이 오래 걸려도 10초 안에는 끝내요
  acc.backupNow().catch(() => {}).finally(() => { clearTimeout(t); process.exit(0); });
}
process.on('SIGTERM', shutdown);
process.on('SIGINT', shutdown);

const PORT = process.env.PORT || 3000;
acc.ready.then(() => server.listen(PORT, () => console.log('listening on ' + PORT)));   // GitHub 복구가 끝난 뒤 서버를 열어요
