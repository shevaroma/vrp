// @vitest-environment jsdom
import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it } from "vitest";

import BuilderPage from "@/app/page";
import { useBuilderStore } from "@/lib/builder";
import { cloneEditorDefaults } from "@/lib/builder-defaults";
import {
  decodeEditors,
  EDITORS_HASH_KEY,
  encodeEditors,
} from "@/lib/share-state";
import { stubFetch } from "@/test/stub-fetch";

const LOCATIONS = JSON.stringify([
  { id: 0, x: 0, y: 0 },
  { id: 1, x: 10, y: 0, demand: 4 },
]);
const VEHICLES = JSON.stringify([{ id: 1, capacity: 10 }]);

const setup = () => {
  const user = userEvent.setup();
  render(<BuilderPage />);
  const request = screen.getByText("Request JSON").parentElement;
  request?.setAttribute("open", "");
  if (request) fireEvent(request, new Event("toggle"));
  const editors = () => screen.getAllByPlaceholderText("Start typing...");
  const preview = () => {
    const json = Array.from(
      document.querySelectorAll("pre"),
      (pre) => pre.textContent,
    ).find((text) => text.includes('"constraints"'));
    return json ? (JSON.parse(json) as Record<string, unknown>) : null;
  };
  const fillData = async (locations = LOCATIONS, vehicles = VEHICLES) => {
    await user.click(editors()[0]);
    await user.paste(locations);
    await user.click(editors()[1]);
    await user.paste(vehicles);
  };
  return { user, editors, preview, fillData };
};

beforeEach(() => {
  stubFetch(fetch);
  window.history.replaceState(null, "", "/");
  useBuilderStore.setState(useBuilderStore.getInitialState());
});

