import { Check, X } from "lucide-react";
import { useEffect, useState } from "react";

import { Message } from "@/components/builder/message";
import { useBuilderStore } from "@/lib/builder";

import type { FinishedSubmission } from "@/types/builder-models";

const VISIBLE_MS = 6000;

function Toast({ submission }: { submission: FinishedSubmission }) {
  const setSubmission = useBuilderStore((state) => state.setSubmission);
  const [hovered, setHovered] = useState(false);
  const failed = submission.status === "error";

  // Errors stay until closed; hovering keeps a success open.
  useEffect(() => {
    if (failed || hovered) {
      return;
    }
    const timer = setTimeout(() => {
      setSubmission({ status: "idle" });
    }, VISIBLE_MS);
    return () => {
      clearTimeout(timer);
    };
  }, [failed, hovered, setSubmission]);

  return (
    <div
      className="flex items-start gap-3 rounded-lg border bg-card p-3 text-sm shadow-md motion-safe:animate-in motion-safe:fade-in"
      onMouseEnter={() => {
        setHovered(true);
      }}
      onMouseLeave={() => {
        setHovered(false);
      }}
    >
      {failed ? null : (
        <Check className="mt-0.5 h-4 w-4 shrink-0 text-primary" />
      )}
      <div className="max-h-[50vh] min-w-0 flex-1 space-y-1 overflow-y-auto">
        {failed ? (
          <p className="font-medium text-red-600">Script download failed</p>
        ) : null}
        <p className="break-words whitespace-pre-line">
          <Message text={submission.message} />
        </p>
        {failed && submission.operationId ? (
          <p className="text-xs break-words text-muted-foreground">
            Operation ID: <code>{submission.operationId}</code>
          </p>
        ) : null}
      </div>
      <button
        type="button"
        aria-label="Close"
        className="-m-1 rounded-md p-1.5 text-muted-foreground hover:text-foreground"
        onClick={() => {
          setSubmission({ status: "idle" });
        }}
      >
        <X className="h-4 w-4" />
      </button>
    </div>
  );
}

/** Reports a finished script download; at the top on small screens, clear of the action bar. */
export function DownloadToast() {
  const submission = useBuilderStore((state) => state.submission);

  return (
    <div
      role="status"
      className="fixed inset-x-4 top-4 z-20 split:top-auto split:right-4 split:bottom-4 split:left-auto split:w-88"
    >
      {submission.status === "success" || submission.status === "error" ? (
        <Toast submission={submission} />
      ) : null}
    </div>
  );
}
