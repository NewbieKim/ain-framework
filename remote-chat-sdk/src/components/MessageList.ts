/**
 * MessageList —— 消息列表容器（含智能滚动）。
 *
 * 改造：接入 useStickToBottom。
 *   - 容器 ref 绑 scrollRef。
 *   - 监听消息数量变化自动跟随滚动。
 *   - 用户上滑（!isStuck）时显示「回到底部」浮动按钮。
 *
 * 不持真相：messages 来自 runtime 只读消费。
 *
 * Day6：消息列表底部增加「↻ 重新生成」按钮（在滚动容器内，不会被浮动按钮遮挡）。
 */
import { computed, defineComponent, h } from "vue";
import { useChatRuntime } from "../composables/useChatRuntime";
import { useStickToBottom } from "../composables/useStickToBottom";
import { Message } from "./Message";

export const MessageList = defineComponent({
  name: "MessageList",
  setup() {
    const runtime = useChatRuntime();
    const messages = computed(() => runtime.messages.value);
    const isEmpty = computed(() => messages.value.length === 0);
    const lastIsAssistant = computed(
      () => messages.value[messages.value.length - 1]?.role === "assistant",
    );
    const showRetry = computed(
      () => !isEmpty.value && runtime.status.value !== "streaming" && lastIsAssistant.value,
    );

    const contentKey = computed(() => {
      const msgs = messages.value;
      let key = msgs.length;
      if (msgs.length > 0) {
        const last = msgs[msgs.length - 1];
        const textPart = last.parts.find((p) => p.type === "text") as { text?: string } | undefined;
        key += textPart?.text?.length ?? 0;
      }
      return key;
    });
    const { scrollRef, isStuck, scrollToBottom } = useStickToBottom({
      contentKey,
    });

    return () =>
      h("div", { class: "relative h-full" }, [
        h(
          "div",
          {
            ref: scrollRef,
            class: "h-full overflow-y-auto",
          },
          isEmpty.value
            ? h(
                "div",
                {
                  class:
                    "flex h-full flex-col items-center justify-center gap-3 text-sm text-chat-muted",
                },
                [
                  h(
                    "div",
                    {
                      class:
                        "flex h-12 w-12 items-center justify-center rounded-2xl bg-indigo-50 text-indigo-500 shadow-[0_0_24px_rgba(99,102,241,0.25)]",
                    },
                    emptyChatIcon(),
                  ),
                  h("div", { class: "font-medium text-slate-600" }, "开始一段新的对话"),
                  h("div", { class: "text-xs text-slate-400" }, "在下方输入框向 AI 提问"),
                ],
              )
            : h("div", { class: "flex flex-col" }, [
                h(
                  "div",
                  { class: "flex flex-col gap-4 sm:gap-5 p-3 sm:p-4" },
                  messages.value.map((message) =>
                    h(Message, { key: message.id, message }),
                  ),
                ),
                // 重新生成按钮：放在滚动容器内部，消息列表正下方
                showRetry.value
                  ? h(
                      "div",
                      { class: "flex justify-center pb-4" },
                      h(
                        "button",
                        {
                          type: "button",
                          class:
                            "text-xs text-chat-muted hover:text-chat-text transition-colors border-0 bg-transparent px-3 py-1 rounded",
                          onClick: () => runtime.regenerate(),
                        },
                        "↻ 重新生成",
                      ),
                    )
                  : null,
              ]),
        ),
        // 用户上滑时显示「回到底部」浮动按钮
        !isStuck.value && !isEmpty.value
          ? h(
              "button",
              {
                type: "button",
                class:
                  "absolute bottom-3 left-1/2 -translate-x-1/2 rounded-full bg-chat-surface border border-chat-border px-3 py-1.5 text-xs text-chat-muted shadow-md hover:text-chat-text transition-colors",
                onClick: scrollToBottom,
              },
              "↓ 回到底部",
            )
          : null,
      ]);
  },
});

function emptyChatIcon() {
  return h(
    "svg",
    {
      viewBox: "0 0 24 24",
      fill: "none",
      stroke: "currentColor",
      "stroke-width": "1.6",
      class: "h-6 w-6",
      "aria-hidden": "true",
    },
    [
      h("path", {
        "stroke-linecap": "round",
        "stroke-linejoin": "round",
        d: "M8.5 18.5 6 21v-3.2A7.5 7.5 0 1 1 12 19.5c-1.25 0-2.42-.27-3.5-.78Z",
      }),
    ],
  );
}