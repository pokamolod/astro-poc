import type {
  AstroEngineAdapter,
  EngineCapabilities,
  EngineRequest,
  RawChart,
  StructuredWarning
} from "../domain/types.js";
import { wholeSignHouses } from "../domain/math.js";
import { AstronomyAdapter } from "./astronomy.js";
import { CircularAdapter } from "./circular.js";

function warning(
  code: string,
  message: string,
  affectedPaths: string[],
  severity: StructuredWarning["severity"] = "warning"
): StructuredWarning {
  return { code, severity, message, affected_paths: affectedPaths };
}

/**
 * Evaluated Conditional-Go path. Swiss reference data is never read here:
 * Astronomy Engine owns the ten validated planetary positions; Circular is
 * limited to its validated ASC/MC and optional Mean Node capabilities.
 */
export class MoonboundProductionAdapter implements AstroEngineAdapter {
  readonly id = "moonbound-conditional-v0.1";
  readonly version = "0.1.0";
  readonly ephemerisSource =
    "Astronomy Engine 2.1.19 (planets) + CircularNatalHoroscopeJS 1.1.0 (ASC/MC, Mean Node)";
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
      "mean_node"
    ],
    angles: true,
    houses: ["W"],
    true_node: false,
    mean_node: true,
    chiron: false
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
        missing_facts: ["positions", "angles", "houses", "chiron", "true_node"],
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

    const positions = [...astronomy.positions];
    const missingFacts = ["chiron"];
    const warnings: StructuredWarning[] = [
      warning(
        "PRODUCTION_PATH_CONDITIONAL",
        "Astronomy Engine owns planets; Circular is restricted to validated ASC/MC and optional Mean Node.",
        ["engine"],
        "info"
      ),
      warning(
        "CHIRON_DISABLED_ACCURACY_GAP",
        "Circular Chiron exceeded the 0.01° gate; Chiron is omitted and no Swiss value is used in production.",
        ["positions.chiron"]
      )
    ];

    if (request.settings.node_mode === "mean") {
      const meanNode = circular.positions.find((position) => position.id === "mean_node");
      if (meanNode === undefined) {
        missingFacts.push("mean_node");
        warnings.push(
          warning("MEAN_NODE_UNAVAILABLE", "Circular did not return Mean Node.", ["positions.mean_node"])
        );
      } else {
        positions.push(meanNode);
      }
    } else {
      missingFacts.push("true_node");
      warnings.push(
        warning(
          "TRUE_NODE_UNSUPPORTED",
          "No accuracy-validated permissive True Node implementation is available.",
          ["positions.true_node"]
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
          "Whole Sign was explicitly selected but a validated ASC is unavailable; houses are omitted.",
          ["houses", "positions.*.house"]
        )
      );
    }

    const result: RawChart = {
      status: "partial",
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
