import { computed, defineComponent, h, type PropType, ref } from "vue";
import type { ReasoningUIPart } from "../types";
import { TypewriterText } from "./TypewriterText";

/**
 * Reasoning —— 可折叠推理面板。
 * 流式时自动展开并用打字机渲染；完成后用户可手动折叠。
 * 这是 Agent 区别于普通聊天机器人的核心可视化：展示 CoT 思考过程。
 */
export const Reasoning = defineComponent({
  name: "Reasoning",
  props: {
    part: {
      type: Object as PropType<ReasoningUIPart>,
      required: true,
    },
  },
  setup(props) {
    const expanded = ref(true);
    const isStreaming = computed(() => props.part.state === "streaming");

    function toggle() {
      expanded.value = !expanded.value;
    }

    return () =>
      h(
        "div",
        {
          class:
            "rounded-lg border border-blue-100 bg-blue-50/50 overflow-hidden my-1",
        },
        [
          h(
            "button",
            {
              type: "button",
              onClick: toggle,
              class:
                "flex items-center gap-2 w-full border-0 bg-transparent px-3 py-2 text-left text-xs font-medium text-blue-700 hover:bg-blue-100/50 transition-colors",
            },
            [
              h("span", null, "💡 推理过程"),
              isStreaming.value
                ? h("span", {
                    class:
                      "inline-block h-3 w-3 rounded-full bg-blue-400 animate-pulse",
                  })
                : null,
              h(
                "span",
                { class: "ml-auto text-blue-400" },
                expanded.value ? "▴" : "▾",
              ),
            ],
          ),
          expanded.value
            ? h("div", { class: "px-3 pb-2" }, [
                isStreaming.value
                  ? h(TypewriterText, {
                      text: props.part.text,
                      active: true,
                      charsPerTick: 3,
                    })
                  : h(
                      "div",
                      {
                        class:
                          "text-xs text-blue-800/80 leading-relaxed whitespace-pre-wrap break-words",
                      },
                      props.part.text,
                    ),
              ])
            : null,
        ],
      );
  },
});
