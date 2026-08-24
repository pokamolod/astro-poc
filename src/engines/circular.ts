import { createRequire } from "node:module";

import { normalizeDegrees, signedAngularDelta } from "../domain/math.js";
import { shiftInstant } from "../domain/time.js";
import type {
  Angles,
  AstroEngineAdapter,
  BodyId,
  EngineCapabilities,
  EngineRequest,
  FactSourceMetadata,
  HouseCusp,
  RawChart,
  RawPosition,
  StructuredWarning
} from "../domain/types.js";

const require = createRequire(import.meta.url);

interface CircularOriginInstance {
  utcTimeFormatted: string;
  latitude: number;
  longitude: number;
  localSiderealTime: number;
}

interface CircularConstructor {
  new (input: Record<string, unknown>): CircularOriginInstance;
}

interface CircularChartPosition {
  Ecliptic: { DecimalDegrees: number };
}

interface CircularBody {
  key: string;
  ChartPosition: CircularChartPosition;
  isRetrograde?: boolean;
}

interface CircularHouse {
  id: number;
  ChartPosition: {
    StartPosition: CircularChartPosition;
  };
}

interface CircularHoroscopeInstance {
  CelestialBodies: { all: CircularBody[] };
  CelestialPoints: { all: CircularBody[]; northnode?: CircularBody };
  Angles: { ascendant: CircularBody; midheaven: CircularBody };
  Houses: CircularHouse[];
}

interface CircularHoroscopeConstructor {
  new (input: Record<string, unknown>): CircularHoroscopeInstance;
}

const circular = require("circular-natal-horoscope-js") as {
  Origin: CircularConstructor;
  Horoscope: CircularHoroscopeConstructor;
};

const BODY_KEY_MAP: Readonly<Record<string, BodyId>> = {
  sun: "sun",
  moon: "moon",
  mercury: "mercury",
  venus: "venus",
  mars: "mars",
  jupiter: "jupiter",
  saturn: "saturn",
  uranus: "uranus",
  neptune: "neptune",
  pluto: "pluto",
  chiron: "chiron"
};

const CIRCULAR_FACT_SOURCE: FactSourceMetadata = {
  source_id: "circular-natal-horoscope-js",
  model_version: "1.1.0",
  data_version: "ephemeris-1.2.1/Moshier",
  validation_uncertainty_deg: null,
  rights_status: "permissive-software"
};

interface CircularSnapshot {
  positions: Map<BodyId, { longitude: number; retrograde: boolean | null }>;
  angles?: Angles;
  houses?: HouseCusp[];
  warnings: StructuredWarning[];
  errors: StructuredWarning[];
}

function validHouses(houses: HouseCusp[]): boolean {
  if (houses.length !== 12 || houses.some((house) => !Number.isFinite(house.cusp_deg))) {
    return false;
  }
  const unique = new Set(houses.map((house) => house.cusp_deg.toFixed(7)));
  return unique.size >= 10;
}

function snapshot(request: EngineRequest): CircularSnapshot {
  const warnings: StructuredWarning[] = [];
  const errors: StructuredWarning[] = [];
  const canonicalDate = new Date(request.instant_utc);

  // Circular's Origin always derives a timezone from coordinates and cannot
  // express the later occurrence of an overlapping wall-clock time. Build its
  // time primitives at a UTC bridge coordinate, verify the resulting instant,
  // then restore the requested coordinates and longitude-adjust sidereal time.
  // This keeps timezone resolution exclusively in the Temporal normalization
  // layer while still exercising Circular's ephemeris and house implementation.
  const origin = new circular.Origin({
    year: canonicalDate.getUTCFullYear(),
    month: canonicalDate.getUTCMonth(),
    date: canonicalDate.getUTCDate(),
    hour: canonicalDate.getUTCHours(),
    minute: canonicalDate.getUTCMinutes(),
    second: canonicalDate.getUTCSeconds(),
    latitude: 0,
    longitude: 0
  });

  const canonicalEpoch = new Date(request.instant_utc).getTime();
  const internalEpoch = new Date(origin.utcTimeFormatted).getTime();
  if (!Number.isFinite(internalEpoch) || Math.abs(internalEpoch - canonicalEpoch) > 1000) {
    errors.push({
      code: "CIRCULAR_TIMEZONE_MISMATCH",
      severity: "error",
      message: `Circular resolved ${origin.utcTimeFormatted}, expected ${request.instant_utc}.`,
      affected_paths: ["subject.utc_datetime"]
    });
    return { positions: new Map(), warnings, errors };
  }

  origin.latitude = request.latitude;
  origin.longitude = request.longitude;
  origin.localSiderealTime = normalizeDegrees(origin.localSiderealTime + request.longitude);

  const chart = new circular.Horoscope({
    origin,
    houseSystem: request.settings.house_system === "W" ? "whole-sign" : "placidus",
    zodiac: "tropical",
    aspectPoints: [],
    aspectWithPoints: [],
    aspectTypes: [],
    customOrbs: {},
    language: "en"
  });

  const positions = new Map<BodyId, { longitude: number; retrograde: boolean | null }>();
  for (const body of chart.CelestialBodies.all) {
    const id = BODY_KEY_MAP[body.key];
    if (id !== undefined) {
      positions.set(id, {
        longitude: normalizeDegrees(body.ChartPosition.Ecliptic.DecimalDegrees),
        retrograde: body.isRetrograde ?? null
      });
    }
  }

  const meanNode = chart.CelestialPoints.northnode ?? chart.CelestialPoints.all.find((point) => point.key === "northnode");
  if (meanNode !== undefined) {
    positions.set("mean_node", {
      longitude: normalizeDegrees(meanNode.ChartPosition.Ecliptic.DecimalDegrees),
      retrograde: null
    });
  }

  const angles: Angles = {
    asc: normalizeDegrees(chart.Angles.ascendant.ChartPosition.Ecliptic.DecimalDegrees),
    mc: normalizeDegrees(chart.Angles.midheaven.ChartPosition.Ecliptic.DecimalDegrees)
  };
  const houses = chart.Houses.map((house) => ({
    number: house.id,
    cusp_deg: normalizeDegrees(house.ChartPosition.StartPosition.Ecliptic.DecimalDegrees)
  })).sort((left, right) => left.number - right.number);

  if (request.settings.house_system === "P" && Math.abs(request.latitude) >= 66) {
    warnings.push({
      code: "HOUSE_SYSTEM_UNAVAILABLE",
      severity: "warning",
      message: "Placidus is conservatively disabled at |latitude| >= 66°; no alternative house system was applied.",
      affected_paths: ["houses", "positions.*.house"]
    });
    return { positions, angles, warnings, errors };
  }

  if (!validHouses(houses)) {
    warnings.push({
      code: "HOUSE_SYSTEM_UNAVAILABLE",
      severity: "warning",
      message: `${request.settings.house_system} houses are unavailable for this latitude/time; no fallback was applied.`,
      affected_paths: ["angles", "houses", "positions.*.house"]
    });
    return { positions, warnings, errors };
  }

  return { positions, angles, houses, warnings, errors };
}

