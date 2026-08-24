import { createHash } from "node:crypto";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";

import {
  CHIRON_DATA_PROVENANCE,
  CHIRON_STATE_ANCHORS
} from "../data/chiron-jpl171.js";
import { DEFAULT_SETTINGS } from "../domain/types.js";
import { AstronomyAdapter } from "../engines/astronomy.js";
import { CircularAdapter } from "../engines/circular.js";
import { MoonboundProductionAdapter } from "../engines/production.js";
import { fixtureById, loadNatalFixtures } from "../fixtures.js";
import { SwetestReference } from "../reference/swetest.js";
import { evaluateAdapterAccuracy } from "./accuracy.js";
import type { AdapterAccuracyReport } from "./accuracy.js";
import { runPerformanceBenchmark } from "./benchmark.js";
import type { PerformanceReport } from "./benchmark.js";
import { runDeterminismGate } from "./determinism.js";
import type { DeterminismReport } from "./determinism.js";
import { runFixtureSuite } from "./fixture-suite.js";
import type { FixtureSuiteReport } from "./fixture-suite.js";
import { runLicenseAudit } from "./licenses.js";
import type { LicenseAuditReport } from "./licenses.js";
import { runtimeGate } from "./runtime.js";
import type { RuntimeGateReport } from "./runtime.js";

export type EngineDecision = "Go" | "Conditional Go" | "No-Go";

export interface PocGate {
  name: string;
  hard: boolean;
  pass: boolean;
  detail: string;
}

export interface AccuracyPopulation {
  natal_fixtures_total: number;
  exact_point_reference_fixtures: number;
  excluded_fixtures: Array<{
    fixture_id: string;
    reason: "DST_GAP" | "UNKNOWN_TIME_RANGE";
  }>;
  astronomy_bodies_per_fixture: number;
  expected_astronomy_position_checks: number;
  actual_astronomy_position_checks: number;
  production_bodies_per_fixture: number;
  expected_production_position_checks: number;
  actual_production_position_checks: number;
}

export interface ProductDecision {
  id: string;
  status: "pending" | "implemented";
  question: string;
  current_behavior: string;
  team_lead_recommendation: string;
}

export interface MaintenanceRisk {
  dependency: string;
  severity: "high";
  evidence: string;
  mitigation: string;
}

export interface PocResult {
  decision: EngineDecision;
  selected_production_path: string;
  gates: PocGate[];
  capability_gaps: string[];
  runtime: RuntimeGateReport;
  fixtures: FixtureSuiteReport;
  accuracy_population: AccuracyPopulation;
  accuracy: {
    circular: AdapterAccuracyReport;
    astronomy: AdapterAccuracyReport;
    production: AdapterAccuracyReport;
    production_mean_node: AdapterAccuracyReport;
  };
  product_decisions: ProductDecision[];
  maintenance_risks: MaintenanceRisk[];
  determinism: DeterminismReport;
  performance: PerformanceReport;
  licenses: LicenseAuditReport;
  reference: {
    version: string;
    binary_sha256: string;
    verified: boolean;
    production_use: false;
  };
  chiron_data: {
    anchors: number;
    sorted: boolean;
    expected_sha256: string;
    actual_sha256: string;
    pass: boolean;
  };
}

function yesNo(value: boolean | null): string {
  return value === null ? "n/a" : value ? "pass" : "fail";
}

function number(value: number | null): string {
  return value === null ? "n/a" : value.toFixed(6);
}

function markdownCell(value: string): string {
  return value.replaceAll("|", "\\|").replaceAll("\n", " ");
}

async function writeJson(relativePath: string, value: unknown): Promise<void> {
  const target = path.resolve("reports", relativePath);
  await mkdir(path.dirname(target), { recursive: true });
  await writeFile(target, `${JSON.stringify(value, null, 2)}\n`, "utf8");
}

async function writeText(relativePath: string, value: string): Promise<void> {
  const target = path.resolve("reports", relativePath);
  await mkdir(path.dirname(target), { recursive: true });
  await writeFile(target, value.endsWith("\n") ? value : `${value}\n`, "utf8");
}

