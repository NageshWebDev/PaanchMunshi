import { ApiError } from "@/lib/browser";
import { consumeNdjsonChunks, type DaakiyaNdjsonEvent } from "@/lib/daakiya-status";

export type DaakiyaChatClientReply = {
  reply: string;
  mail_results?: unknown;
  mail_detail?: unknown;
  draft?: unknown;
  drafts?: unknown;
  credits?: number;
};

function asReply(event: DaakiyaNdjsonEvent | DaakiyaChatClientReply): DaakiyaChatClientReply | null {
  if (!event || typeof event !== "object") return null;
  if ("type" in event && event.type === "reply") {
    return {
      reply: event.reply,
      ...(event.mail_results ? { mail_results: event.mail_results } : {}),
      ...(event.mail_detail ? { mail_detail: event.mail_detail } : {}),
      ...(event.draft ? { draft: event.draft } : {}),
      ...(event.drafts ? { drafts: event.drafts } : {}),
      ...(event.credits != null ? { credits: event.credits } : {}),
    };
  }
  if ("reply" in event && typeof event.reply === "string") {
    return event as DaakiyaChatClientReply;
  }
  return null;
}

/** Read an NDJSON body across chunk boundaries; returns null if no reply line arrived. */
export async function readDaakiyaNdjsonStream(
  body: ReadableStream<Uint8Array>,
  onStatus?: (text: string) => void,
): Promise<DaakiyaChatClientReply | null> {
  const reader = body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  let reply: DaakiyaChatClientReply | null = null;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      const { events, rest } = consumeNdjsonChunks(buffer, decoder.decode(value, { stream: true }));
      buffer = rest;
      for (const event of events) {
        if (event.type === "status") onStatus?.(event.text);
        else if (event.type === "reply") reply = asReply(event);
      }
    }
    if (buffer.trim()) {
      const { events } = consumeNdjsonChunks(buffer, "\n");
      for (const event of events) {
        if (event.type === "status") onStatus?.(event.text);
        else if (event.type === "reply") reply = asReply(event);
      }
    }
  } finally {
    reader.releaseLock();
  }
  return reply;
}

async function postJsonChat(
  payload: { text: string; previousReply?: string; requestId: string },
  timeoutMs: number,
): Promise<DaakiyaChatClientReply> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetch("/api/mail/chat", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Accept: "application/json",
      },
      body: JSON.stringify(payload),
      signal: controller.signal,
    });
    const data = (await response.json().catch(() => ({}))) as DaakiyaChatClientReply & {
      error?: string;
      upgrade?: boolean;
    };
    if (!response.ok) throw new ApiError(data.error || "Request failed.", Boolean(data.upgrade));
    if (typeof data.reply !== "string") throw new ApiError("Request failed.");
    return data;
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

/**
 * Agent path prefers NDJSON status + reply. On a dropped stream (no reply),
 * retries once as JSON with the same requestId so the server dedupes.
 */
export async function fetchDaakiyaChat(
  input: { text: string; previousReply?: string; requestId?: string },
  opts?: { onStatus?: (text: string) => void; timeoutMs?: number },
): Promise<DaakiyaChatClientReply> {
  const requestId = input.requestId ?? crypto.randomUUID();
  const timeoutMs = opts?.timeoutMs ?? 45_000;
  const payload = {
    text: input.text,
    previousReply: input.previousReply,
    requestId,
  };

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetch("/api/mail/chat", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Accept: "application/x-ndjson, application/json",
      },
      body: JSON.stringify(payload),
      signal: controller.signal,
    });

    if (!response.ok) {
      const data = (await response.json().catch(() => ({}))) as { error?: string; upgrade?: boolean };
      throw new ApiError(data.error || "Request failed.", Boolean(data.upgrade));
    }

    const contentType = response.headers.get("content-type") ?? "";
    if (contentType.includes("application/x-ndjson") && response.body) {
      const streamed = await readDaakiyaNdjsonStream(response.body, opts?.onStatus);
      if (streamed) return streamed;
      // Stream dropped before a reply — retry once as plain JSON (same requestId).
      return postJsonChat(payload, timeoutMs);
    }

    const data = (await response.json()) as DaakiyaChatClientReply;
    if (typeof data.reply !== "string") throw new ApiError("Request failed.");
    return data;
  } catch (error) {
    if (error instanceof ApiError) throw error;
    if (error instanceof DOMException && error.name === "AbortError") {
      throw new ApiError("That took too long. Try again.");
    }
    // Network / partial failure after NDJSON started: one JSON retry.
    try {
      return await postJsonChat(payload, timeoutMs);
    } catch {
      throw error instanceof Error ? error : new ApiError("Request failed.");
    }
  } finally {
    clearTimeout(timer);
  }
}
