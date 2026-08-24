import { createRequire } from "node:module";
import { readFile } from "node:fs/promises";
import path from "node:path";

import {
  CHIRON_DATA_PROVENANCE,
  CHIRON_STATE_ANCHORS
} from "../data/chiron-jpl171.js";
import { angularSeparation, signForLongitude } from "../domain/math.js";
import { DEFAULT_SETTINGS } from "../domain/types.js";
import type { BodyId, RawPosition } from "../domain/types.js";
import { MoonboundProductionAdapter } from "../engines/production.js";
import { MEAN_NODE_MODEL } from "../engines/lunar-node.js";

const require = createRequire(import.meta.url);
const Astronomy = require("astronomy-engine") as typeof import("astronomy-engine");

const J2000_JD = 2451545.0;
const POSITION_THRESHOLD_DEG = 0.01;
const MINIMUM_FIXTURES = 30;
const SPECIAL_POINT_IDS = ["true_node", "mean_node", "chiron"] as const;
type SpecialPointId = (typeof SPECIAL_POINT_IDS)[number];

interface Ast29GoldenFixture {
  fixture_id: string;
  category: "inter-anchor" | "range-boundary";
  local_datetime: string;
  timezone: string;
  instant_utc: string;
  latitude: number;
  longitude: number;
  positions: RawPosition[];
  warnings: string[];
}

interface Ast29GoldenDataset {
  dataset_id: string;
  fixture_definition_sha256: string;
  reference: {
    id: string;
    version: string;
    binary_sha256: string;
    license: string;
    production_use: false;
  };
  conventions: Record<string, string>;
  fixtures: Ast29GoldenFixture[];
}

export interface SpecialPointRawCheck {
  body: SpecialPointId;
  selected_node_run: "true" | "mean";
  expected_longitude_deg: number;
  actual_longitude_deg: number | null;
  longitude_diff_deg: number | null;
  longitude_pass: boolean;
  expected_retrograde: boolean | null;
  actual_retrograde: boolean | null;
  retrograde_match: boolean;
  sign_match: boolean;
}

export interface SpecialPointFixtureResult {
  fixture_id: string;
  category: Ast29GoldenFixture["category"];
  local_datetime: string;
  timezone: string;
  instant_utc: string;
  latitude: number;
  longitude: number;
  observation_jd_tt: number;
  previous_anchor_jd_tdb: number;
  next_anchor_jd_tdb: number;
  nearest_anchor_jd_tdb: number;
  distance_to_nearest_anchor_days: number;
  exact_anchor_epoch: boolean;
  checks: SpecialPointRawCheck[];
}

export interface SpecialPointValidationReport {
  dataset_id: string;
  fixture_definition_sha256: string;
  reference: Ast29GoldenDataset["reference"];
  threshold_deg: number;
  minimum_fixtures: number;
  coverage: {
    fixtures: number;
    historical: number;
    current: number;
    future: number;
    unique_timezones: number;
    inter_anchor_fixtures: number;
    range_boundary_fixtures: number;
    exact_anchor_epochs: number;
    fixtures_at_least_365_days_from_nearest_anchor: number;
    inter_anchor_ratio: number;
    primarily_between_anchors_pass: boolean;
  };
  calculation_math: {
    ast9_exact_point_fixtures: 16;
    base_planets_per_fixture: 10;
    chiron_per_fixture: 1;
    selected_nodes_per_run: 1;
    bodies_per_selected_node_run: 12;
    checks_per_selected_node_run: 192;
    unique_bodies_across_true_and_mean_runs: 13;
    overlapping_checks_between_runs: 176;
    unique_checks_across_true_and_mean_runs: 208;
    explanation: string;
  };
  models: {
    mean_node: typeof MEAN_NODE_MODEL;
    chiron: typeof CHIRON_DATA_PROVENANCE;
  };
  bodies: Record<SpecialPointId, {
    checks: number;
    passed: number;
    max_longitude_diff_deg: number | null;
    sign_matches: number;
    retrograde_matches: number;
  }>;
  total_checks: number;
  total_passed: number;
  gate_pass: boolean;
  fixtures: SpecialPointFixtureResult[];
}

