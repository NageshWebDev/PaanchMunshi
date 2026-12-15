import type { Metadata } from "next";
import { MarketingFrame } from "@/components/marketing-frame";
import { APP_NAME } from "@/lib/brand";

export const metadata: Metadata = {
  title: "Refund policy",
  description: `Refund policy placeholder for ${APP_NAME}.`,
};

export default function RefundPage() {
  return (
    <MarketingFrame>
      <article className="mx-auto flex w-full max-w-6xl flex-col gap-4 px-4 py-12 md:px-6 md:py-20">
        <h1 className="text-4xl tracking-tight">Refund policy</h1>
        <p className="max-w-2xl text-sm text-muted-foreground">
          Placeholder. Paid checkout is not connected yet. Replace this page with the refund rules before charging for
          Pro or Premium.
        </p>
      </article>
    </MarketingFrame>
  );
}
