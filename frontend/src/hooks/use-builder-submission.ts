import { useCallback, useMemo } from "react";

import { buildPayload, useBuilderStore } from "@/lib/builder";
import { cloneFormDefaults } from "@/lib/builder-defaults";
import { downloadBlob, extractFilename } from "@/lib/download";
import { API_BASE_URL } from "@/lib/utils";

import type {
  BuilderEditors,
  BuilderFormValues,
  SubmissionState,
} from "@/types/builder-models";
import type { UseFormReturn } from "react-hook-form";

interface SubmissionHandlers {
  submission: SubmissionState;
  isGenerating: boolean;
  handleDownloadJson: () => void;
  handleResetForm: () => void;
  onSubmit: (values: BuilderFormValues) => Promise<void>;
}

export const useBuilderSubmission = (
  form: UseFormReturn<BuilderFormValues>,
  editors: BuilderEditors,
): SubmissionHandlers => {
  const submission = useBuilderStore((state) => state.submission);
  const setSubmission = useBuilderStore((state) => state.setSubmission);
  const resetEditors = useBuilderStore((state) => state.resetEditors);

  const handleDownloadJson = useCallback(() => {
    try {
      const payload = buildPayload(form.getValues(), editors);
      const blob = new Blob([JSON.stringify(payload, null, 2)], {
        type: "application/json",
      });

      const filename = `${sanitizeFilenameBase(payload.name)}.json`;
      downloadBlob(blob, filename);
    } catch (error) {
      console.error("Unable to export JSON preview", error);
    }
  }, [form, editors]);

  const onSubmit = useCallback(
    async (values: BuilderFormValues) => {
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
          `${sanitizeFilenameBase(payload.name)}.py`,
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
    },
    [editors, setSubmission],
  );

  const handleResetForm = useCallback(() => {
    form.reset(cloneFormDefaults());
    resetEditors();
    setSubmission({ status: "idle" });
  }, [form, resetEditors, setSubmission]);

  const isGenerating = useMemo(
    () => submission.status === "loading",
    [submission.status],
  );

  return {
    submission,
    isGenerating,
    handleDownloadJson,
    handleResetForm,
    onSubmit,
  };
};

export const extractErrorDetail = (details: unknown): string | null => {
  if (!isRecord(details)) {
    return null;
  }
  const detail = details.detail;
  if (typeof detail === "string") {
    return detail;
  }
  if (!isRecord(detail)) {
    return null;
  }
  if (typeof detail.error === "string") {
    return detail.error;
  }
  if (Array.isArray(detail.errors)) {
    return detail.errors.map(formatValidationError).join("\n");
  }
  return null;
};

/** `{loc: ["body", "vehicles", 0, "id"], msg}` -> "vehicles.0.id: msg" */
const formatValidationError = (error: unknown): string => {
  if (!isRecord(error)) {
    return String(error);
  }
  const msg = typeof error.msg === "string" ? error.msg : "Invalid value";
  const loc = Array.isArray(error.loc)
    ? error.loc.filter((part) => part !== "body").map(String)
    : [];
  return loc.length ? `${loc.join(".")}: ${msg}` : msg;
};

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null;

const sanitizeFilenameBase = (name: string | null | undefined): string => {
  const trimmed = (name ?? "").trim();
  if (!trimmed) {
    return "vrp-builder";
  }
  return trimmed.replace(/\s+/g, "_");
};
