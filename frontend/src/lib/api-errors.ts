/** A mistake that the backend found in a request. */
export interface Rejection {
  /** Where it is, such as `["vehicles", 0, "start_id"]`; empty if it concerns the whole request. */
  path: (string | number)[];
  message: string;
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null;

/** `{loc: ["body", "vehicles", 0, "id"], msg}` as a rejection. */
const toRejection = (error: unknown): Rejection => {
  const { loc, msg } = isRecord(error) ? error : {};
  const path = (Array.isArray(loc) ? loc : []).filter(
    (part): part is string | number =>
      part !== "body" && (typeof part === "string" || typeof part === "number"),
  );
  if (typeof msg !== "string") {
    return { path, message: "Invalid value." };
  }
  // The backend's own checks are full sentences; pydantic's need the field's name.
  const own = msg.replace(/^Value error, /, "");
  const message =
    own !== msg || msg.endsWith(".") || path.length === 0
      ? own
      : `\`${path.join(".")}\`: ${msg}.`;
  return { path, message };
};

/** What the backend found wrong in the request of an error response. */
export const readRejections = (body: unknown): Rejection[] => {
  const detail = isRecord(body) ? body.detail : null;
  return isRecord(detail) && Array.isArray(detail.errors)
    ? detail.errors.map(toRejection)
    : [];
};

/** An error response as text, or null if it doesn't say what went wrong. */
export const readError = (body: unknown): string | null => {
  const detail = isRecord(body) ? body.detail : null;
  if (typeof detail === "string") {
    return detail;
  }
  if (isRecord(detail) && typeof detail.error === "string") {
    return detail.error;
  }
  const rejections = readRejections(body);
  return rejections.map(({ message }) => message).join("\n") || null;
};
