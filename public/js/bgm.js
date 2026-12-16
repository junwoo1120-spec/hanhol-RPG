// 배경음악: 음악 파일 없이 브라우저가 직접 만들어 연주해요 (Web Audio). 지형이 바뀌면 분위기가 부드럽게 바뀌어요.
// 직접 만든/구한 음악을 쓰고 싶으면 public/audio/ 폴더에 town.mp3 (또는 .ogg), field.mp3 ... (아래 MOODS 이름) 을 넣으면 그 파일이 우선이에요.
// M 키 또는 왼쪽 아래 버튼으로 켜고 끌 수 있어요.

const N = (n) => 440 * Math.pow(2, (n - 69) / 12);   // MIDI 번호 → 주파수

// 분위기별 설정: root(MIDI), scale(반음 간격), prog(코드 진행: 음계 칸 번호), bpm, wave(멜로디 음색), vol
const MOODS = {
  town:    { root: 60, scale: [0,2,4,5,7,9,11], prog: [0,4,5,3],    bpm: 84,  wave: 'triangle', arp: 2, vol: 1.0 },
  field:   { root: 62, scale: [0,2,4,5,7,9,11], prog: [0,3,4,0],    bpm: 96,  wave: 'triangle', arp: 2, vol: 1.0 },
  forest:  { root: 57, scale: [0,2,3,5,7,8,10], prog: [0,5,3,4],    bpm: 66,  wave: 'sine',     arp: 3, vol: 1.0 },
  desert:  { root: 62, scale: [0,1,4,5,7,8,11], prog: [0,0,3,0],    bpm: 78,  wave: 'triangle', arp: 2, vol: 0.95 },
  snow:    { root: 64, scale: [0,2,4,7,9,11,12], prog: [0,5,3,4],   bpm: 60,  wave: 'sine',     arp: 4, vol: 0.9 },
  volcano: { root: 52, scale: [0,1,3,5,6,8,10], prog: [0,1,0,4],    bpm: 100, wave: 'sawtooth', arp: 2, vol: 0.55 },
  cave:    { root: 55, scale: [0,2,3,5,7,8,10], prog: [0,3,0,5],    bpm: 54,  wave: 'sine',     arp: 4, vol: 0.9 },
  sea:     { root: 65, scale: [0,2,4,5,7,9,11], prog: [0,3,0,4],    bpm: 62,  wave: 'sine',     arp: 3, vol: 0.95 },
  boss:    { root: 50, scale: [0,2,3,5,7,8,10], prog: [0,0,5,4],    bpm: 112, wave: 'sawtooth', arp: 1, vol: 0.55 },
};
const ZONE_MOOD = {
  village: 'town', plain: 'field', rabbit: 'field', goblin: 'field', slime: 'field',
  forest: 'forest', gorilla: 'forest', rafflesia: 'forest', flytrap: 'forest', tribe: 'boss', orc: 'boss',
  desert: 'desert', jackal: 'desert', scorpion: 'desert', mummy: 'desert',
  snow: 'snow', icelake: 'snow', volcano: 'volcano', cave: 'cave', pyramid: 'cave', sea: 'sea',
};

let ctx = null, master = null, moodGain = null, timer = null, enabled = true, started = false;
let mood = 'town', pending = null, step = 0, nextT = 0, files = {}, curAudio = null, volume = 0.5;
try { enabled = localStorage.getItem('bgm_on') !== '0'; } catch (e) { /* 무시 */ }

function degree(m, d) {   // 음계 칸 번호 → MIDI (7음 넘어가면 옥타브 올림)
  const len = m.scale.length;
  return m.root + m.scale[((d % len) + len) % len] + 12 * Math.floor(d / len);
}

function tone(freq, t, dur, type, vol, dest) {
  const o = ctx.createOscillator(), g = ctx.createGain();
  o.type = type; o.frequency.value = freq;
  g.gain.setValueAtTime(0.0001, t);
  g.gain.linearRampToValueAtTime(vol, t + Math.min(0.25, dur * 0.3));
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g); g.connect(dest);
  o.start(t); o.stop(t + dur + 0.05);
}

function scheduleStep(m, t, s) {   // 한 박(8분음표 2개 = 1박) 단위로 연주 예약
  const beat = 60 / m.bpm, bar = Math.floor(s / 8), pos = s % 8;
  const chordRoot = m.prog[bar % m.prog.length];
  const out = moodGain;
  if (pos === 0) {   // 코드(패드): 화음 3개를 길게
    [0, 2, 4].forEach((k, i) => tone(N(degree(m, chordRoot + k) - 12), t, beat * 4 * 0.95, 'sine', 0.07 - i * 0.01, out));
    tone(N(degree(m, chordRoot) - 24), t, beat * 3.6, 'sine', 0.10, out);   // 낮은 베이스
  }
  if (pos === 4 && m.bpm > 90) tone(N(degree(m, chordRoot) - 24), t, beat * 1.5, 'sine', 0.08, out);
  if (pos % m.arp === 0) {   // 아르페지오(잔잔한 멜로디): 코드 음을 오르내림
    const pat = [0, 2, 4, 7, 4, 2, 5, 2];
    const d = chordRoot + pat[(s * 3 + bar) % pat.length];
    tone(N(degree(m, d)), t, beat * 1.4, m.wave, 0.055, out);
  }
  if (pos === 0 && bar % 2 === 1 && Math.random() < 0.7) {   // 가끔 높은 장식음
    tone(N(degree(m, chordRoot + 9)), t + beat * 0.5, beat * 2.2, 'sine', 0.045, out);
  }
}

