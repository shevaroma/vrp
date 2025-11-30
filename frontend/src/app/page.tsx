"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { Download, RefreshCcw } from "lucide-react";
import * as React from "react";
import {
  useForm,
  useWatch,
  type Resolver,
  type SubmitHandler,
  type UseFormReturn,
} from "react-hook-form";

import { AdvancedConstraintsCard } from "@/components/builder/advanced-constraints-card";
import { BackendConnectionCard } from "@/components/builder/backend-connection-card";
import { ConstraintsCard } from "@/components/builder/constraints-card";
import { DataBlocksCard } from "@/components/builder/data-blocks-card";
import { RequestPreviewCard } from "@/components/builder/request-preview-card";
import { ScenarioBasicsCard } from "@/components/builder/scenario-basics-card";
import { SolverObjectiveCard } from "@/components/builder/solver-objective-card";
import { Button } from "@/components/ui/button";
import { buildPayload, useBuilderStore } from "@/lib/builder";
import { editorLabels } from "@/lib/builder-constants";
import { cloneFormDefaults } from "@/lib/builder-defaults";
import { downloadBlob, extractFilename } from "@/lib/download";
import { API_BASE_URL } from "@/lib/utils";
import { builderFormSchema } from "@/schemas/builder-form";

import type { BuilderFormValues, EditorKey } from "@/types/builder";
import type { EditorErrorMap, SummaryMetric } from "@/types/builder-components";

