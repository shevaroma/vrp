import { FolderOpen } from "lucide-react";

import { CsvImport } from "@/components/builder/csv-import";
import { DataEditor } from "@/components/builder/data-editor";
import { FileButton } from "@/components/builder/file-button";
import { Message } from "@/components/builder/message";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { DATA_PLACEHOLDERS } from "@/lib/builder-constants";

import type {
  BuilderEditors,
  BuilderFormValues,
  EditorKey,
  Problem,
} from "@/types/builder-models";
import type { ComponentProps } from "react";

interface DataBlocksCardProps {
  editors: BuilderEditors;
  problems: Problem[];
  distanceMetric: BuilderFormValues["distance_metric"];
  onEditorChange: (key: EditorKey, value: string) => void;
  onLoadFile: (file: File) => void;
  /** Opens a file with a table of locations. */
  onLoadTable: (file: File) => void;
  /** Why the last file could not be loaded. */
  loadError: string | null;
  /** A CSV file that waits for the user's decision. */
  csvImport: ComponentProps<typeof CsvImport> | null;
}

export function DataBlocksCard({
  editors,
  problems,
  distanceMetric,
  onEditorChange,
  onLoadFile,
  onLoadTable,
  loadError,
  csvImport,
}: DataBlocksCardProps) {
  return (
    <Card>
      <CardHeader className="flex-row items-center justify-between space-y-0">
        <CardTitle>Data</CardTitle>
        <FileButton
          label="JSON file"
          accept=".json,application/json"
          className="-my-3 gap-2"
          onFile={onLoadFile}
        >
          <FolderOpen className="h-4 w-4" /> Load JSON
        </FileButton>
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
        {csvImport ? <CsvImport {...csvImport} /> : null}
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
          action={
            <FileButton
              label="CSV file with locations"
              accept=".csv,.tsv,.txt,text/csv"
              variant="link"
              onFile={onLoadTable}
            >
              Import CSV
            </FileButton>
          }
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
