"use client";

import * as React from "react";

import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import {
  defaultResourceState,
  numberListFromInput,
  parseResourceState,
} from "@/lib/editor-utils";

import type {
  ResourceFieldErrors,
  ResourceFormState,
  StructuredListProps,
} from "@/types/builder-components";

export function ResourceBuilder({
  value,
  onChange,
  error,
}: StructuredListProps) {
  const [state, setState] = React.useState<ResourceFormState>(() =>
    parseResourceState(value),
  );
  const [fieldErrors, setFieldErrors] = React.useState<ResourceFieldErrors>({});
  const lastSerialized = React.useRef(value);

  React.useEffect(() => {
    if (value !== lastSerialized.current) {
      setState(parseResourceState(value));
      setFieldErrors({});
    }
  }, [value]);

  const pushState = React.useCallback(
    (next: ResourceFormState) => {
      if (!next.enabled) {
        lastSerialized.current = "";
        onChange("");
        setFieldErrors({});
        return;
      }
      const usageParsed = numberListFromInput(next.usageInput);
      const capacitiesParsed = numberListFromInput(next.capacitiesInput);
      setFieldErrors({
        usage: usageParsed.error,
        capacities: capacitiesParsed.error,
      });
      if (usageParsed.error || capacitiesParsed.error) {
        return;
      }
      const payload = {
        usage: usageParsed.numbers,
        capacities: capacitiesParsed.numbers,
        name: next.name || undefined,
      };
      const serialized = JSON.stringify(payload, null, 2);
      lastSerialized.current = serialized;
      onChange(serialized);
    },
    [onChange],
  );

  const updateState = (patch: Partial<ResourceFormState>) => {
    setState((prev) => {
      const next = { ...prev, ...patch };
      pushState(next);
      return next;
    });
  };

  return (
    <section className="space-y-3">
      <div className="flex items-center justify-between">
        <div>
          <p className="font-medium text-sm">Resource constraint</p>
          <p className="text-xs text-muted-foreground">
            Model fuel, driver hours, or any additional capacity dimension.
          </p>
        </div>
        <Switch
          checked={state.enabled}
          onCheckedChange={(checked) => {
            updateState(
              checked
                ? { enabled: true }
                : { ...defaultResourceState, enabled: false },
            );
          }}
        />
      </div>
      {state.enabled ? (
        <div className="space-y-4 rounded-xl border border-dashed border-border p-4">
          <div className="space-y-2">
            <Label>Resource name</Label>
            <Input
              value={state.name}
              onChange={(event) => {
                updateState({ name: event.target.value });
              }}
              placeholder="Fuel"
            />
          </div>
          <div className="space-y-2">
            <Label>Usage per location</Label>
            <Textarea
              rows={3}
              value={state.usageInput}
              onChange={(event) => {
                updateState({ usageInput: event.target.value });
              }}
              placeholder="e.g. 0, 2, 1, 2, ..."
            />
            {fieldErrors.usage ? (
              <p className="text-xs text-red-600">{fieldErrors.usage}</p>
            ) : (
              <p className="text-xs text-muted-foreground">
                Separate values with commas or whitespace; order must match
                number of locations.
              </p>
            )}
          </div>
          <div className="space-y-2">
            <Label>Vehicle capacities</Label>
            <Textarea
              rows={3}
              value={state.capacitiesInput}
              onChange={(event) => {
                updateState({ capacitiesInput: event.target.value });
              }}
              placeholder="e.g. 200, 200, 200"
            />
            {fieldErrors.capacities ? (
              <p className="text-xs text-red-600">{fieldErrors.capacities}</p>
            ) : (
              <p className="text-xs text-muted-foreground">
                Separate values with commas or whitespace; order must match
                number of vehicles.
              </p>
            )}
          </div>
        </div>
      ) : (
        <p className="text-xs text-muted-foreground">
          Keep disabled if you do not need an extra dimension.
        </p>
      )}
      {error ? <p className="text-xs text-red-600">{error}</p> : null}
    </section>
  );
}
