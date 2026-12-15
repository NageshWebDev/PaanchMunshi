import { redirect } from "next/navigation";

export default function ResumePage() {
  redirect("/desk?bot=resume");
}