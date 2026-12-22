// Joueur : grand être cuivré, à la première personne. Déplacement, nage, collisions, corps animé.
import * as THREE from 'three';
import { Mesher, solidMaterial, solidShadow, brasMain, lin } from './shapes.js';
import { clamp, lerp, smooth } from './gen/noise.js';

const EYE = 2.82, RAD = 0.42, GRAV = 5.6, WALK = 3.4, RUN = 9.2, SWIM = 3.2;
// Positions physiques : ZQSD (AZERTY) et WASD (QWERTY) sont les mêmes touches, plus les lettres de l'autre disposition
// quand elles n'entrent pas en conflit. event.code « KeyW » = touche Z d'un clavier AZERTY.
const MAP = { KeyW: 'f', ArrowUp: 'f', KeyS: 'b', ArrowDown: 'b', KeyA: 'l', ArrowLeft: 'l', KeyD: 'r', ArrowRight: 'r', ShiftLeft: 'run', ShiftRight: 'run', Space: 'up', KeyC: 'down', ControlLeft: 'down' };

export function makePlayer(world, isles, hAt, wAt, inter, canvas, solid, main) {
  const eye = new THREE.Vector3(), vel = new THREE.Vector3(), quat = new THREE.Quaternion(), eul = new THREE.Euler(0, 0, 0, 'YXZ'), keys = {}, feet = [new THREE.Vector3(), new THREE.Vector3()];
  const pl = { eye, vel, quat, feet, grounded: true, air: 0, contact: 3, fly: false, yaw: 0, pitch: 0, pos: new THREE.Vector3(), swim: 0, keys };
  let phase = 0, bob = 0, crouch = 0, land = 0, last = [0, 0], splash = 0, lean = 0;

  // Troncs et rochers : grille de collision de 8 m
  const cell = 8, grid = new Map(), key = (a, b) => (a + 4096) * 8192 + b + 4096, TR = [1.15, 0.5, 0.42, 0.28, 0.32, 0.3];
  const put = (x, z, r, y, lo = -1e9) => { const k = key(Math.floor(x / cell), Math.floor(z / cell)); let a = grid.get(k); if (!a) grid.set(k, (a = [])); a.push([x, z, r, y, lo]); };
  for (let i = 0; i < world.trees.length; i += 8) put(world.trees[i], world.trees[i + 2], TR[world.trees[i + 5]] * world.trees[i + 3], 1e9);
  for (const [x, y, z, s, , sp] of isles.plants) if (sp < 6) put(x, z, TR[sp] * s, y + 30 * s, y - 3);
  for (let i = 0; i < world.rocks.length; i += 8) if (world.rocks[i + 3] > 0.7) put(world.rocks[i], world.rocks[i + 2], world.rocks[i + 3] * 0.8, world.rocks[i + 1] + world.rocks[i + 3] * 0.75);
  for (const q of solid) put(...q);
  const collide = (p) => { const a = Math.floor(p.x / cell), b = Math.floor(p.z / cell); for (let v = -1; v <= 1; v++) for (let u = -1; u <= 1; u++) for (const [x, z, r, top, lo] of grid.get(key(a + u, b + v)) ?? []) { const dx = p.x - x, dz = p.z - z, d = Math.hypot(dx, dz), m = r + RAD; if (d < m && p.y < top && p.y > lo) { const k = d < 1e-3 ? 1 : d; p.x = x + (dx / k) * m; p.z = z + (dz / k) * m; const vn = (vel.x * dx + vel.z * dz) / k; if (vn < 0) { vel.x -= (vn * dx) / k; vel.z -= (vn * dz) / k; } } } };
  const floor = (x, z, y) => { const g = hAt(x, z), t = isles.top(x, z, y); return t > g && y > t - 1.2 ? t : g; };
  pl.floor = floor;

  addEventListener('keydown', (e) => { const k = MAP[e.code]; if (k) { keys[k] = true; if (e.code !== 'ShiftLeft') e.preventDefault(); } });
  addEventListener('keyup', (e) => { const k = MAP[e.code]; if (k) keys[k] = false; }); addEventListener('blur', () => { for (const k in keys) keys[k] = false; });
  document.addEventListener('mousemove', (e) => { if (document.pointerLockElement !== canvas) return; pl.yaw -= e.movementX * 0.0021; pl.pitch = clamp(pl.pitch - e.movementY * 0.0021, -1.5, 1.5); });

  // --- corps
  const SK = lin('#66503f'), DK = lin('#4b3c32'), PL = lin('#3b3d37'), BEL = lin('#8d6c54'), CL = lin('#3a4a3c');
  const part = (f) => { const m = new Mesher(); f(m); const g = m.geometry(), a = new THREE.Mesh(g, mat), s = new THREE.Mesh(g, smat); for (const o of [a, s]) { o.frustumCulled = false; o.matrixAutoUpdate = false; o.matrixWorldAutoUpdate = false; } s.matrixWorld = a.matrixWorld; all.push(a); shd.push(s); return a.matrixWorld; };
  const mat = solidMaterial(), smat = solidShadow(0), all = [], shd = [], X = (r = 0.62, p = 0, ao = 1, tr = 0.08) => [r, p, ao, tr];
  const limb = (L, prof, col, o = {}) => part((m) => m.tube(prof.map(([t, r]) => [0, -L * t, 0, r]), 18, (t) => [...(o.col ? o.col(t) : col), 0], { cap: true, ext: () => X(), bump: o.bump }));
  const UA = 0.60, FA = 0.62, TH = 0.80, SH = 0.84;
  const upper = [0, 1].map(() => limb(UA, [[-0.04, 0.085], [0.1, 0.1], [0.35, 0.088], [0.75, 0.066], [1.02, 0.06]], SK));
  const bras = brasMain(main); all.push(bras.mesh); shd.push(bras.shadow);
  // Articulations au repos (mêmes points que tools/fauna_gen.py), axe et amplitude de flexion
  const DOIGTS = [[[0.030, -0.172, 0.002], [0.037, -0.288, 0.003], [0.040, -0.372, -0.001]], [[-0.036, -0.160, -0.002], [-0.047, -0.266, -0.002], [-0.051, -0.342, -0.006]], [[0.032, -0.040, -0.010], [0.079, -0.108, -0.022], [0.108, -0.182, -0.028]]].map((J) => J.map((p) => new THREE.Vector3(...p)));
  const AXE = [new THREE.Vector3(1, 0.04, 0).normalize(), new THREE.Vector3(1, -0.10, 0).normalize(), new THREE.Vector3(0.62, 0.38, -0.55).normalize()], mP = new THREE.Matrix4(), mQ = new THREE.Matrix4(), mR = new THREE.Matrix4(), MIR = new THREE.Matrix4().makeScale(-1, 1, 1);
  const plie = (s, D, j, ang) => { const J = DOIGTS[D][j]; mR.makeRotationAxis(AXE[D], ang); mQ.multiply(mR.setPosition(J.clone().sub(J.clone().applyMatrix4(mR)))); bras.put(s, 2 + 3 * D + j, mQ); };
  const thigh = [0, 1].map(() => limb(TH, [[-0.05, 0.12], [0.1, 0.135], [0.45, 0.112], [0.85, 0.078], [1.02, 0.07]], SK)), shin = [0, 1].map(() => limb(SH, [[-0.02, 0.07], [0.12, 0.078], [0.3, 0.082], [0.7, 0.05], [1.0, 0.044]], SK, { col: (t) => lerp3(SK, DK, t * 0.5) }));
  const foot = [0, 1].map(() => part((m) => { m.tube([[0, 0.0, 0.10, 0.05], [0, -0.012, 0.0, 0.062], [0, -0.025, -0.12, 0.068], [0, -0.04, -0.22, 0.055]], 14, () => [...DK, 0], { cap: true, bump: (g) => 0.6 + 0.5 * Math.abs(Math.sin(g + 1.57)), ext: () => X() }); for (const s of [-0.055, 0, 0.055]) m.tube([[s * 0.8, -0.035, -0.18, 0.030], [s * 1.25, -0.045, -0.27, 0.026], [s * 1.5, -0.052, -0.34, 0.012]], 10, () => [...PL, 0], { cap: true, ext: () => X(0.45) }); }));
  const torso = part((m) => { m.tube([[0, -1.33, 0.02, 0.17], [0, -1.18, 0.02, 0.185], [0, -0.98, 0.0, 0.155], [0, -0.76, -0.01, 0.185], [0, -0.52, 0, 0.215], [0, -0.38, 0.02, 0.17], [0, -0.28, 0.03, 0.09]], 26, (t, g) => [...(t < 0.24 ? CL : lerp3(SK, BEL, smooth(0.2, 0.8, -Math.sin(g)))), 0], { cap: true, bump: (g, t) => (0.78 + 0.42 * Math.abs(Math.cos(g))) * (1 + (t > 0.55 && t < 0.85 ? 0.10 * Math.abs(Math.cos(g)) : 0)), ext: (t) => X(t < 0.24 ? 0.9 : 0.6) }); });
  part((m) => m.tube([[0, -0.32, 0.03, 0.075], [0, -0.16, 0.03, 0.07], [0, -0.06, 0.0, 0.12], [0, 0.10, -0.01, 0.145], [0, 0.26, 0.05, 0.10], [0, 0.34, 0.09, 0.03]], 14, () => [...SK, 0], { cap: true, ext: () => X() })); const head = all.pop().matrixWorld; // tête : ombre seulement
  function lerp3(a, b, t) { return [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)]; }

  const fM = new THREE.Matrix4(), hM = new THREE.Matrix4(), plant = [null, null], v = () => new THREE.Vector3(), B = new THREE.Matrix4(), tA = v(), tB = v(), tC = v(), tD = v(), x1 = v(), y1 = v(), z1 = v(), hip = v(), sho = v(), kne = v(), hnd = v();
  const aim = (M, a, b, fwd) => { y1.subVectors(a, b).normalize(); x1.crossVectors(y1, fwd).normalize(); z1.crossVectors(x1, y1); M.makeBasis(x1, y1, z1).setPosition(a); };
  const ik = (a, b, l1, l2, pole, out) => { tA.subVectors(b, a); let d = tA.length(); const m = (l1 + l2) * 0.999; if (d > m) { b.copy(a).addScaledVector(tA, m / d); d = m; } tA.normalize(); const c = (l1 * l1 - l2 * l2 + d * d) / (2 * d), h = Math.sqrt(Math.max(0, l1 * l1 - c * c)); tB.copy(pole).addScaledVector(tA, -pole.dot(tA)).normalize(); out.copy(a).addScaledVector(tA, c).addScaledVector(tB, h); };

  function pose(dt, sp, time) {
    const cy = Math.cos(pl.yaw), sy = Math.sin(pl.yaw), f = tC.set(-sy, 0, -cy).clone(), r = new THREE.Vector3(cy, 0, -sy), up = new THREE.Vector3(0, 1, 0), run = smooth(WALK, RUN, sp), mv = smooth(0.1, 1.2, sp), sw = pl.swim, base = eye.clone().addScaledVector(f, -0.20 - 0.05 * run + 0.0 * sw); // corps derrière la caméra
    const tf = f.clone(), tilt = 0.10 + 0.16 * run * mv + sw * 1.0, tu = up.clone().multiplyScalar(Math.cos(tilt)).addScaledVector(f, Math.sin(tilt)), tz = new THREE.Vector3().crossVectors(r, tu); torso.makeBasis(r, tu, tz).setPosition(base); if (tu.y < 0.6) torso.setPosition(base.addScaledVector(up, -0.15)); void tf; head.makeBasis(r, up, new THREE.Vector3().crossVectors(r, up)).setPosition(base);
    for (let s = 0; s < 2; s++) {
      const sd = s ? 1 : -1, ph = phase + (s ? Math.PI : 0), cs = Math.cos(ph), sn = Math.sin(ph);
      // jambes : appui linéaire, puis lancer
      hip.copy(base).addScaledVector(tu, -1.28).addScaledVector(r, sd * 0.13); const st = lerp(0.34, 0.95, run) * mv, tgt = kne.copy(hip); tgt.addScaledVector(f, 0.12 - cs * st - 0.10 * run); // appui posé au sol, puis lancer vers l'avant
      if (sn <= 0.05 && pl.grounded && sw < 0.3 && mv > 0.05) { if (!plant[s]) plant[s] = [tgt.x, tgt.z]; if (Math.hypot(plant[s][0] - hip.x, plant[s][1] - hip.z) < 1.3) { tgt.x = plant[s][0]; tgt.z = plant[s][1]; } } else plant[s] = null; let gy = floor(tgt.x, tgt.z, pl.pos.y + 0.4) + 0.075; const lift = Math.max(0, sn) * (0.16 + 0.42 * run) * mv;
      if (!pl.grounded || sw > 0.3) { gy = lerp(hip.y - 1.42, hip.y - 1.3, sw); tgt.addScaledVector(f, -sw * 0.9 + 0.12 * Math.sin(time * 5 + s * Math.PI) * sw); if (sw > 0.3) gy = hip.y - 0.5 + 0.2 * Math.sin(time * 5 + s * Math.PI); }
      tgt.y = Math.max(gy + (pl.grounded ? lift : 0), hip.y - 1.63); const ft = tgt.clone(); feet[s].set(ft.x, ft.y, ft.z); ik(hip, ft, TH, SH, f, kne); const k = kne.clone(); aim(thigh[s], hip, k, f); aim(shin[s], k, ft, f);
      const pt = pl.grounded ? -Math.max(0, sn) * 0.6 * mv : -0.7, fu = up.clone().multiplyScalar(Math.cos(pt)).addScaledVector(f, -Math.sin(pt)); foot[s].makeBasis(r, fu, new THREE.Vector3().crossVectors(r, fu)).setPosition(ft);
      // bras : avant-bras un peu levés, balancement opposé aux jambes ; brasse en nageant
      sho.copy(base).addScaledVector(tu, -0.47).addScaledVector(r, sd * 0.31); const a = cs * mv, b = time * 2.2, br = 0.5 + 0.5 * Math.cos(b);
      hnd.copy(eye).addScaledVector(r, sd * lerp(0.36 - 0.05 * run + 0.02 * a, 0.18 + 0.55 * (1 - br), sw)).addScaledVector(f, lerp(0.70 + a * (0.17 + 0.16 * run), 0.45 + 0.5 * br, sw)).addScaledVector(up, lerp(-0.66 + (0.05 + 0.10 * run) * Math.max(0, a) + 0.012 * Math.sin(time * 1.3 + s) + 0.12 * run * mv, -0.34 - 0.16 * Math.sin(b), sw) - (pl.grounded ? 0 : -0.12));
      const wr = hnd.clone(), pole = tD.copy(r).multiplyScalar(sd * 0.75).addScaledVector(up, -0.8).addScaledVector(f, -0.2); ik(sho, wr, UA, FA, pole, kne); const el = kne.clone(); aim(upper[s], sho, el, f); const top = up.clone().addScaledVector(r, sd * 0.15).normalize(); aim(fM, el, wr, top); // écailles vers le haut
      const hd = new THREE.Vector3().subVectors(wr, el).normalize().multiplyScalar(0.55).addScaledVector(f, 0.6).addScaledVector(r, sd * 0.22).addScaledVector(up, -0.05 + 0.1 * a).normalize(), hb = wr.clone().add(hd); aim(hM, wr, hb, top);
      mP.copy(hM); if (!s) mP.multiply(MIR); bras.put(s, 1, mP); mQ.copy(fM).multiply(mR.makeTranslation(0, -FA, 0)); if (!s) mQ.multiply(MIR); bras.put(s, 0, mQ);
      for (let q = 0; q < 3; q++) { mQ.copy(mP); const w = 0.035 * Math.sin(time * 0.9 + q * 1.7 + s * 2.1), c = [0.13, 0.20, 0.04][q] + w + (0.40 - 0.2 * (q === 2)) * run - 0.20 * sw; for (let j = 0; j < 3; j++) plie(s, q, j, Math.max(0.02, c * [1, 1.25, 0.8][j])); }
    }
    bras.os.needsUpdate = true; B.identity();
  }

  const fwd = v(), rgt = v(), wish = v();
  Object.assign(pl, {
    meshes: all, shadow: shd,
    teleport(x, z, yaw = 0, pitch = 0, h) { pl.pos.set(x, floor(x, z, 1e4 * 0 + hAt(x, z)), z); pl.yaw = yaw; pl.pitch = pitch; vel.set(0, 0, 0); pl.fly = h !== undefined && Number.isFinite(h); if (pl.fly) pl.pos.y = Math.max(hAt(x, z), wAt(x, z)) + h - EYE; for (let i = 0; i < 6; i++) collide(pl.pos); pl.pos.y = pl.fly ? pl.pos.y : hAt(pl.pos.x, pl.pos.z); pl.grounded = true; pl.air = 0; last = [x, z]; for (const m of all) m.visible = !pl.fly; for (const m of shd) m.visible = !pl.fly; },
    place(x, y, z) { pl.pos.set(x, y, z); vel.set(0, 0, 0); pl.grounded = false; },
    update(dt, time) {
      fwd.set(-Math.sin(pl.yaw), 0, -Math.cos(pl.yaw)); rgt.set(-fwd.z, 0, fwd.x); wish.set(0, 0, 0).addScaledVector(fwd, (keys.f ? 1 : 0) - (keys.b ? 1 : 0)).addScaledVector(rgt, (keys.r ? 1 : 0) - (keys.l ? 1 : 0)); if (wish.lengthSq() > 1) wish.normalize();
      const p = pl.pos;
      if (!pl.fly) {
        const g0 = floor(p.x, p.z, p.y + 0.3), wl = wAt(p.x, p.z), depth = wl - Math.max(hAt(p.x, p.z), -1e3), inW = wl - p.y, swim = inW > 1.75 && wl > hAt(p.x, p.z); pl.swim += ((swim ? 1 : 0) - pl.swim) * Math.min(1, dt * 5);
        const wade = clamp(inW / 1.9), spd = swim ? SWIM * (keys.run ? 1.6 : 1) : (keys.run ? RUN : WALK) * (1 - 0.6 * wade) * (keys.down ? 0.5 : 1), ac = pl.grounded || swim ? 9 : 1.4;
        vel.x += (wish.x * spd - vel.x) * Math.min(1, ac * dt); vel.z += (wish.z * spd - vel.z) * Math.min(1, ac * dt);
        // courant des rivières
        const F2 = world.flow, fi = (clamp(((p.z + 2048) / 2) | 0, 0, 2047) * 2048 + clamp(((p.x + 2048) / 2) | 0, 0, 2047)) * 4; if (inW > 0.5 && F2[fi + 3]) { p.x += ((F2[fi] - 128) / 127) * 6 * dt * 0.35 * clamp(inW); p.z += ((F2[fi + 1] - 128) / 127) * 6 * dt * 0.35 * clamp(inW); }
        // pente : au-delà de 52°, on glisse
        const e = 0.6, sx = hAt(p.x + e, p.z) - hAt(p.x - e, p.z), sz = hAt(p.x, p.z + e) - hAt(p.x, p.z - e), sl = Math.hypot(sx, sz) / (2 * e); if (pl.grounded && sl > 1.28 && g0 === hAt(p.x, p.z)) { const k = (sl - 1.28) * 9 * dt, up = (vel.x * sx + vel.z * sz) / Math.hypot(sx, sz); if (up > 0) { vel.x -= (up * sx) / Math.hypot(sx, sz); vel.z -= (up * sz) / Math.hypot(sx, sz); } vel.x -= (sx / sl) * k; vel.z -= (sz / sl) * k; }
        p.x = clamp(p.x + vel.x * dt, -2030, 2030); p.z = clamp(p.z + vel.z * dt, -2030, 2030); collide(p); const g = floor(p.x, p.z, p.y + 0.5);
        if (swim) { const sur = wl - 2.42, dive = keys.down ? -2.4 : keys.up ? 2.6 : Math.sin(pl.pitch) * (keys.f ? 2.4 : 0); const tv = p.y < sur - 0.05 || keys.down || (keys.f && pl.pitch < -0.25) ? dive + (Math.abs(dive) < 0.05 ? clamp((sur - p.y) * 0.9, 0, 0.9) : 0) : (sur - p.y) * 4; vel.y += (tv - vel.y) * Math.min(1, dt * 4); p.y += vel.y * dt; if (p.y > sur && vel.y > 0) p.y = sur; if (keys.up && p.y > sur - 0.1 && depth < 3.5) vel.y = 3.2; pl.grounded = false; pl.air = 0; if (p.y < g) { p.y = g; vel.y = Math.max(0, vel.y); } }
        else {
          if (pl.grounded && keys.up) { vel.y = 5.4; pl.grounded = false; }
          if (pl.grounded && p.y - g < 0.55 && vel.y <= 0) { p.y += (g - p.y) * Math.min(1, dt * 22); if (p.y < g) p.y = g; vel.y = 0; pl.air = 0; }
          else { vel.y -= GRAV * dt; p.y += vel.y * dt; pl.air += dt; pl.grounded = false; if (p.y <= g) { if (vel.y < -3) { land = Math.min(0.55, -vel.y * 0.06); if (inW > 0.1) inter.drop(p.x, p.z, -0.5, 8); } p.y = g; vel.y = 0; pl.grounded = true; pl.air = 0; } }
        }
        const sp = Math.hypot(vel.x, vel.z); if (inW > 0.05 && inW < 3.2) { splash += dt * (0.7 + sp); if (splash > 0.33) { splash = 0; if (sp > 0.25 || Math.random() < 0.06) inter.drop(p.x + (Math.random() - 0.5) * 0.3, p.z + (Math.random() - 0.5) * 0.3, -Math.min(0.32, 0.06 + sp * 0.05), 22); } }
        const step = lerp(1.25, 3.1, smooth(WALK, RUN, sp)); if (pl.grounded && !swim) phase += (sp * dt / step) * Math.PI; const mv = smooth(0.1, 1.5, sp) * (pl.grounded && !swim ? 1 : 0); bob += (mv - bob) * Math.min(1, dt * 7); crouch += ((keys.down && !swim ? 1 : 0) - crouch) * Math.min(1, dt * 8); land *= Math.exp(-dt * 5);
        const run = smooth(WALK, RUN, sp); pl.contact = Math.sin(phase) <= 0.05 ? 1 : 0; pl.contact += Math.sin(phase + Math.PI) <= 0.05 ? 2 : 0; lean += (((keys.l ? 1 : 0) - (keys.r ? 1 : 0)) * 0.012 * run - lean) * Math.min(1, dt * 5);
        eye.set(p.x, p.y + EYE - crouch * 1.1 - land - bob * (0.045 + 0.05 * run) * (0.5 + 0.5 * Math.cos(phase * 2)), p.z).addScaledVector(rgt, bob * (0.028 + 0.012 * run) * Math.sin(phase));
        if (swim || pl.swim > 0.05) eye.y += pl.swim * 0.05 * Math.sin(time * 1.6);
        eul.set(pl.pitch + bob * 0.004 * Math.sin(phase * 2), pl.yaw, lean + bob * 0.0035 * Math.sin(phase)); quat.setFromEuler(eul); pose(dt, sp, time);
      } else { eye.set(p.x, p.y + EYE, p.z); eul.set(pl.pitch, pl.yaw, 0); quat.setFromEuler(eul); }
    },
  }); void last;
  return pl;
}
