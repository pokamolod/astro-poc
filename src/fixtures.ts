import { readFile } from "node:fs/promises";
import { resolve } from "node:path";

import type { BirthInput } from "./domain/types.js";

export interface NatalFixture {
  id: string;
  category: "normal" | "dst" | "date-boundary" | "high-latitude" | "historical-timezone" | "unknown-time";
  expected_outcome: "facts" | "DST_GAP";
  input: BirthInput;
}
export interface NatalFixtureSet {
  as_of_utc: string;
  fixtures: NatalFixture[];
}

export interface SynastryPair {
  id: string;
  left: string;
  right: string;
}

export async function loadNatalFixtures(): Promise<NatalFixtureSet> {
  const path = resolve(process.cwd(), "tests", "fixtures", "natal-cases.json");
  return JSON.parse(await readFile(path, "utf8")) as NatalFixtureSet;
}

export async function loadSynastryPairs(): Promise<SynastryPair[]> {
  const path = resolve(process.cwd(), "tests", "fixtures", "synastry-pairs.json");
  const document = JSON.parse(await readFile(path, "utf8")) as { pairs: SynastryPair[] };
  return document.pairs;
}

export function fixtureById(fixtures: NatalFixture[], id: string): NatalFixture {
  const fixture = fixtures.find((candidate) => candidate.id === id);
  if (fixture === undefined) {
    throw new Error(`Unknown natal fixture '${id}'.`);
  }
  return fixture;
}
