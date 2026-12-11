import * as THREE from 'three';

// ============================================================
// 직업 기본 스킬 이펙트 (강타 · 파이어볼 · 돌진) — 눈에 보이는 연출만 그려요. 피해·맞는 순간은 전부 서버가 정해요.
//  · 파이어볼: 플레이어 앞에 작은 빨간 마법진이 생기고(CHARGE 초), 그 안에서 불덩이가 날아가요.
//              불덩이는 밝은 노란 핵 + 주황·빨강 불꽃이 뒤로 길게 흘러 꼬리를 만드는 모양(참고 이미지의 혜성 같은 불덩이)이에요.
//  · 돌진(도적): 발밑에 자줏빛 룬 마법진이 돌며 조여들고, 돌진하는 순간 진홍·보라 빛줄기 + 그림자 분신 잔상 + 속도선 + X자 베기.
//  · 강타(검사): 위에서 아래로 번개처럼 떨어지는 금빛·흰빛 초승달 베기 + 땅에 닿을 때 부채꼴 충격파·갈라지는 땅·튀는 바위·불똥.
// 사용: const fx = createJobSkillFx(scene);  fx.fireball(x, y, z, ry, range, charge, speed);  fx.rushWind(x, y, z, ry, windup);
//       fx.rushDash(x0, z0, x1, z1, y);  fx.smash(x, y, z, ry);   매 프레임 fx.update(dt);
// ============================================================
export const JOB_FX = {
  FIRE_CHARGE: 0.5, FIRE_SPEED: 24,   // items.mjs 의 FIREBALL.CHARGE / SPEED 와 같게 (main.js 가 값을 넘겨줘요)
  CIRCLE_R: 0.7, CIRCLE_AHEAD: 1.5, CIRCLE_H: 1.6,   // 마법진 반지름 · 몸 앞 거리 · 높이
};

const rnd = (a, b) => a + Math.random() * (b - a);
const clamp01 = (x) => Math.min(1, Math.max(0, x));

