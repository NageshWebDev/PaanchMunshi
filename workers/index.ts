import { Worker } from "bullmq";
import { createWorkerConnection } from "../src/lib/queue";
import { connectDB } from "../src/lib/db";
import { releaseExpiredLeases } from "../src/lib/apply-batch";
import { runMailCheck } from "../src/lib/mail-check";
import { runFollowUps, runWeeklySummary } from "../src/lib/tracker";

const connection = createWorkerConnection();

const worker = new Worker(
  "jobpilot",
  async (job) => {
    await connectDB();
    const userId = String(job.data.userId ?? "");
    if (!userId) throw new Error("Job is missing userId");
    if (job.name === "mail-check") return runMailCheck(userId);
    if (job.name === "apply-batch") return releaseExpiredLeases(userId);
    if (job.name === "weekly-summary") return runWeeklySummary(userId);
    if (job.name === "follow-up") return runFollowUps(userId);
    throw new Error(`Unknown job ${job.name}`);
  },
  { connection, concurrency: 4 },
);

worker.on("failed", (job, error) => {
  console.error(`[worker] ${job?.name ?? "job"} failed`, error);
});

console.log("[worker] PaanchMunshi queues are listening");

async function shutdown() {
  await worker.close();
  process.exit(0);
}

process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);
