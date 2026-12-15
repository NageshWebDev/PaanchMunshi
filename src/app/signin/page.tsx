import type { Metadata } from "next";
import Link from "next/link";
import { CheckIcon } from "lucide-react";
import { DevSignIn } from "@/components/dev-sign-in";
import { GoogleSignIn } from "@/components/google-sign-in";
import { CrewCluster } from "@/components/crew-cluster";
import { GmailAccessDialog } from "@/components/gmail-access-dialog";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from "@/components/ui/card";
import { APP_HEADING, APP_NAME } from "@/lib/brand";
import { isDevLoginEnabled } from "@/lib/dev-login";

export const metadata: Metadata = {
  title: "Sign in",
  description: `Sign in to ${APP_NAME} with Google. Job mail is read for your tracker, and nothing is sent until you click.`,
  openGraph: {
    title: `Sign in · ${APP_NAME}`,
    description: `Sign in to ${APP_NAME} with Google.`,
    images: [{ url: "/og.png", width: 1200, height: 630, alt: APP_NAME }],
  },
};

const CHECKS = [
  "Reads only job-related emails",
  "Drafts replies for you to review",
  "Never sends anything without your click",
];

const SIGN_IN_ERRORS: Record<string, string> = {
  AccessDenied:
    "Google did not finish sign-in. If the app is in testing, your Gmail account has to be added as a test user.",
  Configuration: "Sign-in is not configured yet. Check the Google client, then restart the app.",
  OAuthSignin: "Google could not start sign-in. Try again in a moment.",
  OAuthCallback: "Google sent us back without a session. Try again.",
  OAuthAccountNotLinked: "This Google account is not linked yet. Use the account you signed in with first.",
  Callback: "Sign-in could not be finished. Try again.",
  Verification: "That sign-in link was not valid. Start again from this page.",
  Default: "Sign-in did not complete. Try again.",
};

function friendlyError(code: string | undefined, devLogin: boolean) {
  if (!code) return null;
  if (code === "CredentialsSignin" && devLogin) {
    return "That QA email or password was not accepted.";
  }
  return SIGN_IN_ERRORS[code] ?? SIGN_IN_ERRORS.Default;
}

export default async function SignInPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string }>;
}) {
  const params = await searchParams;
  const ready = Boolean(process.env.AUTH_GOOGLE_ID && process.env.AUTH_GOOGLE_SECRET);
  const devLogin = isDevLoginEnabled();
  const error = friendlyError(params.error, devLogin);

  return (
    <div className="flex min-h-screen items-center justify-center px-4 py-12">
      <Card className="w-full min-w-0 max-w-md">
        <CardHeader className="justify-items-center text-center">
          <Link href="/" className="font-heading text-2xl tracking-tight outline-none focus-visible:ring-3 focus-visible:ring-ring">
            {APP_HEADING}
          </Link>
          <CrewCluster layout="row" size={40} />
          <CardTitle className="text-3xl">Welcome to {APP_HEADING}</CardTitle>
          <CardDescription className="max-w-full text-balance">
            Sign in with Google so Daakiya can watch job mail for you.
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-4">
          {error ? (
            <Alert variant="destructive">
              <AlertTitle>Sign-in did not complete</AlertTitle>
              <AlertDescription>{error}</AlertDescription>
            </Alert>
          ) : null}
          <ul className="flex flex-col gap-2 text-sm">
            {CHECKS.map((item) => (
              <li key={item} className="flex items-start gap-2">
                <CheckIcon aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-primary" />
                <span>{item}</span>
              </li>
            ))}
          </ul>
          {ready ? (
            <GoogleSignIn fullWidth />
          ) : (
            <Alert>
              <AlertTitle>Google sign-in is not configured</AlertTitle>
              <AlertDescription>Add the Google client id and secret, then restart the app.</AlertDescription>
            </Alert>
          )}
          {devLogin ? <DevSignIn email={process.env.DEV_LOGIN_EMAIL?.trim() ?? ""} /> : null}
          <GmailAccessDialog />
        </CardContent>
        <CardFooter className="justify-center">
          <p className="w-full min-w-0 text-center text-xs text-balance text-muted-foreground">
            By continuing you agree to the{" "}
            <Link href="/terms" className="underline underline-offset-4 outline-none focus-visible:ring-3 focus-visible:ring-ring">
              Terms
            </Link>{" "}
            and{" "}
            <Link href="/privacy" className="underline underline-offset-4 outline-none focus-visible:ring-3 focus-visible:ring-ring">
              Privacy Policy
            </Link>
            .
          </p>
        </CardFooter>
      </Card>
    </div>
  );
}
