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
}

export const DEFAULT_SETTINGS: CalculationSettings = {
  zodiac: "tropical",
  coordinate_frame: "geocentric_apparent_ecliptic_of_date",
  house_system: "P",
  node_mode: "true",
  aspect_profile: "western-v0"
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

export type AspectType = "conjunction" | "opposition" | "trine" | "square" | "sextile";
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

export interface AstroFactsV01 {
  schema_version: "astro-facts-v0.1";
  context_type: ContextType;
  status: ResultStatus;
  engine: EngineMetadata;
  settings: CalculationSettings;
  subjects: NormalizedSubject[];
  as_of_utc?: string;
  horizon_days?: number;
  positions: FactPosition[];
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
  readonly capabilities: EngineCapabilities;
  calculate(request: EngineRequest): Promise<RawChart>;
}
