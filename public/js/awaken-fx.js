// 각성 스킬 연출: 파이널 슬래쉬 · 메테오 드라이브 · 각성 글씨
import * as THREE from 'three';
import * as SkeletonUtils from 'three/addons/utils/SkeletonUtils.js';

let rockTex = null;
function rockTextures() {   // 검게 탄 암석 + 갈라진 틈의 용암 (한 번만 그려요)
  if (rockTex) return rockTex;
  const W = 1024, H = 512, make = () => { const c = document.createElement('canvas'); c.width = W; c.height = H; return [c, c.getContext('2d')]; };
  const [a, ga] = make(), [b, gb] = make(), R = Math.random;
  ga.fillStyle = '#2b1a14'; ga.fillRect(0, 0, W, H);
  gb.fillStyle = '#000'; gb.fillRect(0, 0, W, H);
  for (let i = 0; i < 9000; i++) {
    const s = 1 + R() * R() * 22, v = 15 + R() * 60;
    ga.fillStyle = 'rgba(' + (v + 14 | 0) + ',' + (v | 0) + ',' + (v * 0.85 | 0) + ',0.5)';
    ga.beginPath(); ga.arc(R() * W, R() * H, s, 0, 7); ga.fill();
  }
  for (let i = 0; i < 70; i++) {
    let x = R() * W, y = R() * H, ang = R() * 7;
    const pts = [[x, y]];
    for (let j = 0; j < 14; j++) { ang += (R() - 0.5) * 1.4; x += Math.cos(ang) * 14; y += Math.sin(ang) * 14; pts.push([x, y]); }
    for (const [g, w, color] of [[ga, 9, '#0d0503'], [ga, 3, '#ff6a12'], [gb, 14, 'rgba(150,20,0,0.35)'], [gb, 6, '#c93a05'], [gb, 2, '#ffd36b']]) {
      g.lineWidth = w * (0.5 + (i % 4) * 0.3); g.strokeStyle = color; g.lineCap = 'round';
      for (const off of [-W, 0, W]) { g.beginPath(); pts.forEach(([px, py], k) => (k ? g.lineTo(px + off, py) : g.moveTo(px + off, py))); g.stroke(); }
    }
  }
  const tex = (c) => { const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t; };
  return (rockTex = { map: tex(a), glow: tex(b) });
}

