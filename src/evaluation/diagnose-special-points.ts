import { angularSeparation } from "../domain/math.js";
import { meanNodePosition, trueNodePosition } from "../engines/lunar-node.js";
import { loadGoldenDataset } from "./accuracy.js";

const golden = await loadGoldenDataset();
const checks = golden.fixtures.flatMap((fixture) =>
  (["true_node", "mean_node"] as const).map((body) => {
    const expected = fixture.positions.find((position) => position.id === body);
    if (expected === undefined) {
      throw new Error(`Fixture '${fixture.fixture_id}' has no ${body} reference.`);
    }
    const actual =
      body === "true_node"
        ? trueNodePosition(new Date(fixture.instant_utc))
        : meanNodePosition(new Date(fixture.instant_utc));
    return {
      fixture_id: fixture.fixture_id,
      body,
      expected_deg: expected.longitude_deg,
      actual_deg: actual.longitude_deg,
      diff_deg: angularSeparation(actual.longitude_deg, expected.longitude_deg),
      expected_retrograde: expected.retrograde,
      actual_retrograde: actual.retrograde
    };
  })
);

console.log(
  JSON.stringify(
    {
      checks: checks.length,
      max_diff_deg: Math.max(...checks.map((check) => check.diff_deg)),
      passed: checks.filter((check) => check.diff_deg <= 0.01).length,
      retrograde_matches: checks.filter(
        (check) => check.actual_retrograde === check.expected_retrograde
      ).length,
      fixtures: checks
    },
    null,
    2
  )
);
