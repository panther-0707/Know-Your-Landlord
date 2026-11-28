// Small fetch wrapper: JSON in/out, hard timeout, readable errors.

export class HttpError extends Error {
  constructor(
    message: string,
    public status?: number,
  ) {
    super(message);
  }
}

export async function fetchJson<T>(
  url: string,
  init: RequestInit & { timeoutMs?: number } = {},
): Promise<T> {
  const { timeoutMs = 15000, ...rest } = init;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, { ...rest, signal: controller.signal, cache: "no-store" });
    if (!res.ok) {
      const body = await res.text().catch(() => "");
      throw new HttpError(`${res.status} from ${new URL(url).host}: ${body.slice(0, 200)}`, res.status);
    }
    return (await res.json()) as T;
  } catch (err) {
    if (err instanceof Error && err.name === "AbortError") {
      throw new HttpError(`Timed out after ${Math.round(timeoutMs / 1000)}s (${new URL(url).host})`);
    }
    throw err;
  } finally {
    clearTimeout(timer);
  }
}
