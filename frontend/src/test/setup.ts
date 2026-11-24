import "@testing-library/jest-dom/vitest";
import { cleanup } from "@testing-library/react";
import { afterEach } from "vitest";

afterEach(() => {
  cleanup();
});

// jsdom lacks these browser APIs; Radix UI components (slider, select) call them.
if (typeof window !== "undefined") {
  class ResizeObserverStub {
    observe() {
      // no layout in jsdom, so nothing to observe
    }
    unobserve() {
      // nothing observed
    }
    disconnect() {
      // nothing observed
    }
  }
  if (!("ResizeObserver" in window)) {
    Object.assign(window, { ResizeObserver: ResizeObserverStub });
  }
  if (!("hasPointerCapture" in Element.prototype)) {
    Object.assign(Element.prototype, { hasPointerCapture: () => false });
  }
  if (!("scrollIntoView" in Element.prototype)) {
    Object.assign(Element.prototype, { scrollIntoView: () => undefined });
  }
}