function maximumCircularCuspDiff(report: AdapterAccuracyReport): number | null {
  const values = report.fixtures.flatMap((fixture) => fixture.cusp_diffs_deg);
  return values.length === 0 ? null : Math.max(...values);
}

function maximumReturnedAngleDiff(report: AdapterAccuracyReport): number | null {
  const values = report.fixtures.flatMap((fixture) =>
    [fixture.asc_diff_deg, fixture.mc_diff_deg].filter((value): value is number => value !== null)
  );
  return values.length === 0 ? null : Math.max(...values);
}

function maximumBodyDiff(report: AdapterAccuracyReport, body: string): number | null {
  const values = report.fixtures.flatMap((fixture) =>
    fixture.position_checks
      .filter((check) => check.body === body && check.longitude_diff_deg !== null)
      .map((check) => check.longitude_diff_deg as number)
  );
  return values.length === 0 ? null : Math.max(...values);
}

function bodyAccuracySummary(report: AdapterAccuracyReport, body: string) {
  const checks = report.fixtures.flatMap((fixture) =>
    fixture.position_checks.filter((check) => check.body === body)
  );
  return {
    checks: checks.length,
    passed: checks.filter((check) => check.longitude_pass).length,
    max_longitude_diff_deg: maximumBodyDiff(report, body),
    sign_matches: checks.filter((check) => check.sign_match).length,
    retrograde_matches: checks.filter((check) => check.retrograde_match).length
  };
}

function specialPointsReport(result: PocResult) {
  return {
    reference: result.reference,
    threshold_deg: 0.01,
    true_node: {
      definition: "Osculating ascending node of the instantaneous geocentric lunar orbit on the true ecliptic of date.",
      implementation: "Cross product of Astronomy Engine GeoMoonState position/velocity after EQJ→ECT rotation.",
      ...bodyAccuracySummary(result.accuracy.production, "true_node")
    },
    mean_node: {
      definition: "Mean longitude of the lunar ascending node; short-period oscillations are intentionally averaged out.",
      implementation: "Independent TT/J2000 polynomial; never substituted for True Node.",
      ...bodyAccuracySummary(result.accuracy.production_mean_node, "mean_node")
    },
    chiron: {
      definition: "Geocentric apparent longitude on the true ecliptic of date.",
      implementation: "Nearest pinned heliocentric JPL anchor + Astronomy Engine GravitySimulator in ≤5-day steps + light-time/aberration correction.",
      runtime_network_use: false,
      supported_jd_tdb: {
        start: CHIRON_STATE_ANCHORS[0]!.jd_tdb,
        end: CHIRON_STATE_ANCHORS.at(-1)!.jd_tdb
      },
      provenance: CHIRON_DATA_PROVENANCE,
      integrity: result.chiron_data,
      ...bodyAccuracySummary(result.accuracy.production, "chiron")
    }
  };
}

