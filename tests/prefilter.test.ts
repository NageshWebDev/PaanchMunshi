import assert from "node:assert/strict";
import test from "node:test";
import { isJobEmail } from "../src/lib/prefilter";

test("keeps recruiter and job-board mail", () => {
  assert.equal(
    isJobEmail({
      from: "Priya <priya@naukri.com>",
      subject: "Application viewed for Backend Engineer",
      snippet: "A recruiter opened your profile",
    }),
    true,
  );
  assert.equal(
    isJobEmail({
      from: "Talent <talent@acme.io>",
      subject: "Interview invite — SDE 2",
      snippet: "Can you do Thursday?",
    }),
    true,
  );
});

test("drops security mail and generic marketing", () => {
  assert.equal(
    isJobEmail({
      from: "Google <no-reply@accounts.google.com>",
      subject: "Your OTP is 441190",
      snippet: "Verification code",
    }),
    false,
  );
  assert.equal(
    isJobEmail({
      from: "Shop <deals@store.com>",
      subject: "50% off this weekend",
      snippet: "Sale ends Sunday",
    }),
    false,
  );
});
