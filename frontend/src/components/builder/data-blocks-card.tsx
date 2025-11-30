import { DataEditor } from "@/components/builder/data-editor";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { DATA_PLACEHOLDERS } from "@/lib/builder-constants";

import type {
  BuilderEditors,
  BuilderFormValues,
  EditorKey,
} from "@/types/builder";
import type { EditorErrorMap } from "@/types/builder-components";

export interface DataBlocksCardProps {
  editors: BuilderEditors;
  editorErrors: EditorErrorMap;
  distanceMetric: BuilderFormValues["distance_metric"];
  onEditorChange: (key: EditorKey, value: string) => void;
}

export function DataBlocksCard({
  editors,
  editorErrors,
  distanceMetric,
  onEditorChange,
}: DataBlocksCardProps) {
  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-lg">Data blocks</CardTitle>
        <CardDescription>
          Paste or fine-tune the raw JSON arrays the backend validates.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-6">
        <DataEditor
          label="Locations"
          //   description="Each record requires id, x, y, and optional demand/time window info."
          value={editors.locations}
          onChange={(value) => {
            onEditorChange("locations", value);
          }}
          rows={13}
          error={editorErrors.locations}
          structureExample={DATA_PLACEHOLDERS.locations}
        />
        <DataEditor
          label="Vehicles"
          //   description="Provide start/end indices, capacities, and optional priorities."
          value={editors.vehicles}
          onChange={(value) => {
            onEditorChange("vehicles", value);
          }}
          rows={10}
          error={editorErrors.vehicles}
          structureExample={DATA_PLACEHOLDERS.vehicles}
        />
        {distanceMetric === "matrix" ? (
          <DataEditor
            label="Distance matrix"
            // description="Square cost matrix indexed by location order."
            value={editors.distanceMatrix}
            onChange={(value) => {
              onEditorChange("distanceMatrix", value);
            }}
            rows={6}
            error={editorErrors.distanceMatrix}
            structureExample={DATA_PLACEHOLDERS.distanceMatrix}
          />
        ) : null}
      </CardContent>
    </Card>
  );
}
