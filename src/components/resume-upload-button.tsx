"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";
import { ApiError, apiPut } from "@/lib/browser";
import { emptyProfile, type ProfileData } from "@/lib/schemas";

export function ResumeUploadButton({ label, size = "sm" }: { label: string; size?: "sm" | "default" }) {
  const router = useRouter();
  const inputRef = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);

  async function onFile(file: File) {
    setBusy(true);
    try {
      const body = new FormData();
      body.set("file", file);
      const response = await fetch("/api/profile/parse", { method: "POST", body });
      const data = (await response.json()) as {
        error?: string;
        upgrade?: boolean;
        profile?: ProfileData;
        fileId?: string;
      };
      if (!response.ok || !data.profile || !data.fileId) {
        throw new ApiError(data.error || "Could not read that PDF.", Boolean(data.upgrade));
      }
      await apiPut("/api/profile", {
        profile: { ...emptyProfile(), ...data.profile },
        resumeFileId: data.fileId,
      });
      toast.success("Resume uploaded. Review your hunt profile next.");
      router.refresh();
    } catch (reason) {
      const message = reason instanceof Error ? reason.message : "Could not upload that resume.";
      toast.error(message);
    } finally {
      setBusy(false);
      if (inputRef.current) inputRef.current.value = "";
    }
  }

  return (
    <>
      <input
        ref={inputRef}
        type="file"
        accept="application/pdf"
        className="sr-only"
        tabIndex={-1}
        onChange={(event) => {
          const file = event.target.files?.[0];
          if (file) void onFile(file);
        }}
      />
      <Button type="button" size={size} disabled={busy} onClick={() => inputRef.current?.click()}>
        {busy ? <Spinner data-icon="inline-start" /> : null}
        {busy ? "Uploading…" : label}
      </Button>
    </>
  );
}
