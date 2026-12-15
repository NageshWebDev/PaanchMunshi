if (location.hostname === "localhost" || location.hostname === "127.0.0.1") {
  window.addEventListener("pm-focus-job", (event) => {
    const url = event.detail && event.detail.url;
    if (url) chrome.runtime.sendMessage({ type: "focus", url });
  });
  window.addEventListener("pm-job-sites", (event) => {
    const detail = event.detail || {};
    chrome.runtime.sendMessage({ type: "sites", matches: detail.matches, request: detail.request });
  });
} else if (!globalThis.__jobpilotInstalled) {
  globalThis.__jobpilotInstalled = true;

  const RULES = [
    { test: /e-?mail/i, pick: (profile) => profile.personal.email },
    { test: /phone|mobile|contact number/i, pick: (profile) => profile.personal.phone },
    { test: /linkedin/i, pick: (profile) => profile.personal.linkedin },
    { test: /github/i, pick: (profile) => profile.personal.github },
    { test: /portfolio|website|personal site/i, pick: (profile) => profile.personal.portfolio },
    { test: /current ctc|current salary|present ctc/i, pick: (profile) => profile.screening.currentCtc },
    { test: /expected ctc|expected salary|desired ctc/i, pick: (profile) => profile.screening.expectedCtc },
    { test: /notice/i, pick: (profile) => profile.screening.noticePeriod },
    { test: /total experience|years of experience|work experience/i, pick: (profile) => profile.screening.yearsOfExperience },
    { test: /current company|current employer|present company/i, pick: (profile) => profile.screening.currentCompany },
    { test: /current (title|designation|role)/i, pick: (profile) => profile.screening.currentTitle },
    { test: /preferred location|job location|city|current location|location/i, pick: (profile) => profile.personal.location || (profile.screening.locations || []).join(", ") },
    { test: /full name|^name$|your name|candidate name/i, pick: (profile) => profile.personal.fullName },
  ];

  function platform(host) {
    if (host.includes("linkedin")) return "linkedin";
    if (host.includes("naukri")) return "naukri";
    if (host.includes("instahyre")) return "instahyre";
    if (host.includes("indeed")) return "indeed";
    return "other";
  }

  function text(selectors) {
    for (const selector of selectors) {
      const node = document.querySelector(selector);
      const value = node?.innerText?.trim();
      if (value) return value;
    }
    return "";
  }

  function capture() {
    const host = location.hostname;
    let company = "";
    let role = "";
    let description = "";
    if (host.includes("linkedin")) {
      role = text([".job-details-jobs-unified-top-card__job-title", "h1"]);
      company = text([
        ".job-details-jobs-unified-top-card__company-name",
        ".jobs-unified-top-card__company-name",
      ]);
      description = text(["#job-details", ".jobs-description"]);
    } else if (host.includes("naukri")) {
      role = text(["h1"]);
      company = text([".comp-name", ".jd-header-comp-name"]);
      description = text([".styles_JDC__dang-inner-html", ".job-desc"]);
    } else if (host.includes("instahyre")) {
      role = text(["h1"]);
      company = text([".company-name", ".employer-name"]);
      description = text([".job-description", ".opportunity-description"]);
    } else {
      role = text(["h1"]);
      description = text(["main"]) || document.body.innerText.slice(0, 1500);
    }
    return {
      company,
      role,
      link: location.href,
      description: description.slice(0, 4000),
      platform: platform(host),
    };
  }

  function labelFor(element) {
    const bits = [
      element.getAttribute("aria-label"),
      element.getAttribute("placeholder"),
      element.getAttribute("name"),
      element.id,
    ];
    if (element.id) {
      const label = document.querySelector(`label[for="${CSS.escape(element.id)}"]`);
      if (label) bits.push(label.innerText);
    }
    const wrapping = element.closest("label");
    if (wrapping) bits.push(wrapping.innerText);
    const parent = element.parentElement;
    if (parent) bits.push(parent.innerText?.slice(0, 160));
    return bits.filter(Boolean).join(" ").replace(/\s+/g, " ").slice(0, 240);
  }

  function savedAnswer(label, profile) {
    const question = label.toLowerCase();
    for (const item of profile.screening.otherAnswers || []) {
      const saved = (item.question || "").toLowerCase();
      if (saved && (question.includes(saved) || saved.includes(question.slice(0, 40)))) {
        return item.answer;
      }
    }
    return "";
  }

  function setValue(element, value) {
    const prototype =
      element instanceof HTMLTextAreaElement
        ? HTMLTextAreaElement.prototype
        : HTMLInputElement.prototype;
    const descriptor = Object.getOwnPropertyDescriptor(prototype, "value");
    descriptor?.set?.call(element, value);
    element.dispatchEvent(new Event("input", { bubbles: true }));
    element.dispatchEvent(new Event("change", { bubbles: true }));
  }

  function fillable(element) {
    if (element.disabled || element.readOnly) return false;
    const type = (element.getAttribute("type") || "text").toLowerCase();
    if (["password", "hidden", "file", "submit", "button", "checkbox", "radio", "image"].includes(type)) {
      return false;
    }
    if (/password|otp|cvv|card/i.test(labelFor(element))) return false;
    return element instanceof HTMLInputElement || element instanceof HTMLTextAreaElement;
  }

  function fill(profile) {
    const fields = [...document.querySelectorAll("input, textarea")].filter(fillable);
    let filled = 0;
    let skipped = 0;
    for (const field of fields) {
      if (field.value && field.value.trim()) {
        skipped += 1;
        continue;
      }
      const label = labelFor(field);
      const rule = RULES.find((item) => item.test.test(label));
      const value = (rule ? rule.pick(profile) : "") || savedAnswer(label, profile);
      if (!value) {
        skipped += 1;
        continue;
      }
      setValue(field, value);
      filled += 1;
    }
    showBanner(
      `PaanchMunshi filled ${filled} fields and left ${skipped} blank. Review them, then click the site\u2019s Submit button yourself.`,
    );
    return { filled, skipped };
  }

  function showBanner(message) {
    let banner = document.getElementById("jobpilot-banner");
    if (!banner) {
      banner = document.createElement("div");
      banner.id = "jobpilot-banner";
      banner.style.cssText = [
        "position:fixed",
        "left:16px",
        "right:16px",
        "bottom:16px",
        "z-index:2147483647",
        "background:#1c1915",
        "color:#f6f3ee",
        "padding:12px 14px",
        "border-radius:12px",
        "font:14px/1.4 sans-serif",
        "box-shadow:0 10px 30px rgba(0,0,0,.25)",
      ].join(";");
      document.documentElement.appendChild(banner);
    }
    banner.textContent = message;
  }

  document.addEventListener(
    "submit",
    () => {
      showBanner("You submitted this form. Open PaanchMunshi and press Log application if you want it on the tracker.");
    },
    true,
  );

  const DEMOGRAPHIC = /gender|religion|caste|marital|disability|race|ethnicity|\bage\b|date of birth|dob/i;

  function pageText() {
    return (document.body?.innerText || "").replace(/\s+/g, " ").slice(0, 8000);
  }

  function controls() {
    return [...document.querySelectorAll("button, a")].map((el) => ({
      el,
      text: (el.innerText || "").replace(/\s+/g, " ").trim(),
    }));
  }

  function readJob() {
    const captured = capture();
    const body = pageText();
    const lower = body.toLowerCase();
    const ctc = body.match(/(\d+(?:\.\d+)?)\s*(?:lpa|lakh)/i);
    const appliedControl = controls().some((item) => /^applied$/i.test(item.text));
    return {
      company: captured.company,
      role: captured.role,
      location: text([".loc", ".location", ".styles_jhc__location"]),
      remote: /work from home|\bremote\b/.test(lower),
      ctcText: ctc ? ctc[0] : "",
      description: captured.description,
      external: /apply on company site|apply on company website/.test(lower),
      alreadyApplied: appliedControl,
      loginWall: /\/nlogin|\/login/.test(location.pathname) || /login to apply/.test(lower),
      captcha: Boolean(document.querySelector("iframe[src*='recaptcha'], iframe[src*='hcaptcha'], iframe[src*='captcha']")) || /\bcaptcha\b/.test(lower),
      otp: /one time password|\botp\b/.test(lower),
      siteError: /something went wrong/.test(lower),
      confirmed: appliedControl,
    };
  }

  function optionTexts(element) {
    const group = element.closest("fieldset, [role='radiogroup'], li, div");
    if (!group) return [];
    return [...group.querySelectorAll("label")]
      .map((label) => label.innerText.replace(/\s+/g, " ").trim())
      .filter(Boolean)
      .slice(0, 12);
  }

  function firstUnknown(profile) {
    const fields = [...document.querySelectorAll("input, textarea, select")];
    for (const field of fields) {
      const type = (field.getAttribute("type") || "text").toLowerCase();
      if (["hidden", "submit", "button", "password", "file", "checkbox", "radio"].includes(type)) continue;
      if (field.disabled || (field.value && field.value.trim())) continue;
      const label = labelFor(field);
      if (!label) continue;
      if (DEMOGRAPHIC.test(label)) return { text: label, options: optionTexts(field) };
      const rule = RULES.find((item) => item.test.test(label));
      const value = (rule ? rule.pick(profile) : "") || savedAnswer(label, profile);
      if (!value) return { text: label, options: optionTexts(field) };
    }
    return null;
  }

  function pause(ms) {
    return new Promise((resolve) => setTimeout(resolve, ms));
  }

  async function runApply(profile) {
    const before = readJob();
    await pause(2000 + Math.floor(Math.random() * 3000));
    if (before.siteError) return { outcome: "site_error", company: before.company, role: before.role };
    if (before.external) return { outcome: "skipped", reason: "external apply", company: before.company, role: before.role };
    const button = controls().find((item) => /^apply$/i.test(item.text));
    if (button) button.el.click();
    await pause(1200);
    if (/something went wrong/i.test(pageText())) return { outcome: "site_error", company: before.company, role: before.role };
    fill(profile);
    const unknown = firstUnknown(profile);
    if (unknown) {
      return { outcome: "needs_you", question: unknown.text, options: unknown.options, company: before.company, role: before.role };
    }
    const submit = controls().find((item) => /^(submit|apply)$/i.test(item.text));
    if (submit) submit.el.click();
    await pause(1500);
    if (/something went wrong/i.test(pageText())) return { outcome: "site_error", company: before.company, role: before.role };
    if (controls().some((item) => /^applied$/i.test(item.text)) || /\bsuccessfully applied\b/i.test(pageText())) {
      return { outcome: "applied", company: before.company, role: before.role };
    }
    const later = firstUnknown(profile);
    if (later) return { outcome: "needs_you", question: later.text, options: later.options, company: before.company, role: before.role };
    return { outcome: "blocked", reason: "site error", company: before.company, role: before.role };
  }

  chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
    if (!message?.type) return undefined;
    chrome.storage.local.get(["allowedMatches"], (stored) => {
      if (typeof listAllows === "function" && !listAllows(location.href, stored.allowedMatches)) {
        sendResponse(null);
        return;
      }
      handlePageMessage(message, sendResponse);
    });
    return true;
  });

  function handlePageMessage(message, sendResponse) {
    if (message?.type === "capture") {
      sendResponse(capture());
      return;
    }
    if (message?.type === "fill") {
      sendResponse(fill(message.profile));
      return;
    }
    if (message?.type === "readJob") {
      sendResponse(readJob());
      return;
    }
    if (message?.type === "applyJob") {
      runApply(message.profile).then(sendResponse);
      return true;
    }
    if (message?.type === "focusedQuestion") {
      const element = document.activeElement;
      if (!element || !fillable(element)) {
        sendResponse({ question: "" });
        return;
      }
      sendResponse({ question: labelFor(element) });
      return;
    }
    if (message?.type === "fillFocused") {
      const element = document.activeElement;
      if (element && fillable(element) && message.value) {
        setValue(element, message.value);
        showBanner("PaanchMunshi inserted a profile answer. Read it before you submit.");
        sendResponse({ ok: true });
        return;
      }
      sendResponse({ ok: false });
    }
  }
}
