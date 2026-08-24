import type {
  AstroEngineAdapter,
  BodyId,
  EngineCapabilities,
  EngineRequest,
  FactSourceMetadata,
  RawChart,
  StructuredWarning
} from "../domain/types.js";
import { CHIRON_DATA_PROVENANCE } from "../data/chiron-jpl171.js";
import { wholeSignHouses } from "../domain/math.js";
import { AstronomyAdapter } from "./astronomy.js";
import { ChironEphemerisRangeError, chironPosition } from "./chiron.js";
import { CircularAdapter } from "./circular.js";
import { MEAN_NODE_MODEL, meanNodePosition, trueNodePosition } from "./lunar-node.js";

function warning(
  code: string,
  message: string,
  affectedPaths: string[],
  severity: StructuredWarning["severity"] = "warning"
): StructuredWarning {
  return { code, severity, message, affected_paths: affectedPaths };
}

const PLANET_IDS: readonly BodyId[] = [
  "sun",
  "moon",
  "mercury",
  "venus",
  "mars",
  "jupiter",
  "saturn",
  "uranus",
  "neptune",
  "pluto"
];

const PLANET_SOURCE: FactSourceMetadata = {
  source_id: "astronomy-engine",
  model_version: "2.1.19",
  data_version: "VSOP/ELP bundled with astronomy-engine@2.1.19",
  validation_uncertainty_deg: 0.005,
  rights_status: "permissive-software"
};

const PRODUCTION_FACT_SOURCES = {
  ...Object.fromEntries(PLANET_IDS.map((id) => [id, PLANET_SOURCE])),
  true_node: {
    source_id: "moonbound-osculating-true-node",
    model_version: "0.1.0/astronomy-engine@2.1.19",
    data_version: "instantaneous GeoMoonState/EQJ-to-ECT",
    validation_uncertainty_deg: 0.005,
    rights_status: "permissive-software"
  },
  mean_node: {
    source_id: MEAN_NODE_MODEL.id,
    model_version: MEAN_NODE_MODEL.version,
    data_version: `IERS Conventions 2010 equation ${MEAN_NODE_MODEL.source_equation}`,
    validation_uncertainty_deg: 0.005,
    rights_status: "independent-equation-implementation"
  },
  chiron: {
    source_id: "moonbound-jpl-seeded-chiron",
    model_version: "0.1.0/astronomy-engine@2.1.19",
    data_version: `${CHIRON_DATA_PROVENANCE.target_solution}/${CHIRON_DATA_PROVENANCE.planetary_ephemeris}/${CHIRON_DATA_PROVENANCE.small_perturbers}/${CHIRON_DATA_PROVENANCE.canonical_anchors_sha256}`,
    validation_uncertainty_deg: 0.001,
    rights_status: "external-data-legal-review-required"
  }
} as const satisfies Readonly<Partial<Record<BodyId, FactSourceMetadata>>>;

/**
 * Evaluated Conditional-Go path. Swiss reference data is never read here:
 * Astronomy Engine owns the ten validated planetary positions. Moonbound adds
 * independently validated lunar nodes and a pinned offline JPL Chiron model;
 * Circular is restricted to its validated ASC/MC capability.
 */
