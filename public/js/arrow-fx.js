import * as THREE from 'three';

// ============================================================
// 화살 연출 (활로 공격할 때 날아가는 화살)
//  - 피해는 서버가 정해요 (server.js resolveArrow: 앞쪽 가늘고 긴 직사각형). 여기는 눈에 보이는 화살만 그려요.
//  - 화살은 서버 사거리(ARROW_FX.RANGE)까지 날아가고 사라져요. 속도가 빨라서 서버 판정과 거의 같이 도착해 보여요.
// 사용: const fx = createArrowFx(scene);  fx.spawn(x, y, z, ry);  매 프레임 fx.update(dt);
// ============================================================
export const ARROW_FX = { RANGE: 60, SPEED: 110, LEN: 0.95 };

const wood = new THREE.MeshLambertMaterial({ color: 0xb48a56 });
const steel = new THREE.MeshLambertMaterial({ color: 0xcfd6de });
const white = new THREE.MeshLambertMaterial({ color: 0xf3efe6, side: THREE.DoubleSide });
const red = new THREE.MeshLambertMaterial({ color: 0xc8403a, side: THREE.DoubleSide });
const trailMat = new THREE.MeshBasicMaterial({ color: 0xfff1c9, transparent: true, opacity: 0.45, depthWrite: false });

function buildArrow() {
  const g = new THREE.Group();
  const L = ARROW_FX.LEN;
  const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.014, L, 6), wood);
  shaft.rotation.x = Math.PI / 2;   // 몸통을 +Z (날아가는 쪽) 방향으로
  g.add(shaft);
  const head = new THREE.Mesh(new THREE.ConeGeometry(0.04, 0.14, 6), steel);
  head.rotation.x = Math.PI / 2;
  head.position.z = L / 2 + 0.06;
  g.add(head);
  for (let i = 0; i < 3; i++) {   // 깃털 3장 (화살대를 둘러싸고 120도씩)
    const f = new THREE.Mesh(new THREE.PlaneGeometry(0.2, 0.1), i === 0 ? red : white);   // 가로(Z 방향) 0.2 × 세로 0.1
    f.rotation.y = Math.PI / 2;
    f.position.set(0.05, 0, -L / 2 + 0.1);
    const holder = new THREE.Group();
    holder.rotation.z = (i * Math.PI * 2) / 3;
    holder.add(f);
    g.add(holder);
  }
  const trail = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.03, 2.2), trailMat);   // 꼬리 잔상
  trail.position.z = -L / 2 - 1.1;
  g.add(trail);
  return g;
}

export function createArrowFx(scene) {
  const live = [];
  return {
    spawn(x, y, z, ry, range) {   // range = 날아갈 거리 (목표에 맞으면 거기서 멈춰요. 없으면 끝까지)
      const m = buildArrow();
      const dx = Math.sin(ry), dz = Math.cos(ry);
      m.position.set(x + dx * 1.0, y, z + dz * 1.0);   // 몸 앞에서 출발
      m.rotation.y = ry;
      m.userData.keepInCave = true;   // 동굴 안에서 그릴 때도 화살은 보이게 (main.js)
      scene.add(m);
      live.push({ m, dx, dz, left: Math.min(ARROW_FX.RANGE, Number.isFinite(range) ? Math.max(0.5, range - 0.8) : ARROW_FX.RANGE) });
    },
    update(dt) {
      for (let i = live.length - 1; i >= 0; i--) {
        const a = live[i], step = Math.min(ARROW_FX.SPEED * dt, a.left);
        a.m.position.x += a.dx * step;
        a.m.position.z += a.dz * step;
        a.left -= step;
        if (a.left <= 0) {
          scene.remove(a.m);
          a.m.traverse((o) => { if (o.geometry) o.geometry.dispose(); });   // 재질은 공유라 지우지 않아요
          live.splice(i, 1);
        }
      }
    },
  };
}
