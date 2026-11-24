import { fileURLToPath } from "node:url";

import babel from "@rolldown/plugin-babel";
import react, { reactCompilerPreset } from "@vitejs/plugin-react";
import { defineConfig } from "vitest/config";

export default defineConfig({
  // Compile components with the React Compiler, as Next does, so tests catch
  // code that only breaks once memoized.
  plugins: [react(), babel({ presets: [reactCompilerPreset()] })],
  resolve: {
    alias: {
      "@": fileURLToPath(new URL("./src", import.meta.url)),
    },
  },
  test: {
    include: ["src/**/*.test.{ts,tsx}"],
    // Component tests opt into a DOM with `// @vitest-environment jsdom`.
    environment: "node",
    setupFiles: ["src/test/setup.ts"],
  },
});
