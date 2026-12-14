import * as THREE from 'three';
import { heightAt, loadingManager } from './world.js';

function tex(url) {
  const map = new THREE.TextureLoader(loadingManager).load(url);
  map.colorSpace = THREE.NoColorSpace;
  map.magFilter = THREE.NearestFilter;
  map.minFilter = THREE.NearestFilter;
  map.generateMipmaps = false;
  return map;
}

function mat(map) {
  return new THREE.MeshBasicMaterial({
    map,
    transparent: true,
    alphaTest: 0.4,
    depthWrite: true,
    fog: true,
  });
}

const ALLY_FRAMES = [tex('art/FEBPA0.png'), tex('art/FEBPB0.png'), tex('art/FEBPC0.png')].map(mat);
const ENEMY_FRAMES = [tex('art/GERMA0.png'), tex('art/GERMB0.png'), tex('art/GERMC0.png')].map(mat);
const DEAD = mat(tex('art/GERMD0.png'));
DEAD.side = THREE.DoubleSide;

function makeSoldier(team, tag, x, z, kind, phase) {
  const frames = team === 'ally' ? ALLY_FRAMES : ENEMY_FRAMES;
  const h = kind === 'mg' ? 1.55 : 1.72;
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(0.86, h), frames[0]);
  mesh.position.set(x, heightAt(x, z) + h * 0.5, z);
  mesh.userData.billboard = true;
  return {
    team,
    tag,
    kind: kind || 'rifle',
    x,
    z,
    spawnX: x,
    spawnZ: z,
    yaw: team === 'ally' ? 0 : Math.PI,
    hp: kind === 'mg' ? 90 : 58,
    alive: true,
    hide: team === 'enemy' ? 1 : 0,
    mesh,
    frames,
    h,
    phase: phase || 0,
    cool: team === 'enemy' ? 2.2 + (phase || 0) : 0.6,
    node: 0,
  };
}

const ALLY_ROUTES = [
  [[-2.2, 16], [-3, 40], [-5, 70], [-7, 110], [-8, 150], [-4, 190], [-1, 230], [0.2, 244]],
  [[1.4, 20], [0, 48], [-2, 78], [-4, 120], [-5, 158], [-1, 198], [1.4, 232]],
  [[-0.4, 12], [-1, 36], [-3, 64], [-6, 100], [-6, 140], [-3, 180], [0.6, 226]],
];

