import { redirect } from "next/navigation";

export default function InterviewPage() {
  redirect("/desk?bot=interview");
}