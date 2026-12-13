import { clamp, smoothstep } from './util.js';

/** Hand-authored ridge of Monte Castello. Units are meters. */
export const BUNKER = {
  x: 3.6,
  z: 63.5,
  halfW: 3.7,
  halfD: 3.05,
  wall: 0.52,
  wallH: 2.92,
};

export const SPAWN = { x: -2.7, z: 8.15 };

export const FLANK_MARKER = { x: -11.2, z: 51.5 };

function rawOnly(x, z) {
  const slope = smoothstep(-4, 74, z) * 15.2;
  const n =
    Math.sin(x * 0.105 + 0.7) * 0.72 +
    Math.sin(z * 0.068 + x * 0.02) * 0.48 +
    Math.sin(x * 0.31 + z * 0.18) * 0.24 +
    Math.sin(x * 0.62 - z * 0.41) * 0.1;
  let y = slope + n;
  const bank =
    smoothstep(7.5, 16, x) *
    smoothstep(12, 24, z) *
    (1 - smoothstep(58, 72, z));
  y += bank * (2.15 + Math.sin(z * 0.52) * 0.28);
  y += smoothstep(-16, -26, x) * 2.6;
  const flank =
    smoothstep(-5.5, -12, x) *
    (1 - smoothstep(-16, -20, x)) *
    smoothstep(30, 40, z) *
    (1 - smoothstep(56, 63, z));
  y -= flank * 0.65;
  return y;
}

const BUNKER_RAW = rawOnly(BUNKER.x, BUNKER.z);
const OUTPOST_RAW = rawOnly(-1.0, 26.2);

function trenchFactor(x, z) {
  let depth = 0;
  if (z < 6.4 && z > -6) {
    const across = 1 - smoothstep(0.85, 3.3, Math.abs(x + 1.5));
    const along = smoothstep(-6, -2.5, z) * (1 - smoothstep(4.0, 6.4, z));
    depth = Math.max(depth, across * along);
  }
  // Sap trench climbing the left side toward the outpost.
  if (z > 7.5 && z < 23) {
    const across = 1 - smoothstep(0.65, 1.85, Math.abs(x + 7.6));
    const along = smoothstep(7.5, 10, z) * (1 - smoothstep(19.5, 23, z));
    depth = Math.max(depth, across * along);
  }
  return depth;
}

function trailFactor(x, z) {
  if (z < 11 || z > 58) return 0;
  const cx = Math.sin(z * 0.14) * 1.45 - 0.2;
  return 1 - smoothstep(0.35, 2.35, Math.abs(x - cx));
}

function softFlatten(y, x, z, cx, cz, rx, rz, target) {
  const nx = (x - cx) / rx;
  const nz = (z - cz) / rz;
  const d = nx * nx + nz * nz;
  if (d >= 1) return y;
  const w = (1 - d) * (1 - d);
  return y * (1 - w) + target * w;
}

/** Height plus surface weights used by the terrain painter. */
export function sample(x, z) {
  const bank =
    smoothstep(7.5, 16, x) *
    smoothstep(12, 24, z) *
    (1 - smoothstep(58, 72, z));
  const left = smoothstep(-16, -26, x);
  let y = rawOnly(x, z) - trenchFactor(x, z) * 1.18;
  y = softFlatten(y, x, z, BUNKER.x, BUNKER.z, 7.4, 5.6, BUNKER_RAW);
  y = softFlatten(y, x, z, -1.0, 26.2, 8.2, 4.4, OUTPOST_RAW);

  const dxb = (x - BUNKER.x) / 7.4;
  const dzb = (z - BUNKER.z) / 5.6;
  const pad = dxb * dxb + dzb * dzb < 0.42 ? 1 : 0;
  const mud = pad ? 0 : trenchFactor(x, z);
  const trail = pad ? 0 : trailFactor(x, z) * (1 - mud);
  const rock = clamp(bank * 1.15 + left * 0.55, 0, 1);
  return { y, rock, mud, trail, pad };
}

export function groundHeight(x, z) {
  return sample(x, z).y;
}

export function reachedFlank(x, z) {
  if (x < -6.2 && z > 48.5 && z < 58) return true;
  const dx = x - BUNKER.x;
  const dz = z - BUNKER.z;
  if (z > BUNKER.z - 1.2 && dx * dx + dz * dz < 100) return true;
  if (z > BUNKER.z + 1.2 && Math.abs(dx) < 11) return true;
  return false;
}

export function bunkerPadY() {
  return groundHeight(BUNKER.x, BUNKER.z);
}
