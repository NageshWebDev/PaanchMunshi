import { createCipheriv, createDecipheriv, createHash, randomBytes } from "crypto";

function keyFor(envName: string) {
  const secret = process.env[envName];
  if (!secret) {
    throw new Error(`${envName} is not set`);
  }
  return createHash("sha256").update(secret).digest();
}

export function encryptString(value: string, envName: string) {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", keyFor(envName), iv);
  const ciphertext = Buffer.concat([cipher.update(value, "utf8"), cipher.final()]);
  const authTag = cipher.getAuthTag();
  return {
    ciphertext: ciphertext.toString("base64"),
    iv: iv.toString("base64"),
    authTag: authTag.toString("base64"),
  };
}

export function decryptString(
  payload: { ciphertext: string; iv: string; authTag: string },
  envName: string,
) {
  const decipher = createDecipheriv(
    "aes-256-gcm",
    keyFor(envName),
    Buffer.from(payload.iv, "base64"),
  );
  decipher.setAuthTag(Buffer.from(payload.authTag, "base64"));
  const plain = Buffer.concat([
    decipher.update(Buffer.from(payload.ciphertext, "base64")),
    decipher.final(),
  ]);
  return plain.toString("utf8");
}

export function encryptBytes(bytes: Buffer, envName = "FILE_ENCRYPTION_KEY") {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", keyFor(envName), iv);
  const ciphertext = Buffer.concat([cipher.update(bytes), cipher.final()]);
  return { ciphertext, iv: iv.toString("base64"), authTag: cipher.getAuthTag().toString("base64") };
}

export function decryptBytes(
  ciphertext: Buffer,
  iv: string,
  authTag: string,
  envName = "FILE_ENCRYPTION_KEY",
) {
  const decipher = createDecipheriv(
    "aes-256-gcm",
    keyFor(envName),
    Buffer.from(iv, "base64"),
  );
  decipher.setAuthTag(Buffer.from(authTag, "base64"));
  return Buffer.concat([decipher.update(ciphertext), decipher.final()]);
}

const EXTENSION_TOKEN_MS = 30 * 24 * 60 * 60 * 1000;

export function newExtensionToken(now = new Date()) {
  const token = `jp_${randomBytes(24).toString("base64url")}`;
  return { token, hash: tokenHash(token), expiresAt: new Date(now.getTime() + EXTENSION_TOKEN_MS) };
}

export function tokenHash(token: string) {
  return createHash("sha256").update(token).digest("hex");
}
