export const BODY_IDS = [
  "sun",
  "moon",
  "mercury",
  "venus",
  "mars",
  "jupiter",
  "saturn",
  "uranus",
  "neptune",
  "pluto",
  "chiron",
  "true_node",
  "mean_node"
] as const;

export type BodyId = (typeof BODY_IDS)[number];

export const SIGNS = [
  "aries",
  "taurus",
  "gemini",
  "cancer",
  "leo",
  "virgo",
  "libra",
  "scorpio",
  "sagittarius",
  "capricorn",
  "aquarius",
  "pisces"
] as const;

export type ZodiacSign = (typeof SIGNS)[number];
export type HouseSystem = "P" | "W";
export type NodeMode = "true" | "mean";
export type ContextType = "natal" | "transit" | "synastry";
export type ResultStatus = "complete" | "partial" | "failed";
export type WarningSeverity = "info" | "warning" | "error";
export type AspectType = "conjunction" | "opposition" | "trine" | "square" | "sextile";

export interface AspectOrbConfig {
  conjunction: number;
  opposition: number;
  trine: number;
  square: number;
  sextile: number;
}

export const DEFAULT_SPECIAL_POINT_ORBS: AspectOrbConfig = {
  conjunction: 5,
  opposition: 5,
  trine: 4,
  square: 4,
  sextile: 3
};

export interface Coordinates {
  latitude: number;
  longitude: number;
}

interface BirthInputBase extends Coordinates {
  id: string;
  timezone: string;
}

export interface ExactBirthInput extends BirthInputBase {
  time_accuracy: "exact";
  local_datetime: string;
  disambiguation?: "earlier" | "later";
}

export interface ApproximateBirthInput extends BirthInputBase {
  time_accuracy: "approximate";
  local_datetime: string;
  uncertainty_minutes: number;
  disambiguation?: "earlier" | "later";
}

export interface UnknownBirthInput extends BirthInputBase {
  time_accuracy: "unknown";
  local_date: string;
}

export type BirthInput = ExactBirthInput | ApproximateBirthInput | UnknownBirthInput;

export interface CalculationSettings {
  zodiac: "tropical";
  coordinate_frame: "geocentric_apparent_ecliptic_of_date";
  house_system: HouseSystem;
  node_mode: NodeMode;
  aspect_profile: "western-v0";
  special_point_orbs: AspectOrbConfig;
}

export const DEFAULT_SETTINGS: CalculationSettings = {
  zodiac: "tropical",
  coordinate_frame: "geocentric_apparent_ecliptic_of_date",
  house_system: "W",
  node_mode: "true",
  aspect_profile: "western-v0",
  special_point_orbs: DEFAULT_SPECIAL_POINT_ORBS
};

export interface StructuredWarning {
  code: string;
  severity: WarningSeverity;
  message: string;
  affected_paths: string[];
}

export interface TimeWindow {
  start_utc: string;
  end_utc: string;
  representative_utc: string;
}

export interface NormalizedSubject extends Coordinates {
  id: string;
  timezone: string;
  time_accuracy: BirthInput["time_accuracy"];
  local_datetime?: string;
  local_date?: string;
  utc_datetime?: string;
  time_window?: TimeWindow;
}

export interface ExactPosition {
  subject_id: string;
  id: BodyId;
  precision: "exact";
  longitude_deg: number;
  sign: ZodiacSign;
  degree_in_sign: number;
  speed_deg_per_day: number | null;
  retrograde: boolean | null;
  house: number | null;
}

export interface RangePosition {
  subject_id: string;
  id: BodyId;
  precision: "range";
  longitude_range: {
    start_deg: number;
    end_deg: number;
    wraps_zero: boolean;
  };
  stable_sign: ZodiacSign | null;
  speed_deg_per_day: number | null;
  retrograde: boolean | null;
  house: null;
}

export type FactPosition = ExactPosition | RangePosition;

export interface Angles {
  asc: number;
  mc: number;
}

export interface HouseCusp {
  number: number;
  cusp_deg: number;
}

export type AspectPhase = "applying" | "separating" | "exact" | "indeterminate";

export interface AspectFact {
  from_subject: string;
  from: BodyId | "asc" | "mc";
  to_subject: string;
  to: BodyId | "asc" | "mc";
  type: AspectType;
  orb_deg: number;
  phase?: AspectPhase;
}

export interface EngineMetadata {
  name: string;
  version: string;
  ephemeris_source: string;
  data_versions: Record<string, string>;
  runtime: {
    node: string;
    icu: string;
    tz: string;
  };
}

export interface FactSourceMetadata {
  source_id: string;
  model_version: string;
  data_version: string;
  validation_uncertainty_deg: number | null;
  rights_status:
    | "permissive-software"
    | "independent-equation-implementation"
    | "external-data-legal-review-required";
}

export interface AstroFactsV02 {
  schema_version: "astro-facts-v0.2";
  context_type: ContextType;
  status: ResultStatus;
  engine: EngineMetadata;
  settings: CalculationSettings;
  subjects: NormalizedSubject[];
  as_of_utc?: string;
  horizon_days?: number;
  positions: FactPosition[];
  fact_sources: Partial<Record<BodyId, FactSourceMetadata>>;
  angles?: Angles;
  houses?: HouseCusp[];
  aspects: AspectFact[];
  missing_facts: string[];
  warnings: StructuredWarning[];
  errors: StructuredWarning[];
}

export interface RawPosition {
  id: BodyId;
  longitude_deg: number;
  speed_deg_per_day: number | null;
  retrograde: boolean | null;
}

export interface RawChart {
  status: ResultStatus;
  positions: RawPosition[];
  angles?: Angles;
  houses?: HouseCusp[];
  missing_facts: string[];
  warnings: StructuredWarning[];
  errors: StructuredWarning[];
}

export interface EngineCapabilities {
  positions: BodyId[];
  angles: boolean;
  houses: HouseSystem[];
  true_node: boolean;
  mean_node: boolean;
  chiron: boolean;
}

export interface EngineRequest extends Coordinates {
  instant_utc: string;
  timezone: string;
  settings: CalculationSettings;
}

export interface AstroEngineAdapter {
  readonly id: string;
  readonly version: string;
  readonly ephemerisSource: string;
  readonly dataVersions: Readonly<Record<string, string>>;
  readonly factSources: Readonly<Partial<Record<BodyId, FactSourceMetadata>>>;
  readonly capabilities: EngineCapabilities;
  calculate(request: EngineRequest): Promise<RawChart>;
}
