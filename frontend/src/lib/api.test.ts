import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { ApiError, createInvoice, getHealth } from "./api";

/** The shape `request()` actually reads: status, headers and a JSON body. */
function jsonResponse(status: number, body: unknown): Response {
  return {
    ok: status >= 200 && status < 300,
    status,
    statusText: "",
    headers: {
      get: (name: string) =>
        name.toLowerCase() === "content-type"
          ? "application/json; charset=utf-8"
          : null,
    },
    json: async () => body,
  } as unknown as Response;
}

/** What Render's edge sends when the instance is asleep or restarting. */
function edgeFailure(status = 502): Response {
  return {
    ok: false,
    status,
    statusText: "Bad Gateway",
    headers: {
      get: (name: string) =>
        name.toLowerCase() === "content-type" ? "text/html" : null,
    },
    json: async () => {
      throw new SyntaxError("Unexpected token '<'");
    },
  } as unknown as Response;
}

function file(): File {
  return new File(["%PDF-1.4"], "invoice.pdf", { type: "application/pdf" });
}

beforeEach(() => {
  vi.useFakeTimers();
  window.localStorage.clear();
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("send", () => {
  it("retries a GET while the sleeping API wakes up", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(edgeFailure())
      .mockResolvedValueOnce(jsonResponse(200, { status: "ok" }));
    vi.stubGlobal("fetch", fetchMock);

    const promise = getHealth();
    await vi.advanceTimersByTimeAsync(60_000);

    await expect(promise).resolves.toEqual({ status: "ok" });
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("gives up after the retries and says the API is waking up", async () => {
    const fetchMock = vi.fn().mockResolvedValue(edgeFailure());
    vi.stubGlobal("fetch", fetchMock);

    const promise = getHealth();
    const settled = expect(promise).rejects.toThrow(/wake up/);
    await vi.advanceTimersByTimeAsync(180_000);

    await settled;
    await expect(promise).rejects.toBeInstanceOf(ApiError);
    // Initial attempt plus one per configured delay.
    expect(fetchMock).toHaveBeenCalledTimes(9);
  });

  it("never retries an upload: a repeated POST could duplicate an invoice", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(jsonResponse(200, { status: "ok" }))
      .mockResolvedValue(edgeFailure());
    vi.stubGlobal("fetch", fetchMock);

    await expect(createInvoice(file())).rejects.toMatchObject({
      status: 502,
    });
    // One health check, then exactly one upload attempt.
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("keeps the app's own 502 detail instead of calling it a wake-up", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(jsonResponse(200, { status: "ok" }))
      .mockResolvedValue(jsonResponse(502, { detail: "Gemini timed out." }));
    vi.stubGlobal("fetch", fetchMock);

    await expect(createInvoice(file())).rejects.toMatchObject({
      message: "Gemini timed out.",
      status: 502,
    });
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("wakes the API before it sends a file", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(edgeFailure())
      .mockResolvedValueOnce(jsonResponse(200, { status: "ok" }))
      .mockResolvedValueOnce(
        jsonResponse(201, { id: 7, status: "extracted" }),
      );
    vi.stubGlobal("fetch", fetchMock);

    const promise = createInvoice(file());
    await vi.advanceTimersByTimeAsync(10_000);

    await expect(promise).resolves.toMatchObject({ id: 7 });
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });
});
