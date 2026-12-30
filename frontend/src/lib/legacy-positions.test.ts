import { describe, expect, it } from "vitest";

import { upgradeConfig, upgradeSharedLink } from "@/lib/legacy-positions";
import { parseConfig } from "@/lib/load-config";

const LOCATIONS = [
  { id: 2, x: 0, y: 0 },
  { id: 0, x: 1, y: 0 },
  { id: 1, x: 2, y: 0 },
];

const OLD = {
  locations: LOCATIONS,
  depot_index: 1,
  vehicles: [{ id: 7, start_index: 0, end_index: null }, { id: 8 }],
  pickups_deliveries: [{ pickup: 0, delivery: 2 }],
  penalties: [{ node: 2, penalty: 5 }],
};

const NEW = {
  locations: LOCATIONS,
  depot_id: 0,
  vehicles: [{ id: 7, start_id: 2, end_id: null }, { id: 8 }],
  pickups_deliveries: [{ pickup_id: 2, delivery_id: 1 }],
  penalties: [{ location_id: 1, penalty: 5 }],
};

describe("upgradeConfig", () => {
  it("turns every position into the location's id", () => {
    expect(upgradeConfig(OLD)).toEqual(NEW);
  });

  it("leaves a current file alone", () => {
    expect(upgradeConfig(NEW)).toEqual(NEW);
  });

  it.each([null, 5, [], {}, { locations: 3, vehicles: [null] }])(
    "passes %j on to validation",
    (config) => {
      expect(upgradeConfig(config)).toEqual(config);
    },
  );

  it("keeps a position without a location, so the file is rejected", () => {
    const config = { ...OLD, penalties: [{ node: 3, penalty: 5 }] };
    expect(() => parseConfig(JSON.stringify(config))).toThrow(/penalties/);
  });
});

describe("upgradeSharedLink", () => {
  const text = (value: unknown) => JSON.stringify(value);

  it("rewrites only the editors that held positions", () => {
    const vehicles = text([{ id: 8 }]);
    const { editors, depotId } = upgradeSharedLink(
      {
        locations: text(LOCATIONS),
        vehicles,
        pickupsDeliveries: text(OLD.pickups_deliveries),
        penalties: text(OLD.penalties),
      },
      "1",
    );

    expect(depotId).toBe(0);
    expect(editors.locations).toBe(text(LOCATIONS));
    expect(editors.vehicles).toBe(vehicles);
    expect(editors.pickupsDeliveries).toBe(
      '[\n  {"pickup_id": 2, "delivery_id": 1}\n]',
    );
    expect(editors.penalties).toBe('[\n  {"location_id": 1, "penalty": 5}\n]');
  });

  it("keeps unfinished JSON as it was", () => {
    const editors = {
      locations: "[{",
      vehicles: '[{"id": 1, "start_index": 0',
    };
    expect(upgradeSharedLink(editors, "1")).toEqual({ editors, depotId: null });
  });
});
