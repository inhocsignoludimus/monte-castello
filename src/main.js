import * as THREE from 'three';
import { createActors } from './actors.js';
import { createAudio } from './audio.js';
import { createHud } from './hud.js';
import { getLang, loadLang, setLang, t } from './i18n.js';
import { createWorld, faceBoards, heightAt, loadingManager } from './world.js';

const WORLD_W = 320;
const WORLD_H = 200;
const canvas = document.getElementById('view');
const renderer = new THREE.WebGLRenderer({
  canvas,
  antialias: false,
  alpha: false,
  powerPreference: 'high-performance',
});
renderer.setSize(WORLD_W, WORLD_H, false);
renderer.setPixelRatio(1);
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.NoToneMapping;
renderer.setClearColor(0xb7c0c6, 1);

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(72, WORLD_W / WORLD_H, 0.08, 220);
camera.rotation.order = 'YXZ';

const audio = createAudio();
const world = createWorld(scene);
const actors = createActors(scene);
const hud = createHud(
  document.getElementById('gun'),
  document.getElementById('hud'),
  document.getElementById('overlay'),
);

const keys = Object.create(null);
const was = Object.create(null);
const mouse = { left: false, right: false, edge: false, dx: 0, dy: 0 };
const touch = {
  moveX: 0, moveY: 0, fire: false, ads: false, crouch: false,
  lookDX: 0, lookDY: 0, jump: false, grenade: false, reload: false,
};

const player = {
  x: 0.2, z: 14, yaw: Math.PI, pitch: -0.22,
  hp: 100, hop: 0, vy: 0, crouch: 0, shake: 0,
};
let onGround = true;
let mode = 'title';
let objective = 0;
let clockMin = 5 * 60 + 30;
let clockAcc = 0;
let winArmed = false;
let weaponId = 'garand';
let ads = false;
let adsBlend = 0;
const guns = {
  garand: { mag: 8, magSize: 8, reserve: 64, semi: true, delay: 0.16, reload: 1.45, dmg: 24 },
  thompson: { mag: 30, magSize: 30, reserve: 90, semi: false, delay: 0.09, reload: 1.55, dmg: 10 },
};
let grenades = 4;
let fireCd = 0;
let reloadT = 0;
let gunPose = 'idle';
let gunPoseT = 0;
let latch = false;
let pain = 0;
let stepAcc = 0;
let subtitle = '';
let subT = 0;
const queue = [];
let booted = false;
const grenadeBodies = [];
const bursts = [];
const tracers = [];
const explMats = ['EXPLA0', 'EXPLB0', 'EXPLC0', 'EXPLD0'].map((name) => {
  const map = new THREE.TextureLoader(loadingManager).load(`art/${name}.png`);
  map.magFilter = THREE.NearestFilter;
  map.minFilter = THREE.NearestFilter;
  map.generateMipmaps = false;
  map.colorSpace = THREE.NoColorSpace;
  return new THREE.MeshBasicMaterial({ map, transparent: true, depthWrite: false, fog: true });
});
const nadeMat = explMats[0].clone();
nadeMat.map = new THREE.TextureLoader(loadingManager).load('art/GRNPA0.png');
nadeMat.map.magFilter = THREE.NearestFilter;
nadeMat.map.minFilter = THREE.NearestFilter;
nadeMat.map.generateMipmaps = false;
nadeMat.depthWrite = true;

loadLang();
applyLang();
fit();
window.addEventListener('resize', fit);
bindInput();
loadingManager.onLoad = () => { booted = true; };
audio.loadAll().catch(() => {});

let last = performance.now();
requestAnimationFrame(frame);
window.__MONTE__ = {
  get ready() { return booted; },
  get mode() { return mode; },
  start: startGame,
  hold(code, down) { keys[code] = !!down; },
  frameAt(where) { frameAt(where); },
  state() {
    return {
      mode, objective, hp: Math.round(player.hp), x: player.x, z: player.z,
      weapon: weaponId, mag: guns[weaponId]?.mag ?? grenades,
      allies: actors.list.filter((a) => a.team === 'ally' && a.alive).length,
      enemies: actors.list.filter((a) => a.team === 'enemy' && a.alive).length,
      clock: clockText(),
    };
  },
};

function frame(now) {
  requestAnimationFrame(frame);
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  if (!booted) return;
  if (mode === 'play') updatePlay(dt);
  faceBoards(scene, camera);
  world.sky.position.x = camera.position.x;
  world.sky.position.z = camera.position.z;
  driftSnow(dt);
  renderer.render(scene, camera);
  if (mode === 'play' || mode === 'pause') paint();
}

function startGame() {
  audio.ensure();
  reset();
  mouse.edge = false;
  mouse.left = false;
  mouse.right = false;
  mode = 'play';
  show('title', false);
  show('help', false);
  show('end', false);
  show('pause', false);
  document.getElementById('gun').classList.remove('hidden');
  document.body.classList.add('playing');
  say('start');
  if (!touching()) lockPointer();
}

