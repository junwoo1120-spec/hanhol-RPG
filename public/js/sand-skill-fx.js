// 플레이어가 쓰는 '모래 소용돌이'·'모래 폭풍' 이펙트 (모양만 — 피해·끌어당기기는 서버가 확정)
import { makeSandVortex, makeSandStorm } from './sand-fx.js';

export function createSandSkillFx(scene, ground, { VORTEX, STORM }) {
  const live = [];
  const fade = (t, sec) => Math.max(0, Math.min(1, t / 0.45, (sec + 0.6 - t) / 0.6));

  function add(fx, sec, place) {
    let t = 0;
    const step = (dt) => {
      t += dt;
      if (place(t) === false) return false;
      fx.set(fade(t, sec), dt);
      return t < sec + 0.6;
    };
    scene.add(fx.group); step(0);
    live.push({ fx, step });
  }

  // 소용돌이: owner(쓴 사람의 모습)를 따라다니면서 주위를 돌아요. 도는 식은 server.js 와 똑같아요
  function vortex(x, z, ry, owner) {
    for (let i = 0; i < VORTEX.COUNT; i++) {
      const fx = makeSandVortex({ height: 5, r0: 0.4, r1: 1.8, radius: VORTEX.RADIUS });
      add(fx, VORTEX.SEC, (t) => {
        const o = owner && owner();
        if (owner && !o) return false;
        const cx = o ? o.position.x : x, cz = o ? o.position.z : z, a = ry + i * Math.PI * 2 / VORTEX.COUNT + VORTEX.TURN * t;
        const r = VORTEX.ORBIT * Math.min(1, 0.3 + t / 0.5);
        const px = cx + Math.sin(a) * r, pz = cz + Math.cos(a) * r;
        fx.group.position.set(px, ground(px, pz), pz);
      });
    }
  }

  function storm(x, z) {
    const fx = makeSandStorm({ radius: STORM.RADIUS });
    fx.group.position.set(x, ground(x, z), z);
    add(fx, STORM.SEC, () => {});
  }

  return {
    play(skill, x, z, ry, owner) { if (skill === 'sand_vortex') vortex(x, z, ry, owner); else if (skill === 'sandstorm') storm(x, z); },
    update(dt) {
      for (let i = live.length - 1; i >= 0; i--) if (!live[i].step(dt)) { scene.remove(live[i].fx.group); live[i].fx.dispose(); live.splice(i, 1); }
    },
  };
}
