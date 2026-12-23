/**
 * CodeBlock —— 围栏代码块：语言标签 + 高亮 + 复制。
 *
 * closed=false 表示流式未闭合，只做转义不高亮，避免 markdown-it/hljs 闪烁。
 */
import { computed, defineComponent, h, onBeforeUnmount, ref } from "vue";
import { copyText } from "../utils/clipboard";
import { escapeHtml, highlightCode } from "../utils/markdown";

export const CodeBlock = defineComponent({
  name: "CodeBlock",
  props: {
    language: {
      type: String,
      default: "",
    },
    code: {
      type: String,
      required: true,
    },
    closed: {
      type: Boolean,
      default: true,
    },
  },
  setup(props) {
    const copied = ref(false);
    let copiedTimer: ReturnType<typeof setTimeout> | undefined;

    const html = computed(() =>
      props.closed ? highlightCode(props.code, props.language) : escapeHtml(props.code),
    );

    onBeforeUnmount(() => {
      if (copiedTimer) clearTimeout(copiedTimer);
    });

    async function copy() {
      const ok = await copyText(props.code);
      if (!ok) return;
      copied.value = true;
      if (copiedTimer) clearTimeout(copiedTimer);
      copiedTimer = setTimeout(() => {
        copied.value = false;
      }, 1500);
    }

    return () =>
      h("div", { class: "chat-code-block overflow-hidden rounded-xl border border-slate-800 bg-[#0d1117] text-slate-100" }, [
        h("div", { class: "flex items-center justify-between gap-2 border-b border-slate-800 px-3 py-1.5 text-[11px]" }, [
          h("span", { class: "font-medium uppercase tracking-wide text-slate-400" }, props.language || "text"),
          h(
            "button",
            {
              type: "button",
              class: "rounded-md border-0 bg-transparent px-1.5 py-0.5 text-slate-400 hover:bg-slate-800 hover:text-white",
              onClick: copy,
            },
            copied.value ? "已复制" : "复制",
          ),
        ]),
        h(
          "pre",
          { class: "m-0 overflow-x-auto p-3 text-[13px] leading-relaxed" },
          h("code", {
            class: "hljs bg-transparent p-0",
            innerHTML: html.value,
          }),
        ),
      ]);
  },
});
