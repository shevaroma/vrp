import { describe, expect, it } from "vitest";

import { extractFilename } from "@/lib/download";

describe("extractFilename", () => {
  it("reads a quoted filename", () => {
    expect(
      extractFilename('attachment; filename="my_run.py"', "fallback.py"),
    ).toBe("my_run.py");
  });

  it("reads an unquoted filename", () => {
    expect(extractFilename("attachment; filename=run.py", "fallback.py")).toBe(
      "run.py",
    );
  });

  it("falls back when the header is missing or has no filename", () => {
    expect(extractFilename(null, "fallback.py")).toBe("fallback.py");
    expect(extractFilename("attachment", "fallback.py")).toBe("fallback.py");
  });
});
