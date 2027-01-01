---
title: Development
description: Generated files, checks, and how this guide is built.
---

Set up the [backend](../backend/#run-it) and the [frontend](../frontend/#run-it) first.

## API schema

`backend/app/models.py` is the single source of truth for the request format and the solve result. The frontend's zod schemas are generated from it:

```bash
cd backend && python -m app.export_openapi   # writes backend/openapi.json
cd frontend && npm run generate:api          # writes src/api/generated/
```

CI fails if either generated file is out of date.

## Checks

CI (`.github/workflows/ci.yml`) runs on every push to `main` and on pull requests:

- backend: `ruff check app tests`, `ruff format --check app tests`, `pytest`
- frontend: generated schema check, `npm run lint`, `npm run typecheck`, `npm test` (unit and component tests, compiled with the React Compiler), `npm run build`

[This guide](#this-guide) has its own workflow.

## This guide

The guide in `guide/` is a website built with [Starlight](https://starlight.astro.build/) from the pages in `src/content/docs/`. From `guide/`:

```bash
npm ci
npm run dev       # http://localhost:4321/vrp/
npm run build     # writes dist/, with the search
npm run preview   # serves dist/
```

`npm run build` and `npm run dev` also write two files for AI assistants from the pages: `public/llms-full.txt` is the whole guide as plain text, and `public/llms.txt` is a list of its pages. They are not in git.

`examples/` holds the plans shown in the guide, and `results.json` their solved routes. After changing an example, run `python -m tests.test_guide_examples` in `backend/`, which looks up real roads on the internet; the backend tests fail if the two don't match.

`.github/workflows/guide.yml` publishes the guide to GitHub Pages when a push to `main` changes it. It needs **Settings → Pages → Source** set to **GitHub Actions** once.
