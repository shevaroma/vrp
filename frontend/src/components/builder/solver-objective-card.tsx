"use client";

import { Controller, type UseFormReturn } from "react-hook-form";

import { FieldError } from "@/components/builder/field-error";
import { WeightSlider } from "@/components/builder/weight-slider";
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

type WeightField = Extract<keyof BuilderFormValues, `objective_${string}`>;

export function SolverObjectiveCard({
  form,
  timeWindowsActive,
  resourcesProvided,
}: SolverObjectiveCardProps) {
  // Integer weights become OR-Tools coefficients, so their sliders step by 1.
  const weights: {
    name: WeightField;
    label: string;
    description: string;
    max: number;
    step: number;
    disabled?: boolean;
  }[] = [
    {
      name: "objective_distance_weight",
      label: "Distance",
      description: "per distance unit",
      max: 10,
      step: 0.1,
    },
    {
      name: "objective_vehicles_weight",
      label: "Vehicles used",
      description: "per vehicle",
      max: 200,
      step: 1,
    },
    {
      name: "objective_fixed_costs_weight",
      label: "Fixed costs",
      description: "multiplies each vehicle's fixed_cost",
      max: 10,
      step: 0.1,
    },
    {
      name: "objective_total_time_weight",
      label: "Total route time",
      description: "per time unit, with service and waiting",
      max: 100,
      step: 1,
    },
    {
      name: "objective_tardiness_weight",
      label: "Late arrivals",
      description: timeWindowsActive
        ? "per time unit late; allows late visits"
        : "needs active time windows",
      max: 100,
      step: 1,
      disabled: !timeWindowsActive,
    },
    {
      name: "objective_resource_usage_weight",
      label: "Resource usage",
      description: resourcesProvided
        ? "per unit used"
        : "needs a resource constraint",
      max: 100,
      step: 1,
      disabled: !resourcesProvided,
    },
    {
      name: "objective_max_route_weight",
      label: "Longest route",
      description: "evens out routes by time, else distance",
      max: 100,
      step: 1,
    },
  ];

  return (
    <Card>
      <CardHeader>
        <CardTitle>Solver &amp; objective</CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="grid gap-4 @md:grid-cols-2">
          <div className="space-y-2">
            <Label htmlFor="strategy">
              First solution{" "}
              <a
                className="text-primary underline"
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
                    // Radix reports "" when reset() clears the native <form>.
                    if (value) {
                      field.onChange(value);
                    }
                  }}
                >
                  <SelectTrigger id="strategy" className="w-full">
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
          </div>
          <div className="space-y-2">
            <Label htmlFor="metaheuristic">
              Local search{" "}
              <a
                className="text-primary underline"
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
                    // As above: ignore the "" a form reset reports.
                    if (value) {
                      field.onChange(value);
                      // The search-time error depends on this choice.
                      void form.trigger("solver_options.time_limit_seconds");
                    }
                  }}
                >
                  <SelectTrigger id="metaheuristic" className="w-full">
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
            <p className="text-xs text-muted-foreground">
              AUTOMATIC and GREEDY_DESCENT can stop before the search time ends.
            </p>
          </div>
          <div className="space-y-2">
            <Label htmlFor="time_limit">Search time (seconds)</Label>
            <Controller
              control={form.control}
              name="solver_options.time_limit_seconds"
              render={({ field }) => (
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
              )}
            />
            <FieldError
              control={form.control}
              name="solver_options.time_limit_seconds"
            />
            <p className="text-xs text-muted-foreground">
              Solve uses at most 60; a downloaded script can go on longer.
            </p>
          </div>
        </div>
        <div>
          <p className="text-sm font-medium">Objective weights</p>
          <div className="divide-y">
            {weights.map(({ name, ...weight }) => (
              <Controller
                key={name}
                control={form.control}
                name={name}
                render={({ field }) => (
                  <WeightSlider
                    {...weight}
                    value={field.value}
                    onChange={field.onChange}
                  />
                )}
              />
            ))}
          </div>
        </div>
        <div className="grid gap-x-8 gap-y-4 @md:grid-cols-2">
          <Controller
            control={form.control}
            name="solver_options.log_search"
            render={({ field }) => (
              <label className="flex items-center justify-between gap-4 text-sm font-medium">
                <span>
                  OR-Tools logs
                  <span className="block text-xs font-normal text-muted-foreground">
                    in the downloaded script only
                  </span>
                </span>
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
              <label className="flex items-center justify-between gap-4 text-sm font-medium">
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
