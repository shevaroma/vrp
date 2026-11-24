import { useMemo } from "react";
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

interface PreviewComputation {
  payload: ReturnType<typeof buildPayload> | null;
  json: string;
  error: string | null;
  cause: unknown;
}

export const usePreviewState = (
  form: UseFormReturn<BuilderFormValues>,
  editors: BuilderEditors,
) => {
  const watchedValues = useWatch({ control: form.control }) as
    | BuilderFormValues
    | undefined;
  const values: BuilderFormValues = watchedValues ?? form.getValues();

  const preview = useMemo<PreviewComputation>(() => {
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
  }, [values, editors]);

  const editorErrors = useMemo<EditorErrorMap>(() => {
    if (!(preview.cause instanceof PayloadError)) {
      return {};
    }
    return { [preview.cause.editor]: preview.cause.message };
  }, [preview.cause]);

  const availability = useMemo<ConstraintAvailability>(
    () =>
      preview.payload
        ? constraintAvailability(
            preview.payload.locations,
            preview.payload.vehicles,
          )
        : { capacity: false, timeWindows: false },
    [preview.payload],
  );

  const metrics = useMemo<SummaryMetric[]>(() => {
    return [
      {
        label: "Locations",
        value: preview.payload?.locations.length ?? 0,
      },
      {
        label: "Vehicles",
        value: preview.payload?.vehicles.length ?? 0,
      },
      {
        label: "Metric",
        value: preview.payload?.distance_metric ?? values.distance_metric,
      },
    ];
  }, [preview.payload, values.distance_metric]);

  return {
    values,
    payload: preview.payload,
    json: preview.json,
    error: preview.error,
    isValid: !preview.error,
    errors: editorErrors,
    availability,
    metrics,
  };
};
