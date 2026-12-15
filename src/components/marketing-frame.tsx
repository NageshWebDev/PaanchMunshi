import { auth } from "@/auth";
import { SiteFooter } from "@/components/site-footer";
import { SiteHeader, type SiteAccount } from "@/components/site-header";

export async function MarketingFrame({ children }: { children: React.ReactNode }) {
  const session = await auth();
  const user = session?.user;
  const account: SiteAccount | null = user
    ? { name: user.name ?? "", email: user.email ?? "", image: user.image ?? "" }
    : null;
  return (
    <div className="flex min-h-screen flex-col">
      <SiteHeader account={account} />
      <main className="min-w-0 flex-1">{children}</main>
      <SiteFooter />
    </div>
  );
}
