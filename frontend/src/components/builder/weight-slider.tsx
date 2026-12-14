import { useId } from "react";

import { Slider } from "@/components/ui/slider";

interface WeightSliderProps {
  label: string;
  value: number;
  max: number;
  step: number;
  description?: string;
  disabled?: boolean;
  onChange: (next: number) => void;
}

export function WeightSlider({
  label,
  value,
  max,
  step,
  description,
  disabled = false,
  onChange,
}: WeightSliderProps) {
  const labelId = useId();

  return (
    <div
      className="space-y-2 rounded-xl border border-border bg-card/40 p-3 data-[disabled=true]:opacity-60"
      data-disabled={disabled}
    >
      <div className="flex items-center justify-between text-sm font-medium">
        <span id={labelId}>{label}</span>
        <span className="font-mono text-xs text-muted-foreground">
          {value.toFixed(step >= 1 ? 0 : 1)}
        </span>
      </div>
      <Slider
        aria-labelledby={labelId}
        min={0}
        max={max}
        step={step}
        value={[value]}
        onValueChange={(vals: number[]) => {
          onChange(vals[0]);
        }}
        disabled={disabled}
        className="w-full"
      />
      {description ? (
        <p className="text-xs text-muted-foreground">{description}</p>
      ) : null}
    </div>
  );
}
