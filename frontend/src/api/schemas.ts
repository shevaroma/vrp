// Request schemas and types, all derived from the backend's OpenAPI schema.
// Edit backend/app/models.py, then regenerate (see openapi-ts.config.ts); don't edit by hand.
import {
  zDistanceMetric,
  zFirstSolutionStrategy,
  zLocalSearchMetaheuristic,
  zLocation,
  zObjectiveName,
  zPenaltyNode,
  zPickupDeliveryPair,
  zResourceConstraint,
  zRoutingConfig,
  zVehicle,
} from "@/api/generated/zod.gen";

import type { zObjective } from "@/api/generated/zod.gen";
import type { z } from "zod";

export {
  zDistanceMetric,
  zFirstSolutionStrategy,
  zLocalSearchMetaheuristic,
  zLocation,
  zObjectiveName,
  zPenaltyNode,
  zPickupDeliveryPair,
  zResourceConstraint,
  zVehicle,
};

/** The matrix editors' content: the matrix fields without their null/undefined. */
export const zDistanceMatrix = zRoutingConfig.shape.distance_matrix
  .unwrap()
  .unwrap();
export const zTimeMatrix = zRoutingConfig.shape.time_matrix.unwrap().unwrap();

// Input types: what the client sends (fields with server defaults stay optional).
export type RoutingConfigPayload = z.input<typeof zRoutingConfig>;
export type Location = z.input<typeof zLocation>;
export type Vehicle = z.input<typeof zVehicle>;
export type Objective = z.input<typeof zObjective>;
export type ObjectiveName = z.infer<typeof zObjectiveName>;
export type DistanceMetric = z.infer<typeof zDistanceMetric>;
