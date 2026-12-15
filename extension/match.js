function patternMatches(url, pattern) {
  let parsed;
  try {
    parsed = new URL(url);
  } catch {
    return false;
  }
  const match = /^(\*|https?):\/\/(\*|[^/]+)(\/.*)$/.exec(pattern);
  if (!match) return false;
  const scheme = match[1];
  const host = match[2];
  const path = match[3];
  if (scheme !== "*" && `${scheme}:` !== parsed.protocol) return false;
  if (host === "*") {
    // Any host.
  } else if (host.startsWith("*.")) {
    const rest = host.slice(2);
    if (parsed.hostname !== rest && !parsed.hostname.endsWith(`.${rest}`)) return false;
  } else if (parsed.hostname !== host) {
    return false;
  }
  const source = `^${path.replace(/[.+?^${}()|[\]\\]/g, "\\$&").replace(/\*/g, ".*")}$`;
  return new RegExp(source).test(parsed.pathname || "/");
}

function listAllows(url, list) {
  if (!Array.isArray(list)) return true;
  return list.some((pattern) => patternMatches(url, pattern));
}
