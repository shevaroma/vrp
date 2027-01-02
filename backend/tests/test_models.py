"""Config validation: invalid or unsupported input is rejected before generation."""

from __future__ import annotations

import re
import time
from typing import Any

import pytest
from pydantic import ValidationError

from app.models import MAX_NUMBER, RoutingConfig

from .conftest import line_locations, solve


def base_cfg(**overrides: Any) -> dict[str, Any]:
    cfg: dict[str, Any] = {
        "locations": line_locations([0, 10, 20, 30], demand=1),
        "vehicles": [{"id": 1}],
    }
    cfg.update(overrides)
    return cfg


def assert_invalid(cfg: dict[str, Any], message: str) -> None:
    with pytest.raises(ValidationError, match=message):
        RoutingConfig.model_validate(cfg)


def test_valid_config_passes() -> None:
    RoutingConfig.model_validate(base_cfg())


@pytest.mark.parametrize(
    "overrides",
    [
        {"constraints": {"allow_split_deliveries": True}},  # removed, never supported
        {"objective": {"weights": {"distance": 1}, "primary": "distance"}},  # removed no-op
        {"typo_field": 1},
    ],
)
def test_unknown_fields_are_rejected(overrides: dict[str, Any]) -> None:
    assert_invalid(base_cfg(**overrides), "Extra inputs are not permitted")


def test_unknown_location_and_vehicle_fields_are_rejected() -> None:
    cfg = base_cfg()
    cfg["vehicles"][0]["loading_priority"] = 1  # removed no-op
    assert_invalid(cfg, "Extra inputs are not permitted")
    cfg = base_cfg()
    cfg["locations"][0]["is_depot"] = True  # removed no-op
    assert_invalid(cfg, "Extra inputs are not permitted")


def test_time_window_must_be_ordered() -> None:
    cfg = base_cfg()
    cfg["locations"][1]["time_window"] = [10, 5]
    assert_invalid(cfg, "ends before it starts")


def breaks(*items: tuple[int, list[int]]) -> dict[str, Any]:
    listed = [{"duration": duration, "time_window": window} for duration, window in items]
    return {"vehicles": [{"id": 1, "breaks": listed}]}


def test_breaks_are_checked() -> None:
    RoutingConfig.model_validate(base_cfg(**breaks((10, [0, 20]), (10, [0, 20]))))
    assert_invalid(base_cfg(**breaks((10, [20, 10]))), "ends before it starts")
    assert_invalid(base_cfg(**breaks((0, [10, 20]))), "greater than 0")
    assert_invalid(
        base_cfg(**breaks((11, [10, 20]), (11, [10, 20]))),
        "Vehicle 1 has two breaks that always overlap",
    )


def test_breaks_after_work_and_overtime_are_checked() -> None:
    def vehicle(**fields: Any) -> dict[str, Any]:
        return base_cfg(vehicles=[{"id": 1, **fields}])

    rule = {"work_time": 60, "duration": 10}
    RoutingConfig.model_validate(vehicle(break_after=rule, overtime={"after": 0, "cost": 0.5}))
    assert_invalid(vehicle(break_after={**rule, "work_time": 0}), "greater than 0")
    assert_invalid(vehicle(break_after={"work_time": 60}), "Field required")
    assert_invalid(vehicle(overtime={"after": 60, "cost": 0}), "greater than 0")
    assert_invalid(
        vehicle(break_after=rule, breaks=[{"duration": 1, "time_window": [0, 9]}]),
        "Vehicle 1 has both `breaks` and `break_after`",
    )


def test_goods_kept_apart_are_checked() -> None:
    cfg = base_cfg()
    cfg["locations"][1]["goods"], cfg["locations"][2]["goods"] = "food", "paint"
    apart = {"keep_apart": [["paint", "food"]]}
    RoutingConfig.model_validate({**cfg, **apart})
    assert_invalid({**cfg, "keep_apart": [["food", "food"]]}, "two different goods")
    assert_invalid({**cfg, "keep_apart": [["food"]]}, "keep_apart")
    pairs = [{"pickup_id": 1, "delivery_id": 2}]
    assert_invalid({**cfg, **apart, "pickups_deliveries": pairs}, "goods that are kept apart")


