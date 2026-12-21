interface RequestConfig extends Omit<RequestInit, "body"> {
  baseUrl?: string;
  params?: Record<string, string | number>;
  timeout?: number;
  body?: unknown;
}

function joinUrl(baseUrl: string, endpoint: string): string {
  const base = baseUrl.replace(/\/+$/, "");
  const path = endpoint.startsWith("/") ? endpoint : `/${endpoint}`;
  return `${base}${path}`;
}

function parseJson(text: string): unknown {
  if (!text.trim()) return undefined;
  try {
    return JSON.parse(text);
  } catch {
    throw new Error("Invalid JSON response");
  }
}

function readErrorMessage(text: string, status: number): string {
  if (text.trim()) {
    try {
      const data: unknown = JSON.parse(text);
      if (data && typeof data === "object" && "message" in data) {
        const message = (data as { message?: unknown }).message;
        if (typeof message === "string" && message.trim()) return message;
      }
    } catch {
      // Non-JSON error responses fall back to the HTTP status message.
    }
  }
  return `HTTP Error: ${status}`;
}

export class HttpClient {
  private baseUrl: string;
  private defaultHeaders: Record<string, string>;

  constructor(baseURL: string, opts?: { headers?: Record<string, string> }) {
    this.baseUrl = baseURL;
    this.defaultHeaders = {
      "Content-Type": "application/json",
      ...opts?.headers,
    };
  }

  async request<T>(endpoint: string, config: RequestConfig = {}): Promise<T> {
    const {
      method = "GET",
      params,
      body,
      headers,
      timeout = 30000,
      baseUrl,
      signal: externalSignal,
      ...rest
    } = config;

    const url = new URL(joinUrl(baseUrl ?? this.baseUrl, endpoint));
    if (params) {
      Object.entries(params).forEach(([key, value]) =>
        url.searchParams.append(key, String(value)),
      );
    }

    const mergedHeaders = new Headers(this.defaultHeaders);
    if (headers) {
      new Headers(headers).forEach((value, key) => mergedHeaders.set(key, value));
    }
    const serializedBody =
      body !== undefined && body !== null ? JSON.stringify(body) : undefined;

    const controller = new AbortController();
    let timedOut = false;
    const onExternalAbort = () => controller.abort();
    if (externalSignal) {
      if (externalSignal.aborted) controller.abort();
      else externalSignal.addEventListener("abort", onExternalAbort, { once: true });
    }
    const timeoutId = setTimeout(() => {
      timedOut = true;
      controller.abort();
    }, timeout);

    try {
      const response = await fetch(url.toString(), {
        ...rest,
        method,
        headers: mergedHeaders,
        body: serializedBody,
        signal: controller.signal,
      });
      const text = await response.text();
      if (!response.ok) {
        throw new Error(readErrorMessage(text, response.status));
      }
      return parseJson(text) as T;
    } catch (error: unknown) {
      if (timedOut) {
        throw new Error("Request timeout");
      }
      throw error;
    } finally {
      clearTimeout(timeoutId);
      externalSignal?.removeEventListener("abort", onExternalAbort);
    }
  }

  get<T>(
    url: string,
    params?: RequestConfig["params"],
    config?: RequestConfig,
  ) {
    return this.request<T>(url, { ...config, method: "GET", params });
  }

  post<T>(url: string, body?: unknown, config?: RequestConfig) {
    return this.request<T>(url, { ...config, method: "POST", body });
  }
}
