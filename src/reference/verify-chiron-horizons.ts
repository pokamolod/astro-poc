import { createHash } from "node:crypto";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";

import {
  CHIRON_DATA_PROVENANCE,
  CHIRON_HORIZONS_QUERY,
  CHIRON_STATE_ANCHORS,
  type ChironStateAnchor
} from "../data/chiron-jpl171.js";

const parameters = new URLSearchParams(CHIRON_HORIZONS_QUERY);

interface HorizonsResponse {
  signature?: { source?: string; version?: string };
  result?: string;
  error?: string;
}

function parseNumber(value: string): number {
  const result = Number(value);
  if (!Number.isFinite(result)) {
    throw new Error(`Invalid Horizons number '${value}'.`);
  }
  return result;
}

function parseAnchors(result: string): ChironStateAnchor[] {
  const start = result.indexOf("$$SOE");
  const end = result.indexOf("$$EOE");
  if (start < 0 || end <= start) {
    throw new Error("Horizons response has no valid $$SOE/$$EOE vector block.");
  }
  const block = result.slice(start, end);
  const pattern = /^(\d+\.\d+)\s*=.*\r?\n\s*X\s*=\s*([+\-\d.E]+)\s+Y\s*=\s*([+\-\d.E]+)\s+Z\s*=\s*([+\-\d.E]+)\r?\n\s*VX\s*=\s*([+\-\d.E]+)\s+VY\s*=\s*([+\-\d.E]+)\s+VZ\s*=\s*([+\-\d.E]+)/gmu;
  return [...block.matchAll(pattern)].map((match) => ({
    jd_tdb: parseNumber(match[1]!),
    x: parseNumber(match[2]!),
    y: parseNumber(match[3]!),
    z: parseNumber(match[4]!),
    vx: parseNumber(match[5]!),
    vy: parseNumber(match[6]!),
    vz: parseNumber(match[7]!)
  }));
}

const url = `${CHIRON_DATA_PROVENANCE.source}?${parameters.toString()}`;
const response = await fetch(url, {
  headers: { Accept: "application/json" }
});
if (!response.ok) {
  throw new Error(`Horizons returned HTTP ${response.status}.`);
}
const payload = (await response.json()) as HorizonsResponse;
if (payload.error !== undefined || payload.result === undefined) {
  throw new Error(payload.error ?? "Horizons response omitted result text.");
}
if (payload.signature?.version !== CHIRON_DATA_PROVENANCE.api_version) {
  throw new Error(
    `Horizons API version changed: expected ${CHIRON_DATA_PROVENANCE.api_version}, received ${payload.signature?.version ?? "missing"}.`
  );
}
for (const requiredMarker of [
  `source: ${CHIRON_DATA_PROVENANCE.target_solution}`,
  `source: ${CHIRON_DATA_PROVENANCE.planetary_ephemeris}`,
  `source: ${CHIRON_DATA_PROVENANCE.small_perturbers}`
]) {
  if (!payload.result.includes(requiredMarker)) {
    throw new Error(`Horizons metadata changed or omitted '${requiredMarker}'.`);
  }
}

const downloaded = parseAnchors(payload.result);
const checksum = createHash("sha256").update(JSON.stringify(downloaded)).digest("hex");
const exactMatch = JSON.stringify(downloaded) === JSON.stringify(CHIRON_STATE_ANCHORS);
if (!exactMatch || checksum !== CHIRON_DATA_PROVENANCE.canonical_anchors_sha256) {
  const differences = downloaded.flatMap((anchor, index) => {
    const pinned = CHIRON_STATE_ANCHORS[index];
    if (pinned === undefined) {
      return [`anchor[${index}] is missing from the pinned set`];
    }
    return (Object.keys(anchor) as Array<keyof ChironStateAnchor>)
      .filter((key) => anchor[key] !== pinned[key])
      .map((key) => `anchor[${index}].${key}: pinned=${pinned[key]}, downloaded=${anchor[key]}`);
  });
  throw new Error(
    `Pinned Chiron anchors differ from current Horizons output: downloaded SHA-256 ${checksum}. ${differences.slice(0, 10).join("; ")} Review the upstream solution before updating.`
  );
}

const verification = {
  verified: true,
  verified_at_utc: new Date().toISOString(),
  source: payload.signature?.source,
  api_version: payload.signature?.version,
  target_solution: CHIRON_DATA_PROVENANCE.target_solution,
  planetary_ephemeris: CHIRON_DATA_PROVENANCE.planetary_ephemeris,
  small_perturbers: CHIRON_DATA_PROVENANCE.small_perturbers,
  query_parameters: CHIRON_HORIZONS_QUERY,
  expected_response_markers: CHIRON_DATA_PROVENANCE.expected_response_markers,
  anchors: downloaded.length,
  canonical_anchors_sha256: checksum,
  exact_value_match: exactMatch,
  rights_status: CHIRON_DATA_PROVENANCE.rights_status,
  final_legal_review_required: CHIRON_DATA_PROVENANCE.final_legal_review_required
};
const reportPath = path.resolve("reports", "chiron-source-verification.json");
await mkdir(path.dirname(reportPath), { recursive: true });
await writeFile(reportPath, `${JSON.stringify(verification, null, 2)}\n`, "utf8");
console.log(JSON.stringify(verification, null, 2));
