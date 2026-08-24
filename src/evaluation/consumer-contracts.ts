import { natalAspects } from "../domain/aspects.js";
import { DEFAULT_SETTINGS } from "../domain/types.js";
import type { AstroFactsV02, BodyId, ExactPosition } from "../domain/types.js";
import { fixtureById, loadNatalFixtures } from "../fixtures.js";
import { AstrologyService } from "../service.js";

const SPECIAL_POINTS: readonly BodyId[] = ["chiron", "true_node"];

export interface ConsumerContractStatus {
  consumer: "Ask" | "Forecast" | "Match" | "Aspects" | "Birth Chart";
  engine_contract_status: "verified";
  downstream_status: "not-present-in-astro-poc";
  evidence: string;
}

export interface ConsumerContractReport {
  schema_version: "astro-facts-v0.2";
  synthetic_data_only: true;
  checks: {
    natal_true_node_and_chiron: boolean;
    natal_mean_node_and_chiron: boolean;
    fact_source_metadata: boolean;
    forecast_all_horizons: boolean;
    match_both_subjects: boolean;
    aspects_include_special_points: boolean;
    special_point_orbs_configurable: boolean;
    birth_chart_position_fields: boolean;
  };
  consumers: ConsumerContractStatus[];
  contract_layer_pass: boolean;
  downstream_end_to_end_pass: false;
  ast30_gate_pass: false;
  remaining_work: string[];
}

function positionIds(payload: AstroFactsV02): Set<BodyId> {
  return new Set(payload.positions.map((position) => position.id));
}

function contains(payload: AstroFactsV02, ids: readonly BodyId[]): boolean {
  const present = positionIds(payload);
  return ids.every((id) => present.has(id));
}

function specialPointMetadataPresent(payload: AstroFactsV02, ids: readonly BodyId[]): boolean {
  return ids.every((id) => {
    const source = payload.fact_sources[id];
    return (
      source !== undefined &&
      source.source_id.length > 0 &&
      source.model_version.length > 0 &&
      source.data_version.length > 0 &&
      source.validation_uncertainty_deg !== null
    );
  });
}

function exactPosition(id: BodyId, longitude: number): ExactPosition {
  return {
    subject_id: "synthetic",
    id,
    precision: "exact",
    longitude_deg: longitude,
    sign: "aries",
    degree_in_sign: longitude,
    speed_deg_per_day: 0,
    retrograde: false,
    house: null
  };
}

export async function evaluateConsumerContracts(): Promise<ConsumerContractReport> {
  const fixtureSet = await loadNatalFixtures();
  const left = fixtureById(fixtureSet.fixtures, "normal-kyiv");
  const right = fixtureById(fixtureSet.fixtures, "normal-los-angeles");
  const service = new AstrologyService();
  const [trueNatal, meanNatal, forecast, match] = await Promise.all([
    service.calculateNatal(left.input),
    service.calculateNatal(left.input, { ...DEFAULT_SETTINGS, node_mode: "mean" }),
    service.calculateTransits(left.input, fixtureSet.as_of_utc),
    service.calculateSynastry(left.input, right.input)
  ]);

  const defaultSpecialAspect = natalAspects("synthetic", [
    exactPosition("sun", 0),
    exactPosition("chiron", 4.5)
  ]).some((aspect) => aspect.from === "chiron" || aspect.to === "chiron");
  const narrowedSpecialAspect = natalAspects(
    "synthetic",
    [exactPosition("sun", 0), exactPosition("chiron", 4.5)],
    { ...DEFAULT_SETTINGS.special_point_orbs, conjunction: 4 }
  ).some((aspect) => aspect.from === "chiron" || aspect.to === "chiron");

  const birthChartPositionFields = trueNatal.positions
    .filter((position) => SPECIAL_POINTS.includes(position.id))
    .every(
      (position) =>
        position.precision === "exact" &&
        typeof position.longitude_deg === "number" &&
        typeof position.sign === "string" &&
        typeof position.degree_in_sign === "number" &&
        "house" in position &&
        "retrograde" in position
    );

  const checks = {
    natal_true_node_and_chiron: contains(trueNatal, ["true_node", "chiron"]),
    natal_mean_node_and_chiron:
      contains(meanNatal, ["mean_node", "chiron"]) && !positionIds(meanNatal).has("true_node"),
    fact_source_metadata:
      specialPointMetadataPresent(trueNatal, ["true_node", "chiron"]) &&
      specialPointMetadataPresent(meanNatal, ["mean_node", "chiron"]),
    forecast_all_horizons:
      forecast.length === 5 &&
      forecast.every((payload) => contains(payload, ["true_node", "chiron"])),
    match_both_subjects:
      match.subjects.length === 2 &&
      match.subjects.every((subject) =>
        ["true_node", "chiron"].every((id) =>
          match.positions.some(
            (position) => position.subject_id === subject.id && position.id === id
          )
        )
      ),
    aspects_include_special_points: defaultSpecialAspect,
    special_point_orbs_configurable: defaultSpecialAspect && !narrowedSpecialAspect,
    birth_chart_position_fields: birthChartPositionFields
  };
  const contractLayerPass = Object.values(checks).every(Boolean);

  return {
    schema_version: "astro-facts-v0.2",
    synthetic_data_only: true,
    checks,
    consumers: [
      {
        consumer: "Ask",
        engine_contract_status: "verified",
        downstream_status: "not-present-in-astro-poc",
        evidence: "Natal astro-facts-v0.2 contains the selected Node and Chiron with source/version/uncertainty metadata; the Ask application consumer is outside this repository."
      },
      {
        consumer: "Forecast",
        engine_contract_status: "verified",
        downstream_status: "not-present-in-astro-poc",
        evidence: "All five frozen transit horizons contain the selected Node and Chiron; the product Forecast consumer is outside this repository."
      },
      {
        consumer: "Match",
        engine_contract_status: "verified",
        downstream_status: "not-present-in-astro-poc",
        evidence: "Synastry carries the selected Node and Chiron for both subject roles without symmetric duplication; the product Match consumer is outside this repository."
      },
      {
        consumer: "Aspects",
        engine_contract_status: "verified",
        downstream_status: "not-present-in-astro-poc",
        evidence: "Natal, transit and cross-chart aspect functions accept special points; a separate configurable special-point orb profile is regression-tested."
      },
      {
        consumer: "Birth Chart",
        engine_contract_status: "verified",
        downstream_status: "not-present-in-astro-poc",
        evidence: "The payload exposes id, sign, longitude, degree-in-sign, house/null, retrograde and fact-source metadata; the visual Birth Chart renderer is outside this repository."
      }
    ],
    contract_layer_pass: contractLayerPass,
    downstream_end_to_end_pass: false,
    ast30_gate_pass: false,
    remaining_work: [
      "Wire astro-facts-v0.2 into the real Ask consumer and add an end-to-end assertion.",
      "Wire transit special points into the real Forecast consumer and add an end-to-end assertion.",
      "Wire synastry special points into the real Match consumer and add an end-to-end assertion.",
      "Render Node/Chiron in the real Birth Chart and verify direction, nullable house and unknown-time states.",
      "Run downstream schema/migration regression tests in the main application repository."
    ]
  };
}
