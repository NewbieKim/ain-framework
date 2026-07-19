import { ref } from "vue";
import type { RemoteApiClient } from "../services/remoteApi";
import type {
  RemoteChatLifecycleStatus,
  RemoteChatStreamEvent,
  RemoteConfirmationState,
  RemoteMessageViewModel,
  RemoteProviderProps,
  RemoteSession,
} from "../types";

export function useRemoteChat(
  apiClient: RemoteApiClient,
  props: RemoteProviderProps,
  getSession: () => RemoteSession | undefined,
) {
  const messages = ref<RemoteMessageViewModel[]>([]);
  const sending = ref(false);
  const streaming = ref(false);
  const lifecycleStatus = ref<RemoteChatLifecycleStatus>("idle");
  const errorMessage = ref("");
  const confirmation = ref<RemoteConfirmationState | undefined>(undefined);
  const abortController = ref<AbortController | undefined>(undefined);
  const activeAssistantMessageId = ref<string | undefined>(undefined);

  async function sendMessage(content: string) {
    const message = content.trim();
    const session = getSession();

    if (!message || !session) {
      return;
    }

    errorMessage.value = "";
    confirmation.value = undefined;
    sending.value = true;
    streaming.value = true;
    lifecycleStatus.value = "streaming";
    abortController.value = new AbortController();
    messages.value.push(createMessage("user", message));

    const assistantMessage = createMessage("assistant", "", "pending");
    messages.value.push(assistantMessage);
    activeAssistantMessageId.value = assistantMessage.id;

    try {
      // 读取当前页面可用工具
      const pageContext = props.pageContextProvider();
      const tools = await props.toolClient.listTools(pageContext.pageKey);
      const toolResults = await Promise.all(
        tools
          .filter((tool) => tool.permission === "read" && tool.riskLevel === "low")
          .map((tool) =>
            props.toolClient.callTool({
              requestId: createRequestId(tool.name),
              toolName: tool.name,
              arguments: {},
            }),
          ),
      );
      const response = await apiClient.sendChat(
        {
          sessionId: session.sessionId,
          message,
          pageContext,
          toolSnapshot: {
            pageKey: pageContext.pageKey,
            tools,
            updatedAt: new Date().toISOString(),
            version: `${pageContext.pageKey}-${tools.length}-${Date.now()}`,
          },
          toolResults,
        },
        {
          signal: abortController.value.signal,
          onTextDelta: (delta) => {
            if (!delta) {
              return;
            }

            const currentContent = findMessageById(messages, assistantMessage.id)?.content ?? "";
            updateMessage(messages, assistantMessage.id, {
              content: `${currentContent}${delta}`,
              status: "streaming",
            });
          },
          onEvent: (event) => {
            handleStreamEvent(event, assistantMessage.id, messages, confirmation);
          },
        },
      );

      const streamedContent = findMessageById(messages, assistantMessage.id)?.content ?? "";
      const finalContent = streamedContent || response.message || "没有收到有效回复。";
      updateMessage(messages, assistantMessage.id, {
        content: finalContent,
        status: "complete",
      });
      lifecycleStatus.value = "done";
    } catch (error) {
      if (isAbortError(error)) {
        updateMessage(messages, assistantMessage.id, {
          status: "stop",
          content: findMessageById(messages, assistantMessage.id)?.content || "已停止当前生成。",
        });
        lifecycleStatus.value = "stopped";
      } else {
        const messageText = error instanceof Error ? error.message : String(error);
        updateMessage(messages, assistantMessage.id, {
          content: `请求失败：${messageText}`,
          status: "error",
        });
        errorMessage.value = messageText;
        lifecycleStatus.value = "error";
      }
    } finally {
      sending.value = false;
      streaming.value = false;
      abortController.value = undefined;
      activeAssistantMessageId.value = undefined;
    }
  }

  function stop() {
    if (abortController.value) {
      abortController.value.abort();
    }
    lifecycleStatus.value = "stopped";
    const activeAssistantMessage = findActiveAssistantMessage(messages.value, activeAssistantMessageId.value);
    if (activeAssistantMessage && (activeAssistantMessage.status === "streaming" || activeAssistantMessage.status === "pending")) {
      updateMessage(messages, activeAssistantMessage.id, {
        status: "stop",
        content: activeAssistantMessage.content || "已停止当前生成。",
      });
    }
  }

  function confirmTool() {
    if (!confirmation.value) {
      return;
    }

    const current = confirmation.value;
    confirmation.value = undefined;
    messages.value.push(
      createMessage("system", `已确认工具调用：${current.toolName}（前端占位确认）`),
    );
  }

  function cancelTool() {
    if (!confirmation.value) {
      return;
    }

    const current = confirmation.value;
    confirmation.value = undefined;
    messages.value.push(createMessage("system", `已取消工具调用：${current.toolName}`));
  }

  return {
    confirmation,
    errorMessage,
    lifecycleStatus,
    messages,
    cancelTool,
    confirmTool,
    sendMessage,
    stop,
    sending,
    streaming,
  };
}