function reset() {
  player.x = 0.2;
  player.z = 14;
  player.yaw = Math.PI;
  player.pitch = -0.2;
  player.hp = 100;
  player.hop = 0;
  player.vy = 0;
  player.crouch = 0;
  player.shake = 0;
  onGround = true;
  objective = 0;
  clockMin = 5 * 60 + 30;
  winArmed = false;
  weaponId = 'garand';
  grenades = 4;
  guns.garand.mag = 8;
  guns.garand.reserve = 64;
  guns.thompson.mag = 30;
  guns.thompson.reserve = 90;
  fireCd = 0;
  reloadT = 0;
  gunPose = 'idle';
  ads = false;
  queue.length = 0;
  subtitle = '';
  subT = 0;
  actors.reset();
  world.props.pickups.forEach((p) => { p.alive = true; p.mesh.visible = true; });
  grenadeBodies.forEach((g) => scene.remove(g.mesh));
  grenadeBodies.length = 0;
  bursts.forEach((b) => scene.remove(b.mesh));
  bursts.length = 0;
}

function updatePlay(dt) {
  look(dt);
  const eyeH = player.crouch > 0.5 ? 0.95 : 1.62;
  const moving = move(dt, eyeH);
  const eye = heightAt(player.x, player.z) + eyeH + player.hop;
  camera.position.set(
    player.x + (Math.random() - 0.5) * player.shake,
    eye + (Math.random() - 0.5) * player.shake * 0.5,
    player.z,
  );
  camera.rotation.set(player.pitch, player.yaw, 0);
  player.shake *= Math.exp(-6 * dt);
  adsBlend += ((ads ? 1 : 0) - adsBlend) * Math.min(1, dt * 12);
  camera.fov = 72 - adsBlend * 18;
  camera.updateProjectionMatrix();

  weapons(dt);
  actors.setAwake(objective >= 1 || player.z > 100);
  actors.update(dt, actorCtx(eye));
  grenadeStep(dt);
  burstStep(dt);
  tracerStep(dt);
  pickups();
  mission(dt);
  clockTick(dt);
  if (moving && onGround) {
    stepAcc += dt * (keys.ShiftLeft || keys.ShiftRight ? 7.5 : 4.6);
    if (stepAcc > 1.55) { stepAcc = 0; audio.step(); }
  }
  if (subT > 0) {
    subT -= dt;
    if (subT <= 0) subtitle = '';
  } else if (queue.length) {
    subtitle = t(queue.shift());
    subT = 3.2;
    audio.play('radio', 0.5);
  }
  if (pain > 0) pain -= dt;
  if (gunPoseT > 0) {
    gunPoseT -= dt;
    if (gunPoseT <= 0 && reloadT <= 0) gunPose = 'idle';
  }
}

function look(dt) {
  const zoom = 1 - adsBlend * 0.35;
  player.yaw -= mouse.dx * 0.0022 * zoom;
  player.pitch -= mouse.dy * 0.0022 * zoom;
  player.yaw -= touch.lookDX * 0.0045;
  player.pitch -= touch.lookDY * 0.0045;
  mouse.dx = 0;
  mouse.dy = 0;
  touch.lookDX = 0;
  touch.lookDY = 0;
  if (keys.ArrowLeft) player.yaw += 1.3 * dt;
  if (keys.ArrowRight) player.yaw -= 1.3 * dt;
  if (keys.ArrowUp) player.pitch += 1.05 * dt;
  if (keys.ArrowDown) player.pitch -= 1.05 * dt;
  player.pitch = Math.max(-1.05, Math.min(1.05, player.pitch));
}

function move(dt, eyeH) {
  player.crouch += (((keys.ControlLeft || keys.ControlRight || keys.KeyC || touch.crouch) ? 1 : 0) - player.crouch) * Math.min(1, dt * 12);
  let mf = (keys.KeyW ? 1 : 0) - (keys.KeyS ? 1 : 0) + touch.moveY;
  let mr = (keys.KeyD ? 1 : 0) - (keys.KeyA ? 1 : 0) + touch.moveX;
  const len = Math.hypot(mf, mr);
  if (len > 1) { mf /= len; mr /= len; }
  camera.rotation.set(player.pitch, player.yaw, 0);
  camera.position.set(player.x, heightAt(player.x, player.z) + eyeH, player.z);
  camera.updateMatrixWorld();
  const forward = new THREE.Vector3();
  camera.getWorldDirection(forward);
  forward.y = 0;
  if (forward.lengthSq() < 1e-6) forward.set(0, 0, 1);
  forward.normalize();
  const right = new THREE.Vector3().crossVectors(forward, new THREE.Vector3(0, 1, 0));
  const sprint = (keys.ShiftLeft || keys.ShiftRight || touch.moveY > 0.9) && player.crouch < 0.4 && adsBlend < 0.4;
  let speed = player.crouch > 0.5 ? 2.5 : sprint ? 8.4 : adsBlend > 0.4 ? 2.8 : 4.6;
  const dx = (forward.x * mf + right.x * mr) * speed * dt;
  const dz = (forward.z * mf + right.z * mr) * speed * dt;
  tryStep(dx, dz, eyeH);
  const jump = edge('Space') || take(touch, 'jump');
  if (jump && onGround && player.crouch < 0.4) {
    player.vy = 5.8;
    player.hop = 0.02;
    onGround = false;
  }
  if (!onGround) {
    player.vy -= 16 * dt;
    player.hop += player.vy * dt;
    if (player.hop <= 0) { player.hop = 0; player.vy = 0; onGround = true; }
  }
  return len > 0.1 && onGround;
}

