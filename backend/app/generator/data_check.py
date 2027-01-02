"""Checks the data file for mistakes before solving. The generated script contains this source."""

from __future__ import annotations

import difflib
import inspect
import json
import math
from collections import Counter
from typing import Any

_KEPT_RULES = ("type", "enum", "minimum", "exclusiveMinimum", "maximum")


def field_rules(schema: dict[str, Any]) -> dict[str, Any]:
    """The parts of a model's JSON schema that `checked` reads, without references."""
    definitions = schema.get("$defs", {})

    def compact(node: dict[str, Any]) -> dict[str, Any]:
        for option in node.get("anyOf", []):
            if option.get("type") != "null":
                return compact(option)
        if "$ref" in node:
            return compact(definitions[node["$ref"].rsplit("/", 1)[-1]])
        rule = {key: node[key] for key in _KEPT_RULES if key in node}
        if "prefixItems" in node:
            rule |= {"items": compact(node["prefixItems"][0]), "length": len(node["prefixItems"])}
        elif "items" in node:
            rule["items"] = compact(node["items"])
        if "propertyNames" in node:
            names = compact(node["propertyNames"])["enum"]
            rule["fields"] = dict.fromkeys(names, compact(node["additionalProperties"]))
        elif "properties" in node:
            rule["fields"] = {name: compact(item) for name, item in node["properties"].items()}
        if "required" in node:
            rule["required"] = node["required"]
        return rule

    return compact(schema)


def rules_source(rule: dict[str, Any], indent: str = "") -> str:
    """The rules as Python source, one field per line."""
    if "fields" not in rule and "fields" not in rule.get("items", {}):
        return json.dumps(rule)
    inner = indent + "    "
    lines = [
        f"{inner}{json.dumps(key)}: "
        + (rules_source(value, inner) if isinstance(value, dict) else json.dumps(value))
        for key, value in rule.items()
        if key != "fields"
    ]
    if "fields" in rule:
        fields = [
            f"{inner}    {json.dumps(name)}: {rules_source(field, inner + '    ')},"
            for name, field in rule["fields"].items()
        ]
        lines.append("\n".join([f'{inner}"fields": {{', *fields, f"{inner}}}"]))
    return "{\n" + ",\n".join(lines) + f",\n{indent}}}"


def checked_number(value: Any, rule: dict[str, Any], where: str) -> int | float:
    whole = rule["type"] == "integer"
    number = value
    if isinstance(value, str):
        try:
            number = float(value)
        except ValueError:
            number = None
    if (
        isinstance(number, bool)
        or not isinstance(number, (int, float))
        or not math.isfinite(number)
    ):
        expected = "a whole number" if whole else "a number"
        raise ValueError(f"`{where}`: Expected {expected}, got {value!r:.60}.")
    if whole:
        if number != int(number):
            raise ValueError(f"`{where}`: Expected a whole number, got {value!r:.60}.")
        number = int(number)
    if "exclusiveMinimum" in rule and number <= rule["exclusiveMinimum"]:
        raise ValueError(f"`{where}` must be above {rule['exclusiveMinimum']}, got {value!r:.60}.")
    if "minimum" in rule and number < rule["minimum"]:
        limit = f"below {rule['minimum']}" if rule["minimum"] else "negative"
        raise ValueError(f"`{where}` cannot be {limit}, got {value!r:.60}.")
    if "maximum" in rule and number > rule["maximum"]:
        raise ValueError(f"`{where}` cannot be above {rule['maximum']}, got {value!r:.60}.")
    return number


