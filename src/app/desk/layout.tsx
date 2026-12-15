import { redirect } from "next/navigation";
import { DeskShell } from "@/components/desk-shell";
import { getMe } from "@/lib/me";

export const dynamic = "force-dynamic";

export default async function DeskLayout({ children }: { children: React.ReactNode }) {
  const me = await getMe();
  if (!me) redirect("/signin");
  return <DeskShell me={me}>{children}</DeskShell>;
}
