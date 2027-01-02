import { formatNumber } from "@/lib/explain";

import type { CostRow } from "@/lib/explain";

interface CostBreakdownProps {
  id: string;
  rows: CostRow[];
}

/** What the objective adds up. */
export function CostBreakdown({ id, rows }: CostBreakdownProps) {
  return (
    <ul
      id={id}
      aria-label="What the objective adds up"
      className="-mx-5 border-t"
    >
      {rows.map(({ label, detail, cost }) => (
        <li
          key={label}
          className="mx-5 flex items-baseline gap-3 py-2 not-first:border-t"
        >
          <span>{label}</span>
          {detail ? (
            <span className="font-mono text-xs text-muted-foreground">
              {detail}
            </span>
          ) : null}
          <span className="ml-auto font-mono">{formatNumber(cost)}</span>
        </li>
      ))}
    </ul>
  );
}
