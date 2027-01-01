// @vitest-environment jsdom
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import BuilderPage from "@/app/page";
import { useBuilderStore } from "@/lib/builder";
import { API_BASE_URL } from "@/lib/utils";
import { stubFetch } from "@/test/stub-fetch";

const LOCATIONS = [
  { id: 0, x: 0, y: 0 },
  { id: 1, x: 10, y: 0 },
];
const VEHICLES = [{ id: 7 }];

const fetchMock = vi.fn<typeof fetch>();
const createObjectURL = vi.fn<(blob: Blob) => string>(() => "blob:download");

const setup = async () => {
  const user = userEvent.setup();
  render(<BuilderPage />);
  await user.type(screen.getByLabelText("Scenario name"), "Morning run");
  const editors = screen.getAllByPlaceholderText("Start typing...");
  await user.click(editors[0] ?? document.body);
  await user.paste(JSON.stringify(LOCATIONS));
  await user.click(editors[1] ?? document.body);
  await user.paste(JSON.stringify(VEHICLES));
  const button = screen.getByRole("button", { name: "Download script" });
  await waitFor(() => {
    expect(button).toBeEnabled();
  });
  return { user, button };
};

const downloaded = async (click: { mock: { contexts: unknown[] } }) => {
  const [blob] = createObjectURL.mock.lastCall ?? [];
  const link = click.mock.contexts.at(-1) as HTMLAnchorElement | undefined;
  return { name: link?.download, text: blob ? await blob.text() : null };
};

const spyOnLinkClicks = () =>
  vi
    .spyOn(HTMLAnchorElement.prototype, "click")
    .mockImplementation(() => undefined);

beforeEach(() => {
  window.history.replaceState(null, "", "/");
  useBuilderStore.setState(useBuilderStore.getInitialState());
  fetchMock.mockReset();
  createObjectURL.mockClear();
  stubFetch(fetchMock);
  // jsdom has no object URLs.
  Object.assign(URL, { createObjectURL, revokeObjectURL: vi.fn() });
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("Download script", () => {
  it("posts the configuration and downloads the generated script", async () => {
    fetchMock.mockResolvedValue(
      new Response("print('routes')\n", {
        headers: {
          "Content-Disposition": 'attachment; filename="Morning_run.py"',
        },
      }),
    );
    const click = spyOnLinkClicks();
    const { user, button } = await setup();

    await user.click(button);

    expect(
      await screen.findByText("Downloaded Morning_run.py"),
    ).toBeInTheDocument();
    expect(await downloaded(click)).toEqual({
      name: "Morning_run.py",
      text: "print('routes')\n",
    });
    const [url, init] = fetchMock.mock.calls[0] ?? [];
    expect(url).toBe(`${API_BASE_URL}/model/generate`);
    expect(init?.method).toBe("POST");
    expect(JSON.parse(init?.body as string)).toMatchObject({
      name: "Morning run",
      locations: LOCATIONS,
      vehicles: VEHICLES,
    });
  });

  it("shows the backend's validation errors", async () => {
    const detail = {
      id: "op-4",
      errors: [
        {
          loc: ["body", "vehicles", 0, "capacity"],
          msg: "Input should be greater than or equal to 0",
        },
      ],
    };
    fetchMock.mockResolvedValue(
      new Response(JSON.stringify({ detail }), {
        status: 422,
        headers: { "X-Operation-ID": "op-4" },
      }),
    );
    const { user, button } = await setup();

    await user.click(button);

    expect(
      await screen.findByText(
        "vehicles.0.capacity: Input should be greater than or equal to 0",
      ),
    ).toBeInTheDocument();
    expect(screen.getByText("Script download failed")).toBeInTheDocument();
    expect(screen.getByText("op-4")).toBeInTheDocument();
    expect(createObjectURL).not.toHaveBeenCalled();
  });

  it("falls back to the status code when the error is not JSON", async () => {
    fetchMock.mockResolvedValue(new Response("Bad gateway", { status: 502 }));
    const { user, button } = await setup();

    await user.click(button);

    expect(
      await screen.findByText("Request failed with status 502"),
    ).toBeInTheDocument();
  });

  it("cancels the download on Reset", async () => {
    let respond: (response: Response) => void = () => undefined;
    fetchMock.mockReturnValue(
      new Promise((resolve) => {
        respond = resolve;
      }),
    );
    const click = spyOnLinkClicks();
    const { user, button } = await setup();
    await user.click(button);
    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalled();
    });

    await user.click(screen.getByRole("button", { name: "Reset" }));
    expect(fetchMock.mock.calls[0]?.[1]?.signal?.aborted).toBe(true);
    // The mock ignores the signal, like a response that had already arrived.
    const response = new Response("late");
    const read = vi.spyOn(response, "blob");
    respond(response);
    await waitFor(() => {
      expect(read).toHaveBeenCalled();
    });
    await read.mock.results[0]?.value;

    expect(click).not.toHaveBeenCalled();
    expect(useBuilderStore.getState().submission.status).toBe("idle");
  });

  it("reports an unreachable backend", async () => {
    fetchMock.mockRejectedValue(new TypeError("Failed to fetch"));
    const { user, button } = await setup();

    await user.click(button);

    expect(
      await screen.findByText("Could not reach the backend: Failed to fetch"),
    ).toBeInTheDocument();
  });
});

describe("Download JSON", () => {
  it("downloads the request preview without calling the backend", async () => {
    const click = spyOnLinkClicks();
    const { user } = await setup();

    await user.click(screen.getByRole("button", { name: "Download JSON" }));

    const file = await downloaded(click);
    expect(file.name).toBe("Morning_run.json");
    expect(JSON.parse(file.text ?? "")).toMatchObject({
      name: "Morning run",
      locations: LOCATIONS,
      vehicles: VEHICLES,
    });
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
