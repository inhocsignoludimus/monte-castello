import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { makeRng } from './util.js';
import { BUNKER, bunkerPadY, groundHeight, sample } from './terrain.js';

function aabb(minx, miny, minz, maxx, maxy, maxz, blocksMove = true, blocksShots = true) {
  return {
    min: { x: minx, y: miny, z: minz },
    max: { x: maxx, y: maxy, z: maxz },
    blocksMove,
    blocksShots,
  };
}

export function createWorld(scene, mats) {
  const rng = makeRng(1945);
  const colliders = [];
  const staticRoot = new THREE.Group();
  scene.add(staticRoot);

  buildTerrain(staticRoot, mats);
  buildBunker(staticRoot, colliders, mats);
  buildSandbags(staticRoot, colliders, mats, rng);
  buildRocks(staticRoot, colliders, mats, rng);
  buildTrees(staticRoot, colliders, mats, rng);
  buildTimber(staticRoot, colliders, mats);

  const pickups = buildPickups(scene, mats);
  bakeStatic(scene, staticRoot);

  const pad = bunkerPadY();
  const slitCenter = {
    x: BUNKER.x,
    y: pad + 1.42,
    z: BUNKER.z - BUNKER.halfD + 0.15,
  };
  const slitVolume = aabb(
    BUNKER.x - 1.4,
    pad + 0.85,
    BUNKER.z - BUNKER.halfD - 0.55,
    BUNKER.x + 1.4,
    pad + 2.1,
    BUNKER.z - BUNKER.halfD + BUNKER.wall + 1.45,
    false,
    false,
  );

  return {
    colliders,
    pickups,
    slitCenter,
    slitVolume,
    pad,
    update(dt) {
      for (let i = 0; i < pickups.length; i++) {
        const p = pickups[i];
        if (!p.active) continue;
        p.phase += dt;
        p.mesh.rotation.y += dt * 0.8;
        p.mesh.position.y = p.baseY + Math.sin(p.phase * 2.2) * 0.06;
      }
    },
    resetPickups() {
      for (let i = 0; i < pickups.length; i++) {
        pickups[i].active = true;
        pickups[i].mesh.visible = true;
      }
    },
    collect(x, z) {
      for (let i = 0; i < pickups.length; i++) {
        const p = pickups[i];
        if (!p.active) continue;
        const dx = p.x - x;
        const dz = p.z - z;
        if (dx * dx + dz * dz < 1.35 * 1.35) {
          p.active = false;
          p.mesh.visible = false;
          return p.kind;
        }
      }
      return null;
    },
  };
}

function buildTerrain(root, mats) {
  const x0 = -42;
  const x1 = 42;
  const z0 = -16;
  const z1 = 108;
  const segX = 84;
  const segZ = 124;
  const geo = new THREE.PlaneGeometry(x1 - x0, z1 - z0, segX, segZ);
  geo.rotateX(-Math.PI / 2);
  const pos = geo.attributes.position;
  const color = new Float32Array(pos.count * 3);
  const uv = geo.attributes.uv;
  const cSnow = new THREE.Color(0.95, 0.97, 0.98);
  const cRock = new THREE.Color(0.72, 0.69, 0.64);
  const cMud = new THREE.Color(0.48, 0.38, 0.28);
  const cTrail = new THREE.Color(0.7, 0.66, 0.58);
  const cPad = new THREE.Color(0.62, 0.63, 0.64);
  const tmp = new THREE.Color();
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i) + (x0 + x1) * 0.5;
    const z = pos.getZ(i) + (z0 + z1) * 0.5;
    const s = sample(x, z);
    pos.setXYZ(i, x, s.y, z);
    tmp.copy(cSnow);
    tmp.lerp(cRock, s.rock);
    tmp.lerp(cTrail, s.trail * 0.85);
    tmp.lerp(cMud, Math.min(1, s.mud));
    tmp.lerp(cPad, s.pad);
    color[i * 3] = tmp.r;
    color[i * 3 + 1] = tmp.g;
    color[i * 3 + 2] = tmp.b;
    uv.setXY(i, (x - x0) / 3.2, (z - z0) / 3.2);
  }
  geo.setAttribute('color', new THREE.BufferAttribute(color, 3));
  geo.computeVertexNormals();
  const mesh = new THREE.Mesh(geo, mats.terrain);
  root.add(mesh);
}

