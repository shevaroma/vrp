import { defineConfig } from "@hey-api/openapi-ts";

export default defineConfig({
  input: "../backend/openapi.json",
  output: "src/api/generated",
  plugins: [
    {
      name: "zod",
      $resolvers: {
        object(ctx) {
          // `additionalProperties: false` (pydantic extra="forbid"): reject unknown keys.
          const extra = ctx.schema.additionalProperties;
          if (extra && extra.type === "never") {
            return (
              ctx
                .$(ctx.plugin.imports.z)
                .attr("strictObject")
                // hey-api declares this class twice; the CI drift check verifies the output.
                // eslint-disable-next-line @typescript-eslint/no-unsafe-class-instance-assignment
                .call(ctx.nodes.shape(ctx))
            );
          }
          return undefined;
        },
      },
    },
  ],
});
