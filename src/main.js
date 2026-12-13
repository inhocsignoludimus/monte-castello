import * as THREE from 'three';
import { createAudio } from './audio.js';
import { createActors } from './actors.js';
import { createArsenal } from './arsenal.js';
import { lineBlocked, moveCircle, traceShot } from './combat.js';
import { t } from './i18n.js';
import { BUNKER, FLANK_MARKER, SPAWN, bunkerPadY, groundHeight, reachedFlank } from './terrain.js';
import { createMaterials, createTextures } from './textures.js';
import { createUI } from './ui.js';
import { clamp, lerp } from './util.js';
import { createWorld } from './world.js';

const canvas = document.getElementById('view');
const renderer = new THREE.WebGLRenderer({
  canvas,
  antialias: false,
  alpha: false,
  powerPreference: 'high-performance',
  preserveDrawingBuffer: true,
});
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.setClearColor(0xb5bcc2, 1);
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));

const scene = new THREE.Scene();
scene.background = new THREE.Color(0xb5bcc2);
scene.fog = new THREE.FogExp2(0xb5bcc2, 0.0084);
scene.add(new THREE.HemisphereLight(0xd7e1e8, 0x6e6554, 0.78));
const sun = new THREE.DirectionalLight(0xf5f7f8, 0.72);
sun.position.set(-16, 28, -12);
scene.add(sun);

const camera = new THREE.PerspectiveCamera(68, 1, 0.08, 380);
const rig = new THREE.Group();
rig.add(camera);
scene.add(rig);

const audio = createAudio();
const mats = createMaterials(createTextures());
const world = createWorld(scene, mats);
const actors = createActors(scene, mats);
const arsenal = createArsenal(camera, scene, mats, audio);

const keys = Object.create(null);
const was = Object.create(null);
const mouse = { left: false, right: false, edge: false, dx: 0, dy: 0 };
let sens = 0.0022;
try {
  const saved = Number(localStorage.getItem('monte-sens'));
  if (saved >= 0.0008 && saved <= 0.0045) sens = saved;
} catch { /* ignore */ }

const player = {
  x: SPAWN.x,
  z: SPAWN.z,
  hop: 0,
  vy: 0,
  yaw: Math.PI,
  pitch: -0.12,
  hp: 100,
  crouch: 0,
  shake: 0,
};
let onGround = true;
let mode = 'title';
let objective = 0;
let winArmed = false;
let pendingWin = 0;
let playTime = 0;
let shots = 0;
let hits = 0;
let kills = 0;
let nadesUsed = 0;
let cineT = 0;
let stepAcc = 0;
let ready = false;
const said = [];
let subLeft = 0;
const euler = new THREE.Euler(0, 0, 0, 'YXZ');
const forward = new THREE.Vector3();
const right = new THREE.Vector3();
const up = new THREE.Vector3(0, 1, 0);
const camPos = new THREE.Vector3();
const aimPoint = { x: 0, y: 0, z: 0 };
const shotOrigin = { x: 0, y: 0, z: 0 };
const shotDir = { x: 0, y: 0, z: -1 };

const ui = createUI({
  onPlay: startGame,
  onResume: resume,
  onRestart: startGame,
  onMenu: goTitle,
  onMute() {
    const muted = audio.toggle();
    ui.setMuteLabel(muted);
  },
  onMuteLabel() { ui.setMuteLabel(audio.muted); },
  onSens(value) {
    sens = value;
    try { localStorage.setItem('monte-sens', String(value)); } catch { /* ignore */ }
  },
  onLang: refreshHud,
});
ui.setSens(sens);
ui.setMuteLabel(audio.muted);

const marker = new THREE.Mesh(
  new THREE.OctahedronGeometry(0.22, 0),
  new THREE.MeshBasicMaterial({ color: 0xe6d48a, fog: false }),
);
scene.add(marker);

const snow = buildSnow();
const tracerPool = buildTracers();
const puffTex = buildPuff();
const puffs = buildPuffs();
const muzzleLight = new THREE.PointLight(0xffe2b0, 0, 5, 2);
const boomLight = new THREE.PointLight(0xffb060, 0, 14, 2);
scene.add(muzzleLight, boomLight);
let boom = 0;
let specTimer = 0;
let specLeft = 6;