function tryStep(dx, dz, eyeH) {
  const g0 = heightAt(player.x, player.z);
  let nx = player.x + dx;
  let nz = player.z + dz;
  nx = resolve(nx, player.z, dx, 0, g0, eyeH);
  nz = resolveZ(nx, nz, dz, g0, eyeH);
  if (heightAt(nx, nz) - g0 > 0.85) return;
  player.x = Math.max(-16, Math.min(16, nx));
  player.z = Math.max(2, Math.min(252, nz));
}

function resolve(x, z, ax, az, g0, eyeH) {
  let px = x;
  const feet = g0;
  const head = g0 + eyeH;
  for (let i = 0; i < world.colliders.length; i++) {
    const b = world.colliders[i];
    if (!b.blocksMove || b.max.y < feet + 0.3 || b.min.y > head) continue;
    if (px + 0.34 > b.min.x && px - 0.34 < b.max.x && z + 0.34 > b.min.z && z - 0.34 < b.max.z) {
      if (ax > 0) px = b.min.x - 0.34;
      else if (ax < 0) px = b.max.x + 0.34;
    }
  }
  return px;
}

function resolveZ(x, z, az, g0, eyeH) {
  let pz = z;
  const feet = g0;
  const head = g0 + eyeH;
  for (let i = 0; i < world.colliders.length; i++) {
    const b = world.colliders[i];
    if (!b.blocksMove || b.max.y < feet + 0.3 || b.min.y > head) continue;
    if (x + 0.34 > b.min.x && x - 0.34 < b.max.x && pz + 0.34 > b.min.z && pz - 0.34 < b.max.z) {
      if (az > 0) pz = b.min.z - 0.34;
      else if (az < 0) pz = b.max.z + 0.34;
    }
  }
  return pz;
}

function blockedAt(x, z) {
  const g = heightAt(x, z);
  for (let i = 0; i < world.colliders.length; i++) {
    const b = world.colliders[i];
    if (!b.blocksMove) continue;
    if (x > b.min.x && x < b.max.x && z > b.min.z && z < b.max.z && b.max.y > g + 0.4) return true;
  }
  return false;
}

function weapons(dt) {
  fireCd = Math.max(0, fireCd - dt);
  if (reloadT > 0) {
    reloadT -= dt;
    gunPose = 'reload';
    if (reloadT <= 0) finishReload();
  }
  if (edge('Digit1')) weaponId = 'garand';
  if (edge('Digit2')) weaponId = 'thompson';
  if (edge('Digit3')) weaponId = 'grenade';
  if (edge('KeyG') || take(touch, 'grenade')) throwGrenade();
  if (edge('KeyR') || take(touch, 'reload')) beginReload();
  const allow = locked() || touching();
  ads = weaponId !== 'grenade' && ((allow && mouse.right) || touch.ads);
  if (allow && mouse.edge) latch = true;
  const held = (allow && mouse.left) || touch.fire;
  const gun = guns[weaponId];
  if (weaponId === 'grenade') {
    if (latch) { latch = false; throwGrenade(); }
  } else if (reloadT <= 0 && fireCd <= 0) {
    if (gun.semi) {
      if (latch || (touch.fire && !mouse.left)) {
        latch = false;
        fire(gun);
      }
    } else if (held || latch) {
      latch = false;
      fire(gun);
    }
  }
  mouse.edge = false;
}

function fire(gun) {
  if (gun.mag <= 0) {
    audio.play('clipin', 0.3, 1.4);
    beginReload();
    return;
  }
  gun.mag -= 1;
  fireCd = gun.delay;
  gunPose = 'fire';
  gunPoseT = 0.09;
  audio.play(weaponId === 'garand' ? 'garand' : 'thompson', 0.75);
  const dir = new THREE.Vector3();
  camera.getWorldDirection(dir);
  const spread = weaponId === 'thompson' ? 0.025 : 0.006;
  dir.x += (Math.random() - 0.5) * spread;
  dir.y += (Math.random() - 0.5) * spread;
  dir.z += (Math.random() - 0.5) * spread;
  dir.normalize();
  const origin = camera.position.clone().addScaledVector(dir, 0.45);
  const hit = trace(origin, dir, 90, 'ally');
  addTracer(origin, hit.point, 'player');
  if (hit.actor) hurt(hit.actor, gun.dmg);
  player.pitch += weaponId === 'garand' ? 0.02 : 0.008;
  player.shake = Math.min(0.08, player.shake + 0.02);
  if (weaponId === 'garand' && gun.mag === 0) {
    audio.play('ping', 0.7);
    beginReload();
  }
}

