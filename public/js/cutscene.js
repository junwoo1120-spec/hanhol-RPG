import * as THREE from 'three';

// ============================================================
// 컷씬 도우미 (피라미드가 솟아오를 때, 파라오가 관에서 나올 때 같이 써요)
//  - 위아래 검은 띠(영화 화면) + 자막 + "건너뛰기" 안내
//  - 카메라: 평소 카메라에서 컷씬 카메라로 부드럽게 넘어갔다가, 끝날 때 다시 평소 카메라로 돌아와요
//  - 컷씬 중에는 이동·공격·키 입력이 막혀요. Space / Enter / Esc 로 건너뛰기 (터치는 오른쪽 아래 버튼)
//
//  start({ dur, shot(t, cam), captions, onEnd })
//    shot(t, cam): t(초)에 맞는 카메라를 cam.pos · cam.look(Vector3) · cam.shake(흔들림 세기) 에 채워 주세요
//    captions: [{ from, to, text, sub, big, theme }]  — from~to 초 동안 화면 아래쪽(또는 big 이면 가운데 큰 제목)에 글씨. theme: 'gold'(기본) | 'pharaoh'(붉은 기운)
//    wide: true 면 컷씬 동안 안개를 걷고 멀리까지 그려요 (멀리서 피라미드 전체를 보여 줄 때)
// ============================================================

const sstep = (t) => { t = Math.min(1, Math.max(0, t)); return t * t * (3 - 2 * t); };

