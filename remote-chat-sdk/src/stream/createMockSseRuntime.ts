/**
 * createMockSseRuntime —— 用 mock SSE 流跑通 Day4-D5 整条适配管线。
 *
 * 和 createStreamingRuntime 的区别只有一个：不请求真实后端，
 * 在浏览器/Node 里直接构造 ReadableStream<Uint8Array> 的 SSE 帧，
 * 然后走同一套 readSseStream -> normalizeUiMessageEvent -> reduceStreamEvent。
 *
 * Day5 扩展：
 * - MockFrame 结构支持每帧独立 delayMs，审批帧用 2 秒暂停模拟 human-in-the-loop。
 * - buildMockFrames 输出完整 agent 剧本：推理 → 工具调用 → 人工审批 → 工具结果 → 引用 → 最终答案。
 * - 新增 addToolApprovalResponse 方法供 Confirmation 组件的同意/拒绝按钮回调。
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

export interface MockStreamingRuntimeOptions {
  /** 初始消息（可选，例如加载历史） */
  initialMessages?: ChatMessage[];
  /** 流式出错回调（调试用） */
  onError?: (error: unknown) => void;
  /** 每个 SSE 帧之间默认间隔毫秒，默认 40 */
  frameDelayMs?: number;
}

/** 单帧结构：event 是 SSE data 内容，delayMs 覆盖默认间隔（可选）。 */
type MockFrame = { event: unknown; delayMs?: number };

export function createMockSseRuntime(
  options: MockStreamingRuntimeOptions = {},
): ChatRuntime {
  const messages: Ref<ChatMessage[]> = ref<ChatMessage[]>(
    options.initialMessages ?? [],
  );
  const status: Ref<ChatStatus> = ref<ChatStatus>("ready");
  const usedTokens: Readonly<Ref<number>> = computed(() =>
    estimateTokens(messages.value),
  );
  const maxTokens: Readonly<Ref<number>> = ref(4096);
  const frameDelayMs = options.frameDelayMs ?? 40;

  let abortController: AbortController | undefined;

  async function send(text: string, files?: readonly FileUIPart[]) {
    const content = text.trim() || (files?.length ? "请看这些附件" : "");
    if ((!content && !files?.length) || status.value === "streaming") return;

    const userMessage = createUserMessage(text.trim(), files);
    const assistantMessage = createAssistantMessage(genId());
    messages.value = [...messages.value, userMessage, assistantMessage];
    status.value = "submitted";

    abortController = new AbortController();
    try {
      const body = createMockSseBody(
        buildMockFrames(content), // 流式数据
        frameDelayMs,
        abortController.signal,
      );
      status.value = "streaming";
      // 读取sse
      await readSseStream(
        body,
        (rawEvent) => {
          const events = normalizeUiMessageEvent(rawEvent, {
            messageId: assistantMessage.id,
          });
          for (const event of events) {
            messages.value = reduceStreamEvent(messages.value, event); // 增量更新
          }
        },
        { signal: abortController.signal },
      );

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
    }
  }

  function stop() {
    abortController?.abort();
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

    const lastUser = [...messages.value].reverse().find(
      (item) => item.role === "user",
    );
    if (!lastUser) return;

    const lastAssistantIndex = [...messages.value]
      .reverse()
      .findIndex((item) => item.role === "assistant");
    if (lastAssistantIndex >= 0) {
      messages.value = messages.value.filter(
        (_, index) =>
          index !== messages.value.length - 1 - lastAssistantIndex,
      );
    }

    void send(extractUserText(lastUser));
  }

  /**
   * human-in-the-loop 回调：Confirmation 组件点击「同意/拒绝」时调用。
   * 同意 → 写入工具结果；拒绝 → 写入 tool-output-denied。
   */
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
    send,
    stop,
    regenerate,
    setMessages,
    addToolApprovalResponse,
    usedTokens,
    maxTokens,
  };
}

/**
 * 生成完整 agent 流程的 mock SSE 帧序列。
 * 推理 → 文本 → 工具调用 → 人工审批(暂停2秒) → 工具结果 → 引用 → 最终答案 → done。
 * AI SDK 风格（不带 messageId），由 normalizeUiMessageEvent 用 ctx 补齐。
 */