function beginReload() {
  const gun = guns[weaponId];
  if (!gun || reloadT > 0 || gun.mag >= gun.magSize || gun.reserve <= 0) return;
  reloadT = gun.reload;
  gunPose = 'reload';
  gunPoseT = gun.reload;
  audio.play('clipin', 0.55);
}

function finishReload() {
  const gun = guns[weaponId];
  if (!gun) return;
  const need = gun.magSize - gun.mag;
  const takeN = Math.min(need, gun.reserve);
  gun.mag += takeN;
  gun.reserve -= takeN;
  gunPose = 'idle';
}

function throwGrenade() {
  if (grenades <= 0 || mode !== 'play') return;
  grenades -= 1;
  audio.play('throw', 0.6);
  const dir = new THREE.Vector3();
  camera.getWorldDirection(dir);
  const pos = camera.position.clone().addScaledVector(dir, 0.6);
  const vel = dir.multiplyScalar(14);
  vel.y += 5;
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(0.28, 0.36), nadeMat);
  mesh.position.copy(pos);
  mesh.userData.billboard = true;
  scene.add(mesh);
  grenadeBodies.push({ pos, vel, fuse: 2.6, mesh });
  weaponId = 'garand';
}

function grenadeStep(dt) {
  for (let i = grenadeBodies.length - 1; i >= 0; i--) {
    const g = grenadeBodies[i];
    g.fuse -= dt;
    g.vel.y -= 14 * dt;
    g.pos.addScaledVector(g.vel, dt);
    const gy = heightAt(g.pos.x, g.pos.z) + 0.12;
    if (g.pos.y < gy) {
      g.pos.y = gy;
      g.vel.y *= -0.28;
      g.vel.x *= 0.65;
      g.vel.z *= 0.65;
    }
    g.mesh.position.copy(g.pos);
    const slit = world.slit;
    const breach = Math.hypot(g.pos.x - slit.x, g.pos.y - slit.y, g.pos.z - slit.z) < slit.r;
    if (g.fuse <= 0 || breach) {
      scene.remove(g.mesh);
      grenadeBodies.splice(i, 1);
      explode(g.pos, breach);
    }
  }
}

function explode(pos, breach) {
  audio.play('explode', 0.8);
  player.shake = Math.min(0.25, player.shake + 0.12);
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(2.4, 2.2), explMats[0]);
  mesh.position.set(pos.x, pos.y + 0.8, pos.z);
  mesh.userData.billboard = true;
  scene.add(mesh);
  bursts.push({ mesh, life: 0.42, max: 0.42 });
  const p = { x: player.x, y: camera.position.y, z: player.z };
  const pd = Math.hypot(pos.x - p.x, pos.y - p.y, pos.z - p.z);
  if (pd < 6.5 && !losBlocked(pos, p)) hurtPlayer(70 * (1 - pd / 6.5));
  actors.list.forEach((a) => {
    if (!a.alive) return;
    if (breach && a.tag === 'summit') { hurt(a, 200); return; }
    const d = Math.hypot(pos.x - a.x, pos.z - a.z);
    if (d < 6 && !losBlocked(pos, { x: a.x, y: heightAt(a.x, a.z) + 1, z: a.z })) {
      hurt(a, 90 * (1 - d / 6));
    }
  });
}

function burstStep(dt) {
  for (let i = bursts.length - 1; i >= 0; i--) {
    const b = bursts[i];
    b.life -= dt;
    const f = Math.min(3, Math.floor((1 - b.life / b.max) * 4));
    b.mesh.material = explMats[f];
    b.mesh.scale.setScalar(0.6 + (1 - b.life / b.max) * 1.3);
    if (b.life <= 0) {
      scene.remove(b.mesh);
      bursts.splice(i, 1);
    }
  }
}

