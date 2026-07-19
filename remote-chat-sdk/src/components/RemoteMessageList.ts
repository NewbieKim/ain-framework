import { computed, defineComponent, h, type PropType } from "vue";
import type { RemoteMessageViewModel } from "../types";
import { renderMarkdown } from "../utils/markdown";

export interface RemoteChatRenderMessage {
  id: string;
  role: "user" | "assistant";
  name: string;
  datetime: string;
  content: string;
  reasoning: string;
  messageStatus: RemoteMessageViewModel["status"];
  originalRole: RemoteMessageViewModel["role"];
  toolCalls: RemoteMessageViewModel["toolCalls"];
  avatar?: string;
  fallbackAvatar: string;
}

export function toRemoteChatRenderMessages(messages: RemoteMessageViewModel[]): RemoteChatRenderMessage[] {
  return messages.map((message) => ({
    id: message.id,
    role: "assistant",
    name: message.displayName || getRoleText(message.role),
    datetime: formatTime(message.createdAt),
    content: normalizeMessageContent(message),
    reasoning: message.reasoning ?? "",
    messageStatus: message.status,
    originalRole: message.role,
    toolCalls: message.toolCalls,
    avatar: message.avatar,
    fallbackAvatar: getFallbackAvatar(message.role),
  }));
}

export const RemoteMessageList = defineComponent({
  name: "RemoteMessageList",
  props: {
    messages: {
      type: Array as PropType<RemoteMessageViewModel[]>,
      required: true,
    },
  },
  emits: ["regenerate"],
  setup(props, { emit }) {
    const renderMessages = computed(() => toRemoteChatRenderMessages(props.messages));

    function copyMessage(message: RemoteChatRenderMessage) {
      const text = message.content || "";
      if (!text) return;

      if (navigator.clipboard?.writeText) {
        navigator.clipboard.writeText(text).catch(() => fallbackCopy(text));
      } else {
        fallbackCopy(text);
      }
    }

    function fallbackCopy(text: string) {
      const textarea = document.createElement("textarea");
      textarea.value = text;
      textarea.style.position = "fixed";
      textarea.style.left = "-9999px";
      document.body.appendChild(textarea);
      textarea.select();
      try {
        document.execCommand("copy");
      } catch {
        // ignore
      }
      document.body.removeChild(textarea);
    }

    function regenerateMessage(renderIndex: number) {
      const userContent = findPreviousUserContent(props.messages, renderIndex);
      if (userContent) {
        emit("regenerate", userContent);
      }
    }

    function showActions(message: RemoteChatRenderMessage) {
      return message.originalRole === "assistant"
        && (message.messageStatus === "complete" || message.messageStatus === "stop" || message.messageStatus === "error");
    }

    return () =>
      h(
        "div",
        { class: "remoteMessageList remoteMessageList--adapter" },
        renderMessages.value.map((message, index) =>
          h(
            "article",
            {
              key: message.id,
              class: [
                "remoteMessage",
                `remoteMessage--${message.messageStatus}`,
                `remoteMessage--${message.originalRole}`,
              ],
            },
            [
              h(
                "div",
                { class: "remoteMessage__avatar" },
                message.avatar
                  ? h("img", { src: message.avatar, alt: message.name, loading: "lazy" })
                  : h("span", { class: "remoteMessage__avatarFallback" }, message.fallbackAvatar),
              ),
              h("div", { class: "remoteMessage__bubble" }, [
                h("div", { class: "remoteMessage__meta" }, [
                  h("span", { class: "remoteMessage__name" }, message.name),
                  h("span", { class: "remoteMessage__time" }, message.datetime),
                ]),
                h("div", {
                  class: "remoteMessage__content",
                  innerHTML: renderMarkdown(message.content),
                }),
                showActions(message)
                  ? h("div", { class: "remoteMessage__actions" }, [
                      h(
                        "button",
                        {
                          type: "button",
                          class: "remoteMessage__actionBtn",
                          title: "复制回复内容",
                          onClick: () => copyMessage(message),
                        },
                        "复制",
                      ),
                      h(
                        "button",
                        {
                          type: "button",
                          class: "remoteMessage__actionBtn",
                          title: "重新生成回复",
                          onClick: () => regenerateMessage(index),
                        },
                        "重新生成",
                      ),
                    ])
                  : null,
              ]),
            ],
          ),
        ),
      );
  },
});

function findPreviousUserContent(messages: RemoteMessageViewModel[], currentIndex: number): string | undefined {
  for (let i = currentIndex - 1; i >= 0; i--) {
    if (messages[i].role === "user") {
      return messages[i].content;
    }
  }
  return undefined;
}

function normalizeMessageContent(message: RemoteMessageViewModel) {
  const raw = message.content || (message.status === "streaming" ? "正在思考..." : "");
  if (!raw) {
    return "";
  }

  if (message.role === "user" || message.role === "assistant") {
    return raw;
  }

  return `[${getRoleText(message.role)}] ${raw}`;
}

function formatTime(iso: string) {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) {
    return iso;
  }

  return date.toLocaleTimeString([], {
    hour: "2-digit",
    minute: "2-digit",
  });
}

function getRoleText(role: RemoteMessageViewModel["role"]) {
  const textMap: Record<RemoteMessageViewModel["role"], string> = {
    user: "你",
    assistant: "Agent",
    system: "系统",
    tool: "工具",
    error: "错误",
  };

  return textMap[role];
}

function getFallbackAvatar(role: RemoteMessageViewModel["role"]) {
  const map: Record<RemoteMessageViewModel["role"], string> = {
    user: "你",
    assistant: "A",
    system: "S",
    tool: "T",
    error: "!",
  };

  return map[role];
}