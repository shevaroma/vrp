const TOKEN = /"(?:\\.|[^"\\])*"|[{}[\],:]|[^\s{}[\],:"]+/g;

/** 1-based line of the value at `path` in valid JSON, or of its closest parent if it's missing. */
export const lineAtPath = (
  text: string,
  path: readonly PropertyKey[],
): number => {
  const current: (string | number)[] = [];
  let expectsKey = false;
  let matched = 0;
  let offset = text.search(/\S/);

  for (const { 0: token, index } of text.matchAll(TOKEN)) {
    const last = current.length - 1;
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
    if (
      (isKey || typeof current[last] === "number") &&
      current.length === matched + 1 &&
      current.every((part, i) => part === path[i])
    ) {
      matched = current.length;
      offset = index;
      if (matched === path.length) {
        break;
      }
    }
    if (token === "{" || token === "[") {
      current.push(token === "{" ? "" : 0);
      expectsKey = token === "{";
    }
  }
  return text.slice(0, offset).split("\n").length;
};
