import * as THREE from 'three';

const FOG = new THREE.Color(0xb7c0c6);
export const loadingManager = new THREE.LoadingManager();

function smooth(e0, e1, x) {
  const t = Math.max(0, Math.min(1, (x - e0) / (e1 - e0 || 1)));
  return t * t * (3 - 2 * t);
}

function rawHeight(x, z) {
  const slope = smooth(-8, 250, z) * 58;
  const n = Math.sin(x * 0.09 + 0.4) * 1.1
    + Math.sin(z * 0.055) * 0.7
    + Math.sin(x * 0.22 + z * 0.16) * 0.35;
  let y = slope + n;
  const bank = smooth(11, 18, Math.abs(x));
  y += bank * (7 + Math.sin(z * 0.2) * 0.6);
  // Start-line trench.
  if (z > 4 && z < 26) {
    const d = Math.abs(x - Math.sin(z * 0.22) * 1.6);
    const m = (1 - smooth(1.1, 2.5, d)) * (1 - smooth(20, 26, z));
    y -= m * 1.15;
  }
  return y;
}

/** Shared height. The casemate is dug into the hill: a flat floor, snow bermed on the sides and rear. */
export function heightAt(x, z) {
  let y = rawHeight(x, z);
  const floor = rawHeight(1.2, 226);
  const dx = x - 1.2;
  const inside = Math.abs(dx) < 4.5 && z > 229.5 && z < 244;
  if (inside) y = floor;
  const berm = Math.abs(dx) < 9.5 && z > 230 && z < 256 && !inside;
  if (berm) {
    const roof = floor + 2.35;
    const along = smooth(230, 236, z) * (1 - smooth(250, 258, z));
    const side = smooth(4.5, 7.5, Math.abs(dx));
    const k = Math.max(along * (z > 236 ? 1 : side), z > 244 ? along : 0);
    y = Math.max(y, floor + (roof - floor) * k);
  }
  const inNest = Math.abs(x - 5.5) < 2.2 && z > 169 && z < 176;
  if (inNest) y = Math.min(y, rawHeight(5.5, 169));
  return y;
}

function loadTex(url, repeat) {
  const tex = new THREE.TextureLoader(loadingManager).load(url);
  tex.colorSpace = THREE.NoColorSpace;
  tex.magFilter = THREE.NearestFilter;
  tex.minFilter = THREE.NearestFilter;
  tex.generateMipmaps = false;
  if (repeat) {
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
  }
  return tex;
}

function snapBasic(material) {
  material.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader.replace(
      '#include <project_vertex>',
      `#include <project_vertex>
      {
        float sw = gl_Position.w;
        vec2 grid = vec2(160.0, 100.0);
        gl_Position.xy = floor(gl_Position.xy / sw * grid) / grid * sw;
      }`,
    );
  };
  const prev = material.customProgramCacheKey?.bind(material);
  material.customProgramCacheKey = () => (prev ? prev() : '') + '|snap';
}

function concreteMaterial(map) {
  const mat = new THREE.MeshLambertMaterial({ map });
  snapBasic(mat);
  return mat;
}

export function createWorld(scene) {
  scene.background = FOG;
  scene.fog = new THREE.FogExp2(FOG.getHex(), 0.02);
  scene.add(new THREE.HemisphereLight(0xd5dee6, 0x6a6458, 0.85));
  const sun = new THREE.DirectionalLight(0xf2f4f6, 0.7);
  sun.position.set(-18, 32, -8);
  scene.add(sun);

  const snow = loadTex('art/SNOW1.png', true);
  const rock = loadTex('art/ROCK1.png', true);
  const mud = loadTex('art/MUD1.png', true);
  const trench = loadTex('art/TRENCH1.png', true);
  const conc = loadTex('art/CONC1.png', true);

  const skyTex = loadTex('art/SKY1.png', false);
  skyTex.wrapS = THREE.RepeatWrapping;
  const skyGeo = new THREE.CylinderGeometry(78, 78, 46, 24, 1, true);
  const skyMat = new THREE.MeshBasicMaterial({ map: skyTex, side: THREE.BackSide, fog: false, depthWrite: false });
  const sky = new THREE.Mesh(skyGeo, skyMat);
  sky.position.y = 8;
  sky.renderOrder = -10;
  scene.add(sky);

  buildTerrain(scene, { snow, rock, mud, trench });
  const colliders = [];
  const concMat = concreteMaterial(conc);
  buildCasemate(scene, concMat, colliders);
  buildNest(scene, concMat, colliders);
  const props = buildProps(scene, colliders);

  const snowBits = buildSnowBits(scene);

  return {
    heightAt,
    colliders,
    props,
    sky,
    snowBits,
    slit: { x: 1.2, y: heightAt(1.2, 228) + 1.35, z: 229.2, r: 2.1 },
    fog: FOG,
  };
}

