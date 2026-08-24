import { createHash } from "node:crypto";

import { stableStringify } from "../domain/stable-json.js";
import type { BirthInput } from "../domain/types.js";
import { AstrologyService } from "../service.js";

export interface DeterminismReport {
  runs: 100;
  unique_hashes: number;
  canonical_sha256: string;
  pass: boolean;
}
export async function runDeterminismGate(input: BirthInput): Promise<DeterminismReport> {
  const service = new AstrologyService();
  const hashes = new Set<string>();
  for (let run = 0; run < 100; run += 1) {
    const facts = await service.calculateNatal(input);
    hashes.add(createHash("sha256").update(stableStringify(facts)).digest("hex"));
  }
  return {
    runs: 100,
    unique_hashes: hashes.size,
    canonical_sha256: [...hashes][0] ?? "",
    pass: hashes.size === 1
  };
}
