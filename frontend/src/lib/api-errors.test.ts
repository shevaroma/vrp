import { describe, expect, it } from "vitest";

import { readError, readRejections } from "@/lib/api-errors";

const body = (...errors: unknown[]) => ({ detail: { id: "op", errors } });

describe("readRejections", () => {
  it("keeps the place and the backend's own sentence", () => {
    const loc = ["body", "vehicles", 1, "id"];
    const msg = "Value error, Two vehicles have the `id` 1.";
    expect(readRejections(body({ loc, msg }))).toEqual([
      { path: ["vehicles", 1, "id"], message: "Two vehicles have the `id` 1." },
    ]);
  });

  it("adds the field's name to pydantic's messages", () => {
    const loc = ["body", "vehicles", 1, "id"];
    const msg = "Input should be a valid integer";
    expect(readRejections(body({ loc, msg }))[0].message).toBe(
      "`vehicles.1.id`: Input should be a valid integer.",
    );
  });
});

describe("readError", () => {
  it.each([
    [{ detail: "Not Found" }, "Not Found"],
    [{ detail: { error: "Busy." } }, "Busy."],
    [body({ msg: "A." }, { msg: "B." }), "A.\nB."],
    [null, null],
    [{ detail: {} }, null],
  ])("reads %j", (response, message) => {
    expect(readError(response)).toBe(message);
  });
});
