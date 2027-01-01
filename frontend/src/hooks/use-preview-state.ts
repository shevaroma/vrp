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
      json: JSON.stringify(payload),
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

  // An empty editor isn't a mistake yet, so it isn't flagged.
  const errors: EditorErrorMap =
    preview.cause instanceof PayloadError &&
    editors[preview.cause.editor].trim()
      ? { [preview.cause.editor]: preview.cause.message }
      : {};

  // Parse these on their own so an error in another editor doesn't gray out controls.
  const locations =
    preview.payload?.locations ??
    tryParse(() =>
      parseRequiredArray("locations", editors.locations, zLocation),
    ) ??
    [];
  const vehicles =
    preview.payload?.vehicles ??
    tryParse(() => parseRequiredArray("vehicles", editors.vehicles, zVehicle));

  const availability: ConstraintAvailability = constraintAvailability(
    locations,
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
    locations,
    vehicleCount: vehicles?.length ?? 0,
  };
};
