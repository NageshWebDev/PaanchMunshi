import type { Metadata } from "next";
import { MarketingFrame } from "@/components/marketing-frame";
import { APP_NAME } from "@/lib/brand";

export const metadata: Metadata = {
  title: "Terms",
  description: `Terms of use placeholder for ${APP_NAME}.`,
};

export default function TermsPage() {
  return (
    <MarketingFrame>
      <article className="mx-auto flex w-full max-w-6xl flex-col gap-4 px-4 py-12 md:px-6 md:py-20">
        <h1 className="text-4xl tracking-tight">Terms</h1>
        <p className="max-w-2xl text-sm text-muted-foreground">
          Placeholder. Replace this page with the real terms before launch. {APP_NAME} does not send mail or submit
          applications unless the signed-in user clicks.
        </p>
      </article>
    </MarketingFrame>
  );
}
