import { notFound } from "next/navigation";
import { AvatarDemo } from "@/components/avatar-demo";

export default function AvatarDemoPage() {
  if (process.env.NODE_ENV === "production") notFound();
  return <AvatarDemo />;
}
