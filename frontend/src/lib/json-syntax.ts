import type { TextRange } from "@/lib/json-position";

export interface SyntaxMistake extends TextRange {
  message: string;
}

// Spaces that JSON doesn't allow, such as the ones copied from a web page, are tokens as well.
const TOKEN = /"(?:\\.|[^"\\\n])*"?|[{}[\],:]|[^\s{}[\],:"]+|[^ \t\n\r]/g;
const TEXT = /^"(?:[^"\\\u0000-\u001f]|\\(?:["\\/bfnrt]|u[\da-fA-F]{4}))*"$/;
const NUMBER = /^-?(?:0|[1-9]\d*)(?:\.\d+)?(?:[eE][+-]?\d+)?$/;
const CLOCK_TIME = /^\d+:\d+/;
const MAX_SHOWN = 30;

const shown = (token: string) =>
  `\`${token.length > MAX_SHOWN ? `${token.slice(0, MAX_SHOWN)}…` : token}\``;

/** What is wrong with a text in quotes, or null. */
const textMistake = (token: string): string | null => {
  if (TEXT.test(token)) {
    return null;
  }
  if (token.length < 2 || !token.endsWith('"') || /[^\\]\\"$/.test(token)) {
    return 'This text has no closing `"`.';
  }
  return /[\u0000-\u001f]/.test(token)
    ? "Use a space in this text instead of a tab."
    : "Write `\\\\` in this text instead of a single `\\`.";
};

/** What is wrong with a value without quotes, or null. */
const wordMistake = (word: string, rest: string): string | null => {
  if (["true", "false", "null"].includes(word)) {
    return null;
  }
  if (CLOCK_TIME.test(rest)) {
    return `Write times as whole numbers, not as ${shown(CLOCK_TIME.exec(rest)?.[0] ?? word)}.`;
  }
  if (NUMBER.test(word)) {
    return null;
  }
  if (/^[-+.]?\d/.test(word)) {
    return `${shown(word)} is not a valid number.`;
  }
  const lower = word.toLowerCase();
  return ["true", "false", "null"].includes(lower)
    ? `Write ${shown(lower)} in lowercase letters.`
    : `Text needs double quotes: ${shown(`"${word}"`)}.`;
};

/** Mistakes that can be anywhere outside of texts. */
const strayMistake = (token: string): string | null => {
  if (/^\s$/.test(token)) {
    return "Replace this invisible character with a normal space.";
  }
  if (/^[“”„‟«»]/.test(token)) {
    return `Use straight quotes, \`"\`, instead of ${shown(token[0])}.`;
  }
  if (/^['‘’]/.test(token)) {
    return `Use double quotes, \`"\`, instead of ${shown(token[0])}.`;
  }
  return /^(\/\/|\/\*|#)/.test(token) ? "Comments are not allowed." : null;
};

/** The first mistake that keeps `text` from being JSON, or null. */
export const findSyntaxMistake = (text: string): SyntaxMistake | null => {
  const closing: string[] = []; // the brackets still to come
  let expects: "value" | "key" | "colon" | "next" = "value";
  let previous = { token: "", start: 0, end: 0 };
  let opensWithItem = false;

  for (const { 0: token, index: start } of text.matchAll(TOKEN)) {
    const end = start + token.length;
    const last = previous;
    const here = (message: string) => ({ message, start, end });
    const atLast = (message: string) => ({
      message,
      start: last.start,
      end: last.end,
    });
    const afterLast = (message: string) => ({
      message,
      start: last.end,
      end: last.end,
    });
    previous = { token, start, end };
    opensWithItem ||= last.end === 0 && token === "{";

    const stray = strayMistake(token);
    if (stray) {
      return here(stray);
    }
    const isText = token.startsWith('"');
    const isEnd = token === "}" || token === "]";
    const isOpening = token === "{" || token === "[";
    const needed = closing.at(-1);

    if (expects === "next") {
      if (needed === undefined) {
        if (opensWithItem && (token === "," || token === "{")) {
          return {
            message:
              "A list needs `[` before its first item and `]` at the end.",
            start: 0,
            end: 0,
          };
        }
        return here(
          isEnd
            ? `There is one ${shown(token)} too many.`
            : "The data already ended before this. Put everything in one list.",
        );
      }
      if (token === ",") {
        expects = needed === "}" ? "key" : "value";
      } else if (token === needed) {
        closing.pop();
      } else if (isEnd || (needed === "}" && isOpening)) {
        return afterLast(
          `A ${shown(needed)} is missing after ${shown(last.token)}.`,
        );
      } else if (token === ":" || (needed === "}" && !isText)) {
        return here(`Expected \`,\` or ${shown(needed)}, got ${shown(token)}.`);
      } else {
        return afterLast(`A comma is missing after ${shown(last.token)}.`);
      }
      continue;
    }

    if (expects === "colon") {
      if (token !== ":") {
        return afterLast(`A colon is missing after ${shown(last.token)}.`);
      }
      expects = "value";
      continue;
    }

    if (
      isEnd &&
      token === needed &&
      (last.token === "{" || last.token === "[")
    ) {
      closing.pop();
      expects = "next";
      continue;
    }
    if (last.token === ":" && (isEnd || token === ",")) {
      return afterLast("A value is missing after `:`.");
    }
    if (isEnd && last.token === ",") {
      return atLast("Remove the last comma: nothing follows it.");
    }
    if (token === ",") {
      return here("There is one comma too many.");
    }

    if (expects === "key") {
      if (isOpening && last.token === ",") {
        return atLast("A `}` is missing before the comma.");
      }
      if (!isText) {
        return here(
          /^\d/.test(token) && last.token === ","
            ? "Decimals need a point, such as `3.5`, not a comma."
            : /^[{}[\]:]$/.test(token)
              ? `Expected the name of a field, got ${shown(token)}.`
              : `Names of fields need double quotes: ${shown(`"${token}"`)}.`,
        );
      }
      const mistake = textMistake(token);
      if (mistake) {
        return here(mistake);
      }
      expects = "colon";
      continue;
    }

    if (isOpening) {
      closing.push(token === "{" ? "}" : "]");
      expects = token === "{" ? "key" : "value";
      continue;
    }
    if (isEnd || token === ":") {
      return here(`Expected a value, got ${shown(token)}.`);
    }
    const mistake = isText
      ? textMistake(token)
      : wordMistake(token, text.slice(start, start + MAX_SHOWN));
    if (mistake) {
      return here(mistake);
    }
    expects = "next";
  }

  const { end } = previous;
  const needed = closing.at(-1);
  if (needed !== undefined) {
    return {
      message: `A ${shown(needed)} is missing at the end.`,
      start: end,
      end,
    };
  }
  return expects === "next"
    ? null
    : { message: "Expected a value.", start: end, end };
};
