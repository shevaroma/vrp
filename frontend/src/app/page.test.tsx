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

/** The highlighted lines of all editors. */
const highlighted = () =>
  Array.from(document.querySelectorAll("[data-line]"), (line) =>
    line.getAttribute("data-line"),
  );

/** The problem in the bar at the bottom. */
const summary = () =>
  screen.getByRole("button", { name: "Show" }).parentElement;

const selection = (editor: HTMLElement) => {
  const { value, selectionStart, selectionEnd } = editor as HTMLTextAreaElement;
  return value.slice(selectionStart, selectionEnd);
};

beforeEach(() => {
  Element.prototype.scrollIntoView = () => undefined; // jsdom has none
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
    const message = "Travel speed must be greater than 0.";
    expect(summary()).toHaveTextContent(message);
    expect(
      screen.getByLabelText("Travel speed").parentElement,
    ).toHaveTextContent(message);

    const name = "Travel time matrix";
    await user.click(screen.getByRole("switch", { name }));
    await user.click(screen.getByRole("textbox", { name }));
    await user.paste("[[0, 5], [5, 0]]");
    expect(screen.queryByText(message)).not.toBeInTheDocument();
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
    const { user, preview, fillData } = setup();
    await fillData();
    const scale = screen.getByLabelText("Distance scale");
    const message = "Distance scale needs a number.";

    // Not red yet: the user may be about to type another number.
    await user.clear(scale);
    expect(summary()).toHaveTextContent(message);
    expect(summary()).not.toHaveClass("text-red-600");
    expect(preview()).toBeNull();
    expect(
      screen.getByRole("button", { name: "Download JSON" }),
    ).toBeDisabled();
    await user.tab();
    await waitFor(() => {
      expect(scale.parentElement).toHaveTextContent(message);
    });

    await user.type(scale, "10");
    await user.tab();
    await waitFor(() => {
      expect(screen.queryByText(message)).not.toBeInTheDocument();
    });
    expect(preview()).toMatchObject({ distance_scale: 10 });
  });

  it("leads to a route limit that is wrong", async () => {
    const { user, fillData } = setup();
    await fillData();
    await user.type(screen.getByLabelText("Max route time"), "1.5");

    expect(summary()).toHaveTextContent(
      "Max route time must be a whole number.",
    );
    await user.click(screen.getByRole("button", { name: "Show" }));
    expect(screen.getByLabelText("Max route time")).toHaveFocus();
  });

  it("doesn't save a plan that couldn't be loaded again", async () => {
    const { fillData } = setup();
    await fillData("[]");

    expect(summary()).toHaveTextContent(
      "Locations, line 1: This cannot be empty.",
    );
    expect(
      screen.getByRole("button", { name: "Download JSON" }),
    ).toBeDisabled();
    expect(
      screen.getByText(/the address of this page keeps your work/),
    ).toBeInTheDocument();
  });

  it("still saves a plan that only the backend refuses", async () => {
    stubFetch(fetch, () =>
      Promise.resolve(
        Response.json(
          { detail: { id: "op", errors: [{ msg: "Value error, Odd." }] } },
          { status: 422 },
        ),
      ),
    );
    const { fillData } = setup();
    await fillData();

    expect(await screen.findByText("Odd.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Download JSON" })).toBeEnabled();
    expect(
      screen.getByText(/save this plan and load it again/),
    ).toBeInTheDocument();
  });

  it("follows a file that turns nothing on, and says so", async () => {
    const { user, preview } = setup();
    await user.upload(
      screen.getByLabelText("JSON file"),
      new File(
        [`{"locations": ${LOCATIONS}, "vehicles": ${VEHICLES}}`],
        "plan.json",
      ),
    );

    const note = await screen.findByRole("alert");
    expect(note).toHaveTextContent(
      "The file has vehicle capacities but doesn't turn on constraints.capacity",
    );
    expect(
      screen.getByRole("switch", { name: "Vehicle capacity" }),
    ).not.toBeChecked();
    expect(preview()).toMatchObject({ constraints: { capacity: false } });

    await user.click(within(note).getByRole("button", { name: "OK" }));
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("flags an editor only once it has content", async () => {
    const { user, editors } = setup();
    expect(editors()[0]).not.toHaveAttribute("aria-invalid");

    await user.click(editors()[0]);
    await user.paste("[{");

    expect(editors()[0]).toHaveAttribute("aria-invalid", "true");
  });

  it("leads from an empty editor's message to the editor, without red", async () => {
    const { user, editors } = setup();
    expect(summary()).toHaveTextContent("Locations cannot be empty.");
    expect(summary()).not.toHaveClass("text-red-600");

    await user.click(screen.getByRole("button", { name: "Show" }));
    expect(editors()[0]).toHaveFocus();
  });

  it("highlights the lines with mistakes and leads to them", async () => {
    const { user, editors, fillData } = setup();
    const items = Array.from(
      { length: 40 },
      (_, id) =>
        `{"id": ${id.toString()}, "x": ${id.toString()}, "y": 0, "demand": ${id === 32 ? "-7" : "1"}}`,
    );
    await fillData(`[\n${items.join(",\n")}\n]`);

    expect(highlighted()).toEqual(["34"]);
    expect(editors()[0]).toHaveAccessibleDescription(
      "Line 34 : demand cannot be negative, got -7.",
    );
    expect(summary()).toHaveTextContent(
      "Locations, line 34: demand cannot be negative, got -7.",
    );
    expect(summary()).toHaveClass("text-red-600");

    for (const name of ["Line 34", "Show"]) {
      act(() => {
        editors()[1].focus();
      });
      await user.click(screen.getByRole("button", { name }));
      expect(editors()[0]).toHaveFocus();
      expect(selection(editors()[0])).toBe("-7");
    }
  });

  it("marks the mistakes of all editors at once", async () => {
    const { user, fillData } = setup();
    await fillData(
      '[\n{"id": 0, "x": 0 "y": 0}\n]',
      '[{"id": 1},\n{"id": "2"}]',
    );

    expect(highlighted()).toEqual(["2", "2"]);
    await user.click(screen.getByRole("button", { name: "Show" }));
    expect(screen.getByLabelText("Locations")).toHaveFocus();
  });

  it("shows what the backend rejects at its line", async () => {
    stubFetch(fetch, () =>
      Promise.resolve(
        Response.json(
          {
            detail: {
              id: "op",
              errors: [
                {
                  loc: ["body", "vehicles", 1, "start_id"],
                  msg: "Value error, `start_id` 9 is not the `id` of any location.",
                },
              ],
            },
          },
          { status: 422 },
        ),
      ),
    );
    const { user, editors, fillData } = setup();
    await fillData(LOCATIONS, '[\n{"id": 1},\n{"id": 2, "start_id": 9}\n]');

    const line = await screen.findByRole("button", { name: "Line 3" });
    expect(highlighted()).toEqual(["3"]);
    await user.click(line);
    expect(selection(editors()[1])).toBe("9");
  });

  it("shows what the backend rejects next to its field", async () => {
    stubFetch(fetch, () =>
      Promise.resolve(
        Response.json(
          {
            detail: {
              id: "op",
              errors: [
                {
                  loc: ["body", "distance_scale"],
                  msg: "Value error, Raise the scale.",
                },
              ],
            },
          },
          { status: 422 },
        ),
      ),
    );
    const { user, fillData } = setup();
    await fillData();

    expect(await screen.findAllByText("Raise the scale.")).toHaveLength(2);
    await user.click(screen.getByRole("button", { name: "Show" }));
    expect(screen.getByLabelText("Distance scale")).toHaveFocus();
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

  describe("with a CSV file", () => {
    const pick = (user: ReturnType<typeof setup>["user"], text: string) =>
      user.upload(
        screen.getByLabelText("CSV file with locations"),
        new File([text], "stops.csv"),
      );
    const TABLE =
      'Name,Lon,Lat,Demand,Service time\n"Depot, north",2.35,48.85,,\nLouvre,2.33,48.86,4,5\n';

    it("shows what it would import, and only then replaces the locations", async () => {
      const { user, editors, preview, fillData } = setup();
      await fillData();
      await pick(user, TABLE);

      const section = await screen.findByRole("region", {
        name: "Import locations",
      });
      expect(section).toHaveTextContent("stops.csv: 2 locations");
      expect(
        within(section).getByRole("columnheader", {
          name: /x \(longitude\).*from “Lon”/,
        }),
      ).toBeInTheDocument();
      expect(
        within(section).getByRole("cell", { name: "Depot, north" }),
      ).toBeInTheDocument();
      expect(section).toHaveTextContent(
        "“Distance metric” changes to Haversine",
      );
      expect(editors()[0]).toHaveValue(LOCATIONS);

      await user.click(
        within(section).getByRole("button", { name: "Replace the locations" }),
      );
      expect(section).not.toBeInTheDocument();
      expect(preview()).toMatchObject({
        distance_metric: "haversine",
        locations: [
          { id: 1, name: "Depot, north", x: 2.35, y: 48.85 },
          {
            id: 2,
            name: "Louvre",
            x: 2.33,
            y: 48.86,
            demand: 4,
            service_time: 5,
          },
        ],
        vehicles: [{ id: 1, capacity: 10 }],
        constraints: { capacity: true },
      });

      await user.click(screen.getByRole("button", { name: "Undo" }));
      expect(editors()[0]).toHaveValue(LOCATIONS);
      expect(preview()).toMatchObject({ distance_metric: "euclidean" });
    });

    it("can be solved right away in an empty plan", async () => {
      const { user, preview } = setup();
      await pick(user, TABLE);
      await user.click(await screen.findByRole("button", { name: "Import" }));
      expect(preview()).toMatchObject({ vehicles: [{ id: 1 }] });
      expect(
        screen.getByText("Imported 2 locations from stops.csv."),
      ).toBeInTheDocument();
    });

    it("lists the rows with mistakes and changes nothing", async () => {
      const { user, editors, fillData } = setup();
      await fillData();
      await pick(user, "name,x,y\nA,1,2\nB,one,2\n");

      expect(await screen.findByRole("alert")).toHaveTextContent(
        'Row 3: x must be a number, not "one".',
      );
      expect(
        screen.queryByRole("button", { name: /Import$|Replace/ }),
      ).not.toBeInTheDocument();
      await user.click(screen.getByRole("button", { name: "Close" }));
      expect(
        screen.queryByRole("region", { name: "Import locations" }),
      ).not.toBeInTheDocument();
      expect(editors()[0]).toHaveValue(LOCATIONS);
    });

    it("says when a dropped table has no coordinates", async () => {
      const { editors, fillData } = setup();
      await fillData();
      fireEvent.drop(window, {
        dataTransfer: { files: [new File(["name\nA\n"], "stops.csv")] },
      });
      expect(
        await screen.findByText(
          /stops.csv can't be imported, so nothing was changed/,
        ),
      ).toHaveTextContent(
        "There is none for longitude (or x) or latitude (or y).",
      );
      expect(editors()[0]).toHaveValue(LOCATIONS);
    });
  });

  it("says why a loaded file can't be solved, next to Undo", async () => {
    stubFetch(fetch, () =>
      Promise.resolve(
        Response.json(
          {
            detail: {
              id: "op",
              errors: [{ msg: "Value error, The plan is odd." }],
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

    expect(await screen.findByText("The plan is odd.")).toHaveClass(
      "text-red-600",
    );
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

  it("lets the user choose the unit of an older file's times", async () => {
    const { user, preview } = setup();
    await user.upload(
      screen.getByLabelText("JSON file"),
      new File(
        [
          `{"locations": ${LOCATIONS}, "vehicles": [{"id": 1}], "distance_metric": "haversine", "speed": 33.33333333}`,
        ],
        "walk.json",
      ),
    );

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Its speed of 33.33 could be 120 km/h with seconds or 2 km/h with minutes.",
    );
    const unit = screen.getByRole("combobox", { name: "Times are in" });
    const speed = screen.getByLabelText("Average speed (km/h)");
    expect(unit).toHaveTextContent("Choose a unit");
    expect(speed).toHaveValue(null);
    expect(screen.getByText(/33\.33 meters per time unit/)).toBeVisible();
    expect(preview()).toMatchObject({ speed: 33.33333333 }); // solves as before
    expect(preview()).not.toHaveProperty("time_unit");

    await user.click(unit);
    await user.click(screen.getByRole("option", { name: "minutes" }));
    expect(speed).toHaveValue(2);
    expect(preview()).toMatchObject({
      speed: 33.33333333,
      time_unit: "minutes",
    });
  });

  it("asks for the unit before it uses a new speed", async () => {
    const { user, preview } = setup();
    await user.upload(
      screen.getByLabelText("JSON file"),
      new File(
        [
          `{"locations": ${LOCATIONS}, "vehicles": [{"id": 1}], "distance_metric": "haversine"}`,
        ],
        "far.json",
      ),
    );
    await screen.findByText("Loaded far.json.");
    await user.type(screen.getByLabelText("Average speed (km/h)"), "5");

    expect(summary()).toHaveTextContent("Choose the unit of your times");
    expect(preview()).toBeNull();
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
    expect(alert).toHaveTextContent("bad.json isn't a valid plan");
    expect(alert).toHaveTextContent("Line 2: locations cannot be empty.");
    expect(alert).toHaveTextContent(
      "Line 3: vehicles must be a list in square brackets, not 5.",
    );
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
    expect(
      screen.getByText(
        (_, element) => element?.textContent === "No location has the id 1.",
      ),
    ).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Show" }));
    expect(screen.getByLabelText("Depot")).toHaveFocus();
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

  describe("with a damaged link", () => {
    const shared = async () => {
      const encoded = await encodeEditors({
        ...cloneEditorDefaults(),
        locations: LOCATIONS,
        vehicles: VEHICLES,
      });
      return `/?name=Shared#${EDITORS_HASH_KEY}=${encoded ?? ""}`;
    };
    const open = async (link: string) => {
      window.history.replaceState(null, "", link);
      const page = setup();
      const notice = await screen.findByRole("alert");
      expect(notice).toHaveTextContent("This link is damaged or cut off");
      return { ...page, notice };
    };
    const address = () => window.location.href.replace(window.origin, "");
    /** Longer than the page waits before it writes the address. */
    const settle = () =>
      act(() => new Promise((resolve) => setTimeout(resolve, 400)));

    it.each<[string, (link: string) => string]>([
      ["half of the data", (link) => link.slice(0, -40)],
      ["no data", (link) => link.slice(0, link.indexOf("#") + 6)],
      ["half of the key", (link) => link.slice(0, link.indexOf("#") + 3)],
      ["something else", (link) => `${link.split("=")[0]}=x#data=%%%`],
      [
        "other data",
        (link) => link.replace(/#.*/, "#data=q1ZKy89XslJKSixSqgUA"),
      ],
    ])("keeps the address when it has %s", async (_label, damage) => {
      const link = damage(await shared());
      const { user, editors, notice } = await open(link);
      expect(screen.getByLabelText("Scenario name")).toHaveValue("");

      await user.click(editors()[0]);
      await user.paste(LOCATIONS);
      await settle();
      expect(address()).toBe(link);

      // What was entered in the meantime becomes the plan of the address.
      await user.click(
        within(notice).getByRole("button", { name: "Go on with this plan" }),
      );
      expect(editors()[0]).toHaveValue(LOCATIONS);
      await waitFor(() => {
        expect(address()).toMatch(/^\/#data=./);
      });
      expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    });

    it("starts over on request", async () => {
      const { user } = await open("/?name=Shared#data=x");
      await user.click(
        screen.getByRole("button", { name: "Start a new plan" }),
      );
      await waitFor(() => {
        expect(address()).toBe("/");
      });
    });

    it("gives the address to a loaded file", async () => {
      const { user } = await open("/?name=Shared#data=x");
      await user.upload(
        screen.getByLabelText("JSON file"),
        new File(
          [`{"locations": ${LOCATIONS}, "vehicles": [{"id": 1}]}`],
          "a.json",
        ),
      );
      await waitFor(() => {
        expect(address()).toMatch(/^\/#data=./);
      });
      expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    });

    it("opens the whole link once it is pasted into the same tab", async () => {
      const link = await shared();
      const { editors } = await open(link.slice(0, -40));

      act(() => {
        window.location.hash = link.slice(link.indexOf("#"));
      });
      await waitFor(() => {
        expect(editors()[0]).toHaveValue(LOCATIONS);
      });
      expect(screen.getByLabelText("Scenario name")).toHaveValue("Shared");
      expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    });
  });

  it("offers the plan back when another link replaces it", async () => {
    const { user, editors, fillData } = setup();
    await fillData();
    const other = '[{"id": 8, "x": 0, "y": 0}]';
    const encoded = await encodeEditors({
      ...cloneEditorDefaults(),
      locations: other,
    });
    act(() => {
      window.location.hash = `#data=${encoded ?? ""}`;
    });

    expect(await screen.findByText("Opened the link.")).toBeInTheDocument();
    expect(editors()[0]).toHaveValue(other);
    await user.click(screen.getByRole("button", { name: "Undo" }));
    expect(editors()[0]).toHaveValue(LOCATIONS);
  });

  it("recommends a file for a plan that makes a long link", async () => {
    const { user, editors, fillData } = setup();
    const noise = Array.from({ length: 900 }, (_, id) => ({
      id,
      x: Math.sin(id) * 1000,
      y: Math.cos(id * 7) * 1000,
    }));
    await fillData(JSON.stringify(noise));

    expect(
      await screen.findByText(/long link, which chat and mail programs/),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Download the plan" }),
    ).toBeInTheDocument();

    await user.clear(editors()[0]);
    await waitFor(() => {
      expect(screen.queryByText(/long link/)).not.toBeInTheDocument();
    });
  });

  it("says that a plan was too large for its address", async () => {
    window.history.replaceState(null, "", "/?name=Big#too-large");
    setup();
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "This plan was too large for the address of the page",
    );
    expect(screen.getByLabelText("Scenario name")).toHaveValue("Big");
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
