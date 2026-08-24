import { createHash } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";

import { normalizeBirthInput } from "../domain/time.js";
import type { BodyId, HouseSystem } from "../domain/types.js";
import { loadAst29SpecialPointFixtures } from "../fixtures.js";
import { SwetestReference } from "./swetest.js";

const outputPath = path.resolve(
  "reference",
  "golden",
  "ast-29-swetest-v2.10.3final.json"
);
const fixturePath = path.resolve("tests", "fixtures", "ast-29-special-points.json");
const specialPointIds = new Set<BodyId>(["true_node", "mean_node", "chiron"]);
const fixtureSet = await loadAst29SpecialPointFixtures();
const fixtureBytes = await readFile(fixturePath);
const reference = new SwetestReference();
const manifest = await reference.verifyInstall();
const results = [];

for (const fixture of fixtureSet.fixtures) {
  const normalized = normalizeBirthInput(fixture.input);
  const chart = await reference.calculate(
    normalized.representativeUtc,
    fixture.input.latitude,
    fixture.input.longitude,
    "P" satisfies HouseSystem
  );
  const positions = chart.positions.filter((position) => specialPointIds.has(position.id));
  if (positions.length !== specialPointIds.size) {
    throw new Error(
      `Swiss reference omitted an AST-29 special point for fixture '${fixture.id}'.`
    );
  }
  results.push({
    fixture_id: fixture.id,
    category: fixture.category,
    local_datetime: fixture.input.local_datetime,
    timezone: fixture.input.timezone,
    instant_utc: normalized.representativeUtc,
    latitude: fixture.input.latitude,
    longitude: fixture.input.longitude,
    positions,
    warnings: chart.warnings
  });
}

const dataset = {
  dataset_id: fixtureSet.dataset_id,
  fixture_definition_sha256: createHash("sha256").update(fixtureBytes).digest("hex"),
  reference: {
    id: reference.id,
    version: reference.version,
    binary_sha256: manifest.files.find((file) => file.path === "swetest64.exe")?.sha256,
    license: manifest.license,
    production_use: false
  },
  conventions: {
    zodiac: "tropical",
    coordinate_frame: "geocentric_apparent_ecliptic_of_date",
    speed: "high_precision",
    fixtures: "exact-time synthetic; no Chiron anchor epochs"
  },
  fixtures: results
};

await mkdir(path.dirname(outputPath), { recursive: true });
await writeFile(outputPath, `${JSON.stringify(dataset, null, 2)}\n`, "utf8");
console.log(`Wrote ${results.length} AST-29 Swiss reference fixtures to ${outputPath}`);
