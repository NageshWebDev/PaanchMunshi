import { z } from "zod";
import { handle, json } from "@/lib/api";
import { runMailCheck, searchCompanyMail, searchJobMail } from "@/lib/mail-check";
import { mailResultsSchema } from "@/lib/mail-results";
import { companiesInText, platformsInText, roleFocus, watchDomains } from "@/lib/mail-query";
import { Digest, User } from "@/lib/models";
import { saveLastMailResults } from "@/lib/mail-session";
import { requireUser } from "@/lib/session";

const searchSchema = z.object({
  after: z.string().min(4).max(40).optional(),
  before: z.string().min(4).max(40).optional(),
  domains: z.array(z.string().max(80)).max(8).optional(),
  label: z.string().trim().max(80).optional(),
  platform: z.string().trim().max(40).optional(),
  text: z.string().trim().max(500).optional(),
});

function parseWhen(value: string | undefined) {
  if (!value) return undefined;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}

export async function POST(request: Request) {
  return handle(async () => {
    const user = await requireUser();
    if (!user) return json({ error: "Sign in required." }, 401);
    const raw = await request.text();
    const body: z.infer<typeof searchSchema> = raw.trim() ? searchSchema.parse(JSON.parse(raw)) : {};
    const after = parseWhen(body.after);
    if (body.after && !after) return json({ error: "That date range is unclear." }, 400);
    const before = parseWhen(body.before);
    if (body.before && !before) return json({ error: "That date range is unclear." }, 400);
    const named = body.text ? platformsInText(body.text) : undefined;
    const companies = body.text ? companiesInText(body.text) : undefined;
    const domains = named?.domains?.length ? named.domains : watchDomains(user.watchBoards, user.customJobSites);
    if ((named || body.platform) && !domains.length && !companies?.length) {
      return json({ error: "That platform filter did not stick." }, 400);
    }
    if (after && companies?.length) {
      const digest = await searchCompanyMail(String(user._id), {
        after,
        before: before ?? undefined,
        label: body.label?.trim() || "that range",
        companies,
      });
      await saveLastMailResults(String(user._id), mailResultsSchema.parse(digest.mail_results));
      const paid = await User.findById(user._id).select("credits.balance");
      return json({ digest, mail_results: digest.mail_results, credits: paid?.credits.balance });
    }
    if (after) {
      const digest = await searchJobMail(String(user._id), {
        after,
        before: before ?? undefined,
        domains,
        label: body.label?.trim() || "that range",
        platform: named?.label || body.platform,
        focus: body.text ? roleFocus(body.text) : undefined,
      });
      await saveLastMailResults(String(user._id), mailResultsSchema.parse(digest.mail_results));
      const paid = await User.findById(user._id).select("credits.balance");
      return json({ digest, mail_results: digest.mail_results, credits: paid?.credits.balance });
    }
    const digest = await runMailCheck(String(user._id));
    if (digest.mail_results) await saveLastMailResults(String(user._id), mailResultsSchema.parse(digest.mail_results));
    const paid = await User.findById(user._id).select("credits.balance");
    return json({
      digest,
      mail_results: digest.mail_results ? mailResultsSchema.parse(digest.mail_results) : undefined,
      credits: paid?.credits.balance,
    });
  });
}

export async function GET() {
  return handle(async () => {
    const user = await requireUser();
    if (!user) return json({ error: "Sign in required." }, 401);
    const rows = await Digest.find({ userId: user._id, kind: "mail" })
      .sort({ createdAt: -1 })
      .limit(15)
      .lean();
    return json({
      digests: rows.map((row) => ({
        id: String(row._id),
        summary: row.summary,
        items: row.items ?? [],
        emailed: row.emailed,
        mailResults: row.mailResults ?? undefined,
        createdAt: row.createdAt,
      })),
    });
  });
}
