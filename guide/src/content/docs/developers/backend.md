---
title: Backend
description: Run the service that calculates the routes, use its API and change its settings.
---

The backend in `backend/` is a [FastAPI](https://fastapi.tiangolo.com/) service. It turns a [JSON configuration](../../reference/fields/) into a ready-to-run [Google OR-Tools](https://developers.google.com/optimization/routing) solver, and can run it.

## Run it

It requires [uv](https://docs.astral.sh/uv/getting-started/installation/), which installs Python 3.13 if it is missing. From `backend/`:

```bash
uv venv --python 3.13
uv pip install -r requirements-dev.txt
source .venv/bin/activate
uvicorn app.main:app --reload
```

`requirements-dev.txt` includes the tools for the [checks](../development/#checks). To only run the backend, `requirements.txt` is enough.

## Requests

- `POST /model/generate` downloads the solver as a `.py` file; run it with `uv run --python 3.13 --with ortools <file>.py config.json`.
- `POST /model/validate` only checks a configuration: 204 if it is valid, 422 with the errors if not. Each error has a `loc`, such as `["body", "vehicles", 1, "start_id"]`, and the form uses it to mark the line.
- `POST /model/solve` runs it and returns the routes. It answers 200 even without a solution, so check `status`. After 20 seconds, it starts to answer with 200 and sends spaces until the result is there, because Safari gives up after a minute of silence. If the search fails after that, the answer has a `detail` instead of a `status`.

Interactive API docs with the full schema: http://127.0.0.1:8000/docs.

## The generated script

`app/generator/builder.py` puts a script together from `base_template.py` and one file in `blocks/` for each kind of rule.

- The code that can be tested on its own is in ordinary modules: `settings_check.py`, `data_check.py`, `road_tables.py` and `report.py`. Their source is copied into the script, so it runs without this repository.
- Each block names the settings that it follows. A script refuses to run a configuration with a setting that it has no block for.
- `report.py` works out the costs, times and limits in the result. If the costs don't add up to the objective of the solver, `costs` is left out.

## Real roads

With `distance_metric` set to `roads`, distances, times and the lines on the map come from [OSRM](https://project-osrm.org/) on `routing.openstreetmap.de`, a free public server that uses [OpenStreetMap](https://www.openstreetmap.org/copyright). `app/roads.py` sends it at most one request a second and remembers the answers. A table can have 100 locations.

Its [rules](https://www.fossgis.de/arbeitsgruppen/osm-server/nutzungsbedingungen/) allow light use: on average 10 requests a minute for all users of an app together, a visible credit with a "fix the map" link, and commercial use only as a minor part of a service. A public website also needs a contact email address. For more than that, run your own OSRM server and set `ROAD_SERVER`.

If the server doesn't answer, `/model/solve` returns 502. A downloaded script asks the server itself. The tests never do; they use `tests/fake_roads.py`.

## Settings

Set these environment variables before you start the backend:

- `CORS_ALLOW_ORIGINS`: websites that may call the API, separated by commas. By default, only the app on port 3000 of this computer.
- `LOG_LEVEL`: how much is logged. Default: `INFO`.
- `ROAD_SERVER`: address of an OSRM server with `/routed-car`, `/routed-bike` and `/routed-foot`. Default: `https://routing.openstreetmap.de`. Downloaded scripts read it too.
- `SOLVE_MAX_TIME_LIMIT_SECONDS`: longest search time, also for plans without a time limit. Default: `3600`.
- `SOLVE_TIMEOUT_GRACE_SECONDS`: extra time before a solve is stopped. Default: `10`.
- `SOLVE_MAX_CONCURRENCY`: how many solves run at once. Default: `2`.
- `SOLVE_MAX_LOCATIONS`: most locations in a solve. Default: `2000`.
