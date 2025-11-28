"use client";

import * as React from "react";
import { Plus, Trash2 } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type { PairRow, StructuredListProps } from "@/types/builder-components";
import { parseJSONList } from "@/lib/editor-utils";

export function PickupDeliveryBuilder({
  value,
  onChange,
  error,
}: StructuredListProps) {
  const deserialize = React.useCallback(
    () =>
      parseJSONList<{ pickup: number; delivery: number }>(value, []).map(
        (pair) => ({
          pickup: String(pair.pickup),
          delivery: String(pair.delivery),
        })
      ),
    [value]
  );

  const [rows, setRows] = React.useState<PairRow[]>(() => deserialize());
  const lastSerialized = React.useRef(value);

  React.useEffect(() => {
    if (value !== lastSerialized.current) {
      setRows(deserialize());
    }
  }, [deserialize, value]);

  const serialize = React.useCallback((list: PairRow[]) => {
    const clean = list
      .filter((row) => row.pickup !== "" && row.delivery !== "")
      .map((row) => ({
        pickup: Number(row.pickup),
        delivery: Number(row.delivery),
      }))
      .filter(
        (row) => Number.isFinite(row.pickup) && Number.isFinite(row.delivery)
      );
    return clean.length ? JSON.stringify(clean, null, 2) : "";
  }, []);

  const applyChange = React.useCallback(
    (updater: (prev: PairRow[]) => PairRow[]) => {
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
          <p className="font-medium text-sm">Pickup &amp; delivery pairs</p>
          <p className="text-xs text-muted-foreground">
            Route-compatible pickup before delivery requirements.
          </p>
        </div>
        <Button
          type="button"
          size="sm"
          variant="outline"
          className="gap-1"
          onClick={() =>
            applyChange((prev) => [...prev, { pickup: "", delivery: "" }])
          }
        >
          <Plus className="h-3.5 w-3.5" /> Add pair
        </Button>
      </div>
      {rows.length === 0 ? (
        <p className="text-xs text-muted-foreground">
          No pickup/delivery pairs defined yet.
        </p>
      ) : (
        <div className="space-y-2">
          {rows.map((row, index) => (
            <div
              key={`pair-${index}`}
              className="grid grid-cols-[repeat(2,minmax(0,1fr))_auto] gap-2"
            >
              <Input
                type="number"
                inputMode="numeric"
                min={0}
                value={row.pickup}
                onChange={(event) =>
                  applyChange((prev) => {
                    const next = [...prev];
                    next[index] = {
                      ...next[index],
                      pickup: event.target.value,
                    };
                    return next;
                  })
                }
                placeholder="Pickup index"
                aria-label={`Pickup index ${index + 1}`}
              />
              <Input
                type="number"
                inputMode="numeric"
                min={0}
                value={row.delivery}
                onChange={(event) =>
                  applyChange((prev) => {
                    const next = [...prev];
                    next[index] = {
                      ...next[index],
                      delivery: event.target.value,
                    };
                    return next;
                  })
                }
                placeholder="Delivery index"
                aria-label={`Delivery index ${index + 1}`}
              />
              <Button
                type="button"
                variant="ghost"
                size="icon"
                aria-label="Remove pair"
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
