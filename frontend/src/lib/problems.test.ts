import { describe, expect, it } from "vitest";

import { zLocation } from "@/api/schemas";
import { cloneEditorDefaults } from "@/lib/builder-defaults";
import { findMistakes, listMistakes, locateRejection } from "@/lib/problems";

const mistakesIn = (text: string) => {
  try {
    zLocation.array().parse(JSON.parse(text));
  } catch (error) {
    return findMistakes(error, text);
  }
  throw new Error("expected a mistake");
};

describe("findMistakes", () => {
  it.each([
    ['{"id": 1.5}', "`id` must be a whole number, not `1.5`.", "1.5"],
    ['{"id": "1"}', '`id` must be a number, not `"1"`.', '"1"'],
    ['{"name": "A"}', "`id` is missing.", ""],
    ['{"id": 1, "demand": -5}', "`demand` cannot be negative, got `-5`.", "-5"],
    [
      '{"id": 1, "loading_slots": 0}',
      "`loading_slots` must be above 0, got `0`.",
      "0",
    ],
    [
      '{"id": 1, "time_window": [5]}',
      "`time_window` needs at least 2 values, got 1.",
      "",
    ],
    [
      '{"id": 1, "time_window": [5, "9"]}',
      '`time_window[1]` must be a number, not `"9"`.',
      '"9"',
    ],
    [
      '{"id": 1, "skills": "crane"}',
      '`skills` must be a list in square brackets, not `"crane"`.',
      '"crane"',
    ],
    ['{"id": 1, "demnad": 5}', "There is no field `demnad`.", "5"],
    ["5", "This must be fields in curly brackets, not `5`.", "5"],
    ['{"id": 1e30}', /^`id` cannot be above 9007199254740991, got/, "1e30"],
  ])("explains %j and selects the value", (item, message, selected) => {
    const text = `[\n${item}\n]`;
    const { mistakes, hidden } = mistakesIn(text);
    expect(hidden).toBe(0);
    expect(mistakes).toHaveLength(1);
    const [{ message: found, line, start, end }] = mistakes;
    expect(found).toMatch(message);
    expect(line).toBe(2);
    expect(text.slice(start, end)).toBe(selected);
  });

  it("explains a whole file that was pasted into one box", () => {
    expect(mistakesIn('{"locations": []}').mistakes[0].message).toBe(
      "This must be a list in square brackets, not fields in curly brackets.",
    );
  });

  it("lists the first few mistakes", () => {
    const found = mistakesIn(`[${Array(8).fill("{}").join(",\n")}]`);
    expect(found.mistakes.map(({ line }) => line)).toEqual([1, 2, 3, 4, 5]);
    expect(listMistakes(found)).toMatch(
      /Line 5: `id` is missing\.\nAnd 3 more\.$/,
    );
  });
});

describe("locateRejection", () => {
  const editors = {
    ...cloneEditorDefaults(),
    vehicles: '[\n{"id": 1},\n{"id": 2, "start_id": 9}\n]',
  };
  const message = "Wrong.";

  it("finds the line of an editor", () => {
    const path = ["vehicles", 1, "start_id"];
    expect(
      locateRejection({ path, message }, editors, "euclidean"),
    ).toMatchObject({ place: "vehicles", mistakes: [{ line: 3, message }] });
  });

  it("finds the field of the form", () => {
    const placeOf = (path: string[], metric: string) =>
      locateRejection({ path, message }, editors, metric).place;
    expect(placeOf(["speed"], "haversine")).toBe("speed_kmh");
    expect(placeOf(["speed"], "euclidean")).toBe("speed");
    expect(placeOf(["road_options", "time_unit"], "roads")).toBe("time_unit");
    expect(placeOf(["objective", "weights"], "roads")).toBeNull();
    expect(placeOf([], "roads")).toBeNull();
  });
});
