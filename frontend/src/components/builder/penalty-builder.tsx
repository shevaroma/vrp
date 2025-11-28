"use client";

import * as React from "react";
import { Plus, Trash2 } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type {
  PenaltyRow,
  StructuredListProps,
} from "@/types/builder-components";
import { parseJSONList } from "@/lib/editor-utils";

export function PenaltyBuilder({
  value,
  onChange,
  error,
}: StructuredListProps) {
  const deserialize = React.useCallback(
    () =>
      parseJSONList<{ node: number; penalty: number }>(value, []).map(
        (entry) => ({
          node: String(entry.node),
          penalty: String(entry.penalty),
        })
      ),
    [value]
  );

  const [rows, setRows] = React.useState<PenaltyRow[]>(() => deserialize());
  const lastSerialized = React.useRef(value);

  React.useEffect(() => {
    if (value !== lastSerialized.current) {
      setRows(deserialize());
    }
  }, [deserialize, value]);

  const serialize = React.useCallback((list: PenaltyRow[]) => {
    const clean = list
      .filter((row) => row.node !== "" && row.penalty !== "")
      .map((row) => ({
        node: Number(row.node),
        penalty: Number(row.penalty),
      }))
      .filter(
        (row) =>
          Number.isFinite(row.node) &&
          Number.isFinite(row.penalty) &&
          row.penalty > 0
      );
    return clean.length ? JSON.stringify(clean, null, 2) : "";
  }, []);

  const applyChange = React.useCallback(
    (updater: (prev: PenaltyRow[]) => PenaltyRow[]) => {
      setRows((prev) => {
        const next = updater(prev);
        const serialized = serialize(next);
        lastSerialized.current = serialized;
        onChange(serialized);
        return next;
      });
    },
    [onChange, serialize]
  );

  return (
    <section className="space-y-3">
      <div className="flex items-center justify-between">
        <div>
          <p className="font-medium text-sm">Optional penalties</p>
          <p className="text-xs text-muted-foreground">
            Relax visits via OR-Tools disjunction penalties.
          </p>
        </div>
        <Button
          type="button"
          size="sm"
          variant="outline"
          className="gap-1"
          onClick={() =>
            applyChange((prev) => [...prev, { node: "", penalty: "" }])
          }
        >
          <Plus className="h-3.5 w-3.5" /> Add penalty
        </Button>
      </div>
      {rows.length === 0 ? (
        <p className="text-xs text-muted-foreground">No penalties defined.</p>
      ) : (
        <div className="space-y-2">
          {rows.map((row, index) => (
            <div
              key={`penalty-${index}`}
              className="grid grid-cols-[repeat(2,minmax(0,1fr))_auto] gap-2"
            >
              <Input
                type="number"
                inputMode="numeric"
                min={0}
                value={row.node}
                onChange={(event) =>
                  applyChange((prev) => {
                    const next = [...prev];
                    next[index] = { ...next[index], node: event.target.value };
                    return next;
                  })
                }
                placeholder="Location index"
                aria-label={`Penalty node ${index + 1}`}
              />
              <Input
                type="number"
                inputMode="numeric"
                min={1}
                value={row.penalty}
                onChange={(event) =>
                  applyChange((prev) => {
                    const next = [...prev];
                    next[index] = {
                      ...next[index],
                      penalty: event.target.value,
                    };
                    return next;
                  })
                }
                placeholder="Penalty cost"
                aria-label={`Penalty cost ${index + 1}`}
              />
              <Button
                type="button"
                variant="ghost"
                size="icon"
                aria-label="Remove penalty"
                onClick={() =>
                  applyChange((prev) => prev.filter((_, idx) => idx !== index))
                }
              >
                <Trash2 className="h-4 w-4" />
              </Button>
            </div>
          ))}
        </div>
      )}
      {error ? <p className="text-xs text-red-600">{error}</p> : null}
    </section>
  );
}
