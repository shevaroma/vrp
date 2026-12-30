// JSON strings hold no raw line breaks, so only the indentation is matched.
const inline = (value: unknown): string =>
  JSON.stringify(value, null, 1).replace(
    /([[{])\n\s*|\n\s*([\]}])|\n\s*/g,
    (_, open?: string, close?: string) => open ?? close ?? " ",
  );

/** JSON with one entry per line, or nothing for a missing value. */
export const toEditorText = (value: object | null | undefined): string => {
  if (value == null) {
    return "";
  }
  const isArray = Array.isArray(value);
  const lines = isArray
    ? value.map(inline)
    : Object.entries(value).map(
        ([key, entry]) => `${JSON.stringify(key)}: ${inline(entry)}`,
      );
  const body = lines.map((line) => `  ${line}`).join(",\n");
  return isArray ? `[\n${body}\n]` : `{\n${body}\n}`;
};