window.addEventListener('resize', resize);
window.addEventListener('keydown', onKeyDown);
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
window.addEventListener('wheel', (e) => {
  if (mode !== 'play') return;
  wheel += Math.sign(e.deltaY);
  e.preventDefault();
}, { passive: false });
window.addEventListener('contextmenu', (e) => e.preventDefault());
window.addEventListener('blur', () => { if (mode === 'play') pause(); });
document.addEventListener('pointerlockchange', () => {
  document.body.classList.toggle('locked', document.pointerLockElement === canvas);
  ui.setAim(mode === 'play' && !locked() && !touching());
});
canvas.addEventListener('mousedown', () => {
  if (mode === 'play' && !touching()) lockPointer();
});

let wheel = 0;
resize();
resetSimulation();
mode = 'title';
arsenal.setActive(false);
ui.setMode('title');
refreshHud();
ready = true;

const clockStart = performance.now();
let last = clockStart;
requestAnimationFrame(frame);

function frame(now) {
  requestAnimationFrame(frame);
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  if (mode === 'title') {
    updateCinematic(dt);
    updateSpectacle(dt);
    actorsPoseIdle(dt);
  } else if (mode === 'play') {
    updatePlay(dt);
  } else if (mode === 'pause') {
    applyRig(eyeHeight(), false);
  }
  updateSnow(dt);
  updateTracers(dt);
  updatePuffs(dt);
  world.update(dt);
  ui.tick(dt);
  renderer.render(scene, camera);
}

function startGame() {
  audio.ensure();
  resetSimulation();
  mouse.edge = false;
  mouse.left = false;
  mouse.right = false;
  mode = 'play';
  arsenal.setActive(true);
  ui.setMode('play');
  ui.closeHelp();
  refreshHud();
  say('advance');
  if (!touching()) lockPointer();
}

function goTitle() {
  resetSimulation();
  mode = 'title';
  cineT = 0;
  arsenal.setActive(false);
  ui.setMode('title');
  ui.closeHelp();
  if (document.exitPointerLock) document.exitPointerLock();
}

function pause() {
  if (mode !== 'play') return;
  mode = 'pause';
  if (document.exitPointerLock) document.exitPointerLock();
  ui.setMode('pause');
  ui.setMuteLabel(audio.muted);
}

function resume() {
  if (mode !== 'pause') return;
  mode = 'play';
  ui.setMode('play');
  ui.closeHelp();
  if (!touching()) lockPointer();
}

function onEsc() {
  if (ui.helpOpen()) { ui.closeHelp(); return; }
  if (mode === 'play') pause();
  else if (mode === 'pause') resume();
}

function resetSimulation() {
  player.x = SPAWN.x;
  player.z = SPAWN.z;
  player.hop = 0;
  player.vy = 0;
  player.hp = 100;
  player.crouch = 0;
  player.shake = 0;
  onGround = true;
  objective = 0;
  winArmed = false;
  pendingWin = 0;
  playTime = 0;
  shots = 0;
  hits = 0;
  kills = 0;
  nadesUsed = 0;
  stepAcc = 0;
  said.length = 0;
  subLeft = 0;
  specLeft = 6;
  actors.reset();
  arsenal.reset();
  world.resetPickups();
  aimAtSlope();
  boom = 0;
  muzzleLight.intensity = 0;
  boomLight.intensity = 0;
}

function aimAtSlope() {
  const eye = groundHeight(player.x, player.z) + 1.64;
  rig.rotation.set(0, 0, 0);
  rig.position.set(player.x, eye, player.z);
  camera.position.set(0, 0, 0);
  rig.updateMatrixWorld(true);
  camera.lookAt(BUNKER.x, bunkerPadY() + 1.7, BUNKER.z);
  euler.setFromQuaternion(camera.quaternion, 'YXZ');
  player.yaw = euler.y;
  player.pitch = euler.x;
}

