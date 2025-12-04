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
import { Switch } from "@/components/ui/switch";

import type { BuilderFormValues } from "@/types/builder-models";

interface ConstraintsCardProps {
  form: UseFormReturn<BuilderFormValues>;
  autoStates: {
    capacityAvailable: boolean;
    timeWindowsAvailable: boolean;
  };
}

export function ConstraintsCard({ form, autoStates }: ConstraintsCardProps) {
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
              <div className="flex items-center justify-between rounded-xl border border-border bg-card/40 p-4">
                <div>
                  <p className="font-medium text-sm">Vehicle capacity</p>
                  <div className="space-y-0.5 text-xs text-muted-foreground">
                    {!autoStates.capacityAvailable ? (
                      <p className="text-[11px]">
                        Add <code>capacity</code> fields to vehicles in JSON to
                        enable.
                      </p>
                    ) : (
                      <p className="text-[11px]">
                        <code>capacity</code> added – constraint is active
                      </p>
                    )}
                  </div>
                </div>
                <Switch
                  id="constraint-capacity"
                  ref={field.ref}
                  onBlur={field.onBlur}
                  checked={field.value}
                  onCheckedChange={field.onChange}
                  disabled={true}
                />
              </div>
            )}
          />
          <Controller
            control={form.control}
            name="constraints.time_windows"
            render={({ field }) => (
              <div className="flex items-center justify-between rounded-xl border border-border bg-card/40 p-4">
                <div>
                  <p className="font-medium text-sm">Time windows</p>
                  <div className="space-y-0.5 text-xs text-muted-foreground">
                    {!autoStates.timeWindowsAvailable ? (
                      <p className="text-[11px]">
                        Add <code>time_window</code> pairs to locations in JSON
                        to enable.
                      </p>
                    ) : (
                      <p className="text-[11px]">
                        <code>time_window</code> added – constraint is active
                      </p>
                    )}
                  </div>
                </div>
                <Switch
                  id="constraint-time-windows"
                  ref={field.ref}
                  onBlur={field.onBlur}
                  checked={field.value}
                  onCheckedChange={field.onChange}
                  disabled={true}
                />
              </div>
            )}
          />
          <Controller
            control={form.control}
            name="constraints.allow_split_deliveries"
            render={({ field }) => (
              <div className="flex items-center justify-between rounded-xl border border-border bg-card/40 p-4">
                <div>
                  <p className="font-medium text-sm">Split deliveries</p>
                  <p className="text-xs text-muted-foreground">
                    Allow serving a node multiple times
                  </p>
                </div>
                <Switch
                  id="constraint-split-deliveries"
                  ref={field.ref}
                  onBlur={field.onBlur}
                  checked={field.value}
                  onCheckedChange={field.onChange}
                />
              </div>
            )}
          />
        </div>
        <div className="grid gap-4 md:grid-cols-2">
          <Controller
            control={form.control}
            name="constraints.max_route_distance"
            render={({ field }) => (
              <div className="space-y-2">
                <Label>Max route distance (km)</Label>
                <Input
                  type="number"
                  min={0}
                  step={1}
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
                  message={
                    form.formState.errors.constraints?.max_route_distance
                      ?.message
                  }
                />
              </div>
            )}
          />
          <Controller
            control={form.control}
            name="constraints.max_route_time"
            render={({ field }) => (
              <div className="space-y-2">
                <Label>Max route time (minutes)</Label>
                <Input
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
                  message={
                    form.formState.errors.constraints?.max_route_time?.message
                  }
                />
              </div>
            )}
          />
        </div>
      </CardContent>
    </Card>
  );
}
