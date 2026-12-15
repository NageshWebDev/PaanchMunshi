import assert from "node:assert/strict";
import test from "node:test";
import {
  companySitesLabel,
  enabledMatchPatterns,
  jobSitesMenuLabel,
  nextBoardMailAt,
  parseCareerLink,
} from "../src/lib/job-sites";
import { watchDomains } from "../src/lib/mail-query";

test("a careers link becomes a host, a name, and an https origin", () => {
  const site = parseCareerLink("https://www.careers.acme.com/jobs");
  assert.ok(site);
  assert.equal(site.host, "careers.acme.com");
  assert.equal(site.name, "Acme");
  assert.equal(site.origin, "https://careers.acme.com/*");
  assert.equal(site.ats, undefined);
  assert.equal(parseCareerLink("careers.example.com")?.name, "Example");
  assert.equal(parseCareerLink("not a link"), null);
});

test("known applicant-tracking links keep the company name and a badge", () => {
  const greenhouse = parseCareerLink("https://boards.greenhouse.io/airbnb");
  assert.equal(greenhouse?.host, "boards.greenhouse.io");
  assert.equal(greenhouse?.name, "Airbnb");
  assert.equal(greenhouse?.ats, "Greenhouse");
  const lever = parseCareerLink("https://jobs.lever.co/stripe");
  assert.equal(lever?.ats, "Lever");
  assert.equal(lever?.name, "Stripe");
  const workday = parseCareerLink("https://acme.wd5.myworkdayjobs.com/en-US/careers");
  assert.equal(workday?.ats, "Workday");
  assert.equal(workday?.name, "Acme");
});

test("scheduled mail uses enabled boards and company sites, and always includes ATS", () => {
  const domains = watchDomains({ indeed: false }, [
    { host: "careers.acme.com", enabled: true },
    { host: "jobs.off.com", enabled: false },
  ]);
  assert.equal(domains.includes("indeed.com"), false);
  assert.ok(domains.includes("naukri.com"));
  assert.ok(domains.includes("careers.acme.com"));
  assert.equal(domains.includes("jobs.off.com"), false);
  assert.ok(domains.includes("greenhouse.io"));
  assert.ok(domains.includes("smartrecruiters.com"));
});

test("extension patterns follow the same enabled list", () => {
  const matches = enabledMatchPatterns({ indeed: false, naukri: true }, [{ host: "careers.acme.com", enabled: true }]);
  assert.ok(matches.includes("https://*.naukri.com/*"));
  assert.equal(matches.some((pattern) => pattern.includes("indeed.com")), false);
  assert.ok(matches.includes("https://careers.acme.com/*"));
  assert.ok(matches.includes("https://*.greenhouse.io/*"));
  const off = enabledMatchPatterns(
    { naukri: false, linkedin: false, instahyre: false, indeed: false },
    [{ host: "careers.acme.com", enabled: false }],
  );
  assert.equal(off.some((pattern) => pattern.includes("naukri.com")), false);
  assert.equal(off.includes("https://careers.acme.com/*"), false);
  assert.ok(off.includes("https://*.lever.co/*"));
});

test("last mail keeps the newest date per board", () => {
  const first = nextBoardMailAt(null, [{ from: "Naukri <jobs@naukri.com>", date: "2026-10-01T00:00:00.000Z" }]);
  assert.equal(first?.naukri?.toISOString(), "2026-10-01T00:00:00.000Z");
  const newer = nextBoardMailAt(first, [
    { from: "Indeed <jobs@indeed.com>", date: "2026-10-20T00:00:00.000Z" },
    { from: "Naukri <jobs@naukri.com>", date: "2026-09-01T00:00:00.000Z" },
  ]);
  assert.equal(newer?.naukri?.toISOString(), "2026-10-01T00:00:00.000Z");
  assert.equal(newer?.indeed?.toISOString(), "2026-10-20T00:00:00.000Z");
  assert.equal(nextBoardMailAt(newer, [{ from: "Naukri <jobs@naukri.com>", date: "2026-09-01T00:00:00.000Z" }]), null);
});

test("company site count reads as a subtitle", () => {
  assert.equal(companySitesLabel(0), "0 company sites");
  assert.equal(companySitesLabel(1), "1 company site");
  assert.equal(companySitesLabel(2), "2 company sites");
});

test("job sites menu shows how many boards are on", () => {
  assert.equal(jobSitesMenuLabel(0), "0 boards on");
  assert.equal(jobSitesMenuLabel(1), "1 board on");
  assert.equal(jobSitesMenuLabel(4), "4 boards on");
  assert.equal(jobSitesMenuLabel(4, 1), "4 boards on · 1 company site");
  assert.equal(jobSitesMenuLabel(2, 3), "2 boards on · 3 company sites");
});
