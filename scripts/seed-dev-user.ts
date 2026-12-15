import { isDevLoginEnabled } from "../src/lib/dev-login";
import { syncDevUser } from "../src/lib/users";

async function main() {
  if (!isDevLoginEnabled()) {
    console.error("Set ENABLE_DEV_LOGIN=true, DEV_LOGIN_EMAIL, and DEV_LOGIN_SECRET, then run this again.");
    process.exit(1);
  }
  const email = process.env.DEV_LOGIN_EMAIL?.trim().toLowerCase() ?? "";
  if (!email || !process.env.DEV_LOGIN_SECRET) {
    console.error("DEV_LOGIN_EMAIL and DEV_LOGIN_SECRET are required.");
    process.exit(1);
  }
  const userId = await syncDevUser(email);
  if (!userId) {
    console.error("Could not create the QA user.");
    process.exit(1);
  }
  console.log(`QA user ready (${email}). Profile is empty. Tracker has no applications.`);
  process.exit(0);
}

main().catch((error: unknown) => {
  const message = error instanceof Error ? error.message : "Seed failed.";
  console.error(message);
  process.exit(1);
});
