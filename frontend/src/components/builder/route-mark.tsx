import { cn } from "@/lib/utils";

interface RouteMarkProps {
  className?: string;
  /** Redraws the line in a loop. */
  drawing?: boolean;
}

/** The app's mark: a depot and the route leaving it. */
export function RouteMark({ className, drawing = false }: RouteMarkProps) {
  return (
    <svg
      viewBox="0 0 34 16"
      className={cn("h-4 fill-none stroke-primary stroke-2", className)}
      aria-hidden="true"
    >
      <path
        d="M5 11 17 4l12 7"
        pathLength={1}
        className={drawing ? "motion-safe:animate-draw-route" : undefined}
      />
      <rect
        x="1"
        y="7"
        width="8"
        height="8"
        rx="1"
        className="fill-foreground stroke-none"
      />
      <circle cx="17" cy="4" r="3" className="fill-card" />
      <circle cx="29" cy="11" r="3" className="fill-card" />
    </svg>
  );
}
