import { useWatch, type UseFormReturn } from "react-hook-form";

import { zLocations, zResourceConstraint, zVehicles } from "@/api/schemas";
import {
  buildPayload,
  constraintAvailability,
  findEditorProblems,
} from "@/lib/builder";
import {
  parseOptionalJSON,
  parseRequiredJSON,
  PayloadError,
} from "@/lib/payload-utils";

import type {
  BuilderEditors,
  BuilderFormValues,
  ConstraintAvailability,
  Problem,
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
      problems: [],
    };
  } catch (error) {
    const problem: Problem =
      error instanceof PayloadError
        ? error.problem
        : {
            place: null,
            message: (error as Error).message,
            mistakes: [],
            hidden: 0,
          };
    const inEditors = findEditorProblems(values, editors);
    return {
      payload: null,
      json: "",
      problems: inEditors.length > 0 ? inEditors : [problem],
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

  // Parse these on their own so an error in another editor doesn't gray out controls.
  const locations =
    preview.payload?.locations ??
    tryParse(() =>
      parseRequiredJSON("locations", editors.locations, zLocations),
    ) ??
    [];
  const vehicles =
    preview.payload?.vehicles ??
    tryParse(() => parseRequiredJSON("vehicles", editors.vehicles, zVehicles));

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
    problems: preview.problems,
    availability,
    timeWindowsActive,
    resourcesProvided,
    locations,
    vehicleCount: vehicles?.length ?? 0,
  };
};