function buildBunker(root, colliders, mats) {
  const cx = BUNKER.x;
  const cz = BUNKER.z;
  const y0 = bunkerPadY();
  const hw = BUNKER.halfW;
  const hd = BUNKER.halfD;
  const w = BUNKER.wall;
  const h = BUNKER.wallH;
  const xL = cx - hw;
  const xR = cx + hw;
  const zF = cz - hd;
  const zB = cz + hd;

  const add = (x0, y0b, z0, x1, y1, z1, mat) => {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(x1 - x0, y1 - y0b, z1 - z0), mat || mats.concrete);
    mesh.position.set((x0 + x1) / 2, (y0b + y1) / 2, (z0 + z1) / 2);
    root.add(mesh);
    colliders.push(aabb(x0, y0b, z0, x1, y1, z1));
  };

  add(xL, y0, zF + w, xL + w, y0 + h, zB - w);
  add(xR - w, y0, zF + w, xR, y0 + h, zB - w);
  add(xL, y0, zF, xR, y0 + 1.02, zF + w);
  add(xL, y0 + 1.88, zF, xR, y0 + h, zF + w);
  add(xL, y0 + 1.02, zF, cx - 1.35, y0 + 1.88, zF + w);
  add(cx + 1.35, y0 + 1.02, zF, xR, y0 + 1.88, zF + w);

  const door0 = 0.55;
  const door1 = 2.4;
  add(xL, y0, zB - w, door0, y0 + h, zB);
  add(door1, y0, zB - w, xR, y0 + h, zB);
  add(door0, y0 + 2.2, zB - w, door1, y0 + h, zB);

  add(xL - 0.2, y0 + h - 0.04, zF - 0.16, xR + 0.22, y0 + h + 0.32, zB + 0.18);

  const snow = new THREE.Mesh(new THREE.BoxGeometry(hw * 2 + 0.15, 0.16, hd * 2 + 0.1), mats.snow);
  snow.position.set(cx, y0 + h + 0.4, cz);
  root.add(snow);

  const maw = new THREE.Mesh(new THREE.PlaneGeometry(4.4, 1.7), mats.maw);
  maw.position.set(cx, y0 + 1.5, zF + 1.7);
  root.add(maw);

  const lip = new THREE.Mesh(new THREE.BoxGeometry(2.9, 0.16, 0.22), mats.concreteDark);
  lip.position.set(cx, y0 + 1.02, zF - 0.02);
  root.add(lip);
}

function buildSandbags(root, colliders, mats, rng) {
  const bagGeo = new THREE.BoxGeometry(0.56, 0.46, 0.4);
  const walls = [
    { x: -5.6, z: 10.7, len: 5.4, rot: 0.18, stacks: 2 },
    { x: 2.4, z: 13.2, len: 3.4, rot: -0.45, stacks: 2 },
    { x: -8.8, z: 15.5, len: 7.2, rot: Math.PI / 2, stacks: 2 },
    { x: -6.2, z: 15.2, len: 6.4, rot: Math.PI / 2, stacks: 2 },
    { x: -4.6, z: 23.6, len: 4.4, rot: 0.25, stacks: 2 },
    { x: 2.8, z: 24.2, len: 3.6, rot: -0.15, stacks: 2 },
    { x: -11.4, z: 34.2, len: 2.6, rot: 0.55, stacks: 2 },
    { x: -12.4, z: 41.2, len: 2.8, rot: 0.15, stacks: 2 },
    { x: -10.6, z: 47.6, len: 2.6, rot: -0.35, stacks: 2 },
    { x: -8.2, z: 54.2, len: 2.4, rot: 0.4, stacks: 2 },
    { x: 0.4, z: 36.5, len: 2.2, rot: 0.9, stacks: 2 },
    { x: 4.2, z: 45.0, len: 1.8, rot: -0.2, stacks: 2 },
    { x: -2.2, z: 57.5, len: 2.2, rot: 0.3, stacks: 2 },
  ];
  for (let w = 0; w < walls.length; w++) {
    const wall = walls[w];
    const n = Math.max(2, Math.round(wall.len / 0.48));
    const dirX = Math.cos(wall.rot);
    const dirZ = -Math.sin(wall.rot);
    for (let i = 0; i < n; i++) {
      const along = (i - (n - 1) / 2) * 0.48;
      const px = wall.x + dirX * along;
      const pz = wall.z + dirZ * along;
      const gy = groundHeight(px, pz);
      for (let s = 0; s < wall.stacks; s++) {
        const bag = new THREE.Mesh(bagGeo, (i + s) % 3 === 0 ? mats.sandbagDark : mats.sandbag);
        bag.position.set(
          px + (s % 2) * 0.04 * dirZ,
          gy + 0.26 + s * 0.42,
          pz - (s % 2) * 0.04 * dirX,
        );
        bag.rotation.y = wall.rot + (rng() - 0.5) * 0.25;
        bag.rotation.z = (rng() - 0.5) * 0.12;
        root.add(bag);
      }
      colliders.push(aabb(px - 0.34, gy, pz - 0.34, px + 0.34, gy + 1.12, pz + 0.34));
    }
  }
}

