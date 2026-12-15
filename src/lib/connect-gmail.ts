"use server";

import { signIn } from "@/auth";

export async function connectGmail() {
  await signIn("google", { redirectTo: "/desk/greeting" });
}