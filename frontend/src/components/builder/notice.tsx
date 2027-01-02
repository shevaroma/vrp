import { useEffect, useRef, type ReactNode } from "react";

import { Button } from "@/components/ui/button";

interface NoticeProps {
  children: ReactNode;
  /** What the button says and does. */
  action: string;
  onAction: () => void;
}

/** Something about the whole plan that the user should know before going on. */
export function Notice({ children, action, onAction }: NoticeProps) {
  const ref = useRef<HTMLDivElement>(null);

  // A file can be dropped anywhere on the page, also far below.
  useEffect(() => {
    ref.current?.scrollIntoView({ block: "nearest" });
  }, []);

  return (
    <div
      ref={ref}
      role="alert"
      className="flex flex-wrap items-start justify-between gap-x-6 gap-y-3 rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800"
    >
      <div className="min-w-0 flex-1 basis-72 space-y-1.5 break-words">
        {children}
      </div>
      <Button
        type="button"
        variant="outline"
        className="h-8 border-amber-300 bg-transparent text-amber-800 hover:bg-amber-100 hover:text-amber-900"
        onClick={onAction}
      >
        {action}
      </Button>
    </div>
  );
}
