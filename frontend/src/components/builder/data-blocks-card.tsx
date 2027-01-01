import { FolderOpen } from "lucide-react";
import { useRef } from "react";

import { DataEditor } from "@/components/builder/data-editor";
import { Message } from "@/components/builder/message";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { DATA_PLACEHOLDERS } from "@/lib/builder-constants";

import type {
  BuilderEditors,
  BuilderFormValues,
  EditorKey,
  Problem,
} from "@/types/builder-models";

interface DataBlocksCardProps {
  editors: BuilderEditors;
  problems: Problem[];
  distanceMetric: BuilderFormValues["distance_metric"];
  onEditorChange: (key: EditorKey, value: string) => void;
  onLoadFile: (file: File) => void;
  /** Why the last file could not be loaded. */
  loadError: string | null;
}

export function DataBlocksCard({
  editors,
  problems,
  distanceMetric,
  onEditorChange,
  onLoadFile,
  loadError,
}: DataBlocksCardProps) {
  const fileInput = useRef<HTMLInputElement>(null);

  return (
    <Card>
      <CardHeader className="flex-row items-center justify-between space-y-0">
        <CardTitle>Data</CardTitle>
        <div className="-my-3">
          <Button
            type="button"
            variant="outline"
            className="gap-2"
            onClick={() => fileInput.current?.click()}
          >
            <FolderOpen className="h-4 w-4" /> Load JSON
          </Button>
          <input
            ref={fileInput}
            type="file"
            accept=".json,application/json"
            aria-label="JSON file"
            className="hidden"
            onChange={(event) => {
              const file = event.target.files?.[0];
              // Cleared so the same file can be picked again after a fix.
              event.target.value = "";
              if (file) {
                onLoadFile(file);
              }
            }}
          />
        </div>
      </CardHeader>
      <CardContent className="space-y-6">
        {loadError ? (
          <p
            role="alert"
            className="text-sm break-words whitespace-pre-line text-red-600"
          >
            <Message text={loadError} />
          </p>
        ) : null}
        <DataEditor
          id="locations"
          label="Locations"
          value={editors.locations}
          onChange={(value) => {
            onEditorChange("locations", value);
          }}
          rows={13}
          problems={problems}
          structureExample={DATA_PLACEHOLDERS.locations}
        />
        <DataEditor
          id="vehicles"
          label="Vehicles"
          value={editors.vehicles}
          onChange={(value) => {
            onEditorChange("vehicles", value);
          }}
          rows={7}
          problems={problems}
          structureExample={DATA_PLACEHOLDERS.vehicles}
        />
        {distanceMetric === "matrix" ? (
          <DataEditor
            id="distanceMatrix"
            label="Distance matrix"
            value={editors.distanceMatrix}
            onChange={(value) => {
              onEditorChange("distanceMatrix", value);
            }}
            rows={6}
            problems={problems}
            structureExample={DATA_PLACEHOLDERS.distanceMatrix}
          />
        ) : null}
      </CardContent>
    </Card>
  );
}
