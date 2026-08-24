export interface RuntimeGateReport {
  expected: {
    node: "24.19.0";
    pnpm: "11.19.0";
    icu: "78.3";
    timezone_data: "2026b";
  };
  actual: {
    node: string;
    pnpm_user_agent: string;
    icu: string;
    timezone_data: string;
  };
  checks: Record<string, boolean>;
  pass: boolean;
}
export function runtimeGate(): RuntimeGateReport {
  const expected = {
    node: "24.19.0" as const,
    pnpm: "11.19.0" as const,
    icu: "78.3" as const,
    timezone_data: "2026b" as const
  };
  const actual = {
    node: process.versions.node,
    pnpm_user_agent: process.env.npm_config_user_agent ?? "unknown",
    icu: process.versions.icu ?? "unknown",
    timezone_data: process.versions.tz ?? "unknown"
  };
  const checks = {
    node: actual.node === expected.node,
    pnpm: actual.pnpm_user_agent.includes(`pnpm/${expected.pnpm}`),
    icu: actual.icu === expected.icu,
    timezone_data: actual.timezone_data === expected.timezone_data
  };
  return { expected, actual, checks, pass: Object.values(checks).every(Boolean) };
}
