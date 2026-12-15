export class ApiError extends Error {
  constructor(
    message: string,
    readonly upgrade = false,
  ) {
    super(message);
    this.name = "ApiError";
  }
}

export async function apiSend<T>(url: string, init?: RequestInit & { timeoutMs?: number }): Promise<T> {
  const request = { ...(init ?? {}) };
  const timeoutMs = request.timeoutMs ?? 20_000;
  delete request.timeoutMs;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetch(url, { ...request, signal: controller.signal });
    const data = (await response.json().catch(() => ({}))) as { error?: string; upgrade?: boolean };
    if (!response.ok) {
      throw new ApiError(data.error || "Request failed.", Boolean(data.upgrade));
    }
    return data as T;
  } catch (error) {
    if (error instanceof ApiError) throw error;
    if (error instanceof DOMException && error.name === "AbortError") {
      throw new ApiError("That took too long. Try again.");
    }
    throw error;
  } finally {
    clearTimeout(timer);
  }
}

export function apiGet<T>(url: string, options?: { timeoutMs?: number }) {
  return apiSend<T>(url, options);
}

export function apiPost<T>(url: string, body?: unknown, options?: { timeoutMs?: number }) {
  return apiSend<T>(url, {
    method: "POST",
    headers: body === undefined ? undefined : { "Content-Type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
    timeoutMs: options?.timeoutMs,
  });
}

export function apiPut<T>(url: string, body?: unknown) {
  return apiSend<T>(url, {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
}

export function apiDelete<T>(url: string) {
  return apiSend<T>(url, { method: "DELETE" });
}

export function apiPatch<T>(url: string, body?: unknown) {
  return apiSend<T>(url, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
}
