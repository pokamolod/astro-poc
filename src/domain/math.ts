import { SIGNS, type HouseCusp, type ZodiacSign } from "./types.js";

export function normalizeDegrees(value: number): number {
  const normalized = value % 360;
  return normalized < 0 ? normalized + 360 : normalized;
}

export function signedAngularDelta(from: number, to: number): number {
  return ((normalizeDegrees(to) - normalizeDegrees(from) + 540) % 360) - 180;
}

export function angularSeparation(a: number, b: number): number {
  return Math.abs(signedAngularDelta(a, b));
}

export function signForLongitude(longitude: number): ZodiacSign {
  const index = Math.floor(normalizeDegrees(longitude) / 30);
  return SIGNS[index] ?? "pisces";
}

export function degreeInSign(longitude: number): number {
  return normalizeDegrees(longitude) % 30;
}

export function assignHouse(longitude: number, houses: HouseCusp[] | undefined): number | null {
  if (houses === undefined || houses.length !== 12) {
    return null;
  }

  const ordered = [...houses].sort((a, b) => a.number - b.number);
  const target = normalizeDegrees(longitude);
  for (let index = 0; index < ordered.length; index += 1) {
    const current = ordered[index];
    const next = ordered[(index + 1) % ordered.length];
    if (current === undefined || next === undefined) {
      continue;
    }
    const arcLength = normalizeDegrees(next.cusp_deg - current.cusp_deg);
    const targetOffset = normalizeDegrees(target - current.cusp_deg);
    if (targetOffset < arcLength) {
      return current.number;
    }
  }
  return null;
}

export function wholeSignHouses(ascendantLongitude: number): HouseCusp[] {
  const firstCusp = Math.floor(normalizeDegrees(ascendantLongitude) / 30) * 30;
  return Array.from({ length: 12 }, (_, index) => ({
    number: index + 1,
    cusp_deg: normalizeDegrees(firstCusp + index * 30)
  }));
}

export function stableLongitudeRange(values: number[]): {
  start_deg: number;
  end_deg: number;
  wraps_zero: boolean;
} {
  if (values.length === 0) {
    throw new Error("Cannot calculate a longitude range from an empty collection.");
  }

  if (values.length === 1) {
    const only = normalizeDegrees(values[0] ?? 0);
    return { start_deg: only, end_deg: only, wraps_zero: false };
  }

  const sorted = values.map(normalizeDegrees).sort((a, b) => a - b);
  let largestGap = -1;
  let largestGapIndex = 0;
  for (let index = 0; index < sorted.length; index += 1) {
    const current = sorted[index] ?? 0;
    const next = index === sorted.length - 1 ? (sorted[0] ?? 0) + 360 : (sorted[index + 1] ?? 0);
    const gap = next - current;
    if (gap > largestGap) {
      largestGap = gap;
      largestGapIndex = index;
    }
  }

  const start = sorted[(largestGapIndex + 1) % sorted.length] ?? 0;
  const end = sorted[largestGapIndex] ?? 0;
  return {
    start_deg: start,
    end_deg: end,
    wraps_zero: start > end
  };
}
