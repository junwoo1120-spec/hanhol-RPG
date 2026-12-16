import * as THREE from 'three';

// ============================================================
// 컷씬 도우미 (피라미드가 솟아오를 때, 파라오가 관에서 나올 때 같이 써요)
//  - 위아래 검은 띠(영화 화면) + 자막 + "건너뛰기" 안내
//  - 카메라: 평소 카메라에서 컷씬 카메라로 부드럽게 넘어갔다가, 끝날 때 다시 평소 카메라로 돌아와요
//  - 컷씬 중에는 이동·공격·키 입력이 막혀요. Space / Enter / Esc 로 건너뛰기 (터치는 오른쪽 아래 버튼)
//
//  start({ dur, shot(t, cam), captions, onEnd })
//    shot(t, cam): t(초)에 맞는 카메라를 cam.pos · cam.look(Vector3) · cam.shake(흔들림 세기) 에 채워 주세요
//    captions: [{ from, to, text, sub, big }]  — from~to 초 동안 화면 아래쪽(또는 big 이면 가운데)에 글씨
// ============================================================

const sstep = (t) => { t = Math.min(1, Math.max(0, t)); return t * t * (3 - 2 * t); };

export function createCutscene() {
  const root = document.createElement('div');
  root.style.cssText = 'position:fixed;inset:0;z-index:60;pointer-events:none;display:none;font-family:sans-serif';
  const bar = (top) => { const b = document.createElement('div'); b.style.cssText = `position:absolute;left:0;right:0;${top ? 'top' : 'bottom'}:0;height:0;background:#000;transition:height .7s ease`; root.appendChild(b); return b; };
  const barT = bar(true), barB = bar(false);
  const cap = document.createElement('div');
  cap.style.cssText = 'position:absolute;left:0;right:0;bottom:15vh;text-align:center;color:#f7e6b0;font:700 clamp(15px,2.3vw,26px) sans-serif;letter-spacing:.08em;text-shadow:0 2px 8px #000,0 0 18px rgba(255,190,80,.5);opacity:0;transition:opacity .5s';
  root.appendChild(cap);
  const big = document.createElement('div');
  big.style.cssText = 'position:absolute;left:0;right:0;top:50%;transform:translateY(-50%);text-align:center;opacity:0;transition:opacity .8s,letter-spacing 2.2s ease-out;letter-spacing:.1em';
  big.innerHTML = '<div data-t style="font:900 clamp(30px,6.4vw,78px) sans-serif;color:#ffe08a;text-shadow:0 3px 0 #5a3a08,0 0 28px rgba(255,170,60,.85),0 0 60px rgba(255,60,20,.5)"></div><div data-s style="margin-top:10px;font:700 clamp(14px,2.2vw,24px) sans-serif;color:#ffd9c8;letter-spacing:.3em;text-shadow:0 2px 8px #000"></div>';
  root.appendChild(big);
  const skip = document.createElement('button');
  skip.textContent = '건너뛰기 ▸ (Space)';
  skip.style.cssText = 'position:absolute;right:18px;bottom:calc(11vh + 14px);pointer-events:auto;font:600 13px sans-serif;color:#f6e3a1;background:rgba(20,14,38,.75);border:1px solid rgba(217,178,92,.6);border-radius:8px;padding:6px 12px;cursor:pointer;opacity:.85';
  root.appendChild(skip);
  document.body.appendChild(root);

  let cur = null;
  const cam = { pos: new THREE.Vector3(), look: new THREE.Vector3(), shake: 0 };
  const nPos = new THREE.Vector3(), nQuat = new THREE.Quaternion(), cQuat = new THREE.Quaternion(), tmp = new THREE.Vector3();
  const BLEND_IN = 0.8, BLEND_OUT = 1.0;

  function end(skipped) {
    if (!cur) return;
    const c = cur; cur = null;
    barT.style.height = '0'; barB.style.height = '0'; cap.style.opacity = '0'; big.style.opacity = '0';
    setTimeout(() => { if (!cur) root.style.display = 'none'; }, 750);
    try { if (c.onEnd) c.onEnd(!!skipped); } catch (e) { console.error('컷씬 끝 처리 오류:', e); }
  }
  function start(o) {
    if (cur) end(true);
    cur = { t: 0, dur: o.dur, shot: o.shot, captions: o.captions || [], onEnd: o.onEnd, shown: -1, endBlend: false };
    root.style.display = 'block';
    barT.style.height = '0'; barB.style.height = '0'; cap.style.opacity = '0'; big.style.opacity = '0';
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
      if (k && k.big) { big.querySelector('[data-t]').textContent = k.text; big.querySelector('[data-s]').textContent = k.sub || ''; big.style.letterSpacing = '.1em'; big.style.opacity = '1'; requestAnimationFrame(() => { big.style.letterSpacing = '.2em'; }); cap.style.opacity = '0'; }
      else if (k) { cap.textContent = k.text; cap.style.opacity = '1'; big.style.opacity = '0'; }
      else { cap.style.opacity = '0'; big.style.opacity = '0'; }
    }
    // 카메라: 평소 카메라 기억 → 컷씬 카메라 계산 → 섞기
    nPos.copy(camera.position); nQuat.copy(camera.quaternion);
    c.shot(c.t, cam);
    camera.position.copy(cam.pos); camera.up.set(0, 1, 0); camera.lookAt(cam.look); cQuat.copy(camera.quaternion);
    const b = Math.min(sstep(c.t / BLEND_IN), sstep((c.dur - c.t) / BLEND_OUT));
    if (b < 1) { camera.position.lerpVectors(nPos, cam.pos, b); camera.quaternion.slerpQuaternions(nQuat, cQuat, b); }
    if (cam.shake > 0.001) {
      const t = performance.now() / 1000, a = cam.shake * b;
      tmp.set((Math.sin(t * 47) + 0.6 * Math.sin(t * 29.3 + 1)) * a, Math.sin(t * 61 + 2) * a * 0.8, (Math.sin(t * 41 + 3) + 0.6 * Math.sin(t * 23.7)) * a);
      camera.position.add(tmp);
    }
    return true;
  }
  return { start, apply, skip: doSkip, get active() { return !!cur; } };
}
