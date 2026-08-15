/**
 * 附件分类与读写小工具。
 * 纯函数为主，方便 Node smoke 测试；浏览器 API 做成可注入。
 */
import type { FileUIPart } from "../types";

export type AttachmentKind = "txt" | "image" | "pdf" | "other";

export const DEFAULT_ATTACHMENT_ACCEPT =
  "image/png,image/jpeg,image/gif,image/webp,.txt,text/plain,.pdf,application/pdf";

export const DEFAULT_MAX_ATTACHMENT_BYTES = 8 * 1024 * 1024;
export const DEFAULT_MAX_ATTACHMENT_COUNT = 8;

export function classifyFile(mediaType: string, filename = ""): AttachmentKind {
  const mime = mediaType.toLowerCase();
  const name = filename.toLowerCase();
  if (mime.startsWith("image/") || /\.(png|jpe?g|gif|webp|svg)$/i.test(name)) {
    return "image";
  }
  if (mime === "application/pdf" || name.endsWith(".pdf")) return "pdf";
  if (mime === "text/plain" || mime === "text/markdown" || /\.txt$/i.test(name)) {
    return "txt";
  }
  return "other";
}

export function isAllowedAttachment(mediaType: string, filename = ""): boolean {
  return classifyFile(mediaType, filename) !== "other";
}

export function guessMediaType(file: { type?: string; name: string }): string {
  if (file.type) return file.type;
  const name = file.name.toLowerCase();
  if (name.endsWith(".txt")) return "text/plain";
  if (name.endsWith(".pdf")) return "application/pdf";
  if (name.endsWith(".png")) return "image/png";
  if (name.endsWith(".jpg") || name.endsWith(".jpeg")) return "image/jpeg";
  if (name.endsWith(".gif")) return "image/gif";
  if (name.endsWith(".webp")) return "image/webp";
  return "application/octet-stream";
}

export function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function toFileUIPart(
  file: { name: string; type?: string },
  url: string,
): FileUIPart {
  return {
    type: "file",
    mediaType: guessMediaType({ type: file.type, name: file.name }),
    filename: file.name,
    url,
  };
}

export async function readBlobAsDataURL(
  file: Blob,
  readAsDataURL?: (file: Blob) => Promise<string>,
): Promise<string> {
  if (readAsDataURL) return readAsDataURL(file);
  if (typeof FileReader === "undefined") {
    const buffer = new Uint8Array(await file.arrayBuffer());
    let binary = "";
    for (const byte of buffer) binary += String.fromCharCode(byte);
    const base64 = btoa(binary);
    const mediaType = file.type || "application/octet-stream";
    return `data:${mediaType};base64,${base64}`;
  }
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result ?? ""));
    reader.onerror = () => reject(reader.error ?? new Error("读取文件失败"));
    reader.readAsDataURL(file);
  });
}

export async function readBlobAsText(file: Blob): Promise<string> {
  if (typeof file.text === "function") return file.text();
  const buffer = await file.arrayBuffer();
  return new TextDecoder().decode(buffer);
}

export async function decodeFilePartText(url: string): Promise<string> {
  if (url.startsWith("data:")) {
    const comma = url.indexOf(",");
    if (comma < 0) return "";
    const meta = url.slice(5, comma);
    const data = url.slice(comma + 1);
    if (meta.includes(";base64")) {
      const binary = atob(data);
      const bytes = Uint8Array.from(binary, (ch) => ch.charCodeAt(0));
      return new TextDecoder().decode(bytes);
    }
    return decodeURIComponent(data);
  }
  const response = await fetch(url);
  return response.text();
}
