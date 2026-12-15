// 상태이상 아이콘 (화면 왼쪽 위, 미니맵 오른쪽). 출혈 · 중독 · 멀미 — 나중에 화상 같은 걸 DEFS 에 한 줄 더하면 됨
// 서버가 { id, ms } 를 보내면 그 시간만큼 아이콘이 떠 있고, 끝나기 BLINK_LAST 초 전부터 반투명하게 깜박이다가 사라져요.
// 걸리면 "상태이상 ○○에 걸렸습니다!" 메시지가 뜨고, tint 가 있는 상태이상(출혈)은 화면 가장자리가 약하게 붉어져요.
// 실명(blind)에 걸려 있는 동안엔 화면이 눈부신 밝은 하얀색으로 가려져요 (아이콘·메시지만 보임).
// 멀미(dizzy)에 걸려 있는 동안엔 3D 화면(wobbleEl)이 부드럽게 일렁거려요. (걸릴 때 서서히 시작, 끝나면 서서히 멈춤)
// 여러 상태이상에 동시에 걸리면 메시지가 하나씩 차례로 떠요.
// ms = 0 이면 바로 치움 (죽었을 때 등). 이미 걸려 있는데 다시 걸리면 시간만 새로 시작해요.
import { MOSQ } from './mosquito.mjs';

const DEFS = {
  bleed: { img: '/ui/status_bleed.png', name: '출혈', tint: 'rgba(170,10,10,.34)' },   // tint: 화면 가장자리에 깔리는 색 (약하게)
  poison: { img: '/ui/status_poison.png', name: '중독' },   // 라플레시아 꽃가루: 1초마다 체력 -7 (피해는 서버가 줘요)
  dizzy: { img: '/ui/status_dizzy.png', name: '멀미', wobble: true },   // 라플레시아 꽃가루: 화면 일렁거림
  blind: { img: '/ui/status_blind.png', name: '실명', blackout: true },
  bless: { img: '/ui/status_bless.png', name: '사막의 가호', buff: true },   // 내가 쓴 버프 스킬: 받는 피해 -30% · 주는 피해 +30% (메시지는 '걸렸습니다' 대신 '발동')   // 부족 족장의 빛: 화면이 밝은 하얀색으로 가려짐
};

