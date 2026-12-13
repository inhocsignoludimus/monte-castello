import * as THREE from 'three';
import { makeRng } from './util.js';

function makeTex(size, draw) {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const g = canvas.getContext('2d');
  draw(g, size);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.magFilter = THREE.NearestFilter;
  tex.minFilter = THREE.NearestFilter;
  tex.generateMipmaps = false;
  tex.needsUpdate = true;
  return tex;
}

function fill(g, s, color) {
  g.fillStyle = color;
  g.fillRect(0, 0, s, s);
}

function specks(g, s, rng, count, colors, max) {
  for (let i = 0; i < count; i++) {
    g.fillStyle = colors[(rng() * colors.length) | 0];
    const w = 1 + ((rng() * max) | 0);
    const h = 1 + ((rng() * max) | 0);
    g.fillRect((rng() * s) | 0, (rng() * s) | 0, w, h);
  }
}

export function createTextures() {
  const snow = makeTex(64, (g, s) => {
    const rng = makeRng(1944);
    fill(g, s, '#d5dee6');
    specks(g, s, rng, 420, ['#f4f7f8', '#e7eef2', '#b7c3cc', '#8e9caa', '#6e7c88', '#cfd8df'], 2);
    for (let i = 0; i < 30; i++) {
      g.fillStyle = rng() > 0.5 ? '#f7fbfd' : '#9aa8b3';
      g.fillRect((rng() * s) | 0, (rng() * s) | 0, 3, 2);
    }
  });

  const rock = makeTex(64, (g, s) => {
    const rng = makeRng(1945);
    fill(g, s, '#8a8178');
    specks(g, s, rng, 380, ['#b1a79c', '#6e675f', '#514c47', '#d9d3c8', '#7d868c', '#3e3a36'], 3);
    g.strokeStyle = '#3a3632';
    g.lineWidth = 1;
    for (let i = 0; i < 7; i++) {
      g.beginPath();
      g.moveTo((rng() * s) | 0, (rng() * s) | 0);
      g.lineTo((rng() * s) | 0, (rng() * s) | 0);
      g.stroke();
    }
  });

  const sandbag = makeTex(32, (g, s) => {
    const rng = makeRng(19);
    fill(g, s, '#8d7d58');
    for (let y = 0; y < s; y += 4) {
      g.fillStyle = y % 8 === 0 ? '#6f6244' : '#a08d62';
      g.fillRect(0, y, s, 1);
    }
    specks(g, s, rng, 80, ['#c4b48a', '#5c5138', '#4a4232'], 2);
    g.strokeStyle = '#3c3426';
    g.strokeRect(1, 1, s - 2, s - 2);
  });

  const concrete = makeTex(64, (g, s) => {
    const rng = makeRng(77);
    fill(g, s, '#8d9194');
    specks(g, s, rng, 340, ['#b7bbbe', '#6a6e72', '#4e5358', '#d5d8da', '#7a756c', '#3c4044'], 2);
    g.fillStyle = '#5c6064';
    for (let i = 0; i < 8; i++) {
      const x = (rng() * s) | 0;
      const y = (rng() * s) | 0;
      g.fillRect(x, y, (rng() * 10) | 0, 1);
      g.fillRect(x, y, 1, (rng() * 8) | 0);
    }
    g.fillStyle = '#e7eef2';
    for (let i = 0; i < 18; i++) g.fillRect((rng() * s) | 0, 1 + ((rng() * 4) | 0), 2, 1);
  });

  const wood = makeTex(32, (g, s) => {
    const rng = makeRng(12);
    fill(g, s, '#7a4e2a');
    for (let x = 0; x < s; x++) {
      const stripe = x % 5 === 0;
      g.fillStyle = stripe ? '#4e3018' : (x % 3 === 0 ? '#8d5a32' : '#6b4224');
      g.fillRect(x, 0, 1, s);
    }
    specks(g, s, rng, 40, ['#c4894e', '#3a2414'], 1);
  });

  const metal = makeTex(32, (g, s) => {
    const rng = makeRng(9);
    fill(g, s, '#3e444a');
    specks(g, s, rng, 160, ['#6a7278', '#2a2e32', '#1b1e22', '#8b949a', '#555c62'], 2);
    g.fillStyle = '#9aa3a8';
    for (let i = 0; i < 8; i++) g.fillRect((rng() * s) | 0, (rng() * s) | 0, 4, 1);
  });

  const olive = makeTex(32, (g, s) => {
    const rng = makeRng(33);
    fill(g, s, '#4c5838');
    for (let y = 0; y < s; y += 2) {
      g.fillStyle = y % 4 === 0 ? '#3c4630' : '#5a6844';
      g.fillRect(0, y, s, 1);
    }
    specks(g, s, rng, 70, ['#6d7c52', '#2e3624', '#8a8660'], 2);
  });

  const feld = makeTex(32, (g, s) => {
    const rng = makeRng(44);
    fill(g, s, '#596056');
    specks(g, s, rng, 140, ['#3e453c', '#6d7568', '#2c312b', '#8a9084'], 2);
  });

  const pine = makeTex(32, (g, s) => {
    const rng = makeRng(71);
    fill(g, s, '#1c3a28');
    specks(g, s, rng, 200, ['#102418', '#2d5438', '#163222', '#d5e0e4', '#8aa090'], 2);
  });

  const pineDark = makeTex(32, (g, s) => {
    const rng = makeRng(72);
    fill(g, s, '#14281c');
    specks(g, s, rng, 160, ['#0c1a12', '#234832', '#e4ecee'], 2);
  });

  const skin = makeTex(16, (g, s) => {
    const rng = makeRng(3);
    fill(g, s, '#c49a78');
    specks(g, s, rng, 30, ['#a67c5c', '#ddb898'], 1);
  });

  const leather = makeTex(16, (g, s) => {
    fill(g, s, '#3a2a22');
    specks(g, s, makeRng(4), 20, ['#5a4034', '#241812'], 1);
  });

  const brass = makeTex(16, (g, s) => {
    fill(g, s, '#b08a3e');
    specks(g, s, makeRng(5), 24, ['#e0c070', '#7a5e28', '#f0e2a8'], 1);
  });

  const med = makeTex(32, (g, s) => {
    fill(g, s, '#3e4a32');
    g.fillStyle = '#f2f2ea';
    g.fillRect(12, 4, 8, 24);
    g.fillRect(4, 12, 24, 8);
    g.fillStyle = '#9a3030';
    g.fillRect(14, 6, 4, 20);
    g.fillRect(6, 14, 20, 4);
  });

  const ammo = makeTex(32, (g, s) => {
    const rng = makeRng(8);
    fill(g, s, '#3c4030');
    g.fillStyle = '#c4a15a';
    g.fillRect(4, 6, 24, 4);
    g.fillRect(4, 14, 24, 3);
    g.fillRect(4, 21, 24, 4);
    specks(g, s, rng, 20, ['#6a6244'], 1);
    g.fillStyle = '#e8e2c8';
    g.fillRect(8, 7, 2, 2);
    g.fillRect(14, 7, 2, 2);
    g.fillRect(20, 7, 2, 2);
  });

  return { snow, rock, sandbag, concrete, wood, metal, olive, feld, pine, pineDark, skin, leather, brass, med, ammo };
}