function actorCtx(eye) {
  const g = heightAt(player.x, player.z);
  return {
    player,
    playerChest: { x: player.x, y: g + (player.crouch > 0.5 ? 0.7 : 1.25), z: player.z },
    camera,
    gateZ: [78, 160, 210, 270][objective] || 270,
    losBlocked,
    blocked: blockedAt,
    enemyShot: () => audio.play('kar98', 0.35, 0.96 + Math.random() * 0.08),
    enemyMg: () => audio.play('mg', 0.28, 0.9 + Math.random() * 0.1),
    onMg: () => { if (objective >= 1) say('cover'); },
    shot(from, to, damage, attacker, jitter, kind) {
      const dx = to.x - from.x;
      const dy = to.y - from.y;
      const dz = to.z - from.z;
      const len = Math.hypot(dx, dy, dz) || 1;
      const dir = new THREE.Vector3(dx / len, dy / len, dz / len);
      const origin = new THREE.Vector3(from.x, from.y, from.z);
      const feet = g + 0.15;
      const head = eye;
      const playerT = rayCapsule(origin, dir, player.x, player.z, feet, head, 0.34);
      const hit = trace(origin, dir, 70, attacker.team);
      if (attacker.team === 'enemy' && playerT !== null && playerT < hit.t) {
        addTracer(origin, origin.clone().addScaledVector(dir, playerT), kind || 'rifle');
        hurtPlayer(damage);
        return;
      }
      addTracer(origin, hit.point, kind || (attacker.team === 'ally' ? 'ally' : 'rifle'));
      if (hit.actor) hurt(hit.actor, damage);
    },
    tracer: addTracer,
  };
}

function hurt(actor, dmg) {
  if (!actor.alive || winArmed) return;
  actor.hp -= dmg;
  if (actor.hp > 0) audio.play('gpain', 0.35);
  else {
    actor.alive = false;
    audio.play('gdeath', 0.5);
  }
}

function hurtPlayer(amount) {
  if (mode !== 'play' || player.hp <= 0 || winArmed) return;
  player.hp = Math.max(0, player.hp - amount);
  pain = 0.45;
  player.shake = Math.min(0.18, player.shake + 0.05);
  audio.play('pain', 0.55);
  if (player.hp <= 0) {
    audio.play('death', 0.7);
    enterEnd('defeat');
  }
}

function mission(dt) {
  const alive = (tag) => actors.list.some((a) => a.alive && a.tag === tag);
  if (objective === 0 && !alive('fornace')) {
    objective = 1;
    clockMin = Math.max(clockMin, 9 * 60);
    say('fornace');
  }
  if (objective === 1 && !alive('cotas') && player.z > 125) {
    objective = 2;
    clockMin = Math.max(clockMin, 14 * 60 + 30);
    say('cotas');
  }
  if (objective === 2 && !alive('fornello') && player.z > 170) {
    objective = 3;
    clockMin = Math.max(clockMin, 16 * 60);
    say('fornello');
    say('crest');
    barrage();
  }
  if (!winArmed && objective >= 3 && !alive('summit') && player.z > 220) {
    winArmed = true;
    clockMin = 17 * 60 + 30;
    setTimeout(() => { if (mode === 'play') enterEnd('victory'); }, 1600);
  }
}

function barrage() {
  for (let i = 0; i < 5; i++) {
    setTimeout(() => {
      const x = (Math.random() - 0.5) * 8;
      const z = 226 + Math.random() * 16;
      explode({ x, y: heightAt(x, z) + 0.4, z }, false);
    }, i * 280);
  }
}

function clockTick(dt) {
  const caps = [8 * 60 + 40, 14 * 60 + 10, 15 * 60 + 40, 17 * 60 + 10];
  const cap = caps[Math.min(objective, caps.length - 1)];
  clockAcc += dt;
  if (clockAcc > 0.35 && clockMin < cap) {
    clockAcc = 0;
    clockMin += 1;
  }
}

function pickups() {
  world.props.pickups.forEach((p) => {
    if (!p.alive) return;
    if (Math.hypot(p.x - player.x, p.z - player.z) > 1.15) return;
    p.alive = false;
    p.mesh.visible = false;
    if (p.kind === 'health') player.hp = Math.min(100, player.hp + 40);
    if (p.kind === 'ammo') {
      guns.garand.reserve = Math.min(120, guns.garand.reserve + 16);
      guns.thompson.reserve = Math.min(180, guns.thompson.reserve + 30);
    }
    if (p.kind === 'grenade') grenades = Math.min(6, grenades + 1);
    audio.play('clipin', 0.4, 1.2);
  });
}

function say(key) {
  if (queue.includes(key)) return;
  if (queue.length > 3) queue.shift();
  queue.push(key);
}

function paint() {
  const gun = guns[weaponId];
  hud.setGun(weaponId, gunPose);
  hud.drawHud({
    hp: player.hp,
    ammo: gun ? `${gun.mag}/${gun.reserve}` : String(grenades),
    clock: clockText(),
    grenades,
  });
  const marks = [
    { text: `[${objective > 0 ? 'x' : ' '}] ${t('o1')}`, done: objective > 0 },
    { text: `[${objective > 1 ? 'x' : ' '}] ${t('o2')}`, done: objective > 1 },
    { text: `[${objective > 2 ? 'x' : ' '}] ${t('o3')}`, done: objective > 2 },
    { text: `[${winArmed ? 'x' : ' '}] ${t('o4')}`, done: winArmed },
  ];
  hud.drawOverlay({
    head: t('objHead'),
    lines: marks,
    mg: actors.mgAwake ? (actors.mgFiring ? t('mgFire') : t('mgWin')) : '',
    mgHot: actors.mgFiring,
    subtitle: mode === 'play' ? subtitle : '',
    aim: mode === 'play' && !locked() && !touching() ? t('aim') : '',
    pain,
  });
}