@pytest.mark.parametrize("field", ["locations", "vehicles"])
def test_locations_and_vehicles_are_required(field: str) -> None:
    assert_invalid(base_cfg(**{field: []}), "at least 1 item")


def test_unknown_objective_is_rejected() -> None:
    assert_invalid(base_cfg(objective={"weights": {"co2": 1}}), "weights")


def test_fractional_integer_weight_is_rejected() -> None:
    assert_invalid(base_cfg(objective={"weights": {"total_time": 0.5}}), "whole number")


def test_fractional_distance_weight_is_allowed() -> None:
    RoutingConfig.model_validate(base_cfg(objective={"weights": {"distance": 0.5}}))


def test_tardiness_requires_time_windows() -> None:
    assert_invalid(
        base_cfg(objective={"weights": {"distance": 1, "tardiness": 10}}), "time_windows"
    )


def test_resource_usage_requires_resources() -> None:
    assert_invalid(
        base_cfg(objective={"weights": {"distance": 1, "resource_usage": 1}}), "resources"
    )


@pytest.mark.parametrize("demand", [-1, 1.5, "abc"])
def test_demand_must_be_non_negative_integer(demand: object) -> None:
    cfg = base_cfg()
    cfg["locations"][1]["demand"] = demand
    with pytest.raises(ValidationError):
        RoutingConfig.model_validate(cfg)


def test_numeric_string_demand_is_coerced() -> None:
    cfg = base_cfg()
    cfg["locations"][1]["demand"] = "4"
    assert RoutingConfig.model_validate(cfg).locations[1].demand == 4


@pytest.mark.parametrize(
    ("overrides", "message"),
    [
        (
            {"locations": [{"id": 0, "x": 0, "y": 0}, {"id": 0, "x": 1, "y": 0}]},
            "Two locations have the `id` 0",
        ),
        ({"distance_metric": "matrix"}, "needs a `distance_matrix`"),
        ({"locations": [{"id": 0, "x": 0, "y": 0}, {"id": 1}]}, "Location 1 needs `x` and `y`"),
        ({"depot_id": 9}, "`depot_id` 9 is not the `id` of any location"),
        ({"vehicles": [{"id": 1, "end_id": 9}]}, "`end_id` 9 is not the `id`"),
        ({"penalties": [{"location_id": 9, "penalty": 5}]}, "`location_id` 9 is not the `id`"),
        (
            {"pickups_deliveries": [{"pickup_id": 1, "delivery_id": 1}]},
            "must be different locations",
        ),
        (
            {"resources": {"usage": [0, 1], "capacities": [5]}},
            r"`usage` needs one value for each location \(4\), got 2",
        ),
        (
            {"resources": {"usage": [0, 1, 1, 1], "capacities": [5, 5]}},
            r"`capacities` needs one value for each vehicle \(1\), got 2",
        ),
    ],
)
def test_inconsistent_config_is_rejected(overrides: dict[str, Any], message: str) -> None:
    assert_invalid(base_cfg(**overrides), message)


