// Small fetch wrapper: JSON in/out, hard timeout, readable errors.

export class HttpError extends Error {
  constructor(
    message: string,
    public status?: number,
  ) {
    super(message);
  }
}

/** Identifies the app to public APIs that ask automated clients to say who they are. */
export const USER_AGENT = "KnowYourLandlord/0.1 (+https://github.com/panther-0707/Know-Your-Landlord)";

export async function fetchJson<T>(
  url: string,
  init: RequestInit & { timeoutMs?: number } = {},
): Promise<T> {
  return request(url, init, (res) => res.json() as Promise<T>);
}

/** Same as fetchJson, for feeds that are not JSON (RSS, XML). */
export async function fetchText(url: string, init: RequestInit & { timeoutMs?: number } = {}): Promise<string> {
  return request(url, init, (res) => res.text());
}

async function request<T>(
  url: string,
  init: RequestInit & { timeoutMs?: number },
  read: (res: Response) => Promise<T>,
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
    return await read(res);
  } catch (err) {
    if (err instanceof Error && err.name === "AbortError") {
      throw new HttpError(`Timed out after ${Math.round(timeoutMs / 1000)}s (${new URL(url).host})`);
    }
    throw err;
  } finally {
    clearTimeout(timer);
  }
}
