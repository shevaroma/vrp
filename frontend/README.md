# Frontend

Next.js builder: edit a routing configuration, preview the request, download the generated solver, or solve on the backend and see the routes on a map.

```bash
npm ci
cp .env.example .env.local   # optional: NEXT_PUBLIC_API_BASE, default http://localhost:8000
npm run dev                  # http://localhost:3000
```

Checks: `npm run lint`, `npm run typecheck`, `npm test`, `npm run build`.

`src/api/generated/` comes from the backend's OpenAPI schema (`npm run generate:api`, see [docs/development.md](../docs/development.md)); don't edit it by hand.

The page URL is shareable: changed fields go in the query string, the editors (compressed) in the `#data=` hash.
