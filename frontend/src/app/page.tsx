"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { Download, LoaderCircle, Play, RefreshCcw, Square } from "lucide-react";
import { useState } from "react";
import { useForm, type Resolver, type UseFormReturn } from "react-hook-form";

import { AdvancedConstraintsCard } from "@/components/builder/advanced-constraints-card";
import { ConstraintsCard } from "@/components/builder/constraints-card";
import { DataBlocksCard } from "@/components/builder/data-blocks-card";
import { DownloadToast } from "@/components/builder/download-toast";
import { LongLinkNote } from "@/components/builder/long-link-note";
import { Message } from "@/components/builder/message";
import { Notice } from "@/components/builder/notice";
import { ProblemSummary } from "@/components/builder/problem-summary";
import { RequestPreviewCard } from "@/components/builder/request-preview-card";
import { RouteMark } from "@/components/builder/route-mark";
import { ScenarioBasicsCard } from "@/components/builder/scenario-basics-card";
import { SolveResultCard } from "@/components/builder/solve-result-card";
import { SolverObjectiveCard } from "@/components/builder/solver-objective-card";
import { Button } from "@/components/ui/button";
import { useBuilderSubmission } from "@/hooks/use-builder-submission";
import { useConfigCheck } from "@/hooks/use-config-check";
import { useFileDrop } from "@/hooks/use-file-drop";
import { usePreviewState } from "@/hooks/use-preview-state";
import { useShareableUrl } from "@/hooks/use-shareable-url";
import { useSolve } from "@/hooks/use-solve";
import { useBuilderStore } from "@/lib/builder";
import { cloneEditorDefaults, cloneFormDefaults } from "@/lib/builder-defaults";
import { parseConfig } from "@/lib/load-config";
import {
  isCsvFile,
  parseLocationsCsv,
  withLocations,
} from "@/lib/locations-csv";
import { locateRejection, summarize } from "@/lib/problems";
import { formValuesToParams } from "@/lib/share-state";
import { cn } from "@/lib/utils";
import { builderFormSchema, withUsedFields } from "@/schemas/builder-form";

import type { CsvLocations } from "@/lib/locations-csv";
import type {
  BuilderEditors,
  BuilderFormValues,
  EditorKey,
} from "@/types/builder-models";

/** Half of the window; on a small one, a part of the page. */
const PANE = "relative min-w-0 px-4 sm:px-6 split:overflow-y-auto";

interface Snapshot {
  values: BuilderFormValues;
  editors: BuilderEditors;
}

/** A replaced configuration, offered back until the new one is edited. */
interface Undo {
  message: string;
  before: Snapshot;
  after: Snapshot;
}

/** A file with locations that the user hasn't decided on. */
interface CsvFile {
  name: string;
  csv: CsvLocations;
}

const checkForm = zodResolver(builderFormSchema) as Resolver<BuilderFormValues>;

const resolver: Resolver<BuilderFormValues> = (values, ...rest) =>
  checkForm(
    withUsedFields(values, useBuilderStore.getState().editors),
    ...rest,
  );

const count = (n: number, noun: string) =>
  `${n.toString()} ${noun}${n === 1 ? "" : "s"}`;

const isSame = (a: Snapshot, b: Snapshot) =>
  Object.entries(a.editors).every(
    ([key, text]) => text === b.editors[key as EditorKey],
  ) && JSON.stringify(a.values) === JSON.stringify(b.values);