function enterEnd(kind) {
  if (mode === 'victory' || mode === 'defeat') return;
  mode = kind;
  if (document.exitPointerLock) document.exitPointerLock();
  document.getElementById('gun').classList.add('hidden');
  document.body.classList.add('playing');
  paint();
  const title = document.getElementById('end-title');
  const body = document.getElementById('end-body');
  title.textContent = kind === 'victory' ? t('victoryT') : t('defeatT');
  body.textContent = kind === 'victory' ? t('victoryB') : t('defeatB');
  document.getElementById('btn-retry').textContent = t('retry');
  show('end', true);
  if (kind === 'victory') audio.play('victory', 0.7);
}

function pause() {
  if (mode !== 'play') return;
  mode = 'pause';
  if (document.exitPointerLock) document.exitPointerLock();
  document.getElementById('pause-title').textContent = t('paused');
  document.getElementById('btn-resume').textContent = t('resume');
  show('pause', true);
}

function resume() {
  if (mode !== 'pause') return;
  mode = 'play';
  show('pause', false);
  document.body.classList.add('playing');
  if (!touching()) lockPointer();
}

function clockText() {
  const h = Math.floor(clockMin / 60) % 24;
  const m = clockMin % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

function trace(origin, dir, range, ignoreTeam) {
  let best = range;
  let actor = null;
  for (let i = 0; i < actors.list.length; i++) {
    const a = actors.list[i];
    if (!a.alive || a.team === ignoreTeam) continue;
    const t = rayCapsule(origin, dir, a.x, a.z, a.feet || heightAt(a.x, a.z), a.head || heightAt(a.x, a.z) + 1.5, a.hide > 0.6 ? 0.28 : 0.38);
    if (t !== null && t < best) { best = t; actor = a; }
  }
  for (let i = 0; i < world.colliders.length; i++) {
    const b = world.colliders[i];
    if (!b.blocksShots) continue;
    const t = rayAABB(origin, dir, b, best);
    if (t !== null && t < best) { best = t; actor = null; }
  }
  const terr = rayTerrain(origin, dir, best);
  if (terr !== null && terr < best) { best = terr; actor = null; }
  return { t: best, actor, point: origin.clone().addScaledVector(dir, best) };
}

function losBlocked(from, to) {
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  const dz = to.z - from.z;
  const dist = Math.hypot(dx, dy, dz);
  if (dist < 0.2) return false;
  const dir = new THREE.Vector3(dx / dist, dy / dist, dz / dist);
  const origin = new THREE.Vector3(from.x, from.y, from.z);
  const terr = rayTerrain(origin, dir, dist);
  if (terr !== null && terr < dist - 0.35) return true;
  for (let i = 0; i < world.colliders.length; i++) {
    const b = world.colliders[i];
    if (!b.blocksShots) continue;
    const t = rayAABB(origin, dir, b, dist);
    if (t !== null && t < dist - 0.3) return true;
  }
  return false;
}

function rayTerrain(origin, dir, maxT) {
  let t = 0.2;
  while (t < maxT) {
    const step = t < 12 ? 0.45 : 1.1;
    const nt = Math.min(maxT, t + step);
    const x = origin.x + dir.x * nt;
    const y = origin.y + dir.y * nt;
    const z = origin.z + dir.z * nt;
    if (y <= heightAt(x, z)) return nt;
    t = nt;
  }
  return null;
}

function rayAABB(origin, dir, box, maxT) {
  let tmin = 0;
  let tmax = maxT;
  const o = [origin.x, origin.y, origin.z];
  const d = [dir.x, dir.y, dir.z];
  const mn = [box.min.x, box.min.y, box.min.z];
  const mx = [box.max.x, box.max.y, box.max.z];
  for (let i = 0; i < 3; i++) {
    if (Math.abs(d[i]) < 1e-8) {
      if (o[i] < mn[i] || o[i] > mx[i]) return null;
      continue;
    }
    let t1 = (mn[i] - o[i]) / d[i];
    let t2 = (mx[i] - o[i]) / d[i];
    if (t1 > t2) { const s = t1; t1 = t2; t2 = s; }
    if (t1 > tmin) tmin = t1;
    if (t2 < tmax) tmax = t2;
    if (tmin > tmax) return null;
  }
  const t = tmin >= 0 ? tmin : tmax;
  if (t < 0 || t > maxT) return null;
  return t;
}

function rayCapsule(origin, dir, cx, cz, y0, y1, radius) {
  const fx = origin.x - cx;
  const fz = origin.z - cz;
  const a = dir.x * dir.x + dir.z * dir.z;
  if (a < 1e-8) return null;
  const b = 2 * (fx * dir.x + fz * dir.z);
  const c = fx * fx + fz * fz - radius * radius;
  const disc = b * b - 4 * a * c;
  if (disc < 0) return null;
  const s = Math.sqrt(disc);
  const t1 = (-b - s) / (2 * a);
  const t = t1 > 0.05 ? t1 : (-b + s) / (2 * a);
  if (t < 0.05) return null;
  const y = origin.y + dir.y * t;
  if (y < y0 - 0.1 || y > y1 + 0.15) return null;
  return t;
}

const tracerPool = [];
function addTracer(from, to, kind) {
  let slot = tracerPool.find((tr) => tr.life <= 0);
  if (!slot) {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(6), 3));
    const mat = new THREE.LineBasicMaterial({ color: 0xffc14a, transparent: true });
    const line = new THREE.Line(geo, mat);
    line.frustumCulled = false;
    scene.add(line);
    slot = { line, geo, mat, life: 0, from: new THREE.Vector3(), to: new THREE.Vector3() };
    tracerPool.push(slot);
  }
  slot.life = kind === 'mg' ? 0.16 : 0.07;
  slot.dur = slot.life;
  slot.from.set(from.x, from.y, from.z);
  slot.to.set(to.x, to.y, to.z);
  slot.mat.color.setHex(kind === 'mg' ? 0xffc14a : 0xffe3a0);
  slot.line.visible = true;
}

