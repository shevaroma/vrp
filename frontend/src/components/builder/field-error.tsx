import { useFormState, type Control, type FieldPath } from "react-hook-form";

import type { BuilderFormValues } from "@/types/builder-models";

interface FieldErrorProps {
  control: Control<BuilderFormValues>;
  name: FieldPath<BuilderFormValues>;
}

/** A field's validation message; subscribes itself, as the React Compiler can't track `formState`. */
export function FieldError({ control, name }: FieldErrorProps) {
  const formState = useFormState({ control, name });
  const message = control.getFieldState(name, formState).error?.message;
  if (!message) {
    return null;
  }
  return <p className="text-sm text-red-600">{message}</p>;
}
