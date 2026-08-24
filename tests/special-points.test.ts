import { createHash } from "node:crypto";

import { describe, expect, it } from "vitest";

import {
  CHIRON_DATA_PROVENANCE,
  CHIRON_STATE_ANCHORS
} from "../src/data/chiron-jpl171.js";
import { chironPosition } from "../src/engines/chiron.js";
import { evaluateSpecialPointAccuracy } from "../src/evaluation/special-points.js";
import {
  meanNodePosition,
  trueNodePosition
} from "../src/engines/lunar-node.js";

describe("Moonbound special-point models", () => {
  it("pins a sorted and checksummed JPL#171 Chiron anchor set", () => {
    expect(CHIRON_STATE_ANCHORS).toHaveLength(CHIRON_DATA_PROVENANCE.anchors);
    expect(
      CHIRON_STATE_ANCHORS.every(
        (anchor, index) => index === 0 || anchor.jd_tdb > CHIRON_STATE_ANCHORS[index - 1]!.jd_tdb
      )
    ).toBe(true);
    const checksum = createHash("sha256")
      .update(JSON.stringify(CHIRON_STATE_ANCHORS))
      .digest("hex");
    expect(checksum).toBe(CHIRON_DATA_PROVENANCE.canonical_anchors_sha256);
  });

  it("reproduces independent special-point checkpoints", () => {
    const date = new Date("1990-05-17T10:35:00Z");
    expect(chironPosition(date).longitude_deg).toBeCloseTo(103.3693097, 3);
    expect(trueNodePosition(date).longitude_deg).toBeCloseTo(310.2503416, 2);
    expect(meanNodePosition(date).longitude_deg).toBeCloseTo(311.2363814, 2);
  });

  it("passes at least 30 exact golden fixtures primarily between Chiron anchors", async () => {
    const report = await evaluateSpecialPointAccuracy();
    expect(report.coverage.fixtures).toBeGreaterThanOrEqual(30);
    expect(report.coverage.inter_anchor_fixtures).toBe(36);
    expect(report.coverage.exact_anchor_epochs).toBe(0);
    expect(report.coverage.primarily_between_anchors_pass).toBe(true);
    expect(report.total_checks).toBe(report.coverage.fixtures * 3);
    expect(report.total_passed).toBe(report.total_checks);
    expect(report.gate_pass).toBe(true);
  });
});