// ---------- 텍스처 (코드로 한 번만) ----------
let TEX = null;
function tex() {
  if (TEX) return TEX;
  TEX = {};
  const mk = (S, draw) => {
    const c = document.createElement('canvas');
    c.width = c.height = S;
    draw(c.getContext('2d'), S);
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    return t;
  };
  // 불꽃 한 점: 가운데 하얀 노랑 → 주황 → 투명한 빨강 (색은 스프라이트 color 로 한 번 더 곱해요)
  TEX.fire = mk(128, (g, S) => {
    const r = g.createRadialGradient(S / 2, S / 2, 0, S / 2, S / 2, S / 2);
    r.addColorStop(0, 'rgba(255,255,235,1)');
    r.addColorStop(0.25, 'rgba(255,224,120,0.95)');
    r.addColorStop(0.55, 'rgba(255,140,30,0.6)');
    r.addColorStop(1, 'rgba(200,40,0,0)');
    g.fillStyle = r; g.fillRect(0, 0, S, S);
  });
  TEX.soft = mk(64, (g, S) => {   // 먼지용 하얀 부드러운 점
    const r = g.createRadialGradient(S / 2, S / 2, 0, S / 2, S / 2, S / 2);
    r.addColorStop(0, 'rgba(255,255,255,0.9)'); r.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = r; g.fillRect(0, 0, S, S);
  });
  TEX.glow = mk(128, (g, S) => {
    const r = g.createRadialGradient(S / 2, S / 2, 0, S / 2, S / 2, S / 2);
    r.addColorStop(0, 'rgba(255,170,60,0.85)');
    r.addColorStop(0.4, 'rgba(255,90,20,0.38)');
    r.addColorStop(1, 'rgba(255,40,0,0)');
    g.fillStyle = r; g.fillRect(0, 0, S, S);
  });
  // 작은 빨간 마법진: 이중 원 + 별 모양 + 룬 점
  TEX.circle = mk(256, (g, S) => {
    const c = S / 2;
    g.clearRect(0, 0, S, S);
    const glow = g.createRadialGradient(c, c, 10, c, c, c);
    glow.addColorStop(0, 'rgba(255,60,30,0.28)');
    glow.addColorStop(0.85, 'rgba(255,40,20,0.18)');
    glow.addColorStop(1, 'rgba(255,0,0,0)');
    g.fillStyle = glow; g.fillRect(0, 0, S, S);
    g.strokeStyle = 'rgba(255,70,50,1)';
    g.shadowColor = '#ff2a10'; g.shadowBlur = 10;
    g.lineWidth = 6; g.beginPath(); g.arc(c, c, c * 0.92, 0, Math.PI * 2); g.stroke();
    g.lineWidth = 3; g.beginPath(); g.arc(c, c, c * 0.78, 0, Math.PI * 2); g.stroke();
    g.lineWidth = 4;
    g.beginPath();   // 별 (오각 별, 한 번에 이어 그리기)
    for (let i = 0; i <= 5; i++) {
      const a = -Math.PI / 2 + ((i * 2) % 5) * (Math.PI * 2 / 5);
      const x = c + Math.cos(a) * c * 0.74, y = c + Math.sin(a) * c * 0.74;
      if (i === 0) g.moveTo(x, y); else g.lineTo(x, y);
    }
    g.stroke();
    g.lineWidth = 2;
    for (let i = 0; i < 16; i++) {   // 바깥 눈금(룬)
      const a = (i / 16) * Math.PI * 2;
      g.beginPath();
      g.moveTo(c + Math.cos(a) * c * 0.78, c + Math.sin(a) * c * 0.78);
      g.lineTo(c + Math.cos(a) * c * 0.9, c + Math.sin(a) * c * 0.9);
      g.stroke();
    }
    g.shadowBlur = 0;
    g.fillStyle = 'rgba(255,200,150,0.95)';
    g.beginPath(); g.arc(c, c, 9, 0, Math.PI * 2); g.fill();
  });
  // 흰 초승달 베기 (강타): 가운데가 두껍고 끝이 가는 호
  TEX.crescent = mk(256, (g, S) => {
    g.clearRect(0, 0, S, S);
    const c = S / 2;
    g.shadowColor = '#fff4c8'; g.shadowBlur = 16;
    for (const [w, a] of [[26, 0.35], [14, 0.8], [6, 1]]) {
      g.strokeStyle = 'rgba(255,255,255,' + a + ')';
      g.lineWidth = w;
      g.lineCap = 'round';
      g.beginPath();
      g.arc(c, c + S * 0.18, S * 0.42, Math.PI * 1.08, Math.PI * 1.92);
      g.stroke();
    }
    g.shadowBlur = 0;
  });
  // 먼지 고리·잔상 줄기용 부드러운 띠
  TEX.streak = mk(128, (g, S) => {
    const gr = g.createLinearGradient(0, 0, S, 0);
    gr.addColorStop(0, 'rgba(255,60,60,0)');
    gr.addColorStop(0.5, 'rgba(255,120,120,0.75)');
    gr.addColorStop(1, 'rgba(255,230,230,0.95)');
    g.fillStyle = gr; g.fillRect(0, 0, S, S);
    const vg = g.createLinearGradient(0, 0, 0, S);
    vg.addColorStop(0, 'rgba(0,0,0,1)'); vg.addColorStop(0.5, 'rgba(0,0,0,0)'); vg.addColorStop(1, 'rgba(0,0,0,1)');
    g.globalCompositeOperation = 'destination-out';
    g.fillStyle = vg; g.fillRect(0, 0, S, S);
  });
  // ---- 새 이펙트용 텍스처 (검사 강타 · 도적 돌진) ----
  // 호 모양 띠를 가로지르는 그라데이션: 안쪽(v=0)은 투명한 주황 → 가운데 금빛 → 바깥쪽(v=1)은 하얗게 번쩍이는 날
  TEX.slashBand = mk(128, (g, S) => {
    const gr = g.createLinearGradient(0, 0, 0, S);
    gr.addColorStop(0.00, 'rgba(255,110,20,0)');
    gr.addColorStop(0.28, 'rgba(255,150,40,0.55)');
    gr.addColorStop(0.60, 'rgba(255,214,110,0.95)');
    gr.addColorStop(0.86, 'rgba(255,252,225,1)');
    gr.addColorStop(1.00, 'rgba(255,255,255,0.35)');
    g.fillStyle = gr; g.fillRect(0, 0, S, S);
  });
  // 푸른 흰빛 칼날 띠 (강타 안쪽 얇은 핵)
  TEX.slashCore = mk(64, (g, S) => {
    const gr = g.createLinearGradient(0, 0, 0, S);
    gr.addColorStop(0.0, 'rgba(120,200,255,0)');
    gr.addColorStop(0.55, 'rgba(190,235,255,0.9)');
    gr.addColorStop(0.9, 'rgba(255,255,255,1)');
    gr.addColorStop(1.0, 'rgba(255,255,255,0)');
    g.fillStyle = gr; g.fillRect(0, 0, S, S);
  });
  // 땅에 퍼지는 충격 부채꼴: 가운데는 옅고 가장자리 쪽이 환하게 빛나는 고리
  TEX.fanGlow = mk(256, (g, S) => {
    const c = S / 2;
    const r = g.createRadialGradient(c, c, 0, c, c, c);
    r.addColorStop(0.00, 'rgba(255,190,70,0.10)');
    r.addColorStop(0.55, 'rgba(255,140,40,0.30)');
    r.addColorStop(0.86, 'rgba(255,225,150,0.85)');
    r.addColorStop(0.96, 'rgba(255,255,235,1)');
    r.addColorStop(1.00, 'rgba(255,255,255,0)');
    g.fillStyle = r; g.fillRect(0, 0, S, S);
  });
  // 길쭉하게 빛나는 한 줄 (땅 갈라짐 · 속도선 · X자 베기)
  TEX.lens = mk(128, (g, S) => {
    g.clearRect(0, 0, S, S);
    g.save(); g.translate(S / 2, S / 2); g.scale(1, 0.12);
    const r = g.createRadialGradient(0, 0, 0, 0, 0, S / 2);
    r.addColorStop(0, 'rgba(255,255,255,1)'); r.addColorStop(0.35, 'rgba(255,255,255,0.8)'); r.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = r; g.beginPath(); g.arc(0, 0, S / 2, 0, Math.PI * 2); g.fill();
    g.restore();
  });
  // 도적 룬 마법진: 이중 원 + 단검 모양 십자 + 룬 눈금 (자색·진홍)
  TEX.rune = mk(256, (g, S) => {
    const c = S / 2;
    g.clearRect(0, 0, S, S);
    const glow = g.createRadialGradient(c, c, 8, c, c, c);
    glow.addColorStop(0, 'rgba(190,40,90,0.30)'); glow.addColorStop(0.8, 'rgba(120,30,200,0.18)'); glow.addColorStop(1, 'rgba(80,0,160,0)');
    g.fillStyle = glow; g.fillRect(0, 0, S, S);
    g.shadowColor = '#b02aff'; g.shadowBlur = 10;
    g.strokeStyle = 'rgba(255,90,140,1)'; g.lineWidth = 5;
    g.beginPath(); g.arc(c, c, c * 0.93, 0, Math.PI * 2); g.stroke();
    g.strokeStyle = 'rgba(190,110,255,1)'; g.lineWidth = 3;
    g.beginPath(); g.arc(c, c, c * 0.78, 0, Math.PI * 2); g.stroke();
    g.strokeStyle = 'rgba(255,120,170,1)'; g.lineWidth = 4;
    for (let i = 0; i < 4; i++) {   // 단검 네 자루가 안쪽을 향하는 모양
      const a = i * Math.PI / 2;
      const ca = Math.cos(a), sa = Math.sin(a), px2 = -sa, py2 = ca;
      g.beginPath();
      g.moveTo(c + ca * c * 0.74, c + sa * c * 0.74);
      g.lineTo(c + ca * c * 0.16 + px2 * 7, c + sa * c * 0.16 + py2 * 7);
      g.lineTo(c + ca * c * 0.10, c + sa * c * 0.10);
      g.lineTo(c + ca * c * 0.16 - px2 * 7, c + sa * c * 0.16 - py2 * 7);
      g.closePath(); g.stroke();
    }
    g.lineWidth = 2;
    for (let i = 0; i < 24; i++) {
      const a = (i / 24) * Math.PI * 2, r0 = c * (i % 2 ? 0.82 : 0.78), r1 = c * 0.9;
      g.beginPath(); g.moveTo(c + Math.cos(a) * r0, c + Math.sin(a) * r0); g.lineTo(c + Math.cos(a) * r1, c + Math.sin(a) * r1); g.stroke();
    }
    g.shadowBlur = 0;
    g.fillStyle = 'rgba(255,200,230,0.95)'; g.beginPath(); g.arc(c, c, 8, 0, Math.PI * 2); g.fill();
  });
  return TEX;
}

