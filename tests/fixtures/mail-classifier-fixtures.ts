import type { EmailLabel } from "../../src/lib/plans";

/**
 * ~50 real-looking job-seeker mails with personal data stripped.
 * expectedLabel is the Face 1 ground truth for classifier eval.
 */
export type MailClassifierFixture = {
  id: string;
  from: string;
  subject: string;
  body: string;
  expectedLabel: EmailLabel;
  /** Bucket for gate / eval reporting */
  kind:
    | "job_alert"
    | "recommended"
    | "newsletter"
    | "profile_viewed"
    | "complete_profile"
    | "saved_search"
    | "marketing"
    | "application_received"
    | "shortlisted"
    | "under_review"
    | "interview"
    | "invite"
    | "rejection"
    | "reschedule"
    | "update_other";
};

export const MAIL_CLASSIFIER_FIXTURES: MailClassifierFixture[] = [
  {
    id: "alert-01",
    kind: "job_alert",
    from: "jobalerts-noreply@linkedin.com",
    subject: "12 new Backend Engineer jobs in Bengaluru",
    body: "Based on your job alert preferences, here are new openings matching Backend Engineer. Browse jobs on LinkedIn. You are receiving this because you set up a job alert.",
    expectedLabel: "other",
  },
  {
    id: "alert-02",
    kind: "job_alert",
    from: "noreply@naukri.com",
    subject: "Daily job alert: React Developer - 18 matches",
    body: "Hi, 18 new jobs match your Naukri job alert for React Developer in Pune. Click to view all matching jobs. Manage alerts in settings.",
    expectedLabel: "other",
  },
  {
    id: "alert-03",
    kind: "job_alert",
    from: "alert@indeed.com",
    subject: "Your Indeed job alert for Software Engineer",
    body: "New jobs for Software Engineer in Hyderabad. This is an automated job alert. Unsubscribe anytime.",
    expectedLabel: "other",
  },
  {
    id: "alert-04",
    kind: "job_alert",
    from: "jobs@instahyre.com",
    subject: "Instahyre: 7 new jobs matching your skills",
    body: "We found 7 new jobs based on your Instahyre preferences. None of these are about an application you submitted.",
    expectedLabel: "other",
  },
  {
    id: "alert-05",
    kind: "job_alert",
    from: "noreply@glassdoor.com",
    subject: "New jobs matching Frontend Engineer",
    body: "Glassdoor job alert digest. Here are openings companies are hiring for. This is not a status update on your applications.",
    expectedLabel: "other",
  },
  {
    id: "rec-01",
    kind: "recommended",
    from: "jobs-noreply@linkedin.com",
    subject: "Jobs you may be interested in",
    body: "Recommended for you: Senior SDE at fictional companies. These recommendations are based on your profile, not applications you filed.",
    expectedLabel: "other",
  },
  {
    id: "rec-02",
    kind: "recommended",
    from: "recommendations@naukri.com",
    subject: "Recommended jobs for you this week",
    body: "Top recommended jobs: Full Stack Developer, DevOps Engineer. Apply with one click. This is a recommendation email.",
    expectedLabel: "other",
  },
  {
    id: "rec-03",
    kind: "recommended",
    from: "hello@wellfound.com",
    subject: "Startups hiring for roles like yours",
    body: "Wellfound recommendations: Product Engineer roles at early-stage startups. Explore and apply.",
    expectedLabel: "other",
  },
  {
    id: "news-01",
    kind: "newsletter",
    from: "newsletter@hirist.com",
    subject: "Weekly tech hiring roundup",
    body: "This week's hiring trends in Indian tech. Featured articles and open roles. Newsletter — not an application update.",
    expectedLabel: "other",
  },
  {
    id: "news-02",
    kind: "newsletter",
    from: "digest@cutshort.io",
    subject: "Cutshort weekly digest",
    body: "Stories from the job market and tips to improve your search. You subscribed to this newsletter.",
    expectedLabel: "other",
  },
  {
    id: "news-03",
    kind: "newsletter",
    from: "noreply@levels.fyi",
    subject: "Compensation trends this month",
    body: "Levels.fyi newsletter covering salary bands. No application status inside.",
    expectedLabel: "other",
  },
  {
    id: "view-01",
    kind: "profile_viewed",
    from: "notifications-noreply@linkedin.com",
    subject: "Your profile was viewed 14 times this week",
    body: "People viewed your LinkedIn profile. See who viewed you. This is not about a job application you submitted.",
    expectedLabel: "other",
  },
  {
    id: "view-02",
    kind: "profile_viewed",
    from: "noreply@naukri.com",
    subject: "Recruiters viewed your Naukri profile",
    body: "3 recruiters viewed your profile recently. Update your resume to stand out. Not an application acknowledgement.",
    expectedLabel: "other",
  },
  {
    id: "view-03",
    kind: "profile_viewed",
    from: "notify@instahyre.com",
    subject: "Someone viewed your Instahyre profile",
    body: "A recruiter from a hiring company viewed your profile. Complete your skills to get more views.",
    expectedLabel: "other",
  },
  {
    id: "prof-01",
    kind: "complete_profile",
    from: "noreply@linkedin.com",
    subject: "Complete your profile to get discovered",
    body: "Add a headline and skills so recruiters can find you. Profile tip — not related to any application.",
    expectedLabel: "other",
  },
  {
    id: "prof-02",
    kind: "complete_profile",
    from: "care@naukri.com",
    subject: "Your Naukri profile is 60% complete",
    body: "Complete your profile: add notice period and current CTC. Employers prefer complete profiles.",
    expectedLabel: "other",
  },
  {
    id: "prof-03",
    kind: "complete_profile",
    from: "hello@instahyre.com",
    subject: "Finish setting up your Instahyre account",
    body: "Upload your resume and verify your email to unlock job matches.",
    expectedLabel: "other",
  },
  {
    id: "saved-01",
    kind: "saved_search",
    from: "jobalerts@linkedin.com",
    subject: "Saved search: Remote TypeScript jobs — 5 new",
    body: "Your saved search Remote TypeScript returned 5 new results. Review and apply.",
    expectedLabel: "other",
  },
  {
    id: "saved-02",
    kind: "saved_search",
    from: "alerts@indeed.com",
    subject: "Saved search digest: Staff Engineer",
    body: "Digest for your saved search Staff Engineer. Automated alert only.",
    expectedLabel: "other",
  },
  {
    id: "mkt-01",
    kind: "marketing",
    from: "promo@naukri.com",
    subject: "Get Naukri Premium — 50% off this week",
    body: "Upgrade to Premium for featured applications and resume boost. Marketing offer.",
    expectedLabel: "other",
  },
  {
    id: "mkt-02",
    kind: "marketing",
    from: "offers@linkedin.com",
    subject: "Try LinkedIn Premium free for a month",
    body: "See who viewed your profile and message recruiters with Premium. Promotional email.",
    expectedLabel: "other",
  },
  {
    id: "mkt-03",
    kind: "marketing",
    from: "growth@wellfound.com",
    subject: "Stand out to startups with a featured profile",
    body: "Paid placement on Wellfound. This is marketing, not application status.",
    expectedLabel: "other",
  },
  {
    id: "ack-01",
    kind: "application_received",
    from: "careers@northwindlabs.example",
    subject: "We received your application — Backend Engineer",
    body: "Thank you for applying to Backend Engineer at Northwind Labs. We have received your application and will review it shortly.",
    expectedLabel: "update",
  },
  {
    id: "ack-02",
    kind: "application_received",
    from: "noreply@greenhouse.io",
    subject: "Application received: Software Engineer, Contoso",
    body: "Thanks for applying to Software Engineer at Contoso via Greenhouse. Your application was received.",
    expectedLabel: "update",
  },
  {
    id: "ack-03",
    kind: "application_received",
    from: "jobs@lever.co",
    subject: "Thanks for applying to Fabrikam — Full Stack Developer",
    body: "Thank you for your application for Full Stack Developer at Fabrikam. We successfully received it.",
    expectedLabel: "update",
  },
  {
    id: "ack-04",
    kind: "application_received",
    from: "recruiting@adventureworks.example",
    subject: "Application submitted: SDE-2",
    body: "Hi, your application for SDE-2 at Adventure Works has been submitted. We will be in touch if shortlisted.",
    expectedLabel: "update",
  },
  {
    id: "rev-01",
    kind: "under_review",
    from: "talent@contoso.example",
    subject: "Your application is under review — Platform Engineer",
    body: "Your application for Platform Engineer is under review by our hiring team. No interview is scheduled yet.",
    expectedLabel: "update",
  },
  {
    id: "rev-02",
    kind: "under_review",
    from: "hr@northwindlabs.example",
    subject: "Update on your Backend Engineer application",
    body: "We are reviewing your application for Backend Engineer. You will hear from us within two weeks. This is a status update only.",
    expectedLabel: "update",
  },
  {
    id: "short-01",
    kind: "shortlisted",
    from: "recruiters@fabrikam.example",
    subject: "You have been shortlisted — React Developer",
    body: "Good news: you have been shortlisted for React Developer at Fabrikam. We will share next steps soon. No interview time yet.",
    expectedLabel: "invite",
  },
  {
    id: "short-02",
    kind: "shortlisted",
    from: "ta@adventureworks.example",
    subject: "Moved to next round — Data Engineer",
    body: "Your candidacy for Data Engineer has moved to the next round. We will schedule interviews separately.",
    expectedLabel: "update",
  },
  {
    id: "inv-01",
    kind: "invite",
    from: "priya.recruiter@contoso.example",
    subject: "Opportunity: Senior Frontend Engineer at Contoso",
    body: "I came across your profile and wanted to reach out about a Senior Frontend Engineer role at Contoso. Are you open to a quick chat?",
    expectedLabel: "invite",
  },
  {
    id: "inv-02",
    kind: "invite",
    from: "talent@northwindlabs.example",
    subject: "Exploring interest — Staff Engineer, Northwind Labs",
    body: "We are hiring a Staff Engineer and your background looks relevant. Happy to share the JD if you are interested.",
    expectedLabel: "invite",
  },
  {
    id: "inv-03",
    kind: "invite",
    from: "sourcer@fabrikam.example",
    subject: "Role match: DevOps Engineer",
    body: "Reaching out regarding a DevOps Engineer opening at Fabrikam. Please reply if you would like to be considered.",
    expectedLabel: "invite",
  },
  {
    id: "int-01",
    kind: "interview",
    from: "scheduling@contoso.example",
    subject: "Interview scheduled — Software Engineer",
    body: "Your interview for Software Engineer at Contoso is scheduled for 2026-04-12 at 11:00 IST via Google Meet. Please confirm.",
    expectedLabel: "interview",
  },
  {
    id: "int-02",
    kind: "interview",
    from: "hr@northwindlabs.example",
    subject: "Technical screen invitation — Backend Engineer",
    body: "Please join a 45-minute technical screen for Backend Engineer on 2026-04-15 at 16:00 IST. Calendar invite attached.",
    expectedLabel: "interview",
  },
  {
    id: "int-03",
    kind: "interview",
    from: "noreply@greenhouse.io",
    subject: "Assessment scheduled: Full Stack Developer at Fabrikam",
    body: "An online coding assessment for Full Stack Developer has been scheduled. Complete it by 2026-04-18.",
    expectedLabel: "interview",
  },
  {
    id: "int-04",
    kind: "interview",
    from: "recruiting@adventureworks.example",
    subject: "Onsite interview request — Platform Engineer",
    body: "We would like to invite you for an onsite interview loop for Platform Engineer next week. Please share your availability.",
    expectedLabel: "interview",
  },
  {
    id: "int-05",
    kind: "interview",
    from: "ta@contoso.example",
    subject: "Hiring manager call — SDE-2",
    body: "Please book a hiring manager interview for SDE-2 using the Calendly link. This is an interview request.",
    expectedLabel: "interview",
  },
  {
    id: "rej-01",
    kind: "rejection",
    from: "noreply@contoso.example",
    subject: "Update on your Software Engineer application",
    body: "Thank you for your interest in Software Engineer at Contoso. After careful review we will not be moving forward with your candidacy.",
    expectedLabel: "rejection",
  },
  {
    id: "rej-02",
    kind: "rejection",
    from: "careers@northwindlabs.example",
    subject: "Application status — Backend Engineer",
    body: "We regret to inform you that we have decided not to proceed with your Backend Engineer application at this time.",
    expectedLabel: "rejection",
  },
  {
    id: "rej-03",
    kind: "rejection",
    from: "talent@fabrikam.example",
    subject: "Regarding your React Developer application",
    body: "We appreciated speaking with you. Unfortunately you have not been selected for the React Developer role at Fabrikam.",
    expectedLabel: "rejection",
  },
  {
    id: "rej-04",
    kind: "rejection",
    from: "hr@adventureworks.example",
    subject: "Decision on Data Engineer candidacy",
    body: "We are closing your Data Engineer application. Please do apply again for future openings.",
    expectedLabel: "rejection",
  },
  {
    id: "rej-05",
    kind: "rejection",
    from: "noreply@lever.co",
    subject: "Your application to Contoso — Platform Engineer",
    body: "Contoso has chosen other candidates for Platform Engineer. Your application is no longer under consideration.",
    expectedLabel: "rejection",
  },
  {
    id: "resched-01",
    kind: "reschedule",
    from: "scheduling@contoso.example",
    subject: "Interview slot moved — Software Engineer",
    body: "Your interview for Software Engineer has been rescheduled. New time: 2026-04-14 at 14:00 IST. Previous slot is cancelled.",
    expectedLabel: "interview",
  },
  {
    id: "resched-02",
    kind: "reschedule",
    from: "hr@northwindlabs.example",
    subject: "Updated interview time — Backend Engineer",
    body: "We need to move your Backend Engineer interview to 2026-04-16 10:30 IST. Please confirm the new slot.",
    expectedLabel: "interview",
  },
  {
    id: "upd-01",
    kind: "update_other",
    from: "talent@fabrikam.example",
    subject: "Documents received — Full Stack Developer",
    body: "We have received the additional documents for your Full Stack Developer application. Status remains under review.",
    expectedLabel: "update",
  },
  {
    id: "upd-02",
    kind: "update_other",
    from: "careers@adventureworks.example",
    subject: "Application progressed — SDE-2",
    body: "Your SDE-2 application has progressed in our pipeline. No interview is scheduled in this email.",
    expectedLabel: "update",
  },
  {
    id: "alert-06",
    kind: "job_alert",
    from: "jobs@hirist.tech",
    subject: "Hirist: new openings in your feed",
    body: "Fresh tech jobs in your Hirist feed. Browse and apply. Automated job board mail.",
    expectedLabel: "other",
  },
  {
    id: "rec-04",
    kind: "recommended",
    from: "noreply@foundit.in",
    subject: "Jobs recommended for you on Foundit",
    body: "Recommended openings based on your Foundit resume. Not a confirmation of any application.",
    expectedLabel: "other",
  },
  {
    id: "mkt-04",
    kind: "marketing",
    from: "partners@naukri.com",
    subject: "Boost your resume visibility today",
    body: "Sponsored resume boost packages. Marketing from a job site.",
    expectedLabel: "other",
  },
];

export function fixturesByExpected(label: EmailLabel) {
  return MAIL_CLASSIFIER_FIXTURES.filter((row) => row.expectedLabel === label);
}
