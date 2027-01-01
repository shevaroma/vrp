import { readError } from "@/lib/api-errors";
import {
  abortWhenReplaced,
  buildPayload,
  useBuilderStore,
} from "@/lib/builder";
import { downloadBlob, extractFilename } from "@/lib/download";
import { API_BASE_URL } from "@/lib/utils";

import type {
  BuilderEditors,
  BuilderFormValues,
  SubmissionState,
} from "@/types/builder-models";
import type { UseFormReturn } from "react-hook-form";

interface SubmissionHandlers {
  isGenerating: boolean;
  handleDownloadJson: () => void;
  onSubmit: (values: BuilderFormValues) => Promise<void>;
}

export const useBuilderSubmission = (
  form: UseFormReturn<BuilderFormValues>,
  editors: BuilderEditors,
): SubmissionHandlers => {
  const submission = useBuilderStore((state) => state.submission);
  const setSubmission = useBuilderStore((state) => state.setSubmission);

  // The button is disabled while the payload doesn't build.
  const handleDownloadJson = () => {
    const payload = buildPayload(form.getValues(), editors);
    const blob = new Blob([JSON.stringify(payload, null, 2)], {
      type: "application/json",
    });
    downloadBlob(blob, `${sanitizeFilenameBase(payload.name)}.json`);
  };

  const onSubmit = async (values: BuilderFormValues) => {
    const pending: SubmissionState = { status: "loading" };
    setSubmission(pending);
    // A Reset replaces `pending`; cancel this download then.
    const isCurrent = () => useBuilderStore.getState().submission === pending;
    const { signal, unsubscribe } = abortWhenReplaced(isCurrent);
    try {
      const payload = buildPayload(values, editors);

      const response = await fetch(`${API_BASE_URL}/model/generate`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
        signal,
      }).catch((error: unknown) => {
        throw new Error(
          `Could not reach the backend (${(error as Error).message}).`,
        );
      });

      const operationId = response.headers.get("X-Operation-ID") ?? undefined;

      if (!response.ok) {
        const details = (await response.json().catch(() => null)) as unknown;
        if (!isCurrent()) {
          return;
        }
        setSubmission({
          status: "error",
          message:
            readError(details) ??
            `The request failed with status ${response.status.toString()}.`,
          operationId,
        });
        return;
      }

      const blob = await response.blob();
      if (!isCurrent()) {
        return;
      }
      const filename = extractFilename(
        response.headers.get("Content-Disposition"),
        `${sanitizeFilenameBase(payload.name)}.py`,
      );
      downloadBlob(blob, filename);

      setSubmission({
        status: "success",
        message: `Downloaded ${filename}.`,
      });
    } catch (error) {
      if (isCurrent()) {
        setSubmission({
          status: "error",
          message: (error as Error).message,
        });
      }
    } finally {
      unsubscribe();
    }
  };

  return {
    isGenerating: submission.status === "loading",
    handleDownloadJson,
    onSubmit,
  };
};

const sanitizeFilenameBase = (name: string): string =>
  name.trim().replace(/\s+/g, "_") || "vrp-builder";
