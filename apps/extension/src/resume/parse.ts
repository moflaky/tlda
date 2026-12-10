import { LIMITS, normalizeText, resumeHash } from "@tlda/shared";
import { loadPdfjs } from "./pdfjs";

// PRIVACY: resume text stays on this device. It is sent off-device only inside a decode/tailor
// request body (ResumeInput). Never log it, never put it in an error message.

export const RESUME_MAX_BYTES = 2 * 1024 * 1024;

export type ResumeErrorCode = "too_large" | "unsupported_type" | "empty" | "parse_failed";

export class ResumeError extends Error {
  constructor(
    readonly code: ResumeErrorCode,
    message: string,
  ) {
    super(message);
    this.name = "ResumeError";
  }
}

export interface ParsedResume {
  /** Cleaned text, at most LIMITS.resumeMaxChars. */
  text: string;
  /** sha256 hex of normalizeText(text): exactly what the server recomputes. */
  hash: string;
  /** True when the source was longer than LIMITS.resumeMaxChars and was cut. */
  truncated: boolean;
}

const DOCX_MIME = "application/vnd.openxmlformats-officedocument.wordprocessingml.document";

function kindOf(file: File): "pdf" | "docx" | null {
  const name = file.name.toLowerCase();
  if (file.type === "application/pdf" || name.endsWith(".pdf")) return "pdf";
  if (file.type === DOCX_MIME || name.endsWith(".docx")) return "docx";
  return null;
}

async function pdfToText(data: ArrayBuffer): Promise<string> {
  const pdfjs = await loadPdfjs();
  const task = pdfjs.getDocument({ data: new Uint8Array(data) });
  const doc = await task.promise;
  try {
    const pages: string[] = [];
    for (let i = 1; i <= doc.numPages; i++) {
      const content = await (await doc.getPage(i)).getTextContent();
      let out = "";
      for (const item of content.items) {
        if (!("str" in item)) continue;
        out += item.str + (item.hasEOL ? "\n" : "");
      }
      pages.push(out);
    }
    return pages.join("\n");
  } finally {
    await task.destroy();
  }
}

async function docxToText(data: ArrayBuffer): Promise<string> {
  const mammoth = await import("mammoth");
  return (await mammoth.extractRawText({ arrayBuffer: data })).value;
}

function tidy(raw: string): string {
  return raw
    .replace(/\r\n?/g, "\n")
    .replace(/[\p{Cc}\p{Zs}]/gu, (c) => (c === "\n" ? c : " "))
    .replace(/ {2,}/g, " ")
    .replace(/ ?\n ?/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

async function finish(raw: string): Promise<ParsedResume> {
  let text = tidy(raw);
  if (!normalizeText(text)) throw new ResumeError("empty", "No readable text found in the resume.");
  const truncated = text.length > LIMITS.resumeMaxChars;
  if (truncated) text = text.slice(0, LIMITS.resumeMaxChars).trim();
  return { text, hash: await resumeHash(text), truncated };
}

/** Extracts text from a PDF or DOCX in the browser. Rejects files over 2 MB before reading them. */
export async function parseResumeFile(file: File): Promise<ParsedResume> {
  if (file.size > RESUME_MAX_BYTES)
    throw new ResumeError("too_large", "Resume files must be 2 MB or smaller.");
  const kind = kindOf(file);
  if (!kind) throw new ResumeError("unsupported_type", "Upload a PDF or DOCX, or paste the text.");
  let raw: string;
  try {
    const data = await file.arrayBuffer();
    raw = kind === "pdf" ? await pdfToText(data) : await docxToText(data);
  } catch {
    throw new ResumeError(
      "parse_failed",
      "Couldn't read that file. Try another, or paste the text.",
    );
  }
  return finish(raw);
}

/** Paste fallback. */
export function parsePastedText(pasted: string): Promise<ParsedResume> {
  return finish(pasted);
}
