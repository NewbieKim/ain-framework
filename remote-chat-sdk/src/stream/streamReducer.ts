/**
 * 流式归约器 —— 把 ChatStreamEvent 增量应用到 ChatMessage[]。
 *
 * 纯函数设计：reduceStreamEvent(messages, event) 返回新数组，
 * 业务系统拿到结果后赋给自己的 ref，SDK 不做任何状态持有。
 *
 * 事件 -> parts 的映射关系：
 * - text-delta         -> 追加到 text part（懒创建）
 * - reasoning-delta    -> 追加到 reasoning part（懒创建）
 * - tool-call-start    -> 创建 dynamic-tool part
 * - tool-call-update   -> 更新 dynamic-tool part 的 input
 * - tool-approval-request -> 设置 dynamic-tool part 为 awaiting-approval (Day5)
 * - tool-output-denied -> 设置 dynamic-tool part 为 output-error (Day5)
 * - tool-call-result   -> 写入 output / errorText
 * - source             -> 追加 source-url / source-document part
 * - done               -> 把 streaming part 标记为 done
 * - error              -> 写入错误文本（无消息时兜底创建）
 */
import type {
  ChatMessage,
  ChatStreamEvent,
  DynamicToolPart,
  FileUIPart,
  SourceDocumentUIPart,
  SourceUrlUIPart,
} from "../types";

export function reduceStreamEvent(
  messages: ChatMessage[],
  event: ChatStreamEvent,
): ChatMessage[] {
  switch (event.type) {
    case "text-delta":
      return appendTextDelta(messages, event.messageId, event.delta, "text");
    case "reasoning-delta":
      return appendTextDelta(messages, event.messageId, event.delta, "reasoning");
    case "tool-call-start":
      return upsertToolCall(messages, event.messageId, event.toolCallId, event.toolName, event.args, "input-streaming");
    case "tool-call-update":
      return updateToolCall(messages, event.toolCallId, event.args);
    case "tool-approval-request":
      return setToolApprovalPending(messages, event.toolCallId);
    case "tool-output-denied":
      return setToolDenied(messages, event.toolCallId);
    case "tool-call-result":
      return finishToolCall(messages, event.toolCallId, event.result, event.error);
    case "source":
      return addSource(messages, event.messageId, event.source);
    case "error":
      return appendError(messages, event.message);
    case "done":
      return markMessageDone(messages, event.messageId);
    case "step-start":
      return messages;
  }
}

/** 创建一条空的 assistant 消息，流式事件进来后由归约器填充 parts。 */
export function createAssistantMessage(messageId: string): ChatMessage {
  return {
    id: messageId,
    role: "assistant",
    createdAt: new Date().toISOString(),
    parts: [],
  } as ChatMessage;
}

/** 创建一条用户消息。Day8：可选附件 parts 排在文本前面。 */
export function createUserMessage(text: string, files?: readonly FileUIPart[]): ChatMessage {
  const parts: ChatMessage["parts"] = [];
  if (files?.length) {
    parts.push(...files);
  }
  const content = text.trim();
  if (content) {
    parts.push({ type: "text", text: content, state: "done" });
  }
  if (parts.length === 0) {
    parts.push({ type: "text", text: "", state: "done" });
  }
  return {
    id: genId(),
    role: "user",
    createdAt: new Date().toISOString(),
    parts,
  } as ChatMessage;
}

/** 把消息里所有 streaming part 标记为 done（stop / 正常结束共用）。 */
export function markMessageDone(messages: ChatMessage[], messageId: string): ChatMessage[] {
  return patchMessage(messages, messageId, (message) => ({
    ...message,
    parts: message.parts.map((part) => {
      if (part.type === "text" || part.type === "reasoning") {
        if (part.state === "streaming") {
          return { ...part, state: "done" as const };
        }
      }
      return part;
    }),
  }));
}

function appendTextDelta(
  messages: ChatMessage[],
  messageId: string,
  delta: string,
  kind: "text" | "reasoning",
): ChatMessage[] {
  return patchOrCreateMessage(messages, messageId, (message) => {
    let parts = [...message.parts];
    let part = parts.find((item) => item.type === kind);
    if (!part) {
      part =
        kind === "text"
          ? { type: "text", text: "", state: "streaming" as const }
          : { type: "reasoning", text: "", state: "streaming" as const };
      parts.push(part as ChatMessage["parts"][number]);
    }
    parts = parts.map((item) =>
      item.type === kind
        ? { ...item, text: `${item.text}${delta}`, state: "streaming" as const }
        : item,
    );
    return { ...message, parts };
  });
}

function upsertToolCall(
  messages: ChatMessage[],
  messageId: string,
  toolCallId: string,
  toolName: string,
  args: unknown,
  state: "input-streaming" | "input-available",
): ChatMessage[] {
  return patchOrCreateMessage(messages, messageId, (message) => {
    const parts = [...message.parts];
    const existing = parts.find(
      (part) => part.type === "dynamic-tool" && part.toolCallId === toolCallId,
    );
    if (existing) {
      return {
        ...message,
        parts: parts.map((part) =>
          part.type === "dynamic-tool" && part.toolCallId === toolCallId
            ? ({ ...part, state, input: args ?? part.input, toolName } as unknown as ChatMessage["parts"][number])
            : part,
        ),
      };
    }
    parts.push({
      type: "dynamic-tool",
      toolCallId,
      toolName,
      state,
      input: args ?? "",
    } as ChatMessage["parts"][number]);
    return { ...message, parts };
  });
}

