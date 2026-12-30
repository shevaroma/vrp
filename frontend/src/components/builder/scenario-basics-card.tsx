"use client";

import { type ComponentProps } from "react";
import { Controller, type UseFormReturn } from "react-hook-form";

import { DepotSelect } from "@/components/builder/depot-select";
import { FieldError } from "@/components/builder/field-error";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { DISTANCE_METRICS } from "@/lib/builder-constants";

import type { Location } from "@/api/schemas";
import type { BuilderFormValues } from "@/types/builder-models";

type NumberInputProps = Omit<
  ComponentProps<typeof Input>,
  "value" | "onChange"
> & {
  value: number;
  onChange: (value: number) => void;
};

/** Controlled number input; an empty field becomes NaN so validation can flag it. */
function NumberInput({ value, onChange, ...props }: NumberInputProps) {
  return (
    <Input
      type="number"
      {...props}
      value={Number.isNaN(value) ? "" : value}
      onChange={(event) => {
        onChange(event.target.valueAsNumber);
      }}
    />
  );
}

interface ScenarioBasicsCardProps {
  form: UseFormReturn<BuilderFormValues>;
  locations: Location[];
  timeMatrixProvided?: boolean;
}

export function ScenarioBasicsCard({
  form,
  locations,
  timeMatrixProvided = false,
}: ScenarioBasicsCardProps) {
  return (
    <Card>
      <CardHeader>
        <CardTitle>Scenario basics</CardTitle>
      </CardHeader>
      <CardContent className="space-y-5">
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-2">
            <Label htmlFor="name">Scenario name</Label>
            <Controller
              control={form.control}
              name="name"
              render={({ field }) => (
                <Input id="name" placeholder="Optional" {...field} />
              )}
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="distance_metric">Distance metric</Label>
            <Controller
              control={form.control}
              name="distance_metric"
              render={({ field }) => (
                <Select
                  value={field.value}
                  onValueChange={(value) => {
                    // Radix reports "" when reset() clears the native <form>.
                    if (value) {
                      field.onChange(value);
                    }
                  }}
                >
                  <SelectTrigger id="distance_metric" className="w-full">
                    <SelectValue placeholder="Select metric" />
                  </SelectTrigger>
                  <SelectContent>
                    {DISTANCE_METRICS.map((metric) => (
                      <SelectItem key={metric.value} value={metric.value}>
                        {metric.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              )}
            />
          </div>
        </div>
        <div className="grid gap-4 sm:grid-cols-3">
          <div className="space-y-2">
            <Label htmlFor="depot_id">Depot</Label>
            <Controller
              control={form.control}
              name="depot_id"
              render={({ field: { value, onChange, onBlur } }) => (
                <DepotSelect
                  id="depot_id"
                  value={value}
                  onChange={onChange}
                  onBlur={onBlur}
                  locations={locations}
                />
              )}
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="distance_scale">Distance scale</Label>
            <Controller
              control={form.control}
              name="distance_scale"
              render={({ field }) => (
                <NumberInput
                  id="distance_scale"
                  min={0}
                  step="any"
                  {...field}
                />
              )}
            />
            <p className="text-xs text-muted-foreground">
              10 keeps one decimal in distances and costs.
            </p>
            <FieldError control={form.control} name="distance_scale" />
          </div>
          <div className="space-y-2">
            <Label htmlFor="speed">Travel speed</Label>
            <Controller
              control={form.control}
              name="speed"
              render={({ field }) => (
                <Input
                  id="speed"
                  type="number"
                  min={0}
                  step="any"
                  placeholder="1"
                  disabled={timeMatrixProvided}
                  name={field.name}
                  ref={field.ref}
                  onBlur={field.onBlur}
                  value={field.value ?? ""}
                  onChange={(event) => {
                    field.onChange(
                      event.target.value === ""
                        ? null
                        : event.target.valueAsNumber,
                    );
                  }}
                />
              )}
            />
            <p className="text-xs text-muted-foreground">
              {timeMatrixProvided
                ? "The travel time matrix is used instead."
                : "Distance units per time unit."}
            </p>
            <FieldError control={form.control} name="speed" />
          </div>
        </div>
        <div className="space-y-2">
          <Label htmlFor="description">Description</Label>
          <Controller
            control={form.control}
            name="description"
            render={({ field }) => (
              <Textarea
                id="description"
                placeholder="Short note for the generated script header"
                rows={2}
                {...field}
              />
            )}
          />
        </div>
      </CardContent>
    </Card>
  );
}
