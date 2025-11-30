import * as React from "react";

import { DataEditor } from "@/components/builder/data-editor";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Switch } from "@/components/ui/switch";
import { DATA_PLACEHOLDERS } from "@/lib/builder-constants";

import type { BuilderEditors, EditorKey } from "@/types/builder";
import type { EditorErrorMap } from "@/types/builder-components";

export interface AdvancedConstraintsCardProps {
  editors: BuilderEditors;
  editorErrors: EditorErrorMap;
  onEditorChange: (key: EditorKey, value: string) => void;
}

export function AdvancedConstraintsCard({
  editors,
  editorErrors,
  onEditorChange,
}: AdvancedConstraintsCardProps) {
  const [pickupEnabled, setPickupEnabled] = React.useState(() =>
    Boolean(editors.pickupsDeliveries.trim()),
  );
  const [penaltiesEnabled, setPenaltiesEnabled] = React.useState(() =>
    Boolean(editors.penalties.trim()),
  );
  const [resourcesEnabled, setResourcesEnabled] = React.useState(() =>
    Boolean(editors.resources.trim()),
  );

  React.useEffect(() => {
    if (editors.pickupsDeliveries.trim()) {
      setPickupEnabled(true);
    }
  }, [editors.pickupsDeliveries]);

  React.useEffect(() => {
    if (editors.penalties.trim()) {
      setPenaltiesEnabled(true);
    }
  }, [editors.penalties]);

  React.useEffect(() => {
    if (editors.resources.trim()) {
      setResourcesEnabled(true);
    }
  }, [editors.resources]);

  const disableSection = (key: EditorKey) => {
    onEditorChange(key, "");
  };

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-lg">Advanced constraints</CardTitle>
        <CardDescription>
          Toggle pickups, penalties, and resource JSON blocks as needed.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-6">
        <ConstraintToggleSection
          title="Pickup & delivery pairs"
          description="Turn on the switch to configure this constraint."
          enabled={pickupEnabled}
          onToggle={(checked) => {
            setPickupEnabled(checked);
            if (!checked) {
              disableSection("pickupsDeliveries");
            }
          }}
        >
          <DataEditor
            // label="Pickup & delivery JSON"
            // description="Paste pickup/delivery index pairs."
            value={editors.pickupsDeliveries}
            onChange={(value) => {
              onEditorChange("pickupsDeliveries", value);
            }}
            rows={6}
            error={editorErrors.pickupsDeliveries}
            structureExample={DATA_PLACEHOLDERS.pickups}
          />
        </ConstraintToggleSection>

        <ConstraintToggleSection
          title="Penalties"
          description="Turn on the switch to configure this constraint."
          enabled={penaltiesEnabled}
          onToggle={(checked) => {
            setPenaltiesEnabled(checked);
            if (!checked) {
              disableSection("penalties");
            }
          }}
        >
          <DataEditor
            // label=""
            // description=""
            value={editors.penalties}
            onChange={(value) => {
              onEditorChange("penalties", value);
            }}
            rows={6}
            error={editorErrors.penalties}
            structureExample={DATA_PLACEHOLDERS.penalties}
          />
        </ConstraintToggleSection>

        <ConstraintToggleSection
          title="Resource constraint"
          description="Turn on the switch to configure this constraint."
          enabled={resourcesEnabled}
          onToggle={(checked) => {
            setResourcesEnabled(checked);
            if (!checked) {
              disableSection("resources");
            }
          }}
        >
          <DataEditor
            // label="Resource constraint JSON"
            // description="Describe custom resource usage and capacity arrays."
            value={editors.resources}
            onChange={(value) => {
              onEditorChange("resources", value);
            }}
            rows={6}
            error={editorErrors.resources}
            structureExample={DATA_PLACEHOLDERS.resources}
          />
        </ConstraintToggleSection>
      </CardContent>
    </Card>
  );
}

interface ConstraintToggleSectionProps {
  title: string;
  description?: string;
  enabled: boolean;
  onToggle: (checked: boolean) => void;
  children: React.ReactNode;
}

function ConstraintToggleSection({
  title,
  description,
  enabled,
  onToggle,
  children,
}: ConstraintToggleSectionProps) {
  return (
    <section className="space-y-3">
      <div className="flex items-center justify-between gap-4">
        <div>
          <p className="text-sm font-medium">{title}</p>
          <p className="text-xs text-muted-foreground">{description}</p>
        </div>
        <Switch checked={enabled} onCheckedChange={onToggle} />
      </div>
      {enabled ? children : null}
    </section>
  );
}
