"use server";

import { redirect } from "next/navigation";
import { connectDB } from "@/lib/db";
import { User } from "@/lib/models";
import { requireUser } from "@/lib/session";

export async function openDaakiya() {
  const user = await requireUser();
  if (!user) redirect("/signin");
  await connectDB();
  await User.updateOne({ _id: user._id }, { $set: { greetingSeen: true, lastBot: "mail" } });
  redirect("/desk?bot=mail");
}
