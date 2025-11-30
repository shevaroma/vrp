import * as React from "react";

import { cn } from "@/lib/utils";

const Label = React.forwardRef<
  HTMLLabelElement,
  React.LabelHTMLAttributes<HTMLLabelElement>
>(({ className, ...props }, ref) => (
  <label
    ref={ref}
    className={cn(
      "text-sm font-medium text-zinc-900 dark:text-zinc-200",
      className,
    )}
    {...props}
  />
));
Label.displayName = "Label";

export { Label };