export class MoonboundProductionAdapter implements AstroEngineAdapter {
  readonly id = "moonbound-conditional-v0.2";
  readonly version = "0.2.0";
  readonly ephemerisSource =
    "Astronomy Engine 2.1.19 (planets, lunar state, gravity) + pinned NASA/JPL Horizons JPL#171 Chiron anchors + CircularNatalHoroscopeJS 1.1.0 (ASC/MC only)";
  readonly dataVersions = {
    astronomy_engine: "2.1.19",
    true_node_model: "moonbound-osculating-node-v0.1/astronomy-engine@2.1.19",
    mean_node_model: MEAN_NODE_MODEL.version,
    chiron_orbit: `${CHIRON_DATA_PROVENANCE.target_solution}/${CHIRON_DATA_PROVENANCE.planetary_ephemeris}/${CHIRON_DATA_PROVENANCE.small_perturbers}`,
    chiron_anchors_sha256: CHIRON_DATA_PROVENANCE.canonical_anchors_sha256,
    circular_angles: "circular-natal-horoscope-js@1.1.0"
  } as const;
  readonly factSources = PRODUCTION_FACT_SOURCES;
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
      "true_node",
      "mean_node"
    ],
    angles: true,
    houses: ["W"],
    true_node: true,
    mean_node: true,
    chiron: true
  };

  readonly #astronomy = new AstronomyAdapter();
  readonly #circular = new CircularAdapter();

  async calculate(request: EngineRequest): Promise<RawChart> {
    const [astronomy, circular] = await Promise.all([
      this.#astronomy.calculate(request),
      this.#circular.calculate(request)
    ]);
    if (astronomy.status === "failed") {
      return {
        status: "failed",
        positions: [],
        missing_facts: ["positions", "angles", "houses", "chiron", request.settings.node_mode === "true" ? "true_node" : "mean_node"],
        warnings: [
          warning(
            "PRODUCTION_PATH_CONDITIONAL",
            "The evaluated production path is limited to validated permissive capabilities.",
            ["engine"],
            "info"
          )
        ],
        errors: astronomy.errors
      };
    }

    const date = new Date(request.instant_utc);
    const positions = [
      ...astronomy.positions,
      request.settings.node_mode === "true" ? trueNodePosition(date) : meanNodePosition(date)
    ];
    const missingFacts: string[] = [];
    const warnings: StructuredWarning[] = [
      warning(
        "PRODUCTION_PATH_CONDITIONAL",
        "Astronomy Engine owns planets and lunar state; Moonbound owns node classification and offline JPL-seeded Chiron propagation; Circular is restricted to validated ASC/MC.",
        ["engine"],
        "info"
      )
    ];

    try {
      positions.push(chironPosition(date));
    } catch (error) {
      missingFacts.push("chiron");
      warnings.push(
        warning(
          error instanceof ChironEphemerisRangeError
            ? error.code
            : "CHIRON_CALCULATION_ERROR",
          error instanceof Error ? error.message : String(error),
          ["positions.chiron"]
        )
      );
    }

    const anglesValidatedForLatitude = Math.abs(request.latitude) < 66;
    if (circular.angles === undefined || !anglesValidatedForLatitude) {
      missingFacts.push("angles");
      warnings.push(
        warning(
          "ANGLES_DISABLED_ACCURACY_GAP",
          anglesValidatedForLatitude
            ? "Circular did not return validated ASC/MC."
            : "Circular ASC failed the polar accuracy fixture; ASC/MC are omitted at |latitude| >= 66°.",
          ["angles"]
        )
      );
    }

    const validatedAngles =
      circular.angles !== undefined && anglesValidatedForLatitude ? circular.angles : undefined;
    const wholeSign =
      request.settings.house_system === "W" && validatedAngles !== undefined
        ? wholeSignHouses(validatedAngles.asc)
        : undefined;
    if (request.settings.house_system === "P") {
      missingFacts.push("houses");
      warnings.push(
        warning(
          "HOUSES_DISABLED_ACCURACY_GAP",
          "Circular Placidus cusps exceeded the 0.05° gate; houses are omitted and no fallback is applied.",
          ["houses", "positions.*.house"]
        )
      );
    } else if (wholeSign === undefined) {
      missingFacts.push("houses");
      warnings.push(
        warning(
          "WHOLE_SIGN_UNAVAILABLE",
          "Whole Sign is requested but a validated ASC is unavailable; houses are omitted and no alternative system is applied.",
          ["houses", "positions.*.house"]
        )
      );
    }

    const result: RawChart = {
      status: missingFacts.length > 0 ? "partial" : "complete",
      positions: positions.sort((left, right) => left.id.localeCompare(right.id)),
      missing_facts: [...new Set(missingFacts)].sort(),
      warnings,
      errors: []
    };
    if (validatedAngles !== undefined) {
      result.angles = validatedAngles;
    }
    if (wholeSign !== undefined) {
      result.houses = wholeSign;
    }
    return result;
  }
}
