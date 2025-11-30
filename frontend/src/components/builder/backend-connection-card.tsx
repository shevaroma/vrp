import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { API_BASE_URL } from "@/lib/utils";

import type { SubmissionState } from "@/types/builder";

export interface BackendConnectionCardProps {
  submission: SubmissionState;
}

export function BackendConnectionCard({
  submission,
}: BackendConnectionCardProps) {
  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">Backend connection</CardTitle>
        <CardDescription>
          Requests hit <code>{API_BASE_URL}</code>
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-3 text-sm">
        <p>
          Status: <span className="font-medium">{submission.status}</span>
        </p>
        {submission.message ? (
          <p className="text-zinc-600">{submission.message}</p>
        ) : null}
        {submission.filename ? (
          <p className="text-zinc-600">
            Last download: <code>{submission.filename}</code>
          </p>
        ) : null}
        {submission.operationId ? (
          <p className="text-zinc-600">
            Operation ID: <code>{submission.operationId}</code>
          </p>
        ) : null}
      </CardContent>
    </Card>
  );
}
