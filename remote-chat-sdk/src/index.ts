import "./styles.css";
/**
 * ai-chat-sdk —— 公共入口
 *
 * 设计原则：只渲染，不持真相（render from props, own no truth）。
 * 消息数组 / 会话 / 流式数据全部由业务系统持有，SDK 仅提供展示组件 + 类型契约。
 *
 * 用法：
 *   import { ChatProvider, MessageList } from "@ain-framework/remote-chat-sdk";
 *   import "@ain-framework/remote-chat-sdk/style.css";
 */
export { ChatProvider } from "./components/ChatProvider";
export { Message } from "./components/Message";
export { MessageContent } from "./components/MessageContent";
export { MessageList } from "./components/MessageList";
export { PromptInput } from "./components/PromptInput";
export { SessionList } from "./components/SessionList";
export { TokenIndicator } from "./components/TokenIndicator";
export { AttachmentPicker } from "./components/AttachmentPicker";
export { FilePart } from "./components/FilePart";
export { Reasoning } from "./components/Reasoning";
export { Sources } from "./components/Sources";
export { Tool } from "./components/Tool";
export { TypewriterText } from "./components/TypewriterText";
export { CodeBlock } from "./components/CodeBlock";
export { MessageActions } from "./components/MessageActions";
export { useChatRuntime, ChatRuntimeKey } from "./composables/useChatRuntime";
export { useChatDraft } from "./composables/useChatDraft";
export { useAttachment } from "./composables/useAttachment";
export {
  DEFAULT_SESSIONS_STORAGE_KEY,
  DEFAULT_SESSION_TITLE,
  createMemoryStorage,
  deriveSessionTitle,
  useChatSessions,
} from "./composables/useChatSessions";
export { useStickToBottom } from "./composables/useStickToBottom";
export { parseSseChunk, readSseStream } from "./stream/sseParser";
export { normalizeUiMessageEvent } from "./stream/protocol";
export {
  createAssistantMessage,
  createUserMessage,
  markMessageDone,
  reduceStreamEvent,
} from "./stream/streamReducer";
export { useTypewriter } from "./stream/useTypewriter";
export { createStreamingRuntime } from "./stream/createStreamingRuntime";
export { createMockSseRuntime } from "./stream/createMockSseRuntime";
export type { ChatDraft } from "./composables/useChatDraft";
export type {
  AttachmentStatus,
  AttachmentUploadContext,
  ChatAttachment,
  PendingAttachment,
  UseAttachmentOptions,
} from "./composables/useAttachment";
export type {
  ChatSessionsApi,
  ChatSessionStorage,
  UseChatSessionsOptions,
} from "./composables/useChatSessions";
export type { StickToBottom } from "./composables/useStickToBottom";
export type {
  SseReaderOptions,
} from "./stream/sseParser";
export type {
  StreamNormalizeContext,
} from "./stream/protocol";
export type {
  Typewriter,
  TypewriterOptions,
} from "./stream/useTypewriter";
export type {
  StreamingRuntimeOptions,
} from "./stream/createStreamingRuntime";
export type {
  MockStreamingRuntimeOptions,
} from "./stream/createMockSseRuntime";
export { renderMarkdown, highlightCode } from "./utils/markdown";
export { copyText } from "./utils/clipboard";
export { extractMessageText, splitMarkdownBlocks } from "./utils/markdownBlocks";
export {
  classifyFile,
  formatFileSize,
  guessMediaType,
  isAllowedAttachment,
  toFileUIPart,
} from "./utils/file";
export type {
  ChatMessage,
  ChatMessagePart,
  ChatProviderProps,
  ChatRuntime,
  ChatSession,
  ChatStreamEvent,
  DynamicToolPart,
} from "./types";
export type {
  ChatStatus,
  FileUIPart,
  ReasoningUIPart,
  SourceDocumentUIPart,
  SourceUrlUIPart,
  TextUIPart,
  ToolUIPart,
  UIMessage,
} from "./types";