function nearestAndBracketAnchors(jd: number): {
  previous: number;
  next: number;
  nearest: number;
  distance: number;
} {
  const anchors = CHIRON_STATE_ANCHORS.map((anchor) => anchor.jd_tdb);
  let previous = anchors[0]!;
  let next = anchors.at(-1)!;
  for (const anchor of anchors) {
    if (anchor <= jd) {
      previous = anchor;
    }
    if (anchor >= jd) {
      next = anchor;
      break;
    }
  }
  const nearest = Math.abs(jd - previous) <= Math.abs(next - jd) ? previous : next;
  return { previous, next, nearest, distance: Math.abs(jd - nearest) };
}

function positionForBody(positions: RawPosition[], id: BodyId): RawPosition | undefined {
  return positions.find((position) => position.id === id);
}

function rawCheck(
  body: SpecialPointId,
  run: "true" | "mean",
  expectedPositions: RawPosition[],
  actualPositions: RawPosition[]
): SpecialPointRawCheck {
  const expected = positionForBody(expectedPositions, body);
  if (expected === undefined) {
    throw new Error(`AST-29 golden fixture omitted '${body}'.`);
  }
  const actual = positionForBody(actualPositions, body);
  const diff = actual === undefined
    ? null
    : angularSeparation(actual.longitude_deg, expected.longitude_deg);
  return {
    body,
    selected_node_run: run,
    expected_longitude_deg: expected.longitude_deg,
    actual_longitude_deg: actual?.longitude_deg ?? null,
    longitude_diff_deg: diff,
    longitude_pass: diff !== null && diff <= POSITION_THRESHOLD_DEG,
    expected_retrograde: expected.retrograde,
    actual_retrograde: actual?.retrograde ?? null,
    retrograde_match: actual !== undefined && actual.retrograde === expected.retrograde,
    sign_match:
      actual !== undefined &&
      signForLongitude(actual.longitude_deg) === signForLongitude(expected.longitude_deg)
  };
}

function maximum(values: Array<number | null>): number | null {
  const finite = values.filter((value): value is number => value !== null);
  return finite.length === 0 ? null : Math.max(...finite);
}

export async function loadAst29GoldenDataset(
  sourcePath = path.resolve("reference", "golden", "ast-29-swetest-v2.10.3final.json")
): Promise<Ast29GoldenDataset> {
  return JSON.parse(await readFile(sourcePath, "utf8")) as Ast29GoldenDataset;
}

