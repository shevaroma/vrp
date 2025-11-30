import { useState, useEffect } from "react";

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

import type {
  BuilderEditors,
  EditorKey,
  EditorErrorMap,
} from "@/types/builder-models";
import type { ReactNode } from "react";

interface AdvancedConstraintsCardProps {
  editors: BuilderEditors;
  editorErrors: EditorErrorMap;
  onEditorChange: (key: EditorKey, value: string) => void;
}

export function AdvancedConstraintsCard({
  editors,
  editorErrors,
  onEditorChange,
}: AdvancedConstraintsCardProps) {
  const [pickupEnabled, setPickupEnabled] = useState(() =>
    Boolean(editors.pickupsDeliveries.trim()),
  );
  const [penaltiesEnabled, setPenaltiesEnabled] = useState(() =>
    Boolean(editors.penalties.trim()),
  );
  const [resourcesEnabled, setResourcesEnabled] = useState(() =>
    Boolean(editors.resources.trim()),
  );

  useEffect(() => {
    if (editors.pickupsDeliveries.trim()) {
      setPickupEnabled(true);
    }
  }, [editors.pickupsDeliveries]);

  useEffect(() => {
    if (editors.penalties.trim()) {
      setPenaltiesEnabled(true);
    }
  }, [editors.penalties]);

  useEffect(() => {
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
  children: ReactNode;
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
