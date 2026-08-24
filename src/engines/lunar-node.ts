import { createRequire } from "node:module";

import { normalizeDegrees, signedAngularDelta } from "../domain/math.js";
import type { RawPosition } from "../domain/types.js";

const require = createRequire(import.meta.url);
const Astronomy = require("astronomy-engine") as typeof import("astronomy-engine");

/**
 * Published source for the Mean Node model. The equation is transcribed from
 * IERS Conventions (2010), chapter 5, equation 5.43 (the IAU fundamental
 * argument Ω). This implementation was written from that publication; no
 * Swiss Ephemeris source code or generated output is used at runtime.
 */
export const MEAN_NODE_MODEL = {
  id: "iers-conventions-2010-omega",
  version: "IERS-2010-eq-5.43",
  timescale: "TT Julian centuries from J2000.0",
  source: "https://iers-conventions.obspm.fr/content/chapter5/icc5.pdf",
  source_equation: "5.43",
  implementation_origin: "independent-equation-transcription-no-swiss-code"
} as const;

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
 * Mean longitude of the Moon's ascending node. IERS equation 5.43 expresses
 * Ω in arcseconds as a polynomial in Julian centuries from J2000. TT is used
 * in practice as allowed by section 5.7.2 of the same convention. Unlike the
 * osculating True Node, this intentionally removes short-period oscillations.
 */
export function meanNodeLongitude(date: Date): number {
  const t = Astronomy.MakeTime(date).tt / 36525;
  return normalizeDegrees(
    125.04455501 +
      (-6962890.5431 * t +
        7.4722 * t ** 2 +
        0.007702 * t ** 3 -
        0.00005939 * t ** 4) /
        3600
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
