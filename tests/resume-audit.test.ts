import assert from "node:assert/strict";
import test from "node:test";
import { auditTailoredResume } from "../src/lib/resume-audit";
import { emptyProfile, type TailoredResume } from "../src/lib/schemas";
import { estimateCostUsd } from "../src/lib/cost";

test("flags employers and numbers that are not on the profile", () => {
  const profile = emptyProfile();
  profile.experience = [
    {
      company: "Razorpay",
      title: "Backend engineer",
      location: "Bengaluru",
      start: "2022",
      end: "2024",
      current: false,
      bullets: ["Shipped the payouts API"],
    },
  ];
  profile.skills = ["Node.js", "MongoDB"];

  const resume: TailoredResume = {
    headline: "Backend engineer",
    summary: "Built payouts at Razorpay.",
    skills: ["Node.js", "Kubernetes"],
    experience: [
      {
        company: "Razorpay",
        title: "Backend engineer",
        location: "Bengaluru",
        start: "2022",
        end: "2024",
        bullets: ["Improved latency by 40%"],
      },
      {
        company: "Stripe",
        title: "Staff engineer",
        location: "",
        start: "2024",
        end: "2026",
        bullets: ["Led payments"],
      },
    ],
    projects: [],
    education: [],
    certificates: [],
    missingSkills: ["Kubernetes"],
    flaggedClaims: [],
  };

  const audited = auditTailoredResume(profile, resume);
  const reasons = audited.flaggedClaims.map((flag) => flag.reason).join(" ");
  assert.match(reasons, /employer/i);
  assert.match(reasons, /40%/);
  assert.match(reasons, /Kubernetes/);
});

test("prices cached input separately from fresh input", () => {
  const cost = estimateCostUsd("anthropic/claude-haiku-5.5", {
    inputTokens: 1_000_000,
    outputTokens: 0,
    cachedTokens: 800_000,
    cacheWriteTokens: 0,
  });
  assert.ok(Math.abs(cost - (200_000 * 0.1 + 800_000 * 0.01) / 1_000_000) < 1e-9);
});
