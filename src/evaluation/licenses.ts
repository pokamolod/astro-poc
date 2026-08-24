import { readFile, readdir } from "node:fs/promises";
import path from "node:path";

interface PackageJson {
  name?: string;
  version?: string;
  license?: string | { type?: string };
  licenses?: Array<string | { type?: string }>;
  dependencies?: Record<string, string>;
  devDependencies?: Record<string, string>;
}
export interface LicenseInventoryItem {
  name: string;
  version: string;
  license: string;
  direct: boolean;
  scope: "production" | "development" | "transitive";
  assessment: "allowed" | "review" | "prohibited";
}

export interface LicenseAuditReport {
  packages: LicenseInventoryItem[];
  summary: {
    total: number;
    allowed: number;
    review: number;
    prohibited: number;
  };
  swiss_reference: {
    version: "v2.10.3final";
    license: "AGPL-3.0-or-later OR Swiss Ephemeris Professional License";
    production_use: false;
    isolated_under_ignored_local_directory: true;
  };
  external_data: Array<{
    name: string;
    version: string;
    provider: string;
    scope: "production-data";
    assessment: "legal-review-required";
    rights_status: "unresolved-no-dataset-specific-license-found";
    dataset_specific_license_found: false;
    final_legal_review_required: true;
    runtime_network_use: false;
    basis: string;
    attribution: string;
    source_urls: string[];
  }>;
  external_data_release_gate_pass: boolean;
  production_gate_pass: boolean;
}

function licenseText(packageJson: PackageJson): string {
  if (typeof packageJson.license === "string") {
    return packageJson.license;
  }
  if (packageJson.license?.type !== undefined) {
    return packageJson.license.type;
  }
  if (packageJson.licenses !== undefined) {
    return packageJson.licenses
      .map((entry) => (typeof entry === "string" ? entry : (entry.type ?? "UNKNOWN")))
      .join(" OR ");
  }
  return "UNKNOWN";
}

function assess(license: string): LicenseInventoryItem["assessment"] {
  const normalized = license.toUpperCase();
  if (normalized.includes("AGPL") || normalized.includes("SSPL")) {
    return "prohibited";
  }
  if (
    normalized === "UNKNOWN" ||
    normalized.includes("UNLICENSED") ||
    normalized.includes("SEE LICENSE") ||
    (/\bGPL-/u.test(normalized) && !normalized.includes("LGPL") && !normalized.includes(" OR MIT"))
  ) {
    return "review";
  }
  return "allowed";
}

async function maybeReadPackageJson(directory: string): Promise<PackageJson | null> {
  try {
    return JSON.parse(await readFile(path.join(directory, "package.json"), "utf8")) as PackageJson;
  } catch {
    return null;
  }
}

async function packageDirectories(nodeModulesDirectory: string): Promise<string[]> {
  const result: string[] = [];
  let entries;
  try {
    entries = await readdir(nodeModulesDirectory, { withFileTypes: true });
  } catch {
    return result;
  }
  for (const entry of entries) {
    if (entry.name === ".bin") {
      continue;
    }
    const entryPath = path.join(nodeModulesDirectory, entry.name);
    if (entry.name.startsWith("@")) {
      let scopedEntries;
      try {
        scopedEntries = await readdir(entryPath, { withFileTypes: true });
      } catch {
        continue;
      }
      for (const scopedEntry of scopedEntries) {
        result.push(path.join(entryPath, scopedEntry.name));
      }
    } else {
      result.push(entryPath);
    }
  }
  return result;
}

export async function runLicenseAudit(): Promise<LicenseAuditReport> {
  const rootPackage = JSON.parse(await readFile(path.resolve("package.json"), "utf8")) as PackageJson;
  const productionDirect = new Set(Object.keys(rootPackage.dependencies ?? {}));
  const developmentDirect = new Set(Object.keys(rootPackage.devDependencies ?? {}));
  const pnpmStore = path.resolve("node_modules", ".pnpm");
  const storeEntries = await readdir(pnpmStore, { withFileTypes: true });
  const packages = new Map<string, LicenseInventoryItem>();

  for (const storeEntry of storeEntries) {
    if (!storeEntry.isDirectory()) {
      continue;
    }
    const directories = await packageDirectories(path.join(pnpmStore, storeEntry.name, "node_modules"));
    for (const directory of directories) {
      const packageJson = await maybeReadPackageJson(directory);
      if (packageJson?.name === undefined || packageJson.version === undefined) {
        continue;
      }
      const key = `${packageJson.name}@${packageJson.version}`;
      const license = licenseText(packageJson);
      const isProductionDirect = productionDirect.has(packageJson.name);
      const isDevelopmentDirect = developmentDirect.has(packageJson.name);
      packages.set(key, {
        name: packageJson.name,
        version: packageJson.version,
        license,
        direct: isProductionDirect || isDevelopmentDirect,
        scope: isProductionDirect ? "production" : isDevelopmentDirect ? "development" : "transitive",
        assessment: assess(license)
      });
    }
  }

  const inventory = [...packages.values()].sort((left, right) => {
    const byName = left.name.localeCompare(right.name);
    return byName === 0 ? left.version.localeCompare(right.version) : byName;
  });
  const summary = {
    total: inventory.length,
    allowed: inventory.filter((item) => item.assessment === "allowed").length,
    review: inventory.filter((item) => item.assessment === "review").length,
    prohibited: inventory.filter((item) => item.assessment === "prohibited").length
  };
  const externalData: LicenseAuditReport["external_data"] = [
    {
      name: "2060 Chiron state-vector anchors",
      version: "Horizons API 1.2 / JPL#171 / DE441 / SB441-N16",
      provider: "NASA/JPL Solar System Dynamics",
      scope: "production-data",
      assessment: "legal-review-required",
      rights_status: "unresolved-no-dataset-specific-license-found",
      dataset_specific_license_found: false,
      final_legal_review_required: true,
      runtime_network_use: false,
      basis:
        "The pinned Horizons response and API documentation identify the provider, computation model and fair-use rules but do not state a dataset-specific reuse license. NASA's general science-data guidance distinguishes NASA-led mission data from all other data and explicitly tells users to validate source rights for the latter. Therefore CC0 is not inferred for these JPL-computed vectors; attribution is retained and commercial release requires final legal review or written rights clarification.",
      attribution: "Chiron state vectors computed by NASA/JPL Horizons; target solution JPL#171, DE441.",
      source_urls: [
        "https://ssd.jpl.nasa.gov/api/horizons.api",
        "https://ssd-api.jpl.nasa.gov/doc/horizons.html",
        "https://ssd-api.jpl.nasa.gov/",
        "https://science.data.nasa.gov/about/license"
      ]
    }
  ];
  return {
    packages: inventory,
    summary,
    swiss_reference: {
      version: "v2.10.3final",
      license: "AGPL-3.0-or-later OR Swiss Ephemeris Professional License",
      production_use: false,
      isolated_under_ignored_local_directory: true
    },
    external_data: externalData,
    external_data_release_gate_pass: externalData.every(
      (item) => item.assessment !== "legal-review-required"
    ),
    production_gate_pass: summary.review === 0 && summary.prohibited === 0
  };
}