export function createAwakenFx(scene, ground, inside = null) {
  const acts = [], undo = [], add = new THREE.Vector3();
  let shake = 0, shakeT = 0;
  const headroom = (x, z) => (inside ? inside.headroom(x, z) : Infinity);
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
      const H = Math.max(1.5, Math.min(24, headroom(x, z) - 3.4));   // 실내에서는 천장 밑까지만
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
    const room = headroom(x, z), sc = room === Infinity ? 1 : 0.28;   // 실내에서는 마법진·메테오를 작게, 천장 아래에서
    const top = room === Infinity ? 60 : Math.max(2, room - 2.2), ceil = room === Infinity ? 24 : room - 0.4;
    const circle = new THREE.Group(); circle.position.set(x, y + ceil, z); scene.add(circle);
    const parts = [new THREE.RingGeometry(15, 16, 72), new THREE.RingGeometry(10.5, 11, 72), new THREE.RingGeometry(3.5, 4, 48), new THREE.RingGeometry(14, 14.6, 3), new THREE.RingGeometry(14, 14.6, 3, 1, Math.PI / 3), new THREE.RingGeometry(7, 7.5, 4), new THREE.RingGeometry(7, 7.5, 4, 1, Math.PI / 4)]
      .map((g) => { const m = new THREE.Mesh(g, glow(0xff7a22)); m.rotation.x = Math.PI / 2; circle.add(m); return m; });
    let t = 0;
    acts.push((dt) => {
      t += dt;
      circle.rotation.y += dt * 1.6;
      circle.scale.setScalar((Math.min(1, t / 0.6) || 0.01) * sc);
      for (const m of parts) m.material.opacity = Math.min(1, Math.max(0, (1.8 - t) / 0.4));
      if (t < 1.8) return true;
      scene.remove(circle); for (const m of parts) { m.geometry.dispose(); m.material.dispose(); }
      return false;
    });
    const tex = rockTextures();
    const g = new THREE.SphereGeometry(6, 72, 54), pos = g.attributes.position, v = new THREE.Vector3();
    for (let i = 0; i < pos.count; i++) { v.fromBufferAttribute(pos, i); v.multiplyScalar(0.92 + 0.1 * Math.sin(v.x * 1.1 + v.y * 0.7) * Math.sin(v.y * 1.3 + v.z) + 0.06 * Math.sin(v.z * 2.9 + v.x * 2.1) + 0.03 * Math.sin(v.x * 6 + v.y * 5 + v.z * 7)); pos.setXYZ(i, v.x, v.y, v.z); }
    g.computeVertexNormals();
    let mt = -1.4, emit = 0;
    const rock = mesh(g, new THREE.MeshStandardMaterial({ map: tex.map, emissive: 0xffffff, emissiveMap: tex.glow, emissiveIntensity: 1.5, bumpMap: tex.map, bumpScale: 0.6, roughness: 0.95 }), x, y + top, z);
    const aura = mesh(new THREE.IcosahedronGeometry(8, 2), glow(0xff5a14, 0.35), x, y + top, z);
    rock.scale.setScalar(sc);
    rock.visible = aura.visible = false;
    acts.push((dt) => {
      mt += dt;
      if (mt < 0) return true;
      const k = Math.min(1, mt / 3), h = top * (1 - k * (0.5 + 0.5 * k));
      rock.visible = aura.visible = true;
      rock.position.set(x, y + h + 2, z); aura.position.copy(rock.position);
      rock.rotation.x += dt * 1.2; rock.rotation.z += dt * 0.7;
      aura.scale.setScalar((1 + Math.sin(mt * 25) * 0.06) * sc);
      for (emit += dt; emit > 0.03; emit -= 0.03) {
        const s = (2 + Math.random() * 3) * sc;
        temp(mesh(new THREE.IcosahedronGeometry(s, 0), glow(Math.random() < 0.5 ? 0xff2a0a : 0xffa022, 0.75), x + (Math.random() - 0.5) * 6, rock.position.y + 4, z + (Math.random() - 0.5) * 6), 0.9, (m, q, d) => { m.position.y += 6 * d; m.scale.setScalar(1 - q * 0.9); m.material.opacity = 0.75 * (1 - q); });
      }
      if (k < 1) return true;
      kill(rock); kill(aura); impact(x, y, z, r * 0.7, 2.2); ring(x, y, z, r, 0xff5a1f, 1.4);
      return false;
    });
  }

  // 보라색 잔상: 지금 자세를 복사해 남겨요
  const hidden = [];
  function ghost(obj, life = 0.45, burst = false) {
    const mat = glow(0xa03cff, 0.45), drop = [], data = [];
    // 캐릭터의 userData(애니메이션 정보)는 자기 자신을 가리켜서 그대로 복사하면 오류가 나요 → 복사하는 동안만 비워 둬요
    obj.traverse((o) => { data.push([o, o.userData]); o.userData = {}; });
    let c;
    try { c = SkeletonUtils.clone(obj); } finally { for (const [o, u] of data) o.userData = u; }
    c.traverse((o) => { if (o.isSprite || o.isLine || o.isPoints) drop.push(o); else if (o.isMesh) { o.material = mat; o.frustumCulled = false; } });
    for (const o of drop) o.removeFromParent();
    scene.add(c);
    const base = c.scale.clone();
    let t = 0;
    acts.push((dt) => {
      t += dt;
      const k = Math.min(1, t / life), boom = burst ? Math.max(0, (t - life + 0.25) / 0.25) : 0;
      c.scale.copy(base).multiplyScalar(1 + boom * 0.9);
      mat.opacity = burst ? 0.55 * (1 - boom * 0.9) : 0.45 * (1 - k);
      if (t < life) return true;
      scene.remove(c); mat.dispose();
      c.traverse((o) => { if (o.isSkinnedMesh) o.skeleton.dispose(); });
      return false;
    });
  }
  // 팬텀 일섬: 0~1.15초 몬스터를 비추며 8연속 베기 → 몬스터 뒤에서 포즈 → 2.15초 터짐
  let cine = null, bladeTex = null;
  function blade() {   // 가운데는 하얗고 끝은 사라지는 칼날 빛
    if (bladeTex) return bladeTex;
    const c = document.createElement('canvas'); c.width = 256; c.height = 32;
    const g = c.getContext('2d');
    for (const [h, color] of [[30, 'rgba(120,20,220,0.35)'], [14, 'rgba(190,90,255,0.8)'], [4, '#ffffff']]) { g.fillStyle = color; g.beginPath(); g.ellipse(128, 16, 126, h / 2, 0, 0, 7); g.fill(); }
    return (bladeTex = new THREE.CanvasTexture(c));
  }
  function streak(x, y, z, len, wide, roll, yaw, life) {
    const mat = glow(0xffffff); mat.map = blade();
    const m = mesh(new THREE.PlaneGeometry(len, wide), mat, x, y, z);
    m.rotation.set(0, yaw, roll, 'YXZ');
    temp(m, life, (o, k) => { o.scale.set(0.3 + Math.min(1, k * 5), 1 - k * 0.8, 1); o.material.opacity = 1 - k * k; });
  }
  function sparks(x, y, z, n) {
    for (let i = 0; i < n; i++) {
      const v = new THREE.Vector3(Math.random() - 0.5, Math.random() - 0.3, Math.random() - 0.5).normalize().multiplyScalar(8 + Math.random() * 16);
      const m = mesh(new THREE.BoxGeometry(0.05, 0.05, 0.7), glow(i % 3 ? 0xc46bff : 0xffffff), x, y, z);
      m.lookAt(x + v.x, y + v.y, z + v.z);
      temp(m, 0.3 + Math.random() * 0.3, (o, k, dt) => { o.position.addScaledVector(v, dt * (1 - k)); o.material.opacity = 1 - k; });
    }
  }
  function flash(color, ms) {
    const d = document.createElement('div');
    d.style.cssText = 'position:fixed;inset:0;pointer-events:none;z-index:9998;background:' + color + ';transition:opacity ' + ms + 'ms';
    document.body.appendChild(d);
    requestAnimationFrame(() => requestAnimationFrame(() => { d.style.opacity = '0'; }));
    setTimeout(() => d.remove(), ms + 100);
  }
  function letterbox(ms) {
    for (const side of ['top', 'bottom']) {
      const d = document.createElement('div');
      d.style.cssText = 'position:fixed;left:0;right:0;height:11vh;background:#000;pointer-events:none;z-index:9999;' + side + ':0';
      document.body.appendChild(d);
      setTimeout(() => d.remove(), ms);
    }
  }
  function phantom(obj, x, y, z, ux, uz, mine) {
    let t = 0, n = 0, posed = false, boomed = false;
    hidden.push({ obj, t: 1.15 });
    if (mine) { cine = { obj, t: 0, x, y, z, ux, uz }; letterbox(2950); }
    ring(x, y, z, 5, 0x9b30ff, 1.4);
    acts.push((dt) => {
      t += dt;
      while (n < 8 && t >= n * 0.13) {
        const a = n * 2.4, keep = { p: obj.position.clone(), r: obj.rotation.y, v: obj.visible };
        obj.position.set(x + Math.sin(a) * 1.9, y, z + Math.cos(a) * 1.9); obj.rotation.y = a + Math.PI; obj.visible = true;
        ghost(obj, 0.5, false);
        obj.position.copy(keep.p); obj.rotation.y = keep.r; obj.visible = keep.v;
        const face = cine && cine.obj === obj ? cine.face : a;   // 베는 선은 카메라 쪽을 보게
        streak(x, y + 1.1, z, 5.5, 0.9, n * 1.25 + 0.4, face, 0.3);
        streak(x, y + 1.1, z, 3.5, 0.45, n * 1.25 + 1.9, face, 0.22);
        sparks(x, y + 1.3, z, 12);
        n++;
      }
      if (t >= 1.15 && !posed) { posed = true; obj.userData.coolT = 1.8; streak(x, y + 1.4, z, 16, 0.5, 0.06, Math.atan2(ux, uz), 0.8); }
      if (t >= 2.15 && !boomed) {
        boomed = true; shake = 0.9; shakeT = 0.6;
        if (mine) flash('rgba(180,110,255,0.75)', 450);
        for (const roll of [0.75, -0.75]) streak(x, y + 1.6, z, 13, 1.5, roll, Math.atan2(ux, uz), 0.7);
        for (const [r, l] of [[9, 0.8], [5, 0.55]]) ring(x, y, z, r, 0xb14cff, l);
        sparks(x, y + 1.5, z, 70);
        debris(x, y + 1, z, 30, 9, 0.16, 0x8a2be2);
        temp(mesh(new THREE.CylinderGeometry(0.9, 1.4, 16, 24, 1, true), glow(0x9b30ff, 0.7), x, y + 8, z), 0.7, (m, k) => { m.scale.set(1 + k * 1.5, 1, 1 + k * 1.5); m.material.opacity = 0.7 * (1 - k); });
      }
      return !boomed;
    });
  }
  function place(camera, tx, ty, tz, cx, cy, cz) {   // 실내에서는 벽·천장 앞까지만 카메라를 뒤로 빼요
    let k = 1;
    if (inside && inside.clamp(tx, ty, tz)) {
      for (k = 0.15; k < 1; k += 0.08) {
        const nk = k + 0.08, px = tx + (cx - tx) * nk, py = ty + (cy - ty) * nk, pz = tz + (cz - tz) * nk, q = inside.clamp(px, py, pz);
        if (Math.abs(q.x - px) + Math.abs(q.y - py) + Math.abs(q.z - pz) > 1e-3) break;
      }
      k = Math.min(1, k);
    }
    camera.position.set(tx + (cx - tx) * k, ty + (cy - ty) * k, tz + (cz - tz) * k);
    camera.lookAt(tx, ty, tz);
  }
  function cinema(camera, c) {
    const { x, y, z, ux, uz, t } = c;
    if (t < 1.15) {   // 베는 동안: 몬스터를 가까이에서 보기
      const a = Math.atan2(-ux, -uz) + 0.75 + t * 0.55, d = 6 - t * 1.2;
      c.face = a;
      place(camera, x, y + 1.0, z, x + Math.sin(a) * d, y + 2.4, z + Math.cos(a) * d);
    } else {          // 마무리: 앞쪽 낮은 곳에서 → 포즈 잡은 나는 앞, 당한 몬스터는 뒤
      const p = c.obj.position, push = Math.min(1, (t - 1.15) / 1.7);
      const py = ground(p.x, p.z), d = 4.6 - push * 0.9;
      c.obj.rotation.y = Math.atan2(ux, uz);
      place(camera, p.x * 0.7 + x * 0.3, py + 1.1, p.z * 0.7 + z * 0.3, p.x + ux * d - uz * 2.0, py + 1.0, p.z + uz * d + ux * 2.0);
    }
  }

  function update(dt) {
    if (cine && (cine.t += dt) > 2.95) cine = null;
    for (let i = hidden.length - 1; i >= 0; i--) if ((hidden[i].t -= dt) <= 0) hidden.splice(i, 1);
    shakeT = Math.max(0, shakeT - dt);
    for (let i = acts.length - 1; i >= 0; i--) {
      let keep = false;
      try { keep = acts[i](dt); } catch (err) { console.error('각성 이펙트 오류:', err); }   // 하나가 고장 나도 게임은 멈추지 않게
      if (!keep) acts.splice(i, 1);
    }
  }
  function before(camera, myObj) {
    add.set(0, 0, 0);
    if (cine) { cine.back = [camera.position.clone(), camera.quaternion.clone(), cine.obj.rotation.y]; }
    for (const h of hidden) { h.was = h.obj.visible; h.obj.visible = false; }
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
    if (cine) cinema(camera, cine);
    camera.position.add(add);
  }
  function after(camera) {
    camera.position.sub(add);
    if (cine && cine.back) { camera.position.copy(cine.back[0]); camera.quaternion.copy(cine.back[1]); cine.obj.rotation.y = cine.back[2]; }
    for (const h of hidden) h.obj.visible = h.was;
    while (undo.length) { const [o, p, rx, order] = undo.pop(); o.position.copy(p); o.rotation.x = rx; o.rotation.order = order; }
  }
  return { finalSlash, meteor, ghost, phantom, update, before, after };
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
