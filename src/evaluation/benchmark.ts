import { performance } from "node:perf_hooks";

import { DEFAULT_SETTINGS } from "../domain/types.js";
import type { AstroEngineAdapter, EngineRequest } from "../domain/types.js";
import { MoonboundProductionAdapter } from "../engines/production.js";

const WARM_RUNS = 100;
const WARMUP_RUNS = 10;
const COLD_PROXY_RUNS = 10;
const WARM_P95_GATE_MS = 200;

export interface DurationStats {
  runs: number;
  min_ms: number;
  mean_ms: number;
  p50_ms: number;
  p95_ms: number;
  p99_ms: number;
  max_ms: number;
}
export interface PerformanceReport {
  adapter: string;
  methodology: {
    cold: string;
    warm: string;
    exclusions: string[];
  };
  cold_first_call_proxy: DurationStats;
  warm_engine_only: DurationStats;
  gate: {
    warm_p95_limit_ms: number;
    actual_ms: number;
    pass: boolean;
  };
}

const request: EngineRequest = {
  instant_utc: "1990-05-17T11:35:00Z",
  timezone: "Europe/Kyiv",
  latitude: 50.4501,
  longitude: 30.5234,
  settings: DEFAULT_SETTINGS
};

function rounded(value: number): number {
  return Number(value.toFixed(4));
}

function percentile(sorted: number[], fraction: number): number {
  if (sorted.length === 0) {
    return 0;
  }
  const index = Math.max(0, Math.ceil(sorted.length * fraction) - 1);
  return sorted[index] ?? sorted[sorted.length - 1] ?? 0;
}

function stats(values: number[]): DurationStats {
  const sorted = [...values].sort((left, right) => left - right);
  const sum = sorted.reduce((total, value) => total + value, 0);
  return {
    runs: sorted.length,
    min_ms: rounded(sorted[0] ?? 0),
    mean_ms: rounded(sum / Math.max(1, sorted.length)),
    p50_ms: rounded(percentile(sorted, 0.5)),
    p95_ms: rounded(percentile(sorted, 0.95)),
    p99_ms: rounded(percentile(sorted, 0.99)),
    max_ms: rounded(sorted[sorted.length - 1] ?? 0)
  };
}

async function measure(adapter: AstroEngineAdapter): Promise<number> {
  const start = performance.now();
  await adapter.calculate(request);
  return performance.now() - start;
}

export async function runPerformanceBenchmark(): Promise<PerformanceReport> {
  const coldDurations: number[] = [];
  for (let index = 0; index < COLD_PROXY_RUNS; index += 1) {
    coldDurations.push(await measure(new MoonboundProductionAdapter()));
  }

  const adapter = new MoonboundProductionAdapter();
  for (let index = 0; index < WARMUP_RUNS; index += 1) {
    await adapter.calculate(request);
  }
  const warmDurations: number[] = [];
  for (let index = 0; index < WARM_RUNS; index += 1) {
    warmDurations.push(await measure(adapter));
  }

  const cold = stats(coldDurations);
  const warm = stats(warmDurations);
  return {
    adapter: adapter.id,
    methodology: {
      cold: "Ten first-call proxies using a newly constructed adapter; modules are already loaded in this process.",
      warm: "Ten unmeasured warmups followed by 100 sequential engine-only calculations.",
      exclusions: ["file I/O", "Swiss reference CLI", "geocoding", "network", "report serialization"]
    },
    cold_first_call_proxy: cold,
    warm_engine_only: warm,
    gate: {
      warm_p95_limit_ms: WARM_P95_GATE_MS,
      actual_ms: warm.p95_ms,
      pass: warm.p95_ms <= WARM_P95_GATE_MS
    }
  };
}
