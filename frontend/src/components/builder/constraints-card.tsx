"use client";

import { type ReactNode } from "react";
import { Controller, useWatch, type UseFormReturn } from "react-hook-form";

import { FieldError } from "@/components/builder/field-error";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { isInMeters } from "@/lib/format-meters";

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

/** Stores the user's preference; the constraint is sent only if the data supports it. */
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
  return (
    <div className="flex items-center justify-between gap-4">
      <div>
        <label htmlFor={id} className="font-medium text-sm">
          {title}
        </label>
        {available ? null : (
          <p className="text-xs text-muted-foreground">
            Needs {dataField} in {dataTarget}
          </p>
        )}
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
  const metric = useWatch({ control: form.control, name: "distance_metric" });

  return (
    <Card>
      <CardHeader>
        <CardTitle>Constraints</CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="grid gap-x-8 gap-y-4 @md:grid-cols-2">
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
        <div className="grid gap-x-8 gap-y-4 @md:grid-cols-2">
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
                {isInMeters(metric) ? (
                  <p className="text-xs text-muted-foreground">
                    In meters: 20000 is 20 km.
                  </p>
                ) : null}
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
