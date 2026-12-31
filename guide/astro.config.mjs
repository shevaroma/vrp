import starlight from "@astrojs/starlight";
import { defineConfig } from "astro/config";

export default defineConfig({
  site: "https://shevaroma.github.io",
  base: "/vrp",
  integrations: [
    starlight({
      title: "VRP Builder",
      logo: { src: "./src/assets/logo.svg", alt: "" },
      favicon: "/favicon.svg",
      social: [
        {
          icon: "github",
          label: "GitHub",
          href: "https://github.com/shevaroma/vrp",
        },
      ],
      expressiveCode: {
        styleOverrides: { borderRadius: "0.75rem" },
        defaultProps: { overridesByLang: { bash: { frame: "none" } } },
      },
      customCss: [
        "@fontsource-variable/geist",
        "@fontsource-variable/geist-mono",
        "./src/styles/theme.css",
      ],
      sidebar: [
        "index",
        "getting-started",
        "first-plan",
      ],
    }),
  ],
});
