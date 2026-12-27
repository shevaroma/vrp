"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { Download, LoaderCircle, Play, RefreshCcw } from "lucide-react";
import { useState } from "react";
import { useForm, type Resolver, type UseFormReturn } from "react-hook-form";

import { AdvancedConstraintsCard } from "@/components/builder/advanced-constraints-card";
import { ConstraintsCard } from "@/components/builder/constraints-card";
import { DataBlocksCard } from "@/components/builder/data-blocks-card";
import { DownloadToast } from "@/components/builder/download-toast";
import { RequestPreviewCard } from "@/components/builder/request-preview-card";
import { ScenarioBasicsCard } from "@/components/builder/scenario-basics-card";
import { SolveResultCard } from "@/components/builder/solve-result-card";
import { SolverObjectiveCard } from "@/components/builder/solver-objective-card";
import { Button } from "@/components/ui/button";
import { useBuilderSubmission } from "@/hooks/use-builder-submission";
import { usePreviewState } from "@/hooks/use-preview-state";
import { useShareableUrl } from "@/hooks/use-shareable-url";
import { useSolve } from "@/hooks/use-solve";
import { useBuilderStore } from "@/lib/builder";
import { cloneFormDefaults } from "@/lib/builder-defaults";
import { builderFormSchema } from "@/schemas/builder-form";

import type { BuilderFormValues } from "@/types/builder-models";

export default function BuilderPage() {
  const editors = useBuilderStore((state) => state.editors);
  const setEditor = useBuilderStore((state) => state.setEditor);
  const [resetCount, setResetCount] = useState(0);

  // One object for the page's lifetime: useShareableUrl's effects depend on it.
  const [initialValues] = useState(cloneFormDefaults);

  const form = useForm<BuilderFormValues>({
    resolver: zodResolver(builderFormSchema) as Resolver<BuilderFormValues>,
    defaultValues: initialValues,
    mode: "onBlur",
  }) as UseFormReturn<BuilderFormValues>;

  const preview = usePreviewState(form, editors);
  const { isGenerating, handleDownloadJson, handleResetForm, onSubmit } =
    useBuilderSubmission(form, editors);
  const { solve, isSolving, onSolve } = useSolve(editors);

  useShareableUrl(form, initialValues, preview.values, editors, setEditor);

  return (
    <div className="mx-auto flex max-w-6xl flex-col gap-6 px-4 py-10 sm:px-6 lg:px-8">
      <header className="space-y-2">
        <p className="text-xs uppercase tracking-[0.25em] text-zinc-500">
          VRP Builder
        </p>
        <h1 className="text-3xl font-semibold text-zinc-900">
          Configure, solve, and download your solver
        </h1>
        <p className="max-w-3xl text-sm text-zinc-600">
          Enter scenario details, enable desired constraints, and generate a
          ready-to-run OR-Tools script via FastAPI, or solve it on the server
          and see the routes.
        </p>
      </header>

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_348px]">
        <div className="min-w-0 space-y-6">
          <form // eslint-disable-next-line @typescript-eslint/no-misused-promises
            onSubmit={form.handleSubmit(onSubmit)}
            className="space-y-6"
          >
            <ScenarioBasicsCard
              form={form}
              timeMatrixProvided={editors.timeMatrix.trim() !== ""}
            />
            <DataBlocksCard
              editors={editors}
              editorErrors={preview.errors}
              distanceMetric={preview.values.distance_metric}
              onEditorChange={setEditor}
            />
            <ConstraintsCard form={form} availability={preview.availability} />

            <AdvancedConstraintsCard
              key={resetCount}
              editors={editors}
              editorErrors={preview.errors}
              onEditorChange={setEditor}
            />

            <SolverObjectiveCard
              form={form}
              timeWindowsActive={preview.timeWindowsActive}
              resourcesProvided={preview.resourcesProvided}
            />

            <div className="space-y-2">
              <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-end">
                <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:gap-3">
                  <Button
                    type="submit"
                    className="gap-2"
                    disabled={isGenerating || !preview.isValid}
                  >
                    {isGenerating ? (
                      <LoaderCircle className="h-4 w-4 animate-spin" />
                    ) : (
                      <Download className="h-4 w-4" />
                    )}
                    Download script
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    className="gap-2"
                    disabled={isSolving || !preview.isValid}
                    onClick={() => {
                      void form.handleSubmit(onSolve)();
                    }}
                  >
                    {isSolving ? (
                      <LoaderCircle className="h-4 w-4 animate-spin" />
                    ) : (
                      <Play className="h-4 w-4" />
                    )}
                    Solve
                  </Button>
                  <Button
                    type="button"
                    variant="secondary"
                    className="gap-2"
                    onClick={() => {
                      handleResetForm();
                      setResetCount((count) => count + 1);
                    }}
                  >
                    <RefreshCcw className="h-4 w-4" /> Reset
                  </Button>
                </div>
              </div>
              {preview.error ? (
                <p className="whitespace-pre-line text-right text-sm text-red-600">
                  Cannot build payload yet: {preview.error}
                </p>
              ) : null}
            </div>
          </form>
          {solve.status !== "idle" ? (
            <SolveResultCard
              solve={solve}
              stale={solve.status === "done" && solve.json !== preview.json}
            />
          ) : null}
        </div>
        <aside className="space-y-6">
          <RequestPreviewCard
            metrics={preview.metrics}
            previewJson={preview.json}
            error={preview.error}
            onDownloadJson={handleDownloadJson}
            disableDownload={!preview.isValid}
          />
        </aside>
      </div>
      <DownloadToast />
    </div>
  );
}
