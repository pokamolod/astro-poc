import path from "node:path";

import { describe, expect, it } from "vitest";

import { normalizeBirthInput } from "../src/domain/time.js";
import { DEFAULT_SETTINGS } from "../src/domain/types.js";
import type { AstroEngineAdapter, BirthInput, EngineCapabilities } from "../src/domain/types.js";
import { CircularAdapter } from "../src/engines/circular.js";
import { MoonboundProductionAdapter } from "../src/engines/production.js";
import { SwetestReference } from "../src/reference/swetest.js";
import { AstrologyService } from "../src/service.js";

const validInput: BirthInput = {
  id: "negative-base",
  time_accuracy: "exact",
  local_datetime: "2000-01-01T12:00:00",
  timezone: "UTC",
  latitude: 0,
  longitude: 0
};

describe("negative gates", () => {
  it("rejects invalid IANA zones and coordinates", () => {
    expect(() => normalizeBirthInput({ ...validInput, timezone: "Mars/Olympus" })).toThrowError(
      /Invalid or unsupported IANA timezone/u
    );
    expect(() => normalizeBirthInput({ ...validInput, latitude: 90.1 })).toThrowError(/Latitude/u);
    expect(() => normalizeBirthInput({ ...validInput, longitude: -180.1 })).toThrowError(/Longitude/u);
  });

  it("fails closed when local Swiss reference files are absent", async () => {
    const reference = new SwetestReference(path.resolve(".local", "intentionally-missing-reference"));
    await expect(reference.verifyInstall()).rejects.toMatchObject({
      code: "SWETEST_REFERENCE_MISSING"
    });
  });

  it("reports unsupported True Node and does not substitute Mean Node", async () => {
    const result = await new CircularAdapter().calculate({
      instant_utc: "2000-01-01T12:00:00Z",
      timezone: "UTC",
      latitude: 0,
      longitude: 0,
      settings: DEFAULT_SETTINGS
    });
    expect(result.positions.some((position) => position.id === "true_node")).toBe(false);
    expect(result.missing_facts).toContain("true_node");
    expect(result.warnings.map((warning) => warning.code)).toContain("TRUE_NODE_UNSUPPORTED");
  });

  it("fails Chiron closed outside the pinned JPL ephemeris range", async () => {
    const result = await new MoonboundProductionAdapter().calculate({
      instant_utc: "1890-01-01T12:00:00Z",
      timezone: "UTC",
      latitude: 0,
      longitude: 0,
      settings: DEFAULT_SETTINGS
    });
    expect(result.positions.some((position) => position.id === "chiron")).toBe(false);
    expect(result.missing_facts).toContain("chiron");
    expect(result.warnings.map((warning) => warning.code)).toContain(
      "CHIRON_EPHEMERIS_RANGE_UNAVAILABLE"
    );
  });

  it("returns HOUSE_SYSTEM_UNAVAILABLE without a high-latitude fallback", async () => {
    const result = await new CircularAdapter().calculate({
      instant_utc: "2024-06-21T12:00:00Z",
      timezone: "Arctic/Longyearbyen",
      latitude: 78.2232,
      longitude: 15.6469,
      settings: { ...DEFAULT_SETTINGS, house_system: "P" }
    });
    expect(result.houses).toBeUndefined();
    expect(result.warnings.map((warning) => warning.code)).toContain("HOUSE_SYSTEM_UNAVAILABLE");
  });

  it("turns an adapter exception into a structured failed payload", async () => {
    class ThrowingAdapter implements AstroEngineAdapter {
      readonly id = "throwing-test-adapter";
      readonly version = "0";
      readonly ephemerisSource = "none";
      readonly dataVersions = { synthetic: "0" } as const;
      readonly factSources = {};
      readonly capabilities: EngineCapabilities = {
        positions: [],
        angles: false,
        houses: [],
        true_node: false,
        mean_node: false,
        chiron: false
      };

      async calculate(): Promise<never> {
        throw new Error("synthetic engine fault");
      }
    }

    const facts = await new AstrologyService(new ThrowingAdapter()).calculateNatal(validInput);
    expect(facts.status).toBe("failed");
    expect(facts.errors.map((error) => error.code)).toContain("ENGINE_EXCEPTION");
  });
});
