import * as THREE from 'three';

// ============================================================
// 직업 기본 스킬 이펙트 (강타 · 파이어볼 · 돌진) — 눈에 보이는 연출만 그려요. 피해·맞는 순간은 전부 서버가 정해요.
//  · 파이어볼: 플레이어 앞에 작은 빨간 마법진이 생기고(CHARGE 초), 그 안에서 불덩이가 날아가요.
//              불덩이는 밝은 노란 핵 + 주황·빨강 불꽃이 뒤로 길게 흘러 꼬리를 만드는 모양(참고 이미지의 혜성 같은 불덩이)이에요.
//  · 돌진: 자세를 잡는 동안 발밑에 붉은 기운이 모이고, 돌진하는 순간 지나간 길에 잔상 줄기가 남아요.
//  · 강타: 위에서 아래로 내리치는 흰색 초승달 베기 + 땅에 닿을 때 먼지 고리.
// 사용: const fx = createJobSkillFx(scene);  fx.fireball(x, y, z, ry, range, charge, speed);  fx.rushWind(x, y, z, ry, windup);
//       fx.rushDash(x0, z0, x1, z1, y);  fx.smash(x, y, z, ry);   매 프레임 fx.update(dt);
// ============================================================
export const JOB_FX = {
  FIRE_CHARGE: 0.5, FIRE_SPEED: 24,   // items.mjs 의 FIREBALL.CHARGE / SPEED 와 같게 (main.js 가 값을 넘겨줘요)
  CIRCLE_R: 0.55, CIRCLE_AHEAD: 1.5, CIRCLE_H: 1.3,   // 마법진 반지름 · 몸 앞 거리 · 높이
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
  return TEX;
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

  // ---------- 돌진 ----------
  // 자세를 잡는 동안(windup 초): 발밑에 붉은 기운이 모여들어요
  function rushWind(x, y, z, ry, windup = 0.5) {
    const ring = new THREE.Mesh(
      new THREE.RingGeometry(0.6, 0.85, 40),
      new THREE.MeshBasicMaterial({ color: 0xff3a3a, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide })
    );
    ring.rotation.x = -Math.PI / 2;
    ring.position.set(x, y + 0.06, z);
    add(ring);
    const motes = [];
    for (let i = 0; i < 14; i++) {
      const s = new THREE.Sprite(spriteMat(T.fire, 0xff4040, 0.8)); s.scale.setScalar(0.28);
      add(s);
      motes.push({ s, a: rnd(0, Math.PI * 2), r: rnd(1.2, 2.2), h: rnd(0.1, 1.6) });
    }
    let t = 0;
    live.push({
      update(dt) {
        t += dt;
        const u = clamp01(t / windup);
        ring.scale.setScalar(2.6 - 1.8 * u);   // 바깥에서 안으로 조여들어요
        ring.material.opacity = 0.2 + 0.7 * u;
        for (const m of motes) {
          const r = m.r * (1 - u * 0.85), a = m.a + u * 3;
          m.s.position.set(x + Math.cos(a) * r, y + m.h, z + Math.sin(a) * r);
          m.s.material.opacity = 0.8 * (1 - Math.abs(u - 0.5) * 1.2);
        }
        if (t >= windup + 0.05) {
          scene.remove(ring); ring.geometry.dispose(); ring.material.dispose();
          for (const m of motes) { scene.remove(m.s); m.s.material.dispose(); }
          return false;
        }
        return true;
      },
    });
  }

  // 돌진하는 순간: 출발점에서 도착점까지 길게 남는 붉고 흰 잔상 줄기 + 양끝 먼지 고리
  function rushDash(x0, z0, x1, z1, y) {
    const len = Math.hypot(x1 - x0, z1 - z0);
    if (len < 0.5) return;
    const ang = Math.atan2(x1 - x0, z1 - z0);
    const mkStreak = (w, h, col, op) => {
      const m = new THREE.Mesh(
        new THREE.PlaneGeometry(len, w),
        new THREE.MeshBasicMaterial({ map: T.streak, color: col, transparent: true, opacity: op, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide })
      );
      m.position.set((x0 + x1) / 2, y + h, (z0 + z1) / 2);
      m.rotation.order = 'YXZ';
      m.rotation.y = ang - Math.PI / 2;   // 평면의 가로(X)축을 이동 방향에 맞춤
      add(m);
      return m;
    };
    const streaks = [mkStreak(0.7, 0.45, 0xff5050, 0.9), mkStreak(0.4, 1.05, 0xffb0b0, 0.9), mkStreak(0.55, 1.5, 0xff7070, 0.7)];
    // 도착 지점의 둥근 충격 고리
    const ring = new THREE.Mesh(
      new THREE.RingGeometry(0.4, 0.62, 36),
      new THREE.MeshBasicMaterial({ color: 0xff6a5a, transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide })
    );
    ring.rotation.x = -Math.PI / 2; ring.position.set(x1, y + 0.08, z1); add(ring);
    let t = 0;
    live.push({
      update(dt) {
        t += dt;
        const u = t / 0.4;
        streaks.forEach((m, i) => { m.material.opacity = Math.max(0, (0.9 - i * 0.1) * (1 - u)); m.scale.y = Math.max(0.05, 1 - u * 0.7); });
        ring.scale.setScalar(1 + u * 5); ring.material.opacity = Math.max(0, 0.9 * (1 - u));
        if (u >= 1) {
          for (const m of streaks) { scene.remove(m); m.geometry.dispose(); m.material.dispose(); }
          scene.remove(ring); ring.geometry.dispose(); ring.material.dispose();
          return false;
        }
        return true;
      },
    });
  }

  // ---------- 강타 ----------
  // 검이 위에서 아래로 떨어지는 흰 초승달 베기 (서버 SMASH.DELAY 0.36초에 땅에 닿아요) + 먼지 고리
  const HIT_AT = 0.36;
  function smash(x, y, z, ry) {
    const dx = Math.sin(ry), dz = Math.cos(ry);
    const sl = new THREE.Mesh(
      new THREE.PlaneGeometry(4.6, 4.6),
      new THREE.MeshBasicMaterial({ map: T.crescent, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide })
    );
    sl.rotation.order = 'YXZ';
    sl.rotation.y = ry;   // 평면이 바라보는 방향에 수직으로 서 있어요
    add(sl);
    const dust = new THREE.Mesh(
      new THREE.RingGeometry(0.5, 0.9, 40),
      new THREE.MeshBasicMaterial({ color: 0xe8dcc0, transparent: true, opacity: 0, depthWrite: false, side: THREE.DoubleSide })
    );
    dust.rotation.x = -Math.PI / 2; add(dust);
    const dpts = [];
    let t = 0, hit = false;
    live.push({
      update(dt) {
        t += dt;
        const u = clamp01((t - 0.12) / (HIT_AT - 0.12));   // 0.12초에 들어올리고 → 0.36초에 땅
        const ease = u * u;
        const ahead = 1.9 + 0.6 * ease;
        sl.position.set(x + dx * ahead, y + 2.6 - 1.7 * ease, z + dz * ahead);
        sl.rotation.x = -1.15 + 1.1 * ease;   // 위에서 앞으로 눕듯이 떨어져요
        sl.material.opacity = t < 0.12 ? 0 : t < HIT_AT ? 0.95 * (0.4 + 0.6 * u) : Math.max(0, 0.95 * (1 - (t - HIT_AT) / 0.22));
        if (!hit && t >= HIT_AT) {
          hit = true;
          dust.position.set(x + dx * 2.4, y + 0.1, z + dz * 2.4);
          for (let i = 0; i < 12; i++) {
            const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: T.soft, color: 0xe8dcc0, transparent: true, opacity: 0.6, depthWrite: false }));
            s.position.set(x + dx * 2.4 + rnd(-0.5, 0.5), y + 0.2, z + dz * 2.4 + rnd(-0.5, 0.5));
            s.scale.setScalar(rnd(0.5, 0.9));
            add(s);
            dpts.push({ s, vx: rnd(-1.6, 1.6), vy: rnd(0.8, 2.2), vz: rnd(-1.6, 1.6) });
          }
        }
        if (hit) {
          const hu = (t - HIT_AT) / 0.5;
          dust.scale.setScalar(1 + hu * 4.5); dust.material.opacity = Math.max(0, 0.7 * (1 - hu));
          for (const p of dpts) { p.s.position.x += p.vx * dt; p.s.position.y += p.vy * dt; p.s.position.z += p.vz * dt; p.vy -= 3 * dt; p.s.material.opacity = Math.max(0, 0.6 * (1 - hu)); }
          if (hu >= 1) {
            scene.remove(sl); sl.geometry.dispose(); sl.material.dispose();
            scene.remove(dust); dust.geometry.dispose(); dust.material.dispose();
            for (const p of dpts) { scene.remove(p.s); p.s.material.dispose(); }
            return false;
          }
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