function createMessage(
  role: RemoteMessageViewModel["role"],
  content: string,
  status: RemoteMessageViewModel["status"] = "complete",
): RemoteMessageViewModel {
  const createdAt = new Date().toISOString();
  return {
    id: `remote-message-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    role,
    content,
    createdAt,
    status,
    displayName: getRoleDisplayName(role),
    avatar: getRoleAvatar(role),
    reasoning: "",
    toolCalls: [],
  };
}

function handleStreamEvent(
  event: RemoteChatStreamEvent,
  assistantMessageId: string,
  messages: { value: RemoteMessageViewModel[] },
  confirmation: { value: RemoteConfirmationState | undefined },
) {
  const nextConfirmation = toConfirmationState(event);
  if (!nextConfirmation) {
    return;
  }

  confirmation.value = nextConfirmation;
  const currentMessage = findMessageById(messages, assistantMessageId);
  const nextToolCalls = [
    ...(currentMessage?.toolCalls ?? []),
    {
      id: nextConfirmation.requestId,
      name: nextConfirmation.toolName,
      status: "confirmation_required",
      summary: nextConfirmation.summary,
    } as const,
  ];

  updateMessage(messages, assistantMessageId, {
    toolCalls: nextToolCalls,
  });
}

function toConfirmationState(event: RemoteChatStreamEvent): RemoteConfirmationState | undefined {
  const type = typeof event.type === "string" ? event.type : "";
  if (!/confirmation_required|tool_confirmation_required|tool-confirmation-required/i.test(type)) {
    return undefined;
  }

  const requestId = pickString(event.requestId, event.confirmationId, event.id) ?? createRequestId("confirm");
  const toolName =
    pickString(event.toolName, event.tool, (event.tool as { name?: unknown } | undefined)?.name) ?? "未知工具";
  const summary = pickString(event.summary, event.message) ?? `工具 ${toolName} 需要确认后才能执行。`;
  const expiresAt =
    pickString(event.expiresAt) ?? new Date(Date.now() + 5 * 60 * 1000).toISOString();

  return {
    requestId,
    toolName,
    summary,
    expiresAt,
  };
}

function pickString(...values: unknown[]) {
  for (const value of values) {
    if (typeof value === "string" && value.trim()) {
      return value.trim();
    }
  }

  return undefined;
}

function findActiveAssistantMessage(messages: RemoteMessageViewModel[], messageId?: string) {
  if (messageId) {
    return messages.find((message) => message.id === messageId);
  }

  return [...messages]
    .reverse()
    .find((message) => message.role === "assistant" && (message.status === "streaming" || message.status === "pending"));
}

function findMessageById(messages: { value: RemoteMessageViewModel[] }, messageId: string) {
  return messages.value.find((message) => message.id === messageId);
}

function updateMessage(
  messages: { value: RemoteMessageViewModel[] },
  messageId: string,
  patch: Partial<RemoteMessageViewModel>,
) {
  const index = messages.value.findIndex((message) => message.id === messageId);
  if (index < 0) {
    return;
  }

  messages.value[index] = {
    ...messages.value[index],
    ...patch,
  };
}

function isAbortError(error: unknown) {
  return error instanceof DOMException && error.name === "AbortError";
}

function createRequestId(toolName: string) {
  return `${toolName}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

function getRoleDisplayName(role: RemoteMessageViewModel["role"]) {
  const displayNameMap: Record<RemoteMessageViewModel["role"], string> = {
    user: "你",
    assistant: "Agent",
    system: "系统",
    tool: "工具",
    error: "错误",
  };

  return displayNameMap[role];
}

function getRoleAvatar(role: RemoteMessageViewModel["role"]) {
  const avatarMap: Record<RemoteMessageViewModel["role"], string | undefined> = {
    user: undefined,
    assistant: undefined,
    system: undefined,
    tool: undefined,
    error: undefined,
  };

  return avatarMap[role];
}
