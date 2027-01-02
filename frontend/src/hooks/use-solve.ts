import { useRef } from "react";

import { zSolveResult } from "@/api/schemas";
import { readError } from "@/lib/api-errors";
import {
  abortWhenReplaced,
  buildPayload,
  resultTimeUnit,
  useBuilderStore,
} from "@/lib/builder";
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
  const previous = useRef<SolveState>({ status: "idle" });

  const onSolve = async (values: BuilderFormValues) => {
    let payload;
    try {
      payload = buildPayload(values, editors);
    } catch (error) {
      setSolve({ status: "error", message: (error as Error).message });
      return;
    }

    previous.current = solve.status === "done" ? solve : { status: "idle" };
    const pending: SolveState = { status: "loading" };
    setSolve(pending);
    // Stop, Reset or a newer solve replaces `pending`; cancel this request then.
    const isCurrent = () => useBuilderStore.getState().solve === pending;
    const { signal, unsubscribe } = abortWhenReplaced(isCurrent);

    let response: Response;
    let body: unknown;
    try {
      response = await fetch(`${API_BASE_URL}/model/solve`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
        signal,
      });
      body = await response.json().catch((error: unknown) => {
        if (error instanceof SyntaxError) {
          return null;
        }
        throw error;
      });
    } catch (error) {
      unsubscribe();
      if (isCurrent()) {
        setSolve({
          status: "error",
          message: `Could not reach the backend (${(error as Error).message}).`,
        });
      }
      return;
    }
    unsubscribe();
    if (!isCurrent()) {
      return;
    }

    const operationId = response.headers.get("X-Operation-ID") ?? undefined;
    // A long search answers 200 early, and can still fail after that.
    const failure = readError(body);
    if (!response.ok || failure !== null) {
      setSolve({
        status: "error",
        message:
          failure ??
          `The request failed with status ${response.status.toString()}.`,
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
      timeUnit: resultTimeUnit(values, payload),
      json: JSON.stringify(payload),
      operationId,
    });
  };

  /** Cancels the search and shows the result from before it again. */
  const onStop = () => {
    setSolve(previous.current);
  };

  return { solve, isSolving: solve.status === "loading", onSolve, onStop };
};
