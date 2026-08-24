import { createRequire } from "node:module";

import { normalizeDegrees, signedAngularDelta } from "../domain/math.js";
import type { RawPosition } from "../domain/types.js";

const require = createRequire(import.meta.url);
const Astronomy = require("astronomy-engine") as typeof import("astronomy-engine");

/**
 * Calculates the osculating ascending lunar node: the intersection of the
 * Moon's instantaneous geocentric orbital plane and the true ecliptic of date.
 */
export function trueNodeLongitude(date: Date): number {
  const moonStateEqj = Astronomy.GeoMoonState(date);
  const rotation = Astronomy.Rotation_EQJ_ECT(moonStateEqj.t);
  const moonStateEct = Astronomy.RotateState(rotation, moonStateEqj);

  // Orbital-plane normal h = r × v. The ascending-node direction is k × h,
  // where k is the north pole of the ecliptic: N = (-hy, hx, 0).
  const hx = moonStateEct.y * moonStateEct.vz - moonStateEct.z * moonStateEct.vy;
  const hy = moonStateEct.z * moonStateEct.vx - moonStateEct.x * moonStateEct.vz;
  return normalizeDegrees(Math.atan2(hx, -hy) * (180 / Math.PI));
}

export function trueNodePosition(date: Date): RawPosition {
  const halfDayMs = 12 * 60 * 60 * 1000;
  const before = trueNodeLongitude(new Date(date.getTime() - halfDayMs));
  const current = trueNodeLongitude(date);
  const after = trueNodeLongitude(new Date(date.getTime() + halfDayMs));
  const speed = signedAngularDelta(before, after);
  return {
    id: "true_node",
    longitude_deg: current,
    speed_deg_per_day: speed,
    retrograde: speed < -1e-7
  };
}

/**
 * Mean longitude of the Moon's ascending node, using the standard polynomial
 * in Julian centuries of TT from J2000. Unlike the osculating True Node, this
 * intentionally removes the short-period nutation of the lunar orbital plane.
 */
export function meanNodeLongitude(date: Date): number {
  const t = Astronomy.MakeTime(date).tt / 36525;
  return normalizeDegrees(
    125.0445479 -
      1934.1362891 * t +
      0.0020754 * t ** 2 +
      t ** 3 / 467441 -
      t ** 4 / 60616000
  );
}

export function meanNodePosition(date: Date): RawPosition {
  const halfDayMs = 12 * 60 * 60 * 1000;
  const before = meanNodeLongitude(new Date(date.getTime() - halfDayMs));
  const current = meanNodeLongitude(date);
  const after = meanNodeLongitude(new Date(date.getTime() + halfDayMs));
  const speed = signedAngularDelta(before, after);
  return {
    id: "mean_node",
    longitude_deg: current,
    speed_deg_per_day: speed,
    retrograde: speed < -1e-7
  };
}
