import { crossAspects, natalAspects, transitAspects } from "./domain/aspects.js";
import {
  assignHouse,
  degreeInSign,
  normalizeDegrees,
  signForLongitude,
  stableLongitudeRange
} from "./domain/math.js";
import {
  InputNormalizationError,
  normalizeBirthInput,
  sampleWindow,
  shiftInstant
} from "./domain/time.js";
import {
  DEFAULT_SETTINGS,
  type AstroEngineAdapter,
  type AstroFactsV02,
  type BirthInput,
  type CalculationSettings,
  type ExactPosition,
  type FactPosition,
  type NormalizedSubject,
  type RawChart,
  type RawPosition,
  type ResultStatus,
  type StructuredWarning
} from "./domain/types.js";
import { MoonboundProductionAdapter } from "./engines/production.js";

const TRANSIT_HORIZONS = [-1, 0, 1, 7, 30] as const;

function runtimeMetadata(): AstroFactsV02["engine"]["runtime"] {
  return {
    node: process.versions.node,
    icu: process.versions.icu ?? "unknown",
    tz: process.versions.tz ?? "unknown"
  };
}

function rawSubject(input: BirthInput): NormalizedSubject {
  const base: NormalizedSubject = {
    id: input.id,
    timezone: input.timezone,
    time_accuracy: input.time_accuracy,
    latitude: input.latitude,
    longitude: input.longitude
  };
  if (input.time_accuracy === "unknown") {
    base.local_date = input.local_date;
  } else {
    base.local_datetime = input.local_datetime;
  }
  return base;
}

function messageKey(message: StructuredWarning): string {
  return `${message.code}:${message.severity}:${message.message}:${message.affected_paths.join(",")}`;
}

function deduplicateMessages(messages: StructuredWarning[]): StructuredWarning[] {
  const seen = new Set<string>();
  const unique: StructuredWarning[] = [];
  for (const message of messages) {
    const key = messageKey(message);
    if (!seen.has(key)) {
      seen.add(key);
      unique.push(message);
    }
  }
  return unique;
}

function relevantRawPositions(raw: RawChart, settings: CalculationSettings): RawPosition[] {
  return raw.positions.filter((position) => {
    if (position.id === "true_node") {
      return settings.node_mode === "true";
    }
    if (position.id === "mean_node") {
      return settings.node_mode === "mean";
    }
    return true;
  });
}

function relevantMissingFacts(raw: RawChart, settings: CalculationSettings): string[] {
  const missing = raw.missing_facts.filter((fact) => {
    if (fact === "true_node") {
      return settings.node_mode === "true";
    }
    if (fact === "mean_node") {
      return settings.node_mode === "mean";
    }
    return true;
  });
  const selectedNode = settings.node_mode === "true" ? "true_node" : "mean_node";
  if (!raw.positions.some((position) => position.id === selectedNode)) {
    missing.push(selectedNode);
  }
  return [...new Set(missing)].sort();
}

function exactPositions(subjectId: string, raw: RawChart, settings: CalculationSettings): ExactPosition[] {
  return relevantRawPositions(raw, settings)
    .map((position) => ({
      subject_id: subjectId,
      id: position.id,
      precision: "exact" as const,
      longitude_deg: normalizeDegrees(position.longitude_deg),
      sign: signForLongitude(position.longitude_deg),
      degree_in_sign: degreeInSign(position.longitude_deg),
      speed_deg_per_day: position.speed_deg_per_day,
      retrograde: position.retrograde,
      house: assignHouse(position.longitude_deg, raw.houses)
    }))
    .sort((left, right) => left.id.localeCompare(right.id));
}

function rangePositions(
  subjectId: string,
  samples: RawChart[],
  settings: CalculationSettings
): FactPosition[] {
  const positionsByBody = new Map<string, RawPosition[]>();
  for (const sample of samples) {
    for (const position of relevantRawPositions(sample, settings)) {
      const values = positionsByBody.get(position.id) ?? [];
      values.push(position);
      positionsByBody.set(position.id, values);
    }
  }

  return [...positionsByBody.entries()]
    .map(([id, positions]) => {
      const longitudes = positions.map((position) => position.longitude_deg);
      const signs = new Set(longitudes.map(signForLongitude));
      const retrogrades = new Set(positions.map((position) => position.retrograde));
      const representative = positions[Math.floor(positions.length / 2)];
      return {
        subject_id: subjectId,
        id: id as RawPosition["id"],
        precision: "range" as const,
        longitude_range: stableLongitudeRange(longitudes),
        stable_sign: signs.size === 1 ? (signs.values().next().value ?? null) : null,
        speed_deg_per_day: representative?.speed_deg_per_day ?? null,
        retrograde: retrogrades.size === 1 ? (retrogrades.values().next().value ?? null) : null,
        house: null
      };
    })
    .sort((left, right) => left.id.localeCompare(right.id));
}

