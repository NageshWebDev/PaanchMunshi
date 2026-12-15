const $ = (id) => document.getElementById(id);
const status = $("status");

function say(message) {
  status.textContent = message;
}

async function loadSettings() {
  const stored = await chrome.storage.local.get(["token", "pendingOrigins"]);
  $("token").value = stored.token || "";
  const pending = Array.isArray(stored.pendingOrigins) ? stored.pendingOrigins : [];
  $("allow").hidden = pending.length === 0;
}

$("allow").addEventListener("click", async () => {
  const stored = await chrome.storage.local.get(["pendingOrigins"]);
  const origins = Array.isArray(stored.pendingOrigins) ? stored.pendingOrigins : [];
  if (!origins.length) return;
  const granted = await chrome.permissions.request({ origins });
  if (!granted) {
    say("Company site stays off until Chrome allows it.");
    return;
  }
  await chrome.storage.local.set({ pendingOrigins: [] });
  $("allow").hidden = true;
  await chrome.runtime.sendMessage({ type: "syncSites" });
  say("Company site allowed.");
});

async function api(path, init) {
  const stored = await chrome.storage.local.get(["token"]);
  const base = JOBPILOT_API_BASE.replace(/\/$/, "");
  if (!stored.token) throw new Error("Add the extension token from PaanchMunshi settings.");
  const response = await fetch(`${base}${path}`, {
    ...init,
    headers: {
      Authorization: `Bearer ${stored.token}`,
      "Content-Type": "application/json",
      ...(init?.headers ?? {}),
    },
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error || "PaanchMunshi request failed.");
  return data;
}

async function activeTab() {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (!tab?.id) throw new Error("No active tab.");
  return tab;
}

async function withPage(message) {
  const tab = await activeTab();
  try {
    return await chrome.tabs.sendMessage(tab.id, message);
  } catch {
    await chrome.scripting.executeScript({ target: { tabId: tab.id }, files: ["match.js", "content.js"] });
    return chrome.tabs.sendMessage(tab.id, message);
  }
}

$("save").addEventListener("click", async () => {
  const token = $("token").value.trim();
  await chrome.storage.local.set({ token });
  say("Token saved.");
});

$("capture").addEventListener("click", async () => {
  try {
    const job = await withPage({ type: "capture" });
    $("company").value = job.company || "";
    $("role").value = job.role || "";
    $("link").value = job.link || "";
    $("platform").value = job.platform || "other";
    say(job.company ? "Job details read from the page." : "Could not find a company. Fill it in.");
  } catch (error) {
    say(error.message);
  }
});

$("fill").addEventListener("click", async () => {
  try {
    const { profile } = await api("/api/extension", { method: "GET" });
    const result = await withPage({ type: "fill", profile });
    say(`Filled ${result.filled} fields. ${result.skipped} left blank. You click Submit.`);
  } catch (error) {
    say(error.message);
  }
});

$("suggest").addEventListener("click", async () => {
  try {
    const question = await withPage({ type: "focusedQuestion" });
    if (!question?.question) {
      say("Click a form field on the page first.");
      return;
    }
    const { answer } = await api("/api/extension", {
      method: "POST",
      body: JSON.stringify({ action: "answer", question: question.question }),
    });
    if (!answer.grounded || !answer.answer) {
      say(answer.missing || "That answer is not in your profile.");
      return;
    }
    await withPage({ type: "fillFocused", value: answer.answer });
    say("Suggested an answer from your profile. Check it before you submit.");
  } catch (error) {
    say(error.message);
  }
});

$("log").addEventListener("click", async () => {
  try {
    const company = $("company").value.trim();
    const role = $("role").value.trim();
    if (!company || !role) {
      say("Company and role are required.");
      return;
    }
    await api("/api/extension", {
      method: "POST",
      body: JSON.stringify({
        action: "log",
        application: {
          company,
          role,
          platform: $("platform").value,
          link: $("link").value.trim(),
          notes: "Logged from the extension after you submitted.",
        },
      }),
    });
    say("Logged on your tracker.");
  } catch (error) {
    say(error.message);
  }
});

loadSettings();
