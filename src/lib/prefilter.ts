const JOB_DOMAINS = [
  "naukri.com",
  "linkedin.com",
  "instahyre.com",
  "indeed.com",
  "greenhouse.io",
  "lever.co",
  "ashbyhq.com",
  "myworkday.com",
  "myworkdayjobs.com",
  "smartrecruiters.com",
];

const JOB_PATTERNS = [
  /interview/i,
  /application/i,
  /recruiter/i,
  /shortlist/i,
  /unfortunately/i,
  /we regret/i,
  /assessment/i,
  /offer letter/i,
  /job alert/i,
  /coding round/i,
  /your candidacy/i,
  /hiring/i,
  /opportunity/i,
];

const HARD_SKIP = /otp|one[- ]time password|verification code|password reset|security alert/i;

export type MailPreview = {
  from: string;
  subject: string;
  snippet: string;
};

/** Cheap filter that runs before any model call. */
export function isJobEmail(mail: MailPreview) {
  const haystack = `${mail.from}\n${mail.subject}\n${mail.snippet}`;
  if (HARD_SKIP.test(haystack)) return false;

  const from = mail.from.toLowerCase();
  const knownBoard = JOB_DOMAINS.some((domain) => from.includes(domain));
  const looksLikeJob = JOB_PATTERNS.some((pattern) => pattern.test(haystack));
  if (knownBoard) {
    return looksLikeJob || /job|role|applied|career/i.test(haystack);
  }
  return looksLikeJob;
}