export async function evaluateSpecialPointAccuracy(
  adapter = new MoonboundProductionAdapter(),
  dataset?: Ast29GoldenDataset
): Promise<SpecialPointValidationReport> {
  const golden = dataset ?? (await loadAst29GoldenDataset());
  const fixtures: SpecialPointFixtureResult[] = [];

  for (const fixture of golden.fixtures) {
    const [trueRun, meanRun] = await Promise.all([
      adapter.calculate({
        instant_utc: fixture.instant_utc,
        timezone: fixture.timezone,
        latitude: fixture.latitude,
        longitude: fixture.longitude,
        settings: { ...DEFAULT_SETTINGS, node_mode: "true" }
      }),
      adapter.calculate({
        instant_utc: fixture.instant_utc,
        timezone: fixture.timezone,
        latitude: fixture.latitude,
        longitude: fixture.longitude,
        settings: { ...DEFAULT_SETTINGS, node_mode: "mean" }
      })
    ]);
    const observationJdTt = J2000_JD + Astronomy.MakeTime(new Date(fixture.instant_utc)).tt;
    const anchors = nearestAndBracketAnchors(observationJdTt);
    fixtures.push({
      fixture_id: fixture.fixture_id,
      category: fixture.category,
      local_datetime: fixture.local_datetime,
      timezone: fixture.timezone,
      instant_utc: fixture.instant_utc,
      latitude: fixture.latitude,
      longitude: fixture.longitude,
      observation_jd_tt: observationJdTt,
      previous_anchor_jd_tdb: anchors.previous,
      next_anchor_jd_tdb: anchors.next,
      nearest_anchor_jd_tdb: anchors.nearest,
      distance_to_nearest_anchor_days: anchors.distance,
      exact_anchor_epoch: anchors.distance < 1e-6,
      checks: [
        rawCheck("true_node", "true", fixture.positions, trueRun.positions),
        rawCheck("mean_node", "mean", fixture.positions, meanRun.positions),
        rawCheck("chiron", "true", fixture.positions, trueRun.positions)
      ]
    });
  }

  const allChecks = fixtures.flatMap((fixture) => fixture.checks);
  const bodies = Object.fromEntries(
    SPECIAL_POINT_IDS.map((body) => {
      const checks = allChecks.filter((check) => check.body === body);
      return [body, {
        checks: checks.length,
        passed: checks.filter(
          (check) => check.longitude_pass && check.sign_match && check.retrograde_match
        ).length,
        max_longitude_diff_deg: maximum(checks.map((check) => check.longitude_diff_deg)),
        sign_matches: checks.filter((check) => check.sign_match).length,
        retrograde_matches: checks.filter((check) => check.retrograde_match).length
      }];
    })
  ) as SpecialPointValidationReport["bodies"];
  const interAnchorFixtures = fixtures.filter((fixture) => fixture.category === "inter-anchor").length;
  const exactAnchorEpochs = fixtures.filter((fixture) => fixture.exact_anchor_epoch).length;
  const primarilyBetweenAnchorsPass =
    interAnchorFixtures / fixtures.length >= 0.8 && exactAnchorEpochs === 0;
  const totalPassed = allChecks.filter(
    (check) => check.longitude_pass && check.sign_match && check.retrograde_match
  ).length;

  return {
    dataset_id: golden.dataset_id,
    fixture_definition_sha256: golden.fixture_definition_sha256,
    reference: golden.reference,
    threshold_deg: POSITION_THRESHOLD_DEG,
    minimum_fixtures: MINIMUM_FIXTURES,
    coverage: {
      fixtures: fixtures.length,
      historical: fixtures.filter((fixture) => new Date(fixture.instant_utc).getUTCFullYear() < 2000).length,
      current: fixtures.filter((fixture) => {
        const year = new Date(fixture.instant_utc).getUTCFullYear();
        return year >= 2000 && year <= 2026;
      }).length,
      future: fixtures.filter((fixture) => new Date(fixture.instant_utc).getUTCFullYear() > 2026).length,
      unique_timezones: new Set(fixtures.map((fixture) => fixture.timezone)).size,
      inter_anchor_fixtures: interAnchorFixtures,
      range_boundary_fixtures: fixtures.filter((fixture) => fixture.category === "range-boundary").length,
      exact_anchor_epochs: exactAnchorEpochs,
      fixtures_at_least_365_days_from_nearest_anchor: fixtures.filter(
        (fixture) => fixture.distance_to_nearest_anchor_days >= 365
      ).length,
      inter_anchor_ratio: interAnchorFixtures / fixtures.length,
      primarily_between_anchors_pass: primarilyBetweenAnchorsPass
    },
    calculation_math: {
      ast9_exact_point_fixtures: 16,
      base_planets_per_fixture: 10,
      chiron_per_fixture: 1,
      selected_nodes_per_run: 1,
      bodies_per_selected_node_run: 12,
      checks_per_selected_node_run: 192,
      unique_bodies_across_true_and_mean_runs: 13,
      overlapping_checks_between_runs: 176,
      unique_checks_across_true_and_mean_runs: 208,
      explanation: "Each production payload selects exactly one node mode: 10 planets + Chiron + True Node or Mean Node = 12 bodies, so 16 × 12 = 192 checks per run. Across both runs, the 176 planet+Chiron checks overlap; 192 + 192 - 176 = 208 unique body/fixture checks."
    },
    models: {
      mean_node: MEAN_NODE_MODEL,
      chiron: CHIRON_DATA_PROVENANCE
    },
    bodies,
    total_checks: allChecks.length,
    total_passed: totalPassed,
    gate_pass:
      fixtures.length >= MINIMUM_FIXTURES &&
      primarilyBetweenAnchorsPass &&
      allChecks.length === fixtures.length * SPECIAL_POINT_IDS.length &&
      totalPassed === allChecks.length,
    fixtures
  };
}
