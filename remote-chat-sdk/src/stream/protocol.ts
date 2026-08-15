/**
 * 协议归一化层 —— 把上游 SSE 事件映射成 SDK 内部的 ChatStreamEvent。
 *
 * 上游有两种形态：
 * - AI SDK UI message stream：text-delta { id, delta }、tool-input-start 等
 * - AG-UI / 自定义协议：事件本身已经带 messageId，原样透传
 *
 * 关键设计：AI SDK 的事件 id 是 part id（text-xxx），而 SDK 的 ChatStreamEvent
 * 按消息维度归约，所以归一化时用 ctx.messageId 补齐消息归属。
 */
import type {
  ChatStreamEvent,
  SourceDocumentUIPart,
  SourceUrlUIPart,
} from "../types";

export interface StreamNormalizeContext {
  /** 当前正在流式生成的 assistant 消息 id，用来补齐 AI SDK 事件的 messageId */
  messageId: string;
}

/** 把一条上游事件归一化成 0..n 条 ChatStreamEvent。 */
export function normalizeUiMessageEvent(
  event: unknown,
  ctx: StreamNormalizeContext,
): ChatStreamEvent[] {
  if (!isRecord(event) || typeof event.type !== "string") {
    return [];
  }

  // AG-UI 风格事件已经带 messageId，直接透传（双重协议兼容）
  if (typeof event.messageId === "string" && isChatStreamEventType(event.type)) {
    return [event as unknown as ChatStreamEvent];
  }

  switch (event.type) {
    case "text-delta":
      return [
        {
          type: "text-delta",
          messageId: ctx.messageId,
          delta: asString(event.delta, ""),
        },
      ];
    case "text-end":
      return [{ type: "done", messageId: ctx.messageId }];
    case "reasoning-delta":
      return [
        {
          type: "reasoning-delta",
          messageId: ctx.messageId,
          delta: asString(event.delta, ""),
        },
      ];
    case "reasoning-end":
      return [];
    case "tool-input-start":
      return [
        {
          type: "tool-call-start",
          messageId: ctx.messageId,
          toolCallId: asString(event.toolCallId, ""),
          toolName: asString(event.toolName, ""),
          args: "",
        },
      ];
    case "tool-input-delta":
      return [
        {
          type: "tool-call-update",
          toolCallId: asString(event.toolCallId, ""),
          args: asString(event.inputTextDelta, ""),
        },
      ];
    case "tool-input-available":
      return [
        {
          type: "tool-call-update",
          toolCallId: asString(event.toolCallId, ""),
          args: event.input,
        },
      ];
    case "tool-input-error":
      return [
        {
          type: "tool-call-result",
          toolCallId: asString(event.toolCallId, ""),
          error: asString(event.errorText, "工具输入解析失败"),
        },
      ];
    case "tool-approval-request":
      return [
        {
          type: "tool-approval-request",
          toolCallId: asString(event.toolCallId, ""),
          approvalId: asString(event.approvalId, ""),
          messageId: ctx.messageId,
        },
      ];
    case "tool-output-denied":
      return [
        {
          type: "tool-output-denied",
          toolCallId: asString(event.toolCallId, ""),
        },
      ];
    case "tool-output-available":
      return [
        {
          type: "tool-call-result",
          toolCallId: asString(event.toolCallId, ""),
          result: event.output,
        },
      ];
    case "tool-output-error":
      return [
        {
          type: "tool-call-result",
          toolCallId: asString(event.toolCallId, ""),
          error: asString(event.errorText, "工具执行失败"),
        },
      ];

    case "source-url":
      return [
        {
          type: "source",
          messageId: ctx.messageId,
          source: {
            type: "source-url",
            sourceId: asString(event.sourceId, ""),
            url: asString(event.url, ""),
            title: asOptionalString(event.title),
          } as SourceUrlUIPart,
        },
      ];
    case "source-document":
      return [
        {
          type: "source",
          messageId: ctx.messageId,
          source: {
            type: "source-document",
            sourceId: asString(event.sourceId, ""),
            mediaType: asString(event.mediaType, ""),
            title: asString(event.title, ""),
            filename: asOptionalString(event.filename),
          } as SourceDocumentUIPart,
        },
      ];
    case "error":
      return [
        {
          type: "error",
          message: asString(event.errorText, "上游返回未知错误"),
        },
      ];
    case "start-step":
      return [{ type: "step-start", messageId: ctx.messageId }];
    case "finish":
      return event.finishReason === "error"
        ? [{ type: "error", message: "模型输出中断" }]
        : [{ type: "done", messageId: ctx.messageId }];
    default:
      return [];
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function isChatStreamEventType(type: string): boolean {
  return (
    type === "text-delta" ||
    type === "reasoning-delta" ||
    type === "tool-call-start" ||
    type === "tool-call-update" ||
    type === "tool-call-result" ||
    type === "tool-approval-request" ||
    type === "tool-output-denied" ||
    type === "source" ||
    type === "error" ||
    type === "done" ||
    type === "step-start"
  );
}

function asString(value: unknown, fallback: string): string {
  return typeof value === "string" ? value : fallback;
}

function asOptionalString(value: unknown): string | undefined {
  return typeof value === "string" ? value : undefined;
}

