// 채팅창 (접었다 펼 수 있음). '/' 키로 열고, Enter 로 보내고, Esc 로 빠져나와요.
export function createChat({ socket }) {
  const el = document.createElement('div');
  el.style.cssText = 'position:fixed;left:8px;bottom:calc(190px + env(safe-area-inset-bottom, 0px));z-index:25;width:min(300px,70vw);font:13px sans-serif;color:#fff';
  el.innerHTML = '<button data-tg style="border:1px solid #d9b25c;border-radius:8px;background:rgba(20,14,38,.88);color:#f6e3a1;font-weight:700;padding:5px 10px;cursor:pointer"></button>' +
    '<div data-body style="margin-top:4px;background:rgba(10,8,20,.72);border-radius:8px;padding:6px">' +
    '<div data-log style="height:150px;overflow-y:auto;overscroll-behavior:contain;line-height:1.45;word-break:break-all;touch-action:pan-y"></div>' +
    '<div style="display:flex;gap:4px;margin-top:4px"><input data-in maxlength="100" placeholder="메시지 ( / 키 )" style="flex:1;min-width:0;border-radius:6px;border:0;padding:6px;font-size:16px"><button data-send style="border-radius:6px;border:0;padding:0 10px">전송</button></div></div>';
  document.body.appendChild(el);
  const q = (s) => el.querySelector(s), body = q('[data-body]'), log = q('[data-log]'), input = q('[data-in]');
  let open = !matchMedia('(pointer: coarse)').matches, unread = 0;
  const draw = () => { body.style.display = open ? '' : 'none'; q('[data-tg]').textContent = '💬 채팅 ' + (open ? '▾' : '▸') + (unread ? ' (' + unread + ')' : ''); if (open) log.scrollTop = log.scrollHeight; };
  const toggle = (v) => { open = v; if (v) unread = 0; else input.blur(); draw(); };
  const send = () => { const t = input.value.trim(); if (t) socket.emit('chat', t); input.value = ''; input.blur(); };
  // 입력 중에 키·클릭이 게임(이동·공격·시점)으로 새지 않게
  for (const ev of ['keydown', 'keyup', 'keypress', 'mousedown', 'mouseup', 'pointerdown', 'touchstart', 'touchmove', 'click', 'wheel']) el.addEventListener(ev, (e) => e.stopPropagation());
  input.addEventListener('keydown', (e) => { if (e.isComposing) return; if (e.key === 'Enter') send(); else if (e.key === 'Escape') input.blur(); });   // 한글 조합 중 Enter 는 무시
  q('[data-tg]').addEventListener('click', () => toggle(!open));
  q('[data-send]').addEventListener('click', send);
  window.addEventListener('keydown', (e) => { if (e.code === 'Slash' && document.activeElement !== input && !/INPUT|TEXTAREA/.test(document.activeElement.tagName)) { e.preventDefault(); toggle(true); input.focus(); } });
  input.addEventListener('focus', () => window.dispatchEvent(new Event('blur')));   // 누르고 있던 이동 키 풀기
  socket.on('chat', (m) => {
    const line = document.createElement('div'), who = document.createElement('b'), msg = document.createElement('span');
    who.textContent = m.nick + ' : '; who.style.color = m.red ? '#ff3b3b' : '#9fd4ff';
    msg.textContent = m.text;
    line.append(who, msg);
    log.appendChild(line);
    while (log.children.length > 60) log.firstChild.remove();
    if (!open) unread++;
    draw();
  });
  draw();
}
