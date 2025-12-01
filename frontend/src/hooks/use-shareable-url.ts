import { useEffect } from "react";
import { useWatch, type UseFormReturn } from "react-hook-form";

import type { BuilderFormValues } from "@/types/builder-models";

const trim = (value: string | null | undefined): string => {
  if (typeof value !== "string") {
    return "";
  }
  return value.trim();
};

export const useShareableUrl = (
  form: UseFormReturn<BuilderFormValues>,
  initialValues: BuilderFormValues,
  providedValues?: BuilderFormValues,
) => {
  const watchedValues =
    providedValues ??
    (useWatch({
      control: form.control,
      defaultValue: initialValues,
    }) as BuilderFormValues);

  useEffect(() => {
    if (typeof window === "undefined") {
      return;
    }

    const params = new URLSearchParams();
    const defaults = initialValues;

    const pushTextIfChanged = (
      key: string,
      value: string | null | undefined,
      defaultValue: string | null | undefined,
    ) => {
      const trimmedValue = trim(value);
      const trimmedDefault = trim(defaultValue);
      if (!trimmedValue || trimmedValue === trimmedDefault) {
        return;
      }
      params.set(key, trimmedValue);
    };

    const pushNumberIfChanged = (
      key: string,
      value: number | null | undefined,
      defaultValue: number | null | undefined,
    ) => {
      if (value === null || value === undefined) {
        return;
      }
      if (
        defaultValue !== null &&
        defaultValue !== undefined &&
        value === defaultValue
      ) {
        return;
      }
      params.set(key, String(value));
    };

    const pushBooleanIfChanged = (
      key: string,
      value: boolean,
      defaultValue: boolean,
    ) => {
      if (value === defaultValue) {
        return;
      }
      params.set(key, String(value));
    };

    pushTextIfChanged("name", watchedValues.name, defaults.name);
    pushTextIfChanged(
      "description",
      watchedValues.description,
      defaults.description,
    );

    if (watchedValues.depot_index !== defaults.depot_index) {
      params.set("depot_index", String(watchedValues.depot_index));
    }

    if (watchedValues.distance_metric !== defaults.distance_metric) {
      params.set("distance_metric", watchedValues.distance_metric);
    }

    pushBooleanIfChanged(
      "constraints.capacity",
      watchedValues.constraints.capacity,
      defaults.constraints.capacity,
    );
    pushBooleanIfChanged(
      "constraints.time_windows",
      watchedValues.constraints.time_windows,
      defaults.constraints.time_windows,
    );
    pushBooleanIfChanged(
      "constraints.allow_split_deliveries",
      watchedValues.constraints.allow_split_deliveries,
      defaults.constraints.allow_split_deliveries,
    );
    pushNumberIfChanged(
      "constraints.max_route_distance",
      watchedValues.constraints.max_route_distance,
      defaults.constraints.max_route_distance,
    );
    pushNumberIfChanged(
      "constraints.max_route_time",
      watchedValues.constraints.max_route_time,
      defaults.constraints.max_route_time,
    );

    pushTextIfChanged(
      "solver_options.first_solution_strategy",
      watchedValues.solver_options.first_solution_strategy,
      defaults.solver_options.first_solution_strategy,
    );
    pushNumberIfChanged(
      "solver_options.time_limit_seconds",
      watchedValues.solver_options.time_limit_seconds,
      defaults.solver_options.time_limit_seconds,
    );
    pushBooleanIfChanged(
      "solver_options.log_search",
      watchedValues.solver_options.log_search,
      defaults.solver_options.log_search,
    );

    pushBooleanIfChanged(
      "allow_partial_solution",
      watchedValues.allow_partial_solution,
      defaults.allow_partial_solution,
    );

    pushTextIfChanged(
      "objective_primary",
      watchedValues.objective_primary,
      defaults.objective_primary,
    );
    pushNumberIfChanged(
      "objective_distance_weight",
      watchedValues.objective_distance_weight,
      defaults.objective_distance_weight,
    );
    pushNumberIfChanged(
      "objective_vehicles_weight",
      watchedValues.objective_vehicles_weight,
      defaults.objective_vehicles_weight,
    );
    pushNumberIfChanged(
      "objective_fixed_costs_weight",
      watchedValues.objective_fixed_costs_weight,
      defaults.objective_fixed_costs_weight,
    );

    const queryString = params.toString();
    const nextSearch = queryString ? `?${queryString}` : "";
    const target = `${window.location.pathname}${nextSearch}${window.location.hash}`;

    if (window.location.search !== nextSearch) {
      window.history.replaceState(null, "", target);
    }
  }, [watchedValues, initialValues]);
};
