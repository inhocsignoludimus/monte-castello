import { groundHeight } from './terrain.js';

export function rayAABB(ox, oy, oz, dx, dy, dz, box, maxT) {
  let tmin = 0;
  let tmax = maxT;
  const o = [ox, oy, oz];
  const d = [dx, dy, dz];
  const mn = [box.min.x, box.min.y, box.min.z];
  const mx = [box.max.x, box.max.y, box.max.z];
  for (let i = 0; i < 3; i++) {
    if (Math.abs(d[i]) < 1e-8) {
      if (o[i] < mn[i] || o[i] > mx[i]) return null;
      continue;
    }
    let t1 = (mn[i] - o[i]) / d[i];
    let t2 = (mx[i] - o[i]) / d[i];
    if (t1 > t2) {
      const s = t1;
      t1 = t2;
      t2 = s;
    }
    if (t1 > tmin) tmin = t1;
    if (t2 < tmax) tmax = t2;
    if (tmin > tmax) return null;
  }
  if (tmax < 0) return null;
  const t = tmin >= 0 ? tmin : tmax;
  if (t < 0 || t > maxT) return null;
  return t;
}

/** Vertical capsule standing on x/z, from feetY to headY, with the given radius. */
export function rayCapsule(ox, oy, oz, dx, dy, dz, cx, cz, y0, y1, radius) {
  const fx = ox - cx;
  const fz = oz - cz;
  const a = dx * dx + dz * dz;
  if (a < 1e-8) return null;
  const b = 2 * (fx * dx + fz * dz);
  const c = fx * fx + fz * fz - radius * radius;
  const disc = b * b - 4 * a * c;
  if (disc < 0) return null;
  const s = Math.sqrt(disc);
  const t1 = (-b - s) / (2 * a);
  const t2 = (-b + s) / (2 * a);
  const t = t1 > 0.04 ? t1 : t2 > 0.04 ? t2 : null;
  if (t === null) return null;
  const y = oy + dy * t;
  if (y < y0 - 0.05 || y > y1 + 0.08) return null;
  return t;
}

export function rayTerrain(origin, dir, maxT) {
  let t = 0.15;
  const y0 = origin.y + dir.y * t;
  const g0 = groundHeight(origin.x + dir.x * t, origin.z + dir.z * t);
  if (y0 <= g0) return t;
  let prevInside = false;
  while (t < maxT) {
    const step = t < 10 ? 0.4 : 1.05;
    const nt = Math.min(maxT, t + step);
    const x = origin.x + dir.x * nt;
    const y = origin.y + dir.y * nt;
    const z = origin.z + dir.z * nt;
    const g = groundHeight(x, z);
    if (y <= g) {
      let lo = t;
      let hi = nt;
      for (let i = 0; i < 7; i++) {
        const mid = (lo + hi) * 0.5;
        const my = origin.y + dir.y * mid;
        const mg = groundHeight(origin.x + dir.x * mid, origin.z + dir.z * mid);
        if (my <= mg) hi = mid;
        else lo = mid;
      }
      return hi;
    }
    prevInside = y > g;
    t = nt;
    if (!prevInside) break;
  }
  return null;
}

export function lineBlocked(from, to, colliders) {
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  const dz = to.z - from.z;
  const dist = Math.hypot(dx, dy, dz);
  if (dist < 0.08) return false;
  const dir = { x: dx / dist, y: dy / dist, z: dz / dist };
  const terr = rayTerrain(from, dir, dist);
  if (terr !== null && terr < dist - 0.3) return true;
  for (let i = 0; i < colliders.length; i++) {
    const b = colliders[i];
    if (!b.blocksShots) continue;
    const t = rayAABB(from.x, from.y, from.z, dir.x, dir.y, dir.z, b, dist);
    if (t !== null && t < dist - 0.28) return true;
  }
  return false;
}

/**
 * Closest hit among actors, shot-blocking boxes, and the snow.
 * ignoreTeam skips friendlies so the player and the squad don't shoot each other.
 */
export function traceShot(origin, dir, range, actors, colliders, ignoreTeam) {
  let bestT = range;
  let actor = null;
  for (let i = 0; i < actors.length; i++) {
    const a = actors[i];
    if (!a.alive || a.team === ignoreTeam) continue;
    const t = rayCapsule(
      origin.x, origin.y, origin.z,
      dir.x, dir.y, dir.z,
      a.x, a.z, a.feetY, a.headY, a.radius,
    );
    if (t !== null && t < bestT) {
      bestT = t;
      actor = a;
    }
  }
  for (let i = 0; i < colliders.length; i++) {
    const b = colliders[i];
    if (!b.blocksShots) continue;
    const t = rayAABB(origin.x, origin.y, origin.z, dir.x, dir.y, dir.z, b, bestT);
    if (t !== null && t < bestT) {
      bestT = t;
      actor = null;
    }
  }
  const terr = rayTerrain(origin, dir, bestT);
  if (terr !== null && terr < bestT) {
    bestT = terr;
    actor = null;
  }
  return {
    t: bestT,
    actor,
    point: {
      x: origin.x + dir.x * bestT,
      y: origin.y + dir.y * bestT,
      z: origin.z + dir.z * bestT,
    },
  };
}

export function moveCircle(x, z, dx, dz, radius, feetY, headY, colliders) {
  let nx = x + dx;
  let nz = z;
  resolve(nx, z, dx, 0);
  function blocked(px, pz, box) {
    if (!box.blocksMove) return false;
    if (box.max.y < feetY + 0.28) return false;
    if (box.min.y > headY - 0.05) return false;
    return px + radius > box.min.x && px - radius < box.max.x
      && pz + radius > box.min.z && pz - radius < box.max.z;
  }
  function resolve(px, pz, ax, az) {
    for (let i = 0; i < colliders.length; i++) {
      const b = colliders[i];
      if (!blocked(px, pz, b)) continue;
      if (ax > 0) px = b.min.x - radius;
      else if (ax < 0) px = b.max.x + radius;
      if (az > 0) pz = b.min.z - radius;
      else if (az < 0) pz = b.max.z + radius;
    }
    return [px, pz];
  }
  [nx, nz] = resolve(nx, z, dx, 0);
  nz = z + dz;
  [nx, nz] = resolve(nx, nz, 0, dz);
  return { x: nx, z: nz };
}

export function pointInBox(p, box) {
  return p.x >= box.min.x && p.x <= box.max.x
    && p.y >= box.min.y && p.y <= box.max.y
    && p.z >= box.min.z && p.z <= box.max.z;
}