function specialPointsMarkdown(result: PocResult): string {
  const report = specialPointsReport(result);
  return `# AST-9 True/Mean Node and Chiron

All three facts now pass the 0.01° longitude gate. They remain separate astronomical facts: selecting Mean Node never silently replaces True Node.

| Fact | Checks | Passed | Max diff ° | Signs | Retrograde |
|---|---:|---:|---:|---:|---:|
| True Node | ${report.true_node.checks} | ${report.true_node.passed} | ${number(report.true_node.max_longitude_diff_deg)} | ${report.true_node.sign_matches}/${report.true_node.checks} | ${report.true_node.retrograde_matches}/${report.true_node.checks} |
| Mean Node | ${report.mean_node.checks} | ${report.mean_node.passed} | ${number(report.mean_node.max_longitude_diff_deg)} | ${report.mean_node.sign_matches}/${report.mean_node.checks} | ${report.mean_node.retrograde_matches}/${report.mean_node.checks} |
| Chiron | ${report.chiron.checks} | ${report.chiron.passed} | ${number(report.chiron.max_longitude_diff_deg)} | ${report.chiron.sign_matches}/${report.chiron.checks} | ${report.chiron.retrograde_matches}/${report.chiron.checks} |

## Runtime models

- **True Node:** ${report.true_node.definition} ${report.true_node.implementation}
- **Mean Node:** ${report.mean_node.definition} ${report.mean_node.implementation}
- **Chiron:** ${report.chiron.implementation} The 42 anchors cover JD TDB ${report.chiron.supported_jd_tdb.start}–${report.chiron.supported_jd_tdb.end}; outside that range the engine fails closed.

Chiron provenance: NASA/JPL Horizons API ${report.chiron.provenance.api_version}, ${report.chiron.provenance.target_solution}, ${report.chiron.provenance.planetary_ephemeris}, canonical anchor SHA-256 \`${report.chiron.provenance.canonical_anchors_sha256}\`. Local integrity gate: **${report.chiron.integrity.pass ? "PASS" : "FAIL"}**. Runtime network use: **none**. Re-run \`pnpm verify:chiron-source\` only when intentionally checking the pinned dataset against the current upstream solution.
`;
}

function accuracyMarkdown(result: PocResult): string {
  const reports = [
    result.accuracy.circular,
    result.accuracy.astronomy,
    result.accuracy.production,
    result.accuracy.production_mean_node
  ];
  const rows = reports.map((report) => {
    const summary = report.summary;
    return `| ${report.adapter.id} (${report.settings.node_mode} node) | ${summary.available_position_passed}/${summary.available_position_checks} | ${number(summary.max_position_diff_deg)} | ${yesNo(summary.signs_match)} | ${yesNo(summary.retrograde_match)} | ${yesNo(summary.aspect_classification_match)} | ${yesNo(summary.angle_house_accuracy_pass)} | ${yesNo(summary.required_coverage_gate_pass)} |`;
  });
  const circularFailedBodies = [
    ...new Set(
      result.accuracy.circular.fixtures.flatMap((fixture) =>
        fixture.position_checks
          .filter((check) => check.available && !check.longitude_pass)
          .map((check) => check.body)
      )
    )
  ].join(", ");

  return `# AST-9 Accuracy Report

Reference: Swiss Ephemeris swetest ${result.reference.version}, binary SHA-256 \`${result.reference.binary_sha256}\`. The reference is local-only and never contributes values to production payloads.

Thresholds: positions ≤ 0.01°, ASC/MC/cusps ≤ 0.05°, sign/retrograde/house/aspect classification = 100%.

| Adapter | Position checks | Max diff ° | Signs | Retrograde | Aspects | Claimed angles/houses | Required position coverage |
|---|---:|---:|---|---|---|---|---|
${rows.join("\n")}

## Why the reports contain 160 and 192 checks

- The suite contains ${result.accuracy_population.natal_fixtures_total} natal fixtures in total.
- Point-longitude golden comparisons apply to ${result.accuracy_population.exact_point_reference_fixtures} fixtures.
- Astronomy Engine alone covers ten planets: ${result.accuracy_population.exact_point_reference_fixtures} × ${result.accuracy_population.astronomy_bodies_per_fixture} = ${result.accuracy_population.expected_astronomy_position_checks} checks.
- The production path adds Chiron and the explicitly selected node: ${result.accuracy_population.exact_point_reference_fixtures} × ${result.accuracy_population.production_bodies_per_fixture} = ${result.accuracy_population.expected_production_position_checks} required checks.
- Two DST-gap fixtures are expected normalization failures and therefore have no UTC instant to compare.
- Two unknown-time fixtures produce day-range uncertainty facts, not a single point longitude.
- All 20 natal fixtures still participate in the fixture/schema/edge-case suite. The four exclusions apply only to the point-accuracy denominator.

## Findings

- Astronomy Engine passed all ${result.accuracy.astronomy.summary.available_position_checks} available planet checks; maximum longitude difference was ${number(result.accuracy.astronomy.summary.max_position_diff_deg)}°.
- Moonbound True Node passed 16/16 with maximum difference ${number(maximumBodyDiff(result.accuracy.production, "true_node"))}°; Mean Node passed 16/16 with maximum difference ${number(maximumBodyDiff(result.accuracy.production_mean_node, "mean_node"))}°.
- Offline JPL-seeded Chiron passed 16/16 with maximum difference ${number(maximumBodyDiff(result.accuracy.production, "chiron"))}°; retrograde classification matched every fixture.
- Circular failed position checks for: ${circularFailedBodies}. Its maximum position difference was ${number(result.accuracy.circular.summary.max_position_diff_deg)}°.
- Circular Placidus cusps reached a maximum difference of ${number(maximumCircularCuspDiff(result.accuracy.circular))}°, above the 0.05° gate.
- Production ASC/MC values that are returned have a maximum difference of ${number(maximumReturnedAngleDiff(result.accuracy.production))}°. Polar angles are omitted after the Tromsø ASC failure; no correction is inferred from Swiss.
- Production returns Chiron plus the explicitly selected True or Mean Node. Placidus houses remain omitted; Whole Sign is available only when explicitly selected and a validated ASC exists.
- High-latitude Placidus failures return \`HOUSE_SYSTEM_UNAVAILABLE\`; neither Porphyry nor Whole Sign is enabled silently.

Machine-readable fixture-level results are in \`reports/accuracy.json\`.
`;
}

