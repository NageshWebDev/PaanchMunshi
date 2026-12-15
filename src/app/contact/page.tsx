import type { Metadata } from "next";
import { MarketingFrame } from "@/components/marketing-frame";
import { APP_NAME } from "@/lib/brand";

export const metadata: Metadata = {
  title: "Contact",
  description: `Contact placeholder for ${APP_NAME}.`,
};

export default function ContactPage() {
  return (
    <MarketingFrame>
      <article className="mx-auto flex w-full max-w-6xl flex-col gap-4 px-4 py-12 md:px-6 md:py-20">
        <h1 className="text-4xl tracking-tight">Contact</h1>
        <p className="max-w-2xl text-sm text-muted-foreground">
          Placeholder. Add a real contact email or form before launch. There is no inbox wired up on this page yet.
        </p>
      </article>
    </MarketingFrame>
  );
}
