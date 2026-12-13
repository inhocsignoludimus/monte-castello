import * as THREE from 'three';
import { damp, dist2 } from './util.js';
import { groundHeight } from './terrain.js';
import { rayCapsule } from './combat.js';

const ALLY_ROUTES = [
  [
    [-4.6, 16.2], [-7.2, 22], [-8.4, 29.5], [-11.2, 36.5],
    [-12.3, 44.5], [-11.0, 51.6], [-5.5, 58.5], [0.9, 66.2], [1.5, 68.2],
  ],
  [
    [-1.1, 20.6], [-4.2, 26.5], [-6.8, 33], [-9.4, 40.5],
    [-10.6, 48], [-7.6, 55], [-1.6, 61], [1.9, 65.4],
  ],
  [
    [-3.5, 13.6], [-5.8, 19.5], [-7.4, 27], [-9.8, 35],
    [-11.6, 43], [-9.6, 50.5], [-3.6, 57.5], [1.1, 64.2],
  ],
];

export function createActors(scene, mats) {
  const list = [];
  const allies = [
    makeSoldier(mats, 'ally', 'Alves', ALLY_ROUTES[0]),
    makeSoldier(mats, 'ally', 'Ribeiro', ALLY_ROUTES[1]),
    makeSoldier(mats, 'ally', 'Nunes', ALLY_ROUTES[2]),
  ];
  const enemies = [
    makeSoldier(mats, 'enemy', 'outpost', [[-5.2, 27.4]], 0.2),
    makeSoldier(mats, 'enemy', 'outpost', [[-1.5, 28.6]], 1.1),
    makeSoldier(mats, 'enemy', 'outpost', [[2.7, 27.1]], 2.0),
    makeSoldier(mats, 'enemy', 'outpost', [[6.1, 30.2]], 2.8),
    makeSoldier(mats, 'enemy', 'mid', [[-2.2, 39.8]], 0.4),
    makeSoldier(mats, 'enemy', 'mid', [[3.5, 42.8]], 1.6),
    makeSoldier(mats, 'enemy', 'mid', [[7.4, 38.6]], 2.4),
    makeSoldier(mats, 'enemy', 'bunker', [[2.5, 64.3]], 0.6),
    makeSoldier(mats, 'enemy', 'bunker', [[5.1, 64.9]], 1.7),
    makeSoldier(mats, 'enemy', 'bunker', [[1.3, 68.1]], 2.2),
  ];
  const mg = makeMg(mats);
  allies.forEach((a) => { list.push(a); scene.add(a.group); });
  enemies.forEach((a) => { list.push(a); scene.add(a.group); });
  list.push(mg);
  scene.add(mg.group);

  let time = 0;
  let mgActive = false;
  let mgFiring = false;
  let mgTimer = 1.2;
  let coverNag = 4;
  const muzzlePos = new THREE.Vector3();

  function reset() {
    time = 0;
    mgActive = false;
    mgFiring = false;
    mgTimer = 1.4;
    coverNag = 4;
    for (let i = 0; i < list.length; i++) {
      const a = list[i];
      a.x = a.spawnX;
      a.z = a.spawnZ;
      a.yaw = a.spawnYaw;
      a.hp = a.maxHp;
      a.alive = true;
      a.hide = a.team === 'ally' || a.kind === 'mg' ? 0.08 : 1;
      a.cool = a.team === 'enemy' ? 2.6 + (i % 5) * 0.45 : 0.8;
      a.node = 0;
      a.flash = 0;
      a.phase = i;
      a.group.visible = true;
      a.group.rotation.x = 0;
      a.coatMat.emissive.setHex(0x000000);
      place(a);
    }
  }

  function place(a) {
    const g = groundHeight(a.x, a.z);
    const sink = a.alive ? a.hide * 0.46 : 0;
    a.group.position.set(a.x, g - sink, a.z);
    a.group.rotation.order = 'YXZ';
    a.group.rotation.y = a.yaw;
    a.feetY = g + 0.08;
    a.headY = g + (a.kind === 'mg' ? 1.62 : 0.85 + (1 - a.hide) * 0.85);
    if (!a.alive) a.headY = g + 0.35;
  }

  function bodyPoint(a, out) {
    const g = groundHeight(a.x, a.z);
    out.x = a.x;
    out.y = g + 1.25 * (a.kind === 'mg' ? 1 : (1 - a.hide * 0.45));
    out.z = a.z;
    return out;
  }

  reset();

  return {
    list,
    get mgFiring() { return mgFiring && mg.alive && mgActive; },
    get mgActive() { return mgActive && mg.alive; },
    setThreat(on) { mgActive = on; },
    reset,
    update(dt, ctx) {
      time += dt;
      for (let i = 0; i < list.length; i++) {
        const a = list[i];
        if (a.flash > 0) {
          a.flash -= dt;
          a.coatMat.emissive.setHex(a.flash > 0 ? 0xffe2c4 : 0x000000);
        }
        if (!a.alive) {
          a.group.rotation.x = damp(a.group.rotation.x, Math.PI / 2, 6, dt);
          place(a);
          continue;
        }
        if (a.team === 'ally') updateAlly(a, dt, ctx);
        else if (a.kind === 'mg') updateMg(a, dt, ctx);
        else updateEnemy(a, dt, ctx);
        place(a);
        pose(a, dt);
      }
    },
  };

  function updateAlly(a, dt, ctx) {
    while (a.node < a.route.length - 1 && a.route[a.node][1] < ctx.player.z - 5) a.node++;
    const goal = a.route[a.node];
    const dx = goal[0] - a.x;
    const dz = goal[1] - a.z;
    const len = Math.hypot(dx, dz);
    let moving = 0;
    if (len > 0.8 && goal[1] <= ctx.player.z + 10) {
      const step = Math.min(len, 3.2 * dt);
      const mx = (dx / len) * step;
      const mz = (dz / len) * step;
      const g0 = groundHeight(a.x, a.z);
      const moved = ctx.move(a.x, a.z, mx, mz, 0.32, a.feetY, a.headY);
      if (groundHeight(moved.x, moved.z) - g0 < 0.85) {
        a.x = moved.x;
        a.z = moved.z;
      }
      a.yaw = Math.atan2(dx, dz);
      moving = 1;
      if (len < 1.1 && a.node < a.route.length - 1) a.node++;
    }
    const pd = dist2(a.x, a.z, ctx.player.x, ctx.player.z);
    if (pd < 0.95) {
      a.x += (a.x - ctx.player.x) * 0.08;
      a.z += (a.z - ctx.player.z) * 0.08;
    }
    a.phase += dt * (moving ? 9 : 2);
    a.hide = damp(a.hide, moving ? 0.15 : 0.35, 6, dt);
    a.cool -= dt;
    const target = nearest(a, 'enemy');
    if (!target) return;
    const td = dist2(a.x, a.z, target.x, target.z);
    if (moving < 0.5 || td < 18) a.yaw = Math.atan2(target.x - a.x, target.z - a.z);
    if (a.cool <= 0 && td < 46) {
      a.muzzle.getWorldPosition(muzzlePos);
      const aim = bodyPoint(target, _aim);
      if (!ctx.blocked(muzzlePos, aim)) {
        a.cool = 0.65 + Math.random() * 0.45;
        shoot(a, aim, ctx, 0.55, 26);
      }
    }
  }

  function updateEnemy(a, dt, ctx) {
    const pd = dist2(a.x, a.z, ctx.player.x, ctx.player.z);
    const cycle = 4.3;
    const peek = ((time + a.phase) % cycle) > 2.65 || pd < 8;
    a.hide = damp(a.hide, peek ? 0 : 1, 9, dt);
    a.phase += dt * 0.2;
    a.cool -= dt;
    if (a.hide > 0.45 || a.cool > 0) return;
    a.muzzle.getWorldPosition(muzzlePos);
    const playerAim = ctx.playerChest;
    const seePlayer = pd < 58 && !ctx.blocked(muzzlePos, playerAim);
    let tx = playerAim.x;
    let ty = playerAim.y;
    let tz = playerAim.z;
    let shootingPlayer = seePlayer;
    if (!seePlayer) {
      const ally = nearest(a, 'ally');
      if (!ally) return;
      const aim = bodyPoint(ally, _aim);
      if (ctx.blocked(muzzlePos, aim)) return;
      tx = aim.x; ty = aim.y; tz = aim.z;
      shootingPlayer = false;
    }
    a.yaw = Math.atan2(tx - a.x, tz - a.z);
    a.cool = 1.05 + Math.random() * 0.35;
    shoot(a, { x: tx, y: ty, z: tz }, ctx, seePlayer ? 0.7 : 1.1, shootingPlayer ? 9 : 14);
  }

  function updateMg(a, dt, ctx) {
    a.hide = 0;
    a.yaw = Math.PI;
    if (!mgActive) {
      mgFiring = false;
      return;
    }
    coverNag -= dt;
    mgTimer -= dt;
    if (mgTimer <= 0) {
      mgFiring = !mgFiring;
      mgTimer = mgFiring ? 1.15 : 2.45;
      if (mgFiring) {
        a.muzzle.getWorldPosition(muzzlePos);
        const ang = Math.atan2(ctx.playerChest.x - muzzlePos.x, -(ctx.playerChest.z - muzzlePos.z));
        if (Math.abs(ang) < 0.62 && coverNag <= 0) {
          ctx.say('cover');
          coverNag = 12;
        }
      }
    }
    if (!mgFiring) return;
    a.cool -= dt;
    if (a.cool > 0) return;
    a.cool = 0.072;
    a.muzzle.getWorldPosition(muzzlePos);
    const chest = ctx.playerChest;
    const ang = Math.atan2(chest.x - muzzlePos.x, -(chest.z - muzzlePos.z));
    const limit = 0.6;
    let aim;
    if (Math.abs(ang) > limit) {
      const clamped = Math.sign(ang || 1) * limit;
      const ax = muzzlePos.x + Math.sin(clamped) * 26;
      const az = muzzlePos.z - Math.cos(clamped) * 26;
      aim = { x: ax, y: groundHeight(ax, az) + 1.1, z: az };
    } else {
      const exposed = !ctx.blocked(muzzlePos, chest);
      const spread = exposed && Math.random() < 0.4 ? 0.22 : 1.5;
      aim = {
        x: chest.x + (Math.random() - 0.5) * spread,
        y: chest.y + (Math.random() - 0.5) * spread * 0.45,
        z: chest.z + (Math.random() - 0.5) * spread,
      };
    }
    shoot(a, aim, ctx, 0, 8);
    ctx.audioMg();
  }

  function shoot(a, aim, ctx, jitter, damage) {
    const gnd = groundHeight(a.x, a.z);
    a.group.position.set(a.x, gnd - (a.alive ? a.hide * 0.46 : 0), a.z);
    a.group.rotation.y = a.yaw;
    a.group.updateMatrixWorld(true);
    a.muzzle.getWorldPosition(muzzlePos);
    const dx = aim.x - muzzlePos.x + (Math.random() - 0.5) * jitter;
    const dy = aim.y - muzzlePos.y + (Math.random() - 0.5) * jitter * 0.4;
    const dz = aim.z - muzzlePos.z + (Math.random() - 0.5) * jitter;
    const len = Math.hypot(dx, dy, dz) || 1;
    const dir = { x: dx / len, y: dy / len, z: dz / len };
    const origin = { x: muzzlePos.x, y: muzzlePos.y, z: muzzlePos.z };
    const playerT = rayCapsule(
      origin.x, origin.y, origin.z, dir.x, dir.y, dir.z,
      ctx.player.x, ctx.player.z, ctx.playerFeet, ctx.playerHead, 0.36,
    );
    const hit = ctx.trace(origin, dir, 80, a.team);
    if (a.team === 'enemy' && playerT !== null && (hit.t === undefined || playerT < hit.t)) {
      ctx.tracer(origin, {
        x: origin.x + dir.x * playerT,
        y: origin.y + dir.y * playerT,
        z: origin.z + dir.z * playerT,
      }, a.kind === 'mg' ? 'mg' : 'rifle');
      ctx.hurtPlayer(damage);
      return;
    }
    ctx.tracer(origin, hit.point, a.kind === 'mg' ? 'mg' : (a.team === 'ally' ? 'ally' : 'rifle'));
    if (hit.actor) ctx.hurt(hit.actor, damage);
  }

  function nearest(from, team) {
    let best = null;
    let bestD = 1e9;
    for (let i = 0; i < list.length; i++) {
      const a = list[i];
      if (!a.alive || a.team !== team) continue;
      const d = dist2(from.x, from.z, a.x, a.z);
      if (d < bestD) { bestD = d; best = a; }
    }
    return best;
  }

  function pose(a, dt) {
    if (!a.parts) return;
    if (!a.alive) return;
    const s = Math.sin(a.phase);
    const amt = a.team === 'ally' ? 0.55 : (a.hide > 0.6 ? 0.05 : 0.2);
    a.parts.legL.rotation.x = s * amt;
    a.parts.legR.rotation.x = -s * amt;
    a.parts.armL.rotation.x = -s * amt * 0.6;
    a.parts.armR.rotation.x = 0.35 + Math.abs(s) * 0.05;
    a._dt = dt;
  }
}

