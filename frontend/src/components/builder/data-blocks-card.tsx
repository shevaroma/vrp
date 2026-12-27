import { DataEditor } from "@/components/builder/data-editor";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { DATA_PLACEHOLDERS } from "@/lib/builder-constants";

import type {
  BuilderEditors,
  BuilderFormValues,
  EditorKey,
  EditorErrorMap,
} from "@/types/builder-models";

interface DataBlocksCardProps {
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
        <CardTitle>Data</CardTitle>
      </CardHeader>
      <CardContent className="space-y-6">
        <DataEditor
          label="Locations"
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
          value={editors.vehicles}
          onChange={(value) => {
            onEditorChange("vehicles", value);
          }}
          rows={7}
          error={editorErrors.vehicles}
          structureExample={DATA_PLACEHOLDERS.vehicles}
        />
        {distanceMetric === "matrix" ? (
          <DataEditor
            label="Distance matrix"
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
