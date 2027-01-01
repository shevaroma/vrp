import { useId, useState } from "react";

import { DataEditor } from "@/components/builder/data-editor";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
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

const SECTIONS = [
  {
    key: "pickupsDeliveries",
    title: "Pickup & delivery pairs",
    example: DATA_PLACEHOLDERS.pickupsDeliveries,
  },
  {
    key: "keepApart",
    title: "Goods kept apart",
    example: DATA_PLACEHOLDERS.keepApart,
  },
  {
    key: "penalties",
    title: "Penalties",
    example: DATA_PLACEHOLDERS.penalties,
  },
  {
    key: "resources",
    title: "Resource constraint",
    example: DATA_PLACEHOLDERS.resources,
  },
  {
    key: "timeMatrix",
    title: "Travel time matrix",
    example: DATA_PLACEHOLDERS.timeMatrix,
  },
] as const satisfies readonly {
  key: EditorKey;
  title: string;
  example: string;
}[];

export function AdvancedConstraintsCard({
  editors,
  editorErrors,
  onEditorChange,
}: AdvancedConstraintsCardProps) {
  // Sections the user opened or edited; a section with content is always open.
  const [opened, setOpened] = useState<Partial<Record<EditorKey, boolean>>>({});

  return (
    <Card>
      <CardHeader>
        <CardTitle>Advanced constraints</CardTitle>
      </CardHeader>
      <CardContent className="space-y-6">
        {SECTIONS.map(({ key, title, example }) => (
          <ConstraintToggleSection
            key={key}
            title={title}
            enabled={opened[key] === true || editors[key].trim() !== ""}
            onToggle={(checked) => {
              setOpened((current) => ({ ...current, [key]: checked }));
              if (!checked) {
                onEditorChange(key, "");
              }
            }}
          >
            <DataEditor
              label={title}
              hideLabel
              value={editors[key]}
              onChange={(value) => {
                // Keeps it open while its content is being replaced.
                setOpened((current) => ({ ...current, [key]: true }));
                onEditorChange(key, value);
              }}
              rows={6}
              error={editorErrors[key]}
              structureExample={example}
            />
          </ConstraintToggleSection>
        ))}
      </CardContent>
    </Card>
  );
}

interface ConstraintToggleSectionProps {
  title: string;
  enabled: boolean;
  onToggle: (checked: boolean) => void;
  children: ReactNode;
}

function ConstraintToggleSection({
  title,
  enabled,
  onToggle,
  children,
}: ConstraintToggleSectionProps) {
  const id = useId();
  return (
    <section className="space-y-3">
      <div className="flex items-center justify-between gap-4">
        <label htmlFor={id} className="text-sm font-medium">
          {title}
        </label>
        <Switch id={id} checked={enabled} onCheckedChange={onToggle} />
      </div>
      {enabled ? children : null}
    </section>
  );
}
