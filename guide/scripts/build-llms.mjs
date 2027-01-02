/**
 * Writes public/llms.txt (index) and public/llms-full.txt (the whole guide).
 * Same layout as https://hono.dev/llms.txt and https://hono.dev/llms-full.txt.
 */
import { mkdir, readFile, readdir, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const DOCS = join(ROOT, "src/content/docs");
const EXAMPLES = join(ROOT, "examples");
const PUBLIC = join(ROOT, "public");
const SITE = "https://shevaroma.github.io/vrp";

/** Sidebar order from astro.config.mjs. */
const PAGES = [
  "index",
  "getting-started",
  "first-plan",
  "ask-an-assistant",
  "writing-the-data",
  "from-a-spreadsheet",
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
  "solving/goals",
  "solving/reading-the-result",
  "solving/no-solution",
  "solving/search-settings",
  "solving/running-the-script",
  "reference/fields",
  "reference/words",
  "developers/backend",
  "developers/frontend",
  "developers/development",
];

const SYSTEM = `<SYSTEM>
This is the full guide for VRP Builder. Use it to write a JSON configuration for Load JSON in the app, POST /model/solve, or a downloaded solver script.

Output a single JSON object. Unknown fields are rejected. Only locations and vehicles are required. Times are whole numbers counted from 0, not clock strings such as "09:00". For real places, x is longitude and y is latitude (Google Maps shows latitude first). Turn capacity and time windows on in constraints, or they do nothing. Distances and times are whole numbers. Real roads allow at most 100 locations.

Never guess coordinates. If a place has only a name or an address, ask the user for its longitude and latitude. Also ask when something else is missing, such as the number of vehicles or the moment that counts as 0.

With haversine, speed is in meters per time unit, not in km/h: with times in minutes, 35 km/h is 583. Set time_unit to seconds, minutes or hours as well, so that the app shows the speed in km/h. With roads, leave out speed, and set road_options.time_unit if anything uses times.
</SYSTEM>`;

const jsonFence = async (name) => {
  const json = (await readFile(join(EXAMPLES, `${name}.json`), "utf8")).trim();
  return `\`\`\`json\n${json}\n\`\`\``;
};

const pageUrl = (slug) => (slug === "index" ? `${SITE}/` : `${SITE}/${slug}/`);

const rewriteLinks = (markdown, url) =>
  markdown.replace(/(!?)\[([^\]]*)\]\(([^)]+)\)/g, (all, bang, text, href) => {
    if (bang || /^[a-z]+:/i.test(href) || href.startsWith("#")) {
      return all;
    }
    return `[${text}](${new URL(href, url).href})`;
  });

