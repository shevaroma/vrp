// @vitest-environment jsdom
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useForm } from "react-hook-form";
import { describe, expect, it } from "vitest";

import { AdvancedConstraintsCard } from "@/components/builder/advanced-constraints-card";
import { cloneEditorDefaults, cloneFormDefaults } from "@/lib/builder-defaults";

import type { BuilderFormValues } from "@/types/builder-models";

function Card() {
  const form = useForm<BuilderFormValues>({
    defaultValues: cloneFormDefaults(),
  });
  return (
    <AdvancedConstraintsCard
      form={form}
      editors={cloneEditorDefaults()}
      problems={[]}
      onEditorChange={() => undefined}
    />
  );
}

describe("AdvancedConstraintsCard", () => {
  it("offers last in, first out together with the pairs", async () => {
    render(<Card />);
    const rule = () =>
      screen.queryByRole("switch", { name: "Last in, first out" });
    expect(rule()).not.toBeInTheDocument();

    await userEvent.click(
      screen.getByRole("switch", { name: "Pickup & delivery pairs" }),
    );
    expect(rule()).not.toBeChecked();
    expect(rule()).toHaveAccessibleDescription(/picked up last/);

    await userEvent.click(rule() ?? document.body);
    expect(rule()).toBeChecked();
  });
});
