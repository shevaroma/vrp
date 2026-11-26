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
import { METAHEURISTICS, STRATEGIES } from "@/lib/builder-constants";

import type { BuilderFormValues } from "@/types/builder-models";

interface SolverObjectiveCardProps {
  form: UseFormReturn<BuilderFormValues>;
  /** Time windows will be sent, so a tardiness weight can apply. */
  timeWindowsActive: boolean;
  /** A resources block will be sent, so a resource usage weight can apply. */
  resourcesProvided: boolean;
}

type IntegerWeightField =
  | "objective_total_time_weight"
  | "objective_tardiness_weight"
  | "objective_resource_usage_weight"
  | "objective_max_route_weight";

export function SolverObjectiveCard({
  form,
  timeWindowsActive,
  resourcesProvided,
}: SolverObjectiveCardProps) {
  const integerWeights: {
    name: IntegerWeightField;
    label: string;
    description: string;
    disabled?: boolean;
  }[] = [
    {
      name: "objective_total_time_weight",
      label: "Total route time",
      description:
        "Cost per time unit a route takes, including service and waiting time.",
    },
    {
      name: "objective_tardiness_weight",
      label: "Late arrivals",
      description: timeWindowsActive
        ? "Makes time window ends soft: cost per time unit a visit is late."
        : "Requires active time windows.",
      disabled: !timeWindowsActive,
    },
    {
      name: "objective_resource_usage_weight",
      label: "Resource usage",
      description: resourcesProvided
        ? "Cost per unit of the custom resource used."
        : "Requires a resources block.",
      disabled: !resourcesProvided,
    },
    {
      name: "objective_max_route_weight",
      label: "Longest route",
      description:
        "Balances routes by penalizing the longest one (time if modeled, else distance).",
    },
  ];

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
              control={form.control}
              name="solver_options.first_solution_strategy"
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="metaheuristic">
              Local search{" "}
              <a
                className="text-violet-800 underline"
                href="https://developers.google.com/optimization/routing/routing_options#local_search_options"
                target="_blank"
              >
                metaheuristic
              </a>
            </Label>
            <Controller
              control={form.control}
              name="solver_options.local_search_metaheuristic"
              render={({ field }) => (
                <Select
                  value={field.value}
                  onValueChange={(value) => {
                    // See the strategy select: ignore the "" a form reset reports.
                    if (value) {
                      field.onChange(value);
                      // The search-time error depends on this choice.
                      void form.trigger("solver_options.time_limit_seconds");
                    }
                  }}
                >
                  <SelectTrigger id="metaheuristic">
                    <SelectValue placeholder="Pick metaheuristic" />
                  </SelectTrigger>
                  <SelectContent>
                    {METAHEURISTICS.map((metaheuristic) => (
                      <SelectItem key={metaheuristic} value={metaheuristic}>
                        {metaheuristic}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              )}
            />
            <p className="text-xs text-zinc-500">
              AUTOMATIC and GREEDY_DESCENT stop at the first local optimum; the
              others keep improving routes until the search time runs out.
            </p>
          </div>
          <div className="space-y-2">
            <Label htmlFor="time_limit">Search time (seconds)</Label>
            <Controller
              control={form.control}
              name="solver_options.time_limit_seconds"
              render={({ field }) => {
                return (
                  <Input
                    id="time_limit"
                    type="number"
                    min={0}
                    max={3600}
                    step={1}
                    ref={field.ref}
                    onBlur={field.onBlur}
                    value={field.value ?? ""}
                    placeholder="10"
                    onChange={(event) => {
                      const raw = event.target.value;
                      field.onChange(raw === "" ? null : Number(raw));
                    }}
                  />
                );
              }}
            />
            <FieldError
              control={form.control}
              name="solver_options.time_limit_seconds"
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
                  value={field.value}
                  max={10}
                  step={0.1}
                  onChange={(next) => {
                    field.onChange(next);
                  }}
                  description="Cost per distance unit. Higher values prioritize shorter routes; 0 ignores distance."
                />
              )}
            />
            <Controller
              control={form.control}
              name="objective_vehicles_weight"
              render={({ field }) => (
                <WeightSlider
                  label="Vehicles used"
                  value={field.value}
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
                  value={field.value}
                  max={10}
                  step={0.1}
                  onChange={(next) => {
                    field.onChange(next);
                  }}
                  description="Higher values make the solver to prefer cheaper vehicles over expensive ones."
                />
              )}
            />
            {integerWeights.map((weight) => (
              <Controller
                key={weight.name}
                control={form.control}
                name={weight.name}
                render={({ field }) => (
                  <WeightSlider
                    label={weight.label}
                    value={field.value}
                    max={100}
                    step={1}
                    disabled={weight.disabled}
                    onChange={(next) => {
                      field.onChange(next);
                    }}
                    description={weight.description}
                  />
                )}
              />
            ))}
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
                  ref={field.ref}
                  onBlur={field.onBlur}
                  checked={field.value}
                  onCheckedChange={field.onChange}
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
                  ref={field.ref}
                  onBlur={field.onBlur}
                  checked={field.value}
                  onCheckedChange={field.onChange}
                />
              </label>
            )}
          />
        </div>
      </CardContent>
    </Card>
  );
}
