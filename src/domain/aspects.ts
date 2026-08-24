import { angularSeparation } from "./math.js";
import type {
  AspectFact,
  AspectPhase,
  AspectType,
  BodyId,
  ExactPosition,
  RawPosition
} from "./types.js";

export const ASPECT_PROFILE: ReadonlyArray<{
  type: AspectType;
  angle: number;
  orb: number;
}> = [
  { type: "conjunction", angle: 0, orb: 8 },
  { type: "sextile", angle: 60, orb: 6 },
  { type: "square", angle: 90, orb: 7 },
  { type: "trine", angle: 120, orb: 8 },
  { type: "opposition", angle: 180, orb: 8 }
];

export interface AspectMatch {
  type: AspectType;
  orbDeg: number;
}
export function classifyAspect(a: number, b: number): AspectMatch | null {
  const separation = angularSeparation(a, b);
  let best: AspectMatch | null = null;
  for (const definition of ASPECT_PROFILE) {
    const orbDeg = Math.abs(separation - definition.angle);
    if (orbDeg <= definition.orb && (best === null || orbDeg < best.orbDeg)) {
      best = { type: definition.type, orbDeg };
    }
  }
  return best;
}

export function phaseForAspect(
  currentA: number,
  currentB: number,
  futureA: number,
  futureB: number,
  type: AspectType
): AspectPhase {
  const definition = ASPECT_PROFILE.find((candidate) => candidate.type === type);
  if (definition === undefined) {
    return "indeterminate";
  }
  const currentOrb = Math.abs(angularSeparation(currentA, currentB) - definition.angle);
  const futureOrb = Math.abs(angularSeparation(futureA, futureB) - definition.angle);
  if (currentOrb <= 1e-4) {
    return "exact";
  }
  if (futureOrb < currentOrb - 1e-7) {
    return "applying";
  }
  if (futureOrb > currentOrb + 1e-7) {
    return "separating";
  }
  return "indeterminate";
}

function positionMap(positions: RawPosition[]): Map<BodyId, RawPosition> {
  return new Map(positions.map((position) => [position.id, position]));
}

export function natalAspects(subjectId: string, positions: ExactPosition[]): AspectFact[] {
  const aspects: AspectFact[] = [];
  for (let leftIndex = 0; leftIndex < positions.length; leftIndex += 1) {
    for (let rightIndex = leftIndex + 1; rightIndex < positions.length; rightIndex += 1) {
      const left = positions[leftIndex];
      const right = positions[rightIndex];
      if (left === undefined || right === undefined) {
        continue;
      }
      const match = classifyAspect(left.longitude_deg, right.longitude_deg);
      if (match !== null) {
        aspects.push({
          from_subject: subjectId,
          from: left.id,
          to_subject: subjectId,
          to: right.id,
          type: match.type,
          orb_deg: match.orbDeg
        });
      }
    }
  }
  return sortAspects(aspects);
}

export function crossAspects(
  leftSubject: string,
  leftPositions: ExactPosition[],
  rightSubject: string,
  rightPositions: ExactPosition[]
): AspectFact[] {
  const aspects: AspectFact[] = [];
  for (const left of leftPositions) {
    for (const right of rightPositions) {
      const match = classifyAspect(left.longitude_deg, right.longitude_deg);
      if (match !== null) {
        aspects.push({
          from_subject: leftSubject,
          from: left.id,
          to_subject: rightSubject,
          to: right.id,
          type: match.type,
          orb_deg: match.orbDeg
        });
      }
    }
  }
  return sortAspects(aspects);
}

export function transitAspects(
  natalSubject: string,
  natalPositions: ExactPosition[],
  transitPositions: ExactPosition[],
  futureTransitPositions: RawPosition[]
): AspectFact[] {
  const future = positionMap(futureTransitPositions);
  const aspects = crossAspects("transit", transitPositions, natalSubject, natalPositions);
  return aspects.map((aspect) => {
    const transit = transitPositions.find((position) => position.id === aspect.from);
    const natal = natalPositions.find((position) => position.id === aspect.to);
    const futureTransit = future.get(aspect.from as BodyId);
    if (transit === undefined || natal === undefined || futureTransit === undefined) {
      return { ...aspect, phase: "indeterminate" };
    }
    return {
      ...aspect,
      phase: phaseForAspect(
        transit.longitude_deg,
        natal.longitude_deg,
        futureTransit.longitude_deg,
        natal.longitude_deg,
        aspect.type
      )
    };
  });
}

export function sortAspects(aspects: AspectFact[]): AspectFact[] {
  return [...aspects].sort((left, right) => {
    const leftKey = `${left.from_subject}:${left.from}:${left.to_subject}:${left.to}:${left.type}`;
    const rightKey = `${right.from_subject}:${right.from}:${right.to_subject}:${right.to}:${right.type}`;
    return leftKey.localeCompare(rightKey);
  });
}
