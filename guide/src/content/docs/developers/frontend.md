---
title: Frontend
description: Run the app in the browser and check your changes.
---

The frontend in `frontend/` is a [Next.js](https://nextjs.org/) app. You edit a configuration there, preview the request, download the generated solver, or solve it on the [backend](../backend/) and see the routes on a map.

## Run it

It requires [Node.js 26](https://nodejs.org/). From `frontend/`:

```bash
npm ci
cp .env.example .env.local   # optional: NEXT_PUBLIC_API_BASE, default http://localhost:8000
npm run dev                  # http://localhost:3000
```

## Good to know

- Checks: `npm run lint`, `npm run typecheck`, `npm test`, `npm run build`.
- `src/api/generated/` comes from the backend's [API schema](../development/#api-schema). Don't edit it by hand.
- Messages mark the names of fields and values with backticks, as in Markdown. The form shows them as code.
- The page URL is shareable: changed fields go in the query string, the editors (compressed) in the `#data=` hash. A hash that can't be read stays in the address until the user starts over.
