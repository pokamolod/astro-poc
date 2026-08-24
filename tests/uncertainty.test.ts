import { describe, expect, it } from "vitest";

import { assertAstroFacts } from "../src/domain/schema.js";
import type { BirthInput } from "../src/domain/types.js";
import { AstrologyService } from "../src/service.js";

describe("approximate time", () => {
  it("returns sampled ranges, omits houses/angles, and keeps the warning", async () => {
    const input: BirthInput = {
      id: "approximate-synthetic",
      time_accuracy: "approximate",
      local_datetime: "2001-08-15T10:30:00",
      uncertainty_minutes: 45,
      timezone: "Europe/Kyiv",
      latitude: 50.4501,
      longitude: 30.5234
    };
    const facts = await new AstrologyService().calculateNatal(input);
    assertAstroFacts(facts);
    expect(facts.positions.length).toBeGreaterThan(0);
    expect(facts.positions.every((position) => position.precision === "range")).toBe(true);
    expect(facts.angles).toBeUndefined();
    expect(facts.houses).toBeUndefined();
    expect(facts.warnings.map((warning) => warning.code)).toContain("APPROXIMATE_BIRTH_TIME");
  });
});
