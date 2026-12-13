import * as THREE from 'three';
import { damp } from './util.js';
import { pointInBox } from './combat.js';

const POSE = {
  garand: {
    scale: 0.92,
    hip: { x: 0.34, y: -0.3, z: -0.58, rx: 0.04, ry: 0.16, rz: -0.02 },
    ads: { x: 0.0, y: -0.16, z: -0.46, rx: 0.0, ry: 0.0, rz: 0.0 },
  },
  thompson: {
    scale: 1.18,
    hip: { x: 0.28, y: -0.32, z: -0.4, rx: 0.08, ry: 0.16, rz: -0.03 },
    ads: { x: 0.02, y: -0.22, z: -0.34, rx: 0.01, ry: 0.02, rz: 0 },
  },
  grenade: {
    scale: 1.35,
    hip: { x: 0.34, y: -0.26, z: -0.46, rx: 0.55, ry: -0.25, rz: 0.15 },
    ads: { x: 0.34, y: -0.26, z: -0.46, rx: 0.55, ry: -0.25, rz: 0.15 },
  },
};

export function createArsenal(camera, scene, mats, audio) {
  const built = {
    garand: buildGarand(mats),
    thompson: buildThompson(mats),
    grenade: buildGrenadeView(mats),
  };
  const weapons = [
    { id: 'garand', nameKey: 'wGarand', mag: 8, magSize: 8, reserve: 48, semi: true, rpm: 380, dmg: 36, spread: 0.006, range: 120, reload: 1.65, ads: 1 },
    { id: 'thompson', nameKey: 'wThompson', mag: 30, magSize: 30, reserve: 90, semi: false, rpm: 700, dmg: 15, spread: 0.02, range: 70, reload: 1.85, ads: 0.45 },
    { id: 'grenade', nameKey: 'wGrenade', mag: 4, magSize: 4, reserve: 0, semi: true, throwable: true, ads: 0 },
  ];
  weapons.forEach((w) => {
    w.view = built[w.id];
    camera.add(w.view.root);
  });

  let index = 0;
  let aim = 0;
  let recoil = 0;
  let recoilKick = 0;
  let reloadT = 0;
  let reloadDur = 1;
  let fireCd = 0;
  let latch = false;
  let bob = 0;
  let active = false;
  let throwAnim = 0;
  const grenades = [];
  const debris = [];
  const right = new THREE.Vector3();
  let groundFn = () => 0;

  function current() { return weapons[index]; }

  function equip(i) {
    index = (i + weapons.length) % weapons.length;
    reloadT = 0;
    throwAnim = 0;
    syncVisibility();
  }

  function syncVisibility() {
    for (let i = 0; i < weapons.length; i++) {
      weapons[i].view.root.visible = active && i === index;
    }
  }

  function beginReload(w) {
    if (!w || w.throwable) return;
    if (reloadT > 0) return;
    if (w.mag >= w.magSize || w.reserve <= 0) return;
    reloadT = w.reload;
    reloadDur = w.reload;
  }

  function ejectClip() {
    const w = weapons[0];
    const port = w.view.port;
    const pos = new THREE.Vector3();
    port.getWorldPosition(pos);
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(0.045, 0.055, 0.07), mats.brass);
    mesh.position.copy(pos);
    scene.add(mesh);
    right.set(1, 0, 0).applyQuaternion(camera.quaternion);
    const v = new THREE.Vector3().copy(right).multiplyScalar(2.4);
    v.y += 2.6;
    debris.push({ mesh, v, life: 1.5 });
  }

  function shoot(w, hooks) {
    if (w.mag <= 0) {
      audio.dry();
      beginReload(w);
      return;
    }
    w.mag -= 1;
    recoil = 1;
    recoilKick = w.id === 'garand' ? 0.018 : 0.006;
    if (w.id === 'garand') audio.garand();
    else audio.thompson();
    fireCd = w.semi ? 0.16 : 60 / w.rpm;
    hooks.onShot({
      damage: w.dmg,
      spread: w.spread,
      range: w.range,
      kick: recoilKick,
    });
    if (w.id === 'garand' && w.mag === 0) {
      audio.ping();
      ejectClip();
      w.view.clip.visible = false;
      if (w.reserve > 0) beginReload(w);
    }
  }

  function throwGrenade(hooks) {
    const nade = weapons[2];
    if (nade.mag <= 0) {
      audio.dry();
      return;
    }
    if (throwAnim > 0) return;
    nade.mag -= 1;
    throwAnim = 0.28;
    fireCd = 0.45;
    const pos = new THREE.Vector3();
    camera.getWorldPosition(pos);
    const dir = new THREE.Vector3();
    camera.getWorldDirection(dir);
    pos.addScaledVector(dir, 0.7);
    pos.y -= 0.15;
    const vel = dir.multiplyScalar(17.5);
    vel.y += 5.2;
    const mesh = buildGrenadeMesh(mats);
    mesh.position.copy(pos);
    scene.add(mesh);
    grenades.push({ pos, vel, fuse: 3.15, mesh });
    hooks.onThrow();
  }

  function finishReload(w) {
    const need = w.magSize - w.mag;
    const take = Math.min(need, w.reserve);
    w.mag += take;
    w.reserve -= take;
    if (w.id === 'garand' && w.view.clip) w.view.clip.visible = w.mag > 0;
  }

  function reset() {
    weapons[0].mag = 8;
    weapons[0].reserve = 48;
    weapons[1].mag = 30;
    weapons[1].reserve = 90;
    weapons[2].mag = 4;
    index = 0;
    aim = 0;
    recoil = 0;
    reloadT = 0;
    fireCd = 0;
    latch = false;
    throwAnim = 0;
    if (weapons[0].view.clip) weapons[0].view.clip.visible = true;
    for (let i = 0; i < grenades.length; i++) scene.remove(grenades[i].mesh);
    grenades.length = 0;
    for (let i = 0; i < debris.length; i++) scene.remove(debris[i].mesh);
    debris.length = 0;
    syncVisibility();
  }

  function grantAmmo() {
    const g = weapons[0];
    const t = weapons[1];
    const n = weapons[2];
    g.reserve = Math.min(96, g.reserve + 24);
    t.reserve = Math.min(180, t.reserve + 60);
    n.mag = Math.min(6, n.mag + 1);
  }

  return {
    weapons,
    current,
    aim: () => aim * (current().ads || 0),
    kick: () => recoilKick,
    consumeKick() { const k = recoilKick; recoilKick = 0; return k; },
    equip,
    cycle(dir) { equip(index + dir); },
    reload() { beginReload(current()); },
    reset,
    grantAmmo,
    setActive(on) { active = on; syncVisibility(); },
    grenadeCount: () => weapons[2].mag,
    update(dt, input, hooks) {
      groundFn = hooks.ground || groundFn;
      const w = current();
      fireCd = Math.max(0, fireCd - dt);
      if (input.equip >= 0) equip(input.equip);
      if (input.cycle) equip(index + input.cycle);
      if (input.reloadEdge) beginReload(current());
      if (input.grenadeEdge) throwGrenade(hooks);
      if (input.fireEdge) latch = true;

      const pose = POSE[w.id];
      const wantAim = !!(input.ads && w.ads && reloadT <= 0 && !w.throwable);
      aim = damp(aim, wantAim ? 1 : 0, 12, dt);
      recoil = damp(recoil, 0, 10, dt);
      if (reloadT > 0) {
        reloadT -= dt;
        if (reloadT <= 0) {
          reloadT = 0;
          finishReload(w);
        }
      }
      if (throwAnim > 0) throwAnim -= dt;

      const canFire = active && reloadT <= 0 && throwAnim <= 0 && fireCd <= 0;
      if (canFire) {
        if (w.throwable) {
          if (latch) {
            latch = false;
            throwGrenade(hooks);
          }
        } else if (w.semi) {
          const mobile = input.touchHeld && !input.mouseHeld && fireCd <= 0;
          if (latch || mobile) {
            latch = false;
            shoot(w, hooks);
          }
        } else if (input.mouseHeld || input.touchHeld || latch) {
          latch = false;
          shoot(w, hooks);
        }
      }
      if (!input.mouseHeld && !input.touchHeld && !input.fireEdge) {
        /* keep a single latched semi shot */
      }

      const hip = pose.hip;
      const ads = pose.ads;
      const k = aim * (w.ads || 0);
      bob += dt * (input.sprint ? 13 : 9) * (input.moving ? 1 : 0.15);
      const bobAmp = input.moving ? (input.crouch > 0.5 ? 0.004 : 0.01) : 0.003;
      const reloadP = reloadT > 0 ? Math.sin((1 - reloadT / reloadDur) * Math.PI) : 0;
      const throwP = throwAnim > 0 ? Math.sin((0.28 - throwAnim) / 0.28 * Math.PI) : 0;
      w.view.root.position.set(
        hip.x + (ads.x - hip.x) * k + Math.cos(bob * 0.5) * bobAmp,
        hip.y + (ads.y - hip.y) * k + Math.sin(bob) * bobAmp - reloadP * 0.1 - throwP * 0.05,
        hip.z + (ads.z - hip.z) * k + recoil * (w.id === 'thompson' ? 0.04 : 0.07),
      );
      w.view.root.rotation.set(
        hip.rx + (ads.rx - hip.rx) * k + recoil * 0.16 - throwP * 0.8,
        hip.ry + (ads.ry - hip.ry) * k,
        hip.rz + (ads.rz - hip.rz) * k + reloadP * 0.4,
      );
      w.view.root.scale.setScalar(pose.scale);
      if (w.id === 'garand' && w.view.clip) w.view.clip.visible = w.mag > 0 && reloadT <= 0;

      stepGrenades(dt, hooks);
      stepDebris(dt);
      syncVisibility();
    },
  };

  function stepGrenades(dt, hooks) {
    for (let i = grenades.length - 1; i >= 0; i--) {
      const g = grenades[i];
      g.fuse -= dt;
      g.vel.y -= 17.2 * dt;
      g.pos.addScaledVector(g.vel, dt);
      const gy = hooks.ground(g.pos.x, g.pos.z) + 0.12;
      if (g.pos.y < gy) {
        g.pos.y = gy;
        if (g.vel.y < 0) g.vel.y *= -0.33;
        g.vel.x *= 0.7;
        g.vel.z *= 0.7;
      }
      bounceBoxes(g, hooks.colliders);
      g.mesh.position.copy(g.pos);
      g.mesh.rotation.x += dt * 4;
      g.mesh.rotation.y += dt * 2.4;
      const breach = pointInBox(g.pos, hooks.slit)
        || dist3(g.pos, hooks.slitCenter) < 1.75;
      if (g.fuse <= 0 || breach) {
        scene.remove(g.mesh);
        grenades.splice(i, 1);
        hooks.onExplode(g.pos, breach);
      }
    }
  }

  function bounceBoxes(g, colliders) {
    const r = 0.12;
    for (let i = 0; i < colliders.length; i++) {
      const b = colliders[i];
      if (!b.blocksMove) continue;
      if (g.pos.x < b.min.x - r || g.pos.x > b.max.x + r) continue;
      if (g.pos.y < b.min.y - r || g.pos.y > b.max.y + r) continue;
      if (g.pos.z < b.min.z - r || g.pos.z > b.max.z + r) continue;
      const dl = g.pos.x - (b.min.x - r);
      const dr = (b.max.x + r) - g.pos.x;
      const db = g.pos.y - (b.min.y - r);
      const dt = (b.max.y + r) - g.pos.y;
      const dn = g.pos.z - (b.min.z - r);
      const df = (b.max.z + r) - g.pos.z;
      const m = Math.min(dl, dr, db, dt, dn, df);
      if (m === dl) { g.pos.x = b.min.x - r; g.vel.x = -Math.abs(g.vel.x) * 0.45; }
      else if (m === dr) { g.pos.x = b.max.x + r; g.vel.x = Math.abs(g.vel.x) * 0.45; }
      else if (m === db) { g.pos.y = b.min.y - r; g.vel.y = -Math.abs(g.vel.y) * 0.35; }
      else if (m === dt) { g.pos.y = b.max.y + r; g.vel.y = Math.abs(g.vel.y) * 0.35; }
      else if (m === dn) { g.pos.z = b.min.z - r; g.vel.z = -Math.abs(g.vel.z) * 0.45; }
      else { g.pos.z = b.max.z + r; g.vel.z = Math.abs(g.vel.z) * 0.45; }
    }
  }

  function stepDebris(dt) {
    for (let i = debris.length - 1; i >= 0; i--) {
      const d = debris[i];
      d.life -= dt;
      d.v.y -= 12 * dt;
      d.mesh.position.addScaledVector(d.v, dt);
      d.mesh.rotation.x += dt * 6;
      const gy = groundFn(d.mesh.position.x, d.mesh.position.z) + 0.05;
      if (d.mesh.position.y < gy) {
        d.mesh.position.y = gy;
        d.v.y *= -0.3;
        d.v.x *= 0.6;
      }
      if (d.life <= 0) {
        scene.remove(d.mesh);
        debris.splice(i, 1);
      }
    }
  }

  }

