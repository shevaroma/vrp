import type { ResourceFormState } from "@/types/builder-components";

export const parseJSONList = <T>(raw: string, fallback: T[]): T[] => {
  if (!raw.trim()) {
    return fallback;
  }
  try {
    return JSON.parse(raw) as T[];
  } catch (error) {
    console.error("Failed to parse structured block", error);
    return fallback;
  }
};

export const numberListFromInput = (input: string) => {
  const tokens = input.split(/[\s,]+/).filter(Boolean);
  if (tokens.length === 0) {
    return { numbers: [] as number[], error: "Enter at least one value" };
  }
  const numbers: number[] = [];
  for (const token of tokens) {
    const value = Number(token);
    if (!Number.isFinite(value)) {
      return { numbers: [] as number[], error: `Invalid number "${token}"` };
    }
    numbers.push(value);
  }
  return { numbers };
};

export const defaultResourceState: ResourceFormState = {
  enabled: false,
  name: "",
  usageInput: "",
  capacitiesInput: "",
};

export const parseResourceState = (raw: string): ResourceFormState => {
  if (!raw.trim()) {
    return defaultResourceState;
  }
  try {
    const parsed = JSON.parse(raw) as {
      usage?: number[];
      capacities?: number[];
      name?: string | null;
    };
    return {
      enabled: true,
      name: parsed.name ?? "",
      usageInput: Array.isArray(parsed.usage) ? parsed.usage.join(", ") : "",
      capacitiesInput: Array.isArray(parsed.capacities)
        ? parsed.capacities.join(", ")
        : "",
    };
  } catch (error) {
    console.error("Failed to parse resource block", error);
    return defaultResourceState;
  }
};
