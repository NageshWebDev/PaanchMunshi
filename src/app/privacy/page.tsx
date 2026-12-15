import type { Metadata } from "next";
import { MarketingFrame } from "@/components/marketing-frame";
import { APP_NAME } from "@/lib/brand";

export const metadata: Metadata = {
  title: "Privacy",
  description: `Privacy policy placeholder for ${APP_NAME}.`,
};

export default function PrivacyPage() {
  return (
    <MarketingFrame>
      <article className="mx-auto flex w-full max-w-6xl flex-col gap-4 px-4 py-12 md:px-6 md:py-20">
        <h1 className="text-4xl tracking-tight">Privacy</h1>
        <p className="max-w-2xl text-sm text-muted-foreground">
          Placeholder. Replace this page with the real privacy policy before launch. It should cover the Google
          account, Gmail read and compose access, encrypted files, and how to delete an account.
        </p>
      </article>
    </MarketingFrame>
  );
}
