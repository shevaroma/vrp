// @vitest-environment jsdom
import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { DownloadToast } from "@/components/builder/download-toast";
import { useBuilderStore } from "@/lib/builder";

import type { SubmissionState } from "@/types/builder-models";

const show = (submission: SubmissionState) => {
  act(() => {
    useBuilderStore.getState().setSubmission(submission);
  });
};

const wait = (ms: number) => {
  act(() => {
    vi.advanceTimersByTime(ms);
  });
};

beforeEach(() => {
  vi.useFakeTimers();
  useBuilderStore.getState().setSubmission({ status: "idle" });
  render(<DownloadToast />);
});

afterEach(() => {
  vi.useRealTimers();
});

describe("DownloadToast", () => {
  it("shows a finished download for six seconds", () => {
    show({ status: "success", message: "Downloaded plan.py." });
    wait(5900);
    expect(screen.getByText("Downloaded plan.py.")).toBeInTheDocument();
    wait(200);
    expect(screen.queryByText("Downloaded plan.py.")).not.toBeInTheDocument();
  });

  it("stays open while hovered", () => {
    show({ status: "success", message: "Downloaded plan.py." });
    fireEvent.mouseEnter(screen.getByText("Downloaded plan.py."));
    wait(20000);
    expect(screen.getByText("Downloaded plan.py.")).toBeInTheDocument();
  });

  it("keeps an error until it is closed", () => {
    show({ status: "error", message: "Bad depot", operationId: "abc" });
    wait(20000);
    expect(screen.getByText("Bad depot")).toBeInTheDocument();
    expect(screen.getByText("abc")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Close" }));
    expect(screen.queryByText("Bad depot")).not.toBeInTheDocument();
  });
});