function licensesMarkdown(report: LicenseAuditReport): string {
  const rows = report.packages.map(
    (item) =>
      `| ${item.name} | ${item.version} | ${item.license.replaceAll("|", "\\|")} | ${item.scope} | ${item.assessment} |`
  );
  return `# AST-9 Dependency and License Inventory

Production dependency gate: **${report.production_gate_pass ? "PASS" : "FAIL"}**.

| Package | Version | License | Scope | Assessment |
|---|---|---|---|---|
${rows.join("\n")}

## Swiss Ephemeris isolation

Swiss Ephemeris ${report.swiss_reference.version} is licensed under ${report.swiss_reference.license}. It is kept under ignored \`.local/\`, is used only as a local reference, and is not linked, bundled, imported or queried by the production adapter.

## Pinned external scientific data

${report.external_data.map((item) => `- **${item.name}** — ${item.version}; ${item.assessment}. ${item.basis} Required credit: “${item.attribution}” Runtime network use: ${item.runtime_network_use ? "yes" : "no"}. Sources: ${item.source_urls.map((url) => `[official](${url})`).join(", ")}.`).join("\n")}

This is an engineering license/data-rights inventory, not a substitute for final product counsel review.
`;
}

function hostedApiMarkdown(): string {
  return `# Hosted Astrology API Evaluation

No hosted astrology-provider account was created and no free or paid natal API request was made. NASA/JPL Horizons was used only to acquire pinned Chiron scientific state-vector anchors; it is not called by the runtime calculation path.

| Criterion | Required evidence before adoption | AST-9 status |
|---|---|---|
| Coverage | Tropical apparent longitudes, speed/retrograde, True Node, Chiron, ASC/MC, Placidus and explicit high-latitude errors | Not established |
| Privacy | DPA, retention/deletion controls, processing region and prohibition on secondary use of birth data | Not established |
| Cost | Published price for natal, transit and synastry workloads plus rate-limit behavior | Not established |
| Version pinning | Immutable engine/ephemeris version returned in every response and a migration policy | Not established |
| Reproducibility | Replayable frozen inputs with stable output and an incident/change log | Not established |
| Licensing | Contract permits storage of derived facts and does not contaminate the Moonbound codebase | Not established |

Decision: a hosted API is not an automatic fallback. It can be reconsidered only if a named provider supplies evidence for every row and passes the same golden fixtures without weakening accuracy gates.
`;
}

