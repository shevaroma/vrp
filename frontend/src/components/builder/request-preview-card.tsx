import { Database, Download } from "lucide-react";

import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";

import type { SummaryMetric } from "@/types/builder-components";

export interface RequestPreviewCardProps {
  metrics: SummaryMetric[];
  previewJson: string;
  error?: string | null;
  onDownloadJson: () => void;
  disableDownload?: boolean;
}

export function RequestPreviewCard({
  metrics,
  previewJson,
  error,
  onDownloadJson,
  disableDownload,
}: RequestPreviewCardProps) {
  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-base">
          <Database className="h-4 w-4" /> Request preview
        </CardTitle>
        <CardDescription>
          This is what the backend receives right now.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="grid grid-cols-3 gap-3 text-center text-xs">
          {metrics.map((metric) => (
            <div
              key={metric.label}
              className="rounded-lg border bg-zinc-50 py-2"
            >
              <p className="text-[11px] uppercase text-zinc-500">
                {metric.label}
              </p>
              <p className="text-lg font-semibold text-zinc-900">
                {metric.value}
              </p>
            </div>
          ))}
        </div>
        <div className="max-h-[420px] overflow-auto rounded-xl border bg-zinc-950/90 p-3 text-xs text-zinc-50">
          {error ? (
            <p className="text-red-400">{error}</p>
          ) : (
            <pre className="whitespace-pre-wrap">{previewJson}</pre>
          )}
        </div>
        <Button
          type="button"
          variant="outline"
          className="w-full gap-2"
          onClick={onDownloadJson}
          disabled={Boolean(disableDownload)}
        >
          <Download className="h-4 w-4" /> Download JSON
        </Button>
      </CardContent>
    </Card>
  );
}
