import { ChevronDownIcon } from "lucide-react";

import { Message } from "@/components/builder/message";
import { locationTitle } from "@/lib/locations";

import type { Location } from "@/api/schemas";

interface DepotSelectProps {
  id: string;
  /** A location's id, or null for the first location. */
  value: number | null;
  onChange: (value: number | null) => void;
  onBlur: () => void;
  locations: Location[];
}

/** A native select: it stays fast with thousands of locations. */
export function DepotSelect({
  id,
  value,
  onChange,
  onBlur,
  locations,
}: DepotSelectProps) {
  const first = locations.at(0);
  const isListed = locations.some((location) => location.id === value);
  return (
    <>
      <div className="relative">
        <select
          id={id}
          value={value ?? ""}
          onChange={(event) => {
            onChange(
              event.target.value === "" ? null : Number(event.target.value),
            );
          }}
          onBlur={onBlur}
          className="h-10 w-full cursor-pointer appearance-none truncate rounded-md border border-input bg-card py-2 pr-9 pl-3 text-sm transition-all focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
        >
          <option value="">
            {first ? `First (${locationTitle(first)})` : "First location"}
          </option>
          {value !== null && !isListed ? (
            <option value={value}>{`Location ${value.toString()}`}</option>
          ) : null}
          {locations.map((location, position) => (
            <option key={position} value={location.id}>
              {locationTitle(location)}
            </option>
          ))}
        </select>
        <ChevronDownIcon className="pointer-events-none absolute top-3 right-3 size-4 text-muted-foreground opacity-50" />
      </div>
      {value !== null && !isListed && first ? (
        <p className="text-sm text-red-600">
          <Message text={`No location has the \`id\` ${value.toString()}.`} />
        </p>
      ) : null}
    </>
  );
}
