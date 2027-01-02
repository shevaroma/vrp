import { CodeTextarea } from "@/components/builder/code-textarea";
import { Message } from "@/components/builder/message";
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from "@/components/ui/accordion";
import { Label } from "@/components/ui/label";
import { show } from "@/lib/problems";

import type { EditorKey, Problem } from "@/types/builder-models";
import type { ReactNode } from "react";

interface DataEditorProps {
  id: EditorKey;
  label: string;
  /** Label for screen readers only. */
  hideLabel?: boolean;
  value: string;
  onChange: (value: string) => void;
  rows: number;
  /** All problems of the form; some may be in other places. */
  problems: Problem[];
  structureExample: string;
  /** Another way to fill the editor, next to its label. */
  action?: ReactNode;
}

export function DataEditor({
  id,
  label,
  hideLabel = false,
  value,
  onChange,
  rows,
  problems,
  structureExample,
  action,
}: DataEditorProps) {
  const problem = problems.find(({ place }) => place === id);
  const mistakes = problem?.mistakes ?? [];
  const hasMistakes = mistakes.length > 0;
  const errorId = `${id}-error`;
  return (
    <div className="space-y-1">
      {hideLabel ? null : (
        <div className="flex items-center justify-between gap-2">
          <Label htmlFor={id}>{label}</Label>
          {action}
        </div>
      )}
      <Accordion type="single" collapsible>
        <AccordionItem value="structure">
          <AccordionTrigger className="py-2 text-xs text-muted-foreground">
            Structure
          </AccordionTrigger>
          <AccordionContent>
            <pre className="max-h-64 overflow-auto rounded border bg-muted/50 p-3 font-mono text-[11px] leading-snug">
              {structureExample}
            </pre>
          </AccordionContent>
        </AccordionItem>
      </Accordion>
      <CodeTextarea
        id={id}
        aria-label={hideLabel ? label : undefined}
        aria-invalid={hasMistakes || undefined}
        aria-describedby={hasMistakes ? errorId : undefined}
        value={value}
        mistakes={mistakes}
        placeholder="Start typing..."
        onChange={(event) => {
          onChange(event.target.value);
        }}
        rows={rows}
      />
      {hasMistakes ? (
        <ul id={errorId} className="space-y-1 pt-1 text-xs text-red-600">
          {mistakes.map((mistake) => (
            <li key={`${mistake.start.toString()} ${mistake.message}`}>
              <button
                type="button"
                className="cursor-pointer font-medium underline underline-offset-2"
                onClick={() => {
                  show(id, mistake);
                }}
              >
                Line {mistake.line}
              </button>
              : <Message text={mistake.message} />
            </li>
          ))}
          {problem?.hidden ? <li>And {problem.hidden} more.</li> : null}
        </ul>
      ) : null}
    </div>
  );
}