const toMarkdown = async (source, slug) => {
  const match = source.match(/^---\n([\s\S]*?)\n---\n([\s\S]*)$/);
  if (!match) {
    throw new Error(`${slug} is missing frontmatter`);
  }
  const title = match[1].match(/^title:\s*(.+)$/m)?.[1];
  if (!title) {
    throw new Error(`${slug} is missing a title`);
  }

  let body = match[2];
  body = body.replace(/^import .+$/gm, "");
  body = body.replace(
    /<DownloadFile\s+file="([^"]+)"(?:\s+saveAs="([^"]+)")?\s*\/>/g,
    (_, file, name = file) => `[Download ${name}](${SITE}/${file})`,
  );
  body = body.replace(/<Gallery\s+items=\{\[[\s\S]*?\]\}\s*\/>/, (block) =>
    [...block.matchAll(/title: "([^"]+)", href: "([^"]+)"/g)]
      .map(([, itemTitle, href]) => `- [${itemTitle}](${href})`)
      .join("\n"),
  );
  body = body.replace(/<Plan\s+([^>]*?)\/>/gs, (_, attrs) => {
    if (/\broutesOnly\b/.test(attrs)) {
      return "";
    }
    const name = attrs.match(/example="([^"]+)"/)?.[1];
    if (!name) {
      throw new Error(`Plan without example in ${slug}`);
    }
    return `__PLAN_${name}__`;
  });
  body = body.replace(
    /<Code code=\{getExample\("([^"]+)"\)\.json\.trim\(\)\}[^>]*\/>/g,
    (_, name) => `__PLAN_${name}__`,
  );
  for (const name of new Set([...body.matchAll(/__PLAN_([a-z0-9-]+)__/g)].map((m) => m[1]))) {
    body = body.replaceAll(`__PLAN_${name}__`, await jsonFence(name));
  }
  body = body.replace(/<\/?Steps>/g, "");
  body = body.replace(/<kbd>([^<]*)<\/kbd>/g, "$1");
  body = body.replace(
    /^:::(\w+)(?:\[([^\]]*)\])?\n([\s\S]*?)^:::/gm,
    (_, kind, caption, inner) => {
      const label = kind.charAt(0).toUpperCase() + kind.slice(1);
      const heading = caption ? `${label}: ${caption}` : label;
      const lines = inner.trimEnd().split("\n");
      return `> **${heading}**\n${lines.map((line) => `> ${line}`.trimEnd()).join("\n")}`;
    },
  );
  body = rewriteLinks(body, pageUrl(slug));
  body = body.replace(/^[ \t]+$/gm, "");
  body = body.replace(/\n{3,}/g, "\n\n").trim();
  if (/<[A-Z]/.test(body)) {
    throw new Error(`Leftover markup in ${slug}: ${body.match(/<[A-Z][^>]*>/)}`);
  }
  return { title, body };
};

const collectDocFiles = async (dir, prefix = "") => {
  const names = [];
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    const rel = prefix ? `${prefix}/${entry.name}` : entry.name;
    if (entry.isDirectory()) {
      names.push(...(await collectDocFiles(join(dir, entry.name), rel)));
    } else if (rel.endsWith(".md") || rel.endsWith(".mdx")) {
      names.push(rel.replace(/\.(mdx|md)$/, ""));
    }
  }
  return names;
};

const readPage = async (slug) => {
  for (const ext of [".mdx", ".md"]) {
    try {
      return await readFile(join(DOCS, slug + ext), "utf8");
    } catch (error) {
      if (error.code !== "ENOENT") {
        throw error;
      }
    }
  }
  throw new Error(`No page for ${slug}`);
};

const pages = [];
for (const slug of PAGES) {
  pages.push({ slug, ...(await toMarkdown(await readPage(slug), slug)) });
}

const onDisk = new Set(await collectDocFiles(DOCS));
const missing = PAGES.filter((slug) => !onDisk.has(slug));
const extra = [...onDisk].filter((slug) => !PAGES.includes(slug));
if (missing.length || extra.length) {
  throw new Error(
    `build-llms page list is out of date. Missing: ${missing.join(", ") || "—"}. Extra: ${extra.join(", ") || "—"}`,
  );
}

const index = `# VRP Builder

> VRP Builder plans routes for several vehicles. You describe stops and vehicles as JSON. Google OR-Tools searches for a short set of routes that follow your rules.

## Docs

- [Full Docs](${SITE}/llms-full.txt): The whole guide as plain text. Use this to write a JSON plan from a description of stops and rules.

## Optional

${pages.map(({ slug, title }) => `- [${title}](${pageUrl(slug)})`).join("\n")}
`;

const full = `${SYSTEM}

# Start of VRP Builder documentation

${pages
  .map(({ slug, title, body }) => `# ${title}\n\nSource: ${pageUrl(slug)}\n\n${body}`)
  .join("\n\n")}
`;

await mkdir(PUBLIC, { recursive: true });
await writeFile(join(PUBLIC, "llms.txt"), index.trimEnd() + "\n");
// The byte-order mark makes browsers read the file as UTF-8 on any server.
await writeFile(join(PUBLIC, "llms-full.txt"), `\uFEFF${full.trimEnd()}\n`);
console.log(`Wrote public/llms.txt and public/llms-full.txt (${pages.length} pages)`);