export class CircularAdapter implements AstroEngineAdapter {
  readonly id = "circular-natal-horoscope-js";
  readonly version = "1.1.0";
  readonly ephemerisSource = "bundled ephemeris-1.2.1 / Moshier";
  readonly dataVersions = {
    circular_natal_horoscope_js: "1.1.0",
    ephemeris: "ephemeris-1.2.1/Moshier"
  } as const;
  readonly factSources = Object.fromEntries(
    [...new Set<BodyId>([...Object.values(BODY_KEY_MAP), "mean_node"])].map((id) => [
      id,
      CIRCULAR_FACT_SOURCE
    ])
  ) as Readonly<Partial<Record<BodyId, FactSourceMetadata>>>;
  readonly capabilities: EngineCapabilities = {
    positions: [
      "sun",
      "moon",
      "mercury",
      "venus",
      "mars",
      "jupiter",
      "saturn",
      "uranus",
      "neptune",
      "pluto",
      "chiron",
      "mean_node"
    ],
    angles: true,
    houses: ["P", "W"],
    true_node: false,
    mean_node: true,
    chiron: true
  };

  async calculate(request: EngineRequest): Promise<RawChart> {
    try {
      const current = snapshot(request);
      if (current.errors.length > 0) {
        return {
          status: "failed",
          positions: [],
          missing_facts: ["positions", "angles", "houses", "true_node"],
          warnings: current.warnings,
          errors: current.errors
        };
      }

      const before = snapshot({ ...request, instant_utc: shiftInstant(request.instant_utc, { hours: -12 }) });
      const after = snapshot({ ...request, instant_utc: shiftInstant(request.instant_utc, { hours: 12 }) });
      const positions: RawPosition[] = [];
      for (const [id, value] of current.positions) {
        const beforeValue = before.positions.get(id);
        const afterValue = after.positions.get(id);
        const speed =
          beforeValue === undefined || afterValue === undefined
            ? null
            : signedAngularDelta(beforeValue.longitude, afterValue.longitude);
        positions.push({
          id,
          longitude_deg: value.longitude,
          speed_deg_per_day: speed,
          retrograde: speed === null ? value.retrograde : speed < -1e-7
        });
      }
      positions.sort((left, right) => left.id.localeCompare(right.id));

      const missingFacts = ["true_node"];
      if (current.angles === undefined) {
        missingFacts.push("angles");
      }
      if (current.houses === undefined) {
        missingFacts.push("houses");
      }
      const status = missingFacts.length > 0 ? "partial" : "complete";
      const result: RawChart = {
        status,
        positions,
        missing_facts: missingFacts,
        warnings: [
          ...current.warnings,
          {
            code: "TRUE_NODE_UNSUPPORTED",
            severity: "warning",
            message: "CircularNatalHoroscopeJS provides Mean Node, not the required True Node.",
            affected_paths: ["positions.true_node"]
          }
        ],
        errors: []
      };
      if (current.angles !== undefined) {
        result.angles = current.angles;
      }
      if (current.houses !== undefined) {
        result.houses = current.houses;
      }
      return result;
    } catch (error) {
      return {
        status: "failed",
        positions: [],
        missing_facts: ["positions", "angles", "houses", "true_node"],
        warnings: [],
        errors: [
          {
            code: "CIRCULAR_ENGINE_ERROR",
            severity: "error",
            message: String(error),
            affected_paths: ["positions", "angles", "houses"]
          }
        ]
      };
    }
  }
}
