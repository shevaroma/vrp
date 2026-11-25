"use client";

import { type ComponentProps } from "react";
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
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { DISTANCE_METRICS } from "@/lib/builder-constants";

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
  timeMatrixProvided?: boolean;
}

export function ScenarioBasicsCard({
  form,
  timeMatrixProvided = false,
}: ScenarioBasicsCardProps) {
  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-lg">
          Scenario basics
        </CardTitle>
        <CardDescription>
          Pickup & delivery mode turns on when pickup/delivery pairs are
          provided.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-5">
        <div className="grid gap-4 md:grid-cols-3">
          <div className="space-y-2">
            <Label htmlFor="name">Scenario name</Label>
            <Controller
              control={form.control}
              name="name"
              render={({ field }) => (
                <Input id="name" placeholder="My scenario" {...field} />
              )}
            />
            <FieldError control={form.control} name="name" />
          </div>
          <div className="space-y-2">
            <Label htmlFor="depot_index">Depot index</Label>
            <Controller
              control={form.control}
              name="depot_index"
              render={({ field }) => (
                <NumberInput id="depot_index" min={0} {...field} />
              )}
            />
            <FieldError control={form.control} name="depot_index" />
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
              Euclidean and Haversine distances are multiplied by this before
              rounding. Use Haversine for lon/lat coordinates, or raise this for
              small coordinate steps.
            </p>
            <FieldError control={form.control} name="distance_scale" />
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
                className="resize-none"
                {...field}
              />
            )}
          />
          <FieldError control={form.control} name="description" />
        </div>
        <div className="flex justify-between gap-4">
          <div className="flex-1 flex items-center gap-2">
            <Label htmlFor="distance_metric" className="whitespace-nowrap">
              Distance metric
            </Label>
            <Controller
              control={form.control}
              name="distance_metric"
              render={({ field }) => (
                <Select
                  value={field.value}
                  onValueChange={(value) => {
                    // Radix reports "" when react-hook-form's reset() also resets
                    // the native <form>; no option is empty, so ignore it.
                    if (value) {
                      field.onChange(value);
                    }
                  }}
                >
                  <SelectTrigger id="distance_metric" className="w-48">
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
          <div className="flex-1 space-y-1">
            <div className="flex items-center gap-2">
              <Label htmlFor="speed" className="whitespace-nowrap">
                Travel speed
              </Label>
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
            </div>
            <p className="text-xs text-muted-foreground">
              {timeMatrixProvided ? (
                "Disabled while a travel time matrix is provided (use one or the other)."
              ) : (
                <>
                  Distance units per time unit (travel time = distance / speed).
                  Vehicles can set their own <code>speed</code>.
                </>
              )}
            </p>
            <FieldError control={form.control} name="speed" />
          </div>
        </div>
      </CardContent>
    </Card>
  );
}
