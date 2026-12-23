import { computed, defineComponent, h, type PropType, ref } from "vue";
import type { DynamicToolPart } from "../types";
import { useChatRuntime } from "../composables/useChatRuntime";

/**
 * Tool —— 工具调用卡片（Agent 核心可视化）。
 *
 * 状态机渲染：
 *   input-streaming → 解析参数中（蓝色脉冲）
 *   input-available → 参数就绪（紫色）
 *   awaiting-approval → 等待审批，嵌入 Confirmation 面板
 *   output-available → 完成（绿色对勾 + 可展开结果）
 *   output-error → 失败（红色 X + 错误信息）
 *
 * 设计原则：SDK 只渲染状态，不持有流程逻辑。
 */
export const Tool = defineComponent({
  name: "Tool",
  props: {
    part: {
      type: Object as PropType<DynamicToolPart>,
      required: true,
    },
  },
  setup(props) {
    const runtime = useChatRuntime();
    const expanded = ref(
      props.part.state === "input-streaming" ||
        props.part.state === "approval-requested" || props.part.state === "awaiting-approval",
    );

    const stateIcon = computed(() => {
      switch (props.part.state) {
        case "input-streaming":
          return "⏳";
        case "input-available":
          return "📥";
        case "awaiting-approval":
          return "🛑";
        case "output-available":
          return "✅";
        case "output-error":
          return "❌";
        default:
          return "🔧";
      }
    });

    const stateLabel = computed(() => {
      switch (props.part.state) {
        case "input-streaming":
          return "解析参数中…";
        case "input-available":
          return "参数就绪";
        case "awaiting-approval":
          return "等待审批";
        case "output-available":
          return "执行完成";
        case "output-error":
          return "执行失败";
        default:
          return props.part.state;
      }
    });

    function toggle() {
      expanded.value = !expanded.value;
    }

    return () =>
      h(
        "div",
        {
          class: [
            "rounded-lg border overflow-hidden my-1",
            props.part.state === "output-error"
              ? "border-red-200 bg-red-50/30"
              : "border-gray-200 bg-gray-50/50",
          ].join(" "),
        },
        [
          // Header bar
          h(
            "button",
            {
              type: "button",
              onClick: toggle,
              class: [
                "flex items-center gap-2 w-full border-0 bg-transparent px-3 py-2 text-left text-xs font-medium transition-colors",
                props.part.state === "output-error"
                  ? "hover:bg-red-100/50 text-red-700"
                  : "hover:bg-gray-100/50 text-gray-700",
              ].join(" "),
            },
            [
              h(
                "span",
                null,
                `${stateIcon.value} ${props.part.toolName}`,
              ),
              h(
                "span",
                {
                  class: `ml-2 rounded px-1.5 py-0.5 text-[10px] font-normal ${statusBadgeColor(props.part.state)}`,
                },
                stateLabel.value,
              ),
              h(
                "span",
                { class: "ml-auto text-gray-400" },
                expanded.value ? "▴" : "▾",
              ),
            ],
          ),
          // Expandable body
          expanded.value
            ? h("div", { class: "px-3 pb-2 space-y-1.5" }, [
                // Input args
                props.part.input != null
                  ? h("div", null, [
                      h(
                        "div",
                        {
                          class:
                            "text-[10px] text-gray-400 uppercase tracking-wide mb-0.5",
                        },
                        "参数",
                      ),
                      h(
                        "pre",
                        {
                          class:
                            "text-xs bg-gray-100 rounded p-1.5 max-h-32 overflow-auto whitespace-pre-wrap break-all font-mono",
                        },
                        typeof props.part.input === "string"
                          ? props.part.input
                          : JSON.stringify(props.part.input, null, 2),
                      ),
                    ])
                  : null,
                // Confirmation (awaiting-approval)
                props.part.state === "approval-requested" || props.part.state === "awaiting-approval"
                  ? h(ConfirmationPanel, {
                      toolCallId: props.part.toolCallId,
                    })
                  : null,
                // Output result
                props.part.state === "output-available" &&
                props.part.output != null
                  ? h("div", null, [
                      h(
                        "div",
                        {
                          class:
                            "text-[10px] text-gray-400 uppercase tracking-wide mb-0.5",
                        },
                        "结果",
                      ),
                      h(
                        "pre",
                        {
                          class:
                            "text-xs bg-gray-100 rounded p-1.5 max-h-32 overflow-auto whitespace-pre-wrap break-all font-mono",
                        },
                        typeof props.part.output === "string"
                          ? props.part.output
                          : JSON.stringify(props.part.output, null, 2),
                      ),
                    ])
                  : null,
                // Error
                props.part.state === "output-error" && props.part.errorText
                  ? h(
                      "div",
                      { class: "text-xs text-red-600 break-words" },
                      props.part.errorText,
                    )
                  : null,
              ])
            : null,
        ],
      );
  },
});

/**
 * ConfirmationPanel —— 内嵌在 Tool 组件中，当工具处于「等待审批」状态时渲染。
 * 提供同意/拒绝按钮，通过 ChatRuntime.addToolApprovalResponse 回调。
 */
const ConfirmationPanel = defineComponent({
  name: "ConfirmationPanel",
  props: {
    toolCallId: { type: String, required: true },
  },
  setup(props) {
    const runtime = useChatRuntime();

    return () =>
      h(
        "div",
        {
          class:
            "flex items-center gap-2 rounded bg-yellow-50 border border-yellow-200 p-2",
        },
        [
          h(
            "span",
            { class: "text-xs text-yellow-700" },
            "该工具执行需要你确认",
          ),
          h(
            "button",
            {
              type: "button",
              onClick: () =>
                runtime.addToolApprovalResponse?.({
                  toolCallId: props.toolCallId,
                  approved: true,
                }),
              class:
                "ml-auto rounded bg-green-500 px-2.5 py-0.5 text-[10px] font-medium text-white hover:bg-green-600 transition-colors",
            },
            "同意",
          ),
          h(
            "button",
            {
              type: "button",
              onClick: () =>
                runtime.addToolApprovalResponse?.({
                  toolCallId: props.toolCallId,
                  approved: false,
                }),
              class:
                "rounded bg-red-500 px-2.5 py-0.5 text-[10px] font-medium text-white hover:bg-red-600 transition-colors",
            },
            "拒绝",
          ),
        ],
      );
  },
});

function statusBadgeColor(state: string): string {
  switch (state) {
    case "input-streaming":
      return "bg-blue-100 text-blue-700";
    case "input-available":
      return "bg-purple-100 text-purple-700";
    case "awaiting-approval":
      return "bg-yellow-100 text-yellow-700";
    case "output-available":
      return "bg-green-100 text-green-700";
    case "output-error":
      return "bg-red-100 text-red-700";
    default:
      return "bg-gray-100 text-gray-600";
  }
}