function tracerStep(dt) {
  for (let i = 0; i < tracerPool.length; i++) {
    const tr = tracerPool[i];
    if (tr.life <= 0) continue;
    tr.life -= dt;
    const age = 1 - Math.max(0, tr.life) / tr.dur;
    const head = Math.min(1, age);
    const tail = Math.max(0, head - 0.25);
    const arr = tr.geo.attributes.position.array;
    arr[0] = tr.from.x + (tr.to.x - tr.from.x) * tail;
    arr[1] = tr.from.y + (tr.to.y - tr.from.y) * tail;
    arr[2] = tr.from.z + (tr.to.z - tr.from.z) * tail;
    arr[3] = tr.from.x + (tr.to.x - tr.from.x) * head;
    arr[4] = tr.from.y + (tr.to.y - tr.from.y) * head;
    arr[5] = tr.from.z + (tr.to.z - tr.from.z) * head;
    tr.geo.attributes.position.needsUpdate = true;
    tr.mat.opacity = Math.max(0, tr.life / tr.dur);
    if (tr.life <= 0) tr.line.visible = false;
  }
}

function driftSnow(dt) {
  const pts = world.snowBits;
  const arr = pts.geometry.attributes.position.array;
  pts.position.set(camera.position.x, camera.position.y - 1, camera.position.z);
  for (let i = 0; i < arr.length; i += 3) {
    arr[i + 1] -= dt * 1.8;
    if (arr[i + 1] < -3) {
      arr[i] = (Math.random() - 0.5) * 24;
      arr[i + 1] = 6 + Math.random() * 4;
      arr[i + 2] = (Math.random() - 0.5) * 24;
    }
  }
  pts.geometry.attributes.position.needsUpdate = true;
}

function frameAt(where) {
  if (mode === 'title') startGame();
  if (where === 'combat') { player.x = -1; player.z = 52; player.pitch = -0.12; subtitle = ''; subT = 0; }
  if (where === 'bunker') { player.x = 0.4; player.z = 214; player.pitch = -0.02; objective = 3; clockMin = 16 * 60 + 10; subtitle = ''; subT = 0; }
  if (where === 'victory') {
    player.z = 230;
    objective = 3;
    clockMin = 17 * 60 + 30;
    winArmed = true;
    enterEnd('victory');
  }
}

function bindInput() {
  window.addEventListener('keydown', (e) => {
    keys[e.code] = true;
    if (e.code === 'Space' || e.code.startsWith('Arrow')) e.preventDefault();
    if (e.code === 'Escape') {
      if (!document.getElementById('help').classList.contains('hidden')) show('help', false);
      else if (mode === 'play') pause();
      else if (mode === 'pause') resume();
    }
    if (e.code === 'Enter' && mode === 'title') startGame();
  });
  window.addEventListener('keyup', (e) => { keys[e.code] = false; });
  window.addEventListener('mousemove', (e) => {
    if (document.pointerLockElement !== canvas) return;
    mouse.dx += e.movementX;
    mouse.dy += e.movementY;
  });
  window.addEventListener('mousedown', (e) => {
    if (e.button === 0) { mouse.left = true; mouse.edge = true; }
    if (e.button === 2) mouse.right = true;
  });
  window.addEventListener('mouseup', (e) => {
    if (e.button === 0) mouse.left = false;
    if (e.button === 2) mouse.right = false;
  });
  window.addEventListener('contextmenu', (e) => e.preventDefault());
  canvas.addEventListener('mousedown', () => { if (mode === 'play' && !touching()) lockPointer(); });
  document.getElementById('btn-play').addEventListener('click', startGame);
  document.getElementById('btn-help').addEventListener('click', () => { applyLang(); show('help', true); });
  document.getElementById('btn-help-back').addEventListener('click', () => show('help', false));
  document.getElementById('btn-retry').addEventListener('click', startGame);
  document.getElementById('btn-resume').addEventListener('click', resume);
  document.getElementById('btn-mute').addEventListener('click', () => audio.toggle());
  document.getElementById('btn-lang').addEventListener('click', () => {
    setLang(getLang() === 'pt' ? 'en' : 'pt');
    applyLang();
  });
  bindTouch();
}

