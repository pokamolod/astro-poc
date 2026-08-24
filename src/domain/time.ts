import { Temporal } from "@js-temporal/polyfill";

import type {
  BirthInput,
  NormalizedSubject,
  StructuredWarning,
  TimeWindow
} from "./types.js";

export class InputNormalizationError extends Error {
  readonly warning: StructuredWarning;

  constructor(code: string, message: string, affectedPaths: string[]) {
    super(message);
    this.name = "InputNormalizationError";
    this.warning = {
      code,
      severity: "error",
      message,
      affected_paths: affectedPaths
    };
  }
}
export interface NormalizedBirth {
  subject: NormalizedSubject;
  representativeUtc: string;
  window: TimeWindow;
  warnings: StructuredWarning[];
}

function assertCoordinates(input: BirthInput): void {
  if (!Number.isFinite(input.latitude) || input.latitude < -90 || input.latitude > 90) {
    throw new InputNormalizationError(
      "INVALID_LATITUDE",
      `Latitude must be between -90 and 90; received ${input.latitude}.`,
      ["subject.latitude"]
    );
  }

  if (!Number.isFinite(input.longitude) || input.longitude < -180 || input.longitude > 180) {
    throw new InputNormalizationError(
      "INVALID_LONGITUDE",
      `Longitude must be between -180 and 180; received ${input.longitude}.`,
      ["subject.longitude"]
    );
  }
}

function toUtcString(instant: Temporal.Instant): string {
  return instant.toString({ smallestUnit: "second" });
}

function plainToZoned(
  plain: Temporal.PlainDateTime,
  timezone: string,
  disambiguation: "earlier" | "later" | "compatible" | "reject"
): Temporal.ZonedDateTime {
  return plain.toZonedDateTime(timezone, { disambiguation });
}

function resolveLocalDateTime(
  localDatetime: string,
  timezone: string,
  requestedDisambiguation?: "earlier" | "later"
): Temporal.ZonedDateTime {
  let plain: Temporal.PlainDateTime;
  try {
    plain = Temporal.PlainDateTime.from(localDatetime);
  } catch (error) {
    throw new InputNormalizationError(
      "INVALID_LOCAL_DATETIME",
      `Invalid ISO local datetime '${localDatetime}': ${String(error)}`,
      ["subject.local_datetime"]
    );
  }

  let earlier: Temporal.ZonedDateTime;
  let later: Temporal.ZonedDateTime;
  try {
    earlier = plainToZoned(plain, timezone, "earlier");
    later = plainToZoned(plain, timezone, "later");
  } catch (error) {
    throw new InputNormalizationError(
      "INVALID_TIMEZONE",
      `Invalid or unsupported IANA timezone '${timezone}': ${String(error)}`,
      ["subject.timezone"]
    );
  }

  const earlierMatches = Temporal.PlainDateTime.compare(earlier.toPlainDateTime(), plain) === 0;
  const laterMatches = Temporal.PlainDateTime.compare(later.toPlainDateTime(), plain) === 0;

  if (!earlierMatches && !laterMatches) {
    throw new InputNormalizationError(
      "DST_GAP",
      `Local datetime '${localDatetime}' does not exist in '${timezone}'.`,
      ["subject.local_datetime", "subject.timezone"]
    );
  }

  const isOverlap =
    earlierMatches &&
    laterMatches &&
    earlier.epochNanoseconds !== later.epochNanoseconds;

  if (isOverlap && requestedDisambiguation === undefined) {
    throw new InputNormalizationError(
      "DST_OVERLAP_DISAMBIGUATION_REQUIRED",
      `Local datetime '${localDatetime}' occurs twice in '${timezone}'; choose earlier or later.`,
      ["subject.disambiguation"]
    );
  }

  if (isOverlap) {
    return requestedDisambiguation === "later" ? later : earlier;
  }

  return earlier;
}

function midpoint(start: Temporal.Instant, end: Temporal.Instant): Temporal.Instant {
  const middleEpoch = start.epochNanoseconds + (end.epochNanoseconds - start.epochNanoseconds) / 2n;
  return Temporal.Instant.fromEpochNanoseconds(middleEpoch);
}

