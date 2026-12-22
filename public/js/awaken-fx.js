// 각성 스킬 연출: 파이널 슬래쉬 · 메테오 드라이브 · 각성 글씨
import * as THREE from 'three';

export function createAwakenFx(scene, ground) {
  const acts = [], undo = [], add = new THREE.Vector3();
  let shake = 0, shakeT = 0;
  const glow = (color, opacity = 1, additive = true) => new THREE.MeshBasicMaterial({ color, transparent: true, opacity, depthWrite: false, side: THREE.DoubleSide, blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending });
  const mesh = (geo, mat, x, y, z) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.frustumCulled = false; scene.add(m); return m; };
  const kill = (m) => { scene.remove(m); m.geometry.dispose(); m.material.dispose(); };
  const temp = (m, life, step) => { let t = 0; acts.push((dt) => { t += dt; if (t >= life) { kill(m); return false; } step(m, t / life, dt); return true; }); };
  const flat = (m) => { m.rotation.x = -Math.PI / 2; return m; };
  const ring = (x, y, z, r, color, life) => temp(flat(mesh(new THREE.RingGeometry(0.86, 1, 64), glow(color), x, y + 0.3, z)), life, (m, k) => { m.scale.setScalar(Math.max(0.1, r * Math.sqrt(k))); m.material.opacity = 1 - k; });
  const area = (x, y, z, r, color, life) => {
    for (const [a, b, o] of [[0, 1, 0.14], [0.975, 1, 0.9]]) temp(flat(mesh(new THREE.RingGeometry(a * r, b * r, 72), glow(color, o), x, y + 0.25, z)), life, (m, k) => { m.material.opacity = o * (0.6 + 0.4 * Math.abs(Math.sin(k * 20))) * Math.min(1, (1 - k) * 5); });
  };
  const debris = (x, y, z, n, spread, size, color) => {
    for (let i = 0; i < n; i++) {
      const a = Math.random() * 6.283, d = Math.random() * spread * 0.45, v = 3 + Math.random() * spread * 0.5;
      let vy = 8 + Math.random() * 18;
      const s = size * (0.3 + Math.random());
      const m = mesh(new THREE.DodecahedronGeometry(s, 0), new THREE.MeshLambertMaterial({ color, transparent: true }), x + Math.cos(a) * d, y + 0.3, z + Math.sin(a) * d);
      temp(m, 2 + Math.random(), (o, k, dt) => {
        vy -= 26 * dt;
        o.position.x += Math.cos(a) * v * dt; o.position.z += Math.sin(a) * v * dt;
        o.position.y = Math.max(ground(o.position.x, o.position.z) + s * 0.5, o.position.y + vy * dt);
        o.rotation.x += dt * 6; o.rotation.y += dt * 4;
        o.material.opacity = Math.min(1, (1 - k) * 3);
      });
    }
  };
  const cracks = (x, y, z, r) => {
    for (let i = 0; i < 14; i++) {
      let a = i / 14 * 6.283 + Math.random() * 0.3, px = x, pz = z;
      for (let j = 0; j < 6; j++) {
        const len = r / 6, nx = px + Math.cos(a) * len, nz = pz + Math.sin(a) * len, w = 1.1 * (1 - j / 7);
        for (const [width, color, lift, add2] of [[w * 1.8, 0xff5a14, 0.18, true], [w, 0x140704, 0.24, false]]) {
          const m = mesh(new THREE.PlaneGeometry(len * 1.1, width), glow(color, 1, add2), (px + nx) / 2, ground((px + nx) / 2, (pz + nz) / 2) + lift, (pz + nz) / 2);
          m.rotation.set(-Math.PI / 2, 0, -a);
          temp(m, 3, (o, k) => { o.material.opacity = Math.min(1, (1 - k) * 2.5); });
        }
        px = nx; pz = nz; a += (Math.random() - 0.5) * 0.9;
      }
    }
  };
  const impact = (x, y, z, r, power) => {
    shake = power; shakeT = 0.9;
    cracks(x, y, z, r * 0.8);
    debris(x, y, z, 110, r * 0.8, 0.8, 0x6b5440);
    debris(x, y, z, 50, r * 0.5, 0.4, 0xff7a22);
    for (const [s, c, l] of [[1, 0xff3b1f, 1.1], [0.65, 0xffb347, 0.8], [0.35, 0xffffff, 0.5]]) ring(x, y, z, r * s, c, l);
    temp(mesh(new THREE.SphereGeometry(1, 24, 14), glow(0xff8a2a, 0.9), x, y, z), 0.7, (m, k) => { m.scale.setScalar(1 + r * 0.35 * k); m.material.opacity = 0.9 * (1 - k); });
  };

  // 파이널 슬래쉬: 0~0.8초 솟구침 → 공중 덤블링 → 1.15~1.35초 내려찍기 (몸·카메라는 그리는 순간에만 올렸다가 되돌려서 이동에는 영향 없음)
  function finalSlash(obj, x, y, z, ry, r) {
    let t = 0, hit = false, trail = 0;
    area(x, y, z, r, 0xff3b2f, 1.4);
    ring(x, y, z, 7, 0xffd27a, 0.5);
    const act = (dt) => {
      t += dt;
      const H = 36;
      act.h = t < 0.8 ? H * (1 - (1 - t / 0.8) ** 3) : t < 1.15 ? H : t < 1.35 ? H * (1 - ((t - 1.15) / 0.2) ** 2) : 0;
      const f = Math.min(1, Math.max(0, (t - 0.65) / 0.45));
      act.flip = f < 1 ? f * f * (3 - 2 * f) * Math.PI * 2 : 0;
      if (t >= 1.15 && !hit) {
        // 칼끝을 따라 내려오는 붉은 운석 꼬리
        const from = Math.max(trail, act.h), to = trail || H;
        for (let k = 0; k <= 16; k++) {
          const yy = y + from + (to - from) * k / 16 + 2;
          for (const [s, c] of [[0.9, 0xff1f0f], [0.4, 0xffc04a]]) temp(mesh(new THREE.SphereGeometry(s, 8, 6), glow(c, 0.8), x + Math.sin(ry) * 1.2, yy, z + Math.cos(ry) * 1.2), 0.55, (m, q) => { m.scale.setScalar(1 - q * 0.8); m.material.opacity = 0.8 * (1 - q); });
        }
        trail = act.h;
      }
      if (t >= 1.35 && !hit) { hit = true; impact(x, y, z, r, 1.3); }
      return t < 1.5;
    };
    act.obj = obj; act.ry = ry; act.h = 0; act.flip = 0;
    acts.push(act);
  }

  // 메테오 드라이브: 머리 위 거대한 마법진(1.4초) → 사라지면 메테오가 3초간 낙하
  function meteor(x, y, z, r) {
    area(x, y, z, r, 0xff5a1f, 4.4);
    const circle = new THREE.Group(); circle.position.set(x, y + 24, z); scene.add(circle);
    const parts = [new THREE.RingGeometry(15, 16, 72), new THREE.RingGeometry(10.5, 11, 72), new THREE.RingGeometry(3.5, 4, 48), new THREE.RingGeometry(14, 14.6, 3), new THREE.RingGeometry(14, 14.6, 3, 1, Math.PI / 3), new THREE.RingGeometry(7, 7.5, 4), new THREE.RingGeometry(7, 7.5, 4, 1, Math.PI / 4)]
      .map((g) => { const m = new THREE.Mesh(g, glow(0xff7a22)); m.rotation.x = Math.PI / 2; circle.add(m); return m; });
    let t = 0;
    acts.push((dt) => {
      t += dt;
      circle.rotation.y += dt * 1.6;
      circle.scale.setScalar(Math.min(1, t / 0.6) || 0.01);
      for (const m of parts) m.material.opacity = Math.min(1, Math.max(0, (1.8 - t) / 0.4));
      if (t < 1.8) return true;
      scene.remove(circle); for (const m of parts) { m.geometry.dispose(); m.material.dispose(); }
      return false;
    });
    const g = new THREE.IcosahedronGeometry(6, 2), pos = g.attributes.position, v = new THREE.Vector3();
    for (let i = 0; i < pos.count; i++) { v.fromBufferAttribute(pos, i); v.multiplyScalar(0.85 + Math.abs(Math.sin(v.x * 1.7 + v.y * 2.3 + v.z * 1.1)) * 0.3); pos.setXYZ(i, v.x, v.y, v.z); }
    g.computeVertexNormals();
    let mt = -1.4, emit = 0;
    const rock = mesh(g, new THREE.MeshStandardMaterial({ color: 0x3a1c12, emissive: 0xc2330a, emissiveIntensity: 0.55, flatShading: true }), x, y + 60, z);
    const aura = mesh(new THREE.IcosahedronGeometry(8, 2), glow(0xff5a14, 0.35), x, y + 60, z);
    rock.visible = aura.visible = false;
    acts.push((dt) => {
      mt += dt;
      if (mt < 0) return true;
      const k = Math.min(1, mt / 3), h = 60 * (1 - k * (0.5 + 0.5 * k));
      rock.visible = aura.visible = true;
      rock.position.set(x, y + h + 2, z); aura.position.copy(rock.position);
      rock.rotation.x += dt * 1.2; rock.rotation.z += dt * 0.7;
      aura.scale.setScalar(1 + Math.sin(mt * 25) * 0.06);
      for (emit += dt; emit > 0.03; emit -= 0.03) {
        const s = 2 + Math.random() * 3;
        temp(mesh(new THREE.IcosahedronGeometry(s, 0), glow(Math.random() < 0.5 ? 0xff2a0a : 0xffa022, 0.75), x + (Math.random() - 0.5) * 6, rock.position.y + 4, z + (Math.random() - 0.5) * 6), 0.9, (m, q, d) => { m.position.y += 6 * d; m.scale.setScalar(1 - q * 0.9); m.material.opacity = 0.75 * (1 - q); });
      }
      if (k < 1) return true;
      kill(rock); kill(aura); impact(x, y, z, r * 0.7, 2.2); ring(x, y, z, r, 0xff5a1f, 1.4);
      return false;
    });
  }

  function update(dt) {
    shakeT = Math.max(0, shakeT - dt);
    for (let i = acts.length - 1; i >= 0; i--) if (!acts[i](dt)) acts.splice(i, 1);
  }
  function before(camera, myObj) {
    add.set(0, 0, 0);
    for (const a of acts) {
      if (!a.obj) continue;
      const o = a.obj, s = Math.sin(a.flip) * 1.2;
      undo.push([o, o.position.clone(), o.rotation.x, o.rotation.order]);
      o.rotation.order = 'YXZ'; o.rotation.x += a.flip;
      o.position.x -= Math.sin(a.ry) * s; o.position.z -= Math.cos(a.ry) * s;
      o.position.y += a.h + 1.2 * (1 - Math.cos(a.flip));
      if (o === myObj) add.y = a.h * 0.85;
    }
    if (shakeT > 0) { const p = shake * shakeT / 0.9; add.x += (Math.random() - 0.5) * p; add.y += (Math.random() - 0.5) * p; add.z += (Math.random() - 0.5) * p; }
    camera.position.add(add);
  }
  function after(camera) {
    camera.position.sub(add);
    while (undo.length) { const [o, p, rx, order] = undo.pop(); o.position.copy(p); o.rotation.x = rx; o.rotation.order = order; }
  }
  return { finalSlash, meteor, update, before, after };
}

