import { signIn } from "@/auth";
import { GoogleButton } from "@/components/google-button";

export function GoogleSignIn({
  label = "Continue with Google",
  fullWidth = false,
}: {
  label?: string;
  fullWidth?: boolean;
}) {
  return (
    <form
      className={fullWidth ? "w-full" : undefined}
      action={async () => {
        "use server";
        await signIn("google", { redirectTo: "/desk" });
      }}
    >
      <GoogleButton label={label} fullWidth={fullWidth} />
    </form>
  );
}