function updatePlay(dt) {
  playTime += dt;
  look(dt);
  const eyeH = lerp(1.64, 0.9, player.crouch);
  const moving = movePlayer(dt, eyeH);
  const eye = groundHeight(player.x, player.z) + eyeH + player.hop;
  applyRig(eye, true);
  ui.setAim(!locked() && !touching());

  const touch = ui.touch;
  const allowMouse = locked() || touching();
  arsenal.update(dt, {
    fireEdge: allowMouse && mouse.edge,
    mouseHeld: allowMouse && mouse.left,
    touchHeld: touch.fire,
    ads: (allowMouse && mouse.right) || touch.ads,
    moving,
    sprint: sprinting(moving),
    crouch: player.crouch,
    reloadEdge: edge('KeyR') || take(touch, 'reload'),
    grenadeEdge: edge('KeyG') || take(touch, 'grenade'),
    equip: equipPressed(),
    cycle: takeWheel(),
  }, {
    ground: groundHeight,
    colliders: world.colliders,
    slit: world.slitVolume,
    slitCenter: world.slitCenter,
    onShot: resolveShot,
    onThrow() { nadesUsed += 1; },
    onExplode: resolveExplosion,
  });
  mouse.edge = false;

  const aimBlend = arsenal.aim();
  camera.fov = 76 - aimBlend * 28;
  camera.updateProjectionMatrix();
  ui.setCrosshair(aimBlend);

  if (!winArmed) {
    actors.setThreat(objective >= 1 || player.z > 34);
    actors.update(dt, actorCtx(eye, eyeH));
  }
  const picked = world.collect(player.x, player.z);
  if (picked === 'health') {
    player.hp = Math.min(100, player.hp + 40);
    audio.pickup();
    say('pickupHealth');
  } else if (picked === 'ammo') {
    arsenal.grantAmmo();
    audio.pickup();
    say('pickupAmmo');
  }
  updateMission(dt);
  footsteps(dt, moving);
  pumpRadio(dt);
  refreshHud();
  if (muzzleLight.intensity > 0) muzzleLight.intensity = Math.max(0, muzzleLight.intensity - dt * 28);
  if (boom > 0) {
    boom = Math.max(0, boom - dt * 1.8);
    boomLight.intensity = boom * 10;
  }
}

function look(dt) {
  const zoom = 1 - arsenal.aim() * 0.42;
  player.yaw -= mouse.dx * sens * zoom;
  player.pitch -= mouse.dy * sens * zoom;
  player.yaw -= ui.touch.lookDX * 0.0042;
  player.pitch -= ui.touch.lookDY * 0.0042;
  mouse.dx = 0;
  mouse.dy = 0;
  ui.touch.lookDX = 0;
  ui.touch.lookDY = 0;
  if (keys.ArrowLeft) player.yaw += 1.35 * dt;
  if (keys.ArrowRight) player.yaw -= 1.35 * dt;
  if (keys.ArrowUp) player.pitch += 1.05 * dt;
  if (keys.ArrowDown) player.pitch -= 1.05 * dt;
  player.pitch = clamp(player.pitch, -1.15, 1.2);
}

function movePlayer(dt, eyeH) {
  const wantCrouch = keys.KeyC || keys.ControlLeft || keys.ControlRight || ui.touch.crouch;
  player.crouch = lerp(player.crouch, wantCrouch ? 1 : 0, 1 - Math.exp(-14 * dt));
  let moveF = (keys.KeyW ? 1 : 0) - (keys.KeyS ? 1 : 0) + ui.touch.moveY;
  let moveR = (keys.KeyD ? 1 : 0) - (keys.KeyA ? 1 : 0) + ui.touch.moveX;
  const len = Math.hypot(moveF, moveR);
  if (len > 1) { moveF /= len; moveR /= len; }
  applyRig(groundHeight(player.x, player.z) + eyeH + player.hop, false);
  camera.getWorldDirection(forward);
  forward.y = 0;
  if (forward.lengthSq() < 1e-6) forward.set(0, 0, -1);
  forward.normalize();
  right.crossVectors(forward, up);
  const sprint = sprinting(len > 0.2);
  let speed = 4.45;
  if (player.crouch > 0.55) speed = 2.35;
  else if (sprint) speed = 7.6;
  else if (arsenal.aim() > 0.45) speed = 2.65;
  const dx = (forward.x * moveF + right.x * moveR) * speed * dt;
  const dz = (forward.z * moveF + right.z * moveR) * speed * dt;
  tryStep(dx, dz, eyeH);
  const jump = edge('Space') || take(ui.touch, 'jump');
  if (jump && onGround && player.crouch < 0.45) {
    player.vy = 6.35;
    player.hop = 0.02;
    onGround = false;
  }
  if (!onGround) {
    player.vy -= 17.5 * dt;
    player.hop += player.vy * dt;
    if (player.hop <= 0) {
      player.hop = 0;
      player.vy = 0;
      onGround = true;
    }
  }
  return len > 0.08 && onGround;
}

