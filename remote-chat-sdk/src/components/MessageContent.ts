/**
 * MessageContent —— 渲染单条消息的内容区。
 *
 * 遍历 message.parts 数组，按 part.type 分发渲染：
 *   - text          → TypewriterText（流式打字机 + Markdown）
 *   - reasoning     → Reasoning（可折叠推理面板，Day5 新增）
 *   - dynamic-tool  → Tool（工具卡片 + Confirmation，Day5 新增）
 *   - source-url / source-document → 统一聚合成 Sources 行（Day5 新增）
 *   - file          → FilePart（txt / 图片 / PDF，Day8 新增）
 *   - tool-invocation → 占位（未覆盖的动态工具 part）
 *
 * 设计要点：parts 模型来自 AI SDK，一条消息可含多个 part。
 * 这里用 h() 渲染函数 + Tailwind 类，不依赖 SFC，便于 SDK 打包。
 */
import { computed, defineComponent, h, type PropType } from "vue";
import type { ChatMessage, DynamicToolPart, FileUIPart } from "../types";
import { TypewriterText } from "./TypewriterText";
import { Reasoning } from "./Reasoning";
import { Tool } from "./Tool";
import { Sources } from "./Sources";
import { FilePart } from "./FilePart";

export const MessageContent = defineComponent({
  name: "MessageContent",
  props: {
    message: {
      type: Object as PropType<ChatMessage>,
      required: true,
    },
  },
  setup(props) {
    const parts = computed(() => props.message.parts ?? []);
    const sourceParts = computed(() =>
      parts.value.filter(
        (p): p is ChatMessage["parts"][number] & { type: "source-url" | "source-document" } =>
          p.type === "source-url" || p.type === "source-document",
      ),
    );

    return () =>
      h(
        "div",
        { class: "flex flex-col gap-3" },
        parts.value
          .map((part) => renderPart(part))
          .filter(Boolean)
          .concat(
            sourceParts.value.length > 0
              ? [h(Sources, { parts: sourceParts.value })]
              : [],
          ),
      );
  },
});

function renderPart(part: ChatMessage["parts"][number]) {
  switch (part.type) {
    case "text":
      return h(TypewriterText, {
        text: part.text,
        active: part.state === "streaming",
      });
    case "reasoning":
      return h(Reasoning, { part });
    case "dynamic-tool": 
      return h(Tool, { part: part as DynamicToolPart });
    case "tool-invocation": {
      // AI SDK ToolUIPart（非流式），Day5 暂保持占位
      const toolName = part.type.startsWith("tool-")
        ? part.type.slice("tool-".length)
        : part.type;
      return h(
        "div",
        {
          class:
            "text-chat-muted text-xs border border-chat-border rounded px-2 py-1",
        },
        `🔧 ${toolName}（${part.state ?? "running"}）`,
      );
    }
    case "file":
      return h(FilePart, { part: part as FileUIPart });
    default:
      return null;
  }
}