describe("BuilderPage", () => {
  it("labels the data editors and route limits", () => {
    const { editors } = setup();
    expect(screen.getByLabelText("Locations")).toBe(editors()[0]);
    expect(screen.getByLabelText("Vehicles")).toBe(editors()[1]);
    expect(screen.getByLabelText("Max route distance")).toBeInTheDocument();
    expect(screen.getByLabelText("Max route time")).toBeInTheDocument();
  });

  it("names the weight sliders, advanced switches and their editors", async () => {
    const { user } = setup();
    for (const name of [
      "Distance",
      "Vehicles used",
      "Fixed costs",
      "Total route time",
      "Late arrivals",
      "Resource usage",
      "Longest route",
    ]) {
      expect(screen.getByRole("slider", { name })).toBeInTheDocument();
    }
    for (const name of [
      "Pickup & delivery pairs",
      "Goods kept apart",
      "Penalties",
      "Resource constraint",
      "Travel time matrix",
    ]) {
      await user.click(screen.getByRole("switch", { name }));
      expect(screen.getByRole("textbox", { name })).toBeInTheDocument();
    }
  });

  it("solves with a time matrix even if the replaced speed is wrong", async () => {
    const requests: string[] = [];
    stubFetch((url) => {
      requests.push(url as string);
      return Promise.resolve(new Response("{}", { status: 500 }));
    });
    const { user, fillData } = setup();
    await fillData();
    await user.type(screen.getByLabelText("Travel speed"), "0");
    await user.tab();
    expect(
      await screen.findByText("Speed must be greater than 0"),
    ).toBeInTheDocument();

    const name = "Travel time matrix";
    await user.click(screen.getByRole("switch", { name }));
    await user.click(screen.getByRole("textbox", { name }));
    await user.paste("[[0, 5], [5, 0]]");
    expect(
      screen.queryByText("Speed must be greater than 0"),
    ).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Solve" }));

    await waitFor(() => {
      expect(requests).toEqual([expect.stringMatching(/\/model\/solve$/)]);
    });
  });

  it("downloads the script only with its button, not with Enter", async () => {
    const requests: string[] = [];
    stubFetch((url) => {
      requests.push(url as string);
      return Promise.resolve(new Response("{}", { status: 500 }));
    });
    const { user, fillData } = setup();
    await fillData();
    expect(screen.getByText("2 locations, 1 vehicle")).toBeInTheDocument();
    await user.type(screen.getByLabelText("Travel speed"), "2{Enter}");
    await user.type(screen.getByLabelText("Scenario name"), "a{Enter}");
    expect(requests).toEqual([]);

    await user.click(screen.getByRole("button", { name: "Download script" }));
    await waitFor(() => {
      expect(requests).toEqual([expect.stringMatching(/\/model\/generate$/)]);
    });
  });

  it("says when a plan is too large", async () => {
    const error = "The plan is larger than 100 MB.";
    stubFetch(fetch, () =>
      Promise.resolve(Response.json({ detail: { error } }, { status: 413 })),
    );
    const { fillData } = setup();
    await fillData();
    expect(await screen.findByText(error)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Solve" })).toBeDisabled();
  });

  it("asks for a number when a number field is left empty", async () => {
    const { user } = setup();
    const scale = screen.getByLabelText("Distance scale");

    await user.clear(scale);
    await user.tab();

    expect(await screen.findByText("Enter a number")).toBeInTheDocument();
    expect(screen.queryByText(/received NaN/)).not.toBeInTheDocument();

    await user.type(scale, "10");
    await user.tab();
    await waitFor(() => {
      expect(screen.queryByText("Enter a number")).not.toBeInTheDocument();
    });
  });

  it("flags an editor only once it has content", async () => {
    const { user, editors } = setup();
    expect(editors()[0]).not.toHaveAttribute("aria-invalid");

    await user.click(editors()[0]);
    await user.paste("[{");

    expect(editors()[0]).toHaveAttribute("aria-invalid", "true");
  });

  it("loads a request file and can undo it", async () => {
    const { user, editors, preview, fillData } = setup();
    await fillData();
    const file = new File(
      [
        JSON.stringify({
          name: "From file",
          locations: [{ id: 7, x: 1, y: 2 }],
          vehicles: [{ id: 3 }],
          penalties: [{ node: 0, penalty: 9 }], // position 0, from an older file,
          distance_scale: 10,
        }),
      ],
      "plan.json",
      { type: "application/json" },
    );
    await user.upload(screen.getByLabelText("JSON file"), file);

    expect(await screen.findByText("Loaded plan.json.")).toBeInTheDocument();
    expect(screen.getByLabelText("Scenario name")).toHaveValue("From file");
    expect(screen.getByLabelText("Distance scale")).toHaveValue(10);
    expect(screen.getByRole("textbox", { name: "Penalties" })).toHaveValue(
      '[\n  {"location_id": 7, "penalty": 9}\n]',
    );
    expect(preview()).toMatchObject({ locations: [{ id: 7, x: 1, y: 2 }] });

    await user.click(screen.getByRole("button", { name: "Undo" }));
    expect(editors()[0]).toHaveValue(LOCATIONS);
    expect(screen.getByLabelText("Scenario name")).toHaveValue("");
    expect(editors()).toHaveLength(2);
  });

  it("says why a loaded file can't be solved, next to Undo", async () => {
    stubFetch(fetch, () =>
      Promise.resolve(
        Response.json(
          {
            detail: {
              id: "op",
              errors: [{ msg: "Value error, remove speed" }],
            },
          },
          { status: 422 },
        ),
      ),
    );
    const { user, editors } = setup();
    await user.upload(
      screen.getByLabelText("JSON file"),
      new File(
        [`{"locations": ${LOCATIONS}, "vehicles": [{"id": 1}]}`],
        "a.json",
      ),
    );

    expect(await screen.findByText("remove speed")).toHaveClass("text-red-600");
    expect(screen.getByText("Loaded a.json.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Solve" })).toBeDisabled();

    await user.click(screen.getByRole("button", { name: "Undo" }));
    expect(editors()[0]).toHaveValue("");
  });

  it("asks for the time unit when a file with real roads has none", async () => {
    const { user, preview } = setup();
    await user.upload(
      screen.getByLabelText("JSON file"),
      new File(
        [
          `{"locations": ${LOCATIONS}, "vehicles": [{"id": 1}], "distance_metric": "roads"}`,
        ],
        "roads.json",
      ),
    );

    expect(
      await screen.findByRole("combobox", { name: "Times are in" }),
    ).toHaveTextContent("Choose a unit");
    expect(preview()).toMatchObject({
      road_options: { travel_by: "car", time_unit: null },
    });
  });

  it("loads a file dropped on the page", async () => {
    setup();
    const file = new File(
      ['{"locations": [{"id": 0, "x": 0, "y": 0}], "vehicles": [{"id": 1}]}'],
      "drop.json",
    );
    fireEvent.drop(document.body, {
      dataTransfer: { files: [file], types: ["Files"] },
    });

    expect(await screen.findByText("Loaded drop.json.")).toBeInTheDocument();
  });

  it("keeps the current data when a file is invalid", async () => {
    const { user, editors, fillData } = setup();
    await fillData();
    await user.upload(
      screen.getByLabelText("JSON file"),
      new File(['{\n"locations": [],\n"vehicles": 5}'], "bad.json"),
    );

    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("Couldn't load bad.json");
    expect(alert).toHaveTextContent("Line 3, vehicles:");
    expect(editors()[0]).toHaveValue(LOCATIONS);
  });

  it("undoes a reset, even after a second one", async () => {
    const { user, editors, fillData } = setup();
    const name = screen.getByLabelText("Scenario name");
    const reset = screen.getByRole("button", { name: "Reset" });
    await user.type(name, "Morning run");
    await fillData();

    await user.dblClick(reset);
    expect(editors()[0]).toHaveValue("");
    await user.click(screen.getByRole("button", { name: "Undo" }));

    expect(name).toHaveValue("Morning run");
    expect(editors()[0]).toHaveValue(LOCATIONS);
    expect(editors()[1]).toHaveValue(VEHICLES);
  });

  it("offers no undo over newly entered data", async () => {
    const { user, fillData } = setup();
    await fillData();
    await user.click(screen.getByRole("button", { name: "Reset" }));
    await fillData();

    expect(
      screen.queryByRole("button", { name: "Undo" }),
    ).not.toBeInTheDocument();
  });

  it("picks the depot from the locations", async () => {
    const { user, preview, fillData } = setup();
    const depot = screen.getByLabelText("Depot");
    const mark = () =>
      document.querySelector("svg rect title")?.textContent ?? null;
    await fillData(
      '[{"id": 5, "x": 0, "y": 0}, {"id": 0, "name": "Hub", "x": 1, "y": 0}]',
    );
    expect(
      within(depot)
        .getAllByRole("option")
        .map((option) => option.textContent),
    ).toEqual(["First (Location 5)", "Location 5", "Hub, id 0"]);
    expect(mark()).toBe("Location 5 (depot)");
    expect(preview()).toMatchObject({ depot_id: null });

    await user.selectOptions(depot, "Hub, id 0");
    expect(mark()).toBe("Hub, id 0 (depot)");
    expect(preview()).toMatchObject({ depot_id: 0 });

    await user.selectOptions(depot, "First (Location 5)");
    expect(preview()).toMatchObject({ depot_id: null });
  });

  it("reports a depot that is no longer among the locations", async () => {
    const { user, editors, fillData } = setup();
    await fillData();
    await user.selectOptions(screen.getByLabelText("Depot"), "Location 1");
    await user.clear(editors()[0]);
    await user.click(editors()[0]);
    await user.paste('[{"id": 8, "x": 0, "y": 0}]');

    expect(screen.getByLabelText("Depot")).toHaveDisplayValue("Location 1");
    expect(screen.getByText("No location has id 1")).toBeInTheDocument();
    expect(document.querySelector("svg rect title")).toBeNull();
    expect(screen.getByRole("button", { name: "Solve" })).toBeDisabled();
  });

  it("restores an older shared link, where the depot was a position", async () => {
    const encoded = await encodeEditors({
      ...cloneEditorDefaults(),
      locations: '[{"id": 1, "x": 0, "y": 0}, {"id": 9, "x": 1, "y": 0}]',
      vehicles: '[{"id": 1, "start_index": 0}]',
    });
    window.history.replaceState(
      null,
      "",
      `/?depot_index=1#${EDITORS_HASH_KEY}=${encoded ?? ""}`,
    );

    const { preview } = setup();

    await waitFor(() => {
      expect(preview()).toMatchObject({
        depot_id: 9,
        vehicles: [{ id: 1, start_id: 1 }],
      });
    });
    await waitFor(
      () => {
        expect(window.location.search).toBe("?depot_id=9");
      },
      { timeout: 3000 },
    );
  });

  it("updates the request preview as the editors change", async () => {
    const { preview, fillData } = setup();
    expect(preview()).toBeNull();

    await fillData();

    await waitFor(() => {
      expect(preview()).toMatchObject({
        locations: JSON.parse(LOCATIONS) as unknown,
        vehicles: JSON.parse(VEHICLES) as unknown,
      });
    });
  });

  it("resets every input and editor", async () => {
    const { user, editors, fillData } = setup();
    const name = screen.getByLabelText("Scenario name");
    const scale = screen.getByLabelText("Distance scale");

    await user.type(name, "Morning run");
    await user.type(screen.getByLabelText("Description"), "notes");
    await user.clear(scale);
    await user.type(scale, "1000");
    await fillData();

    await user.click(screen.getByRole("button", { name: "Reset" }));

    await waitFor(() => {
      expect(name).toHaveValue("");
    });
    expect(screen.getByLabelText("Description")).toHaveValue("");
    expect(scale).toHaveValue(1);
    expect(editors()[0]).toHaveValue("");
    expect(editors()[1]).toHaveValue("");
  });

  it("restores the form and editors from a shared link", async () => {
    const encoded = await encodeEditors({
      ...cloneEditorDefaults(),
      locations: LOCATIONS,
      vehicles: VEHICLES,
      penalties: '[{"location_id": 1, "penalty": 50}]',
    });
    window.history.replaceState(
      null,
      "",
      `/?name=Shared+run&distance_scale=7#${EDITORS_HASH_KEY}=${encoded ?? ""}`,
    );

    const { editors } = setup();

    expect(await screen.findByDisplayValue("Shared run")).toBeInTheDocument();
    expect(screen.getByLabelText("Distance scale")).toHaveValue(7);
    await waitFor(() => {
      expect(editors()[0]).toHaveValue(LOCATIONS);
    });
    // a section with restored content opens by itself
    expect(
      screen.getByDisplayValue('[{"location_id": 1, "penalty": 50}]'),
    ).toBeInTheDocument();
  });

  it("writes changed fields and the editors to the URL", async () => {
    const { user, fillData } = setup();
    await user.type(screen.getByLabelText("Scenario name"), "Shared run");
    await fillData();

    await waitFor(
      async () => {
        expect(window.location.search).toBe("?name=Shared+run");
        const encoded = new URLSearchParams(window.location.hash.slice(1)).get(
          EDITORS_HASH_KEY,
        );
        expect(await decodeEditors(encoded ?? "")).toMatchObject({
          locations: LOCATIONS,
          vehicles: VEHICLES,
        });
      },
      { timeout: 3000 },
    );
  });

  it("keeps select values when a shared link is restored", async () => {
    window.history.replaceState(
      null,
      "",
      "/?distance_metric=haversine&solver_options.first_solution_strategy=SAVINGS&name=x",
    );
    const { preview, fillData } = setup();
    await screen.findByDisplayValue("x");
    await fillData();

    await waitFor(() => {
      expect(preview()).toMatchObject({
        distance_metric: "haversine",
        solver_options: { first_solution_strategy: "SAVINGS" },
      });
    });
    expect(
      screen.getByRole("combobox", { name: "Distance metric" }),
    ).toHaveTextContent("Haversine");
  });

  it("asks how to travel, not how fast, on real roads", async () => {
    window.history.replaceState(
      null,
      "",
      "/?distance_metric=roads&travel_by=bike&name=x",
    );
    const { preview, fillData } = setup();
    await screen.findByDisplayValue("x");
    await fillData();

    await waitFor(() => {
      expect(preview()).toMatchObject({
        distance_metric: "roads",
        road_options: { travel_by: "bike", time_unit: "minutes" },
        speed: null,
      });
    });
    expect(
      screen.getByRole("combobox", { name: "Travel by" }),
    ).toHaveTextContent("Bike");
    expect(
      screen.getByRole("combobox", { name: "Times are in" }),
    ).toBeEnabled();
    expect(screen.queryByLabelText(/speed/i)).not.toBeInTheDocument();
    expect(screen.queryByLabelText("Distance scale")).not.toBeInTheDocument();
    expect(screen.getByText(/routing\.openstreetmap\.de/)).toBeVisible();
  });

  it("keeps default select values after Reset", async () => {
    const { user, preview, fillData } = setup();
    await user.click(screen.getByRole("button", { name: "Reset" }));
    await fillData();

    await waitFor(() => {
      expect(preview()).toMatchObject({
        distance_metric: "euclidean",
        solver_options: { first_solution_strategy: "PATH_CHEAPEST_ARC" },
      });
    });
  });

  it("enables a constraint switch once the data supports it", async () => {
    const { user, preview, fillData } = setup();
    const capacity = screen.getByRole("switch", { name: "Vehicle capacity" });
    expect(capacity).toBeDisabled();

    await fillData();
    await waitFor(() => {
      expect(capacity).toBeEnabled();
    });
    expect(capacity).toBeChecked();

    await user.click(capacity);
    expect(capacity).not.toBeChecked();
    await waitFor(() => {
      expect(preview()).toMatchObject({
        constraints: { capacity: false },
      });
    });
  });

  it("clears an advanced section's editor when it is switched off", async () => {
    const { user, editors } = setup();
    const section = screen.getByText("Penalties").closest("section");
    if (!section) {
      throw new Error("penalties section not found");
    }
    const toggle = within(section).getByRole("switch");

    await user.click(toggle);
    await user.click(editors()[2]);
    await user.paste('[{"location_id": 1, "penalty": 5}]');
    expect(useBuilderStore.getState().editors.penalties).not.toBe("");

    await user.click(toggle);
    expect(useBuilderStore.getState().editors.penalties).toBe("");
    expect(editors()).toHaveLength(2);
  });

  it("keeps an advanced section open while its content is replaced", async () => {
    const { user } = setup();
    act(() => {
      useBuilderStore.getState().setEditor("keepApart", '[["food", "paint"]]');
    });
    const name = "Goods kept apart";
    await user.clear(screen.getByRole("textbox", { name }));
    expect(screen.getByRole("textbox", { name })).toHaveValue("");
  });

  it("closes opened advanced sections on Reset", async () => {
    const { user, editors } = setup();
    const penaltiesToggle = () => {
      const section = screen.getByText("Penalties").closest("section");
      if (!section) {
        throw new Error("penalties section not found");
      }
      return within(section).getByRole("switch");
    };

    await user.click(penaltiesToggle());
    expect(editors()).toHaveLength(3);

    await user.click(screen.getByRole("button", { name: "Reset" }));
    expect(editors()).toHaveLength(2);
    expect(penaltiesToggle()).not.toBeChecked();
  });

  it("keeps constraint switches enabled while an optional editor has invalid JSON", async () => {
    const { user, editors, fillData } = setup();
    await fillData();
    const capacity = screen.getByRole("switch", { name: "Vehicle capacity" });
    await waitFor(() => {
      expect(capacity).toBeEnabled();
    });

    const section = screen.getByText("Penalties").closest("section");
    if (!section) {
      throw new Error("penalties section not found");
    }
    await user.click(within(section).getByRole("switch"));
    await user.click(editors()[2]);
    await user.paste("[{");

    expect(capacity).toBeEnabled();
  });

  it("disables travel speed while a travel time matrix is provided", async () => {
    const { user, editors } = setup();
    const speed = screen.getByLabelText("Travel speed");
    expect(speed).toBeEnabled();

    const section = screen.getByText("Travel time matrix").closest("section");
    if (!section) {
      throw new Error("time matrix section not found");
    }
    await user.click(within(section).getByRole("switch"));
    await user.click(editors()[2]);
    await user.paste("[[0, 5], [5, 0]]");

    expect(speed).toBeDisabled();
  });
});