function tryStep(dx, dz, eyeH) {
  const g0 = groundHeight(player.x, player.z);
  const feet = g0 + 0.05;
  const head = g0 + eyeH;
  let moved = moveCircle(player.x, player.z, dx, dz, 0.34, feet, head, world.colliders);
  if (groundHeight(moved.x, moved.z) - g0 > 0.72) {
    const xOnly = moveCircle(player.x, player.z, dx, 0, 0.34, feet, head, world.colliders);
    if (groundHeight(xOnly.x, xOnly.z) - g0 <= 0.72) moved = xOnly;
    else {
      const zOnly = moveCircle(player.x, player.z, 0, dz, 0.34, feet, head, world.colliders);
      if (groundHeight(zOnly.x, zOnly.z) - g0 <= 0.72) moved = zOnly;
      else return;
    }
  }
  player.x = clamp(moved.x, -22, 18);
  player.z = clamp(moved.z, -2, 74);
}

function sprinting(moving) {
  if (!moving || player.crouch > 0.4 || arsenal.aim() > 0.4) return false;
  return keys.ShiftLeft || keys.ShiftRight || ui.touch.moveY > 0.9;
}

function applyRig(eye, shake) {
  rig.rotation.set(0, 0, 0);
  rig.position.set(player.x, eye, player.z);
  camera.rotation.order = 'YXZ';
  camera.rotation.y = player.yaw;
  camera.rotation.x = player.pitch;
  camera.rotation.z = 0;
  if (shake && player.shake > 0.001) {
    camera.position.set((Math.random() - 0.5) * player.shake, (Math.random() - 0.5) * player.shake * 0.65, 0);
    player.shake *= Math.exp(-7 * 0.016);
  } else {
    camera.position.set(0, 0, 0);
  }
  rig.updateMatrixWorld(true);
}

function eyeHeight() {
  return groundHeight(player.x, player.z) + lerp(1.64, 0.9, player.crouch) + player.hop;
}

function resolveShot(info) {
  shots += 1;
  camera.getWorldPosition(camPos);
  camera.getWorldDirection(forward);
  forward.x += (Math.random() - 0.5) * info.spread;
  forward.y += (Math.random() - 0.5) * info.spread;
  forward.z += (Math.random() - 0.5) * info.spread;
  forward.normalize();
  shotOrigin.x = camPos.x + forward.x * 0.35;
  shotOrigin.y = camPos.y + forward.y * 0.35;
  shotOrigin.z = camPos.z + forward.z * 0.35;
  shotDir.x = forward.x;
  shotDir.y = forward.y;
  shotDir.z = forward.z;
  const hit = traceShot(shotOrigin, shotDir, info.range, actors.list, world.colliders, 'ally');
  spawnTracer(shotOrigin, hit.point, 'player', 0.06);
  muzzleLight.position.copy(camPos);
  muzzleLight.intensity = info.kick > 0.01 ? 2.4 : 1.4;
  if (hit.actor) {
    hits += 1;
    ui.pingHit();
    audio.hit();
    hurtActor(hit.actor, info.damage, true);
  } else spawnImpact(hit.point, 0.45);
  player.pitch += info.kick;
  player.shake = Math.min(0.1, player.shake + info.kick * 2);
}

function resolveExplosion(pos, breach) {
  audio.explosion();
  spawnImpact(pos, 4.2);
  boom = 1;
  boomLight.position.set(pos.x, pos.y + 0.4, pos.z);
  player.shake = Math.min(0.28, player.shake + 0.14);
  ui.flash();
  const eye = { x: player.x, y: eyeHeight(), z: player.z };
  const pd = Math.hypot(pos.x - eye.x, pos.y - eye.y, pos.z - eye.z);
  if (pd < 7.2 && !lineBlocked(pos, eye, world.colliders)) {
    hurtPlayer(88 * (1 - pd / 7.2));
  }
  for (let i = 0; i < actors.list.length; i++) {
    const actor = actors.list[i];
    if (!actor.alive) continue;
    if (breach && actor.tag === 'bunker') {
      hurtActor(actor, 999, true);
      continue;
    }
    const body = { x: actor.x, y: groundHeight(actor.x, actor.z) + 1.1, z: actor.z };
    const d = Math.hypot(pos.x - body.x, pos.y - body.y, pos.z - body.z);
    if (d < 7 && !lineBlocked(pos, body, world.colliders)) {
      hurtActor(actor, 120 * (1 - d / 7), true);
    }
  }
  if (breach) say('grenadeCall');
}

