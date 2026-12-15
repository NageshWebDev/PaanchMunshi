import { redirect } from "next/navigation";

export default function ApplyPage() {
  redirect("/desk?bot=apply");
}