export function createCutscene() {
  const root = document.createElement('div');
  root.style.cssText = 'position:fixed;inset:0;z-index:60;pointer-events:none;display:none;font-family:sans-serif';
  const bar = (top) => { const b = document.createElement('div'); b.style.cssText = `position:absolute;left:0;right:0;${top ? 'top' : 'bottom'}:0;height:0;background:#000;transition:height .7s ease`; root.appendChild(b); return b; };
  const barT = bar(true), barB = bar(false);
  // ---------- 글씨 꾸미기 (겹겹이 쌓은 금속 제목 + 빛 지나가기 + 불꽃 + 장식 줄) ----------
  const css = document.createElement('style');
  css.textContent = `
  .cs-cap{position:absolute;left:0;right:0;bottom:15.5vh;display:flex;justify-content:center;opacity:0;transition:opacity .6s}
  .cs-cap>div{position:relative;padding:9px 34px;font:700 clamp(15px,2.2vw,25px) sans-serif;letter-spacing:.1em;color:#fbeab8;text-shadow:0 2px 6px #000,0 0 16px rgba(255,190,80,.55);
    background:linear-gradient(90deg,rgba(0,0,0,0),rgba(18,10,4,.62) 18%,rgba(18,10,4,.62) 82%,rgba(0,0,0,0));}
  .cs-cap>div::before,.cs-cap>div::after{content:'';position:absolute;left:8%;right:8%;height:1px;background:linear-gradient(90deg,transparent,#e8b94a,transparent)}
  .cs-cap>div::before{top:0}.cs-cap>div::after{bottom:0}
  .cs-cap.on>div{animation:cs-rise .9s cubic-bezier(.2,.8,.2,1) both}
  @keyframes cs-rise{from{transform:translateY(14px);letter-spacing:.3em;filter:blur(3px)}to{transform:none;letter-spacing:.1em;filter:none}}

  .cs-big{position:absolute;left:0;right:0;top:46%;transform:translateY(-50%);display:flex;flex-direction:column;align-items:center;opacity:0;transition:opacity .7s;pointer-events:none}
  .cs-big.on{opacity:1}
  .cs-glow{position:absolute;left:50%;top:50%;width:140vw;height:46vh;transform:translate(-50%,-50%);
    background:radial-gradient(ellipse at center,rgba(0,0,0,.72) 0%,rgba(0,0,0,.45) 38%,rgba(0,0,0,0) 70%);}
  .cs-beam{position:absolute;left:50%;top:50%;height:2px;width:0;transform:translate(-50%,-50%);background:linear-gradient(90deg,transparent,#fff4c8 30%,#ffd35a 50%,#fff4c8 70%,transparent);box-shadow:0 0 18px 4px rgba(255,190,70,.8)}
  .cs-big.on .cs-beam{animation:cs-beam 1.4s .05s ease-out forwards}
  @keyframes cs-beam{0%{width:0;opacity:1}60%{width:92vw;opacity:1}100%{width:92vw;opacity:.0}}
  .cs-orn{position:relative;display:flex;align-items:center;gap:14px;color:#e8b94a;font:700 clamp(12px,1.6vw,18px) sans-serif;letter-spacing:.2em;opacity:0;margin:0 0 6px}
  .cs-orn i{display:block;height:2px;width:clamp(50px,13vw,170px);background:linear-gradient(90deg,transparent,#e8b94a)}
  .cs-orn i:last-child{background:linear-gradient(270deg,transparent,#e8b94a)}
  .cs-big.on .cs-orn{animation:cs-fade 1s .7s both}
  .cs-title{position:relative;display:flex;justify-content:center;gap:.02em;font:900 clamp(34px,7.4vw,92px)/1.05 sans-serif;white-space:nowrap}
  .cs-title .L{position:relative;display:inline-block;opacity:0;white-space:pre}
  .cs-title .L>span{display:block}
  .cs-title .L .b{position:absolute;left:0;top:0;color:transparent;filter:blur(10px);background:none;text-shadow:0 0 22px var(--g1),0 0 50px var(--g2)}      /* 번지는 빛 */
  .cs-title .L .e{position:absolute;left:0;top:0;color:var(--ex);transform:translate(0,.07em);text-shadow:0 .035em 0 var(--ex2),0 .06em .08em rgba(0,0,0,.9)}  /* 입체(두께) */
  .cs-title .L .f{position:relative;color:transparent;background:linear-gradient(180deg,var(--c1) 0%,var(--c2) 34%,var(--c3) 52%,var(--c4) 70%,var(--c5) 100%);-webkit-background-clip:text;background-clip:text;-webkit-text-stroke:.018em var(--st)}
  .cs-title .L .s{position:absolute;left:0;top:0;color:transparent;background:linear-gradient(105deg,transparent 35%,rgba(255,255,255,.95) 50%,transparent 65%) 220% 0/260% 100% no-repeat;-webkit-background-clip:text;background-clip:text;animation:cs-shine 3.2s 1.6s infinite}  /* 번쩍 지나가는 빛 */
  .cs-big.on .cs-title .L{animation:cs-letter .9s cubic-bezier(.2,1.3,.3,1) both}
  @keyframes cs-letter{0%{opacity:0;transform:translateY(.35em) scale(1.7);filter:blur(12px)}60%{opacity:1}100%{opacity:1;transform:none;filter:none}}
  @keyframes cs-shine{0%,35%{background-position:220% 0}75%,100%{background-position:-120% 0}}
  @keyframes cs-fade{from{opacity:0;transform:translateY(8px)}to{opacity:1;transform:none}}
  .cs-sub{position:relative;margin-top:16px;display:flex;align-items:center;gap:16px;font:700 clamp(13px,2vw,23px) sans-serif;letter-spacing:.34em;color:#ffe7c8;text-shadow:0 2px 8px #000,0 0 14px var(--g1);opacity:0}
  .cs-sub::before,.cs-sub::after{content:'';display:block;height:1px;width:clamp(30px,8vw,110px);background:linear-gradient(90deg,transparent,var(--c3))}
  .cs-sub::after{background:linear-gradient(270deg,transparent,var(--c3))}
  .cs-big.on .cs-sub{animation:cs-fade 1.1s 1.3s both}
  .cs-sp{position:absolute;bottom:-6vh;width:5px;height:5px;border-radius:50%;background:#ffd98a;box-shadow:0 0 10px 3px rgba(255,190,70,.9);opacity:0}
  .cs-big.on .cs-sp{animation:cs-spark 3.4s linear infinite}
  @keyframes cs-spark{0%{opacity:0;transform:translate(0,0)}15%{opacity:1}100%{opacity:0;transform:translate(var(--dx),-26vh)}}
  .cs-big.gold{--g1:rgba(255,170,50,.95);--g2:rgba(255,110,20,.6);--ex:#5a3606;--ex2:#2c1a02;--st:#6b4208;--c1:#fffbe6;--c2:#ffe9a0;--c3:#f1b93a;--c4:#c98a1c;--c5:#ffd978}
  .cs-big.pharaoh{--g1:rgba(255,60,30,.95);--g2:rgba(180,20,10,.7);--ex:#4a0c08;--ex2:#1e0302;--st:#5a1208;--c1:#fff3d2;--c2:#ffd987;--c3:#e8a62c;--c4:#b8431c;--c5:#ff7a44}
  .cs-big.pharaoh .cs-sp{background:#ff8a5a;box-shadow:0 0 10px 3px rgba(255,70,30,.9)}
  .cs-big.pharaoh .cs-orn{color:#ff9a64}.cs-big.pharaoh .cs-orn i{background:linear-gradient(90deg,transparent,#ff9a64)}.cs-big.pharaoh .cs-orn i:last-child{background:linear-gradient(270deg,transparent,#ff9a64)}
  .cs-vig{position:absolute;inset:0;opacity:0;transition:opacity 1.2s;background:radial-gradient(ellipse at center,rgba(0,0,0,0) 45%,rgba(0,0,0,.7) 100%)}
  .cs-vig.on{opacity:1}
  `;
  document.head.appendChild(css);
  const vig = document.createElement('div'); vig.className = 'cs-vig'; root.appendChild(vig);
  const cap = document.createElement('div'); cap.className = 'cs-cap'; cap.innerHTML = '<div></div>'; root.appendChild(cap);
  const big = document.createElement('div'); big.className = 'cs-big gold'; root.appendChild(big);
  function showBig(text, sub, theme) {
    big.className = 'cs-big ' + (theme === 'pharaoh' ? 'pharaoh' : 'gold');
    const letters = [...text].map((ch, i) => `<span class="L" style="animation-delay:${(0.12 * i).toFixed(2)}s"><span class="b">${ch}</span><span class="e">${ch}</span><span class="f">${ch}</span><span class="s">${ch}</span></span>`).join('');
    let sparks = ''; for (let i = 0; i < 16; i++) sparks += `<i class="cs-sp" style="left:${(18 + Math.random() * 64).toFixed(1)}%;--dx:${((Math.random() - 0.5) * 18).toFixed(1)}vw;animation-delay:${(Math.random() * 3.4).toFixed(2)}s"></i>`;
    big.innerHTML = `<div class="cs-glow"></div><div class="cs-beam"></div>${sparks}<div class="cs-orn"><i></i>☥ ✦ ☥<i></i></div><div class="cs-title">${letters}</div>${sub ? `<div class="cs-sub">${sub}</div>` : ''}`;
    void big.offsetWidth; big.classList.add('on'); vig.classList.add('on');
  }
  function hideBig() { big.classList.remove('on'); vig.classList.remove('on'); }
  const skip = document.createElement('button');
  skip.textContent = '건너뛰기 ▸ (Space)';
  skip.style.cssText = 'position:absolute;right:18px;bottom:calc(11vh + 14px);pointer-events:auto;font:600 13px sans-serif;color:#f6e3a1;background:rgba(20,14,38,.75);border:1px solid rgba(217,178,92,.6);border-radius:8px;padding:6px 12px;cursor:pointer;opacity:.85';
  root.appendChild(skip);
  document.body.appendChild(root);

  let cur = null, blendNow = 0;
  const cam = { pos: new THREE.Vector3(), look: new THREE.Vector3(), shake: 0 };
  const nPos = new THREE.Vector3(), nQuat = new THREE.Quaternion(), cQuat = new THREE.Quaternion(), tmp = new THREE.Vector3();
  const BLEND_IN = 0.8, BLEND_OUT = 1.0;

  function end(skipped) {
    if (!cur) return;
    const c = cur; cur = null;
    barT.style.height = '0'; barB.style.height = '0'; cap.classList.remove('on'); cap.style.opacity = '0'; hideBig();
    setTimeout(() => { if (!cur) root.style.display = 'none'; }, 750);
    try { if (c.onEnd) c.onEnd(!!skipped); } catch (e) { console.error('컷씬 끝 처리 오류:', e); }
  }
  function start(o) {
    if (cur) end(true);
    cur = { t: 0, dur: o.dur, shot: o.shot, captions: o.captions || [], onEnd: o.onEnd, shown: -1, wide: !!o.wide };
    root.style.display = 'block';
    barT.style.height = '0'; barB.style.height = '0'; cap.classList.remove('on'); cap.style.opacity = '0'; hideBig();
    requestAnimationFrame(() => requestAnimationFrame(() => { barT.style.height = '11vh'; barB.style.height = '11vh'; }));
  }
  const doSkip = () => end(true);
  skip.addEventListener('click', doSkip);
  skip.addEventListener('touchstart', (e) => { e.preventDefault(); doSkip(); }, { passive: false });
  // 컷씬 중에는 키가 게임으로 새지 않게 먼저 가로채요
  window.addEventListener('keydown', (e) => {
    if (!cur) return;
    if (e.code === 'Space' || e.code === 'Enter' || e.code === 'Escape') doSkip();
    e.stopImmediatePropagation(); e.preventDefault();
  }, true);

  // 매 프레임 (카메라를 평소처럼 정한 직후에 부르세요). 컷씬이 아니면 아무것도 안 해요.
  function apply(camera, dt) {
    if (!cur) return false;
    const c = cur;
    c.t += dt;
    if (c.t >= c.dur) { end(false); return false; }
    // 자막
    let idx = -1; for (let i = 0; i < c.captions.length; i++) if (c.t >= c.captions[i].from && c.t < c.captions[i].to) idx = i;
    if (idx !== c.shown) {
      c.shown = idx;
      const k = idx >= 0 ? c.captions[idx] : null;
      if (k && k.big) { showBig(k.text, k.sub, k.theme); cap.classList.remove('on'); cap.style.opacity = '0'; }
      else if (k) { cap.firstChild.textContent = k.text; cap.classList.remove('on'); void cap.offsetWidth; cap.classList.add('on'); cap.style.opacity = '1'; hideBig(); }
      else { cap.classList.remove('on'); cap.style.opacity = '0'; hideBig(); }
    }
    // 카메라: 평소 카메라 기억 → 컷씬 카메라 계산 → 섞기
    nPos.copy(camera.position); nQuat.copy(camera.quaternion);
    c.shot(c.t, cam);
    camera.position.copy(cam.pos); camera.up.set(0, 1, 0); camera.lookAt(cam.look); cQuat.copy(camera.quaternion);
    const b = Math.min(sstep(c.t / BLEND_IN), sstep((c.dur - c.t) / BLEND_OUT));
    blendNow = b;
    if (b < 1) { camera.position.lerpVectors(nPos, cam.pos, b); camera.quaternion.slerpQuaternions(nQuat, cQuat, b); }
    if (cam.shake > 0.001) {
      const t = performance.now() / 1000, a = cam.shake * b;
      tmp.set((Math.sin(t * 47) + 0.6 * Math.sin(t * 29.3 + 1)) * a, Math.sin(t * 61 + 2) * a * 0.8, (Math.sin(t * 41 + 3) + 0.6 * Math.sin(t * 23.7)) * a);
      camera.position.add(tmp);
    }
    return true;
  }
  return { start, apply, skip: doSkip, get active() { return !!cur; }, get wide() { return !!(cur && cur.wide); }, get blend() { return cur ? blendNow : 0; } };
}