function buildRocks(root, colliders, mats, rng) {
  const geo = new THREE.IcosahedronGeometry(1, 0);
  const rocks = [
    [ -8.2, 17.5, 0.7, 0.85 ],
    [ 8.4, 18.5, 1.15, 1.45 ],
    [ 12.2, 27, 1.35, 1.7 ],
    [ -13.2, 36.5, 1.15, 1.55 ],
    [ -14.4, 43.8, 1.35, 1.85 ],
    [ -12.6, 50.6, 1.05, 1.4 ],
    [ 8.6, 37, 0.9, 1.15 ],
    [ 11.4, 49, 1.2, 1.55 ],
    [ -6.4, 58.2, 0.95, 1.25 ],
    [ 1.4, 19.4, 0.45, 0.5 ],
    [ 6.5, 32, 0.7, 0.8 ],
    [ -2.8, 33.5, 0.55, 0.6 ],
    [ -9.5, 28, 0.6, 0.7 ],
    [ 14, 41, 1.1, 1.3 ],
  ];
  for (let i = 0; i < rocks.length; i++) {
    const [x, z, radius, height] = rocks[i];
    const gnd = groundHeight(x, z);
    const mesh = new THREE.Mesh(geo, mats.rock);
    mesh.scale.set(radius, height * 0.5, radius * (0.75 + rng() * 0.35));
    mesh.position.set(x, gnd + height * 0.32, z);
    mesh.rotation.y = rng() * Math.PI;
    mesh.rotation.z = (rng() - 0.5) * 0.3;
    root.add(mesh);
    const cap = new THREE.Mesh(geo, mats.snow);
    cap.scale.set(radius * 0.72, height * 0.12, radius * 0.6);
    cap.position.set(x, gnd + height * 0.72, z);
    root.add(cap);
    colliders.push(aabb(
      x - radius * 0.75, gnd, z - radius * 0.75,
      x + radius * 0.75, gnd + height * 0.9, z + radius * 0.75,
    ));
  }
}

function buildTrees(root, colliders, mats, rng) {
  const trunkGeo = new THREE.CylinderGeometry(0.12, 0.18, 1.35, 5);
  const coneA = new THREE.ConeGeometry(1.05, 2.05, 6);
  const coneB = new THREE.ConeGeometry(0.78, 1.65, 6);
  const coneC = new THREE.ConeGeometry(0.4, 1.1, 5);

  function addTree(x, z, scale, solid) {
    const gnd = groundHeight(x, z);
    const tree = new THREE.Group();
    tree.position.set(x, gnd, z);
    tree.scale.setScalar(scale);
    tree.rotation.y = rng() * Math.PI;
    const trunk = new THREE.Mesh(trunkGeo, mats.woodDark);
    trunk.position.y = 0.68;
    const a = new THREE.Mesh(coneA, mats.pine);
    a.position.y = 1.95;
    const b = new THREE.Mesh(coneB, mats.pineDark);
    b.position.y = 3.1;
    const c = new THREE.Mesh(coneC, mats.pineSnow);
    c.position.y = 4.05;
    tree.add(trunk, a, b, c);
    root.add(tree);
    if (solid) {
      colliders.push(aabb(x - 0.38, gnd, z - 0.38, x + 0.38, gnd + 1.5 * scale, z + 0.38));
    }
  }

  const frame = [
    [-9.2, 2.4, 2.35],
    [-12.4, 10.5, 2.05],
    [-14.6, 21, 1.9],
    [-16.2, 33, 1.75],
    [10.6, 7.2, 2.15],
    [13.8, 17.5, 2.25],
    [12.2, 29, 1.85],
    [15.4, 42, 1.7],
    [-18.5, 46, 1.6],
    [16.5, 56, 1.65],
    [-17, 8, 1.8],
    [18, 26, 1.7],
  ];
  for (let i = 0; i < frame.length; i++) addTree(frame[i][0], frame[i][1], frame[i][2], true);

  let guard = 0;
  let placed = 0;
  while (placed < 34 && guard < 400) {
    guard++;
    const x = -28 + rng() * 56;
    const z = -6 + rng() * 100;
    if (z < 72 && Math.abs(x) < 8.2 && z > 2) continue;
    if (Math.abs(x + 7.6) < 2.4 && z > 7 && z < 24) continue;
    const dx = x - BUNKER.x;
    const dz = z - BUNKER.z;
    if (dx * dx + dz * dz < 90) continue;
    const edge = Math.abs(x) > 10 || z > 74 || z < 2;
    if (!edge && rng() > 0.35) continue;
    addTree(x, z, 0.85 + rng() * 1.15, Math.abs(x) < 18 && z < 70 && z > 0);
    placed++;
  }
}

