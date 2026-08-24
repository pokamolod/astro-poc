import { readFile } from "node:fs/promises";
import path from "node:path";

import { natalAspects } from "../domain/aspects.js";
import { angularSeparation, assignHouse, degreeInSign, signForLongitude } from "../domain/math.js";
import { DEFAULT_SETTINGS } from "../domain/types.js";
import type {
  Angles,
  AstroEngineAdapter,
  BodyId,
  CalculationSettings,
  ExactPosition,
  HouseCusp,
  RawPosition
} from "../domain/types.js";

export const POSITION_THRESHOLD_DEG = 0.01;
export const ANGLE_HOUSE_THRESHOLD_DEG = 0.05;

const REQUIRED_BASE_BODIES: readonly BodyId[] = [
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
  "chiron"
];

export interface GoldenFixture {
  fixture_id: string;
  instant_utc: string;
  latitude: number;
  longitude: number;
  positions: RawPosition[];
  angles?: Angles;
  houses?: HouseCusp[];
  warnings: string[];
}

export interface GoldenDataset {
  reference: {
    id: string;
    version: string;
    binary_sha256: string;
    license: string;
    production_use: false;
  };
  conventions: Record<string, string>;
  fixtures: GoldenFixture[];
}

export interface PositionAccuracyCheck {
  body: BodyId;
  required: boolean;
  available: boolean;
  longitude_diff_deg: number | null;
  longitude_pass: boolean;
  sign_match: boolean;
  retrograde_match: boolean;
}

export interface FixtureAccuracy {
  fixture_id: string;
  engine_status: string;
  position_checks: PositionAccuracyCheck[];
  max_available_position_diff_deg: number | null;
  angles_expected: boolean;
  angles_available: boolean;
  houses_expected: boolean;
  houses_available: boolean;
  asc_diff_deg: number | null;
  mc_diff_deg: number | null;
  cusp_diffs_deg: number[];
  house_assignment_match: boolean;
  aspect_classification_match: boolean;
  high_latitude_no_fallback: boolean;
  warnings: string[];
  errors: string[];
}

export interface AccuracySummary {
  fixtures: number;
  required_position_checks: number;
  required_position_available: number;
  available_position_checks: number;
  available_position_passed: number;
  max_position_diff_deg: number | null;
  signs_match: boolean;
  retrograde_match: boolean;
  aspect_classification_match: boolean;
  angle_house_claimed: boolean;
  angle_house_accuracy_pass: boolean | null;
  angle_coverage_pass: boolean | null;
  house_coverage_pass: boolean | null;
  house_assignment_match: boolean | null;
  high_latitude_no_fallback: boolean;
  available_accuracy_gate_pass: boolean;
  required_coverage_gate_pass: boolean;
}

export interface AdapterAccuracyReport {
  adapter: {
    id: string;
    version: string;
    ephemeris_source: string;
    data_versions: Readonly<Record<string, string>>;
    capabilities: AstroEngineAdapter["capabilities"];
  };
  settings: CalculationSettings;
  reference: GoldenDataset["reference"];
  thresholds: {
    positions_deg: number;
    angles_and_cusps_deg: number;
    classifications: "100%";
  };
  summary: AccuracySummary;
  fixtures: FixtureAccuracy[];
}

export async function loadGoldenDataset(
  goldenPath = path.resolve("reference", "golden", "swetest-v2.10.3final.json")
): Promise<GoldenDataset> {
  return JSON.parse(await readFile(goldenPath, "utf8")) as GoldenDataset;
}

function exactPositions(subjectId: string, positions: RawPosition[], houses?: HouseCusp[]): ExactPosition[] {
  return positions
    .map((position) => ({
      subject_id: subjectId,
      id: position.id,
      precision: "exact" as const,
      longitude_deg: position.longitude_deg,
      sign: signForLongitude(position.longitude_deg),
      degree_in_sign: degreeInSign(position.longitude_deg),
      speed_deg_per_day: position.speed_deg_per_day,
      retrograde: position.retrograde,
      house: assignHouse(position.longitude_deg, houses)
    }))
    .sort((left, right) => left.id.localeCompare(right.id));
}

function aspectKeys(
  subjectId: string,
  positions: RawPosition[],
  settings: CalculationSettings,
  houses?: HouseCusp[]
): string[] {
  return natalAspects(
    subjectId,
    exactPositions(subjectId, positions, houses),
    settings.special_point_orbs
  ).map(
    (aspect) => `${aspect.from}:${aspect.to}:${aspect.type}`
  );
}

function compareHouses(actual: HouseCusp[] | undefined, expected: HouseCusp[] | undefined): number[] {
  if (actual === undefined || expected === undefined || actual.length !== 12 || expected.length !== 12) {
    return [];
  }
  const actualByNumber = new Map(actual.map((house) => [house.number, house.cusp_deg]));
  return expected.map((house) => angularSeparation(actualByNumber.get(house.number) ?? Number.NaN, house.cusp_deg));
}