function dist3(a, b) {
  const dx = a.x - b.x;
  const dy = a.y - b.y;
  const dz = a.z - b.z;
  return Math.hypot(dx, dy, dz);
}

function box(parent, mat, w, h, d, x, y, z, rx = 0, ry = 0, rz = 0) {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
  mesh.position.set(x, y, z);
  mesh.rotation.set(rx, ry, rz);
  parent.add(mesh);
  return mesh;
}

function buildGarand(mats) {
  const root = new THREE.Group();
  const stock = box(root, mats.wood, 0.09, 0.13, 0.34, 0.02, -0.05, -0.02, -0.28);
  box(root, mats.woodDark, 0.075, 0.08, 0.16, 0.01, -0.01, -0.22);
  const receiver = box(root, mats.metal, 0.078, 0.08, 0.22, 0.0, 0.04, -0.32);
  box(root, mats.metalDark, 0.045, 0.035, 0.12, 0.045, 0.02, -0.34);
  const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.018, 0.42, 6), mats.metalDark);
  barrel.rotation.x = Math.PI / 2;
  barrel.position.set(0.0, 0.045, -0.6);
  root.add(barrel);
  box(root, mats.wood, 0.05, 0.038, 0.22, 0.0, 0.07, -0.46);
  box(root, mats.metal, 0.014, 0.045, 0.016, 0.0, 0.09, -0.8);
  box(root, mats.metal, 0.036, 0.04, 0.018, 0.0, 0.09, -0.24);
  box(root, mats.metalDark, 0.02, 0.045, 0.06, 0.0, -0.02, -0.24);
  const clip = box(root, mats.brass, 0.032, 0.045, 0.05, 0.0, 0.09, -0.34);
  box(root, mats.glove, 0.09, 0.07, 0.1, 0.03, -0.03, -0.2);
  box(root, mats.glove, 0.08, 0.04, 0.08, 0.02, 0.0, -0.24);
  box(root, mats.glove, 0.09, 0.055, 0.09, 0.0, 0.02, -0.5);
  box(root, mats.olive, 0.14, 0.14, 0.24, 0.08, -0.12, 0.02, -0.4, 0.05, 0.15);
  const port = new THREE.Object3D();
  port.position.set(0.05, 0.07, -0.32);
  root.add(port);
  const muzzle = new THREE.Object3D();
  muzzle.position.set(0.0, 0.045, -0.84);
  root.add(muzzle);
  return { root, clip, port, muzzle, receiver, stock };
}

