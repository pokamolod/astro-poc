import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";

import { normalizeBirthInput } from "../domain/time.js";
import type { HouseSystem } from "../domain/types.js";
import { loadNatalFixtures } from "../fixtures.js";
import { SwetestReference } from "./swetest.js";

const outputPath = path.resolve("reference", "golden", "swetest-v2.10.3final.json");
const fixtures = await loadNatalFixtures();
const reference = new SwetestReference();
const manifest = await reference.verifyInstall();
const results = [];

for (const fixture of fixtures.fixtures) {
  if (fixture.expected_outcome !== "facts" || fixture.input.time_accuracy === "unknown") {
    continue;
  }
  const normalized = normalizeBirthInput(fixture.input);
  const chart = await reference.calculate(
    normalized.representativeUtc,
    fixture.input.latitude,
    fixture.input.longitude,
    "P" satisfies HouseSystem
  );
  results.push({
    fixture_id: fixture.id,
    instant_utc: normalized.representativeUtc,
    latitude: fixture.input.latitude,
    longitude: fixture.input.longitude,
    positions: chart.positions,
    ...(chart.angles === undefined ? {} : { angles: chart.angles }),
    ...(chart.houses === undefined ? {} : { houses: chart.houses }),
    warnings: chart.warnings
  });
}

const dataset = {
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
    house_system: "P",
    speed: "high_precision"
  },
  fixtures: results
};

await mkdir(path.dirname(outputPath), { recursive: true });
await writeFile(outputPath, `${JSON.stringify(dataset, null, 2)}\n`, "utf8");
console.log(`Wrote ${results.length} Swiss reference fixtures to ${outputPath}`);
