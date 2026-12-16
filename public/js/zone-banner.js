// 지형에 들어갈 때마다 화면 위쪽에 지형 이름이 떨어져서 튕기고, 잠시 뒤 그라데이션으로 사라지는 알림
// 사용: const zb = createZoneBanner(T.biome);  매 프레임 zb.update(x, z, 동굴안인지, 방안인지)
// 몬스터가 사는 지역(정글 3구역·부족지·오크 대전사의 터·자칼 사냥터 포함)은 이름·설명 아래에 '권장 사냥 레벨'도 같이 떠요 (아래 ZONES 의 lv: [최소, 최대] 만 고치면 돼요).
// 평원은 3등분(plain-zones.mjs)되어 있어서, 시작마을 근처는 '평원', 그 바깥은 토끼 평원 / 고블린 서식지 / 슬라임 고원 알림이 떠요.

import { VILLAGE } from './terrain.js';
import { plainZoneAt } from './plain-zones.mjs';

const ZONES = {
  village: { title: '프론트 마을', sub: '모든것이 시작되는 마을입니다.',
             grad: ['#fff3c4', '#ffc65a', '#ff9a3c'], glow: '255,170,70', edge: '#4a2208' },
  forest:  { title: '정글', sub: '빽빽한 나무와 짙은 수풀이 시야를 가립니다.', lv: [35, 42],   // 모기 · 정글 가장자리 (구역이 따로 없는 정글)
             grad: ['#e4ffb8', '#7fe06a', '#2fa84a'], glow: '90,220,110', edge: '#0b3a1a' },
  gorilla: { title: '고릴라 서식지', sub: '가슴을 두드리는 거대한 고릴라들의 영역입니다.', lv: [35, 39],   // 고릴라 Lv.35
             grad: ['#f3ffd0', '#8bd45a', '#3b8a2e'], glow: '110,210,80', edge: '#10300c' },
  rafflesia: { title: '라플레시아 군락', sub: '독 꽃가루가 자욱한 식인 꽃밭입니다.', lv: [42, 46],   // 라플레시아 Lv.42
             grad: ['#ffe0ec', '#ff7aa8', '#c2185b'], glow: '255,110,160', edge: '#4a0820' },
  flytrap: { title: '파리지옥 늪', sub: '거대한 파리지옥이 입을 벌리고 기다립니다.', lv: [42, 46],   // 파리지옥 Lv.42
             grad: ['#f6ffb0', '#c6e63a', '#5f9a10'], glow: '190,235,60', edge: '#233a05' },
  tribe:   { title: '우르카툼바 부족지', sub: '태양을 섬기는 부족이 족장과 함께 살아갑니다.', lv: [42, 50],   // 부족 전사 Lv.42 ~ 족장 Lv.50
             grad: ['#fff0b0', '#ffb43a', '#c2561a'], glow: '255,170,60', edge: '#4a1c06' },
  orc:     { title: '오크 대전사의 터', sub: '검게 다져진 흙 위에서 대전사가 기다립니다.', lv: [27, 31],   // 오크 대전사 Lv.27
             grad: ['#e8e0d0', '#9a8466', '#4a3a2a'], glow: '170,130,80', edge: '#140c06' },
  jackal:  { title: '자칼 사냥터', sub: '황금 목걸이를 건 사나운 자칼들이 무리지어 배회합니다.', lv: [58, 62],   // 자칼 Lv.58
             grad: ['#fff4c0', '#ffd24a', '#d9741a'], glow: '255,200,70', edge: '#5a2a06' },
  scorpion: { title: '전갈 둥지', sub: '거대한 전갈이 모래 속에서 집게를 치켜들고 있습니다.', lv: [70, 74],   // 전갈 Lv.70
             grad: ['#ffe9c0', '#e0a050', '#8a4a1c'], glow: '230,160,70', edge: '#3a1c08' },
  mummy:   { title: '미라의 모래 무덤', sub: '붕대를 휘감은 미라들이 모래 속을 헤맵니다.', lv: [80, 84],   // 미라 Lv.80
             grad: ['#fff6d0', '#e9c15a', '#a8741c'], glow: '240,190,80', edge: '#4a3008' },
  desert:  { title: '광활한 사막', sub: '뜨거운 태양과 거센 모래바람이 몰아칩니다.',
             grad: ['#fff0b0', '#ffc94a', '#e8892a'], glow: '255,190,70', edge: '#5a2e0a' },
  plain:   { title: '평원', sub: '푸른 초원이 펼쳐집니다.',
             grad: ['#f2ffc0', '#a8ec6a', '#5cc24a'], glow: '150,240,110', edge: '#17401a' },
  rabbit:  { title: '토끼 평원', sub: '토끼가 사는 평화로운 평원 입니다.', lv: [1, 5],      // 토끼 Lv.1
             grad: ['#ffffff', '#ffd6e6', '#ff9fc4'], glow: '255,170,205', edge: '#5a1a38' },
  goblin:  { title: '고블린 서식지', sub: '영악한 고블린이 모여사는 곳입니다.', lv: [3, 7],  // 고블린 Lv.3
             grad: ['#a8d890', '#2e8b3e', '#0f5a28'], glow: '40,150,70', edge: '#04200c' },
  slime:   { title: '슬라임 고원', sub: '산성 슬라임이 즐비합니다', lv: [7, 11],       // 슬라임 Lv.7
             grad: ['#f6ffa8', '#b6f21e', '#4fbf12'], glow: '175,240,40', edge: '#243d05' },
  volcano: { title: '불타는 화산지대', sub: '끓어오르는 용암과 뜨거운 열기가 가득합니다.',
             grad: ['#fff2a8', '#ff9a2e', '#ff3b1f'], glow: '255,90,40', edge: '#4a0e08' },
  snow:    { title: '설원', sub: '매우 춥습니다!',
             grad: ['#ffffff', '#bfe8ff', '#6fbfff'], glow: '140,210,255', edge: '#0f2f55' },
  icelake: { title: '얼음 호수', sub: '꽁꽁 얼어붙은 호수 위를 지나갑니다.',
             grad: ['#f4ffff', '#8ff3ff', '#3aa6ff'], glow: '110,225,255', edge: '#0a2a55' },
  sea:     { title: '바다', sub: '푸른빛 드넓은 바다가 펼쳐집니다.',
             grad: ['#d8fbff', '#4fd0ff', '#1c6fe0'], glow: '60,170,255', edge: '#06224a' },
  pyramid: { title: '파라오의 피라미드', sub: '고대 왕의 무덤, 미로 속에 미라가 도사리고 한가운데 파라오가 잠들어 있습니다.', lv: [80, 84],   // 미라 Lv.80
             grad: ['#fff1b8', '#f0c04a', '#9a6a14'], glow: '240,190,70', edge: '#3a2406' },
  cave:    { title: '수정동굴', sub: '반짝이는 수정으로 형성된 동굴입니다.', lv: [15, 19],  // 골렘 Lv.15
             grad: ['#f3e2ff', '#c79bff', '#6fd8ff'], glow: '170,130,255', edge: '#25104a' },
};

