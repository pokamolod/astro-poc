import { execFile } from "node:child_process";
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

import type { Angles, BodyId, HouseCusp, HouseSystem, RawPosition } from "../domain/types.js";

export const SWETEST_VERSION = "v2.10.3final";

const PROJECT_ROOT = fileURLToPath(new URL("../../", import.meta.url));
const EXPECTED_FILES: Readonly<Record<string, string>> = {
  "swetest64.exe": "c44d29554927ad1ba44196b5b274904f012dacaa3b4797f7f4ae6a48618fc1c5",
  "ephe/sepl_18.se1": "20aa1c1d68d98895493aef8a4d67d596823309d55078f6d7a9bdbe0d0c7e8d80",
  "ephe/semo_18.se1": "1aca59fbd7f73d3882768a847890304261051c5ed965b952b4c9d7c5951833a4",
  "ephe/seas_18.se1": "df4e9a08186f91e2c91f454ee2d404bf5ecbe61500b2324c28d26e6da2076dc6"
};

const NAME_TO_BODY: Readonly<Record<string, BodyId>> = {
  sun: "sun",
  moon: "moon",
  mercury: "mercury",
  venus: "venus",
  mars: "mars",
  jupiter: "jupiter",
  saturn: "saturn",
  uranus: "uranus",
  neptune: "neptune",
  pluto: "pluto",
  chiron: "chiron",
  "true node": "true_node",
  "mean node": "mean_node"
};

export interface SwetestManifestFile {
  path: string;
  source: string;
  sha256: string;
  bytes: number;
}

export interface SwetestManifest {
  component: string;
  version: string;
  license: string;
  production_use: false;
  files: SwetestManifestFile[];
}

export interface SwissReferenceChart {
  instant_utc: string;
  positions: RawPosition[];
  angles?: Angles;
  houses?: HouseCusp[];
  warnings: string[];
}

export class SwetestReferenceError extends Error {
  readonly code: string;

  constructor(code: string, message: string) {
    super(message);
    this.name = "SwetestReferenceError";
    this.code = code;
  }
}

function sha256(bytes: Buffer): string {
  return createHash("sha256").update(bytes).digest("hex");
}

function execute(binary: string, args: string[]): Promise<{ stdout: string; stderr: string }> {
  return new Promise((resolve, reject) => {
    execFile(
      binary,
      args,
      { encoding: "utf8", maxBuffer: 4 * 1024 * 1024, windowsHide: true },
      (error, stdout, stderr) => {
        if (error !== null) {
          reject(
            new SwetestReferenceError(
              "SWETEST_EXECUTION_FAILED",
              `swetest failed (${error.message}): ${stderr || stdout}`.trim()
            )
          );
          return;
        }
        resolve({ stdout, stderr });
      }
    );
  });
}

function dateArgs(instantUtc: string): [string, string] {
  const date = new Date(instantUtc);
  if (Number.isNaN(date.getTime())) {
    throw new SwetestReferenceError("INVALID_REFERENCE_INSTANT", `Invalid UTC instant '${instantUtc}'.`);
  }
  const calendar = `-b${date.getUTCDate()}.${date.getUTCMonth() + 1}.${date.getUTCFullYear()}`;
  const clock = `-utc${date.getUTCHours().toString().padStart(2, "0")}:${date
    .getUTCMinutes()
    .toString()
    .padStart(2, "0")}:${date.getUTCSeconds().toString().padStart(2, "0")}`;
  return [calendar, clock];
}

