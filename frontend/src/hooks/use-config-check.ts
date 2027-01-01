import { useEffect, useState } from "react";

import { readError, readRejections } from "@/lib/api-errors";
import { API_BASE_URL } from "@/lib/utils";

import type { Rejection } from "@/lib/api-errors";

const CHECK_DELAY_MS = 500;

/** The first thing the backend would reject in the request `json`, or null. */
export const useConfigCheck = (json: string): Rejection | null => {
  const [rejected, setRejected] = useState<{
    json: string;
    rejection: Rejection | null;
  }>({ json: "", rejection: null });

  useEffect(() => {
    if (!json) {
      return;
    }
    const controller = new AbortController();

    const check = async () => {
      try {
        const response = await fetch(`${API_BASE_URL}/model/validate`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: json,
          signal: controller.signal,
        });
        if (response.status === 422 || response.status === 413) {
          const body = (await response.json()) as unknown;
          const message = readError(body);
          const rejection =
            readRejections(body).at(0) ??
            (message ? { path: [], message } : null);
          if (rejection && !controller.signal.aborted) {
            setRejected({ json, rejection });
          }
        }
      } catch {
        // Replaced by a newer check, or no backend: Solve reports that.
      }
    };

    const timer = setTimeout(() => {
      void check();
    }, CHECK_DELAY_MS);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [json]);

  return json && rejected.json === json ? rejected.rejection : null;
};