function buildThompson(mats) {
  const root = new THREE.Group();
  box(root, mats.wood, 0.07, 0.1, 0.32, 0.01, -0.02, -0.02, -0.35);
  box(root, mats.metal, 0.075, 0.08, 0.26, 0.0, 0.03, -0.28);
  const barrelGeo = new THREE.CylinderGeometry(0.018, 0.02, 0.32, 6);
  const barrel = new THREE.Mesh(barrelGeo, mats.metalDark);
  barrel.rotation.x = Math.PI / 2;
  barrel.position.set(0, 0.035, -0.52);
  root.add(barrel);
  box(root, mats.metal, 0.04, 0.035, 0.05, 0, 0.04, -0.7);
  box(root, mats.wood, 0.05, 0.055, 0.16, 0, -0.02, -0.42);
  box(root, mats.metalDark, 0.04, 0.2, 0.045, 0, -0.12, -0.26);
  box(root, mats.woodDark, 0.05, 0.14, 0.06, 0, -0.08, -0.14, 0.4);
  box(root, mats.metal, 0.035, 0.025, 0.04, 0.05, 0.04, -0.24);
  box(root, mats.glove, 0.09, 0.08, 0.1, 0.03, -0.04, -0.16);
  box(root, mats.glove, 0.08, 0.05, 0.08, 0.01, -0.01, -0.4);
  box(root, mats.olive, 0.15, 0.14, 0.28, 0.09, -0.12, 0.02, -0.4, 0, 0.2);
  const muzzle = new THREE.Object3D();
  muzzle.position.set(0, 0.035, -0.74);
  root.add(muzzle);
  return { root, muzzle, clip: null, port: muzzle };
}