function updateToolCall(
  messages: ChatMessage[],
  toolCallId: string,
  args: unknown,
): ChatMessage[] {
  const messageIndex = messages.findIndex((message) =>
    message.parts.some(
      (part) => part.type === "dynamic-tool" && part.toolCallId === toolCallId,
    ),
  );
  if (messageIndex < 0) return messages;

  return patchMessage(messages, messages[messageIndex].id, (message) => ({
    ...message,
    parts: message.parts.map((part) => {
      if (part.type !== "dynamic-tool" || part.toolCallId !== toolCallId) return part;
      if (typeof args === "string") {
        const input = typeof part.input === "string" ? part.input + args : args;
        return { ...part, input, state: "input-streaming" as const } as unknown as ChatMessage["parts"][number];
      }
      return { ...part, input: args, state: "input-available" as const } as unknown as ChatMessage["parts"][number];
    }),
  }));
}

/** 把指定工具 part 设为 awaiting-approval（human-in-the-loop）。 */
function setToolApprovalPending(
  messages: ChatMessage[],
  toolCallId: string,
): ChatMessage[] {
  const messageIndex = messages.findIndex((msg) =>
    msg.parts.some(
      (part) => part.type === "dynamic-tool" && part.toolCallId === toolCallId,
    ),
  );
  if (messageIndex < 0) return messages;

  return patchMessage(messages, messages[messageIndex].id, (msg) => ({
    ...msg,
    parts: msg.parts.map((part) =>
      part.type === "dynamic-tool" && part.toolCallId === toolCallId
        ? ({ ...part, state: "approval-requested" } as unknown as ChatMessage["parts"][number])
        : part,
    ),
  }));
}

/** 把指定工具 part 设为 output-error（审批被拒绝）。 */
function setToolDenied(
  messages: ChatMessage[],
  toolCallId: string,
): ChatMessage[] {
  const messageIndex = messages.findIndex((msg) =>
    msg.parts.some(
      (part) => part.type === "dynamic-tool" && part.toolCallId === toolCallId,
    ),
  );
  if (messageIndex < 0) return messages;

  return patchMessage(messages, messages[messageIndex].id, (msg) => ({
    ...msg,
    parts: msg.parts.map((part) =>
      part.type === "dynamic-tool" && part.toolCallId === toolCallId
        ? ({ ...part, state: "output-error", errorText: "工具调用被拒绝" } as unknown as ChatMessage["parts"][number])
        : part,
    ),
  }));
}

function finishToolCall(
  messages: ChatMessage[],
  toolCallId: string,
  result: unknown,
  error: string | undefined,
): ChatMessage[] {
  const messageIndex = messages.findIndex((message) =>
    message.parts.some(
      (part) => part.type === "dynamic-tool" && part.toolCallId === toolCallId,
    ),
  );
  if (messageIndex < 0) return messages;

  return patchMessage(messages, messages[messageIndex].id, (message) => ({
    ...message,
    parts: message.parts.map((part) => {
      if (part.type !== "dynamic-tool" || part.toolCallId !== toolCallId) return part;
      if (error) {
        return { ...part, state: "output-error" as const, errorText: error } as unknown as ChatMessage["parts"][number];
      }
      return { ...part, state: "output-available" as const, output: result } as unknown as ChatMessage["parts"][number];
    }),
  }));
}

function addSource(
  messages: ChatMessage[],
  messageId: string,
  source: SourceUrlUIPart | SourceDocumentUIPart,
): ChatMessage[] {
  return patchOrCreateMessage(messages, messageId, (message) => ({
    ...message,
    parts: [...message.parts, source as ChatMessage["parts"][number]],
  }));
}

function appendError(messages: ChatMessage[], message: string): ChatMessage[] {
  const lastAssistant = [...messages].reverse().find((item) => item.role === "assistant");
  if (!lastAssistant) {
    const assistant = createAssistantMessage(genId());
    assistant.parts.push({
      type: "text",
      text: message,
      state: "done",
    } as ChatMessage["parts"][number]);
    return [...messages, assistant];
  }

  return patchMessage(messages, lastAssistant.id, (current) => {
    const textPart = current.parts.find((part) => part.type === "text");
    const parts = textPart
      ? current.parts.map((part) =>
          part.type === "text"
            ? {
                ...part,
                text: part.text ? `${part.text}\n\n> ${message}` : message,
                state: "done" as const,
              }
            : part,
        )
      : [...current.parts, { type: "text", text: message, state: "done" } as ChatMessage["parts"][number]];
    return { ...current, parts };
  });
}

function patchOrCreateMessage(
  messages: ChatMessage[],
  messageId: string,
  updater: (message: ChatMessage) => ChatMessage,
): ChatMessage[] {
  const existing = messages.find((message) => message.id === messageId);
  if (!existing) {
    return [...messages, updater(createAssistantMessage(messageId))];
  }
  return patchMessage(messages, messageId, updater);
}

function patchMessage(
  messages: ChatMessage[],
  messageId: string,
  updater: (message: ChatMessage) => ChatMessage,
): ChatMessage[] {
  const index = messages.findIndex((message) => message.id === messageId);
  if (index < 0) return messages;
  const next = [...messages];
  next[index] = updater(next[index]);
  return next;
}

function genId(): string {
  return typeof crypto !== "undefined" && crypto.randomUUID
    ? crypto.randomUUID()
    : `id-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

