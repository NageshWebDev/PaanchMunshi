import { jobMailQuery } from "@/lib/mail-query";
import { decryptString, encryptString } from "@/lib/crypto";
import { User } from "@/lib/models";

type GmailUser = {
  _id: { toString(): string };
  email: string;
  gmail?: {
    accessTokenEnc?: string;
    accessTokenIv?: string;
    accessTokenTag?: string;
    refreshTokenEnc?: string;
    refreshTokenIv?: string;
    refreshTokenTag?: string;
    expiresAt?: Date | null;
    email?: string;
  };
};

export type ParsedMessage = {
  id: string;
  threadId: string;
  from: string;
  to: string;
  subject: string;
  snippet: string;
  date: Date;
  body: string;
  rfcMessageId: string;
};

function requiredEnv(name: string) {
  const value = process.env[name];
  if (!value) throw new Error(`${name} is not set`);
  return value;
}

export function parseEmailAddress(value: string) {
  const match = value.match(/<([^>]+)>/);
  return (match?.[1] ?? value).trim();
}

export function isReplyableAddress(value: string) {
  const email = parseEmailAddress(value).toLowerCase();
  return Boolean(email) && !/no-?reply|donotreply|notifications?@/.test(email);
}

async function gmailFetch(accessToken: string, path: string, init?: RequestInit) {
  const response = await fetch(`https://gmail.googleapis.com/gmail/v1/users/me${path}`, {
    ...init,
    headers: {
      Authorization: `Bearer ${accessToken}`,
      "Content-Type": "application/json",
      ...(init?.headers ?? {}),
    },
  });
  if (!response.ok) {
    const detail = await response.text();
    throw new Error(`Gmail ${response.status}: ${detail.slice(0, 300)}`);
  }
  return response.json();
}

export async function getGmailAccessToken(user: GmailUser) {
  const gmail = user.gmail;
  if (!gmail?.refreshTokenEnc || !gmail.refreshTokenIv || !gmail.refreshTokenTag) {
    throw new Error("Gmail is not connected. Sign in with Google again and allow mail access.");
  }
  const refreshToken = decryptString(
    {
      ciphertext: gmail.refreshTokenEnc,
      iv: gmail.refreshTokenIv,
      authTag: gmail.refreshTokenTag,
    },
    "TOKEN_ENCRYPTION_KEY",
  );

  const stillValid =
    gmail.accessTokenEnc &&
    gmail.accessTokenIv &&
    gmail.accessTokenTag &&
    gmail.expiresAt &&
    gmail.expiresAt.getTime() > Date.now() + 60_000;

  if (stillValid) {
    return decryptString(
      {
        ciphertext: gmail.accessTokenEnc!,
        iv: gmail.accessTokenIv!,
        authTag: gmail.accessTokenTag!,
      },
      "TOKEN_ENCRYPTION_KEY",
    );
  }

  const response = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      client_id: requiredEnv("AUTH_GOOGLE_ID"),
      client_secret: requiredEnv("AUTH_GOOGLE_SECRET"),
      refresh_token: refreshToken,
      grant_type: "refresh_token",
    }),
  });
  if (!response.ok) {
    throw new Error("Gmail access expired. Sign in with Google again.");
  }
  const data = (await response.json()) as { access_token: string; expires_in: number };
  const sealed = encryptString(data.access_token, "TOKEN_ENCRYPTION_KEY");
  await User.updateOne(
    { _id: user._id },
    {
      $set: {
        "gmail.accessTokenEnc": sealed.ciphertext,
        "gmail.accessTokenIv": sealed.iv,
        "gmail.accessTokenTag": sealed.authTag,
        "gmail.expiresAt": new Date(Date.now() + data.expires_in * 1000),
      },
    },
  );
  return data.access_token;
}

function header(headers: { name: string; value: string }[] | undefined, name: string) {
  return headers?.find((item) => item.name.toLowerCase() === name.toLowerCase())?.value ?? "";
}

function decodeBase64Url(value: string) {
  return Buffer.from(value, "base64url").toString("utf8");
}

function collectText(part: GmailPart | undefined): string {
  if (!part) return "";
  if (part.mimeType === "text/plain" && part.body?.data) return decodeBase64Url(part.body.data);
  if (part.parts) {
    const plain = part.parts.map((child) => collectText(child)).find(Boolean);
    if (plain) return plain;
  }
  if (part.mimeType === "text/html" && part.body?.data) {
    return decodeBase64Url(part.body.data)
      .replace(/<style[\s\S]*?<\/style>/gi, " ")
      .replace(/<[^>]+>/g, " ")
      .replace(/\s+/g, " ")
      .trim();
  }
  return "";
}

type GmailPart = {
  mimeType?: string;
  body?: { data?: string };
  parts?: GmailPart[];
  headers?: { name: string; value: string }[];
};

type ListFilter = {
  after: Date;
  before?: Date;
  domains?: string[];
  locked?: boolean;
  terms?: string[];
  quiet?: boolean;
};

export function gmailListQuery(afterOrFilter: Date | ListFilter) {
  const filter = afterOrFilter instanceof Date ? { after: afterOrFilter } : afterOrFilter;
  return jobMailQuery(filter);
}

