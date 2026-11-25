import { useWatch, type UseFormReturn } from "react-hook-form";

import { zLocation, zResourceConstraint, zVehicle } from "@/api/schemas";
import { buildPayload, constraintAvailability } from "@/lib/builder";
import {
  parseOptionalJSON,
  parseRequiredArray,
  PayloadError,
} from "@/lib/payload-utils";

import type {
  BuilderEditors,
  BuilderFormValues,
  ConstraintAvailability,
  EditorErrorMap,
  SummaryMetric,
} from "@/types/builder-models";

const tryParse = <T>(fn: () => T): T | null => {
  try {
    return fn();
  } catch {
    return null;
  }
};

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

  // Fall back to parsing core editors independently so an error in an optional
  // editor (e.g. while typing penalties) does not gray out unrelated controls.
  const locations =
    preview.payload?.locations ??
    tryParse(() =>
      parseRequiredArray("locations", editors.locations, zLocation),
    );
  const vehicles =
    preview.payload?.vehicles ??
    tryParse(() => parseRequiredArray("vehicles", editors.vehicles, zVehicle));

  const availability: ConstraintAvailability = constraintAvailability(
    locations ?? [],
    vehicles ?? [],
  );

  const timeWindowsActive =
    preview.payload?.constraints.time_windows ??
    (values.constraints.time_windows && availability.timeWindows);

  const resourcesProvided =
    preview.payload != null
      ? preview.payload.resources != null
      : tryParse(() =>
          parseOptionalJSON(
            "resources",
            editors.resources,
            zResourceConstraint,
          ),
        ) != null;

  const metrics: SummaryMetric[] = [
    { label: "Locations", value: locations?.length ?? 0 },
    { label: "Vehicles", value: vehicles?.length ?? 0 },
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
    timeWindowsActive,
    resourcesProvided,
    metrics,
  };
};