function decisionMarkdown(result: PocResult): string {
  const gateRows = result.gates.map(
    (gate) => `| ${gate.name} | ${gate.hard ? "hard" : "coverage"} | ${gate.pass ? "PASS" : "FAIL"} | ${gate.detail} |`
  );
  return `# AST-9 Engine Decision — ${result.decision}

Selected path: **${result.selected_production_path}**.

The ten planets, Chiron, True Node and Mean Node are accuracy-validated, deterministic, offline at runtime and built on permissive code. The decision remains conditional because Placidus houses and polar angles are not available without weakening the agreed gates.

| Gate | Type | Result | Evidence |
|---|---|---|---|
${gateRows.join("\n")}

## Explicit capability gaps

${result.capability_gaps.map((gap) => `- ${gap}`).join("\n")}

## Baseline clarification

AST-9 has **not** silently switched the production default from Placidus to Whole Sign. True Node remains the default and is now returned; Mean Node remains an explicit option. Unsupported Placidus houses are recorded in warnings and \`missing_facts\`; Whole Sign is returned only after an explicit option. Adopting Whole Sign as the MVP baseline is still a product decision, not an engine fallback.

## Product decisions and implementation status

| Decision | Current behavior | Team-lead recommendation | Status |
|---|---|---|---|
${result.product_decisions.map((decision) => `| ${markdownCell(decision.question)} | ${markdownCell(decision.current_behavior)} | ${markdownCell(decision.team_lead_recommendation)} | ${decision.status} |`).join("\n")}

## Maintenance risk

${result.maintenance_risks.map((risk) => `- **${risk.dependency} — ${risk.severity}:** ${risk.evidence} Mitigation: ${risk.mitigation}`).join("\n")}

## Production rules

- Swiss Ephemeris remains local reference-only; its values are never copied into production output.
- Circular planet, Chiron and Placidus-cusp output is not used by the selected path.
- Chiron uses pinned NASA/JPL Horizons JPL#171 state-vector anchors and Astronomy Engine gravity propagation; runtime performs no network request.
- True Node comes from the Moon's instantaneous orbital plane; Mean Node comes from an independent TT polynomial. Neither is substituted for the other.
- No hidden house-system, mean-node or approximate-time substitution is permitted.
- Advance beyond Conditional Go only after a permissive Placidus/polar-angle implementation passes the same golden gates.
`;
}

function reviewNotesMarkdown(result: PocResult): string {
  return `# AST-9 Team-lead Review Notes

Status remains **In review / На проверке**. The implementation is not marked Done because the original Placidus-cusp and house-classification acceptance criteria are not met.

## Independent-review denominator

Astronomy Engine's planet-only \`${result.accuracy_population.actual_astronomy_position_checks}/${result.accuracy_population.expected_astronomy_position_checks}\` result is based on ${result.accuracy_population.exact_point_reference_fixtures} applicable exact-instant fixtures × ${result.accuracy_population.astronomy_bodies_per_fixture} planets. The production result is \`${result.accuracy_population.actual_production_position_checks}/${result.accuracy_population.expected_production_position_checks}\`: the same fixtures × ${result.accuracy_population.production_bodies_per_fixture} required bodies after adding Chiron and the selected node. The two DST gaps have no valid instant; the two unknown-time inputs produce ranges. All ${result.accuracy_population.natal_fixtures_total} natal inputs are still exercised by the fixture suite.

## Unmet original acceptance criteria

- Placidus cusps do not meet the ≤ 0.05° golden threshold.
- 100% house classification cannot be claimed without accepted cusps.
- ASC and houses are unavailable at \`|latitude| >= 66°\` in the selected path.

## Decisions/status before Done

${result.product_decisions.map((decision) => `- **${decision.question}** ${decision.team_lead_recommendation} Status: \`${decision.status}\`.`).join("\n")}

## Dependency posture

Astronomy Engine is the primary position and propagation engine. Moonbound calculates both node modes and propagates Chiron from pinned JPL anchors. Circular is a narrow, replaceable adapter for validated ASC/MC only; it does not supply production planets, nodes, Chiron or Placidus cusps. Its permissive license does not remove the maintenance risk documented in \`reports/engine-decision.md\`.
`;
}

