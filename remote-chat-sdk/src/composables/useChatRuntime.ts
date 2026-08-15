/**
 * useChatRuntime —— 子组件从这里取 runtime。
 *
 * 用法（子组件内）：
 *   const runtime = useChatRuntime();
 *   runtime.messages.value  // 只读消息数组
 *   runtime.send("你好")    // 调方法，不持真相
 *
 * 如果脱离 ChatProvider 使用，会抛错，防止误用。
 */
import { computed, inject, type InjectionKey, type Ref } from "vue";
import type { ChatMessage, ChatRuntime, FileUIPart } from "../types";

/**
 * runtime 的注入键。用 Symbol 保证全局唯一，避免和别的 provide 冲突。
 * 注入的是 Readonly<Ref<ChatRuntime>>：ChatProvider 切换 runtime 时，消费方自动跟随。
 */
export const ChatRuntimeKey: InjectionKey<Readonly<Ref<ChatRuntime>>> =
  Symbol("ChatRuntime");

export function useChatRuntime(): ChatRuntime {
  const runtimeRef = inject(ChatRuntimeKey);
  if (!runtimeRef) {
    throw new Error("useChatRuntime 必须在 ChatProvider 内部使用——拿不到 runtime 上下文。");
  }

  const messages = computed(() => runtimeRef.value.messages.value);
  const status = computed(() => runtimeRef.value.status.value);
  const usedTokens = computed(() => runtimeRef.value.usedTokens?.value);
  const maxTokens = computed(() => runtimeRef.value.maxTokens?.value);

  return {
    messages: messages as ChatRuntime["messages"],
    status: status as ChatRuntime["status"],
    usedTokens: usedTokens as ChatRuntime["usedTokens"],
    maxTokens: maxTokens as ChatRuntime["maxTokens"],
    send: (text: string, files?: readonly FileUIPart[]) =>
      runtimeRef.value.send(text, files),
    stop: () => runtimeRef.value.stop(),
    regenerate: (messageId?: string) => runtimeRef.value.regenerate(messageId),
    setMessages: (messages: ChatMessage[]) => runtimeRef.value.setMessages(messages),
    addToolApprovalResponse: runtimeRef.value.addToolApprovalResponse
      ? (opts: { toolCallId: string; approved: boolean }) =>
          runtimeRef.value.addToolApprovalResponse!(opts)
      : undefined,
  };
}