def checked(value: Any, rule: dict[str, Any], where: str = "") -> Any:
    """`value` with its numbers converted; raises on anything the app would refuse."""
    kind = rule.get("type")
    if kind == "object":
        if not isinstance(value, dict):
            raise ValueError(f"`{where}`: Expected fields in curly brackets, got {value!r:.60}.")
        fields, owner = rule["fields"], f"`{where}`" if where else "The file"
        for name in value:
            if name not in fields:
                close = difflib.get_close_matches(name, fields, 1)
                hint = f" Did you mean `{close[0]}`?" if close else ""
                raise ValueError(f"{owner} has an unknown field `{name}`.{hint}")
        for name in rule.get("required", []):
            if value.get(name) is None:
                raise ValueError(f"{owner} needs `{name}`.")
        return {
            name: None if item is None else checked(item, fields[name], f"{where} {name}".strip())
            for name, item in value.items()
        }
    if kind == "array":
        if not isinstance(value, list):
            raise ValueError(f"`{where}`: Expected a list in square brackets, got {value!r:.60}.")
        if len(value) != rule.get("length", len(value)):
            raise ValueError(f"`{where}` needs {rule['length']} values, got {len(value)}.")
        items = rule["items"]
        # Large tables hold only plain numbers, so whole rows pass at once.
        if (
            items.get("type") == "integer"
            and set(map(type, value)) == {int}
            and min(value) >= items.get("minimum", -math.inf)
            and max(value) <= items.get("maximum", math.inf)
        ):
            return value
        return [
            checked(item, items, f"{where[:-1]} {item['id']}")
            if where in {"locations", "vehicles"} and isinstance(item, dict) and "id" in item
            else checked(item, items, f"{where}[{index}]")
            for index, item in enumerate(value)
        ]
    if kind in {"integer", "number"}:
        return checked_number(value, rule, where)
    if kind == "boolean" and not isinstance(value, bool):
        raise ValueError(f"`{where}`: Expected `true` or `false`, got {value!r:.60}.")
    if kind == "string" and not isinstance(value, str):
        raise ValueError(f"`{where}`: Expected text in quotes, got {value!r:.60}.")
    if "enum" in rule:
        names = {name.lower(): name for name in rule["enum"]}
        if value.strip().lower() not in names:
            field = where.split()[-1]
            options = ", ".join(f"`{name}`" for name in rule["enum"])
            raise ValueError(f"`{field}` cannot be `{value}`. Use one of {options}.")
        return names[value.strip().lower()]
    return value


