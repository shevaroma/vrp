import { Download } from "lucide-react";
import { useState } from "react";

import { Message } from "@/components/builder/message";
import { Button } from "@/components/ui/button";

import type { RoutingConfigPayload } from "@/api/schemas";

const MAX_SHOWN_CHARS = 1_000_000;

interface RequestPreviewCardProps {
  payload: RoutingConfigPayload | null;
  /** Why there is no payload. */
  error: string | null;
  onDownloadJson: () => void;
  disableDownload: boolean;
  /** The file could be saved and loaded again, but not solved. */
  isRejected: boolean;
}

export function RequestPreviewCard({
  payload,
  error,
  onDownloadJson,
  disableDownload,
  isRejected,
}: RequestPreviewCardProps) {
  const [isOpen, setIsOpen] = useState(false);
  const json = isOpen && payload ? JSON.stringify(payload, null, 2) : "";

  return (
    <details
      className="rounded-lg border bg-card px-5 text-sm"
      onToggle={(event) => {
        setIsOpen(event.currentTarget.open);
      }}
    >
      <summary className="cursor-pointer py-3 font-medium">
        Request JSON
      </summary>
      <div className="space-y-3 pb-5">
        <div className="max-h-[40vh] overflow-auto rounded-md bg-muted p-3 text-xs">
          {error ? (
            <p>
              <Message text={error} />
            </p>
          ) : (
            <pre className="whitespace-pre-wrap">
              {json.length > MAX_SHOWN_CHARS
                ? `${json.slice(0, MAX_SHOWN_CHARS)}\n… Download JSON has the rest.`
                : json}
            </pre>
          )}
        </div>
        <Button
          type="button"
          variant="outline"
          className="w-full gap-2"
          onClick={onDownloadJson}
          disabled={disableDownload}
        >
          <Download className="h-4 w-4" /> Download JSON
        </Button>
        {error ? (
          <p className="text-xs text-muted-foreground">
            A file needs a plan without these mistakes. Until then, the address
            of this page keeps your work.
          </p>
        ) : isRejected ? (
          <p className="text-xs text-muted-foreground">
            You can save this plan and load it again, but it can&apos;t be
            solved until the mistake in the form is fixed.
          </p>
        ) : null}
      </div>
    </details>
  );
}
