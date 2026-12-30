import { describe, expect, it } from "vitest";

import { fromKmh, TIME_UNIT_OPTIONS, toKmh } from "@/lib/speed";

describe("travel speed", () => {
  it.each([
    ["seconds", 9.722222222],
    ["minutes", 583.3333333],
    ["hours", 35000],
  ] as const)("converts 35 km/h with times in %s", (unit, speed) => {
    expect(fromKmh(35, unit)).toBe(speed);
  });

  it("recognizes the time unit of any road speed", () => {
    for (const unit of TIME_UNIT_OPTIONS) {
      for (const kmh of [4, 15, 35, 50, 90, 130, 179]) {
        expect(toKmh(fromKmh(kmh, unit))).toEqual({ kmh, unit });
      }
    }
  });
});