export function createActors(scene) {
  const list = [];
  ALLY_ROUTES.forEach((route, i) => {
    const a = makeSoldier('ally', null, route[0][0], route[0][1], 'rifle', i * 0.7);
    a.route = route;
    a.name = ['Alves', 'Ribeiro', 'Nunes'][i];
    list.push(a);
  });
  const posts = [
    ['fornace', -4.2, 58], ['fornace', 3.2, 63], ['fornace', -1.5, 71], ['fornace', 6, 68],
    ['cotas', -5, 116], ['cotas', 2.2, 126], ['cotas', 7.5, 120],
    ['fornello', 6.5, 178], ['fornello', 8, 186], ['fornello', 4, 184],
    ['summit', -1.6, 236], ['summit', 2.4, 238], ['summit', 0.4, 244],
  ];
  posts.forEach((p, i) => {
    list.push(makeSoldier('enemy', p[0], p[1], p[2], 'rifle', i * 0.4));
  });
  const nest = makeSoldier('enemy', 'cotas', 5.6, 171.2, 'mg', 1);
  const crest = makeSoldier('enemy', 'summit', 1.2, 231.2, 'mg', 2);
  list.push(nest, crest);
  list.forEach((a) => scene.add(a.mesh));

  let time = 0;
  let mgFiring = false;
  let mgTimer = 1.6;
  let mgAwake = false;

  function place(a) {
    const g = heightAt(a.x, a.z);
    if (!a.alive && a.team === 'enemy') {
      a.mesh.material = DEAD;
      a.mesh.scale.set(1.5, 0.45, 1);
      a.mesh.position.set(a.x, g + 0.12, a.z);
      a.mesh.userData.billboard = false;
      a.mesh.rotation.x = -Math.PI / 2;
      a.mesh.rotation.y = a.yaw;
      return;
    }
    const duck = a.alive ? a.hide : 0;
    const hh = a.h * (1 - duck * 0.42);
    a.mesh.scale.set(1, hh / a.h, 1);
    a.mesh.position.set(a.x, g + hh * 0.5, a.z);
    a.feet = g + 0.2;
    a.head = g + hh * 0.92;
  }

  function reset() {
    time = 0;
    mgFiring = false;
    mgTimer = 1.6;
    mgAwake = false;
    list.forEach((a) => {
      a.x = a.spawnX;
      a.z = a.spawnZ;
      a.hp = a.kind === 'mg' ? 90 : (a.team === 'ally' ? 80 : 58);
      a.alive = true;
      a.hide = a.team === 'enemy' ? 1 : 0;
      a.cool = a.team === 'enemy' ? 2.4 + a.phase : 0.5;
      a.node = 0;
      a.mesh.material = a.frames[0];
      a.mesh.scale.set(1, 1, 1);
      a.mesh.rotation.x = 0;
      a.mesh.userData.billboard = true;
      a.mesh.visible = true;
      place(a);
    });
  }

  reset();

  return {
    list,
    reset,
    get mgFiring() { return mgAwake && mgFiring; },
    get mgAwake() { return mgAwake; },
    setAwake(on) { mgAwake = on; },
    update(dt, ctx) {
      time += dt;
      if (mgAwake) {
        mgTimer -= dt;
        if (mgTimer <= 0) {
          mgFiring = !mgFiring;
          mgTimer = mgFiring ? 1.15 : 2.35;
          if (mgFiring && ctx.onMg) ctx.onMg();
        }
      } else mgFiring = false;
      for (let i = 0; i < list.length; i++) {
        const a = list[i];
        if (!a.alive) { place(a); continue; }
        if (a.team === 'ally') updateAlly(a, dt, ctx);
        else if (a.kind === 'mg') updateMg(a, dt, ctx);
        else updateRifle(a, dt, ctx);
        pickFrame(a, ctx.camera);
        place(a);
      }
    },
  };

  function pickFrame(a, camera) {
    if (!a.alive || !camera) return;
    const ang = Math.atan2(camera.position.x - a.x, camera.position.z - a.z);
    let rel = Math.abs(wrap(ang - a.yaw));
    const idx = rel < 0.7 ? 0 : rel < 1.7 ? 1 : 2;
    if (a.mesh.material !== a.frames[idx]) a.mesh.material = a.frames[idx];
  }

  function nearest(from, team) {
    let best = null;
    let bestD = 1e9;
    for (let i = 0; i < list.length; i++) {
      const other = list[i];
      if (!other.alive || other.team !== team) continue;
      const d = Math.hypot(from.x - other.x, from.z - other.z);
      if (d < bestD) { bestD = d; best = other; }
    }
    return best;
  }

  function updateAlly(a, dt, ctx) {
    const gate = ctx.gateZ;
    while (a.node < a.route.length - 1 && a.route[a.node][1] < ctx.player.z - 4) a.node++;
    const goal = a.route[Math.min(a.node, a.route.length - 1)];
    if (goal[1] > gate) {
      a.hide = 0.15;
    } else {
      const dx = goal[0] - a.x;
      const dz = goal[1] - a.z;
      const len = Math.hypot(dx, dz) || 1;
      if (len > 0.8) {
        const step = Math.min(len, 3.3 * dt);
        const nx = a.x + (dx / len) * step;
        const nz = a.z + (dz / len) * step;
        if (!ctx.blocked(nx, nz)) { a.x = nx; a.z = nz; }
        a.yaw = Math.atan2(dx, dz);
      } else if (a.node < a.route.length - 1) a.node++;
    }
    a.cool -= dt;
    const target = nearest(a, 'enemy');
    if (target && a.cool <= 0) {
      const from = chest(a);
      const to = chest(target);
      if (!ctx.losBlocked(from, to) && Math.hypot(a.x - target.x, a.z - target.z) < 42) {
        a.cool = 0.7 + Math.random() * 0.4;
        a.yaw = Math.atan2(target.x - a.x, target.z - a.z);
        ctx.shot(from, to, 16, a, 0.4);
      }
    }
  }

  function updateRifle(a, dt, ctx) {
    const pd = Math.hypot(a.x - ctx.player.x, a.z - ctx.player.z);
    const peek = ((time + a.phase) % 4.2) > 2.5 || pd < 8;
    a.hide += ((peek ? 0 : 1) - a.hide) * Math.min(1, dt * 8);
    a.cool -= dt;
    if (a.hide > 0.55 || a.cool > 0 || pd > 32) return;
    const from = chest(a);
    const to = ctx.playerChest;
    if (ctx.losBlocked(from, to)) return;
    a.yaw = Math.atan2(ctx.player.x - a.x, ctx.player.z - a.z);
    a.cool = 1.05 + Math.random() * 0.45;
    const spread = (Math.random() - 0.5) * 0.8;
    ctx.shot(from, {
      x: to.x + spread,
      y: to.y + spread * 0.3,
      z: to.z + (Math.random() - 0.5) * 0.8,
    }, 8, a, 0);
    ctx.enemyShot();
  }

  function updateMg(a, dt, ctx) {
    a.hide = 0;
    a.yaw = Math.PI;
    if (!mgAwake || !mgFiring) return;
    a.cool -= dt;
    if (a.cool > 0) return;
    a.cool = 0.08;
    const from = chest(a);
    const to = ctx.playerChest;
    const ang = Math.atan2(to.x - from.x, -(to.z - from.z));
    if (Math.abs(ang) > 0.7) {
      const clamped = Math.sign(ang || 1) * 0.65;
      const ax = from.x + Math.sin(clamped) * 18;
      const az = from.z - Math.cos(clamped) * 18;
      ctx.tracer(from, { x: ax, y: heightAt(ax, az) + 0.8, z: az }, 'mg');
      ctx.enemyMg();
      return;
    }
    const exposed = !ctx.losBlocked(from, to);
    const spread = exposed && Math.random() < 0.42 ? 0.25 : 1.6;
    ctx.shot(from, {
      x: to.x + (Math.random() - 0.5) * spread,
      y: to.y + (Math.random() - 0.5) * spread * 0.4,
      z: to.z + (Math.random() - 0.5) * spread,
    }, 7, a, 0, 'mg');
    ctx.enemyMg();
  }
}

function chest(a) {
  const g = heightAt(a.x, a.z);
  return { x: a.x, y: g + 1.15 * (1 - (a.hide || 0) * 0.4), z: a.z };
}

function wrap(a) {
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}