export default function BuilderPage() {
  const editors = useBuilderStore((state) => state.editors);
  const setEditor = useBuilderStore((state) => state.setEditor);
  const [resetCount, setResetCount] = useState(0);
  const [undo, setUndo] = useState<Undo | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [notes, setNotes] = useState<string[]>([]);
  const [csvFile, setCsvFile] = useState<CsvFile | null>(null);

  // One object for the page's lifetime: useShareableUrl's effects depend on it.
  const [initialValues] = useState(cloneFormDefaults);

  const form = useForm<BuilderFormValues>({
    resolver,
    defaultValues: initialValues,
    mode: "onBlur",
  }) as UseFormReturn<BuilderFormValues>;

  const preview = usePreviewState(form, editors);
  const { isGenerating, handleDownloadJson, onSubmit } = useBuilderSubmission(
    form,
    editors,
  );
  const { solve, isSolving, onSolve, onStop } = useSolve(editors);
  const rejection = useConfigCheck(preview.json);
  const problems = rejection
    ? [locateRejection(rejection, editors, preview.values.distance_metric)]
    : preview.problems;
  const problem = problems.at(0) ?? null;
  const previewProblem = preview.problems.at(0);

  const isBlank =
    Object.values(editors).every((text: string) => !text.trim()) &&
    formValuesToParams(preview.values, initialValues).size === 0;

  const showPlan = (after: Snapshot) => {
    form.reset(after.values);
    useBuilderStore.setState({
      editors: after.editors,
      submission: { status: "idle" },
      solve: { status: "idle" },
    });
    setLoadError(null);
    setCsvFile(null);
    setNotes([]);
    setResetCount((count) => count + 1);
  };

  const showWithUndo = (after: Snapshot, message: string) => {
    const before = { values: form.getValues(), editors };
    setUndo({ message, before, after });
    showPlan(after);
  };

  const { isDamaged, linkSize, replaceLink } = useShareableUrl(
    initialValues,
    preview.values,
    editors,
    (shared) => {
      const plan = {
        values: shared.values,
        editors: { ...cloneEditorDefaults(), ...shared.editors },
      };
      if (isBlank) {
        showPlan(plan);
      } else {
        showWithUndo(plan, "Opened the link.");
      }
      setNotes(shared.notes);
    },
  );

  const handleReset = () => {
    const blank = {
      values: cloneFormDefaults(),
      editors: cloneEditorDefaults(),
    };
    replaceLink();
    if (isBlank) {
      showPlan(blank);
    } else {
      showWithUndo(blank, "Configuration cleared.");
    }
  };

  const handleCsvFile = async (file: File) => {
    try {
      const csv = parseLocationsCsv(
        await file.text(),
        form.getValues("distance_metric"),
      );
      setLoadError(null);
      setCsvFile({ name: file.name, csv });
    } catch (error) {
      setCsvFile(null);
      setLoadError(
        `${file.name} can't be imported, so nothing was changed.\n${(error as Error).message}`,
      );
    }
  };

  const handleImport = ({ name, csv }: CsvFile) => {
    replaceLink();
    const { plan } = withLocations(csv, { values: form.getValues(), editors });
    showWithUndo(
      plan,
      `Imported ${count(csv.locations.length, "location")} from ${name}.`,
    );
  };

  const handleLoadFile = async (file: File) => {
    if (isCsvFile(file)) {
      await handleCsvFile(file);
      return;
    }
    try {
      const { notes, ...loaded } = parseConfig(await file.text());
      replaceLink();
      showWithUndo(loaded, `Loaded ${file.name}.`);
      setNotes(notes);
    } catch (error) {
      setLoadError(
        `${file.name} isn't a valid plan, so nothing was changed.\n${(error as Error).message}`,
      );
    }
  };

  useFileDrop((file) => {
    void handleLoadFile(file);
  });

  const isUnfinished = problem?.isUnfinished ?? false;

  const canUndo =
    undo !== null && isSame(undo.after, { values: preview.values, editors });

  return (
    <main className="split:grid split:h-dvh split:grid-cols-2">
      <div className={cn(PANE, "pt-5 split:pr-4")}>
        <div className="mx-auto max-w-148 space-y-5 split:mr-0">
          <h1 className="flex items-center gap-3 text-lg font-semibold tracking-tight">
            <RouteMark />
            VRP Builder
          </h1>
          {isDamaged ? (
            <Notice
              action={isBlank ? "Start a new plan" : "Go on with this plan"}
              onAction={replaceLink}
            >
              <p className="font-medium">
                This link is damaged or cut off, so its plan can&apos;t be
                opened.
              </p>
              <p>
                Copy the whole link again, or ask for the plan&apos;s JSON file.
                The address stays as it is until you{" "}
                {isBlank ? "start a new plan" : "go on with this one"} or load a
                file. What you enter before that isn&apos;t kept in it.
              </p>
            </Notice>
          ) : null}
          {notes.length > 0 ? (
            <Notice
              key={resetCount}
              action="OK"
              onAction={() => {
                setNotes([]);
              }}
            >
              {notes.map((note) => (
                <p key={note}>
                  <Message text={note} />
                </p>
              ))}
            </Notice>
          ) : null}
          <form
            onSubmit={(event) => {
              event.preventDefault();
            }}
            className="@container"
          >
            <DataBlocksCard
              editors={editors}
              problems={problems}
              distanceMetric={preview.values.distance_metric}
              onEditorChange={(key, value) => {
                setLoadError(null);
                setEditor(key, value);
              }}
              onLoadFile={(file) => {
                void handleLoadFile(file);
              }}
              onLoadTable={(file) => {
                void handleCsvFile(file);
              }}
              loadError={loadError}
              csvImport={
                csvFile && {
                  fileName: csvFile.name,
                  csv: csvFile.csv,
                  changes: withLocations(csvFile.csv, {
                    values: preview.values,
                    editors,
                  }).changes,
                  isReplacing: editors.locations.trim() !== "",
                  onImport: () => {
                    handleImport(csvFile);
                  },
                  onCancel: () => {
                    setCsvFile(null);
                  },
                }
              }
            />
            <ScenarioBasicsCard
              form={form}
              locations={preview.locations}
              timeMatrixProvided={editors.timeMatrix.trim() !== ""}
              problem={problem}
            />
            <ConstraintsCard form={form} availability={preview.availability} />

            <AdvancedConstraintsCard
              form={form}
              key={resetCount}
              editors={editors}
              problems={problems}
              onEditorChange={setEditor}
            />

            <SolverObjectiveCard
              form={form}
              timeWindowsActive={preview.timeWindowsActive}
              resourcesProvided={preview.resourcesProvided}
            />

            <div className="sticky bottom-4 z-10 mb-4 flex flex-wrap items-center gap-2 rounded-lg border bg-card p-3 shadow-md">
              <div
                className={cn(
                  "min-w-0 flex-1 basis-44 text-sm break-words text-muted-foreground",
                  problem && !isUnfinished && "basis-full",
                )}
              >
                {canUndo ? (
                  <p>
                    {undo.message}{" "}
                    <button
                      type="button"
                      className="font-medium text-foreground underline"
                      onClick={() => {
                        showPlan(undo.before);
                        setUndo(null);
                      }}
                    >
                      Undo
                    </button>
                  </p>
                ) : null}
                {problem && !(canUndo && isBlank) ? (
                  <ProblemSummary problem={problem} isQuiet={isUnfinished} />
                ) : null}
                {problem || canUndo ? null : (
                  <p>
                    {`${count(preview.locations.length, "location")}, ${count(preview.vehicleCount, "vehicle")}`}
                  </p>
                )}
              </div>
              <div className="ml-auto flex justify-end gap-2 @max-lg:w-full @max-lg:[&>button]:flex-1 @max-lg:[&>button]:px-2 @max-[22rem]:[&_svg:not(.animate-spin)]:hidden">
                <Button
                  type="button"
                  variant="ghost"
                  className="gap-2"
                  onClick={handleReset}
                >
                  <RefreshCcw className="h-4 w-4" /> Reset
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  className="gap-2"
                  disabled={isGenerating || problem !== null}
                  onClick={() => {
                    void form.handleSubmit(onSubmit)();
                  }}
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
                  className="gap-2"
                  disabled={!isSolving && problem !== null}
                  onClick={({ detail }) => {
                    if (!isSolving) {
                      void form.handleSubmit(onSolve)();
                    } else if (detail < 2) {
                      onStop(); // not with the second half of a double-click
                    }
                  }}
                >
                  {isSolving ? (
                    <Square className="h-4 w-4" />
                  ) : (
                    <Play className="h-4 w-4" />
                  )}
                  {isSolving ? "Stop" : "Solve"}
                </Button>
              </div>
            </div>
          </form>
        </div>
      </div>
      <div className={cn(PANE, "py-5 split:pl-4")}>
        <div className="@container mx-auto max-w-148 space-y-4 split:ml-0">
          <SolveResultCard
            solve={solve}
            stops={{
              locations: preview.locations,
              metric: preview.values.distance_metric,
              depotId: preview.values.depot_id,
            }}
            stale={solve.status === "done" && solve.json !== preview.json}
          />
          <RequestPreviewCard
            payload={preview.payload}
            error={previewProblem ? summarize(previewProblem) : null}
            onDownloadJson={handleDownloadJson}
            disableDownload={previewProblem !== undefined}
            isRejected={rejection !== null}
          />
          {linkSize === "short" ? null : (
            <LongLinkNote
              isLost={linkSize === "too long"}
              onDownloadJson={previewProblem ? null : handleDownloadJson}
            />
          )}
        </div>
      </div>
      <DownloadToast />
    </main>
  );
}