function lambert(map, color = 0xffffff, side = THREE.FrontSide) {
  return new THREE.MeshLambertMaterial({ map, color, flatShading: true, side });
}

export function createMaterials(tex) {
  return {
    terrain: new THREE.MeshLambertMaterial({
      map: tex.snow,
      vertexColors: true,
      flatShading: true,
    }),
    sandbag: lambert(tex.sandbag),
    sandbagDark: lambert(tex.sandbag, 0xc8c0b0),
    concrete: lambert(tex.concrete, 0xffffff, THREE.DoubleSide),
    concreteDark: lambert(tex.concrete, 0x8a8e92, THREE.DoubleSide),
    rock: lambert(tex.rock),
    snow: lambert(tex.snow),
    wood: lambert(tex.wood),
    woodDark: lambert(tex.wood, 0xb09080),
    metal: lambert(tex.metal),
    metalDark: lambert(tex.metal, 0x8a9094),
    olive: lambert(tex.olive),
    oliveDark: lambert(tex.olive, 0x9aa090),
    feld: lambert(tex.feld),
    helmSteel: lambert(tex.metal, 0xb0b6b0),
    skin: lambert(tex.skin),
    leather: lambert(tex.leather),
    brass: lambert(tex.brass),
    pine: lambert(tex.pine),
    pineDark: lambert(tex.pineDark),
    pineSnow: lambert(tex.snow, 0xd5e0dc),
    glove: lambert(tex.olive, 0x8a9078),
    med: lambert(tex.med),
    ammo: lambert(tex.ammo),
    maw: new THREE.MeshBasicMaterial({ color: 0x101214, side: THREE.DoubleSide }),
  };
}
