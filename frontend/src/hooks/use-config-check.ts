import { useEffect, useState } from "react";

import { extractErrorDetail } from "@/hooks/use-builder-submission";
import { API_BASE_URL } from "@/lib/utils";

const CHECK_DELAY_MS = 500;

/** What the backend would reject in the request `json`, or null. */
export const useConfigCheck = (json: string): string | null => {
  const [rejected, setRejected] = useState({ json: "", message: "" });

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
          const message = extractErrorDetail(await response.json());
          if (message && !controller.signal.aborted) {
            setRejected({ json, message });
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

  return json && rejected.json === json ? rejected.message : null;
};
