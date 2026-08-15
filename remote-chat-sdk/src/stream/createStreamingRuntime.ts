/**
 * createStreamingRuntime —— 基于流式协议适配器的真实 ChatRuntime。
 *
 * 数据流：
 *   send(text)
 *     -> 推入 user 消息 + 空 assistant 消息
 *     -> POST { messages } 到 agent-server
 *     -> readSseStream 读取 SSE
 *     -> normalizeUiMessageEvent 归一化成 ChatStreamEvent
 *     -> reduceStreamEvent 归约成 ChatMessage[]
 *     -> messages.value 更新（组件自动重渲染）
 *
 * 这层是业务系统侧的「真相关」，SDK 组件只消费 runtime 接口。
 *
 * Day5：新增 addToolApprovalResponse 支持 human-in-the-loop 审批回调。
 * Day6：新增 usedTokens（近似计算）+ maxTokens（options 传入，默认 8192）。
 * Day7：新增 setMessages，供会话切换时替换消息数组。
 */
import { computed, ref, type Ref } from "vue";
import type { ChatMessage, ChatRuntime, ChatStatus, FileUIPart } from "../types";
import { readSseStream } from "./sseParser";
import { normalizeUiMessageEvent } from "./protocol";
import {
  createAssistantMessage,
  createUserMessage,
  markMessageDone,
  reduceStreamEvent,
} from "./streamReducer";

export interface StreamingRuntimeOptions {
  /** agent-server 地址，默认 http://localhost:4100/api/chat */
  api?: string;
  /** 初始消息（可选，例如加载历史） */
  initialMessages?: ChatMessage[];
  /** 流式出错回调（调试用） */
  onError?: (error: unknown) => void;
  /** 上下文窗口上限 token 数，默认 8192（GPT-4o 典型值） */
  maxTokens?: number;
}

export function createStreamingRuntime(
  options: StreamingRuntimeOptions = {},
): ChatRuntime {
  const api = options.api ?? "http://localhost:4100/api/chat";
  const messages: Ref<ChatMessage[]> = ref<ChatMessage[]>(options.initialMessages ?? []);
  const status: Ref<ChatStatus> = ref<ChatStatus>("ready");

  // Day6：token 追踪（近似计算，真实场景可替换成服务端 usage 字段）
  const usedTokens: Readonly<Ref<number>> = computed(() =>
    estimateTokens(messages.value),
  );
  const maxTokens: Readonly<Ref<number>> = ref(options.maxTokens ?? 8192);

  let abortController: AbortController | undefined;
  let activeMessageId = "";

  async function send(text: string, files?: readonly FileUIPart[]) {
    const content = text.trim();
    if ((!content && !files?.length) || status.value === "streaming") return;

    const userMessage = createUserMessage(content, files);
    const assistantMessage = createAssistantMessage(genId());
    messages.value = [...messages.value, userMessage, assistantMessage];
    activeMessageId = assistantMessage.id;
    status.value = "submitted";

    abortController = new AbortController();
    try {
      const response = await fetch(api, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ messages: messages.value }),
        signal: abortController.signal,
      });

      if (!response.ok) {
        const errorText = await safeReadText(response);
        throw new Error(`HTTP ${response.status}: ${errorText}`);
      }
      if (!response.body) {
        throw new Error("响应没有 body，无法读取流");
      }

      status.value = "streaming";
      await readSseStream(response.body, (rawEvent) => {
        const events = normalizeUiMessageEvent(rawEvent, {
          messageId: assistantMessage.id,
        });
        for (const event of events) {
          messages.value = reduceStreamEvent(messages.value, event);
        }
      });

      messages.value = markMessageDone(messages.value, assistantMessage.id);
      status.value = "ready";
    } catch (error) {
      if (isAbortError(error)) {
        messages.value = markMessageDone(messages.value, assistantMessage.id);
        status.value = "ready";
      } else {
        const message = error instanceof Error ? error.message : String(error);
        messages.value = reduceStreamEvent(messages.value, {
          type: "error",
          message,
        });
        status.value = "error";
        options.onError?.(error);
      }
    } finally {
      abortController = undefined;
      activeMessageId = "";
    }
  }

  function stop() {
    if (abortController) {
      abortController.abort();
    }
    if (activeMessageId) {
      messages.value = markMessageDone(messages.value, activeMessageId);
    }
    status.value = "ready";
  }

  function setMessages(next: ChatMessage[]) {
    if (status.value === "streaming") {
      stop();
    }
    messages.value = [...next];
    status.value = "ready";
  }

  function regenerate() {
    if (status.value === "streaming") return;

    const lastUser = [...messages.value].reverse().find((item) => item.role === "user");
    if (!lastUser) return;
    const lastUserText = extractUserText(lastUser);
    if (!lastUserText) return;

    const lastAssistantIndex = [...messages.value]
      .reverse()
      .findIndex((item) => item.role === "assistant");
    if (lastAssistantIndex >= 0) {
      messages.value = messages.value.filter(
        (_, index) => index !== messages.value.length - 1 - lastAssistantIndex,
      );
    }
    void send(lastUserText);
  }

  /** Day5：human-in-the-loop 审批回调。 */
  function addToolApprovalResponse({
    toolCallId,
    approved,
  }: {
    toolCallId: string;
    approved: boolean;
  }) {
    if (approved) {
      messages.value = reduceStreamEvent(messages.value, {
        type: "tool-call-result",
        toolCallId,
        result: { approved: true },
      });
    } else {
      messages.value = reduceStreamEvent(messages.value, {
        type: "tool-output-denied",
        toolCallId,
      });
    }
  }

  return {
    messages: messages as unknown as ChatRuntime["messages"],
    status: status as unknown as ChatRuntime["status"],
    usedTokens,
    maxTokens,
    send,
    stop,
    regenerate,
    setMessages,
    addToolApprovalResponse,
  };
}

/** Day6：近似 token 计算（字符数 ÷ 3），真实场景可由服务端 usage 替代。 */
function estimateTokens(messages: ChatMessage[]): number {
  return Math.round(
    messages.reduce(
      (sum, message) =>
        sum + JSON.stringify(message.parts).length / 3,
      0,
    ),
  );
}

function extractUserText(message: ChatMessage): string {
  return message.parts
    .filter((part) => part.type === "text")
    .map((part) => part.text)
    .join("")
    .trim();
}

function isAbortError(error: unknown): boolean {
  return error instanceof DOMException && error.name === "AbortError";
}

async function safeReadText(response: Response): Promise<string> {
  try {
    return await response.text();
  } catch {
    return response.statusText || "unknown error";
  }
}

function genId(): string {
  return typeof crypto !== "undefined" && crypto.randomUUID
    ? crypto.randomUUID()
    : `id-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}