export function createStatusUI({ toast, wobbleEl } = {}) {
  const css = document.createElement('style');
  css.textContent = `
.stfx{position:fixed;left:calc(var(--minimap-h, 120px) + 18px);top:10px;z-index:9;display:flex;gap:8px;pointer-events:none;user-select:none;-webkit-user-select:none;transition:left .2s}
.stfx-i{width:52px;height:52px;opacity:1;filter:drop-shadow(0 2px 4px rgba(0,0,0,.7));animation:stfxPop .28s ease-out}
.stfx-i img{display:block;width:100%;height:100%}
.stfx-i.blink{animation:stfxBlink .55s ease-in-out infinite}
.stfx-i.out{animation:none;opacity:0;transition:opacity .25s}
@keyframes stfxPop{0%{transform:scale(.4);opacity:0}70%{transform:scale(1.12);opacity:1}100%{transform:scale(1)}}
@keyframes stfxBlink{0%,100%{opacity:1}50%{opacity:.3}}
.stfx-tint{position:fixed;inset:0;z-index:6;pointer-events:none;opacity:0;transition:opacity .5s}
.stfx-tint.on{opacity:1}
.stfx-black{position:fixed;inset:0;z-index:7;pointer-events:none;background:radial-gradient(ellipse at center,#ffffff 0%,#fffdf4 55%,#fff6d8 100%);opacity:0;transition:opacity .12s}
.stfx-black.on{opacity:.98}
.stfx-tint i{position:absolute;inset:0;animation:stfxPulse 2.4s ease-in-out infinite}
@keyframes stfxPulse{0%,100%{opacity:.7}50%{opacity:1}}
`;
  document.head.appendChild(css);
  const root = document.createElement('div');
  root.className = 'stfx';
  document.body.appendChild(root);
  const tintEl = document.createElement('div');   // 화면 붉은 기운 (가운데는 맑고 가장자리만 은은하게)
  tintEl.className = 'stfx-tint';
  const tintIn = document.createElement('i');
  tintEl.appendChild(tintIn);
  document.body.appendChild(tintEl);
  const blackEl = document.createElement('div');   // 실명: 화면 전체 암전
  blackEl.className = 'stfx-black';
  document.body.appendChild(blackEl);

  const act = new Map();   // id -> { el, end }
  let timer = 0;

  // ---- 상태 메시지: 동시에 여러 개가 걸리면 1.3초 간격으로 차례로 ----
  let toastAt = 0;
  function say(msg) {
    if (!toast) return;
    const now = performance.now(), wait = Math.max(0, toastAt - now);
    toastAt = now + wait + 1300;
    if (wait > 0) setTimeout(() => toast(msg), wait); else toast(msg);
  }

  // ---- 멀미: 3D 화면이 일렁거려요 (이동·회전·기울임을 여러 박자로 섞고, 가장자리가 안 보이게 살짝 키워요) ----
  let wobAmp = 0, wobOn = false, wobRaf = 0, wobLast = 0;
  function wobFrame(ts) {
    const dt = Math.min(0.1, (ts - wobLast) / 1000 || 0.016);
    wobLast = ts;
    wobAmp += ((wobOn ? 1 : 0) - wobAmp) * (1 - Math.exp(-(wobOn ? 3 : 4) * dt));   // 서서히 시작 · 서서히 멈춤
    if (!wobOn && wobAmp < 0.003) { wobAmp = 0; wobRaf = 0; if (wobbleEl) { wobbleEl.style.transform = ''; wobbleEl.style.willChange = ''; } return; }
    if (wobbleEl) {
      const t = ts / 1000, u = Math.min(innerWidth, innerHeight) / 900, a = wobAmp;
      const x = (Math.sin(t * 1.7) * 9 + Math.sin(t * 2.9 + 1.3) * 5) * a * u;
      const y = (Math.sin(t * 1.3 + 0.7) * 7 + Math.sin(t * 3.3) * 3) * a * u;
      const r = (Math.sin(t * 1.1 + 2) * 1.1 + Math.sin(t * 2.3) * 0.5) * a;
      const sk = Math.sin(t * 1.5 + 0.4) * 1.4 * a;
      const sc = 1 + 0.085 * a + 0.012 * Math.sin(t * 1.9) * a;
      wobbleEl.style.transform = 'translate(' + x.toFixed(2) + 'px,' + y.toFixed(2) + 'px) rotate(' + r.toFixed(3) + 'deg) skew(' + sk.toFixed(3) + 'deg,' + (-sk * 0.5).toFixed(3) + 'deg) scale(' + sc.toFixed(4) + ')';
    }
    wobRaf = requestAnimationFrame(wobFrame);
  }
  function refreshWobble() {
    let on = false;
    for (const id of act.keys()) if (DEFS[id].wobble) on = true;
    wobOn = on;
    if (on && wobbleEl && !wobRaf) { wobbleEl.style.willChange = 'transform'; wobLast = performance.now(); wobRaf = requestAnimationFrame(wobFrame); }
  }

  function refreshTint() {
    let black = false;
    for (const id of act.keys()) if (DEFS[id].blackout) black = true;
    blackEl.classList.toggle('on', black);
    let color = '';
    for (const id of act.keys()) if (DEFS[id].tint) color = DEFS[id].tint;
    if (color) tintIn.style.background = 'radial-gradient(ellipse at center, rgba(0,0,0,0) 40%, ' + color + ' 100%)';
    tintEl.classList.toggle('on', !!color);
  }
  function tick() {
    const now = performance.now();
    for (const [id, a] of act) {
      const left = (a.end - now) / 1000;
      if (left <= 0) { remove(id); continue; }
      if (left <= MOSQ.BLINK_LAST) a.el.classList.add('blink');
    }
    if (!act.size) { clearInterval(timer); timer = 0; }
  }
  function remove(id) {
    const a = act.get(id);
    if (!a) return;
    act.delete(id);
    a.el.classList.remove('blink');
    a.el.classList.add('out');
    setTimeout(() => a.el.remove(), 280);
    refreshTint();
    refreshWobble();
  }
  function set(id, ms) {
    const d = DEFS[id];
    if (!d) return;
    if (!(ms > 0)) { remove(id); return; }
    const end = performance.now() + ms;
    let a = act.get(id);
    if (a) {   // 이미 걸려 있음: 시간만 새로
      a.end = end;
      a.el.classList.remove('blink');
    } else {
      const el = document.createElement('div');
      el.className = 'stfx-i';
      el.title = d.name;
      const img = document.createElement('img');
      img.src = d.img; img.alt = d.name; img.draggable = false;
      el.appendChild(img);
      root.appendChild(el);
      act.set(id, { el, end });
      refreshTint();
      refreshWobble();
      say(d.buff ? d.name + '이(가) 발동했습니다!' : '상태이상 ' + d.name + '에 걸렸습니다!');   // 상태 메시지
    }
    if (!timer) timer = setInterval(tick, 100);
  }
  return { set };
}