function buildTimber(root, colliders, mats) {
  const logs = [
    { x: -3.2, z: 31.5, len: 2.4, rot: 0.4 },
    { x: 5.5, z: 40, len: 2.1, rot: 1.2 },
    { x: -9.2, z: 38.5, len: 2.2, rot: 0.2 },
  ];
  for (let i = 0; i < logs.length; i++) {
    const log = logs[i];
    const gnd = groundHeight(log.x, log.z);
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(log.len, 0.32, 0.38), mats.wood);
    mesh.position.set(log.x, gnd + 0.22, log.z);
    mesh.rotation.y = log.rot;
    root.add(mesh);
    const c = Math.abs(Math.cos(log.rot));
    const s = Math.abs(Math.sin(log.rot));
    const hx = c * log.len * 0.5 + s * 0.2;
    const hz = s * log.len * 0.5 + c * 0.2;
    colliders.push(aabb(log.x - hx, gnd, log.z - hz, log.x + hx, gnd + 0.46, log.z + hz));
  }
}

function buildPickups(scene, mats) {
  const specs = [
    { x: -1.4, z: 2.8, kind: 'health' },
    { x: -12.0, z: 46.2, kind: 'health' },
    { x: -6.6, z: 31.2, kind: 'ammo' },
  ];
  return specs.map((spec) => {
    const gnd = groundHeight(spec.x, spec.z);
    const mesh = new THREE.Mesh(
      new THREE.BoxGeometry(0.46, 0.28, 0.34),
      spec.kind === 'health' ? mats.med : mats.ammo,
    );
    mesh.position.set(spec.x, gnd + 0.28, spec.z);
    scene.add(mesh);
    return {
      ...spec,
      mesh,
      baseY: gnd + 0.28,
      phase: spec.x,
      active: true,
    };
  });
}

function ensureIndex(geo) {
  if (geo.index) return;
  const count = geo.attributes.position.count;
  const index = count > 65535 ? new Uint32Array(count) : new Uint16Array(count);
  for (let i = 0; i < count; i++) index[i] = i;
  geo.setIndex(new THREE.BufferAttribute(index, 1));
}

function bakeStatic(scene, root) {
  root.updateMatrixWorld(true);
  const buckets = new Map();
  const baked = new THREE.Group();
  try {
    root.traverse((obj) => {
      if (!obj.isMesh) return;
      const geo = obj.geometry.clone();
      ensureIndex(geo);
      geo.applyMatrix4(obj.matrixWorld);
      let list = buckets.get(obj.material);
      if (!list) {
        list = [];
        buckets.set(obj.material, list);
      }
      list.push(geo);
    });
    for (const [mat, geos] of buckets) {
      const merged = mergeGeometries(geos, false);
      geos.forEach((g) => g.dispose());
      if (!merged) continue;
      const mesh = new THREE.Mesh(merged, mat);
      mesh.matrixAutoUpdate = false;
      mesh.updateMatrix();
      baked.add(mesh);
    }
    scene.add(baked);
    scene.remove(root);
  } catch {
    scene.add(root);
  }
}