def checked_data(data: dict[str, Any], rules: dict[str, Any]) -> dict[str, Any]:
    """The configuration with its numbers converted; raises on the first mistake."""
    vehicles = data.get("vehicles")
    owners = [data, *(vehicles if isinstance(vehicles, list) else [])]
    for old, new in (
        ("depot_index", "depot_id"),
        ("start_index", "start_id"),
        ("end_index", "end_id"),
    ):
        if any(isinstance(owner, dict) and old in owner for owner in owners):
            raise ValueError(
                f"`{old}` is no longer supported. Use `{new}` with the `id` of a location."
            )

    data = checked(data, rules)
    locations, vehicles = data["locations"], data["vehicles"]
    for name, items in (("location", locations), ("vehicle", vehicles)):
        if not items:
            raise ValueError(f"The file needs at least one {name}.")
    metric = data.get("distance_metric") or "euclidean"
    vehicle_ids = [vehicle["id"] for vehicle in vehicles]
    for name, ids in (("locations", [loc["id"] for loc in locations]), ("vehicles", vehicle_ids)):
        if repeated := [item for item, count in Counter(ids).items() if count > 1]:
            raise ValueError(f"Two {name} have the `id` {repeated[0]}.")

    def label(loc: dict[str, Any]) -> str:
        return (
            f"location {loc['id']} ({loc['name']})" if loc.get("name") else f"location {loc['id']}"
        )

    ends = {vehicle.get(key) for vehicle in vehicles for key in ("start_id", "end_id")}
    if None in ends:
        ends.add(locations[0]["id"] if data.get("depot_id") is None else data["depot_id"])
    ends.add(data.get("depot_id"))
    for loc in locations:
        x, y, window = loc.get("x"), loc.get("y"), loc.get("time_window")
        if metric != "matrix" and (x is None or y is None):
            raise ValueError(f"{label(loc)} needs `x` and `y`.")
        if metric in {"haversine", "roads"} and not (abs(x) <= 180 and abs(y) <= 90):
            raise ValueError(
                f"{label(loc)} needs its longitude, from -180 to 180, as `x`, and its "
                "latitude, from -90 to 90, as `y`."
            )
        if window and window[0] > window[1]:
            raise ValueError(f"The `time_window` of {label(loc)} ends before it starts.")
        unknown = sorted(set(loc.get("allowed_vehicle_ids") or []) - set(vehicle_ids))
        if unknown:
            shown = ", ".join(map(str, unknown))
            raise ValueError(f"{label(loc)} allows vehicles that don't exist: {shown}.")
        for name in ("loading_slots", "loading_time", "unloading_time"):
            if loc.get(name) is not None and loc["id"] not in ends:
                raise ValueError(f"{label(loc)} has `{name}`, but no vehicle starts or ends there.")

    for vehicle in vehicles:
        breaks = vehicle.get("breaks") or []
        if breaks and vehicle.get("break_after"):
            raise ValueError(
                f"Vehicle {vehicle['id']} has both `breaks` and `break_after`. Use one of them."
            )
        for index, item in enumerate(breaks):
            start, end = item["time_window"]
            if start > end:
                raise ValueError(
                    f"The `time_window` of a break of vehicle {vehicle['id']} ends before it starts."
                )
            for other in breaks[:index]:
                if (
                    start + item["duration"] > other["time_window"][1]
                    and other["time_window"][0] + other["duration"] > end
                ):
                    raise ValueError(
                        f"Vehicle {vehicle['id']} has two breaks that always overlap. "
                        "Give them different times."
                    )

    size = len(locations)
    if metric != "matrix":
        data["distance_matrix"] = None
    elif not data.get("distance_matrix"):
        raise ValueError("The `matrix` metric needs a `distance_matrix`.")
    for name in ("distance_matrix", "time_matrix"):
        matrix = data.get(name)
        if matrix is None:
            continue
        each = f"for each location ({size})"
        if len(matrix) != size:
            raise ValueError(f"`{name}` needs one row {each}, got {len(matrix)}.")
        for index, row in enumerate(matrix):
            if len(row) != size:
                raise ValueError(
                    f"Row {index + 1} of `{name}` needs one value {each}, got {len(row)}."
                )
    if resources := data.get("resources"):
        for name, count, owner in (
            ("usage", size, "location"),
            ("capacities", len(vehicles), "vehicle"),
        ):
            if len(resources[name]) != count:
                raise ValueError(
                    f"`{name}` needs one value for each {owner} ({count}), got {len(resources[name])}."
                )

    if any(item.get("speed") for item in (data, *vehicles)):
        if data.get("time_matrix"):
            raise ValueError("Use either `time_matrix` or `speed`, not both.")
        if metric == "roads":
            raise ValueError("Real roads come with their own travel times. Remove the `speed`.")

    paired = [
        pair[key]
        for pair in data.get("pickups_deliveries") or []
        for key in ("pickup_id", "delivery_id")
    ]
    if len(set(paired)) != len(paired):
        raise ValueError("A location can be in only one pickup/delivery pair, on one side of it.")
    goods = {loc["id"]: loc.get("goods") for loc in locations}
    for kinds in map(set, data.get("keep_apart") or []):
        if len(kinds) < 2:
            raise ValueError(f"`keep_apart` needs two different goods, got `{kinds.pop()}` twice.")
        for pair in data.get("pickups_deliveries") or []:
            if {goods.get(pair["pickup_id"]), goods.get(pair["delivery_id"])} == kinds:
                raise ValueError(
                    f"The pickup {pair['pickup_id']} and its delivery {pair['delivery_id']} "
                    "have goods that are kept apart."
                )
    penalized = [entry["location_id"] for entry in data.get("penalties") or []]
    if len(set(penalized)) != len(penalized):
        raise ValueError("A location can have only one penalty.")

    weights = (data.get("objective") or {}).get("weights") or {}
    if weights.get("tardiness") and not (data.get("constraints") or {}).get("time_windows"):
        raise ValueError("The `tardiness` weight needs `constraints.time_windows`.")
    if weights.get("resource_usage") and not data.get("resources"):
        raise ValueError("The `resource_usage` weight needs `resources`.")
    return data


def without_unused_depot(data: dict[str, Any]) -> dict[str, Any]:
    """Leaves out a `depot_id` location that no vehicle uses, so it isn't visited as a stop."""
    locations, vehicles = data["locations"], data["vehicles"]
    ends = [v.get(key) for v in vehicles for key in ("start_id", "end_id")]
    if data.get("depot_id") is None or None in ends:
        return data
    depot_id = data["depot_id"]
    if depot_id in ends:
        return data
    keep = [node for node, loc in enumerate(locations) if loc["id"] != depot_id]
    if len(keep) != len(locations) - 1:
        return data  # an unknown id, reported later

    result = {**data, "depot_id": None, "locations": [locations[i] for i in keep]}
    for name in ("distance_matrix", "time_matrix"):
        if matrix := data.get(name):
            result[name] = [[matrix[a][b] for b in keep] for a in keep]
    if resources := data.get("resources"):
        result["resources"] = {**resources, "usage": [resources["usage"][i] for i in keep]}
    return result


SOURCE = "\n\n\n".join(
    inspect.getsource(item)
    for item in (checked_number, checked, checked_data, without_unused_depot)
)
