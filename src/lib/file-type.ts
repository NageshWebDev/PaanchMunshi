export type AllowedFileKind = "pdf" | "docx" | "png" | "jpg";

const KINDS: Record<AllowedFileKind, string> = {
  pdf: "application/pdf",
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  png: "image/png",
  jpg: "image/jpeg",
};

export function detectAllowedFile(bytes: Buffer): { kind: AllowedFileKind; mime: string } | null {
  if (bytes.length >= 5 && bytes.subarray(0, 5).toString("latin1") === "%PDF-") {
    return { kind: "pdf", mime: KINDS.pdf };
  }
  if (bytes.length >= 8 && bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47) {
    return { kind: "png", mime: KINDS.png };
  }
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return { kind: "jpg", mime: KINDS.jpg };
  }
  if (bytes.length >= 4 && bytes[0] === 0x50 && bytes[1] === 0x4b && bytes[2] === 0x03 && bytes[3] === 0x04) {
    const head = bytes.subarray(0, Math.min(bytes.length, 8192)).toString("latin1");
    if (head.includes("word/")) return { kind: "docx", mime: KINDS.docx };
  }
  return null;
}
