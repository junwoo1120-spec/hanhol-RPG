// 개발자 전용 아이템 창: 카드를 한 번 누르면 바로 인벤토리로 들어와요 (개수는 위쪽 ×1 ×10 ×100 ×999 로 고름)
// 개발자 도구 패널의 '🎒 아이템 창 열기' 버튼으로 열어요. 서버(dev:give)가 개발자 닉네임만 받아 줘요.
import { ITEMS } from './items.mjs';

const TABS = [['all', '전체'], ['gear', '장비'], ['material', '재료'], ['skillbook', '스킬북']];
const COUNTS = [1, 10, 100, 999];
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

export function createItemGiver({ socket }) {
  let root = null, tab = 'all', count = 1, query = '';
  const got = {};   // 이번에 받은 개수 (카드에 +N 으로 표시)

  const icon = (d) => (d.img
    ? '<img src="' + esc(d.img) + '" alt="" draggable="false" style="width:46px;height:46px;object-fit:contain;pointer-events:none">'
    : '<span style="font-size:36px;line-height:46px">' + esc(d.icon || '📦') + '</span>');

  function build() {
    root = document.createElement('div');
    root.style.cssText = 'position:fixed;inset:0;z-index:60;display:none;align-items:center;justify-content:center;background:rgba(8,5,18,.55);font:600 13px sans-serif;color:#f6e3a1';
    root.innerHTML =
      '<div style="width:min(720px,94vw);max-height:88vh;display:flex;flex-direction:column;background:rgba(24,17,44,.97);border:1px solid rgba(217,178,92,.8);border-radius:12px;box-shadow:0 8px 30px rgba(0,0,0,.6);overflow:hidden">' +
        '<div style="display:flex;align-items:center;gap:8px;padding:10px 12px;border-bottom:1px solid rgba(217,178,92,.35)">' +
          '<b style="font-size:16px">🎒 아이템 받기</b><span style="flex:1;color:#cdbf95;font-weight:400">카드를 누르면 바로 받아요</span>' +
          '<button data-x style="font-size:18px;padding:2px 10px;cursor:pointer">✕</button></div>' +
        '<div style="display:flex;flex-wrap:wrap;gap:6px;align-items:center;padding:8px 12px">' +
          '<input data-q type="text" placeholder="🔍 이름 검색" style="flex:1;min-width:130px;padding:6px 8px;font-size:14px">' +
          '<span data-cnt style="display:flex;gap:4px"></span></div>' +
        '<div data-tabs style="display:flex;gap:6px;padding:0 12px 8px"></div>' +
        '<div data-grid style="overflow-y:auto;padding:4px 12px 14px;display:grid;grid-template-columns:repeat(auto-fill,minmax(96px,1fr));gap:8px"></div>' +
      '</div>';
    document.body.appendChild(root);
    for (const ev of ['mousedown', 'pointerdown', 'touchstart', 'click', 'wheel', 'keydown', 'keyup']) root.addEventListener(ev, (e) => e.stopPropagation());   // 뒤 게임 화면이 눌리지 않게
    const q = (s) => root.querySelector(s);
    q('[data-x]').addEventListener('click', close);
    root.addEventListener('click', (e) => { if (e.target === root) close(); });
    q('[data-q]').addEventListener('input', (e) => { query = e.target.value.trim().toLowerCase(); render(); });
    const mkBtns = (host, items, isOn, onPick) => {
      host.innerHTML = '';
      for (const [v, label] of items) {
        const b = document.createElement('button');
        b.textContent = label; b.style.cssText = 'padding:6px 12px;cursor:pointer;font-size:13px;border-radius:6px;border:1px solid rgba(217,178,92,.7);background:' + (isOn(v) ? 'rgba(217,178,92,.9)' : 'rgba(60,45,100,.8)') + ';color:' + (isOn(v) ? '#2a1c05' : '#f6e3a1');
        b.addEventListener('click', () => { onPick(v); mkBtns(host, items, isOn, onPick); render(); });
        host.appendChild(b);
      }
    };
    mkBtns(q('[data-cnt]'), COUNTS.map((n) => [n, '×' + n]), (v) => v === count, (v) => { count = v; });
    mkBtns(q('[data-tabs]'), TABS, (v) => v === tab, (v) => { tab = v; });
  }

  function render() {
    const grid = root.querySelector('[data-grid]');
    grid.innerHTML = '';
    const ids = Object.keys(ITEMS).filter((id) => {
      const d = ITEMS[id];
      if (tab !== 'all' && d.kind !== tab && !(tab === 'skillbook' && /^book_/.test(id))) return false;
      if (query && !String(d.name).toLowerCase().includes(query) && !id.toLowerCase().includes(query)) return false;
      return true;
    });
    if (!ids.length) { grid.innerHTML = '<div style="grid-column:1/-1;text-align:center;color:#cdbf95;padding:20px">찾는 아이템이 없어요</div>'; return; }
    for (const id of ids) {
      const d = ITEMS[id];
      const card = document.createElement('div');
      card.style.cssText = 'position:relative;cursor:pointer;text-align:center;padding:8px 4px 6px;border-radius:8px;border:1px solid rgba(217,178,92,.45);background:rgba(55,42,92,.85);user-select:none;transition:background .12s';
      card.innerHTML = icon(d) + '<div style="margin-top:3px;font-size:12px;line-height:1.25;min-height:30px;word-break:keep-all">' + esc(d.name) + '</div>' +
        '<div style="font-size:10px;font-weight:400;color:#b9a97c">' + esc(d.label || '') + '</div>' + (got[id] ? '<span data-b style="position:absolute;right:4px;top:3px;background:#3aa65a;color:#fff;border-radius:9px;padding:0 6px;font-size:11px">+' + got[id] + '</span>' : '');
      card.addEventListener('click', () => {
        socket.emit('dev:give', { id, n: count });
        got[id] = (got[id] || 0) + count;
        card.style.background = 'rgba(70,150,90,.95)'; setTimeout(() => { card.style.background = 'rgba(55,42,92,.85)'; }, 160);
        let b = card.querySelector('[data-b]');
        if (!b) { b = document.createElement('span'); b.setAttribute('data-b', ''); b.style.cssText = 'position:absolute;right:4px;top:3px;background:#3aa65a;color:#fff;border-radius:9px;padding:0 6px;font-size:11px'; card.appendChild(b); }
        b.textContent = '+' + got[id];
      });
      grid.appendChild(card);
    }
  }

  function open() { if (!root) build(); root.style.display = 'flex'; render(); }
  function close() { if (root) root.style.display = 'none'; }
  return { open, close };
}
