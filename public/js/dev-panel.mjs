// 개발자 도구 패널 (화면 왼쪽 위)
// 서버(server.js 의 DEV_NICK)가 "이 사람은 개발자"라고 알려줄 때만 나타나요. 다른 사람 화면에는 아무것도 안 떠요.
//  - 데미지 배율: 내 평타·스킬 데미지에 곱해짐 (몬스터·보스 모두)
//  - 체력 배율: 내 최대 체력 = 100 × 배율 (바꾸면 체력도 가득 채워짐)
//  - 스킬북·갑옷·바지·마정석·오크 도끼 받기: 인벤토리로 바로 받음 (드랍 확률을 기다리지 않고 시험용)
//  - 아이템 받기: '🎒 아이템 창 열기' → 카드(그림+이름)를 한 번 누르면 바로 받음 (dev-items.js, 개수 ×1·10·100·999 · 검색 · 종류 탭)
//  - 피라미드: 머리 12개 받기 / 처음으로 / 바로 솟게(컷씬 시험) / 파라오 다시 재우기(등장 컷씬 시험)
//  - 모기 물림·출혈: 5초 / 5% 를 기다리지 않고 바로 시험
//  - 레벨 초기화: 레벨 1·경험치 0 으로 되돌림 (찍어 둔 스탯 포인트도 같이 초기화)
// PC 에서는 ESC 로 마우스 고정을 푼 다음 칸을 클릭해서 쓰세요.

const KEY = 'hanhol-dev-mult';

