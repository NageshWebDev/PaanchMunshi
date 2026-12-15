import assert from "node:assert/strict";
import test from "node:test";
import { ZodError } from "zod";

process.env.MODEL_EMAIL = "test/email";
process.env.MODEL_EMAIL_FALLBACK = "test/email-fallback";
process.env.MODEL_PARSE = "test/parse";
process.env.MODEL_PARSE_FALLBACK = "test/parse-fallback";
process.env.MODEL_RESUME = "test/resume";
process.env.MODEL_RESUME_FALLBACK = "test/resume-fallback";

test("resume parsing does not use the email model override", async () => {
  const { routeFor } = await import("../src/lib/llm");
  assert.equal(routeFor("email_classify").primary, "test/email");
  assert.equal(routeFor("resume_parse").primary, "test/parse");
  assert.equal(routeFor("resume_parse").fallback, "test/parse-fallback");
  assert.equal(routeFor("resume_tailor").primary, "test/resume");
});

test("schema failures do not fall through to a second model", async () => {
  const { isSchemaFailure } = await import("../src/lib/llm");
  assert.equal(isSchemaFailure(new ZodError([])), true);
  assert.equal(isSchemaFailure(new Error("The model returned no structured output.")), true);
  assert.equal(isSchemaFailure(new Error("gateway timeout")), false);
});
