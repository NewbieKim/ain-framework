/**
 * Message —— 单条消息气泡。
 *
 * 视觉区分：user 右对齐蓝色气泡，assistant 左对齐灰色气泡。
 * 含头像 + 角色名 + 时间戳 + 内容（MessageContent）。
 * 响应式：移动端铺满宽度，PC 端有最大宽度居中。
 *
 * 数据来自 props.message（只读），不持真相。
 */
import { computed, defineComponent, h, type PropType } from "vue";
import type { ChatMessage } from "../types";
import { MessageContent } from "./MessageContent";
import { MessageActions } from "./MessageActions";

export const Message = defineComponent({
  name: "Message",
  props: {
    message: {
      type: Object as PropType<ChatMessage>,
      required: true,
    },
  },
  setup(props) {
    const isUser = computed(() => props.message.role === "user");
    const avatar = computed(() => (isUser.value ? "你" : "AI"));
    const name = computed(() => (isUser.value ? "你" : "助手"));
    const time = computed(() => formatTime(props.message.createdAt ?? new Date().toISOString()));
    return () =>
      h(
        "div",
        {
          class: [
            "group flex w-full gap-2 sm:gap-3",
            isUser.value ? "flex-row-reverse" : "flex-row",
          ],
        },
        [
          // 头像
          h(
            "div",
            {
              class: [
                "flex-shrink-0 w-8 h-8 sm:w-9 sm:h-9 rounded-full flex items-center justify-center text-xs font-medium",
                isUser.value
                  ? "bg-chat-user text-white"
                  : "bg-chat-surface text-chat-assistant border border-chat-border",
              ],
            },
            avatar.value,
          ),
          // 气泡区
          h(
            "div",
            {
              class: [
                "flex flex-col gap-1 max-w-[85%] sm:max-w-[75%]",
                isUser.value ? "items-end" : "items-start",
              ],
            },
            [
              // 角色名 + 时间
              h("div", { class: "flex items-center gap-2 text-xs text-chat-muted" }, [
                h("span", { class: "font-medium" }, name.value),
                h("span", null, time.value),
              ]),
              // 内容
              h(
                "div",
                {
                  class: [
                    "rounded-2xl px-3 py-2 sm:px-4 sm:py-2.5",
                    isUser.value
                      ? "bg-chat-user text-white rounded-br-sm"
                      : "bg-chat-surface text-chat-text border border-chat-border rounded-bl-sm",
                  ],
                },
                h(MessageContent, { message: props.message }),
              ),
              h(MessageActions, { message: props.message }),
            ],
          ),
        ],
      );
  },
});

function formatTime(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) {
    return "";
  }
  return date.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
}
