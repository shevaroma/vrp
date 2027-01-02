"use client";

import { type ComponentProps } from "react";
import { Controller, useWatch, type UseFormReturn } from "react-hook-form";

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
import { DISTANCE_METRICS, TRAVEL_MODES } from "@/lib/builder-constants";
import { formatSpeed, TIME_UNIT_OPTIONS, toTravelFields } from "@/lib/speed";
import { cn } from "@/lib/utils";

import type { Location } from "@/api/schemas";
import type { TimeUnit } from "@/lib/speed";
import type { BuilderFormValues, Problem } from "@/types/builder-models";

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

/** The same for an optional number; an empty field becomes null. */
function OptionalNumberInput({
  value,
  onChange,
  ...props
}: Omit<NumberInputProps, "value" | "onChange"> & {
  value: number | null;
  onChange: (value: number | null) => void;
}) {
  return (
    <Input
      type="number"
      {...props}
      value={value ?? ""}
      onChange={(event) => {
        onChange(event.target.value === "" ? null : event.target.valueAsNumber);
      }}
    />
  );
}

interface ScenarioBasicsCardProps {
  form: UseFormReturn<BuilderFormValues>;
  locations: Location[];
  timeMatrixProvided?: boolean;
  problem: Problem | null;
}

export function ScenarioBasicsCard({
  form,
  locations,
  timeMatrixProvided = false,
  problem,
}: ScenarioBasicsCardProps) {
  const [metric, timeUnit, rawSpeed] = useWatch({
    control: form.control,
    name: ["distance_metric", "time_unit", "speed"],
  });
  // From a file or link that doesn't say per which time unit it is.
  const loadedSpeed =
    metric === "haversine" && timeUnit === null && !timeMatrixProvided
      ? rawSpeed
      : null;
  const onRoads = metric === "roads";
  const realCoordinates = metric === "haversine" || onRoads;
  const speed = realCoordinates
    ? ({
        name: "speed_kmh",
        label: "Average speed (km/h)",
        placeholder: "",
        hint:
          loadedSpeed === null
            ? "An average with traffic included."
            : `${formatSpeed(loadedSpeed)} meters per time unit, as loaded. Choose the unit to see it in km/h.`,
      } as const)
    : ({
        name: "speed",
        label: "Travel speed",
        placeholder: "1",
        hint: "Distance units per time unit.",
      } as const);
  return (
    <Card>
      <CardHeader>
        <CardTitle>Scenario basics</CardTitle>
      </CardHeader>
      <CardContent className="space-y-5">
        <div className="grid gap-4 @md:grid-cols-2">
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
            {onRoads ? (
              <p className="text-xs text-muted-foreground">
                Up to 100 locations. Their coordinates, without names, are sent
                to a free public server, routing.openstreetmap.de.
              </p>
            ) : null}
            <FieldError
              control={form.control}
              name="distance_metric"
              problem={problem}
            />
          </div>
        </div>
        <div
          className={cn(
            "grid gap-4",
            metric === "haversine" ? "@md:grid-cols-2" : "@lg:grid-cols-3",
          )}
        >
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
          {onRoads ? (
            <div className="space-y-2">
              <Label htmlFor="travel_by">Travel by</Label>
              <Controller
                control={form.control}
                name="travel_by"
                render={({ field }) => (
                  <Select
                    value={field.value}
                    onValueChange={(value) => {
                      // As above: ignore the "" a form reset reports.
                      if (value) {
                        field.onChange(value);
                      }
                    }}
                  >
                    <SelectTrigger id="travel_by" className="w-full">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {TRAVEL_MODES.map((mode) => (
                        <SelectItem key={mode.value} value={mode.value}>
                          {mode.label}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                )}
              />
              <p className="text-xs text-muted-foreground">
                Sets both the roads and the travel times.
              </p>
            </div>
          ) : (
            <>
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
                <FieldError
                  control={form.control}
                  name="distance_scale"
                  problem={problem}
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor={speed.name}>{speed.label}</Label>
                <Controller
                  key={speed.name}
                  control={form.control}
                  name={speed.name}
                  render={({ field }) => (
                    <OptionalNumberInput
                      id={speed.name}
                      min={0}
                      step="any"
                      placeholder={speed.placeholder}
                      disabled={timeMatrixProvided}
                      {...field}
                      onChange={(value) => {
                        if (loadedSpeed !== null) {
                          form.setValue("speed", null);
                        }
                        field.onChange(value);
                      }}
                    />
                  )}
                />
                <p className="text-xs text-muted-foreground">
                  {timeMatrixProvided
                    ? "The travel time matrix is used instead."
                    : speed.hint}
                </p>
                {timeMatrixProvided ? null : (
                  <FieldError
                    control={form.control}
                    name={speed.name}
                    problem={problem}
                  />
                )}
              </div>
            </>
          )}
          {realCoordinates ? (
            <div className="space-y-2">
              <Label htmlFor="time_unit">Times are in</Label>
              <Controller
                control={form.control}
                name="time_unit"
                render={({ field }) => (
                  <Select
                    value={field.value ?? ""}
                    disabled={timeMatrixProvided}
                    onValueChange={(value) => {
                      // As above: ignore the "" a form reset reports.
                      if (!value) {
                        return;
                      }
                      if (loadedSpeed !== null) {
                        const unit = value as TimeUnit;
                        const { speed_kmh } = toTravelFields(loadedSpeed, unit);
                        form.setValue("speed_kmh", speed_kmh);
                        form.setValue("speed", null);
                      }
                      field.onChange(value);
                    }}
                  >
                    <SelectTrigger id="time_unit" className="w-full">
                      <SelectValue placeholder="Choose a unit" />
                    </SelectTrigger>
                    <SelectContent>
                      {TIME_UNIT_OPTIONS.map((unit) => (
                        <SelectItem key={unit} value={unit}>
                          {unit}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                )}
              />
              <p className="text-xs text-muted-foreground">
                {onRoads || !timeUnit
                  ? "Every time in your data."
                  : `Every time in your data. A vehicle's own speed is in meters per ${timeUnit.slice(0, -1)}.`}
              </p>
              <FieldError
                control={form.control}
                name="time_unit"
                problem={problem}
              />
            </div>
          ) : null}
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
