import { Suspense } from "react";
import { redirect } from "next/navigation";
import { SettingsForm } from "@/components/settings-form";
import { DeskShell } from "@/components/desk-shell";
import { getMe } from "@/lib/me";

export const dynamic = "force-dynamic";

export default async function SettingsPage() {
  const me = await getMe();
  if (!me) redirect("/signin");

  return (
    <Suspense fallback={null}>
      <DeskShell me={me}>
        <SettingsForm />
      </DeskShell>
    </Suspense>
  );
}