function mergeStatus(statuses: ResultStatus[]): ResultStatus {
  if (statuses.includes("failed")) {
    return "failed";
  }
  if (statuses.includes("partial")) {
    return "partial";
  }
  return "complete";
}

export class AstrologyService {
  constructor(readonly engine: AstroEngineAdapter = new MoonboundProductionAdapter()) {}

  private engineMetadata(): AstroFactsV02["engine"] {
    return {
      name: this.engine.id,
      version: this.engine.version,
      ephemeris_source: this.engine.ephemerisSource,
      data_versions: { ...this.engine.dataVersions },
      runtime: runtimeMetadata()
    };
  }

  private factSources(positions: FactPosition[]): AstroFactsV02["fact_sources"] {
    const sources: AstroFactsV02["fact_sources"] = {};
    for (const id of new Set(positions.map((position) => position.id))) {
      const source = this.engine.factSources[id];
      if (source !== undefined) {
        sources[id] = source;
      }
    }
    return sources;
  }

  private async rawAt(
    input: BirthInput,
    instantUtc: string,
    settings: CalculationSettings
  ): Promise<RawChart> {
    try {
      return await this.engine.calculate({
        instant_utc: instantUtc,
        timezone: input.timezone,
        latitude: input.latitude,
        longitude: input.longitude,
        settings
      });
    } catch (error) {
      return {
        status: "failed",
        positions: [],
        missing_facts: ["positions", "angles", "houses"],
        warnings: [],
        errors: [
          {
            code: "ENGINE_EXCEPTION",
            severity: "error",
            message: String(error),
            affected_paths: ["positions", "angles", "houses"]
          }
        ]
      };
    }
  }

  async calculateNatal(
    input: BirthInput,
    settings: CalculationSettings = DEFAULT_SETTINGS
  ): Promise<AstroFactsV02> {
    let normalized;
    try {
      normalized = normalizeBirthInput(input);
    } catch (error) {
      const warning =
        error instanceof InputNormalizationError
          ? error.warning
          : {
              code: "INPUT_NORMALIZATION_ERROR",
              severity: "error" as const,
              message: String(error),
              affected_paths: ["subjects"]
            };
      return {
        schema_version: "astro-facts-v0.2",
        context_type: "natal",
        status: "failed",
        engine: this.engineMetadata(),
        settings,
        subjects: [rawSubject(input)],
        positions: [],
        fact_sources: {},
        aspects: [],
        missing_facts: ["positions", "angles", "houses"],
        warnings: [],
        errors: [warning]
      };
    }

    if (input.time_accuracy !== "exact") {
      const instants = sampleWindow(normalized.window);
      const samples = await Promise.all(instants.map((instant) => this.rawAt(input, instant, settings)));
      const errors = deduplicateMessages(samples.flatMap((sample) => sample.errors));
      const warnings = deduplicateMessages([
        ...normalized.warnings,
        ...samples.flatMap((sample) => sample.warnings),
        {
          code: "RANGE_ASPECTS_OMITTED",
          severity: "warning",
          message: "Aspects that may change inside the birth-time window are omitted.",
          affected_paths: ["aspects"]
        }
      ]);
      const missing = [
        ...new Set([
          "angles",
          "houses",
          "time_sensitive_aspects",
          ...samples.flatMap((sample) => relevantMissingFacts(sample, settings))
        ])
      ].sort();
      const positions = rangePositions(input.id, samples, settings);
      return {
        schema_version: "astro-facts-v0.2",
        context_type: "natal",
        status: errors.length > 0 && samples.every((sample) => sample.status === "failed") ? "failed" : "partial",
        engine: this.engineMetadata(),
        settings,
        subjects: [normalized.subject],
        positions,
        fact_sources: this.factSources(positions),
        aspects: [],
        missing_facts: missing,
        warnings,
        errors
      };
    }

    const raw = await this.rawAt(input, normalized.representativeUtc, settings);
    const positions = exactPositions(input.id, raw, settings);
    const missing = relevantMissingFacts(raw, settings);
    const result: AstroFactsV02 = {
      schema_version: "astro-facts-v0.2",
      context_type: "natal",
      status: raw.status === "failed" ? "failed" : missing.length > 0 ? "partial" : "complete",
      engine: this.engineMetadata(),
      settings,
      subjects: [normalized.subject],
      positions,
      fact_sources: this.factSources(positions),
      aspects: natalAspects(input.id, positions, settings.special_point_orbs),
      missing_facts: missing,
      warnings: deduplicateMessages([...normalized.warnings, ...raw.warnings]),
      errors: raw.errors
    };
    if (raw.angles !== undefined) {
      result.angles = raw.angles;
    }
    if (raw.houses !== undefined) {
      result.houses = raw.houses;
    }
    return result;
  }