function bindTouch() {
  const coarse = matchMedia('(pointer: coarse)').matches || location.search.includes('touch=1');
  if (coarse) document.body.classList.add('touch-mode');
  window.addEventListener('touchstart', () => document.body.classList.add('touch-mode'), { once: true, passive: true });
  const zone = document.getElementById('stick-zone');
  const nub = document.getElementById('stick-nub');
  let sid = null;
  const max = 46;
  function stick(x, y) {
    const dx = Math.max(-max, Math.min(max, x));
    const dy = Math.max(-max, Math.min(max, y));
    nub.style.transform = `translate(${dx}px, ${dy}px)`;
    touch.moveX = dx / max;
    touch.moveY = -dy / max;
  }
  zone.addEventListener('pointerdown', (e) => {
    sid = e.pointerId;
    zone.setPointerCapture(e.pointerId);
    stick(0, 0);
    e.preventDefault();
  });
  zone.addEventListener('pointermove', (e) => {
    if (e.pointerId !== sid) return;
    const r = zone.getBoundingClientRect();
    stick(e.clientX - (r.left + r.width / 2), e.clientY - (r.top + r.height / 2));
  });
  const endStick = (e) => { if (sid === null || e.pointerId === sid) { sid = null; stick(0, 0); } };
  zone.addEventListener('pointerup', endStick);
  zone.addEventListener('pointercancel', endStick);
  const look = document.getElementById('look-zone');
  let lid = null;
  let lx = 0;
  let ly = 0;
  look.addEventListener('pointerdown', (e) => {
    if (e.target.closest('button')) return;
    lid = e.pointerId;
    lx = e.clientX;
    ly = e.clientY;
  });
  look.addEventListener('pointermove', (e) => {
    if (e.pointerId !== lid) return;
    touch.lookDX += e.clientX - lx;
    touch.lookDY += e.clientY - ly;
    lx = e.clientX;
    ly = e.clientY;
  });
  look.addEventListener('pointerup', (e) => { if (e.pointerId === lid) lid = null; });
  document.querySelectorAll('#touch-buttons button').forEach((btn) => {
    const act = btn.dataset.act;
    btn.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      e.stopPropagation();
      if (act === 'fire') touch.fire = true;
      else if (act === 'ads') { touch.ads = !touch.ads; btn.classList.toggle('latched', touch.ads); }
      else if (act === 'crouch') { touch.crouch = !touch.crouch; btn.classList.toggle('latched', touch.crouch); }
      else touch[act] = true;
    });
    btn.addEventListener('pointerup', () => { if (act === 'fire') touch.fire = false; });
    btn.addEventListener('pointercancel', () => { if (act === 'fire') touch.fire = false; });
  });
}

function applyLang() {
  document.documentElement.lang = getLang() === 'en' ? 'en' : 'pt-BR';
  document.getElementById('btn-play').textContent = t('play');
  document.getElementById('btn-help').textContent = t('help');
  document.getElementById('btn-help-back').textContent = t('back');
  document.getElementById('help-text').textContent = `${t('brief')} ${t('controls')}`;
  document.getElementById('btn-lang').textContent = getLang() === 'pt' ? 'EN' : 'PT';
}

function show(id, on) {
  document.getElementById(id).classList.toggle('hidden', !on);
}

function edge(code) {
  const down = !!keys[code];
  const fired = down && !was[code];
  was[code] = down;
  return fired;
}

function take(obj, key) {
  if (!obj[key]) return false;
  obj[key] = false;
  return true;
}

function locked() { return document.pointerLockElement === canvas; }
function touching() { return document.body.classList.contains('touch-mode'); }
function lockPointer() {
  if (touching()) return;
  const p = canvas.requestPointerLock();
  if (p && p.catch) p.catch(() => {});
}

function fit() {
  const s = Math.min(window.innerWidth / 320, window.innerHeight / 232);
  document.getElementById('frame').style.transform = `translate(-50%, -50%) scale(${s})`;
}