function tick() {
  if (!ctx || ctx.state !== 'running') return;
  const m = MOODS[mood];
  const beat = 60 / m.bpm;
  while (nextT < ctx.currentTime + 0.6) {
    if (nextT < ctx.currentTime) nextT = ctx.currentTime + 0.05;
    scheduleStep(m, nextT, step);
    step++; nextT += beat * 0.5;
  }
}

function newMoodGain() {
  const g = ctx.createGain(); g.gain.value = 0.0001; g.connect(master); return g;
}

function applyMood(next) {   // 부드럽게 교체: 이전 소리는 줄이고 새 소리는 키워요
  if (!ctx || next === mood && moodGain) return;
  const t = ctx.currentTime;
  if (moodGain) { const old = moodGain; old.gain.cancelScheduledValues(t); old.gain.setValueAtTime(old.gain.value, t); old.gain.linearRampToValueAtTime(0.0001, t + 2.5); setTimeout(() => { try { old.disconnect(); } catch (e) { /* 무시 */ } }, 3000); }
  mood = next; step = 0; nextT = t + 0.3;
  moodGain = newMoodGain();
  moodGain.gain.linearRampToValueAtTime(MOODS[mood].vol, t + 2.5);
  playFile(mood);
}

// ---- 직접 넣은 음악 파일이 있으면 그걸 써요 (없으면 위의 자동 연주) ----
function probeFiles() {   // mp3 또는 ogg 파일이 있는지 확인
  Object.keys(MOODS).forEach((k) => {
    ['mp3', 'ogg'].forEach((ext) => {
      fetch('/audio/' + k + '.' + ext, { method: 'HEAD' }).then((r) => { if (r.ok && /audio|mpeg|ogg|octet/.test(r.headers.get('content-type') || '') && !files[k]) { files[k] = ext; if (k === mood) playFile(k); } }).catch(() => {});
    });
  });
}
function playFile(k) {
  if (curAudio) { const a = curAudio; let v = a.volume; const iv = setInterval(() => { v -= 0.05; if (v <= 0) { clearInterval(iv); a.pause(); } else a.volume = v; }, 120); curAudio = null; }
  if (!files[k] || !enabled) { if (moodGain) moodGain.gain.value = MOODS[k].vol; return; }
  const a = new Audio('/audio/' + k + '.' + files[k]); a.loop = true; a.volume = 0;
  a.play().then(() => { curAudio = a; let v = 0; const iv = setInterval(() => { v += 0.05; if (v >= volume) { a.volume = volume; clearInterval(iv); } else a.volume = v; }, 120); }).catch(() => {});
  if (moodGain) moodGain.gain.value = 0.0001;   // 파일을 쓰는 동안 자동 연주는 조용히
}

function ui() {
  if (document.getElementById('bgmBtn')) return;
  const b = document.createElement('button');
  b.id = 'bgmBtn'; b.title = '배경음악 (M)';
  b.style.cssText = 'position:fixed;left:10px;bottom:10px;z-index:25;width:38px;height:38px;border-radius:8px;border:2px solid #5a3a10;background:rgba(20,14,6,.72);color:#ffe9a0;font-size:18px;cursor:pointer;padding:0;line-height:1';
  const paint = () => { b.textContent = enabled ? '♪' : '✕'; b.style.opacity = enabled ? '1' : '.6'; };
  b.onclick = () => { setEnabled(!enabled); paint(); b.blur(); };
  paint(); document.body.appendChild(b);
  window.addEventListener('keydown', (e) => {
    if (e.key !== 'm' && e.key !== 'M') return;
    const t = e.target && e.target.tagName; if (t === 'INPUT' || t === 'TEXTAREA') return;
    setEnabled(!enabled); paint();
  });
}

function setEnabled(on) {
  enabled = on;
  try { localStorage.setItem('bgm_on', on ? '1' : '0'); } catch (e) { /* 무시 */ }
  if (!ctx) return;
  master.gain.cancelScheduledValues(ctx.currentTime);
  master.gain.linearRampToValueAtTime(on ? volume : 0.0001, ctx.currentTime + 0.4);
  if (curAudio) { if (on) curAudio.play().catch(() => {}); else curAudio.pause(); }
  else if (on) playFile(mood);
}

export const bgm = {
  start() {   // 버튼을 누른 순간(타이틀의 '게임 시작하기')에 한 번 불러요 — 브라우저 규칙상 클릭 뒤에만 소리가 나요
    ui();
    if (started) { if (ctx && ctx.state === 'suspended') ctx.resume(); return; }
    started = true;
    try {
      ctx = new (window.AudioContext || window.webkitAudioContext)();
      master = ctx.createGain(); master.gain.value = enabled ? volume : 0.0001;
      const comp = ctx.createDynamicsCompressor(); master.connect(comp); comp.connect(ctx.destination);
      moodGain = newMoodGain(); moodGain.gain.linearRampToValueAtTime(MOODS[mood].vol, ctx.currentTime + 2);
      nextT = ctx.currentTime + 0.3; probeFiles();
      timer = setInterval(tick, 200);
      document.addEventListener('visibilitychange', () => { if (!ctx) return; if (document.hidden) ctx.suspend(); else ctx.resume(); });
    } catch (e) { console.error('배경음악을 시작하지 못했어요:', e); }
  },
  zone(id) { const m = ZONE_MOOD[id]; if (m && m !== mood) { if (ctx) applyMood(m); else mood = m; } },
  mood(name) { if (MOODS[name]) this.zone(Object.keys(ZONE_MOOD).find((k) => ZONE_MOOD[k] === name)); },
};
