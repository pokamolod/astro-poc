import { describe, expect, it } from "vitest";

import { evaluateConsumerContracts } from "../src/evaluation/consumer-contracts.js";

describe("AST-30 consumer contract propagation", () => {
  it("propagates special-point facts through every PoC contract without claiming absent app consumers", async () => {
    const report = await evaluateConsumerContracts();
    expect(report.schema_version).toBe("astro-facts-v0.2");
    expect(report.contract_layer_pass).toBe(true);
    expect(Object.values(report.checks).every(Boolean)).toBe(true);
    expect(report.consumers).toHaveLength(5);
    expect(report.consumers.every((consumer) => consumer.engine_contract_status === "verified")).toBe(true);
    expect(report.consumers.every((consumer) => consumer.downstream_status === "not-present-in-astro-poc")).toBe(true);
    expect(report.downstream_end_to_end_pass).toBe(false);
    expect(report.ast30_gate_pass).toBe(false);
  });
});
