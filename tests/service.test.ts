import { describe, expect, it } from "vitest";

import { assertAstroFacts } from "../src/domain/schema.js";
import { CircularAdapter } from "../src/engines/circular.js";
import { fixtureById, loadNatalFixtures, loadSynastryPairs } from "../src/fixtures.js";
import { AstrologyService } from "../src/service.js";

describe("AST-9 service", () => {
  const service = new AstrologyService(new CircularAdapter());

  it("processes all 20 natal fixtures with explicit expected outcomes", async () => {
    const fixtureSet = await loadNatalFixtures();
    for (const fixture of fixtureSet.fixtures) {
      const facts = await service.calculateNatal(fixture.input);
      assertAstroFacts(facts);
      if (fixture.expected_outcome === "DST_GAP") {
        expect(facts.status, fixture.id).toBe("failed");
        expect(facts.errors.map((error) => error.code), fixture.id).toContain("DST_GAP");
      } else {
        expect(facts.status, fixture.id).not.toBe("failed");
      }
    }
  });

  it("produces all five frozen transit horizons", async () => {
    const fixtureSet = await loadNatalFixtures();
    const fixture = fixtureById(fixtureSet.fixtures, "normal-kyiv");
    const transits = await service.calculateTransits(fixture.input, fixtureSet.as_of_utc);
    expect(transits.map((facts) => facts.horizon_days)).toEqual([-1, 0, 1, 7, 30]);
    for (const facts of transits) {
      expect(facts.context_type).toBe("transit");
      assertAstroFacts(facts);
    }
  });

  it("processes ten canonical synastry pairs", async () => {
    const fixtureSet = await loadNatalFixtures();
    const pairs = await loadSynastryPairs();
    expect(pairs).toHaveLength(10);
    for (const pair of pairs) {
      const left = fixtureById(fixtureSet.fixtures, pair.left);
      const right = fixtureById(fixtureSet.fixtures, pair.right);
      const facts = await service.calculateSynastry(left.input, right.input);
      expect(facts.subjects).toHaveLength(2);
      assertAstroFacts(facts);
    }
  });
});
