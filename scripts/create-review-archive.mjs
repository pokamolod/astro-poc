import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import {
  access,
  cp,
  mkdir,
  mkdtemp,
  readFile,
  readdir,
  rm,
  writeFile
} from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";

const projectRoot = process.cwd();
const projectName = "astro-poc";
const deliverablesDir = path.join(projectRoot, "deliverables");

const includedEntries = [
  "src",
  "tests",
  "reports",
  "artifacts",
  "reference",
  "schemas",
  "scripts",
  "package.json",
  "pnpm-lock.yaml",
  "pnpm-workspace.yaml",
  "README.md",
  "THIRD_PARTY_DATA.md",
  "tsconfig.json",
  "vitest.config.ts",
  ".node-version",
  ".gitignore"
];

const forbiddenSegments = new Set(["node_modules", ".local", ".git", "deliverables"]);
const secretPatterns = [
  { name: "private key", pattern: /-----BEGIN (?:RSA |EC |DSA |OPENSSH )?PRIVATE KEY-----/u },
  { name: "OpenAI-style API key", pattern: /\b(?:sk|rk)-[A-Za-z0-9_-]{20,}\b/u },
  { name: "AWS access key", pattern: /\bAKIA[0-9A-Z]{16}\b/u },
  { name: "Google API key", pattern: /\bAIza[0-9A-Za-z_-]{35}\b/u },
  { name: "GitHub token", pattern: /\bgh[opusr]_[A-Za-z0-9]{30,}\b/u },
  { name: "Slack token", pattern: /\bxox[baprs]-[A-Za-z0-9-]{20,}\b/u }
];

function runGit(args) {
  return execFileSync("git", args, {
    cwd: projectRoot,
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"]
  }).trim();
}

function normalizeRelative(filePath) {
  return path.relative(projectRoot, filePath).split(path.sep).join("/");
}

function isForbidden(filePath) {
  const relative = normalizeRelative(filePath);
  const segments = relative.split("/");
  if (segments.some((segment) => forbiddenSegments.has(segment))) {
    return true;
  }
  const name = segments.at(-1) ?? "";
  return name === ".env" || (name.startsWith(".env.") && name !== ".env.example");
}

async function listFiles(directory) {
  const entries = await readdir(directory, { withFileTypes: true });
  const files = [];
  for (const entry of entries) {
    const entryPath = path.join(directory, entry.name);
    if (entry.isDirectory()) {
      files.push(...(await listFiles(entryPath)));
    } else if (entry.isFile()) {
      files.push(entryPath);
    }
  }
  return files;
}

async function sha256(filePath) {
  const hash = createHash("sha256");
  hash.update(await readFile(filePath));
  return hash.digest("hex");
}

async function scanForSecrets(stagedRoot) {
  const files = await listFiles(stagedRoot);
  const findings = [];
  for (const filePath of files) {
    const relative = path.relative(stagedRoot, filePath).split(path.sep).join("/");
    const name = path.basename(filePath);
    if (name === ".env" || (name.startsWith(".env.") && name !== ".env.example")) {
      findings.push(`${relative}: forbidden environment file`);
      continue;
    }
    const content = await readFile(filePath, "utf8");
    for (const candidate of secretPatterns) {
      if (candidate.pattern.test(content)) {
        findings.push(`${relative}: ${candidate.name}`);
      }
    }
  }
  if (findings.length > 0) {
    throw new Error(`Secret scan failed:\n${findings.join("\n")}`);
  }
  return files.length;
}

async function main() {
  const dirty = runGit(["status", "--porcelain", "--untracked-files=all"]);
  if (dirty !== "") {
    throw new Error("Review archive requires a clean Git worktree so its commit hash describes the packaged source.");
  }

  const commit = runGit(["rev-parse", "HEAD"]);
  const shortCommit = commit.slice(0, 12);
  const commitTime = runGit(["show", "-s", "--format=%cI", "HEAD"]);
  const summary = JSON.parse(await readFile(path.join(projectRoot, "reports", "poc-summary.json"), "utf8"));
  const testReport = JSON.parse(await readFile(path.join(projectRoot, "reports", "vitest-results.json"), "utf8"));

  for (const entry of includedEntries) {
    await access(path.join(projectRoot, entry));
  }

  const temporaryParent = await mkdtemp(path.join(tmpdir(), "moonbound-review-"));
  const stagedRoot = path.join(temporaryParent, projectName);
  await mkdir(stagedRoot, { recursive: true });

  try {
    for (const entry of includedEntries) {
      const source = path.join(projectRoot, entry);
      const destination = path.join(stagedRoot, entry);
      await cp(source, destination, {
        recursive: true,
        filter: (candidate) => !isForbidden(candidate)
      });
    }

    const manifest = `# Moonbound AST-9 Review Package

- Git commit: \`${commit}\`
- Commit timestamp: \`${commitTime}\`
- Package generated: \`${new Date().toISOString()}\`
- Engine decision: **${summary.decision}**
- Schema-valid payloads: \`${summary.fixtures.schema_valid_payloads}\`
- Vitest: \`${testReport.numPassedTests}/${testReport.numTotalTests}\` tests passed

## Included evidence

- Source, tests and synthetic fixtures
- All generated reports, including raw \`accuracy.json\`, \`special-points.json\`, \`consumer-contracts.json\` and \`vitest-results.json\`
- 35 generated natal/transit/synastry payloads under \`artifacts/\`
- \`astro-facts-v0.2\` JSON Schema, the 38-fixture AST-29 Swiss golden set, AST-9 golden outputs and reference setup scripts
- Package manifest, frozen lockfile and TypeScript/Vitest configuration

## Deliberate exclusions

- \`node_modules/\`
- \`.local/\` (Swiss binary and ephemeris data)
- \`.git/\` (the exact commit hash is recorded above)
- \`.env\`, \`.env.*\`, logs and secrets

The package was created from an allowlist and passed a high-confidence credential-pattern scan. Swiss remains a local-only reference; run \`pnpm setup:reference\` before \`pnpm poc\` in a clean reviewer environment.
`;
    await writeFile(path.join(stagedRoot, "REVIEW_MANIFEST.md"), manifest, "utf8");
    const scannedFiles = await scanForSecrets(stagedRoot);

    await mkdir(deliverablesDir, { recursive: true });
    const archiveName = `${projectName}-AST-9-review-${shortCommit}.zip`;
    const archivePath = path.join(deliverablesDir, archiveName);
    const checksumPath = `${archivePath}.sha256`;
    await rm(archivePath, { force: true });
    await rm(checksumPath, { force: true });

    execFileSync("tar.exe", ["-a", "-c", "-f", archivePath, "-C", temporaryParent, projectName], {
      cwd: projectRoot,
      stdio: ["ignore", "pipe", "pipe"]
    });

    const checksum = await sha256(archivePath);
    await writeFile(checksumPath, `${checksum}  ${archiveName}\n`, "utf8");
    process.stdout.write(`${JSON.stringify({ archive: archivePath, sha256: checksum, commit, scanned_files: scannedFiles }, null, 2)}\n`);
  } finally {
    const expectedPrefix = `${path.resolve(tmpdir())}${path.sep}moonbound-review-`;
    const resolvedTemporaryParent = path.resolve(temporaryParent);
    if (!resolvedTemporaryParent.startsWith(expectedPrefix)) {
      throw new Error(`Refusing to remove unexpected staging path: ${resolvedTemporaryParent}`);
    }
    await rm(resolvedTemporaryParent, { recursive: true, force: true });
  }
}

await main();
