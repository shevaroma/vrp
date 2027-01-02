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
        "ask-an-assistant",
        "writing-the-data",
        "from-a-spreadsheet",
        {
          label: "Describe your work",
          items: [
            "data/locations",
            "data/vehicles-and-depots",
            "data/capacity",
            "data/time-windows",
            "data/real-coordinates",
            "data/distance-and-time-tables",
            "data/route-limits",
            "data/driver-breaks",
            "data/pickups-and-deliveries",
            "data/skills",
            "data/goods-kept-apart",
            "data/skipping-stops",
            "data/loading-at-the-depot",
            "data/custom-limits",
          ],
        },
        {
          label: "Get a better plan",
          items: [
            "solving/goals",
            "solving/reading-the-result",
            "solving/no-solution",
            "solving/search-settings",
            "solving/running-the-script",
          ],
        },
        { label: "Reference", items: ["reference/fields", "reference/words"] },
        {
          label: "For developers",
          items: [
            "developers/backend",
            "developers/frontend",
            "developers/development",
          ],
        },
      ],
    }),
  ],
});
