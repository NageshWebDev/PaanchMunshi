"use client";

import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { APP_NAME } from "@/lib/brand";

export function GmailAccessDialog() {
  return (
    <Dialog>
      <DialogTrigger render={<Button variant="link" className="h-auto px-0" />}>
        Why we ask for Gmail access
      </DialogTrigger>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Why {APP_NAME} asks for Gmail</DialogTitle>
          <DialogDescription>
            Google shows a permission screen because Daakiya reads job mail and saves drafts in your account.
          </DialogDescription>
        </DialogHeader>
        <div className="flex flex-col gap-3 text-sm text-muted-foreground">
          <p>
            The access is read and compose. Read lets Daakiya find interviews, updates, and rejections. Compose lets
            Daakiya leave a draft in Gmail.
          </p>
          <p>
            Nothing is sent from that permission. A reply goes out only after you press Approve and send.
            The extension never presses Submit on a job site.
          </p>
          <p>You can remove {APP_NAME} from your Google account at any time in Google&apos;s security settings.</p>
        </div>
      </DialogContent>
    </Dialog>
  );
}