function unknownTimeWindow(localDate: string, timezone: string): TimeWindow {
  let date: Temporal.PlainDate;
  try {
    date = Temporal.PlainDate.from(localDate);
  } catch (error) {
    throw new InputNormalizationError(
      "INVALID_LOCAL_DATE",
      `Invalid ISO local date '${localDate}': ${String(error)}`,
      ["subject.local_date"]
    );
  }

  try {
    const start = date.toPlainDateTime(Temporal.PlainTime.from("00:00")).toZonedDateTime(timezone, {
      disambiguation: "compatible"
    });
    const end = date
      .add({ days: 1 })
      .toPlainDateTime(Temporal.PlainTime.from("00:00"))
      .toZonedDateTime(timezone, { disambiguation: "compatible" });
    const startInstant = start.toInstant();
    const endInstant = end.toInstant();
    return {
      start_utc: toUtcString(startInstant),
      end_utc: toUtcString(endInstant),
      representative_utc: toUtcString(midpoint(startInstant, endInstant))
    };
  } catch (error) {
    throw new InputNormalizationError(
      "INVALID_TIMEZONE",
      `Invalid or unsupported IANA timezone '${timezone}': ${String(error)}`,
      ["subject.timezone"]
    );
  }
}

export function normalizeBirthInput(input: BirthInput): NormalizedBirth {
  assertCoordinates(input);

  if (input.time_accuracy === "unknown") {
    const window = unknownTimeWindow(input.local_date, input.timezone);
    return {
      representativeUtc: window.representative_utc,
      window,
      subject: {
        id: input.id,
        timezone: input.timezone,
        time_accuracy: input.time_accuracy,
        local_date: input.local_date,
        latitude: input.latitude,
        longitude: input.longitude,
        time_window: window
      },
      warnings: [
        {
          code: "UNKNOWN_BIRTH_TIME",
          severity: "warning",
          message: "Birth time is unknown; positions are ranges and angles/houses are omitted.",
          affected_paths: ["positions", "angles", "houses"]
        }
      ]
    };
  }

  const zoned = resolveLocalDateTime(input.local_datetime, input.timezone, input.disambiguation);
  const representative = zoned.toInstant();
  const uncertaintyMinutes = input.time_accuracy === "approximate" ? input.uncertainty_minutes : 0;

  if (!Number.isFinite(uncertaintyMinutes) || uncertaintyMinutes < 0 || uncertaintyMinutes > 1440) {
    throw new InputNormalizationError(
      "INVALID_TIME_UNCERTAINTY",
      "uncertainty_minutes must be between 0 and 1440.",
      ["subject.uncertainty_minutes"]
    );
  }

  const start = representative.subtract({ minutes: uncertaintyMinutes });
  const end = representative.add({ minutes: uncertaintyMinutes });
  const window: TimeWindow = {
    start_utc: toUtcString(start),
    end_utc: toUtcString(end),
    representative_utc: toUtcString(representative)
  };

  const warnings: StructuredWarning[] = [];
  if (input.time_accuracy === "approximate") {
    warnings.push({
      code: "APPROXIMATE_BIRTH_TIME",
      severity: "warning",
      message: `Birth time uncertainty is ±${input.uncertainty_minutes} minutes.`,
      affected_paths: ["positions", "angles", "houses"]
    });
  }

  const subject: NormalizedSubject = {
    id: input.id,
    timezone: input.timezone,
    time_accuracy: input.time_accuracy,
    local_datetime: input.local_datetime,
    utc_datetime: toUtcString(representative),
    latitude: input.latitude,
    longitude: input.longitude
  };
  if (input.time_accuracy === "approximate") {
    subject.time_window = window;
  }

  return {
    representativeUtc: toUtcString(representative),
    window,
    subject,
    warnings
  };
}

export function instantToLocalParts(instantUtc: string, timezone: string): {
  year: number;
  monthIndex: number;
  day: number;
  hour: number;
  minute: number;
  second: number;
} {
  const zoned = Temporal.Instant.from(instantUtc).toZonedDateTimeISO(timezone);
  return {
    year: zoned.year,
    monthIndex: zoned.month - 1,
    day: zoned.day,
    hour: zoned.hour,
    minute: zoned.minute,
    second: zoned.second
  };
}

export function shiftInstant(instantUtc: string, duration: Temporal.DurationLike): string {
  return toUtcString(Temporal.Instant.from(instantUtc).add(duration));
}

export function sampleWindow(window: TimeWindow, maxIntervals = 24): string[] {
  const start = Temporal.Instant.from(window.start_utc);
  const end = Temporal.Instant.from(window.end_utc);
  if (start.epochNanoseconds === end.epochNanoseconds) {
    return [window.representative_utc];
  }

  const span = end.epochNanoseconds - start.epochNanoseconds;
  const intervals = Math.min(maxIntervals, Math.max(2, Number(span / 3_600_000_000_000n)));
  const instants: string[] = [];
  for (let index = 0; index <= intervals; index += 1) {
    const epoch = start.epochNanoseconds + (span * BigInt(index)) / BigInt(intervals);
    instants.push(toUtcString(Temporal.Instant.fromEpochNanoseconds(epoch)));
  }
  return instants;
}
