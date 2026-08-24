import { createRequire } from "node:module";

import { normalizeDegrees, signedAngularDelta } from "../domain/math.js";
import type {
  AstroEngineAdapter,
  BodyId,
  EngineCapabilities,
  EngineRequest,
  FactSourceMetadata,
  RawChart,
  RawPosition,
  StructuredWarning
} from "../domain/types.js";

const require = createRequire(import.meta.url);
const Astronomy = require("astronomy-engine") as typeof import("astronomy-engine");

const BODY_MAP: ReadonlyArray<[BodyId, import("astronomy-engine").Body]> = [
  ["sun", Astronomy.Body.Sun],
  ["moon", Astronomy.Body.Moon],
  ["mercury", Astronomy.Body.Mercury],
  ["venus", Astronomy.Body.Venus],
  ["mars", Astronomy.Body.Mars],
  ["jupiter", Astronomy.Body.Jupiter],
  ["saturn", Astronomy.Body.Saturn],
  ["uranus", Astronomy.Body.Uranus],
  ["neptune", Astronomy.Body.Neptune],
  ["pluto", Astronomy.Body.Pluto]
];

const ASTRONOMY_FACT_SOURCE: FactSourceMetadata = {
  source_id: "astronomy-engine",
  model_version: "2.1.19",
  data_version: "VSOP/ELP bundled with astronomy-engine@2.1.19",
  validation_uncertainty_deg: 0.005,
  rights_status: "permissive-software"
};

function longitudeAt(body: import("astronomy-engine").Body, date: Date): number {
  const vector = Astronomy.GeoVector(body, date, true);
  return normalizeDegrees(Astronomy.Ecliptic(vector).elon);
}
function position(bodyId: BodyId, body: import("astronomy-engine").Body, date: Date): RawPosition {
  const halfDay = 12 * 60 * 60 * 1000;
  const before = longitudeAt(body, new Date(date.getTime() - halfDay));
  const current = longitudeAt(body, date);
  const after = longitudeAt(body, new Date(date.getTime() + halfDay));
  const speed = signedAngularDelta(before, after);
  return {
    id: bodyId,
    longitude_deg: current,
    speed_deg_per_day: speed,
    retrograde: speed < -1e-7
  };
}

export class AstronomyAdapter implements AstroEngineAdapter {
  readonly id = "astronomy-engine";
  readonly version = "2.1.19";
  readonly ephemerisSource = "Astronomy Engine VSOP/ELP model";
  readonly dataVersions = {
    astronomy_engine: "2.1.19",
    planetary_model: "VSOP/ELP bundled with astronomy-engine@2.1.19"
  } as const;
  readonly factSources = Object.fromEntries(
    BODY_MAP.map(([id]) => [id, ASTRONOMY_FACT_SOURCE])
  ) as Readonly<Partial<Record<BodyId, FactSourceMetadata>>>;
  readonly capabilities: EngineCapabilities = {
    positions: BODY_MAP.map(([id]) => id),
    angles: false,
    houses: [],
    true_node: false,
    mean_node: false,
    chiron: false
  };

  async calculate(request: EngineRequest): Promise<RawChart> {
    const warnings: StructuredWarning[] = [
      {
        code: "ASTRONOMY_ENGINE_POSITION_ONLY",
        severity: "info",
        message: "Astronomy Engine validates planetary positions but does not provide astrology houses or nodes.",
        affected_paths: ["angles", "houses", "positions.true_node", "positions.mean_node", "positions.chiron"]
      }
    ];

    try {
      const date = new Date(request.instant_utc);
      if (Number.isNaN(date.getTime())) {
        throw new Error(`Invalid UTC instant '${request.instant_utc}'.`);
      }
      const positions = BODY_MAP.map(([id, body]) => position(id, body, date));
      return {
        status: "partial",
        positions,
        missing_facts: ["angles", "houses", "true_node", "mean_node", "chiron"],
        warnings,
        errors: []
      };
    } catch (error) {
      return {
        status: "failed",
        positions: [],
        missing_facts: ["positions", "angles", "houses", "true_node", "mean_node", "chiron"],
        warnings,
        errors: [
          {
            code: "ASTRONOMY_ENGINE_ERROR",
            severity: "error",
            message: String(error),
            affected_paths: ["positions"]
          }
        ]
      };
    }
  }
}