function maxOrNull(values: number[]): number | null {
  const finite = values.filter(Number.isFinite);
  return finite.length === 0 ? null : Math.max(...finite);
}

export async function evaluateAdapterAccuracy(
  adapter: AstroEngineAdapter,
  golden?: GoldenDataset,
  settings: CalculationSettings = DEFAULT_SETTINGS
): Promise<AdapterAccuracyReport> {
  const dataset = golden ?? (await loadGoldenDataset());
  const requiredBodies: readonly BodyId[] = [
    ...REQUIRED_BASE_BODIES,
    settings.node_mode === "true" ? "true_node" : "mean_node"
  ];
  const fixtures: FixtureAccuracy[] = [];

  for (const expected of dataset.fixtures) {
    const actual = await adapter.calculate({
      instant_utc: expected.instant_utc,
      timezone: "UTC",
      latitude: expected.latitude,
      longitude: expected.longitude,
      settings
    });
    const actualByBody = new Map(actual.positions.map((position) => [position.id, position]));
    const expectedByBody = new Map(expected.positions.map((position) => [position.id, position]));
    const positionChecks: PositionAccuracyCheck[] = requiredBodies.map((body) => {
      const actualPosition = actualByBody.get(body);
      const expectedPosition = expectedByBody.get(body);
      const available = actualPosition !== undefined && expectedPosition !== undefined;
      const diff = available
        ? angularSeparation(actualPosition.longitude_deg, expectedPosition.longitude_deg)
        : null;
      return {
        body,
        required: true,
        available,
        longitude_diff_deg: diff,
        longitude_pass: diff !== null && diff <= POSITION_THRESHOLD_DEG,
        sign_match:
          available &&
          signForLongitude(actualPosition.longitude_deg) === signForLongitude(expectedPosition.longitude_deg),
        retrograde_match:
          available && actualPosition.retrograde === expectedPosition.retrograde
      };
    });

    const commonBodies = new Set(actual.positions.map((position) => position.id));
    const commonActual = actual.positions.filter((position) => expectedByBody.has(position.id));
    const commonExpected = expected.positions.filter((position) => commonBodies.has(position.id));
    const extraChecks: PositionAccuracyCheck[] = commonActual
      .filter((position) => !requiredBodies.includes(position.id))
      .map((actualPosition) => {
        const expectedPosition = expectedByBody.get(actualPosition.id);
        const diff =
          expectedPosition === undefined
            ? null
            : angularSeparation(actualPosition.longitude_deg, expectedPosition.longitude_deg);
        return {
          body: actualPosition.id,
          required: false,
          available: expectedPosition !== undefined,
          longitude_diff_deg: diff,
          longitude_pass: diff !== null && diff <= POSITION_THRESHOLD_DEG,
          sign_match:
            expectedPosition !== undefined &&
            signForLongitude(actualPosition.longitude_deg) === signForLongitude(expectedPosition.longitude_deg),
          retrograde_match:
            expectedPosition !== undefined && actualPosition.retrograde === expectedPosition.retrograde
        };
      });
    positionChecks.push(...extraChecks);

    const cuspDiffs = compareHouses(actual.houses, expected.houses);
    const actualAngles = actual.angles;
    const expectedAngles = expected.angles;
    const ascDiff =
      actualAngles === undefined || expectedAngles === undefined
        ? null
        : angularSeparation(actualAngles.asc, expectedAngles.asc);
    const mcDiff =
      actualAngles === undefined || expectedAngles === undefined
        ? null
        : angularSeparation(actualAngles.mc, expectedAngles.mc);

    const houseAssignmentsMatch =
      actual.houses === undefined || expected.houses === undefined
        ? actual.houses === undefined && expected.houses === undefined
        : commonActual.every((position) => {
            const expectedPosition = expectedByBody.get(position.id);
            return (
              expectedPosition !== undefined &&
              assignHouse(position.longitude_deg, actual.houses) ===
                assignHouse(expectedPosition.longitude_deg, expected.houses)
            );
          });
    const expectedAspectKeys = aspectKeys(
      expected.fixture_id,
      commonExpected,
      settings,
      expected.houses
    );
    const actualAspectKeys = aspectKeys(
      expected.fixture_id,
      commonActual,
      settings,
      actual.houses
    );

    fixtures.push({
      fixture_id: expected.fixture_id,
      engine_status: actual.status,
      position_checks: positionChecks,
      max_available_position_diff_deg: maxOrNull(
        positionChecks.flatMap((check) => (check.longitude_diff_deg === null ? [] : [check.longitude_diff_deg]))
      ),
      angles_expected: expected.angles !== undefined,
      angles_available: actual.angles !== undefined,
      houses_expected: expected.houses !== undefined,
      houses_available: actual.houses !== undefined,
      asc_diff_deg: ascDiff,
      mc_diff_deg: mcDiff,
      cusp_diffs_deg: cuspDiffs,
      house_assignment_match: houseAssignmentsMatch,
      aspect_classification_match:
        JSON.stringify(actualAspectKeys) === JSON.stringify(expectedAspectKeys),
      high_latitude_no_fallback:
        expected.houses !== undefined ||
        (actual.houses === undefined &&
          (!adapter.capabilities.houses.includes(settings.house_system) ||
            actual.warnings.some((warning) => warning.code === "HOUSE_SYSTEM_UNAVAILABLE"))),
      warnings: actual.warnings.map((warning) => warning.code),
      errors: actual.errors.map((error) => error.code)
    });
  }

  const allChecks = fixtures.flatMap((fixture) => fixture.position_checks);
  const availableChecks = allChecks.filter((check) => check.available);
  const requiredChecks = allChecks.filter((check) => check.required);
  const anglesClaimed = adapter.capabilities.angles;
  const housesClaimed = adapter.capabilities.houses.includes(settings.house_system);
  const angleHouseClaimed = anglesClaimed || housesClaimed;
  const angleHousePass =
    !angleHouseClaimed
      ? null
      : fixtures.every(
          (fixture) =>
            (!anglesClaimed ||
              !fixture.angles_available ||
              (fixture.angles_expected &&
                fixture.asc_diff_deg !== null &&
                fixture.asc_diff_deg <= ANGLE_HOUSE_THRESHOLD_DEG &&
                fixture.mc_diff_deg !== null &&
                fixture.mc_diff_deg <= ANGLE_HOUSE_THRESHOLD_DEG)) &&
            (!housesClaimed ||
              !fixture.houses_available ||
              (fixture.houses_expected &&
                fixture.cusp_diffs_deg.length === 12 &&
                fixture.cusp_diffs_deg.every((diff) => diff <= ANGLE_HOUSE_THRESHOLD_DEG)))
        );
  const angleCoveragePass =
    !anglesClaimed
      ? null
      : fixtures.every((fixture) => !fixture.angles_expected || fixture.angles_available);
  const houseCoveragePass =
    !housesClaimed
      ? null
      : fixtures.every((fixture) => !fixture.houses_expected || fixture.houses_available);
  const houseAssignmentPass =
    !housesClaimed ? null : fixtures.every((fixture) => fixture.house_assignment_match);
  const signsMatch = availableChecks.every((check) => check.sign_match);
  const retrogradeMatch = availableChecks.every((check) => check.retrograde_match);
  const aspectsMatch = fixtures.every((fixture) => fixture.aspect_classification_match);
  const highLatitudeNoFallback = fixtures.every((fixture) => fixture.high_latitude_no_fallback);
  const availablePositionPass = availableChecks.every((check) => check.longitude_pass);

  return {
    adapter: {
      id: adapter.id,
      version: adapter.version,
      ephemeris_source: adapter.ephemerisSource,
      data_versions: adapter.dataVersions,
      capabilities: adapter.capabilities
    },
    settings,
    reference: dataset.reference,
    thresholds: {
      positions_deg: POSITION_THRESHOLD_DEG,
      angles_and_cusps_deg: ANGLE_HOUSE_THRESHOLD_DEG,
      classifications: "100%"
    },
    summary: {
      fixtures: fixtures.length,
      required_position_checks: requiredChecks.length,
      required_position_available: requiredChecks.filter((check) => check.available).length,
      available_position_checks: availableChecks.length,
      available_position_passed: availableChecks.filter((check) => check.longitude_pass).length,
      max_position_diff_deg: maxOrNull(
        availableChecks.flatMap((check) => (check.longitude_diff_deg === null ? [] : [check.longitude_diff_deg]))
      ),
      signs_match: signsMatch,
      retrograde_match: retrogradeMatch,
      aspect_classification_match: aspectsMatch,
      angle_house_claimed: angleHouseClaimed,
      angle_house_accuracy_pass: angleHousePass,
      angle_coverage_pass: angleCoveragePass,
      house_coverage_pass: houseCoveragePass,
      house_assignment_match: houseAssignmentPass,
      high_latitude_no_fallback: highLatitudeNoFallback,
      available_accuracy_gate_pass:
        availablePositionPass &&
        signsMatch &&
        retrogradeMatch &&
        aspectsMatch &&
        highLatitudeNoFallback &&
        (angleHousePass ?? true) &&
        (houseAssignmentPass ?? true),
      required_coverage_gate_pass: requiredChecks.every((check) => check.available)
    },
    fixtures
  };
}