function buildGrenadeView(mats) {
  const root = new THREE.Group();
  const body = new THREE.Mesh(new THREE.IcosahedronGeometry(0.075, 0), mats.oliveDark);
  body.position.set(0, 0, -0.32);
  root.add(body);
  const fuse = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.014, 0.07, 5), mats.metal);
  fuse.position.set(0, 0.07, -0.32);
  root.add(fuse);
  box(root, mats.metalDark, 0.012, 0.05, 0.02, 0.02, 0.05, -0.3);
  box(root, mats.glove, 0.1, 0.08, 0.1, 0.02, -0.04, -0.3);
  box(root, mats.olive, 0.14, 0.12, 0.22, 0.06, -0.1, -0.16, -0.4);
  return { root, muzzle: body, clip: null, port: body };
}

function buildGrenadeMesh(mats) {
  const group = new THREE.Group();
  const body = new THREE.Mesh(new THREE.IcosahedronGeometry(0.09, 0), mats.oliveDark);
  const fuse = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.016, 0.08, 5), mats.metal);
  fuse.position.y = 0.08;
  const lever = new THREE.Mesh(new THREE.BoxGeometry(0.012, 0.06, 0.02), mats.metalDark);
  lever.position.set(0.02, 0.05, 0);
  group.add(body, fuse, lever);
  return group;
}
