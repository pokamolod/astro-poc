import { describe, expect, it } from "vitest";

import { assertAstroFacts } from "../src/domain/schema.js";
import { DEFAULT_SETTINGS } from "../src/domain/types.js";
import { AstronomyAdapter } from "../src/engines/astronomy.js";
import { CircularAdapter } from "../src/engines/circular.js";
import { MoonboundProductionAdapter } from "../src/engines/production.js";
import { loadNatalFixtures } from "../src/fixtures.js";
import { AstrologyService } from "../src/service.js";

describe("engine adapters", () => {
  it("calculates normalized Astronomy Engine positions", async () => {
    const adapter = new AstronomyAdapter();
    const result = await adapter.calculate({
      instant_utc: "2000-01-01T12:00:00Z",
      timezone: "UTC",
      latitude: 0,
      longitude: 0,
      settings: DEFAULT_SETTINGS
    });
    expect(result.status).toBe("partial");
    expect(result.positions).toHaveLength(10);
    expect(result.positions.every((position) => position.longitude_deg >= 0 && position.longitude_deg < 360)).toBe(true);
  });

  it("keeps Circular True Node absence explicit", async () => {
    const fixtures = await loadNatalFixtures();
    const normal = fixtures.fixtures.find((fixture) => fixture.id === "normal-kyiv");
    expect(normal).toBeDefined();
    const facts = await new AstrologyService(new CircularAdapter()).calculateNatal(normal!.input);
    expect(facts.status).toBe("partial");
    expect(facts.missing_facts).toContain("true_node");
    expect(facts.warnings.map((warning) => warning.code)).toContain("TRUE_NODE_UNSUPPORTED");
    expect(facts.positions.length).toBeGreaterThanOrEqual(10);
    assertAstroFacts(facts);
  });

  it("uses Whole Sign houses for a normal exact fixture by default", async () => {
    const fixtures = await loadNatalFixtures();
    const normal = fixtures.fixtures.find((fixture) => fixture.id === "normal-kyiv");
    expect(normal).toBeDefined();
    const facts = await new AstrologyService(new MoonboundProductionAdapter()).calculateNatal(normal!.input);
    expect(DEFAULT_SETTINGS.house_system).toBe("W");
    expect(facts.settings.house_system).toBe("W");
    expect(facts.status).toBe("complete");
    expect(facts.houses).toHaveLength(12);
    expect(facts.positions.every((position) => position.house !== null)).toBe(true);
    expect(facts.missing_facts).not.toContain("houses");
    expect(facts.warnings.map((warning) => warning.code)).not.toContain("HOUSES_DISABLED_ACCURACY_GAP");
    assertAstroFacts(facts);
  });

  it("keeps explicit Placidus selectable but partial and fail-closed", async () => {
    const fixtures = await loadNatalFixtures();
    const normal = fixtures.fixtures.find((fixture) => fixture.id === "normal-kyiv");
    expect(normal).toBeDefined();
    const facts = await new AstrologyService(new MoonboundProductionAdapter()).calculateNatal(normal!.input, {
      ...DEFAULT_SETTINGS,
      house_system: "P"
    });
    expect(facts.settings.house_system).toBe("P");
    expect(facts.status).toBe("partial");
    expect(facts.houses).toBeUndefined();
    expect(facts.positions.every((position) => position.house === null)).toBe(true);
    expect(facts.missing_facts).toContain("houses");
    expect(facts.warnings.map((warning) => warning.code)).toContain("HOUSES_DISABLED_ACCURACY_GAP");
    expect(facts.warnings.map((warning) => warning.code)).not.toContain("WHOLE_SIGN_UNAVAILABLE");
    assertAstroFacts(facts);
  });

  it("fails high-latitude Whole Sign closed without publishing polar angles or houses", async () => {
    const fixtures = await loadNatalFixtures();
    const polar = fixtures.fixtures.find((fixture) => fixture.id === "high-latitude-longyearbyen");
    expect(polar).toBeDefined();
    const facts = await new AstrologyService(new MoonboundProductionAdapter()).calculateNatal(polar!.input);
    expect(facts.settings.house_system).toBe("W");
    expect(facts.status).toBe("partial");
    expect(facts.angles).toBeUndefined();
    expect(facts.houses).toBeUndefined();
    expect(facts.positions.every((position) => position.house === null)).toBe(true);
    expect(facts.missing_facts).toEqual(expect.arrayContaining(["angles", "houses"]));
    expect(facts.warnings.map((warning) => warning.code)).toEqual(
      expect.arrayContaining(["ANGLES_DISABLED_ACCURACY_GAP", "WHOLE_SIGN_UNAVAILABLE"])
    );
    expect(facts.warnings.map((warning) => warning.code)).not.toContain("HOUSES_DISABLED_ACCURACY_GAP");
    assertAstroFacts(facts);
  });

  it("returns Chiron and only the explicitly selected lunar node", async () => {
    const adapter = new MoonboundProductionAdapter();
    const baseRequest = {
      instant_utc: "1990-05-17T10:35:00Z",
      timezone: "UTC",
      latitude: 50.4501,
      longitude: 30.5234,
      settings: DEFAULT_SETTINGS
    } as const;

    const trueNode = await adapter.calculate(baseRequest);
    expect(trueNode.positions.map((position) => position.id)).toContain("chiron");
    expect(trueNode.positions.map((position) => position.id)).toContain("true_node");
    expect(trueNode.positions.map((position) => position.id)).not.toContain("mean_node");
    expect(trueNode.missing_facts).not.toContain("chiron");
    expect(trueNode.missing_facts).not.toContain("true_node");

    const meanNode = await adapter.calculate({
      ...baseRequest,
      settings: { ...DEFAULT_SETTINGS, node_mode: "mean" }
    });
    expect(meanNode.positions.map((position) => position.id)).toContain("mean_node");
    expect(meanNode.positions.map((position) => position.id)).not.toContain("true_node");
  });
});
