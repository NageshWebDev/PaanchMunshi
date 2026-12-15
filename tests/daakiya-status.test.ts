import assert from "node:assert/strict";
import test from "node:test";
import {
  consumeNdjsonChunks,
  createStatusEmitter,
  DAAKIYA_STATUS_READING,
  DAAKIYA_STATUS_WORKING,
  encodeNdjsonLine,
  sanitizeStatusCompany,
  statusFor,
} from "../src/lib/daakiya-status";
import { shouldStreamDaakiyaAgent } from "../src/lib/daakiya-reply";
import { clearDaakiyaChatCache, dedupeDaakiyaChatTurn } from "../src/lib/daakiya-chat-cache";
import { readDaakiyaNdjsonStream } from "../src/lib/daakiya-chat-client";

const PREV_FLAG = process.env.DAAKIYA_AGENT;

function withFlag(value: string | undefined, fn: () => void) {
  if (value === undefined) delete process.env.DAAKIYA_AGENT;
  else process.env.DAAKIYA_AGENT = value;
  try {
    fn();
  } finally {
    if (PREV_FLAG === undefined) delete process.env.DAAKIYA_AGENT;
    else process.env.DAAKIYA_AGENT = PREV_FLAG;
  }
}

test("statusFor returns the right line for each tool and args", () => {
  assert.equal(statusFor(), DAAKIYA_STATUS_READING);
  assert.equal(statusFor(null), DAAKIYA_STATUS_READING);
  assert.equal(statusFor("search_job_mail"), "Checking your job mail…");
  assert.equal(statusFor("search_job_mail", { company: "Razorpay" }), "Checking mail from Razorpay…");
  assert.equal(statusFor("search_job_mail", { days: 14 }), "Checking the last 14 days…");
  assert.equal(statusFor("search_job_mail", { company: "Acme", days: 7 }), "Checking mail from Acme…");
  assert.equal(statusFor("get_mail"), "Opening that mail…");
  assert.equal(statusFor("list_drafts"), "Pulling up your drafts…");
  assert.equal(statusFor("propose_draft"), "Writing a draft…");
  assert.equal(statusFor("send_mail"), DAAKIYA_STATUS_WORKING);
  assert.equal(sanitizeStatusCompany("  Razorpay Labs <script>  "), "Razorpay Labs script");
  assert.equal(sanitizeStatusCompany("x".repeat(80)).length, 40);
  assert.doesNotMatch(statusFor("search_job_mail", { company: "Naukri" }), /credit|token/i);
});

test("status emitter skips the same text twice in a row", () => {
  const seen: string[] = [];
  const emit = createStatusEmitter((text) => seen.push(text));
  emit("Reading your message…");
  emit("Reading your message…");
  emit("Checking your job mail…");
  emit("Checking your job mail…");
  emit("Opening that mail…");
  assert.deepEqual(seen, ["Reading your message…", "Checking your job mail…", "Opening that mail…"]);
});

test("NDJSON helper encodes status then exactly one reply shape", () => {
  const lines = [
    encodeNdjsonLine({ type: "status", text: "Reading your message…" }),
    encodeNdjsonLine({ type: "status", text: "Checking your job mail…" }),
    encodeNdjsonLine({ type: "error" }),
    encodeNdjsonLine({ type: "reply", reply: "Fallback summary." }),
  ];
  assert.equal(lines.every((line) => line.endsWith("\n")), true);
  const joined = lines.join("");
  const { events, rest } = consumeNdjsonChunks("", joined);
  assert.equal(rest, "");
  assert.equal(events.filter((event) => event.type === "status").length, 2);
  assert.equal(events.filter((event) => event.type === "error").length, 1);
  assert.equal(events.filter((event) => event.type === "reply").length, 1);
  const reply = events.find((event) => event.type === "reply");
  assert.ok(reply && reply.type === "reply");
  assert.equal(reply.reply, "Fallback summary.");
});

test("flag off and stock FAQ/social do not stream", () => {
  withFlag(undefined, () => {
    assert.equal(shouldStreamDaakiyaAgent("any new mail?"), false);
    assert.equal(shouldStreamDaakiyaAgent("hi"), false);
  });
  withFlag("1", () => {
    assert.equal(shouldStreamDaakiyaAgent("hi"), false);
    assert.equal(shouldStreamDaakiyaAgent("thanks"), false);
    assert.equal(shouldStreamDaakiyaAgent("will you send without me?"), false);
    assert.equal(shouldStreamDaakiyaAgent("what can you do for me?"), false);
    assert.equal(shouldStreamDaakiyaAgent("any new mail?"), true);
  });
});

test("client parses a line split across two chunks", async () => {
  const statuses: string[] = [];
  const part1 = '{"type":"status","text":"Checking your job';
  const part2 = ' mail…"}\n{"type":"reply","reply":"3 emails."}\n';
  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      const encoder = new TextEncoder();
      controller.enqueue(encoder.encode(part1));
      controller.enqueue(encoder.encode(part2));
      controller.close();
    },
  });
  const reply = await readDaakiyaNdjsonStream(stream, (text) => statuses.push(text));
  assert.deepEqual(statuses, ["Checking your job mail…"]);
  assert.equal(reply?.reply, "3 emails.");
});

test("dropped stream (no reply line) is detected as null so the client can retry", async () => {
  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      const encoder = new TextEncoder();
      controller.enqueue(encoder.encode('{"type":"status","text":"Reading your message…"}\n'));
      controller.close();
    },
  });
  const reply = await readDaakiyaNdjsonStream(stream);
  assert.equal(reply, null);
});

test("requestId dedupe returns the same turn without a second start", async () => {
  clearDaakiyaChatCache();
  let starts = 0;
  const first = dedupeDaakiyaChatTurn("user-1", "req-abc-12345", async () => {
    starts += 1;
    return { reply: "saved once" };
  });
  const second = dedupeDaakiyaChatTurn("user-1", "req-abc-12345", async () => {
    starts += 1;
    return { reply: "should not run" };
  });
  const [a, b] = await Promise.all([first, second]);
  assert.equal(starts, 1);
  assert.equal(a.reply, "saved once");
  assert.equal(b.reply, "saved once");
  clearDaakiyaChatCache();
});