const _aim = { x: 0, y: 0, z: 0 };

function makeSoldier(mats, team, tagOrName, route, phase) {
  const ally = team === 'ally';
  const coatMat = (ally ? mats.olive : mats.feld).clone();
  coatMat.emissive = new THREE.Color(0x000000);
  const helmMat = ally ? mats.oliveDark : mats.helmSteel;
  const group = new THREE.Group();
  const legL = limb(0.15, 0.5, 0.17, coatMat, mats.leather);
  const legR = limb(0.15, 0.5, 0.17, coatMat, mats.leather);
  legL.position.set(-0.1, 0.78, 0);
  legR.position.set(0.1, 0.78, 0);
  const torso = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.56, 0.26), coatMat);
  torso.position.y = 1.12;
  const armL = limb(0.13, 0.44, 0.15, coatMat, null);
  const armR = limb(0.13, 0.44, 0.15, coatMat, null);
  armL.position.set(-0.32, 1.32, 0);
  armR.position.set(0.28, 1.28, 0.08);
  const head = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.16, 0.16), mats.skin);
  head.position.y = 1.55;
  group.add(legL, legR, torso, armL, armR, head);
  if (ally) {
    const helm = new THREE.Mesh(new THREE.SphereGeometry(0.155, 6, 5), helmMat);
    helm.scale.set(1.15, 0.7, 1.18);
    helm.position.y = 1.68;
    const brim = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.035, 0.32), helmMat);
    brim.position.y = 1.61;
    group.add(helm, brim);
  } else {
    const helm = new THREE.Mesh(new THREE.SphereGeometry(0.15, 6, 5), helmMat);
    helm.scale.set(1.02, 1.2, 1.12);
    helm.position.y = 1.7;
    const skirt = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.2, 0.08, 6), helmMat);
    skirt.position.y = 1.58;
    group.add(helm, skirt);
  }
  const rifle = new THREE.Group();
  const stock = new THREE.Mesh(new THREE.BoxGeometry(0.045, 0.06, 0.34), mats.wood);
  const barrel = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.03, 0.42), mats.metalDark);
  barrel.position.z = 0.34;
  rifle.add(stock, barrel);
  rifle.position.set(0.18, 1.16, 0.12);
  rifle.rotation.x = -0.15;
  const muzzle = new THREE.Object3D();
  muzzle.position.set(0, 0, 0.58);
  rifle.add(muzzle);
  group.add(rifle);
  const spawn = route[0];
  return {
    team,
    tag: ally ? null : tagOrName,
    name: ally ? tagOrName : '',
    kind: 'rifle',
    x: spawn[0],
    z: spawn[1],
    spawnX: spawn[0],
    spawnZ: spawn[1],
    yaw: ally ? 0.15 : Math.PI,
    spawnYaw: ally ? 0.15 : Math.PI,
    hp: ally ? 130 : 100,
    maxHp: ally ? 130 : 100,
    alive: true,
    radius: 0.4,
    hide: ally ? 0.2 : 1,
    feetY: 0,
    headY: 1,
    group,
    parts: { legL, legR, armL, armR },
    muzzle,
    coatMat,
    phase: phase || 0,
    cool: 0,
    node: 0,
    flash: 0,
    route,
  };
}

