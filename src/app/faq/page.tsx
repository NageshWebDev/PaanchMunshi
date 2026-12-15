import type { Metadata } from "next";
import { MarketingFrame } from "@/components/marketing-frame";
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from "@/components/ui/accordion";
import { APP_NAME } from "@/lib/brand";

export const metadata: Metadata = {
  title: "FAQ",
  description: `Answers about Gmail access, sending, data, job sites, and plans for ${APP_NAME}.`,
  openGraph: {
    title: `FAQ · ${APP_NAME}`,
    description: `Answers about Gmail access, sending, data, job sites, and plans for ${APP_NAME}.`,
    images: [{ url: "/og.png", width: 1200, height: 630, alt: APP_NAME }],
  },
};

const FAQ = [
  {
    id: "gmail",
    question: `Why does ${APP_NAME} need Gmail access?`,
    answer:
      "Daakiya reads mail so interviews, updates, and rejections can be filed on your tracker. The permission is Gmail read and compose. Compose saves a draft. It is not permission to send.",
  },
  {
    id: "send",
    question: "Does it send emails or applications on its own?",
    answer:
      "No. You always click. Replies stay drafts until you press Approve and send. The extension fills a form and never presses Submit.",
  },
  {
    id: "safe",
    question: "Is my data safe?",
    answer:
      "Resume files and Google tokens are encrypted before they are stored. Only your account can download them. The extension does not sign in to job sites for you.",
  },
  {
    id: "sites",
    question: "Which job sites does the extension support?",
    answer:
      "LinkedIn, Naukri, and Instahyre open with the extension ready. On other sites, click the extension to capture the page. You still submit the form yourself.",
  },
  {
    id: "cancel",
    question: "Can I cancel anytime?",
    answer:
      "The free plan has nothing to cancel. Paid checkout is not connected yet. When billing exists, you will change or cancel the plan on the Plan page, and the free allowance stays available.",
  },
];

export default function FaqPage() {
  return (
    <MarketingFrame>
      <section className="mx-auto w-full max-w-6xl px-4 py-12 md:px-6 md:py-20">
        <div className="mb-8 flex max-w-2xl flex-col gap-2">
          <h1 className="text-4xl tracking-tight text-balance sm:text-5xl">FAQ</h1>
          <p className="text-sm text-muted-foreground md:text-base">
            How {APP_NAME} uses Gmail, what gets sent, and what you can cancel.
          </p>
        </div>
        <Accordion className="max-w-3xl">
          {FAQ.map((item) => (
            <AccordionItem key={item.id} value={item.id}>
              <AccordionTrigger>{item.question}</AccordionTrigger>
              <AccordionContent>
                <p>{item.answer}</p>
              </AccordionContent>
            </AccordionItem>
          ))}
        </Accordion>
      </section>
    </MarketingFrame>
  );
}
