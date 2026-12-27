import { Download } from "lucide-react";

import { Button } from "@/components/ui/button";

interface RequestPreviewCardProps {
  previewJson: string;
  error?: string | null;
  onDownloadJson: () => void;
  disableDownload: boolean;
}

export function RequestPreviewCard({
  previewJson,
  error,
  onDownloadJson,
  disableDownload,
}: RequestPreviewCardProps) {
  return (
    <details className="rounded-lg border bg-card px-5 text-sm">
      <summary className="cursor-pointer py-3 font-medium">
        Request JSON
      </summary>
      <div className="space-y-3 pb-5">
        <div className="max-h-[40vh] overflow-auto rounded-md bg-muted p-3 text-xs">
          {error ? (
            <p className="whitespace-pre-line">{error}</p>
          ) : (
            <pre className="whitespace-pre-wrap">{previewJson}</pre>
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
      </div>
    </details>
  );
}
