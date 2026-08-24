import { createHash } from "node:crypto";

import { describe, expect, it } from "vitest";

import { stableStringify } from "../src/domain/stable-json.js";
import { fixtureById, loadNatalFixtures } from "../src/fixtures.js";
import { AstrologyService } from "../src/service.js";

describe("determinism", () => {
  it("produces one canonical JSON hash across 100 runs", async () => {
    const fixtures = await loadNatalFixtures();
    const input = fixtureById(fixtures.fixtures, "normal-kyiv").input;
    const service = new AstrologyService();
    const hashes = new Set<string>();
    for (let run = 0; run < 100; run += 1) {
      const facts = await service.calculateNatal(input);
      hashes.add(createHash("sha256").update(stableStringify(facts)).digest("hex"));
    }
    expect(hashes.size).toBe(1);
  }, 30_000);
});
