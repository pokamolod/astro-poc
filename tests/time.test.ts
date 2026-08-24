import { describe, expect, it } from "vitest";

import { InputNormalizationError, normalizeBirthInput } from "../src/domain/time.js";
import type { BirthInput } from "../src/domain/types.js";
import { loadNatalFixtures } from "../src/fixtures.js";

describe("birth time normalization", () => {
  it("loads the required 20-fixture matrix", async () => {
    const fixtureSet = await loadNatalFixtures();
    expect(fixtureSet.fixtures).toHaveLength(20);
    const countByCategory = (category: string) =>
      fixtureSet.fixtures.filter((fixture) => fixture.category === category).length;
    expect(countByCategory("normal")).toBe(8);
    expect(countByCategory("dst")).toBe(4);
    expect(countByCategory("date-boundary")).toBe(2);
    expect(countByCategory("high-latitude")).toBe(2);
    expect(countByCategory("historical-timezone")).toBe(2);
    expect(countByCategory("unknown-time")).toBe(2);
  });

  it("rejects a DST gap", () => {
    const input: BirthInput = {
      id: "gap",
      time_accuracy: "exact",
      local_datetime: "2024-03-10T02:30:00",
      timezone: "America/New_York",
      latitude: 40.7128,
      longitude: -74.006
    };
    expect(() => normalizeBirthInput(input)).toThrowError(InputNormalizationError);
    try {
      normalizeBirthInput(input);
    } catch (error) {
      expect((error as InputNormalizationError).warning.code).toBe("DST_GAP");
    }
  });

  it("requires disambiguation for a DST overlap", () => {
    const input: BirthInput = {
      id: "overlap",
      time_accuracy: "exact",
      local_datetime: "2024-11-03T01:30:00",
      timezone: "America/New_York",
      latitude: 40.7128,
      longitude: -74.006
    };
    try {
      normalizeBirthInput(input);
      throw new Error("Expected overlap to fail");
    } catch (error) {
      expect((error as InputNormalizationError).warning.code).toBe("DST_OVERLAP_DISAMBIGUATION_REQUIRED");
    }
  });

  it("resolves earlier and later overlap instants distinctly", () => {
    const base = {
      id: "overlap",
      time_accuracy: "exact" as const,
      local_datetime: "2024-11-03T01:30:00",
      timezone: "America/New_York",
      latitude: 40.7128,
      longitude: -74.006
    };
    const earlier = normalizeBirthInput({ ...base, disambiguation: "earlier" }).representativeUtc;
    const later = normalizeBirthInput({ ...base, disambiguation: "later" }).representativeUtc;
    expect(earlier).toBe("2024-11-03T05:30:00Z");
    expect(later).toBe("2024-11-03T06:30:00Z");
  });

  it("represents unknown time as a civil-day window", () => {
    const normalized = normalizeBirthInput({
      id: "unknown",
      time_accuracy: "unknown",
      local_date: "2024-03-31",
      timezone: "Europe/Berlin",
      latitude: 52.52,
      longitude: 13.405
    });
    expect(normalized.subject.utc_datetime).toBeUndefined();
    expect(normalized.subject.time_window).toBeDefined();
    expect(normalized.warnings.map((warning) => warning.code)).toContain("UNKNOWN_BIRTH_TIME");
  });
});