@pytest.mark.parametrize(
    ("overrides", "place"),
    [
        ({"locations": [*line_locations([0, 9]), {"id": 0, "x": 5, "y": 5}]}, "locations.2.id"),
        ({"locations": [*line_locations([0, 9]), {"id": 5}]}, "locations.2"),
        ({"vehicles": [{"id": 1}, {"id": 2, "start_id": 9}]}, "vehicles.1.start_id"),
        ({"vehicles": [{"id": 1}, {"id": 1}]}, "vehicles.1.id"),
        ({"time_matrix": [[0] * 4, [0] * 3, [0] * 4, [0] * 4]}, "time_matrix.1"),
        ({"time_matrix": [[0] * 4] * 4, "speed": 2}, "speed"),
        (
            {"pickups_deliveries": [{"pickup_id": 1, "delivery_id": 0}]},
            "pickups_deliveries.0.delivery_id",
        ),
        ({"penalties": [{"location_id": 1, "penalty": 5}] * 2}, "penalties.1.location_id"),
        ({"keep_apart": [["food", "paint"], ["food", "food"]]}, "keep_apart.1"),
        ({"resources": {"usage": [1], "capacities": [1]}}, "resources.usage"),
        ({"locations": line_locations([0, 0.1, 9])}, "distance_scale"),
        (
            {"vehicles": [{"id": 1, "breaks": [{"duration": 1, "time_window": [9, 1]}]}]},
            "vehicles.0.breaks.0.time_window",
        ),
        (
            {
                "vehicles": [
                    {
                        "id": 1,
                        "breaks": [{"duration": 1, "time_window": [1, 9]}],
                        "break_after": {"work_time": 5, "duration": 1},
                    }
                ]
            },
            "vehicles.0.break_after",
        ),
    ],
)
def test_mistakes_say_where_they_are(overrides: dict[str, Any], place: str) -> None:
    with pytest.raises(ValidationError) as caught:
        RoutingConfig.model_validate(base_cfg(**overrides))
    [error] = caught.value.errors()
    assert ".".join(map(str, error["loc"])) == place
    assert re.fullmatch(r"Value error, [A-Z`].*\.", error["msg"])


def test_description_may_be_null() -> None:
    assert RoutingConfig.model_validate(base_cfg(description=None)).description is None


def test_penalty_on_the_depot_is_rejected() -> None:
    assert_invalid(
        base_cfg(penalties=[{"location_id": 0, "penalty": 5}]),
        "cannot be location 0, because it is a depot",
    )


def test_pickup_where_a_vehicle_ends_is_rejected() -> None:
    cfg = base_cfg(pickups_deliveries=[{"pickup_id": 3, "delivery_id": 1}])
    cfg["vehicles"][0]["end_id"] = 3
    assert_invalid(cfg, "cannot be location 3, because it is a depot")


def test_an_unused_depot_is_not_a_stop() -> None:
    cfg = base_cfg(depot_id=0, vehicles=[{"id": 1, "start_id": 1, "end_id": 1}])
    cfg["locations"][0]["loading_time"] = 5
    RoutingConfig.model_validate(cfg)
    assert_invalid({**cfg, "penalties": [{"location_id": 0, "penalty": 5}]}, "it is a depot")


def test_location_in_two_pairs_is_rejected() -> None:
    pairs = [{"pickup_id": 1, "delivery_id": 2}, {"pickup_id": 3, "delivery_id": 2}]
    assert_invalid(base_cfg(pickups_deliveries=pairs), "more than one")


def test_errors_include_the_location_name() -> None:
    cfg = base_cfg()
    cfg["locations"][2].update(name="Anna", loading_slots=2)
    assert_invalid(cfg, r"Location 2 \(Anna\) has `loading_slots`")


def test_unpaired_demand_is_rejected_when_capacity_counts_pair_loads() -> None:
    pairs = [{"pickup_id": 1, "delivery_id": 2}]  # leaves location 3 with demand 1
    cfg = base_cfg(pickups_deliveries=pairs, constraints={"capacity": True})
    assert_invalid(cfg, "Location 3 has a `demand`, but is not in a pickup/delivery pair")

    RoutingConfig.model_validate(base_cfg(pickups_deliveries=pairs))  # capacity is off
    RoutingConfig.model_validate(base_cfg(constraints={"capacity": True}))  # no pairs
    cfg["locations"][3]["demand"] = 0
    cfg["locations"][0]["demand"] = 1  # a depot's demand is never picked up
    RoutingConfig.model_validate(cfg)


def test_loading_metadata_on_customer_is_rejected() -> None:
    cfg = base_cfg()
    cfg["locations"][2]["loading_slots"] = 2
    assert_invalid(cfg, "no vehicle starts or ends there")


def test_allowed_vehicle_ids_must_exist() -> None:
    cfg = base_cfg()
    cfg["locations"][1]["allowed_vehicle_ids"] = [99]
    assert_invalid(cfg, "allows vehicles that don't exist: 99")


def test_duplicate_ids_are_rejected() -> None:
    cfg = base_cfg(vehicles=[{"id": 1}, {"id": 1}])
    assert_invalid(cfg, "Two vehicles have the `id` 1")


