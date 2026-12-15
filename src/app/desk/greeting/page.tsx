import { redirect } from "next/navigation";
import { Greeting } from "@/components/greeting";
import { getMe } from "@/lib/me";

export const dynamic = "force-dynamic";

export default async function GreetingPage() {
  const me = await getMe();
  if (!me) redirect("/signin");
  return <Greeting />;
}
