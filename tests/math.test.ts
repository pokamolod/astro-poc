import { describe, expect, it } from "vitest";

import { classifyAspect, phaseForAspect } from "../src/domain/aspects.js";
import { assignHouse, signForLongitude, stableLongitudeRange, wholeSignHouses } from "../src/domain/math.js";

describe("astrology math", () => {
  it("normalizes signs at the zodiac boundary", () => {
    expect(signForLongitude(0)).toBe("aries");
    expect(signForLongitude(359.999)).toBe("pisces");
    expect(signForLongitude(30)).toBe("taurus");
  });

  it("classifies major aspects using western-v0 orbs", () => {
    expect(classifyAspect(10, 99)?.type).toBe("square");
    expect(classifyAspect(10, 75)?.type).toBe("sextile");
    expect(classifyAspect(10, 45)).toBeNull();
  });

  it("detects applying and separating phases", () => {
    expect(phaseForAspect(89, 0, 89.5, 0, "square")).toBe("applying");
    expect(phaseForAspect(91, 0, 91.5, 0, "square")).toBe("separating");
  });

  it("assigns houses across the Aries wrap", () => {
    const houses = Array.from({ length: 12 }, (_, index) => ({
      number: index + 1,
      cusp_deg: (350 + index * 30) % 360
    }));
    expect(assignHouse(355, houses)).toBe(1);
    expect(assignHouse(15, houses)).toBe(1);
    expect(assignHouse(20, houses)).toBe(2);
    expect(assignHouse(25, houses)).toBe(2);
  });

  it("creates the minimal longitude arc across zero", () => {
    expect(stableLongitudeRange([359, 0.5, 1])).toEqual({
      start_deg: 359,
      end_deg: 1,
      wraps_zero: true
    });
  });

  it("builds Whole Sign houses only from the ascendant sign", () => {
    const houses = wholeSignHouses(359.9);
    expect(houses).toHaveLength(12);
    expect(houses[0]).toEqual({ number: 1, cusp_deg: 330 });
    expect(houses[1]).toEqual({ number: 2, cusp_deg: 0 });
    expect(assignHouse(0, houses)).toBe(2);
  });
});
