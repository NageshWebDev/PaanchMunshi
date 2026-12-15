"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState, useSyncExternalStore } from "react";
import { ChevronsUpDownIcon, MenuIcon, XIcon } from "lucide-react";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Button, buttonVariants } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { APP_NAME } from "@/lib/brand";
import { signOutAction } from "@/lib/sign-out";
import { cn } from "@/lib/utils";

const LINKS = [
  { href: "/pricing", label: "Pricing" },
  { href: "/faq", label: "FAQ" },
];

export type SiteAccount = {
  name: string;
  email: string;
  image: string;
};

function subscribe(onStoreChange: () => void) {
  window.addEventListener("scroll", onStoreChange, { passive: true });
  return () => window.removeEventListener("scroll", onStoreChange);
}

const textLink =
  "rounded-md px-2 py-1.5 text-sm text-muted-foreground outline-none hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring";

export function SiteHeader({ account }: { account: SiteAccount | null }) {
  const [open, setOpen] = useState(false);
  const pathname = usePathname();
  const scrolled = useSyncExternalStore(subscribe, () => window.scrollY > 8, () => false);

  return (
    <header
      className={cn(
        "sticky top-0 z-40 border-b",
        scrolled ? "border-border bg-background/80 backdrop-blur-md" : "border-transparent bg-background",
      )}
    >
      <div className="mx-auto flex h-14 w-full min-w-0 max-w-6xl items-center gap-3 px-4 md:px-6">
        <Link href="/" className="font-heading text-xl tracking-tight outline-none focus-visible:ring-3 focus-visible:ring-ring">
          {APP_NAME}
        </Link>
        <nav aria-label="Page" className="ml-auto hidden items-center gap-1 md:flex">
          {LINKS.map((link) => (
            <Link
              key={link.href}
              href={link.href}
              className={cn(textLink, pathname === link.href && "text-foreground")}
              aria-current={pathname === link.href ? "page" : undefined}
            >
              {link.label}
            </Link>
          ))}
          <TalkLink className="ml-2" />
          {account ? (
            <div className="ml-1">
              <AccountSlot account={account} />
            </div>
          ) : null}
        </nav>
        <div className="ml-auto flex items-center gap-2 md:hidden">
          {account ? <AccountSlot account={account} compact /> : null}
          <Button
            type="button"
            variant="outline"
            size="icon"
            aria-expanded={open}
            aria-controls="site-menu"
            onClick={() => setOpen((value) => !value)}
          >
            {open ? <XIcon /> : <MenuIcon />}
            <span className="sr-only">{open ? "Close menu" : "Open menu"}</span>
          </Button>
        </div>
      </div>
      {open ? (
        <nav id="site-menu" aria-label="Page" className="flex flex-col gap-1 border-t px-4 py-3 md:hidden">
          <TalkLink className="mb-1 w-full justify-center" onClick={() => setOpen(false)} />
          {LINKS.map((link) => (
            <Link
              key={link.href}
              href={link.href}
              className={cn(textLink, pathname === link.href && "text-foreground")}
              aria-current={pathname === link.href ? "page" : undefined}
              onClick={() => setOpen(false)}
            >
              {link.label}
            </Link>
          ))}
        </nav>
      ) : null}
    </header>
  );
}

function TalkLink({ className, onClick }: { className?: string; onClick?: () => void }) {
  return (
    <Link href="/desk/greeting" onClick={onClick} className={cn(buttonVariants({ size: "sm" }), className)}>
      Talk to munshis
    </Link>
  );
}

function HeaderAvatar({ account }: { account: SiteAccount }) {
  const source = account.name.trim() || account.email;
  const parts = source.split(/[\s@._-]+/).filter(Boolean);
  const letters = ((parts[0]?.[0] ?? "") + (parts[1]?.[0] ?? "") || "?").toUpperCase();
  return (
    <Avatar size="sm" className="size-5!">
      {account.image ? <AvatarImage src={account.image} alt="" /> : null}
      <AvatarFallback className="text-[10px]">{letters}</AvatarFallback>
    </Avatar>
  );
}

function AccountSlot({ account, compact = false }: { account: SiteAccount; compact?: boolean }) {
  const label = account.name.trim() || account.email;
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        type="button"
        className={cn(
          buttonVariants({ variant: "outline", size: "sm" }),
          "max-w-48 gap-1.5 bg-background px-1.5!",
          compact && "max-w-36 px-1.5!",
        )}
      >
        <HeaderAvatar account={account} />
        <span className="min-w-0 truncate">{label}</span>
        <ChevronsUpDownIcon className="size-3.5 text-muted-foreground" />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" sideOffset={8} className="w-44! min-w-44!">
        <DropdownMenuItem className="px-2! py-1.5!" nativeButton={false} render={<Link href="/#how-it-works" />}>
          How it works
        </DropdownMenuItem>
        <DropdownMenuItem className="px-2! py-1.5!" nativeButton={false} render={<Link href="/account" />}>
          Account
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        <form action={signOutAction}>
          <DropdownMenuItem className="w-full px-2! py-1.5!" nativeButton render={<button type="submit" className="w-full" />}>
            Sign out
          </DropdownMenuItem>
        </form>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
