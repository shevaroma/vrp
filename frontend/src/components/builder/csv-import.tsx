import { useEffect, useRef } from "react";

import { Message } from "@/components/builder/message";
import { Button } from "@/components/ui/button";

import type { CsvLocations } from "@/lib/locations-csv";

const SHOWN_ROWS = 5;

const DEGREES: Partial<Record<string, string>> = {
  x: "longitude",
  y: "latitude",
};

interface CsvImportProps {
  fileName: string;
  csv: CsvLocations;
  /** What importing changes besides the locations. */
  changes: string[];
  /** There are locations already, which would be replaced. */
  isReplacing: boolean;
  onImport: () => void;
  onCancel: () => void;
}

/** The locations in a CSV file, to check before they are used. */
export function CsvImport({
  fileName,
  csv,
  changes,
  isReplacing,
  onImport,
  onCancel,
}: CsvImportProps) {
  const { locations, mistakes, hidden, ignored, onEarth } = csv;
  const columns = Object.entries({ id: undefined, ...csv.columns });
  const hasMistakes = mistakes.length > 0;
  const more = locations.length - SHOWN_ROWS;

  // A file can be dropped while this part of the page is out of view.
  const section = useRef<HTMLElement>(null);
  useEffect(() => {
    section.current?.scrollIntoView({ block: "nearest" });
  }, [csv]);

  return (
    <section
      ref={section}
      aria-label="Import locations"
      className="space-y-3 rounded-lg border bg-muted/40 p-4 text-sm"
    >
      <p className="font-medium break-words">
        {fileName}: {locations.length.toLocaleString("en-US")}{" "}
        {locations.length === 1 ? "location" : "locations"}
      </p>

      {hasMistakes ? (
        <div role="alert" className="space-y-1 text-red-600">
          <p>Fix these rows in the file, then import it again.</p>
          <ul className="space-y-1">
            {mistakes.map((mistake, index) => (
              <li key={index}>
                <Message text={mistake} />
              </li>
            ))}
            {hidden > 0 ? <li>And {hidden} more.</li> : null}
          </ul>
        </div>
      ) : null}

      <div className="overflow-x-auto rounded border bg-card">
        <table className="w-full text-left text-xs">
          <caption className="sr-only">The first locations in the file</caption>
          <thead>
            <tr className="border-b align-top">
              {columns.map(([field, header]) => (
                <th key={field} scope="col" className="px-2 py-2 font-medium">
                  <code>{field}</code>
                  {onEarth && DEGREES[field] ? ` (${DEGREES[field]})` : null}
                  <span className="block font-normal text-muted-foreground">
                    {header ? `from “${header}”` : "numbered"}
                  </span>
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="font-mono">
            {locations.slice(0, SHOWN_ROWS).map((location, index) => (
              <tr key={index} className="border-b last:border-0">
                {columns.map(([field]) => (
                  <td key={field} className="max-w-36 truncate px-2 py-1.5">
                    {String(location[field as keyof typeof location] ?? "")}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <ul className="space-y-1 text-xs text-muted-foreground">
        {more > 0 ? <li>And {more.toLocaleString("en-US")} more.</li> : null}
        {ignored.length > 0 ? (
          <li>Columns that aren&apos;t imported: {ignored.join(", ")}.</li>
        ) : null}
        {hasMistakes
          ? null
          : changes.map((change) => (
              <li key={change}>
                <Message text={change} />
              </li>
            ))}
      </ul>

      <div className="flex gap-2">
        {hasMistakes ? null : (
          <Button type="button" onClick={onImport}>
            {isReplacing ? "Replace the locations" : "Import"}
          </Button>
        )}
        <Button type="button" variant="outline" onClick={onCancel}>
          {hasMistakes ? "Close" : "Cancel"}
        </Button>
      </div>
    </section>
  );
}