function hurtActor(actor, dmg, byPlayer) {
  if (!actor.alive || winArmed) return;
  actor.hp -= dmg;
  actor.flash = 0.1;
  if (actor.hp <= 0) {
    actor.alive = false;
    actor.hp = 0;
    if (actor.team === 'enemy') kills += 1;
    audio.thud();
  }
}

function hurtPlayer(amount) {
  if (mode !== 'play' || player.hp <= 0 || winArmed) return;
  player.hp = Math.max(0, player.hp - amount);
  player.shake = Math.min(0.2, player.shake + 0.06);
  audio.hurt();
  ui.damage();
  if (player.hp <= 0) enterEnd('defeat');
}

function actorCtx(eye, eyeH) {
  const g = groundHeight(player.x, player.z);
  return {
    player,
    playerChest: { x: player.x, y: g + eyeH * 0.72 + player.hop, z: player.z },
    playerFeet: g + 0.05,
    playerHead: eye,
    blocked: (from, to) => lineBlocked(from, to, world.colliders),
    trace: (origin, dir, range, team) => traceShot(origin, dir, range, actors.list, world.colliders, team),
    move: (x, z, dx, dz, radius, feet, head) => moveCircle(x, z, dx, dz, radius, feet, head, world.colliders),
    hurt: (actor, dmg) => hurtActor(actor, dmg, false),
    hurtPlayer,
    tracer: (from, to, kind) => spawnTracer(from, to, kind),
    say,
    audioMg: () => audio.mg(),
  };
}

function updateMission(dt) {
  const outpost = alive('outpost');
  const bunker = alive('bunker');
  if (objective === 0 && !outpost) {
    objective = 1;
    audio.stinger();
    say('obj1done');
    say('flankLeft');
  }
  if (objective === 1 && reachedFlank(player.x, player.z)) {
    objective = 2;
    audio.stinger();
    say('suppress');
  }
  if (!winArmed && objective >= 2 && !bunker) {
    winArmed = true;
    pendingWin = 2.35;
    say('bunkerClear');
    say('cobra');
    audio.stinger();
  }
  if (pendingWin > 0) {
    pendingWin -= dt;
    if (pendingWin <= 0) enterEnd('victory');
  }
  const bob = Math.sin(playTime * 3) * 0.18;
  if (objective <= 0) {
    const foe = nearestTag('outpost') || { x: -1, z: 27 };
    placeMarker(foe.x, foe.z, 2.3 + bob);
  } else if (objective === 1) {
    placeMarker(FLANK_MARKER.x, FLANK_MARKER.z, 2.1 + bob);
  } else {
    const foe = nearestTag('bunker');
    if (foe) placeMarker(foe.x, foe.z, 2.4 + bob);
    else placeMarker(BUNKER.x, BUNKER.z - 2, bunkerPadY() + 3 + bob);
  }
  marker.visible = mode === 'play';
}

function alive(tag) {
  return actors.list.some((a) => a.alive && a.tag === tag);
}

function nearestTag(tag) {
  let best = null;
  let bestD = 1e9;
  for (let i = 0; i < actors.list.length; i++) {
    const a = actors.list[i];
    if (!a.alive || a.tag !== tag) continue;
    const d = Math.hypot(a.x - player.x, a.z - player.z);
    if (d < bestD) { bestD = d; best = a; }
  }
  return best;
}

function placeMarker(x, z, lift) {
  marker.position.set(x, groundHeight(x, z) + lift, z);
  marker.rotation.y += 0.02;
}

function enterEnd(kind) {
  if (mode === 'victory' || mode === 'defeat') return;
  mode = kind;
  if (document.exitPointerLock) document.exitPointerLock();
  arsenal.setActive(false);
  ui.setMode(kind);
  ui.setEnd(kind);
  const total = actors.list.filter((a) => a.team === 'enemy').length;
  const standing = actors.list.filter((a) => a.team === 'ally' && a.alive).length;
  const acc = shots > 0 ? `${Math.round((hits / shots) * 100)}%` : '—';
  ui.setStats([
    [t('statTime'), formatTime(playTime)],
    [t('statAcc'), acc],
    [t('statKills'), `${kills} / ${total}`],
    [t('statNades'), String(nadesUsed)],
    [t('statSquad'), `${standing} / 3`],
  ]);
}