@pytest.mark.parametrize("name", ["Time", "Route work", "Route breaks"])
def test_reserved_resource_name_is_rejected(name: str) -> None:
    resources = {"usage": [0, 1, 1, 1], "capacities": [5], "name": name}
    assert_invalid(base_cfg(resources=resources), "reserved")


def test_coordinates_that_round_to_zero_need_distance_scale() -> None:
    locations = [{"id": i, "x": 50.45 + i * 0.01, "y": 30.52} for i in range(3)]
    assert_invalid(base_cfg(locations=locations), "distance_scale")
    RoutingConfig.model_validate(base_cfg(locations=locations, distance_scale=1000))


def test_real_coordinates_need_a_speed_when_times_are_used() -> None:
    cfg = base_cfg(distance_metric="haversine", constraints={"time_windows": True})
    assert_invalid(cfg, "Real coordinates need an average speed when times are used")
    assert_invalid(
        {**cfg, "vehicles": [{"id": 1, "speed": 500}, {"id": 2}]}, "need an average speed"
    )

    assert_invalid({**cfg, "constraints": {}, **breaks((30, [0, 60]))}, "need an average speed")
    for rule in (
        {"break_after": {"work_time": 60, "duration": 10}},
        {"overtime": {"after": 60, "cost": 1}},
    ):
        assert_invalid(
            {**cfg, "constraints": {}, "vehicles": [{"id": 1, **rule}]}, "need an average speed"
        )
    ride = {"pickup_id": 1, "delivery_id": 2, "max_ride_time": 30}
    assert_invalid(
        {**cfg, "constraints": {}, "pickups_deliveries": [ride]}, "need an average speed"
    )

    RoutingConfig.model_validate({**cfg, "speed": 583})
    RoutingConfig.model_validate({**cfg, "vehicles": [{"id": 1, "speed": 500}]})
    RoutingConfig.model_validate({**cfg, "time_matrix": [[0] * 4] * 4})
    RoutingConfig.model_validate({**cfg, "constraints": {}})


@pytest.mark.parametrize(
    "times", [{"service_time": 5}, {"loading_slots": 1, "loading_time": 5}], ids=str
)
def test_times_at_an_unused_depot_need_no_speed(times: dict[str, Any]) -> None:
    locations = line_locations([0, 10, 20, 30])
    locations[0].update(times)
    cfg = base_cfg(
        locations=locations,
        depot_id=0,
        distance_metric="haversine",
        objective={"weights": {"distance": 1, "minimize_max_route": 1}},
    )
    assert_invalid(cfg, "need an average speed")

    cfg["vehicles"] = [{"id": 1, "start_id": 3, "end_id": 3}]
    RoutingConfig.model_validate(cfg)
    assert solve(cfg)["status"] == "success"


@pytest.mark.parametrize("strategy", ["EVALUATOR_STRATEGY", "SWEEP", "FASTEST"])
def test_unusable_first_solution_strategy_is_rejected(strategy: str) -> None:
    assert_invalid(
        base_cfg(solver_options={"first_solution_strategy": strategy}),
        "first_solution_strategy",
    )


@pytest.mark.parametrize(
    ("field", "value"),
    [("first_solution_strategy", "savings"), ("local_search_metaheuristic", " tabu_search ")],
)
def test_search_options_are_case_insensitive(field: str, value: str) -> None:
    cfg = RoutingConfig.model_validate(base_cfg(solver_options={field: value}))
    assert getattr(cfg.solver_options, field) == value.strip().upper()


@pytest.mark.parametrize("metaheuristic", ["AUTOMATIC", "GREEDY_DESCENT"])
def test_self_stopping_metaheuristics_allow_no_time_limit(metaheuristic: str) -> None:
    RoutingConfig.model_validate(
        base_cfg(
            solver_options={"local_search_metaheuristic": metaheuristic, "time_limit_seconds": 0}
        )
    )


def test_metaheuristic_that_never_stops_needs_a_time_limit() -> None:
    assert_invalid(
        base_cfg(
            solver_options={
                "local_search_metaheuristic": "GUIDED_LOCAL_SEARCH",
                "time_limit_seconds": 0,
            }
        ),
        "never stops on its own",
    )


