import type { Location } from "@/api/schemas";

/** The name, or the id of an unnamed location. */
export const locationLabel = ({ id, name }: Location): string =>
  name?.trim() ? name.trim() : id.toString();

/** Names the location with its id, for tooltips and lists to pick from. */
export const locationTitle = (location: Location): string => {
  const id = location.id.toString();
  const label = locationLabel(location);
  return label === id ? `Location ${id}` : `${label}, id ${id}`;
};

/** Labels for location ids from a solve result. */
export const labelsById = (locations: Location[]) => {
  const labels = new Map(
    locations.map((location) => [location.id, locationLabel(location)]),
  );
  return (id: number): string => labels.get(id) ?? id.toString();
};