export default function BuilderPage() {
  const editors = useBuilderStore((state) => state.editors);
  const setEditor = useBuilderStore((state) => state.setEditor);
  const resetEditors = useBuilderStore((state) => state.resetEditors);
  const submission = useBuilderStore((state) => state.submission);
  const setSubmission = useBuilderStore((state) => state.setSubmission);

  const initialValues = React.useMemo(() => cloneFormDefaults(), []);
  const form = useForm<BuilderFormValues>({
    resolver: zodResolver(builderFormSchema) as Resolver<BuilderFormValues>,
    defaultValues: initialValues,
    mode: "onBlur",
  }) as UseFormReturn<BuilderFormValues>;

  const watchedValues = useWatch({
    control: form.control,
    defaultValue: initialValues,
  }) as BuilderFormValues;

  const previewState = React.useMemo(() => {
    try {
      const payload = buildPayload(watchedValues, editors);
      return {
        payload,
        json: JSON.stringify(payload, null, 2),
        error: null,
      };
    } catch (error) {
      return {
        payload: null,
        json: "",
        error: (error as Error).message,
      };
    }
  }, [watchedValues, editors]);

  const editorErrors = React.useMemo<EditorErrorMap>(() => {
    if (!previewState.error) {
      return {};
    }
    const lowered = previewState.error.toLowerCase();
    return (
      Object.entries(editorLabels) as [EditorKey, string][]
    ).reduce<EditorErrorMap>((acc, [key, label]) => {
      if (lowered.includes(label)) {
        acc[key] = previewState.error;
      }
      return acc;
    }, {});
  }, [previewState.error]);

  const hasCapacityKeyword = React.useMemo(
    () => /capacity/i.test(editors.vehicles),
    [editors.vehicles],
  );

  const hasTimeWindowKeyword = React.useMemo(
    () => /time_window/i.test(editors.locations),
    [editors.locations],
  );

  React.useEffect(() => {
    const current = form.getValues("constraints.capacity");
    if (hasCapacityKeyword && !current) {
      form.setValue("constraints.capacity", true, {
        shouldDirty: true,
        shouldValidate: false,
      });
    }
    if (!hasCapacityKeyword && current) {
      form.setValue("constraints.capacity", false, {
        shouldDirty: true,
        shouldValidate: false,
      });
    }
  }, [form, hasCapacityKeyword]);

  React.useEffect(() => {
    const current = form.getValues("constraints.time_windows");
    if (hasTimeWindowKeyword && !current) {
      form.setValue("constraints.time_windows", true, {
        shouldDirty: true,
        shouldValidate: false,
      });
    }
    if (!hasTimeWindowKeyword && current) {
      form.setValue("constraints.time_windows", false, {
        shouldDirty: true,
        shouldValidate: false,
      });
    }
  }, [form, hasTimeWindowKeyword]);

  const summaryMetrics = React.useMemo<SummaryMetric[]>(() => {
    return [
      {
        label: "Locations",
        value: previewState.payload?.locations.length ?? 0,
      },
      {
        label: "Vehicles",
        value: previewState.payload?.vehicles.length ?? 0,
      },
      {
        label: "Metric",
        value:
          previewState.payload?.distance_metric ??
          watchedValues.distance_metric,
      },
    ];
  }, [previewState.payload, watchedValues.distance_metric]);

  const isGenerating = submission.status === "loading";

  React.useEffect(() => {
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
      const trimmedValue = typeof value === "string" ? value.trim() : "";
      const trimmedDefault =
        typeof defaultValue === "string" ? defaultValue.trim() : "";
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

  const handleResetForm = () => {
    form.reset(cloneFormDefaults());
    resetEditors();
    setSubmission({ status: "idle" });
  };

  const handleDownloadJson = () => {
    try {
      const payload = buildPayload(form.getValues(), editors);
      const blob = new Blob([JSON.stringify(payload, null, 2)], {
        type: "application/json",
      });
      const filename = `${payload.name || "vrp-builder"}-preview.json`;
      downloadBlob(blob, filename);
    } catch (error) {
      console.error("Unable to export JSON preview", error);
    }
  };

  const isRecord = (value: unknown): value is Record<string, unknown> =>
    typeof value === "object" && value !== null;

  const extractErrorDetail = (details: unknown): string | null => {
    if (!isRecord(details)) {
      return null;
    }
    const detail = details.detail;
    if (typeof detail === "string") {
      return detail;
    }
    if (isRecord(detail) && typeof detail.error === "string") {
      return detail.error;
    }
    if (isRecord(detail) && detail.errors) {
      return JSON.stringify(detail.errors, null, 2);
    }
    return null;
  };

  const onSubmit: SubmitHandler<BuilderFormValues> = async (values) => {
    try {
      const payload = buildPayload(values, editors);
      setSubmission({ status: "loading", message: "Requesting solver..." });

      const response = await fetch(`${API_BASE_URL}/model/generate`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });

      const operationId = response.headers.get("X-Operation-ID") ?? undefined;

      if (!response.ok) {
        let errorMessage = `Request failed with status ${response.status.toString()}`;
        try {
          const details = (await response.json()) as unknown;
          const parsedDetail = extractErrorDetail(details);
          if (parsedDetail) {
            errorMessage = parsedDetail;
          }
        } catch (err) {
          console.error("Failed to parse error response", err);
        }
        setSubmission({
          status: "error",
          message: errorMessage,
          operationId,
        });
        return;
      }

      const blob = await response.blob();
      const filename = extractFilename(
        response.headers.get("Content-Disposition"),
        `${payload.name}.py`,
      );
      downloadBlob(blob, filename);

      setSubmission({
        status: "success",
        message: `Downloaded ${filename}`,
        filename,
        operationId,
      });
    } catch (error) {
      setSubmission({
        status: "error",
        message: (error as Error).message,
      });
    }
  };

  return (
    <div className="mx-auto flex max-w-6xl flex-col gap-6 px-4 py-10 sm:px-6 lg:px-8">
      <header className="space-y-2">
        <p className="text-xs uppercase tracking-[0.25em] text-zinc-500 dark:text-white">
          VRP Builder
        </p>
        <h1 className="text-3xl font-semibold text-zinc-900 dark:text-white">
          Configure, validate, and download your solver
        </h1>
        <p className="max-w-3xl text-sm text-zinc-600 dark:text-white">
          Enter scenario details, enable desired constraints, and generate a
          ready-to-run OR-Tools script via FastAPI.
        </p>
      </header>

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_348px]">
        <form // eslint-disable-next-line @typescript-eslint/no-misused-promises
          onSubmit={form.handleSubmit(onSubmit)}
          className="space-y-6"
        >
          <ScenarioBasicsCard form={form} />
          <DataBlocksCard
            editors={editors}
            editorErrors={editorErrors}
            distanceMetric={watchedValues.distance_metric}
            onEditorChange={setEditor}
          />
          <ConstraintsCard
            form={form}
            autoStates={{
              capacityAvailable: hasCapacityKeyword,
              timeWindowsAvailable: hasTimeWindowKeyword,
            }}
          />

          <AdvancedConstraintsCard
            editors={editors}
            editorErrors={editorErrors}
            onEditorChange={setEditor}
          />

          <SolverObjectiveCard form={form} />

          <div className="space-y-2">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-end">
              <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:gap-3">
                <Button
                  type="submit"
                  className="gap-2"
                  disabled={isGenerating || Boolean(previewState.error)}
                >
                  <Download className="h-4 w-4" /> Download script
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  className="gap-2"
                  onClick={handleResetForm}
                >
                  <RefreshCcw className="h-4 w-4" /> Reset
                </Button>
              </div>
            </div>
            {previewState.error ? (
              <p className="text-sm text-red-600 text-right">
                Cannot build payload yet: {previewState.error}
              </p>
            ) : null}
          </div>
        </form>
        <aside className="space-y-6">
          <RequestPreviewCard
            metrics={summaryMetrics}
            previewJson={previewState.json}
            error={previewState.error}
            onDownloadJson={handleDownloadJson}
            disableDownload={Boolean(previewState.error)}
          />
          <BackendConnectionCard submission={submission} />
        </aside>
      </div>
    </div>
  );
}