function limb(w, h, d, mat, bootMat) {
  const pivot = new THREE.Group();
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
  mesh.position.y = -h / 2;
  pivot.add(mesh);
  if (bootMat) {
    const boot = new THREE.Mesh(new THREE.BoxGeometry(w * 1.05, 0.1, d * 1.25), bootMat);
    boot.position.set(0, -h, 0.03);
    pivot.add(boot);
  }
  return pivot;
}

function makeMg(mats) {
  const coatMat = mats.feld.clone();
  coatMat.emissive = new THREE.Color(0x000000);
  const group = new THREE.Group();
  const gun = new THREE.Group();
  const body = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.12, 0.55), mats.metal);
  body.position.set(0, 1.32, 0.15);
  const barrel = new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.055, 1.2), mats.metalDark);
  barrel.position.set(0, 1.36, 0.95);
  const barrel2 = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.08, 0.22), mats.metal);
  barrel2.position.set(0, 1.34, 0.4);
  const tripodA = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.7, 0.05), mats.metalDark);
  tripodA.position.set(0, 0.95, 0.05);
  tripodA.rotation.x = 0.25;
  const tripodB = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.55, 0.05), mats.metalDark);
  tripodB.position.set(-0.16, 0.85, -0.05);
  tripodB.rotation.z = 0.4;
  const tripodC = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.55, 0.05), mats.metalDark);
  tripodC.position.set(0.16, 0.85, -0.05);
  tripodC.rotation.z = -0.4;
  const muzzle = new THREE.Object3D();
  muzzle.position.set(0, 1.36, 1.58);
  gun.add(body, barrel, barrel2, tripodA, tripodB, tripodC, muzzle);
  const gunner = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.48, 0.28), coatMat);
  gunner.position.set(0, 0.7, -0.25);
  const helm = new THREE.Mesh(new THREE.SphereGeometry(0.14, 6, 5), mats.helmSteel);
  helm.position.set(0, 1.05, -0.22);
  helm.scale.set(1, 1.15, 1.1);
  group.add(gun, gunner, helm);
  const x = 3.6;
  const z = 61.9;
  return {
    team: 'enemy',
    tag: 'bunker',
    name: '',
    kind: 'mg',
    x,
    z,
    spawnX: x,
    spawnZ: z,
    yaw: Math.PI,
    spawnYaw: Math.PI,
    hp: 160,
    maxHp: 160,
    alive: true,
    radius: 0.55,
    hide: 0,
    feetY: 0,
    headY: 1.6,
    group,
    parts: null,
    muzzle,
    coatMat,
    phase: 0,
    cool: 0,
    node: 0,
    flash: 0,
    route: [[x, z]],
  };
}
