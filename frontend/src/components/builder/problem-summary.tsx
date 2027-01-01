import { Message } from "@/components/builder/message";
import { show, summarize } from "@/lib/problems";
import { cn } from "@/lib/utils";

import type { Problem } from "@/types/builder-models";

interface ProblemSummaryProps {
  problem: Problem;
  /** Not in red, for something that is only missing so far. */
  isQuiet: boolean;
}

/** What is wrong, with a button that goes there. */
export function ProblemSummary({ problem, isQuiet }: ProblemSummaryProps) {
  const { place, mistakes } = problem;
  return (
    <p className={cn(!isQuiet && "text-red-600")}>
      <Message text={summarize(problem)} />{" "}
      {place ? (
        <button
          type="button"
          className="cursor-pointer font-medium text-foreground underline underline-offset-2"
          onClick={() => {
            show(place, mistakes.at(0));
          }}
        >
          Show
        </button>
      ) : null}
    </p>
  );
}