function buildMockFrames(userText: string): MockFrame[] {
  return [
    // ① 推理（CoT）
    {
      event: {
        type: "reasoning-delta",
        delta: `先检索业务模板里的「${userText}」相关资料。`,
      },
    },
    // ② 文本引入
    {
      event: {
        type: "text-delta",
        delta: `收到，我来查一下「${userText}」：\n\n`,
      },
    },
    // ③ 工具调用：启动
    {
      event: {
        type: "tool-input-start",
        toolCallId: "mock-tool-1",
        toolName: "mock-search",
      },
    },
    // ④ 工具调用：参数流式输入
    {
      event: {
        type: "tool-input-delta",
        toolCallId: "mock-tool-1",
        inputTextDelta: `{"query":"${userText}"}`,
      },
    },
    // ⑤ 工具调用：参数就绪
    {
      event: {
        type: "tool-input-available",
        toolCallId: "mock-tool-1",
        toolName: "mock-search",
        input: { query: userText },
      },
    },
    // ⑥ human-in-the-loop：审批请求（暂停 2 秒模拟等待用户操作）
    {
      event: {
        type: "tool-approval-request",
        approvalId: "appr-1",
        toolCallId: "mock-tool-1",
      },
      delayMs: 2000,
    },
    // ⑦ 工具结果
    {
      event: {
        type: "tool-output-available",
        toolCallId: "mock-tool-1",
        output: {
          count: 2,
          items: [
            "方案 A：Vue3 组件化架构",
            "方案 B：React hooks 模式",
          ],
        },
      },
    },
    // ⑧ 文本：结果摘要
    {
      event: {
        type: "text-delta",
        delta: "查到 2 条结果：\n\n",
      },
    },
    // ⑨ 逐字正文
    ...chunkText(buildMockReply(), 6).map((event) => ({ event })),
    // ⑩ 引用来源
    {
      event: {
        type: "source-url",
        sourceId: "src-1",
        url: "https://docs.ag-ui.com/concepts/events",
        title: "AG-UI 事件协议规范",
      },
    },
    // ⑪ 结束
    { event: { type: "text-end", id: "text-1" } },
    { event: { type: "finish", finishReason: "stop" } },
  ];
}

/**
 * 构造 ReadableStream<Uint8Array>，按帧序列逐个 enqueue SSE data 行。
 * 每帧取出后 setTimeout 延迟再推下一帧；delayMs 覆盖默认间隔。
 */
function createMockSseBody(
  frames: MockFrame[],
  defaultDelay: number,
  signal: AbortSignal,
): ReadableStream<Uint8Array> {
  const encoder = new TextEncoder();

  return new ReadableStream<Uint8Array>({
    start(controller) {
      let index = 0;
      let closed = false;
      let timer: ReturnType<typeof setTimeout> | undefined;

      function closeIfNeeded() {
        if (closed) return;
        closed = true;
        controller.close();
      }

      function pushNext() {
        if (signal.aborted) {
          closeIfNeeded();
          return;
        }
        if (index >= frames.length) {
          closeIfNeeded();
          return;
        }
        const { event, delayMs } = frames[index];
        index += 1;
        controller.enqueue(
          encoder.encode(`data: ${JSON.stringify(event)}\n\n`),
        );
        timer = setTimeout(pushNext, delayMs ?? defaultDelay);
      }

      signal.addEventListener("abort", () => {
        if (timer !== undefined) clearTimeout(timer);
        closeIfNeeded();
      });
      pushNext();
    },
  });
}

function chunkText(text: string, size: number): unknown[] {
  const chunks: unknown[] = [];
  for (let index = 0; index < text.length; index += size) {
    chunks.push({
      type: "text-delta",
      delta: text.slice(index, index + size),
    });
  }
  return chunks;
}

function buildMockReply(): string {
  return [
    "这是 **mock SSE 流** 经过完整适配管线后的结果：",
    "",
    "- `parseSseChunk` 解析 SSE 帧",
    "- `normalizeUiMessageEvent` 补上 messageId",
    "- `reduceStreamEvent` 增量更新 messages",
    "- `useTypewriter` 平滑渲染",
    "",
    "```ts",
    "function area(radius: number): number {",
    "  return Math.PI * radius ** 2;",
    "}",
    "```",
    "",
    "圆面积公式是 $A = \\pi r^2$，质量能量：$E=mc^2$。",
    "",
    "$$",
    "\\int_0^1 x^2 \\, dx = \\frac{1}{3}",
    "$$",
  ].join("\n");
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

function estimateTokens(messages: ChatMessage[]): number {
  return Math.round(
    messages.reduce(
      (sum, message) =>
        sum + JSON.stringify(message.parts).length / 3,
      0,
    ),
  );
}

function genId(): string {
  return typeof crypto !== "undefined" && crypto.randomUUID
    ? crypto.randomUUID()
    : `id-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}