function refreshHud() {
  const w = arsenal.current();
  const count = w.throwable ? String(w.mag) : `${w.mag} / ${w.reserve}`;
  ui.setHealth(player.hp / 100);
  ui.setAmmo(count, t(w.nameKey), arsenal.grenadeCount());
  const key = objective <= 0 ? 'obj1' : objective === 1 ? 'obj2' : 'obj3';
  ui.setObjective(t('objKicker'), t(key));
  if (actors.mgActive && (mode === 'play' || mode === 'pause')) {
    ui.setMg(actors.mgFiring ? t('mgFiring') : t('mgWindow'), actors.mgFiring);
  } else ui.setMg('', false);
  ui.setSubtitle(subLeft > 0 ? currentLine : '');
}

let currentLine = '';
function say(key) {
  if (said.indexOf(key) !== -1 && subLeft > 0) return;
  if (said.length > 3) said.shift();
  said.push(key);
}

function pumpRadio(dt) {
  if (subLeft > 0) {
    subLeft -= dt;
    if (subLeft <= 0) {
      currentLine = '';
      ui.setSubtitle('');
    }
    return;
  }
  if (!said.length) return;
  const key = said.shift();
  currentLine = t(key);
  ui.setSubtitle(currentLine);
  audio.radio();
  subLeft = 3.15;
}

function footsteps(dt, moving) {
  if (!moving) { stepAcc = 0; return; }
  const stride = player.crouch > 0.5 ? 1.25 : (sprinting(true) ? 2.15 : 1.65);
  stepAcc += dt * (sprinting(true) ? 7.6 : 4.4);
  if (stepAcc >= stride) {
    stepAcc = 0;
    audio.step();
  }
}

function updateCinematic(dt) {
  cineT += dt;
  const hold = 2.4;
  let x;
  let z;
  let lookX;
  let lookZ;
  if (cineT < hold) {
    const k = cineT / hold;
    x = -4.4 + k * 0.3;
    z = 9.0 + k * 0.25;
    lookX = BUNKER.x;
    lookZ = BUNKER.z;
  } else {
    const u = ((cineT - hold) % 36) / 36;
    z = 10 + u * 52;
    x = Math.sin(u * Math.PI * 2) * 7 - 1.5;
    lookX = BUNKER.x;
    lookZ = Math.min(BUNKER.z, z + 18);
  }
  const y = groundHeight(x, z) + 1.7;
  rig.rotation.set(0, 0, 0);
  rig.position.set(x, y, z);
  camera.position.set(0, 0, 0);
  rig.updateMatrixWorld(true);
  const lookY = lookZ > 60 ? bunkerPadY() + 1.8 : groundHeight(lookX, lookZ) + 2.2;
  camera.lookAt(lookX, lookY, lookZ);
  if (Math.abs(camera.fov - 68) > 0.1) {
    camera.fov = 68;
    camera.updateProjectionMatrix();
  }
}

function updateSpectacle(dt) {
  specTimer -= dt;
  if (specTimer > 0) return;
  if (specLeft <= 0) {
    specLeft = 7 + Math.floor(Math.random() * 4);
    specTimer = 2.1;
    return;
  }
  specLeft -= 1;
  specTimer = 0.07;
  const x = -1 + Math.random() * 7;
  const z = 16 + Math.random() * 20;
  spawnTracer(world.slitCenter, {
    x,
    y: groundHeight(x, z) + 0.6,
    z,
  }, 'mg', 0.45);
}

let idleT = 0;
function actorsPoseIdle(dt) {
  idleT += dt;
  for (let i = 0; i < actors.list.length; i++) {
    const a = actors.list[i];
    if (!a.parts || !a.alive) continue;
    const s = Math.sin(idleT * 6 + a.phase);
    a.parts.legL.rotation.x = s * 0.35;
    a.parts.legR.rotation.x = -s * 0.35;
  }
}

