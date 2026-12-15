import assert from "node:assert/strict";
import test from "node:test";
import { BOTS } from "../src/lib/bots";
import { crewBlurb, crewHandoff, crewIntro } from "../src/lib/crew";
import { composeDaakiyaReply } from "../src/lib/daakiya-chat";

const CLOSER = /keep to the inbox|check what's new|want me to check|outside my desk/i;

function blurbs(name: string) {
  return BOTS.find((bot) => bot.name === name)?.blurbs ?? [];
}

test("asking Daakiya about another munshi is a blurb plus Open", () => {
  const darzi = crewHandoff("mail", "what does Darzi do?");
  assert.ok(blurbs("Darzi").includes(darzi?.blurb ?? ""));
  assert.equal(darzi?.cta?.label, "Open Darzi");
  assert.equal(darzi?.cta?.href, "/desk?bot=resume");
  assert.equal(darzi?.cta?.disabled, undefined);
  assert.doesNotMatch(darzi?.blurb ?? "", CLOSER);

  const harkara = crewHandoff("mail", "what does Harkara do?");
  assert.ok(blurbs("Harkara").includes(harkara?.blurb ?? ""));
  assert.equal(harkara?.cta?.href, "/desk?bot=apply");

  const munim = crewHandoff("mail", "who is Munim?");
  assert.ok(blurbs("Munim").includes(munim?.blurb ?? ""));
  assert.equal(munim?.cta?.href, "/desk?bot=tracker");

  const ustaad = crewHandoff("mail", "what does Ustaad do?");
  assert.ok(blurbs("Ustaad").includes(ustaad?.blurb ?? ""));
  assert.equal(ustaad?.cta?.label, "Coming soon");
  assert.equal(ustaad?.cta?.disabled, true);
  assert.equal(crewHandoff("mail", "what does the resume bot do?")?.bot, "darzi");
  assert.equal(crewHandoff("mail", "open Harkara")?.bot, "harkara");
});

test("doing another munshi's job uses the same handoff", () => {
  assert.equal(crewHandoff("mail", "tailor my resume")?.bot, "darzi");
  assert.equal(crewHandoff("mail", "apply on naukri")?.bot, "harkara");
  assert.equal(crewHandoff("mail", "show my tracker")?.bot, "munim");
  assert.equal(crewHandoff("mail", "show naukri emails this month"), null);
  assert.equal(crewHandoff("resume", "tailor my resume"), null);
  assert.equal(crewHandoff("resume", "what does Daakiya do?")?.cta?.label, "Open Daakiya");
  assert.equal(crewHandoff("resume", "what does Daakiya do?")?.cta?.href, "/desk?bot=mail");
  assert.equal(crewHandoff("apply", "what does Munim do?")?.bot, "munim");
  assert.equal(crewHandoff("tracker", "check my mail")?.bot, "daakiya");
  const composed = composeDaakiyaReply({
    text: "what does Darzi do?",
    cue: { kind: "handoff", who: "darzi" },
    gmailConnected: true,
    previousReply: "",
  });
  assert.equal(composed, crewBlurb("darzi"));
  assert.doesNotMatch(composed, CLOSER);
});

test("tell me about yourself is a self-intro on every desk", () => {
  for (const bot of BOTS) {
    const line = crewIntro(bot.id, "Tell me about yourself?");
    assert.ok(line);
    assert.ok(bot.intros.includes(line ?? ""));
    assert.doesNotMatch(line ?? "", CLOSER);
  }
  assert.equal(crewIntro("mail", "what does Darzi do?"), null);
  assert.match(crewIntro("resume", "who are you") ?? "", /Darzi|resume|profile/i);
  assert.doesNotMatch(
    composeDaakiyaReply({ text: "tell me about yourself", cue: { kind: "role" }, gmailConnected: true, previousReply: "" }),
    /outside my desk/i,
  );
});