// 호(초승달) 모양 띠: 위(=0)에서 앞(+) 쪽으로 도는 세로 호. 양 끝은 뾰족하고 가운데가 두꺼워요 (재질: 띠를 가로지르는 그라데이션)
function arcBand(segs) {
  const geo = new THREE.BufferGeometry();
  const pos = new Float32Array((segs + 1) * 2 * 3), uv = new Float32Array((segs + 1) * 2 * 2), idx = [];
  for (let i = 0; i < segs; i++) { const a = i * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
  for (let i = 0; i <= segs; i++) { const u = i / segs; uv[i * 4] = u; uv[i * 4 + 1] = 0; uv[i * 4 + 2] = u; uv[i * 4 + 3] = 1; }
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  geo.setIndex(idx);
  geo.userData.segs = segs;
  return geo;
}
// phi0(꼬리) → phi1(머리) 각도(라디안, 위=0, 앞=+)까지 호를 다시 그려요. 머리 쪽이 더 두꺼워요
function setArcBand(geo, cy, cz, R, w, phi0, phi1) {
  const p = geo.attributes.position.array, segs = geo.userData.segs;
  for (let i = 0; i <= segs; i++) {
    const u = i / segs, phi = phi0 + (phi1 - phi0) * u;
    const tp = Math.pow(Math.sin(Math.PI * u), 0.65) * (0.45 + 0.55 * u);
    const rin = R - w * tp * 0.8, rout = R + w * tp * 0.2, s = Math.sin(phi), c = Math.cos(phi);
    p[i * 6] = 0; p[i * 6 + 1] = cy + rin * c; p[i * 6 + 2] = cz + rin * s;
    p[i * 6 + 3] = 0; p[i * 6 + 4] = cy + rout * c; p[i * 6 + 5] = cz + rout * s;
  }
  geo.attributes.position.needsUpdate = true;
}

export function createJobSkillFx(scene) {
  const T = tex();
  const live = [];   // { update(dt) -> false 면 끝 }
  const add = (o) => { o.userData.keepInCave = true; scene.add(o); return o; };   // 동굴 안에서도 보이게
  const spriteMat = (map, color = 0xffffff, op = 1) => new THREE.SpriteMaterial({ map, color, blending: THREE.AdditiveBlending, transparent: true, depthWrite: false, opacity: op });

  // ---------- 파이어볼 ----------
  // range = 서버가 알려준 날아갈 거리 (가장 가까운 목표까지). charge/speed 는 items.mjs 의 값
  function fireball(x, y, z, ry, range, charge = JOB_FX.FIRE_CHARGE, speed = JOB_FX.FIRE_SPEED) {
    const dx = Math.sin(ry), dz = Math.cos(ry);
    const cy = y + JOB_FX.CIRCLE_H;
    const cx = x + dx * JOB_FX.CIRCLE_AHEAD, cz = z + dz * JOB_FX.CIRCLE_AHEAD;

    // 1) 마법진: 몸 앞에서 정면을 보고 서 있는 작은 빨간 원. 점점 커지며 돌고, 불덩이가 나가면 빠르게 사라져요
    const circle = new THREE.Mesh(
      new THREE.PlaneGeometry(JOB_FX.CIRCLE_R * 2, JOB_FX.CIRCLE_R * 2),
      new THREE.MeshBasicMaterial({ map: T.circle, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, opacity: 0 })
    );
    circle.position.set(cx, cy, cz);
    circle.rotation.y = ry;   // 평면의 앞면이 +Z 이므로 바라보는 방향과 같게
    add(circle);
    const cGlow = new THREE.Sprite(spriteMat(T.glow, 0xff3a1a, 0));
    cGlow.position.set(cx, cy, cz);
    cGlow.scale.setScalar(JOB_FX.CIRCLE_R * 3.2);
    add(cGlow);
    let ct = 0;
    live.push({
      update(dt) {
        ct += dt;
        const u = clamp01(ct / charge);
        const grow = ct < charge ? 0.35 + 0.65 * (1 - Math.pow(1 - u, 2)) : 1 + (ct - charge) * 1.5;
        circle.scale.setScalar(grow);
        circle.rotation.z -= dt * 3.2;   // 천천히 돌아요
        const fade = ct < charge ? clamp01(ct / 0.12) : clamp01(1 - (ct - charge) / 0.18);
        circle.material.opacity = fade;
        cGlow.material.opacity = fade * (0.55 + 0.45 * Math.sin(ct * 30));
        cGlow.scale.setScalar(JOB_FX.CIRCLE_R * 3.2 * grow);
        if (ct > charge + 0.2) {
          scene.remove(circle); scene.remove(cGlow);
          circle.geometry.dispose(); circle.material.dispose(); cGlow.material.dispose();
          return false;
        }
        return true;
      },
    });

    // 2) 불덩이: charge 초 뒤에 마법진 한가운데서 나가요
    setTimeout(() => {
      const head = new THREE.Group();
      const core = new THREE.Sprite(spriteMat(T.fire, 0xfff2c0, 1)); core.scale.setScalar(0.85);
      const mid = new THREE.Sprite(spriteMat(T.fire, 0xff9a2a, 0.9)); mid.scale.setScalar(1.45);
      const halo = new THREE.Sprite(spriteMat(T.glow, 0xff5a1a, 0.85)); halo.scale.setScalar(3.1);
      head.add(halo, mid, core);
      head.position.set(cx, cy, cz);
      add(head);
      const left0 = Number.isFinite(range) ? Math.max(0.5, range - JOB_FX.CIRCLE_AHEAD) : 40;
      let left = Math.min(60, left0), life = 0, emit = 0;
      const puffs = [];
      const ball = {
        update(dt) {
          life += dt;
          const step = Math.min(speed * dt, left);
          head.position.x += dx * step; head.position.z += dz * step;
          head.position.y = cy - Math.min(0.5, life * 0.35);   // 아주 살짝만 가라앉아요
          left -= step;
          const fl = 1 + Math.sin(life * 55) * 0.09;
          core.scale.setScalar(0.85 * fl); mid.scale.setScalar(1.45 * fl * (1 + Math.sin(life * 31) * 0.07)); halo.scale.setScalar(3.1 * fl);
          // 불꽃 꼬리: 매 프레임 여러 점을 뒤에 흘려요 (처음엔 노랑 → 주황 → 짙은 빨강, 위로 살짝 피어오르며 사라짐)
          emit += dt * 120;
          while (emit >= 1) {
            emit -= 1;
            const s = new THREE.Sprite(spriteMat(T.fire, 0xffd060, 0.9));
            const back = Math.random() * step;   // 이번 프레임에 지나온 길 위에서 골고루
            s.position.set(head.position.x - dx * back + rnd(-0.12, 0.12), head.position.y + rnd(-0.12, 0.12), head.position.z - dz * back + rnd(-0.12, 0.12));
            const sc = rnd(0.55, 1.0);
            add(s);
            puffs.push({ s, age: 0, life: rnd(0.32, 0.55), sc, vy: rnd(0.4, 1.4), vx: rnd(-0.5, 0.5), vz: rnd(-0.5, 0.5) });
          }
          if (left <= 0) {
            explode(head.position.x, head.position.y, head.position.z);
            scene.remove(head);
            [core, mid, halo].forEach((sp) => sp.material.dispose());
            return false;
          }
          return true;
        },
      };
      live.push(ball);
      live.push({   // 꼬리 점들 갱신 (불덩이가 사라져도 남은 점이 다 꺼질 때까지)
        update(dt) {
          for (let i = puffs.length - 1; i >= 0; i--) {
            const p = puffs[i];
            p.age += dt;
            const u = p.age / p.life;
            if (u >= 1) { scene.remove(p.s); p.s.material.dispose(); puffs.splice(i, 1); continue; }
            p.s.position.x += p.vx * dt; p.s.position.y += p.vy * dt; p.s.position.z += p.vz * dt;
            p.s.scale.setScalar(p.sc * (1 + u * 0.9) * (1 - u * 0.45));
            p.s.material.opacity = 0.9 * (1 - u) * (1 - u * 0.3);
            p.s.material.color.setHex(u < 0.3 ? 0xffd060 : u < 0.65 ? 0xff7a1c : 0xc0300a);
          }
          return puffs.length > 0 || ball !== null && left > 0;
        },
      });
    }, charge * 1000);
  }

  // 불덩이가 맞았을 때 작은 폭발 (주황 점들이 퍼짐 + 둥근 섬광)
  function explode(x, y, z) {
    const flash = new THREE.Sprite(spriteMat(T.fire, 0xffe9a0, 1));
    flash.position.set(x, y, z); add(flash);
    const parts = [];
    for (let i = 0; i < 16; i++) {
      const s = new THREE.Sprite(spriteMat(T.fire, i % 3 ? 0xff8a20 : 0xffd060, 0.95));
      s.position.set(x, y, z); add(s);
      const a = rnd(0, Math.PI * 2), e = rnd(-0.4, 1), sp = rnd(3, 7);
      parts.push({ s, vx: Math.cos(a) * sp, vy: e * sp, vz: Math.sin(a) * sp, sc: rnd(0.4, 0.8) });
    }
    let t = 0;
    live.push({
      update(dt) {
        t += dt;
        const u = t / 0.45;
        flash.scale.setScalar(1 + u * 4.5); flash.material.opacity = Math.max(0, 1 - u * 1.4);
        for (const p of parts) {
          p.s.position.x += p.vx * dt; p.s.position.y += p.vy * dt; p.s.position.z += p.vz * dt;
          p.vx *= 0.93; p.vy *= 0.93; p.vz *= 0.93;
          p.s.scale.setScalar(p.sc * (1 - u * 0.6)); p.s.material.opacity = Math.max(0, 0.95 * (1 - u));
        }
        if (u >= 1) {
          scene.remove(flash); flash.material.dispose();
          for (const p of parts) { scene.remove(p.s); p.s.material.dispose(); }
          return false;
        }
        return true;
      },
    });
  }

  // ---------- 공통 도우미 ----------
  const addMat = (map, color = 0xffffff, op = 1) => new THREE.MeshBasicMaterial({ map, color, transparent: true, opacity: op, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide });
  const kill = (o) => { scene.remove(o); o.traverse((c) => { if (c.geometry) c.geometry.dispose(); if (c.material) c.material.dispose(); }); };
  const spark = (parent, x, y, z, color, size, vx, vy, vz, life, list) => {   // 반짝이는 불똥 한 알
    const s = new THREE.Sprite(spriteMat(T.fire, color, 1)); s.scale.setScalar(size); s.position.set(x, y, z);
    parent.add(s); list.push({ s, size, vx, vy, vz, life, t: 0 });
  };
  const stepSparks = (list, dt, grav = 9) => {
    for (const p of list) {
      p.t += dt;
      const k = clamp01(p.t / p.life);
      p.vy -= grav * dt; p.vx *= 1 - 1.6 * dt; p.vz *= 1 - 1.6 * dt;
      p.s.position.x += p.vx * dt; p.s.position.y = Math.max(0.05, p.s.position.y + p.vy * dt); p.s.position.z += p.vz * dt;
      p.s.material.opacity = 1 - k; p.s.scale.setScalar(Math.max(0.01, p.size * (1 - 0.7 * k)));
    }
  };

  // ---------- 돌진 (도적) ----------
  // 자세를 잡는 동안(windup 초): 발밑에서 자줏빛 룬 마법진이 돌며 조여들고, 진홍·보라 기운이 소용돌이쳐 올라와요. 마지막 순간엔 칼날 빛이 번쩍!
  function rushWind(x, y, z, ry, windup = 0.5) {
    const root = new THREE.Group();
    root.position.set(x, y, z); root.rotation.y = ry;
    add(root);
    const rune = new THREE.Mesh(new THREE.PlaneGeometry(3.6, 3.6), addMat(T.rune, 0xffffff, 0));
    rune.rotation.x = -Math.PI / 2; rune.position.y = 0.07; root.add(rune);
    const ring = new THREE.Mesh(new THREE.RingGeometry(0.62, 0.82, 48), addMat(null, 0xff3a6a, 0));
    ring.rotation.x = -Math.PI / 2; ring.position.y = 0.09; root.add(ring);
    const aura = new THREE.Sprite(spriteMat(T.glow, 0xc02a8a, 0)); aura.position.y = 1.25; aura.scale.setScalar(2.4); root.add(aura);
    const motes = [];
    for (let i = 0; i < 22; i++) {
      const s = new THREE.Sprite(spriteMat(T.fire, i % 2 ? 0xa83cff : 0xff2a5c, 0.9)); s.scale.setScalar(rnd(0.2, 0.36));
      root.add(s);
      motes.push({ s, a: rnd(0, Math.PI * 2), r: rnd(1.3, 2.4), h: rnd(0.05, 0.5), vh: rnd(1.4, 3.4) });
    }
    const lines = [];   // 뒤로 길게 끌리는 바람줄
    for (let i = 0; i < 9; i++) {
      const geo = new THREE.PlaneGeometry(rnd(1.8, 3.4), rnd(0.07, 0.14)); geo.rotateX(-Math.PI / 2); geo.rotateY(Math.PI / 2);
      const m = new THREE.Mesh(geo, addMat(T.lens, i % 3 ? 0xff6aa0 : 0xc58bff, 0));
      m.position.set(rnd(-1.1, 1.1), rnd(0.3, 2.0), rnd(-2.6, -1.0)); root.add(m);
      lines.push(m);
    }
    const glints = [];
    for (let i = 0; i < 3; i++) {   // 칼날이 번쩍이는 X자 반짝임
      const s = new THREE.Sprite(spriteMat(T.lens, 0xffe6f2, 0)); s.material.rotation = rnd(-1, 1);
      s.position.set(rnd(-0.7, 0.7), rnd(0.8, 1.9), rnd(-0.3, 0.9)); s.scale.set(2.2, 2.2, 1); root.add(s);
      glints.push(s);
    }
    let t = 0;
    live.push({
      update(dt) {
        t += dt;
        const u = clamp01(t / windup);
        rune.rotation.z += dt * (2 + 8 * u);
        rune.scale.setScalar(1.35 - 0.55 * u);
        rune.material.opacity = Math.min(1, u * 3) * (u > 0.9 ? (1 - u) * 10 + 0.2 : 1);
        ring.scale.setScalar(2.8 - 2.0 * u); ring.material.opacity = 0.15 + 0.7 * u;
        aura.material.opacity = 0.25 + 0.55 * u; aura.scale.setScalar(2.2 + 0.9 * Math.sin(t * 26));
        for (const m of motes) {
          const r = m.r * (1 - u * 0.88), a = m.a + u * 7;
          m.s.position.set(Math.cos(a) * r, m.h + m.vh * u * u * 0.5, Math.sin(a) * r);
          m.s.material.opacity = 0.9 * Math.min(1, u * 4) * (1 - Math.max(0, u - 0.85) * 6);
        }
        lines.forEach((m, i) => { const k = clamp01(u * 1.3 - i * 0.03); m.material.opacity = 0.7 * k; m.scale.z = 0.4 + k; });
        glints.forEach((s, i) => { const k = clamp01((u - 0.55 - i * 0.12) / 0.2); s.material.opacity = k > 0 && k < 1 ? 1 - Math.abs(k - 0.4) * 1.2 : 0; s.scale.set(1 + 2.6 * k, 1 + 2.6 * k, 1); });
        if (t >= windup + 0.05) { scene.remove(root); root.traverse((c) => { if (c.geometry) c.geometry.dispose(); if (c.material) c.material.dispose(); }); return false; }
        return true;
      },
    });
  }

  // 돌진하는 순간: 지나간 길 위로 진홍·보라 빛줄기 + 그림자 분신 잔상 + 속도선 + 흙먼지, 도착점엔 X자 베기와 충격파
  function rushDash(x0, z0, x1, z1, y) {
    const len = Math.hypot(x1 - x0, z1 - z0);
    if (len < 0.5) return;
    const ang = Math.atan2(x1 - x0, z1 - z0);
    const ux = (x1 - x0) / len, uz = (z1 - z0) / len;
    const root = new THREE.Group(); add(root);
    const ribbons = [];
    const mkRibbon = (w, h, col, op) => {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(len, w), addMat(T.streak, col, op));
      m.position.set((x0 + x1) / 2, y + h, (z0 + z1) / 2);
      m.rotation.order = 'YXZ'; m.rotation.y = ang - Math.PI / 2;   // 평면의 가로(X)축을 이동 방향에 맞춤
      root.add(m); ribbons.push({ m, op });
    };
    mkRibbon(0.9, 0.5, 0xff2a5c, 0.85); mkRibbon(0.45, 1.1, 0xffe9f2, 0.95); mkRibbon(0.7, 1.55, 0xa04cff, 0.75); mkRibbon(0.35, 1.9, 0xff7aa8, 0.6);
    const ghosts = [], GN = 7;   // 그림자 분신: 달려온 길에 한 줄로 서 있다가 차례로 사라져요
    const gMat = (c) => new THREE.MeshBasicMaterial({ color: c, transparent: true, opacity: 0.5, blending: THREE.AdditiveBlending, depthWrite: false });
    for (let i = 0; i < GN; i++) {
      const f = (i + 0.35) / GN, g = new THREE.Group(), mat = gMat(i % 2 ? 0xff3a78 : 0xa04cff);
      const body = new THREE.Mesh(new THREE.CylinderGeometry(0.34, 0.26, 1.15, 8), mat); body.position.y = 1.15;
      const head = new THREE.Mesh(new THREE.SphereGeometry(0.27, 8, 6), mat); head.position.y = 1.95;
      const legL = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.1, 0.9, 6), mat); legL.position.set(-0.17, 0.45, 0.25); legL.rotation.x = -0.5;
      const legR = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.1, 0.9, 6), mat); legR.position.set(0.17, 0.45, -0.2); legR.rotation.x = 0.5;
      g.add(body, head, legL, legR);
      g.position.set(x0 + (x1 - x0) * f, y, z0 + (z1 - z0) * f); g.rotation.y = ang; g.rotation.x = 0.45;
      root.add(g); ghosts.push({ g, mat, life: 0.2 + 0.05 * i });
    }
    const streaks = [];   // 속도선
    for (let i = 0; i < 16; i++) {
      const L = rnd(2.2, 5.5), geo = new THREE.PlaneGeometry(L, rnd(0.06, 0.16)); geo.rotateX(-Math.PI / 2);
      const m = new THREE.Mesh(geo, addMat(T.lens, i % 3 ? 0xffc0d8 : 0xc58bff, 0.9));
      const f = rnd(0.05, 1), off = rnd(-1.5, 1.5);
      m.position.set(x0 + (x1 - x0) * f - uz * off, y + rnd(0.2, 2.2), z0 + (z1 - z0) * f + ux * off);
      m.rotation.y = ang - Math.PI / 2; root.add(m); streaks.push({ m, life: rnd(0.22, 0.4) });
    }
    const puffs = [];   // 지나간 길의 흙먼지
    for (let i = 0; i < 18; i++) {
      const f = rnd(0, 1), s = new THREE.Sprite(new THREE.SpriteMaterial({ map: T.soft, color: 0xd7c8ac, transparent: true, opacity: 0.55, depthWrite: false }));
      s.position.set(x0 + (x1 - x0) * f + rnd(-0.7, 0.7), y + 0.2, z0 + (z1 - z0) * f + rnd(-0.7, 0.7)); s.scale.setScalar(rnd(0.7, 1.3));
      root.add(s); puffs.push({ s, vy: rnd(0.6, 1.6), vx: rnd(-0.6, 0.6), vz: rnd(-0.6, 0.6), g: rnd(0.9, 1.5) });
    }
    // 도착점: 충격파 고리 + X자 베기 + 번쩍임 + 불똥
    const ring = new THREE.Mesh(new THREE.RingGeometry(0.4, 0.62, 40), addMat(null, 0xff5a8a, 0.95));
    ring.rotation.x = -Math.PI / 2; ring.position.set(x1, y + 0.1, z1); root.add(ring);
    const ring2 = new THREE.Mesh(new THREE.RingGeometry(0.3, 0.42, 40), addMat(null, 0xc58bff, 0.85));
    ring2.rotation.x = -Math.PI / 2; ring2.position.set(x1, y + 0.12, z1); root.add(ring2);
    const xs = [];
    for (const r of [0.75, -0.75]) {
      const s = new THREE.Sprite(spriteMat(T.lens, 0xffffff, 1)); s.material.rotation = r; s.position.set(x1, y + 1.15, z1); s.scale.set(1, 1, 1);
      root.add(s); xs.push(s);
    }
    const flash = new THREE.Sprite(spriteMat(T.glow, 0xff8ab0, 1)); flash.position.set(x1, y + 1.1, z1); root.add(flash);
    const sparks = [];
    for (let i = 0; i < 22; i++) { const a = rnd(0, Math.PI * 2), sp = rnd(3, 8); spark(root, x1, y + rnd(0.4, 1.6), z1, i % 2 ? 0xff5a88 : 0xd9a8ff, rnd(0.22, 0.4), Math.cos(a) * sp, rnd(1, 5), Math.sin(a) * sp, rnd(0.35, 0.6), sparks); }
    let t = 0;
    live.push({
      update(dt) {
        t += dt;
        const u = t / 0.6;
        ribbons.forEach((r, i) => { r.m.material.opacity = Math.max(0, r.op * (1 - t / (0.38 + 0.04 * i))); r.m.scale.y = Math.max(0.05, 1 - t * 1.4); });
        for (const gh of ghosts) { gh.mat.opacity = Math.max(0, 0.5 * (1 - t / gh.life)); gh.g.visible = gh.mat.opacity > 0.01; }
        for (const s of streaks) { const k = clamp01(t / s.life); s.m.material.opacity = 0.9 * (1 - k); s.m.scale.x = Math.max(0.02, 1 - k * 0.9); }
        for (const p of puffs) { p.s.position.x += p.vx * dt; p.s.position.y += p.vy * dt; p.s.position.z += p.vz * dt; p.vy -= p.g * dt * 0.6; p.s.scale.multiplyScalar(1 + dt * 1.4); p.s.material.opacity = Math.max(0, 0.55 * (1 - u * 1.2)); }
        ring.scale.setScalar(1 + t * 16); ring.material.opacity = Math.max(0, 0.95 * (1 - t / 0.45));
        ring2.scale.setScalar(1 + t * 10); ring2.material.opacity = Math.max(0, 0.85 * (1 - t / 0.35));
        xs.forEach((s) => { const k = clamp01(t / 0.3); s.scale.set(2 + 5.5 * Math.min(1, k * 3), 0.9, 1); s.material.opacity = Math.max(0, 1 - k); });
        const fk = clamp01(t / 0.2); flash.scale.setScalar(5.5 * (1 - fk) + 0.3); flash.material.opacity = 1 - fk;
        stepSparks(sparks, dt, 10);
        if (t >= 0.62) { scene.remove(root); root.traverse((c) => { if (c.geometry) c.geometry.dispose(); if (c.material) c.material.dispose(); }); return false; }
        return true;
      },
    });
  }

  // ---------- 강타 (검사) ----------
  // 검이 위에서 아래로 번개처럼 떨어지는 금빛·흰빛 초승달 베기 (서버 SMASH.DELAY 0.36초에 땅에 닿아요)
  // → 땅에 닿는 순간: 부채꼴 충격파 + 갈라지는 땅 + 튀어 오르는 바위 + 불똥 + 번쩍이는 베기 줄기
  const HIT_AT = 0.36;
  const SLASH = { R: 3.0, PIV_Y: 1.8, PIV_Z: 0.1, YAW: 0.55, PHI0: -1.05, PHI1: 2.15, TRAIL: 1.35, SEG: 30 };
  function smash(x, y, z, ry) {
    const root = new THREE.Group();
    root.position.set(x, y, z); root.rotation.y = ry;
    add(root);
    // 베기 호는 정면 평면이 아니라 살짝 비스듬히(YAW) 세워서, 뒤에서 보는 카메라에도 초승달 모양이 보이게 해요 (땅에 닿는 점은 정면에 맞춤)
    const slashHolder = new THREE.Group();
    const endZ = SLASH.PIV_Z + SLASH.R * Math.sin(SLASH.PHI1) * 0.95;
    slashHolder.rotation.y = SLASH.YAW;
    slashHolder.position.set(-Math.sin(SLASH.YAW) * endZ, 0, endZ - Math.cos(SLASH.YAW) * endZ);
    root.add(slashHolder);
    const layers = [
      { geo: arcBand(SLASH.SEG), w: 2.2, color: 0xff7a1a, op: 0.5, map: T.slashBand, dR: 0.2 },
      { geo: arcBand(SLASH.SEG), w: 1.25, color: 0xffffff, op: 1, map: T.slashBand, dR: 0 },
      { geo: arcBand(SLASH.SEG), w: 0.45, color: 0xcfeeff, op: 1, map: T.slashCore, dR: 0.06 },
    ];
    for (const L of layers) { L.mesh = new THREE.Mesh(L.geo, addMat(L.map, L.color, 0)); L.mesh.frustumCulled = false; slashHolder.add(L.mesh); }

    const fan = new THREE.Mesh(new THREE.CircleGeometry(4.7, 48, -Math.PI / 2 - Math.PI / 3, Math.PI * 2 / 3), addMat(T.fanGlow, 0xffb050, 0));   // 실제 맞는 범위(앞쪽 120° 부채꼴)
    fan.rotation.x = -Math.PI / 2; fan.position.y = 0.08; root.add(fan);
    const cracks = [];   // 부채꼴 안쪽으로 번져 가는 갈라진 땅 틈 (주황빛)
    for (let i = 0; i < 9; i++) {
      const L = rnd(2.4, 4.5), geo = new THREE.PlaneGeometry(L, rnd(0.2, 0.42)); geo.rotateX(-Math.PI / 2);
      const m = new THREE.Mesh(geo, addMat(T.lens, i % 3 ? 0xffa030 : 0xfff0c0, 0));
      const hold = new THREE.Group(); hold.rotation.y = rnd(-1.0, 1.0) - Math.PI / 2;
      m.position.x = 0.9 + L / 2; hold.add(m); root.add(hold); hold.position.y = 0.1;
      cracks.push(m);
    }
    const flash = new THREE.Sprite(spriteMat(T.glow, 0xfff0c8, 0)); flash.position.set(0, 1.0, 2.6); root.add(flash);
    const hitStreaks = [];   // 번쩍이는 굵은 베기 줄기 (카메라를 향해서 어느 방향에서도 보여요)
    for (const [r, col, w] of [[-0.85, 0xffffff, 1], [-0.85, 0xffb040, 1.7]]) {
      const s = new THREE.Sprite(spriteMat(T.lens, col, 0)); s.material.rotation = r; s.position.set(0, 1.1, 2.6); s.scale.set(2, 2, 1); root.add(s); hitStreaks.push({ s, w });
    }
    const dust = new THREE.Mesh(new THREE.RingGeometry(0.5, 0.9, 40), new THREE.MeshBasicMaterial({ color: 0xe8dcc0, transparent: true, opacity: 0, depthWrite: false, side: THREE.DoubleSide }));
    dust.rotation.x = -Math.PI / 2; dust.position.set(0, 0.1, 2.5); root.add(dust);
    const puffs = [], sparks = [], debris = [];
    let t = 0, hit = false;
    live.push({
      update(dt) {
        t += dt;
        // 1) 초승달 베기: 위에서 가속하며 내려오고, 땅에 닿은 뒤 꼬리가 따라잡으며 사라져요
        const u = clamp01((t - 0.05) / (HIT_AT - 0.05));
        const head = SLASH.PHI0 + (SLASH.PHI1 - SLASH.PHI0) * (u * u * (1.55 - 0.55 * u));
        let tail = Math.max(SLASH.PHI0, head - SLASH.TRAIL), fade = t < 0.05 ? 0 : 1;
        if (t > HIT_AT) { const k = clamp01((t - HIT_AT) / 0.3); tail = head - SLASH.TRAIL * (1 - k); fade = 1 - k; }
        for (const L of layers) { setArcBand(L.geo, SLASH.PIV_Y, SLASH.PIV_Z, SLASH.R + L.dR, L.w, tail, head); L.mesh.material.opacity = L.op * fade; }

        // 2) 땅에 닿는 순간
        if (!hit && t >= HIT_AT) {
          hit = true;
          for (let i = 0; i < 12; i++) {
            const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: T.soft, color: 0xe8dcc0, transparent: true, opacity: 0.6, depthWrite: false }));
            s.position.set(rnd(-1.4, 1.4), 0.25, 2.5 + rnd(-0.9, 0.9)); s.scale.setScalar(rnd(0.6, 1.1)); root.add(s);
            puffs.push({ s, vx: rnd(-1.6, 1.6), vy: rnd(0.8, 2.2), vz: rnd(-1.0, 2.2) });
          }
          for (let i = 0; i < 30; i++) {
            const a = rnd(-1.2, 1.2), sp = rnd(3, 9);
            spark(root, rnd(-0.5, 0.5), 0.35, 2.4, i % 3 ? 0xffd060 : 0xffffff, rnd(0.18, 0.36), Math.sin(a) * sp, rnd(2, 7), Math.cos(a) * sp, rnd(0.4, 0.7), sparks);
          }
          for (let i = 0; i < 11; i++) {
            const m = new THREE.Mesh(new THREE.DodecahedronGeometry(rnd(0.09, 0.22)), new THREE.MeshBasicMaterial({ color: i % 2 ? 0x6e5a44 : 0x9a8260, transparent: true, opacity: 1 }));
            m.position.set(rnd(-1.0, 1.0), 0.3, 2.5 + rnd(-0.6, 0.8)); root.add(m);
            debris.push({ m, vx: rnd(-2.6, 2.6), vy: rnd(4, 8), vz: rnd(-1.2, 3.8), sx: rnd(-9, 9), sz: rnd(-9, 9) });
          }
        }
        if (hit) {
          const ht = t - HIT_AT;
          const fk = clamp01(ht / 0.14);
          fan.scale.setScalar(0.35 + 0.65 * (1 - Math.pow(1 - fk, 2.5))); fan.material.opacity = 0.95 * (1 - clamp01(ht / 0.55));
          cracks.forEach((m, i) => { const k = clamp01((ht - 0.02 * i) / 0.12); m.scale.x = 0.15 + 0.85 * k; m.material.opacity = 0.95 * Math.min(1, k * 2) * (1 - clamp01((ht - 0.08) / 0.62)); });
          const flk = clamp01(ht / 0.2); flash.scale.setScalar(6.5 * (1 - flk) + 0.3); flash.material.opacity = 1 - flk;
          for (const h of hitStreaks) { const k = clamp01(ht / 0.28); h.s.scale.set((2 + 7 * Math.min(1, k * 2.5)) * h.w, 0.9 * h.w, 1); h.s.material.opacity = Math.max(0, 1 - k); }
          const hu = ht / 0.5;
          dust.scale.setScalar(1 + hu * 4.5); dust.material.opacity = Math.max(0, 0.55 * (1 - hu));
          for (const p of puffs) { p.s.position.x += p.vx * dt; p.s.position.y += p.vy * dt; p.s.position.z += p.vz * dt; p.vy -= 3 * dt; p.s.material.opacity = Math.max(0, 0.6 * (1 - hu)); }
          stepSparks(sparks, dt, 11);
          for (const d of debris) {
            d.m.position.x += d.vx * dt; d.m.position.y += d.vy * dt; d.m.position.z += d.vz * dt; d.vy -= 20 * dt;
            if (d.m.position.y < 0.12) { d.m.position.y = 0.12; d.vy = Math.abs(d.vy) * 0.25; d.vx *= 0.6; d.vz *= 0.6; }
            d.m.rotation.x += d.sx * dt; d.m.rotation.z += d.sz * dt;
            d.m.material.opacity = Math.max(0, 1 - clamp01((ht - 0.55) / 0.4));
          }
          if (ht >= 0.98) { scene.remove(root); root.traverse((c) => { if (c.geometry) c.geometry.dispose(); if (c.material) c.material.dispose(); }); return false; }
        }
        return true;
      },
    });
  }

  return {
    fireball, rushWind, rushDash, smash,
    update(dt) {
      for (let i = live.length - 1; i >= 0; i--) {
        let keep = true;
        try { keep = live[i].update(dt); } catch (err) { console.error('스킬 이펙트 오류:', err); keep = false; }
        if (!keep) live.splice(i, 1);
      }
    },
  };
}