@pytest.mark.parametrize(
    ("description", "message"),
    [("a\x00b", "NUL"), ("a\ud800b", "surrogate")],
)
def test_description_must_fit_in_a_source_comment(description: str, message: str) -> None:
    assert_invalid(base_cfg(description=description), message)


@pytest.mark.parametrize("seconds", [-1, 3601])
def test_time_limit_is_bounded(seconds: int) -> None:
    assert_invalid(base_cfg(solver_options={"time_limit_seconds": seconds}), "time_limit")


def test_precision_check_scales_to_many_locations() -> None:
    # 100 x 100 grid, 10 units apart: nothing rounds to 0, so every point is checked
    locations = [{"id": i, "x": (i % 100) * 10, "y": (i // 100) * 10} for i in range(10_000)]
    started = time.perf_counter()
    RoutingConfig.model_validate(base_cfg(locations=locations))
    assert time.perf_counter() - started < 2


def test_precision_check_finds_close_points_across_grid_cells() -> None:
    locations = [{"id": 0, "x": 0.49, "y": 0}, {"id": 1, "x": 0.51, "y": 0}]
    assert_invalid(base_cfg(locations=locations), "distance_scale")


@pytest.mark.parametrize(
    ("lon", "lat"), [(30.5, 50.4), (139.7, 35.7), (151.2, -33.9), (179.9999, 0)]
)
def test_haversine_precision_check_works_anywhere(lon: float, lat: float) -> None:
    for k in range(50):
        y = lat + k * 0.00073
        for x_near, y_near in ((lon, y + 0.0036), ((lon + 0.0036 + 180) % 360 - 180, y)):
            locations = [{"id": 0, "x": lon, "y": y}, {"id": 1, "x": x_near, "y": y_near}]
            cfg = base_cfg(locations=locations, distance_metric="haversine", distance_scale=0.001)
            assert_invalid(cfg, "distance_scale")


def test_precision_check_scales_to_many_locations_at_one_point() -> None:
    locations = [{"id": i, "x": 30.5, "y": 50.4} for i in range(10_000)]
    started = time.perf_counter()
    RoutingConfig.model_validate(base_cfg(locations=locations, distance_metric="haversine"))
    assert time.perf_counter() - started < 2


def test_time_matrix_and_speed_are_exclusive() -> None:
    matrix = [[0, 1, 1, 1], [1, 0, 1, 1], [1, 1, 0, 1], [1, 1, 1, 0]]
    RoutingConfig.model_validate(base_cfg(time_matrix=matrix))
    assert_invalid(base_cfg(time_matrix=matrix, speed=2), "either `time_matrix` or `speed`")
    cfg = base_cfg(time_matrix=matrix)
    cfg["vehicles"][0]["speed"] = 2
    assert_invalid(cfg, "either `time_matrix` or `speed`")


def test_time_matrix_must_be_square() -> None:
    assert_invalid(
        base_cfg(time_matrix=[[0, 1], [1, 0]]), "`time_matrix` needs one row for each location"
    )


@pytest.mark.parametrize("speed", [0, -1])
def test_speed_must_be_positive(speed: float) -> None:
    assert_invalid(base_cfg(speed=speed), "greater than 0")


def test_haversine_needs_longitude_latitude() -> None:
    locations = [{"id": 0, "x": 30.5, "y": 50.4}, {"id": 1, "x": 30.6, "y": 95}]
    assert_invalid(base_cfg(locations=locations, distance_metric="haversine"), "latitude")


def test_haversine_precision_check_uses_meters() -> None:
    # about 0.11 m apart: rounds to 0 m unless scaled up
    locations = [{"id": 0, "x": 30.5, "y": 50.4}, {"id": 1, "x": 30.5, "y": 50.400001}]
    assert_invalid(base_cfg(locations=locations, distance_metric="haversine"), "distance_scale")
    RoutingConfig.model_validate(
        base_cfg(locations=locations, distance_metric="haversine", distance_scale=100)
    )
    # whole-meter distances between real addresses pass as is
    city = [{"id": 0, "x": 30.5234, "y": 50.4501}, {"id": 1, "x": 30.5241, "y": 50.4510}]
    RoutingConfig.model_validate(base_cfg(locations=city, distance_metric="haversine"))


def test_negative_resource_capacity_is_rejected() -> None:
    resources = {"usage": [0, 1, 1, 1], "capacities": [-5]}
    assert_invalid(base_cfg(resources=resources), "greater than or equal to 0")


@pytest.mark.parametrize(
    "overrides",
    [
        {"constraints": {"max_route_time": MAX_NUMBER + 1}},
        {"distance_scale": 1e300},
        {"distance_metric": "matrix", "distance_matrix": [[MAX_NUMBER + 1] * 4] * 4},
        {"objective": {"weights": {"vehicles_used": 1e30}}},
        {"penalties": [{"location_id": 1, "penalty": MAX_NUMBER + 1}]},
        {"resources": {"usage": [0, 1, 1, 1], "capacities": [MAX_NUMBER + 1]}},
        {"resources": {"usage": [0, 1, 1, MAX_NUMBER + 1], "capacities": [5]}},
        {"time_matrix": [[MAX_NUMBER + 1] * 4] * 4},
        {"vehicles": [{"id": 1, "capacity": MAX_NUMBER + 1}]},
        {"vehicles": [{"id": 1, "fixed_cost": 1e30}]},
        {"vehicles": [{"id": 1, "max_route_time": MAX_NUMBER + 1}]},
    ],
)
def test_too_large_numbers_are_rejected(overrides: dict[str, Any]) -> None:
    assert_invalid(base_cfg(**overrides), "less than or equal to")


@pytest.mark.parametrize(
    ("field", "value"),
    [
        ("x", 1e308),
        ("y", -1e308),
        ("demand", 10**20),
        ("service_time", MAX_NUMBER + 1),
        ("time_window", [0, MAX_NUMBER + 1]),
        ("loading_time", MAX_NUMBER + 1),
        ("unloading_time", MAX_NUMBER + 1),
    ],
)
def test_too_large_location_numbers_are_rejected(field: str, value: object) -> None:
    cfg = base_cfg()
    cfg["locations"][0][field] = value
    assert_invalid(cfg, "(less|greater) than or equal to")


LONG_BREAK = {"breaks": [{"duration": MAX_NUMBER, "time_window": [0, 0]}]}


@pytest.mark.parametrize(
    ("label", "overrides"),
    [
        ("costs", {"distance_scale": 1e15, "objective": {"weights": {"distance": 1000}}}),
        (
            "costs",
            {
                "distance_metric": "matrix",
                "distance_matrix": [[MAX_NUMBER] * 4] * 4,
                "objective": {"weights": {"distance": 1000}},
            },
        ),
        ("distances", {"distance_metric": "haversine", "distance_scale": 1e15}),
        ("times", {"speed": 1e-300}),
        ("times", {"vehicles": [{"id": 1}, {"id": 2, "speed": 1e-300}]}),
        (
            "times",
            {
                "time_matrix": [[MAX_NUMBER] * 4] * 4,
                "vehicles": [{"id": i} for i in range(600)],
            },
        ),
        ("times", {"vehicles": [{"id": i, **LONG_BREAK} for i in range(600)]}),
        ("demands", {"locations": line_locations(list(range(0, 6000, 10)), demand=MAX_NUMBER)}),
        (
            "costs",
            {
                "vehicles": [{"id": 1, "fixed_cost": 1e15}],
                "objective": {"weights": {"distance": 1, "fixed_costs": 1e6}},
            },
        ),
    ],
)
def test_numbers_that_overflow_the_solver_are_rejected(
    label: str, overrides: dict[str, Any]
) -> None:
    assert_invalid(base_cfg(**overrides), f"{label} could add up to")


@pytest.mark.parametrize("bad", [float("inf"), float("-inf"), float("nan")])
def test_non_finite_floats_are_rejected(bad: float) -> None:
    cfg = base_cfg()
    cfg["locations"][0]["x"] = bad
    with pytest.raises(ValidationError):
        RoutingConfig.model_validate(cfg)
