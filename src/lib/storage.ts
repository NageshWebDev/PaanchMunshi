import { randomUUID } from "crypto";
import { mkdir, readFile, unlink, writeFile } from "fs/promises";
import path from "path";
import { decryptBytes, encryptBytes } from "@/lib/crypto";
import { connectDB } from "@/lib/db";
import { StoredFile } from "@/lib/models";

// Local stand-in for the private bucket. Ciphertext only; filename, mime,
// size, iv, and authTag stay on the StoredFile document in Mongo.
const LOCAL_ROOT = path.join(process.cwd(), "data", "private");

function localPath(key: string) {
  const root = path.resolve(LOCAL_ROOT);
  const resolved = path.resolve(root, key);
  if (resolved !== root && !resolved.startsWith(root + path.sep)) {
    throw new Error("Stored file key is outside the local directory");
  }
  return resolved;
}

async function writeLocal(key: string, body: Buffer) {
  const file = localPath(key);
  await mkdir(path.dirname(file), { recursive: true });
  await writeFile(file, body);
}

async function readLocal(key: string) {
  return readFile(localPath(key));
}

async function deleteLocal(key: string) {
  await unlink(localPath(key)).catch((error: NodeJS.ErrnoException) => {
    if (error.code !== "ENOENT") throw error;
  });
}

/*
S3 is paused while the app runs locally. Restore this client and swap the
writeLocal / readLocal / deleteLocal calls below for the commented sends.

import { DeleteObjectCommand, GetObjectCommand, PutObjectCommand, S3Client } from "@aws-sdk/client-s3";

function client() {
  const accessKeyId = process.env.S3_ACCESS_KEY_ID;
  const secretAccessKey = process.env.S3_SECRET_ACCESS_KEY;
  const bucket = process.env.S3_BUCKET;
  if (!accessKeyId || !secretAccessKey || !bucket) {
    throw new Error("S3_BUCKET, S3_ACCESS_KEY_ID, and S3_SECRET_ACCESS_KEY are required");
  }
  return {
    bucket,
    s3: new S3Client({
      region: process.env.S3_REGION || "auto",
      endpoint: process.env.S3_ENDPOINT || undefined,
      forcePathStyle: process.env.S3_FORCE_PATH_STYLE === "true",
      credentials: { accessKeyId, secretAccessKey },
    }),
  };
}
*/

export async function storePrivateFile(input: {
  userId: string;
  filename: string;
  mime: string;
  bytes: Buffer;
  kind: "resume" | "certificate" | "export";
}) {
  await connectDB();
  const { ciphertext, iv, authTag } = encryptBytes(input.bytes);
  const key = `users/${input.userId}/${input.kind}/${randomUUID()}.bin`;
  await writeLocal(key, ciphertext);
  // const { s3, bucket } = client();
  // await s3.send(
  //   new PutObjectCommand({
  //     Bucket: bucket,
  //     Key: key,
  //     Body: ciphertext,
  //     ContentType: "application/octet-stream",
  //   }),
  // );
  const doc = await StoredFile.create({
    userId: input.userId,
    key,
    filename: input.filename,
    mime: input.mime,
    size: input.bytes.length,
    kind: input.kind,
    iv,
    authTag,
  });
  return doc;
}

export async function deletePrivateFile(fileId: string) {
  await connectDB();
  const doc = await StoredFile.findById(fileId);
  if (!doc) return;
  await deleteLocal(doc.key);
  // const { s3, bucket } = client();
  // await s3.send(new DeleteObjectCommand({ Bucket: bucket, Key: doc.key }));
  await doc.deleteOne();
}

export async function readPrivateFile(userId: string, fileId: string) {
  await connectDB();
  const doc = await StoredFile.findOne({ _id: fileId, userId });
  if (!doc) return null;
  const ciphertext = await readLocal(doc.key);
  // const { s3, bucket } = client();
  // const response = await s3.send(new GetObjectCommand({ Bucket: bucket, Key: doc.key }));
  // const body = response.Body;
  // if (!body) throw new Error("Stored object was empty");
  // const ciphertext = Buffer.from(await body.transformToByteArray());
  const bytes = decryptBytes(ciphertext, doc.iv, doc.authTag);
  return { doc, bytes };
}
