// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";

import { downloadBlob, extractFilename } from "@/lib/download";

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

  it("prefers the name with letters outside English", () => {
    expect(
      extractFilename(
        "attachment; filename=\"_____.py\"; filename*=UTF-8''%D0%9F%D0%B5%D0%BA.py",
        "fallback.py",
      ),
    ).toBe("Пек.py");
  });

  it("falls back when the header is missing or has no filename", () => {
    expect(extractFilename(null, "fallback.py")).toBe("fallback.py");
    expect(extractFilename("attachment", "fallback.py")).toBe("fallback.py");
  });
});

describe("downloadBlob", () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it("clicks a link to the blob, then releases the blob", () => {
    vi.useFakeTimers();
    const createObjectURL = vi.fn<(blob: Blob) => string>(() => "blob:run");
    const revokeObjectURL = vi.fn<(url: string) => void>();
    Object.assign(URL, { createObjectURL, revokeObjectURL });
    const click = vi
      .spyOn(HTMLAnchorElement.prototype, "click")
      .mockImplementation(() => undefined);
    const blob = new Blob(["print()"]);

    downloadBlob(blob, "run.py");

    expect(createObjectURL).toHaveBeenCalledWith(blob);
    const link = click.mock.contexts[0] as HTMLAnchorElement;
    expect(link.href).toBe("blob:run");
    expect(link.download).toBe("run.py");
    expect(revokeObjectURL).not.toHaveBeenCalled();

    vi.advanceTimersByTime(500);
    expect(revokeObjectURL).toHaveBeenCalledWith("blob:run");
  });
});
