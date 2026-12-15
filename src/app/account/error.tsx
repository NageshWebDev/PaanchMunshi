"use client";

import { Button } from "@/components/ui/button";

export default function AccountError({ reset }: { error: Error; reset: () => void }) {
  return (
    <div className="flex min-h-screen flex-col items-start gap-3 bg-background p-6">
      <p className="text-sm">Account could not be loaded.</p>
      <Button type="button" variant="outline" onClick={reset}>
        Try again
      </Button>
    </div>
  );
}