let snowTime = 0;
function buildSnow() {
  const count = 520;
  const geo = new THREE.BufferGeometry();
  const arr = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) {
    arr[i * 3] = (Math.random() - 0.5) * 36;
    arr[i * 3 + 1] = (Math.random() - 0.2) * 14;
    arr[i * 3 + 2] = (Math.random() - 0.5) * 36;
  }
  geo.setAttribute('position', new THREE.BufferAttribute(arr, 3));
  const points = new THREE.Points(geo, new THREE.PointsMaterial({
    color: 0xffffff,
    size: 0.085,
    sizeAttenuation: true,
    transparent: true,
    opacity: 0.85,
    depthWrite: false,
  }));
  points.frustumCulled = false;
  scene.add(points);
  return { geo, count, points };
}

function updateSnow(dt) {
  snowTime += dt;
  const arr = snow.geo.attributes.position.array;
  snow.points.position.copy(rig.position);
  const cx = rig.position.x;
  const cy = rig.position.y;
  const cz = rig.position.z;
  for (let i = 0; i < snow.count; i++) {
    const i3 = i * 3;
    arr[i3] += Math.sin(snowTime * 0.6 + i) * 0.15 * dt;
    arr[i3 + 1] -= (1.7 + (i % 5) * 0.2) * dt;
    const wx = cx + arr[i3];
    const wy = cy + arr[i3 + 1];
    const wz = cz + arr[i3 + 2];
    if (arr[i3 + 1] < -7 || wy < groundHeight(wx, wz) + 0.2) {
      arr[i3] = (Math.random() - 0.5) * 36;
      arr[i3 + 1] = 4 + Math.random() * 10;
      arr[i3 + 2] = (Math.random() - 0.5) * 36;
    }
  }
  snow.geo.attributes.position.needsUpdate = true;
}

function buildTracers() {
  const pool = [];
  for (let i = 0; i < 40; i++) {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(6), 3));
    const mat = new THREE.LineBasicMaterial({
      color: 0xffc14a,
      transparent: true,
      opacity: 1,
      depthWrite: false,
    });
    const line = new THREE.Line(geo, mat);
    line.frustumCulled = false;
    line.visible = false;
    scene.add(line);
    pool.push({
      line, geo, mat, life: 0, dur: 0.1,
      from: new THREE.Vector3(), to: new THREE.Vector3(),
    });
  }
  return pool;
}

function spawnTracer(from, to, kind, dur) {
  let slot = null;
  for (let i = 0; i < tracerPool.length; i++) {
    if (tracerPool[i].life <= 0) { slot = tracerPool[i]; break; }
  }
  if (!slot) slot = tracerPool[0];
  slot.dur = dur || (kind === 'mg' ? 0.18 : 0.07);
  slot.life = slot.dur;
  slot.from.set(from.x, from.y, from.z);
  slot.to.set(to.x, to.y, to.z);
  const color = kind === 'mg' ? 0xffc14a : kind === 'ally' ? 0xffefb0 : 0xffd98a;
  slot.mat.color.setHex(color);
  slot.line.visible = true;
}

function updateTracers(dt) {
  for (let i = 0; i < tracerPool.length; i++) {
    const t = tracerPool[i];
    if (t.life <= 0) continue;
    t.life -= dt;
    const age = 1 - Math.max(0, t.life) / t.dur;
    const head = Math.min(1, age * 1.15);
    const tail = Math.max(0, head - 0.22);
    const arr = t.geo.attributes.position.array;
    arr[0] = t.from.x + (t.to.x - t.from.x) * tail;
    arr[1] = t.from.y + (t.to.y - t.from.y) * tail;
    arr[2] = t.from.z + (t.to.z - t.from.z) * tail;
    arr[3] = t.from.x + (t.to.x - t.from.x) * head;
    arr[4] = t.from.y + (t.to.y - t.from.y) * head;
    arr[5] = t.from.z + (t.to.z - t.from.z) * head;
    t.geo.attributes.position.needsUpdate = true;
    t.mat.opacity = Math.max(0, t.life / t.dur);
    if (t.life <= 0) t.line.visible = false;
  }
}

