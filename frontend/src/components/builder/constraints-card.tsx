"use client";

import { type ReactNode } from "react";
import { Controller, type UseFormReturn } from "react-hook-form";

import { FieldError } from "@/components/builder/field-error";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";

import type {
  BuilderFormValues,
  ConstraintAvailability,
} from "@/types/builder-models";

interface ConstraintsCardProps {
  form: UseFormReturn<BuilderFormValues>;
  availability: ConstraintAvailability;
}

interface ConstraintSwitchProps {
  id: string;
  title: string;
  dataField: ReactNode;
  dataTarget: string;
  available: boolean;
  enabled: boolean;
  onChange: (enabled: boolean) => void;
  onBlur: () => void;
}

/**
 * The switch stores the user's preference. The constraint is sent only when the
 * preference is on and the data has the fields it needs.
 */
function ConstraintSwitch({
  id,
  title,
  dataField,
  dataTarget,
  available,
  enabled,
  onChange,
  onBlur,
}: ConstraintSwitchProps) {
  let hint: ReactNode;
  if (!available) {
    hint = (
      <>
        Add {dataField} to {dataTarget} in JSON to enable.
      </>
    );
  } else if (enabled) {
    hint = <>{dataField} found – constraint is active</>;
  } else {
    hint = <>{dataField} found – constraint is turned off</>;
  }

  return (
    <div className="flex items-center justify-between rounded-xl border border-border bg-card/40 p-4">
      <div>
        <label htmlFor={id} className="font-medium text-sm">
          {title}
        </label>
        <p className="text-[11px] text-muted-foreground">{hint}</p>
      </div>
      <Switch
        id={id}
        checked={available && enabled}
        onCheckedChange={onChange}
        onBlur={onBlur}
        disabled={!available}
      />
    </div>
  );
}

export function ConstraintsCard({ form, availability }: ConstraintsCardProps) {
  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-lg">Constraints</CardTitle>
        <CardDescription>
          Toggle supported blocks and optional limits.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="grid gap-3 sm:grid-cols-2">
          <Controller
            control={form.control}
            name="constraints.capacity"
            render={({ field }) => (
              <ConstraintSwitch
                id="constraint-capacity"
                title="Vehicle capacity"
                dataField={<code>capacity</code>}
                dataTarget="vehicles"
                available={availability.capacity}
                enabled={field.value}
                onChange={field.onChange}
                onBlur={field.onBlur}
              />
            )}
          />
          <Controller
            control={form.control}
            name="constraints.time_windows"
            render={({ field }) => (
              <ConstraintSwitch
                id="constraint-time-windows"
                title="Time windows"
                dataField={<code>time_window</code>}
                dataTarget="locations"
                available={availability.timeWindows}
                enabled={field.value}
                onChange={field.onChange}
                onBlur={field.onBlur}
              />
            )}
          />
        </div>
        <div className="grid gap-4 md:grid-cols-2">
          <Controller
            control={form.control}
            name="constraints.max_route_distance"
            render={({ field }) => (
              <div className="space-y-2">
                <Label htmlFor="max_route_distance">Max route distance</Label>
                <Input
                  id="max_route_distance"
                  type="number"
                  min={0}
                  step="any"
                  ref={field.ref}
                  onBlur={field.onBlur}
                  value={field.value ?? ""}
                  placeholder="300"
                  onChange={(event) => {
                    field.onChange(
                      event.target.value === ""
                        ? null
                        : Number(event.target.value),
                    );
                  }}
                />
                <FieldError
                  control={form.control}
                  name="constraints.max_route_distance"
                />
              </div>
            )}
          />
          <Controller
            control={form.control}
            name="constraints.max_route_time"
            render={({ field }) => (
              <div className="space-y-2">
                <Label htmlFor="max_route_time">Max route time</Label>
                <Input
                  id="max_route_time"
                  type="number"
                  min={0}
                  step={1}
                  ref={field.ref}
                  onBlur={field.onBlur}
                  value={field.value ?? ""}
                  placeholder="1000"
                  onChange={(event) => {
                    field.onChange(
                      event.target.value === ""
                        ? null
                        : Number(event.target.value),
                    );
                  }}
                />
                <FieldError
                  control={form.control}
                  name="constraints.max_route_time"
                />
              </div>
            )}
          />
        </div>
      </CardContent>
    </Card>
  );
}
