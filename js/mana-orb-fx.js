import * as THREE from 'three';

// ============================================================
// 마나 구체 연출 (마법사 기본 공격: 마나 7을 써서 앞으로 쏘는 빛나는 파란 구체)
//  - 피해·맞는 순간은 서버가 정해요 (server.js resolveArrow + MANA_ORB). 여기는 눈에 보이는 구체만 그려요.
//  - 구체는 서버가 알려 준 거리(가장 가까운 목표까지)만큼 날아가서 터져요. 속도는 서버 MANA_ORB.SPEED 와 같아야 맞는 순간이 맞아요.
// 사용: const fx = createManaOrbFx(scene);  fx.spawn(x, y, z, ry, range);  매 프레임 fx.update(dt);
// ============================================================
export const ORB_FX = { RANGE: 60, SPEED: 32, R: 0.42 };

// 참고 그림처럼 짙은 파랑 바탕 위에 밝은 하늘색 소용돌이가 감도는 무늬 (코드로 그려요)
function swirlTexture() {
  const S = 256, c = document.createElement('canvas');
  c.width = c.height = S;
  const g = c.getContext('2d');
  const base = g.createRadialGradient(S * 0.5, S * 0.5, 10, S * 0.5, S * 0.5, S * 0.72);
  base.addColorStop(0, '#2a7bff');
  base.addColorStop(0.55, '#1450d8');
  base.addColorStop(1, '#0a2a8f');
  g.fillStyle = base;
  g.fillRect(0, 0, S, S);
  g.lineCap = 'round';
  const arm = (a0, w, alpha, blur) => {   // 중심에서 바깥으로 감겨 나가는 소용돌이 한 가닥
    g.beginPath();
    for (let i = 0; i <= 60; i++) {
      const t = i / 60, a = a0 + t * 3.6, r = 6 + t * S * 0.46;
      const x = S / 2 + Math.cos(a) * r, y = S / 2 + Math.sin(a) * r * 0.92;
      if (i === 0) g.moveTo(x, y); else g.lineTo(x, y);
    }
    g.strokeStyle = 'rgba(140,230,255,' + alpha + ')';
    g.lineWidth = w;
    g.shadowColor = '#8fe8ff';
    g.shadowBlur = blur;
    g.stroke();
  };
  for (let k = 0; k < 5; k++) arm((k * Math.PI * 2) / 5, 5 + (k % 2) * 3, 0.55, 14);
  for (let k = 0; k < 5; k++) arm((k * Math.PI * 2) / 5 + 0.5, 2, 0.9, 6);
  g.shadowBlur = 0;
  for (let i = 0; i < 70; i++) {   // 반짝이는 점
    g.fillStyle = 'rgba(200,245,255,' + (0.3 + Math.random() * 0.6) + ')';
    g.beginPath();
    g.arc(Math.random() * S, Math.random() * S, 0.6 + Math.random() * 1.8, 0, Math.PI * 2);
    g.fill();
  }
  const core = g.createRadialGradient(S / 2, S / 2, 0, S / 2, S / 2, 46);   // 한가운데 밝은 핵
  core.addColorStop(0, 'rgba(220,250,255,0.95)');
  core.addColorStop(1, 'rgba(120,220,255,0)');
  g.fillStyle = core;
  g.fillRect(0, 0, S, S);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

function glowTexture() {   // 구체 둘레의 부드러운 빛
  const S = 128, c = document.createElement('canvas');
  c.width = c.height = S;
  const g = c.getContext('2d');
  const r = g.createRadialGradient(S / 2, S / 2, 0, S / 2, S / 2, S / 2);
  r.addColorStop(0, 'rgba(120,210,255,0.9)');
  r.addColorStop(0.35, 'rgba(60,140,255,0.45)');
  r.addColorStop(1, 'rgba(30,90,255,0)');
  g.fillStyle = r;
  g.fillRect(0, 0, S, S);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

export function createManaOrbFx(scene) {
  const orbTex = swirlTexture(), glowTex = glowTexture();
  const orbGeo = new THREE.SphereGeometry(ORB_FX.R, 20, 14);
  const orbMat = new THREE.MeshBasicMaterial({ map: orbTex });
  const glowMat = () => new THREE.SpriteMaterial({ map: glowTex, blending: THREE.AdditiveBlending, transparent: true, depthWrite: false });
  const live = [], bursts = [];

  return {
    spawn(x, y, z, ry, range) {   // range = 날아갈 거리 (목표에 맞으면 거기서 터짐)
      const g = new THREE.Group();
      const mesh = new THREE.Mesh(orbGeo, orbMat);
      g.add(mesh);
      const glow = new THREE.Sprite(glowMat());
      glow.scale.setScalar(ORB_FX.R * 5.2);
      g.add(glow);
      const dx = Math.sin(ry), dz = Math.cos(ry);
      g.position.set(x + dx * 1.2, y, z + dz * 1.2);
      g.userData.keepInCave = true;   // 동굴 안에서 그릴 때도 보이게 (main.js)
      scene.add(g);
      live.push({ g, mesh, glow, dx, dz, t: 0, left: Math.min(ORB_FX.RANGE, Number.isFinite(range) ? Math.max(0.5, range - 0.6) : ORB_FX.RANGE) });
    },
    update(dt) {
      for (let i = live.length - 1; i >= 0; i--) {
        const o = live[i], step = Math.min(ORB_FX.SPEED * dt, o.left);
        o.g.position.x += o.dx * step;
        o.g.position.z += o.dz * step;
        o.left -= step;
        o.t += dt;
        o.mesh.rotation.y += dt * 5;
        o.mesh.rotation.z += dt * 3.2;
        o.glow.scale.setScalar(ORB_FX.R * (5.2 + Math.sin(o.t * 18) * 0.5));   // 은은하게 맥동
        if (o.left <= 0) {   // 도착: 퍼지며 터짐
          const b = new THREE.Sprite(glowMat());
          b.position.copy(o.g.position);
          b.userData.keepInCave = true;
          scene.add(b);
          bursts.push({ b, t: 0 });
          scene.remove(o.g);
          o.glow.material.dispose();
          live.splice(i, 1);
        }
      }
      for (let i = bursts.length - 1; i >= 0; i--) {
        const f = bursts[i];
        f.t += dt;
        const k = f.t / 0.28;
        f.b.scale.setScalar(ORB_FX.R * (5 + k * 9));
        f.b.material.opacity = Math.max(0, 1 - k);
        if (k >= 1) { scene.remove(f.b); f.b.material.dispose(); bursts.splice(i, 1); }
      }
    },
  };
}
