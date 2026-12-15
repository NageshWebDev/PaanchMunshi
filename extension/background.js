importScripts("config.js", "match.js");

const ALARM = "harkara-apply";

async function api(path, init) {
  const stored = await chrome.storage.local.get(["token"]);
  const base = JOBPILOT_API_BASE.replace(/\/$/, "");
  if (!stored.token) throw new Error("Missing extension token.");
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

function keepAwake(on) {
  if (!chrome.power) return;
  if (on) chrome.power.requestKeepAwake("system");
  else chrome.power.releaseKeepAwake();
}

function waitTab(tabId) {
  return new Promise((resolve) => {
    const timer = setTimeout(done, 20000);
    function done() {
      clearTimeout(timer);
      chrome.tabs.onUpdated.removeListener(onUpdated);
      resolve();
    }
    function onUpdated(id, info) {
      if (id === tabId && info.status === "complete") done();
    }
    chrome.tabs.onUpdated.addListener(onUpdated);
  });
}

let running = false;

async function runBatch() {
  if (running) return;
  running = true;
  try {
    const stored = await chrome.storage.local.get(["token"]);
    if (!stored.token) return;
    const next = await api("/api/extension/apply");
    if (!next.job) return;
    const allowed = await chrome.storage.local.get(["allowedMatches"]);
    if (!listAllows(next.job.url, allowed.allowedMatches)) {
      await api("/api/extension/apply", {
        method: "POST",
        body: JSON.stringify({
          jobId: next.job.id,
          phase: "result",
          outcome: "skipped",
          reason: "This site is turned off.",
        }),
      });
      return;
    }
    keepAwake(true);
    const tab = await chrome.tabs.create({ url: next.job.url, active: false });
    await waitTab(tab.id);
    await chrome.scripting.executeScript({ target: { tabId: tab.id }, files: ["match.js", "content.js"] });
    const snapshot = await chrome.tabs.sendMessage(tab.id, { type: "readJob" });
    const decision = await api("/api/extension/apply", {
      method: "POST",
      body: JSON.stringify({ jobId: next.job.id, phase: "read", tabId: tab.id, snapshot }),
    });
    const tabs = await chrome.storage.local.get(["harkaraTab"]);
    await chrome.storage.local.set({ harkaraTab: { ...(tabs.harkaraTab ?? {}), [next.job.url]: tab.id } });
    if (decision.action !== "apply") return;
    const { profile } = await api("/api/extension");
    const result = await chrome.tabs.sendMessage(tab.id, { type: "applyJob", profile });
    await api("/api/extension/apply", {
      method: "POST",
      body: JSON.stringify({
        jobId: next.job.id,
        phase: "result",
        outcome: result.outcome,
        reason: result.reason,
        question: result.question,
        options: result.options,
        company: result.company,
        role: result.role,
      }),
    });
  } catch (error) {
    console.error("[harkara]", error);
  } finally {
    keepAwake(false);
    running = false;
  }
}

async function focusUrl(url) {
  const stored = await chrome.storage.local.get(["harkaraTab"]);
  const tabId = stored.harkaraTab?.[url];
  if (typeof tabId === "number") {
    try {
      const tab = await chrome.tabs.get(tabId);
      await chrome.tabs.update(tab.id, { active: true });
      if (tab.windowId) await chrome.windows.update(tab.windowId, { focused: true });
      return;
    } catch {
      // The tab was closed. Open the job again below.
    }
  }
  await chrome.tabs.create({ url, active: true });
}

const APPLY_SCRIPT = "pm-apply";

async function grantedMatches(matches) {
  const usable = [];
  for (const pattern of matches) {
    try {
      if (await chrome.permissions.contains({ origins: [pattern] })) usable.push(pattern);
    } catch {
      // Skip a pattern Chrome will not register.
    }
  }
  return usable;
}

async function applyMatches(matches) {
  const usable = await grantedMatches(matches);
  await chrome.storage.local.set({ allowedMatches: usable });
  try {
    await chrome.scripting.unregisterContentScripts({ ids: [APPLY_SCRIPT] });
  } catch {
    // Nothing was registered yet.
  }
  if (!usable.length) return;
  await chrome.scripting.registerContentScripts([
    {
      id: APPLY_SCRIPT,
      matches: usable,
      js: ["match.js", "content.js"],
      runAt: "document_idle",
      persistAcrossSessions: true,
    },
  ]);
}

async function syncFromApi() {
  const stored = await chrome.storage.local.get(["token"]);
  if (!stored.token) return;
  const data = await api("/api/extension/sites");
  await applyMatches(Array.isArray(data.matches) ? data.matches : []);
}

async function applySites(message) {
  const request = Array.isArray(message.request) ? message.request.filter(Boolean) : [];
  if (request.length) {
    try {
      const granted = await chrome.permissions.request({ origins: request });
      const stored = await chrome.storage.local.get(["pendingOrigins"]);
      const pending = new Set(Array.isArray(stored.pendingOrigins) ? stored.pendingOrigins : []);
      for (const origin of request) {
        if (granted) pending.delete(origin);
        else pending.add(origin);
      }
      await chrome.storage.local.set({ pendingOrigins: [...pending] });
    } catch {
      const stored = await chrome.storage.local.get(["pendingOrigins"]);
      const pending = new Set([...(Array.isArray(stored.pendingOrigins) ? stored.pendingOrigins : []), ...request]);
      await chrome.storage.local.set({ pendingOrigins: [...pending] });
    }
  }
  if (Array.isArray(message.matches)) await applyMatches(message.matches);
}

chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  if (message?.type === "focus" && message.url) {
    focusUrl(message.url).then(() => sendResponse({ ok: true }));
    return true;
  }
  if (message?.type === "sites") {
    applySites(message)
      .then(() => sendResponse({ ok: true }))
      .catch((error) => sendResponse({ ok: false, error: error instanceof Error ? error.message : "Could not update sites." }));
    return true;
  }
  if (message?.type === "syncSites") {
    syncFromApi()
      .then(() => sendResponse({ ok: true }))
      .catch((error) => sendResponse({ ok: false, error: error instanceof Error ? error.message : "Could not update sites." }));
    return true;
  }
  return undefined;
});

chrome.alarms.onAlarm.addListener((alarm) => {
  if (alarm.name === ALARM) {
    syncFromApi().catch((error) => console.error("[harkara]", error));
    runBatch();
  }
});

chrome.runtime.onStartup.addListener(() => {
  syncFromApi().catch((error) => console.error("[harkara]", error));
  runBatch();
});

chrome.runtime.onInstalled.addListener(() => {
  chrome.alarms.create(ALARM, { periodInMinutes: 1 });
  syncFromApi().catch((error) => console.error("[harkara]", error));
  runBatch();
});
