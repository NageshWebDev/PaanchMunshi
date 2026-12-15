import { ZodError } from "zod";
import { CreditsExhaustedError, SpendCapError } from "@/lib/credits";
import { RateLimitError } from "@/lib/rate-limit";

export function json(data: unknown, status = 200) {
  return Response.json(data, { status });
}

export async function handle(action: () => Promise<Response>) {
  try {
    return await action();
  } catch (error) {
    if (error instanceof CreditsExhaustedError) {
      return json({ error: error.message, upgrade: true }, 402);
    }
    if (error instanceof ZodError) {
      return json({ error: "Check the form and try again." }, 400);
    }
    if (error instanceof SpendCapError || error instanceof RateLimitError) {
      return json({ error: error.message }, 429);
    }
    console.error(error);
    const message = error instanceof Error ? error.message : "";
    const status = /not found/i.test(message) ? 404 : 500;
    return json({ error: status === 404 ? "Not found." : "Something went wrong." }, status);
  }
}