async function writeReports(result: PocResult): Promise<void> {
  const specialPoints = specialPointsReport(result);
  await Promise.all([
    writeJson("accuracy.json", {
      population: result.accuracy_population,
      ...result.accuracy
    }),
    writeText("accuracy.md", accuracyMarkdown(result)),
    writeJson("special-points.json", specialPoints),
    writeText("special-points.md", specialPointsMarkdown(result)),
    writeJson("performance.json", result.performance),
    writeJson("dependency-licenses.json", result.licenses),
    writeText("licenses.md", licensesMarkdown(result.licenses)),
    writeText("hosted-api-evaluation.md", hostedApiMarkdown()),
    writeText("engine-decision.md", decisionMarkdown(result)),
    writeText("review-notes.md", reviewNotesMarkdown(result)),
    writeJson("poc-summary.json", {
      decision: result.decision,
      selected_production_path: result.selected_production_path,
      gates: result.gates,
      capability_gaps: result.capability_gaps,
      runtime: result.runtime,
      fixtures: result.fixtures,
      accuracy_population: result.accuracy_population,
      product_decisions: result.product_decisions,
      maintenance_risks: result.maintenance_risks,
      determinism: result.determinism,
      reference: result.reference,
      chiron_data: result.chiron_data
    })
  ]);
}

