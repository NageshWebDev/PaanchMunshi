import Link from "next/link";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";

export function UpgradeAlert({ message }: { message: string | null }) {
  if (!message) return null;
  const upgrade = /credit/i.test(message);
  return (
    <Alert>
      <AlertTitle>{upgrade ? "Credits used up" : "Something needs attention"}</AlertTitle>
      <AlertDescription>
        {message}{" "}
        {upgrade ? (
          <Link href="/plan" className="underline">
            See plans
          </Link>
        ) : null}
      </AlertDescription>
    </Alert>
  );
}
