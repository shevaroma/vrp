import { zSolveResult } from "@/api/schemas";
import { extractErrorDetail } from "@/hooks/use-builder-submission";
import { buildPayload, useBuilderStore } from "@/lib/builder";
import { API_BASE_URL } from "@/lib/utils";

import type {
  BuilderEditors,
  BuilderFormValues,
  SolveState,
} from "@/types/builder-models";

/** Sends the configuration to `POST /model/solve` and keeps the result in the store. */
export const useSolve = (editors: BuilderEditors) => {
  const solve = useBuilderStore((state) => state.solve);
  const setSolve = useBuilderStore((state) => state.setSolve);

  const onSolve = async (values: BuilderFormValues) => {
    let payload;
    try {
      payload = buildPayload(values, editors);
    } catch (error) {
      setSolve({ status: "error", message: (error as Error).message });
      return;
    }

    const pending: SolveState = { status: "loading" };
    setSolve(pending);
    // A Reset (or a newer solve) replaces `pending`; cancel this request then.
    const isCurrent = () => useBuilderStore.getState().solve === pending;
    const controller = new AbortController();
    const unsubscribe = useBuilderStore.subscribe(() => {
      if (!isCurrent()) {
        controller.abort();
      }
    });

    let response: Response;
    let body: unknown;
    try {
      response = await fetch(`${API_BASE_URL}/model/solve`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
        signal: controller.signal,
      });
      body = await response.json().catch(() => null);
    } catch (error) {
      unsubscribe();
      if (isCurrent()) {
        setSolve({
          status: "error",
          message: `Could not reach the backend: ${(error as Error).message}`,
        });
      }
      return;
    }
    unsubscribe();
    if (!isCurrent()) {
      return;
    }

    const operationId = response.headers.get("X-Operation-ID") ?? undefined;
    if (!response.ok) {
      setSolve({
        status: "error",
        message:
          extractErrorDetail(body) ??
          `Request failed with status ${response.status.toString()}`,
        operationId,
      });
      return;
    }
    const parsed = zSolveResult.safeParse(body);
    if (!parsed.success) {
      setSolve({
        status: "error",
        message: "The backend returned an unexpected solve result.",
        operationId,
      });
      return;
    }
    setSolve({
      status: "done",
      result: parsed.data,
      payload,
      json: JSON.stringify(payload, null, 2),
      operationId,
    });
  };

  return { solve, isSolving: solve.status === "loading", onSolve };
};
