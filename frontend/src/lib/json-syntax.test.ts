import { describe, expect, it } from "vitest";

import { lineAt } from "@/lib/json-position";
import { findSyntaxMistake } from "@/lib/json-syntax";

const ITEM = '{"id": 1, "name": "Old \\"Town\\"", "x": -3.5e1, "skills": []}';

const isJson = (text: string) => {
  try {
    JSON.parse(text);
    return true;
  } catch {
    return false;
  }
};

describe("findSyntaxMistake", () => {
  it.each([
    ['[\n{"id": 1}\n{"id": 2}\n]', 2, "A comma is missing after `}`."],
    ['[\n{"id": 1,\n"x": 2 "y": 3}]', 3, "A comma is missing after `2`."],
    ['[\n{"id": 1},\n]', 2, "Remove the last comma: nothing follows it."],
    ['[\n{"id": 1,}]', 2, "Remove the last comma: nothing follows it."],
    ['[{"id": 1},\n, 2]', 2, "There is one comma too many."],
    ['[\n{"id": 1\n{"id": 2}]', 2, "A `}` is missing after `1`."],
    ['[\n{"id": 1,\n{"id": 2}]', 2, "A `}` is missing before the comma."],
    ['[\n{"id": 1}\n\n', 2, "A `]` is missing at the end."],
    ['[\n{"id": 1}\n]]', 3, "There is one `]` too many."],
    [
      '{"id": 1},\n{"id": 2}',
      1,
      "A list needs `[` before its first item and `]` at the end.",
    ],
    [
      "[1]\n[2]",
      2,
      "The data already ended before this. Put everything in one list.",
    ],
    ['[\n{"id" 1}]', 2, 'A colon is missing after `"id"`.'],
    ['[\n{"id": }]', 2, "A value is missing after `:`."],
    ["[\n{id: 1}]", 2, 'Names of fields need double quotes: `"id"`.'],
    ["[\n{'id': 1}]", 2, "Use double quotes, `\"`, instead of `'`."],
    ["[\n{“id”: 1}]", 2, 'Use straight quotes, `"`, instead of `“`.'],
    ['[\n{"x": 3,5}]', 2, "Decimals need a point, such as `3.5`, not a comma."],
    ['[\n{"name": Station}]', 2, 'Text needs double quotes: `"Station"`.'],
    [
      '[\n{"time_window": [09:00, 10:00]}]',
      2,
      "Write times as whole numbers, not as `09:00`.",
    ],
    ['[\n{"capacity": True}]', 2, "Write `true` in lowercase letters."],
    ['[\n{"id": 007}]', 2, "`007` is not a valid number."],
    ['[\n{"name": "Station}\n]', 2, 'This text has no closing `"`.'],
    [
      '[\n{"name": "C:\\data"}]',
      2,
      "Write `\\\\` in this text instead of a single `\\`.",
    ],
    ["[1, // one\n2]", 1, "Comments are not allowed."],
    [
      '[\n{"id":\u00a01}]',
      2,
      "Replace this invisible character with a normal space.",
    ],
  ])("explains %j", (text, line, message) => {
    const mistake = findSyntaxMistake(text);
    expect(mistake?.message).toBe(message);
    expect(lineAt(text, mistake?.start ?? 0)).toBe(line);
    expect(isJson(text)).toBe(false);
  });

  it("finds nothing wrong in valid JSON", () => {
    for (const text of [`[${ITEM}]`, "5", "{}", "[ [], {} ]", '"\\u00e9"']) {
      expect(findSyntaxMistake(text)).toBeNull();
    }
  });

  it("agrees with the browser on every small change to valid JSON", () => {
    const text = `[\n${ITEM},\n${ITEM}\n]`;
    const inserted = ['"', ",", ":", "{", "}", "[", "]", "1", "a", "\\", "\n"];
    for (let position = 0; position < text.length; position++) {
      const before = text.slice(0, position);
      const variants = [
        before + text.slice(position + 1),
        ...inserted.flatMap((character) => [
          before + character + text.slice(position),
          before + character + text.slice(position + 1),
        ]),
      ];
      for (const variant of variants) {
        const mistake = findSyntaxMistake(variant);
        expect(mistake === null, variant).toBe(isJson(variant));
        if (mistake) {
          expect(mistake.end).toBeLessThanOrEqual(variant.length);
          expect(mistake.start).toBeLessThanOrEqual(mistake.end);
        }
      }
    }
  });
});
