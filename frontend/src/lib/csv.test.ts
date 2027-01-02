import { describe, expect, it } from "vitest";

import { parseCsv } from "@/lib/csv";

const cells = (text: string) => parseCsv(text).rows.map((row) => row.cells);

describe("parseCsv", () => {
  it.each([
    ["commas", "a,b\n1,2\n", ","],
    ["semicolons", "a;b\n1;2", ";"],
    ["tabs", "a\tb\r\n1\t2\r\n", "\t"],
    ["old line ends", "a,b\r1,2\r", ","],
    ["a byte order mark", "\uFEFFa,b\n1,2", ","],
  ])("reads %s", (_label, text, delimiter) => {
    expect(parseCsv(text).delimiter).toBe(delimiter);
    expect(cells(text)).toEqual([
      ["a", "b"],
      ["1", "2"],
    ]);
  });

  it("reads quoted cells", () => {
    expect(
      cells('"a;b;c;d",e\n"Smith, ""Bo""" , "two\nlines"\n5" pipe,""\n'),
    ).toEqual([
      ["a;b;c;d", "e"],
      ['Smith, "Bo"', "two\nlines"],
      ['5" pipe', ""],
    ]);
  });

  it("numbers the rows as a spreadsheet does", () => {
    const { rows } = parseCsv('a,b\n\n"two\nlines",1\n,\n3,4');
    expect(rows.map((row) => row.number)).toEqual([1, 3, 5]);
  });

  it("says where a quote is left open", () => {
    expect(() => parseCsv('a,b\n"open,1\nc,2')).toThrow(
      'Row 2: A quote (") is never closed.',
    );
  });

  it("finds nothing in an empty file", () => {
    expect(cells("")).toEqual([]);
    expect(cells("\n , \n")).toEqual([]);
  });
});
