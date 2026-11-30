# VRP Model Configurator (Frontend)

Next.js UI for building a routing configuration and downloading the generated solver from the backend, or solving it there and seeing the routes.

```bash
npm ci
cp .env.example .env.local   # optional: point NEXT_PUBLIC_API_BASE at the backend
npm run dev                  # http://localhost:3000
```

| Script                 | Purpose |
|------------------------|---------|
| `npm run dev`          | Development server |
| `npm run build`        | Production build |
| `npm run lint`         | ESLint (with Prettier) |
| `npm run typecheck`    | TypeScript |
| `npm test`             | Vitest unit and component tests |
| `npm run generate:api` | Regenerate `src/api/generated/` from `../backend/openapi.json` |

Request schemas live in `src/api/`: `generated/` is written by `npm run generate:api` and `schemas.ts` re-exports it. Don't edit them by hand; change `backend/app/models.py` and regenerate (see [docs/development.md](../docs/development.md)).

**Solve** posts the configuration to `POST /model/solve` and shows the objective, total distance, each used vehicle's route (with arrival times when the model has a Time dimension), unused vehicles and dropped locations; Reset cancels a running solve. With euclidean or haversine coordinates it also draws an SVG map (`src/components/builder/routes-plot.tsx`): one colored polyline per used vehicle, depots as squares, dropped locations as red crosses. Euclidean x/y are plotted as they are; haversine longitude/latitude use an equirectangular projection around the mean latitude (no map tiles). A distance matrix has no coordinates, so only the route table is shown. The response is checked against the generated `zSolveResult` schema.

The page URL is shareable: changed form fields go in the query string and the editor contents, compressed, in the `#data=` hash.