const SETTLE_MS = 700;      // 새 지형에 이 시간 이상 머물러야 알림 (경계에서 왔다갔다 해도 깜빡이지 않게)
const HOLD_MS = 3000;       // 다 떨어진 뒤 글씨가 머무는 시간
const FADE_MS = 1400;       // 그라데이션으로 사라지는 시간
const COOLDOWN_MS = 15000;  // 같은 지형 알림이 연달아 뜨지 않게

export function createZoneBanner(biomeAt, onZone) {
  const css = document.createElement('style');
  css.textContent = `
.zb{position:fixed;left:0;right:0;top:max(92px,13vh);z-index:8;display:none;flex-direction:column;align-items:center;pointer-events:none;user-select:none;-webkit-user-select:none;font-family:'Galmuri11','Galmuri9','Malgun Gothic',sans-serif;font-weight:900;text-align:center;padding:0 12px}
.zb.on{display:flex}
.zb-t{display:flex;justify-content:center;white-space:pre;font-size:clamp(34px,7.2vw,68px);line-height:1.15;filter:drop-shadow(0 0 14px rgba(var(--g),.75)) drop-shadow(0 4px 0 rgba(0,0,0,.45))}
.zb-c{position:relative;display:inline-block;opacity:0;transform:translateY(-230px);animation:zbDrop .95s both}
.zb-c::before{content:attr(data-c);position:absolute;left:0;top:0;z-index:0;color:var(--e);-webkit-text-stroke:.2em var(--e)}
.zb-c i{position:relative;z-index:1;font-style:normal;color:transparent;background:linear-gradient(180deg,var(--c0) 0%,var(--c1) 52%,var(--c2) 100%);-webkit-background-clip:text;background-clip:text;-webkit-text-stroke:.03em rgba(255,255,255,.35)}
.zb-s{margin-top:8px;font-size:clamp(14px,2.7vw,25px);line-height:1.3;color:#fff;opacity:0;transform:translateY(-120px);animation:zbDropS .8s both;text-shadow:-2px 0 var(--e),2px 0 var(--e),0 -2px var(--e),0 2px var(--e),-1px -1px var(--e),1px 1px var(--e),-1px 1px var(--e),1px -1px var(--e),0 0 12px rgba(var(--g),.9)}
.zb-l{margin-top:10px;padding:3px 16px 4px;border-radius:999px;background:rgba(0,0,0,.42);font-size:clamp(13px,2.4vw,21px);line-height:1.3;color:#ffe38a;opacity:0;transform:translateY(-120px);animation:zbDropS .8s both;text-shadow:-2px 0 var(--e),2px 0 var(--e),0 -2px var(--e),0 2px var(--e),0 0 10px rgba(var(--g),.8)}
@keyframes zbDrop{
  0%{opacity:0;transform:translateY(-230px) scale(1,1);animation-timing-function:cubic-bezier(.55,0,1,.6)}
  8%{opacity:1}
  40%{opacity:1;transform:translateY(0) scale(1.14,.8);animation-timing-function:cubic-bezier(.2,.7,.4,1)}
  56%{transform:translateY(-34px) scale(.96,1.06);animation-timing-function:cubic-bezier(.55,0,1,.6)}
  70%{transform:translateY(0) scale(1.07,.92);animation-timing-function:cubic-bezier(.2,.7,.4,1)}
  82%{transform:translateY(-10px) scale(1,1.02);animation-timing-function:cubic-bezier(.55,0,1,.6)}
  92%{transform:translateY(0) scale(1.02,.98)}
  100%{opacity:1;transform:translateY(0) scale(1,1)}
}
@keyframes zbDropS{
  0%{opacity:0;transform:translateY(-120px);animation-timing-function:cubic-bezier(.55,0,1,.6)}
  10%{opacity:1}
  50%{opacity:1;transform:translateY(0);animation-timing-function:cubic-bezier(.2,.7,.4,1)}
  72%{transform:translateY(-14px);animation-timing-function:cubic-bezier(.55,0,1,.6)}
  100%{opacity:1;transform:translateY(0)}
}
.zb.out{-webkit-mask-image:linear-gradient(90deg,transparent 0%,transparent 35%,#000 65%,#000 100%);mask-image:linear-gradient(90deg,transparent 0%,transparent 35%,#000 65%,#000 100%);-webkit-mask-size:300% 100%;mask-size:300% 100%;-webkit-mask-repeat:no-repeat;mask-repeat:no-repeat;animation:zbOut ${FADE_MS}ms ease-in forwards}
@keyframes zbOut{
  0%{-webkit-mask-position:100% 0;mask-position:100% 0;opacity:1;transform:translateY(0)}
  100%{-webkit-mask-position:0% 0;mask-position:0% 0;opacity:0;transform:translateY(-14px)}
}`;
  document.head.appendChild(css);

  const el = document.createElement('div');
  el.className = 'zb';
  document.body.appendChild(el);

  let shown = null;                 // 지금 화면에 띄운(또는 마지막으로 띄운) 지형
  let cand = null, candT = 0;       // 후보 지형과 머문 시간
  let tHold = 0, tHide = 0;
  const lastShow = {};

  function hide() { clearTimeout(tHold); clearTimeout(tHide); el.className = 'zb'; el.textContent = ''; }

  function show(id) {
    const z = ZONES[id];
    if (!z) return;
    hide();
    void el.offsetWidth;            // 애니메이션 다시 시작
    el.style.setProperty('--c0', z.grad[0]); el.style.setProperty('--c1', z.grad[1]); el.style.setProperty('--c2', z.grad[2]);
    el.style.setProperty('--g', z.glow); el.style.setProperty('--e', z.edge);

    const t = document.createElement('div');
    t.className = 'zb-t';
    [...z.title].forEach((ch, i) => {
      const c = document.createElement('span');
      c.className = 'zb-c'; c.dataset.c = ch; c.style.animationDelay = (i * 0.07) + 's';
      const f = document.createElement('i'); f.textContent = ch;
      c.appendChild(f);
      t.appendChild(c);
    });
    const s = document.createElement('div');
    s.className = 'zb-s'; s.textContent = z.sub;
    s.style.animationDelay = (0.18 + z.title.length * 0.07 * 0.6) + 's';
    el.appendChild(t); el.appendChild(s);
    if (z.lv) {   // 권장 사냥 레벨 (몬스터가 있는 지역만)
      const l = document.createElement('div');
      l.className = 'zb-l'; l.textContent = '권장 사냥 레벨  Lv.' + z.lv[0] + ' ~ ' + z.lv[1];
      l.style.animationDelay = (0.4 + z.title.length * 0.07 * 0.6) + 's';
      el.appendChild(l);
    }
    el.classList.add('on');

    const land = 950 + (z.title.length - 1) * 70;          // 마지막 글자까지 다 떨어지는 시간
    tHold = setTimeout(() => { el.classList.add('out'); }, land + HOLD_MS);
    tHide = setTimeout(hide, land + HOLD_MS + FADE_MS + 50);
    lastShow[id] = performance.now();
  }

  let last = performance.now();
  function update(x, zPos, inCave, skip) {
    const now = performance.now();
    const dt = Math.min(250, now - last); last = now;
    if (skip) return;               // 방 안에서는 판정하지 않음
    let id = inCave ? (typeof inCave === 'string' ? inCave : 'cave') : biomeAt(x, zPos);
    if (id === 'plain') id = plainZoneAt(x, zPos, VILLAGE) || 'plain';   // 평원은 3구역으로 나눠서
    if (id === shown || !ZONES[id]) { cand = null; candT = 0; return; }   // 같은 지형 / 알림이 없는 지형(바다 등)
    if (id !== cand) { cand = id; candT = 0; }
    candT += dt;
    if (candT < SETTLE_MS) return;
    cand = null; candT = 0;
    shown = id;
    if (onZone) { try { onZone(id); } catch (e) { /* 무시 */ } }   // 배경음악 분위기 바꾸기
    if (lastShow[id] && now - lastShow[id] < COOLDOWN_MS) return;
    show(id);
  }
  return { update };
}
