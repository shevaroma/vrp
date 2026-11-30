# VRP Model Configurator

Describe a vehicle routing problem in the browser, then download a ready-to-run [Google OR-Tools](https://developers.google.com/optimization/routing) solver, or solve it in the app and see the routes on a map.

![Demo: entering a routing problem in the builder, downloading the generated solver, and running it](docs/demo.gif)

- **Constraints:** capacity, time windows, pickup and delivery, multiple depots, skills, loading slots, a custom resource, route limits, optional stops
- **Objectives:** any mix of distance, vehicles used, fixed costs, route time, lateness, resource usage and longest route
- **Travel:** euclidean, haversine or matrix distances, with speeds or a time matrix

## Docs

[Backend](backend/README.md) (API, configuration format) · [Frontend](frontend/README.md) (builder UI) · [Development](docs/development.md) (schema generation, checks)
