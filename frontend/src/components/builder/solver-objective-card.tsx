"use client";

import { Controller, type UseFormReturn } from "react-hook-form";

import { FieldError } from "@/components/builder/field-error";
import { WeightSlider } from "@/components/builder/weight-slider";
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
import { Switch } from "@/components/ui/switch";
import { STRATEGIES } from "@/lib/builder-constants";

import type { BuilderFormValues } from "@/types/builder";

export interface SolverObjectiveCardProps {
  form: UseFormReturn<BuilderFormValues>;
}

export function SolverObjectiveCard({ form }: SolverObjectiveCardProps) {
  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-lg">Solver &amp; objective</CardTitle>
        <CardDescription>Tune search limits and scoring.</CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="grid gap-4 md:grid-cols-2">
          <div className="space-y-2">
            <Label htmlFor="strategy">
              First solution{" "}
              <a
                className="text-violet-800 underline"
                href="https://developers.google.com/optimization/routing/routing_options#first_solution_strategy"
                target="_blank"
              >
                strategy
              </a>
            </Label>
            <Controller
              control={form.control}
              name="solver_options.first_solution_strategy"
              render={({ field }) => (
                <Select value={field.value} onValueChange={field.onChange}>
                  <SelectTrigger id="strategy">
                    <SelectValue placeholder="Pick strategy" />
                  </SelectTrigger>
                  <SelectContent>
                    {STRATEGIES.map((strategy) => (
                      <SelectItem key={strategy} value={strategy}>
                        {strategy}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              )}
            />
            <FieldError
              message={
                form.formState.errors.solver_options?.first_solution_strategy
                  ?.message
              }
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="time_limit">Search time (seconds)</Label>
            <Controller
              control={form.control}
              name="solver_options.time_limit_seconds"
              render={({ field, fieldState }) => {
                const displayValue =
                  field.value === 0 && !fieldState.isDirty
                    ? ""
                    : (field.value?.toString() ?? "");
                return (
                  <Input
                    id="time_limit"
                    type="number"
                    min={0}
                    max={7200}
                    step={5}
                    placeholder="10"
                    value={displayValue}
                    onChange={(event) => {
                      const next = event.target.value;
                      field.onChange(next === "" ? 0 : Number(next));
                    }}
                    onBlur={field.onBlur}
                    ref={field.ref}
                  />
                );
              }}
            />
            <FieldError
              message={
                form.formState.errors.solver_options?.time_limit_seconds
                  ?.message
              }
            />
          </div>
        </div>
        <div className="space-y-3">
          <p className="text-sm font-medium text-zinc-700">Objective weights</p>
          <div className="space-y-3">
            <Controller
              control={form.control}
              name="objective_distance_weight"
              render={({ field }) => (
                <WeightSlider
                  label="Distance"
                  value={field.value ?? 0}
                  max={10}
                  step={0.1}
                  onChange={(next) => {
                    field.onChange(next);
                  }}
                  description="Higher values make the solver prioritize minimizing total distance."
                />
              )}
            />
            <Controller
              control={form.control}
              name="objective_vehicles_weight"
              render={({ field }) => (
                <WeightSlider
                  label="Vehicles used"
                  value={field.value ?? 0}
                  max={200}
                  step={1}
                  onChange={(next) => {
                    field.onChange(next);
                  }}
                  description="Higher values make the solver strongly avoid using extra vehicles."
                />
              )}
            />
            <Controller
              control={form.control}
              name="objective_fixed_costs_weight"
              render={({ field }) => (
                <WeightSlider
                  label="Fixed costs"
                  value={field.value ?? 0}
                  max={10}
                  step={0.1}
                  onChange={(next) => {
                    field.onChange(next);
                  }}
                  description="Higher values make the solver to prefer cheaper vehicles over expensive ones."
                />
              )}
            />
          </div>
        </div>
        <div className="flex flex-wrap gap-4">
          <Controller
            control={form.control}
            name="solver_options.log_search"
            render={({ field }) => (
              <label className="flex w-full items-center justify-between gap-4 rounded-xl border border-border bg-card/40 p-4 text-sm text-zinc-700 sm:w-auto">
                <span>OR-Tools Logs</span>
                <Switch
                  id="switch-log-search"
                  checked={field.value}
                  onCheckedChange={field.onChange}
                  ref={field.ref}
                />
              </label>
            )}
          />
          <Controller
            control={form.control}
            name="allow_partial_solution"
            render={({ field }) => (
              <label className="flex w-full items-center justify-between gap-4 rounded-xl border border-border bg-card/40 p-4 text-sm text-zinc-700 sm:w-auto">
                <span>Allow partial solutions</span>
                <Switch
                  id="switch-partial-solution"
                  checked={field.value}
                  onCheckedChange={field.onChange}
                  ref={field.ref}
                />
              </label>
            )}
          />
        </div>
      </CardContent>
    </Card>
  );
}