// 픽셀 글씨 알림 (작은 캔버스에 그린 뒤 크게 확대)
export function awakenMessage(name) {
  const c = document.createElement('canvas'), g = c.getContext('2d');
  c.width = 190; c.height = 56;
  g.textAlign = 'center'; g.textBaseline = 'middle';
  const lines = [['!!!', 24, 14, '#ffd93b'], [name + '에 변화가 느껴 집니다.', 12, 42, '#ffffff']];
  for (const [t, size, y] of lines) { g.font = 'bold ' + size + 'px monospace'; g.fillStyle = '#fff'; g.fillText(t, 95, y, 186); }
  const img = g.getImageData(0, 0, c.width, c.height);
  for (let i = 0; i < img.data.length; i += 4) img.data[i + 3] = img.data[i + 3] > 100 ? 255 : 0;
  g.putImageData(img, 0, 0);
  g.globalCompositeOperation = 'source-atop';
  for (const [, size, y, color] of lines) { g.fillStyle = color; g.fillRect(0, y - size / 2 - 3, c.width, size + 6); }
  c.style.cssText = 'position:fixed;left:50%;top:32%;transform:translate(-50%,-50%);width:min(92vw,760px);image-rendering:pixelated;pointer-events:none;z-index:99999;filter:drop-shadow(4px 4px 0 #000)';
  document.body.appendChild(c);
  setTimeout(() => c.remove(), 4500);
}
