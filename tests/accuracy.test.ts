import { describe, expect, it } from "vitest";

import { AstronomyAdapter } from "../src/engines/astronomy.js";
import { CircularAdapter } from "../src/engines/circular.js";
import { MoonboundProductionAdapter } from "../src/engines/production.js";
import { evaluateAdapterAccuracy } from "../src/evaluation/accuracy.js";

describe("Swiss golden accuracy gates", () => {
  it("rejects Circular as the complete production engine", async () => {
    const report = await evaluateAdapterAccuracy(new CircularAdapter());
    expect(report.summary.available_accuracy_gate_pass).toBe(false);
    expect(report.summary.required_coverage_gate_pass).toBe(false);
  });

  it("accepts Astronomy Engine for its claimed ten planets", async () => {
    const report = await evaluateAdapterAccuracy(new AstronomyAdapter());
    expect(report.summary.fixtures).toBe(16);
    expect(report.summary.available_position_checks).toBe(16 * 10);
    expect(report.summary.available_position_passed).toBe(160);
    expect(report.summary.available_accuracy_gate_pass).toBe(true);
  });

  it("accepts all required point positions while house coverage stays conditional", async () => {
    const report = await evaluateAdapterAccuracy(new MoonboundProductionAdapter());
    expect(report.summary.available_accuracy_gate_pass).toBe(true);
    expect(report.summary.available_position_checks).toBe(16 * 12);
    expect(report.summary.available_position_passed).toBe(16 * 12);
    expect(report.summary.required_coverage_gate_pass).toBe(true);
    expect(report.summary.angle_coverage_pass).toBe(false);
  });
});
