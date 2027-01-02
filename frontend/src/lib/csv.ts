/** A row of a table; `number` counts from 1 and includes empty rows, as in a spreadsheet. */
export interface CsvRow {
  number: number;
  cells: string[];
}

const DELIMITERS = [",", ";", "\t"] as const;

/** The character that separates the cells: the one that the first row has most of. */
const findDelimiter = (text: string): string => {
  const counts = new Map<string, number>(DELIMITERS.map((char) => [char, 0]));
  let isQuoted = false;
  for (const char of text.trimStart()) {
    if (char === '"') {
      isQuoted = !isQuoted;
    } else if (!isQuoted && (char === "\n" || char === "\r")) {
      break;
    } else if (!isQuoted && counts.has(char)) {
      counts.set(char, (counts.get(char) ?? 0) + 1);
    }
  }
  return DELIMITERS.reduce((best, char) =>
    (counts.get(char) ?? 0) > (counts.get(best) ?? 0) ? char : best,
  );
};

/** Splits a CSV file (RFC 4180, also with semicolons or tabs) into its rows that aren't empty. */
export const parseCsv = (
  source: string,
): { rows: CsvRow[]; delimiter: string } => {
  const text = source.replace(/^\uFEFF/, "");
  const delimiter = findDelimiter(text);
  const rows: CsvRow[] = [];
  let cells: string[] = [];
  let cell = "";
  let number = 1;
  let quotedSince: number | null = null;

  const endRow = () => {
    cells.push(cell);
    if (cells.some((value) => value.trim())) {
      rows.push({ number, cells: cells.map((value) => value.trim()) });
    }
    cells = [];
    cell = "";
    number += 1;
  };

  for (let i = 0; i < text.length; i += 1) {
    const char = text[i];
    if (quotedSince !== null) {
      if (char !== '"') {
        cell += char;
      } else if (text[i + 1] === '"') {
        cell += char;
        i += 1;
      } else {
        quotedSince = null;
      }
    } else if (char === '"' && !cell.trim()) {
      cell = "";
      quotedSince = number;
    } else if (char === delimiter) {
      cells.push(cell);
      cell = "";
    } else if (char === "\n" || char === "\r") {
      if (char === "\r" && text[i + 1] === "\n") {
        i += 1;
      }
      endRow();
    } else {
      cell += char;
    }
  }
  if (quotedSince !== null) {
    throw new Error(
      `Row ${quotedSince.toString()}: A quote (") is never closed.`,
    );
  }
  if (cell || cells.length > 0) {
    endRow();
  }
  return { rows, delimiter };
};
