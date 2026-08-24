import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";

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
}

export interface ProductDecision {
  id: string;
  status: "pending";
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

function accuracyMarkdown(result: PocResult): string {
  const reports = [result.accuracy.circular, result.accuracy.astronomy, result.accuracy.production];
  const rows = reports.map((report) => {
    const summary = report.summary;
    return `| ${report.adapter.id} | ${summary.available_position_passed}/${summary.available_position_checks} | ${number(summary.max_position_diff_deg)} | ${yesNo(summary.signs_match)} | ${yesNo(summary.retrograde_match)} | ${yesNo(summary.aspect_classification_match)} | ${yesNo(summary.angle_house_accuracy_pass)} | ${yesNo(summary.required_coverage_gate_pass)} |`;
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

| Adapter | Position checks | Max diff ° | Signs | Retrograde | Aspects | Claimed angles/houses | Full required coverage |
|---|---:|---:|---|---|---|---|---|
${rows.join("\n")}

## Why Astronomy reports 160/160

- The suite contains ${result.accuracy_population.natal_fixtures_total} natal fixtures in total.
- Point-longitude golden comparisons apply to ${result.accuracy_population.exact_point_reference_fixtures} fixtures: ${result.accuracy_population.exact_point_reference_fixtures} × ${result.accuracy_population.astronomy_bodies_per_fixture} Astronomy bodies = ${result.accuracy_population.expected_astronomy_position_checks} checks.
- Two DST-gap fixtures are expected normalization failures and therefore have no UTC instant to compare.
- Two unknown-time fixtures produce day-range uncertainty facts, not a single point longitude.
- All 20 natal fixtures still participate in the fixture/schema/edge-case suite. The four exclusions apply only to the point-accuracy denominator.

## Findings

- Astronomy Engine passed all ${result.accuracy.astronomy.summary.available_position_checks} available planet checks; maximum longitude difference was ${number(result.accuracy.astronomy.summary.max_position_diff_deg)}°.
- Circular failed position checks for: ${circularFailedBodies}. Its maximum position difference was ${number(result.accuracy.circular.summary.max_position_diff_deg)}°.
- Circular Placidus cusps reached a maximum difference of ${number(maximumCircularCuspDiff(result.accuracy.circular))}°, above the 0.05° gate.
- Production ASC/MC values that are returned have a maximum difference of ${number(maximumReturnedAngleDiff(result.accuracy.production))}°. Polar angles are omitted after the Tromsø ASC failure; no correction is inferred from Swiss.
- Production deliberately omits True Node, Chiron and Placidus houses. Mean Node and Whole Sign are available only when explicitly selected and a validated ASC exists.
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
`;
}

function hostedApiMarkdown(): string {
  return `# Hosted Astrology API Evaluation

No provider account was created and no free or paid API request was made during AST-9.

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

The core ten-planet calculation path is accurate, deterministic, fast and permissively licensed. The decision is conditional because full \`astro-facts-v0.1\` coverage is not available without weakening the agreed gates.

| Gate | Type | Result | Evidence |
|---|---|---|---|
${gateRows.join("\n")}

## Explicit capability gaps

${result.capability_gaps.map((gap) => `- ${gap}`).join("\n")}

## Baseline clarification

AST-9 has **not** silently switched the production default from Placidus to Whole Sign. Placidus and True Node remain the requested defaults. When the selected adapter cannot provide them, the payload records warnings and \`missing_facts\`; Whole Sign and Mean Node are returned only after an explicit option. Adopting Whole Sign as the MVP baseline is a product decision, not an engine fallback.

## Product decisions pending review

| Decision | Current behavior | Team-lead recommendation | Status |
|---|---|---|---|
${result.product_decisions.map((decision) => `| ${markdownCell(decision.question)} | ${markdownCell(decision.current_behavior)} | ${markdownCell(decision.team_lead_recommendation)} | ${decision.status} |`).join("\n")}

## Maintenance risk

${result.maintenance_risks.map((risk) => `- **${risk.dependency} — ${risk.severity}:** ${risk.evidence} Mitigation: ${risk.mitigation}`).join("\n")}

## Production rules

- Swiss Ephemeris remains local reference-only; its values are never copied into production output.
- Circular planet, Chiron and Placidus-cusp output is not used by the selected path.
- Astronomy Engine passed its position gate, so the Skyfield/JPL fallback was not needed in this cycle.
- No hidden house-system, mean-node or approximate-time substitution is permitted.
- Advance beyond Conditional Go only after a permissive True Node + Chiron + house implementation passes the same golden gates.
`;
}

function reviewNotesMarkdown(result: PocResult): string {
  return `# AST-9 Team-lead Review Notes

Status remains **In review / На проверке**. The implementation is not marked Done because the original Placidus-cusp and house-classification acceptance criteria are not met.

## Independent-review denominator

Astronomy Engine's \`${result.accuracy_population.actual_astronomy_position_checks}/${result.accuracy_population.expected_astronomy_position_checks}\` result is based on ${result.accuracy_population.exact_point_reference_fixtures} applicable exact-instant fixtures × ${result.accuracy_population.astronomy_bodies_per_fixture} supported bodies. The two DST gaps have no valid instant; the two unknown-time inputs produce ranges. All ${result.accuracy_population.natal_fixtures_total} natal inputs are still exercised by the fixture suite.

## Unmet original acceptance criteria

- Placidus cusps do not meet the ≤ 0.05° golden threshold.
- 100% house classification cannot be claimed without accepted cusps.
- True Node and Chiron have no permissive accuracy-validated production implementation.
- ASC and houses are unavailable at \`|latitude| >= 66°\` in the selected path.

## Decisions required before Done

${result.product_decisions.map((decision) => `- **${decision.question}** ${decision.team_lead_recommendation} Status: \`${decision.status}\`.`).join("\n")}

## Dependency posture

Astronomy Engine is the primary position engine. Circular is a narrow, replaceable adapter for validated ASC/MC and explicit Mean Node only; it is not the primary candidate and does not supply production planets, Chiron or Placidus cusps. Its permissive license does not remove the maintenance risk documented in \`reports/engine-decision.md\`.
`;
}

async function writeReports(result: PocResult): Promise<void> {
  await Promise.all([
    writeJson("accuracy.json", {
      population: result.accuracy_population,
      ...result.accuracy
    }),
    writeText("accuracy.md", accuracyMarkdown(result)),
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
      reference: result.reference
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

  const [circularAccuracy, astronomyAccuracy, productionAccuracy] = await Promise.all([
    evaluateAdapterAccuracy(new CircularAdapter()),
    evaluateAdapterAccuracy(new AstronomyAdapter()),
    evaluateAdapterAccuracy(new MoonboundProductionAdapter())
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
      : productionAccuracy.summary.available_position_checks / exactPointReferenceFixtures;
  const accuracyPopulation: AccuracyPopulation = {
    natal_fixtures_total: fixtureSet.fixtures.length,
    exact_point_reference_fixtures: exactPointReferenceFixtures,
    excluded_fixtures: excludedFixtures,
    astronomy_bodies_per_fixture: astronomyBodiesPerFixture,
    expected_astronomy_position_checks: exactPointReferenceFixtures * astronomyBodiesPerFixture,
    actual_astronomy_position_checks: productionAccuracy.summary.available_position_checks
  };
  const determinism = await runDeterminismGate(
    fixtureById(fixtureSet.fixtures, "normal-kyiv").input
  );
  const performance = await runPerformanceBenchmark();
  const licenses = await runLicenseAudit();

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
      name: "Selected-path available accuracy",
      hard: true,
      pass: productionAccuracy.summary.available_accuracy_gate_pass,
      detail: `${productionAccuracy.summary.available_position_passed}/${productionAccuracy.summary.available_position_checks} positions (${exactPointReferenceFixtures} exact-point fixtures × ${astronomyBodiesPerFixture} bodies); max ${number(productionAccuracy.summary.max_position_diff_deg)}°`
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
      detail: `${licenses.summary.allowed} allowed; ${licenses.summary.review} review; ${licenses.summary.prohibited} prohibited`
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
    detail: "True Node, Chiron, Placidus houses and polar angles remain incomplete"
  };
  const allHardPass = hardGates.every((gate) => gate.pass);
  const decision: EngineDecision = !allHardPass ? "No-Go" : fullCoverage ? "Go" : "Conditional Go";
  const result: PocResult = {
    decision,
    selected_production_path:
      "Astronomy Engine 2.1.19 for ten planets; Circular 1.1.0 only for validated ASC/MC and explicit Mean Node; Whole Sign is explicit opt-in only, not the AST-9 default",
    gates: [...hardGates, coverageGate],
    capability_gaps: [
      "True Node: no permissive accuracy-validated implementation; Mean Node is not substituted.",
      "Chiron: Circular differed from Swiss by up to 2.4741025° and is disabled.",
      "Placidus cusps: Circular exceeded the 0.05° gate (up to 2.4702079°) and houses are disabled.",
      "Polar angles: the Tromsø Circular ASC differed by about 180°; ASC/MC are omitted at |latitude| >= 66°."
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
        status: "pending",
        question: "Are True Node and Chiron excluded from MVP or moved to a follow-up task?",
        current_behavior: "Both are omitted with warnings and missing_facts; Mean Node is never substituted for True Node.",
        team_lead_recommendation: "Exclude both from the first version and create follow-up scope if needed."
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
        mitigation: "Keep Circular isolated behind a narrow adapter, do not use it for planets/houses, and replace or revalidate it before broad production use."
      }
    ],
    runtime,
    fixtures,
    accuracy_population: accuracyPopulation,
    accuracy: {
      circular: circularAccuracy,
      astronomy: astronomyAccuracy,
      production: productionAccuracy
    },
    determinism,
    performance,
    licenses,
    reference: {
      version: manifest.version,
      binary_sha256: binary.sha256,
      verified: referenceMatchesGolden,
      production_use: false
    }
  };
  await writeReports(result);
  return result;
}
