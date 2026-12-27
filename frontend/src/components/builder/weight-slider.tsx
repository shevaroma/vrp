import { useId } from "react";

import { Slider } from "@/components/ui/slider";

interface WeightSliderProps {
  label: string;
  value: number;
  max: number;
  step: number;
  description: string;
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
      className="grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)_2.5rem] items-center gap-4 py-2 text-sm data-[disabled=true]:opacity-60"
      data-disabled={disabled}
    >
      <div>
        <span id={labelId} className="font-medium">
          {label}
        </span>
        <span className="block text-xs text-muted-foreground">
          {description}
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
      />
      <span className="text-right font-mono text-xs">
        {value.toFixed(step >= 1 ? 0 : 1)}
      </span>
    </div>
  );
}