function parseOutput(stdout: string, instantUtc: string): SwissReferenceChart {
  const positions: RawPosition[] = [];
  const houses: HouseCusp[] = [];
  const warnings: string[] = [];
  let asc: number | undefined;
  let mc: number | undefined;

  for (const rawLine of stdout.split(/\r?\n/u)) {
    const line = rawLine.trim();
    if (line.length === 0) {
      continue;
    }
    const columns = line.split(",").map((column) => column.trim());
    if (columns.length < 2) {
      warnings.push(line);
      continue;
    }
    const label = columns[0]?.toLowerCase() ?? "";
    const longitude = Number(columns[1]);
    const speed = Number(columns[2]);
    if (!Number.isFinite(longitude)) {
      warnings.push(line);
      continue;
    }

    const bodyId = NAME_TO_BODY[label];
    if (bodyId !== undefined) {
      positions.push({
        id: bodyId,
        longitude_deg: longitude,
        speed_deg_per_day: Number.isFinite(speed) ? speed : null,
        retrograde: Number.isFinite(speed) ? speed < -1e-7 : null
      });
      continue;
    }

    const houseMatch = /^house\s+(\d{1,2})$/u.exec(label);
    if (houseMatch !== null) {
      houses.push({ number: Number(houseMatch[1]), cusp_deg: longitude });
      continue;
    }
    if (label === "ascendant") {
      asc = longitude;
      continue;
    }
    if (label === "mc") {
      mc = longitude;
    }
  }

  positions.sort((left, right) => left.id.localeCompare(right.id));
  houses.sort((left, right) => left.number - right.number);
  if (positions.length !== Object.keys(NAME_TO_BODY).length) {
    const present = new Set(positions.map((position) => position.id));
    const missing = Object.values(NAME_TO_BODY).filter((body) => !present.has(body));
    throw new SwetestReferenceError(
      "SWETEST_INCOMPLETE_OUTPUT",
      `swetest omitted required reference bodies: ${missing.join(", ")}.`
    );
  }

  const chart: SwissReferenceChart = { instant_utc: instantUtc, positions, warnings };
  if (asc !== undefined && mc !== undefined && houses.length === 12) {
    chart.angles = { asc, mc };
    chart.houses = houses;
  } else {
    warnings.push("HOUSE_SYSTEM_UNAVAILABLE");
  }
  return chart;
}

export class SwetestReference {
  readonly id = "swetest";
  readonly version = SWETEST_VERSION;
  readonly productionUse = false;
  readonly installRoot: string;

  constructor(installRoot = path.join(PROJECT_ROOT, ".local", "swisseph")) {
    this.installRoot = installRoot;
  }

  async verifyInstall(): Promise<SwetestManifest> {
    const manifestPath = path.join(this.installRoot, "manifest.json");
    let manifest: SwetestManifest;
    try {
      const manifestJson = (await readFile(manifestPath, "utf8")).replace(/^\uFEFF/u, "");
      manifest = JSON.parse(manifestJson) as SwetestManifest;
    } catch (error) {
      throw new SwetestReferenceError(
        "SWETEST_REFERENCE_MISSING",
        `Local Swiss reference is unavailable at '${manifestPath}': ${String(error)}`
      );
    }
    if (manifest.version !== SWETEST_VERSION) {
      throw new SwetestReferenceError(
        "SWETEST_VERSION_MISMATCH",
        `Expected ${SWETEST_VERSION}, found ${manifest.version}.`
      );
    }

    for (const [relativePath, expectedHash] of Object.entries(EXPECTED_FILES)) {
      const absolutePath = path.join(this.installRoot, ...relativePath.split("/"));
      let bytes: Buffer;
      try {
        bytes = await readFile(absolutePath);
      } catch (error) {
        throw new SwetestReferenceError(
          "SWETEST_REFERENCE_MISSING",
          `Required reference file '${relativePath}' is unavailable: ${String(error)}`
        );
      }
      const actualHash = sha256(bytes);
      if (actualHash !== expectedHash) {
        throw new SwetestReferenceError(
          "SWETEST_HASH_MISMATCH",
          `SHA-256 mismatch for '${relativePath}': expected ${expectedHash}, got ${actualHash}.`
        );
      }
    }
    return manifest;
  }

  async calculate(
    instantUtc: string,
    latitude: number,
    longitude: number,
    houseSystem: HouseSystem = "P"
  ): Promise<SwissReferenceChart> {
    await this.verifyInstall();
    const [calendar, clock] = dateArgs(instantUtc);
    const binary = path.join(this.installRoot, "swetest64.exe");
    const ephe = path.join(this.installRoot, "ephe");
    const args = [
      calendar,
      clock,
      "-p0123456789Dtm",
      "-fPls",
      "-g,",
      "-head",
      "-eswe",
      "-speed",
      `-edir${ephe}`,
      `-house${longitude},${latitude},${houseSystem}`
    ];
    const { stdout, stderr } = await execute(binary, args);
    const chart = parseOutput(stdout, instantUtc);
    const stderrWarnings = stderr
      .split(/\r?\n/u)
      .map((line) => line.trim())
      .filter((line) => line.length > 0);
    chart.warnings.push(...stderrWarnings);
    if (chart.warnings.some((warning) => /house method .* failed/iu.test(warning))) {
      delete chart.houses;
      if (!chart.warnings.includes("HOUSE_SYSTEM_UNAVAILABLE")) {
        chart.warnings.push("HOUSE_SYSTEM_UNAVAILABLE");
      }
    }
    return chart;
  }
}
