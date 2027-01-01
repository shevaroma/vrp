const TOKEN = /"(?:\\.|[^"\\])*"|[{}[\],:]|[^\s{}[\],:"]+/g;

/** A part of a text, as offsets; the end is not included. */
export interface TextRange {
  start: number;
  end: number;
}

/** 1-based line of an offset. */
export const lineAt = (text: string, offset: number): number =>
  text.slice(0, offset).split("\n").length;

/** The plain value at `path` in valid JSON, or the start of a list, an item, or the closest parent. */
export const rangeAtPath = (
  text: string,
  path: readonly PropertyKey[],
): TextRange => {
  const current: (string | number)[] = [];
  let expectsKey = false;
  let matched = 0;
  const start = Math.max(text.search(/\S/), 0);
  let range: TextRange = { start, end: start };
  let atValue = false;

  for (const { 0: token, index } of text.matchAll(TOKEN)) {
    const last = current.length - 1;
    if (atValue && token !== ":") {
      const isPlain = token !== "{" && token !== "[";
      return { start: index, end: index + (isPlain ? token.length : 0) };
    }
    if (token === "}" || token === "]") {
      current.pop();
      expectsKey = false;
      continue;
    }
    if (token === ",") {
      const position = current[last];
      expectsKey = typeof position === "string";
      if (typeof position === "number") {
        current[last] = position + 1;
      }
      continue;
    }
    if (token === ":") {
      continue;
    }

    const isKey = expectsKey;
    if (isKey) {
      current[last] = JSON.parse(token) as string;
      expectsKey = false;
    }
    const isOpening = token === "{" || token === "[";
    if (
      (isKey || typeof current[last] === "number") &&
      current.length === matched + 1 &&
      current.every((part, i) => part === path[i])
    ) {
      matched = current.length;
      range = { start: index, end: isOpening ? index : index + token.length };
      if (matched === path.length) {
        if (!isKey) {
          return range;
        }
        atValue = true;
      }
    }
    if (isOpening) {
      current.push(token === "{" ? "" : 0);
      expectsKey = token === "{";
    }
  }
  return { start: range.start, end: range.start };
};
