/**
 * MessageActions —— 消息底部操作栏。
 *
 * Day10 第一刀只做「复制」：只拷 text part 的纯文本。
 * 编辑 / 删除 / 点赞点踩 / 分享后续再补，SDK 继续只 emit、不持真相。
 *
 * 桌面 hover 显示，移动端常显（触控没有 hover）。
 */
import { computed, defineComponent, h, onBeforeUnmount, ref, type PropType } from "vue";
import type { ChatMessage } from "../types";
import { copyText } from "../utils/clipboard";
import { extractMessageText } from "../utils/markdownBlocks";

export const MessageActions = defineComponent({
  name: "MessageActions",
  props: {
    message: {
      type: Object as PropType<ChatMessage>,
      required: true,
    },
  },
  setup(props) {
    const copied = ref(false);
    let copiedTimer: ReturnType<typeof setTimeout> | undefined;
    const text = computed(() => extractMessageText(props.message));
    const canCopy = computed(() => text.value.length > 0);

    onBeforeUnmount(() => {
      if (copiedTimer) clearTimeout(copiedTimer);
    });

    async function copy() {
      if (!canCopy.value) return;
      const ok = await copyText(text.value);
      if (!ok) return;
      copied.value = true;
      if (copiedTimer) clearTimeout(copiedTimer);
      copiedTimer = setTimeout(() => {
        copied.value = false;
      }, 1500);
    }

    return () =>
      h(
        "div",
        {
          class: [
            "mt-1 flex items-center gap-1 text-[11px] text-chat-muted",
            "opacity-100 sm:opacity-0 sm:transition-opacity sm:group-hover:opacity-100 sm:group-focus-within:opacity-100",
          ],
        },
        [
          h(
            "button",
            {
              type: "button",
              class:
                "rounded-md border-0 bg-transparent px-1.5 py-0.5 hover:bg-slate-100 hover:text-slate-700 disabled:cursor-not-allowed disabled:opacity-40",
              disabled: !canCopy.value,
              title: "复制",
              onClick: copy,
            },
            copied.value ? "已复制" : "复制",
          ),
        ],
      );
  },
});
