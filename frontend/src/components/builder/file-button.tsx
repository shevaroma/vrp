import { useRef, type ComponentProps, type ReactNode } from "react";

import { Button } from "@/components/ui/button";

interface FileButtonProps {
  /** Name of the file input for screen readers. */
  label: string;
  /** File types, as in the `accept` of a file input. */
  accept: string;
  variant?: ComponentProps<typeof Button>["variant"];
  className?: string;
  children: ReactNode;
  onFile: (file: File) => void;
}

export function FileButton({
  label,
  accept,
  variant = "outline",
  className,
  children,
  onFile,
}: FileButtonProps) {
  const input = useRef<HTMLInputElement>(null);
  return (
    <>
      <Button
        type="button"
        variant={variant}
        size={variant === "link" ? "inline" : "default"}
        className={className}
        onClick={() => input.current?.click()}
      >
        {children}
      </Button>
      <input
        ref={input}
        type="file"
        accept={accept}
        aria-label={label}
        className="hidden"
        onChange={(event) => {
          const file = event.target.files?.[0];
          // Cleared so the same file can be picked again after a fix.
          event.target.value = "";
          if (file) {
            onFile(file);
          }
        }}
      />
    </>
  );
}
