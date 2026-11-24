import { useWatch, type UseFormReturn } from "react-hook-form";

import { buildPayload, constraintAvailability } from "@/lib/builder";
import { PayloadError } from "@/lib/payload-utils";

import type {
  BuilderEditors,
  BuilderFormValues,
  ConstraintAvailability,
  EditorErrorMap,
  SummaryMetric,
} from "@/types/builder-models";

const buildPreview = (values: BuilderFormValues, editors: BuilderEditors) => {
  try {
    const payload = buildPayload(values, editors);
    return {
      payload,
      json: JSON.stringify(payload, null, 2),
      error: null,
      cause: null,
    };
  } catch (error) {
    return {
      payload: null,
      json: "",
      error: (error as Error).message,
      cause: error,
    };
  }
};

/** Builds the request preview from the live form values and editors. */
export const usePreviewState = (
  form: UseFormReturn<BuilderFormValues>,
  editors: BuilderEditors,
) => {
  const values = useWatch({ control: form.control }) as BuilderFormValues;
  const preview = buildPreview(values, editors);

  const errors: EditorErrorMap =
    preview.cause instanceof PayloadError
      ? { [preview.cause.editor]: preview.cause.message }
      : {};

  const availability: ConstraintAvailability = preview.payload
    ? constraintAvailability(
        preview.payload.locations,
        preview.payload.vehicles,
      )
    : { capacity: false, timeWindows: false };

  const metrics: SummaryMetric[] = [
    { label: "Locations", value: preview.payload?.locations.length ?? 0 },
    { label: "Vehicles", value: preview.payload?.vehicles.length ?? 0 },
    {
      label: "Metric",
      value: preview.payload?.distance_metric ?? values.distance_metric,
    },
  ];

  return {
    values,
    payload: preview.payload,
    json: preview.json,
    error: preview.error,
    isValid: !preview.error,
    errors,
    availability,
    metrics,
  };
};
