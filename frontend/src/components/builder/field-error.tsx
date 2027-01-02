import { useFormState, type Control, type FieldPath } from "react-hook-form";

import { Message } from "@/components/builder/message";

import type { BuilderFormValues, Problem } from "@/types/builder-models";

interface FieldErrorProps {
  control: Control<BuilderFormValues>;
  name: FieldPath<BuilderFormValues>;
  /** The form's current problem; shown if it is in this field. */
  problem?: Problem | null;
}

/** A field's validation message; subscribes itself, as the React Compiler can't track `formState`. */
export function FieldError({ control, name, problem }: FieldErrorProps) {
  const formState = useFormState({ control, name });
  const message =
    control.getFieldState(name, formState).error?.message ??
    (problem?.place === name && !problem.isUnfinished
      ? problem.message
      : undefined);
  if (!message) {
    return null;
  }
  return (
    <p className="text-sm text-red-600">
      <Message text={message} />
    </p>
  );
}
