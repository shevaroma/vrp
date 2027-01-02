import { describe, expect, it } from "vitest";

import {
  formatTime,
  fromKmh,
  readOldSpeed,
  TIME_UNIT_OPTIONS,
  toKmh,
} from "@/lib/speed";

describe("travel speed", () => {
  it.each([
    ["seconds", 9.722222222],
    ["minutes", 583.3333333],
    ["hours", 35000],
  ] as const)("converts 35 km/h with times in %s", (unit, speed) => {
    expect(fromKmh(35, unit)).toBe(speed);
  });

  it("finds the same speed again in every unit", () => {
    for (const unit of TIME_UNIT_OPTIONS) {
      for (const kmh of [0.5, 2, 4.8, 15, 35, 90, 120, 299.5]) {
        expect(toKmh(fromKmh(kmh, unit), unit)).toBe(kmh);
      }
      for (const speed of [1, 7.123456789, 33, 583, 1234.56789]) {
        expect(fromKmh(toKmh(speed, unit), unit)).toBe(speed);
      }
    }
  });
});

describe("readOldSpeed", () => {
  it.each([
    [9.722222222, "seconds", 35],
    [83.33333333, "minutes", 5], // 300 km/h with seconds
    [583.3333333, "minutes", 35],
    [35000, "hours", 35],
  ] as const)("knows that %s can only be per %s", (speed, unit, kmh) => {
    const { fields, note } = readOldSpeed(speed, "file");
    expect(fields).toEqual({ speed: null, speed_kmh: kmh, time_unit: unit });
    expect(note).toContain(`They are read as ${unit}`);
    expect(note).toContain(`is then ${kmh.toString()} km/h`);
  });

  it.each([
    [33.33333333, "could be 120 km/h with seconds or 2 km/h with minutes."],
    [2000, "could be 120 km/h with minutes or 2 km/h with hours."],
    [
      0.1,
      "could be 0.36 km/h with seconds, 0.006 km/h with minutes or 0.0001 km/h with hours.",
    ],
  ])("leaves the unit of %s to the user", (speed, readings) => {
    const { fields, note } = readOldSpeed(speed, "link");
    expect(fields).toEqual({ speed, speed_kmh: null, time_unit: null });
    expect(note).toContain("The link doesn't say");
    expect(note).toContain(readings);
  });
});

describe("formatTime", () => {
  it.each([
    ["seconds", "95 s"],
    ["minutes", "95 min"],
    ["hours", "95 h"],
    [null, "95"],
  ] as const)("writes a time in %s", (unit, text) => {
    expect(formatTime(95, unit)).toBe(text);
  });
});
