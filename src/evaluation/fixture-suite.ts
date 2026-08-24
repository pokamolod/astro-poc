import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";

import { assertAstroFacts } from "../domain/schema.js";
import { fixtureById, loadNatalFixtures, loadSynastryPairs } from "../fixtures.js";
import { AstrologyService } from "../service.js";

export interface FixtureSuiteReport {
  natal_fixtures: number;
  natal_expected_failures: number;
  natal_unexpected_failures: number;
  transit_horizons: number[];
  synastry_pairs: number;
  schema_valid_payloads: number;
  schema_invalid_payloads: number;
  symmetric_synastry_duplicates: number;
  pass: boolean;
}
async function saveArtifact(relativePath: string, value: unknown): Promise<void> {
  const target = path.resolve("artifacts", ...relativePath.split("/"));
  await mkdir(path.dirname(target), { recursive: true });
  await writeFile(target, `${JSON.stringify(value, null, 2)}\n`, "utf8");
}

function validate(value: unknown): boolean {
  try {
    assertAstroFacts(value);
    return true;
  } catch {
    return false;
  }
}

export async function runFixtureSuite(): Promise<FixtureSuiteReport> {
  const fixtureSet = await loadNatalFixtures();
  const synastryPairs = await loadSynastryPairs();
  const service = new AstrologyService();
  let valid = 0;
  let invalid = 0;
  let expectedFailures = 0;
  let unexpectedFailures = 0;

  for (const fixture of fixtureSet.fixtures) {
    const facts = await service.calculateNatal(fixture.input);
    if (validate(facts)) {
      valid += 1;
    } else {
      invalid += 1;
    }
    const expectedFailure = fixture.expected_outcome !== "facts";
    if (facts.status === "failed" && expectedFailure) {
      expectedFailures += 1;
    }
    if ((facts.status === "failed") !== expectedFailure) {
      unexpectedFailures += 1;
    }
    await saveArtifact(`natal/${fixture.id}.json`, facts);
  }

  const transitFixture = fixtureById(fixtureSet.fixtures, "normal-kyiv");
  const transits = await service.calculateTransits(transitFixture.input, fixtureSet.as_of_utc);
  for (const facts of transits) {
    if (validate(facts)) {
      valid += 1;
    } else {
      invalid += 1;
    }
    await saveArtifact(`transits/${facts.horizon_days}.json`, facts);
  }

  let symmetricDuplicates = 0;
  for (const pair of synastryPairs) {
    const left = fixtureById(fixtureSet.fixtures, pair.left);
    const right = fixtureById(fixtureSet.fixtures, pair.right);
    const facts = await service.calculateSynastry(left.input, right.input);
    if (validate(facts)) {
      valid += 1;
    } else {
      invalid += 1;
    }
    const keys = new Set<string>();
    for (const aspect of facts.aspects) {
      const direct = `${aspect.from_subject}:${aspect.from}:${aspect.to_subject}:${aspect.to}:${aspect.type}`;
      const reverse = `${aspect.to_subject}:${aspect.to}:${aspect.from_subject}:${aspect.from}:${aspect.type}`;
      if (keys.has(direct) || keys.has(reverse)) {
        symmetricDuplicates += 1;
      }
      keys.add(direct);
    }
    await saveArtifact(`synastry/${pair.id}.json`, facts);
  }

  const horizons = transits.map((facts) => facts.horizon_days ?? Number.NaN);
  const pass =
    fixtureSet.fixtures.length === 20 &&
    synastryPairs.length === 10 &&
    JSON.stringify(horizons) === JSON.stringify([-1, 0, 1, 7, 30]) &&
    expectedFailures === 2 &&
    unexpectedFailures === 0 &&
    invalid === 0 &&
    symmetricDuplicates === 0;

  return {
    natal_fixtures: fixtureSet.fixtures.length,
    natal_expected_failures: expectedFailures,
    natal_unexpected_failures: unexpectedFailures,
    transit_horizons: horizons,
    synastry_pairs: synastryPairs.length,
    schema_valid_payloads: valid,
    schema_invalid_payloads: invalid,
    symmetric_synastry_duplicates: symmetricDuplicates,
    pass
  };
}
