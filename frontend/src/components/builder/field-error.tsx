import { useFormState, type Control, type FieldPath } from "react-hook-form";

import type { BuilderFormValues } from "@/types/builder-models";

interface FieldErrorProps {
  control: Control<BuilderFormValues>;
  name: FieldPath<BuilderFormValues>;
}

/**
 * Shows a field's validation message. It subscribes to that field's form state
 * itself, so it re-renders on its own instead of relying on the parent reading
 * `form.formState` (a mutable proxy the React Compiler can't track).
 */
export function FieldError({ control, name }: FieldErrorProps) {
  const formState = useFormState({ control, name });
  const message = control.getFieldState(name, formState).error?.message;
  if (!message) {
    return null;
  }
  return <p className="text-sm text-red-600">{message}</p>;
}