  async calculateSynastry(
    leftInput: BirthInput,
    rightInput: BirthInput,
    settings: CalculationSettings = DEFAULT_SETTINGS
  ): Promise<AstroFactsV02> {
    const [left, right] = await Promise.all([
      this.calculateNatal(leftInput, settings),
      this.calculateNatal(rightInput, settings)
    ]);
    const leftExact = left.positions.filter((position): position is ExactPosition => position.precision === "exact");
    const rightExact = right.positions.filter((position): position is ExactPosition => position.precision === "exact");
    const aspects =
      leftExact.length > 0 && rightExact.length > 0
        ? crossAspects(
            leftInput.id,
            leftExact,
            rightInput.id,
            rightExact,
            settings.special_point_orbs
          )
        : [];
    const missing = [...new Set([...left.missing_facts, ...right.missing_facts])].sort();
    const statuses = [left.status, right.status];
    if (aspects.length === 0 && (leftExact.length === 0 || rightExact.length === 0)) {
      missing.push("time_sensitive_synastry_aspects");
      statuses.push("partial");
    }
    return {
      schema_version: "astro-facts-v0.2",
      context_type: "synastry",
      status: mergeStatus(statuses),
      engine: this.engineMetadata(),
      settings,
      subjects: [...left.subjects, ...right.subjects],
      positions: [...left.positions, ...right.positions],
      fact_sources: { ...left.fact_sources, ...right.fact_sources },
      aspects,
      missing_facts: [...new Set(missing)].sort(),
      warnings: deduplicateMessages([...left.warnings, ...right.warnings]),
      errors: deduplicateMessages([...left.errors, ...right.errors])
    };
  }

  async calculateTransits(
    natalInput: BirthInput,
    asOfUtc: string,
    settings: CalculationSettings = DEFAULT_SETTINGS
  ): Promise<AstroFactsV02[]> {
    const natal = await this.calculateNatal(natalInput, settings);
    const natalExact = natal.positions.filter((position): position is ExactPosition => position.precision === "exact");

    return Promise.all(
      TRANSIT_HORIZONS.map(async (horizonDays) => {
        const instant = shiftInstant(asOfUtc, { hours: horizonDays * 24 });
        const [raw, futureRaw] = await Promise.all([
          this.rawAt(natalInput, instant, settings),
          this.rawAt(natalInput, shiftInstant(instant, { hours: 1 }), settings)
        ]);
        const transitPositions = exactPositions("transit", raw, settings);
        const missing = [...new Set([...natal.missing_facts, ...relevantMissingFacts(raw, settings)])].sort();
        const aspects =
          natalExact.length > 0
            ? transitAspects(
                natalInput.id,
                natalExact,
                transitPositions,
                relevantRawPositions(futureRaw, settings),
                settings.special_point_orbs
              )
            : [];
        return {
          schema_version: "astro-facts-v0.2",
          context_type: "transit",
          status: mergeStatus([
            natal.status,
            raw.status,
            missing.length > 0 ? "partial" : "complete"
          ]),
          engine: this.engineMetadata(),
          settings,
          subjects: natal.subjects,
          as_of_utc: instant,
          horizon_days: horizonDays,
          positions: transitPositions,
          fact_sources: this.factSources(transitPositions),
          aspects,
          missing_facts: missing,
          warnings: deduplicateMessages([...natal.warnings, ...raw.warnings, ...futureRaw.warnings]),
          errors: deduplicateMessages([...natal.errors, ...raw.errors, ...futureRaw.errors])
        };
      })
    );
  }
}
