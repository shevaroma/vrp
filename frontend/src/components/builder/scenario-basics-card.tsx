"use client";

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
import { OBJECTIVES, DISTANCE_METRICS } from "@/lib/builder-constants";

import type { BuilderFormValues } from "@/types/builder-models";

interface ScenarioBasicsCardProps {
  form: UseFormReturn<BuilderFormValues>;
}

export function ScenarioBasicsCard({ form }: ScenarioBasicsCardProps) {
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
            <Input
              id="name"
              {...form.register("name")}
              placeholder="My scenario"
            />
            <FieldError message={form.formState.errors.name?.message} />
          </div>
          <div className="space-y-2">
            <Label htmlFor="depot_index">Depot index</Label>
            <Input
              id="depot_index"
              type="number"
              min={0}
              {...form.register("depot_index", { valueAsNumber: true })}
            />
            <FieldError message={form.formState.errors.depot_index?.message} />
          </div>
          <div className="space-y-2">
            <Label htmlFor="distance_scale">Distance scale</Label>
            <Input
              id="distance_scale"
              type="number"
              min={0}
              step="any"
              {...form.register("distance_scale", { valueAsNumber: true })}
            />
            <p className="text-xs text-muted-foreground">
              Euclidean distances are multiplied by this and rounded. Raise it
              (e.g. 1000) for lat/lon coordinates.
            </p>
            <FieldError
              message={form.formState.errors.distance_scale?.message}
            />
          </div>
        </div>
        <div className="space-y-2">
          <Label htmlFor="description">Description</Label>
          <Textarea
            id="description"
            placeholder="Short note for the generated script header"
            {...form.register("description")}
            className="resize-none"
          />
          <FieldError message={form.formState.errors.description?.message} />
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
                <Select value={field.value} onValueChange={field.onChange}>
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

          <div className="flex-1 flex items-center gap-2">
            <Label htmlFor="objective_primary" className="whitespace-nowrap">
              Primary objective
            </Label>
            <Controller
              control={form.control}
              name="objective_primary"
              render={({ field }) => (
                <Select value={field.value} onValueChange={field.onChange}>
                  <SelectTrigger id="objective_primary" className="w-48">
                    <SelectValue placeholder="Pick objective" />
                  </SelectTrigger>
                  <SelectContent>
                    {OBJECTIVES.map((objective) => (
                      <SelectItem key={objective.value} value={objective.value}>
                        {objective.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              )}
            />
          </div>
        </div>
      </CardContent>
    </Card>
  );
}
