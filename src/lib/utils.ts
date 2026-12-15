function pushClass(value: unknown, out: string[]) {
  if (!value) return;
  if (typeof value === "string" || typeof value === "number") {
    out.push(String(value));
    return;
  }
  if (Array.isArray(value)) {
    for (const item of value) pushClass(item, out);
    return;
  }
  if (typeof value === "object") {
    for (const [key, on] of Object.entries(value as Record<string, unknown>)) {
      if (on) out.push(key);
    }
  }
}

export function cn(...inputs: unknown[]) {
  const out: string[] = [];
  for (const input of inputs) pushClass(input, out);
  return out.join(" ");
}
