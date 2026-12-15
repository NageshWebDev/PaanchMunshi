/**
 * Optional live classifier eval against Face 1 fixtures.
 * Usage: npx tsx --env-file=.env scripts/eval-mail-classifier.ts
 * Needs Mongo + a real user (EVAL_USER_ID or DEV_LOGIN_EMAIL).
 * Prints precision for "other" and recall for interview/rejection.
 * Exit 1 if any interview-expected fixture is classified as other.
 */
import { connectDB } from "../src/lib/db";
import { runStructured } from "../src/lib/llm";
import { User } from "../src/lib/models";
import type { EmailLabel } from "../src/lib/plans";
import { PROMPTS } from "../src/lib/prompts";
import { emailClassSchema, type EmailClassification } from "../src/lib/schemas";
import { MAIL_CLASSIFIER_FIXTURES } from "../tests/fixtures/mail-classifier-fixtures";

async function resolveEvalUserId() {
  if (process.env.EVAL_USER_ID?.trim()) return process.env.EVAL_USER_ID.trim();
  const email = process.env.DEV_LOGIN_EMAIL?.trim().toLowerCase();
  if (email) {
    const byEmail = await User.findOne({ email }).select("_id credits");
    if (byEmail) return String(byEmail._id);
  }
  const any = await User.findOne().sort({ updatedAt: -1 }).select("_id");
  if (!any) throw new Error("No user found. Set EVAL_USER_ID or seed a dev user.");
  return String(any._id);
}

async function classifyFixture(userId: string, from: string, subject: string, body: string) {
  return runStructured({
    userId,
    task: "email_classify",
    schema: emailClassSchema,
    system: PROMPTS.classify,
    prompt: `From: ${from}\nSubject: ${subject}\n\n${body.slice(0, 6000)}`,
    maxOutputTokens: 700,
  });
}

function metrics(rows: Array<{ expected: EmailLabel; predicted: EmailLabel }>) {
  const otherPredicted = rows.filter((r) => r.predicted === "other");
  const otherTp = rows.filter((r) => r.expected === "other" && r.predicted === "other").length;
  const otherPrecision = otherPredicted.length ? otherTp / otherPredicted.length : 0;

  const interviewExpected = rows.filter((r) => r.expected === "interview");
  const interviewHit = interviewExpected.filter((r) => r.predicted === "interview").length;
  const interviewRecall = interviewExpected.length ? interviewHit / interviewExpected.length : 0;

  const rejectionExpected = rows.filter((r) => r.expected === "rejection");
  const rejectionHit = rejectionExpected.filter((r) => r.predicted === "rejection").length;
  const rejectionRecall = rejectionExpected.length ? rejectionHit / rejectionExpected.length : 0;

  return {
    otherPrecision,
    interviewRecall,
    rejectionRecall,
    n: rows.length,
  };
}

async function main() {
  await connectDB();
  const userId = await resolveEvalUserId();
  console.log(`eval user ${userId}`);

  const rows: Array<{
    id: string;
    expected: EmailLabel;
    predicted: EmailLabel;
    confidence: number;
  }> = [];

  for (const fixture of MAIL_CLASSIFIER_FIXTURES) {
    let predicted: EmailClassification;
    try {
      predicted = await classifyFixture(userId, fixture.from, fixture.subject, fixture.body);
    } catch (error) {
      console.error("classify failed", fixture.id, error);
      process.exitCode = 1;
      return;
    }
    rows.push({
      id: fixture.id,
      expected: fixture.expectedLabel,
      predicted: predicted.label,
      confidence: predicted.confidence,
    });
    console.log(
      `${fixture.id}\texpected=${fixture.expectedLabel}\tpredicted=${predicted.label}\tconf=${predicted.confidence.toFixed(2)}`,
    );
  }

  const scored = metrics(rows.map((r) => ({ expected: r.expected, predicted: r.predicted })));
  const interviewToOther = rows.filter((r) => r.expected === "interview" && r.predicted === "other");

  console.log("\n--- Face 1 classifier eval ---");
  console.log(`fixtures: ${scored.n}`);
  console.log(`other precision: ${(scored.otherPrecision * 100).toFixed(1)}%`);
  console.log(`interview recall: ${(scored.interviewRecall * 100).toFixed(1)}%`);
  console.log(`rejection recall: ${(scored.rejectionRecall * 100).toFixed(1)}%`);

  if (interviewToOther.length) {
    console.error("FAIL: interview invite landed in other:", interviewToOther.map((b) => b.id).join(", "));
    process.exitCode = 1;
    return;
  }

  console.log("OK: no interview → other");
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
