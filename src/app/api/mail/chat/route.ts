import { z } from "zod";
import { handle, json } from "@/lib/api";
import { dedupeDaakiyaChatTurn } from "@/lib/daakiya-chat-cache";
import {
  DaakiyaMailActionError,
  daakiyaChatPayload,
  handleDaakiyaChat,
  runDaakiyaLegacyFallback,
  shouldStreamDaakiyaAgent,
  startDaakiyaAgentTurn,
} from "@/lib/daakiya-reply";
import { encodeNdjsonLine, type DaakiyaNdjsonEvent } from "@/lib/daakiya-status";
import { llmFailureReply } from "@/lib/llm";
import { consumeRateLimit } from "@/lib/rate-limit";
import { requireUser } from "@/lib/session";

const bodySchema = z.object({
  text: z.string().trim().min(1).max(2000),
  previousReply: z.string().max(600).optional(),
  requestId: z.string().trim().min(8).max(80).optional(),
});

function wantsNdjson(request: Request) {
  const accept = request.headers.get("accept") ?? "";
  return accept.includes("application/x-ndjson");
}

function replyEvent(result: ReturnType<typeof daakiyaChatPayload>): DaakiyaNdjsonEvent {
  return { type: "reply", ...result };
}

export async function POST(request: Request) {
  return handle(async () => {
    const user = await requireUser();
    if (!user) return json({ error: "Sign in required." }, 401);
    await consumeRateLimit(String(user._id), "mail-chat", 20);
    const body = bodySchema.parse(await request.json());
    const userId = String(user._id);
    const previousReply = body.previousReply ?? "";
    const streamAgent = shouldStreamDaakiyaAgent(body.text, previousReply) && wantsNdjson(request);

    try {
      // Non-agent (flag off / FAQ / social) or JSON Accept: today's single JSON object.
      if (!streamAgent) {
        const result = body.requestId
          ? await dedupeDaakiyaChatTurn(userId, body.requestId, () =>
              handleDaakiyaChat(userId, body.text, previousReply),
            )
          : await handleDaakiyaChat(userId, body.text, previousReply);
        return json(daakiyaChatPayload(result));
      }

      const encoder = new TextEncoder();
      const stream = new ReadableStream<Uint8Array>({
        async start(controller) {
          let open = true;
          const write = (event: DaakiyaNdjsonEvent) => {
            if (!open) return;
            try {
              controller.enqueue(encoder.encode(encodeNdjsonLine(event)));
            } catch {
              open = false;
            }
          };
          try {
            const start = () =>
              startDaakiyaAgentTurn(
                userId,
                body.text,
                previousReply,
                (text) => write({ type: "status", text }),
                () => write({ type: "error" }),
              );
            // Turn keeps running even if this stream drops so requestId retry can reuse it.
            const result = body.requestId
              ? await dedupeDaakiyaChatTurn(userId, body.requestId, start)
              : await start();
            write(replyEvent(daakiyaChatPayload(result)));
          } catch (error) {
            write({ type: "error" });
            try {
              const fallback = await runDaakiyaLegacyFallback(userId, body.text, previousReply);
              write(replyEvent(daakiyaChatPayload(fallback)));
            } catch (fallbackError) {
              if (fallbackError instanceof DaakiyaMailActionError) {
                write({ type: "reply", reply: "Ask me to check mail once Gmail is connected." });
              } else {
                write({ type: "reply", reply: llmFailureReply(fallbackError) });
              }
            }
            console.error(error);
          } finally {
            open = false;
            try {
              controller.close();
            } catch {
              /* already closed */
            }
          }
        },
      });

      return new Response(stream, {
        headers: {
          "Content-Type": "application/x-ndjson; charset=utf-8",
          "Cache-Control": "no-store",
        },
      });
    } catch (error) {
      if (error instanceof DaakiyaMailActionError) {
        return json({ error: "Ask me to check mail once Gmail is connected." }, 400);
      }
      throw error;
    }
  });
}
