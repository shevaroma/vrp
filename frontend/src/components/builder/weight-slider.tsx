import { Slider } from "@/components/ui/slider";

interface WeightSliderProps {
  label: string;
  value: number | undefined;
  min?: number;
  max?: number;
  step?: number;
  description?: string;
  onChange: (next: number) => void;
}

export function WeightSlider({
  label,
  value,
  min = 0,
  max = 5,
  step = 0.1,
  description,
  onChange,
}: WeightSliderProps) {
  const numericValue = value ?? 0;

  return (
    <div className="space-y-2 rounded-xl border border-border bg-card/40 p-3">
      <div className="flex items-center justify-between text-sm font-medium">
        <span>{label}</span>
        <span className="font-mono text-xs text-muted-foreground">
          {numericValue.toFixed(1)}
        </span>
      </div>
      <Slider
        min={min}
        max={max}
        step={step}
        value={[numericValue]}
        onValueChange={(vals: number[]) => {
          onChange(vals[0]);
        }}
        className="w-full"
      />
      {description ? (
        <p className="text-xs text-muted-foreground">{description}</p>
      ) : null}
    </div>
  );
}
