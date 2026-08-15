/**
 * useAttachment —— 输入区待发送附件的本地状态机。
 *
 * 这是 UI 态，不是消息真相：
 *   File[] → uploading → uploaded(FileUIPart) / error
 * 发送成功后由 PromptInput 取出 readyParts 交给 runtime.send，然后 clear()。
 *
 * 默认「上传」只是把文件转成 data URL（对齐 AI SDK FileUIPart.url）。
 * 真实 OSS / 分片上传由业务系统注入 options.upload。
 *
 * 文件名含 fail（不区分大小写）时默认上传会失败，方便演示重试。
 */
import { computed, getCurrentInstance, onBeforeUnmount, shallowRef, type Ref } from "vue";
import type { FileUIPart } from "../types";
import {
  DEFAULT_MAX_ATTACHMENT_BYTES,
  DEFAULT_MAX_ATTACHMENT_COUNT,
  classifyFile,
  formatFileSize,
  isAllowedAttachment,
  guessMediaType,
  readBlobAsDataURL,
  readBlobAsText,
  toFileUIPart,
} from "../utils/file";

export type AttachmentStatus = "uploading" | "uploaded" | "error";

export interface PendingAttachment {
  id: string;
  filename: string;
  mediaType: string;
  size: number;
  status: AttachmentStatus;
  progress: number;
  errorText?: string;
  previewUrl?: string;
  previewText?: string;
  part?: FileUIPart;
}

export interface AttachmentUploadContext {
  signal: AbortSignal;
  onProgress: (percent: number) => void;
}

export interface UseAttachmentOptions {
  maxSizeBytes?: number;
  maxCount?: number;
  upload?: (file: File, ctx: AttachmentUploadContext) => Promise<FileUIPart>;
  readAsDataURL?: (file: Blob) => Promise<string>;
  createObjectURL?: (blob: Blob) => string;
  revokeObjectURL?: (url: string) => void;
  nowId?: () => string;
}

export interface ChatAttachment {
  items: Ref<PendingAttachment[]>;
  addFiles: (files: FileList | File[]) => Promise<void>;
  remove: (id: string) => void;
  retry: (id: string) => Promise<void>;
  cancel: (id: string) => void;
  clear: () => void;
  readyParts: Ref<FileUIPart[]>;
  isBusy: Ref<boolean>;
}

interface InternalItem extends PendingAttachment {
  file: File;
  abort?: AbortController;
}

