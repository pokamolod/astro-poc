import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";

import { assertAstroFacts } from "./domain/schema.js";
import type { BirthInput } from "./domain/types.js";
import { runPerformanceBenchmark } from "./evaluation/benchmark.js";
import { runPoc } from "./evaluation/poc.js";
import { fixtureById, loadNatalFixtures } from "./fixtures.js";
import { AstrologyService } from "./service.js";

async function factsCommand(inputPath?: string): Promise<void> {
  let input: BirthInput;
  if (inputPath === undefined) {
    const fixtures = await loadNatalFixtures();
    input = fixtureById(fixtures.fixtures, "normal-kyiv").input;
  } else {
    input = JSON.parse(await readFile(path.resolve(inputPath), "utf8")) as BirthInput;
  }
  const facts = await new AstrologyService().calculateNatal(input);
  assertAstroFacts(facts);
  console.log(JSON.stringify(facts, null, 2));
}

async function benchmarkCommand(): Promise<void> {
  const report = await runPerformanceBenchmark();
  await mkdir(path.resolve("reports"), { recursive: true });
  await writeFile(path.resolve("reports", "performance.json"), `${JSON.stringify(report, null, 2)}\n`, "utf8");
  console.log(JSON.stringify(report, null, 2));
}

async function main(): Promise<void> {
  const command = process.argv[2] ?? "poc";
  if (command === "facts") {
    await factsCommand(process.argv[3]);
    return;
  }
  if (command === "benchmark") {
    await benchmarkCommand();
    return;
  }
  if (command !== "poc") {
    throw new Error(`Unknown command '${command}'. Use poc, facts [input.json], or benchmark.`);
  }
  const result = await runPoc();
  console.log(`AST-9 decision: ${result.decision}`);
  console.log(`Reports: ${path.resolve("reports")}`);
  if (result.decision === "No-Go") {
    process.exitCode = 1;
  }
}

await main();
