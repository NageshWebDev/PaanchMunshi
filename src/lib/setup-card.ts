"use server";

import { connectDB } from "@/lib/db";
import { User } from "@/lib/models";
import { requireUser } from "@/lib/session";

export async function setSetupExpanded(open: boolean) {
  const user = await requireUser();
  if (!user) return;
  await connectDB();
  await User.updateOne({ _id: user._id }, { $set: { setupExpanded: open } });
}
