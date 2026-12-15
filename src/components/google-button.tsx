"use client";

import { useFormStatus } from "react-dom";
import { GoogleMark } from "@/components/google-mark";
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";
import { cn } from "@/lib/utils";

export function GoogleButton({
  label = "Continue with Google",
  fullWidth = false,
}: {
  label?: string;
  fullWidth?: boolean;
}) {
  const { pending } = useFormStatus();
  return (
    <Button
      type="submit"
      variant="outline"
      disabled={pending}
      aria-busy={pending}
      className={cn(
        "h-10 gap-3 border-[#747775]! bg-white! px-3 text-[#1f1f1f]! hover:bg-[#f8f9fa]! hover:text-[#1f1f1f]!",
        fullWidth && "w-full",
      )}
    >
      {pending ? <Spinner data-icon="inline-start" /> : <GoogleMark />}
      {pending ? "Redirecting to Google…" : label}
    </Button>
  );
}
