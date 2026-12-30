import { vi } from "vitest";

const accept = () => Promise.resolve(new Response(null, { status: 204 }));

/** Stubs fetch for tests; the builder's background checks go to `check`. */
export const stubFetch = (
  request: typeof fetch,
  check: () => Promise<Response> = accept,
) => {
  vi.stubGlobal("fetch", (url: string, init?: RequestInit) =>
    url.endsWith("/model/validate") ? check() : request(url, init),
  );
};
