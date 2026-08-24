import { createRequire } from "node:module";

import { CHIRON_STATE_ANCHORS, type ChironStateAnchor } from "../data/chiron-jpl171.js";
import { normalizeDegrees, signedAngularDelta } from "../domain/math.js";
import type { RawPosition } from "../domain/types.js";

const require = createRequire(import.meta.url);
const Astronomy = require("astronomy-engine") as typeof import("astronomy-engine");

const J2000_JD = 2451545.0;
const MAX_INTEGRATION_STEP_DAYS = 5;

export class ChironEphemerisRangeError extends RangeError {
  readonly code = "CHIRON_EPHEMERIS_RANGE_UNAVAILABLE";

  constructor(jd: number) {
    const first = CHIRON_STATE_ANCHORS[0]!.jd_tdb;
    const last = CHIRON_STATE_ANCHORS.at(-1)!.jd_tdb;
    super(`Chiron JD ${jd.toFixed(6)} is outside the pinned JPL data range ${first}..${last}.`);
    this.name = "ChironEphemerisRangeError";
  }
}

function nearestAnchor(jd: number): ChironStateAnchor {
  const first = CHIRON_STATE_ANCHORS[0]!;
  const last = CHIRON_STATE_ANCHORS.at(-1)!;
  if (jd < first.jd_tdb || jd > last.jd_tdb) {
    throw new ChironEphemerisRangeError(jd);
  }

  let nearest = first;
  let nearestDistance = Math.abs(jd - first.jd_tdb);
  for (const candidate of CHIRON_STATE_ANCHORS.slice(1)) {
    const distance = Math.abs(jd - candidate.jd_tdb);
    if (distance < nearestDistance) {
      nearest = candidate;
      nearestDistance = distance;
    }
  }
  return nearest;
}

function createSimulator(anchor: ChironStateAnchor): import("astronomy-engine").GravitySimulator {
  // Horizons anchors use TDB and Astronomy Engine propagates in TT. Their
  // periodic difference is below 2 ms, far beneath the 0.01° acceptance gate.
  const time = Astronomy.AstroTime.FromTerrestrialTime(anchor.jd_tdb - J2000_JD);
  const state = new Astronomy.StateVector(
    anchor.x,
    anchor.y,
    anchor.z,
    anchor.vx,
    anchor.vy,
    anchor.vz,
    time
  );
  return new Astronomy.GravitySimulator(Astronomy.Body.Sun, time, [state]);
}

function updateInSteps(
  simulator: import("astronomy-engine").GravitySimulator,
  target: import("astronomy-engine").AstroTime
): import("astronomy-engine").StateVector {
  while (Math.abs(target.tt - simulator.Time.tt) > MAX_INTEGRATION_STEP_DAYS) {
    const direction = Math.sign(target.tt - simulator.Time.tt);
    const next = Astronomy.AstroTime.FromTerrestrialTime(
      simulator.Time.tt + direction * MAX_INTEGRATION_STEP_DAYS
    );
    simulator.Update(next);
  }
  return simulator.Update(target)[0]!;
}

export function chironLongitude(date: Date): number {
  const observationTime = Astronomy.MakeTime(date);
  const observationJd = J2000_JD + observationTime.tt;
  const simulator = createSimulator(nearestAnchor(observationJd));

  const apparent = Astronomy.CorrectLightTravel((emissionTime) => {
    const chiron = updateInSteps(simulator, emissionTime);
    const earth = simulator.SolarSystemBodyState(Astronomy.Body.Earth);
    // Backdating Earth with the target approximates annual aberration in the
    // same way Astronomy Engine's GeoVector(..., true) production path does.
    return new Astronomy.Vector(
      chiron.x - earth.x,
      chiron.y - earth.y,
      chiron.z - earth.z,
      emissionTime
    );
  }, observationTime);

  // CorrectLightTravel returns the emission time. Ecliptic-of-date must use
  // the observation time, matching GeoVector and the Swiss golden convention.
  const observationVector = new Astronomy.Vector(
    apparent.x,
    apparent.y,
    apparent.z,
    observationTime
  );
  return normalizeDegrees(Astronomy.Ecliptic(observationVector).elon);
}

export function chironPosition(date: Date): RawPosition {
  const halfDayMs = 12 * 60 * 60 * 1000;
  const before = chironLongitude(new Date(date.getTime() - halfDayMs));
  const current = chironLongitude(date);
  const after = chironLongitude(new Date(date.getTime() + halfDayMs));
  const speed = signedAngularDelta(before, after);
  return {
    id: "chiron",
    longitude_deg: current,
    speed_deg_per_day: speed,
    retrograde: speed < -1e-7
  };
}
