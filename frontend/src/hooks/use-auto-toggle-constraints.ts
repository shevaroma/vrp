import { useEffect, useMemo } from "react";

import type { BuilderEditors, BuilderFormValues } from "@/types/builder-models";
import type { UseFormReturn } from "react-hook-form";

export const useAutoToggleConstraints = (
  form: UseFormReturn<BuilderFormValues>,
  editors: BuilderEditors,
) => {
  const capacityAvailable = useMemo(
    () => /capacity/i.test(editors.vehicles),
    [editors.vehicles],
  );

  const timeWindowsAvailable = useMemo(
    () => /time_window/i.test(editors.locations),
    [editors.locations],
  );

  useEffect(() => {
    const current = form.getValues("constraints.capacity");
    if (capacityAvailable && !current) {
      form.setValue("constraints.capacity", true, {
        shouldDirty: true,
        shouldValidate: false,
      });
    }
    if (!capacityAvailable && current) {
      form.setValue("constraints.capacity", false, {
        shouldDirty: true,
        shouldValidate: false,
      });
    }
  }, [form, capacityAvailable]);

  useEffect(() => {
    const current = form.getValues("constraints.time_windows");
    if (timeWindowsAvailable && !current) {
      form.setValue("constraints.time_windows", true, {
        shouldDirty: true,
        shouldValidate: false,
      });
    }
    if (!timeWindowsAvailable && current) {
      form.setValue("constraints.time_windows", false, {
        shouldDirty: true,
        shouldValidate: false,
      });
    }
  }, [form, timeWindowsAvailable]);

  return { capacityAvailable, timeWindowsAvailable };
};
