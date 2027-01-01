import { useEffect, useRef, useState } from "react";

import { scrollToMistake } from "@/lib/problems";
import { cn } from "@/lib/utils";

import type { Mistake } from "@/types/builder-models";
import type { ComponentProps } from "react";

// More lines than fit on any screen; only these numbers are drawn.
const DRAWN_LINES = 150;

type CodeTextareaProps = Omit<ComponentProps<"textarea">, "value"> & {
  value: string;
  mistakes: Mistake[];
};

/** A text box with line numbers that highlights the lines with mistakes. */
export function CodeTextarea({
  value,
  mistakes,
  onChange,
  ...props
}: CodeTextareaProps) {
  const editor = useRef<HTMLTextAreaElement>(null);
  const isPasted = useRef(false);
  const [scroll, setScroll] = useState({ top: 0, left: 0, firstLine: 1 });

  const first = mistakes.at(0);
  const firstRef = useRef(first);
  useEffect(() => {
    firstRef.current = first;
  });
  // While typing, the text shouldn't jump away.
  useEffect(() => {
    const element = editor.current;
    if (
      element &&
      firstRef.current &&
      (isPasted.current || document.activeElement !== element)
    ) {
      scrollToMistake(element, firstRef.current);
    }
  }, [first?.line, first?.start]);

  const lineCount = value.split("\n").length;
  const wrong = new Set(mistakes.map(({ line }) => line));
  const drawn = Array.from(
    { length: Math.min(DRAWN_LINES, lineCount - scroll.firstLine + 1) },
    (_, index) => scroll.firstLine + index,
  );
  const digits = `${Math.max(lineCount.toString().length, 2).toString()}ch`;
  const gutter = `calc(${digits} + 1rem + 1px)`;
  const placeOf = (line: number) => ({
    top: `calc(0.5rem + ${(line - 1).toString()}rem - ${scroll.top.toString()}px)`,
  });

  return (
    <div className="relative flex overflow-hidden rounded-md border border-input bg-card font-mono text-xs leading-4 focus-within:ring-2 focus-within:ring-ring has-aria-invalid:border-red-600">
      <div
        aria-hidden="true"
        className="pointer-events-none shrink-0 border-r select-none"
        style={{ width: gutter }}
      >
        {Array.from(wrong, (line) => (
          <div
            key={line}
            data-line={line}
            className="absolute inset-x-0 h-4 bg-red-100"
            style={placeOf(line)}
          />
        ))}
        <div
          className="absolute inset-y-0 right-0 overflow-hidden"
          style={{ left: gutter }}
        >
          {/* Invisible copies of the lines put the marks under the wrong values. */}
          {mistakes.map(({ line, start, end }) => (
            <span
              key={start}
              className="absolute whitespace-pre text-transparent"
              style={{
                ...placeOf(line),
                left: `calc(0.75rem - ${scroll.left.toString()}px)`,
              }}
            >
              {value.slice(value.lastIndexOf("\n", start - 1) + 1, start)}
              <mark
                data-start={start}
                className="rounded-xs bg-red-300 text-transparent"
              >
                {value.slice(start, end)}
              </mark>
            </span>
          ))}
        </div>
        {drawn.map((line) => (
          <div
            key={line}
            className={cn(
              "absolute left-2 text-right text-muted-foreground",
              wrong.has(line) && "font-semibold text-red-700",
            )}
            style={{ ...placeOf(line), width: digits }}
          >
            {line}
          </div>
        ))}
      </div>
      <textarea
        ref={editor}
        wrap="off"
        spellCheck={false}
        value={value}
        onChange={(event) => {
          const { inputType } = event.nativeEvent as InputEvent;
          isPasted.current =
            inputType === "insertFromPaste" || inputType === "insertFromDrop";
          onChange?.(event);
        }}
        onScroll={({ currentTarget }) => {
          const { scrollTop, scrollLeft } = currentTarget;
          const height = parseFloat(getComputedStyle(currentTarget).lineHeight);
          setScroll({
            top: scrollTop,
            left: scrollLeft,
            firstLine: Math.max(Math.floor(scrollTop / height), 1),
          });
        }}
        className="relative block min-w-0 flex-1 resize-y bg-transparent px-3 py-2 outline-none placeholder:text-muted-foreground"
        {...props}
      />
    </div>
  );
}