export function useAttachment(options: UseAttachmentOptions = {}): ChatAttachment {
  const maxSizeBytes = options.maxSizeBytes ?? DEFAULT_MAX_ATTACHMENT_BYTES;
  const maxCount = options.maxCount ?? DEFAULT_MAX_ATTACHMENT_COUNT;
  const createObjectURL =
    options.createObjectURL ??
    ((blob: Blob) =>
      typeof URL !== "undefined" && URL.createObjectURL
        ? URL.createObjectURL(blob)
        : "");
  const revokeObjectURL =
    options.revokeObjectURL ??
    ((url: string) => {
      if (url.startsWith("blob:") && typeof URL !== "undefined" && URL.revokeObjectURL) {
        URL.revokeObjectURL(url);
      }
    });
  const nowId = options.nowId ?? genId;
  const upload = options.upload ?? defaultUpload;

  const internals = shallowRef<InternalItem[]>([]);
  const items = computed(() =>
    internals.value.map(({ file: _file, abort: _abort, ...publicItem }) => publicItem),
  );
  const readyParts = computed(() =>
    internals.value
      .filter((item) => item.status === "uploaded" && item.part)
      .map((item) => item.part!),
  );
  const isBusy = computed(() => internals.value.some((item) => item.status === "uploading"));

  async function addFiles(files: FileList | File[]) {
    const incoming = Array.from(files);
    for (const file of incoming) {
      if (internals.value.length >= maxCount) break;
      const mediaType = guessMediaType(file);
      const id = nowId();
      const previewUrl = createPreviewUrl(file, mediaType);
      const previewText = await maybeReadTextPreview(file, mediaType);
      const next: InternalItem = {
        id,
        file,
        filename: file.name,
        mediaType,
        size: file.size,
        status: "uploading",
        progress: 0,
        previewUrl,
        previewText,
      };

      if (!isAllowedAttachment(mediaType, file.name)) {
        next.status = "error";
        next.errorText = "仅支持 txt、图片、PDF";
        internals.value = [...internals.value, next];
        continue;
      }
      if (file.size > maxSizeBytes) {
        next.status = "error";
        next.errorText = `文件过大（上限 ${formatFileSize(maxSizeBytes)}）`;
        internals.value = [...internals.value, next];
        continue;
      }

      internals.value = [...internals.value, next];
      void runUpload(id);
    }
  }

  async function runUpload(id: string) {
    const current = internals.value.find((item) => item.id === id);
    if (!current) return;
    current.abort?.abort();
    const abort = new AbortController();
    patch(id, { status: "uploading", progress: 0, errorText: undefined, abort });

    try {
      const part = await upload(current.file, {
        signal: abort.signal,
        onProgress: (percent) => patch(id, { progress: clampPercent(percent) }),
      });
      if (abort.signal.aborted) return;
      patch(id, { status: "uploaded", progress: 100, part, abort: undefined });
    } catch (error) {
      if (isAbortError(error)) {
        patch(id, { status: "error", errorText: "已取消", abort: undefined });
        return;
      }
      const message = error instanceof Error ? error.message : String(error);
      patch(id, { status: "error", errorText: message, abort: undefined });
    }
  }

  function remove(id: string) {
    const current = internals.value.find((item) => item.id === id);
    current?.abort?.abort();
    if (current?.previewUrl) revokeObjectURL(current.previewUrl);
    internals.value = internals.value.filter((item) => item.id !== id);
  }

  function retry(id: string) {
    const current = internals.value.find((item) => item.id === id);
    if (!current || current.status === "uploading") return Promise.resolve();
    return runUpload(id);
  }

  function cancel(id: string) {
    const current = internals.value.find((item) => item.id === id);
    current?.abort?.abort();
  }

  function clear() {
    for (const item of internals.value) {
      item.abort?.abort();
      if (item.previewUrl) revokeObjectURL(item.previewUrl);
    }
    internals.value = [];
  }

  function patch(id: string, partial: Partial<InternalItem>) {
    internals.value = internals.value.map((item) =>
      item.id === id ? { ...item, ...partial } : item,
    );
  }

  function createPreviewUrl(file: File, mediaType: string): string | undefined {
    const kind = classifyFile(mediaType, file.name);
    if (kind === "image" || kind === "pdf") {
      const url = createObjectURL(file);
      return url || undefined;
    }
    return undefined;
  }

  async function maybeReadTextPreview(file: File, mediaType: string): Promise<string | undefined> {
    if (classifyFile(mediaType, file.name) !== "txt") return undefined;
    try {
      const text = await readBlobAsText(file);
      const trimmed = text.trim();
      return trimmed.length > 160 ? `${trimmed.slice(0, 160)}…` : trimmed;
    } catch {
      return undefined;
    }
  }

  async function defaultUpload(
    file: File,
    ctx: AttachmentUploadContext,
  ): Promise<FileUIPart> {
    for (const percent of [20, 45, 70, 90]) {
      if (ctx.signal.aborted) throw abortError();
      ctx.onProgress(percent);
      await sleep(40);
    }
    if (/fail/i.test(file.name)) {
      throw new Error("模拟上传失败，请重试");
    }
    const url = await readBlobAsDataURL(file, options.readAsDataURL);
    ctx.onProgress(100);
    return toFileUIPart(file, url);
  }

  if (getCurrentInstance()) {
    onBeforeUnmount(clear);
  }

  return {
    items: items as unknown as Ref<PendingAttachment[]>,
    addFiles,
    remove,
    retry,
    cancel,
    clear,
    readyParts: readyParts as unknown as Ref<FileUIPart[]>,
    isBusy: isBusy as unknown as Ref<boolean>,
  };
}

function clampPercent(value: number): number {
  return Math.max(0, Math.min(100, Math.round(value)));
}

function isAbortError(error: unknown): boolean {
  return error instanceof DOMException
    ? error.name === "AbortError"
    : error instanceof Error && error.name === "AbortError";
}

function abortError(): DOMException | Error {
  if (typeof DOMException !== "undefined") {
    return new DOMException("Aborted", "AbortError");
  }
  const error = new Error("Aborted");
  error.name = "AbortError";
  return error;
}

function sleep(ms: number) {
  return new Promise<void>((resolve) => setTimeout(resolve, ms));
}

function genId(): string {
  return typeof crypto !== "undefined" && crypto.randomUUID
    ? crypto.randomUUID()
    : `att-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}