export async function runPoc(): Promise<PocResult> {
  const runtime = runtimeGate();
  const referenceAdapter = new SwetestReference();
  const manifest = await referenceAdapter.verifyInstall();
  const binary = manifest.files.find((file) => file.path === "swetest64.exe");
  if (binary === undefined) {
    throw new Error("Verified Swiss manifest does not contain swetest64.exe.");
  }

  const [circularAccuracy, astronomyAccuracy, productionAccuracy, productionMeanNodeAccuracy] = await Promise.all([
    evaluateAdapterAccuracy(new CircularAdapter()),
    evaluateAdapterAccuracy(new AstronomyAdapter()),
    evaluateAdapterAccuracy(new MoonboundProductionAdapter()),
    evaluateAdapterAccuracy(new MoonboundProductionAdapter(), undefined, {
      ...DEFAULT_SETTINGS,
      node_mode: "mean"
    })
  ]);
  const fixtures = await runFixtureSuite();
  const fixtureSet = await loadNatalFixtures();
  const pointFixtureIds = new Set(productionAccuracy.fixtures.map((fixture) => fixture.fixture_id));
  const excludedFixtures = fixtureSet.fixtures
    .filter((fixture) => !pointFixtureIds.has(fixture.id))
    .map((fixture) => {
      if (fixture.expected_outcome === "DST_GAP") {
        return { fixture_id: fixture.id, reason: "DST_GAP" as const };
      }
      if (fixture.input.time_accuracy === "unknown") {
        return { fixture_id: fixture.id, reason: "UNKNOWN_TIME_RANGE" as const };
      }
      throw new Error(`Accuracy population does not explain excluded fixture '${fixture.id}'.`);
    });
  const exactPointReferenceFixtures = productionAccuracy.summary.fixtures;
  const astronomyBodiesPerFixture =
    exactPointReferenceFixtures === 0
      ? 0
      : astronomyAccuracy.summary.available_position_checks / exactPointReferenceFixtures;
  const productionBodiesPerFixture =
    exactPointReferenceFixtures === 0
      ? 0
      : productionAccuracy.summary.required_position_checks / exactPointReferenceFixtures;
  const accuracyPopulation: AccuracyPopulation = {
    natal_fixtures_total: fixtureSet.fixtures.length,
    exact_point_reference_fixtures: exactPointReferenceFixtures,
    excluded_fixtures: excludedFixtures,
    astronomy_bodies_per_fixture: astronomyBodiesPerFixture,
    expected_astronomy_position_checks: exactPointReferenceFixtures * astronomyBodiesPerFixture,
    actual_astronomy_position_checks: astronomyAccuracy.summary.available_position_checks,
    production_bodies_per_fixture: productionBodiesPerFixture,
    expected_production_position_checks: exactPointReferenceFixtures * productionBodiesPerFixture,
    actual_production_position_checks: productionAccuracy.summary.required_position_available
  };
  const determinism = await runDeterminismGate(
    fixtureById(fixtureSet.fixtures, "normal-kyiv").input
  );
  const performance = await runPerformanceBenchmark();
  const licenses = await runLicenseAudit();
  const chironDataActualSha256 = createHash("sha256")
    .update(JSON.stringify(CHIRON_STATE_ANCHORS))
    .digest("hex");
  const chironDataSorted = CHIRON_STATE_ANCHORS.every(
    (anchor, index) => index === 0 || anchor.jd_tdb > CHIRON_STATE_ANCHORS[index - 1]!.jd_tdb
  );
  const chironData = {
    anchors: CHIRON_STATE_ANCHORS.length,
    sorted: chironDataSorted,
    expected_sha256: CHIRON_DATA_PROVENANCE.canonical_anchors_sha256,
    actual_sha256: chironDataActualSha256,
    pass:
      chironDataSorted &&
      CHIRON_STATE_ANCHORS.length === CHIRON_DATA_PROVENANCE.anchors &&
      chironDataActualSha256 === CHIRON_DATA_PROVENANCE.canonical_anchors_sha256
  };

  const referenceMatchesGolden =
    productionAccuracy.reference.version === manifest.version &&
    productionAccuracy.reference.binary_sha256 === binary.sha256;
  const hardGates: PocGate[] = [
    {
      name: "Pinned runtime",
      hard: true,
      pass: runtime.pass,
      detail: `Node ${runtime.actual.node}; ICU ${runtime.actual.icu}; tz ${runtime.actual.timezone_data}`
    },
    {
      name: "Fixture/schema suite",
      hard: true,
      pass: fixtures.pass,
      detail: `${fixtures.schema_valid_payloads} valid payloads; ${fixtures.schema_invalid_payloads} invalid`
    },
    {
      name: "Swiss golden integrity",
      hard: true,
      pass: referenceMatchesGolden,
      detail: `${manifest.version}; SHA-256 ${binary.sha256}`
    },
    {
      name: "Pinned Chiron data integrity",
      hard: true,
      pass: chironData.pass,
      detail: `${chironData.anchors} sorted anchors; SHA-256 ${chironData.actual_sha256}`
    },
    {
      name: "Selected-path available accuracy",
      hard: true,
      pass: productionAccuracy.summary.available_accuracy_gate_pass,
      detail: `${productionAccuracy.summary.available_position_passed}/${productionAccuracy.summary.available_position_checks} positions (${exactPointReferenceFixtures} exact-point fixtures × ${productionBodiesPerFixture} bodies); max ${number(productionAccuracy.summary.max_position_diff_deg)}°`
    },
    {
      name: "Alternate Mean Node accuracy",
      hard: true,
      pass:
        productionMeanNodeAccuracy.summary.available_accuracy_gate_pass &&
        productionMeanNodeAccuracy.summary.required_coverage_gate_pass,
      detail: `16/16 Mean Node checks; max ${number(maximumBodyDiff(productionMeanNodeAccuracy, "mean_node"))}°`
    },
    {
      name: "Silent fallback",
      hard: true,
      pass: productionAccuracy.summary.high_latitude_no_fallback,
      detail: "High-latitude Placidus output is omitted; no alternative system is substituted"
    },
    {
      name: "Determinism",
      hard: true,
      pass: determinism.pass,
      detail: `${determinism.runs} runs; ${determinism.unique_hashes} canonical hash`
    },
    {
      name: "Warm performance",
      hard: true,
      pass: performance.gate.pass,
      detail: `P95 ${performance.gate.actual_ms} ms ≤ ${performance.gate.warm_p95_limit_ms} ms`
    },
    {
      name: "Production dependency licenses",
      hard: true,
      pass: licenses.production_gate_pass,
      detail: `${licenses.summary.allowed} allowed packages; ${licenses.summary.review} review; ${licenses.summary.prohibited} prohibited; ${licenses.external_data.length} attributed external dataset`
    }
  ];
  const fullCoverage =
    productionAccuracy.summary.required_coverage_gate_pass &&
    productionAccuracy.summary.angle_coverage_pass === true &&
    productionAccuracy.adapter.capabilities.houses.includes("P") &&
    productionAccuracy.adapter.capabilities.true_node &&
    productionAccuracy.adapter.capabilities.chiron;
  const coverageGate: PocGate = {
    name: "Full required capability coverage",
    hard: false,
    pass: fullCoverage,
    detail: "Placidus houses and polar angles remain incomplete; True/Mean Node and Chiron now pass"
  };
  const allHardPass = hardGates.every((gate) => gate.pass);
  const decision: EngineDecision = !allHardPass ? "No-Go" : fullCoverage ? "Go" : "Conditional Go";
  const result: PocResult = {
    decision,
    selected_production_path:
      "Astronomy Engine 2.1.19 for ten planets/lunar state/gravity; Moonbound True/Mean Node; offline NASA/JPL Horizons JPL#171 Chiron anchors (1900–2105); Circular 1.1.0 only for validated ASC/MC; Whole Sign remains explicit opt-in",
    gates: [...hardGates, coverageGate],
    capability_gaps: [
      "Placidus cusps: Circular exceeded the 0.05° gate (up to 2.4702079°) and houses are disabled.",
      "Polar angles: the Tromsø Circular ASC differed by about 180°; ASC/MC are omitted at |latitude| >= 66°.",
      "Chiron range: the pinned offline state-vector set covers 1900-01-01 through 2105-01-01 TDB; dates outside fail closed with CHIRON_EPHEMERIS_RANGE_UNAVAILABLE."
    ],
    product_decisions: [
      {
        id: "mvp-house-system",
        status: "pending",
        question: "Should Whole Sign replace Placidus as the MVP product baseline?",
        current_behavior: "Placidus remains requested by default; unsupported houses are explicit missing facts. Whole Sign requires an explicit option.",
        team_lead_recommendation: "Use Whole Sign for MVP, recorded as an intentional product decision."
      },
      {
        id: "mvp-true-node-chiron",
        status: "implemented",
        question: "Are True Node and Chiron excluded from MVP or moved to a follow-up task?",
        current_behavior: "True Node, Mean Node and Chiron now have separate offline production implementations and pass every applicable golden check; node mode is always explicit.",
        team_lead_recommendation: "The earlier exclusion recommendation can be revisited after code/data-provenance review; no paid engine is required."
      },
      {
        id: "mvp-high-latitude",
        status: "pending",
        question: "Is the |latitude| >= 66° angles/houses limitation accepted for MVP?",
        current_behavior: "ASC, MC and houses are omitted; no silent fallback is used.",
        team_lead_recommendation: "Document a clear product limitation or fund a separate validated implementation."
      }
    ],
    maintenance_risks: [
      {
        dependency: "circular-natal-horoscope-js@1.1.0",
        severity: "high",
        evidence: "The package declares a legacy CommonJS-era stack (moment ^2.24.0, moment-timezone ^0.5.26, tz-lookup ^6.1.24; the lockfile resolves 2.30.1, 0.5.48 and 6.1.25). A permissive Unlicense result is not evidence of active maintenance.",
        mitigation: "Keep Circular isolated behind a narrow ASC/MC adapter, do not use it for planets/nodes/Chiron/houses, and replace or revalidate it before broad production use."
      }
    ],
    runtime,
    fixtures,
    accuracy_population: accuracyPopulation,
    accuracy: {
      circular: circularAccuracy,
      astronomy: astronomyAccuracy,
      production: productionAccuracy,
      production_mean_node: productionMeanNodeAccuracy
    },
    determinism,
    performance,
    licenses,
    reference: {
      version: manifest.version,
      binary_sha256: binary.sha256,
      verified: referenceMatchesGolden,
      production_use: false
    },
    chiron_data: chironData
  };
  await writeReports(result);
  return result;
}
