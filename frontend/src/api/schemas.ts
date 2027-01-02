// Built on src/api/generated: change the API in backend/app/models.py, then regenerate.
import {
  zDistanceMetric,
  zFirstSolutionStrategy,
  zLocalSearchMetaheuristic,
  zLocation,
  zPenaltyNode,
  zPickupDeliveryPair,
  zResourceConstraint,
  zRoutingConfig,
  zSolverOptions,
  zSolveModelSolvePostResponse,
  zTravelBy,
  zVehicle,
} from "@/api/generated/zod.gen";

import type {
  zObjective,
  zObjectiveName,
  zRoute,
  zSolveNoSolution,
  zSolveSuccess,
} from "@/api/generated/zod.gen";
import type { z } from "zod";

export {
  zDistanceMetric,
  zFirstSolutionStrategy,
  zLocalSearchMetaheuristic,
  zLocation,
  zPenaltyNode,
  zPickupDeliveryPair,
  zResourceConstraint,
  zRoutingConfig,
  zSolverOptions,
  zTravelBy,
  zVehicle,
};

/** What these editors hold: their fields without null and undefined. */
export const zLocations = zRoutingConfig.shape.locations;
export const zVehicles = zRoutingConfig.shape.vehicles;
export const zDistanceMatrix = zRoutingConfig.shape.distance_matrix
  .unwrap()
  .unwrap();
export const zKeepApart = zRoutingConfig.shape.keep_apart.unwrap().unwrap();
export const zTimeMatrix = zRoutingConfig.shape.time_matrix.unwrap().unwrap();

/** What `POST /model/solve` returns: the generated script's JSON, by `status`. */
export const zSolveResult = zSolveModelSolvePostResponse;

// Input types: what the client sends (fields with server defaults stay optional).
export type RoutingConfigPayload = z.input<typeof zRoutingConfig>;
export type Location = z.input<typeof zLocation>;
export type Vehicle = z.input<typeof zVehicle>;
export type Objective = z.input<typeof zObjective>;
export type ObjectiveName = z.infer<typeof zObjectiveName>;
export type DistanceMetric = z.infer<typeof zDistanceMetric>;

export type SolveResult = z.infer<typeof zSolveResult>;
export type SolveNoSolution = z.infer<typeof zSolveNoSolution>;
export type SolveSuccess = z.infer<typeof zSolveSuccess>;
export type SolveRoute = z.infer<typeof zRoute>;
