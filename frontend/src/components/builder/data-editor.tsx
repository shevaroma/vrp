import { useId } from "react";

import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from "@/components/ui/accordion";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";

interface DataEditorProps {
  label: string;
  /** Keeps the label for screen readers only, when the title is already shown. */
  hideLabel?: boolean;
  value: string;
  onChange: (value: string) => void;
  rows?: number;
  error?: string;
  structureExample?: string;
}

export function DataEditor({
  label,
  hideLabel = false,
  value,
  onChange,
  rows = 11,
  error,
  structureExample,
}: DataEditorProps) {
  const id = useId();
  const errorId = `${id}-error`;
  return (
    <div className="space-y-1">
      {hideLabel ? null : (
        <div className="flex flex-col gap-1">
          <Label
            htmlFor={id}
            className="text-xs uppercase tracking-wide font-semibold"
          >
            {label}
          </Label>
        </div>
      )}
      {structureExample ? (
        <Accordion type="single" collapsible>
          <AccordionItem value="structure">
            <AccordionTrigger className="text-xs  uppercase tracking-wide text-zinc-600">
              Structure
            </AccordionTrigger>
            <AccordionContent>
              <pre className="max-h-64 overflow-auto rounded border bg-muted/50 p-3 font-mono text-[11px] leading-snug">
                {structureExample}
              </pre>
            </AccordionContent>
          </AccordionItem>
        </Accordion>
      ) : null}
      <Textarea
        id={id}
        aria-label={hideLabel ? label : undefined}
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? errorId : undefined}
        value={value}
        placeholder="Start typing..."
        onChange={(event) => {
          onChange(event.target.value);
        }}
        rows={rows}
        spellCheck={false}
        className="font-mono text-xs"
      />
      {error ? (
        <p id={errorId} className="text-xs text-red-600">
          {error}
        </p>
      ) : null}
    </div>
  );
}