function buildPuff() {
  const c = document.createElement('canvas');
  c.width = 32;
  c.height = 32;
  const g = c.getContext('2d');
  const grd = g.createRadialGradient(16, 16, 1, 16, 16, 16);
  grd.addColorStop(0, 'rgba(255,255,255,1)');
  grd.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grd;
  g.fillRect(0, 0, 32, 32);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function buildPuffs() {
  const list = [];
  for (let i = 0; i < 16; i++) {
    const mat = new THREE.SpriteMaterial({
      map: puffTex,
      transparent: true,
      depthWrite: false,
      color: 0xffffff,
    });
    const sprite = new THREE.Sprite(mat);
    sprite.visible = false;
    sprite.frustumCulled = false;
    scene.add(sprite);
    list.push({ sprite, mat, life: 0, max: 0.3, size: 0.4 });
  }
  return list;
}

function spawnImpact(p, size) {
  let slot = puffs[0];
  for (let i = 0; i < puffs.length; i++) {
    if (puffs[i].life <= 0) { slot = puffs[i]; break; }
  }
  slot.life = size > 1 ? 0.45 : 0.22;
  slot.max = slot.life;
  slot.size = size;
  slot.sprite.visible = true;
  slot.sprite.position.set(p.x, p.y, p.z);
  slot.mat.opacity = 0.9;
  slot.mat.color.setHex(size > 1 ? 0xffc080 : 0xf4f7fb);
}

function updatePuffs(dt) {
  for (let i = 0; i < puffs.length; i++) {
    const p = puffs[i];
    if (p.life <= 0) continue;
    p.life -= dt;
    const k = 1 - Math.max(0, p.life) / p.max;
    const s = p.size * (0.4 + k * 1.3);
    p.sprite.scale.setScalar(s);
    p.mat.opacity = Math.max(0, 1 - k);
    if (p.life <= 0) p.sprite.visible = false;
  }
}

function onKeyDown(e) {
  keys[e.code] = true;
  if (e.code === 'Space' || e.code.startsWith('Arrow')) e.preventDefault();
  if (e.code === 'Escape') onEsc();
  if (e.code === 'Enter' && mode === 'title') startGame();
}

function edge(code) {
  const down = !!keys[code];
  const fired = down && !was[code];
  was[code] = down;
  return fired;
}

function equipPressed() {
  if (edge('Digit1')) return 0;
  if (edge('Digit2')) return 1;
  if (edge('Digit3')) return 2;
  return -1;
}

function takeWheel() {
  const w = wheel;
  wheel = 0;
  if (!w) return 0;
  return w > 0 ? 1 : -1;
}

function take(touch, key) {
  if (!touch[key]) return false;
  touch[key] = false;
  return true;
}

function locked() {
  return document.pointerLockElement === canvas;
}

function touching() {
  return document.body.classList.contains('touch-mode');
}

function lockPointer() {
  if (touching()) return;
  const pending = canvas.requestPointerLock();
  if (pending && typeof pending.catch === 'function') pending.catch(() => {});
}

function resize() {
  const w = window.innerWidth;
  const h = Math.max(1, window.innerHeight);
  renderer.setSize(w, h, false);
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
}

function formatTime(seconds) {
  const s = Math.max(0, Math.floor(seconds));
  const m = Math.floor(s / 60);
  return `${m}:${String(s % 60).padStart(2, '0')}`;
}

window.__MONTE__ = {
  get ready() { return ready; },
  get mode() { return mode; },
  start: startGame,
  hold(code, down) { keys[code] = !!down; },
  frameBunker() {
    player.x = -1.5;
    player.z = 40;
    player.hop = 0;
    const eye = groundHeight(player.x, player.z) + 1.5;
    rig.rotation.set(0, 0, 0);
    rig.position.set(player.x, eye, player.z);
    camera.position.set(0, 0, 0);
    rig.updateMatrixWorld(true);
    camera.lookAt(BUNKER.x, bunkerPadY() + 1.6, BUNKER.z);
    euler.setFromQuaternion(camera.quaternion, 'YXZ');
    player.yaw = euler.y;
    player.pitch = euler.x;
  },
  state() {
    const w = arsenal.current();
    return {
      mode,
      objective,
      hp: Math.round(player.hp),
      x: Number(player.x.toFixed(2)),
      z: Number(player.z.toFixed(2)),
      weapon: w.id,
      mag: w.mag,
      reserve: w.reserve,
      allies: actors.list.filter((a) => a.team === 'ally' && a.alive).length,
      enemies: actors.list.filter((a) => a.team === 'enemy' && a.alive).length,
      kills,
    };
  },
};
