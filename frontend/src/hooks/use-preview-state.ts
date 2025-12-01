import { useMemo } from "react";
import { useWatch, type UseFormReturn } from "react-hook-form";

import { buildPayload } from "@/lib/builder";
import { editorLabels } from "@/lib/builder-constants";

import type {
  BuilderEditors,
  BuilderFormValues,
  EditorErrorMap,
  EditorKey,
  SummaryMetric,
} from "@/types/builder-models";

interface PreviewComputation {
  payload: ReturnType<typeof buildPayload> | null;
  json: string;
  error: string | null;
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
      };
    } catch (error) {
      return {
        payload: null,
        json: "",
        error: (error as Error).message,
      };
    }
  }, [values, editors]);

  const editorErrors = useMemo<EditorErrorMap>(() => {
    if (!preview.error) {
      return {};
    }
    const errorMessage = preview.error;
    const lowered = errorMessage.toLowerCase();
    return (
      Object.entries(editorLabels) as [EditorKey, string][]
    ).reduce<EditorErrorMap>((acc, [key, label]) => {
      if (lowered.includes(label)) {
        acc[key] = errorMessage;
      }
      return acc;
    }, {});
  }, [preview.error]);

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
    metrics,
  };
};
