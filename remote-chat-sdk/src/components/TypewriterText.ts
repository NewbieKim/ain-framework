/**
 * TypewriterText —— 流式文本的展示组件。
 *
 * 只负责「展示层节流」：props.text 是完整真相，
 * active=true 时用 useTypewriter 平滑打出，active=false 直接显示全文。
 *
 * Day9：按围栏切开，闭合代码块走 CodeBlock（高亮+复制），其余走 Markdown+KaTeX。
 */
import { computed, defineComponent, h, type PropType } from "vue";
import { useTypewriter } from "../stream/useTypewriter";
import { renderMarkdown } from "../utils/markdown";
import { splitMarkdownBlocks } from "../utils/markdownBlocks";
import { CodeBlock } from "./CodeBlock";

export const TypewriterText = defineComponent({
  name: "TypewriterText",
  props: {
    text: {
      type: String,
      required: true,
    },
    active: {
      type: Boolean,
      default: false,
    },
    intervalMs: {
      type: Number as PropType<number | undefined>,
      default: undefined,
    },
    charsPerTick: {
      type: Number as PropType<number | undefined>,
      default: undefined,
    },
  },
  setup(props) {
    const source = computed(() => props.text);
    const enabled = computed(() => props.active);
    const done = computed(() => !props.active);
    const { displayed, isTyping } = useTypewriter(source, {
      enabled,
      done,
      intervalMs: props.intervalMs ?? 16,
      charsPerTick: props.charsPerTick ?? 2,
      autoFlushDelayMs: 300,
    });
    const blocks = computed(() => splitMarkdownBlocks(displayed.value));

    return () =>
      h("div", { class: "flex items-start gap-1" }, [
        h(
          "div",
          { class: "chat-prose min-w-0 flex-1 space-y-3 text-sm leading-relaxed break-words text-chat-text" },
          blocks.value.map((block, index) =>
            block.type === "code"
              ? h(CodeBlock, {
                  key: `code-${index}`,
                  language: block.lang,
                  code: block.code,
                  closed: block.closed,
                })
              : h("div", {
                  key: `md-${index}`,
                  innerHTML: renderMarkdown(block.text),
                }),
          ),
        ),
        isTyping.value
          ? h("span", {
              class:
                "mt-0.5 inline-block h-4 w-[3px] flex-shrink-0 animate-pulse rounded-sm bg-chat-muted/70",
            })
          : null,
      ]);
  },
});
