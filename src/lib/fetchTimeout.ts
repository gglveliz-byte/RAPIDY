export const DEFAULT_FETCH_TIMEOUT_MS = 20_000;

export class FetchTimeoutError extends Error {
  constructor() {
    super("La solicitud tardó demasiado. Revisa tu conexión e inténtalo de nuevo.");
    this.name = "TimeoutError";
  }
}

async function runWithTimeout<T>(
  init: RequestInit,
  timeoutMs: number,
  run: (signal: AbortSignal) => Promise<T>,
): Promise<T> {
  const controller = new AbortController();
  const externalSignal = init.signal ?? undefined;
  let timedOut = false;

  const onExternalAbort = () => controller.abort(externalSignal?.reason);
  if (externalSignal?.aborted) {
    controller.abort(externalSignal.reason);
  } else {
    externalSignal?.addEventListener("abort", onExternalAbort, { once: true });
  }

  const timer = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, timeoutMs);

  try {
    return await run(controller.signal);
  } catch (error) {
    if (timedOut) throw new FetchTimeoutError();
    throw error;
  } finally {
    clearTimeout(timer);
    externalSignal?.removeEventListener("abort", onExternalAbort);
  }
}

export function fetchWithTimeout(
  input: RequestInfo | URL,
  init: RequestInit = {},
  timeoutMs = DEFAULT_FETCH_TIMEOUT_MS,
): Promise<Response> {
  return runWithTimeout(init, timeoutMs, (signal) =>
    fetch(input, { ...init, signal }),
  );
}

export interface FetchTextResult {
  response: Response;
  text: string;
}

export function fetchTextWithTimeout(
  input: RequestInfo | URL,
  init: RequestInit = {},
  timeoutMs = DEFAULT_FETCH_TIMEOUT_MS,
): Promise<FetchTextResult> {
  return runWithTimeout(init, timeoutMs, async (signal) => {
    const response = await fetch(input, { ...init, signal });
    const text = await response.text();
    return { response, text };
  });
}

export function fetchBufferedResponseWithTimeout(
  input: RequestInfo | URL,
  init: RequestInit = {},
  timeoutMs = DEFAULT_FETCH_TIMEOUT_MS,
): Promise<Response> {
  return runWithTimeout(init, timeoutMs, async (signal) => {
    const response = await fetch(input, { ...init, signal });
    const body = await response.arrayBuffer();
    const headers = new Headers(response.headers);
    headers.delete("content-encoding");
    headers.delete("content-length");
    const responseInit: ResponseInit = {
      status: response.status,
      statusText: response.statusText,
      headers,
    };
    if (response.status === 204 || response.status === 205 || response.status === 304) {
      return new Response(null, responseInit);
    }
    return new Response(body, responseInit);
  });
}