export async function listByQuery(accessToken: string, query: string, maxMessages: number) {
  const ids: string[] = [];
  let estimate = 0;
  let pageToken = "";
  let complete = false;
  while (ids.length < maxMessages) {
    const pageSize = Math.min(100, maxMessages - ids.length);
    const path = `/messages?maxResults=${pageSize}&q=${encodeURIComponent(query)}${
      pageToken ? `&pageToken=${encodeURIComponent(pageToken)}` : ""
    }`;
    const data = (await gmailFetch(accessToken, path)) as {
      messages?: { id: string }[];
      nextPageToken?: string;
      resultSizeEstimate?: number;
    };
    if (!pageToken) estimate = data.resultSizeEstimate ?? 0;
    for (const message of data.messages ?? []) ids.push(message.id);
    if (!data.nextPageToken) {
      complete = true;
      break;
    }
    pageToken = data.nextPageToken;
  }
  return { ids, estimate: Math.max(estimate, ids.length), query, complete };
}

export async function listJobMail(accessToken: string, afterOrFilter: Date | ListFilter, maxMessages: number) {
  return listByQuery(accessToken, gmailListQuery(afterOrFilter), maxMessages);
}

export async function listJobMessageIds(accessToken: string, after: Date, maxMessages: number) {
  const listed = await listJobMail(accessToken, after, maxMessages);
  return listed.ids;
}

export async function getMessageHeaders(accessToken: string, id: string) {
  const data = (await gmailFetch(
    accessToken,
    `/messages/${id}?format=metadata&metadataHeaders=From&metadataHeaders=Subject&metadataHeaders=Auto-Submitted`,
  )) as {
    id: string;
    snippet?: string;
    internalDate?: string;
    payload?: GmailPart;
  };
  const headers = data.payload?.headers;
  return {
    id: data.id,
    from: header(headers, "From"),
    subject: header(headers, "Subject") || "(no subject)",
    snippet: data.snippet ?? "",
    autoSubmitted: header(headers, "Auto-Submitted"),
    date: data.internalDate ? new Date(Number(data.internalDate)).toISOString() : "",
  };
}

export async function getMessage(accessToken: string, id: string): Promise<ParsedMessage> {
  const data = (await gmailFetch(accessToken, `/messages/${id}?format=full`)) as {
    id: string;
    threadId: string;
    snippet?: string;
    internalDate?: string;
    payload?: GmailPart;
  };
  const headers = data.payload?.headers;
  return {
    id: data.id,
    threadId: data.threadId,
    from: header(headers, "From"),
    to: header(headers, "To"),
    subject: header(headers, "Subject"),
    snippet: data.snippet ?? "",
    date: new Date(Number(data.internalDate ?? Date.now())),
    body: collectText(data.payload).slice(0, 8000),
    rfcMessageId: header(headers, "Message-ID"),
  };
}

function encodeSubject(subject: string) {
  if (/^[\x20-\x7E]*$/.test(subject)) return subject;
  return `=?UTF-8?B?${Buffer.from(subject).toString("base64")}?=`;
}

export function encodeRawMessage(input: {
  from: string;
  to: string;
  subject: string;
  body: string;
  inReplyTo?: string;
  references?: string;
}) {
  const lines = [
    `From: ${input.from}`,
    `To: ${input.to}`,
    `Subject: ${encodeSubject(input.subject)}`,
    input.inReplyTo ? `In-Reply-To: ${input.inReplyTo}` : "",
    input.references ? `References: ${input.references}` : "",
    "MIME-Version: 1.0",
    "Content-Type: text/plain; charset=utf-8",
    "",
    input.body,
  ].filter((line) => line !== "");
  return Buffer.from(lines.join("\r\n")).toString("base64url");
}

export async function createGmailDraft(
  accessToken: string,
  raw: string,
  threadId: string,
) {
  const data = (await gmailFetch(accessToken, "/drafts", {
    method: "POST",
    body: JSON.stringify({ message: { raw, threadId } }),
  })) as { id: string };
  return data.id;
}

export async function sendGmailDraft(accessToken: string, draftId: string) {
  await gmailFetch(accessToken, "/drafts/send", {
    method: "POST",
    body: JSON.stringify({ id: draftId }),
  });
}

export async function deleteGmailDraft(accessToken: string, draftId: string) {
  await fetch(`https://gmail.googleapis.com/gmail/v1/users/me/drafts/${draftId}`, {
    method: "DELETE",
    headers: { Authorization: `Bearer ${accessToken}` },
  });
}

/** Sends through the drafts API so gmail.compose is enough. Call this only after the user clicks send. */
export async function sendGmailMessage(
  accessToken: string,
  raw: string,
  threadId?: string,
) {
  const draft = (await gmailFetch(accessToken, "/drafts", {
    method: "POST",
    body: JSON.stringify({ message: { raw, threadId } }),
  })) as { id: string };
  await gmailFetch(accessToken, "/drafts/send", {
    method: "POST",
    body: JSON.stringify({ id: draft.id }),
  });
}
