import { Panchayat } from "@/components/panchayat";
import { PageHeader } from "@/components/desk-shell";
import { loadPanchayat } from "@/lib/panchayat-feed";
import { requireUser } from "@/lib/session";

export default async function RoznamchaPage() {
  const user = await requireUser();
  if (!user) return null;
  const items = await loadPanchayat(user._id);
  return (
    <div className="flex flex-col gap-6">
      <PageHeader title="Activity log" description="Everything your munshi has finished, in one place." />
      <Panchayat items={items} />
    </div>
  );
}
