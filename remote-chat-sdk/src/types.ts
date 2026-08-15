/**
 * ai-chat-sdk 类型契约层
 *
 * 设计原则：SDK 只渲染、不持真相。
 * 消息数组/会话/流式状态全部由业务系统持有，SDK 通过 ChatRuntime 接口只读消费。
 *
 * 本文件的类型尽量对齐 Vercel AI SDK（ai 包）的 UIMessage/ChatStatus/parts，
 * 保证将来业务系统可无痛切换到官方 useChat；同时定义对齐 AG-UI 的事件类型与可插拔 Runtime。
 */
import type { Ref } from "vue";
import type {
  ChatStatus,
  FileUIPart,
  ReasoningUIPart,
  SourceDocumentUIPart,
  SourceUrlUIPart,
  TextUIPart,
  ToolUIPart,
  UIMessage,
} from "ai";

export type {
  ChatStatus,
  FileUIPart,
  ReasoningUIPart,
  SourceDocumentUIPart,
  SourceUrlUIPart,
  TextUIPart,
  ToolUIPart,
  UIMessage,
};

/**
 * SDK 内部统一使用的消息类型。
 * 基于 AI SDK 的 UIMessage 扩展一个可选 createdAt（官方 UIMessage 无此字段，用 metadata.createdAt 存）。
 * 业务系统的消息无需做任何转换即可喂进来；createdAt 缺省时组件用空串兜底。
 */
export interface ChatMessage extends UIMessage {
  createdAt?: string;
}

/**
 * 一条消息内可出现的 part 种类（对齐 AI SDK UIMessagePart 的子集）。
 * Day5 新增 DynamicToolPart：流式工具调用的内部状态机类型。
 */
export type ChatMessagePart =
  | TextUIPart
  | ReasoningUIPart
  | ToolUIPart
  
  | SourceUrlUIPart
  | SourceDocumentUIPart
  | FileUIPart;

/**
 * 流式工具调用 part（AI SDK v6 DynamicToolUIPart 的宽松版本）。
 * 状态机：input-streaming → input-available → (approval-requested) → output-available / output-error。
 * Day5 新增 approval-requested 用于 human-in-the-loop 确认面板。
 * 同时保留 awaiting-approval 作为 AG-UI 协议的别名（两者等价）。
 */
export interface DynamicToolPart {
  type: "dynamic-tool";
  toolName: string;
  toolCallId: string;
  state:
    | "input-streaming"
    | "input-available"
    | "output-available"
    | "output-error"
    | "approval-requested"
    | "awaiting-approval";
  input?: unknown;
  output?: unknown;
  errorText?: string;
}

export type ChatStreamEvent =
  | { type: "text-delta"; messageId: string; delta: string }
  | { type: "reasoning-delta"; messageId: string; delta: string }
  | { type: "tool-call-start"; messageId: string; toolCallId: string; toolName: string; args?: unknown }
  | { type: "tool-call-update"; toolCallId: string; args?: unknown }
  | { type: "tool-call-result"; toolCallId: string; result?: unknown; error?: string }
  | { type: "tool-approval-request"; toolCallId: string; approvalId: string; messageId: string }
  | { type: "source"; messageId: string; source: SourceUrlUIPart | SourceDocumentUIPart }
  | { type: "error"; message: string }
  | { type: "done"; messageId: string }
  | { type: "step-start"; messageId: string }
  | { type: "tool-output-denied"; toolCallId: string };

/**
 * 会话元信息。只存「这一段对话是谁」，不存消息内容。
 * 消息数组仍由 ChatRuntime 持有；切换会话时业务系统按 id 加载消息并调 setMessages。
 */
export interface ChatSession {
  id: string;
  title: string;
  createdAt: string;
  updatedAt: string;
}

export interface ChatRuntime {
  readonly messages: Readonly<Ref<readonly ChatMessage[]>>;
  readonly status: Readonly<Ref<ChatStatus>>;
  send(text: string, files?: readonly FileUIPart[]): void;
  stop(): void;
  regenerate(messageId?: string): void;
  /**
   * 替换当前消息数组。会话切换时由业务系统调用。
   * 实现方应在流式进行中先 stop，再替换，避免旧流写进新会话。
   */
  setMessages(messages: ChatMessage[]): void;
  usedTokens?: Readonly<Ref<number>>;
  maxTokens?: Readonly<Ref<number>>;
  addToolApprovalResponse?(options: { toolCallId: string; approved: boolean }): void;
}

export interface ChatProviderProps {
  runtime: ChatRuntime;
}


