import { signIn } from "@/auth";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { isDevLoginEnabled } from "@/lib/dev-login";

export function DevSignIn({ email }: { email: string }) {
  async function signInDev(formData: FormData) {
    "use server";
    if (!isDevLoginEnabled()) return;
    const submittedEmail = formData.get("email");
    const password = formData.get("password");
    await signIn("credentials", {
      email: typeof submittedEmail === "string" ? submittedEmail : "",
      password: typeof password === "string" ? password : "",
      redirectTo: "/desk",
    });
  }

  return (
    <details className="rounded-lg border border-dashed border-border px-3 py-2">
      <summary className="cursor-pointer text-sm font-medium outline-none focus-visible:ring-3 focus-visible:ring-ring">
        Dev sign in
      </summary>
      <p className="mt-2 text-xs text-muted-foreground">Local QA only — disabled in production.</p>
      <form action={signInDev} className="mt-3 flex flex-col gap-3">
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="dev-email">Email</Label>
          <Input id="dev-email" name="email" type="email" autoComplete="username" defaultValue={email} required />
        </div>
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="dev-password">Password</Label>
          <Input id="dev-password" name="password" type="password" autoComplete="current-password" required />
        </div>
        <Button type="submit" variant="outline" className="w-full">
          Sign in for QA
        </Button>
      </form>
    </details>
  );
}
