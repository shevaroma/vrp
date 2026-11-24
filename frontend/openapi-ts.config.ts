import { defineConfig } from "@hey-api/openapi-ts";

// Generates zod schemas for the API payload from the backend's OpenAPI schema.
// Regenerate with `npm run generate:api` after `python -m app.export_openapi` in backend/.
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
                // hey-api types the shape node and call()'s parameter with two
                // declarations of the same DSL class; the CI drift check verifies the output.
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