export function createDevPanel({ socket }) {
  let el = null;

  const load = () => { try { const s = JSON.parse(localStorage.getItem(KEY) || 'null'); if (s && Number.isFinite(s.dmg) && Number.isFinite(s.hp)) return s; } catch (e) { /* 무시 */ } return null; };
  const save = (v) => { try { localStorage.setItem(KEY, JSON.stringify(v)); } catch (e) { /* 무시 */ } };

  function build(cur) {
    el = document.createElement('div');
    el.style.cssText = 'position:fixed;left:8px;top:calc(var(--minimap-h, 0px) + 66px);z-index:30;font:600 12px sans-serif;color:#f6e3a1;background:rgba(20,14,38,.88);border:1px solid rgba(217,178,92,.85);border-radius:10px;padding:6px 8px;min-width:150px;box-shadow:0 2px 8px rgba(0,0,0,.6);user-select:none';
    el.innerHTML =
      '<div data-head style="display:flex;justify-content:space-between;align-items:center;cursor:pointer;gap:10px"><span>🛠 개발자 도구</span><span data-tg>▾</span></div>' +
      '<div data-body style="margin-top:6px;max-height:calc(100vh - var(--minimap-h, 0px) - 90px);max-height:calc(100dvh - var(--minimap-h, 0px) - 90px);overflow-y:auto;overscroll-behavior:contain;touch-action:pan-y;-webkit-overflow-scrolling:touch;padding-right:4px">' +
        '<label style="display:flex;justify-content:space-between;align-items:center;gap:6px;margin:3px 0">데미지 ×<input data-d type="number" step="any" min="0.1" max="1000" style="width:70px"></label>' +
        '<label style="display:flex;justify-content:space-between;align-items:center;gap:6px;margin:3px 0">체력 ×<input data-h type="number" step="any" min="0.1" max="1000" style="width:70px"></label>' +
        '<div style="display:flex;gap:6px;margin-top:5px"><button data-ok style="flex:1">적용</button><button data-rs style="flex:1">1배</button></div>' +
        '<div style="margin-top:6px;border-top:1px solid rgba(217,178,92,.4);padding-top:5px">' +
          '<label style="display:flex;justify-content:space-between;align-items:center;gap:6px;margin:3px 0">경험치<input data-xp type="number" step="1" min="0" style="width:70px"></label>' +
          '<label style="display:flex;justify-content:space-between;align-items:center;gap:6px;margin:3px 0">레벨<input data-lv type="number" step="1" min="1" max="999" style="width:70px"></label>' +
          '<div style="display:flex;gap:4px;margin-top:4px"><button data-xs style="flex:1">설정</button><button data-xa style="flex:1">+100</button><button data-xb style="flex:1">+1000</button></div>' +
        '</div>' +
        '<button data-bk style="width:100%;margin-top:5px">📕 스킬북(내려찍기) 받기</button>' +
        '<div style="display:flex;gap:4px;margin-top:4px"><button data-g1 style="flex:1">🦺 갑옷</button><button data-g2 style="flex:1">👖 바지</button><button data-g3 style="flex:1">💠 마정석</button></div>' +
        '<div style="display:flex;gap:4px;margin-top:4px"><button data-g4 style="flex:1">🪓 오크 도끼</button><button data-lr style="flex:1">🔄 레벨 초기화</button></div>' +
        '<button data-g5 style="width:100%;margin-top:4px">📒 스킬북(사막의 가호) 받기</button>' +
        '<button data-g6 style="width:100%;margin-top:4px">📕📗 스킬북(모래 폭풍·소용돌이) 받기</button>' +
        '<div style="display:flex;gap:4px;margin-top:4px"><button data-mq style="flex:1">🦟 모기 물림</button><button data-bl style="flex:1">🩸 출혈</button></div>' +
        '<div style="margin-top:6px;border-top:1px solid rgba(217,178,92,.4);padding-top:5px">' +
          '<button data-iw style="width:100%;padding:8px;font-size:14px;cursor:pointer">🎒 아이템 창 열기</button>' +
        
        '</div>' +
        '<div style="display:flex;gap:4px;margin-top:6px"><button data-ph style="flex:1">🧟 미라 머리 12개</button><button data-pr style="flex:1">🔺 피라미드 초기화</button></div>' +
        '<div style="display:flex;gap:4px;margin-top:4px"><button data-po style="flex:1">🎬 바로 솟게</button><button data-pw style="flex:1">⚰️ 파라오 재우기</button></div>' +
        '<div style="display:flex;gap:4px;margin-top:6px">' + [['warrior', '검사'], ['mage', '마법사'], ['rogue', '도적'], ['archer', '궁수']].map(([id, n]) => '<button data-job="' + id + '" style="flex:1">' + n + '</button>').join('') + '</div>' +
        '<div style="display:flex;gap:4px;margin-top:4px"><button data-aw style="flex:1">⚡ 각성</button><button data-au style="flex:1">각성 해제</button></div>' +
        '<div style="display:flex;gap:4px;margin-top:6px"><button data-pkme style="flex:1">🕊️ 내 PK 끄기</button><button data-pkall style="flex:1">🚫 서버 PK 끄기/켜기</button></div>' +
        '<div data-info style="margin-top:5px;font-weight:400;color:#cdbf95;line-height:1.35"></div>' +
      '</div>';
    document.body.appendChild(el);
    // 입력 중에 키가 게임(이동·스킬)으로 새지 않게
    for (const ev of ['keydown', 'keyup', 'keypress']) el.addEventListener(ev, (e) => e.stopPropagation());
    for (const ev of ['mousedown', 'pointerdown', 'touchstart', 'touchmove', 'click', 'wheel']) el.addEventListener(ev, (e) => e.stopPropagation());
    const q = (s) => el.querySelector(s);
    q('[data-head]').addEventListener('click', () => { const b = q('[data-body]'); const open = b.style.display !== 'none'; b.style.display = open ? 'none' : ''; q('[data-tg]').textContent = open ? '▸' : '▾'; });
    const apply = (d, h) => {
      d = Number(d); h = Number(h);
      if (!Number.isFinite(d) || !Number.isFinite(h)) return;
      d = Math.min(1000, Math.max(0.1, d)); h = Math.min(1000, Math.max(0.1, h));
      save({ dmg: d, hp: h });
      socket.emit('dev:set', { dmg: d, hp: h });
    };
    q('[data-ok]').addEventListener('click', () => apply(q('[data-d]').value, q('[data-h]').value));
    q('[data-rs]').addEventListener('click', () => apply(1, 1));
    for (const b of el.querySelectorAll('[data-job]')) b.addEventListener('click', () => socket.emit('job:change', { job: b.dataset.job, dev: true }));
    q('[data-aw]').addEventListener('click', () => socket.emit('dev:awaken', {}));
    q('[data-au]').addEventListener('click', () => socket.emit('dev:awaken', { off: true }));
    q('[data-pkme]').addEventListener('click', () => socket.emit('dev:pk', { act: 'self' }));
    q('[data-pkall]').addEventListener('click', () => socket.emit('dev:pk', { act: 'server' }));
    q('[data-bk]').addEventListener('click', () => socket.emit('dev:book'));
    // 경험치·레벨 조절 (시험용): 칸에 넣고 '설정', 또는 +100 / +1000
    q('[data-xs]').addEventListener('click', () => {
      const d = {}, x = q('[data-xp]').value, l = q('[data-lv]').value;
      if (x !== '' && Number.isFinite(Number(x))) d.exp = Number(x);
      if (l !== '' && Number.isFinite(Number(l))) d.level = Number(l);
      if (Object.keys(d).length) socket.emit('dev:exp', d);
    });
    q('[data-xa]').addEventListener('click', () => socket.emit('dev:exp', { add: 100 }));
    q('[data-xb]').addEventListener('click', () => socket.emit('dev:exp', { add: 1000 }));
    q('[data-g1]').addEventListener('click', () => socket.emit('dev:give', { id: 'goblin_armor' }));   // 장비·재료도 바로 받아서 시험
    q('[data-g2]').addEventListener('click', () => socket.emit('dev:give', { id: 'goblin_pants' }));
    q('[data-g3]').addEventListener('click', () => socket.emit('dev:give', { id: 'mana_low' }));   // 1% 드랍을 기다리지 않고 스킬북을 바로 받아 시험
    q('[data-ph]').addEventListener('click', () => socket.emit('dev:pyr', { act: 'heads' }));   // 미라 머리 12개 (10% 드랍을 기다리지 않고 피라미드 시험)
    q('[data-pr]').addEventListener('click', () => { if (confirm('피라미드를 처음 상태(묻힘, 막대기 비어 있음)로 돌릴까요?')) socket.emit('dev:pyr', { act: 'reset' }); });
    q('[data-po]').addEventListener('click', () => socket.emit('dev:pyr', { act: 'open' }));     // 머리 없이 바로 솟게 → 솟아오르는 컷씬 시험 (서 있는 곳이 가까우면 컷씬이 나와요)
    q('[data-pw]').addEventListener('click', () => socket.emit('dev:pyr', { act: 'rewake' }));   // 파라오만 다시 관 속으로 → 관 앞에 다시 가면 등장 컷씬
    // 아이템 받기: 카드 목록 창 (dev-items.js) — 카드를 누르면 바로 받아요
    let giver = null;
    q('[data-iw]').addEventListener('click', async () => {
      try { if (!giver) giver = (await import('./dev-items.js')).createItemGiver({ socket }); giver.open(); } catch (err) { console.error('아이템 창 로드 실패:', err); }
    });
    q('[data-mq]').addEventListener('click', () => socket.emit('dev:mosq'));    // 모기 물림: 5초를 기다리지 않고 바로 (정글 밖에서도 됨)
    q('[data-bl]').addEventListener('click', () => socket.emit('dev:bleed'));   // 출혈: 5% 를 기다리지 않고 바로
    q('[data-g4]').addEventListener('click', () => socket.emit('dev:give', { id: 'orc_axe' }));   // 오크 도끼: 10% 드랍을 기다리지 않고 바로 받아서 장착 시험
    q('[data-g5]').addEventListener('click', () => socket.emit('dev:give', { id: 'book_desert_bless' }));   // 미라 1% 드랍을 기다리지 않고 사막의 가호 스킬북을 바로 받아 시험
    q('[data-g6]').addEventListener('click', () => { socket.emit('dev:give', { id: 'book_sandstorm' }); socket.emit('dev:give', { id: 'book_sand_vortex' }); });
    q('[data-lr]').addEventListener('click', () => {   // 레벨 1 · 경험치 0 으로 (서버 dev:exp 가 처리, 스탯 포인트는 서버가 알아서 초기화)
      if (confirm('레벨을 1, 경험치를 0으로 초기화할까요?\n(찍어 둔 스탯 포인트도 초기화돼요)')) socket.emit('dev:exp', { level: 1, exp: 0 });
    });
    for (const s of ['[data-d]', '[data-h]']) q(s).addEventListener('keydown', (e) => { if (e.key === 'Enter') apply(q('[data-d]').value, q('[data-h]').value); });
    show(cur);
  }

  function show(cur) {
    const q = (s) => el.querySelector(s);
    if (document.activeElement !== q('[data-d]')) q('[data-d]').value = String(cur.dmg);
    if (document.activeElement !== q('[data-h]')) q('[data-h]').value = String(cur.hp);
    q('[data-info]').textContent = '평타 데미지 ' + +(2 * cur.dmg).toFixed(2) + ' · 최대 체력 ' + Math.max(1, Math.round(100 * cur.hp));
  }

  // 서버가 "개발자 맞음" + 현재 배율을 알려줌 → 패널을 만들고, 저장해 둔 배율이 있으면 다시 적용
  socket.on('dev:on', (cur) => {
    if (!cur || !Number.isFinite(cur.dmg) || !Number.isFinite(cur.hp)) return;
    const first = !el;
    if (first) build(cur); else show(cur);
    if (first) {
      const s = load();
      if (s && (s.dmg !== cur.dmg || s.hp !== cur.hp)) socket.emit('dev:set', s);   // 접속할 때마다 마지막 배율 복원
    }
  });
  socket.emit('dev:hello');   // 서버에 "나 개발자야?" 물어봄 (아니면 아무 응답 없음)
  return {};
}