function buildTerrain(scene, maps) {
  const x0 = -36;
  const x1 = 36;
  const z0 = -16;
  const z1 = 268;
  const sx = 72;
  const sz = 140;
  const geo = new THREE.PlaneGeometry(x1 - x0, z1 - z0, sx, sz);
  geo.rotateX(-Math.PI / 2);
  const pos = geo.attributes.position;
  const trenchA = new Float32Array(pos.count);
  const mudA = new Float32Array(pos.count);
  const rockA = new Float32Array(pos.count);
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i) + (x0 + x1) / 2;
    const z = pos.getZ(i) + (z0 + z1) / 2;
    pos.setXYZ(i, x, heightAt(x, z), z);
    const bank = smooth(10, 17, Math.abs(x));
    rockA[i] = bank;
    if (z > 4 && z < 26 && Math.abs(x - Math.sin(z * 0.22) * 1.6) < 2.2) trenchA[i] = 1;
    if (Math.abs(x) < 1.4 && z > 48 && z < 70) mudA[i] = 0.35;
  }
  geo.setAttribute('aTrench', new THREE.BufferAttribute(trenchA, 1));
  geo.setAttribute('aMud', new THREE.BufferAttribute(mudA, 1));
  geo.setAttribute('aRock', new THREE.BufferAttribute(rockA, 1));
  geo.computeVertexNormals();

  const mat = new THREE.ShaderMaterial({
    uniforms: {
      snowMap: { value: maps.snow },
      rockMap: { value: maps.rock },
      mudMap: { value: maps.mud },
      trenchMap: { value: maps.trench },
      fogColor: { value: FOG },
      uFog: { value: 0.02 },
      uLight: { value: new THREE.Vector3(-0.35, 0.86, -0.25).normalize() },
    },
    vertexShader: `
      attribute float aTrench;
      attribute float aMud;
      attribute float aRock;
      varying vec3 vWorld;
      varying vec3 vNorm;
      varying float vTrench;
      varying float vMud;
      varying float vRock;
      void main() {
        vec4 world = modelMatrix * vec4(position, 1.0);
        vWorld = world.xyz;
        vNorm = normalize(mat3(modelMatrix) * normal);
        vTrench = aTrench;
        vMud = aMud;
        vRock = aRock;
        gl_Position = projectionMatrix * viewMatrix * world;
        float sw = gl_Position.w;
        vec2 grid = vec2(160.0, 100.0);
        gl_Position.xy = floor(gl_Position.xy / sw * grid) / grid * sw;
      }
    `,
    fragmentShader: `
      uniform sampler2D snowMap;
      uniform sampler2D rockMap;
      uniform sampler2D mudMap;
      uniform sampler2D trenchMap;
      uniform vec3 fogColor;
      uniform float uFog;
      uniform vec3 uLight;
      varying vec3 vWorld;
      varying vec3 vNorm;
      varying float vTrench;
      varying float vMud;
      varying float vRock;
      void main() {
        vec2 uv = vWorld.xz * 0.14;
        vec3 snow = texture2D(snowMap, uv).rgb;
        vec3 rock = texture2D(rockMap, uv).rgb;
        vec3 mud = texture2D(mudMap, uv * 0.85).rgb;
        vec3 trench = texture2D(trenchMap, uv).rgb;
        float slope = 1.0 - clamp(vNorm.y, 0.0, 1.0);
        float rw = clamp(max(vRock, smoothstep(0.22, 0.55, slope)), 0.0, 1.0);
        vec3 col = mix(snow, rock, rw);
        col = mix(col, mud, clamp(vMud, 0.0, 1.0) * (1.0 - vTrench));
        col = mix(col, trench, clamp(vTrench, 0.0, 1.0));
        float ndl = clamp(dot(normalize(vNorm), uLight), 0.0, 1.0);
        col *= 0.52 + 0.55 * ndl;
        float dist = distance(cameraPosition, vWorld);
        float fog = 1.0 - exp(-dist * uFog);
        col = mix(col, fogColor, clamp(fog, 0.0, 0.9));
        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.frustumCulled = false;
  scene.add(mesh);
}

function buildCasemate(scene, mat, colliders) {
  const x = 1.2;
  const zf = 229.6;
  const zb = 243.2;
  const y0 = rawHeight(x, 226);
  const h = 2.35;
  const w = 0.55;
  const xL = x - 4.4;
  const xR = x + 4.4;
  const add = (x0, y0b, z0, x1, y1, z1, solid = true) => {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(x1 - x0, y1 - y0b, z1 - z0), mat);
    mesh.position.set((x0 + x1) / 2, (y0b + y1) / 2, (z0 + z1) / 2);
    scene.add(mesh);
    if (solid) {
      colliders.push({
        min: { x: x0, y: y0b, z: z0 },
        max: { x: x1, y: y1, z: z1 },
        blocksMove: true,
        blocksShots: true,
      });
    }
  };
  // Sides sit between front and rear so the hill can bury the back.
  add(xL, y0, zf + w, xL + w, y0 + h, zb - w);
  add(xR - w, y0, zf + w, xR, y0 + h, zb - w);
  // Front with a firing slit.
  add(xL, y0, zf, xR, y0 + 1.05, zf + w);
  add(xL, y0 + 1.72, zf, xR, y0 + h, zf + w);
  add(xL, y0 + 1.05, zf, x - 1.35, y0 + 1.72, zf + w);
  add(x + 1.35, y0 + 1.05, zf, xR, y0 + 1.72, zf + w);
  // Rear door on the uphill-left, so the flank leads to it.
  const door0 = x - 3.3;
  const door1 = x - 1.4;
  add(xL, y0, zb - w, door0, y0 + h, zb);
  add(door1, y0, zb - w, xR, y0 + h, zb);
  add(door0, y0 + 2.05, zb - w, door1, y0 + h, zb);
  add(xL - 0.15, y0 + h - 0.05, zf - 0.1, xR + 0.15, y0 + h + 0.28, zb + 0.15);
  const snow = new THREE.Mesh(
    new THREE.BoxGeometry(8.5, 0.16, 13.4),
    new THREE.MeshLambertMaterial({ color: 0xd5dde4 }),
  );
  snow.position.set(x, y0 + h + 0.34, (zf + zb) / 2);
  scene.add(snow);
  const maw = new THREE.Mesh(
    new THREE.PlaneGeometry(5.2, 1.5),
    new THREE.MeshBasicMaterial({ color: 0x121416 }),
  );
  maw.position.set(x, y0 + 1.4, zf + 1.5);
  scene.add(maw);
}

function buildNest(scene, mat, colliders) {
  const x = 5.6;
  const z = 172;
  const y0 = heightAt(x, z);
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(3.6, 1.35, 2.4), mat);
  mesh.position.set(x, y0 + 0.55, z);
  scene.add(mesh);
  colliders.push({
    min: { x: x - 1.8, y: y0, z: z - 1.2 },
    max: { x: x + 1.8, y: y0 + 1.35, z: z + 1.2 },
    blocksMove: true,
    blocksShots: true,
  });
  const slit = new THREE.Mesh(
    new THREE.BoxGeometry(1.4, 0.28, 0.2),
    new THREE.MeshBasicMaterial({ color: 0x14181a }),
  );
  slit.position.set(x, y0 + 0.95, z - 1.15);
  scene.add(slit);
}

function billboardMaterial(url) {
  const map = loadTex(url, false);
  const mat = new THREE.MeshBasicMaterial({
    map,
    transparent: true,
    alphaTest: 0.35,
    depthWrite: true,
    fog: true,
  });
  snapBasic(mat);
  return mat;
}

function addBoard(scene, url, x, z, w, h, yaw) {
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, h), billboardMaterial(url));
  const y = heightAt(x, z);
  mesh.position.set(x, y + h * 0.5, z);
  mesh.userData.billboard = true;
  mesh.userData.baseYaw = yaw || null;
  scene.add(mesh);
  return mesh;
}

function buildProps(scene, colliders) {
  const pines = [];
  const frames = {
    pine: billboardMaterial('art/PINEA0.png'),
    bag: billboardMaterial('art/SBAGA0.png'),
    wire: billboardMaterial('art/WIREA0.png'),
  };
  const pineSpots = [
    [-8, 6, 7.2], [-12, 16, 8], [10, 12, 7.5], [13, 28, 8.4],
    [-14, 36, 7], [12, 48, 6.8], [-11, 70, 8], [14, 84, 7.2],
    [-13, 100, 8.5], [11, 112, 7], [-15, 140, 8], [15, 156, 7.4],
    [-12, 190, 6.5], [13, 206, 7], [-10, 222, 6.2], [9, 250, 5.5],
    [-16, 54, 9], [16, 130, 9], [-18, 180, 8], [17, 40, 8],
  ];
  for (let i = 0; i < pineSpots.length; i++) {
    const [x, z, h] = pineSpots[i];
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(h * 0.46, h), frames.pine);
    mesh.position.set(x, heightAt(x, z) + h * 0.5, z);
    mesh.userData.billboard = true;
    scene.add(mesh);
    pines.push(mesh);
    if (Math.abs(x) < 16) {
      colliders.push({
        min: { x: x - 0.35, y: heightAt(x, z), z: z - 0.35 },
        max: { x: x + 0.35, y: heightAt(x, z) + 2, z: z + 0.35 },
        blocksMove: true,
        blocksShots: false,
      });
    }
  }

  const bags = [
    [-3.2, 18], [0.4, 18.4], [3.6, 17.6],
    [-5, 56], [-1, 60], [4.2, 66],
    [-8, 112], [-4, 124], [2, 118],
    [-10, 148], [-6, 160], [0.5, 166],
    [-3, 200], [3.5, 208], [-2, 222],
  ];
  for (let i = 0; i < bags.length; i++) {
    const [x, z] = bags[i];
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(1.7, 1.12), frames.bag);
    const y = heightAt(x, z);
    mesh.position.set(x, y + 0.56, z);
    mesh.userData.billboard = true;
    scene.add(mesh);
    colliders.push({
      min: { x: x - 0.75, y, z: z - 0.45 },
      max: { x: x + 0.75, y: y + 1.05, z: z + 0.45 },
      blocksMove: true,
      blocksShots: true,
    });
  }

  const wires = [[2.2, 40], [3.4, 42], [-6, 90], [-4.6, 92], [6, 96], [7.2, 188]];
  for (let i = 0; i < wires.length; i++) {
    const [x, z] = wires[i];
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(0.7, 1.15), frames.wire);
    mesh.position.set(x, heightAt(x, z) + 0.55, z);
    mesh.userData.billboard = true;
    scene.add(mesh);
  }

  const pickups = [
    { kind: 'health', url: 'art/MEDKA0.png', x: -1.2, z: 8, w: 0.45, h: 0.48 },
    { kind: 'health', url: 'art/MEDKA0.png', x: -8, z: 156, w: 0.45, h: 0.48 },
    { kind: 'ammo', url: 'art/CRATA0.png', x: 2.4, z: 74, w: 0.7, h: 0.48 },
    { kind: 'ammo', url: 'art/CLIPA0.png', x: -2, z: 132, w: 0.4, h: 0.32 },
    { kind: 'grenade', url: 'art/GNADA0.png', x: 1, z: 186, w: 0.32, h: 0.36 },
  ];
  for (let i = 0; i < pickups.length; i++) {
    const p = pickups[i];
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(p.w, p.h), billboardMaterial(p.url));
    mesh.position.set(p.x, heightAt(p.x, p.z) + p.h * 0.5 + 0.05, p.z);
    mesh.userData.billboard = true;
    scene.add(mesh);
    p.mesh = mesh;
    p.alive = true;
  }

  // A few rock sprites are boxes so the banks read as stone, not only tint.
  const rockMat = new THREE.MeshLambertMaterial({ map: loadTex('art/ROCK1.png', true) });
  snapBasic(rockMat);
  const rocks = [[-9, 34, 1.4], [8, 52, 1.1], [-7, 108, 1.6], [9, 144, 1.3], [-5, 198, 1.2]];
  for (let i = 0; i < rocks.length; i++) {
    const [x, z, s] = rocks[i];
    const y = heightAt(x, z);
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(s, s * 0.7, s * 0.8), rockMat);
    mesh.position.set(x, y + s * 0.25, z);
    mesh.rotation.y = i;
    scene.add(mesh);
    colliders.push({
      min: { x: x - s * 0.4, y, z: z - s * 0.4 },
      max: { x: x + s * 0.4, y: y + s * 0.7, z: z + s * 0.4 },
      blocksMove: true,
      blocksShots: true,
    });
  }

  return { pickups, pines };
}

function buildSnowBits(scene) {
  const count = 90;
  const geo = new THREE.BufferGeometry();
  const arr = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) {
    arr[i * 3] = (Math.random() - 0.5) * 24;
    arr[i * 3 + 1] = Math.random() * 8;
    arr[i * 3 + 2] = (Math.random() - 0.5) * 24;
  }
  geo.setAttribute('position', new THREE.BufferAttribute(arr, 3));
  const pts = new THREE.Points(geo, new THREE.PointsMaterial({
    color: 0xffffff,
    size: 0.08,
    sizeAttenuation: true,
    depthWrite: false,
  }));
  scene.add(pts);
  return pts;
}

export function faceBoards(root, camera) {
  root.traverse((obj) => {
    if (!obj.userData || !obj.userData.billboard) return;
    const dx = camera.position.x - obj.position.x;
    const dz = camera.position.z - obj.position.z;
    obj.rotation.y = Math.atan2(dx, dz);
  });
}
