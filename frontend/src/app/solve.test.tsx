// @vitest-environment jsdom
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import BuilderPage from "@/app/page";
import { useBuilderStore } from "@/lib/builder";
import { API_BASE_URL } from "@/lib/utils";
import { stubFetch } from "@/test/stub-fetch";

const LOCATIONS = [
  { id: 100, name: "Warehouse", x: 0, y: 0 },
  { id: 0, x: 10, y: 0 },
  { id: 1, x: 10, y: 10 },
];
const VEHICLES = [{ id: 7 }];

const SUCCESS = {
  status: "success",
  objective: 34,
  total_distance: 34,
  routes: [
    {
      vehicle_id: 7,
      vehicle_index: 0,
      used: true,
      location_ids: [100, 0, 1, 100],
      distance: 34,
      arrival_times: null,
    },
  ],
  dropped_location_ids: [],
};

const jsonResponse = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json", "X-Operation-ID": "op-1" },
  });

const setup = async () => {
  const user = userEvent.setup();
  render(<BuilderPage />);
  await user.type(screen.getByLabelText("Scenario name"), "Morning run");
  const editors = screen.getAllByPlaceholderText("Start typing...");
  await user.click(editors[0] ?? document.body);
  await user.paste(JSON.stringify(LOCATIONS));
  await user.click(editors[1] ?? document.body);
  await user.paste(JSON.stringify(VEHICLES));
  const solveButton = screen.getByRole("button", { name: "Solve" });
  await waitFor(() => {
    expect(solveButton).toBeEnabled();
  });
  return { user, solveButton };
};

const fetchMock = vi.fn<typeof fetch>();

beforeEach(() => {
  window.history.replaceState(null, "", "/");
  useBuilderStore.setState(useBuilderStore.getInitialState());
  fetchMock.mockReset();
  stubFetch(fetchMock);
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("Solve", () => {
  it("posts the configuration and shows the routes", async () => {
    fetchMock.mockResolvedValue(jsonResponse(SUCCESS));
    const { user, solveButton } = await setup();

    await user.click(solveButton);

    expect(
      await screen.findByRole("img", {
        name: "Route map: 1 route over 3 locations",
      }),
    ).toBeInTheDocument();
    expect(
      Array.from(
        document.querySelectorAll("polyline title"),
        (el) => el.textContent,
      ),
    ).toEqual(["Vehicle 7: Warehouse → 0 → 1 → Warehouse"]);
    expect(screen.getByRole("table")).toHaveTextContent(
      "Warehouse→0→1→Warehouse",
    );
    expect(screen.getByText("op-1")).toBeInTheDocument();
    expect(
      screen.queryByText(/configuration has changed/),
    ).not.toBeInTheDocument();

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0] ?? [];
    expect(url).toBe(`${API_BASE_URL}/model/solve`);
    expect(init?.method).toBe("POST");
    expect(init?.signal?.aborted).toBe(false);
    expect(JSON.parse(init?.body as string)).toMatchObject({
      name: "Morning run",
      locations: LOCATIONS,
      vehicles: VEHICLES,
    });
  });

  it("solves without a scenario name", async () => {
    fetchMock.mockResolvedValue(jsonResponse(SUCCESS));
    const { user, solveButton } = await setup();
    await user.clear(screen.getByLabelText("Scenario name"));

    await user.click(solveButton);

    expect(await screen.findByText("Solve result")).toBeInTheDocument();
  });

  it("shows what the backend would reject before solving", async () => {
    const check = vi.fn(() =>
      Promise.resolve(
        jsonResponse(
          {
            detail: {
              id: "op-1",
              errors: [
                {
                  loc: ["body"],
                  msg: "Value error, vehicle ids must be unique",
                },
              ],
            },
          },
          422,
        ),
      ),
    );
    stubFetch(fetchMock, check);
    const { user, solveButton } = await setup();

    expect(
      await screen.findByText("vehicle ids must be unique"),
    ).toBeInTheDocument();
    expect(solveButton).toBeDisabled();
    expect(
      screen.getByRole("button", { name: "Download script" }),
    ).toBeDisabled();

    check.mockResolvedValue(new Response(null, { status: 204 }));
    await user.type(screen.getByLabelText("Scenario name"), "!");
    expect(solveButton).toBeEnabled();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("marks the result stale once the configuration changes", async () => {
    fetchMock.mockResolvedValue(jsonResponse(SUCCESS));
    const { user, solveButton } = await setup();
    await user.click(solveButton);
    await screen.findByRole("img", { name: /Route map/ });

    await user.type(screen.getByLabelText("Scenario name"), " 2");

    expect(
      await screen.findByText(/configuration has changed since this solve/),
    ).toBeInTheDocument();
  });

  it("shows the backend's error and operation id", async () => {
    fetchMock.mockResolvedValue(
      jsonResponse(
        {
          detail: {
            id: "op-1",
            error: "The solver did not finish within 70 s and was stopped.",
          },
        },
        504,
      ),
    );
    const { user, solveButton } = await setup();

    await user.click(solveButton);

    expect(
      await screen.findByText(
        "Solve failed: The solver did not finish within 70 s and was stopped.",
      ),
    ).toBeInTheDocument();
    expect(screen.getByText("op-1")).toBeInTheDocument();
    expect(solveButton).toBeEnabled();
  });

  it("reports an unreachable backend", async () => {
    fetchMock.mockRejectedValue(new TypeError("Failed to fetch"));
    const { user, solveButton } = await setup();

    await user.click(solveButton);

    expect(
      await screen.findByText(
        "Solve failed: Could not reach the backend: Failed to fetch",
      ),
    ).toBeInTheDocument();
  });

  it("disables the button while solving and ignores a result that arrives after Reset", async () => {
    let respond: (response: Response) => void = () => undefined;
    fetchMock.mockReturnValue(
      new Promise((resolve) => {
        respond = resolve;
      }),
    );
    const { user, solveButton } = await setup();

    await user.click(solveButton);
    expect(await screen.findByText("Solving…")).toBeInTheDocument();
    expect(solveButton).toBeDisabled();

    await user.click(screen.getByRole("button", { name: "Reset" }));
    respond(jsonResponse(SUCCESS));

    await waitFor(() => {
      expect(useBuilderStore.getState().solve.status).toBe("idle");
    });
    expect(screen.queryByText("Solve result")).not.toBeInTheDocument();
  });

  it("cancels the request on Reset without reporting an error", async () => {
    fetchMock.mockImplementation(
      (_url, init) =>
        new Promise((_resolve, reject) => {
          init?.signal?.addEventListener("abort", () => {
            reject(new DOMException("Aborted", "AbortError"));
          });
        }),
    );
    const { user, solveButton } = await setup();

    await user.click(solveButton);
    expect(await screen.findByText("Solving…")).toBeInTheDocument();
    const signal = fetchMock.mock.calls[0]?.[1]?.signal;
    expect(signal?.aborted).toBe(false);

    await user.click(screen.getByRole("button", { name: "Reset" }));

    expect(signal?.aborted).toBe(true);
    expect(useBuilderStore.getState().solve.status).toBe("idle");
    expect(screen.queryByText(/Solve failed/)).not.toBeInTheDocument();
  });
});
