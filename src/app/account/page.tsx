import { Suspense } from "react";
import Link from "next/link";
import { redirect } from "next/navigation";
import { DeskShell, PageHeader } from "@/components/desk-shell";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardFooter, CardHeader, CardTitle } from "@/components/ui/card";
import { Field, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { signOutAction } from "@/lib/sign-out";
import { getMe } from "@/lib/me";
import { requireUser } from "@/lib/session";

export const dynamic = "force-dynamic";

function initials(name: string, email: string) {
  const source = name.trim() || email;
  const parts = source.split(/[\s@._-]+/).filter(Boolean);
  return ((parts[0]?.[0] ?? "") + (parts[1]?.[0] ?? "") || "?").toUpperCase();
}

function linkedProviders(googleSub: string) {
  if (googleSub) return ["Google"];
  if (process.env.ENABLE_DEV_LOGIN === "true") return ["Dev sign in"];
  return [];
}

export default async function AccountPage() {
  const user = await requireUser();
  if (!user) redirect("/signin");
  const me = await getMe();
  if (!me) redirect("/signin");
  const providers = linkedProviders(user.googleSub ?? "");
  const displayName = me.name.trim() || me.email;

  return (
    <Suspense fallback={null}>
      <DeskShell me={me}>
        <PageHeader
          back
          title="Account"
          description="The account you sign in with. Resume and screening answers stay on the hunt profile."
        />
        <Card>
          <CardHeader>
            <CardTitle>Signed in</CardTitle>
          </CardHeader>
          <CardContent className="flex flex-col gap-4">
            <div className="flex items-center gap-3">
              <Avatar size="lg">
                {me.image ? <AvatarImage src={me.image} alt="" /> : null}
                <AvatarFallback>{initials(me.name, me.email)}</AvatarFallback>
              </Avatar>
              <p className="min-w-0 truncate text-sm font-medium">{displayName}</p>
            </div>
            <Field>
              <FieldLabel htmlFor="account-email">Email</FieldLabel>
              <Input
                id="account-email"
                value={me.email}
                readOnly
                aria-readonly="true"
                className="bg-muted text-foreground/70"
              />
            </Field>
            <div className="flex flex-col gap-2">
              <p className="text-sm font-medium">Linked providers</p>
              {providers.length > 0 ? (
                <div className="flex flex-wrap gap-2">
                  {providers.map((provider) => (
                    <Badge key={provider} variant="secondary">
                      {provider}
                    </Badge>
                  ))}
                </div>
              ) : (
                <p className="text-sm text-foreground/70">None linked</p>
              )}
            </div>
          </CardContent>
          <CardFooter className="flex flex-wrap gap-2">
            <Button variant="outline" render={<Link href="/plan" />} nativeButton={false}>
              Plan
            </Button>
            <Button variant="outline" render={<Link href="/settings" />} nativeButton={false}>
              Settings
            </Button>
            <form action={signOutAction}>
              <Button type="submit" variant="destructive">
                Sign out
              </Button>
            </form>
          </CardFooter>
        </Card>
      </DeskShell>
    </Suspense>
  );
}
